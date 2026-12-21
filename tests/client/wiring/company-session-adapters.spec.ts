import type { SessionFollowFrame } from '@deepseek-ai/dsh-api-session-controller/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it } from 'vitest'
import { createCompanySessionAdapters, createLeadLookup } from '../../../packages/company-pack/src/client/contract/company-session-adapters.ts'

const sessionId = (value: string): SessionId => value as SessionId

const lead = sessionId('lead-session')
const child = sessionId('child-session')
const event = {
  type: 'team/task',
  seq: 7,
  time: 1_800_000_000_000,
  data: {
    teamId: 'team-1',
    task: { id: 'task-1', revision: 1, subject: '核对续费', status: 'in_progress', ownerId: 'member-1' },
  },
} as const

function sessionFrame(frame: SessionFollowFrame): SessionFollowFrame {
  return frame
}

function collect<T>(source: AsyncIterable<T>): Promise<T[]> {
  return (async () => {
    const values: T[] = []
    for await (const value of source) values.push(value)
    return values
  })()
}

describe('company session adapters', () => {
  it('routes child streams to the Lead and maps only durable history/events', async () => {
    const lookups: SessionId[] = []
    const requests: Array<{ readonly address: { readonly kind: 'session'; readonly sessionId: SessionId }; readonly signal: AbortSignal }> = []
    const frames = [
      sessionFrame({
        type: 'snapshot',
        header: { version: 1, id: lead, createdAt: 0, isSeeded: false },
        cursor: 7,
        records: [{ type: 'event', event }],
        hasMore: false,
        projections: { asOfSeq: 7, values: {} },
      }),
      sessionFrame({ type: 'event', event: { ...event, seq: 8, time: event.time + 1 } }),
      sessionFrame({
        type: 'assistant-stream',
        frame: { type: 'start', attemptId: 'attempt-1', revision: 1, startedAfterSeq: 8, turn: 1, step: 1 } as never,
      }),
    ]
    const remote = {
      follow(
        request: { readonly address: { readonly kind: 'session'; readonly sessionId: SessionId } },
        signal: AbortSignal,
      ) {
        requests.push({ address: request.address, signal })
        return (async function* () { yield* frames })()
      },
    }
    const sessions = {
      subagentAddress(id: SessionId) {
        lookups.push(id)
        return id === child
          ? { parentSessionId: lead, childSessionId: child, mode: 'continuable' as const }
          : undefined
      },
    }
    const adapters = createCompanySessionAdapters(sessions, remote as never)
    const signal = new AbortController().signal

    expect(adapters.leadOf(child)).toBe(lead)
    expect(adapters.leadOf(lead)).toBe(lead)
    expect(lookups).toEqual([child, lead, lead])
    lookups.length = 0

    const stream = adapters.follow(child, signal)
    expect(lookups, 'lead resolution remains lazy until the stream is consumed').toEqual([])
    expect(requests, 'remote follow opens only when the stream is consumed').toEqual([])
    await expect(collect(stream)).resolves.toEqual([
      { kind: 'history', events: [event] },
      { kind: 'event', event: { ...event, seq: 8, time: event.time + 1 } },
    ])
    expect(lookups).toEqual([child, lead])
    expect(requests).toEqual([{ address: { kind: 'session', sessionId: lead }, signal }])
  })

  // 负例留证 2026-12-07：BUG-601 —— createLeadLookup 仅跳 1 层时 depth-2 worker 返回 vp-eng 而非根 lead 红；循环防环回溯后绿。
  it('BUG-601：createLeadLookup 沿父链回溯到任意深度根 Lead（depth >= 2）并对环状引用安全收敛', () => {
    const vp = sessionId('vp-eng-depth1')
    const worker = sessionId('worker-depth2')
    const cycA = sessionId('cycle-a')
    const cycB = sessionId('cycle-b')
    const selfLoop = sessionId('self-loop')
    const parents = new Map<SessionId, SessionId>([
      [worker, vp],
      [vp, lead],
      [cycA, cycB],
      [cycB, cycA],
      [selfLoop, selfLoop],
    ])
    const sessions = {
      subagentAddress(id: SessionId) {
        const parentSessionId = parents.get(id)
        return parentSessionId === undefined
          ? undefined
          : { parentSessionId, childSessionId: id, mode: 'continuable' as const }
      },
    }
    const leadOf = createLeadLookup(sessions)
    expect(leadOf(worker)).toBe(lead)
    expect(leadOf(vp)).toBe(lead)
    expect(leadOf(lead)).toBe(lead)
    expect(leadOf(selfLoop)).toBe(selfLoop)
    // 环状父链不能死循环，必须稳定终止
    expect([cycA, cycB]).toContain(leadOf(cycA))
  })
})

// 负例留证 2026-12-21：BUG-899 —— companyFrames 丢 follow 快照的 hasMore（窗口外审批/问询静默消失）。
describe('BUG-899：snapshot hasMore 透传', () => {
  it('BUG-899：hasMore=true 的 snapshot → history 帧带 hasMore', async () => {
    const frames = [sessionFrame({
      type: 'snapshot',
      header: { version: 1, id: lead, createdAt: 0, isSeeded: false },
      cursor: 1,
      records: [{ type: 'event', event }],
      hasMore: true,
      projections: { asOfSeq: 1, values: {} },
    })]
    const remote = {
      follow() {
        return Object.assign((async function* () { yield* frames })(), { send() {}, end() {}, dispose() {} })
      },
    }
    const adapters = createCompanySessionAdapters({ subagentAddress: () => undefined }, remote)
    const got = await collect(adapters.follow(lead, new AbortController().signal))
    expect(got).toHaveLength(1)
    expect(got[0]).toMatchObject({ kind: 'history', hasMore: true })
  })
})
