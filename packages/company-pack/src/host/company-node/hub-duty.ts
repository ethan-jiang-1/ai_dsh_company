/**
 * S2 Hub duty worker: claims pending consults for this seat, runs them through
 * the existing DutyShell, and posts the result. On startup it marks leftover
 * claimed messages failed instead of rerunning them.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import type { HubMessageView } from '../hub/hub-store.ts'
import type { DutyConsultInput, DutyConsultReply } from './duty-shell.ts'
import { defaultCompanyHubFetch, type CompanyHubFetch, type CompanyHubFetchInit } from './provider.ts'
import { enqueueHubNotice, readHubNoticeOutbox, recordHubNoticeAttempt, removeHubNotice } from './hub-notice-outbox.ts'

export interface HubDutyWorkerOptions {
  readonly seat: string
  readonly hubUrl: string
  readonly token: string
  readonly consult: (input: DutyConsultInput) => Promise<DutyConsultReply>
  readonly notice?: (message: HubMessageView) => void | boolean | Promise<void | boolean>
  /** Called after one poll batch so the inbox can finish its seen-ID migration. */
  readonly noticeBatchDone?: (cursor: number) => void | Promise<void>
  readonly initialCursor?: number
  readonly fetchImpl?: CompanyHubFetch
  readonly pollWaitMs?: number
  readonly retryBaseMs?: number
  readonly retryMaxMs?: number
  readonly onError?: (error: unknown) => void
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
    if (response.status >= 500 && attempt < retryDelays.length) {
      await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]))
      continue
    }
    if (!response.ok) throw new Error(`Hub notice failed: HTTP ${String(response.status)}`)
    const payload = asRecord(await response.json())
    return messageFromPayload(payload)
  }
}

/**
 * Post a critical notice and, if the Hub stays unreachable after the in-call
 * retries, persist it in the node outbox for the duty-host tick to retry.
 * The generated dedupKey is reused by every attempt, so a response-loss retry
 * is idempotent on the Hub side.
 */
export async function postHubNoticeDurably(
  input: HubNoticeInput & { readonly workspace: string },
): Promise<HubMessageView> {
  const dedupKey = input.dedupKey ?? `hub-notice:${randomUUID()}`
  try {
    return await postHubNotice({ ...input, dedupKey })
  } catch (error) {
    if (input.workspace.trim() !== '') {
      enqueueHubNotice(input.workspace, {
        dedupKey,
        hubUrl: input.hubUrl.replace(/\/+$/u, ''),
        to: input.to,
        threadKey: input.threadKey,
        body: input.body,
        ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
        createdAt: new Date().toISOString(),
        attempts: 0,
        lastError: error instanceof Error ? error.message : String(error),
      })
    }
    throw error
  }
}

/**
 * A legacy inbox only has `lastNoticeSeq`; before trusting it as proof that
 * seq≤watermark are old messages, verify the Hub still has a message at that
 * exact seq for this seat. A replaced/reset Hub (seq restarted) answers false,
 * so the watermark must not swallow its new low-seq notices.
 */
export async function probeHubNoticeContinuity(options: {
  readonly hubUrl: string
  readonly hubToken: string
  readonly seat: string
  readonly lastNoticeSeq: number
  readonly fetchImpl?: CompanyHubFetch
}): Promise<boolean> {
  if (options.lastNoticeSeq <= 0) return true
  const fetchImpl: CompanyHubFetch = options.fetchImpl ?? defaultCompanyHubFetch
  const base = options.hubUrl.replace(/\/+$/u, '')
  const res = await fetchImpl(`${base}/messages?since=${String(options.lastNoticeSeq - 1)}&wait=0`, {
    method: 'GET',
    headers: { authorization: `Bearer ${options.hubToken}` },
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`Hub messages probe failed: HTTP ${String(res.status)}`)
  const payload = asRecord(await res.json())
  if (payload?.ok !== true || !Array.isArray(payload.messages)) throw new Error('Hub messages probe response is invalid')
  return payload.messages.some(message => asRecord(message)?.seq === options.lastNoticeSeq)
}

/** Retry one pass over durable notices; called by duty-host's 5s tick. */
export async function flushHubNoticeOutbox(options: {
  readonly workspace: string
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
}): Promise<number> {
  if (options.workspace.trim() === '') return 0
  const base = options.hubUrl.replace(/\/+$/u, '')
  let delivered = 0
  for (const entry of readHubNoticeOutbox(options.workspace)) {
    if (entry.hubUrl !== base) continue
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
      removeHubNotice(options.workspace, entry.dedupKey)
      delivered += 1
    } catch (error) {
      recordHubNoticeAttempt(options.workspace, entry.dedupKey, error instanceof Error ? error.message : String(error))
    }
  }
  return delivered
}

interface HubDutyClient {
  recover(diagnostic: string, signal: AbortSignal): Promise<number>
  listMessages(since: number, signal: AbortSignal): Promise<readonly HubMessageView[]>
  claim(id: string, claimToken: string, signal: AbortSignal): Promise<HubMessageView>
  postResult(
    id: string,
    result: { readonly ok: boolean; readonly text?: string; readonly diagnostic?: string },
    signal: AbortSignal,
  ): Promise<HubMessageView>
}

export function startHubDutyWorker(options: HubDutyWorkerOptions): HubDutyWorkerHandle {
  if (options.seat === '' || options.token === '' || options.hubUrl === '') {
    throw new Error('Hub duty worker needs seat, hubUrl and token')
  }
  const controller = new AbortController()
  const fetchImpl: CompanyHubFetch = options.fetchImpl ?? defaultCompanyHubFetch
  const client = createClient(options.hubUrl, options.token, fetchImpl, options.pollWaitMs ?? 25_000)
  const claimToken = `duty-worker-${randomBytes(8).toString('hex')}`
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
  let consecutiveFailures = 0
  const retryBaseMs = options.retryBaseMs ?? 100
  const retryMaxMs = options.retryMaxMs ?? 5000
  try {
    await client.recover('duty worker restarted mid-turn; re-ask', signal)
  } catch (error) {
    if (signal.aborted) return
    options.onError?.(error)
  }
  while (!signal.aborted) {
    let messages: readonly HubMessageView[]
    try {
      messages = await client.listMessages(cursor, signal)
      consecutiveFailures = 0
    } catch (error) {
      if (isAborted(signal)) return
      consecutiveFailures += 1
      options.onError?.(error)
      await sleepWithSignal(hubDutyRetryDelayMs(consecutiveFailures, retryBaseMs, retryMaxMs), signal)
      continue
    }
    let blocked = false
    for (const message of messages) {
      let handled = true
      if (message.kind === 'consult' && message.state === 'pending') {
        void handleConsult(client, options, message, claimToken, signal).catch((error: unknown) => {
          if (!signal.aborted) options.onError?.(error)
        })
      } else if (message.kind === 'notice' && message.state === 'sent' && options.notice !== undefined) {
        try {
          // false means the local inbox is corrupt/unsafe: fail closed and do
          // not advance past this notice until the state file is repaired.
          if (await options.notice(message) === false) handled = false
        } catch (error) {
          options.onError?.(error)
        }
      }
      if (!handled) {
        blocked = true
        break
      }
      if (message.seq > cursor) cursor = message.seq
    }
    if (blocked) await sleepWithSignal(100, signal)
    else if (messages.length === 0) await sleepWithSignal(10, signal)
    if (!blocked && options.noticeBatchDone !== undefined) {
      try {
        await options.noticeBatchDone(cursor)
      } catch (error) {
        options.onError?.(error)
      }
    }
  }
}

async function handleConsult(
  client: HubDutyClient,
  options: HubDutyWorkerOptions,
  message: HubMessageView,
  claimToken: string,
  signal: AbortSignal,
): Promise<void> {
  await client.claim(message.id, claimToken, signal)
  const reply = await options.consult({
    consultId: message.id,
    from: message.fromSeat,
    to: message.toSeat,
    threadKey: message.threadKey,
    prompt: message.body,
  })
  await client.postResult(message.id, {
    ok: reply.ok,
    ...(reply.text === undefined ? {} : { text: reply.text }),
    ...(reply.ok ? {} : { diagnostic: reply.diagnostic ?? reply.failure ?? 'duty consult failed' }),
  }, signal)
}

function createClient(
  hubUrl: string,
  token: string,
  fetchImpl: CompanyHubFetch,
  pollWaitMs: number,
): HubDutyClient {
  const base = hubUrl.replace(/\/+$/u, '')
  const authorization = `Bearer ${token}`
  const headers = { authorization, 'content-type': 'application/json' }
  const request = (path: string, init: CompanyHubFetchInit): Promise<unknown> =>
    requestJson(fetchImpl, `${base}${path}`, init)
  return {
    async recover(diagnostic: string, signal: AbortSignal): Promise<number> {
      const payload = asRecord(await request('/messages/recover', {
        method: 'POST', headers, body: JSON.stringify({ diagnostic }), signal,
      }))
      if (payload === undefined) throw new Error('Hub recover response is invalid')
      if (payload.ok !== true || typeof payload.recovered !== 'number') {
        throw new Error('Hub recover response is invalid')
      }
      return payload.recovered
    },
    async listMessages(since: number, signal: AbortSignal): Promise<readonly HubMessageView[]> {
      const payload = asRecord(await request(`/messages?since=${String(since)}&wait=${String(pollWaitMs)}`, {
        method: 'GET', headers: { authorization }, signal,
      }))
      if (payload === undefined) throw new Error('Hub inbox response is invalid')
      if (payload.ok !== true || !Array.isArray(payload.messages)) {
        throw new Error('Hub inbox response is invalid')
      }
      return payload.messages as HubMessageView[]
    },
    async claim(id: string, claimToken: string, signal: AbortSignal): Promise<HubMessageView> {
      const payload = asRecord(await request(`/messages/${encodeURIComponent(id)}/claim`, {
        method: 'POST', headers, body: JSON.stringify({ claimToken }), signal,
      }))
      return messageFromPayload(payload)
    },
    async postResult(id, result, signal): Promise<HubMessageView> {
      const payload = asRecord(await request(`/messages/${encodeURIComponent(id)}/result`, {
        method: 'POST', headers, body: JSON.stringify(result), signal,
      }))
      return messageFromPayload(payload)
    },
  }
}

async function requestJson(
  fetchImpl: CompanyHubFetch,
  url: string,
  init: CompanyHubFetchInit,
): Promise<unknown> {
  const response = await fetchImpl(url, init)
  if (!response.ok) throw new Error(`Hub request failed: HTTP ${String(response.status)}`)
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
