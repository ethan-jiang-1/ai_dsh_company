/**
 * 合并待办注意力源（BUG-404）：
 * 将运行期活体 `attentionRegistry` 与跨会话历史重建 `readPendingAcrossSessions`
 * 合并为单一 `ObservableSnapshot<readonly AttentionItem[]>`，供顶栏角标、侧栏底角标、
 * 动议指挥带与输入框状态胶囊共享，避免页面刷新后在 `0`/「就绪」处误报。
 */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { errorMessage, isAbortError } from '../../lib/shared/error-message.ts'
import { mergeAttention, type AttentionItem } from '../../lib/presence/attention.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import {
  historyCandidates,
  readPendingAcrossSessions,
  subagentHistoryTargetsBounded,
  type CandidateSession,
  type HistoryTarget,
  type SessionPageFace,
  historyTargetKey,
} from './attention-history.ts'
import {
  collectNonCompanySessionIds,
  expandArchivedSessionIds,
  isSubagentEntry,
  mergeSessionProjectionValues,
  parentSessionIdOf,
  readCompanyPulse,
  sessionCwdOf,
} from './workspace-text.ts'
import type { AttentionRegistry } from './attention-registry.ts'

/** 跨会话历史重建最多扫描的兄弟会话数。 */
const DEFAULT_HISTORY_CAP = 20

/** 跨会话历史重扫周期（ms）。 */
const DEFAULT_REFRESH_MS = 15_000

/** 客户端 `sessions.list` 的最小只读面。 */
export interface SessionsSnapshotLike {
  readonly byId: Readonly<Record<string, (CandidateSession & {
    readonly retainedBy?: { readonly mainView?: number }
    readonly projectionValues?: Readonly<Record<string, unknown>>
  }) | undefined>>
  readonly projectionsBySession?: Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>
}

export interface SessionsListObservableLike {
  readonly getSnapshot: () => SessionsSnapshotLike
  readonly subscribe: (listener: () => void) => () => void
}

export interface WorkspacesSnapshotLike {
  readonly archivedSessionIds?: readonly string[]
}

export interface WorkspacesListObservableLike {
  readonly getSnapshot: () => WorkspacesSnapshotLike
  readonly subscribe: (listener: () => void) => () => void
}

export interface MergedAttentionSourceOptions {
  readonly attention: AttentionRegistry
  readonly sessionsList: SessionsListObservableLike
  readonly workspacesList?: WorkspacesListObservableLike | undefined
  readonly pageHistory?: SessionPageFace | undefined
  readonly cap?: number
  readonly refreshMs?: number
}

export interface MergedAttentionBoundary {
  readonly candidatesCapped: number
  readonly candidatesTotal: number
  readonly asksCapped: number
  readonly failed: number
  readonly window: 'none' | 'some'
  /** BUG-1249：子代理历史目标被总上限截掉的个数。 */
  readonly subagentsCapped?: number
}

export interface SharedHistorySnapshot {
  readonly cwd: string | undefined
  readonly items: readonly AttentionItem[]
  readonly boundary: MergedAttentionBoundary
  readonly ready: boolean
}

export const EMPTY_SHARED_HISTORY: SharedHistorySnapshot = {
  cwd: undefined,
  items: [],
  boundary: {
    candidatesCapped: 0,
    candidatesTotal: 0,
    asksCapped: 0,
    failed: 0,
    window: 'none',
    subagentsCapped: 0,
  },
  ready: false,
}

export interface MergedAttentionHandle {
  readonly observable: ObservableSnapshot<readonly AttentionItem[]>
  readonly historyObservable: ObservableSnapshot<SharedHistorySnapshot>
  readonly boundary: () => MergedAttentionBoundary
  readonly refresh: () => void
  readonly dispose: () => void
}

/** 合并已归档会话 ID 与显式非公司 preset（如 `standard`）会话 ID，供基准选型、历史扫描与结果过滤共用。 */
function collectExcludedSessionIds(
  snapshot: SessionsSnapshotLike,
  archivedIds: ReadonlySet<string>,
): ReadonlySet<string> {
  // BUG-563/621：归档只记父会话 id，仅真实子代理沿父链一起退出公司视图。
  const expandedArchived = expandArchivedSessionIds(archivedIds, snapshot.byId, snapshot.projectionsBySession)
  const nonCompany = collectNonCompanySessionIds(snapshot.byId, snapshot.projectionsBySession)
  if (nonCompany.size === 0) return expandedArchived
  const excluded = new Set<string>(expandedArchived)
  for (const id of nonCompany) excluded.add(id)
  return excluded
}

/** 把任意真 subagent 会话 ID 沿 parentId 链归一到持有 cwd 的根会话；孤立或被排除时返回 undefined，普通分叉止步于自身（BUG-535/621）。 */
function normalizeRootSessionId(
  byId: SessionsSnapshotLike['byId'],
  id: string,
  excludedIds: ReadonlySet<string>,
  projectionsBySession?: SessionsSnapshotLike['projectionsBySession'],
): string | undefined {
  const visited = new Set<string>()
  let currentId: string = id
  while (!visited.has(currentId)) {
    visited.add(currentId)
    const entry: SessionsSnapshotLike['byId'][string] = byId[currentId]
    if (entry === undefined) return currentId
    if (isSubagentEntry(currentId, entry, byId, projectionsBySession)) {
      const parentId = parentSessionIdOf(entry)
      if (parentId !== undefined) {
        currentId = parentId
        continue
      }
      return undefined
    }
    return excludedIds.has(entry.id) ? undefined : entry.id
  }
  return undefined
}

/** 从会话快照选出用于定位当前工作区的基准根会话（主视图 subagent 先沿 parentId 归一，BUG-535/621）。 */
function pickBaseSessionId(
  byId: SessionsSnapshotLike['byId'],
  excludedIds: ReadonlySet<string>,
  projectionsBySession?: SessionsSnapshotLike['projectionsBySession'],
): string | undefined {
  // BUG-812：duty-* 会话住独立 duty-workspace，不作为扫描兄弟会话的工作区基准。
  const entries = Object.values(byId).filter((s): s is NonNullable<typeof s> => (
    s !== undefined && !excludedIds.has(s.id) && !isDutySessionId(s.id)
  ))
  const main = entries.find(s => (s.retainedBy?.mainView ?? 0) > 0)
  if (main !== undefined) {
    const normalized = normalizeRootSessionId(byId, main.id, excludedIds, projectionsBySession)
    if (normalized !== undefined) return normalized
  }
  const nonSub = entries.find(s => !isSubagentEntry(s.id, s, byId, projectionsBySession))
  if (nonSub !== undefined) return nonSub.id
  for (const entry of entries) {
    const normalized = normalizeRootSessionId(byId, entry.id, excludedIds, projectionsBySession)
    if (normalized !== undefined) return normalized
  }
  return undefined
}

function scanPlanFromSnapshot(
  snapshot: SessionsSnapshotLike,
  cap: number,
  archivedIds: ReadonlySet<string>,
): {
  readonly ids: readonly string[]
  readonly targets: readonly HistoryTarget[]
  readonly key: string
  readonly excludedSig: string
  readonly baseCwd: string | undefined
  readonly candidatesCapped: number
  readonly candidatesTotal: number
  readonly subagentsCapped: number
} {
  const excludedIds = collectExcludedSessionIds(snapshot, archivedIds)
  const excludedSig = [...excludedIds].sort().join(',')
  const baseId = pickBaseSessionId(snapshot.byId, excludedIds, snapshot.projectionsBySession)
  if (baseId === undefined) return { ids: [], targets: [], key: `#excl:${excludedSig}`, excludedSig, baseCwd: undefined, candidatesCapped: 0, candidatesTotal: 0, subagentsCapped: 0 }
  const candidates = historyCandidates(snapshot.byId as Readonly<Record<string, CandidateSession>>, baseId, cap, excludedIds)
  const baseIds = snapshot.byId[baseId]?.blank === true ? [] : [baseId]
  const ids = !candidates.ok ? baseIds : [...new Set([...baseIds, ...candidates.ids])]
  const subTargets = subagentHistoryTargetsBounded(
    snapshot.byId,
    snapshot.projectionsBySession,
    ids,
    excludedIds,
    cap,
  )
  const targets: HistoryTarget[] = [...ids, ...subTargets.targets]
  // BUG-938：base 会话的 cwd 也是过滤输入（cwd 未知时放行全部 live attention）——必须进失效键，
  // 否则 cwd 从 undefined 变已知时候选集不变 → key 相同 → 早退 → 跨工作区项继续留在角标。
  const rawBaseCwd = sessionCwdOf(snapshot.byId, baseId)
  const baseCwd = rawBaseCwd ?? ''
  // 将每个候选会话（含子代理）的 Host `companySessionPulse.revision` 与排除集签名编入失效键（W4 / BUG-438 / BUG-450 / BUG-455）。
  const key = `${targets
    .map((target) => {
      const id = typeof target === 'string' ? target : target.id
      const values = mergeSessionProjectionValues(snapshot.projectionsBySession?.[id]?.values, snapshot.byId[id]?.projectionValues)
      return `${historyTargetKey(target)}@${String(readCompanyPulse(values)?.revision ?? 0)}`
    })
    .sort()
    .join('\n')}\n#excl:${excludedSig}\n#cwd:${JSON.stringify(baseCwd)}`
  if (!candidates.ok) {
    return {
      ids,
      targets,
      key,
      excludedSig,
      baseCwd: rawBaseCwd,
      candidatesCapped: 0,
      candidatesTotal: 0,
      subagentsCapped: subTargets.capped,
    }
  }
  return {
    ids,
    targets,
    key,
    excludedSig,
    baseCwd: rawBaseCwd,
    candidatesCapped: candidates.capped,
    candidatesTotal: candidates.total,
    subagentsCapped: subTargets.capped,
  }
}

function isPageVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible'
}

export type AttentionBadgeItem = Pick<AttentionItem, 'kind'> & { readonly jumpTo?: string | undefined }

/** 创建可热替换底层源的可观察对象代理，供插件 early boot 与 store 切换时使用。 */
export function createSwitchableObservable<T>(
  fallback: ObservableSnapshot<T>,
): ObservableSnapshot<T> & {
  readonly attach: (source: ObservableSnapshot<T>) => () => void
} {
  let active = fallback
  let offActive: (() => void) | null = null
  const listeners = new Set<() => void>()

  const notify = (): void => {
    for (const listener of Array.from(listeners)) listener()
  }

  const bindActive = (): void => {
    offActive?.()
    offActive = active.subscribe(notify)
  }

  return {
    getSnapshot: () => active.getSnapshot(),
    subscribe(listener) {
      if (listeners.size === 0) bindActive()
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) {
          offActive?.()
          offActive = null
        }
      }
    },
    attach(source) {
      active = source
      if (listeners.size > 0) bindActive()
      notify()
      return () => {
        if (active !== source) return
        active = fallback
        if (listeners.size > 0) bindActive()
        notify()
      }
    },
  }
}

/** 创建可热替换底层源的注意力代理，供 `apply()` 早于 `sessions/remote.session` 注册槽位时绑定。 */
export function createSwitchableAttentionObservable(
  fallback: ObservableSnapshot<readonly AttentionBadgeItem[]>,
): ObservableSnapshot<readonly AttentionBadgeItem[]> & {
  readonly attach: (source: ObservableSnapshot<readonly AttentionBadgeItem[]>) => () => void
} {
  return createSwitchableObservable(fallback)
}

/** 沿 byId / catalog 父链找 cwd 的深度上限（subagentHistoryTargets 同款 6 层；留余量）。 */
const MAX_ATTENTION_CWD_DEPTH = 8

/** catalog 里声明的 childId → parentId（catalog-only 子会话没有 byId 行，只能靠它找父）。 */
function buildCatalogParentMap(snapshot: SessionsSnapshotLike): ReadonlyMap<string, string> {
  const parents = new Map<string, string>()
  const inspect = (parentId: string, catalogRaw: unknown): void => {
    if (!Array.isArray(catalogRaw)) return
    for (const rawEntry of catalogRaw) {
      if (rawEntry === null || typeof rawEntry !== 'object') continue
      const id = (rawEntry as { readonly id?: unknown }).id
      if (typeof id === 'string' && id !== '' && !parents.has(id)) parents.set(id, parentId)
    }
  }
  for (const [parentId, proj] of Object.entries(snapshot.projectionsBySession ?? {})) {
    inspect(parentId, proj?.values?.subagentCatalog)
  }
  for (const [parentId, summary] of Object.entries(snapshot.byId)) {
    inspect(parentId, summary?.projectionValues?.subagentCatalog)
  }
  return parents
}

/**
 * 待办条目的工作区 cwd：byId 行 → targetSession 声明的父会话 → catalog 父链（catalog-only 中间层）→ 根。
 * BUG-1196 盲审：一跳父会话不够——child1 若也只住 catalog（无 byId 行），grandchild 的 cwd 仍要能解析。
 * @param snapshot - 会话快照（byId + projections）。
 * @param item - 待办条目（jumpTo + 可选结构化 targetSession）。
 * @param catalogParents - 可选的已构建 catalog 父表（批量调用时复用）。
 * @returns cwd；链断或成环时 undefined（调用方仍 fail-closed）。
 */
export function attentionItemCwdOf(
  snapshot: Pick<SessionsSnapshotLike, 'byId' | 'projectionsBySession'>,
  item: Pick<AttentionItem, 'jumpTo' | 'targetSession'>,
  catalogParents?: ReadonlyMap<string, string>,
): string | undefined {
  const parents = catalogParents ?? buildCatalogParentMap(snapshot)
  const visited = new Set<string>()
  let current: string | undefined = item.jumpTo
  let firstHop = true
  while (current !== undefined && current !== '' && !visited.has(current) && visited.size < MAX_ATTENTION_CWD_DEPTH) {
    visited.add(current)
    const entry: SessionsSnapshotLike['byId'][string] = snapshot.byId[current]
    if (typeof entry?.cwd === 'string' && entry.cwd !== '') return entry.cwd
    const fromTarget = firstHop ? item.targetSession?.parentSessionId : undefined
    firstHop = false
    current = fromTarget ?? (entry === undefined ? undefined : parentSessionIdOf(entry)) ?? parents.get(current)
  }
  return undefined
}

/** 创建合并活体与跨会话历史重建的注意力可观察对象。 */
export function createMergedAttentionObservable(options: MergedAttentionSourceOptions): MergedAttentionHandle {
  const { attention, sessionsList, workspacesList, pageHistory } = options
  const cap = options.cap ?? DEFAULT_HISTORY_CAP
  const refreshMs = options.refreshMs ?? DEFAULT_REFRESH_MS
  const listeners = new Set<() => void>()
  const historyListeners = new Set<() => void>()
  let historical: readonly AttentionItem[] = []
  let boundaryState: MergedAttentionBoundary = {
    candidatesCapped: 0,
    candidatesTotal: 0,
    asksCapped: 0,
    failed: 0,
    window: 'none',
    subagentsCapped: 0,
  }
  const readArchivedSet = (): ReadonlySet<string> => {
    const raw = workspacesList?.getSnapshot().archivedSessionIds
    return Array.isArray(raw) && raw.length > 0 ? new Set(raw.map(String)) : new Set()
  }
  const computeMerged = (archivedIds: ReadonlySet<string>): readonly AttentionItem[] => {
    const snapshot = sessionsList.getSnapshot()
    const excludedIds = collectExcludedSessionIds(snapshot, archivedIds)
    // BUG-563：跨盘实时待办不得泄进当前工作区；工作区未知时保留（无法判定不冒充过滤）。
    const baseId = pickBaseSessionId(snapshot.byId, excludedIds, snapshot.projectionsBySession)
    const baseCwd = baseId === undefined ? undefined : sessionCwdOf(snapshot.byId, baseId)
    const catalogParents = buildCatalogParentMap(snapshot)
    return mergeAttention(attention.snapshot(), historical).filter((item) => {
      if (item.kind === 'completion' || excludedIds.has(item.jumpTo)) return false
      if (typeof baseCwd !== 'string') return true
      if (isDutySessionId(item.jumpTo)) return true
      // BUG-1196：catalog-only 子会话没有 byId 行——沿 targetSession + catalog 父链解析 cwd；
      // 仍解析不到才按 BUG-1147 fail-closed（与 AttentionTab 的 fail-open 不同，这里必须保守）。
      const itemCwd = attentionItemCwdOf(snapshot, item, catalogParents)
      return typeof itemCwd === 'string' && itemCwd === baseCwd
    })
  }
  let cached: readonly AttentionItem[] = computeMerged(readArchivedSet())
  const initSnapshot = sessionsList.getSnapshot()
  const initExcluded = collectExcludedSessionIds(initSnapshot, readArchivedSet())
  const initBaseId = pickBaseSessionId(initSnapshot.byId, initExcluded, initSnapshot.projectionsBySession)
  let lastScanKey = ''
  let lastExcludedSig = ''
  let lastBaseCwd: string | undefined = initBaseId === undefined ? undefined : sessionCwdOf(initSnapshot.byId, initBaseId)
  let lastLiveCwdSig = ''
  let disposed = false
  let controller: AbortController | null = null

  const liveCwdSigOf = (snapshot: SessionsSnapshotLike): string =>
    attention.snapshot()
      .map(item => `${item.sessionId}=${JSON.stringify(sessionCwdOf(snapshot.byId, item.sessionId) ?? '')}`)
      .sort()
      .join('\n')
  lastLiveCwdSig = liveCwdSigOf(initSnapshot)

  let historySnapshot: SharedHistorySnapshot = {
    cwd: lastBaseCwd,
    items: historical,
    boundary: boundaryState,
    ready: false,
  }
  let lastEmittedHistoryCwd: string | undefined = lastBaseCwd
  let lastEmittedHistorical = historical
  let lastEmittedBoundary = boundaryState
  let lastEmittedHistoryReady = false
  // 「ready = 该 cwd 首轮扫描已落地」（BUG-1213）：pageHistory 存在 ≠ 已扫完；未落地前 HQ 不得把空 boundary 当覆盖。
  let historyReady = false

  const syncHistorySnapshot = (): void => {
    if (
      lastEmittedHistoryCwd === lastBaseCwd
      && lastEmittedHistorical === historical
      && lastEmittedBoundary === boundaryState
      && lastEmittedHistoryReady === historyReady
    ) return
    lastEmittedHistoryCwd = lastBaseCwd
    lastEmittedHistorical = historical
    lastEmittedBoundary = boundaryState
    lastEmittedHistoryReady = historyReady
    historySnapshot = {
      cwd: lastBaseCwd,
      items: historical,
      boundary: boundaryState,
      ready: historyReady,
    }
    for (const listener of Array.from(historyListeners)) listener()
  }

  const recompute = (): void => {
    cached = computeMerged(readArchivedSet())
    syncHistorySnapshot()
    for (const listener of Array.from(listeners)) listener()
  }

  const runScan = (plan: {
    readonly targets: readonly HistoryTarget[]
    readonly candidatesCapped: number
    readonly candidatesTotal: number
    readonly subagentsCapped: number
  }): void => {
    controller?.abort()
    controller = null
    const { targets, candidatesCapped, candidatesTotal, subagentsCapped } = plan
    if (disposed || pageHistory === undefined || targets.length === 0) {
      boundaryState = { candidatesCapped, candidatesTotal, asksCapped: 0, failed: 0, window: 'none', subagentsCapped }
      historical = []
      // 没有目标 = 这一 cwd 的覆盖范围已确定（真的没有可扫）；没有 pageHistory = 永远不覆盖，ready 保持 false。
      if (pageHistory !== undefined && targets.length === 0) historyReady = true
      else if (pageHistory === undefined) historyReady = false
      recompute()
      return
    }
    const current = new AbortController()
    controller = current
    void readPendingAcrossSessions(pageHistory, targets, current.signal)
      .then((rebuilt) => {
        if (disposed || current.signal.aborted) return
        historical = rebuilt.items
        boundaryState = {
          candidatesCapped,
          candidatesTotal,
          asksCapped: rebuilt.asksCapped,
          failed: rebuilt.failed,
          window: rebuilt.window,
          subagentsCapped,
        }
        historyReady = true
        recompute()
      })
      .catch((error: unknown) => {
        // intentional-fallback: keep previous merged snapshot on transient history failure
        if (!disposed && !current.signal.aborted && !isAbortError(error)) {
          console.warn(`[company] attention history refresh failed: ${errorMessage(error)}`)
        }
      })
  }

  const syncFromSessions = (force: boolean): void => {
    if (disposed) return
    const prevExcludedSig = lastExcludedSig
    const prevBaseCwd = lastBaseCwd
    const archivedIds = readArchivedSet()
    const snapshot = sessionsList.getSnapshot()
    const plan = scanPlanFromSnapshot(snapshot, cap, archivedIds)
    const liveCwdSig = liveCwdSigOf(snapshot)
    const liveCwdChanged = liveCwdSig !== lastLiveCwdSig
    lastLiveCwdSig = liveCwdSig
    if (!force && plan.key === lastScanKey) {
      // BUG-1046：live 条目所属会话的他盘 cwd 迟到时不在 targets 中，plan.key 不变也必须立即重算逐出。
      if (liveCwdChanged) recompute()
      return
    }
    const baseCwdChanged = prevBaseCwd !== plan.baseCwd
    lastScanKey = plan.key
    lastExcludedSig = plan.excludedSig
    lastBaseCwd = plan.baseCwd
    // BUG-1046：切工作区时先清空旧盘历史并经 recompute 原子发布新 cwd + 空历史，防瞬时串盘与旧盘条目滞留。
    if (baseCwdChanged) {
      historical = []
      boundaryState = { candidatesCapped: 0, candidatesTotal: 0, asksCapped: 0, failed: 0, window: 'none', subagentsCapped: 0 }
      historyReady = false
      recompute()
    }
    runScan(plan)
    // BUG-455：若仍有其他公司候选会话待异步重扫而排除集变化（如本会话切为 standard），同步立刻逐出脏待办。
    if (!baseCwdChanged && ((plan.ids.length > 0 && plan.excludedSig !== prevExcludedSig) || liveCwdChanged)) {
      recompute()
    }
  }

  const offAttention = attention.subscribe(() => {
    lastLiveCwdSig = liveCwdSigOf(sessionsList.getSnapshot())
    recompute()
  })
  let offSessions: (() => void) | null = null
  let offWorkspaces: (() => void) | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let onVisibilityChange: (() => void) | null = null

  const startRemoteObserving = (): void => {
    if (disposed || offSessions !== null) return
    offSessions = sessionsList.subscribe(() => { syncFromSessions(false) })
    offWorkspaces = workspacesList?.subscribe(() => {
      syncFromSessions(false)
      recompute()
    }) ?? null
    timer = refreshMs > 0
      ? setInterval(() => {
        if (disposed || !isPageVisible()) return
        runScan(scanPlanFromSnapshot(sessionsList.getSnapshot(), cap, readArchivedSet()))
      }, refreshMs)
      : null
    if (refreshMs > 0 && typeof document !== 'undefined') {
      onVisibilityChange = () => {
        if (!disposed && isPageVisible()) {
          runScan(scanPlanFromSnapshot(sessionsList.getSnapshot(), cap, readArchivedSet()))
        }
      }
      document.addEventListener('visibilitychange', onVisibilityChange)
    }
    syncFromSessions(true)
  }

  const stopRemoteObserving = (): void => {
    controller?.abort()
    controller = null
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
    if (onVisibilityChange !== null && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      onVisibilityChange = null
    }
    offSessions?.()
    offSessions = null
    offWorkspaces?.()
    offWorkspaces = null
  }

  const hasObservers = (): boolean => listeners.size + historyListeners.size > 0

  return {
    observable: {
      getSnapshot: () => cached,
      subscribe(listener) {
        if (!hasObservers()) startRemoteObserving()
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
          if (!hasObservers()) stopRemoteObserving()
        }
      },
    },
    historyObservable: {
      getSnapshot: () => historySnapshot,
      subscribe(listener) {
        if (!hasObservers()) startRemoteObserving()
        historyListeners.add(listener)
        return () => {
          historyListeners.delete(listener)
          if (!hasObservers()) stopRemoteObserving()
        }
      },
    },
    boundary: () => boundaryState,
    refresh: () => {
      syncFromSessions(true)
    },
    dispose: () => {
      if (disposed) return
      disposed = true
      stopRemoteObserving()
      offAttention()
      listeners.clear()
      historyListeners.clear()
    },
  }
}
