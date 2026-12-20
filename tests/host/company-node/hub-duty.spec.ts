// 负例留证 2026-12-19：hub-duty 拉取失败固定 100ms 无退避紧循环刷屏（BUG-763）；
//   引入有上限指数退避并在恢复后归零、stop 即刻中断等待后绿。
// 负例留证 2026-12-20：BUG-791 —— postHubNotice 5xx 一次就丢关键回执；加有界重试后用同 dedupKey 送达。
// 负例留证 2026-12-20：BUG-793 —— notice handler 返回 false 时 worker 仍推进 cursor，坏 inbox 下通知被跳。
// 负例留证 2026-12-20：BUG-777 —— Hub 实例身份变化（换库）后 seq 回退会吞新通知；用持久 hubInstanceId 检测纪元后红→绿。
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

describe('hub-duty 边界/校验分支', () => {
  it('rejects empty seat, token or hubUrl at start', () => {
    const base = { seat: 'ceo', hubUrl: 'http://hub.local', token: 'tok', consult: async () => ({ ok: true }) }
    expect(() => startHubDutyWorker({ ...base, seat: '' })).toThrow(/needs seat/)
    expect(() => startHubDutyWorker({ ...base, token: '' })).toThrow(/needs seat/)
    expect(() => startHubDutyWorker({ ...base, hubUrl: '' })).toThrow(/needs seat/)
  })

  it('BUG-791: postHubNotice retries a transient 5xx and delivers the same notice', async () => {
    const { postHubNotice } = await import('../../../packages/company-pack/src/host/company-node/hub-duty.ts')
    let calls = 0
    const ok = await postHubNotice({
      hubUrl: 'http://hub.local', token: 'tok', to: 'cfo', threadKey: 't1', body: 'B', dedupKey: 'd1',
      fetchImpl: async () => {
        calls += 1
        if (calls === 1) return new Response('nope', { status: 503 })
        return new Response(JSON.stringify({ ok: true, message: {
          id: 'm-retry', seq: 2, fromSeat: 'ceo', toSeat: 'cfo', threadKey: 't1', kind: 'notice',
          state: 'sent', body: 'B', createdAt: 1, updatedAt: 1,
        } }), { status: 200 })
      },
    })
    expect(calls).toBe(2)
    expect(ok.id).toBe('m-retry')
  })

  it('postHubNotice sends dedupKey/parentId and surfaces HTTP/invalid responses', async () => {
    const { postHubNotice } = await import('../../../packages/company-pack/src/host/company-node/hub-duty.ts')
    let body: Record<string, unknown> | undefined
    const ok = await postHubNotice({
      hubUrl: 'http://hub.local/',
      token: 'tok',
      to: 'cfo',
      threadKey: 't1',
      body: 'B',
      parentId: 'p1',
      dedupKey: 'd1',
      fetchImpl: async (_url, init) => {
        body = JSON.parse(init.body ?? '{}') as Record<string, unknown>
        return new Response(JSON.stringify({
          ok: true,
          message: {
            id: 'm1', seq: 1, fromSeat: 'ceo', toSeat: 'cfo', threadKey: 't1', kind: 'notice',
            state: 'sent', body: 'B', createdAt: 1, updatedAt: 1,
          },
        }), { status: 200 })
      },
    })
    expect(ok.id).toBe('m1')
    expect(body).toMatchObject({ parentId: 'p1', dedupKey: 'd1' })

    await expect(postHubNotice({
      hubUrl: 'http://hub.local', token: 'tok', to: 'cfo', threadKey: 't1', body: 'B',
      fetchImpl: async () => new Response('nope', { status: 500 }),
    })).rejects.toThrow(/Hub notice failed: HTTP 500/)

    await expect(postHubNotice({
      hubUrl: 'http://hub.local', token: 'tok', to: 'cfo', threadKey: 't1', body: 'B',
      fetchImpl: async () => new Response('null', { status: 200 }),
    })).rejects.toThrow(/Hub message response is invalid/)

    await expect(postHubNotice({
      hubUrl: 'http://hub.local', token: 'tok', to: 'cfo', threadKey: 't1', body: 'B',
      fetchImpl: async () => new Response('{"ok":false}', { status: 200 }),
    })).rejects.toThrow(/Hub message response is invalid/)

    await expect(postHubNotice({
      hubUrl: 'http://hub.local', token: 'tok', to: 'cfo', threadKey: 't1', body: 'B',
      fetchImpl: async () => new Response('{"ok":true,"message":[]}', { status: 200 }),
    })).rejects.toThrow(/Hub message response is invalid/)
  })
  it('BUG-793: notice handler returning false keeps the cursor and retries', async () => {
    store.postNotice({ from: 'cfo', to: 'ceo', threadKey: 't-retry', body: 'NOTICE-FOR-RETRY' })
    let attempts = 0
    const seen: string[] = []
    const worker = startHubDutyWorker({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', pollWaitMs: 100,
      consult: async () => ({ ok: true, text: 'SHOULD-NOT-RUN' }),
      notice: (message) => {
        attempts += 1
        if (attempts === 1) return false
        seen.push(message.id)
        return true
      },
    })
    try {
      await waitFor(() => seen.length === 1)
      expect(attempts).toBeGreaterThan(1)
    } finally {
      await worker.stop()
    }
  })

  it('BUG-791: durable outbox keeps a failed notice and a later flush delivers it with the same dedupKey', async () => {
    const { flushHubNoticeOutbox, postHubNoticeDurably } = await import('../../../packages/company-pack/src/host/company-node/hub-duty.ts')
    const { readHubNoticeOutbox } = await import('../../../packages/company-pack/src/host/company-node/hub-notice-outbox.ts')
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-outbox-'))
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    try {
      await expect(postHubNoticeDurably({
        workspace, hubUrl: 'http://hub.local', token: 'tok', to: 'cfo', threadKey: 't-outbox', body: 'BODY',
        dedupKey: 'outbox-1', retryDelaysMs: [],
        fetchImpl: async () => new Response('nope', { status: 503 }),
      })).rejects.toThrow('HTTP 503')
      expect(readHubNoticeOutbox(workspace).map(entry => entry.dedupKey)).toEqual(['outbox-1'])
      let sentBody = ''
      const delivered = await flushHubNoticeOutbox({
        workspace, hubUrl: 'http://hub.local', hubToken: 'tok',
        fetchImpl: async (_url, init) => {
          sentBody = init.body ?? ''
          return new Response(JSON.stringify({ ok: true, message: {
            id: 'm-outbox', seq: 1, fromSeat: 'ceo', toSeat: 'cfo', threadKey: 't-outbox', kind: 'notice',
            state: 'sent', body: 'BODY', createdAt: 1, updatedAt: 1,
          } }), { status: 200 })
        },
      })
      expect(delivered).toBe(1)
      expect(readHubNoticeOutbox(workspace)).toEqual([])
      expect(JSON.parse(sentBody)).toMatchObject({ dedupKey: 'outbox-1', threadKey: 't-outbox', body: 'BODY' })
    } finally {
      rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('BUG-777: Hub /messages carries a persistent instance id for epoch detection', async () => {
    const notice = store.postNotice({ from: 'cfo', to: 'ceo', threadKey: 't-instance', body: 'PROBE' })
    const res = await fetch(`${server.url}/messages?since=0&wait=0`, {
      headers: { authorization: 'Bearer ceo-token' },
    })
    const body = await res.json() as { readonly messages?: readonly { readonly id?: string; readonly hubInstanceId?: string }[] }
    expect(body.messages?.find(item => item.id === notice.id)?.hubInstanceId).toBe(store.instanceId)
    const other = new HubStore({ dbPath: ':memory:', companyId: 'co' })
    expect(other.instanceId).not.toBe(store.instanceId)
    other.close()
  })

})
