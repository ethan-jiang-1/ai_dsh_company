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
import type { RemoteSeatEndpoint } from '../../lib/company/collaboration-seats.ts'

export const COMPANY_NODE_PROVIDER = 'company-node'
export const COMPANY_NODE_CONSULT_PATH = '/company-node/consult'
export const COMPANY_NODE_TOKEN_ENV = 'DSH_COMPANY_NODE_TOKEN'
export const COMPANY_NODE_DEFAULT_TIMEOUT_MS = 120_000

const MAX_DIAGNOSTIC_BYTES = 4096
const PREFIX_SUFFIX = String.fromCodePoint(0x5206, 0x8eab, 0x4ee3, 0x7b54, 0x20, 0xb7, 0x20, 0x975e, 0x7ec8, 0x5c40)

export interface CompanyNodeSeatDirectory {
  readonly self: string | undefined
  remoteSeat(seat: string): RemoteSeatEndpoint | undefined
}

export interface CompanyNodeFetchInit {
  readonly method: 'POST'
  readonly headers: Readonly<Record<string, string>>
  readonly body: string
  readonly signal: AbortSignal
}

export type CompanyNodeFetch = (url: string, init: CompanyNodeFetchInit) => Promise<Response>

export interface CompanyNodeProviderOptions {
  readonly seats: CompanyNodeSeatDirectory
  readonly token: () => string | undefined
  readonly fetchImpl?: CompanyNodeFetch
  readonly timeoutMs?: number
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
  const timeoutMs = options.timeoutMs ?? COMPANY_NODE_DEFAULT_TIMEOUT_MS

  return {
    name: COMPANY_NODE_PROVIDER,
    capabilities: CAPABILITIES,
    inheritsParentContext: false,
    start: (request: ResolvedSubagentStartRequest): Promise<SubagentRun> => {
      const preflight = preflightConsult(request, options, fetchImpl, timeoutMs)
      return Promise.resolve(preflight)
    },
  }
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
  timeoutMs: number,
): SubagentRun {
  if (request.signal.aborted) return errorRun('aborted', 'company-node: consult aborted before start')
  const to = request.agentPreset
  if (typeof to !== 'string' || to === '') return errorRun('error', 'company-node: target seat unavailable')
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
  try {
    const depth = delegationDepthOf(request.parent)
    if (typeof request.maxDepth !== 'number' || !Number.isSafeInteger(request.maxDepth) || request.maxDepth < 0) {
      return errorRun('error', 'company-node: maxDepth is required')
    }
    if (depth + 1 > request.maxDepth) {
      return errorRun('error', `company-node: depth limit exceeded (${String(depth + 1)} > ${String(request.maxDepth)})`)
    }
  } catch {
    return errorRun('error', 'company-node: delegation depth unavailable')
  }
  const threadKey = request.parent.session.id
  if (typeof threadKey !== 'string' || threadKey === '') {
    return errorRun('error', 'company-node: parent session unavailable')
  }
  const prompt = promptText(request.prompt)
  if (prompt.trim() === '') return errorRun('error', 'company-node: prompt contains no text')

  const valid: ValidConsult = { from: self, to, endpoint, token, threadKey, prompt }
  return startRun(valid, fetchImpl, timeoutMs, request.signal)
}

function startRun(
  consult: ValidConsult,
  fetchImpl: CompanyNodeFetch,
  timeoutMs: number,
  parentSignal: AbortSignal,
): SubagentRun {
  const controller = new AbortController()
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const signal = AbortSignal.any([parentSignal, timeoutSignal, controller.signal])
  let settled = false
  const id = newRunId()
  const result: Promise<SubagentResult> = consultRemote(consult, fetchImpl, signal, timeoutSignal, controller.signal, parentSignal)
    .catch((): SubagentResult => errorResult('error', `company-node: consult to ${consult.to} failed`))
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
