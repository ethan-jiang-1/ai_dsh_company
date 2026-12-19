/**
 * Duty consult orchestration (S1): per-thread serial delivery, generation and
 * archive checks, message-id attribution, and a bounded turn wait. The DSH
 * agent lifecycle itself is behind DutyAgentPort so this layer stays testable.
 */
import { createUserMessage, type UserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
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

export interface DutyConsultReply {
  readonly ok: boolean
  readonly text?: string
  readonly failure?: DutyConsultFailure
  readonly diagnostic?: string
  readonly generation?: number
  readonly sessionId?: string
  readonly needsOwner?: boolean
}

export interface DutyOwnerAnswer {
  readonly sessionId: string
  readonly consultId: string
  readonly from: string
  readonly to: string
  readonly threadKey: string
  readonly generation: number
  readonly questionCallId?: string
  readonly ok: boolean
  readonly text?: string
  readonly failure?: DutyConsultFailure
  readonly diagnostic?: string
}

export interface DutyAgentEnsureInput {
  readonly id: SessionId
  readonly identity: DutyThreadIdentity
  readonly title: string
}

export interface DutyAgentSession {
  readonly id: SessionId
  onEvent(listener: (event: DutyConsultEvent) => void): () => void
  followup(message: UserMessage): void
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

/** Store one duty conversation's ordered consults. */
export class DutyShell {
  private readonly generations: DutyGenerationBook
  private readonly timeoutMs: number
  private readonly maxConcurrent: number
  private readonly threadTails = new Map<string, Promise<void>>()
  private active = 0
  private readonly slots: Array<() => void> = []

  constructor(private readonly options: DutyShellOptions) {
    this.generations = new DutyGenerationBook(options.archivedIds)
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.maxConcurrent = options.maxConcurrent ?? DEFAULT_MAX_CONCURRENT
  }

  async consult(input: DutyConsultInput): Promise<DutyConsultReply> {
    const invalid = inputProblem(input, this.options.self)
    if (invalid !== undefined) return { ok: false, failure: 'invalid', diagnostic: invalid }
    const identity: DutyThreadIdentity = {
      self: this.options.self,
      from: input.from,
      threadKey: input.threadKey,
    }
    const queueKey = `${identity.self}:${identity.from}:${identity.threadKey}`
    return this.enqueue(queueKey, () => this.deliver(input, identity))
      .catch((): DutyConsultReply => ({
        ok: false,
        failure: 'error',
        diagnostic: 'duty consult failed before producing a result',
      }))
  }

  private async deliver(input: DutyConsultInput, identity: DutyThreadIdentity): Promise<DutyConsultReply> {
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
    const outcome = await this.waitForOutcome(agent, tracker, message)
    const pendingQuestions = tracker.pendingOwnerQuestions
    if (pendingQuestions.length > 0) {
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
    if (this.options.onOwnerAnswer === undefined) return
    const pending = new Set(callIds)
    let activeTurn: number | undefined
    let tracker: DutyConsultTracker | undefined
    let answerCallId: string | undefined
    const stop = agent.onEvent((event) => {
      if (event.type === 'turn/start') {
        activeTurn = event.turn
      }
      if (event.type === 'user/message' && event.questionReplyCallId !== undefined && pending.has(event.questionReplyCallId)) {
        pending.delete(event.questionReplyCallId)
        answerCallId = event.questionReplyCallId
        tracker = new DutyConsultTracker(event.id)
        if (activeTurn !== undefined) tracker.observe({ type: 'turn/start', turn: activeTurn })
        tracker.observe(event)
        return
      }
      if (tracker === undefined) return
      const outcome = tracker.observe(event)
      if (outcome === undefined) return
      const reply = this.replyFromOutcome(outcome, sessionId, generation)
      tracker = undefined
      const answer: DutyOwnerAnswer = {
        consultId: input.consultId,
        from: input.from,
        to: input.to,
        threadKey: input.threadKey,
        sessionId: String(sessionId),
        generation,
        ...(answerCallId === undefined ? {} : { questionCallId: answerCallId }),
        ok: reply.ok,
        ...(reply.text === undefined ? {} : { text: reply.text }),
        ...(reply.failure === undefined ? {} : { failure: reply.failure }),
        ...(reply.diagnostic === undefined ? {} : { diagnostic: reply.diagnostic }),
      }
      try {
        const reported = this.options.onOwnerAnswer?.(answer)
        if (reported !== undefined) {
          void Promise.resolve(reported).catch(() => { /* intentional-fallback: relay errors never break the duty session */ })
        }
      } catch {
        /* intentional-fallback: a relay failure must not break the duty session or its next owner turn */
      }
      if (pending.size === 0) stop()
    })
  }

  private async waitForOutcome(
    agent: DutyAgentSession,
    tracker: DutyConsultTracker,
    message: UserMessage,
  ): Promise<DutyConsultOutcome | 'timeout'> {
    return await new Promise<DutyConsultOutcome | 'timeout'>((resolve) => {
      const state: { settled: boolean; timer?: ReturnType<typeof setTimeout>; stop?: () => void } = { settled: false }
      const finish = (outcome: DutyConsultOutcome | 'timeout'): void => {
        if (state.settled) return
        state.settled = true
        state.stop?.()
        if (state.timer !== undefined) clearTimeout(state.timer)
        resolve(outcome)
      }
      state.stop = agent.onEvent((event) => {
        const outcome = tracker.observe(event)
        if (outcome !== undefined) finish(outcome)
      })
      state.timer = setTimeout(() => { finish('timeout') }, this.timeoutMs)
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

  private enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.threadTails.get(key) ?? Promise.resolve()
    const run = previous.then(async () => {
      await this.acquireSlot()
      try {
        return await task()
      } finally {
        this.releaseSlot()
      }
    })
    const tail = run.then(() => undefined, () => undefined)
    this.threadTails.set(key, tail)
    return run.finally(() => {
      if (this.threadTails.get(key) === tail) this.threadTails.delete(key)
    })
  }

  private async acquireSlot(): Promise<void> {
    while (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => { this.slots.push(resolve) })
    }
    this.active += 1
  }

  private releaseSlot(): void {
    this.active -= 1
    this.slots.shift()?.()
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
