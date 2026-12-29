/**
 * 「待办」页签体（驾驶舱①切片一）：跨会话注意力聚合面板。
 *
 * - 上段**等你处理**：问询 / 审批挂起项（apply 世界的远端事件观察者登记，本地 2s 轮询快照）
 *   + 升级待处理（follow 流的[NEEDS-CLARIFICATION]消息，切片三甲）；每条带「去处理」跳会话按钮。
 * - 下段**刚完成**：present 完成通知（follow 流）。
 *
 * 显示名解析：问询 / 审批条目只带 sessionId，面板用 `useSessions` 的 `displayTitle` 解析
 * （durable title → 项目名 → 会话 id 的官方降级链），解析不到给 `会话 <短id>`。
 * 流断不致命但不静默（与在场页签同款 fail-loud：错误行内显示）。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { mergeAsksCapped, reconcilePendingAttention } from '../contract/attention-reconcile.ts'
import {
  ASKS_CAP,
  STREAM_ITEM_CAP,
  attentionItemKey,
  attentionSummary,
  attentionTone,
  hasBoundary,
  pendingAsks,
  streamAttentionBounded,
  type AttentionBoundaries,
  type AttentionEventLike,
  type AttentionItem,
  type LivePending,
} from '../../lib/presence/attention.ts'
import { shortSessionId } from '../../lib/shared/text.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { resolveSessionDisplayRole } from '../../lib/delegation/delegation-tree.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { isWorkshopSessionTitle, readStoredWorkshopSessionIds } from '../contract/workshop-sessions.ts'
import { collectNonCompanySessionIds, expandArchivedSessionIds, sessionCwdOf, useArchivedSessionSet } from '../contract/workspace-text.ts'
import { PanelFrame, type PanelFrameProps } from '../contract/PanelFrame.tsx'
import { ATTENTION_KEYS, formatAttentionWhat } from '../contract/attention-format.ts'
import { useSharedHistorySnapshot } from '../contract/shared-history.ts'
import { memberRoleText, roleText } from '../roles.ts'
export { ATTENTION_KEYS, formatAttentionWhat }
import {
  HISTORY_PAGE_MESSAGES,
  buildCatalogParentMap,
  buildPendingHistoryPlan,
  isAttentionItemInWorkspace,
  readPendingAcrossSessions,
  resolveAttentionOpenTarget,
  subagentCatalogLabels,
  type AttentionOpenTarget,
  type PendingAcrossSessions,
  type SessionPageFace,
} from '../contract/attention-history.ts'
import type { FloatRectLike } from '../contract/float-geometry.ts'
import type { CompanyDataInjected } from '../contract/use-company-data.ts'
import { defaultCompanyT, type CompanyT } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'

/** 页签体注入面：follow 流 + 浮出 + 挂起项快照 + 会话跳转 + lead 归并。 */
export interface AttentionTabInjected {
  readonly follow: CompanyDataInjected['follow']
  readonly floatTab: (tabId: TabId, rect?: FloatRectLike) => void
  readonly unfloatTab?: ((paneId: string) => void) | undefined
  /** apply 世界登记处的快照读（远端事件观察者写入）。 */
  readonly getPending: () => readonly LivePending[]
  /** 可选登记处订阅（W4：提供时直接事件推送，零 2s 轮询）。 */
  readonly subscribePending?: ((listener: () => void) => () => void) | undefined
  /** 一键跳会话（`sessions.open`，跨会话子代理支持父子结构化地址，BUG-540）。 */
  readonly openSession: (target: AttentionOpenTarget) => void
  /** 子会话 → lead 归并（follow 与流折条目的归属）。 */
  readonly leadOf: (sessionId: SessionId) => SessionId
  /** 读别的会话的历史事件（跨会话重建的唯一通道；缺席 = 只覆盖本会话）。 */
  readonly pageHistory?: SessionPageFace | undefined
  /** W4：全局 switchableHistory 快照（有覆盖时免 15s 轮询）。 */
  readonly sharedHistory?: import('@deepseek-ai/dsh-client-store').ObservableSnapshot<import('../contract/attention-source.ts').SharedHistorySnapshot> | undefined
}

export type AttentionTabProps = PropsRuntime<'sidebar.right.pane.tab'> & AttentionTabInjected & {
  readonly t: CompanyT
  readonly compact?: boolean | undefined
}

/** 流累计上限（防长会话撑爆内存与折算扫描）。 */
const MAX_EVENTS = 1_000

/** 还没有任何一次跨会话重建结果时的空值（BUG-1186：null 专表「在途」）。 */
const EMPTY_PENDING_HISTORY: PendingAcrossSessions = { items: [], asksCapped: 0, scanned: 0, failed: 0, window: 'none' }

/** 跨会话重建最多扫这么多份兄弟会话（每份一次探游标 + 一页历史）。 */
const HISTORY_SCAN_CAP = 20

/** 跨会话重读周期（别与会话内 2s 的活体轮询同频：那是内存读，这是 N 次远程读）。 */
const HISTORY_REFRESH_MS = 15_000

/** 相对时间（刚刚 / N 分钟前 / 按公司语言 zh-CN 24h 或 en-US 渲染 HH:MM）。 */
function formatWhen(time: number, t: CompanyT): string {
  const delta = Date.now() - time
  if (delta < 60_000) return t('attention.justNow')
  if (delta < 3_600_000) {
    const minutes = Math.floor(delta / 60_000)
    return minutes === 1 ? t('attention.minuteAgo') : t('attention.minutesAgo', { minutes })
  }
  const isEn = t('meta.language') === 'en'
  return new Date(time).toLocaleTimeString(
    isEn ? 'en-US' : 'zh-CN',
    isEn ? { hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit', hour12: false },
  )
}

/** 条目稳定 key（时间 + 类别 + 归属 + 摘要）。 */
const itemKey = (item: AttentionItem): string =>
  // 同一条去重身份（BUG-299）：按摘要做 key 会让两条同摘要审批撞 key。
  attentionItemKey(item)

/**
 * 「待办」页签体。
 * @param props - 槽 props + 注入面。
 * @returns 注意力面板。
 */
const defaultAttentionT = defaultCompanyT

const resolveAttentionT = (t: CompanyT | undefined): CompanyT => t ?? defaultAttentionT

export function AttentionTab(props: AttentionTabProps) {
  const { getPending, subscribePending, follow, pageHistory, sessionId, useWorkspaces, sharedHistory } = props
  const t = resolveAttentionT(props.t)
  const sharedHistorySnap = useSharedHistorySnapshot(sharedHistory)
  const [live, setLive] = useState<readonly LivePending[]>([])
  const [events, setEvents] = useState<readonly AttentionEventLike[]>([])
  const [eventsSeen, setEventsSeen] = useState(0)
  // BUG-899：follow 快照 hasMore=true 时窗口外还有更早事件（可能藏待办）。
  const [snapshotTruncated, setSnapshotTruncated] = useState(false)
  const [streamError, setStreamError] = useState<string | null>(null)
  const byId = props.useSessions(state => state.byId)
  const projectionsBySession = props.useSessions(state => state.projectionsBySession)
  const archivedSet = useArchivedSessionSet(useWorkspaces)
  const leadId = props.leadOf(sessionId)
  const excludedSet = useMemo(() => {
    // BUG-563：归档与培养工坊沿父链展开到子代理；BUG-558：宿主/lead 自身不得被自己的过滤隐身。
    const rootExcluded = new Set<string>(archivedSet)
    for (const id of readStoredWorkshopSessionIds()) rootExcluded.add(id)
    for (const [id, entry] of Object.entries(byId)) {
      if (isWorkshopSessionTitle(entry.title) || isWorkshopSessionTitle(entry.displayTitle)) {
        rootExcluded.add(id)
      }
    }
    const combined = new Set(expandArchivedSessionIds(rootExcluded, byId, projectionsBySession))
    for (const id of collectNonCompanySessionIds(
      byId,
      projectionsBySession,
    )) combined.add(id)
    combined.delete(String(sessionId))
    combined.delete(String(leadId))
    return combined
  }, [byId, projectionsBySession, archivedSet, sessionId, leadId])
  // BUG-563：待办按宿主工作区收口（历史候选本就在同工作区扫描，这里拦跨盘活体条目）。
  const hostCwd = useMemo(() => sessionCwdOf(byId, String(leadId)), [byId, leadId])
  const catalogParents = useMemo(
    () => buildCatalogParentMap({ byId, projectionsBySession }),
    [byId, projectionsBySession],
  )
  const scopedLive = useMemo(
    // UI-25：冷启动尚未解析出宿主 cwd 时 fail-closed，仅留本会话子树与值班会话，不跨盘泄漏。
    () => (typeof hostCwd !== 'string'
      ? live.filter(item =>
        item.sessionId === String(sessionId)
        || item.sessionId === String(leadId)
        || catalogParents.get(item.sessionId) === String(leadId)
        || isDutySessionId(item.sessionId))
      : live.filter(item => isAttentionItemInWorkspace(
        { byId, projectionsBySession },
        { kind: item.kind, jumpTo: item.sessionId },
        hostCwd,
        catalogParents,
      ))),
    [live, byId, projectionsBySession, hostCwd, catalogParents, sessionId, leadId],
  )

  // 挂起项：有 subscribePending 时走事件推送（0 轮询）；缺席（旧测试桩）降级为仅可见态 2s 快照。
  useEffect(() => {
    const read = (): void => { setLive(getPending()) }
    read()
    if (subscribePending !== undefined) return subscribePending(read)
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') read()
    }, 2_000)
    return () => { clearInterval(timer) }
  }, [getPending, subscribePending])

  // follow 流：快照给历史，其后逐条实时；断流显式落错误行（不静默）。
  useEffect(() => {
    const controller = new AbortController()
    setEvents([])
    setEventsSeen(0)
    setSnapshotTruncated(false)
    setStreamError(null)
    void (async () => {
      try {
        for await (const frame of follow(sessionId, controller.signal)) {
          if (controller.signal.aborted) return
          // BUG-1045：history 帧是全量快照替换而非增量追加，重连必须重置 eventsSeen 与 snapshotTruncated，防永久误报截断。
          if (frame.kind === 'history') {
            setSnapshotTruncated(frame.hasMore === true)
            setEventsSeen(frame.events.length)
            setEvents(frame.events.slice(-MAX_EVENTS))
          } else {
            setEventsSeen(seen => seen + 1)
            setEvents(prev => [...prev, frame.event].slice(-MAX_EVENTS))
          }
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setStreamError(cause instanceof Error ? cause.message : String(cause))
        }
      }
    })()
    return () => { controller.abort() }
  }, [follow, sessionId])

  // 跨会话重建（BUG-292）：活体登记只覆盖本页在场期，`session/follow` 对**未打开**的会话零 history 帧，
  // 所以走 `remote.session.page` 读同工作区 root 会话的首页历史，配对 asked/decided 只留「问了没答」。
  // 结果态（BUG-304/305）：`[]` 分不清「没有」与「读不到/窗口外」，所以连边界一起存。
  // 本会话事件窗口（BUG-317）：`events` 只留最近 MAX_EVENTS 条，所以必须另外记住「一共来过多少条」，
  // 否则更早的挂起审批被截掉后面板还会说「没有等你的事」。
  // BUG-1186：null = 该 historyKey 的历史扫描还没回来（在途），不得落「暂无待你拍板」全清空态。
  const [history, setHistory] = useState<PendingAcrossSessions | null>(null)
  const loadSeqRef = useRef(0)
  // 候选挑选走纯函数（fail-closed，BUG-323）；主视图为 subagent 时先归一到 leadId（BUG-535），再纳同工作区子代理（BUG-450/C1）。
  const scanPlan = useMemo(
    () => buildPendingHistoryPlan({
      byId,
      projectionsBySession,
      baseId: String(leadId),
      cap: HISTORY_SCAN_CAP,
      excludedIds: excludedSet,
    }),
    [byId, projectionsBySession, leadId, excludedSet],
  )
  const scanTargets = scanPlan.targets
  const useSharedHistory = sharedHistorySnap.ready
    && typeof hostCwd === 'string' && hostCwd !== ''
    && sharedHistorySnap.cwd === hostCwd
  const hist: PendingAcrossSessions = useMemo(() => (useSharedHistory
    ? {
      items: sharedHistorySnap.items,
      asksCapped: sharedHistorySnap.boundary.asksCapped,
      scanned: Math.max(0, sharedHistorySnap.boundary.candidatesTotal - sharedHistorySnap.boundary.failed),
      failed: sharedHistorySnap.boundary.failed,
      window: sharedHistorySnap.boundary.window,
    }
    : history ?? EMPTY_PENDING_HISTORY), [useSharedHistory, sharedHistorySnap, history])
  const historyLoading = !useSharedHistory && history === null && scanTargets.length > 0 && pageHistory !== undefined
  const subagentLabels = useMemo(
    () => subagentCatalogLabels(byId, projectionsBySession),
    [byId, projectionsBySession],
  )
  const historyKey = scanPlan.pulseKey

  useEffect(() => {
    loadSeqRef.current += 1
    if (useSharedHistory) { setHistory(null); return }
    // BUG-624：切换工作区或扫描键变化立刻清空旧 boundaries，禁止旧盘失败/截断横幅贴到新盘。
    // BUG-1186：清成 null（在途）→ 读回来才落结果，中间不许说「暂无待你拍板」。
    setHistory(null)
    if (scanTargets.length === 0 || pageHistory === undefined) {
      setHistory(EMPTY_PENDING_HISTORY)
      return
    }
    const controller = new AbortController()
    const read = async (): Promise<void> => {
      const reqSeq = ++loadSeqRef.current
      try {
        const rebuilt = await readPendingAcrossSessions(pageHistory, scanTargets, controller.signal)
        if (!controller.signal.aborted && loadSeqRef.current === reqSeq) setHistory(rebuilt)
      } catch (error: unknown) {
        // intentional-fallback: 整体失败（罕见）——落「有 N 个会话读不到」结束在途态，绝不假称没有。
        if (!controller.signal.aborted && loadSeqRef.current === reqSeq) {
          warnUnlessAbort('company:attention-history', error)
          setHistory({ items: [], asksCapped: 0, scanned: 0, failed: scanTargets.length, window: 'none' })
        }
      }
    }
    void read()
    // 别的会话变动主要通过 Host `companySessionPulse.revision` 推进立即触发重读；
    // 兜底慢周期仅在页面可见时触发，隐藏页签零后台轮询（W4）。
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') void read()
    }, HISTORY_REFRESH_MS)
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible' && !controller.signal.aborted) void read()
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      loadSeqRef.current += 1
      controller.abort()
      clearInterval(timer)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scanTargets key encodes id/revision/catalog; avoids refetch loops
  }, [historyKey, pageHistory, useSharedHistory])

  // BUG-1187：两种截断不同源——内存事件窗（MAX_EVENTS）与 follow 打开快照的消息窗（hasMore），
  // 不能拿「1000 条事件」的文案去描述一个 50 消息的快照。
  const eventsTruncated = eventsSeen > MAX_EVENTS
  // 本会话的「待你处理」结果算一次：items 与 capped 都从它来（BUG-327：过去 capped 被丢）。
  // BUG-931（复核 BUG-922 的修法）：生产 follow(sessionId) 经 leadOf 归并到 lead，收到的是 lead 的事件流——
  // ownAsks 的 jumpTo 必须用 leadId（与 :277 的 streamAttention 同归属）；用 sessionId 会把 lead 的挂起审批错标成子代理。
  const ownAsks = useMemo(() => pendingAsks(events, leadId), [events, leadId])
  // UI-19：按真实 Lead 角色解析完成通知的 who，不再硬编码 'CEO'。
  const leadRoleRaw = resolveSessionDisplayRole(String(leadId), { byId, projectionsBySession })
  const leadWho = typeof leadRoleRaw === 'string' && isRoleId(leadRoleRaw) ? roleText(leadRoleRaw, 'short', t) : 'CEO'
  // BUG-1217：stream 条目的每类上限要带 capped 值进边界，不能静默 slice。
  const stream = useMemo(() => streamAttentionBounded(events, leadId, leadWho), [events, leadId, leadWho])
  // **单一**边界对象（BUG-327/328/330）：一处算、一处渲染、一处决定空态。
  const boundaries: AttentionBoundaries = useMemo(() => useSharedHistory ? ({
    eventsTruncated,
    snapshotTruncated,
    loading: false,
    candidates: { total: sharedHistorySnap.boundary.candidatesTotal, capped: sharedHistorySnap.boundary.candidatesCapped },
    asksCapped: mergeAsksCapped(ownAsks.capped, sharedHistorySnap.boundary.asksCapped),
    window: sharedHistorySnap.boundary.window,
    failed: sharedHistorySnap.boundary.failed,
    streamError: streamError !== null,
    streamCapped: stream.capped,
    subagentsCapped: sharedHistorySnap.boundary.subagentsCapped ?? 0,
  }) : ({
    eventsTruncated,
    snapshotTruncated,
    loading: historyLoading,
    candidates: scanPlan.workspaceUnknown ? null : { total: scanPlan.candidatesTotal, capped: scanPlan.candidatesCapped },
    // BUG-1184 盲审：lead 现在同时被 follow 事件与 pageHistory 覆盖 → 同一批截断会被两个源各报一次。
    // 取 max 而非相加（hist 覆盖 lead + 其它候选，覆盖不小于 ownAsks），避免双计。
    asksCapped: mergeAsksCapped(ownAsks.capped, hist.asksCapped),
    window: hist.window,
    failed: hist.failed,
    streamError: streamError !== null,
    streamCapped: stream.capped,
    subagentsCapped: scanPlan.subagentsCapped,
  }), [
    useSharedHistory, sharedHistorySnap, eventsTruncated, snapshotTruncated, historyLoading,
    scanPlan, ownAsks, hist, streamError, stream.capped,
  ])
  const items = useMemo(() => {
    const snapshot = { byId, projectionsBySession }
    return reconcilePendingAttention({
      live: scopedLive,
      historyItems: [...ownAsks.items, ...hist.items, ...stream.items],
      excludedIds: excludedSet,
      accept: item => isAttentionItemInWorkspace(snapshot, item, hostCwd, catalogParents),
    })
  }, [scopedLive, ownAsks, stream.items, hist, excludedSet, hostCwd, byId, projectionsBySession, catalogParents])
  const waiting = items.filter(item => item.kind !== 'completion')
  const completions = items.filter(item => item.kind === 'completion')

  // UI-25：事件推送模式下无 2s 轮询，补低频 60s 可见性时钟让「刚刚」随时间自然推进。
  const [, setClockTick] = useState(0)
  useEffect(() => {
    if (items.length === 0) return
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setClockTick(tick => tick + 1)
      }
    }, 60_000)
    return () => { clearInterval(timer) }
  }, [items.length])

  /** 问询/审批的 who 是 sessionId 占位 → displayTitle / 子代理 label 解析；升级按角色本地化；完成自带 who。 */
  const whoOf = (item: AttentionItem): string => {
    if (item.kind === 'escalation') return memberRoleText(item.who, t)
    if (item.kind === 'completion') return item.who
    const summary = byId[item.jumpTo as SessionId]
    const title = typeof summary?.displayTitle === 'string' ? summary.displayTitle.trim() : ''
    if (title !== '') return title
    const catalogLabel = subagentLabels.get(item.jumpTo)
    if (catalogLabel !== undefined) return catalogLabel
    return t('attention.session', { id: shortSessionId(item.jumpTo) })
  }

  return (
    <PanelFrame
      title={t('attention.title')}
      tone="attention"
      tabProps={props satisfies PanelFrameProps}
      refreshLabel={t('attention.refresh')}
      compact={props.compact === true}
    >
      {streamError !== null && <div className={cx(primitivesCss['wk-error'])}>{t('attention.streamError', { message: streamError })}</div>}
      {/* 边界必须可见（BUG-304/305）：全失败 ≠ 没有；窗口截断 ≠ 完整。 */}
      {/* 边界只从**一个**对象渲染（BUG-327/328/330）：每一维都在，组合起来就不会漏。 */}
      {boundaries.candidates === null && <div className={cx(primitivesCss['wk-meta'])}>{t('attention.historyWorkspaceUnknown')}</div>}
      {boundaries.eventsTruncated && <div className={cx(primitivesCss['wk-meta'])}>{t('attention.eventsWindow', { count: MAX_EVENTS })}</div>}
      {(boundaries.streamCapped ?? 0) > 0 && (
        <div className={cx(primitivesCss['wk-meta'])} data-attention-stream-capped="">
          {t('attention.streamCapped', { count: boundaries.streamCapped ?? 0, limit: STREAM_ITEM_CAP })}
        </div>
      )}
      {(boundaries.subagentsCapped ?? 0) > 0 && (
        <div className={cx(primitivesCss['wk-meta'])} data-attention-subagents-capped="">
          {t('attention.subagentsCapped', { count: boundaries.subagentsCapped ?? 0, limit: HISTORY_SCAN_CAP })}
        </div>
      )}
      {boundaries.snapshotTruncated === true && <div className={cx(primitivesCss['wk-meta'])}>{t('attention.snapshotWindow')}</div>}
      {boundaries.candidates !== null && boundaries.candidates.capped > 0 && (
        <div className={cx(primitivesCss['wk-meta'])}>{t('attention.candidatesCapped', { count: boundaries.candidates.capped })}</div>
      )}
      {boundaries.asksCapped > 0 && (
        <div className={cx(primitivesCss['wk-meta'])}>{t('attention.asksCapped', { count: boundaries.asksCapped, limit: ASKS_CAP })}</div>
      )}
      {boundaries.failed > 0 && (
        <div className={cx(primitivesCss['wk-error'])}>
          {boundaries.failed === 1 ? t('attention.historyFailedOne') : t('attention.historyFailed', { count: boundaries.failed })}
        </div>
      )}
      {boundaries.window === 'some' && <div className={cx(primitivesCss['wk-meta'])}>{t('attention.historyWindow', { count: HISTORY_PAGE_MESSAGES })}</div>}
      <div className={cx(primitivesCss['wk-activity-block'])}>
        <strong>{t('attention.waiting')}</strong>
        {waiting.length === 0
          // 只要**任一**边界存在就不能说「没有等你的事」（BUG-305/317/318/320/323/328）；
          // 但也不留空让用户误以为区域坏了——渲染带边界限定的占位说明（BUG-388）。
          ? (boundaries.loading === true
            ? <div className={cx(primitivesCss['wk-meta'])} data-attention-scanning="">{t('attention.historyScanning')}</div>
            : hasBoundary(boundaries)
              ? <div className={cx(primitivesCss['wk-meta'])} data-attention-empty-bounded="">{t('attention.emptyWaitingBounded')}</div>
              : <div className={cx(primitivesCss['wk-meta'])}>{t('attention.emptyWaiting')}</div>)
          : (
            <ul className={cx(primitivesCss['wk-activity'])} aria-label={t('attention.waitingList')}>
              {waiting.map((item) => {
                const fullWhat = formatAttentionWhat(item, t)
                const summaryWhat = attentionSummary(fullWhat)
                const hoverTitle = item.whatToken?.kind === 'approval' ? fullWhat : (item.detail ?? fullWhat)
                return (
                  <li key={itemKey(item)}>
                    <Tag tone={attentionTone(item.kind)}>{t(ATTENTION_KEYS[item.kind])}</Tag>
                    {' '}<span title={hoverTitle}>{t('attention.itemLine', { who: whoOf(item), what: summaryWhat })}</span>
                    <span className={cx(primitivesCss['wk-meta'])}> · {formatWhen(item.time, t)}</span>{' '}
                    <Button
                      size="sm"
                      variant="ghost"
                      title={t('attention.handleTitle')}
                      onClick={() => {
                        props.openSession(resolveAttentionOpenTarget(
                          item,
                          byId,
                          projectionsBySession,
                          String(sessionId),
                        ))
                      }}
                    >
                      {t('attention.handle')}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
      </div>
      <div className={cx(primitivesCss['wk-activity-block'])}>
        <strong>{t('attention.done')}</strong>
        {completions.length === 0
          ? <div className={cx(primitivesCss['wk-meta'])}>{t('attention.emptyDone')}</div>
          : (
            <ul className={cx(primitivesCss['wk-activity'])} aria-label={t('attention.doneList')}>
              {completions.map(item => (
                <li key={itemKey(item)}>
                  <Tag tone={attentionTone(item.kind)}>{t(ATTENTION_KEYS[item.kind])}</Tag>
                  {' '}{whoOf(item)} · {attentionSummary(formatAttentionWhat(item, t))}
                  <span className={cx(primitivesCss['wk-meta'])}> · {formatWhen(item.time, t)}</span>
                </li>
              ))}
            </ul>
          )}
      </div>
    </PanelFrame>
  )
}
