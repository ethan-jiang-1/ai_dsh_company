/**
 * 跨会话挂起审批的重建（BUG-292 的 A 路线，2026-11-21）。
 *
 * 为什么不在客户端 retain：`sessions.retain()` 的 source 是 vendor 的封闭联合，本包不能自造；
 * `session/follow` 对**未打开**的会话零 history 帧（两轮实跑）。能用的唯一通道是 `remote.session.page`
 * ——它由网关自己按 `gateway` source 取会话，对未打开的会话同样可读（lane 一直这么轮询）。
 *
 * 形状沿用 lane 的 `readRecords`：`throughSeq` 必须是一个有效游标，所以先拿一个「已知越过头部」的请求
 * 探出游标（成功则取末条 seq；失败则从 `past cursor N` 里读），再按游标取一页。纯逻辑 + 注入的 page 面，
 * 因此在 keyless 层可测（`tests/client/contract/attention-history.spec.ts`）。
 */
import type { SessionAddress, SessionPage, SessionPageRequest } from '@deepseek-ai/dsh-api-session-controller/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { boundedFromCount, takeBounded, type Bounded } from '../../lib/shared/bounded.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { type AttentionEventLike, type AttentionItem, pendingAsks } from '../../lib/presence/attention.ts'
import { isSubagentEntry, readCompanyPulse, readSessionProjectionValues, type ProjectionBag } from './workspace-text.ts'
import { parentSessionIdOf } from '../../lib/shared/session-lineage.ts'

/** 一页历史的最大条数（只给重建用：多取一点，避免把 asked 切在页外）。 */
export const HISTORY_PAGE_MESSAGES = 800

/** 一个会话历史页的最小面（= `remote.session.page`，只取重建要用的那部分）。 */
export type SessionPageFace = (
  request: SessionPageRequest,
  signal?: AbortSignal,
) => Promise<
  | { readonly ok: true; readonly value: SessionPage }
  | { readonly ok: false; readonly error?: { readonly message?: string } | undefined }
>

/**
 * 把 `remote.session.page` 包成本模块的 page 面（唯一用途：让注册处不必为透传多写一行闭包，
 * 那行在 `client/index.ts` 里是永远测不到的胶水）。
 * @param page - 生成的 remote 方法。
 * @returns 同签名的 page 面。
 */
export function asSessionPageFace(page: SessionPageFace): SessionPageFace {
  return (request, signal) => page(request, signal)
}

type SessionPageResult = Awaited<ReturnType<SessionPageFace>>

const DEFAULT_PAGE_CACHE_TTL_MS = 30_000
const MAX_PAGE_CACHE_ENTRIES = 128

function abortedPageResult(): SessionPageResult {
  return { ok: false, error: { message: 'aborted' } }
}

function serializeSessionAddress(address: SessionAddress): readonly unknown[] {
  return address.kind === 'subagent'
    ? ['subagent', address.parentSessionId, address.childSessionId, address.mode]
    : ['session', address.sessionId]
}

function sessionPageCacheKey(request: SessionPageRequest): string {
  return JSON.stringify([
    serializeSessionAddress(request.address),
    request.throughSeq ?? null,
    request.beforeSeq ?? null,
    request.maxMessages ?? null,
    request.turnWindow === undefined ? null : [request.turnWindow.minMessages, request.turnWindow.minTurns],
  ])
}

/** 仅固定历史游标（0 <= throughSeq < MAX_SAFE_INTEGER）不可变，允许进短窗 TTL 缓存；HEAD 探测永远直达网关。 */
function isPinnedPageRequest(request: SessionPageRequest): boolean {
  return typeof request.throughSeq === 'number'
    && Number.isSafeInteger(request.throughSeq)
    && request.throughSeq >= 0
    && request.throughSeq < Number.MAX_SAFE_INTEGER
}

interface InflightPageEntry {
  readonly generation: number
  readonly controller: AbortController
  readonly promise: Promise<SessionPageResult>
  waiters: number
}

/** 跨 `RemoteNamespaceService` 每次属性读取新闭包的共享 `session/page` 合并器（HMR 安全，零模块级状态）。 */
export interface SessionPageCoalescer {
  readonly wrap: (page: SessionPageFace) => SessionPageFace
  readonly clear: () => void
}

/**
 * 合并并发完全相同的 `remote.session.page` 请求（全请求 singleflight），并对固定历史游标
 * （`0 <= throughSeq < MAX_SAFE_INTEGER`）且 `{ ok: true }` 的结果做短窗 TTL 缓存；
 * 可变 HEAD 游标探测与 `{ ok: false }` 瞬时失败绝不入 `recent`，避免吞掉 `companySessionPulse` 或毒化重试。
 */
export function createSessionPageCoalescer(
  options?: { readonly ttlMs?: number; readonly now?: () => number },
): SessionPageCoalescer {
  const ttlMs = options?.ttlMs ?? DEFAULT_PAGE_CACHE_TTL_MS
  const now = options?.now ?? (() => Date.now())
  let generation = 0
  const inflight = new Map<string, InflightPageEntry>()
  const recent = new Map<string, { readonly expiresAt: number; readonly result: SessionPageResult }>()
  const wrap = (page: SessionPageFace): SessionPageFace => (request, signal) => {
    if (signal?.aborted === true) return Promise.resolve(abortedPageResult())
    const key = sessionPageCacheKey(request)
    const pinned = isPinnedPageRequest(request)
    if (pinned) {
      const cached = recent.get(key)
      if (cached !== undefined) {
        if (now() < cached.expiresAt) return Promise.resolve(cached.result)
        recent.delete(key)
      }
    }
    let entry = inflight.get(key)
    if (entry === undefined) {
      const entryGen = generation
      const controller = new AbortController()
      const created: InflightPageEntry = {
        generation: entryGen,
        controller,
        waiters: 0,
        promise: Promise.resolve().then(() => page(request, controller.signal)).then((result) => {
          if (inflight.get(key) === created) inflight.delete(key)
          if (entryGen === generation && !controller.signal.aborted && ttlMs > 0 && pinned && result.ok) {
            if (recent.size >= MAX_PAGE_CACHE_ENTRIES) {
              const oldestKey = recent.keys().next().value
              if (oldestKey !== undefined) recent.delete(oldestKey)
            }
            recent.set(key, { expiresAt: now() + ttlMs, result })
          }
          return result
        }, (error: unknown) => {
          if (inflight.get(key) === created) inflight.delete(key)
          throw error
        }),
      }
      entry = created
      inflight.set(key, created)
    }
    const active = entry
    active.waiters += 1
    if (signal === undefined) return active.promise
    return new Promise<SessionPageResult>((resolve, reject) => {
      let settled = false
      const onAbort = (): void => {
        if (settled) return
        settled = true
        active.waiters -= 1
        if (active.waiters <= 0) {
          if (inflight.get(key) === active) inflight.delete(key)
          active.controller.abort()
        }
        resolve(abortedPageResult())
      }
      signal.addEventListener('abort', onAbort, { once: true })
      active.promise.then(
        (result) => {
          if (settled) return
          settled = true
          signal.removeEventListener('abort', onAbort)
          resolve(result)
        },
        (error: unknown) => {
          if (settled) return
          settled = true
          signal.removeEventListener('abort', onAbort)
          reject(error instanceof Error ? error : new Error(String(error)))
        },
      )
    })
  }
  const clear = (): void => {
    generation += 1
    for (const entry of inflight.values()) entry.controller.abort()
    inflight.clear()
    recent.clear()
  }
  return { wrap, clear }
}

/** 单函数版合并包装器（便捷封装：内部委托 {@link createSessionPageCoalescer}）。 */
export function createCoalescedSessionPageFace(
  page: SessionPageFace,
  options?: { readonly ttlMs?: number; readonly now?: () => number },
): SessionPageFace {
  return createSessionPageCoalescer(options).wrap(page)
}

/** 从错误文案里读游标（兼容 0.2.1 `past cursor M` 与 0.2.2 `session history cut N exceeds M`，空会话为 `-1`）。 */
function cursorFromError(message: string | undefined): number | undefined {
  const match = /(?:past cursor|session history cut \d+ exceeds) (-?\d+)/.exec(message ?? '')
  return match === null ? undefined : Number(match[1])
}

function lastRecordSeq(records: readonly { readonly event?: { readonly seq?: number } }[]): number | undefined {
  return records.at(-1)?.event?.seq
}

/** 一个历史扫描目标：普通根会话 ID 或显式 `{ id, address }`（如 subagent 需要持久父地址）。 */
export type HistoryTarget = string | { readonly id: string; readonly address: SessionAddress; readonly label?: string }

/** 一个会话的历史读取结果：事件 + 这一页是否被窗口截断（BUG-304 的边界）。 */
export interface SessionEventsRead {
  readonly events: readonly AttentionEventLike[]
  /** true = 该会话在窗口之前还有更早的事件（看不见的挂起审批可能就在那里）。 */
  readonly windowTruncated: boolean
}

/**
 * 读一个会话的历史事件（探游标 → 取一页）。
 * @param page - 注入的 `remote.session.page`。
 * @param target - 目标会话 ID 或 `{ id, address }`。
 * @param signal - 取消。
 * @returns 事件与窗口边界；探不到游标或这一页读失败时 undefined（0 事件空白会话 cursor=-1 视为空历史）。
 */
export async function readSessionEvents(
  page: SessionPageFace,
  target: HistoryTarget,
  signal?: AbortSignal,
): Promise<SessionEventsRead | undefined> {
  const address: SessionAddress = typeof target === 'string'
    ? { kind: 'session', sessionId: target as SessionId }
    : target.address
  let cursor: number | undefined
  const probe = await page({ address, throughSeq: Number.MAX_SAFE_INTEGER, maxMessages: 1 }, signal)
  if (probe.ok) {
    cursor = lastRecordSeq(probe.value.records)
    if (probe.value.records.length === 0 && !probe.value.hasMore) return { events: [], windowTruncated: false }
  } else {
    cursor = cursorFromError(probe.error?.message)
  }
  if (cursor === undefined) return undefined
  // BUG-458：0 事件空白会话的 sourceCursor === -1 是合法空历史，不是读失败。
  if (cursor < 0) return { events: [], windowTruncated: false }
  const full = await page({ address, throughSeq: cursor, maxMessages: HISTORY_PAGE_MESSAGES }, signal)
  if (!full.ok) return undefined
  // 会话事件与 attention 的「兜底」形状相容（type/time/data）；这里只做一次显式转换。
  const records = full.value.records
  return {
    events: records.map(record => record.event as unknown as AttentionEventLike),
    // 窗口是否被截断**只看 vendor 的 hasMore**（BUG-332）：「拿满一页」不等于「还有更早」——
    // 恰好 800 条的完整历史过去会被误报成「只扫了最近 800 条」。没有 hasMore 才退化为「多取一条」判断。
    windowTruncated: full.value.hasMore,
  }
}

/**
 * 跨会话重建的**结果态**：条目 + 这次重建的边界（BUG-304/305）。
 *
 * 为什么不能只返回数组：`[]` 同时意味着「真的没有挂起」和「读不到/窗口外」，
 * 面板于是把「读不到」说成「没有等你的事」。边界必须跟着结果一起回来。
 */
export interface PendingAcrossSessions {
  /** 仍挂起的审批（`jumpTo` = 所在会话）。 */
  readonly items: readonly AttentionItem[]
  /** 各会话「待你处理」（审批+问询）被 `STREAM_ITEM_CAP` 截掉的条数合计（BUG-320/330）。 */
  readonly asksCapped: number
  /** 实际扫到的会话数（候选数 − 读不到的）。 */
  readonly scanned: number
  /** 读失败的会话数；>0 时面板必须说「有 N 个会话的历史读不到」。 */
  readonly failed: number
  /**
   * 是否有会话的窗口被截断（更早事件没看）。
   * `'none'` = 全部读完；`'some'` = 至少一个会话只扫了最近 {@link HISTORY_PAGE_MESSAGES} 条。
   */
  readonly window: 'none' | 'some'
}

/**
 * 跨会话重建仍挂起的审批：每个候选会话取一页历史，配对 `approval/asked` ↔ `approval/decided`。
 * 单条会话读失败不致命（少了那一份历史），但**失败数与窗口边界要带回去**——面板据此说真话。
 * @param page - 注入的 `remote.session.page`。
 * @param sessionIds - 候选会话（调用方已按同工作区/最近活跃筛过并 cap）。
 * @param signal - 取消。
 * @returns 结果态（见 {@link PendingAcrossSessions}）。
 */
export async function readPendingAcrossSessions(
  page: SessionPageFace,
  targets: readonly HistoryTarget[],
  signal?: AbortSignal,
): Promise<PendingAcrossSessions> {
  const results = await Promise.all(targets.map(async (target): Promise<
    | { readonly ok: true; readonly items: readonly AttentionItem[]; readonly capped: number; readonly truncated: boolean }
    | { readonly ok: false }
  > => {
    const sessionId = typeof target === 'string' ? target : target.id
    try {
      const read = await readSessionEvents(page, target, signal)
      if (read === undefined) return { ok: false }
      // 审批 + 问询一起重建（BUG-319）：只重建审批会让「等你的事」在刷新后少一半。
      const targetSession = typeof target !== 'string' && target.address.kind === 'subagent'
        ? {
          parentSessionId: String(target.address.parentSessionId),
          childSessionId: String(target.address.childSessionId),
          mode: target.address.mode,
        }
        : undefined
      const asks = pendingAsks(read.events, sessionId)
      const items = targetSession === undefined
        ? asks.items
        : asks.items.map(item => ({ ...item, targetSession }))
      return { ok: true, items, capped: asks.capped, truncated: read.windowTruncated }
    } catch {
      return { ok: false }
    }
  }))
  const ok = results.filter((
    result,
  ): result is { readonly ok: true; readonly items: readonly AttentionItem[]; readonly capped: number; readonly truncated: boolean } =>
    result.ok)
  return {
    items: ok.flatMap(result => result.items),
    asksCapped: ok.reduce((sum, result) => sum + result.capped, 0),
    scanned: ok.length,
    failed: results.length - ok.length,
    window: ok.some(result => result.truncated) ? 'some' : 'none',
  }
}

/** 候选会话的挑选结果（BUG-318/323）：要么明确「这一轮不扫」，要么给出扫哪些 + 被截掉多少。 */
export type HistoryCandidates =
  | { readonly ok: false; readonly reason: 'workspace-unknown' }
  | ({ readonly ok: true } & Bounded<string>)

/** 候选会话的最小形状（`sessions.list` 的 byId 值）。 */
export interface CandidateSession {
  readonly id: string
  readonly cwd?: string
  readonly origin?: string
  readonly updatedAt?: number
  readonly blank?: boolean
  readonly parentId?: string
  readonly parentSessionId?: string
  readonly projectionValues?: Readonly<Record<string, unknown>>
}

/**
 * 从会话清单里挑「跨会话重建」的候选（**fail-closed**，BUG-323）。
 *
 * 规矩：当前会话的 cwd 还没解析出来时**一个都不扫**——过去这里写的是
 * `currentCwd === undefined || summary.cwd === currentCwd`，把「未知」当成了「都匹配」，
 * 于是别的 workspace 的挂起审批会出现在本工作区的待办里（越界）。
 * 同时把「候选总数 / 被截掉多少」带回去（BUG-318：第 21 个会话静默消失）。
 * @param byId - 会话清单。
 * @param currentSessionId - 面板所在会话。
 * @param cap - 单次最多扫几个候选。
 * @returns 不扫的原因，或候选列表与边界。
 */
export function historyCandidates(
  byId: Readonly<Record<string, CandidateSession | undefined>>,
  currentSessionId: string,
  cap: number,
  excludeIds?: ReadonlySet<string>,
): HistoryCandidates {
  const currentCwd = byId[currentSessionId]?.cwd
  // cwd 未解析（会话刚建/清单还没加载）⇒ 不扫：宁可少扫，不可越界。
  if (currentCwd === undefined || currentCwd === '') return { ok: false, reason: 'workspace-unknown' }
  const sameWorkspace = Object.values(byId)
    .filter((summary): summary is CandidateSession => summary !== undefined
      && summary.id !== currentSessionId
      && !excludeIds?.has(summary.id)
      && summary.blank !== true
      && summary.origin !== 'subagent'
      && (summary.cwd === currentCwd || summary.id.startsWith('duty-')))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
  const bounded = takeBounded(sameWorkspace, cap)
  return {
    ok: true,
    items: bounded.items.map(summary => summary.id),
    total: bounded.total,
    capped: bounded.capped,
    truncated: bounded.truncated,
  }
}

interface SubagentCatalogEntryLike {
  readonly id?: unknown
  readonly mode?: unknown
  readonly external?: unknown
  readonly label?: unknown
}

/** BUG-1146：历史扫描目标的身份键——编入子代理地址全字段（parent/child/mode）与 label，catalog 迟到补字段后键必须变化。 */
export function historyTargetKey(target: HistoryTarget): string {
  if (typeof target === 'string') return JSON.stringify(['session', target])
  return JSON.stringify([
    'target',
    target.id,
    target.address.kind === 'subagent'
      ? ['subagent', target.address.parentSessionId, target.address.childSessionId, target.address.mode]
      : ['session', target.address.sessionId],
    target.label ?? null,
  ])
}

/** 多个目标的稳定身份键（排序后换行连接；与 historyTargetKey 同判据，避免仅因重排触发重扫）。 */
export function historyTargetsKey(targets: readonly HistoryTarget[]): string {
  return targets.map(historyTargetKey).sort().join('\n')
}

export interface PendingHistoryPlan {
  readonly ids: readonly string[]
  readonly targets: readonly HistoryTarget[]
  readonly idsKey: string
  readonly pulseKey: string
  readonly workspaceUnknown: boolean
  readonly candidatesTotal: number
  readonly candidatesCapped: number
  readonly subagentsCapped: number
}

/**
 * 统一的跨会话待办扫描计划构造器（C1）：
 * 供 sharedHistory、HQ 本地回退扫描与 AttentionTab 共用同一空白根剔除、子代理限流与完整身份+pulse 失效键。
 */
export function buildPendingHistoryPlan(options: {
  readonly byId: Readonly<Record<string, CandidateSession | undefined>>
  readonly projectionsBySession?: SubagentProjectionMap | undefined
  readonly baseId: string | undefined
  readonly cap: number
  readonly excludedIds: ReadonlySet<string>
}): PendingHistoryPlan {
  const { byId, projectionsBySession, baseId, cap, excludedIds } = options
  if (baseId === undefined) {
    return {
      ids: [],
      targets: [],
      idsKey: '',
      pulseKey: '',
      workspaceUnknown: false,
      candidatesTotal: 0,
      candidatesCapped: 0,
      subagentsCapped: 0,
    }
  }
  const candidates = historyCandidates(byId, baseId, cap, excludedIds)
  const baseIds = byId[baseId]?.blank === true || excludedIds.has(baseId) ? [] : [baseId]
  const ids = [...new Set([...baseIds, ...(candidates.ok ? candidates.items : [])])]
    .filter(id => !excludedIds.has(id))
  const subTargets = subagentHistoryTargetsBounded(byId, projectionsBySession, ids, excludedIds, cap)
  const targets: HistoryTarget[] = [...ids, ...subTargets.items]
  const pulseKey = targets
    .map((target) => {
      const id = typeof target === 'string' ? target : target.id
      const values = readSessionProjectionValues(
        projectionsBySession === undefined ? { byId } : { byId, projectionsBySession },
        id,
      )
      return `${historyTargetKey(target)}@${String(readCompanyPulse(values)?.revision ?? 0)}`
    })
    .sort()
    .join('\n')
  return {
    ids,
    targets,
    idsKey: historyTargetsKey(targets),
    pulseKey,
    workspaceUnknown: !candidates.ok,
    candidatesTotal: candidates.ok ? candidates.total : 0,
    candidatesCapped: candidates.ok ? candidates.capped : 0,
    subagentsCapped: subTargets.capped,
  }
}

/** 沿 byId / catalog 父链找 cwd 的深度上限（subagentHistoryTargets 同款 6 层；留余量）。 */
const MAX_ATTENTION_CWD_DEPTH = 8

export interface AttentionWorkspaceSnapshot {
  readonly byId: Readonly<Record<string, (CandidateSession & {
    readonly projectionValues?: ProjectionBag
  }) | undefined>>
  readonly projectionsBySession?: SubagentProjectionMap | undefined
}

/** catalog 里声明的 childId → parentId（catalog-only 子会话没有 byId 行，只能靠它找父）。 */
export function buildCatalogParentMap(snapshot: AttentionWorkspaceSnapshot): ReadonlyMap<string, string> {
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
 */
export function attentionItemCwdOf(
  snapshot: AttentionWorkspaceSnapshot,
  item: Pick<AttentionItem, 'jumpTo' | 'targetSession'>,
  catalogParents?: ReadonlyMap<string, string>,
): string | undefined {
  const parents = catalogParents ?? buildCatalogParentMap(snapshot)
  const visited = new Set<string>()
  let current: string | undefined = item.jumpTo
  let firstHop = true
  while (current !== undefined && current !== '' && !visited.has(current) && visited.size < MAX_ATTENTION_CWD_DEPTH) {
    visited.add(current)
    const entry: (CandidateSession & {
      readonly projectionValues?: ProjectionBag
    }) | undefined = snapshot.byId[current]
    if (typeof entry?.cwd === 'string' && entry.cwd !== '') return entry.cwd
    const fromTarget = firstHop ? item.targetSession?.parentSessionId : undefined
    firstHop = false
    current = fromTarget ?? (entry === undefined ? undefined : parentSessionIdOf(entry)) ?? parents.get(current)
  }
  return undefined
}

/** 统一的工作区待办归属判据（fail-closed：未知 cwd 不放行，catalog-only 子代理沿父链继承）。 */
export function isAttentionItemInWorkspace(
  snapshot: AttentionWorkspaceSnapshot,
  item: Pick<AttentionItem, 'kind' | 'jumpTo' | 'targetSession'>,
  workspaceCwd: string | undefined,
  catalogParents?: ReadonlyMap<string, string>,
): boolean {
  if (typeof workspaceCwd !== 'string') return true
  if (item.kind === 'completion' || isDutySessionId(item.jumpTo)) return true
  const itemCwd = attentionItemCwdOf(snapshot, item, catalogParents)
  return typeof itemCwd === 'string' && itemCwd === workspaceCwd
}

export interface SubagentHistoryTarget {
  readonly id: string
  readonly address: Extract<SessionAddress, { readonly kind: 'subagent' }>
  readonly label?: string
}

const MAX_SUBAGENT_DEPTH = 6

export type SubagentHistoryTargetsResult = Bounded<SubagentHistoryTarget>

type SubagentProjectionMap = Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>

/**
 * 从同工作区公司父会话及其子代理后代的 `subagentCatalog` 与 `byId` 经有界防环 BFS 构造 `{ kind: 'subagent' }` 扫描目标
 * （BUG-450/473/624），并按总上限截断、回传 `total`/`capped`（BUG-1249：没有总量上限时大 catalog 树可拉起 N 次 page）。
 */
export function subagentHistoryTargetsBounded(
  byId: Readonly<Record<string, CandidateSession | undefined>>,
  projectionsBySession: SubagentProjectionMap | undefined,
  parentIds: readonly string[],
  excludeIds?: ReadonlySet<string>,
  cap: number = Number.POSITIVE_INFINITY,
): SubagentHistoryTargetsResult {
  const limit = Number.isNaN(cap)
    ? 0
    : cap === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : Math.max(0, Math.floor(cap))
  const out: SubagentHistoryTarget[] = []
  const seen = new Set<string>()
  const visitedParents = new Set<string>()
  const queue: { readonly id: string; readonly depth: number }[] = []
  let total = 0

  for (const parentId of parentIds) {
    if (excludeIds?.has(parentId) || visitedParents.has(parentId)) continue
    visitedParents.add(parentId)
    queue.push({ id: parentId, depth: 0 })
  }

  let head = 0
  while (head < queue.length) {
    const current = queue[head++]
    if (current === undefined) break
    if (current.depth >= MAX_SUBAGENT_DEPTH) continue
    const parentId = current.id
    const enqueueChild = (target: SubagentHistoryTarget): void => {
      seen.add(target.id)
      total += 1
      if (out.length < limit) out.push(target)
      if (!visitedParents.has(target.id)) {
        visitedParents.add(target.id)
        queue.push({ id: target.id, depth: current.depth + 1 })
      }
    }

    const catalogRaw = projectionsBySession?.[parentId]?.values?.subagentCatalog
      ?? byId[parentId]?.projectionValues?.subagentCatalog
    if (Array.isArray(catalogRaw)) {
      for (const rawEntry of catalogRaw) {
        if (rawEntry === null || typeof rawEntry !== 'object') continue
        const entry = rawEntry as SubagentCatalogEntryLike
        const childId = typeof entry.id === 'string' ? entry.id : ''
        if (childId === '' || seen.has(childId) || excludeIds?.has(childId)) continue
        if (entry.external === true || entry.mode === 'external') continue
        const mode = entry.mode === 'continuable' || entry.mode === 'one-shot' ? entry.mode : 'unknown'
        const label = typeof entry.label === 'string' && entry.label.trim() !== '' ? entry.label.trim() : undefined
        enqueueChild({
          id: childId,
          address: {
            kind: 'subagent',
            parentSessionId: parentId as SessionId,
            childSessionId: childId as SessionId,
            mode,
          },
          ...(label === undefined ? {} : { label }),
        })
      }
    }

    for (const summary of Object.values(byId)) {
      if (!summary || summary.origin !== 'subagent' || summary.blank === true) continue
      const summaryParent = parentSessionIdOf(summary)
      if (summaryParent !== parentId) continue
      if (excludeIds?.has(summary.id) || seen.has(summary.id)) continue
      enqueueChild({
        id: summary.id,
        address: {
          kind: 'subagent',
          parentSessionId: parentId as SessionId,
          childSessionId: summary.id as SessionId,
          mode: 'unknown',
        },
      })
    }
  }
  return boundedFromCount(out, total)
}

/** 收集 `subagentCatalog` 中声明的 childId → 可读 label，供待办面板展示无 `byId` 行的子会话名称。 */
export function subagentCatalogLabels(
  byId: Readonly<Record<string, CandidateSession | undefined>>,
  projectionsBySession?: SubagentProjectionMap,
): ReadonlyMap<string, string> {
  const labels = new Map<string, string>()
  const inspectCatalog = (catalogRaw: unknown): void => {
    if (!Array.isArray(catalogRaw)) return
    for (const rawEntry of catalogRaw) {
      if (rawEntry === null || typeof rawEntry !== 'object') continue
      const entry = rawEntry as SubagentCatalogEntryLike
      const id = typeof entry.id === 'string' ? entry.id : ''
      const label = typeof entry.label === 'string' ? entry.label.trim() : ''
      if (id !== '' && label !== '' && !labels.has(id)) labels.set(id, label)
    }
  }
  if (projectionsBySession !== undefined) {
    for (const proj of Object.values(projectionsBySession)) inspectCatalog(proj?.values?.subagentCatalog)
  }
  for (const summary of Object.values(byId)) inspectCatalog(summary?.projectionValues?.subagentCatalog)
  return labels
}

/** 跳转目标：普通会话为裸 SessionId；跨会话子代理须带 `{ parentSessionId, childSessionId, mode }`（BUG-540）。 */
export type AttentionOpenTarget = SessionId | {
  readonly parentSessionId: SessionId
  readonly childSessionId: SessionId
  readonly mode: 'continuable' | 'one-shot' | 'unknown'
}

function catalogModeOf(catalogRaw: unknown, childId: string): 'continuable' | 'one-shot' | 'unknown' {
  if (!Array.isArray(catalogRaw)) return 'unknown'
  for (const rawEntry of catalogRaw) {
    if (rawEntry === null || typeof rawEntry !== 'object') continue
    const entry = rawEntry as SubagentCatalogEntryLike
    if (entry.id !== childId) continue
    return entry.mode === 'continuable' || entry.mode === 'one-shot' ? entry.mode : 'unknown'
  }
  return 'unknown'
}

/** 把待办项解析为 `uiWorkspace.openSession` 可直接打开的会话或子代理结构化地址（BUG-540）。 */
export function resolveAttentionOpenTarget(
  item: Pick<AttentionItem, 'jumpTo' | 'targetSession'>,
  byId: Readonly<Record<string, CandidateSession | undefined>>,
  projectionsBySession?: SubagentProjectionMap,
  fallbackSessionId?: string,
): AttentionOpenTarget {
  if (item.targetSession !== undefined) {
    return {
      parentSessionId: item.targetSession.parentSessionId as SessionId,
      childSessionId: item.targetSession.childSessionId as SessionId,
      mode: item.targetSession.mode ?? 'unknown',
    }
  }
  const targetId = item.jumpTo || fallbackSessionId || ''
  if (targetId === '') return targetId as SessionId
  const direct = byId[targetId]
  const directParent = parentSessionIdOf(direct)
  if (directParent !== undefined && isSubagentEntry(targetId, direct, byId, projectionsBySession)) {
    const parentCatalog = projectionsBySession?.[directParent]?.values?.subagentCatalog
      ?? byId[directParent]?.projectionValues?.subagentCatalog
    return {
      parentSessionId: directParent as SessionId,
      childSessionId: targetId as SessionId,
      mode: catalogModeOf(parentCatalog, targetId),
    }
  }
  for (const [parentId, summary] of Object.entries(byId)) {
    const catalog = projectionsBySession?.[parentId]?.values?.subagentCatalog
      ?? summary?.projectionValues?.subagentCatalog
    if (!Array.isArray(catalog)) continue
    for (const rawEntry of catalog) {
      if (rawEntry === null || typeof rawEntry !== 'object') continue
      const entry = rawEntry as SubagentCatalogEntryLike
      if (entry.id === targetId && entry.external !== true && entry.mode !== 'external') {
        const mode = entry.mode === 'continuable' || entry.mode === 'one-shot' ? entry.mode : 'unknown'
        return {
          parentSessionId: parentId as SessionId,
          childSessionId: targetId as SessionId,
          mode,
        }
      }
    }
  }
  return targetId as SessionId
}
