/**
 * DSH v4 会话事件纯解析原语（host `companySessionPulse` 与 client/lib `attention` 唯一事实源）。
 *
 * 严格对齐 `vendor/dsh` 真实事件载荷：
 * - `tool/result`: `data.message.toolCallId`（回落 `data.message.source.callId`），禁止读取不存在的 `data.callId`；
 * - `ask_user_question` 定时超时中间态：`error.code === 'TOOL_OUTCOME_UNKNOWN'` 或 `message.content` 首段 JSON `{ pending: true }`；
 * - 问询晚答：`user/message` 的 `source.kind === 'user-question-reply'` + `source.callId`；
 * - 子代理异步激活与终态回执：`{ kind: 'activation', name | subagentId }` 与 `user/message`
 *   的 `source.kind === 'subagent-settled'` + `source.senderSessionId` + `source.stopReason`。
 */

import { z } from 'zod'
import { isFailureTerminal } from './presence-status.ts'

/**
 * 全部真实挂载的委派派发工具（`companySessionPulse` 与 `companyTurnSummary` 唯一事实源，零幽灵工具名）。
 */
export const COMPANY_DELEGATION_SPAWN_TOOLS: ReadonlySet<string> = new Set([
  'vp_eng',
  'vp_sales',
  'vp_cmo',
  'coo',
  'cfo',
  'subagent_research',
  'subagent',
  'subagent_fork',
  'subagent_retry',
  'quality_loop_produce',
  'quality_loop_verify',
  'workflow',
  'spawn_teammate',
])

export interface EventSourceLike {
  readonly kind?: unknown
  readonly callId?: unknown
  readonly stopReason?: unknown
  readonly outcome?: unknown
  readonly senderSessionId?: unknown
  readonly summary?: unknown
}

export interface EventContentBlockLike {
  readonly type?: unknown
  readonly text?: unknown
}

export interface SessionEventDataLike {
  readonly version?: unknown
  readonly id?: unknown
  readonly callId?: unknown
  readonly childId?: unknown
  readonly childCreatedAt?: unknown
  readonly runId?: unknown
  readonly seq?: unknown
  readonly name?: unknown
  readonly label?: unknown
  readonly mode?: unknown
  readonly phase?: unknown
  readonly stopReason?: unknown
  readonly toolName?: unknown
  readonly arguments?: unknown
  readonly outcome?: unknown
  readonly source?: EventSourceLike
  readonly error?: { readonly code?: unknown }
  readonly message?: {
    readonly toolCallId?: unknown
    readonly isError?: unknown
    readonly source?: EventSourceLike
    readonly content?: readonly EventContentBlockLike[]
  }
  readonly member?: {
    readonly id?: unknown
    readonly name?: unknown
    readonly target?: unknown
    readonly phase?: unknown
    readonly error?: unknown
  }
  readonly reason?: {
    readonly kind?: unknown
    readonly error?: { readonly code?: unknown }
  }
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

function firstTextString(content: readonly EventContentBlockLike[] | undefined): string | null {
  if (!isUnknownArray(content)) return null
  const textBlock = content.find((block: EventContentBlockLike | undefined) => block?.type === 'text' && typeof block.text === 'string')
  return typeof textBlock?.text === 'string' ? textBlock.text : null
}

const jsonRecordSchema = z.record(z.string(), z.unknown())
const workflowArgsSchema = z.object({ run_in_background: z.boolean().optional() })

function firstTextJsonRecord(content: readonly EventContentBlockLike[] | undefined): Record<string, unknown> | null {
  const text = firstTextString(content)
  if (text === null) return null
  try {
    const parsed: unknown = JSON.parse(text)
    const validated = jsonRecordSchema.safeParse(parsed)
    return validated.success ? validated.data : null
  } catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error
    return null
  }
}

/** 从真实 DSH v4 `tool/result` 载荷提取 `callId`（只读 `message.toolCallId` / `message.source.callId`）。 */
export function toolResultCallId(data: SessionEventDataLike | null | undefined): string {
  const toolCallId = data?.message?.toolCallId
  if (typeof toolCallId === 'string' && toolCallId !== '') return toolCallId
  const sourceCallId = data?.message?.source?.callId
  return typeof sourceCallId === 'string' && sourceCallId !== '' ? sourceCallId : ''
}

/** 判断 `tool/result` 是否失败或被中断/拦截。 */
export function toolResultIsError(data: SessionEventDataLike | null | undefined): boolean {
  return data?.message?.isError === true || data?.error !== undefined
}

/**
 * 判断 `ask_user_question` 的 `tool/result` 是否仍处于定时挂起中间态（`continued`）：
 * 对齐 `vendor/dsh/packages/interaction/user-questions/src/projection.ts` (`isPendingResult || TOOL_OUTCOME_UNKNOWN`)。
 */
export function isPendingQuestionResult(data: SessionEventDataLike | null | undefined): boolean {
  if (data?.error?.code === 'TOOL_OUTCOME_UNKNOWN') return true
  const payload = firstTextJsonRecord(data?.message?.content)
  return payload?.pending === true
}

/** 从 `user/message` 提取定时问询延迟回答的 `callId`（`source.kind === 'user-question-reply'`）。 */
export function questionReplyCallId(data: SessionEventDataLike | null | undefined): string {
  const source = data?.source ?? data?.message?.source
  if (source?.kind !== 'user-question-reply') return ''
  return typeof source.callId === 'string' && source.callId !== '' ? source.callId : ''
}

/**
 * 从 `dsh-tool-subagent` 的 `tool/result` 内容提取异步子代理标识（DSH 0.2.2 为 `<name>`，旧日志为 `<subagentId>`）：
 * 上游 `output.render` 序列化为 `started subagent <name>`（见 vendor `tool-subagent/src/index.ts`），
 * 亦兼容结构化 `{ kind: 'activation', name }` 与旧 `{ kind: 'activation', subagentId }` JSON 载荷。
 */
export function subagentActivationChildId(data: SessionEventDataLike | null | undefined): string {
  const text = firstTextString(data?.message?.content)
  if (text !== null) {
    const match = /^started subagent\s+(\S+)/i.exec(text.trim())
    if (match?.[1] !== undefined && match[1] !== '') return match[1]
  }
  const payload = firstTextJsonRecord(data?.message?.content)
  if (payload?.kind !== 'activation') return ''
  if (typeof payload.name === 'string' && payload.name !== '') return payload.name
  return typeof payload.subagentId === 'string' && payload.subagentId !== '' ? payload.subagentId : ''
}

/**
 * BUG-936：`subagent_retry` 的 JSON 结果里 `attempts`（0 = 没起过 child，例如 depth-exceeded）——
 * 只有 `attempts: 0` 的 structured 结果不是一次委派，pulse 不得计数/造席。非 retry 形返回 null。
 */
export function subagentRetryAttempts(data: SessionEventDataLike | null | undefined): number | null {
  const payload = firstTextJsonRecord(data?.message?.content)
  if (payload === null) return null
  if (!Array.isArray(payload.childIds)) return null
  return typeof payload.attempts === 'number' && Number.isFinite(payload.attempts) ? payload.attempts : null
}

/**
 * BUG-980：`subagent_retry` 即使 `attempts >= 1` 且 `isError: false`，若 JSON 携带
 * `exhausted === true` 或非 `completed` 的 `stopReason`，仍为失败终态，不得记成 `done`。
 */
export function subagentRetryFailed(data: SessionEventDataLike | null | undefined): boolean {
  const payload = firstTextJsonRecord(data?.message?.content)
  if (payload === null || !Array.isArray(payload.childIds)) return false
  if (payload.exhausted === true) return true
  return typeof payload.stopReason === 'string' && payload.stopReason !== '' && payload.stopReason !== 'completed'
}

/**
 * 从 `spawn_teammate` 的 `tool/result` JSON 载荷提取新创建成员标识：
 * 真实 `tool-agent-team` 经 `modelMember()` 剥离内部 `id` 仅输出 `{"member":{"target":"..."}}`（BUG-524），
 * 亦向后兼容旧载荷 `{"member":{"id":"..."}}`。
 */
export function teammateActivationMemberId(data: SessionEventDataLike | null | undefined): string {
  const payload = firstTextJsonRecord(data?.message?.content)
  const member = payload?.member
  if (typeof member !== 'object' || member === null || Array.isArray(member)) return ''
  const record = member as { readonly id?: unknown; readonly target?: unknown }
  if (typeof record.id === 'string' && record.id !== '') return record.id
  return typeof record.target === 'string' && record.target !== '' ? record.target : ''
}

/** 判断 `tool/call(workflow)` 是否声明 `run_in_background: true`。 */
export function isBackgroundWorkflowCall(data: SessionEventDataLike | null | undefined): boolean {
  const args = data?.arguments
  if (typeof args === 'string') {
    try {
      const parsed: unknown = JSON.parse(args)
      const validated = workflowArgsSchema.safeParse(parsed)
      return validated.success && validated.data.run_in_background === true
    } catch (error: unknown) {
      if (!(error instanceof SyntaxError)) throw error
      return false
    }
  }
  const validated = workflowArgsSchema.safeParse(args)
  return validated.success && validated.data.run_in_background === true
}

/**
 * 判断 `tool/result(workflow)` 是否为后台启动回执，并提取可选 `runId`：
 * 兼容结构化 `{ kind: 'background', runId }` 与上游文本 `workflow "..." started in the background as job ...`。
 */
export function backgroundWorkflowResult(
  data: SessionEventDataLike | null | undefined,
): { readonly background: true; readonly runId?: string } | null {
  const payload = firstTextJsonRecord(data?.message?.content)
  if (payload?.kind === 'background') {
    const runId = typeof payload.runId === 'string' && payload.runId !== '' ? payload.runId : undefined
    return runId === undefined ? { background: true } : { background: true, runId }
  }
  const text = firstTextString(data?.message?.content)
  if (text !== null && /\bstarted in the background\b/i.test(text)) {
    return { background: true }
  }
  return null
}

/** 从 `user/message` 提取子代理终态通知的 `senderSessionId`（`source.kind === 'subagent-settled'`）。 */
export function subagentSettledChildId(data: SessionEventDataLike | null | undefined): string {
  const source = data?.source ?? data?.message?.source
  if (source?.kind !== 'subagent-settled') return ''
  return typeof source.senderSessionId === 'string' && source.senderSessionId !== '' ? source.senderSessionId : ''
}

/** 判断 `subagent-settled` 终态摘要是否指示失败/错误/超时/中止/拒绝/超限。 */
export function subagentSettledIsFailure(data: SessionEventDataLike | null | undefined): boolean {
  const source = data?.source ?? data?.message?.source
  if (source?.kind !== 'subagent-settled') return false
  const reason = source.stopReason ?? source.outcome
  if (isFailureTerminal(reason)) {
    return true
  }
  const summary = typeof source.summary === 'string' ? source.summary : ''
  return /\b(failed|error|timed out|aborted|cancelled|was stopped|declined the task|ran out of room|ended abnormally)\b/i.test(summary)
}

const TOOL_OR_ALIAS_TO_ROLE: ReadonlyMap<string, string> = new Map([
  ['ceo', 'ceo'],
  ['vp_eng', 'vp-eng'],
  ['vp-eng', 'vp-eng'],
  ['vpeng', 'vp-eng'],
  ['vp_sales', 'vp-sales'],
  ['vp-sales', 'vp-sales'],
  ['vpsales', 'vp-sales'],
  ['vp_cmo', 'cmo'],
  ['vp-cmo', 'cmo'],
  ['cmo', 'cmo'],
  ['coo', 'coo'],
  ['cfo', 'cfo'],
])

/** 将工具名、成员名或短标签归一为标准公司高管角色 id（未命中则返回 undefined）。 */
export function normalizeSeatRoleId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim().toLowerCase()
  if (trimmed === '') return undefined
  const direct = TOOL_OR_ALIAS_TO_ROLE.get(trimmed)
  if (direct !== undefined) return direct
  const compact = trimmed.replace(/[\s_]+/g, '-')
  const directCompact = TOOL_OR_ALIAS_TO_ROLE.get(compact)
  if (directCompact !== undefined) return directCompact
  for (const [token, roleId] of TOOL_OR_ALIAS_TO_ROLE) {
    if (token.length >= 3 && (compact.startsWith(`${token}-`) || compact.startsWith(`${token}:`) || new RegExp(`/${token}(?:$|[^a-z0-9])`).test(compact))) {
      return roleId
    }
  }
  return undefined
}

/** 截断席位短标签，防止单条事件塞入超长 prompt 污染投影内存。 */
export function compactSeatLabel(raw: unknown, maxLen = 72): string | undefined {
  if (typeof raw !== 'string') return undefined
  const cleaned = raw.replace(/\s+/g, ' ').trim()
  if (cleaned === '') return undefined
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned
}

interface DelegationCallArgsLike {
  readonly name?: unknown
  readonly role?: unknown
  readonly preset?: unknown
  readonly agent_preset?: unknown
  readonly agentPreset?: unknown
  readonly description?: unknown
  readonly subject?: unknown
  readonly title?: unknown
}

/** 从 `tool/call` 载荷中安全提取委派席位元数据（角色、短标题、模式）。 */
export function extractDelegationCallMeta(
  toolName: string,
  data: SessionEventDataLike | null | undefined,
): {
  readonly roleId?: string
  readonly label?: string
  readonly mode: 'continuable' | 'one-shot' | 'unknown'
} {
  let argsObj: DelegationCallArgsLike | null = null
  const rawArgs = data?.arguments
  if (typeof rawArgs === 'string') {
    try {
      const parsed: unknown = JSON.parse(rawArgs)
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        argsObj = parsed
      }
    } catch (error: unknown) {
      if (!(error instanceof SyntaxError)) throw error
      argsObj = null
    }
  } else if (typeof rawArgs === 'object' && rawArgs !== null && !Array.isArray(rawArgs)) {
    argsObj = rawArgs
  }

  // 除了 spawn_teammate 必为 continuable，普通委派工具的真实 mode 以原生 subagent/catalog 为准。
  const mode: 'continuable' | 'one-shot' | 'unknown' = toolName === 'spawn_teammate' ? 'continuable' : 'unknown'
  const roleId = normalizeSeatRoleId(toolName)
    ?? normalizeSeatRoleId(argsObj?.agent_preset)
    ?? normalizeSeatRoleId(argsObj?.agentPreset)
    ?? normalizeSeatRoleId(argsObj?.name)
    ?? normalizeSeatRoleId(argsObj?.role)
    ?? normalizeSeatRoleId(argsObj?.preset)
  const label = compactSeatLabel(argsObj?.description ?? argsObj?.subject ?? argsObj?.name ?? argsObj?.title)
  return {
    ...(roleId === undefined ? {} : { roleId }),
    ...(label === undefined ? {} : { label }),
    mode,
  }
}
