/**
 * company-node consult HTTP surface (S1): constant-time Bearer check, strict
 * request schema, and a thin Node webServer adapter.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { COMPANY_NODE_CONSULT_PATH } from './provider.ts'
import type { DutyConsultInput, DutyConsultReply, DutyConsultFailure } from './duty-shell.ts'

export const MAX_CONSULT_REQUEST_BYTES = 512 * 1024

export interface ConsultHttpRequest {
  readonly method: string | undefined
  readonly authorization?: string
  readonly body: string
}

export interface ConsultHttpResponse {
  readonly status: number
  readonly body: string
}

export interface ConsultHttpDeps {
  readonly token: string | undefined
  readonly consult: (input: DutyConsultInput, signal?: AbortSignal) => Promise<DutyConsultReply>
}

/** Constant-time comparison, hashing both sides so token lengths do not leak. */
export function isAuthorizedCompanyNodeRequest(
  authorization: string | undefined,
  token: string | undefined,
): boolean {
  if (token === undefined) return false
  const expected = token.trim()
  if (expected === '') return false
  if (authorization === undefined) return false
  const match = /^Bearer\s+(.+)$/iu.exec(authorization.trim())
  if (match === null) return false
  const given = match[1]
  if (given === undefined) return false
  const left = createHash('sha256').update(given).digest()
  const right = createHash('sha256').update(expected).digest()
  return left.length === right.length && timingSafeEqual(left, right)
}

const consultBodyObjectSchema = z.object({
  version: z.unknown().optional(),
  consultId: z.unknown().optional(),
  from: z.unknown().optional(),
  to: z.unknown().optional(),
  threadKey: z.unknown().optional(),
  prompt: z.unknown().optional(),
}).loose()

/** Validate the versioned consult body; returns a typed input or an error. */
export function parseCompanyNodeConsultBody(
  body: string,
): { readonly ok: true; readonly value: DutyConsultInput } | { readonly ok: false; readonly error: string } {
  if (Buffer.byteLength(body, 'utf8') > MAX_CONSULT_REQUEST_BYTES) {
    return { ok: false, error: 'request body too large' }
  }
  let value: unknown
  try {
    value = JSON.parse(body)
  } catch {
    return { ok: false, error: 'request body is not valid JSON' }
  }
  const parsedObj = consultBodyObjectSchema.safeParse(value)
  if (!parsedObj.success) {
    return { ok: false, error: 'request body must be an object' }
  }
  const record = parsedObj.data
  if (record.version !== 1) return { ok: false, error: 'version must be 1' }
  if (typeof record.consultId !== 'string' || record.consultId.trim() === '') {
    return { ok: false, error: 'consultId is required' }
  }
  if (typeof record.from !== 'string' || !isRoleId(record.from)) {
    return { ok: false, error: 'from must be a company role id' }
  }
  if (typeof record.to !== 'string' || !isRoleId(record.to)) {
    return { ok: false, error: 'to must be a company role id' }
  }
  if (typeof record.threadKey !== 'string' || record.threadKey.trim() === '') {
    return { ok: false, error: 'threadKey is required' }
  }
  if (typeof record.prompt !== 'string' || record.prompt.trim() === '') {
    return { ok: false, error: 'prompt is required' }
  }
  return {
    ok: true,
    value: {
      consultId: record.consultId,
      from: record.from,
      to: record.to,
      threadKey: record.threadKey,
      prompt: record.prompt,
    },
  }
}

/** Pure HTTP request handler; the Node adapter only reads/writes bytes. */
export async function handleCompanyNodeConsultRequest(
  request: ConsultHttpRequest,
  deps: ConsultHttpDeps,
  signal?: AbortSignal,
): Promise<ConsultHttpResponse> {
  if (!isAuthorizedCompanyNodeRequest(request.authorization, deps.token)) {
    return jsonResponse(403, { error: 'forbidden' })
  }
  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'method not allowed' })
  }
  const parsed = parseCompanyNodeConsultBody(request.body)
  if (!parsed.ok) return jsonResponse(400, { error: parsed.error })
  let reply: DutyConsultReply
  try {
    reply = await deps.consult(parsed.value, signal)
  } catch {
    return jsonResponse(500, { error: 'duty consult failed' })
  }
  return jsonResponse(200, reply)
}

/** Node HTTP route adapter registered with the host webServer. */
export interface ConsultWebServer {
  register(route: {
    readonly kind: 'exact'
    readonly path: string
    readonly auth: 'anonymous'
    readonly handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>
  }): () => void
}

/** Register POST /company-node/consult with an explicit Bearer check in-body. */
export function registerCompanyNodeConsultRoute(webServer: ConsultWebServer, deps: ConsultHttpDeps): () => void {
  return webServer.register({
    kind: 'exact',
    path: COMPANY_NODE_CONSULT_PATH,
    auth: 'anonymous',
    handler: async (req, res) => {
      const authorization = normalizeAuthorization(req.headers.authorization)
      if (req.method !== 'POST' || !isAuthorizedCompanyNodeRequest(authorization, deps.token)) {
        writeJson(
          res,
          await handleCompanyNodeConsultRequest({ method: req.method, ...(authorization === undefined ? {} : { authorization }), body: '' }, deps),
          true,
        )
        return
      }
      // BUG-1081：在读请求体前同步挂载断连监听，消除 readLimitedBody 结束到 handle 调用间的微任务竞态。
      const reqAbort = new AbortController()
      const onDisconnect = (): void => {
        if (!res.writableEnded) reqAbort.abort()
      }
      const onReqAborted = (): void => { reqAbort.abort() }
      req.once('aborted', onReqAborted)
      res.once('close', onDisconnect)
      try {
        let body: string
        try {
          body = await readLimitedBody(req)
        } catch (error) {
          if (error instanceof BodyTooLargeError) {
            // BUG-824：先发送完整 413 + connection: close，待响应 finish 再销毁 req，避免客户端收到 ECONNRESET。
            res.once('finish', () => {
              if (!req.destroyed) req.destroy()
            })
            writeJson(res, jsonResponse(413, { error: 'request body too large' }), true)
            return
          }
          writeJson(res, jsonResponse(400, { error: 'request body unreadable' }), true)
          return
        }
        if (res.destroyed || req.socket.destroyed) reqAbort.abort()
        const response = await handleCompanyNodeConsultRequest({
          method: req.method,
          ...(authorization === undefined ? {} : { authorization }),
          body,
        }, deps, reqAbort.signal)
        writeJson(res, response)
      } finally {
        req.off('aborted', onReqAborted)
        res.off('close', onDisconnect)
      }
    },
  })
}

class BodyTooLargeError extends Error {}

const BODY_READ_TIMEOUT_MS = 30_000

async function readLimitedBody(req: IncomingMessage): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error('request body timeout'))
    }, BODY_READ_TIMEOUT_MS)
    timer.unref()
    const cleanup = (): void => {
      clearTimeout(timer)
      req.off('data', onData)
      req.off('end', onEnd)
      req.off('error', onError)
      req.off('aborted', onAborted)
      req.off('close', onClose)
    }
    const onData = (chunk: Buffer | string): void => {
      if (settled) return
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8')
      total += buf.byteLength
      if (total > MAX_CONSULT_REQUEST_BYTES) {
        settled = true
        cleanup()
        chunks.length = 0
        req.pause()
        reject(new BodyTooLargeError())
        return
      }
      chunks.push(buf)
    }
    const onEnd = (): void => {
      if (settled) return
      settled = true
      cleanup()
      resolve(Buffer.concat(chunks).toString('utf8'))
    }
    const onError = (err: Error): void => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }
    const onAborted = (): void => {
      if (settled) return
      settled = true
      cleanup()
      chunks.length = 0
      reject(new Error('request aborted'))
    }
    const onClose = (): void => {
      if (settled || req.complete) return
      settled = true
      cleanup()
      chunks.length = 0
      reject(new Error('request closed before end'))
    }
    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onError)
    req.once('aborted', onAborted)
    req.once('close', onClose)
  })
}

function normalizeAuthorization(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return undefined
}

function jsonResponse(status: number, payload: unknown): ConsultHttpResponse {
  return { status, body: JSON.stringify(payload) }
}

function writeJson(res: ServerResponse, response: ConsultHttpResponse, closeConnection = false): void {
  if (res.writableEnded || res.destroyed) return
  res.writeHead(response.status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(Buffer.byteLength(response.body)),
    ...(closeConnection ? { connection: 'close' } : {}),
  })
  res.end(response.body)
}

// Keep the failure vocabulary imported where the reply is constructed downstream.
export type { DutyConsultFailure }
