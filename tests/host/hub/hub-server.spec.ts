// 负例留证 2026-12-19：readJson 逐块 String(chunk) 损坏跨分片中文并用 UTF-16 长度放行 >2MB UTF-8 体（BUG-767）；Buffer 字节累积后绿。
// 负例留证 2026-12-19：PUT /docs 用 requireString 拒绝空串 "" 导致 0 字节文档与 deleted:true 均返 400（BUG-768）；允许空串与省 text 删除后绿。
// 负例留证 2026-12-19：decodeURIComponent 未捕 URIError 致 500 且 If-Match/query 用 parseInt 放行 0abc/1.9（BUG-769）；严检后绿。
// 负例留证 2026-12-19：HTTP 入口缺公司角色、已注册目标与禁自问校验（BUG-770）；HubStore 拒后返 400/404。
// 负例留证 2026-12-19：GET /docs?prefix= 未转义 LIKE 通配符导致 _/% 越界匹配（BUG-771）；ESCAPE 转义后绿。
// 负例留证 2026-12-19：长轮询忽略客户端断连持续每 25ms 查 SQLite（BUG-772）；绑定断连与关停 AbortSignal 后绿。
// 负例留证 2026-12-19：startHubServer 绑非 loopback 地址仍返回 127.0.0.1 URL（BUG-765）；按真实监听地址派生后绿。
import { createConnection } from 'node:net'
import { networkInterfaces } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HubStore, type HubDocRecord, type HubMessageView } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import {
  formatHubServerUrl,
  startHubServer,
  type HubServerHandle,
} from '../../../packages/company-pack/src/host/hub/hub-server.ts'

const ADMIN = 'admin-secret'
let store: HubStore
let server: HubServerHandle

interface MessageResponse { readonly message: HubMessageView }
interface InboxResponse { readonly messages: readonly HubMessageView[] }
interface DocResponse { readonly doc: HubDocRecord }
interface DocsResponse { readonly docs: readonly HubDocRecord[] }
interface ConflictResponse { readonly error: { readonly details?: { readonly currentVersion?: number } } }

beforeEach(async () => {
  store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
  server = await startHubServer({ store, adminToken: ADMIN, port: 0 })
})

afterEach(async () => {
  await server.close()
  store.close()
})

async function json<T = unknown>(
  path: string,
  init: RequestInit = {},
  token?: string,
  decode?: (value: unknown) => T,
): Promise<{ status: number; body: T }> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json')
  if (token !== undefined) headers.set('authorization', `Bearer ${token}`)
  const response = await fetch(`${server.url}${path}`, { ...init, headers })
  const value = await response.json() as T
  return { status: response.status, body: decode === undefined ? value : decode(value) }
}

async function register(seat: string, token: string): Promise<void> {
  const response = await json('/seats', {
    method: 'POST',
    body: JSON.stringify({ seat, nodeId: `${seat}-node`, token }),
  }, ADMIN)
  expect(response.status).toBe(200)
}

async function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('condition not met before timeout')
}

async function create(token: string, prompt = 'Q', threadKey = 'thread-1'): Promise<HubMessageView> {
  const response = await json<MessageResponse>('/messages', {
    method: 'POST',
    body: JSON.stringify({ to: 'cfo', threadKey, prompt }),
  }, token)
  expect(response.status).toBe(200)
  return response.body.message
}

describe('S2 Hub HTTP auth and messages', () => {
  beforeEach(async () => {
    await register('ceo', 'ceo-token')
    await register('cfo', 'cfo-token')
  })

  it('authenticates seats by token, rejects spoofing and lets only admin register seats', async () => {
    expect((await json('/seats')).status).toBe(401)
    expect((await json('/seats', { method: 'POST', body: JSON.stringify({ seat: 'x', nodeId: 'n', token: 't' }) }, 'ceo-token')).status).toBe(403)
    expect((await json('/seats', {}, 'ceo-token')).status).toBe(200)
    expect((await json('/messages', { method: 'POST', body: JSON.stringify({ to: 'cfo', threadKey: 't', prompt: 'Q' }) }, 'wrong-token')).status).toBe(401)
  })

  it('claimOrSubscribe retries the same prompt and lets the worker claim/result then requester ack', async () => {
    const first = await create('ceo-token')
    expect(first.state).toBe('pending')
    expect((await create('ceo-token')).id).toBe(first.id)
    const other = await json<MessageResponse>('/messages', { method: 'POST', body: JSON.stringify({ to: 'cfo', threadKey: 'thread-1', prompt: 'Q2' }) }, 'ceo-token')
    expect(other.body.message.id).not.toBe(first.id)
    const claimed = await json<MessageResponse>(`/messages/${first.id}/claim`, { method: 'POST', body: JSON.stringify({ claimToken: 'worker-1' }) }, 'cfo-token')
    expect(claimed.body.message.state).toBe('claimed')
    const result = await json<MessageResponse>(`/messages/${first.id}/result`, { method: 'POST', body: JSON.stringify({ ok: true, text: 'ANSWER', claimToken: 'worker-1' }) }, 'cfo-token')
    expect(result.body.message.state).toBe('done')
    const read = await json<MessageResponse>(`/messages/${first.id}`, {}, 'ceo-token')
    expect(read.body.message.result?.text).toBe('ANSWER')
    const acked = await json<MessageResponse>(`/messages/${first.id}/ack`, { method: 'POST' }, 'ceo-token')
    expect(acked.body.message.state).toBe('acked')
    expect((await create('ceo-token')).id).not.toBe(first.id)
  })

  it('long-polls a message state and a to-seat inbox without busy waiting', async () => {
    const first = await create('ceo-token')
    await json(`/messages/${first.id}/claim`, { method: 'POST', body: JSON.stringify({ claimToken: 'w' }) }, 'cfo-token')
    let polled = 0
    const origGet = store.getMessage.bind(store)
    store.getMessage = (id, seat) => {
      if (id === first.id) polled += 1
      return origGet(id, seat)
    }
    const wait = json<MessageResponse>(`/messages/${first.id}?wait=2000`, {}, 'ceo-token')
    await waitFor(() => polled >= 1)
    await json(`/messages/${first.id}/result`, { method: 'POST', body: JSON.stringify({ ok: true, text: 'LATER', claimToken: 'w' }) }, 'cfo-token')
    const settled = await wait
    expect(settled.status).toBe(200)
    expect(settled.body.message.state).toBe('done')
    const inbox = await json<InboxResponse>('/messages?since=0&wait=20', {}, 'cfo-token')
    expect(inbox.body.messages.some(message => message.id === first.id)).toBe(true)
  })

  it('cancel is terminal and a late result cannot overwrite it', async () => {
    const first = await create('ceo-token')
    const canceled = await json<MessageResponse>(`/messages/${first.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'owner' }) }, 'ceo-token')
    expect(canceled.body.message.state).toBe('canceled')
    const late = await json(`/messages/${first.id}/result`, { method: 'POST', body: JSON.stringify({ ok: true, text: 'LATE', claimToken: 'w' }) }, 'cfo-token')
    expect(late.status).toBe(409)
    const read = await json<MessageResponse>(`/messages/${first.id}`, {}, 'ceo-token')
    expect(read.body.message.state).toBe('canceled')
  })

  it('posts a notice into the recipient inbox with the authenticated sender', async () => {
    const posted = await json<MessageResponse>('/notices', {
      method: 'POST',
      body: JSON.stringify({
        from: 'ceo', to: 'ceo', threadKey: 'thread-1', body: 'OWNER-ANSWER',
        parentId: 'consult-1', dedupKey: 'notice:consult-1:ask-1',
      }),
    }, 'cfo-token')
    expect(posted.status).toBe(200)
    expect(posted.body.message).toMatchObject({ fromSeat: 'cfo', kind: 'notice', state: 'sent' })
    const inbox = await json<InboxResponse>('/messages?since=0&wait=20', {}, 'ceo-token')
    expect(inbox.body.messages.map(message => message.id)).toContain(posted.body.message.id)
  })

  it('BUG-770：HTTP /seats、/messages、/notices 拒绝假角色、自发与未注册目标', async () => {
    expect((await json('/seats', {
      method: 'POST', body: JSON.stringify({ seat: 'ghost-role', nodeId: 'n1', token: 'g' }),
    }, ADMIN)).status).toBe(400)
    expect((await json('/messages', {
      method: 'POST', body: JSON.stringify({ to: 'ghost-role', threadKey: 't1', prompt: 'hi' }),
    }, 'ceo-token')).status).toBe(400)
    expect((await json('/messages', {
      method: 'POST', body: JSON.stringify({ to: 'ceo', threadKey: 't1', prompt: 'self' }),
    }, 'ceo-token')).status).toBe(400)
    expect((await json('/messages', {
      method: 'POST', body: JSON.stringify({ to: 'cmo', threadKey: 't1', prompt: 'missing' }),
    }, 'ceo-token')).status).toBe(404)
    expect((await json('/notices', {
      method: 'POST', body: JSON.stringify({ to: 'ghost-role', threadKey: 't1', body: 'hi' }),
    }, 'ceo-token')).status).toBe(400)
    expect((await json('/notices', {
      method: 'POST', body: JSON.stringify({ to: 'cmo', threadKey: 't1', body: 'missing' }),
    }, 'ceo-token')).status).toBe(404)
  })

  it('BUG-772：长轮询在客户端 abort 后 50ms 内停止查询 SQLite 且关停零残留', async () => {
    const first = await create('ceo-token')
    let listCalls = 0
    let getCalls = 0
    const origList = store.listMessages.bind(store)
    const origGet = store.getMessage.bind(store)
    store.listMessages = (input) => { listCalls += 1; return origList(input) }
    store.getMessage = (id, seat) => { getCalls += 1; return origGet(id, seat) }

    const ac1 = new AbortController()
    const ac2 = new AbortController()
    const p1 = fetch(`${server.url}/messages?since=99&wait=5000`, {
      headers: { authorization: 'Bearer cfo-token' },
      signal: ac1.signal,
    }).catch(() => undefined)
    const p2 = fetch(`${server.url}/messages/${first.id}?wait=5000`, {
      headers: { authorization: 'Bearer ceo-token' },
      signal: ac2.signal,
    }).catch(() => undefined)

    await waitFor(() => listCalls >= 1 && getCalls >= 1)
    ac1.abort()
    ac2.abort()
    await Promise.all([p1, p2])
    await new Promise(resolve => setTimeout(resolve, 30))
    const listAtAbort = listCalls
    const getAtAbort = getCalls
    await new Promise(resolve => setTimeout(resolve, 100))
    expect(listCalls).toBe(listAtAbort)
    expect(getCalls).toBe(getAtAbort)

    // S1: verify server.close() also aborts in-flight long-polls cleanly with zero post-close DB polling
    const srv2 = await startHubServer({ store, adminToken: ADMIN, port: 0 })
    const listBeforeSrv2 = listCalls
    const inflight = fetch(`${srv2.url}/messages?since=99&wait=5000`, {
      headers: { authorization: 'Bearer cfo-token' },
    }).catch(() => undefined)
    await waitFor(() => listCalls > listBeforeSrv2)
    await srv2.close()
    await inflight
    const listAtClose = listCalls
    await new Promise(resolve => setTimeout(resolve, 100))
    expect(listCalls).toBe(listAtClose)
  })

  it('BUG-772：合法 HTTP/1.1 TCP 半关闭异步 PUT 请求仍收到完整 400 响应', async () => {
    const body = '{"text":"x"}'
    const statusLine = await new Promise<string>((resolve, reject) => {
      const socket = createConnection({ host: '127.0.0.1', port: server.port })
      const chunks: Buffer[] = []
      socket.on('data', (chunk) => { chunks.push(chunk) })
      socket.on('error', reject)
      socket.on('end', () => { resolve(Buffer.concat(chunks).toString('utf8').split('\r\n')[0] ?? '') })
      socket.on('connect', () => {
        socket.write([
          `PUT /docs/${encodeURIComponent('.dsh-company/deliverables/2026-acme/drafts/cfo.md')} HTTP/1.1`,
          'Host: 127.0.0.1',
          'Authorization: Bearer cfo-token',
          'Content-Type: application/json',
          'If-Match: 0abc',
          `Content-Length: ${String(Buffer.byteLength(body, 'utf8'))}`,
          'Connection: close',
          '',
          '',
        ].join('\r\n'))
        socket.write(body)
        socket.end()
      })
    })
    expect(statusLine).toBe('HTTP/1.1 400 Bad Request')
  })

  it('BUG-765：formatHubServerUrl 与真实监听地址一致（含非 loopback IPv4 与 0.0.0.0）', async () => {
    expect(formatHubServerUrl({ address: '0.0.0.0', port: 3000 })).toBe('http://127.0.0.1:3000')
    expect(formatHubServerUrl({ address: '::', port: 3000 })).toBe('http://[::1]:3000')
    expect(formatHubServerUrl({ address: '::ffff:0.0.0.0', port: 3000 })).toBe('http://127.0.0.1:3000')
    expect(formatHubServerUrl({ address: '192.168.71.184', port: 3000 })).toBe('http://192.168.71.184:3000')
    expect(formatHubServerUrl({ address: '::1', port: 3000 })).toBe('http://[::1]:3000')

    const wildcard = await startHubServer({ store, adminToken: ADMIN, host: '0.0.0.0', port: 0 })
    try {
      expect((await fetch(`${wildcard.url}/health`)).status).toBe(200)
    } finally {
      await wildcard.close()
    }

    const nonLoopback = Object.values(networkInterfaces())
      .flat()
      .find(item => item !== undefined && item.family === 'IPv4' && !item.internal)
      ?.address
    if (nonLoopback !== undefined) {
      const bound = await startHubServer({ store, adminToken: ADMIN, host: nonLoopback, port: 0 })
      try {
        expect(bound.url).toBe(`http://${nonLoopback}:${String(bound.port)}`)
        expect((await fetch(`${bound.url}/health`)).status).toBe(200)
      } finally {
        await bound.close()
      }
    }
  })
})

describe('S2 Hub HTTP docs', () => {
  beforeEach(async () => {
    await register('ceo', 'ceo-token')
    await register('cfo', 'cfo-token')
  })

  it('writes shared docs with If-Match and rejects stale versions / non-owner seats', async () => {
    const path = '.dsh-company/deliverables/2026-acme/drafts/cfo.md'
    const first = await json<DocResponse>(`/docs/${encodeURIComponent(path)}`, {
      method: 'PUT', headers: { 'if-match': '0' }, body: JSON.stringify({ text: 'v1' }),
    }, 'cfo-token')
    expect(first.status).toBe(200)
    expect(first.body.doc.version).toBe(1)
    const stale = await json<ConflictResponse>(`/docs/${encodeURIComponent(path)}`, {
      method: 'PUT', headers: { 'if-match': '0' }, body: JSON.stringify({ text: 'stale' }),
    }, 'cfo-token')
    expect(stale.status).toBe(409)
    expect(stale.body.error.details?.currentVersion).toBe(1)
    const wrong = await json(`/docs/${encodeURIComponent(path)}`, {
      method: 'PUT', headers: { 'if-match': '1' }, body: JSON.stringify({ text: 'ghost' }),
    }, 'ceo-token')
    expect(wrong.status).toBe(403)
    const read = await json<DocResponse>(`/docs/${encodeURIComponent(path)}`, {}, 'ceo-token')
    expect(read.body.doc.text).toBe('v1')
    const list = await json<DocsResponse>('/docs?prefix=.dsh-company/deliverables/', {}, 'ceo-token')
    expect(list.body.docs.map(doc => doc.path)).toEqual([path])
  })

  it('BUG-767：跨 TCP 分片中文 UTF-8 原样落盘且 >2MB UTF-8 请求体返回 413', async () => {
    const docPath = '.dsh-company/deliverables/2026-acme/final.md'
    const encodedPath = encodeURIComponent(docPath)
    const body = Buffer.from(JSON.stringify({ text: '预算结论' }), 'utf8')
    const splitAt = body.indexOf(Buffer.from('预', 'utf8')) + 1
    const head = [
      `PUT /docs/${encodedPath} HTTP/1.1`,
      'Host: 127.0.0.1',
      'Authorization: Bearer ceo-token',
      'Content-Type: application/json',
      'If-Match: 0',
      `Content-Length: ${String(body.byteLength)}`,
      'Connection: close',
      '',
      '',
    ].join('\r\n')
    const statusLine = await new Promise<string>((resolve, reject) => {
      const socket = createConnection({ host: '127.0.0.1', port: server.port })
      const chunks: Buffer[] = []
      socket.on('data', (chunk) => { chunks.push(chunk) })
      socket.on('error', reject)
      socket.on('end', () => {
        resolve(Buffer.concat(chunks).toString('utf8').split('\r\n')[0] ?? '')
      })
      socket.on('connect', () => {
        socket.write(head)
        socket.write(body.subarray(0, splitAt))
        setTimeout(() => {
          socket.write(body.subarray(splitAt))
          socket.end()
        }, 25)
      })
    })
    expect(statusLine).toBe('HTTP/1.1 200 OK')
    const saved = store.getDoc(docPath)
    expect(saved?.text).toBe('预算结论')
    expect(saved?.text?.includes('\uFFFD')).toBe(false)

    const bigPayload = JSON.stringify({ text: '中'.repeat(1_500_000) })
    expect(bigPayload.length).toBeLessThan(2_000_000)
    expect(Buffer.byteLength(bigPayload, 'utf8')).toBeGreaterThan(2_000_000)
    const bigRes = await json(`/docs/${encodedPath}`, {
      method: 'PUT',
      headers: { 'if-match': '1' },
      body: bigPayload,
    }, 'ceo-token')
    expect(bigRes.status).toBe(413)
    expect(store.getDoc(docPath)?.version).toBe(1)

    // B1: >16MB hard-drop threshold must still return HTTP 413 instead of getting swallowed by req.aborted
    const hugeRes = await new Promise<{ status: number }>((resolve, reject) => {
      const socket = createConnection({ host: '127.0.0.1', port: server.port })
      const chunks: Buffer[] = []
      const totalLength = 17_000_000
      socket.on('data', (chunk) => { chunks.push(chunk) })
      socket.on('error', (error: NodeJS.ErrnoException) => {
        if (error.code !== 'EPIPE' && error.code !== 'ECONNRESET') reject(error)
      })
      socket.on('close', () => {
        const line = Buffer.concat(chunks).toString('utf8').split('\r\n')[0] ?? ''
        resolve({ status: Number.parseInt(line.split(' ')[1] ?? '', 10) })
      })
      socket.on('connect', () => {
        socket.write([
          `PUT /docs/${encodedPath} HTTP/1.1`,
          'Host: 127.0.0.1',
          'Authorization: Bearer ceo-token',
          'Content-Type: application/json',
          'If-Match: 1',
          `Content-Length: ${String(totalLength)}`,
          'Connection: close',
          '',
          '',
        ].join('\r\n'))
        socket.write('{"text":"' + 'a'.repeat(17_000_000 - 11) + '"}')
      })
    })
    expect(hugeRes.status).toBe(413)
    expect(store.getDoc(docPath)?.version).toBe(1)
  })

  it('BUG-768：PUT /docs 允许空串 ""、deleted:true 传空串或省 text，并拒绝非字符串 text', async () => {
    const docPath = '.dsh-company/deliverables/2026-acme/drafts/cfo.md'
    const encodedPath = encodeURIComponent(docPath)
    const empty = await json<DocResponse>(`/docs/${encodedPath}`, {
      method: 'PUT', headers: { 'if-match': '0' }, body: JSON.stringify({ text: '' }),
    }, 'cfo-token')
    expect(empty.status).toBe(200)
    expect(empty.body.doc).toMatchObject({ text: '', deleted: false, version: 1 })

    const delEmpty = await json<DocResponse>(`/docs/${encodedPath}`, {
      method: 'PUT', headers: { 'if-match': '1' }, body: JSON.stringify({ text: '', deleted: true }),
    }, 'cfo-token')
    expect(delEmpty.status).toBe(200)
    expect(delEmpty.body.doc).toMatchObject({ text: '', deleted: true, version: 2 })

    const rewrite = await json<DocResponse>(`/docs/${encodedPath}`, {
      method: 'PUT', headers: { 'if-match': '2' }, body: JSON.stringify({ text: 'v3' }),
    }, 'cfo-token')
    expect(rewrite.status).toBe(200)
    expect(rewrite.body.doc.version).toBe(3)

    const delOmitText = await json<DocResponse>(`/docs/${encodedPath}`, {
      method: 'PUT', headers: { 'if-match': '3' }, body: JSON.stringify({ deleted: true }),
    }, 'cfo-token')
    expect(delOmitText.status).toBe(200)
    expect(delOmitText.body.doc).toMatchObject({ text: '', deleted: true, version: 4 })

    const badText = await json(`/docs/${encodedPath}`, {
      method: 'PUT', headers: { 'if-match': '4' }, body: JSON.stringify({ text: 123 }),
    }, 'cfo-token')
    expect(badText.status).toBe(400)
  })

  it('BUG-769：畸形 percent 编码返回 400 且 If-Match/query 拒绝尾随脏字符或负数', async () => {
    const docPath = '.dsh-company/deliverables/2026-acme/drafts/cfo.md'
    const encodedPath = encodeURIComponent(docPath)
    expect((await json('/docs/%E0%A4%A', {}, 'ceo-token')).status).toBe(400)
    expect((await json('/docs/%E0%A4%A', {
      method: 'PUT', headers: { 'if-match': '0' }, body: JSON.stringify({ text: 'x' }),
    }, 'ceo-token')).status).toBe(400)
    expect((await json('/messages/%', {}, 'ceo-token')).status).toBe(400)

    for (const badIfMatch of ['0abc', '1.9', '-1']) {
      expect((await json(`/docs/${encodedPath}`, {
        method: 'PUT', headers: { 'if-match': badIfMatch }, body: JSON.stringify({ text: 'dirty' }),
      }, 'cfo-token')).status).toBe(400)
    }
    expect((await json('/messages?since=0abc', {}, 'ceo-token')).status).toBe(400)
    expect((await json('/messages?wait=1.9', {}, 'ceo-token')).status).toBe(400)
    expect((await json('/messages?wait=-1', {}, 'ceo-token')).status).toBe(400)
  })

  it('BUG-771：GET /docs?prefix= 对 _ 与 % 字面匹配不越界', async () => {
    const xPath = '.dsh-company/deliverables/q1xbudget/final.md'
    const uPath = '.dsh-company/deliverables/q1_budget/final.md'
    store.putDoc({ seat: 'ceo', path: xPath, text: 'x', ifMatch: 0 })
    const underscoreOnly = await json<DocsResponse>(
      `/docs?prefix=${encodeURIComponent('.dsh-company/deliverables/q1_budget/')}`,
      {},
      'ceo-token',
    )
    expect(underscoreOnly.body.docs).toEqual([])
    const percentOnly = await json<DocsResponse>('/docs?prefix=%25', {}, 'ceo-token')
    expect(percentOnly.body.docs).toEqual([])
    const exactX = await json<DocsResponse>(
      `/docs?prefix=${encodeURIComponent('.dsh-company/deliverables/q1xbudget/')}`,
      {},
      'ceo-token',
    )
    expect(exactX.body.docs.map(doc => doc.path)).toEqual([xPath])

    store.putDoc({ seat: 'ceo', path: uPath, text: 'u', ifMatch: 0 })
    const exactU = await json<DocsResponse>(
      `/docs?prefix=${encodeURIComponent('.dsh-company/deliverables/q1_budget/')}`,
      {},
      'ceo-token',
    )
    expect(exactU.body.docs.map(doc => doc.path)).toEqual([uPath])
  })

  // 负例留证 2026-12-20：BUG-804 —— HTTP POST /notices 放行空串 dedupKey 且跨席位共享碰撞（红）。
  it('BUG-804：POST /notices 拒绝空白 dedupKey 且跨席位同 key 不泄露正文', async () => {
    await register('cmo', 'cmo-token')
    const emptyRes = await json('/notices', {
      method: 'POST', body: JSON.stringify({ to: 'ceo', threadKey: 't', body: 'hi', dedupKey: '  ' }),
    }, 'cfo-token')
    expect(emptyRes.status).toBe(400)
    const first = await json<{ ok: true; message: { id: string; body: string } }>('/notices', {
      method: 'POST', body: JSON.stringify({ to: 'ceo', threadKey: 't1', body: 'SECRET', dedupKey: 'dup-k' }),
    }, 'cfo-token')
    const second = await json<{ ok: true; message: { id: string; body: string; fromSeat: string } }>('/notices', {
      method: 'POST', body: JSON.stringify({ to: 'ceo', threadKey: 't2', body: 'MINE', dedupKey: 'dup-k' }),
    }, 'cmo-token')
    expect(second.status).toBe(200)
    expect(second.body.message.id).not.toBe(first.body.message.id)
    expect(second.body.message.body).toBe('MINE')
    expect(second.body.message.fromSeat).toBe('cmo')
  })

  // 负例留证 2026-12-20：BUG-805 —— 长轮询与慢请求体未复检 `authenticate(token)` + `seatEpoch`
  //   ⇒ 吊销后仍推送信件并返回 200（红）。
  it('BUG-805：token 轮换/seatEpoch 递增后，在途长轮询与跨轮换慢写均返回 401 且零落库', async () => {
    let pollEntered = false
    const origList = store.listMessages.bind(store)
    store.listMessages = (input) => {
      pollEntered = true
      return origList(input)
    }
    const poll = fetch(`${server.url}/messages?since=0&wait=5000`, {
      headers: { authorization: 'Bearer cfo-token' },
    })
    await waitFor(() => pollEntered)
    store.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token-v2', seatEpoch: 2 })
    store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'POST-REVOCATION-SECRET' })
    const pollRes = await poll
    expect(pollRes.status).toBe(401)
    expect(await pollRes.text()).not.toContain('POST-REVOCATION-SECRET')

    const slowBody = JSON.stringify({ to: 'ceo', threadKey: 't-slow', body: 'SHOULD-NOT-WRITE' })
    const slowStatus = await new Promise<number>((resolve, reject) => {
      const socket = createConnection({ host: '127.0.0.1', port: server.port })
      const chunks: Buffer[] = []
      socket.on('data', (chunk) => { chunks.push(chunk) })
      socket.on('error', reject)
      socket.on('end', () => {
        const line = Buffer.concat(chunks).toString('utf8').split('\r\n')[0] ?? ''
        resolve(Number.parseInt(line.split(' ')[1] ?? '', 10))
      })
      socket.on('connect', () => {
        socket.write([
          'POST /notices HTTP/1.1',
          'Host: 127.0.0.1',
          'Authorization: Bearer ceo-token',
          'Content-Type: application/json',
          `Content-Length: ${String(Buffer.byteLength(slowBody, 'utf8'))}`,
          'Connection: close',
          '',
          '',
        ].join('\r\n'))
        socket.write(slowBody.slice(0, 5))
        setTimeout(() => {
          store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token-v2', seatEpoch: 2 })
          socket.write(slowBody.slice(5))
          socket.end()
        }, 60)
      })
    })
    expect(slowStatus).toBe(401)
    expect(store.listMessages({ seat: 'ceo', since: 0 }).some(m => m.body === 'SHOULD-NOT-WRITE')).toBe(false)
  })

  // 负例留证 2026-12-20：BUG-821 —— `GET /messages` 在空消息时不带顶层 `hubInstanceId`（红）。
  it('BUG-821：GET /messages 空列表亦返回顶层 hubInstanceId', async () => {
    const res = await json<{ ok: true; hubInstanceId?: string; messages: unknown[] }>('/messages?since=0&wait=0', {}, 'ceo-token')
    expect(res.status).toBe(200)
    expect(res.body.messages).toEqual([])
    expect(res.body.hubInstanceId).toBe(store.instanceId)
  })
})


// 负例留证 2026-12-21：BUG-855 —— GET /messages?since= 遇旧 pending consult 返回 cursor=1 回退并引发重放。
describe('BUG-855：cursor 单调不倒退', () => {
  it('BUG-855：旧 pending consult 在 since 之前时 cursor 不回退', async () => {
    await register('ceo', 'ceo-token')
    await register('cfo', 'cfo-token')
    const first = await create('ceo-token')
    const notice = store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't855srv', body: 'N855' })
    const inbox = await json<{ cursor: number; messages: HubMessageView[] }>(`/messages?since=${String(notice.seq)}&wait=0`, {}, 'cfo-token')
    expect(inbox.status).toBe(200)
    expect(inbox.body.cursor).toBeGreaterThanOrEqual(notice.seq)
    expect(inbox.body.messages.some(item => item.id === first.id)).toBe(true)
  })
})

// 负例留证 2026-12-21：BUG-917 —— waitForMessage 的 isTerminal 不含 sent，对 notice 的 wait 要等到超时。
describe('BUG-917：notice 的 ?wait 立即返回', () => {
  beforeEach(async () => {
    await register('ceo', 'ceo-token')
    await register('cfo', 'cfo-token')
  })
  it('BUG-917：sent 的 notice 长轮询不等满 wait', async () => {
    const posted = await json<MessageResponse>('/notices', {
      method: 'POST',
      body: JSON.stringify({ from: 'cfo', to: 'ceo', threadKey: 'thread-1', body: 'OWNER-ANSWER' }),
    }, 'cfo-token')
    const t0 = Date.now()
    const read = await json<MessageResponse>(`/messages/${posted.body.message.id}?wait=2000`, {}, 'ceo-token')
    expect(read.status).toBe(200)
    expect(Date.now() - t0).toBeLessThan(1000)
  })
})

// 负例留证 2026-12-22：BUG-969 —— HTTP POST /messages/recover 无 fencing 误杀活租约且 postResult 吞答复回 200。
describe('BUG-969：HTTP /messages/recover 默认只回收过期租约', () => {
  beforeEach(async () => {
    await register('ceo', 'ceo-token')
    await register('cfo', 'cfo-token')
  })
  it('BUG-969：未过期租约不被无 fencing recover 杀掉，且显式回收后旧 worker 交 ok:true 返回 409', async () => {
    const msg = await create('ceo-token')
    const claimed = await json<MessageResponse>(`/messages/${msg.id}/claim`, {
      method: 'POST', body: JSON.stringify({ claimToken: 'live-http' }),
    }, 'cfo-token')
    expect(claimed.status).toBe(200)
    const noop = await json<{ ok: boolean; recovered: number }>('/messages/recover', {
      method: 'POST', body: JSON.stringify({ diagnostic: 'other worker boot' }),
    }, 'cfo-token')
    expect(noop.status).toBe(200)
    expect(noop.body.recovered).toBe(0)
    const killed = await json<{ ok: boolean; recovered: number }>('/messages/recover', {
      method: 'POST', body: JSON.stringify({ diagnostic: 'same worker', claimToken: 'live-http' }),
    }, 'cfo-token')
    expect(killed.status).toBe(200)
    expect(killed.body.recovered).toBe(1)
    const late = await json(`/messages/${msg.id}/result`, {
      method: 'POST', body: JSON.stringify({ ok: true, text: 'REAL_ANSWER', claimToken: 'live-http' }),
    }, 'cfo-token')
    expect(late.status).toBe(409)
  })
})

// 负例留证 2026-12-23：BUG-1076 —— GET /messages 与 GET /messages/:id 泄露 claimToken。
// 负例留证 2026-12-23：BUG-1087 —— 畸形 URL 抛 500、空白 adminToken 被放行、空闲长轮询写放大。
describe('BUG-1076 / BUG-1087：claimToken 隐藏、畸形 URL 与长轮询零写放大', () => {
  beforeEach(async () => {
    await register('ceo', 'ceo-token')
    await register('cfo', 'cfo-token')
  })

  it('BUG-1076：HTTP GET /messages 与 GET /messages/:id 均不泄露 claimToken', async () => {
    const msg = await create('ceo-token')
    const claimed = await json<{ ok: boolean; message: Record<string, unknown> }>(`/messages/${msg.id}/claim`, {
      method: 'POST', body: JSON.stringify({ claimToken: 'secret-1076' }),
    }, 'cfo-token')
    expect(claimed.status).toBe(200)
    expect(Object.hasOwn(claimed.body.message, 'claimToken')).toBe(false)

    const fetched = await json<{ ok: boolean; message: Record<string, unknown> }>(`/messages/${msg.id}`, {}, 'ceo-token')
    expect(fetched.status).toBe(200)
    expect(Object.hasOwn(fetched.body.message, 'claimToken')).toBe(false)

    const inbox = await json<{ ok: boolean; messages: Record<string, unknown>[] }>('/messages?since=0', {}, 'cfo-token')
    expect(inbox.status).toBe(200)
    const row = inbox.body.messages.find(m => m.id === msg.id)
    expect(row).toBeDefined()
    expect(Object.hasOwn(row ?? {}, 'claimToken')).toBe(false)
  })

  it('BUG-1087：畸形 request.url 返回 400 且空白 adminToken 被 startHubServer 拒绝', async () => {
    await expect(startHubServer({ store, adminToken: '   ' })).rejects.toThrow(/adminToken/u)
    const { request: httpRequest } = await import('node:http')
    const parsed = new URL(server.url)
    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = httpRequest({ hostname: parsed.hostname, port: parsed.port, path: 'http://[::1', method: 'GET' }, (incoming) => {
        const chunks: Buffer[] = []
        incoming.on('data', (chunk: Buffer) => { chunks.push(chunk) })
        incoming.on('end', () => { resolve({ status: incoming.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }) })
      })
      req.on('error', reject)
      req.end()
    })
    expect(res.status).toBe(400)
    expect(res.body).toContain('invalid request URL')
  })

  it('BUG-1087：空闲长轮询不触发 SQLite UPDATE 写事务', async () => {
    const { DatabaseSync } = await import('node:sqlite')
    const realStore = new HubStore({ dbPath: ':memory:', companyId: 'co-poll' })
    const db = Reflect.get(realStore, 'db') as InstanceType<typeof DatabaseSync>
    const origPrepare = db.prepare.bind(db)
    let updates = 0
    db.prepare = (sql: string) => {
      if (/\bUPDATE\b/iu.test(sql)) updates += 1
      return origPrepare(sql)
    }
    try {
      realStore.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-t', seatEpoch: 1 })
      updates = 0
      for (let i = 0; i < 5; i += 1) {
        realStore.listMessages({ seat: 'cfo', since: 0 })
      }
      expect(updates).toBe(0)
    } finally {
      realStore.close()
    }
  })

  it('rejects non-object JSON payload on POST /seats with 400', async () => {
    const res = await fetch(`${server.url}/seats`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${ADMIN}`,
        'content-type': 'application/json',
      },
      body: '["not-an-object"]',
    })
    expect(res.status).toBe(400)
  })
})
