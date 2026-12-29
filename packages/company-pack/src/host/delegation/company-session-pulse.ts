/**
 * Host session projection: lightweight company session pulse (`companySessionPulse`).
 *
 * 将会话内高价值公司态势（待审批/问询、活跃委派、累计委派、正式签批、已交付 present 计数、
 * 最近回合终态、单调修订号）折成只读 wire 投影，自动通过 DSH `sessions.list` 的
 * `projectionValues` 推送到全部客户端视图，供待办/档案室/悬停脉搏卡/HQ 做事件驱动失效刷新。
 *
 * 严格只消费 `vendor/dsh` `KNOWN_SESSION_EVENT_TYPES` 中的真实事件（零影子事件名）：
 * - `approval/asked` ↔ `approval/decided`（并于 `turn/end` 清算当轮未决审批）
 * - `tool/call`(`ask_user_question`) ↔ `tool/result`（排除 `pending: true` / `TOOL_OUTCOME_UNKNOWN`）/ `user/message`(`user-question-reply`)
 * - 真实委派工具 `tool/call` ↔ `tool/result`（拦截/失败不计入 `delegationCount`；异步激活追至 `subagent-settled`）
 * - 原生派发事件 `subagent/catalog`、`team/member`、`tool-workflow/run-start`/`run-end`
 * - `deliverables/presented` 与 `turn/end`
 *
 * 注册是可选贡献：没有 `sessionProjections` 的最小测试桩不挂，客户端按 absent 安全降级。
 */
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import {
  backgroundWorkflowResult,
  compactSeatLabel,
  COMPANY_DELEGATION_SPAWN_TOOLS,
  extractDelegationCallMeta,
  isBackgroundWorkflowCall,
  isPendingQuestionResult,
  normalizeSeatRoleId,
  questionReplyCallId,
  subagentActivationChildId,
  subagentRetryAttempts,
  subagentRetryFailed,
  subagentSettledChildId,
  subagentSettledIsFailure,
  teammateActivationMemberId,
  toolResultCallId,
  toolResultIsError,
  type SessionEventDataLike,
} from '../../lib/presence/session-events.ts'
import { RUN_BUNDLE_DIR_RE } from '../../lib/shared/run-bundle-paths.ts'
import { fencedPathsOf, isMutatingToolCall } from '../fs/workspace-fence-rules.ts'
import { registerOptionalSessionProjection } from './delegation-terminal.ts'
import type {
  CompanySessionPulseSeatMode,
  CompanySessionPulseSeatSnapshot,
  CompanySessionPulseSeatStatus,
} from '../../lib/company/session-pulse.ts'

export const COMPANY_SESSION_PULSE_KEY = 'companySessionPulse'

/** 本投影监听的全部会话事件类型（唯一真源，单测与 `KNOWN_SESSION_EVENT_TYPES` 逐项对账）。 */
export const COMPANY_SESSION_PULSE_EVENTS = [
  'tool/call',
  'tool/result',
  'approval/asked',
  'approval/decided',
  'user/message',
  'subagent/catalog',
  'team/member',
  'tool-workflow/run-start',
  'tool-workflow/agent-start',
  'tool-workflow/agent-end',
  'tool-workflow/run-end',
  'deliverables/presented',
  'turn/end',
] as const

const MAX_TRACKED_IDS = 64
const MAX_TRACKED_SEATS = 12
const MAX_MOTION_SLUGS = 16
const ASK_USER_QUESTION_TOOL = 'ask_user_question'
const REQUEST_SIGNOFF_TOOL = 'request_signoff'
const DELIVERABLE_SLUG_PATH_RE = new RegExp(
  `(?:^|[\\\\/])${RUN_BUNDLE_DIR_RE}[\\\\/](?:deliverables|deliverables-archive)[\\\\/]([^\\\\/]+)(?:[\\\\/]|$)`,
  'i',
)
const DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}-/
/** 全部真实挂载的委派派发工具（与 presets/* 及 subagent-retry 对账，零幽灵工具名）。 */
export const DELEGATION_SPAWN_TOOLS = COMPANY_DELEGATION_SPAWN_TOOLS

export type CompanySeatMode = CompanySessionPulseSeatMode
export type CompanySeatStatus = CompanySessionPulseSeatStatus
export type CompanySessionPulseSeat = CompanySessionPulseSeatSnapshot

interface PendingCallMeta {
  readonly toolName: string
  readonly roleId?: string
  readonly label?: string
  readonly mode: CompanySeatMode
}

interface CatalogSeatMeta {
  readonly mode: CompanySeatMode
  readonly label?: string
}

interface WorkflowChildEntry {
  readonly runId: string
  readonly seq?: number
  readonly childId: string
}

interface PulseState {
  readonly revision: number
  readonly inheritedEventCount: number
  readonly pendingSignoffIds: readonly string[]
  readonly activeDelegationIds: readonly string[]
  readonly delegationCount: number
  readonly signoffCount: number
  readonly presentedCount: number
  readonly lastTurnEnd?: string
  readonly bgCallIds: readonly string[]
  readonly workflowChildren: readonly WorkflowChildEntry[]
  readonly teamMemberIds: Readonly<Record<string, string>>
  readonly catalogNames: Readonly<Record<string, string>>
  readonly pendingCalls: Readonly<Record<string, PendingCallMeta>>
  readonly pendingMotionCalls: Readonly<Record<string, readonly string[]>>
  readonly catalogMeta: Readonly<Record<string, CatalogSeatMeta>>
  readonly seats: readonly CompanySessionPulseSeat[]
  readonly activeSince?: number
  readonly motionSlugs: readonly string[]
  readonly activeMotionSlug?: string
  readonly presentedAtRevision?: number
  readonly postDeliveryFailedIds: readonly string[]
}

export interface CompanySessionPulseView {
  readonly revision: number
  readonly pendingSignoffs: number
  readonly activeDelegations: number
  readonly delegationCount: number
  readonly signoffCount: number
  readonly presentedCount: number
  readonly lastTurnEnd?: string
  readonly seats?: readonly CompanySessionPulseSeat[]
  readonly activeSince?: number
  readonly activeMotionSlug?: string
  readonly motionSlugs?: readonly string[]
  readonly presentedAtRevision?: number
  readonly postDeliveryFailedCount?: number
}

interface PulseEventLike {
  readonly seq?: number
  readonly time?: number
  readonly type: string
  readonly data?: SessionEventDataLike & { readonly files?: unknown }
}

const seatModeSchema = z.enum(['continuable', 'one-shot', 'external', 'unknown'])
const seatStatusSchema = z.enum(['running', 'done', 'failed'])

const seatSchema = z.object({
  id: z.string(),
  roleId: z.string().optional(),
  label: z.string().optional(),
  status: seatStatusSchema,
  mode: seatModeSchema,
  childSessionId: z.string().optional(),
}).strict()

const pendingCallSchema = z.object({
  toolName: z.string(),
  roleId: z.string().optional(),
  label: z.string().optional(),
  mode: seatModeSchema,
}).strict()

const catalogSeatMetaSchema = z.object({
  mode: seatModeSchema,
  label: z.string().optional(),
}).strict()

const stateSchema = z.object({
  revision: z.number().int().nonnegative(),
  inheritedEventCount: z.number().int().nonnegative(),
  pendingSignoffIds: z.array(z.string()),
  activeDelegationIds: z.array(z.string()),
  delegationCount: z.number().int().nonnegative(),
  signoffCount: z.number().int().nonnegative(),
  presentedCount: z.number().int().nonnegative(),
  lastTurnEnd: z.string().optional(),
  bgCallIds: z.array(z.string()),
  workflowChildren: z.array(z.object({
    runId: z.string(),
    seq: z.number().int().nonnegative().optional(),
    childId: z.string(),
  }).strict()),
  teamMemberIds: z.record(z.string(), z.string()),
  catalogNames: z.record(z.string(), z.string()),
  pendingCalls: z.record(z.string(), pendingCallSchema),
  pendingMotionCalls: z.record(z.string(), z.array(z.string())),
  catalogMeta: z.record(z.string(), catalogSeatMetaSchema),
  seats: z.array(seatSchema),
  activeSince: z.number().int().positive().optional(),
  motionSlugs: z.array(z.string()),
  activeMotionSlug: z.string().optional(),
  presentedAtRevision: z.number().int().nonnegative().optional(),
  postDeliveryFailedIds: z.array(z.string()),
}).strict()

const viewSchema = z.object({
  revision: z.number().int().nonnegative(),
  pendingSignoffs: z.number().int().nonnegative(),
  activeDelegations: z.number().int().nonnegative(),
  delegationCount: z.number().int().nonnegative(),
  signoffCount: z.number().int().nonnegative(),
  presentedCount: z.number().int().nonnegative(),
  lastTurnEnd: z.string().optional(),
  seats: z.array(seatSchema).optional(),
  activeSince: z.number().int().positive().optional(),
  activeMotionSlug: z.string().optional(),
  motionSlugs: z.array(z.string()).optional(),
  presentedAtRevision: z.number().int().nonnegative().optional(),
  postDeliveryFailedCount: z.number().int().nonnegative().optional(),
}).strict()

function appendBounded(list: readonly string[], id: string): readonly string[] {
  if (list.includes(id)) return list
  const next = [...list, id]
  return next.length > MAX_TRACKED_IDS ? next.slice(next.length - MAX_TRACKED_IDS) : next
}

function removeId(list: readonly string[], id: string): readonly string[] {
  if (!list.includes(id)) return list
  return list.filter(entry => entry !== id)
}

function hasPendingCall(activeDelegationIds: readonly string[]): boolean {
  return activeDelegationIds.some(entry => entry.startsWith('call:'))
}

function hasActiveWorkflow(activeDelegationIds: readonly string[]): boolean {
  return activeDelegationIds.some(entry => entry.startsWith('wf:') || entry.startsWith('bgwf:'))
}

function setBoundedMemberMapping(
  map: Readonly<Record<string, string>>,
  name: string,
  id: string,
): Readonly<Record<string, string>> {
  if (name === '' || id === '' || map[name] === id) return map
  const entries = Object.entries(map).filter(([key]) => key !== name)
  entries.push([name, id])
  const trimmed = entries.length > MAX_TRACKED_IDS ? entries.slice(entries.length - MAX_TRACKED_IDS) : entries
  return Object.fromEntries(trimmed)
}

function appendWorkflowChild(
  list: readonly WorkflowChildEntry[],
  entry: WorkflowChildEntry,
): readonly WorkflowChildEntry[] {
  if (list.some(item => item.childId === entry.childId && item.runId === entry.runId)) return list
  const next = [...list, entry]
  return next.length > MAX_TRACKED_IDS ? next.slice(next.length - MAX_TRACKED_IDS) : next
}

function promoteBackgroundWorkflows(
  activeDelegationIds: readonly string[],
  bgRunId: string | undefined,
): readonly string[] {
  const wfEntries = activeDelegationIds.filter(entry => entry.startsWith('wf:'))
  // BUG-981 / BUG-1003：若 bgRunId 已知仅升级目标 runId；若上游未带 runId/callId（real DSH seam），
  // 当且仅当确有已确认后台 tool/result 到达时，保留当前尚未 run-end 的 wf:* 直至其各自 run-end（防并发场景 turn/end 全清）。
  if (bgRunId === undefined && wfEntries.length === 0) return activeDelegationIds
  const next = activeDelegationIds.map((entry) => {
    if (!entry.startsWith('wf:')) return entry
    const runId = entry.slice('wf:'.length)
    if (bgRunId !== undefined && runId !== bgRunId) return entry
    return `bgwf:${runId}`
  })
  return next.some((entry, idx) => entry !== activeDelegationIds[idx]) ? next : activeDelegationIds
}

function parseSeatMode(raw: unknown): CompanySeatMode {
  return raw === 'continuable' || raw === 'one-shot' || raw === 'external' ? raw : 'unknown'
}

function eventTimeMs(event: PulseEventLike): number | undefined {
  if (typeof event.time !== 'number' || !Number.isFinite(event.time)) return undefined
  const truncated = Math.trunc(event.time)
  return truncated > 0 ? truncated : undefined
}

function resolveActiveSince(
  prevActive: readonly string[],
  nextActive: readonly string[],
  prevSince: number | undefined,
  event: PulseEventLike,
): number | undefined {
  if (nextActive.length === 0) return undefined
  if (prevSince !== undefined) return prevSince
  return prevActive.length === 0 ? eventTimeMs(event) : prevSince
}

function withOptionalActiveSince(
  state: PulseState,
  activeSince: number | undefined,
): PulseState {
  if (activeSince === undefined) {
    const { activeSince: _omitted, ...rest } = state
    return rest
  }
  return { ...state, activeSince }
}

function setBoundedPendingCall(
  map: Readonly<Record<string, PendingCallMeta>>,
  callId: string,
  meta: PendingCallMeta,
): Readonly<Record<string, PendingCallMeta>> {
  const entries = Object.entries(map).filter(([key]) => key !== callId)
  entries.push([callId, meta])
  const trimmed = entries.length > MAX_TRACKED_IDS ? entries.slice(entries.length - MAX_TRACKED_IDS) : entries
  return Object.fromEntries(trimmed)
}

function removePendingCall(
  map: Readonly<Record<string, PendingCallMeta>>,
  callId: string,
): Readonly<Record<string, PendingCallMeta>> {
  if (!(callId in map)) return map
  const next: Record<string, PendingCallMeta> = {}
  for (const [key, value] of Object.entries(map)) {
    if (key !== callId) next[key] = value
  }
  return next
}

function setBoundedCatalogMeta(
  map: Readonly<Record<string, CatalogSeatMeta>>,
  childId: string,
  meta: CatalogSeatMeta,
): Readonly<Record<string, CatalogSeatMeta>> {
  const prev = map[childId]
  if (prev !== undefined && prev.mode === meta.mode && prev.label === meta.label) return map
  const entries = Object.entries(map).filter(([key]) => key !== childId)
  entries.push([childId, meta])
  const trimmed = entries.length > MAX_TRACKED_IDS ? entries.slice(entries.length - MAX_TRACKED_IDS) : entries
  return Object.fromEntries(trimmed)
}

function removeCatalogMeta(
  map: Readonly<Record<string, CatalogSeatMeta>>,
  childId: string,
): Readonly<Record<string, CatalogSeatMeta>> {
  if (!(childId in map)) return map
  const next: Record<string, CatalogSeatMeta> = {}
  for (const [key, value] of Object.entries(map)) {
    if (key !== childId) next[key] = value
  }
  return next
}

function sameSeat(a: CompanySessionPulseSeat, b: CompanySessionPulseSeat): boolean {
  return a.id === b.id
    && a.roleId === b.roleId
    && a.label === b.label
    && a.status === b.status
    && a.mode === b.mode
    && a.childSessionId === b.childSessionId
}

function upsertBoundedSeat(
  seats: readonly CompanySessionPulseSeat[],
  patch: CompanySessionPulseSeat,
): readonly CompanySessionPulseSeat[] {
  const index = seats.findIndex(item =>
    item.id === patch.id || (patch.childSessionId !== undefined && item.childSessionId === patch.childSessionId))
  const existing = index >= 0 ? seats[index] : undefined
  if (existing === undefined) {
    const next = [...seats, patch]
    return next.length > MAX_TRACKED_SEATS ? next.slice(next.length - MAX_TRACKED_SEATS) : next
  }
  const merged: CompanySessionPulseSeat = {
    id: existing.id,
    status: patch.status,
    mode: patch.mode !== 'unknown' ? patch.mode : existing.mode,
    ...(patch.roleId !== undefined
      ? { roleId: patch.roleId }
      : existing.roleId === undefined ? {} : { roleId: existing.roleId }),
    ...(patch.label !== undefined
      ? { label: patch.label }
      : existing.label === undefined ? {} : { label: existing.label }),
    ...(patch.childSessionId !== undefined
      ? { childSessionId: patch.childSessionId }
      : existing.childSessionId === undefined ? {} : { childSessionId: existing.childSessionId }),
  }
  if (sameSeat(existing, merged)) return seats
  const next = seats.slice()
  next[index] = merged
  return next
}

function updateSeatStatus(
  seats: readonly CompanySessionPulseSeat[],
  matchIds: readonly string[],
  status: CompanySeatStatus,
): readonly CompanySessionPulseSeat[] {
  const targets = matchIds.filter(id => id !== '')
  if (targets.length === 0) return seats
  const next = seats.map((seat) => {
    const matched = targets.includes(seat.id)
      || (seat.childSessionId !== undefined && targets.includes(seat.childSessionId))
    if (!matched || seat.status === status) return seat
    return { ...seat, status }
  })
  return next.some((seat, idx) => seat !== seats[idx]) ? next : seats
}

function normalizeMotionSlugCandidate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const stripped = raw.trim().replace(DATE_PREFIX_RE, '')
  if (
    stripped === ''
    || stripped === '.'
    || stripped === '..'
    || stripped.includes('/')
    || stripped.includes('\\')
    || stripped.startsWith('-')
    || /[\u0000-\u001f\u007f]/.test(stripped)
  ) {
    return undefined
  }
  return stripped
}

function extractDeliverableSlugFromPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const match = DELIVERABLE_SLUG_PATH_RE.exec(raw.trim())
  return match?.[1] === undefined ? undefined : normalizeMotionSlugCandidate(match[1])
}

function safeParseJsonObject(raw: unknown): object | null {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw
  }
  if (typeof raw !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : null
  } catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error
    return null
  }
}

function dedupeSlugs(raw: readonly string[]): string[] {
  const next: string[] = []
  for (const slug of raw) {
    const idx = next.indexOf(slug)
    if (idx >= 0) next.splice(idx, 1)
    next.push(slug)
  }
  return next.length > MAX_MOTION_SLUGS ? next.slice(next.length - MAX_MOTION_SLUGS) : next
}

function extractSlugsFromFilesField(rawFiles: unknown): string[] {
  if (!Array.isArray(rawFiles)) return []
  const found: string[] = []
  for (const item of rawFiles) {
    if (item === null || typeof item !== 'object') continue
    const slug = extractDeliverableSlugFromPath(Reflect.get(item, 'path'))
    if (slug !== undefined) found.push(slug)
  }
  return dedupeSlugs(found)
}

function extractMotionSlugsFromToolCall(toolName: string, rawArgs: unknown): string[] {
  const args = safeParseJsonObject(rawArgs)
  if (args === null) return []
  if (toolName === 'init_motion' || toolName === 'close_motion') {
    const slug = normalizeMotionSlugCandidate(Reflect.get(args, 'slug'))
    return slug === undefined ? [] : [slug]
  }
  if (toolName === REQUEST_SIGNOFF_TOOL) {
    const slug = normalizeMotionSlugCandidate(Reflect.get(args, 'deliverableSlug') ?? Reflect.get(args, 'deliverable_slug'))
    return slug === undefined ? [] : [slug]
  }
  if (toolName === 'validate_deliverable') {
    const slug = extractDeliverableSlugFromPath(Reflect.get(args, 'path'))
    return slug === undefined ? [] : [slug]
  }
  if (toolName === 'present') {
    const slugs = extractSlugsFromFilesField(Reflect.get(args, 'files'))
    const single = extractDeliverableSlugFromPath(Reflect.get(args, 'path'))
    return dedupeSlugs(single === undefined ? slugs : [...slugs, single])
  }
  if (isMutatingToolCall(toolName, args)) {
    // 复用 workspace fence 的单一文件工具分类/路径提取，含可选 `str_replace_editor`
    // 与 apply_patch；否则新增编辑器会在这里成为“看见写盘但看不见交付物”的旁路。
    return dedupeSlugs(
      fencedPathsOf(toolName, args)
        .map(extractDeliverableSlugFromPath)
        .filter((slug): slug is string => slug !== undefined),
    )
  }
  return []
}

function extractMotionResultPayload(data: SessionEventDataLike | undefined): {
  readonly rejected: boolean
  readonly slugs: readonly string[]
} {
  const content = data?.message?.content
  if (!Array.isArray(content)) return { rejected: false, slugs: [] }
  let rawText: string | undefined
  for (const block of content) {
    if (block !== null && typeof block === 'object' && Reflect.get(block, 'type') === 'text') {
      const candidate: unknown = Reflect.get(block, 'text')
      if (typeof candidate === 'string') {
        rawText = candidate
        break
      }
    }
  }
  const payload = safeParseJsonObject(rawText)
  if (payload === null) return { rejected: false, slugs: [] }
  if (Reflect.get(payload, 'ok') === false) return { rejected: true, slugs: [] }
  const found: string[] = []
  const rawDir: unknown = Reflect.get(payload, 'dir')
  const fromDir = extractDeliverableSlugFromPath(rawDir) ?? normalizeMotionSlugCandidate(rawDir)
  if (fromDir !== undefined) found.push(fromDir)
  const fromMeta = extractDeliverableSlugFromPath(Reflect.get(payload, 'metaPath'))
  if (fromMeta !== undefined) found.push(fromMeta)
  const fromDeliverableSlug = normalizeMotionSlugCandidate(
    Reflect.get(payload, 'deliverableSlug') ?? Reflect.get(payload, 'deliverable_slug'),
  )
  if (fromDeliverableSlug !== undefined) found.push(fromDeliverableSlug)
  return { rejected: false, slugs: dedupeSlugs(found) }
}

function mergeMotionSlugs(
  existing: readonly string[],
  incoming: readonly string[],
): { readonly motionSlugs: readonly string[]; readonly activeMotionSlug?: string } {
  if (incoming.length === 0) {
    const last = existing.at(-1)
    return last === undefined ? { motionSlugs: existing } : { motionSlugs: existing, activeMotionSlug: last }
  }
  const merged = dedupeSlugs([...existing, ...incoming])
  const same = merged.length === existing.length && merged.every((slug, idx) => slug === existing[idx])
  const nextSlugs = same ? existing : merged
  const last = nextSlugs.at(-1)
  return last === undefined ? { motionSlugs: nextSlugs } : { motionSlugs: nextSlugs, activeMotionSlug: last }
}

function setBoundedPendingMotionCall(
  map: Readonly<Record<string, readonly string[]>>,
  callId: string,
  slugs: readonly string[],
): Readonly<Record<string, readonly string[]>> {
  if (slugs.length === 0) return map
  const entries = Object.entries(map).filter(([key]) => key !== callId)
  entries.push([callId, slugs])
  const trimmed = entries.length > MAX_TRACKED_IDS ? entries.slice(entries.length - MAX_TRACKED_IDS) : entries
  return Object.fromEntries(trimmed)
}

function removePendingMotionCall(
  map: Readonly<Record<string, readonly string[]>>,
  callId: string,
): Readonly<Record<string, readonly string[]>> {
  if (!(callId in map)) return map
  const next: Record<string, readonly string[]> = {}
  for (const [key, value] of Object.entries(map)) {
    if (key !== callId) next[key] = value
  }
  return next
}

function reconcilePostDeliveryFailed(
  prevFailed: readonly string[],
  presentedCount: number,
  prevSeats: readonly CompanySessionPulseSeat[],
  nextSeats: readonly CompanySessionPulseSeat[],
): readonly string[] {
  if (nextSeats === prevSeats) return prevFailed
  let next = prevFailed
  for (const seat of nextSeats) {
    const prevSeat = prevSeats.find(item =>
      item.id === seat.id || (seat.childSessionId !== undefined && item.childSessionId === seat.childSessionId))
    if (seat.status === 'running' || seat.status === 'done') {
      next = removeId(next, seat.id)
      if (seat.childSessionId !== undefined) next = removeId(next, seat.childSessionId)
      continue
    }
    if (presentedCount > 0 && prevSeat?.status !== 'failed') {
      const added = [...next.filter(id => id !== seat.id), seat.id]
      next = added.length > MAX_TRACKED_SEATS ? added.slice(added.length - MAX_TRACKED_SEATS) : added
    }
  }
  return next.length === prevFailed.length && next.every((id, idx) => id === prevFailed[idx])
    ? prevFailed
    : next
}

function applyPulseEventCore(state: PulseState, event: PulseEventLike): PulseState {
  // BUG-526：fork 子会话跳过继承前缀事件，避免父会话在途问询/委派/终态永久卡死。
  if (typeof event.seq === 'number' && event.seq < state.inheritedEventCount) return state
  switch (event.type) {
    case 'tool/call': {
      const name = typeof event.data?.name === 'string' ? event.data.name : ''
      const rawCallId = typeof event.data?.callId === 'string' && event.data.callId !== '' ? event.data.callId : ''
      const motionSlugs = rawCallId === '' ? [] : extractMotionSlugsFromToolCall(name, event.data?.arguments)
      const nextPendingMotionCalls = motionSlugs.length === 0
        ? state.pendingMotionCalls
        : setBoundedPendingMotionCall(state.pendingMotionCalls, rawCallId, motionSlugs)
      if (name === ASK_USER_QUESTION_TOOL) {
        // 缺失真实 callId 的坏载荷不可登记：无对应 tool/result 或 user/message 可清除，否则 pendingSignoffs 永久卡死。
        if (rawCallId === '') return state
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: appendBounded(state.pendingSignoffIds, `q:${rawCallId}`),
          pendingMotionCalls: nextPendingMotionCalls,
        }
      }
      const callId = rawCallId !== '' ? rawCallId : `call-${String(state.revision + 1)}`
      if (DELEGATION_SPAWN_TOOLS.has(name)) {
        // BUG-435：DSH 先写 tool/call 再做 compliance-guards / pre-execute；只登记在途 call，
        // 等 tool/result(isError !== true) 或原生派发事件确认生效后再递增 delegationCount。
        const isBgWorkflow = name === 'workflow' && isBackgroundWorkflowCall(event.data)
        const meta = extractDelegationCallMeta(name, event.data)
        const nextDelegations = appendBounded(state.activeDelegationIds, `call:${callId}`)
        const nextSince = resolveActiveSince(state.activeDelegationIds, nextDelegations, state.activeSince, event)
        return {
          ...state,
          revision: state.revision + 1,
          activeDelegationIds: nextDelegations,
          bgCallIds: isBgWorkflow ? appendBounded(state.bgCallIds, callId) : state.bgCallIds,
          pendingCalls: setBoundedPendingCall(state.pendingCalls, callId, {
            toolName: name,
            ...meta,
          }),
          pendingMotionCalls: nextPendingMotionCalls,
          ...(nextSince === undefined ? {} : { activeSince: nextSince }),
        }
      }
      if (nextPendingMotionCalls === state.pendingMotionCalls) return state
      return {
        ...state,
        revision: state.revision + 1,
        pendingMotionCalls: nextPendingMotionCalls,
      }
    }
    case 'tool/result': {
      const callId = toolResultCallId(event.data)
      if (callId === '') return state
      const nextSignoffs = isPendingQuestionResult(event.data)
        ? state.pendingSignoffIds
        : removeId(state.pendingSignoffIds, `q:${callId}`)
      const callKey = `call:${callId}`
      const hadPendingDelegation = state.activeDelegationIds.includes(callKey)
      const pendingMeta = state.pendingCalls[callId]
      const nextPendingCalls = removePendingCall(state.pendingCalls, callId)
      const pendingMotionSlugs = state.pendingMotionCalls[callId] ?? []
      const nextPendingMotionCalls = removePendingMotionCall(state.pendingMotionCalls, callId)
      const motionResult = extractMotionResultPayload(event.data)
      const isErr = toolResultIsError(event.data)
      const mergedMotion = (!isErr && !motionResult.rejected && (pendingMotionSlugs.length > 0 || motionResult.slugs.length > 0))
        ? mergeMotionSlugs(state.motionSlugs, [...pendingMotionSlugs, ...motionResult.slugs])
        : {
          motionSlugs: state.motionSlugs,
          ...(state.activeMotionSlug === undefined ? {} : { activeMotionSlug: state.activeMotionSlug }),
        }
      const nextBgCalls = removeId(state.bgCallIds, callId)
      let nextDelegations = removeId(state.activeDelegationIds, callKey)
      let nextDelegationCount = state.delegationCount
      let nextSeats = state.seats
      let nextCatalogMeta = state.catalogMeta
      // BUG-936：subagent_retry 的 depth-exceeded（attempts: 0）是正常 JSON 而非 tool error——
      // 它没起过 child，不得算一次委派，也不得造 callId 假席位。
      const retryDenied = subagentRetryAttempts(event.data) === 0 && pendingMeta?.toolName === 'subagent_retry'
      if (hadPendingDelegation && !isErr && !retryDenied) {
        nextDelegationCount += 1
        const rawChildRef = subagentActivationChildId(event.data)
        const catalogLeaf = rawChildRef.includes('/') ? rawChildRef.slice(rawChildRef.lastIndexOf('/') + 1) : rawChildRef
        const childId = rawChildRef !== ''
          ? (state.catalogNames[rawChildRef] ?? state.catalogNames[catalogLeaf] ?? rawChildRef)
          : ''
        if (childId !== '') {
          // BUG-446 / DSH 0.2.2：异步 subagent activation 返回 `started subagent <name-or-path>`（depth ≥ 2 为 `<parent>/<leaf>`，旧日志为 UUID），
          // 经先到 `subagent/catalog` v3 的 `catalogNames[leaf] → childId` 归位为真实 SessionId，
          // 从而与终态 `subagent-settled(senderSessionId)` 精准对账归零。
          const cachedCatalog = state.catalogMeta[childId]
          nextCatalogMeta = removeCatalogMeta(nextCatalogMeta, childId)
          const resolvedMode: CompanySeatMode = cachedCatalog !== undefined && cachedCatalog.mode !== 'unknown'
            ? cachedCatalog.mode
            : (pendingMeta?.mode ?? 'unknown')
          const resolvedRoleId = pendingMeta?.roleId ?? normalizeSeatRoleId(catalogLeaf) ?? normalizeSeatRoleId(cachedCatalog?.label)
          const resolvedLabel = pendingMeta?.label ?? cachedCatalog?.label
          nextDelegations = appendBounded(nextDelegations, `child:${childId}`)
          nextSeats = upsertBoundedSeat(nextSeats, {
            id: childId,
            childSessionId: childId,
            status: 'running',
            mode: resolvedMode,
            ...(resolvedRoleId === undefined ? {} : { roleId: resolvedRoleId }),
            ...(resolvedLabel === undefined ? {} : { label: resolvedLabel }),
          })
        }
        const rawMemberId = teammateActivationMemberId(event.data)
        if (rawMemberId !== '') {
          // BUG-524：modelMember 剥离 member.id 仅返回 member.target；优先映射 team/member 记下的真实 UUID。
          const resolvedMemberId = state.teamMemberIds[rawMemberId] ?? rawMemberId
          nextDelegations = appendBounded(nextDelegations, `member:${resolvedMemberId}`)
          const roleId = pendingMeta?.roleId ?? normalizeSeatRoleId(rawMemberId)
          const label = pendingMeta?.label ?? compactSeatLabel(rawMemberId)
          nextSeats = upsertBoundedSeat(nextSeats, {
            id: resolvedMemberId,
            childSessionId: resolvedMemberId,
            status: 'running',
            mode: 'continuable',
            ...(roleId === undefined ? {} : { roleId }),
            ...(label === undefined ? {} : { label }),
          })
        }
        const bgRes = backgroundWorkflowResult(event.data)
        if (bgRes !== null) {
          // BUG-525 / BUG-1003：仅当 tool/result 确认后台启动时才升级 wf:* 为 bgwf:*，跨 turn/end 存活至 run-end。
          nextDelegations = promoteBackgroundWorkflows(nextDelegations, bgRes.runId)
        }
        if (childId === '' && rawMemberId === '' && pendingMeta !== undefined && pendingMeta.toolName !== 'workflow') {
          // BUG-980：attempts >= 1 的 subagent_retry 若 exhausted 或 stopReason 非 completed，记为 failed 而非 done。
          const retryFailed = pendingMeta.toolName === 'subagent_retry' && subagentRetryFailed(event.data)
          nextSeats = upsertBoundedSeat(nextSeats, {
            id: callId,
            status: retryFailed ? 'failed' : 'done',
            mode: pendingMeta.mode,
            ...(pendingMeta.roleId === undefined ? {} : { roleId: pendingMeta.roleId }),
            ...(pendingMeta.label === undefined ? {} : { label: pendingMeta.label }),
          })
        }
      }
      const nextSince = resolveActiveSince(state.activeDelegationIds, nextDelegations, state.activeSince, event)
      if (
        nextSignoffs === state.pendingSignoffIds
        && nextDelegations === state.activeDelegationIds
        && nextDelegationCount === state.delegationCount
        && nextBgCalls === state.bgCallIds
        && nextPendingCalls === state.pendingCalls
        && nextPendingMotionCalls === state.pendingMotionCalls
        && mergedMotion.motionSlugs === state.motionSlugs
        && mergedMotion.activeMotionSlug === state.activeMotionSlug
        && nextCatalogMeta === state.catalogMeta
        && nextSeats === state.seats
        && nextSince === state.activeSince
      ) {
        return state
      }
      return withOptionalActiveSince({
        ...state,
        revision: state.revision + 1,
        pendingSignoffIds: nextSignoffs,
        activeDelegationIds: nextDelegations,
        delegationCount: nextDelegationCount,
        bgCallIds: nextBgCalls,
        pendingCalls: nextPendingCalls,
        pendingMotionCalls: nextPendingMotionCalls,
        motionSlugs: mergedMotion.motionSlugs,
        ...(mergedMotion.activeMotionSlug === undefined ? {} : { activeMotionSlug: mergedMotion.activeMotionSlug }),
        catalogMeta: nextCatalogMeta,
        seats: nextSeats,
      }, nextSince)
    }
    case 'subagent/catalog': {
      const childId = typeof event.data?.childId === 'string' ? event.data.childId : ''
      if (childId === '') return state
      const childName = typeof event.data?.name === 'string' ? event.data.name : ''
      const nextCatalogNames = setBoundedMemberMapping(state.catalogNames, childName, childId)
      const mode = parseSeatMode(event.data?.mode)
      const label = compactSeatLabel(event.data?.label)
      const inferredRole = normalizeSeatRoleId(childName) ?? normalizeSeatRoleId(label)
      const existingSeat = state.seats.find(seat => seat.id === childId || seat.childSessionId === childId)
      // BUG-456 / BUG-1018：若 workflow 已在跑且本条 subagent/catalog 无显式独立身份（或已归属 workflowChildren），
      //   不重复计次也不残留 child:*；同时避免 bgwf 活跃时误吞带显式 name + continuable 模式的独立子会话。
      const hasWorkflowChild = state.workflowChildren.some(entry => entry.childId === childId)
      const isStandaloneNamedChild = !hasWorkflowChild
        && !hasPendingCall(state.activeDelegationIds)
        && !state.activeDelegationIds.some(entry => entry.startsWith('wf:'))
        && childName !== ''
        && mode === 'continuable'
      const isOwnedElsewhere = hasPendingCall(state.activeDelegationIds)
        || (hasActiveWorkflow(state.activeDelegationIds) && !isStandaloneNamedChild)
        || hasWorkflowChild
      // BUG-456 / BUG-525：workflow 内部或 pending call 派发的 subagent/catalog 不得重复计次或残留 child:*；
      // 但真 DSH 顺序中 subagent/catalog 在 tool/result 或 agent-start 之前到达：
      // - 先记录 v3 `name → childId` 映射与有界 catalogMeta 供后续 tool/result / agent-start 消费；
      // - 若已有对应席位，直接用真实 catalog 的 mode/label 补齐。
      if (isOwnedElsewhere) {
        if (existingSeat === undefined) {
          const nextCatalogMeta = setBoundedCatalogMeta(state.catalogMeta, childId, {
            mode,
            ...(label === undefined ? {} : { label }),
          })
          if (nextCatalogMeta === state.catalogMeta && nextCatalogNames === state.catalogNames) return state
          return {
            ...state,
            revision: state.revision + 1,
            catalogNames: nextCatalogNames,
            catalogMeta: nextCatalogMeta,
          }
        }
        const enrichedSeats = upsertBoundedSeat(state.seats, {
          id: existingSeat.id,
          childSessionId: childId,
          status: existingSeat.status,
          mode,
          ...(existingSeat.roleId !== undefined
            ? { roleId: existingSeat.roleId }
            : inferredRole === undefined ? {} : { roleId: inferredRole }),
          ...(label !== undefined
            ? { label }
            : existingSeat.label === undefined ? {} : { label: existingSeat.label }),
        })
        const nextCatalogMeta = removeCatalogMeta(state.catalogMeta, childId)
        if (
          enrichedSeats === state.seats
          && nextCatalogMeta === state.catalogMeta
          && nextCatalogNames === state.catalogNames
        ) {
          return state
        }
        return {
          ...state,
          revision: state.revision + 1,
          catalogNames: nextCatalogNames,
          catalogMeta: nextCatalogMeta,
          seats: enrichedSeats,
        }
      }
      const childKey = `child:${childId}`
      const alreadyTracked = state.activeDelegationIds.includes(childKey)
      const nextSeats = upsertBoundedSeat(state.seats, {
        id: childId,
        childSessionId: childId,
        status: existingSeat?.status ?? 'running',
        mode,
        ...(existingSeat?.roleId !== undefined
          ? { roleId: existingSeat.roleId }
          : inferredRole === undefined ? {} : { roleId: inferredRole }),
        ...(label !== undefined
          ? { label }
          : existingSeat?.label === undefined ? {} : { label: existingSeat.label }),
      })
      if (alreadyTracked) {
        if (nextSeats === state.seats && nextCatalogNames === state.catalogNames) return state
        return {
          ...state,
          revision: state.revision + 1,
          catalogNames: nextCatalogNames,
          seats: nextSeats,
        }
      }
      const nextDelegations = appendBounded(state.activeDelegationIds, childKey)
      const nextSince = resolveActiveSince(state.activeDelegationIds, nextDelegations, state.activeSince, event)
      return {
        ...state,
        revision: state.revision + 1,
        activeDelegationIds: nextDelegations,
        delegationCount: state.delegationCount + 1,
        catalogNames: nextCatalogNames,
        seats: nextSeats,
        ...(nextSince === undefined ? {} : { activeSince: nextSince }),
      }
    }
    case 'team/member': {
      const memberId = typeof event.data?.member?.id === 'string' ? event.data.member.id : ''
      const memberName = typeof event.data?.member?.name === 'string' ? event.data.member.name : ''
      const phase = event.data?.member?.phase
      if (phase === 'failed' || phase === 'idle' || phase === 'completed' || phase === 'stopped' || phase === 'removed') {
        let nextDelegations = state.activeDelegationIds
        if (memberId !== '') nextDelegations = removeId(nextDelegations, `member:${memberId}`)
        if (memberName !== '') nextDelegations = removeId(nextDelegations, `member:${memberName}`)
        const nextSeatStatus: CompanySeatStatus = phase === 'failed' ? 'failed' : 'done'
        const nextSeats = updateSeatStatus(state.seats, [memberId, memberName], nextSeatStatus)
        const nextSince = resolveActiveSince(state.activeDelegationIds, nextDelegations, state.activeSince, event)
        if (nextDelegations === state.activeDelegationIds && nextSeats === state.seats && nextSince === state.activeSince) return state
        return withOptionalActiveSince({
          ...state,
          revision: state.revision + 1,
          activeDelegationIds: nextDelegations,
          seats: nextSeats,
        }, nextSince)
      }
      if (phase !== 'active' && phase !== 'provisioning') return state
      if (memberId !== '') {
        const memberKey = `member:${memberId}`
        const nextMemberIds = setBoundedMemberMapping(state.teamMemberIds, memberName, memberId)
        // BUG-524：spawn_teammate 期间的 team/member(provisioning/active) 预先登记 member:<id>，
        // 以便剥离了 id 的 tool/result 结束后活跃数不掉 0；在途 call 存在时不重复递增 delegationCount。
        const pending = hasPendingCall(state.activeDelegationIds)
        const alreadyTracked = state.activeDelegationIds.includes(memberKey)
        let nextDelegations = memberName !== ''
          ? removeId(state.activeDelegationIds, `member:${memberName}`)
          : state.activeDelegationIds
        nextDelegations = appendBounded(nextDelegations, memberKey)
        const nextDelegationCount = !pending && !alreadyTracked
          ? state.delegationCount + 1
          : state.delegationCount
        const roleId = normalizeSeatRoleId(memberName)
        const existingSeat = state.seats.find(seat => seat.id === memberId || seat.childSessionId === memberId)
        const fallbackLabel = existingSeat?.label === undefined ? compactSeatLabel(memberName) : undefined
        const nextSeats = upsertBoundedSeat(state.seats, {
          id: memberId,
          childSessionId: memberId,
          status: 'running',
          mode: 'continuable',
          ...(roleId === undefined ? {} : { roleId }),
          ...(fallbackLabel === undefined ? {} : { label: fallbackLabel }),
        })
        const nextSince = resolveActiveSince(state.activeDelegationIds, nextDelegations, state.activeSince, event)
        if (
          nextDelegations === state.activeDelegationIds
          && nextDelegationCount === state.delegationCount
          && nextMemberIds === state.teamMemberIds
          && nextSeats === state.seats
          && nextSince === state.activeSince
        ) {
          return state
        }
        return withOptionalActiveSince({
          ...state,
          revision: state.revision + 1,
          activeDelegationIds: nextDelegations,
          delegationCount: nextDelegationCount,
          teamMemberIds: nextMemberIds,
          seats: nextSeats,
        }, nextSince)
      }
      if (phase !== 'active' || hasPendingCall(state.activeDelegationIds)) return state
      return {
        ...state,
        revision: state.revision + 1,
        delegationCount: state.delegationCount + 1,
      }
    }
    case 'tool-workflow/run-start': {
      const runId = typeof event.data?.runId === 'string' ? event.data.runId : ''
      if (runId === '') return state
      const wfKey = `wf:${runId}`
      const bgWfKey = `bgwf:${runId}`
      if (state.activeDelegationIds.includes(wfKey) || state.activeDelegationIds.includes(bgWfKey)) return state
      // BUG-981：仅当 run-start 显式携带命中 bgCallIds 的 callId 时才直接标 bgwf:*；否则先记前台 wf:* 等回执确认。
      const startCallId = typeof event.data?.callId === 'string' ? event.data.callId : ''
      const targetKey = startCallId !== '' && state.bgCallIds.includes(startCallId) ? bgWfKey : wfKey
      const nextDelegations = appendBounded(state.activeDelegationIds, targetKey)
      const nextSince = resolveActiveSince(state.activeDelegationIds, nextDelegations, state.activeSince, event)
      return {
        ...state,
        revision: state.revision + 1,
        activeDelegationIds: nextDelegations,
        delegationCount: hasPendingCall(state.activeDelegationIds)
          ? state.delegationCount
          : state.delegationCount + 1,
        ...(nextSince === undefined ? {} : { activeSince: nextSince }),
      }
    }
    case 'tool-workflow/agent-start': {
      const runId = typeof event.data?.runId === 'string' ? event.data.runId : ''
      const childId = typeof event.data?.childId === 'string' ? event.data.childId : ''
      if (runId === '' || childId === '') return state
      const seq = typeof event.data?.seq === 'number' && Number.isInteger(event.data.seq) && event.data.seq >= 0
        ? event.data.seq
        : undefined
      const nextChildren = appendWorkflowChild(state.workflowChildren, {
        runId,
        childId,
        ...(seq === undefined ? {} : { seq }),
      })
      const nextDelegations = removeId(state.activeDelegationIds, `child:${childId}`)
      const cachedCatalog = state.catalogMeta[childId]
      const nextCatalogMeta = removeCatalogMeta(state.catalogMeta, childId)
      const label = compactSeatLabel(event.data?.label) ?? cachedCatalog?.label
      const roleId = normalizeSeatRoleId(label) ?? normalizeSeatRoleId(cachedCatalog?.label)
      const resolvedMode: CompanySeatMode = cachedCatalog !== undefined && cachedCatalog.mode !== 'unknown'
        ? cachedCatalog.mode
        : 'one-shot'
      const nextSeats = upsertBoundedSeat(state.seats, {
        id: childId,
        childSessionId: childId,
        status: 'running',
        mode: resolvedMode,
        ...(roleId === undefined ? {} : { roleId }),
        ...(label === undefined ? {} : { label }),
      })
      if (
        nextChildren === state.workflowChildren
        && nextDelegations === state.activeDelegationIds
        && nextCatalogMeta === state.catalogMeta
        && nextSeats === state.seats
      ) {
        return state
      }
      return {
        ...state,
        revision: state.revision + 1,
        activeDelegationIds: nextDelegations,
        workflowChildren: nextChildren,
        catalogMeta: nextCatalogMeta,
        seats: nextSeats,
      }
    }
    case 'tool-workflow/agent-end': {
      const runId = typeof event.data?.runId === 'string' ? event.data.runId : ''
      const seq = typeof event.data?.seq === 'number' && Number.isInteger(event.data.seq) && event.data.seq >= 0
        ? event.data.seq
        : undefined
      if (runId === '' || seq === undefined) return state
      const ended = state.workflowChildren.filter(entry => entry.runId === runId && entry.seq === seq)
      const nextChildren = state.workflowChildren.filter(entry => !(entry.runId === runId && entry.seq === seq))
      const outcome = typeof event.data?.outcome === 'string' ? event.data.outcome : ''
      const endStatus: CompanySeatStatus = outcome === 'error' || outcome === 'failed' || outcome === 'cancelled' || outcome === 'aborted'
        ? 'failed'
        : 'done'
      const nextSeats = updateSeatStatus(state.seats, ended.map(entry => entry.childId), endStatus)
      if (nextChildren.length === state.workflowChildren.length && nextSeats === state.seats) return state
      return {
        ...state,
        revision: state.revision + 1,
        workflowChildren: nextChildren.length === state.workflowChildren.length ? state.workflowChildren : nextChildren,
        seats: nextSeats,
      }
    }
    case 'tool-workflow/run-end': {
      const runId = typeof event.data?.runId === 'string' ? event.data.runId : ''
      if (runId === '') return state
      const nextDelegations = removeId(removeId(state.activeDelegationIds, `wf:${runId}`), `bgwf:${runId}`)
      const endedChildren = state.workflowChildren.filter(entry => entry.runId === runId)
      const nextChildren = state.workflowChildren.filter(entry => entry.runId !== runId)
      const stopReason = typeof event.data?.stopReason === 'string' ? event.data.stopReason : ''
      const endStatus: CompanySeatStatus = stopReason === 'error' || stopReason === 'cancelled' || stopReason === 'aborted'
        ? 'failed'
        : 'done'
      const nextSeats = updateSeatStatus(state.seats, endedChildren.map(entry => entry.childId), endStatus)
      const nextSince = resolveActiveSince(state.activeDelegationIds, nextDelegations, state.activeSince, event)
      if (
        nextDelegations === state.activeDelegationIds
        && nextChildren.length === state.workflowChildren.length
        && nextSeats === state.seats
        && nextSince === state.activeSince
      ) {
        return state
      }
      return withOptionalActiveSince({
        ...state,
        revision: state.revision + 1,
        activeDelegationIds: nextDelegations,
        workflowChildren: nextChildren.length === state.workflowChildren.length ? state.workflowChildren : nextChildren,
        seats: nextSeats,
      }, nextSince)
    }
    case 'approval/asked': {
      const rawId = typeof event.data?.id === 'string' && event.data.id !== ''
        ? event.data.id
        : String(state.revision + 1)
      const isFormalSignoff = event.data?.toolName === REQUEST_SIGNOFF_TOOL
      // BUG-982：区分正式签核（apr-signoff:）与普通审批（apr:），避免普通拒绝回退正式签核计数。
      const id = isFormalSignoff ? `apr-signoff:${rawId}` : `apr:${rawId}`
      const alreadyPending = state.pendingSignoffIds.includes(`apr-signoff:${rawId}`)
        || state.pendingSignoffIds.includes(`apr:${rawId}`)
      return {
        ...state,
        revision: state.revision + 1,
        pendingSignoffIds: alreadyPending ? state.pendingSignoffIds : appendBounded(state.pendingSignoffIds, id),
        signoffCount: isFormalSignoff && !alreadyPending ? state.signoffCount + 1 : state.signoffCount,
      }
    }
    case 'approval/decided': {
      const rawId = typeof event.data?.id === 'string' && event.data.id !== '' ? event.data.id : ''
      const formalKey = rawId === '' ? '' : `apr-signoff:${rawId}`
      const genericKey = rawId === '' ? '' : `apr:${rawId}`
      const wasFormalPending = formalKey !== '' && state.pendingSignoffIds.includes(formalKey)
      const nextSignoffs = rawId === ''
        ? state.pendingSignoffIds
        : removeId(removeId(state.pendingSignoffIds, formalKey), genericKey)
      const outcome = typeof event.data?.outcome === 'string' ? event.data.outcome.toLowerCase() : ''
      // BUG-982：仅正式签核（apr-signoff:）被拒绝/取消/不可用时回退 signoffCount。
      const denied = outcome === 'denied' || outcome === 'deny' || outcome === 'rejected'
        || outcome === 'cancelled' || outcome === 'canceled' || outcome === 'unavailable'
      return {
        ...state,
        revision: state.revision + 1,
        pendingSignoffIds: nextSignoffs,
        ...(wasFormalPending && denied ? { signoffCount: Math.max(0, state.signoffCount - 1) } : {}),
      }
    }
    case 'user/message': {
      const replyCallId = questionReplyCallId(event.data)
      const settledChildId = subagentSettledChildId(event.data)
      const nextSignoffs = replyCallId === ''
        ? state.pendingSignoffIds
        : removeId(state.pendingSignoffIds, `q:${replyCallId}`)
      const nextDelegations = settledChildId === ''
        ? state.activeDelegationIds
        : removeId(removeId(state.activeDelegationIds, `child:${settledChildId}`), `member:${settledChildId}`)
      const settledStatus: CompanySeatStatus = subagentSettledIsFailure(event.data) ? 'failed' : 'done'
      const nextSeats = settledChildId === ''
        ? state.seats
        : updateSeatStatus(state.seats, [settledChildId], settledStatus)
      const nextCatalogMeta = settledChildId === ''
        ? state.catalogMeta
        : removeCatalogMeta(state.catalogMeta, settledChildId)
      const nextSince = resolveActiveSince(state.activeDelegationIds, nextDelegations, state.activeSince, event)
      if (
        nextSignoffs === state.pendingSignoffIds
        && nextDelegations === state.activeDelegationIds
        && nextSeats === state.seats
        && nextCatalogMeta === state.catalogMeta
        && nextSince === state.activeSince
      ) {
        return state
      }
      return withOptionalActiveSince({
        ...state,
        revision: state.revision + 1,
        pendingSignoffIds: nextSignoffs,
        activeDelegationIds: nextDelegations,
        catalogMeta: nextCatalogMeta,
        seats: nextSeats,
      }, nextSince)
    }
    case 'deliverables/presented': {
      const nextRevision = state.revision + 1
      const presentedSlugs = extractSlugsFromFilesField(event.data?.files)
      const mergedMotion = mergeMotionSlugs(state.motionSlugs, presentedSlugs)
      return {
        ...state,
        revision: nextRevision,
        presentedCount: state.presentedCount + 1,
        presentedAtRevision: nextRevision,
        postDeliveryFailedIds: [],
        motionSlugs: mergedMotion.motionSlugs,
        ...(mergedMotion.activeMotionSlug === undefined ? {} : { activeMotionSlug: mergedMotion.activeMotionSlug }),
      }
    }
    case 'turn/end': {
      const reason = event.data?.reason
      const rawKind = typeof reason?.kind === 'string' ? reason.kind : undefined
      const kind = rawKind === 'error' && reason?.error?.code === 'CONTENT_REFUSED' ? 'refusal' : rawKind
      // BUG-436/BUG-493/BUG-525：turn/end 清算当轮 apr:*、卡住的同步 call:* 及未闭合的孤儿前台 wf:*，
      // 保留可跨 turn 存活的定时 q:*、后台 child:*/member:* 与已确认后台启动的 bgwf:*。
      const nextSignoffs = state.pendingSignoffIds.filter(
        entry => !entry.startsWith('apr:') && !entry.startsWith('apr-signoff:'),
      )
      const nextDelegations = state.activeDelegationIds.filter(entry => !entry.startsWith('call:') && !entry.startsWith('wf:'))
      const liveBgWorkflowIds = new Set(
        nextDelegations.filter(entry => entry.startsWith('bgwf:')).map(entry => entry.slice('bgwf:'.length)),
      )
      // BUG-982：turn/end 清理孤儿 wf:* 时同步裁剪无存活 bgwf:* 对应的 workflowChildren。
      const nextWorkflowChildren = state.workflowChildren.filter(entry => liveBgWorkflowIds.has(entry.runId))
      const liveBgChildren = new Set(nextWorkflowChildren.map(entry => entry.childId))
      const turnEndSeatStatus: CompanySeatStatus = kind === 'error' || kind === 'aborted' || kind === 'cancelled' || kind === 'refusal'
        ? 'failed'
        : 'done'
      const nextSeats = state.seats.map((seat) => {
        if (seat.status !== 'running') return seat
        // BUG-1018：同时检查 seat.id 与 seat.childSessionId，防 ID 不等时 turn/end 误结案在途子席位。
        const childSid = seat.childSessionId
        const stillActive = nextDelegations.includes(`child:${seat.id}`)
          || nextDelegations.includes(`member:${seat.id}`)
          || liveBgChildren.has(seat.id)
          || (childSid !== undefined && (
            nextDelegations.includes(`child:${childSid}`)
            || nextDelegations.includes(`member:${childSid}`)
            || liveBgChildren.has(childSid)
          ))
        if (stillActive) return seat
        return { ...seat, status: turnEndSeatStatus }
      })
      const seatsChanged = nextSeats.some((seat, idx) => seat !== state.seats[idx])
      const nextSince = resolveActiveSince(state.activeDelegationIds, nextDelegations, state.activeSince, event)
      return withOptionalActiveSince({
        ...state,
        revision: state.revision + 1,
        pendingSignoffIds: nextSignoffs.length === state.pendingSignoffIds.length ? state.pendingSignoffIds : nextSignoffs,
        activeDelegationIds: nextDelegations.length === state.activeDelegationIds.length ? state.activeDelegationIds : nextDelegations,
        workflowChildren: nextWorkflowChildren.length === state.workflowChildren.length ? state.workflowChildren : nextWorkflowChildren,
        bgCallIds: [],
        pendingCalls: {},
        pendingMotionCalls: {},
        seats: seatsChanged ? nextSeats : state.seats,
        ...(kind === undefined ? {} : { lastTurnEnd: kind }),
      }, nextSince)
    }
    default:
      return state
  }
}

function applyPulseEventWithPostDelivery(state: PulseState, event: PulseEventLike): PulseState {
  const next = applyPulseEventCore(state, event)
  if (next === state || next.seats === state.seats) return next
  const nextFailed = reconcilePostDeliveryFailed(
    next.postDeliveryFailedIds,
    next.presentedCount,
    state.seats,
    next.seats,
  )
  return nextFailed === next.postDeliveryFailedIds ? next : { ...next, postDeliveryFailedIds: nextFailed }
}

export const companySessionPulseDefinition = {
  key: COMPANY_SESSION_PULSE_KEY,
  stateSchema,
  init: (_header?: unknown, inheritedEventCount = 0): PulseState => ({
    revision: 0,
    inheritedEventCount: typeof inheritedEventCount === 'number' && inheritedEventCount > 0 ? inheritedEventCount : 0,
    pendingSignoffIds: [],
    activeDelegationIds: [],
    delegationCount: 0,
    signoffCount: 0,
    presentedCount: 0,
    bgCallIds: [],
    workflowChildren: [],
    teamMemberIds: {},
    catalogNames: {},
    pendingCalls: {},
    pendingMotionCalls: {},
    catalogMeta: {},
    seats: [],
    motionSlugs: [],
    postDeliveryFailedIds: [],
  }),
  apply: applyPulseEventWithPostDelivery,
  wire: {
    viewSchema,
    view: (state: PulseState): CompanySessionPulseView => ({
      revision: state.revision,
      pendingSignoffs: state.pendingSignoffIds.length,
      activeDelegations: state.activeDelegationIds.length,
      delegationCount: state.delegationCount,
      signoffCount: state.signoffCount,
      presentedCount: state.presentedCount,
      ...(state.lastTurnEnd === undefined ? {} : { lastTurnEnd: state.lastTurnEnd }),
      ...(state.seats.length === 0 ? {} : { seats: state.seats }),
      ...(state.activeSince === undefined ? {} : { activeSince: state.activeSince }),
      ...(state.activeMotionSlug === undefined ? {} : { activeMotionSlug: state.activeMotionSlug }),
      ...(state.motionSlugs.length === 0 ? {} : { motionSlugs: state.motionSlugs }),
      ...(state.presentedAtRevision === undefined ? {} : { presentedAtRevision: state.presentedAtRevision }),
      ...(state.postDeliveryFailedIds.length === 0 ? {} : { postDeliveryFailedCount: state.postDeliveryFailedIds.length }),
    }),
  },
  stateVersion: 7,
} as const

/**
 * Register the read-only company session pulse projection; effect-scoped and optional.
 * @param ctx - host context.
 */
export function registerCompanySessionPulse(ctx: Context): void {
  registerOptionalSessionProjection(ctx, companySessionPulseDefinition)
}
