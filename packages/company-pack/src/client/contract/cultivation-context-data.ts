/**
 * 培养背景的客户端数据面（2026-10-23 背景卡 D1=A / D2=A）。
 *
 * 三件事：
 * ① 会话候选：从客户端 `sessions.list` 快照投影（同 cwd、非空白；根会话用 agentPreset，
 *    子会话以自身 `agentPreset` + parent 的 `subagentCatalog` v3 `name` 为权威展示标签，保留历史 `agentTeam.members` 降级）；
 * ② 成品候选：复用成品页签的 `parseCatalog`，不写第二份解析器；
 * ③ 预览读：`follow` 只取第一帧 + `return`（不拉第二帧 = 不触发 cold promote），
 *    轮次提取与 host 共用 `pickSessionTurn`。
 *
 * host 仍是记录证据的唯一来源：本模块只做预览，命令只带 ref。
 */
import type { SessionAddress } from '@deepseek-ai/dsh-api-session-controller/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceTextRead } from './cultivation-data.ts'
import { takeBounded, type Bounded } from '../../lib/shared/bounded.ts'
import { CULTIVATION_ROLES, roleLabel as defaultRoleLabel } from '../../lib/cultivation/cultivation.ts'
import { normalizeSeatRoleId } from '../../lib/presence/session-events.ts'
import {
  pickSessionTurn,
  pickSessionTurnByMessageId,
  type CultivationContext,
  type CultivationContextRef,
  type SessionEventLike,
  type SessionTurnPick,
  type SubagentMode,
} from '../../lib/cultivation/cultivation-context.ts'
import { parseCatalog } from './deliverables-index.ts'
import { isRecord, isUnknownArray } from '../../lib/shared/guards.ts'
import { isWorkshopSessionTitle } from './workshop-sessions.ts'
import { cultivationCopyFor, formatCultivationReadReason, type CultivationLanguage } from './cultivation-actions.ts'

/** 客户端 sessions store 的行（`SessionListState.byId` 的读子集）。 */
export interface ContextSessionRowLike {
  readonly sessionId: string
  readonly title?: string
  readonly displayTitle: string
  readonly cwd?: string
  readonly parentId?: string
  readonly origin?: 'subagent' | 'side' | 'rewind'
  readonly running: boolean
  readonly blank: boolean
  readonly updatedAt: number
  readonly projectionValues?: Readonly<Record<string, unknown>>
}

export interface ContextSessionRow {
  readonly sessionId: string
  readonly title: string
  /** 展示标签：preset 角色 id 或成员名；无证据 = undefined（不出徽标）。 */
  readonly role?: string
  /** true = teammate 成员（标签按“成员 …（CEO 团队）”呈现）。 */
  readonly member: boolean
  readonly at: number
  readonly current: boolean
  readonly ref: CultivationContextRef
}

export interface ContextDeliverableRow {
  readonly slug: string
  readonly result: string
  readonly kickoff: string
  readonly path: string
  readonly summary: string
}

/** 每组参考背景候选面板最多展示的条目数（会话与成品共用）。 */
export const CONTEXT_CANDIDATE_CAP = 8

export type ContextSourceResult<T> =
  | { readonly ok: true; readonly value: readonly T[]; readonly skipped?: number; readonly capped?: number }
  | { readonly ok: false; readonly problem: string }

export interface SessionPreviewResult {
  readonly ok: boolean
  readonly problem?: string
  readonly timeout?: boolean
  readonly turn?: SessionTurnPick
}

/** `follow` 流的最小结构面（客户端 `remote.session.follow`）。 */
export interface FollowLikeFrame {
  readonly type: string
  readonly records?: readonly { readonly event?: SessionEventLike }[]
}
export type FollowLike = (
  request: {
    readonly address: SessionAddress
    readonly maxMessages: number
    readonly turnWindow: { readonly minMessages: number; readonly minTurns: number }
    readonly assistantStream?: true
  },
  signal: AbortSignal,
) => AsyncIterable<FollowLikeFrame>

export interface CultivationContextSources {
  readonly listSessions: (currentSessionId: string, targetRole?: string) => ContextSourceResult<ContextSessionRow>
  readonly listDeliverables: (sessionId: string, signal: AbortSignal) => Promise<ContextSourceResult<ContextDeliverableRow>>
  readonly readPreview: (
    row: ContextSessionRow,
    signal: AbortSignal,
    options?: { readonly messageId?: string },
  ) => Promise<SessionPreviewResult>
}

export interface CultivationContextCallbacks {
  readonly contextSources?: ((sessionId: SessionId) => CultivationContextSources) | undefined
  readonly openContext?: (
    (sessionId: SessionId, context: CultivationContext) => Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: string }>
  ) | undefined
}

const isMode = (value: unknown): value is SubagentMode =>
  value === 'one-shot' || value === 'continuable' || value === 'unknown'

const AUTO_AGENT_NAME_RE = /^agent-\d+$/i

function memberOf(row: ContextSessionRowLike, byId: ReadonlyMap<string, ContextSessionRowLike>): { role?: string; mode: SubagentMode } {
  if (row.parentId === undefined) return { mode: 'unknown' }
  const parent = byId.get(row.parentId)
  // 历史 0.2.1 快照兼容：spawn_teammate 子会话可能继承 agentPreset:'ceo'，真实成员名在 agentTeam.members。
  const team = parent?.projectionValues?.agentTeam
  const members = isRecord(team) && isUnknownArray(team.members) ? team.members : []
  const member = members.find(value => isRecord(value) && value.id === row.sessionId)
  const legacyRole = isRecord(member) && typeof member.name === 'string' && member.name !== '' ? member.name : undefined
  // DSH 0.2.2：子会话自身 agentPreset 为权威角色源，缺席时回落 subagentCatalog v3 name（屏蔽自动 agent-1）。
  const catalog = parent?.projectionValues?.subagentCatalog
  const entry = isUnknownArray(catalog) ? catalog.find(value => isRecord(value) && value.id === row.sessionId) : undefined
  const mode = isRecord(entry) && isMode(entry.mode) ? entry.mode : 'unknown'
  const rawPreset = row.projectionValues?.agentPreset
  const childPreset = typeof rawPreset === 'string' && (CULTIVATION_ROLES as readonly string[]).includes(rawPreset) ? rawPreset : undefined
  const rawCatName = isRecord(entry) && typeof entry.name === 'string' && entry.name.trim() !== '' ? entry.name.trim() : undefined
  const catalogRole = rawCatName !== undefined && !AUTO_AGENT_NAME_RE.test(rawCatName)
    ? (normalizeSeatRoleId(rawCatName) ?? rawCatName)
    : undefined
  const role = legacyRole ?? childPreset ?? catalogRole
  return role === undefined ? { mode } : { role, mode }
}

/** 客户端 `SessionSummary` 的读子集（`sessions.list` 的 `byId` 值；字段名与 SessionSummary 对齐）。 */
export interface ClientSessionSummaryLike {
  readonly id: string
  readonly title?: string
  readonly displayTitle: string
  readonly cwd?: string
  readonly parentId?: string
  readonly origin?: 'subagent' | 'side' | 'rewind'
  readonly running: boolean
  readonly blank: boolean
  readonly updatedAt: number
  readonly projectionValues?: unknown
}

/** `sessions.list` 的 `byId` → 候选行（映射只此一处，两个壳共用）。 */
export function contextRowsFromStore(
  byId: Readonly<Record<string, ClientSessionSummaryLike>>,
): readonly ContextSessionRowLike[] {
  return Object.values(byId).map(row => ({
    sessionId: row.id,
    ...(row.title === undefined ? {} : { title: row.title }),
    displayTitle: row.displayTitle,
    ...(row.cwd === undefined ? {} : { cwd: row.cwd }),
    ...(row.parentId === undefined ? {} : { parentId: row.parentId }),
    ...(row.origin === undefined ? {} : { origin: row.origin }),
    running: row.running,
    blank: row.blank,
    updatedAt: row.updatedAt,
    ...(row.projectionValues === undefined
      ? {}
      : { projectionValues: row.projectionValues as Readonly<Record<string, unknown>> }),
  }))
}

/**
 * 会话候选投影（纯函数；不读正文）。
 * @param rows - 客户端 sessions store 的行。
 * @param currentSessionId - 当前会话（固定第一行、默认带背景）。
 * @param targetRole - 建议的目标角色（匹配的根会话排前；仅排序）。
 * @returns 同 cwd、非空白、最多 {@link CONTEXT_CANDIDATE_CAP} 行，连同 `capped` 上报。
 */
/** 路径比较用的归一（BUG-366）：仅做跨平台分隔符/尾斜杠归一；真实 symlink 别名归 host 侧 canonical 化。 */
function normalizeCwd(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '')
}

/**
 * 行的作用域 cwd：自身 cwd 优先，子会话经 parent 继承；取不到 = undefined（调用方 fail-closed）。
 * @param row - 候选行。
 * @param byId - 同批行（用于 parent 查找）。
 * @returns 归一后的 cwd 或 undefined。
 */
function rowCwdOf(row: ContextSessionRowLike, byId: ReadonlyMap<string, ContextSessionRowLike>): string | undefined {
  const seen = new Set<string>()
  let current: ContextSessionRowLike | undefined = row
  while (current !== undefined && !seen.has(current.sessionId)) {
    seen.add(current.sessionId)
    if (current.cwd !== undefined && current.cwd !== '') return normalizeCwd(current.cwd)
    current = current.parentId === undefined ? undefined : byId.get(current.parentId)
  }
  return undefined
}

/**
 * 会话候选投影（纯函数；不读正文）。
 * @param rows - 客户端 sessions store 的行。
 * @param currentSessionId - 当前会话（固定第一行、默认带背景）。
 * @param targetRole - 建议的目标角色（匹配的根会话排前；仅排序）。
 * @returns 同 cwd、非空白、最多 {@link CONTEXT_CANDIDATE_CAP} 行；cwd 未知时 `problem` 非空且零候选（fail-closed，BUG-366）。
 */
export function projectContextSessions(
  rows: readonly ContextSessionRowLike[],
  currentSessionId: string,
  targetRole?: string,
  language: CultivationLanguage = 'zh',
  archivedIds?: ReadonlySet<string>,
): Bounded<ContextSessionRow> & { readonly problem?: string } {
  const copy = cultivationCopyFor(language)
  const byId = new Map(rows.map(row => [row.sessionId, row]))
  const current = byId.get(currentSessionId)
  const currentCwd = current === undefined ? undefined : rowCwdOf(current, byId)
  if (currentCwd === undefined) {
    // 未知 ≠ 匹配（BUG-323 同口径）：这一轮不产候选，由面板说「还不知道这个会话属于哪个工作区」。
    return { items: [], total: 0, capped: 0, truncated: false, problem: copy.contextCwdUnknown }
  }
  // BUG-913：归档过滤沿 parent 链上溯（visited 防环）——只查直接 parentId 会放过已归档祖先的孙代。
  const hasArchivedAncestor = (row: ContextSessionRowLike): boolean => {
    const seen = new Set<string>()
    let current = row.parentId
    while (typeof current === 'string' && current !== '' && !seen.has(current)) {
      if (archivedIds?.has(current) === true) return true
      seen.add(current)
      current = byId.get(current)?.parentId
    }
    return false
  }
  const scope = rows.filter((row) => {
    if (row.blank || rowCwdOf(row, byId) !== currentCwd) return false
    if (row.sessionId === currentSessionId) return true
    // BUG-1230：host 只接受 parent === caller 的子代理背景；别把别的会话的子代理列进 picker（选了必被拒）。
    if (row.origin === 'subagent' && row.parentId !== currentSessionId) return false
    if (archivedIds?.has(row.sessionId) === true) return false
    if (row.origin === 'subagent' && hasArchivedAncestor(row)) return false
    if (isWorkshopSessionTitle(row.title) || isWorkshopSessionTitle(row.displayTitle)) return false
    return true
  })
  const projected: ContextSessionRow[] = []
  for (const row of scope) {
    // BUG-684：用户手动分叉出来的普通根会话也带 parentId，但 origin 不是 subagent；
    // 只有真子代理才算成员（与 attention-source / BUG-621 同口径），否则宿主 readContext 必拒。
    const isChild = row.origin === 'subagent'
    const info: { role?: string; mode?: SubagentMode } = isChild ? memberOf(row, byId) : {}
    const preset = row.projectionValues?.agentPreset
    const presetRole = typeof preset === 'string' && (CULTIVATION_ROLES as readonly string[]).includes(preset) ? preset : undefined
    const role = isChild ? (info.role ?? presetRole) : presetRole
    const title = row.displayTitle !== '' ? row.displayTitle : row.title ?? row.sessionId
    // BUG-957：对齐 encodeContextToken 的码点上限与控制字符禁令（label<=200, role<=40）。
    const safeLabel = Array.from(title.replace(/[\u0000-\u001f\u007f]/gu, ' ')).slice(0, 200).join('').trim()
    const safeRole = role === undefined ? '' : Array.from(role.replace(/[\u0000-\u001f\u007f]/gu, ' ')).slice(0, 40).join('').trim()
    const ref: CultivationContextRef = {
      kind: 'session',
      ref: row.sessionId,
      ...(safeLabel === '' ? {} : { label: safeLabel }),
      ...(safeRole === '' ? {} : { role: safeRole }),
      ...(isChild && row.parentId !== undefined
        ? { parentSessionId: row.parentId, mode: info.mode ?? 'unknown' }
        : {}),
    }
    projected.push({
      sessionId: row.sessionId,
      title,
      ...(role === undefined ? {} : { role }),
      member: isChild,
      at: row.updatedAt,
      current: row.sessionId === currentSessionId,
      ref,
    })
  }
  projected.sort((left, right) => {
    if (left.current !== right.current) return left.current ? -1 : 1
    const leftMatch = targetRole !== undefined && left.role === targetRole && !left.member
    const rightMatch = targetRole !== undefined && right.role === targetRole && !right.member
    if (leftMatch !== rightMatch) return leftMatch ? -1 : 1
    return right.at - left.at
  })
  return takeBounded(projected, CONTEXT_CANDIDATE_CAP)
}

/** 成品候选（复用成品页签的 parser；按 kickoff 倒序，最多 {@link CONTEXT_CANDIDATE_CAP} 行并上报 `capped`）。 */
export function projectContextDeliverables(
  catalogText: string | null,
  language: CultivationLanguage = 'zh',
): ContextSourceResult<ContextDeliverableRow> {
  const copy = cultivationCopyFor(language)
  if (catalogText === null) return { ok: false, problem: copy.contextCatalogMissing }
  const catalog = parseCatalog(catalogText)
  if (catalog === null) return { ok: false, problem: copy.contextCatalogBadShape }
  const rows = catalog.entries
    .map(entry => ({
      slug: entry.slug,
      result: entry.result,
      kickoff: entry.kickoff,
      path: entry.path,
      summary: entry.summary,
    }))
    .sort((left, right) => right.kickoff.localeCompare(left.kickoff))
  const bounded = takeBounded(rows, CONTEXT_CANDIDATE_CAP)
  return { ok: true, value: bounded.items, skipped: catalog.skipped, capped: bounded.capped }
}

/**
 * 预览读：`follow` 只取快照第一帧，然后 `return`（break）；不拉第二帧。
 * @param follow - 客户端 raw session follow。
 * @param ref - 背景引用（根/子会话地址）。
 * @param signal - 调用方取消。
 * @param timeoutMs - 首帧截止（默认 8s；RFC 的 5–10s 档）。
 * @param language - 目标语言（默认 `zh`）。
 */
export async function readSessionPreview(
  follow: FollowLike,
  ref: Pick<CultivationContextRef, 'ref' | 'parentSessionId' | 'mode' | 'turn'> & { readonly messageId?: string },
  signal: AbortSignal,
  timeoutMs = 8_000,
  language: CultivationLanguage = 'zh',
): Promise<SessionPreviewResult> {
  const copy = cultivationCopyFor(language)
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = AbortSignal.any([signal, timeout])
  const address: SessionAddress = ref.parentSessionId === undefined
    ? { kind: 'session', sessionId: ref.ref as SessionId }
    : { kind: 'subagent', parentSessionId: ref.parentSessionId as SessionId, childSessionId: ref.ref as SessionId, mode: ref.mode ?? 'unknown' }
  const messageId = ref.messageId !== undefined && ref.messageId !== '' ? ref.messageId : undefined
  try {
    for await (const frame of follow({
      address,
      maxMessages: messageId !== undefined ? 400 : 40,
      turnWindow: messageId !== undefined ? { minMessages: 40, minTurns: 20 } : { minMessages: 8, minTurns: 3 },
      // 不传 assistantStream（schema 只接受 true/缺席；false 会被 wire boundary 拒）。
    }, combined)) {
      if (frame.type !== 'snapshot') continue
      const events = (frame.records ?? [])
        .map(record => record.event)
        .filter((event): event is SessionEventLike => event !== undefined)
      const turn = messageId !== undefined
        ? pickSessionTurnByMessageId(events, messageId, language)
        : pickSessionTurn(events, ref.turn, language)
      return turn === null
        ? { ok: false, problem: copy.contextNoText }
        : { ok: true, turn }
    }
    return { ok: false, problem: copy.contextNoTextShort }
  } catch (error) {
    if (!signal.aborted && timeout.aborted) {
      return { ok: false, problem: copy.contextTimeout, timeout: true }
    }
    return { ok: false, problem: copy.contextReadFailed(error instanceof Error ? error.message : String(error)) }
  }
}

/**
 * 造背景源（两个壳共用一份语义）。
 * @param getSessions - 客户端 sessions store 的当前快照行。
 * @param follow - raw session follow（不是公司 adapter 的 Lead 归并 follow）。
 * @param readCatalog - 成品索引读取闭包（失败 null）。
 * @param timeoutMs - 预览首帧截止（测试可缩短）。
 */
export function makeCultivationContextSources(options: {
  readonly getSessions: () => readonly ContextSessionRowLike[]
  readonly follow: FollowLike
  readonly readCatalog: (sessionId: string, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly timeoutMs?: number
  readonly language?: (() => CultivationLanguage) | undefined
  readonly archivedIds?: (() => ReadonlySet<string>) | undefined
}): CultivationContextSources {
  const currentLang = (): CultivationLanguage => options.language?.() ?? 'zh'
  return {
    listSessions: (currentSessionId, targetRole) => {
      const projected = projectContextSessions(
        options.getSessions(),
        currentSessionId,
        targetRole,
        currentLang(),
        options.archivedIds?.(),
      )
      if (projected.problem !== undefined) return { ok: false, problem: projected.problem }
      return { ok: true, value: projected.items, ...(projected.capped > 0 ? { capped: projected.capped } : {}) }
    },
    listDeliverables: async (sessionId, signal) => {
      const lang = currentLang()
      const copy = cultivationCopyFor(lang)
      try {
        const read = await options.readCatalog(sessionId, signal)
        // 截断的索引 = 读到了前半段：按「不可判定」报，不拿半个 JSON 当清单。
        if (!read.ok) return { ok: false, problem: copy.contextCatalogReadFailed(formatCultivationReadReason(read.reason, lang)) }
        if (!read.eof) return { ok: false, problem: copy.contextCatalogTruncated }
        return projectContextDeliverables(read.text, lang)
      } catch (error) {
        return { ok: false, problem: copy.contextCatalogReadFailed(error instanceof Error ? error.message : String(error)) }
      }
    },
    readPreview: async (row, signal, opts) => readSessionPreview(
      options.follow,
      opts?.messageId === undefined ? row.ref : { ...row.ref, messageId: opts.messageId },
      signal,
      options.timeoutMs,
      currentLang(),
    ),
  }
}

/** 会话行的展示名（根 = 角色名；成员 = “成员 <name>（CEO 团队）”）。 */
export function contextSessionLabel(
  row: ContextSessionRow,
  roleLabel: (role: string) => string = defaultRoleLabel,
  language: CultivationLanguage = 'zh',
): string {
  if (row.role === undefined) return row.title
  return row.member ? cultivationCopyFor(language).memberBadge(row.role) : roleLabel(row.role)
}

/** 去重拼接背景卡片副标题（角色 / 子标题段 / 轮次），避免大小写重复段与多余分隔符。 */
export function formatContextMeta(
  role: string | undefined,
  subtitle: string | undefined,
  turnLabel: string | undefined,
  roleLabel: (role: string) => string = defaultRoleLabel,
): string {
  const rawParts = [
    role === undefined ? '' : roleLabel(role),
    ...(subtitle === undefined ? [] : subtitle.split(/\s*·\s*/)),
    turnLabel ?? '',
  ]
  const seen = new Set<string>()
  return rawParts
    .map(part => part.trim())
    .filter((part) => {
      if (part === '') return false
      const key = part.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .join(' · ')
}
