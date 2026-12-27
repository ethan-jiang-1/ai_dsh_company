/**
 * Duty consult orchestration (S1): per-thread serial delivery, generation and
 * archive checks, message-id attribution, and a bounded turn wait. The DSH
 * agent lifecycle itself is behind DutyAgentPort so this layer stays testable.
 */
import { createUserMessage, type UserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { errorMessage, isAbortError } from '../../lib/shared/error-message.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { DutyConsultTracker, type DutyConsultEvent, type DutyConsultOutcome } from '../../lib/company/duty-consult.ts'
import { dutyNeedsOwnerText } from '../../lib/company/duty-owner-answer.ts'
import { DutyGenerationBook, dutySessionTitle, type DutyThreadIdentity } from './duty-sessions.ts'

export interface DutyConsultInput {
  readonly consultId: string
  readonly from: string
  readonly to: string
  readonly threadKey: string
  readonly prompt: string
}

export type DutyConsultFailure =
  | 'blocked'
  | 'aborted'
  | 'empty'
  | 'error'
  | 'timeout'
  | 'archived-rotated'
  | 'invalid'
  | 'not-configured'

export type DutyConsultReply =
  | {
    readonly ok: true
    readonly text: string
    readonly failure?: never
    readonly diagnostic?: string
    readonly generation?: number
    readonly sessionId?: string
    readonly needsOwner?: boolean
  }
  | {
    readonly ok: false
    readonly failure: DutyConsultFailure
    readonly text?: string
    readonly diagnostic?: string
    readonly generation?: number
    readonly sessionId?: string
    readonly needsOwner?: boolean
  }

interface DutyOwnerAnswerBase {
  readonly sessionId: string
  readonly consultId: string
  readonly from: string
  readonly to: string
  readonly threadKey: string
  readonly generation: number
  readonly questionCallId?: string
}

export type DutyOwnerAnswer =
  | (DutyOwnerAnswerBase & {
    readonly ok: true
    readonly text: string
    readonly failure?: never
    readonly diagnostic?: string
  })
  | (DutyOwnerAnswerBase & {
    readonly ok: false
    readonly failure: DutyConsultFailure
    readonly text?: string
    readonly diagnostic?: string
  })

export interface DutyAgentEnsureInput {
  readonly id: SessionId
  readonly identity: DutyThreadIdentity
  readonly title: string
}

export interface DutyAgentSession {
  readonly id: SessionId
  onEvent(listener: (event: DutyConsultEvent) => void): () => void
  followup(message: UserMessage): void
  abort?(reason: string): void
}

export interface DutyAgentPort {
  ensure(input: DutyAgentEnsureInput): Promise<DutyAgentSession>
}

export interface DutyShellOptions {
  readonly self: string
  readonly agentPort: DutyAgentPort
  readonly archivedIds: () => readonly SessionId[]
  readonly timeoutMs?: number
  readonly maxConcurrent?: number
  readonly ownerAnswerTtlMs?: number
  readonly maxOwnerAnswerWatchers?: number
  readonly onOwnerAnswer?: (answer: DutyOwnerAnswer) => void | Promise<void>
}

export interface CompanyConsultSource {
  readonly kind: 'company-consult'
  readonly from: string
  readonly to: string
  readonly threadKey: string
  readonly consultId: string
  readonly form: 'notice'
  readonly summary: string
}

export interface CompanyOwnerAnswerSource {
  readonly kind: 'company-owner-answer'
  readonly from: string
  readonly form: 'notice'
  readonly summary: string
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'company-consult': CompanyConsultSource
    'company-owner-answer': CompanyOwnerAnswerSource
  }
}

const DEFAULT_TIMEOUT_MS = 120_000
const DEFAULT_MAX_CONCURRENT = 3
const DEFAULT_OWNER_ANSWER_TTL_MS = 24 * 60 * 60 * 1000
const DEFAULT_MAX_OWNER_ANSWER_WATCHERS = 64

/** Store one duty conversation's ordered consults. */
/** BUG-933：排队中 signal abort → 立即以 aborted 结束（不等队头/槽位），不是内部 error。 */
class DutyQueueAbortedError extends Error {
  constructor() {
    super('duty consult aborted while queued')
    this.name = 'DutyQueueAbortedError'
  }
}

export class DutyShell {
  private readonly generations: DutyGenerationBook
  private readonly timeoutMs: number
  private readonly maxConcurrent: number
  private readonly threadTails = new Map<string, Promise<void>>()
  private readonly ownerAnswerStops = new Set<() => void>()
  private readonly inFlightAborts = new Set<() => void>()
  private readonly ownerAnswerTtlMs: number
  private readonly maxOwnerAnswerWatchers: number
  private disposed = false
  private active = 0
  private readonly slots: Array<() => void> = []

  constructor(private readonly options: DutyShellOptions) {
    this.generations = new DutyGenerationBook(options.archivedIds)
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.maxConcurrent = options.maxConcurrent ?? DEFAULT_MAX_CONCURRENT
    this.ownerAnswerTtlMs = options.ownerAnswerTtlMs ?? DEFAULT_OWNER_ANSWER_TTL_MS
    this.maxOwnerAnswerWatchers = options.maxOwnerAnswerWatchers ?? DEFAULT_MAX_OWNER_ANSWER_WATCHERS
  }

  /** Dispose all lingering owner-answer session listeners and abort in-flight turns (BUG-823 / BUG-1082). */
  dispose(): void {
    this.disposed = true
    for (const abortInFlight of [...this.inFlightAborts]) abortInFlight()
    this.inFlightAborts.clear()
    for (const cleanup of [...this.ownerAnswerStops]) cleanup()
    this.ownerAnswerStops.clear()
  }

  async consult(input: DutyConsultInput, signal?: AbortSignal): Promise<DutyConsultReply> {
    if (this.disposed) {
      return { ok: false, failure: 'aborted', diagnostic: 'duty shell disposed' }
    }
    const invalid = inputProblem(input, this.options.self)
    if (invalid !== undefined) return { ok: false, failure: 'invalid', diagnostic: invalid }
    const identity: DutyThreadIdentity = {
      self: this.options.self,
      from: input.from,
      threadKey: input.threadKey,
    }
    const queueKey = `${identity.self}:${identity.from}:${identity.threadKey}`
    return this.enqueue(queueKey, () => this.deliver(input, identity, signal), signal)
      .catch((error: unknown): DutyConsultReply => {
        // BUG-933：排队期间被 abort → 已 abort 语义（不是 error），且不等队头任务跑完。
        // BUG-973：abort 分支改用只读 peek()，绝不调可变 plan() 吞掉 archived-rotated。
        if (error instanceof DutyQueueAbortedError || signal?.aborted === true) {
          const current = this.generations.peek(identity)
          return {
            ok: false,
            failure: 'aborted',
            diagnostic: 'duty consult aborted before start',
            generation: current.generation,
            sessionId: String(current.id),
          }
        }
        return {
          ok: false,
          failure: 'error',
          diagnostic: 'duty consult failed before producing a result',
        }
      })
  }

  private async deliver(input: DutyConsultInput, identity: DutyThreadIdentity, signal?: AbortSignal): Promise<DutyConsultReply> {
    const abortRequested = (): boolean => this.disposed || signal?.aborted === true
    const plan = this.generations.plan(identity)
    if (plan.kind === 'archived-rotated') {
      return {
        ok: false,
        failure: 'archived-rotated',
        diagnostic: 'duty session archived; generation rotated',
        generation: plan.generation,
        sessionId: String(plan.id),
      }
    }

    // BUG-916：已 abort 的 signal 不得先 ensure（会打开/恢复值班会话）再报 aborted。
    if (abortRequested()) {
      return { ok: false, failure: 'aborted', diagnostic: 'duty consult aborted before start', generation: plan.generation, sessionId: String(plan.id) }
    }
    let agent: DutyAgentSession
    try {
      agent = await this.options.agentPort.ensure({
        id: plan.id,
        identity,
        title: dutySessionTitle(identity),
      })
    } catch {
      return {
        ok: false,
        failure: 'error',
        diagnostic: 'unable to open duty session',
        generation: plan.generation,
        sessionId: String(plan.id),
      }
    }

    if (abortRequested()) {
      return { ok: false, failure: 'aborted', diagnostic: 'duty consult aborted before start', generation: plan.generation, sessionId: String(plan.id) }
    }
    const message = createUserMessage({
      content: [{ type: 'text', text: input.prompt }],
      source: {
        kind: 'company-consult',
        from: input.from,
        to: input.to,
        threadKey: input.threadKey,
        consultId: input.consultId,
        form: 'notice',
        summary: `consult from ${input.from}`,
      },
    })
    const tracker = new DutyConsultTracker(message.id)
    const outcome = await this.waitForOutcome(agent, tracker, message, signal)
    const pendingQuestions = tracker.pendingOwnerQuestions
    if (!abortRequested() && pendingQuestions.length > 0) {
      this.watchOwnerAnswer(agent, pendingQuestions, input, plan.id, plan.generation)
    }
    const baseReply = this.replyFromOutcome(outcome, plan.id, plan.generation)
    const needsOwner = pendingQuestions.length > 0 || (baseReply.text !== undefined && dutyNeedsOwnerText(baseReply.text))
    return needsOwner ? { ...baseReply, needsOwner: true } : baseReply
  }

  /**
   * A timed ask_user_question leaves a continued question in the duty session.
   * The owner's later answer starts a new turn with a user-question-reply
   * message. Watch for that turn and report its outcome to the hub relayer.
   */
  private watchOwnerAnswer(
    agent: DutyAgentSession,
    callIds: readonly string[],
    input: DutyConsultInput,
    sessionId: SessionId,
    generation: number,
  ): void {
    if (this.disposed) return
    if (this.options.onOwnerAnswer === undefined) return
    const pending = new Set(callIds)
    const activeTrackers = new Map<string, { readonly tracker: DutyConsultTracker; readonly answerCallId: string }>()
    let activeTurn: number | undefined
    const state: { cleaned: boolean; rawStop?: () => void; ttlTimer?: ReturnType<typeof setTimeout> } = { cleaned: false }
    const cleanup = (): void => {
      if (state.cleaned) return
      state.cleaned = true
      if (state.ttlTimer !== undefined) clearTimeout(state.ttlTimer)
      this.ownerAnswerStops.delete(cleanup)
      state.rawStop?.()
    }
    while (this.ownerAnswerStops.size >= this.maxOwnerAnswerWatchers) {
      const oldest = this.ownerAnswerStops.values().next().value
      if (oldest === undefined) break
      oldest()
    }
    state.ttlTimer = setTimeout(cleanup, this.ownerAnswerTtlMs)
    state.ttlTimer.unref()
    const rawStop = agent.onEvent((event) => {
      if (event.type === 'turn/start') {
        activeTurn = event.turn
      }
      if (event.type === 'user/message' && event.questionReplyCallId !== undefined && pending.has(event.questionReplyCallId)) {
        const replyCallId = event.questionReplyCallId
        pending.delete(replyCallId)
        const tracker = new DutyConsultTracker(event.id)
        if (activeTurn !== undefined) tracker.observe({ type: 'turn/start', turn: activeTurn })
        tracker.observe(event)
        activeTrackers.set(replyCallId, { tracker, answerCallId: replyCallId })
        return
      }
      if (activeTrackers.size === 0) return
      for (const [key, entry] of [...activeTrackers.entries()]) {
        const outcome = entry.tracker.observe(event)
        if (outcome === undefined) continue
        activeTrackers.delete(key)
        const reply = this.replyFromOutcome(outcome, sessionId, generation)
        const baseAnswer: DutyOwnerAnswerBase = {
          consultId: input.consultId,
          from: input.from,
          to: input.to,
          threadKey: input.threadKey,
          sessionId: String(sessionId),
          generation,
          questionCallId: entry.answerCallId,
        }
        const answer: DutyOwnerAnswer = reply.ok
          ? {
            ...baseAnswer,
            ok: true,
            text: reply.text,
            ...(reply.diagnostic === undefined ? {} : { diagnostic: reply.diagnostic }),
          }
          : {
            ...baseAnswer,
            ok: false,
            failure: reply.failure,
            ...(reply.text === undefined ? {} : { text: reply.text }),
            ...(reply.diagnostic === undefined ? {} : { diagnostic: reply.diagnostic }),
          }
        try {
          const reported = this.options.onOwnerAnswer?.(answer)
          if (reported !== undefined) {
            void Promise.resolve(reported).catch((error: unknown) => {
              // intentional-fallback: relay errors never break the duty session
              if (!isAbortError(error)) {
                console.warn(`[company-pack] duty owner-answer relay rejected: ${errorMessage(error)}`)
              }
            })
          }
        } catch (error: unknown) {
          // intentional-fallback: a relay failure must not break the duty session or its next owner turn
          console.warn(`[company-pack] duty owner-answer relay threw: ${errorMessage(error)}`)
        }
      }
      if (pending.size === 0 && activeTrackers.size === 0) cleanup()
    })
    state.rawStop = rawStop
    if (state.cleaned) {
      rawStop()
    } else {
      this.ownerAnswerStops.add(cleanup)
    }
  }

  private async waitForOutcome(
    agent: DutyAgentSession,
    tracker: DutyConsultTracker,
    message: UserMessage,
    signal?: AbortSignal,
  ): Promise<DutyConsultOutcome | 'timeout'> {
    return await new Promise<DutyConsultOutcome | 'timeout'>((resolve) => {
      const state: {
        settled: boolean
        timer?: ReturnType<typeof setTimeout>
        stop?: () => void
        onAbort?: () => void
        onDispose?: () => void
      } = { settled: false }
      const finish = (outcome: DutyConsultOutcome | 'timeout'): void => {
        if (state.settled) return
        state.settled = true
        state.stop?.()
        if (state.onDispose !== undefined) this.inFlightAborts.delete(state.onDispose)
        if (state.onAbort !== undefined) signal?.removeEventListener('abort', state.onAbort)
        if (state.timer !== undefined) clearTimeout(state.timer)
        if (outcome === 'timeout' || outcome.kind === 'aborted') {
          try {
            agent.abort?.(outcome === 'timeout' ? 'duty consult timed out' : 'duty consult aborted')
          } catch (error: unknown) {
            // intentional-fallback: cancel errors must not mask the aborted/timeout reply
            if (!isAbortError(error)) {
              console.warn(`[company-pack] duty consult abort threw: ${errorMessage(error)}`)
            }
          }
        }
        resolve(outcome)
      }
      state.onDispose = () => { finish({ kind: 'aborted' }) }
      this.inFlightAborts.add(state.onDispose)
      state.stop = agent.onEvent((event) => {
        const outcome = tracker.observe(event)
        if (outcome !== undefined) finish(outcome)
      })
      state.timer = setTimeout(() => { finish('timeout') }, this.timeoutMs)
      state.onAbort = () => { finish({ kind: 'aborted' }) }
      if (this.disposed || signal?.aborted === true) {
        finish({ kind: 'aborted' })
        return
      }
      signal?.addEventListener('abort', state.onAbort, { once: true })
      if (state.settled) clearTimeout(state.timer)
      try {
        agent.followup(message)
      } catch {
        finish({ kind: 'error' })
      }
    })
  }

  private replyFromOutcome(outcome: DutyConsultOutcome | 'timeout', id: SessionId, generation: number): DutyConsultReply {
    const base = { generation, sessionId: String(id) }
    if (outcome === 'timeout') {
      return { ok: false, failure: 'timeout', diagnostic: 'duty consult timed out', ...base }
    }
    switch (outcome.kind) {
      case 'completed':
        return { ok: true, text: outcome.text, ...base }
      case 'blocked':
        return { ok: false, failure: 'blocked', diagnostic: 'duty turn ended blocked', ...base }
      case 'aborted':
        return { ok: false, failure: 'aborted', diagnostic: 'duty turn aborted', ...base }
      case 'empty':
        return { ok: false, failure: 'empty', diagnostic: 'duty turn ended without assistant text', ...base }
      case 'error':
        return { ok: false, failure: 'error', diagnostic: 'duty turn ended in error', ...base }
    }
  }

  private enqueue<T>(key: string, task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const aborted = (): boolean => this.disposed || signal?.aborted === true
    if (aborted()) return Promise.reject(new DutyQueueAbortedError())
    const previous = this.threadTails.get(key) ?? Promise.resolve()
    // BUG-973：同线程排队等待 previous 期间也必须响应 abort，立即返回而不等队头最多 30 分钟。
    const waitPrevious = signal === undefined
      ? previous
      : new Promise<void>((resolve, reject) => {
        if (aborted()) { reject(new DutyQueueAbortedError()); return }
        const onAbort = (): void => { reject(new DutyQueueAbortedError()) }
        signal.addEventListener('abort', onAbort, { once: true })
        void previous.then(() => {
          signal.removeEventListener('abort', onAbort)
          resolve()
        })
      })
    const run = waitPrevious.then(async () => {
      await this.acquireSlot(signal)
      try {
        if (aborted()) throw new DutyQueueAbortedError()
        return await task()
      } finally {
        this.releaseSlot()
      }
    })
    // BUG-973：队中元素提前 abort 时，后续任务仍须等 previous（队头）完成，禁止同线程并发；
    // 清理必须挂在 tail.finally（而非 run.finally），否则 B 提前 abort 会删掉仍在跑 A 的键。
    const tail = Promise.all([previous, run.then(() => undefined, () => undefined)]).then(() => undefined)
    this.threadTails.set(key, tail)
    void tail.finally(() => {
      if (this.threadTails.get(key) === tail) this.threadTails.delete(key)
    })
    return run
  }

  private async acquireSlot(signal?: AbortSignal): Promise<void> {
    const aborted = (): boolean => this.disposed || signal?.aborted === true
    if (aborted()) throw new DutyQueueAbortedError()
    if (this.active < this.maxConcurrent) {
      this.active += 1
      return
    }
    await new Promise<void>((resolve, reject) => {
      let wake: () => void = () => {}
      const onAbort = (): void => {
        const index = this.slots.indexOf(wake)
        if (index !== -1) this.slots.splice(index, 1)
        reject(new DutyQueueAbortedError())
      }
      wake = (): void => {
        signal?.removeEventListener('abort', onAbort)
        if (aborted()) {
          this.releaseSlot()
          reject(new DutyQueueAbortedError())
          return
        }
        resolve()
      }
      this.slots.push(wake)
      signal?.addEventListener('abort', onAbort, { once: true })
    })
  }

  private releaseSlot(): void {
    const next = this.slots.shift()
    if (next !== undefined) {
      // BUG-973：直接把 active 占位原子移交给队头等待者，防止唤醒瞬间 abort 泄漏或并发挤入。
      next()
      return
    }
    this.active -= 1
  }
}

function inputProblem(input: DutyConsultInput, self: string): string | undefined {
  if (!isRoleId(self)) return 'current seat is not a company role'
  if (!isRoleId(input.from)) return 'from must be a company role id'
  if (!isRoleId(input.to) || input.to !== self) return 'to must equal the current seat'
  if (input.consultId.trim() === '') return 'consultId is required'
  if (input.threadKey.trim() === '') return 'threadKey is required'
  if (input.prompt.trim() === '') return 'prompt is required'
  return undefined
}
