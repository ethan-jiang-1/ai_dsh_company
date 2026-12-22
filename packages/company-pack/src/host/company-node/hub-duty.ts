/**
 * S2 Hub duty worker: claims pending consults for this seat, runs them through
 * the existing DutyShell, and posts the result. On startup it marks leftover
 * claimed messages failed instead of rerunning them.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { HUB_CONSULT_LEASE_MS, type HubMessageView } from '../hub/hub-store.ts'
import type { DutyConsultInput, DutyConsultReply } from './duty-shell.ts'
import { defaultCompanyHubFetch, type CompanyHubFetch, type CompanyHubFetchInit } from './provider.ts'
import { enqueueHubNotice, readHubNoticeOutbox, recordHubNoticeAttempt, removeHubNotice } from './hub-notice-outbox.ts'

export interface HubDutyWorkerOptions {
  readonly seat: string
  readonly hubUrl: string
  readonly token: string
  readonly consult: (input: DutyConsultInput, signal?: AbortSignal) => Promise<DutyConsultReply>
  readonly notice?: (message: HubMessageView) => void | boolean | Promise<void | boolean>
  readonly initialCursor?: number
  readonly initialHubInstanceId?: string
  readonly fetchImpl?: CompanyHubFetch
  readonly pollWaitMs?: number
  readonly retryBaseMs?: number
  readonly retryMaxMs?: number
  readonly onError?: (error: unknown) => void
  /** Lease renewal period in tests; defaults to one third of the Hub claim lease. */
  readonly leaseRenewMs?: number
}

/** Capped exponential backoff delay for consecutive Hub poll failures (BUG-763). */
export function hubDutyRetryDelayMs(consecutiveFailures: number, baseMs = 100, maxMs = 5000): number {
  if (baseMs <= 0) return 0
  const step = Math.max(0, consecutiveFailures - 1)
  return Math.min(maxMs, baseMs * (2 ** step))
}

export interface HubDutyWorkerHandle {
  stop(): Promise<void>
}

export interface HubNoticeInput {
  readonly hubUrl: string
  readonly token: string
  readonly to: string
  readonly threadKey: string
  readonly body: string
  readonly parentId?: string
  readonly dedupKey?: string
  readonly fetchImpl?: CompanyHubFetch
  /** Override the in-call retry delays (outbox flush uses one attempt per tick). */
  readonly retryDelaysMs?: readonly number[]
}

export class HubNoticeHttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
    this.name = 'HubNoticeHttpError'
  }
}

const PERMANENT_HUB_NOTICE_STATUSES: ReadonlySet<number> = new Set([400, 413, 415, 422])

export function isPermanentHubNoticeError(error: unknown): boolean {
  // BUG-858：408/401/403/404/429 可能是超时、轮换或重置窗口的瞬态错误，绝不能永久删 outbox。
  return error instanceof HubNoticeHttpError && PERMANENT_HUB_NOTICE_STATUSES.has(error.status)
}

export type DurableHubNoticeResult =
  | { readonly delivery: 'sent'; readonly dedupKey: string; readonly message: HubMessageView }
  | { readonly delivery: 'queued'; readonly dedupKey: string; readonly error: string }

const NOTICE_RETRY_DELAYS_MS = [150, 450] as const

/** Post a node-owned notice to another seat's Hub inbox (owner answer relay). */
export async function postHubNotice(input: HubNoticeInput): Promise<HubMessageView> {
  const fetchImpl: CompanyHubFetch = input.fetchImpl ?? defaultCompanyHubFetch
  const url = `${input.hubUrl.replace(/\/+$/u, '')}/notices`
  const requestBody = JSON.stringify({
    to: input.to,
    threadKey: input.threadKey,
    body: input.body,
    ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
    ...(input.dedupKey === undefined ? {} : { dedupKey: input.dedupKey }),
  })
  const retryDelays = input.retryDelaysMs ?? NOTICE_RETRY_DELAYS_MS
  for (let attempt = 0; ; attempt += 1) {
    let response: Response
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${input.token}`, 'content-type': 'application/json' },
        body: requestBody,
        signal: AbortSignal.timeout(30_000),
      })
    } catch (error) {
      if (attempt >= retryDelays.length) throw error
      await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]))
      continue
    }
    if ((response.status >= 500 || response.status === 429) && attempt < retryDelays.length) {
      await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]))
      continue
    }
    if (!response.ok) throw new HubNoticeHttpError(response.status, `Hub notice failed: HTTP ${String(response.status)}`)
    const payload = asRecord(await response.json())
    return messageFromPayload(payload)
  }
}

/**
 * Post a critical notice and, if the Hub stays transiently unreachable (5xx/429/network),
 * persist it in the node outbox and return `{ delivery: 'queued' }` so callers can record
 * outbound tracking without causing duplicate ambiguous retries (BUG-821).
 * Permanent 4xx errors (except 429) are never enqueued and rethrow immediately.
 */
export async function postHubNoticeDurably(
  input: HubNoticeInput & { readonly workspace: string },
): Promise<DurableHubNoticeResult> {
  const dedupKey = input.dedupKey ?? `hub-notice:${randomUUID()}`
  try {
    const message = await postHubNotice({ ...input, dedupKey })
    return { delivery: 'sent', dedupKey, message }
  } catch (error) {
    if (isPermanentHubNoticeError(error)) throw error
    const errorText = error instanceof Error ? error.message : String(error)
    if (input.workspace.trim() !== '') {
      const queued = enqueueHubNotice(input.workspace, {
        dedupKey,
        hubUrl: input.hubUrl.replace(/\/+$/u, ''),
        to: input.to,
        threadKey: input.threadKey,
        body: input.body,
        ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
        createdAt: new Date().toISOString(),
        attempts: 0,
        lastError: errorText,
      })
      if (queued) return { delivery: 'queued', dedupKey, error: errorText }
    }
    throw error
  }
}

/** Retry one pass over durable notices; called by duty-host's 5s tick. */
export async function flushHubNoticeOutbox(options: {
  readonly workspace: string
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
  readonly nowMs?: number
}): Promise<number> {
  if (options.workspace.trim() === '') return 0
  const base = options.hubUrl.replace(/\/+$/u, '')
  const nowMs = options.nowMs ?? Date.now()
  let delivered = 0
  for (const entry of readHubNoticeOutbox(options.workspace)) {
    if (entry.hubUrl !== base) continue
    if (entry.nextRetryAt !== undefined && nowMs < entry.nextRetryAt) continue
    try {
      await postHubNotice({
        hubUrl: base,
        token: options.hubToken,
        to: entry.to,
        threadKey: entry.threadKey,
        body: entry.body,
        ...(entry.parentId === undefined ? {} : { parentId: entry.parentId }),
        dedupKey: entry.dedupKey,
        ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
        retryDelaysMs: [],
      })
      removeHubNotice(options.workspace, entry.dedupKey, entry.hubUrl)
      delivered += 1
    } catch (error) {
      if (isPermanentHubNoticeError(error)) {
        // 永久 4xx 毒丸直接移出 outbox，避免无限重试风暴（BUG-821）。
        removeHubNotice(options.workspace, entry.dedupKey, entry.hubUrl)
      } else {
        recordHubNoticeAttempt(
          options.workspace,
          entry.dedupKey,
          error instanceof Error ? error.message : String(error),
          nowMs,
          entry.hubUrl,
        )
      }
    }
  }
  return delivered
}

interface HubListResult {
  readonly messages: readonly HubMessageView[]
  readonly hubInstanceId?: string
}

interface HubDutyClient {
  recover(diagnostic: string, signal: AbortSignal): Promise<number>
  listMessages(since: number, signal: AbortSignal): Promise<HubListResult>
  claim(id: string, claimToken: string, signal: AbortSignal): Promise<HubMessageView>
  postResult(
    id: string,
    result: { readonly ok: boolean; readonly text?: string; readonly diagnostic?: string },
    signal: AbortSignal,
  ): Promise<HubMessageView>
  renew(id: string, claimToken: string, signal: AbortSignal): Promise<HubMessageView>
}

export function startHubDutyWorker(options: HubDutyWorkerOptions): HubDutyWorkerHandle {
  if (options.seat === '' || options.token === '' || options.hubUrl === '') {
    throw new Error('Hub duty worker needs seat, hubUrl and token')
  }
  const controller = new AbortController()
  const fetchImpl: CompanyHubFetch = options.fetchImpl ?? defaultCompanyHubFetch
  const claimToken = `duty-worker-${randomBytes(8).toString('hex')}`
  const client = createClient(options.hubUrl, options.token, fetchImpl, options.pollWaitMs ?? 25_000, claimToken)
  const run = runWorker(client, options, controller.signal, claimToken)
    .catch((error: unknown) => {
      if (!controller.signal.aborted) options.onError?.(error)
    })
  return {
    async stop(): Promise<void> {
      controller.abort()
      await run
    },
  }
}

async function runWorker(
  client: HubDutyClient,
  options: HubDutyWorkerOptions,
  signal: AbortSignal,
  claimToken: string,
): Promise<void> {
  let cursor = options.initialCursor ?? 0
  let currentHubInstanceId = options.initialHubInstanceId
  let recovered = false
  let consecutiveFailures = 0
  const inFlightConsults = new Set<string>()
  const inFlightControllers = new Map<string, AbortController>()
  let epochController = new AbortController()
  let epochGen = 0
  const retryBaseMs = options.retryBaseMs ?? 100
  const retryMaxMs = options.retryMaxMs ?? 5000
  while (!signal.aborted) {
    if (!recovered) {
      try {
        await client.recover('duty worker restarted mid-turn; re-ask', signal)
        recovered = true
        consecutiveFailures = 0
      } catch (error) {
        if (isAborted(signal)) return
        consecutiveFailures += 1
        options.onError?.(error)
        await sleepWithSignal(hubDutyRetryDelayMs(consecutiveFailures, retryBaseMs, retryMaxMs), signal)
        continue
      }
    }
    let listed: HubListResult
    try {
      listed = await client.listMessages(cursor, signal)
      consecutiveFailures = 0
    } catch (error) {
      if (isAborted(signal)) return
      consecutiveFailures += 1
      options.onError?.(error)
      await sleepWithSignal(hubDutyRetryDelayMs(consecutiveFailures, retryBaseMs, retryMaxMs), signal)
      continue
    }
    // BUG-821：Hub 换库/重置后顶层 hubInstanceId 变更，活体 worker 立即归零 cursor 并从 0 重拉。
    if (listed.hubInstanceId !== undefined) {
      if (currentHubInstanceId !== undefined && listed.hubInstanceId !== currentHubInstanceId) {
        // BUG-1015：abort 旧纪元全部在途 consult 并清空映射，防同 ID 新请求被丢弃及旧 turn 串写新 Hub。
        epochController.abort()
        epochController = new AbortController()
        epochGen += 1
        for (const inflight of inFlightControllers.values()) inflight.abort()
        inFlightControllers.clear()
        inFlightConsults.clear()
        cursor = 0
        // BUG-894：换纪元后必须重新 recover——新 Hub 里本席 claimed 的 consult 要标 failed 而不是等租约过期后重跑。
        recovered = false
        currentHubInstanceId = listed.hubInstanceId
        await sleepWithSignal(10, signal)
        continue
      }
      currentHubInstanceId = listed.hubInstanceId
    }
    const messages = listed.messages
    let blocked = false
    let progressed = false
    for (const message of messages) {
      let handled = true
      if (message.kind === 'consult' && message.state === 'pending') {
        const epochKey = `${String(epochGen)}\0${message.id}`
        if (!inFlightConsults.has(epochKey)) {
          inFlightConsults.add(epochKey)
          progressed = true
          const epochSignal = AbortSignal.any([signal, epochController.signal])
          void handleConsult(client, options, message, claimToken, epochSignal, inFlightControllers, epochKey)
            .catch((error: unknown) => {
              if (!epochSignal.aborted) options.onError?.(error)
            })
            .finally(() => { inFlightConsults.delete(epochKey) })
        }
      } else if (message.kind === 'cancel') {
        // Hub cancel is delivered as a separate message with parentId = consult id (BUG-861).
        const parentId = typeof message.parentId === 'string' ? message.parentId : ''
        if (parentId !== '') inFlightControllers.get(`${String(epochGen)}\0${parentId}`)?.abort()
      } else if (message.kind === 'notice' && message.state === 'sent' && options.notice !== undefined) {
        try {
          // false or thrown error means local delivery/inbox failed: fail closed and pause cursor (BUG-820).
          if (await options.notice(message) === false) handled = false
        } catch (error) {
          handled = false
          options.onError?.(error)
        }
      }
      if (!handled) {
        blocked = true
        break
      }
      if (message.seq > cursor) {
        cursor = message.seq
        progressed = true
      }
    }
    if (blocked) await sleepWithSignal(100, signal)
    else if (messages.length === 0) await sleepWithSignal(25, signal)
    else if (!progressed) {
      // Old pending consults already in flight have seq <= cursor and make listMessages non-empty;
      // don't hot-loop at 40 req/s while waiting for their result (BUG-855).
      await sleepWithSignal(Math.min(1000, Math.max(100, options.pollWaitMs ?? 25_000)), signal)
    }
  }
}

async function retryDutyOp<T>(
  op: () => Promise<T>,
  signal: AbortSignal,
  delaysMs: readonly number[] = [100, 300],
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await op()
    } catch (error) {
      if (isAborted(signal) || attempt >= delaysMs.length) throw error
      await sleepWithSignal(delaysMs[attempt] ?? 100, signal)
    }
  }
}

async function handleConsult(
  client: HubDutyClient,
  options: HubDutyWorkerOptions,
  message: HubMessageView,
  claimToken: string,
  signal: AbortSignal,
  inFlightControllers: Map<string, AbortController>,
  controllerKey: string,
): Promise<void> {
  const localAbort = new AbortController()
  const combined = AbortSignal.any([signal, localAbort.signal])
  inFlightControllers.set(controllerKey, localAbort)
  try {
    await retryDutyOp(() => client.claim(message.id, claimToken, combined), combined)
    // BUG-842：Hub claim lease is 10m while a Hub duty turn may run 30m; keep it alive while consulting.
    const renewEveryMs = options.leaseRenewMs ?? Math.max(1000, Math.floor(HUB_CONSULT_LEASE_MS / 3))
    let stopped = false
    const lease = { lost: false }
    const timer = setInterval(() => {
      if (stopped || combined.aborted) return
      void client.renew(message.id, claimToken, combined).catch((error: unknown) => {
        if (combined.aborted) return
        options.onError?.(error)
        // BUG-883：租约已失（409/404/401 等）→ 立即中止本轮并标 failed，绝不 postResult 后重新 claim 重跑。
        if (isLeaseLostHubError(error)) {
          lease.lost = true
          localAbort.abort()
        }
      })
    }, renewEveryMs)
    timer.unref()
    let reply
    try {
      reply = await options.consult({
        consultId: message.id,
        from: message.fromSeat,
        to: message.toSeat,
        threadKey: message.threadKey,
        prompt: message.body,
      }, combined)
    } catch (error) {
      if (!lease.lost) {
        // BUG-977：consult() 非取消异常立即回传 failed 终态，避免租约悬挂 10m 后静默重跑。
        stopped = true
        clearInterval(timer)
        if (!combined.aborted) {
          const diagnostic = error instanceof Error && error.message !== '' ? error.message : 'duty consult threw'
          await retryDutyOp(() => client.postResult(message.id, { ok: false, diagnostic }, combined), combined, [100, 300, 900])
            .catch((postError: unknown) => { if (!combined.aborted) options.onError?.(postError) })
        }
        throw error
      }
      reply = undefined
    } finally {
      stopped = true
      clearInterval(timer)
    }
    if (lease.lost) {
      // BUG-1015: never settle a lease-lost consult after epoch/stop abort, or we could fail a new Hub's same-ID consult.
      if (signal.aborted) return
      await settleLeaseLost(client, message.id, claimToken, signal)
      return
    }
    if (reply === undefined) return
    if (combined.aborted) return
    await retryDutyOp(() => client.postResult(message.id, {
      ok: reply.ok,
      ...(reply.text == null ? {} : { text: reply.text }),
      ...(reply.ok ? {} : { diagnostic: reply.diagnostic ?? reply.failure ?? 'duty consult failed' }),
    }, combined), combined, [100, 300, 900])
  } finally {
    if (inFlightControllers.get(controllerKey) === localAbort) {
      inFlightControllers.delete(controllerKey)
    }
  }
}

function createClient(
  hubUrl: string,
  token: string,
  fetchImpl: CompanyHubFetch,
  pollWaitMs: number,
  claimToken: string,
): HubDutyClient {
  const base = hubUrl.replace(/\/+$/u, '')
  const authorization = `Bearer ${token}`
  const headers = { authorization, 'content-type': 'application/json' }
  const request = (path: string, init: CompanyHubFetchInit, timeoutMs = 30_000): Promise<unknown> =>
    requestJson(fetchImpl, `${base}${path}`, {
      ...init,
      signal: AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)]),
    })
  return {
    async recover(diagnostic: string, signal: AbortSignal): Promise<number> {
      // BUG-969：restart 恢复显式传入 onlyExpired: false 以终结本席位遗留 claimed 行（单活进程语义），
      // 其余无 fencing 的 HTTP /messages/recover 默认只回收过期租约。
      const payload = asRecord(await request('/messages/recover', {
        method: 'POST', headers, body: JSON.stringify({ diagnostic, onlyExpired: false }), signal,
      }))
      if (payload === undefined) throw new Error('Hub recover response is invalid')
      if (payload.ok !== true || typeof payload.recovered !== 'number') {
        throw new Error('Hub recover response is invalid')
      }
      return payload.recovered
    },
    async listMessages(since: number, signal: AbortSignal): Promise<HubListResult> {
      const payload = asRecord(await request(
        `/messages?since=${String(since)}&wait=${String(pollWaitMs)}`,
        { method: 'GET', headers: { authorization }, signal },
        pollWaitMs + 15_000,
      ))
      if (payload === undefined) throw new Error('Hub inbox response is invalid')
      if (payload.ok !== true || !Array.isArray(payload.messages)) {
        throw new Error('Hub inbox response is invalid')
      }
      const hubInstanceId = typeof payload.hubInstanceId === 'string' && payload.hubInstanceId !== ''
        ? payload.hubInstanceId
        : undefined
      return {
        messages: payload.messages as HubMessageView[],
        ...(hubInstanceId === undefined ? {} : { hubInstanceId }),
      }
    },
    async claim(id: string, claimToken: string, signal: AbortSignal): Promise<HubMessageView> {
      const payload = asRecord(await request(`/messages/${encodeURIComponent(id)}/claim`, {
        method: 'POST', headers, body: JSON.stringify({ claimToken }), signal,
      }))
      return messageFromPayload(payload)
    },
    async postResult(id, result, signal): Promise<HubMessageView> {
      const payload = asRecord(await request(`/messages/${encodeURIComponent(id)}/result`, {
        method: 'POST', headers, body: JSON.stringify({ ...result, claimToken }), signal,
      }))
      return messageFromPayload(payload)
    },
    async renew(id, token, signal): Promise<HubMessageView> {
      const payload = asRecord(await request(`/messages/${encodeURIComponent(id)}/renew`, {
        method: 'POST', headers, body: JSON.stringify({ claimToken: token }), signal,
      }))
      return messageFromPayload(payload)
    },
  }
}

/** BUG-883：带 HTTP 状态的 Hub 错误，供续约失败区分「租约已失」与瞬态网络错。 */
class HubDutyHttpError extends Error {
  constructor(readonly status: number) {
    super(`Hub request failed: HTTP ${String(status)}`)
    this.name = 'HubDutyHttpError'
  }
}

function isLeaseLostHubError(error: unknown): boolean {
  return error instanceof HubDutyHttpError && error.status >= 400 && error.status < 500 && error.status !== 429
}

/** BUG-883：租约已失后不再重跑同一 consult——若仍可 claim（pending）就直接记 failed。 */
async function settleLeaseLost(client: HubDutyClient, id: string, claimToken: string, epochSignal: AbortSignal): Promise<void> {
  if (epochSignal.aborted) return
  const signal = AbortSignal.any([epochSignal, AbortSignal.timeout(10_000)])
  try {
    await client.claim(id, claimToken, signal)
  } catch {
    // intentional-fallback: another worker owns it now, or the state is not claimable — do not re-run.
    return
  }
  if (signal.aborted) return
  try {
    await client.postResult(id, { ok: false, diagnostic: 'duty consult lease lost; worker aborted without re-running' }, signal)
  } catch {
    // intentional-fallback: the claim was taken back by someone else; leave it to that worker.
  }
}

async function requestJson(
  fetchImpl: CompanyHubFetch,
  url: string,
  init: CompanyHubFetchInit,
): Promise<unknown> {
  const response = await fetchImpl(url, init)
  if (!response.ok) throw new HubDutyHttpError(response.status)
  return await response.json()
}

function messageFromPayload(payload: { readonly [key: string]: unknown } | undefined): HubMessageView {
  if (payload === undefined) throw new Error('Hub message response is invalid')
  if (payload.ok !== true) throw new Error('Hub message response is invalid')
  const message = payload.message
  if (typeof message !== 'object' || message === null || Array.isArray(message)) {
    throw new Error('Hub message response is invalid')
  }
  return message as HubMessageView
}

function asRecord(value: unknown): { readonly [key: string]: unknown } | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return value as { readonly [key: string]: unknown }
}

export function sleepWithSignal(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      resolve()
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted
}
