/**
 * 值班 consult 编排（S1）：
 * 证明：manager 在每线程串行、每次投递前查归档并轮转、使用本 consult message id 归属，
 *       注入 company-consult source、把标题交给 agent 端口、blocked/timeout 返回失败。
 * 不证明：真实 DSH Agent/preset/审批/白名单接线（duty agent port 与真实双节点车道另证）。
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { DutyConsultEvent } from '../../../packages/company-pack/src/lib/company/duty-consult.ts'
import {
  DutyShell,
  type DutyAgentEnsureInput,
  type DutyAgentPort,
  type DutyAgentSession,
  type DutyConsultInput,
  type DutyConsultReply,
} from '../../../packages/company-pack/src/host/company-node/duty-shell.ts'
import {
  dutySessionId,
  dutySessionTitle,
  type DutyThreadIdentity,
} from '../../../packages/company-pack/src/host/company-node/duty-sessions.ts'

interface ScriptStep {
  readonly delayMs: number
  readonly event: DutyConsultEvent
}

type ScriptFactory = (messageId: string) => readonly ScriptStep[]

class ScriptedAgent implements DutyAgentSession {
  readonly seen: UserMessage[] = []
  private listener: ((event: DutyConsultEvent) => void) | undefined
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  private disposed = false

  constructor(
    readonly id: SessionId,
    private readonly script: ScriptFactory,
  ) {}

  onEvent(listener: (event: DutyConsultEvent) => void): () => void {
    this.listener = listener
    return () => {
      if (this.listener === listener) this.listener = undefined
    }
  }

  followup(message: UserMessage): void {
    this.seen.push(message)
    void this.run(this.script(message.id))
  }

  private async run(steps: readonly ScriptStep[]): Promise<void> {
    for (const step of steps) {
      if (this.disposed) return
      if (step.delayMs > 0) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            this.timers.delete(timer)
            resolve()
          }, step.delayMs)
          this.timers.add(timer)
        })
      }
      if (this.disposed) return
      this.listener?.(step.event)
    }
  }

  dispose(): void {
    this.disposed = true
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
    this.listener = undefined
  }
}

class ScriptedPort implements DutyAgentPort {
  readonly ensured: DutyAgentEnsureInput[] = []
  private readonly agents = new Map<string, ScriptedAgent>()

  constructor(private readonly script: ScriptFactory) {}

  async ensure(input: DutyAgentEnsureInput): Promise<DutyAgentSession> {
    this.ensured.push(input)
    const key = String(input.id)
    let agent = this.agents.get(key)
    if (agent === undefined) {
      agent = new ScriptedAgent(input.id, this.script)
      this.agents.set(key, agent)
    }
    return agent
  }

  agent(id: SessionId): ScriptedAgent | undefined {
    return this.agents.get(String(id))
  }

  dispose(): void {
    for (const agent of this.agents.values()) agent.dispose()
  }
}

const disposers: Array<() => void> = []
afterEach(() => {
  while (disposers.length > 0) disposers.pop()!()
})

async function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('condition not met before timeout')
}

const IDENTITY: DutyThreadIdentity = { self: 'cfo', from: 'ceo', threadKey: 'session-1234567890' }

function input(overrides: Partial<DutyConsultInput> = {}): DutyConsultInput {
  return {
    consultId: 'consult-1',
    from: 'ceo',
    to: 'cfo',
    threadKey: 'session-1234567890',
    prompt: 'Should we approve the discount?',
    ...overrides,
  }
}

function turn(messageId: string, answer: string | undefined, reason: string, delayMs = 0): ScriptStep[] {
  const steps: ScriptStep[] = [
    { delayMs, event: { type: 'turn/start', turn: 1 } },
    { delayMs: 0, event: { type: 'user/message', id: messageId } },
  ]
  if (answer !== undefined) {
    steps.push({ delayMs: 0, event: { type: 'assistant/message', turn: 1, content: [{ type: 'text', text: answer }] } })
  }
  steps.push({ delayMs: 0, event: { type: 'turn/end', turn: 1, reason } })
  return steps
}

function makeShell(port: DutyAgentPort, archived: SessionId[] = [], timeoutMs = 200): DutyShell {
  return new DutyShell({
    self: 'cfo',
    agentPort: port,
    archivedIds: () => archived,
    timeoutMs,
  })
}

describe('Scenario: 值班 consult 编排与接线', () => {
  it('Given 有效 consult，When agent 回答，Then 返回文本、g1 id、标题与 company-consult source', async () => {
    const port = new ScriptedPort(messageId => turn(messageId, 'CFO-ANSWER', 'completed'))
    disposers.push(() => { port.dispose() })
    const shell = makeShell(port)
    const reply = await shell.consult(input())
    expect(reply).toEqual({
      ok: true,
      text: 'CFO-ANSWER',
      generation: 1,
      sessionId: String(dutySessionId(IDENTITY, 1)),
    })
    expect(port.ensured).toHaveLength(1)
    expect(port.ensured[0]!.id).toBe(dutySessionId(IDENTITY, 1))
    expect(port.ensured[0]!.title).toBe(dutySessionTitle(IDENTITY))
    const message = port.agent(dutySessionId(IDENTITY, 1))!.seen[0]!
    expect(message.source).toMatchObject({
      kind: 'company-consult',
      from: 'ceo',
      to: 'cfo',
      threadKey: 'session-1234567890',
      consultId: 'consult-1',
      form: 'notice',
    })
    expect(message.content).toContainEqual({ type: 'text', text: 'Should we approve the discount?' })
  })

  it('Given 当前 generation 已归档，When 再次投递，Then 返回 archived-rotated 且不打开旧会话', async () => {
    const archived: SessionId[] = []
    const port = new ScriptedPort(messageId => turn(messageId, 'ANSWER', 'completed'))
    disposers.push(() => { port.dispose() })
    const shell = makeShell(port, archived)
    const first = await shell.consult(input())
    expect(first.ok).toBe(true)
    archived.push(dutySessionId(IDENTITY, 1))

    const second = await shell.consult(input({ consultId: 'consult-2' }))
    expect(second).toMatchObject({
      ok: false,
      failure: 'archived-rotated',
      generation: 2,
      sessionId: String(dutySessionId(IDENTITY, 2)),
    })
    expect(second.diagnostic).toMatch(/archived/i)
    expect(port.ensured).toHaveLength(1)

    const third = await shell.consult(input({ consultId: 'consult-3' }))
    expect(third).toMatchObject({ ok: true, text: 'ANSWER', generation: 2 })
    expect(port.ensured).toHaveLength(2)
  })

  it('Given 同线程两次 consult，When 第一个仍在运行，Then 第二个等第一个结束后才 ensure/followup', async () => {
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve })
    let ensures = 0
    const listeners = new Set<(event: DutyConsultEvent) => void>()
    const seen: UserMessage[] = []
    const port: DutyAgentPort = {
      async ensure(entry) {
        ensures += 1
        return {
          id: entry.id,
          onEvent: (listener) => {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
          },
          followup: (message) => {
            seen.push(message)
            const emit = () => {
              for (const event of turn(message.id, 'ANSWER', 'completed')) {
                for (const l of [...listeners]) l(event.event)
              }
            }
            if (seen.length === 1) void firstGate.then(emit)
            else queueMicrotask(emit)
          },
        }
      },
    }
    const shell = makeShell(port, [], 2000)
    const first = shell.consult(input({ consultId: 'a' }))
    const second = shell.consult(input({ consultId: 'b' }))
    try {
      await waitFor(() => seen.length === 1)
      expect(ensures).toBe(1)
      releaseFirst()
      const [firstReply, secondReply] = await Promise.all([first, second])
      expect(firstReply).toMatchObject({ ok: true, text: 'ANSWER' })
      expect(secondReply).toMatchObject({ ok: true, text: 'ANSWER' })
      expect(ensures).toBe(2)
      expect(seen).toHaveLength(2)
    } finally {
      releaseFirst()
      shell.dispose()
    }
  })

  it('Given 四个不同线程的 consult，When 并发，Then 同时最多三个值班回合，第四个等槽位', async () => {
    let releaseTurns!: () => void
    const gate = new Promise<void>((resolve) => { releaseTurns = resolve })
    const ensured: DutyAgentEnsureInput[] = []
    const port: DutyAgentPort = {
      async ensure(entry) {
        ensured.push(entry)
        let listener: ((event: DutyConsultEvent) => void) | undefined
        return {
          id: entry.id,
          onEvent: (fn) => { listener = fn; return () => { listener = undefined } },
          followup: (message) => {
            void gate.then(() => {
              for (const step of turn(message.id, 'ANSWER', 'completed')) listener?.(step.event)
            })
          },
        }
      },
    }
    const shell = makeShell(port, [], 2000)
    const pending = ['a', 'b', 'c', 'd'].map(key => shell.consult(input({ consultId: key, threadKey: `session-${key}` })))
    try {
      await waitFor(() => ensured.length === 3)
      await Promise.resolve()
      await Promise.resolve()
      expect(ensured).toHaveLength(3)
      releaseTurns()
      await Promise.all(pending)
      expect(ensured).toHaveLength(4)
    } finally {
      releaseTurns()
      shell.dispose()
    }
  })

  it('Given consult 后续 owner 轮，When 后续轮到达，Then 不把 owner 文本当成本 consult 回答', async () => {
    const script: ScriptFactory = messageId => [
      ...turn(messageId, 'CONSULT-ANSWER', 'completed'),
      { delayMs: 0, event: { type: 'turn/start', turn: 2 } },
      { delayMs: 0, event: { type: 'user/message', id: 'owner-message' } },
      { delayMs: 0, event: { type: 'assistant/message', turn: 2, content: [{ type: 'text', text: 'OWNER-ANSWER' }] } },
      { delayMs: 0, event: { type: 'turn/end', turn: 2, reason: 'completed' } },
    ]
    const port = new ScriptedPort(script)
    disposers.push(() => { port.dispose() })
    const reply = await makeShell(port).consult(input())
    expect(reply).toMatchObject({ ok: true, text: 'CONSULT-ANSWER' })
  })

  it('Given 本轮 blocked 或超时，When 无可用答复，Then 明确失败码且不回旧文本', async () => {
    const blockedPort = new ScriptedPort(messageId => [
      { delayMs: 0, event: { type: 'turn/start', turn: 1 } },
      { delayMs: 0, event: { type: 'user/message', id: messageId } },
      { delayMs: 0, event: { type: 'turn/end', turn: 1, reason: 'blocked' } },
    ])
    const timeoutPort = new ScriptedPort(() => [])
    disposers.push(() => { blockedPort.dispose() })
    disposers.push(() => { timeoutPort.dispose() })
    expect(await makeShell(blockedPort).consult(input())).toMatchObject({ ok: false, failure: 'blocked' })
    expect(await makeShell(timeoutPort, [], 10).consult(input())).toMatchObject({ ok: false, failure: 'timeout' })
  })

  it('Given ask pending，When owner 稍后作答续跑，Then onOwnerAnswer 收到后续结论', async () => {
    const answers: unknown[] = []
    const script: ScriptFactory = messageId => [
      { delayMs: 0, event: { type: 'turn/start', turn: 1 } },
      { delayMs: 0, event: { type: 'user/message', id: messageId } },
      { delayMs: 0, event: { type: 'tool/result', callId: 'ask-1', pending: true, toolName: 'ask_user_question' } },
      { delayMs: 0, event: { type: 'assistant/message', turn: 1, content: [{ type: 'text', text: 'PENDING-OWNER' }] } },
      { delayMs: 0, event: { type: 'turn/end', turn: 1, reason: 'completed' } },
      { delayMs: 20, event: { type: 'turn/start', turn: 2 } },
      { delayMs: 0, event: { type: 'user/message', id: 'owner-answer', questionReplyCallId: 'ask-1' } },
      { delayMs: 0, event: { type: 'assistant/message', turn: 2, content: [{ type: 'text', text: 'FINAL-AFTER-ANSWER' }] } },
      { delayMs: 0, event: { type: 'turn/end', turn: 2, reason: 'completed' } },
    ]
    const port = new ScriptedPort(script)
    disposers.push(() => { port.dispose() })
    const shell = new DutyShell({
      self: 'cfo',
      agentPort: port,
      archivedIds: () => [],
      timeoutMs: 200,
      onOwnerAnswer: (answer) => { answers.push(answer) },
    })
    const reply = await shell.consult(input())
    expect(reply).toMatchObject({ ok: true, text: 'PENDING-OWNER' })
    await waitFor(() => answers.length === 1)
    expect(answers).toHaveLength(1)
    expect(answers[0]).toMatchObject({
      from: 'ceo',
      to: 'cfo',
      threadKey: 'session-1234567890',
      consultId: 'consult-1',
      text: 'FINAL-AFTER-ANSWER',
    })
  })

  it('Given 目标不是本席位或 from 非角色，Then invalid 且不打开会话', async () => {
    const port = new ScriptedPort(messageId => turn(messageId, 'ANSWER', 'completed'))
    disposers.push(() => { port.dispose() })
    const shell = makeShell(port)
    expect(await shell.consult(input({ to: 'coo' }))).toMatchObject({ ok: false, failure: 'invalid' })
    expect(await shell.consult(input({ from: 'not-a-role' }))).toMatchObject({ ok: false, failure: 'invalid' })
    expect(port.ensured).toHaveLength(0)
  })

  // 负例留证 2026-12-20：BUG-823 —— watchOwnerAnswer 单槽覆写同轮连续 steer 的两个答复，且无 dispose() 清理监听（红）。
  it('BUG-823: 同轮连续 steer 两个 questionReplyCallId 均回投，且 dispose() 卸载悬留监听', async () => {
    const answers: Array<{ readonly questionCallId?: string; readonly text?: string }> = []
    let stopped = 0
    const listeners = new Set<(event: DutyConsultEvent) => void>()
    const fakeAgent: DutyAgentSession = {
      id: SessionId('duty-823-g1'),
      onEvent: (listener) => {
        listeners.add(listener)
        return () => {
          if (listeners.delete(listener)) stopped += 1
        }
      },
      followup: (message) => {
        queueMicrotask(() => {
          for (const event of [
            { type: 'turn/start' as const, turn: 1 },
            { type: 'user/message' as const, id: message.id },
            { type: 'tool/result' as const, callId: 'ask-1', pending: true, toolName: 'ask_user_question' },
            { type: 'tool/result' as const, callId: 'ask-2', pending: true, toolName: 'ask_user_question' },
            { type: 'assistant/message' as const, turn: 1, content: [{ type: 'text', text: 'NEED-OWNER' }] },
            { type: 'turn/end' as const, turn: 1, reason: 'completed' },
          ]) for (const l of [...listeners]) l(event)
        })
      },
    }
    const shell = new DutyShell({
      self: 'cfo',
      agentPort: { ensure: async () => fakeAgent },
      archivedIds: () => [],
      timeoutMs: 200,
      onOwnerAnswer: (answer) => { answers.push(answer) },
    })
    await shell.consult(input())
    for (const event of [
      { type: 'turn/start' as const, turn: 2 },
      { type: 'user/message' as const, id: 'r1', questionReplyCallId: 'ask-1' },
      { type: 'user/message' as const, id: 'r2', questionReplyCallId: 'ask-2' },
      { type: 'assistant/message' as const, turn: 2, content: [{ type: 'text', text: 'BOTH-DONE' }] },
      { type: 'turn/end' as const, turn: 2, reason: 'completed' },
    ]) for (const l of [...listeners]) l(event)
    expect(answers.map(a => a.questionCallId).sort()).toEqual(['ask-1', 'ask-2'])
    expect(listeners.size).toBe(0)

    await shell.consult(input({ consultId: 'consult-2' }))
    expect(listeners.size).toBe(1)
    const stoppedBeforeDispose = stopped
    shell.dispose()
    expect(listeners.size).toBe(0)
    expect(stopped).toBe(stoppedBeforeDispose + 1)
  })

  // 负例留证 2026-12-22：BUG-973 —— 同线程排队等待 previous 时 abort 挂起；唤醒瞬间 abort 泄漏槽位死锁。
  it('BUG-973：同线程排队 abort 立即返回 aborted 且不阻塞后续正常请求', async () => {
    let releaseFirst!: () => void
    let started = 0
    const port = {
      ensure: async () => ({
        id: SessionId('duty-973-g1'),
        onEvent: () => () => {},
        followup: () => {
          started += 1
        },
      }),
    }
    const listeners: Array<(event: DutyConsultEvent) => void> = []
    const realPort = {
      ensure: async () => ({
        id: SessionId('duty-973-g1'),
        onEvent: (listener: (event: DutyConsultEvent) => void) => {
          listeners.push(listener)
          return () => {
            const idx = listeners.indexOf(listener)
            if (idx !== -1) listeners.splice(idx, 1)
          }
        },
        followup: (message: { id: string }) => {
          started += 1
          const current = started
          if (current === 1) {
            releaseFirst = () => {
              for (const l of [...listeners]) {
                l({ type: 'turn/start', turn: 1 })
                l({ type: 'user/message', id: message.id })
                l({ type: 'assistant/message', turn: 1, content: [{ type: 'text', text: 'FIRST' }] })
                l({ type: 'turn/end', turn: 1, reason: 'completed' })
              }
            }
          } else {
            queueMicrotask(() => {
              for (const l of [...listeners]) {
                l({ type: 'turn/start', turn: current })
                l({ type: 'user/message', id: message.id })
                l({ type: 'assistant/message', turn: current, content: [{ type: 'text', text: 'THIRD' }] })
                l({ type: 'turn/end', turn: current, reason: 'completed' })
              }
            })
          }
        },
      }),
    }
    void port
    const shell = new DutyShell({ self: 'cfo', agentPort: realPort, archivedIds: () => [], timeoutMs: 2000 })
    const p1 = shell.consult(input({ consultId: 'c1' }))
    await waitFor(() => started === 1)
    const ac = new AbortController()
    const p2 = shell.consult(input({ consultId: 'c2' }), ac.signal)
    ac.abort()
    const r2 = await p2
    expect(r2).toMatchObject({ ok: false, failure: 'aborted' })
    const p3 = shell.consult(input({ consultId: 'c3' }))
    releaseFirst()
    expect(await p1).toMatchObject({ ok: true, text: 'FIRST' })
    expect(await p3).toMatchObject({ ok: true, text: 'THIRD' })
  })
})

// Small compile-time usage anchor for the reply union without environment casts.
const _replyShape: DutyConsultReply = { ok: false, failure: 'invalid' }
void _replyShape

describe('W1-S4：DutyConsultReply 判别联合互斥形状', () => {
  it('成功回执必带 text 且不含 failure；失败回执必带 failure 且不含 text', async () => {
    const okPort = new ScriptedPort(messageId => turn(messageId, 'UNION-OK', 'completed'))
    const failPort = new ScriptedPort(messageId => [
      { delayMs: 0, event: { type: 'turn/start', turn: 1 } },
      { delayMs: 0, event: { type: 'user/message', id: messageId } },
      { delayMs: 0, event: { type: 'turn/end', turn: 1, reason: 'blocked' } },
    ])
    try {
      const okReply = await makeShell(okPort).consult(input({ consultId: 'u-ok' }))
      expect(okReply.ok).toBe(true)
      if (okReply.ok) {
        expect(okReply.text).toBe('UNION-OK')
        expect('failure' in okReply).toBe(false)
      }
      const failReply = await makeShell(failPort).consult(input({ consultId: 'u-fail' }))
      expect(failReply.ok).toBe(false)
      if (!failReply.ok) {
        expect(failReply.failure).toBe('blocked')
        expect('text' in failReply).toBe(false)
      }
    } finally {
      okPort.dispose()
      failPort.dispose()
    }
  })
})

// 负例留证 2026-12-21：BUG-916 —— DutyShell.consult 在已 abort 的 signal 下仍先 ensure（打开/恢复值班会话）。
describe('BUG-916：已 abort 的 consult 不先 ensure', () => {
  it('BUG-916：已 abort 的 signal → failure=aborted 且 ensure 不被调用', async () => {
    let ensures = 0
    const port: DutyAgentPort = {
      async ensure() {
        ensures += 1
        return { id: SessionId('duty-x'), onEvent: () => () => {}, followup: () => {} }
      },
    }
    const shell = new DutyShell({ self: 'cfo', agentPort: port, archivedIds: () => [] })
    const ac = new AbortController()
    ac.abort()
    const reply = await shell.consult(input(), ac.signal)
    expect(reply.failure).toBe('aborted')
    expect(ensures).toBe(0)
    shell.dispose()
  })
})

// 负例留证 2026-12-22：BUG-933 —— DutyShell 排队中的 consult abort 后仍等队头（最长 30min），不看 signal。
describe('BUG-933：排队中 abort 立即以 aborted 结束', () => {
  it('BUG-933：maxConcurrent=1 且前序占槽时，排队 abort 立即 settle 为 aborted 且不 ensure', async () => {
    let ensures = 0
    let releaseFirst!: () => void
    const holdFirst = new Promise<void>((resolve) => { releaseFirst = resolve })
    const port: DutyAgentPort = {
      async ensure(input) {
        ensures += 1
        if (ensures === 1) await holdFirst
        return { id: input.id, onEvent: () => () => {}, followup: () => {} }
      },
    }
    const shell = new DutyShell({ self: 'cfo', agentPort: port, archivedIds: () => [], timeoutMs: 200, maxConcurrent: 1 })
    const first = shell.consult(input({ consultId: 'consult-933-a', threadKey: 'session-933-a' }))
    const ac = new AbortController()
    const second = shell.consult(input({ consultId: 'consult-933-b', threadKey: 'session-933-b' }), ac.signal)
    try {
      await waitFor(() => ensures === 1)
      await Promise.resolve()
      await Promise.resolve()
      ac.abort()
      // 前序仍被 holdFirst 卡着（没释放槽位）：second 能在它之前 settle，才算「排队 abort 立即生效」。
      let raceTimer: ReturnType<typeof setTimeout> | undefined
      const raced = await Promise.race([
        second,
        new Promise<'timeout'>((resolve) => { raceTimer = setTimeout(() => { resolve('timeout') }, 2000) }),
      ])
      if (raceTimer !== undefined) clearTimeout(raceTimer)
      expect(raced).toMatchObject({ ok: false, failure: 'aborted' })
      expect(ensures).toBe(1)
    } finally {
      releaseFirst()
      await Promise.allSettled([first, second])
      shell.dispose()
    }
  })
})

// 负例留证 2026-12-23：BUG-1082 —— 中止不 cancel 底层 turn、dispose 后仍受理 consult、watchOwnerAnswer 监听永久泄漏。
describe('BUG-1082：DutyShell abort 取消底层 turn、dispose 门卫与 watchOwnerAnswer 清理', () => {
  it('BUG-1082：中止时调用 agent.abort；dispose() 后拒绝新 consult 并中止在途请求', async () => {
    const aborts: string[] = []
    let ensures = 0
    let followups = 0
    const port: DutyAgentPort = {
      async ensure(entry) {
        ensures += 1
        return {
          id: entry.id,
          onEvent: () => () => {},
          followup: () => { followups += 1 },
          abort: (reason: string) => { aborts.push(reason) },
        }
      },
    }
    const shell = new DutyShell({ self: 'cfo', agentPort: port, archivedIds: () => [], timeoutMs: 5000 })
    const ac = new AbortController()
    const inFlight = shell.consult(input({ consultId: 'c-1082-a', threadKey: 't-1082-a' }), ac.signal)
    await waitFor(() => followups === 1)
    ac.abort()
    expect(await inFlight).toMatchObject({ ok: false, failure: 'aborted' })
    expect(aborts.length).toBeGreaterThan(0)

    const duringDispose = shell.consult(input({ consultId: 'c-1082-b', threadKey: 't-1082-b' }))
    await waitFor(() => followups === 2)
    shell.dispose()
    expect(await duringDispose).toMatchObject({ ok: false, failure: 'aborted' })
    const abortsAfterDispose = aborts.length
    expect(abortsAfterDispose).toBeGreaterThan(1)

    const ensuresBefore = ensures
    const afterDispose = await shell.consult(input({ consultId: 'c-1082-c', threadKey: 't-1082-c' }))
    expect(afterDispose).toMatchObject({ ok: false, failure: 'aborted' })
    expect(ensures).toBe(ensuresBefore)
  })

  it('BUG-1082：超时触发 agent.abort；watchOwnerAnswer 支持 TTL 过期与上限淘汰', async () => {
    const aborts: string[] = []
    const listeners = new Set<(event: DutyConsultEvent) => void>()
    let mode: 'hang' | 'ask' = 'hang'
    let askSeq = 0
    const port: DutyAgentPort = {
      async ensure(entry) {
        return {
          id: entry.id,
          onEvent: (listener) => {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
          },
          followup: (message) => {
            if (mode === 'hang') return
            askSeq += 1
            const callId = `ask-${String(askSeq)}`
            queueMicrotask(() => {
              for (const event of [
                { type: 'turn/start' as const, turn: askSeq },
                { type: 'user/message' as const, id: message.id },
                { type: 'tool/result' as const, callId, pending: true, toolName: 'ask_user_question' },
                { type: 'assistant/message' as const, turn: askSeq, content: [{ type: 'text', text: 'WAIT' }] },
                { type: 'turn/end' as const, turn: askSeq, reason: 'completed' },
              ]) for (const l of [...listeners]) l(event)
            })
          },
          abort: (reason: string) => { aborts.push(reason) },
        }
      },
    }
    const shell = new DutyShell({
      self: 'cfo',
      agentPort: port,
      archivedIds: () => [],
      timeoutMs: 30,
      ownerAnswerTtlMs: 80,
      maxOwnerAnswerWatchers: 2,
      onOwnerAnswer: () => {},
    })
    try {
      expect(await shell.consult(input({ consultId: 'c-1082-to', threadKey: 't-to' }))).toMatchObject({ ok: false, failure: 'timeout' })
      expect(aborts).toContain('duty consult timed out')

      mode = 'ask'
      await shell.consult(input({ consultId: 'c-ask-1', threadKey: 't-ask-1' }))
      await shell.consult(input({ consultId: 'c-ask-2', threadKey: 't-ask-2' }))
      expect(listeners.size).toBe(2)
      await shell.consult(input({ consultId: 'c-ask-3', threadKey: 't-ask-3' }))
      expect(listeners.size).toBe(2)
      await waitFor(() => listeners.size === 0)
      expect(listeners.size).toBe(0)
    } finally {
      shell.dispose()
    }
  })
})
