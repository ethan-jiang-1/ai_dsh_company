// 静态页签的「读一段工作区文本」加载机（2026-10-23 架构评审候选 5）。
//
// 此前 LedgerTab 与 DeliverablesTab 各自手写同一套：AbortController、null → 错误文案、catch → 错误文案，
// 再加各自的刷新方式（30s 轮询 / 手动 tick）。两台机器只在「文案」和「刷新节奏」上不同，其余逐字同义。
// 这里收成一台：状态机三种（loading / unreadable / ready），刷新交给 refreshMs + reload。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isWorkshopSessionTitle } from './workshop-sessions.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { isRecord, isUnknownArray, safeTypedArray } from '../../lib/shared/guards.ts'
import type { WorkspaceTextRead } from './cultivation-data.ts'

/**
 * 读取闭包：**结果态**（内容 + 是否读到末尾 + 失败原因）。
 * BUG-298 事故：此前失败折成 null、截断当完整，三个消费方各自猜「读完没」，全都猜错。
 */
export type WorkspaceTextLoader = (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>

export type WorkspaceTextState =
  | { readonly status: 'loading' }
  | { readonly status: 'unreadable' }
  /** `truncated = !eof`：面板必须自己决定「说只读了前 N 行」还是「当作完整」，不许默认完整。 */
  | { readonly status: 'ready'; readonly text: string; readonly truncated: boolean }

export interface CompanySessionPulseSeatSnapshot {
  readonly id: string
  readonly roleId?: string
  readonly label?: string
  readonly status: 'running' | 'done' | 'failed'
  readonly mode: 'continuable' | 'one-shot' | 'external' | 'unknown'
  readonly childSessionId?: string
}

export interface CompanySessionPulseSnapshot {
  readonly revision?: number
  readonly pendingSignoffs?: number
  readonly activeDelegations?: number
  readonly delegationCount?: number
  readonly signoffCount?: number
  readonly presentedCount?: number
  readonly lastTurnEnd?: string
  readonly seats?: readonly CompanySessionPulseSeatSnapshot[]
  readonly activeSince?: number
}

/** 管理者可见的客观三态（零 LLM 猜测，单一事实源：由 DSH 原生投影推导）。 */
export type CompanySessionStage = 'normal' | 'initiative' | 'delivered'

/** 投影键值对只读视图（统一复用别名，避免各处重复声明内联 Record）。 */
export type ProjectionBag = Readonly<Record<string, unknown>>

/** Session store 快照的最小投影面（0.2.2：`projectionsBySession` 仅含已挂载会话，`byId[id].projectionValues` 含列表摘要）。 */
export interface SessionProjectionSnapshotLike {
  readonly projectionsBySession?: Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>>
  readonly byId?: Readonly<Record<string, { readonly projectionValues?: ProjectionBag } | undefined>>
}

/**
 * 合并 live 投影值与 `byId[id].projectionValues` 摘要：
 * - live 优先（覆盖同名非 undefined 键）；
 * - live 缺席或仅含部分键时，由 summary 补齐缺失键；
 * - 无需合并时原样返回输入引用（零多余分配）。
 */
export function mergeSessionProjectionValues(
  live: ProjectionBag | undefined,
  summary: ProjectionBag | undefined,
): ProjectionBag | undefined {
  if (live === undefined) return summary
  if (summary === undefined) return live
  let merged: { [key: string]: unknown } | undefined
  for (const [key, value] of Object.entries(summary)) {
    if (value !== undefined && live[key] === undefined) {
      merged ??= { ...live }
      merged[key] = value
    }
  }
  return merged ?? live
}

/** 从会话列表快照读取某会话的完整投影值（live `projectionsBySession` 优先，缺失键回退 `byId[id].projectionValues`）。 */
export function readSessionProjectionValues(
  snapshot: SessionProjectionSnapshotLike | undefined,
  sessionId: string,
): ProjectionBag | undefined {
  return mergeSessionProjectionValues(
    snapshot?.projectionsBySession?.[sessionId]?.values,
    snapshot?.byId?.[sessionId]?.projectionValues,
  )
}

interface TeamProjectionTasksLike {
  readonly tasks?: ReadonlyArray<{ readonly status?: string }> | undefined
}

/** 从会话投影值中提取非删除团队任务计数。 */
export function countLiveTeamTasks(agentTeam: unknown): { readonly active: number; readonly total: number } {
  const raw = agentTeam as TeamProjectionTasksLike | undefined
  const tasks = safeTypedArray(raw?.tasks)
  if (tasks.length === 0) return { active: 0, total: 0 }
  const live = tasks.filter(task => isRecord(task) && task.status !== 'deleted')
  return {
    active: live.filter(task => task.status === 'in_progress').length,
    total: live.length,
  }
}

/**
 * 推导会话的客观公司阶段（单一事实源，供侧栏微标 / 悬停卡 / 输入框按需控件 / HQ 工作台同源消费）：
 * - `delivered`：已有正式交付物落定（`presentedCount > 0`）；
 * - `initiative`：曾发起高管委派、团队协同或正式签批（`delegationCount > 0` / `activeDelegations > 0` / `signoffCount > 0` / 团队任务 > 0）；
 * - `normal`：普通纯对话（静默常态，无额外流程噪音，普通 `ask_user_question` 不触发闪烁）。
 */
export function deriveCompanySessionStage(values: ProjectionBag | undefined): CompanySessionStage {
  if (values === undefined) return 'normal'
  const pulse = readCompanyPulse(values)
  if ((pulse?.presentedCount ?? 0) > 0) return 'delivered'
  if (
    (pulse?.delegationCount ?? 0) > 0
    || (pulse?.activeDelegations ?? 0) > 0
    || (pulse?.signoffCount ?? 0) > 0
    || countLiveTeamTasks(values.agentTeam).total > 0
  ) {
    return 'initiative'
  }
  return 'normal'
}

/** 从 `SessionSummary.projectionValues` 或单投影值中安全提取 `companySessionPulse` 只读视图。 */
export function readCompanyPulse(value: unknown): CompanySessionPulseSnapshot | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  if ('companySessionPulse' in record) {
    const nested = record.companySessionPulse
    return nested !== null && typeof nested === 'object' ? nested : undefined
  }
  return typeof record.revision === 'number'
    || typeof record.presentedCount === 'number'
    || typeof record.delegationCount === 'number'
    || typeof record.signoffCount === 'number'
    || typeof record.activeDelegations === 'number'
    || typeof record.pendingSignoffs === 'number'
    ? record
    : undefined
}

const EMPTY_PULSE_SESSIONS_STATE: {
  readonly projectionsBySession?: Readonly<Record<string, { readonly values?: { readonly companySessionPulse?: unknown } } | undefined>>
  readonly byId?: Readonly<Record<string, { readonly projectionValues?: { readonly companySessionPulse?: unknown } } | undefined>>
} = {}

function noopPulseSessionsHook(selector: (state: typeof EMPTY_PULSE_SESSIONS_STATE) => unknown): unknown {
  return selector(EMPTY_PULSE_SESSIONS_STATE)
}

/** 通过槽位的 `useProjection` hook 订阅本会话 Host `companySessionPulse` 投影（缺席时返回 undefined）。 */
export function useCompanySessionPulse(useProjection: unknown): CompanySessionPulseSnapshot | undefined {
  const fn = typeof useProjection === 'function' ? useProjection as (key: string) => unknown : undefined
  return fn === undefined ? undefined : readCompanyPulse(fn('companySessionPulse'))
}

/** 订阅当前会话或其 Lead 会话的 Host `companySessionPulse` 投影（主视图停在 subagent 时优先追踪 Lead，BUG-622）。 */
export function useLeadCompanySessionPulse(
  sessionId: SessionId | undefined,
  useProjection: unknown,
  useSessions?: unknown,
  leadOf?: (id: SessionId) => SessionId,
): CompanySessionPulseSnapshot | undefined {
  const leadId = sessionId === undefined ? undefined : (leadOf === undefined ? sessionId : leadOf(sessionId))
  const ownPulse = useCompanySessionPulse(useProjection)
  const hook = typeof useSessions === 'function'
    ? (useSessions as (selector: (state: typeof EMPTY_PULSE_SESSIONS_STATE) => unknown) => unknown)
    : noopPulseSessionsHook
  const leadValues = hook((state) => {
    if (leadId === undefined) return undefined
    const live = state.projectionsBySession?.[leadId]?.values
    // BUG-898：live 投影只带部分键时仍要 merge summary——不能因为 live 存在就丢掉 companySessionPulse。
    const summary = state.byId?.[leadId]?.projectionValues
    return mergeSessionProjectionValues(live, summary)
  })
  return readCompanyPulse(leadValues) ?? ownPulse
}

export interface WorkspaceTextOptions {
  /** 给定则仅在页面可见时低频保鲜重读（毫秒）；缺省 = 只在挂载、失效键变化与 reload 时读。 */
  readonly refreshMs?: number
  /** Host 投影修订号或事件失效键：变化时立刻触发重读，不等定时保鲜（W4）。 */
  readonly invalidationKey?: string | number | undefined
}

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible'
}

/**
 * 读一段工作区文本并维持状态机。
 * @param load - 读取闭包（失败 null）。
 * @param sessionId - 面板所在会话（闭包内部经 Lead 寻址）。
 * @param options - 可选可见态保鲜与投影失效键。
 * @returns 当前状态与手动重读入口（调用方自己决定空/错文案）。
 */
export function useWorkspaceText(
  load: WorkspaceTextLoader,
  sessionId: SessionId,
  options: WorkspaceTextOptions = {},
): { readonly state: WorkspaceTextState; readonly reload: () => void } {
  const [state, setState] = useState<WorkspaceTextState>({ status: 'loading' })
  const [syncedSessionId, setSyncedSessionId] = useState<SessionId>(sessionId)
  const [tick, setTick] = useState(0)
  const reqSeqRef = useRef(0)
  const { refreshMs, invalidationKey } = options
  if (syncedSessionId !== sessionId) {
    // BUG-394：会话/工作区切换立刻清回 loading，防止新盘加载窗口内残留展示上一盘正文。
    setSyncedSessionId(sessionId)
    setState({ status: 'loading' })
  }
  useEffect(() => {
    const controller = new AbortController()
    const run = async (): Promise<void> => {
      const seq = ++reqSeqRef.current
      try {
        const result = await load(sessionId, controller.signal)
        if (controller.signal.aborted || reqSeqRef.current !== seq) return
        setState(result.ok
          ? { status: 'ready', text: result.text, truncated: !result.eof }
          : { status: 'unreadable' })
      } catch {
        // 读取闭包已把失败折成 null；抛到这里的是闭包之外的意外——按不可读处理，不静默成空白。
        if (!controller.signal.aborted && reqSeqRef.current === seq) setState({ status: 'unreadable' })
      }
    }
    void run()
    const timer = refreshMs === undefined
      ? undefined
      : setInterval(() => {
        if (isDocumentVisible()) void run()
      }, refreshMs)
    const onVisibilityChange = refreshMs === undefined
      ? undefined
      : (): void => {
        if (isDocumentVisible() && !controller.signal.aborted) void run()
      }
    if (onVisibilityChange !== undefined && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange)
    }
    return () => {
      reqSeqRef.current += 1
      controller.abort()
      if (timer !== undefined) clearInterval(timer)
      if (onVisibilityChange !== undefined && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
    }
  }, [load, sessionId, refreshMs, invalidationKey, tick])
  const reload = useCallback(() => { setTick(value => value + 1) }, [])
  return { state: syncedSessionId !== sessionId ? { status: 'loading' } : state, reload }
}

const EMPTY_ARCHIVED_SESSION_IDS: readonly SessionId[] = []

function noopWorkspacesHook<S>(sel: (state: { readonly archivedSessionIds?: readonly SessionId[] }) => S): S {
  return sel({ archivedSessionIds: EMPTY_ARCHIVED_SESSION_IDS })
}

/** 统一从平台 `useWorkspaces` 钩子读取已归档会话 ID 集合（无该注入时退回空集，避免各面板重复兜底）。 */
export function useArchivedSessionSet(useWorkspaces: unknown): ReadonlySet<string> {
  const hook = typeof useWorkspaces === 'function'
    ? (useWorkspaces as typeof noopWorkspacesHook)
    : noopWorkspacesHook
  const archivedIds = hook(s => s.archivedSessionIds ?? EMPTY_ARCHIVED_SESSION_IDS)
  return useMemo(() => new Set(archivedIds.map(String)), [archivedIds])
}

/** 非空且不属于公司 6 角色的 preset（如 `standard`），用于把非公司对话隔离在公司视图之外。 */
export function isNonCompanyPreset(preset: unknown): boolean {
  return typeof preset === 'string' && preset !== '' && !isRoleId(preset)
}

interface SessionLineageEntry {
  readonly origin?: unknown
  readonly parentId?: unknown
  readonly parentSessionId?: unknown
  readonly projectionValues?: {
    readonly agentPreset?: unknown
    readonly subagentCatalog?: unknown
  } | undefined
}

type LineageProjectionMap = Readonly<Record<string, {
  readonly values?: {
    readonly agentPreset?: unknown
    readonly subagentCatalog?: unknown
  } | undefined
} | undefined>>

/** 读会话的父链 id（DSH 真实字段 `parentId`，兼容历史 `parentSessionId`）。 */
export function parentSessionIdOf(entry: SessionLineageEntry | undefined): string | undefined {
  if (entry === undefined) return undefined
  if (typeof entry.parentId === 'string' && entry.parentId !== '') return entry.parentId
  if (typeof entry.parentSessionId === 'string' && entry.parentSessionId !== '') return entry.parentSessionId
  return undefined
}

function catalogContainsChild(catalog: unknown, childId: string): boolean {
  if (!Array.isArray(catalog)) return false
  for (const item of catalog) {
    if (item === null || typeof item !== 'object') continue
    if (Reflect.get(item, 'external') === true || Reflect.get(item, 'mode') === 'external') continue
    if (Reflect.get(item, 'id') === childId) return true
  }
  return false
}

/** 判定一条会话记录是否为真子代理（DSH 0.2.2 普通分叉保留 parentId 但 origin !== 'subagent' 且不在 catalog，BUG-621）。 */
export function isSubagentEntry(
  id: string,
  entry: SessionLineageEntry | undefined,
  byId: Readonly<Record<string, SessionLineageEntry | undefined>>,
  projectionsBySession?: LineageProjectionMap,
): boolean {
  if (entry === undefined) return false
  if (entry.origin === 'subagent') return true
  const parentId = parentSessionIdOf(entry)
  if (parentId === undefined) return false
  const liveCatalog = projectionsBySession?.[parentId]?.values?.subagentCatalog
  if (catalogContainsChild(liveCatalog, id)) return true
  const coldCatalog = byId[parentId]?.projectionValues?.subagentCatalog
  return catalogContainsChild(coldCatalog, id)
}

/** 仅沿真实子代理链解析所属根会话 ID；普通历史分叉止步于自身（BUG-621/622）。 */
export function resolveRootSessionId(
  byId: Readonly<Record<string, SessionLineageEntry | undefined>>,
  sessionId: string | undefined,
  projectionsBySession?: LineageProjectionMap,
): string | undefined {
  if (sessionId === undefined) return undefined
  if (sessionId === '') return undefined
  const visited = new Set<string>()
  let current: string = sessionId
  while (!visited.has(current)) {
    visited.add(current)
    const entry = byId[current]
    if (entry === undefined) return current
    if (!isSubagentEntry(current, entry, byId, projectionsBySession)) return current
    const parentId = parentSessionIdOf(entry)
    if (parentId === undefined) return undefined
    current = parentId
  }
  return undefined
}

/**
 * 沿 `parentId` 链展开已归档集合：上游 `archiveSession` 只记父会话 id，
 * 仅真实子代理随父会话一起退出公司视图，普通分叉独立存续（BUG-563/621）。
 */
export function expandArchivedSessionIds(
  archivedIds: ReadonlySet<string>,
  byId: Readonly<Record<string, SessionLineageEntry | undefined>>,
  projectionsBySession?: LineageProjectionMap,
): ReadonlySet<string> {
  if (archivedIds.size === 0) return archivedIds
  const expanded = new Set(archivedIds)
  let changed = true
  while (changed) {
    changed = false
    for (const [id, entry] of Object.entries(byId)) {
      if (!entry || expanded.has(id)) continue
      if (!isSubagentEntry(id, entry, byId, projectionsBySession)) continue
      const parentId = parentSessionIdOf(entry)
      if (parentId !== undefined && expanded.has(parentId)) {
        expanded.add(id)
        changed = true
      }
    }
  }
  return expanded
}

/** 沿父链解析会话所在工作区路径（子代理继承父会话 cwd）。 */
export function sessionCwdOf(
  byId: Readonly<Record<string, { readonly cwd?: string; readonly parentId?: unknown; readonly parentSessionId?: unknown } | undefined>>,
  sessionId: string,
): string | undefined {
  const visited = new Set<string>()
  let current: string = sessionId
  while (!visited.has(current)) {
    visited.add(current)
    const entry = byId[current]
    if (!entry) return undefined
    if (typeof entry.cwd === 'string' && entry.cwd !== '') return entry.cwd
    const nextParent = parentSessionIdOf(entry)
    if (nextParent === undefined) return undefined
    current = nextParent
  }
  return undefined
}

/**
 * 从会话索引与实时投影快照中收集所有非公司 preset 会话 ID。
 *
 * 子代理的公司归属沿父链判定（BUG-450/BUG-473/BUG-558）：只要根会话是公司角色，
 * 其 `subagent`/`standard` 子代理就属于公司视图，不因继承的非公司 preset 被隐身；
 * 根会话本身非公司（standard/support 等）时，整条子代理链一并排除。
 */
export function collectNonCompanySessionIds(
  byId: Readonly<Record<string, ({
    readonly id?: unknown
    readonly cwd?: string
    readonly origin?: unknown
    readonly parentId?: unknown
    readonly parentSessionId?: unknown
    readonly projectionValues?: Readonly<Record<string, unknown>>
  } & SessionLineageEntry) | undefined>>,
  projectionsBySession?: Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>,
): ReadonlySet<string> {
  const excluded = new Set<string>()
  const presetOf = (id: string): unknown =>
    projectionsBySession?.[id]?.values?.agentPreset ?? byId[id]?.projectionValues?.agentPreset
  for (const [id, entry] of Object.entries(byId)) {
    // BUG-1049：复用 isSubagentEntry，正确识别仅在 subagentCatalog 中登记的 DSH 0.2.2+ 子会话。
    if (!entry || isSubagentEntry(id, entry, byId, projectionsBySession)) continue
    if (isNonCompanyPreset(presetOf(id))) excluded.add(id)
  }
  const rootOf = (id: string): string | undefined => {
    const visited = new Set<string>()
    let current: string | undefined = id
    while (current !== undefined && !visited.has(current)) {
      visited.add(current)
      const entry = byId[current]
      if (entry === undefined) return undefined
      if (!isSubagentEntry(current, entry, byId, projectionsBySession)) return current
      current = parentSessionIdOf(entry)
    }
    return undefined
  }
  let changed = true
  while (changed) {
    changed = false
    for (const [id, entry] of Object.entries(byId)) {
      if (!entry || !isSubagentEntry(id, entry, byId, projectionsBySession) || excluded.has(id)) continue
      const parentId = parentSessionIdOf(entry)
      if (parentId !== undefined && excluded.has(parentId)) {
        excluded.add(id)
        changed = true
        continue
      }
      const rootId = rootOf(id)
      const rootPreset = rootId !== undefined ? presetOf(rootId) : undefined
      const companyRoot = typeof rootPreset === 'string' && isRoleId(rootPreset) && (rootId !== undefined && !excluded.has(rootId))
      if (!companyRoot) {
        excluded.add(id)
        changed = true
      }
    }
  }
  return excluded
}

export interface TargetSessionRowLike {
  readonly id: string
  readonly cwd?: string
  readonly origin?: unknown
  readonly parentId?: unknown
  readonly parentSessionId?: unknown
  readonly blank?: boolean
  readonly updatedAt?: number
  readonly title?: unknown
  readonly displayTitle?: unknown
  readonly retainedBy?: { readonly mainView?: number }
  readonly projectionValues?: Readonly<Record<string, unknown>>
}

export interface TargetWorkspaceItemLike {
  readonly workspaceId?: string
  readonly path?: string
  readonly sessionIds?: readonly string[]
}

export interface TargetWorkspacesSnapshotLike {
  readonly defaultWorkspaceId?: string
  readonly archivedSessionIds?: readonly unknown[]
  readonly items?: readonly TargetWorkspaceItemLike[]
}

/**
 * 为侧栏身份与当前会话兜底挑选最优公司会话（BUG-518）：
 * 1) 优先 active `mainView`（跳过已归档）；
 * 2) 过滤已归档、非公司 preset、`blank`、工坊与 subagent；
 * 3) 优先归属默认/首工作区（按 `updatedAt` 降序），再回落其余合法公司会话。
 */
export function pickCompanySessionTarget<T extends TargetSessionRowLike>(
  sessionsSnapshot: {
    readonly byId: Readonly<Record<string, T | undefined>>
    readonly projectionsBySession?: Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>
  },
  workspacesSnapshot?: TargetWorkspacesSnapshotLike,
): T | undefined {
  const archivedIds = new Set((workspacesSnapshot?.archivedSessionIds ?? []).map(String))
  const excludedIds = collectNonCompanySessionIds(sessionsSnapshot.byId, sessionsSnapshot.projectionsBySession)
  // BUG-812：duty-* 会话住独立 duty-workspace，绝不可作为主会话/席位表锚点。
  const rows = Object.values(sessionsSnapshot.byId)
    .filter((s): s is T => s !== undefined && !archivedIds.has(s.id) && !isDutySessionId(s.id))
  // BUG-844：先完成非公司/子代理/空/工坊过滤，mainView 不得绕过过滤器。
  const candidates = rows
    .filter(s => !excludedIds.has(s.id)
      && !isSubagentEntry(s.id, s, sessionsSnapshot.byId, sessionsSnapshot.projectionsBySession)
      && s.blank !== true
      && !isWorkshopSessionTitle(s.title)
      && !isWorkshopSessionTitle(s.displayTitle))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
  const mainView = candidates.find(s => (s.retainedBy?.mainView ?? 0) > 0)
  if (mainView !== undefined) return mainView
  // BUG-906：blank mainView 被候选过滤后，仍以它的 cwd 当当前工作区锚点——不跨区回落到别的公司会话。
  const blankMainView = rows.find(s => s.blank === true && (s.retainedBy?.mainView ?? 0) > 0)
  if (typeof blankMainView?.cwd === 'string' && blankMainView.cwd !== '') {
    return candidates.find(s => s.cwd === blankMainView.cwd)
  }

  const items = workspacesSnapshot?.items ?? []
  const preferredWs = (workspacesSnapshot?.defaultWorkspaceId !== undefined
    ? items.find(item => item.workspaceId === workspacesSnapshot.defaultWorkspaceId)
    : undefined) ?? items[0]
  if (preferredWs !== undefined) {
    const wsIds = new Set(preferredWs.sessionIds ?? [])
    const wsMatch = candidates.find(s => wsIds.has(s.id) || (preferredWs.path !== undefined && preferredWs.path !== '' && s.cwd === preferredWs.path))
    if (wsMatch !== undefined) return wsMatch
  }
  return candidates[0]
}

/**
 * 按工作区收口活体待办（BUG-563）：工作区未知时默认 fail-closed 返回空集，不冒充「都在本盘」；
 * 先沿会话父链取 cwd（子代理继承父会话），索引里查不到该会话时才回落到条目自带的 cwd。
 * @param items - 活体待办（含 sessionId / 可选 cwd）。
 * @param byId - 会话索引（解析 cwd 与父链）。
 * @param workspaceCwd - 当前工作区根；undefined = 未知。
 * @param options.failClosedOnUnknown - 工作区未知时是否返回空集（HQ 总览 = true；待办页签保留冷启动本会话条目 = false）。
 * @returns 属于该工作区（或 cwd 未知无法判定）的条目。
 */
export function filterLivePendingByWorkspace<T extends { readonly sessionId: string; readonly cwd?: string | undefined }>(
  items: readonly T[],
  byId: Readonly<Record<string, { readonly cwd?: string; readonly parentId?: unknown; readonly parentSessionId?: unknown } | undefined>>,
  workspaceCwd: string | undefined,
  options: { readonly failClosedOnUnknown?: boolean } = {},
): readonly T[] {
  if (typeof workspaceCwd !== 'string') return options.failClosedOnUnknown === false ? items : []
  return items.filter((item) => {
    // BUG-828：duty-* 升级提问常驻独立 duty-ws，豁免跨工作区过滤以免丢失远端待办。
    if (isDutySessionId(item.sessionId)) return true
    const itemCwd = sessionCwdOf(byId, item.sessionId) ?? item.cwd
    return typeof itemCwd !== 'string' || itemCwd === workspaceCwd
  })
}

/** 从 Cordis `workspaces.list` 读取当前已归档 sessionId 集合（无服务时回退空集）。 */
export function archivedSessionIdsFromContext(ctx: unknown): ReadonlySet<string> {
  const workspacesSvc = (ctx as { get?: (name: string) => unknown } | undefined)?.get?.('workspaces') as {
    readonly list?: { readonly getSnapshot?: () => { readonly archivedSessionIds?: readonly unknown[] } | undefined }
  } | undefined
  const list = workspacesSvc?.list
  const archivedRaw = typeof list?.getSnapshot === 'function' ? list.getSnapshot()?.archivedSessionIds : undefined
  return isUnknownArray(archivedRaw) ? new Set(archivedRaw.map(String)) : new Set<string>()
}

/** 判断客户端快照里是否存在活跃且未归档的非工坊公司主/角色会话（供培养上下文入口守卫，BUG-469）。 */
export function hasActiveCompanySession(
  snapshot: {
    readonly byId: Readonly<Record<string, ({
      readonly id?: unknown
      readonly origin?: unknown
      readonly title?: unknown
      readonly displayTitle?: unknown
      readonly projectionValues?: Readonly<Record<string, unknown>>
    } & SessionLineageEntry) | undefined>>
    readonly projectionsBySession?: Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>
  },
  archivedIds: ReadonlySet<string> = new Set(),
): boolean {
  for (const [id, entry] of Object.entries(snapshot.byId)) {
    // BUG-1049：复用 isSubagentEntry，避免无 origin 的 subagentCatalog 子会话被误计为活跃公司根会话。
    if (!entry || isSubagentEntry(id, entry, snapshot.byId, snapshot.projectionsBySession) || archivedIds.has(id)) continue
    if (isDutySessionId(id)) continue
    if (isWorkshopSessionTitle(entry.title) || isWorkshopSessionTitle(entry.displayTitle)) continue
    const preset = snapshot.projectionsBySession?.[id]?.values?.agentPreset ?? entry.projectionValues?.agentPreset
    if (typeof preset !== 'string' || !isRoleId(preset)) continue
    return true
  }
  return false
}


/** BUG-845：HQ/侧栏新建会话只许落到真实 owner 工作区；duty-workspace 绝不能成为新建普通会话的落点。 */
export function safeCompanyWorkspaceId(
  items: readonly unknown[] | undefined,
  preferred?: string,
): string | undefined {
  const isDutyPath = (value: unknown): boolean => {
    if (typeof value !== 'string') return false
    const normalized = value.replaceAll('\\', '/').replace(/\/+$/u, '')
    return normalized === 'duty-workspace' || normalized.endsWith('/duty-workspace')
  }
  if (typeof preferred === 'string' && preferred !== '' && !isDutyPath(preferred)) {
    // BUG-924：preferred 是 workspaceId，不是 path——必须按 workspaceId 回查 items[].path 再判 duty。
    const hit = (items ?? []).find(raw => raw !== null && typeof raw === 'object'
      && (raw as { readonly workspaceId?: unknown }).workspaceId === preferred) as { readonly path?: unknown } | undefined
    if (hit === undefined) return preferred
    if (!isDutyPath(hit.path)) return preferred
  }
  for (const raw of items ?? []) {
    if (raw === null || typeof raw !== 'object') continue
    const item = raw as { readonly workspaceId?: unknown; readonly path?: unknown }
    if (typeof item.workspaceId === 'string' && item.workspaceId !== ''
      && !isDutyPath(item.path) && !isDutyPath(item.workspaceId)) return item.workspaceId
  }
  return undefined
}

/**
 * BUG-892：HQ Bucket 3 的 self 席位会话必须与主会话同工作区。primaryCwd 已知时不得回退到别的 cwd
 * 的 self 会话（否则 /cultivation adopt 会被投到另一个 workspace，recordId 查不到）。
 */
export function pickSelfSeatSession<T extends { readonly id: string; readonly cwd?: string }>(
  matches: readonly T[],
  primaryCwd: string | undefined,
): T | undefined {
  if (primaryCwd === undefined) return matches[0]
  // BUG-943：有精确同 cwd 的 self 行时它优先——不能因为一行 cwd 缺失（较新、排在前面）就跨区错投。
  const exact = matches.find(row => row.cwd === primaryCwd)
  if (exact !== undefined) return exact
  // BUG-905：没有精确 match 时，cwd 缺失的 self 行仍可当目标；跨 cwd 的仍被挡住。
  return matches.find(row => row.cwd === undefined)
}
