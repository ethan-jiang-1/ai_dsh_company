// 负例留证 2026-12-19：hub-duty 拉取失败固定 100ms 无退避紧循环刷屏（BUG-763）；
//   引入有上限指数退避并在恢复后归零、stop 即刻中断等待后绿。
// 负例留证 2026-12-20：BUG-791 —— postHubNotice 5xx 一次就丢关键回执；加有界重试后用同 dedupKey 送达。
// 负例留证 2026-12-20：BUG-793 —— notice handler 返回 false 时 worker 仍推进 cursor，坏 inbox 下通知被跳。
// 负例留证 2026-12-20：BUG-777 —— Hub 实例身份变化（换库）后 seq 回退会吞新通知；用持久 hubInstanceId 检测纪元后红→绿。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

async function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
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

    vi.useFakeTimers()
    try {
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
        for (let step = 0; step < 80 && pollStep < 6; step += 1) {
          await vi.advanceTimersByTimeAsync(10)
        }
        expect(pollStep).toBeGreaterThanOrEqual(6)
      } finally {
        await backoffWorker.stop()
      }
      const fail1to2 = (timestamps[1] ?? 0) - (timestamps[0] ?? 0) // base 30ms
      const fail2to3 = (timestamps[2] ?? 0) - (timestamps[1] ?? 0) // 2x = 60ms
      const fail3toOk4 = (timestamps[3] ?? 0) - (timestamps[2] ?? 0) // 4x = 120ms
      const fail5to6 = (timestamps[5] ?? 0) - (timestamps[4] ?? 0) // reset after ok4 -> base 30ms
      expect(fail1to2).toBe(30)
      expect(fail2to3).toBe(60)
      expect(fail3toOk4).toBe(120)
      expect(fail5to6).toBe(30)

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
      for (let step = 0; step < 10 && calls < 1; step += 1) {
        await vi.advanceTimersByTimeAsync(0)
      }
      expect(calls).toBeGreaterThanOrEqual(1)
      const start = Date.now()
      let stopped = false
      const stopPromise = worker.stop().then(() => { stopped = true })
      await vi.advanceTimersByTimeAsync(0)
      expect(stopped).toBe(true)
      expect(Date.now() - start).toBe(0)
      if (stopped) await stopPromise
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('hub-duty 边界/校验分支', () => {
  it('rejects empty seat, token or hubUrl at start', () => {
    const base = { seat: 'ceo', hubUrl: 'http://hub.local', token: 'tok', consult: async () => ({ ok: true as const, text: '' }) }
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
      const queued = await postHubNoticeDurably({
        workspace, hubUrl: 'http://hub.local', token: 'tok', to: 'cfo', threadKey: 't-outbox', body: 'BODY',
        dedupKey: 'outbox-1', retryDelaysMs: [],
        fetchImpl: async () => new Response('nope', { status: 503 }),
      })
      // BUG-821：可重试 5xx 入队成功后返回 `{ delivery: 'queued' }`，不再抛出诱导调用方重复发请求。
      expect(queued).toMatchObject({ delivery: 'queued', dedupKey: 'outbox-1' })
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

  // 负例留证 2026-12-20：BUG-820 —— `options.notice` 抛错时 `handled` 仍为 true 跳过通知，
  //   `recover`/`claim`/`postResult` 瞬态失败不重试（红）。
  it('BUG-820：notice 抛错不推进 cursor，recover/claim/result 首次 503 后续自动重试', async () => {
    let recoverCalls = 0
    let claimCalls = 0
    let resultCalls = 0
    let noticeCalls = 0
    let consultDone = false
    const seen: string[] = []
    const worker = startHubDutyWorker({
      seat: 'ceo', hubUrl: 'http://hub.invalid', token: 'tok', pollWaitMs: 10, retryBaseMs: 10, retryMaxMs: 20,
      consult: async () => ({ ok: true, text: 'OK-ANSWER' }),
      fetchImpl: async (url) => {
        if (url.endsWith('/messages/recover')) {
          recoverCalls += 1
          return recoverCalls === 1
            ? new Response('down', { status: 503 })
            : new Response(JSON.stringify({ ok: true, recovered: 0 }), { status: 200 })
        }
        if (url.endsWith('/c-retry/claim')) {
          claimCalls += 1
          return claimCalls === 1
            ? new Response('down', { status: 503 })
            : new Response(JSON.stringify({ ok: true, message: { id: 'c-retry', seq: 2, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'consult', state: 'claimed', body: 'Q', createdAt: 1, updatedAt: 1 } }), { status: 200 })
        }
        if (url.endsWith('/c-retry/result')) {
          resultCalls += 1
          if (resultCalls === 1) return new Response('down', { status: 503 })
          consultDone = true
          return new Response(JSON.stringify({ ok: true, message: { id: 'c-retry', seq: 2, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'consult', state: 'done', body: 'Q', createdAt: 1, updatedAt: 1 } }), { status: 200 })
        }
        const since = Number(new URL(url).searchParams.get('since') ?? '0')
        const msgs = [
          { id: 'n-throw', seq: 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'notice', state: 'sent', body: 'B', createdAt: 1, updatedAt: 1 },
          { id: 'c-retry', seq: 2, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'consult', state: 'pending', body: 'Q', createdAt: 1, updatedAt: 1 },
        ].filter(item => item.seq > since)
        return new Response(JSON.stringify({ ok: true, hubInstanceId: 'hub-1', messages: msgs }), { status: 200 })
      },
      notice: (msg) => {
        noticeCalls += 1
        if (noticeCalls === 1) throw new Error('disk busy')
        seen.push(msg.id)
        return true
      },
    })
    try {
      await waitFor(() => recoverCalls >= 2 && seen.length === 1 && consultDone)
      expect(noticeCalls).toBe(2)
      expect(claimCalls).toBe(2)
      expect(resultCalls).toBe(2)
    } finally {
      await worker.stop()
    }
  })

  it('BUG-820：recover() 未成功前不拉取或认领新 consult，避免迟到 recover 误杀在途咨询', async () => {
    const events: string[] = []
    let recoverCalls = 0
    let done = false
    const worker = startHubDutyWorker({
      seat: 'ceo', hubUrl: 'http://hub.invalid', token: 'tok', pollWaitMs: 10, retryBaseMs: 10, retryMaxMs: 20,
      consult: async () => ({ ok: true, text: 'SAFE-ANSWER' }),
      fetchImpl: async (url) => {
        if (url.endsWith('/messages/recover')) {
          recoverCalls += 1
          events.push(`recover:${String(recoverCalls)}`)
          return recoverCalls === 1
            ? new Response('down', { status: 503 })
            : new Response(JSON.stringify({ ok: true, recovered: 0 }), { status: 200 })
        }
        if (url.endsWith('/c-safe/claim')) {
          events.push('claim')
          return new Response(JSON.stringify({ ok: true, message: { id: 'c-safe', seq: 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'consult', state: 'claimed', body: 'Q', createdAt: 1, updatedAt: 1 } }), { status: 200 })
        }
        if (url.endsWith('/c-safe/result')) {
          events.push('result')
          done = true
          return new Response(JSON.stringify({ ok: true, message: { id: 'c-safe', seq: 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'consult', state: 'done', body: 'Q', createdAt: 1, updatedAt: 1 } }), { status: 200 })
        }
        events.push('list')
        const since = Number(new URL(url).searchParams.get('since') ?? '0')
        const msgs = since < 1
          ? [{ id: 'c-safe', seq: 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'consult', state: 'pending', body: 'Q', createdAt: 1, updatedAt: 1 }]
          : []
        return new Response(JSON.stringify({ ok: true, hubInstanceId: 'hub-1', messages: msgs }), { status: 200 })
      },
    })
    try {
      await waitFor(() => done)
      expect(events.slice(0, 4)).toEqual(['recover:1', 'recover:2', 'list', 'claim'])
    } finally {
      await worker.stop()
    }
  })

  // 负例留证 2026-12-20：BUG-821 —— Hub 换库后活体 worker 未归零 cursor；4xx 毒丸被入 outbox；损坏 outbox 被清（红）。
  it('BUG-821：活体 worker 随顶层 hubInstanceId 变化重置 cursor，且 4xx 不入 outbox/损坏 outbox 拒覆写', async () => {
    const { flushHubNoticeOutbox, postHubNoticeDurably } = await import('../../../packages/company-pack/src/host/company-node/hub-duty.ts')
    const { enqueueHubNotice, readHubNoticeOutbox, readHubNoticeOutboxState } = await import('../../../packages/company-pack/src/host/company-node/hub-notice-outbox.ts')
    const { readFileSync, writeFileSync } = await import('node:fs')
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-outbox-821-'))
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    try {
      await expect(postHubNoticeDurably({
        workspace, hubUrl: 'http://hub.local', token: 'tok', to: 'cfo', threadKey: 't', body: 'B',
        dedupKey: 'bad-400', retryDelaysMs: [],
        fetchImpl: async () => new Response('bad', { status: 400 }),
      })).rejects.toThrow('HTTP 400')
      expect(readHubNoticeOutbox(workspace)).toEqual([])
      const queued = await postHubNoticeDurably({
        workspace, hubUrl: 'http://hub.local', token: 'tok', to: 'cfo', threadKey: 't', body: 'B',
        dedupKey: 'tmp-503', retryDelaysMs: [],
        fetchImpl: async () => new Response('down', { status: 503 }),
      })
      expect(queued).toMatchObject({ delivery: 'queued', dedupKey: 'tmp-503' })
      // flush 遇永久 4xx 毒丸时直接移除，不无限重试
      await flushHubNoticeOutbox({
        workspace, hubUrl: 'http://hub.local', hubToken: 'tok',
        fetchImpl: async () => new Response('bad', { status: 400 }),
      })
      expect(readHubNoticeOutbox(workspace)).toEqual([])
      // 损坏 outbox 文件 fail-closed，不静默清空覆写
      const outboxFile = join(workspace, '.dsh-company/collaboration-notice-outbox.json')
      writeFileSync(outboxFile, '{bad-json')
      expect(readHubNoticeOutboxState(workspace).kind).toBe('invalid')
      expect(enqueueHubNotice(workspace, {
        dedupKey: 'x', hubUrl: 'http://hub.local', to: 'cfo', threadKey: 't', body: 'B',
        createdAt: new Date().toISOString(), attempts: 0,
      })).toBe(false)
      expect(readFileSync(outboxFile, 'utf8')).toBe('{bad-json')
    } finally {
      rmSync(workspace, { recursive: true, force: true })
    }

    let step = 0
    const seenIds: string[] = []
    const worker = startHubDutyWorker({
      seat: 'ceo', hubUrl: 'http://hub.invalid', token: 'tok', initialCursor: 200, initialHubInstanceId: 'hub-old',
      pollWaitMs: 10, retryBaseMs: 10, retryMaxMs: 20,
      consult: async () => ({ ok: true, text: 'x' }),
      fetchImpl: async (url) => {
        if (url.endsWith('/messages/recover')) return new Response(JSON.stringify({ ok: true, recovered: 0 }), { status: 200 })
        step += 1
        const parsed = new URL(url)
        const since = Number(parsed.searchParams.get('since') ?? '0')
        if (since === 0) {
          return new Response(JSON.stringify({
            ok: true, hubInstanceId: 'hub-new',
            messages: [{ id: 'new-seq-1', seq: 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'notice', state: 'sent', body: 'B', createdAt: 1, updatedAt: 1 }],
          }), { status: 200 })
        }
        return new Response(JSON.stringify({ ok: true, hubInstanceId: 'hub-new', messages: [] }), { status: 200 })
      },
      notice: (msg) => { seenIds.push(msg.id); return true },
    })
    try {
      await waitFor(() => seenIds.includes('new-seq-1') && step >= 2)
      expect(seenIds).toEqual(['new-seq-1'])
    } finally {
      await worker.stop()
    }
  })
})


// 负例留证 2026-12-21：BUG-858 —— 408/401/404 等瞬态错误被 isPermanentHubNoticeError 当毒丸永久删 outbox。
describe('BUG-858：outbox 遇瞬态 408 保留通知', () => {
  it('BUG-858：flushHubNoticeOutbox 收到 408 不删条目，后续成功才清空', async () => {
    const { enqueueHubNotice, readHubNoticeOutbox } = await import('../../../packages/company-pack/src/host/company-node/hub-notice-outbox.ts')
    const { flushHubNoticeOutbox } = await import('../../../packages/company-pack/src/host/company-node/hub-duty.ts')
    const ws = mkdtempSync(join(tmpdir(), 'hub-outbox-858-'))
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      const baseNowMs = Date.parse('2026-12-21T00:01:00.000Z')
      enqueueHubNotice(ws, {
        dedupKey: 'notice-858', hubUrl: 'http://hub.local', to: 'ceo', threadKey: 't858', body: 'B',
        createdAt: '2026-12-21T00:00:00.000Z', attempts: 0,
      })
      expect(readHubNoticeOutbox(ws)).toHaveLength(1)
      await flushHubNoticeOutbox({
        workspace: ws, hubUrl: 'http://hub.local', hubToken: 't', nowMs: baseNowMs,
        fetchImpl: async () => new Response('', { status: 408 }),
      })
      expect(readHubNoticeOutbox(ws)).toHaveLength(1)
      await flushHubNoticeOutbox({
        workspace: ws, hubUrl: 'http://hub.local', hubToken: 't', nowMs: baseNowMs + 60_000,
        fetchImpl: async () => new Response(JSON.stringify({ ok: true, message: { id: 'notice-result' } }), { status: 200 }),
      })
      expect(readHubNoticeOutbox(ws)).toHaveLength(0)
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-21：BUG-894 —— epoch 切换只重置 cursor 不重跑 recover，新 Hub 的 claimed consult 租约到期后被重跑。
describe('BUG-894：epoch 切换重新 recover', () => {
  it('BUG-894：hubInstanceId 变化后再次 recover，新 Hub 的 claimed consult 被标 failed 而非重跑', async () => {
    let epoch = 'hub-old'
    let recoverCalls = 0
    let newEpochListCalls = 0
    let consultCalls = 0
    let claimState = 'claimed'
    const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 })
    const msg = (state: string) => ({ id: 'c-894', seq: 7, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't894', kind: 'consult', state, body: 'Q894', createdAt: 1, updatedAt: 1 })
    const worker = startHubDutyWorker({
      seat: 'ceo', hubUrl: 'http://hub.invalid', token: 'tok', initialCursor: 0, initialHubInstanceId: 'hub-old',
      pollWaitMs: 10, retryBaseMs: 10, retryMaxMs: 20,
      consult: async () => { consultCalls += 1; return { ok: true, text: 'ANSWER' } },
      fetchImpl: async (url) => {
        if (url.endsWith('/messages/recover')) {
          recoverCalls += 1
          if (epoch === 'hub-new') claimState = 'failed'
          return json({ ok: true, recovered: 0 })
        }
        if (url.includes('/messages?')) {
          const since = Number(new URL(url).searchParams.get('since') ?? '0')
          if (epoch === 'hub-old') return json({ ok: true, hubInstanceId: 'hub-old', messages: [] })
          if (recoverCalls >= 2) newEpochListCalls += 1
          if (since === 0) return json({ ok: true, hubInstanceId: 'hub-new', messages: [msg(claimState)] })
          return json({ ok: true, hubInstanceId: 'hub-new', messages: claimState === 'claimed' ? [msg('pending')] : [] })
        }
        return json({ ok: true })
      },
    })
    try {
      await waitFor(() => recoverCalls >= 1)
      epoch = 'hub-new'
      await waitFor(() => recoverCalls >= 2 && newEpochListCalls >= 2)
      expect(consultCalls).toBe(0)
    } finally {
      await worker.stop()
    }
  })
})

// 负例留证 2026-12-21：BUG-883 —— 续约失败被吞，租约过期后同一 worker 重新 claim 并重跑整轮 consult。
describe('BUG-883：续约失败不重跑', () => {
  it('BUG-883：租约过期续约 409 → abort + 标 failed，同一 worker 不重跑 consult', async () => {
    let nowMs = 1_000_000
    const local = new HubStore({ dbPath: ':memory:', companyId: 'co-883', now: () => nowMs })
    local.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
    local.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
    const srv = await startHubServer({ store: local, adminToken: 'admin-secret', port: 0 })
    try {
      const msg = local.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't883', prompt: 'Q883' })
      let runs = 0
      let leaseAborted = false
      let leaseErrors = 0
      let release!: () => void
      const gate = new Promise<void>((resolve) => { release = resolve })
      let started!: () => void
      const startedP = new Promise<void>((resolve) => { started = resolve })
      const worker = startHubDutyWorker({
        seat: 'cfo', hubUrl: srv.url, token: 'cfo-token', pollWaitMs: 20, leaseRenewMs: 20, retryBaseMs: 10, retryMaxMs: 20,
        consult: async (_input, signal) => {
          runs += 1
          if (runs === 1) {
            signal?.addEventListener('abort', () => { leaseAborted = true }, { once: true })
            started()
            await gate
          }
          return { ok: true, text: `ANSWER-${String(runs)}` }
        },
        onError: () => { leaseErrors += 1 },
      })
      try {
        await startedP
        nowMs += 11 * 60 * 1000
        await waitFor(() => leaseAborted && leaseErrors >= 1)
        release()
        await waitFor(() => local.getMessage(msg.id, 'ceo').state === 'failed')
        expect(runs).toBe(1)
        expect(local.getMessage(msg.id, 'ceo').result?.text).toBeUndefined()
      } finally {
        await worker.stop()
      }
    } finally {
      await srv.close()
      local.close()
    }
  })
})

// 负例留证 2026-12-21：BUG-908 —— hub-notice-outbox 同 dedupKey 换 hubUrl 仍保留旧 URL 条目。
describe('BUG-908：outbox dedupKey 绑定 hubUrl', () => {
  it('BUG-908：同 dedupKey 换 hubUrl → 新条目入队（不是复用旧 URL 的条目）', async () => {
    const { enqueueHubNotice, readHubNoticeOutbox } = await import('../../../packages/company-pack/src/host/company-node/hub-notice-outbox.ts')
    const ws = mkdtempSync(join(tmpdir(), 'hub-outbox-908-'))
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      const base = { dedupKey: 'k908', to: 'ceo', threadKey: 't908', body: 'B', createdAt: '2026-12-21T00:00:00.000Z', attempts: 0 }
      enqueueHubNotice(ws, { ...base, hubUrl: 'http://old' })
      enqueueHubNotice(ws, { ...base, hubUrl: 'http://new' })
      expect(readHubNoticeOutbox(ws).map(entry => entry.hubUrl).sort()).toEqual(['http://new', 'http://old'])
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-12-22：BUG-932 —— removeHubNotice/recordHubNoticeAttempt 只按 dedupKey，跨 hubUrl 连坐。
describe('BUG-932：outbox remove/attempt 按 (dedupKey, hubUrl)', () => {
  it('BUG-932：给 hub-b 投递成功只删 hub-b，hub-a 保留；给 b 记 attempt 只改 b', async () => {
    const { enqueueHubNotice, readHubNoticeOutbox, recordHubNoticeAttempt } =
      await import('../../../packages/company-pack/src/host/company-node/hub-notice-outbox.ts')
    const { flushHubNoticeOutbox } = await import('../../../packages/company-pack/src/host/company-node/hub-duty.ts')
    const ws = mkdtempSync(join(tmpdir(), 'hub-outbox-932-'))
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      const base = { dedupKey: 'k932', to: 'ceo', threadKey: 't932', body: 'B', createdAt: '2026-12-22T00:00:00.000Z', attempts: 0 }
      enqueueHubNotice(ws, { ...base, hubUrl: 'http://hub-a.local' })
      enqueueHubNotice(ws, { ...base, hubUrl: 'http://hub-b.local' })
      await flushHubNoticeOutbox({
        workspace: ws, hubUrl: 'http://hub-b.local', hubToken: 't',
        fetchImpl: async () => new Response(JSON.stringify({ ok: true, message: { id: 'notice-result' } }), { status: 200 }),
      })
      expect(readHubNoticeOutbox(ws).map(entry => entry.hubUrl)).toEqual(['http://hub-a.local'])
      enqueueHubNotice(ws, { ...base, hubUrl: 'http://hub-b.local' })
      recordHubNoticeAttempt(ws, 'k932', 'boom', 1_000, 'http://hub-b.local')
      const rows = readHubNoticeOutbox(ws)
      expect(rows.find(entry => entry.hubUrl === 'http://hub-a.local')?.attempts).toBe(0)
      expect(rows.find(entry => entry.hubUrl === 'http://hub-b.local')?.attempts).toBe(1)
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-12-22：BUG-970 —— outbox 放行负 attempts 致 0ms 退避，且满 100 静默丢最旧通知返回 true。
describe('BUG-970：outbox attempts 非负夹紧与满额拒静默驱逐', () => {
  it('BUG-970：负 attempts 归零后正常退避；满 100 条再入队返回 false 不丢最旧条目', async () => {
    const { enqueueHubNotice, readHubNoticeOutbox, recordHubNoticeAttempt } =
      await import('../../../packages/company-pack/src/host/company-node/hub-notice-outbox.ts')
    const ws = mkdtempSync(join(tmpdir(), 'hub-outbox-970-'))
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company/collaboration-notice-outbox.json'), JSON.stringify({
        v: 1,
        entries: [{
          dedupKey: 'neg', hubUrl: 'http://hub.local', to: 'ceo', threadKey: 't970', body: 'B',
          createdAt: '2026-12-22T00:00:00.000Z', attempts: -1000,
        }],
      }))
      recordHubNoticeAttempt(ws, 'neg', 'err', 5_000, 'http://hub.local')
      const after = readHubNoticeOutbox(ws)[0]
      expect(after?.attempts).toBe(1)
      expect(after?.nextRetryAt).toBeGreaterThan(5_000)

      for (let i = 1; i < 100; i += 1) {
        expect(enqueueHubNotice(ws, {
          dedupKey: `k-${i}`, hubUrl: 'http://hub.local', to: 'ceo', threadKey: 't970', body: 'B',
          createdAt: '2026-12-22T00:00:00.000Z', attempts: 0,
        })).toBe(true)
      }
      expect(enqueueHubNotice(ws, {
        dedupKey: 'k-overflow', hubUrl: 'http://hub.local', to: 'ceo', threadKey: 't970', body: 'B',
        createdAt: '2026-12-22T00:00:00.000Z', attempts: 0,
      })).toBe(false)
      expect(readHubNoticeOutbox(ws).some(entry => entry.dedupKey === 'neg')).toBe(true)
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-12-22：BUG-977 —— handleConsult 中 consult() 抛错后不回传 ok:false，悬空 10m 重跑。
describe('BUG-977：handleConsult 异常即时收敛为 failed', () => {
  it('BUG-977：consult() 抛错时立即回传 ok:false 与 diagnostic，不悬空在 claimed', async () => {
    const first = store.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 'thread-977', prompt: 'Q977' })
    const worker = startHubDutyWorker({
      seat: 'cfo', hubUrl: server.url, token: 'cfo-token', pollWaitMs: 50,
      consult: async () => { throw new Error('boom-977') },
    })
    try {
      await waitFor(() => store.getMessage(first.id, 'ceo').state === 'failed')
      expect(store.getMessage(first.id, 'ceo').result?.diagnostic).toContain('boom-977')
    } finally {
      await worker.stop()
    }
  })
})

// 负例留证 2026-12-23：BUG-1015 —— epoch 变更时未 abort/清空旧 inFlightConsults，同 ID 新 consult 被丢弃且旧 turn 串写新 Hub。
describe('BUG-1015：Hub epoch 变更时取消并隔离旧在途 consult', () => {
  it('BUG-1015：epoch 切换后旧 turn 被 abort 且不向新 Hub 上报结果，新 epoch 同 ID consult 正常接单', async () => {
    let epoch = 'hub-a'
    let firstAborted = false
    let listCallsAfterRelease = 0
    let releasedFirst = false
    const postedInNewEpoch: string[] = []
    const consultEpochs: string[] = []
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve })
    let newStarted!: () => void
    const newStartedP = new Promise<void>((resolve) => { newStarted = resolve })
    let firstStarted!: () => void
    const firstStartedP = new Promise<void>((resolve) => { firstStarted = resolve })
    const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 })
    const msg = { id: 'c-same', seq: 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't1015', kind: 'consult', state: 'pending', body: 'Q', createdAt: 1, updatedAt: 1 }
    const worker = startHubDutyWorker({
      seat: 'ceo', hubUrl: 'http://hub.invalid', token: 'tok', initialCursor: 0, initialHubInstanceId: 'hub-a',
      pollWaitMs: 10, retryBaseMs: 10, retryMaxMs: 20,
      consult: async (_m, signal) => {
        const myEpoch = epoch
        consultEpochs.push(myEpoch)
        if (myEpoch === 'hub-a') {
          signal?.addEventListener('abort', () => { firstAborted = true }, { once: true })
          firstStarted()
          await firstGate
          return { ok: true, text: 'STALE-RESULT' }
        }
        newStarted()
        return { ok: true, text: 'NEW-RESULT' }
      },
      fetchImpl: async (url, init) => {
        if (url.endsWith('/messages/recover')) return json({ ok: true, recovered: 0 })
        if (url.endsWith('/claim')) return json({ ok: true, message: { ...msg, state: 'claimed' } })
        if (url.endsWith('/result')) {
          if (epoch === 'hub-b') postedInNewEpoch.push(init?.body ?? '')
          return json({ ok: true, message: { ...msg, state: 'completed' } })
        }
        if (url.includes('/messages?')) {
          if (releasedFirst && epoch === 'hub-b') listCallsAfterRelease += 1
          const since = Number(new URL(url).searchParams.get('since') ?? '0')
          if (since === 0) return json({ ok: true, hubInstanceId: epoch, messages: [msg] })
          return json({ ok: true, hubInstanceId: epoch, messages: [] })
        }
        return json({ ok: true })
      },
    })
    try {
      await firstStartedP
      epoch = 'hub-b'
      await newStartedP
      await waitFor(() => firstAborted)
      releasedFirst = true
      releaseFirst()
      await waitFor(() => postedInNewEpoch.some(b => b.includes('NEW-RESULT')) && listCallsAfterRelease >= 2)
      expect(firstAborted).toBe(true)
      expect(consultEpochs).toContain('hub-b')
      expect(postedInNewEpoch.some(b => b.includes('STALE-RESULT'))).toBe(false)
      expect(postedInNewEpoch.some(b => b.includes('NEW-RESULT'))).toBe(true)
    } finally {
      releaseFirst()
      await worker.stop()
    }
  })
})
