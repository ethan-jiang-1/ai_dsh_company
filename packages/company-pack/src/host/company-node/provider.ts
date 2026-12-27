/**
 * company-node external subagent provider (S1): routes a named seat consult to
 * the peer node's HTTP endpoint. The provider starts an independent run and
 * resolves only through the returned SubagentRun; failures stay in result.
 */
import { randomUUID } from 'node:crypto'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import {
  delegationDepthOf,
  type ResolvedSubagentStartRequest,
  type SubagentCapabilities,
  type SubagentProvider,
  type SubagentResult,
  type SubagentRun,
  type SubagentStopReason,
} from '@deepseek-ai/dsh-subagent'
import { errorMessage, isAbortError, warnUnlessAbort } from '../../lib/shared/error-message.ts'
import type { CollaborationHubConfig, RemoteSeatEndpoint } from '../../lib/company/collaboration-seats.ts'
import { asRecord } from '../../lib/shared/guards.ts'

export interface OutboundConsultRecord {
  readonly consultId: string
  readonly toSeat: string
  readonly threadKey: string
  readonly createdAt: string
}

export const COMPANY_NODE_PROVIDER = 'company-node'
export const COMPANY_NODE_CONSULT_PATH = '/company-node/consult'
export const COMPANY_NODE_TOKEN_ENV = 'COMPANY_NODE_TOKEN'
export const COMPANY_HUB_TOKEN_ENV = 'COMPANY_HUB_TOKEN'
export const COMPANY_NODE_DEFAULT_TIMEOUT_MS = 120_000

const MAX_DIAGNOSTIC_BYTES = 4096
const PREFIX_SUFFIX = String.fromCodePoint(0x5206, 0x8eab, 0x4ee3, 0x7b54, 0x20, 0xb7, 0x20, 0x975e, 0x7ec8, 0x5c40)

export interface CompanyNodeSeatDirectory {
  readonly self: string | undefined
  remoteSeat(seat: string): RemoteSeatEndpoint | undefined
  readonly hub?: CollaborationHubConfig
}

export interface CompanyNodeFetchInit {
  readonly method: 'POST'
  readonly headers: Readonly<Record<string, string>>
  readonly body: string
  readonly signal: AbortSignal
}

export type CompanyNodeFetch = (url: string, init: CompanyNodeFetchInit) => Promise<Response>

export interface CompanyHubFetchInit {
  readonly method: 'GET' | 'POST' | 'PUT'
  readonly headers: Readonly<Record<string, string>>
  readonly body?: string
  readonly signal: AbortSignal
}

export type CompanyHubFetch = (url: string, init: CompanyHubFetchInit) => Promise<Response>

/** Multi-node Hub collaboration bridge passed into cultivation host dispatch. */
export interface CultivationHubCollaboration {
  readonly self: string
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
}

export interface CompanyNodeProviderOptions {
  readonly seats: CompanyNodeSeatDirectory
  readonly token: () => string | undefined
  readonly fetchImpl?: CompanyNodeFetch
  readonly hubToken?: () => string | undefined
  readonly hubFetchImpl?: CompanyHubFetch
  readonly timeoutMs?: number
  readonly onOutboundConsult?: (entry: OutboundConsultRecord) => void
}

export interface CompanyNodeProvider extends SubagentProvider {
  readonly start: NonNullable<SubagentProvider['start']>
}

export interface CompanyNodeProviderRegistrar {
  registerProvider(provider: SubagentProvider): () => void
}

const CAPABILITIES: SubagentCapabilities = Object.freeze({
  agentOptions: false,
  agentPreset: true,
  outputSchema: false,
  depthLimit: true,
})

/** Create the provider; registration is separate so tests can pass an explicit fetch. */
export function createCompanyNodeProvider(options: CompanyNodeProviderOptions): CompanyNodeProvider {
  const fetchImpl: CompanyNodeFetch = options.fetchImpl ?? ((url, init) => fetch(url, init))
  const hubFetchImpl: CompanyHubFetch = options.hubFetchImpl ?? ((url, init) => fetch(url, {
    method: init.method,
    headers: init.headers,
    ...(init.body === undefined ? {} : { body: init.body }),
    signal: init.signal,
  }))
  const timeoutMs = options.timeoutMs ?? COMPANY_NODE_DEFAULT_TIMEOUT_MS

  return {
    name: COMPANY_NODE_PROVIDER,
    capabilities: CAPABILITIES,
    inheritsParentContext: false,
    start: (request: ResolvedSubagentStartRequest): Promise<SubagentRun> => {
      const preflight = preflightConsult(request, options, fetchImpl, hubFetchImpl, timeoutMs)
      return Promise.resolve(preflight)
    },
  }
}

/** Default fetch adapter matching `CompanyHubFetch`. */
export const defaultCompanyHubFetch: CompanyHubFetch = (url, init) => fetch(url, {
  method: init.method,
  headers: init.headers,
  ...(init.body === undefined ? {} : { body: init.body }),
  signal: init.signal,
})

function validateConsultEnvelope(
  request: ResolvedSubagentStartRequest,
): { readonly ok: true; readonly threadKey: string; readonly prompt: string } | { readonly ok: false; readonly message: string } {
  try {
    const depth = delegationDepthOf(request.parent)
    if (typeof request.maxDepth !== 'number' || !Number.isSafeInteger(request.maxDepth) || request.maxDepth < 0) {
      return { ok: false, message: 'company-node: maxDepth is required' }
    }
    if (depth + 1 > request.maxDepth) {
      return { ok: false, message: `company-node: depth limit exceeded (${String(depth + 1)} > ${String(request.maxDepth)})` }
    }
  } catch {
    return { ok: false, message: 'company-node: delegation depth unavailable' }
  }
  const threadKey = request.parent.session.id
  if (typeof threadKey !== 'string' || threadKey === '') {
    return { ok: false, message: 'company-node: parent session unavailable' }
  }
  const prompt = promptText(request.prompt)
  if (prompt.trim() === '') return { ok: false, message: 'company-node: prompt contains no text' }
  return { ok: true, threadKey, prompt }
}

/** Register into the subagent runtime (host calls this under an inject scope). */
export function registerCompanyNodeProvider(subagents: CompanyNodeProviderRegistrar, options: CompanyNodeProviderOptions): void {
  subagents.registerProvider(createCompanyNodeProvider(options))
}

interface ValidConsult {
  readonly from: string
  readonly to: string
  readonly endpoint: RemoteSeatEndpoint
  readonly token: string
  readonly threadKey: string
  readonly prompt: string
}

function preflightConsult(
  request: ResolvedSubagentStartRequest,
  options: CompanyNodeProviderOptions,
  fetchImpl: CompanyNodeFetch,
  hubFetchImpl: CompanyHubFetch,
  timeoutMs: number,
): SubagentRun {
  if (request.signal.aborted) return errorRun('aborted', 'company-node: consult aborted before start')
  const to = request.agentPreset
  if (typeof to !== 'string' || to === '') return errorRun('error', 'company-node: target seat unavailable')
  if (options.seats.hub !== undefined) {
    return preflightHubConsult(request, options, options.seats.hub, to, hubFetchImpl)
  }
  let endpoint: RemoteSeatEndpoint | undefined
  try {
    endpoint = options.seats.remoteSeat(to)
  } catch {
    return errorRun('error', 'company-node: seat directory unavailable')
  }
  if (endpoint === undefined) return errorRun('error', `company-node: seat ${to} is not configured remote`)
  const self = options.seats.self
  if (typeof self !== 'string' || self === '') return errorRun('error', 'company-node: current seat unavailable')
  let token = ''
  try {
    token = options.token()?.trim() ?? ''
  } catch {
    token = ''
  }
  if (token === '') return errorRun('error', 'company-node: node token unavailable')
  const envelope = validateConsultEnvelope(request)
  if (!envelope.ok) return errorRun('error', envelope.message)

  const valid: ValidConsult = { from: self, to, endpoint, token, threadKey: envelope.threadKey, prompt: envelope.prompt }
  return startRun(valid, fetchImpl, timeoutMs, request.signal)
}

interface ValidHubConsult {
  readonly from: string
  readonly to: string
  readonly hub: CollaborationHubConfig
  readonly token: string
  readonly threadKey: string
  readonly prompt: string
}

interface HubMessagePayload {
  readonly id: string
  readonly state: string
  readonly result?: { readonly ok?: boolean; readonly text?: string; readonly diagnostic?: string }
}

function preflightHubConsult(
  request: ResolvedSubagentStartRequest,
  options: CompanyNodeProviderOptions,
  hub: CollaborationHubConfig,
  to: string,
  hubFetchImpl: CompanyHubFetch,
): SubagentRun {
  const self = options.seats.self
  if (typeof self !== 'string' || self === '') return errorRun('error', 'company-node: current seat unavailable')
  let token = ''
  try {
    token = options.hubToken?.()?.trim() ?? ''
  } catch {
    token = ''
  }
  if (token === '') return errorRun('error', 'company-node: hub token unavailable')
  const envelope = validateConsultEnvelope(request)
  if (!envelope.ok) return errorRun('error', envelope.message)
  return startHubRun(
    { from: self, to, hub, token, threadKey: envelope.threadKey, prompt: envelope.prompt },
    hubFetchImpl,
    request.signal,
    options.timeoutMs ?? COMPANY_NODE_DEFAULT_TIMEOUT_MS,
    options.onOutboundConsult,
  )
}

function startHubRun(
  consult: ValidHubConsult,
  fetchImpl: CompanyHubFetch,
  parentSignal: AbortSignal,
  timeoutMs: number,
  onOutboundConsult?: (entry: OutboundConsultRecord) => void,
): SubagentRun {
  const controller = new AbortController()
  const timeoutSignal = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined
  const callerSignal = AbortSignal.any([parentSignal, controller.signal])
  const signal = timeoutSignal == null ? callerSignal : AbortSignal.any([callerSignal, timeoutSignal])
  const callerAborted = (): boolean => callerSignal.aborted
  let settled = false
  const result: Promise<SubagentResult> = consultHub(consult, fetchImpl, signal, callerAborted, onOutboundConsult)
    .catch((error: unknown): SubagentResult => {
      warnUnlessAbort(`company-node:consultHub:${consult.to}`, error)
      return errorResult('error', `company-node: consult to ${consult.to} failed`)
    })
    .finally(() => { settled = true })
  let disposed = false
  return {
    id: newRunId(),
    result,
    async dispose(): Promise<void> {
      if (disposed) return
      disposed = true
      if (!settled) controller.abort()
      await result
    },
  }
}

async function cancelHubBestEffort(
  fetchImpl: CompanyHubFetch,
  base: string,
  token: string,
  id: string,
  reason: string,
): Promise<void> {
  try {
    await fetchImpl(`${base}/messages/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ reason }),
      signal: AbortSignal.timeout(5_000),
    })
  } catch (error: unknown) {
    // intentional-fallback: best-effort cancel when caller aborted/timed out
    if (!isAbortError(error)) console.warn(`[company-pack] company-node cancel failed: ${errorMessage(error)}`)
  }
}

async function consultHub(
  consult: ValidHubConsult,
  fetchImpl: CompanyHubFetch,
  signal: AbortSignal,
  callerAborted: () => boolean,
  onOutboundConsult?: (entry: OutboundConsultRecord) => void,
): Promise<SubagentResult> {
  const base = consult.hub.url.replace(/\/+$/u, '')
  let createdMessageId: string | undefined
  try {
    const headers = {
      authorization: `Bearer ${consult.token}`,
      'content-type': 'application/json',
    }
    let message = parseHubMessage(await hubJson(fetchImpl, `${base}/messages`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to: consult.to, threadKey: consult.threadKey, prompt: consult.prompt }),
      signal,
    }))
    if (message === undefined) throw new Error('invalid claim response')
    createdMessageId = message.id
    if (onOutboundConsult !== undefined) {
      try {
        onOutboundConsult({
          consultId: message.id,
          toSeat: consult.to,
          threadKey: consult.threadKey,
          createdAt: new Date().toISOString(),
        })
      } catch (error: unknown) {
        // intentional-fallback: correlation tracking errors must not break an active consult
        console.warn(`[company-pack] company-node correlation tracking failed: ${errorMessage(error)}`)
      }
    }
    while (message.state === 'pending' || message.state === 'claimed') {
      if (signal.aborted) {
        await cancelHubBestEffort(fetchImpl, base, consult.token, message.id, callerAborted() ? 'caller aborted' : 'consult timed out')
        return callerAborted()
          ? errorResult('aborted', `company-node: consult to ${consult.to} aborted`)
          : errorResult('error', `company-node: consult to ${consult.to} timed out`)
      }
      // BUG-976：每次长轮询尝试单独创建 40s 超时信号，避免超时后复用已 abort 的信号导致死重试。
      message = parseHubMessage(await hubJsonWithRetry(fetchImpl,
        `${base}/messages/${encodeURIComponent(message.id)}?wait=25000`,
        { method: 'GET', headers: { authorization: headers.authorization }, signal }, signal, 25_000 + 15_000,
      ))
      if (message === undefined) throw new Error('invalid message response')
    }
    if (message.state === 'canceled') return errorResult('aborted', `company-node: consult to ${consult.to} aborted`)
    if (message.state === 'failed' || ((message.state === 'done' || message.state === 'acked') && message.result?.ok === false)) {
      // BUG-976：acked 状态下若 result.ok === false，必须按失败返回 error 与 diagnostic，不得误判 completed。
      const diagnostic = message.result?.diagnostic
      await ackHubBestEffort(fetchImpl, base, consult.token, message.id)
      return errorResult('error', `company-node: consult to ${consult.to} failed${typeof diagnostic === 'string' && diagnostic !== '' ? ` (${diagnostic})` : ''}`)
    }
    if (message.state === 'done' || message.state === 'acked') {
      const text = message.result?.text
      if (typeof text !== 'string' || text.trim() === '') throw new Error('returned empty text')
      await ackHubBestEffort(fetchImpl, base, consult.token, message.id)
      const prefix = `[${consult.to} ${PREFIX_SUFFIX}]\n`
      return {
        output: [{ type: 'text', text: text.startsWith(prefix) ? text : `${prefix}${text}` }],
        stopReason: 'completed',
      }
    }
    throw new Error(`unexpected hub state ${message.state}`)
  } catch (error) {
    if (signal.aborted) {
      if (createdMessageId !== undefined) {
        await cancelHubBestEffort(fetchImpl, base, consult.token, createdMessageId, callerAborted() ? 'caller aborted' : 'consult timed out')
      }
      return callerAborted()
        ? errorResult('aborted', `company-node: consult to ${consult.to} aborted`)
        : errorResult('error', `company-node: consult to ${consult.to} timed out`)
    }
    const detail = error instanceof Error && error.message !== '' ? `: ${error.message}` : ''
    return errorResult('error', `company-node: consult to ${consult.to} failed${detail}`)
  }
}

class HubHttpStatusError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${String(status)}`)
    this.name = 'HubHttpStatusError'
  }
}

function isTransientHubError(error: unknown): boolean {
  if (error instanceof HubHttpStatusError) return error.status >= 500 || error.status === 429
  return true
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms)
    function done(): void {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
  })
}

async function hubJsonWithRetry(
  fetchImpl: CompanyHubFetch,
  url: string,
  init: CompanyHubFetchInit,
  signal: AbortSignal,
  perAttemptTimeoutMs?: number,
): Promise<unknown> {
  for (let attempt = 0; ; attempt += 1) {
    const attemptSignal = perAttemptTimeoutMs !== undefined && perAttemptTimeoutMs > 0
      ? AbortSignal.any([signal, AbortSignal.timeout(perAttemptTimeoutMs)])
      : init.signal
    try {
      return await hubJson(fetchImpl, url, { ...init, signal: attemptSignal })
    } catch (error) {
      if (signal.aborted || attempt >= 2 || !isTransientHubError(error)) throw error
      await abortableDelay(150 * (attempt + 1), signal)
    }
  }
}

async function ackHubBestEffort(
  fetchImpl: CompanyHubFetch,
  base: string,
  token: string,
  id: string,
): Promise<void> {
  try {
    await ackHub(fetchImpl, base, token, id, AbortSignal.timeout(5_000))
  } catch (error: unknown) {
    // intentional-fallback: a completed result is delivered even if its best-effort ack fails
    if (!isAbortError(error)) console.warn(`[company-pack] company-node ack failed: ${errorMessage(error)}`)
  }
}

async function hubJson(
  fetchImpl: CompanyHubFetch,
  url: string,
  init: CompanyHubFetchInit,
): Promise<unknown> {
  const response = await fetchImpl(url, init)
  if (!response.ok) throw new HubHttpStatusError(response.status)
  return await response.json()
}

async function ackHub(
  fetchImpl: CompanyHubFetch,
  base: string,
  token: string,
  id: string,
  signal: AbortSignal,
): Promise<void> {
  await hubJson(fetchImpl, `${base}/messages/${encodeURIComponent(id)}/ack`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    signal,
  })
}

function parseHubMessage(payload: unknown): HubMessagePayload | undefined {
  const root = asRecord(payload)
  if (root === undefined) return undefined
  if (root.ok !== true) return undefined
  const message = asRecord(root.message)
  if (message === undefined) return undefined
  if (typeof message.id !== 'string' || typeof message.state !== 'string') return undefined
  const rawResult = asRecord(message.result)
  if (rawResult === undefined) return { id: message.id, state: message.state }
  return {
    id: message.id,
    state: message.state,
    result: {
      ...(typeof rawResult.ok === 'boolean' ? { ok: rawResult.ok } : {}),
      ...(typeof rawResult.text === 'string' ? { text: rawResult.text } : {}),
      ...(typeof rawResult.diagnostic === 'string' ? { diagnostic: rawResult.diagnostic } : {}),
    },
  }
}

function startRun(
  consult: ValidConsult,
  fetchImpl: CompanyNodeFetch,
  timeoutMs: number,
  parentSignal: AbortSignal,
): SubagentRun {
  const controller = new AbortController()
  // BUG-976：与 startHubRun 对齐，timeoutMs <= 0 时不传给 AbortSignal.timeout（否则抛 RangeError）。
  const timeoutSignal = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : new AbortController().signal
  const signal = AbortSignal.any([parentSignal, timeoutSignal, controller.signal])
  let settled = false
  const id = newRunId()
  const result: Promise<SubagentResult> = consultRemote(consult, fetchImpl, signal, timeoutSignal, controller.signal, parentSignal)
    .catch((error: unknown): SubagentResult => {
      warnUnlessAbort(`company-node:consultRemote:${consult.to}`, error)
      return errorResult('error', `company-node: consult to ${consult.to} failed`)
    })
    .finally(() => { settled = true })
  let disposed = false
  return {
    id,
    result,
    async dispose(): Promise<void> {
      if (disposed) return
      disposed = true
      if (!settled) controller.abort()
      await result
    },
  }
}

async function consultRemote(
  consult: ValidConsult,
  fetchImpl: CompanyNodeFetch,
  signal: AbortSignal,
  timeoutSignal: AbortSignal,
  disposedSignal: AbortSignal,
  parentSignal: AbortSignal,
): Promise<SubagentResult> {
  if (signal.aborted) return failedSignalResult(consult.to, timeoutSignal, disposedSignal, parentSignal)
  let response: Response
  try {
    response = await fetchImpl(`${consult.endpoint.url.replace(/\/+$/u, '')}${COMPANY_NODE_CONSULT_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${consult.token}`,
      },
      body: JSON.stringify({
        version: 1,
        consultId: randomUUID(),
        from: consult.from,
        to: consult.to,
        threadKey: consult.threadKey,
        prompt: consult.prompt,
      }),
      signal,
    })
  } catch {
    return failedSignalResult(consult.to, timeoutSignal, disposedSignal, parentSignal)
  }
  if (isAborted(timeoutSignal) || isAborted(disposedSignal) || isAborted(signal)) {
    return failedSignalResult(consult.to, timeoutSignal, disposedSignal, parentSignal)
  }
  if (!response.ok) {
    return errorResult('error', `company-node: consult to ${consult.to} returned HTTP ${String(response.status)}`)
  }
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return failedSignalResult(consult.to, timeoutSignal, disposedSignal, parentSignal, 'invalid response')
  }
  if (isAborted(timeoutSignal) || isAborted(disposedSignal) || isAborted(signal)) {
    return failedSignalResult(consult.to, timeoutSignal, disposedSignal, parentSignal)
  }
  const failureValue = typeof payload === 'object' && payload !== null && 'failure' in payload
    ? (payload as { readonly failure?: unknown }).failure
    : undefined
  if (typeof failureValue === 'string' && KNOWN_REMOTE_FAILURES.has(failureValue)) {
    if (failureValue === 'aborted') {
      return errorResult('aborted', `company-node: consult to ${consult.to} aborted`)
    }
    const detail = failureValue === 'blocked'
      ? 'was blocked'
      : failureValue === 'empty'
        ? 'returned no answer'
        : failureValue === 'timeout'
          ? 'timed out'
          : `failed (${failureValue})`
    return errorResult('error', `company-node: consult to ${consult.to} ${detail}`)
  }
  const okValue = typeof payload === 'object' && payload !== null && 'ok' in payload
    ? (payload as { readonly ok?: unknown }).ok
    : undefined
  if (okValue === false) {
    // BUG-976：直连响应显式 ok: false 时按失败处理，不凭残余 text 字段误判 completed。
    const diagnostic = typeof payload === 'object' && payload !== null && 'diagnostic' in payload
      && typeof (payload as { readonly diagnostic?: unknown }).diagnostic === 'string'
      ? (payload as { readonly diagnostic: string }).diagnostic
      : ''
    return errorResult('error', `company-node: consult to ${consult.to} failed${diagnostic !== '' ? ` (${diagnostic})` : ''}`)
  }
  const textValue = typeof payload === 'object' && payload !== null && 'text' in payload
    ? (payload as { readonly text?: unknown }).text
    : undefined
  if (typeof textValue !== 'string' || textValue.trim() === '') {
    return errorResult('error', `company-node: consult to ${consult.to} returned empty text`)
  }
  const prefix = `[${consult.to} ${PREFIX_SUFFIX}]\n`
  const output = textValue.startsWith(prefix) ? textValue : `${prefix}${textValue}`
  return { output: [{ type: 'text', text: output }], stopReason: 'completed' }
}

function failedSignalResult(
  seat: string,
  timeoutSignal: AbortSignal,
  disposedSignal: AbortSignal,
  parentSignal: AbortSignal,
  fallback?: string,
): SubagentResult {
  if (disposedSignal.aborted || parentSignal.aborted) {
    return errorResult('aborted', `company-node: consult to ${seat} aborted`)
  }
  if (timeoutSignal.aborted) {
    return errorResult('error', `company-node: consult to ${seat} timed out`)
  }
  return errorResult('error', `company-node: consult to ${seat} failed${fallback === undefined ? '' : `: ${fallback}`}`)
}

function promptText(prompt: readonly ContentBlock[]): string {
  const parts: string[] = []
  for (const block of prompt) {
    if ('text' in block && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n')
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted
}

const KNOWN_REMOTE_FAILURES = new Set([
  'blocked',
  'aborted',
  'empty',
  'error',
  'timeout',
  'archived-rotated',
  'invalid',
  'not-configured',
])

function errorRun(stopReason: SubagentStopReason, diagnostic: string): SubagentRun {
  return {
    id: newRunId(),
    result: Promise.resolve(errorResult(stopReason, diagnostic)),
    dispose: async () => {},
  }
}

function errorResult(stopReason: SubagentStopReason, diagnostic: string): SubagentResult {
  return { output: [], stopReason, diagnostic: limitDiagnostic(diagnostic) }
}

function newRunId(): SessionId {
  return SessionId(`company-node-${randomUUID()}`)
}

function limitDiagnostic(text: string): string {
  const bytes = Buffer.from(text, 'utf8')
  if (bytes.length <= MAX_DIAGNOSTIC_BYTES) return text
  return bytes.subarray(0, MAX_DIAGNOSTIC_BYTES).toString('utf8').replace(/\uFFFD+$/u, '')
}
