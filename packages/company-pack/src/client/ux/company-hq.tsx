/**
 * Wave S3 全局「梦之队总部 / Dream Team HQ」（`sidebar.panellist` + `main`）：
 * 1) 集中承接跨会话公司总览、待办审批、台账成品与项目策略；
 * 2) 培养工坊使用 DSH 官方内嵌会话（`SessionProvider` + `renderFactorySlot('conversation.content', { variant: 'embedded' })`），
 *    彻底淘汰手写聊天气泡、`<textarea>` 与全局输入框 CSS 隐藏 hack。
 */
import '../contract/session-source.ts'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createSnapshotStore, type ObservableSnapshot, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {
  InjectFace,
  PropsLocale,
  PropsRenderFactories,
  PropsRenderSlots,
  PropsRuntime,
  SessionProviderComponent,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { UseSidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { CultivationContext } from '../../lib/cultivation/cultivation-context.ts'
import { summarizeCrossWorkspacePending } from '../../lib/company/charter-docs.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { deriveFourBuckets } from '../../lib/company/collaboration-inbox.ts'
import { mergeAttention, type LivePending } from '../../lib/presence/attention.ts'
import type { StartupField } from '../../lib/startup/startup-settings.ts'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import { isValidDeliverableSlug } from '../../lib/accounting/signoff.ts'
import {
  historyCandidates,
  historyTargetsKey,
  readPendingAcrossSessions,
  subagentHistoryTargetsBounded,
  type AttentionOpenTarget,
  type HistoryTarget,
  type SessionPageFace,
} from '../contract/attention-history.ts'
import { EMPTY_SHARED_HISTORY, type SharedHistorySnapshot } from '../contract/attention-source.ts'
import { clearHiddenWorkshopSidebarRows, syncHiddenWorkshopSidebarRows } from '../contract/workshop-sessions.ts'
import {
  adoptLine,
  dutyCorrectLine,
  rejectLine,
  resolveDraftProblem,
  revokeLine,
  verifyLine,
  type CultivationActionsFactory,
} from '../contract/cultivation-actions.ts'
import type { CompanyToastSource } from './company-toast.tsx'
import type { InlineCoachingRequest } from './inline-coaching-overlay.tsx'
import { useViewerSeats, type ViewerSeatsStore } from '../contract/viewer-seats.ts'
import type { CultivationContextSources } from '../contract/cultivation-context-data.ts'
import {
  useCultivationRecordSummaries,
  workspaceLabelOf,
  type CultivationFiles,
  type CultivationFollowEvents,
  type WorkspaceTextRead,
} from '../contract/cultivation-data.ts'
import {
  collectNonCompanySessionIds,
  expandArchivedSessionIds,
  filterLivePendingByWorkspace,
  pickSelfSeatSession,
  readCompanyPulse,
  readSessionProjectionValues,
  resolveRootSessionId,
  useArchivedSessionSet,
  type ProjectionBag,
  type SessionProjectionSnapshotLike,
} from '../contract/workspace-text.ts'
import { roleText } from '../roles.ts'
import { type SaveResult } from '../contract/startup-types.ts'
import type { StartupStore } from '../contract/startup-store.ts'
import type { ComposeIntentStore } from '../contract/compose-intent-store.ts'
import type { DeliverablesFocusStore } from '../contract/deliverables-focus-store.ts'
import type { HqDomainViews } from '../contract/hq-views.ts'
import { SegmentedTabPanels } from '../contract/SegmentedTabPanels.tsx'
import { formatAttentionWhat } from '../contract/attention-format.ts'
import { readPresetFromSnapshot } from '../contract/RoleBadge.tsx'
import { cx } from '../contract/cx.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import s from './company-hq.module.css'
import uxSharedCss from './ux-shared.module.css'
import {
  activeBucketBusyKey,
  beginHistoryScan,
  beginRevokeRule,
  charterForScope,
  clearCompletedBucketAction,
  disableHistoryScan,
  failHistoryScan,
  finishHistoryScan,
  historyDataOf,
  initialHistoryScanState,
  isHistoryScanInFlight,
  isRulesActionBusy,
  pickPrimarySession,
  readKnownCultivationIds,
  resetActionState,
  sessionSummaryList,
  setBucketActionBusy,
  setVerifyBusy,
  STARTER_MOTIONS,
  type CollaborationBucketActionState,
  type HqHistoryScanState,
  type RulesActionState,
} from './hq-state.ts'
import {
  deriveActiveMainRootId,
  deriveActiveRulesSummary,
  deriveFormalSessionEntries,
  deriveHqPendingBounded,
  deriveMainViewCwd,
  derivePrimaryWorkspaceId,
  deriveRoleStatusMap,
} from './hq-selectors.ts'
import { useHqCharterData, useHqCollaborationData } from './hq-loaders.ts'
import {
  HQ_HISTORY_SCAN_CAP,
  HqDay0Banner,
  HqFourBucketsCard,
  HqHeader,
  HqHistoryNotices,
  HqInitiativesCard,
  HqSinglePendingCard,
  HqStarterConflictModal,
  HqStarterGrid,
} from './hq-overview-sections.tsx'
import {
  HqCharterAndPolicyCards,
  HqExecutiveWallSection,
  HqRulesLibraryCard,
} from './hq-governance-sections.tsx'
import { HqCultivationWorkshop } from './hq-workshop.tsx'

export const COMPANY_HQ_PANEL_ID = 'dsh-company-pack/hq' as MainPanelId
export const COMPANY_HQ_CULTIVATION_SLOT = 'company.hq.cultivation.conversation' as const

export type HqSection = 'overview' | 'ledger' | 'strategy' | 'cultivation'
export type HqFocusTarget = 'strategy-panel'

export interface HqFocusIntent {
  readonly target: HqFocusTarget
  readonly nonce: number
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    'company.hq.cultivation.conversation': { kind: 'single'; scope: 'session' }
  }
}

export interface HqSectionStore {
  readonly store: SnapshotStore<HqSection>
  readonly cultivationRole: SnapshotStore<RoleId | null>
  readonly focusTarget: SnapshotStore<HqFocusIntent | null>
  select(section: HqSection): void
  selectCultivationRole(role: RoleId | null): void
  requestFocus(target: HqFocusTarget): void
  clearFocus(): void
}

/** 创建总部当前分区仓与培养查看角色仓。 */
export function createHqSectionStore(): HqSectionStore {
  const store = createSnapshotStore<HqSection>('overview')
  const cultivationRole = createSnapshotStore<RoleId | null>(null)
  const focusTarget = createSnapshotStore<HqFocusIntent | null>(null)
  let focusNonce = 0
  return {
    store,
    cultivationRole,
    focusTarget,
    select(section) { if (store.getSnapshot() !== section) store.set(section) },
    selectCultivationRole(role) { if (cultivationRole.getSnapshot() !== role) cultivationRole.set(role) },
    requestFocus(target) { focusNonce += 1; focusTarget.set({ target, nonce: focusNonce }) },
    clearFocus() { if (focusTarget.getSnapshot() !== null) focusTarget.set(null) },
  }
}

/** 左侧全局导航图标 (`sidebar.panellist`)。 */
export function CompanyHqIcon({ size, active }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" data-company-hq-icon={active ? 'active' : 'idle'}>
      <rect x="2.5" y="3" width="13" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.35" />
      <path d="M5.5 7.5h7M5.5 10.5h4.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <circle cx="12.5" cy="10.5" r="1" fill="currentColor" />
    </svg>
  )
}

/** 固定 Chat 视图供总部培养工坊的 `embedded` 会话槽使用（仿 `ui-subagent`）。 */
export function FixedChatConversationView(props: ConversationViewsProps): ReactNode {
  return <>{props.renderSlot('conversation.session', { view: 'chat' })}</>
}

export type HqCultivationConversationSlotProps =
  PropsRuntime<'company.hq.cultivation.conversation'>
  & PropsRenderFactories

/** 在总部培养工坊内挂载官方 DSH 内嵌会话视图 (`conversation.content` embedded)。 */
export function HqCultivationConversationSlot({ renderFactorySlot }: HqCultivationConversationSlotProps): ReactNode {
  // BUG-393：内嵌培养工坊永远以 `active` + `hero:false` 渲染，不复用顶层「选择工作区」Hero 阻断与动议模板行。
  // DSH 0.3.0：embedded 形态也要求 onWorkspaceSelected；本 occurrence 恒为 active（无 Hero），回调不会被调用。
  return renderFactorySlot('conversation.content', {
    variant: 'embedded',
    phase: 'active',
    hero: false,
    onWorkspaceSelected: async () => {},
  }, { slots: { views: FixedChatConversationView } })
}

export interface CompanyHqInjected {
  readonly hooks: {
    readonly hqSection: ObservableSnapshot<HqSection>
    readonly attentionItems: ObservableSnapshot<readonly LivePending[]>
    readonly cultivationRole: ObservableSnapshot<RoleId | null>
    readonly hqFocus: ObservableSnapshot<HqFocusIntent | null>
  }
  readonly selectSection: (next: HqSection) => void
  readonly selectCultivationRole?: ((role: RoleId | null) => void) | undefined
  readonly clearHqFocus?: (() => void) | undefined
  readonly returnToChat: () => void
  readonly openSession: (target: AttentionOpenTarget) => void
  readonly startRoleSession?: ((roleId: RoleId, workspaceId?: string) => void) | undefined
  readonly openRoleProfile?: ((roleId: RoleId, sessionId?: SessionId) => void) | undefined
  readonly startStarterMotion?: ((
    roleId: RoleId,
    prompt: string,
    options?: { readonly force?: boolean; readonly workspaceId?: string },
  ) => 'started' | 'draft-blocked' | 'no-workspace') | undefined
  readonly openMotion?: ((sessionId: SessionId, slug: string) => void) | undefined
  readonly sessions: ISessions
  readonly cultivationFiles: CultivationFiles
  readonly cultivationActions: CultivationActionsFactory
  readonly followEvents: CultivationFollowEvents
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readCatalog: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readCompanyDoc?: ((sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly readPolicyLines?: ((sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly readWorkspaceFile?: ((
    sessionId: SessionId,
    path: string,
    limit: number,
    signal: AbortSignal,
  ) => Promise<WorkspaceTextRead>) | undefined
  readonly workspaceFileExists?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<boolean>) | undefined
  readonly contextSources: (sessionId: SessionId) => CultivationContextSources
  readonly openContext: (
    sessionId: SessionId,
    context: CultivationContext,
  ) => Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: string }>
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openWorkspaceFile?: ((sessionId: SessionId, path: string) => void) | undefined
  readonly openInlineCoaching?: ((request: InlineCoachingRequest) => void) | undefined
  readonly toastSource?: CompanyToastSource | undefined
  readonly pageHistory?: SessionPageFace | undefined
  readonly sharedHistory?: ObservableSnapshot<SharedHistorySnapshot> | undefined
  readonly startupStore: StartupStore
  readonly loadStartup: (sessionId: SessionId, signal: AbortSignal) => Promise<void>
  readonly saveStartup: (sessionId: SessionId, field: StartupField, value: string | null) => Promise<SaveResult>
  readonly resetStartup: (sessionId: SessionId) => Promise<SaveResult>
  readonly composeIntentStore?: ComposeIntentStore | undefined
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
  readonly viewerSeatsStore?: ViewerSeatsStore | undefined
  readonly views: HqDomainViews
}

export type CompanyHqPageProps =
  PropsRuntime<'main'>
  & PropsRenderSlots<'company.hq.cultivation.conversation'>
  & { readonly SessionProvider: SessionProviderComponent }
  & PropsLocale<'company'>
  & InjectFace<CompanyHqInjected>

const hqTabInfo: UseSidebarRightTabInfo = () => ({
  tab: { id: 'company-hq-tab', contentId: COMPANY_HQ_PANEL_ID },
}) as unknown as ReturnType<UseSidebarRightTabInfo>

const EMPTY_WORKSPACE_ITEMS: readonly { readonly workspaceId?: unknown; readonly sessionIds?: readonly unknown[] | undefined }[] = []

function useWorkspaceItems(hook: unknown) {
  if (typeof hook !== 'function') return EMPTY_WORKSPACE_ITEMS
  const select = hook as (sel: (state: { readonly items?: typeof EMPTY_WORKSPACE_ITEMS }) => unknown) => unknown
  const items = select(state => state.items ?? EMPTY_WORKSPACE_ITEMS)
  return Array.isArray(items) ? items as typeof EMPTY_WORKSPACE_ITEMS : EMPTY_WORKSPACE_ITEMS
}

function resolveOptionalHook<H>(hook: H | undefined, fallback: H): H {
  return hook ?? fallback
}

function scrollSectionIntoView(el: { scrollIntoView?: (arg?: ScrollIntoViewOptions) => void } | null): void {
  el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

function noopRoleHook<S>(sel: (value: RoleId | null) => S): S { return sel(null) }
function noopFocusHook<S>(sel: (value: HqFocusIntent | null) => S): S { return sel(null) }

/** 梦之队全局总部主面板（`main` keyed 槽；W3 960px 居中旗舰布局）。 */
export function CompanyHqPage(props: CompanyHqPageProps): ReactNode {
  const {
    t, useHqSection, useWorkspaces, useAttentionItems, selectSection, selectCultivationRole, clearHqFocus,
    returnToChat, openSession, startRoleSession, openRoleProfile, startStarterMotion, openMotion,
    useSessions, sessions, cultivationFiles, cultivationActions, followEvents,
    readLedger, readCatalog, readCompanyDoc, readPolicyLines, readWorkspaceFile, workspaceFileExists,
    contextSources, openContext, openFinal, openWorkspaceFile, openInlineCoaching, toastSource,
    pageHistory, sharedHistory, startupStore, loadStartup, saveStartup, resetStartup,
    composeIntentStore, deliverablesFocusStore, viewerSeatsStore, renderSlot, SessionProvider,
    views: { CultivationBoard, DeliverablesTab, LedgerTab, StrategyPanel },
  } = props

  const useCultivationRole = resolveOptionalHook(props.useCultivationRole, noopRoleHook)
  const useHqFocus = resolveOptionalHook(props.useHqFocus, noopFocusHook)
  const section = useHqSection(value => value)
  const requestedCultivationRole = useCultivationRole(value => value)
  const hqFocus = useHqFocus(value => value)
  const strategySectionRef = useRef<HTMLElement | null>(null)
  const viewerSeats = useViewerSeats(viewerSeatsStore)
  const livePendingItems = useAttentionItems(value => value)
  const archivedSet = useArchivedSessionSet(useWorkspaces)
  const workspaceItems = useWorkspaceItems(useWorkspaces)
  const byId = useSessions(state => state.byId)
  const projectionsBySession = useSessions(state => state.projectionsBySession)
  const expandedArchivedSet = useMemo(
    () => expandArchivedSessionIds(archivedSet, byId, projectionsBySession),
    [archivedSet, byId, projectionsBySession],
  )
  const [createdCount, setCreatedCount] = useState(0)
  const [starterConflict, setStarterConflict] = useState<{
    readonly roleId: RoleId
    readonly prompt: string
    readonly workspaceId?: string
  } | null>(null)
  const createdCultivationIdsRef = useRef<Set<string>>(new Set())
  const pinnedSessionIdRef = useRef<SessionId | undefined>(undefined)
  const rawKnownCultivationIds = readKnownCultivationIds(createdCultivationIdsRef.current, byId)
  const knownCultivationIdsKey = [...rawKnownCultivationIds].sort().join('\n')
  const knownCultivationIds = useMemo(
    () => new Set(knownCultivationIdsKey === '' ? [] : knownCultivationIdsKey.split('\n')),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- createdCount triggers re-sync when a new workshop session ID is created
    [knownCultivationIdsKey, createdCount],
  )
  useEffect(() => {
    syncHiddenWorkshopSidebarRows(knownCultivationIds, 'hq')
    return () => { clearHiddenWorkshopSidebarRows('hq') }
  }, [knownCultivationIds])

  const rawSummaryList = useMemo(
    () => sessionSummaryList({ byId, projectionsBySession }, expandedArchivedSet),
    [byId, projectionsBySession, expandedArchivedSet],
  )
  const byIdValues = Object.values(byId) as ReadonlyArray<(typeof byId)[SessionId] | undefined>
  const activeMainRootId = useMemo(
    () => deriveActiveMainRootId(byId, byIdValues, projectionsBySession, knownCultivationIds),
    [byId, byIdValues, projectionsBySession, knownCultivationIds],
  )
  const primarySession = pickPrimarySession(rawSummaryList, knownCultivationIds, pinnedSessionIdRef.current, activeMainRootId)
  if (primarySession !== undefined && !knownCultivationIds.has(primarySession.id) && !isDutySessionId(String(primarySession.id))) {
    pinnedSessionIdRef.current = primarySession.id
  }
  const primaryId = primarySession?.id
  const primaryCwd = primarySession?.cwd

  useEffect(() => {
    if (hqFocus?.target !== 'strategy-panel') return
    if (section !== 'strategy') { clearHqFocus?.(); return }
    const target = strategySectionRef.current
    if (target === null) return
    scrollSectionIntoView(target)
    clearHqFocus?.()
  }, [section, hqFocus?.nonce, hqFocus?.target, primarySession?.id, clearHqFocus])

  const primaryWorkspaceId = useMemo(() => derivePrimaryWorkspaceId(primarySession, workspaceItems), [workspaceItems, primarySession])
  const mainViewCwd = useMemo(() => deriveMainViewCwd(byId, byIdValues), [byId, byIdValues])
  const scopedLivePendingItems = useMemo(
    () => filterLivePendingByWorkspace(livePendingItems, byId, primaryCwd ?? mainViewCwd),
    [livePendingItems, byId, primaryCwd, mainViewCwd],
  )
  const sessionList = useMemo(
    () => rawSummaryList.filter(item => (
      !knownCultivationIds.has(item.id)
      && (primaryCwd === undefined || item.cwd === undefined || item.cwd === primaryCwd)
    )),
    [rawSummaryList, knownCultivationIds, primaryCwd],
  )
  const roleStatusMap = useMemo(
    () => deriveRoleStatusMap(byId, byIdValues, projectionsBySession, expandedArchivedSet, knownCultivationIds, primaryCwd),
    [byId, byIdValues, expandedArchivedSet, knownCultivationIds, primaryCwd, projectionsBySession],
  )

  const charterScopeKey = `${String(primaryId ?? '')}::${primaryCwd ?? ''}`
  const [interfaceRefreshTick, setInterfaceRefreshTick] = useState(0)
  const {
    interfaceCards,
    truncatedInterfaces,
    cappedInterfaceTitles,
    collaborationInbox,
    collaborationPulse,
    pulseTruncated,
    inboxProblem,
  } = useHqCollaborationData({
    mode: viewerSeats.mode,
    primaryId,
    charterScopeKey,
    section,
    refreshTick: interfaceRefreshTick,
    setRefreshTick: setInterfaceRefreshTick,
    readWorkspaceFile,
    workspaceFileExists,
  })
  const charterState = useHqCharterData({ primaryId, charterScopeKey, section, readCompanyDoc, readPolicyLines })
  const charterView = charterForScope(charterState, charterScopeKey)

  const [historyScanState, setHistoryScanState] = useState<HqHistoryScanState>(() => initialHistoryScanState(pageHistory !== undefined))
  const subscribeSharedHistory = useCallback(
    (listener: () => void) => (sharedHistory === undefined ? () => {} : sharedHistory.subscribe(listener)),
    [sharedHistory],
  )
  const getSharedHistory = useCallback(() => sharedHistory?.getSnapshot() ?? EMPTY_SHARED_HISTORY, [sharedHistory])
  const sharedHistorySnap = useSyncExternalStore(subscribeSharedHistory, getSharedHistory, getSharedHistory)
  const isSharedHistoryCovering = (snap: SharedHistorySnapshot | undefined): boolean => (
    snap?.ready === true && typeof primaryCwd === 'string' && primaryCwd !== '' && snap.cwd === primaryCwd && knownCultivationIds.size === 0
  )
  const useSharedHistory = isSharedHistoryCovering(sharedHistorySnap)
  const selfSessionId = useMemo(() => {
    const self = viewerSeats.self
    if (self === undefined) return undefined
    const matches = rawSummaryList.filter((row) => {
      if (resolveRootSessionId(byId, row.id, projectionsBySession) !== String(row.id)) return false
      return (projectionsBySession[row.id]?.values.agentPreset ?? row.projectionValues?.agentPreset) === self
    })
    return pickSelfSeatSession(matches, primaryCwd)?.id
  }, [byId, primaryCwd, projectionsBySession, rawSummaryList, viewerSeats.self])

  const hqRulesData = useCultivationRecordSummaries(cultivationFiles, (primaryId ?? 'hq-none') as SessionId, {
    enabled: primaryId !== undefined && (section === 'strategy' || section === 'cultivation'),
  })
  const rulesSummary = useMemo(() => deriveActiveRulesSummary(hqRulesData.records ?? undefined), [hqRulesData.records])

  const [rulesFilterRole, setRulesFilterRole] = useState<RoleId | 'all'>('all')
  const [rulesAction, setRulesAction] = useState<RulesActionState>({ kind: 'idle' })
  const [rulesFeedback, setRulesFeedback] = useState<string | null>(null)
  const [bucketAction, setBucketAction] = useState<CollaborationBucketActionState>({ kind: 'idle' })
  const [bucketFeedback, setBucketFeedback] = useState<string | null>(null)
  const mountedRef = useRef(true)
  const rulesBusyRef = useRef(false)
  const bucketBusyRef = useRef(false)
  const activeScopeRef = useRef(charterScopeKey)
  activeScopeRef.current = charterScopeKey
  const rulesBusy = isRulesActionBusy(rulesAction)
  const bucketBusyKey = activeBucketBusyKey(bucketAction)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  useEffect(() => {
    rulesBusyRef.current = false
    bucketBusyRef.current = false
    setBucketAction(resetActionState())
    setBucketFeedback(null)
    setRulesFeedback(null)
    setRulesAction(resetActionState())
    setRulesFilterRole('all')
  }, [charterScopeKey])

  const triggerInlineEnact = useCallback((defaultRole?: RoleId) => {
    const targetSessionId = viewerSeats.mode === 'multi-node' ? selfSessionId : primaryId
    if (targetSessionId === undefined) {
      if (viewerSeats.mode === 'multi-node') setBucketFeedback(t('toast.cultivationNeedSession'))
      return
    }
    const targetRole = defaultRole ?? viewerSeats.primarySeat
    if (openInlineCoaching !== undefined) {
      openInlineCoaching({ sessionId: targetSessionId, defaultRole: targetRole })
      return
    }
    selectCultivationRole?.(targetRole)
    selectSection('cultivation')
  }, [openInlineCoaching, primaryId, selectCultivationRole, selectSection, selfSessionId, t, viewerSeats.mode, viewerSeats.primarySeat])

  const handleRevokeRule = useCallback(async (roleId: string, slug: string): Promise<void> => {
    if (primaryId == null || rulesBusyRef.current || rulesBusy) return
    const draft = revokeLine(slug, roleId, t('meta.language') === 'en' ? 'en' : 'zh')
    if (!draft.ok) { setRulesFeedback(resolveDraftProblem(draft.problem, t('meta.language') === 'en' ? 'en' : 'zh')); return }
    const capturedScope = charterScopeKey
    rulesBusyRef.current = true
    setRulesAction(beginRevokeRule(`${roleId}:${slug}`))
    setRulesFeedback(null)
    try {
      const outcome = await cultivationActions(primaryId).run(draft.line)
      if (!mountedRef.current || activeScopeRef.current !== capturedScope) return
      rulesBusyRef.current = false
      setRulesAction(resetActionState())
      if (outcome.ok) {
        if (typeof window === 'undefined') hqRulesData.refresh()
        toastSource?.notify(t('coaching.undoneToast'), 'success')
      } else setRulesFeedback(outcome.text)
    } catch (error) {
      if (!mountedRef.current || activeScopeRef.current !== capturedScope) return
      rulesBusyRef.current = false
      setRulesAction(resetActionState())
      setRulesFeedback(error instanceof Error ? error.message : String(error))
    }
  }, [charterScopeKey, cultivationActions, hqRulesData, primaryId, rulesBusy, t, toastSource])

  const handleVerifyRule = useCallback(async (recordId: string, roleId: string, evidence: string): Promise<void> => {
    if (primaryId == null || rulesBusyRef.current || rulesBusy) return
    const trimmed = evidence.trim()
    if (trimmed === '') { setRulesFeedback(t('hq.rules.verifyEvidenceRequired')); return }
    const draft = verifyLine(recordId, 'pass', trimmed, roleId, t('meta.language') === 'en' ? 'en' : 'zh')
    if (!draft.ok) { setRulesFeedback(resolveDraftProblem(draft.problem, t('meta.language') === 'en' ? 'en' : 'zh')); return }
    const capturedScope = charterScopeKey
    rulesBusyRef.current = true
    setRulesAction(cur => setVerifyBusy(cur, true))
    setRulesFeedback(null)
    try {
      const outcome = await cultivationActions(primaryId).run(draft.line)
      if (!mountedRef.current || activeScopeRef.current !== capturedScope) return
      rulesBusyRef.current = false
      if (outcome.ok) {
        setRulesAction(resetActionState())
        if (typeof window === 'undefined') hqRulesData.refresh()
        toastSource?.notify(outcome.text, 'success')
      } else {
        setRulesAction(cur => setVerifyBusy(cur, false))
        setRulesFeedback(outcome.text)
      }
    } catch (error) {
      if (!mountedRef.current || activeScopeRef.current !== capturedScope) return
      rulesBusyRef.current = false
      setRulesAction(cur => setVerifyBusy(cur, false))
      setRulesFeedback(error instanceof Error ? error.message : String(error))
    }
  }, [charterScopeKey, cultivationActions, hqRulesData, primaryId, rulesBusy, t, toastSource])

  const prevPrimaryIdRef = useRef<SessionId | undefined>(primaryId)
  useEffect(() => {
    if (prevPrimaryIdRef.current !== undefined && prevPrimaryIdRef.current !== primaryId) selectCultivationRole?.(null)
    prevPrimaryIdRef.current = primaryId
  }, [primaryId, selectCultivationRole])

  const projectionsOpt = projectionsBySession as Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>> | undefined
  const primaryLiveProjection = primaryId === undefined ? undefined : projectionsOpt?.[primaryId]?.values
  const primarySummaryProjection = primarySession?.projectionValues
  const usePrimaryProjection = useCallback(
    <V = unknown, S = V>(key: string, selector?: (value: V) => S): V | S => {
      const raw = (primaryLiveProjection?.[key] ?? primarySummaryProjection?.[key]) as V
      return selector === undefined ? raw : selector(raw)
    },
    [primaryLiveProjection, primarySummaryProjection],
  )
  const excludedSessionIds = useMemo(() => {
    const ids = new Set<string>([...expandedArchivedSet, ...knownCultivationIds])
    for (const id of collectNonCompanySessionIds(byId, projectionsBySession)) ids.add(id)
    return ids
  }, [byId, projectionsBySession, expandedArchivedSet, knownCultivationIds])

  const historyScan = useMemo(() => {
    if (primaryId === undefined) {
      return { targets: [] as readonly HistoryTarget[], idsKey: '', pulseKey: '', total: 0, capped: 0, subagentsCapped: 0, workspaceUnknown: false }
    }
    const candidates = historyCandidates(byId, primaryId, HQ_HISTORY_SCAN_CAP, excludedSessionIds)
    const ids = [...new Set(candidates.ok ? [primaryId, ...candidates.items] : [primaryId])].filter(id => !excludedSessionIds.has(id))
    const subTargets = subagentHistoryTargetsBounded(byId, projectionsBySession, ids, excludedSessionIds, HQ_HISTORY_SCAN_CAP)
    const targets: HistoryTarget[] = [...ids, ...subTargets.items]
    const pulseSig = targets.map((target) => {
      const id = typeof target === 'string' ? target : target.id
      const pulse = readCompanyPulse(
        readSessionProjectionValues({ byId, projectionsBySession: projectionsOpt } as SessionProjectionSnapshotLike, id),
      )
      return `${id}:${String(pulse?.revision ?? 0)}`
    }).sort().join('\n')
    return {
      targets,
      idsKey: historyTargetsKey(targets),
      pulseKey: pulseSig,
      total: candidates.ok ? candidates.total : 0,
      capped: candidates.ok ? candidates.capped : 0,
      subagentsCapped: subTargets.capped,
      workspaceUnknown: !candidates.ok,
    }
  }, [byId, primaryId, projectionsBySession, projectionsOpt, excludedSessionIds])

  useEffect(() => {
    if (useSharedHistory || isSharedHistoryCovering(sharedHistory?.getSnapshot())) {
      setHistoryScanState(prev => (prev.kind === 'disabled' ? prev : disableHistoryScan()))
      return
    }
    const targets = historyScan.targets
    if (targets.length === 0 || pageHistory === undefined) { setHistoryScanState(disableHistoryScan()); return }
    setHistoryScanState(prev => beginHistoryScan(prev, historyScan.idsKey))
    const controller = new AbortController()
    void readPendingAcrossSessions(pageHistory, targets, controller.signal)
      .then((rebuilt) => { if (!controller.signal.aborted) setHistoryScanState(finishHistoryScan(historyScan.idsKey, rebuilt)) })
      .catch((error: unknown) => {
        warnUnlessAbort('company:hq history-scan', error)
        if (!controller.signal.aborted) setHistoryScanState(failHistoryScan(historyScan.idsKey, targets.length))
      })
    return () => { controller.abort() }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- targets identity is encoded in historyScan.idsKey
  }, [historyScan.idsKey, historyScan.pulseKey, pageHistory, useSharedHistory, sharedHistory, primaryCwd, knownCultivationIds.size])

  const historyData = historyDataOf(historyScanState)
  const effectiveHistoryItems = useSharedHistory ? sharedHistorySnap.items : historyData.items
  const effectiveHistoryBoundary = useSharedHistory
    ? sharedHistorySnap.boundary
    : {
      candidatesCapped: historyScan.capped,
      candidatesTotal: historyScan.total,
      asksCapped: historyData.asksCapped,
      failed: historyData.failed,
      window: historyData.window,
      subagentsCapped: historyScan.subagentsCapped,
    }
  const effectiveHistoryLoading = isHistoryScanInFlight(
    historyScanState,
    useSharedHistory,
    historyScan.targets.length > 0 && pageHistory !== undefined,
  )
  const historyWorkspaceUnknown = !useSharedHistory && historyScan.workspaceUnknown
  const pendingItems = useMemo(
    () => mergeAttention(scopedLivePendingItems, effectiveHistoryItems).filter(item => item.kind !== 'completion' && !excludedSessionIds.has(item.jumpTo)),
    [scopedLivePendingItems, effectiveHistoryItems, excludedSessionIds],
  )
  const fourBuckets = useMemo(() => deriveFourBuckets({
    mode: viewerSeats.mode,
    self: viewerSeats.self,
    pendingAttention: pendingItems.map(item => ({
      kind: item.kind,
      jumpTo: item.jumpTo,
      detail: formatAttentionWhat(item, t),
      ...(item.id === undefined ? {} : { id: item.id }),
      ...(item.callId === undefined ? {} : { callId: item.callId }),
      ...(item.eventKey === undefined ? {} : { eventKey: item.eventKey }),
      ...(item.targetSession === undefined ? {} : { targetSession: item.targetSession }),
    })),
    inbox: collaborationInbox,
  }), [collaborationInbox, pendingItems, t, viewerSeats.mode, viewerSeats.self])

  const runBucketAction = useCallback(async (
    key: string,
    command: string,
    explicitTargetSessionId?: SessionId,
  ): Promise<Awaited<ReturnType<ReturnType<typeof cultivationActions>['run']>> | undefined> => {
    const targetSessionId = explicitTargetSessionId ?? (viewerSeats.mode === 'multi-node' ? selfSessionId : primaryId)
    if (targetSessionId === undefined) {
      if (viewerSeats.mode === 'multi-node') setBucketFeedback(t('toast.cultivationNeedSession'))
      return undefined
    }
    if (bucketBusyRef.current || bucketBusyKey !== null) return undefined
    const capturedScope = charterScopeKey
    bucketBusyRef.current = true
    setBucketAction(cur => setBucketActionBusy(cur, key, true))
    setBucketFeedback(null)
    try {
      const outcome = await cultivationActions(targetSessionId).run(command)
      return !mountedRef.current || activeScopeRef.current !== capturedScope ? undefined : outcome
    } catch (error) {
      if (mountedRef.current && activeScopeRef.current === capturedScope) {
        setBucketFeedback(error instanceof Error ? error.message : String(error))
      }
      return undefined
    } finally {
      if (mountedRef.current && activeScopeRef.current === capturedScope) {
        bucketBusyRef.current = false
        setBucketAction(cur => setBucketActionBusy(cur, key, false))
      }
    }
  }, [bucketBusyKey, charterScopeKey, cultivationActions, primaryId, selfSessionId, t, viewerSeats.mode])

  const handleDutyCorrect = useCallback(async (consultId: string): Promise<void> => {
    if (!primaryId || bucketBusyRef.current || bucketBusyKey !== null) return
    const text = bucketAction.kind === 'correcting' ? bucketAction.draft.trim() : ''
    if (text === '') return
    const draft = dutyCorrectLine(consultId, text, t('meta.language') === 'en' ? 'en' : 'zh')
    if (!draft.ok) { setBucketFeedback(resolveDraftProblem(draft.problem, t('meta.language') === 'en' ? 'en' : 'zh')); return }
    const outcome = await runBucketAction(`correct:${consultId}`, draft.line)
    if (outcome === undefined) return
    if (!outcome.ok) { setBucketFeedback(outcome.text); return }
    setBucketAction(cur => clearCompletedBucketAction(cur, { kind: 'correcting', consultId }))
    setBucketFeedback(t('hq.fourBuckets.correctSent'))
    setInterfaceRefreshTick(v => v + 1)
  }, [bucketAction, bucketBusyKey, primaryId, runBucketAction, t])

  const handleSuggestionAdopt = useCallback(async (recordId: string): Promise<void> => {
    const targetSessionId = viewerSeats.mode === 'multi-node' ? selfSessionId : primaryId
    if (targetSessionId === undefined) { setBucketFeedback(t('toast.cultivationNeedSession')); return }
    const draft = adoptLine(recordId, t('meta.language') === 'en' ? 'en' : 'zh')
    if (!draft.ok) { setBucketFeedback(resolveDraftProblem(draft.problem, t('meta.language') === 'en' ? 'en' : 'zh')); return }
    const outcome = await runBucketAction(`adopt:${recordId}`, draft.line, targetSessionId)
    if (outcome === undefined) return
    setBucketFeedback(outcome.text)
    if (outcome.ok) setInterfaceRefreshTick(v => v + 1)
  }, [primaryId, runBucketAction, selfSessionId, t, viewerSeats.mode])

  const handleSuggestionReject = useCallback(async (recordId: string): Promise<void> => {
    if (bucketBusyRef.current || bucketBusyKey !== null) return
    const targetSessionId = viewerSeats.mode === 'multi-node' ? selfSessionId : primaryId
    if (targetSessionId === undefined) { setBucketFeedback(t('toast.cultivationNeedSession')); return }
    const draft = rejectLine(recordId, bucketAction.kind === 'rejecting' ? bucketAction.draft : '', t('meta.language') === 'en' ? 'en' : 'zh')
    if (!draft.ok) { setBucketFeedback(draft.problem.message); return }
    const outcome = await runBucketAction(`reject:${recordId}`, draft.line, targetSessionId)
    if (outcome === undefined) return
    if (!outcome.ok) { setBucketFeedback(outcome.text); return }
    setBucketAction(cur => clearCompletedBucketAction(cur, { kind: 'rejecting', suggestionId: recordId }))
    setInterfaceRefreshTick(v => v + 1)
  }, [bucketAction, bucketBusyKey, primaryId, runBucketAction, selfSessionId, t, viewerSeats.mode])

  const handleRequestSignoff = useCallback(async (roleId: RoleId): Promise<void> => {
    if (!primaryId || bucketBusyRef.current || bucketBusyKey !== null || bucketAction.kind !== 'requesting-signoff') return
    const line = bucketAction.line.trim()
    const summary = bucketAction.summary.trim()
    if (line === '' || summary === '') return
    if (line.includes('::') || line.includes('--slug=') || /[\r\n\u0000]/.test(line) || /[\r\n\u0000]/.test(summary)) {
      setBucketFeedback(t('hq.requestSignoff.invalidLine')); return
    }
    const slug = bucketAction.slug.trim()
    if (slug !== '' && !isValidDeliverableSlug(slug)) { setBucketFeedback(t('hq.requestSignoff.invalidSlug')); return }
    const outcome = await runBucketAction(`signoff:${roleId}`, `/deliverables request-signoff ${roleId} ${line}${slug === '' ? '' : ` --slug=${slug}`} :: ${summary}`)
    if (outcome === undefined) return
    setBucketFeedback(outcome.text)
    if (outcome.ok) setBucketAction(cur => clearCompletedBucketAction(cur, { kind: 'requesting-signoff', role: roleId }))
  }, [bucketAction, bucketBusyKey, primaryId, runBucketAction, t])

  const handleTogglePulse = useCallback(async (enabled: boolean): Promise<void> => {
    const outcome = await runBucketAction('pulse-toggle', `/company-settings pulse ${enabled ? 'on' : 'off'}`)
    if (outcome === undefined) return
    setBucketFeedback(outcome.text)
    if (outcome.ok) setInterfaceRefreshTick(v => v + 1)
  }, [runBucketAction])

  const crossWsPending = useMemo(
    () => summarizeCrossWorkspacePending(livePendingItems, byId, primaryCwd ?? mainViewCwd, excludedSessionIds),
    [livePendingItems, byId, primaryCwd, mainViewCwd, excludedSessionIds],
  )
  const hqPendingBounded = deriveHqPendingBounded(effectiveHistoryBoundary, effectiveHistoryLoading, historyWorkspaceUnknown)
  const triggerCeoStarter = useCallback((prompt: string): void => {
    const scopeOpts = primaryWorkspaceId === undefined ? undefined : { workspaceId: primaryWorkspaceId }
    if (startStarterMotion?.(viewerSeats.primarySeat, prompt, scopeOpts) === 'draft-blocked') {
      setStarterConflict({ roleId: viewerSeats.primarySeat, prompt, ...scopeOpts })
    }
  }, [primaryWorkspaceId, startStarterMotion, viewerSeats.primarySeat])
  const onCultivationSessionCreated = useCallback((createdId: SessionId) => {
    createdCultivationIdsRef.current.add(String(createdId))
    setCreatedCount(c => c + 1)
  }, [])
  const isKnownCultivationSession = useCallback(
    (id: SessionId) => readKnownCultivationIds(createdCultivationIdsRef.current, byId).has(String(id)),
    [byId],
  )
  const viewerRole = useSessions((state) => {
    if (primarySession === undefined) return null
    const raw = readPresetFromSnapshot(state, primarySession.id)
      ?? (typeof primarySession.projectionValues?.agentPreset === 'string' ? primarySession.projectionValues.agentPreset : null)
    return typeof raw === 'string' && isRoleId(raw) ? raw : null
  })
  const [intentTick, setIntentTick] = useState(0)
  useEffect(
    () => (composeIntentStore === undefined ? undefined : composeIntentStore.subscribe(() => { setIntentTick(v => v + 1) })),
    [composeIntentStore],
  )
  useEffect(() => {
    if (requestedCultivationRole !== null || viewerRole === null) return
    const intent = composeIntentStore?.get() ?? null
    if (intent !== null && (intent.filePath !== undefined || intent.messageId !== undefined)) selectCultivationRole?.(viewerRole)
  }, [intentTick, requestedCultivationRole, viewerRole, composeIntentStore, selectCultivationRole])

  const formalSessionEntries = useMemo(() => deriveFormalSessionEntries(sessionList, projectionsOpt), [sessionList, projectionsOpt])
  const pendingBadgeCount = viewerSeats.mode === 'multi-node' ? fourBuckets.actionableCount : pendingItems.length
  const pendingBadgeText = hqPendingBounded ? t('hq.tab.pendingBadgeBounded', { count: pendingBadgeCount }) : t('hq.tab.pendingBadge', { count: pendingBadgeCount })
  const overviewTabLabel = pendingBadgeCount === 0
    ? t('hq.tab.overview')
    : (
      <span className={cx(s['wk-hq-tab-label'])} title={pendingBadgeText}>
        {t('hq.tab.overview')}
        <span className={cx(s['wk-hq-tab-badge'])} data-hq-pending-badge="" aria-hidden="true">
          {hqPendingBounded ? `${pendingBadgeCount}+` : String(pendingBadgeCount)}
        </span>
        <span className={cx(s['wk-hq-sr-only'])}>{pendingBadgeText}</span>
      </span>
    )
  const historyNotices = <HqHistoryNotices t={t} historyWorkspaceUnknown={historyWorkspaceUnknown} boundary={effectiveHistoryBoundary} />

  return (
    <div className={cx(s['wk-hq-page'])} data-company-hq="">
      <HqHeader
        t={t}
        workspaceLabel={workspaceLabelOf(primaryCwd ?? mainViewCwd)}
        crossWsPending={crossWsPending}
        section={section}
        overviewTabLabel={overviewTabLabel}
        selectSection={selectSection}
        returnToChat={returnToChat}
      />
      <div className={cx(s['wk-hq-body'])}>
        <div className={cx(s['wk-hq-container'])} data-hq-container="960">
          <SegmentedTabPanels<HqSection>
            controlId="company-hq-segments"
            active={section}
            panels={[
              {
                id: 'overview',
                render: () => {
                  const collapseStarters = formalSessionEntries.entries.length > 0 || pendingBadgeCount > 0
                  const starterGrid = <HqStarterGrid t={t} onLaunch={triggerCeoStarter} />
                  return (
                    <div className={cx(uxSharedCss['wk-hq-overview-stack'])} data-hq-space="briefing">
                      {charterView.charter?.isSample === true ? (
                        <HqDay0Banner t={t} onAskCeo={() => { triggerCeoStarter(t('hq.day0.askCeoPrompt')) }} onViewCharter={() => { selectSection('strategy') }} />
                      ) : null}
                      <div className={cx(s['wk-hq-grid'])}>
                        {viewerSeats.mode === 'multi-node' ? (
                          <HqFourBucketsCard
                            t={t}
                            bucketFeedback={bucketFeedback}
                            inboxProblem={inboxProblem}
                            historyNotices={historyNotices}
                            fourBuckets={fourBuckets}
                            collaborationPulse={collaborationPulse}
                            pulseTruncated={pulseTruncated}
                            primaryId={primaryId}
                            bucketBusyKey={bucketBusyKey}
                            isBucketBusyRef={() => bucketBusyRef.current}
                            correctingConsultId={bucketAction.kind === 'correcting' ? bucketAction.consultId : null}
                            correctionDraft={bucketAction.kind === 'correcting' ? bucketAction.draft : ''}
                            rejectingSuggestionId={bucketAction.kind === 'rejecting' ? bucketAction.suggestionId : null}
                            rejectDraft={bucketAction.kind === 'rejecting' ? bucketAction.draft : ''}
                            setBucketAction={setBucketAction}
                            byId={byId}
                            projectionsBySession={projectionsBySession}
                            openSession={openSession}
                            onDutyCorrect={handleDutyCorrect}
                            onSuggestionAdopt={handleSuggestionAdopt}
                            onSuggestionReject={handleSuggestionReject}
                            onTogglePulse={handleTogglePulse}
                            onTriggerStarter={triggerCeoStarter}
                          />
                        ) : (
                          <HqSinglePendingCard
                            t={t}
                            historyNotices={historyNotices}
                            pendingItems={pendingItems}
                            effectiveHistoryLoading={effectiveHistoryLoading}
                            hqPendingBounded={hqPendingBounded}
                            byId={byId}
                            projectionsBySession={projectionsBySession}
                            primaryId={primaryId}
                            openSession={openSession}
                          />
                        )}
                        <HqInitiativesCard
                          t={t}
                          formalSessionEntries={formalSessionEntries}
                          projectionsBySession={projectionsOpt}
                          openSession={openSession}
                        />
                      </div>
                      <section className={cx(s['wk-hq-section'])} data-hq-starter-motions="">
                        {collapseStarters ? (
                          <details className={cx(s['wk-hq-starters-details'])}>
                            <summary className={cx(s['wk-hq-starters-summary'])}>{t('hq.startersCollapseSummary', { count: STARTER_MOTIONS.length })}</summary>
                            {starterGrid}
                          </details>
                        ) : (
                          <>
                            <div className={cx(s['wk-hq-section-head'])}>
                              <h2 className={cx(s['wk-hq-section-title'])}>{t('hq.startersHeading')}</h2>
                              <p className={cx(s['wk-hq-subtitle'])}>{t('hq.startersSubtitle')}</p>
                            </div>
                            {starterGrid}
                          </>
                        )}
                      </section>
                    </div>
                  )
                },
              },
              {
                id: 'ledger',
                render: () => (
                  primarySession === undefined ? (
                    <div className={cx(s['wk-hq-empty'])} data-hq-space="outcomes">{t('hq.ledgerEmpty')}</div>
                  ) : (
                    <div className={cx(uxSharedCss['wk-hq-archive-stack'])} data-hq-space="outcomes">
                      <div className={cx(s['wk-hq-section-head'])}>
                        <h2 className={cx(s['wk-hq-section-title'])}>{t('hq.outcomes.title')}</h2>
                        <p className={cx(s['wk-hq-subtitle'])}>{t('hq.outcomes.subtitle')}</p>
                      </div>
                      <section className={cx(s['wk-hq-card'])}>
                        <div className={cx(s['wk-hq-card-title'])}>{t('deliverables.title')}</div>
                        <DeliverablesTab
                          sessionId={primarySession.id}
                          useSessions={useSessions}
                          useProjection={usePrimaryProjection}
                          useTabInfo={hqTabInfo}
                          readCatalog={readCatalog}
                          openFinal={openFinal}
                          openMotion={openMotion}
                          deliverablesFocusStore={deliverablesFocusStore}
                          compact
                          t={t}
                        />
                      </section>
                      <section className={cx(s['wk-hq-card'])}>
                        <div className={cx(s['wk-hq-card-title'])}>{t('ledger.title')}</div>
                        <LedgerTab
                          sessionId={primarySession.id}
                          useSessions={useSessions}
                          useProjection={usePrimaryProjection}
                          useTabInfo={hqTabInfo}
                          readLedger={readLedger}
                          openMotion={openMotion}
                          compact
                          t={t}
                        />
                      </section>
                    </div>
                  )
                ),
              },
              {
                id: 'strategy',
                render: () => {
                  if (primarySession === undefined) return <div className={cx(s['wk-hq-empty'])} data-hq-space="charter">{t('hq.strategyEmpty')}</div>
                  const filteredRules = rulesFilterRole === 'all' ? rulesSummary.allActiveRules : rulesSummary.allActiveRules.filter(rec => rec.targetRole === rulesFilterRole)
                  return (
                    <div className={cx(s['wk-hq-charter-stack'])} data-hq-space="charter">
                      <HqCharterAndPolicyCards
                        t={t}
                        sessionId={primarySession.id}
                        charterLoaded={charterView.loaded}
                        activeCharter={charterView.charter}
                        activeCharterTruncated={charterView.charterTruncated}
                        activePolicyLines={charterView.policyLines}
                        activePolicyFileTruncated={charterView.policyFileTruncated}
                        activePolicyItemsTruncated={charterView.policyItemsTruncated}
                        openWorkspaceFile={openWorkspaceFile}
                        onTriggerStarter={triggerCeoStarter}
                      />
                      <section ref={strategySectionRef} className={cx(s['wk-hq-card'])} data-hq-strategy-section="">
                        <StrategyPanel
                          sessionId={primarySession.id}
                          useSessions={useSessions}
                          useTabInfo={hqTabInfo}
                          store={startupStore}
                          load={loadStartup}
                          save={saveStartup}
                          reset={resetStartup}
                          compact
                          t={t}
                        />
                      </section>
                      <HqRulesLibraryCard
                        t={t}
                        primarySeat={viewerSeats.primarySeat}
                        rulesFilterRole={rulesFilterRole}
                        setRulesFilterRole={setRulesFilterRole}
                        rulesFeedback={rulesFeedback}
                        setRulesFeedback={setRulesFeedback}
                        openRuleProposalsCount={rulesSummary.openRuleProposalsCount}
                        filteredRules={filteredRules}
                        rulesBusy={rulesBusy}
                        isRulesBusyRef={() => rulesBusyRef.current}
                        revokingSlug={rulesAction.kind === 'revoking' ? rulesAction.slug : null}
                        verifyingId={rulesAction.kind === 'verifying' ? rulesAction.recordId : null}
                        verifyEvidence={rulesAction.kind === 'verifying' ? rulesAction.evidence : ''}
                        verifyingBusy={rulesAction.kind === 'verifying' && rulesAction.busy}
                        setRulesAction={setRulesAction}
                        onTriggerEnact={triggerInlineEnact}
                        onRevokeRule={handleRevokeRule}
                        onVerifyRule={handleVerifyRule}
                      />
                    </div>
                  )
                },
              },
              {
                id: 'cultivation',
                keepAliveVisited: true,
                render: () => (
                  <div data-hq-space="bench">
                    {requestedCultivationRole !== null ? (
                      <div className={cx(s['wk-hq-section-head'])} data-hq-cultivation-detail="">
                        <Button size="sm" variant="ghost" data-hq-cultivation-back="" onClick={() => { selectCultivationRole?.(null) }}>{t('hq.cultivationBack')}</Button>
                        <h2 className={cx(s['wk-hq-section-title'])}>{isRoleId(requestedCultivationRole) ? t('hq.cultivateHeading', { role: roleText(requestedCultivationRole, 'label', t) }) : ''}</h2>
                      </div>
                    ) : (
                      <HqExecutiveWallSection
                        t={t}
                        bucketFeedback={bucketFeedback}
                        roleStatusMap={roleStatusMap}
                        activeRulesByRole={rulesSummary.activeRulesByRole}
                        pendingByRole={rulesSummary.pendingByRole}
                        viewerSeats={viewerSeats}
                        fourBuckets={fourBuckets}
                        interfaceCards={interfaceCards}
                        truncatedInterfaces={truncatedInterfaces}
                        cappedInterfaceTitles={cappedInterfaceTitles}
                        primaryId={primaryId}
                        primarySessionId={primarySession?.id}
                        primaryWorkspaceId={primaryWorkspaceId}
                        bucketBusyKey={bucketBusyKey}
                        isBucketBusyRef={() => bucketBusyRef.current}
                        requestingSignoffRole={bucketAction.kind === 'requesting-signoff' ? bucketAction.role : null}
                        signoffSlugDraft={bucketAction.kind === 'requesting-signoff' ? bucketAction.slug : ''}
                        signoffLineDraft={bucketAction.kind === 'requesting-signoff' ? bucketAction.line : ''}
                        signoffSummaryDraft={bucketAction.kind === 'requesting-signoff' ? bucketAction.summary : ''}
                        setBucketAction={setBucketAction}
                        startRoleSession={startRoleSession}
                        openRoleProfile={openRoleProfile}
                        selectCultivationRole={selectCultivationRole}
                        onTriggerEnact={triggerInlineEnact}
                        onRequestSignoff={handleRequestSignoff}
                      />
                    )}
                    {requestedCultivationRole !== null ? (
                      <div data-hq-cultivation-anchor="">
                        <HqCultivationWorkshop
                          CultivationBoard={CultivationBoard}
                          mainSessionId={primarySession?.id}
                          cwd={primarySession?.cwd}
                          viewerRole={viewerRole}
                          byId={byId}
                          projectionsBySession={projectionsBySession}
                          archivedSet={expandedArchivedSet}
                          requestedRole={requestedCultivationRole}
                          onSelectRole={selectCultivationRole}
                          sessions={sessions}
                          cultivationFiles={cultivationFiles}
                          cultivationActions={cultivationActions}
                          followEvents={followEvents}
                          contextSources={contextSources}
                          openContext={openContext}
                          renderConversationSlot={() => renderSlot(COMPANY_HQ_CULTIVATION_SLOT, {})}
                          SessionProvider={SessionProvider}
                          isKnownCultivationSession={isKnownCultivationSession}
                          onCultivationSessionCreated={onCultivationSessionCreated}
                          composeIntentStore={composeIntentStore}
                          t={t}
                        />
                      </div>
                    ) : null}
                  </div>
                ),
              },
            ]}
          />
        </div>
      </div>
      <HqStarterConflictModal
        t={t}
        open={starterConflict !== null}
        onCancel={() => { setStarterConflict(null) }}
        onOverwrite={() => {
          const conflict = starterConflict
          setStarterConflict(null)
          if (conflict !== null) {
            void startStarterMotion?.(
              conflict.roleId,
              conflict.prompt,
              { force: true, ...(conflict.workspaceId === undefined ? {} : { workspaceId: conflict.workspaceId }) },
            )
          }
        }}
      />
    </div>
  )
}
