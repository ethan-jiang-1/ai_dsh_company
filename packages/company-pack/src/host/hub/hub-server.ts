/**
 * S2 Hub HTTP surface: node-token auth, messages/claim/ack/cancel, long-poll
 * inbox and message reads, docs If-Match CAS, and admin-only seat registration.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { sleepWithSignal } from '../company-node/hub-duty.ts'
import { HubError, HubStore, type HubDocRecord, type HubMessageView, type HubSeatRecord } from './hub-store.ts'

export interface HubServerOptions {
  readonly store: HubStore
  readonly adminToken: string
  readonly port?: number
  readonly host?: string
  readonly maxWaitMs?: number
  /** Opt-in seats for GET /pulse; omitted/empty = company pulse disabled. */
  readonly pulseSeats?: readonly string[]
}

export interface HubServerHandle {
  readonly url: string
  readonly port: number
  close(): Promise<void>
}

type JsonObject = { readonly [key: string]: unknown }

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export function formatHubServerUrl(address: { readonly address: string; readonly port: number }): string {
  const raw = address.address
  if (raw === '0.0.0.0' || raw === '::ffff:0.0.0.0') return `http://127.0.0.1:${String(address.port)}`
  if (raw === '::') return `http://[::1]:${String(address.port)}`
  if (raw.startsWith('::ffff:')) return `http://${raw.slice('::ffff:'.length)}:${String(address.port)}`
  const host = raw.includes(':') ? `[${raw}]` : raw
  return `http://${host}:${String(address.port)}`
}

export async function startHubServer(options: HubServerOptions): Promise<HubServerHandle> {
  if (options.adminToken === '') throw new Error('Hub adminToken must not be empty')
  if (options.pulseSeats !== undefined) {
    for (const seat of options.pulseSeats) {
      if (!isRoleId(seat)) throw new Error(`Hub pulseSeats contains unknown company role: ${seat}`)
    }
  }
  const allowedPulseSeats = new Set(options.pulseSeats ?? [])
  const maxWaitMs = options.maxWaitMs ?? 25_000
  const shutdown = new AbortController()
  const server = createServer((request, response) => {
    const reqAbort = new AbortController()
    const abortReq = (): void => { reqAbort.abort() }
    const socket = request.socket
    const onSocketClose = (): void => {
      if (!response.writableEnded) abortReq()
    }
    const cleanup = (): void => {
      shutdown.signal.removeEventListener('abort', abortReq)
      request.removeListener('aborted', abortReq)
      socket.removeListener('close', onSocketClose)
    }
    shutdown.signal.addEventListener('abort', abortReq, { once: true })
    request.once('aborted', abortReq)
    // Do NOT listen to socket 'end': HTTP/1.1 half-close clients send FIN after writing the request while awaiting the response.
    socket.once('close', onSocketClose)
    response.once('close', () => {
      cleanup()
      if (!response.writableEnded) abortReq()
    })
    void handle(request, response, options.store, options.adminToken, maxWaitMs, allowedPulseSeats, reqAbort.signal)
      .catch((error: unknown) => {
        if (error instanceof HttpError && error.status === 413) {
          if (!response.headersSent && !response.writableEnded && !response.destroyed) {
            const body = JSON.stringify({ ok: false, error: { code: 'http', message: error.message } })
            response.statusCode = 413
            response.setHeader('content-type', 'application/json; charset=utf-8')
            response.setHeader('content-length', String(Buffer.byteLength(body, 'utf8')))
            response.setHeader('connection', 'close')
            response.write(body)
            if (request.complete) {
              response.end()
              return
            }
            let finished = false
            const finish = (forceDestroy: boolean): void => {
              if (finished) return
              finished = true
              clearTimeout(timer)
              request.off('end', onEnd)
              if (!response.writableEnded && !response.destroyed) response.end()
              if (forceDestroy && !request.destroyed) request.destroy()
            }
            const onEnd = (): void => { finish(false) }
            const timer = setTimeout(() => { finish(true) }, 100)
            timer.unref()
            request.once('end', onEnd)
            request.resume()
          }
          return
        }
        if (reqAbort.signal.aborted) return
        if (error instanceof HttpError) {
          sendJson(response, error.status, { ok: false, error: { code: 'http', message: error.message } })
        } else if (error instanceof HubError) {
          sendJson(response, statusForHubError(error), {
            ok: false,
            error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) },
          })
        } else {
          sendJson(response, 500, { ok: false, error: { code: 'internal', message: 'hub internal error' } })
        }
      })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1', () => { resolve() })
  })
  const address = server.address()
  if (address === null || typeof address === 'string') {
    server.close()
    throw new Error('Hub server has no TCP port')
  }
  return {
    url: formatHubServerUrl(address),
    port: address.port,
    async close(): Promise<void> {
      shutdown.abort()
      await new Promise<void>((resolve) => {
        server.close(() => { resolve() })
        server.closeAllConnections()
      })
    },
  }
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
  store: HubStore,
  adminToken: string,
  maxWaitMs: number,
  allowedPulseSeats: ReadonlySet<string>,
  signal: AbortSignal,
): Promise<void> {
  const method = request.method ?? 'GET'
  const url = new URL(request.url ?? '/', 'http://hub.local')
  const path = url.pathname

  if (path === '/health' && method === 'GET') {
    sendJson(response, 200, { ok: true })
    return
  }
  if (path === '/pulse/opt-in' && method === 'POST') {
    const auth = requireSeat(request, store)
    const body = await readJson(request)
    assertSeatStillValid(auth, store)
    if (typeof body.enabled !== 'boolean') {
      throw new HttpError(400, 'enabled must be boolean')
    }
    store.setPulseOptIn(auth.seat, body.enabled)
    sendJson(response, 200, { ok: true, enabled: body.enabled })
    return
  }
  if (path === '/pulse' && method === 'GET') {
    const auth = requireSeat(request, store)
    const activePulseSeats = store.effectivePulseSeats(allowedPulseSeats)
    if (activePulseSeats.size === 0) {
      throw new HttpError(404, 'company pulse is disabled')
    }
    if (!activePulseSeats.has(auth.seat)) {
      throw new HttpError(403, 'company pulse is not enabled for this seat')
    }
    const pulse = store.companyPulse()
    sendJson(response, 200, {
      ok: true,
      pulse: { ...pulse, seats: pulse.seats.filter(seat => activePulseSeats.has(seat.seat)) },
    })
    return
  }
  if (path === '/seats' && method === 'POST') {
    requireAdmin(request, adminToken)
    const body = await readJson(request)
    const seat = requireString(body, 'seat')
    const nodeId = requireString(body, 'nodeId')
    const token = requireString(body, 'token')
    const endpoint = optionalString(body, 'endpoint')
    const seatEpoch = optionalNumber(body, 'seatEpoch')
    const record = store.registerSeat({
      seat, nodeId, token,
      ...(endpoint === undefined ? {} : { endpoint }),
      ...(seatEpoch === undefined ? {} : { seatEpoch }),
    })
    sendJson(response, 200, { ok: true, seat: record })
    return
  }
  if (path === '/seats/heartbeat' && method === 'POST') {
    const auth = requireSeat(request, store)
    store.heartbeat(auth.seat)
    sendJson(response, 200, { ok: true })
    return
  }
  if (path === '/seats' && method === 'GET') {
    requireSeat(request, store)
    sendJson(response, 200, { ok: true, seats: store.listSeats() })
    return
  }
  if (path === '/messages' && method === 'POST') {
    const auth = requireSeat(request, store)
    const body = await readJson(request)
    assertSeatStillValid(auth, store)
    const from = optionalString(body, 'from')
    if (from !== undefined && from !== auth.seat) throw new HttpError(403, 'from does not match the authenticated seat')
    const message = store.claimOrSubscribe({
      from: auth.seat,
      to: requireString(body, 'to'),
      threadKey: requireString(body, 'threadKey'),
      prompt: requireString(body, 'prompt'),
    })
    sendJson(response, 200, { ok: true, message })
    return
  }
  if (path === '/notices' && method === 'POST') {
    const auth = requireSeat(request, store)
    const body = await readJson(request)
    assertSeatStillValid(auth, store)
    const parentId = optionalString(body, 'parentId')
    const dedupKey = optionalString(body, 'dedupKey')
    if (dedupKey !== undefined && dedupKey.trim() === '') {
      throw new HttpError(400, 'dedupKey must not be blank')
    }
    const message = store.postNotice({
      from: auth.seat,
      to: requireString(body, 'to'),
      threadKey: requireString(body, 'threadKey'),
      body: requireString(body, 'body'),
      ...(parentId === undefined ? {} : { parentId }),
      ...(dedupKey === undefined ? {} : { dedupKey }),
    })
    sendJson(response, 200, { ok: true, message })
    return
  }
  if (path === '/messages' && method === 'GET') {
    const auth = requireSeat(request, store)
    const requested = url.searchParams.get('to')
    if (requested !== null && requested !== auth.seat) throw new HttpError(403, 'only the authenticated seat inbox is readable')
    const since = queryNonNegativeInt(url.searchParams.get('since'), 'since', 0)
    const wait = Math.min(queryNonNegativeInt(url.searchParams.get('wait'), 'wait', 0), maxWaitMs)
    const messages = await waitForInbox(store, auth, since, wait, signal)
    if (signal.aborted) return
    assertSeatStillValid(auth, store)
    const messagesWithInstance = messages.map(message => ({ ...message, hubInstanceId: store.instanceId }))
    sendJson(response, 200, {
      ok: true,
      hubInstanceId: store.instanceId,
      messages: messagesWithInstance,
      cursor: messages.reduce((max, message) => Math.max(max, message.seq), since),
    })
    return
  }
  if (path === '/messages/recover' && method === 'POST') {
    const auth = requireSeat(request, store)
    const body = await readJson(request)
    assertSeatStillValid(auth, store)
    const diagnostic = optionalString(body, 'diagnostic')
    const claimToken = optionalString(body, 'claimToken')
    if (body.onlyExpired !== undefined && typeof body.onlyExpired !== 'boolean') {
      throw new HttpError(400, 'onlyExpired must be boolean')
    }
    // BUG-969：HTTP 层无 claimToken fencing 的 recover 默认仅回收已过期租约，绝不误杀活 worker。
    const onlyExpired = body.onlyExpired ?? (claimToken === undefined)
    const recovered = store.recoverClaimed(auth.seat, diagnostic, {
      ...(claimToken === undefined ? {} : { claimToken }),
      onlyExpired,
    })
    sendJson(response, 200, { ok: true, recovered })
    return
  }
  if (path.startsWith('/messages/')) {
    const rest = path.slice('/messages/'.length)
    const slash = rest.indexOf('/')
    const id = decodePathSegment(slash === -1 ? rest : rest.slice(0, slash))
    const action = slash === -1 ? '' : rest.slice(slash + 1)
    if (id === '') throw new HttpError(404, 'message id is required')
    if (action === '' && method === 'GET') {
      const auth = requireSeat(request, store)
      const wait = Math.min(queryNonNegativeInt(url.searchParams.get('wait'), 'wait', 0), maxWaitMs)
      const message = await waitForMessage(store, id, auth, wait, signal)
      if (signal.aborted) return
      assertSeatStillValid(auth, store)
      sendJson(response, 200, { ok: true, message })
      return
    }
    if (action === 'claim' && method === 'POST') {
      const auth = requireSeat(request, store)
      const body = await readJson(request)
      assertSeatStillValid(auth, store)
      sendJson(response, 200, { ok: true, message: store.claimMessage(id, auth.seat, requireString(body, 'claimToken')) })
      return
    }
    if (action === 'result' && method === 'POST') {
      const auth = requireSeat(request, store)
      const body = await readJson(request)
      assertSeatStillValid(auth, store)
      const ok = body.ok
      if (typeof ok !== 'boolean') throw new HttpError(400, 'ok must be boolean')
      const text = optionalString(body, 'text')
      const diagnostic = optionalString(body, 'diagnostic')
      const message = store.postResult(id, auth.seat, {
        ok,
        ...(text === undefined ? {} : { text }),
        ...(diagnostic === undefined ? {} : { diagnostic }),
      }, requireString(body, 'claimToken'))
      sendJson(response, 200, { ok: true, message })
      return
    }
    if (action === 'renew' && method === 'POST') {
      const auth = requireSeat(request, store)
      const body = await readJson(request)
      assertSeatStillValid(auth, store)
      sendJson(response, 200, { ok: true, message: store.renewClaim(id, auth.seat, requireString(body, 'claimToken')) })
      return
    }
    if (action === 'ack' && method === 'POST') {
      const auth = requireSeat(request, store)
      assertSeatStillValid(auth, store)
      sendJson(response, 200, { ok: true, message: store.ackMessage(id, auth.seat) })
      return
    }
    if (action === 'cancel' && method === 'POST') {
      const auth = requireSeat(request, store)
      const body = await readJson(request)
      assertSeatStillValid(auth, store)
      const reason = optionalString(body, 'reason') ?? ''
      sendJson(response, 200, { ok: true, message: store.cancelMessage(id, auth.seat, reason) })
      return
    }
  }
  if (path === '/docs' && method === 'GET') {
    requireSeat(request, store)
    sendJson(response, 200, { ok: true, docs: store.listDocs(url.searchParams.get('prefix') ?? '') })
    return
  }
  if (path.startsWith('/docs/') && method === 'GET') {
    requireSeat(request, store)
    const docPath = decodePathSegment(path.slice('/docs/'.length))
    const doc = store.getDoc(docPath)
    if (doc === undefined) throw new HubError('not-found', 'doc not found')
    sendJson(response, 200, { ok: true, doc })
    return
  }
  if (path.startsWith('/docs/') && method === 'PUT') {
    const auth = requireSeat(request, store)
    const docPath = decodePathSegment(path.slice('/docs/'.length))
    const ifMatchHeader = request.headers['if-match']
    if (typeof ifMatchHeader !== 'string' || ifMatchHeader.trim() === '') throw new HttpError(400, 'If-Match is required')
    const ifMatch = strictNonNegativeInt(ifMatchHeader, 'If-Match')
    const body = await readJson(request)
    assertSeatStillValid(auth, store)
    const deleted = body.deleted
    if (deleted !== undefined && typeof deleted !== 'boolean') throw new HttpError(400, 'deleted must be boolean')
    const text = deleted === true
      ? (optionalString(body, 'text') ?? '')
      : requireAllowEmptyString(body, 'text')
    const doc = store.putDoc({
      seat: auth.seat,
      path: docPath,
      text,
      ifMatch,
      ...(deleted === undefined ? {} : { deleted }),
    })
    sendJson(response, 200, { ok: true, doc })
    return
  }
  throw new HttpError(404, 'not found')
}

function statusForHubError(error: HubError): number {
  switch (error.code) {
    case 'invalid': return 400
    case 'not-found': return 404
    case 'forbidden': return 403
    case 'conflict': return 409
    case 'state': return 409
  }
}

function requireBearer(request: IncomingMessage): string {
  const value = request.headers.authorization
  if (typeof value !== 'string' || !value.startsWith('Bearer ')) throw new HttpError(401, 'Bearer token required')
  const token = value.slice('Bearer '.length).trim()
  if (token === '') throw new HttpError(401, 'Bearer token required')
  return token
}

function requireAdmin(request: IncomingMessage, adminToken: string): void {
  const token = requireBearer(request)
  if (!sameSecret(token, adminToken)) throw new HttpError(403, 'admin token required')
}

interface AuthenticatedSeat {
  readonly seat: string
  readonly nodeId: string
  readonly seatEpoch: number
  readonly token: string
}

function requireSeat(request: IncomingMessage, store: HubStore): AuthenticatedSeat {
  const token = requireBearer(request)
  const auth = store.authenticate(token)
  if (auth === undefined) throw new HttpError(401, 'invalid node token')
  return { seat: auth.seat, nodeId: auth.nodeId, seatEpoch: auth.seatEpoch, token }
}

/** BUG-805：长轮询与慢请求体完成后写库前复核 token 与 seatEpoch，杜绝吊销后继续泄密或提交。 */
function assertSeatStillValid(auth: AuthenticatedSeat, store: HubStore): void {
  const live = store.authenticate(auth.token)
  if (live === undefined) throw new HttpError(401, 'node token revoked or seatEpoch rotated')
  if (live.seat !== auth.seat || live.seatEpoch !== auth.seatEpoch) {
    throw new HttpError(401, 'node token revoked or seatEpoch rotated')
  }
}

function sameSecret(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function waitForInbox(
  store: HubStore,
  auth: AuthenticatedSeat,
  since: number,
  waitMs: number,
  signal: AbortSignal,
): Promise<readonly HubMessageView[]> {
  const deadline = Date.now() + waitMs
  for (;;) {
    if (signal.aborted) return []
    assertSeatStillValid(auth, store)
    const messages = store.listMessages({ seat: auth.seat, since })
    const remaining = deadline - Date.now()
    if (messages.length > 0 || remaining <= 0) return messages
    await sleepWithSignal(Math.min(25, remaining), signal)
  }
}

async function waitForMessage(
  store: HubStore,
  id: string,
  auth: AuthenticatedSeat,
  waitMs: number,
  signal: AbortSignal,
): Promise<HubMessageView | undefined> {
  const deadline = Date.now() + waitMs
  for (;;) {
    if (signal.aborted) return undefined
    assertSeatStillValid(auth, store)
    const message = store.getMessage(id, auth.seat)
    const remaining = deadline - Date.now()
    if (isTerminal(message.state) || remaining <= 0) return message
    await sleepWithSignal(Math.min(25, remaining), signal)
  }
}

/**
 * Exhaustive terminal-state table for `HubMessageView['state']`.
 * Adding a new state to `HubMessageState` without classifying it here fails `tsc`.
 */
export const HUB_MESSAGE_TERMINAL_STATE = {
  pending: false,
  claimed: false,
  done: true,
  failed: true,
  canceled: true,
  acked: true,
  sent: true,
} as const satisfies Readonly<Record<HubMessageView['state'], boolean>>

function isTerminal(state: HubMessageView['state']): boolean {
  return HUB_MESSAGE_TERMINAL_STATE[state]
}

const MAX_BODY_BYTES = 2_000_000
const HARD_DROP_BYTES = 16_000_000
const BODY_READ_TIMEOUT_MS = 30_000

async function readJson(request: IncomingMessage): Promise<JsonObject> {
  const rawBuf = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    let totalBytes = 0
    let tooLarge = false
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      cleanup()
      reject(new HttpError(408, 'request body timeout'))
    }, BODY_READ_TIMEOUT_MS)
    timer.unref()
    const cleanup = (): void => {
      clearTimeout(timer)
      request.off('data', onData)
      request.off('end', onEnd)
      request.off('error', onError)
      request.off('aborted', onAborted)
      request.off('close', onClose)
    }
    const onAborted = (): void => {
      if (settled) return
      settled = true
      cleanup()
      reject(new HttpError(400, 'request aborted'))
    }
    const onClose = (): void => {
      if (settled || request.complete) return
      settled = true
      cleanup()
      reject(new HttpError(400, 'request closed before end'))
    }
    const onError = (err: Error): void => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }
    const onData = (chunk: Buffer | string): void => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8')
      totalBytes += buf.byteLength
      if (totalBytes > HARD_DROP_BYTES) {
        settled = true
        cleanup()
        request.pause()
        reject(new HttpError(413, 'request body too large'))
        return
      }
      if (!tooLarge) {
        if (totalBytes > MAX_BODY_BYTES) {
          tooLarge = true
          chunks.length = 0
        } else {
          chunks.push(buf)
        }
      }
    }
    const onEnd = (): void => {
      if (settled) return
      settled = true
      cleanup()
      if (tooLarge) {
        reject(new HttpError(413, 'request body too large'))
        return
      }
      resolve(Buffer.concat(chunks))
    }
    request.on('data', onData)
    request.on('end', onEnd)
    request.on('error', onError)
    request.once('aborted', onAborted)
    request.once('close', onClose)
  })
  const raw = rawBuf.toString('utf8')
  if (raw.trim() === '') return {}
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'request body must be JSON')
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(400, 'request body must be an object')
  }
  return value as JsonObject
}

function decodePathSegment(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    throw new HttpError(400, 'invalid path encoding')
  }
}

function requireString(body: JsonObject, key: string): string {
  const value = body[key]
  if (typeof value !== 'string' || value === '') throw new HttpError(400, `${key} must be a non-empty string`)
  return value
}

function requireAllowEmptyString(body: JsonObject, key: string): string {
  const value = body[key]
  if (typeof value !== 'string') throw new HttpError(400, `${key} must be a string`)
  return value
}

function optionalString(body: JsonObject, key: string): string | undefined {
  const value = body[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new HttpError(400, `${key} must be a string`)
  return value
}

function optionalNumber(body: JsonObject, key: string): number | undefined {
  const value = body[key]
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new HttpError(400, `${key} must be an integer`)
  return value
}

function strictNonNegativeInt(raw: string, name: string): number {
  const trimmed = raw.trim()
  if (!/^\d+$/u.test(trimmed)) throw new HttpError(400, `${name} must be a non-negative integer`)
  const value = Number(trimmed)
  if (!Number.isSafeInteger(value)) throw new HttpError(400, `${name} must be a non-negative integer`)
  return value
}

function queryNonNegativeInt(raw: string | null, name: string, fallback: number): number {
  if (raw === null || raw === '') return fallback
  return strictNonNegativeInt(raw, name)
}

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  if (response.writableEnded || response.destroyed) return
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  if (!response.req.complete) response.setHeader('connection', 'close')
  response.end(JSON.stringify(payload))
}

// Re-export types used by client modules without a deep type import.
export type { HubDocRecord, HubMessageView, HubSeatRecord }
