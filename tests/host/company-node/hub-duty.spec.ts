// 负例留证 2026-12-19：hub-duty 拉取失败固定 100ms 无退避紧循环刷屏（BUG-763）；
//   引入有上限指数退避并在恢复后归零、stop 即刻中断等待后绿。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HubStore } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer, type HubServerHandle } from '../../../packages/company-pack/src/host/hub/hub-server.ts'
import type { DutyConsultInput } from '../../../packages/company-pack/src/host/company-node/duty-shell.ts'
import { hubDutyRetryDelayMs, startHubDutyWorker } from '../../../packages/company-pack/src/host/company-node/hub-duty.ts'

let store: HubStore
let server: HubServerHandle

beforeEach(async () => {
  store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
  server = await startHubServer({ store, adminToken: 'admin-secret', port: 0 })
  store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
  store.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
})

afterEach(async () => {
  await server.close()
  store.close()
})

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error('condition not met before timeout')
}

describe('S2 Hub duty worker', () => {
  it('claims a pending consult, runs DutyShell.consult, and posts its result', async () => {
    const first = store.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 'thread-1', prompt: 'Q' })
    const seen: DutyConsultInput[] = []
    const worker = startHubDutyWorker({
      seat: 'cfo', hubUrl: server.url, token: 'cfo-token', pollWaitMs: 100,
      consult: async (input) => {
        seen.push(input)
        return { ok: true, text: 'ANSWER', generation: 1, sessionId: 'duty-session' }
      },
    })
    try {
      await waitFor(() => store.getMessage(first.id, 'ceo').state === 'done')
      expect(seen).toEqual([{ consultId: first.id, from: 'ceo', to: 'cfo', threadKey: 'thread-1', prompt: 'Q' }])
      expect(store.getMessage(first.id, 'ceo').result?.text).toBe('ANSWER')
    } finally {
      await worker.stop()
    }
  })

  it('recovers leftover claimed messages as failed and does not rerun them', async () => {
    const first = store.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 'thread-1', prompt: 'Q' })
    store.claimMessage(first.id, 'cfo', 'old-worker')
    let calls = 0
    const worker = startHubDutyWorker({
      seat: 'cfo', hubUrl: server.url, token: 'cfo-token', pollWaitMs: 100,
      consult: async () => { calls += 1; return { ok: true, text: 'SHOULD-NOT-RUN' } },
    })
    try {
      await waitFor(() => store.getMessage(first.id, 'ceo').state === 'failed')
      const failed = store.getMessage(first.id, 'ceo')
      expect(failed.result?.diagnostic).toMatch(/worker restarted/)
      expect(calls).toBe(0)
    } finally {
      await worker.stop()
    }
  })

  it('delivers Hub notices through the notice callback without running a consult', async () => {
    store.postNotice({
      from: 'cfo', to: 'ceo', threadKey: 'thread-1', body: 'OWNER-ANSWER',
      parentId: 'consult-1', dedupKey: 'notice:consult-1:ask-1',
    })
    const notices: string[] = []
    let consults = 0
    const worker = startHubDutyWorker({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', pollWaitMs: 100,
      consult: async () => { consults += 1; return { ok: true, text: 'SHOULD-NOT-RUN' } },
      notice: (message) => { notices.push(message.body) },
    })
    try {
      await waitFor(() => notices.length === 1)
      expect(notices).toEqual(['OWNER-ANSWER'])
      expect(consults).toBe(0)
    } finally {
      await worker.stop()
    }
  })

  it('BUG-763：连续拉取失败按指数退避增长、恢复后归零，且 stop 可立即中断长退避等待', async () => {
    expect(hubDutyRetryDelayMs(1, 100, 5000)).toBe(100)
    expect(hubDutyRetryDelayMs(2, 100, 5000)).toBe(200)
    expect(hubDutyRetryDelayMs(3, 100, 5000)).toBe(400)
    expect(hubDutyRetryDelayMs(10, 100, 5000)).toBe(5000)
    expect(hubDutyRetryDelayMs(2000, 0, 5000)).toBe(0)

    const timestamps: number[] = []
    let pollStep = 0
    const backoffWorker = startHubDutyWorker({
      seat: 'ceo',
      hubUrl: 'http://hub.invalid',
      token: 'ceo-token',
      pollWaitMs: 10,
      retryBaseMs: 30,
      retryMaxMs: 300,
      fetchImpl: async (url) => {
        if (url.endsWith('/messages/recover')) {
          return new Response(JSON.stringify({ ok: true, recovered: 0 }), { status: 200 })
        }
        pollStep += 1
        timestamps.push(Date.now())
        // Sequence: fail(1) -> fail(2) -> fail(3) -> ok(4) -> fail(5) -> fail(6)
        if (pollStep === 4) {
          return new Response(JSON.stringify({ ok: true, messages: [] }), { status: 200 })
        }
        throw new TypeError('fetch failed')
      },
      consult: async () => ({ ok: true, text: 'unused' }),
    })
    try {
      await waitFor(() => pollStep >= 6, 3000)
    } finally {
      await backoffWorker.stop()
    }
    const fail1to2 = (timestamps[1] ?? 0) - (timestamps[0] ?? 0) // base 30ms
    const fail2to3 = (timestamps[2] ?? 0) - (timestamps[1] ?? 0) // 2x = 60ms
    const fail3toOk4 = (timestamps[3] ?? 0) - (timestamps[2] ?? 0) // 4x = 120ms
    const fail5to6 = (timestamps[5] ?? 0) - (timestamps[4] ?? 0) // reset after ok4 -> base 30ms
    expect(fail2to3).toBeGreaterThanOrEqual(fail1to2 + 15)
    expect(fail3toOk4).toBeGreaterThanOrEqual(fail2to3 + 30)
    expect(fail5to6).toBeLessThan(fail3toOk4 - 30)

    let calls = 0
    const worker = startHubDutyWorker({
      seat: 'ceo',
      hubUrl: 'http://hub.invalid',
      token: 'ceo-token',
      pollWaitMs: 50,
      retryBaseMs: 5000,
      retryMaxMs: 5000,
      fetchImpl: async (url) => {
        if (url.endsWith('/messages/recover')) {
          return new Response(JSON.stringify({ ok: true, recovered: 0 }), { status: 200 })
        }
        calls += 1
        throw new TypeError('fetch failed')
      },
      consult: async () => ({ ok: true, text: 'unused' }),
    })
    await waitFor(() => calls >= 1)
    const start = Date.now()
    await worker.stop()
    expect(Date.now() - start).toBeLessThan(300)
  })
})
