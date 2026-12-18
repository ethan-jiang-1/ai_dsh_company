import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HubStore, type HubDocRecord, type HubMessageView } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer, type HubServerHandle } from '../../../packages/company-pack/src/host/hub/hub-server.ts'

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
    const result = await json<MessageResponse>(`/messages/${first.id}/result`, { method: 'POST', body: JSON.stringify({ ok: true, text: 'ANSWER' }) }, 'cfo-token')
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
    const wait = json<MessageResponse>(`/messages/${first.id}?wait=2000`, {}, 'ceo-token')
    await new Promise(resolve => setTimeout(resolve, 30))
    await json(`/messages/${first.id}/result`, { method: 'POST', body: JSON.stringify({ ok: true, text: 'LATER' }) }, 'cfo-token')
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
    const late = await json(`/messages/${first.id}/result`, { method: 'POST', body: JSON.stringify({ ok: true, text: 'LATE' }) }, 'cfo-token')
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
})
