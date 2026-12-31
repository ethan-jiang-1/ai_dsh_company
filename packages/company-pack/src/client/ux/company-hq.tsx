/**
 * Wave S3 全局「梦之队总部 / Dream Team HQ」（`sidebar.panellist` + `main`）：
 * 1) 集中承接跨会话公司总览、待办审批、台账成品与项目策略；
 * 2) 培养工坊使用 DSH 官方内嵌会话（`SessionProvider` + `renderFactorySlot('conversation.content', { variant: 'embedded' })`），
 *    彻底淘汰手写聊天气泡、`<textarea>` 与全局输入框 CSS 隐藏 hack。
 */
import '../contract/session-source.ts'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { HqFocusIntent, HqSection } from './hq-section-store.ts'
import {
  COMPANY_HQ_PANEL_ID,
  COMPANY_HQ_ARCHIVE_PANEL_ID,
  COMPANY_HQ_ROLES_PANEL_ID,
  COMPANY_HQ_CHARTER_PANEL_ID,
  COMPANY_HQ_CULTIVATION_SLOT,
} from './company-hq-slots.tsx'
export {
  COMPANY_HQ_PANEL_ID,
  COMPANY_HQ_ARCHIVE_PANEL_ID,
  COMPANY_HQ_ROLES_PANEL_ID,
  COMPANY_HQ_CHARTER_PANEL_ID,
  COMPANY_HQ_CULTIVATION_SLOT,
  CompanyHqIcon,
  CompanyArchiveIcon,
  CompanyRolesIcon,
  CompanyCharterIcon,
  FixedChatConversationView,
  HqArchiveFooterAction,
  HqCultivationConversationSlot,
  HqSidebarCount,
  type HqArchiveFooterActionProps,
  type HqArchiveFooterInjected,
  type HqCultivationConversationSlotProps,
  type HqSidebarCountProps,
} from './company-hq-slots.tsx'
export { createHqSectionStore, type HqFocusIntent, type HqFocusTarget, type HqSection, type HqSectionStore } from './hq-section-store.ts'
import { Button, Menu, Tag, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import type {
  InjectFace,
  PropsLocale,
  PropsRenderSlots,
  PropsRuntime,
  SessionProviderComponent,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { UseSidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { CultivationContext } from '../../lib/cultivation/cultivation-context.ts'
import { summarizeCrossWorkspacePending } from '../../lib/company/charter-docs.ts'
import type { CompanyIdentityPatch, PolicyLineCasPatch } from '../../lib/company/charter-edit.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { deriveFourBuckets } from '../../lib/company/collaboration-inbox.ts'
import { reconcilePendingAttention } from '../contract/attention-reconcile.ts'
import type { LivePending } from '../../lib/presence/attention.ts'
import type { StartupField } from '../../lib/startup/startup-settings.ts'
import { isRoleId, ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import {
  activeBucketBusyKey,
  charterForScope,
  deriveHqEffectiveHistory,
  hqPageReducer,
  INITIAL_HQ_PAGE_STATE,
  pickPrimarySession,
  readKnownCultivationIds,
  sessionSummaryList,
  STARTER_MOTIONS,
} from './hq-state.ts'
import {
  buildPendingHistoryPlan,
  type AttentionOpenTarget,
  type SessionPageFace,
} from '../contract/attention-history.ts'
import type { SharedHistorySnapshot } from '../contract/attention-source.ts'
import { useSharedHistorySnapshot } from '../contract/shared-history.ts'
import {
  clearHiddenWorkshopSidebarRows,
  isWorkshopSessionTitle,
  readStoredWorkshopSessionIds,
  syncHiddenWorkshopSidebarRows,
} from '../contract/workshop-sessions.ts'
import {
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
} from '../contract/workspace-text.ts'
import { roleText } from '../roles.ts'
import { formatStartupOptionLabel, type SaveResult } from '../contract/startup-types.ts'
import type { StartupStore } from '../contract/startup-store.ts'
import type { ComposeIntentStore } from '../contract/compose-intent-store.ts'
import type { DeliverablesFocusStore } from '../contract/deliverables-focus-store.ts'
import type { HqDomainViews } from '../contract/hq-views.ts'
import type { CompanyMotionDraftEntry } from '../contract/motion-resource-text.ts'
import { formatAttentionWhat } from '../contract/attention-format.ts'
import { readPresetFromSnapshot } from '../contract/RoleBadge.tsx'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './company-hq.module.css'
import uxSharedCss from './ux-shared.module.css'
import {
  useHqActionControllers,
  useHqCharterData,
  useHqCollaborationData,
  useHqFocusRefresh,
  useHqHistoryScan,
  type CharterWorkspaceReadResult,
} from './hq-loaders.ts'
import {
  deriveActiveMainRootId,
  deriveActiveRulesSummary,
  deriveFormalSessionEntries,
  deriveHqPendingBounded,
  deriveMainViewCwd,
  derivePrimaryWorkspaceId,
  deriveRoleStatusMap,
  deriveSessionRowDisplayLabel,
} from './hq-selectors.ts'
import {
  HQ_HISTORY_SCAN_CAP,
  HqDay0Banner,
  HqDay0TieredStarters,
  HqDay0WelcomeDeck,
  HqDispatchBar,
  HqFourBucketsCard,
  HqHeader,
  HqCompanyScopeMenu,
  HqHistoryNotices,
  HqInitiativesCard,
  HqQuickRolesCard,
  HqSinglePendingCard,
  HqStarterConflictModal,
  HqStarterGrid,
} from './hq-overview-sections.tsx'
import { HqArchiveReader } from './hq-archive-reader.tsx'
import { HqQuickGuideModal, HqSamplePreviewModal } from './hq-sample-preview.tsx'
import {
  HqCharterAndPolicyCards,
  HqExecutiveWallSection,
  HqRoleInlineProfile,
  HqRulesLibraryCard,
  HqSourcePreviewDrawer,
  type HqSourceFileKind,
} from './hq-governance-sections.tsx'
import { HqCultivationWorkshop } from './hq-workshop.tsx'

export interface CompanyHqInjected {
  readonly hooks: {
    readonly hqSection: ObservableSnapshot<HqSection>
    readonly attentionItems: ObservableSnapshot<readonly LivePending[]>
    readonly cultivationRole: ObservableSnapshot<RoleId | null>
    readonly hqFocus: ObservableSnapshot<HqFocusIntent | null>
    readonly companyScope: ObservableSnapshot<string | null>
    readonly defaultRole?: ObservableSnapshot<string>
  }
  readonly selectSection: (next: HqSection) => void
  readonly panelSection?: HqSection | undefined
  /** Mount the page only to keep the shared pending-count store live; no UI is rendered. */
  readonly headless?: boolean | undefined
  readonly setPendingCount?: ((count: number) => void) | undefined
  readonly selectCultivationRole?: ((role: RoleId | null) => void) | undefined
  readonly selectCompanyScope?: ((cwd: string | null) => void) | undefined
  readonly makeDefaultRole?: ((id: string) => Promise<void>) | undefined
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
  readonly readCharterByWorkspace?: ((workspacePath: string, signal: AbortSignal) => Promise<CharterWorkspaceReadResult | null>) | undefined
  readonly saveCompanyIdentity?: ((workspacePath: string, patch: CompanyIdentityPatch) => Promise<SaveResult>) | undefined
  readonly savePolicyLine?: ((workspacePath: string, input: PolicyLineCasPatch) => Promise<SaveResult>) | undefined
  readonly listMotionDrafts?: ((
    sessionId: SessionId,
    dirPath: string,
    signal: AbortSignal,
  ) => Promise<readonly CompanyMotionDraftEntry[]>) | undefined
  readonly readMotionPreview?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>) | undefined
  readonly readMotionFinalFull?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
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
  & PropsRenderSlots<'company.hq.cultivation.conversation' | 'company.hq.roles.default'>
  & { readonly SessionProvider: SessionProviderComponent }
  & PropsLocale<'company'>
  & InjectFace<CompanyHqInjected>

const HQ_SECTION_BY_PANEL: Readonly<Record<string, HqSection>> = {
  [COMPANY_HQ_PANEL_ID]: 'overview',
  [COMPANY_HQ_ARCHIVE_PANEL_ID]: 'ledger',
  [COMPANY_HQ_ROLES_PANEL_ID]: 'cultivation',
  [COMPANY_HQ_CHARTER_PANEL_ID]: 'strategy',
}

const hqTabInfo: UseSidebarRightTabInfo = () => ({
  tab: { id: 'company-hq-tab', contentId: COMPANY_HQ_PANEL_ID },
}) as unknown as ReturnType<UseSidebarRightTabInfo>

type HqWorkspaceItem = {
  readonly workspaceId?: unknown
  readonly path?: unknown
  readonly title?: unknown
  readonly sessionIds?: readonly unknown[] | undefined
}

const EMPTY_WORKSPACE_ITEMS: readonly HqWorkspaceItem[] = []

function useWorkspaceItems(hook: unknown) {
  if (typeof hook !== 'function') return EMPTY_WORKSPACE_ITEMS
  const select = hook as (sel: (state: { readonly items?: typeof EMPTY_WORKSPACE_ITEMS }) => unknown) => unknown
  const items = select(state => state.items ?? EMPTY_WORKSPACE_ITEMS)
  return Array.isArray(items) ? items as typeof EMPTY_WORKSPACE_ITEMS : EMPTY_WORKSPACE_ITEMS
}

function useWorkspacePhase(hook: unknown): unknown {
  if (typeof hook !== 'function') return undefined
  return (hook as (sel: (state: { readonly phase?: unknown }) => unknown) => unknown)(state => state.phase)
}

function resolveOptionalHook<H>(hook: H | undefined, fallback: H): H {
  return hook ?? fallback
}

function scrollSectionIntoView(el: { scrollIntoView?: (arg?: ScrollIntoViewOptions) => void } | null): void {
  el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

function noopRoleHook<S>(sel: (value: RoleId | null) => S): S { return sel(null) }
function noopFocusHook<S>(sel: (value: HqFocusIntent | null) => S): S { return sel(null) }
function noopDefaultRoleHook<S>(sel: (value: string) => S): S { return sel('') }

/** 梦之队全局总部主面板（`main` keyed 槽；分级宽幅 1120px 读/管页与 1320px 双栏工作台）。 */
export function CompanyHqPage(props: CompanyHqPageProps): ReactNode {
  const {
    t, useHqSection, useCompanyScope, useWorkspaces, useAttentionItems, selectSection,
    setPendingCount, selectCultivationRole, selectCompanyScope, makeDefaultRole, clearHqFocus,
    returnToChat, openSession, startRoleSession, openRoleProfile, startStarterMotion, openMotion,
    useSessions, sessions, cultivationFiles, cultivationActions, followEvents,
    readLedger, readCatalog, readCompanyDoc, readPolicyLines, readCharterByWorkspace, saveCompanyIdentity, savePolicyLine,
    readWorkspaceFile, workspaceFileExists,
    listMotionDrafts, readMotionPreview, readMotionFinalFull,
    contextSources, openContext, openFinal, openWorkspaceFile, openInlineCoaching, toastSource,
    pageHistory, sharedHistory, startupStore, loadStartup, saveStartup, resetStartup,
    composeIntentStore, deliverablesFocusStore, viewerSeatsStore, renderSlot, SessionProvider,
    views: { CultivationBoard, StrategyPanel },
  } = props

  const useCultivationRole = resolveOptionalHook(props.useCultivationRole, noopRoleHook)
  const useHqFocus = resolveOptionalHook(props.useHqFocus, noopFocusHook)
  const useDefaultRole = resolveOptionalHook(props.useDefaultRole, noopDefaultRoleHook)
  const storedSection = useHqSection(value => value)
  const companyScope = useCompanyScope(value => value)
  const defaultRoleId = useDefaultRole(value => value)
  const layoutPanelSection = typeof props.usePanelInfo === 'function'
    ? props.usePanelInfo(state => HQ_SECTION_BY_PANEL[String(state.activePanelId ?? '')])
    : undefined
  const section = props.panelSection ?? layoutPanelSection ?? storedSection
  const headless = props.headless === true
  const requestedCultivationRole = useCultivationRole(value => value)
  const hqFocus = useHqFocus(value => value)
  const strategySectionRef = useRef<HTMLElement | null>(null)
  const viewerSeats = useViewerSeats(viewerSeatsStore)
  const livePendingItems = useAttentionItems(value => value)
  const archivedSet = useArchivedSessionSet(useWorkspaces)
  const workspaceItems = useWorkspaceItems(useWorkspaces)
  const workspacePhase = useWorkspacePhase(useWorkspaces)
  const byId = useSessions(state => state.byId)
  const projectionsBySession = useSessions(state => state.projectionsBySession)
  const sessionListPhase = useSessions(state => state.phase)
  const expandedArchivedSet = useMemo(
    () => expandArchivedSessionIds(archivedSet, byId, projectionsBySession),
    [archivedSet, byId, projectionsBySession],
  )
  const [uiState, dispatchUi] = useReducer(hqPageReducer, INITIAL_HQ_PAGE_STATE)
  const {
    createdCount,
    starterConflict,
    interfaceRefreshTick,
    rulesFilterRole,
    rulesAction,
    rulesFeedback,
    bucketAction,
    bucketFeedback,
    bucketFeedbackTone,
    bucketFeedbackScope,
    intentTick,
  } = uiState
  const [outcomesSubTab, setOutcomesSubTab] = useState<'deliverables' | 'ledger'>('deliverables')
  const [samplePreviewOpen, setSamplePreviewOpen] = useState(false)
  const [quickGuideOpen, setQuickGuideOpen] = useState(false)
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false)
  const [sourcePreviewKind, setSourcePreviewKind] = useState<HqSourceFileKind | null>(null)
  const sourceMenuButtonRef = useRef<HTMLButtonElement | null>(null)
  const sourcePreviewWasOpenRef = useRef(false)
  const [editingCompany, setEditingCompany] = useState(false)
  const [charterManualRefresh, setCharterManualRefresh] = useState(0)
  const [strategyExpanded, setStrategyExpanded] = useState(false)
  const [startupFaceTick, setStartupFaceTick] = useState(0)
  useEffect(
    () => startupStore.subscribe(() => { setStartupFaceTick(v => v + 1) }),
    [startupStore],
  )
  useEffect(() => {
    if (sourcePreviewKind !== null) {
      sourcePreviewWasOpenRef.current = true
      return
    }
    if (!sourcePreviewWasOpenRef.current) return
    sourcePreviewWasOpenRef.current = false
    sourceMenuButtonRef.current?.focus()
  }, [sourcePreviewKind])
  useEffect(() => {
    if (deliverablesFocusStore === undefined) return
    const syncFocusTab = (): void => {
      if (deliverablesFocusStore.get() !== null) setOutcomesSubTab('deliverables')
    }
    syncFocusTab()
    return deliverablesFocusStore.subscribe(syncFocusTab)
  }, [deliverablesFocusStore])
  const createdCultivationIdsRef = useRef<Set<string>>(new Set())
  const pinnedSessionIdRef = useRef<SessionId | undefined>(undefined)
  const [storageTick, setStorageTick] = useState(0)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (): void => { setStorageTick(v => v + 1) }
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener('storage', onStorage) }
  }, [])
  const rawKnownCultivationIds = useMemo(
    () => {
      void createdCount
      void storageTick
      return readKnownCultivationIds(createdCultivationIdsRef.current, byId)
    },
    [byId, createdCount, storageTick],
  )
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
  const scopedSummaryList = useMemo(
    () => (companyScope === null ? rawSummaryList : rawSummaryList.filter(item => item.cwd === companyScope)),
    [companyScope, rawSummaryList],
  )
  const primarySession = pickPrimarySession(scopedSummaryList, knownCultivationIds, pinnedSessionIdRef.current, activeMainRootId)
  useEffect(() => {
    if (primarySession !== undefined && !knownCultivationIds.has(primarySession.id) && !isDutySessionId(String(primarySession.id))) {
      pinnedSessionIdRef.current = primarySession.id
    }
  }, [primarySession, knownCultivationIds])
  const primaryId = primarySession?.id
  const primaryPulseRevision = primaryId === undefined
    ? undefined
    : readCompanyPulse(readSessionProjectionValues({ byId, projectionsBySession }, primaryId))?.revision
  const primaryCwd = primarySession?.cwd
  const mainViewCwd = useMemo(() => deriveMainViewCwd(byId, byIdValues), [byId, byIdValues])
  const effectiveCompanyCwd = companyScope ?? primaryCwd ?? mainViewCwd

  useEffect(() => {
    // The always-mounted headless observer is not the active page: it must not consume
    // a strategy focus intent that the active (strategy) page still needs to scroll to.
    if (headless) return
    if (hqFocus?.target !== 'strategy-panel') return
    if (section !== 'strategy') { clearHqFocus?.(); return }
    setStrategyExpanded(true)
    const target = strategySectionRef.current
    if (target === null) return
    scrollSectionIntoView(target)
    clearHqFocus?.()
  }, [headless, section, hqFocus?.nonce, hqFocus?.target, primarySession?.id, clearHqFocus])

  const setInterfaceRefreshTick = useCallback(
    (next: number | ((v: number) => number)) => { dispatchUi({ type: 'bump-interface-refresh', next }) },
    [],
  )
  const {
    primaryWorkspaceId,
    scopedLivePendingItems,
    sessionList,
    roleStatusMap,
  } = useMemo(() => ({
    primaryWorkspaceId: derivePrimaryWorkspaceId(primarySession, workspaceItems),
    scopedLivePendingItems: filterLivePendingByWorkspace(livePendingItems, byId, effectiveCompanyCwd),
    sessionList: scopedSummaryList.filter(item => (
      !knownCultivationIds.has(item.id)
      && (effectiveCompanyCwd === undefined || item.cwd === undefined || item.cwd === effectiveCompanyCwd)
    )),
    roleStatusMap: deriveRoleStatusMap(
      byId, byIdValues, projectionsBySession, expandedArchivedSet, knownCultivationIds, effectiveCompanyCwd,
    ),
  }), [
    byId,
    byIdValues,
    effectiveCompanyCwd,
    expandedArchivedSet,
    knownCultivationIds,
    livePendingItems,
    primarySession,
    projectionsBySession,
    scopedSummaryList,
    workspaceItems,
  ])

  const companyDiskOptions = useMemo(() => {
    const withCompany = new Set(rawSummaryList.map(item => item.cwd).filter((cwd): cwd is string => typeof cwd === 'string' && cwd !== ''))
    const options: Array<{
      readonly cwd: string
      readonly label: string
      readonly initialized: boolean
      readonly workspaceId?: string | undefined
    }> = []
    const seen = new Set<string>()
    for (const item of workspaceItems) {
      if (typeof item.path !== 'string' || item.path === '' || seen.has(item.path)) continue
      seen.add(item.path)
      const title = typeof item.title === 'string' && item.title.trim() !== '' ? item.title : undefined
      options.push({ cwd: item.path, label: title ?? workspaceLabelOf(item.path) ?? item.path, initialized: withCompany.has(item.path), ...(typeof item.workspaceId === 'string' ? { workspaceId: item.workspaceId } : {}) })
    }
    if (effectiveCompanyCwd !== undefined && !seen.has(effectiveCompanyCwd)) {
      options.push({ cwd: effectiveCompanyCwd, label: workspaceLabelOf(effectiveCompanyCwd) ?? effectiveCompanyCwd, initialized: true })
    }
    return options
  }, [effectiveCompanyCwd, rawSummaryList, workspaceItems])

  const scopeWorkspaceId = primaryWorkspaceId ?? companyDiskOptions.find(option => option.cwd === effectiveCompanyCwd)?.workspaceId
  const fallbackWorkspaceCwd = workspaceItems.find(
    (item): item is { readonly path: string } => typeof item.path === 'string' && item.path !== '',
  )?.path
  const charterWorkspacePath = effectiveCompanyCwd ?? fallbackWorkspaceCwd

  const charterScopeKey = `${String(primaryId ?? '')}::${charterWorkspacePath ?? ''}`
  useEffect(() => {
    setSourceMenuOpen(false)
    setSourcePreviewKind(null)
    setEditingCompany(false)
  }, [charterScopeKey, section])
  const focusTick = useHqFocusRefresh()
  const {
    interfaceCards,
    truncatedInterfaces,
    cappedInterfaceTitles,
    collaborationInbox,
    collaborationPulse,
    pulseTruncated,
    inboxProblem,
    collaborationLoading,
  } = useHqCollaborationData({
    mode: viewerSeats.mode,
    primaryId,
    charterScopeKey,
    section,
    refreshTick: interfaceRefreshTick,
    focusTick,
    setRefreshTick: setInterfaceRefreshTick,
    readWorkspaceFile,
    workspaceFileExists,
  })
  const charterState = useHqCharterData({
    primaryId,
    workspacePath: charterWorkspacePath,
    charterScopeKey,
    section,
    focusTick,
    refreshNonce: charterManualRefresh,
    readCompanyDoc,
    readPolicyLines,
    readCharterByWorkspace,
  })
  const charterView = charterForScope(charterState, charterScopeKey)

  const charterScopeRef = useRef(charterScopeKey)
  charterScopeRef.current = charterScopeKey

  useEffect(() => {
    if (headless || section !== 'strategy' || primaryId === undefined) return
    const controller = new AbortController()
    void loadStartup(primaryId, controller.signal).catch((error: unknown) => {
      warnUnlessAbort('company:hq strategy-preload', error)
    })
    return () => { controller.abort() }
  }, [headless, loadStartup, primaryId, section])

  const handleSaveCompanyIdentity = useCallback(async (patch: CompanyIdentityPatch): Promise<SaveResult> => {
    if (saveCompanyIdentity === undefined || charterWorkspacePath === undefined || charterWorkspacePath === '') {
      return { ok: false, message: t('hq.charter.unreadable') }
    }
    const scopeAtStart = charterScopeRef.current
    const result = await saveCompanyIdentity(charterWorkspacePath, patch)
    if (result.ok && charterScopeRef.current === scopeAtStart) {
      setCharterManualRefresh(v => v + 1)
      toastSource?.notify(t('hq.charter.saveOk'))
    }
    return result
  }, [charterWorkspacePath, saveCompanyIdentity, t, toastSource])

  const handleSavePolicyLine = useCallback(async (input: PolicyLineCasPatch): Promise<SaveResult> => {
    if (savePolicyLine === undefined || charterWorkspacePath === undefined || charterWorkspacePath === '') {
      return { ok: false, message: t('hq.policy.empty') }
    }
    const scopeAtStart = charterScopeRef.current
    const result = await savePolicyLine(charterWorkspacePath, input)
    if (result.ok && charterScopeRef.current === scopeAtStart) {
      setCharterManualRefresh(v => v + 1)
      toastSource?.notify(t('hq.policy.saveOk'))
    }
    return result
  }, [charterWorkspacePath, savePolicyLine, t, toastSource])

  const sharedHistorySnap = useSharedHistorySnapshot(sharedHistory)
  const hasUncoveredWorkshopSession = (() => {
    if (createdCultivationIdsRef.current.size === 0) return false
    const storedSet = new Set(readStoredWorkshopSessionIds())
    for (const id of createdCultivationIdsRef.current) {
      const entry = byId[id as SessionId]
      if (entry === undefined) continue
      if (primaryCwd !== undefined && entry.cwd !== undefined && entry.cwd !== primaryCwd) continue
      const titled = isWorkshopSessionTitle(entry.title) || isWorkshopSessionTitle(entry.displayTitle)
      if (!titled && !storedSet.has(id)) return true
    }
    return false
  })()
  const isSharedHistoryCovering = (snap: SharedHistorySnapshot | undefined): boolean => (
    snap?.ready === true && typeof primaryCwd === 'string' && primaryCwd !== '' && snap.cwd === primaryCwd && !hasUncoveredWorkshopSession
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
    enabled: primaryId !== undefined,
  })
  const rulesSummary = useMemo(() => deriveActiveRulesSummary(hqRulesData.records ?? undefined), [hqRulesData.records])
  const filteredRules = rulesFilterRole === 'all' ? rulesSummary.allActiveRules : rulesSummary.allActiveRules.filter(rec => rec.targetRole === rulesFilterRole)
  const openRuleProposals = useMemo(
    () => (hqRulesData.records ?? []).filter(record => record.status === 'open'),
    [hqRulesData.records],
  )

  const bucketBusyKey = activeBucketBusyKey(bucketAction)
  const {
    setRulesFilterRole,
    setRulesAction,
    setRulesFeedback,
    setBucketAction,
    rulesBusy,
    rulesBusyRef,
    bucketBusyRef,
    triggerInlineEnact,
    handleRevokeRule,
    handleVerifyRule,
    handleDutyCorrect,
    handleSuggestionAdopt,
    handleSuggestionReject,
    handleRequestSignoff,
    handleTogglePulse,
  } = useHqActionControllers({
    t,
    charterScopeKey,
    viewerMode: viewerSeats.mode,
    primarySeat: viewerSeats.primarySeat,
    primaryId,
    selfSessionId,
    rulesAction,
    bucketAction,
    bucketBusyKey,
    dispatchUi,
    cultivationActions,
    refreshRules: hqRulesData.refresh,
    toastSource,
    openInlineCoaching,
    selectCultivationRole,
    selectSection,
  })

  const prevPrimaryIdRef = useRef<SessionId | undefined>(primaryId)
  useEffect(() => {
    if (prevPrimaryIdRef.current !== undefined && prevPrimaryIdRef.current !== primaryId) selectCultivationRole?.(null)
    prevPrimaryIdRef.current = primaryId
  }, [primaryId, selectCultivationRole])

  const projectionsOpt = projectionsBySession as Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>> | undefined
  const excludedSessionIds = useMemo(() => {
    const ids = new Set<string>([...expandedArchivedSet, ...knownCultivationIds])
    for (const id of collectNonCompanySessionIds(byId, projectionsBySession)) ids.add(id)
    return ids
  }, [byId, projectionsBySession, expandedArchivedSet, knownCultivationIds])

  const historyScan = useMemo(() => buildPendingHistoryPlan({
    byId,
    projectionsBySession: projectionsOpt,
    baseId: primaryId,
    cap: HQ_HISTORY_SCAN_CAP,
    excludedIds: excludedSessionIds,
  }), [byId, primaryId, projectionsOpt, excludedSessionIds])

  const historyScanState = useHqHistoryScan({
    historyScan,
    pageHistory,
    useSharedHistory,
    sharedHistory,
    isSharedHistoryCovering,
    primaryCwd,
    hasUncoveredWorkshopSession,
  })
  const {
    items: effectiveHistoryItems,
    boundary: effectiveHistoryBoundary,
    loading: effectiveHistoryLoading,
    workspaceUnknown: historyWorkspaceUnknown,
  } = deriveHqEffectiveHistory({
    scanState: historyScanState,
    scanPlan: {
      targetsCount: historyScan.targets.length,
      candidatesCapped: historyScan.candidatesCapped,
      candidatesTotal: historyScan.candidatesTotal,
      subagentsCapped: historyScan.subagentsCapped,
      workspaceUnknown: historyScan.workspaceUnknown,
    },
    sharedHistorySnap,
    useSharedHistory,
    hasPageHistory: pageHistory !== undefined,
  })
  const pendingItems = useMemo(
    () => reconcilePendingAttention({
      live: scopedLivePendingItems,
      historyItems: effectiveHistoryItems,
      excludedIds: excludedSessionIds,
      excludeCompletions: true,
    }),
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

  const crossWsPending = useMemo(
    () => summarizeCrossWorkspacePending(livePendingItems, byId, effectiveCompanyCwd, excludedSessionIds),
    [livePendingItems, byId, effectiveCompanyCwd, excludedSessionIds],
  )
  const hqPendingBounded = deriveHqPendingBounded(effectiveHistoryBoundary, effectiveHistoryLoading, historyWorkspaceUnknown)
  const triggerRoleStarter = useCallback((
    roleId: RoleId,
    prompt: string,
    source: 'day0' | 'starter' = 'starter',
  ): 'started' | 'draft-blocked' | 'no-workspace' | undefined => {
    const scopeOpts = scopeWorkspaceId === undefined ? undefined : { workspaceId: scopeWorkspaceId }
    const result = startStarterMotion?.(roleId, prompt, scopeOpts)
    if (result === 'draft-blocked') {
      dispatchUi({ type: 'set-starter-conflict', conflict: { roleId, prompt, source, ...scopeOpts } })
    }
    return result
  }, [scopeWorkspaceId, startStarterMotion])
  const triggerCeoStarter = useCallback((prompt: string, source: 'day0' | 'starter' = 'starter'): void => {
    triggerRoleStarter(viewerSeats.primarySeat, prompt, source)
  }, [triggerRoleStarter, viewerSeats.primarySeat])
  const handleInlineRuleAdopt = useCallback(async (recordId: string, targetRole?: string): Promise<void> => {
    await handleSuggestionAdopt(recordId, targetRole)
    hqRulesData.refresh()
  }, [handleSuggestionAdopt, hqRulesData])
  const onCultivationSessionCreated = useCallback((createdId: SessionId) => {
    createdCultivationIdsRef.current.add(String(createdId))
    dispatchUi({ type: 'bump-created-count' })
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
  useEffect(
    () => (composeIntentStore === undefined ? undefined : composeIntentStore.subscribe(() => { dispatchUi({ type: 'bump-intent-tick' }) })),
    [composeIntentStore],
  )
  useEffect(() => {
    if (requestedCultivationRole !== null || viewerRole === null) return
    const intent = composeIntentStore?.get() ?? null
    if (intent !== null && (intent.filePath !== undefined || intent.messageId !== undefined)) selectCultivationRole?.(viewerRole)
  }, [intentTick, requestedCultivationRole, viewerRole, composeIntentStore, selectCultivationRole])

  const formalSessionEntries = useMemo(() => deriveFormalSessionEntries(sessionList, projectionsOpt), [sessionList, projectionsOpt])
  const pendingBadgeCount = (viewerSeats.mode === 'multi-node' ? fourBuckets.actionableCount : pendingItems.length)
    + rulesSummary.openRuleProposalsCount
  useEffect(() => {
    setPendingCount?.(pendingBadgeCount)
  }, [pendingBadgeCount, setPendingCount])
  if (headless) return null
  const pageTitle = t(
    section === 'overview'
      ? 'hq.panel'
      : section === 'ledger'
        ? 'hq.panel.archive'
        : section === 'strategy'
          ? 'hq.panel.charter'
          : 'hq.panel.roles',
  )
  const pageSubtitle = t(
    section === 'overview'
      ? 'hq.subtitle'
      : section === 'ledger'
        ? 'hq.subtitle.archive'
        : section === 'strategy'
          ? 'hq.subtitle.charter'
          : 'hq.subtitle.roles',
  )

  const backSessionTitle = primarySession === undefined
    ? undefined
    : deriveSessionRowDisplayLabel(primarySession, projectionsOpt, t).displayLabel
  const effectiveDefaultRole: RoleId = isRoleId(defaultRoleId) ? defaultRoleId : viewerSeats.primarySeat
  const isArchiveActive = section === 'ledger' && primarySession !== undefined
  const isRoleDetail = section === 'cultivation' && requestedCultivationRole !== null
  const isWideCanvas = isArchiveActive || isRoleDetail
  const runningRoleNames = ROLE_IDS
    .filter(roleId => roleStatusMap.get(roleId) === 'running')
    .map(roleId => roleText(roleId, 'short', t))
  const hqChromePending = sessionListPhase === 'pending' || workspacePhase === 'pending'

  const overviewBriefLine: ReactNode = section === 'overview' ? (
    <>
      {charterView.charter !== null && charterView.charter.company !== '' ? (
        <>
          <span>{charterView.charter.company}</span>
          <span className={cx(s['wk-hq-brief-sep'])} aria-hidden="true">·</span>
        </>
      ) : null}
      {hqChromePending || effectiveHistoryLoading ? (
        <span data-hq-brief-loading="">{t('hq.brief.loading')}</span>
      ) : (
        <>
          <span className={cx(pendingBadgeCount > 0 && s['wk-hq-brief-warn'])}>
            {pendingBadgeCount > 0
              ? t('hq.brief.pending', { count: pendingBadgeCount })
              : t('hq.brief.pendingZero')}
          </span>
          <span className={cx(s['wk-hq-brief-sep'])} aria-hidden="true">·</span>
          <span>{t('hq.brief.active', { count: formalSessionEntries.entries.length })}</span>
          <span className={cx(s['wk-hq-brief-sep'])} aria-hidden="true">·</span>
          <span>
            {runningRoleNames.length > 0
              ? t('hq.brief.runningRoles', { roles: runningRoleNames.join(' · ') })
              : t('hq.brief.allReady')}
          </span>
          {charterView.charter?.isSample === true ? (
            <>
              <span className={cx(s['wk-hq-brief-sep'])} aria-hidden="true">·</span>
              <Tag tone="info">{t('hq.brief.sampleCharter')}</Tag>
            </>
          ) : null}
        </>
      )}
    </>
  ) : section === 'cultivation' && requestedCultivationRole === null ? (
    <span>{t('hq.roles.summaryLine', { rules: rulesSummary.allActiveRules.length })}</span>
  ) : undefined

  const headerTopLeftExtra: ReactNode = isRoleDetail ? (
    <div className={cx(s['wk-hq-role-crumb'])} data-hq-cultivation-detail="">
      <Button
        size="sm"
        variant="ghost"
        data-hq-cultivation-back=""
        onClick={() => { selectCultivationRole?.(null) }}
      >
        {t('hq.cultivationBack')}
      </Button>
      <span className={cx(s['wk-hq-brief-sep'])} aria-hidden="true">/</span>
      <div className={cx(s['wk-hq-role-rail-pills'])} role="group" aria-label={t('hq.panel.roles')}>
        {ROLE_IDS.map((roleId) => {
          const pendingForRole = rulesSummary.pendingByRole.get(roleId) ?? 0
          const isCurrent = requestedCultivationRole === roleId
          const status = roleStatusMap.get(roleId) ?? 'ready'
          return (
            <button
              key={roleId}
              type="button"
              className={cx(s['wk-hq-role-rail-pill'], isCurrent && s['wk-hq-role-rail-pill-active'])}
              aria-pressed={isCurrent}
              data-hq-role-switch={roleId}
              onClick={() => { selectCultivationRole?.(roleId) }}
            >
              <span className={cx(s['wk-hq-status-dot'])} data-status={status} aria-hidden="true" />
              <span>{roleText(roleId, 'short', t)}</span>
              {pendingForRole > 0 ? <Tag tone="warning">{String(pendingForRole)}</Tag> : null}
            </button>
          )
        })}
      </div>
    </div>
  ) : undefined

  const sourceMenuItems: readonly MenuEntry[] = [
    { id: 'company', label: t('hq.source.companyTitle') },
    { id: 'policy', label: t('hq.source.policyTitle') },
    ...(primarySession === undefined ? [] : [{ id: 'startup', label: t('hq.source.startupTitle') }]),
  ]

  void startupFaceTick
  const startupFaceForSummary = primarySession === undefined ? null : startupStore.get(primarySession.id)
  const startupSummaryText = (() => {
    if (startupFaceForSummary !== null && !startupFaceForSummary.loaded) {
      return t('strategy.summaryLoading')
    }
    const settings = startupFaceForSummary?.settings
    const defaultProduct = charterView.charter?.productType ?? ''
    const productLabel = settings?.productType != null
      ? formatStartupOptionLabel(settings.productType, t)
      : defaultProduct !== ''
        ? t('strategy.followCompanyDefault', { value: formatStartupOptionLabel(defaultProduct, t) })
        : t('strategy.summaryDefault')
    const deliveryLabel = settings?.deliveryMode != null
      ? formatStartupOptionLabel(settings.deliveryMode, t)
      : t('strategy.summaryDefault')
    const wikiLabel = settings?.wiki != null && settings.wiki !== ''
      ? settings.wiki
      : t('strategy.summaryUnset')
    return t('strategy.summaryLine', { product: productLabel, delivery: deliveryLabel, wiki: wikiLabel })
  })()

  const hasCharterWorkspaceSurface = primarySession !== undefined
    || (charterWorkspacePath !== undefined
      && charterWorkspacePath !== ''
      && readCharterByWorkspace !== undefined
      && (!charterView.loaded || charterView.charter !== null || charterView.policyLines.length > 0))

  const headerActions: ReactNode = section === 'cultivation' && requestedCultivationRole === null ? (
    <>
      <div data-hq-role-default="">
        {renderSlot('company.hq.roles.default', {})}
      </div>
      {primaryId !== undefined ? (
        <Button size="sm" variant="primary" data-hq-roles-header-enact="" onClick={() => { triggerInlineEnact(effectiveDefaultRole) }}>
          {t('hq.rules.newRule')}
        </Button>
      ) : null}
    </>
  ) : section === 'strategy' && hasCharterWorkspaceSurface ? (
    <>
      <Menu
        open={sourceMenuOpen}
        onClose={() => { setSourceMenuOpen(false) }}
        items={sourceMenuItems}
        onSelect={(picked) => {
          setSourceMenuOpen(false)
          if (picked === 'company' || picked === 'policy' || picked === 'startup') {
            setSourcePreviewKind(picked)
          }
        }}
        portal
        anchor={(
          <Button
            ref={sourceMenuButtonRef}
            size="sm"
            variant="outline"
            data-hq-source-menu=""
            aria-haspopup="menu"
            aria-expanded={sourceMenuOpen}
            onClick={() => { setSourceMenuOpen(prev => !prev) }}
          >
            {t('hq.source.menuButton')}
          </Button>
        )}
      />
      {saveCompanyIdentity !== undefined && charterWorkspacePath !== undefined && charterView.charter !== null ? (
        <Button
          size="sm"
          variant="primary"
          data-hq-charter-edit-toggle=""
          onClick={() => { setEditingCompany(prev => !prev) }}
        >
          {editingCompany ? t('hq.charter.cancelBtn') : t('hq.charter.editBtn')}
        </Button>
      ) : (
        <Button
          size="sm"
          variant="primary"
          data-hq-ask-ceo-charter=""
          onClick={() => { triggerCeoStarter(t('hq.day0.askCeoPrompt'), 'day0') }}
        >
          {charterView.charter?.isSample === true ? t('hq.day0.askCeo') : t('hq.charter.askCeoUpdate')}
        </Button>
      )}
    </>
  ) : undefined

  const companyScopeControl = companyDiskOptions.length > 0 && !hqChromePending ? (
    <HqCompanyScopeMenu
      t={t}
      options={companyDiskOptions}
      current={effectiveCompanyCwd}
      onSelect={(cwd) => { selectCompanyScope?.(cwd) }}
    />
  ) : null
  const historyNotices = <HqHistoryNotices t={t} historyWorkspaceUnknown={historyWorkspaceUnknown} boundary={effectiveHistoryBoundary} />

  const renderExecutiveWall = (onlyRole: RoleId | undefined): ReactNode => (
    <HqExecutiveWallSection
      onlyRole={onlyRole}
      defaultRoleId={defaultRoleId}
      onMakeDefaultRole={makeDefaultRole === undefined ? undefined : (roleId) => { void makeDefaultRole(roleId) }}
      t={t}
      bucketFeedback={bucketFeedbackScope === 'cultivation' ? bucketFeedback : null}
      bucketFeedbackTone={bucketFeedbackTone}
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
      primaryWorkspaceId={scopeWorkspaceId}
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
  )

  return (
    <div className={cx(s['wk-hq-page'])} data-company-hq="">
      <HqHeader
        t={t}
        crossWsPending={crossWsPending}
        section={section}
        title={pageTitle}
        subtitle={pageSubtitle}
        scopeControl={companyScopeControl}
        briefLine={overviewBriefLine}
        headerActions={headerActions}
        topLeftExtra={headerTopLeftExtra}
        backSessionTitle={backSessionTitle}
        wide={isWideCanvas}
        compactTitle={isRoleDetail}
        returnToChat={returnToChat}
        onOpenQuickGuide={() => { setQuickGuideOpen(true) }}
      />
      <div className={cx(s['wk-hq-body'], isArchiveActive && s['wk-hq-body-bleed'])}>
        <div
          className={cx(s['wk-hq-container'], isWideCanvas && s['wk-hq-container-wide'], isArchiveActive && s['wk-hq-container-bleed'])}
          data-hq-container={isWideCanvas ? '1320' : '1120'}
        >
          {(() => {
            const panels: ReadonlyArray<{
              readonly id: HqSection
              readonly render: () => ReactNode
            }> = [
              {
                id: 'overview',
                render: () => {
                  if (hqChromePending || effectiveHistoryLoading) {
                    return (
                      <div className={cx(s['wk-hq-empty'])} data-hq-overview-loading="">
                        {t('hq.brief.loading')}
                      </div>
                    )
                  }
                  const isDay0EmptyOverview = viewerSeats.mode !== 'multi-node'
                    && formalSessionEntries.entries.length === 0
                    && pendingBadgeCount === 0
                    && !hqPendingBounded
                  const isSampleCharter = charterView.charter?.isSample === true
                  const quickRolesRail = (
                    <HqQuickRolesCard
                      t={t}
                      roleStatusMap={roleStatusMap}
                      activeRulesByRole={rulesSummary.activeRulesByRole}
                      defaultRoleId={defaultRoleId}
                      scopeWorkspaceId={scopeWorkspaceId}
                      onStartRoleSession={startRoleSession}
                      onOpenRole={(roleId) => {
                        selectCultivationRole?.(roleId)
                        selectSection('cultivation')
                      }}
                      onOpenAllRoles={() => {
                        selectCultivationRole?.(null)
                        selectSection('cultivation')
                      }}
                    />
                  )
                  if (isDay0EmptyOverview) {
                    return (
                      <div className={cx(uxSharedCss['wk-hq-overview-stack'])} data-hq-space="briefing">
                        {historyNotices}
                        <HqDispatchBar
                          t={t}
                          defaultRole={effectiveDefaultRole}
                          onDispatch={(roleId, prompt) => triggerRoleStarter(roleId, prompt, 'starter')}
                        />
                        <div className={cx(s['wk-hq-split'])}>
                          <div className={cx(s['wk-hq-stack'])}>
                            <HqDay0WelcomeDeck
                              t={t}
                              isSample={isSampleCharter}
                              onStartFirst={() => {
                                if (startRoleSession !== undefined) startRoleSession(viewerSeats.primarySeat, scopeWorkspaceId)
                                else returnToChat()
                              }}
                              onPreviewSample={() => { setSamplePreviewOpen(true) }}
                              onViewCharter={() => { selectSection('strategy') }}
                            />
                            <HqDay0TieredStarters
                              t={t}
                              isSample={isSampleCharter}
                              onLaunch={triggerCeoStarter}
                            />
                          </div>
                          <div className={cx(s['wk-hq-stack'])}>
                            {quickRolesRail}
                          </div>
                        </div>
                      </div>
                    )
                  }
                  const collapseStarters = formalSessionEntries.entries.length > 0 || pendingBadgeCount > 0
                  const starterGrid = <HqStarterGrid t={t} onLaunch={triggerCeoStarter} />
                  return (
                    <div className={cx(uxSharedCss['wk-hq-overview-stack'])} data-hq-space="briefing">
                      {isSampleCharter ? (
                        <HqDay0Banner t={t} onAskCeo={() => { triggerCeoStarter(t('hq.day0.askCeoPrompt'), 'day0') }} onViewCharter={() => { selectSection('strategy') }} />
                      ) : null}
                      <HqDispatchBar
                        t={t}
                        defaultRole={effectiveDefaultRole}
                        onDispatch={(roleId, prompt) => triggerRoleStarter(roleId, prompt, 'starter')}
                      />
                      <div className={cx(s['wk-hq-split'])}>
                        <div className={cx(s['wk-hq-stack'])}>
                          {viewerSeats.mode === 'multi-node' ? (
                            <>
                              <HqFourBucketsCard
                                t={t}
                                bucketFeedback={bucketFeedbackScope === 'overview' ? bucketFeedback : null}
                                bucketFeedbackTone={bucketFeedbackTone}
                                inboxProblem={inboxProblem}
                                collaborationLoading={collaborationLoading}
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
                              {openRuleProposals.length > 0 ? (
                                <section className={cx(s['wk-hq-block'])} data-hq-rule-proposals="">
                                  <div className={cx(s['wk-hq-block-head'])}>
                                    <div className={cx(s['wk-hq-block-title'])}>{t('hq.ruleProposals.title', { count: openRuleProposals.length })}</div>
                                  </div>
                                  <div className={cx(s['wk-hq-surface-list'])}>
                                    {openRuleProposals.slice(0, 5).map(record => (
                                      <div key={record.id} className={cx(s['wk-hq-hairline-row'], s['wk-hq-accent-brand'])} data-hq-rule-proposal={record.id}>
                                        <Tag tone="info">{isRoleId(record.targetRole) ? roleText(record.targetRole, 'short', t) : record.targetRole}</Tag>
                                        <span className={cx(s['wk-hq-row-label'])} title={record.expectation || record.title}>{record.expectation || record.title}</span>
                                        <Button
                                          size="sm"
                                          variant="primary"
                                          disabled={bucketBusyKey !== null}
                                          data-hq-rule-proposal-adopt={record.id}
                                          onClick={() => { void handleInlineRuleAdopt(record.id, record.targetRole) }}
                                        >
                                          {t('hq.ruleProposals.adoptInline')}
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => {
                                            if (isRoleId(record.targetRole)) selectCultivationRole?.(record.targetRole)
                                            selectSection('cultivation')
                                          }}
                                        >
                                          {t('hq.ruleProposals.detail')}
                                        </Button>
                                      </div>
                                    ))}
                                  </div>
                                </section>
                              ) : null}
                            </>
                          ) : (
                            <HqSinglePendingCard
                              t={t}
                              historyNotices={historyNotices}
                              pendingItems={pendingItems}
                              openRuleProposals={openRuleProposals}
                              effectiveHistoryLoading={effectiveHistoryLoading}
                              hqPendingBounded={hqPendingBounded}
                              byId={byId}
                              projectionsBySession={projectionsBySession}
                              primaryId={primaryId}
                              openSession={openSession}
                              bucketFeedback={bucketFeedbackScope === 'overview' ? bucketFeedback : null}
                              bucketFeedbackTone={bucketFeedbackTone}
                              bucketBusyKey={bucketBusyKey}
                              onAdoptRuleProposal={handleInlineRuleAdopt}
                              onOpenRuleProposal={(targetRole) => {
                                if (isRoleId(targetRole)) selectCultivationRole?.(targetRole)
                                selectSection('cultivation')
                              }}
                            />
                          )}
                          <HqInitiativesCard
                            t={t}
                            formalSessionEntries={formalSessionEntries}
                            projectionsBySession={projectionsOpt}
                            openSession={openSession}
                            onOpenArchive={() => { selectSection('ledger') }}
                          />
                        </div>
                        <div className={cx(s['wk-hq-stack'])}>
                          {quickRolesRail}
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
                      </div>
                    </div>
                  )
                },
              },
              {
                id: 'ledger',
                render: () => (
                  primarySession === undefined ? (
                    <div className={cx(s['wk-hq-empty'])} data-hq-space="outcomes" data-hq-zero-session="archive">
                      <h2 className={cx(s['wk-hq-section-title'])}>{t('hq.empty.archive.title')}</h2>
                      <p className={cx(uxSharedCss['wk-resource-summary'])}>{t('hq.empty.archive.body')}</p>
                      <Button size="sm" variant="primary" onClick={() => { selectSection('overview') }}>
                        {t('hq.empty.archive.cta')}
                      </Button>
                    </div>
                  ) : (
                    <HqArchiveReader
                      t={t}
                      sessionId={primarySession.id}
                      mode={outcomesSubTab}
                      onModeChange={setOutcomesSubTab}
                      pulseRevision={primaryPulseRevision}
                      readCatalog={readCatalog}
                      readLedger={readLedger}
                      listMotionDrafts={listMotionDrafts}
                      readMotionPreview={readMotionPreview}
                      readMotionFinalFull={readMotionFinalFull}
                      deliverablesFocusStore={deliverablesFocusStore}
                      openFinal={openFinal}
                      openMotion={openMotion}
                      onOpenCultivation={(filePath) => {
                        if (filePath !== undefined && filePath.trim() !== '') {
                          composeIntentStore?.publish({ filePath, target: 'hq' })
                        }
                        selectCultivationRole?.(viewerRole ?? effectiveDefaultRole)
                        selectSection('cultivation')
                      }}
                    />
                  )
                ),
              },
              {
                id: 'strategy',
                render: () => {
                  if (!hasCharterWorkspaceSurface) return (
                    <div className={cx(s['wk-hq-empty'])} data-hq-space="charter" data-hq-zero-session="charter">
                      <h2 className={cx(s['wk-hq-section-title'])}>{t('hq.empty.charter.title')}</h2>
                      <p className={cx(uxSharedCss['wk-resource-summary'])}>{t('hq.empty.charter.body')}</p>
                      <Button size="sm" variant="primary" onClick={() => { triggerCeoStarter(t('hq.day0.askCeoPrompt'), 'day0') }}>
                        {t('hq.empty.charter.cta')}
                      </Button>
                    </div>
                  )
                  return (
                    <div className={cx(s['wk-hq-charter-stack'])} data-hq-space="charter">
                      <HqCharterAndPolicyCards
                        t={t}
                        scopeKey={charterScopeKey}
                        charterLoaded={charterView.loaded}
                        activeCharter={charterView.charter}
                        activeCharterTruncated={charterView.charterTruncated}
                        activePolicyLines={charterView.policyLines}
                        activePolicyFileTruncated={charterView.policyFileTruncated}
                        activePolicyItemsTruncated={charterView.policyItemsTruncated}
                        complexPolicyLabels={charterView.complexPolicyLabels}
                        policyRawLines={charterView.policyRawLines}
                        editingCompany={editingCompany}
                        onToggleEditCompany={setEditingCompany}
                        onSaveCompanyIdentity={
                          saveCompanyIdentity !== undefined && charterWorkspacePath !== undefined
                            ? handleSaveCompanyIdentity
                            : undefined
                        }
                        onSavePolicyLine={
                          savePolicyLine !== undefined && charterWorkspacePath !== undefined
                            ? handleSavePolicyLine
                            : undefined
                        }
                        onDiscussPolicy={(roleId, prompt) => { triggerRoleStarter(roleId, prompt, 'starter') }}
                        onOpenRole={(roleId) => {
                          selectCultivationRole?.(roleId)
                          selectSection('cultivation')
                        }}
                        onTriggerStarter={triggerCeoStarter}
                      />
                      {primarySession !== undefined ? (
                        <section ref={strategySectionRef} className={cx(s['wk-hq-strategy-drawer'])} data-hq-strategy-section="">
                          <button
                            type="button"
                            className={cx(s['wk-hq-strategy-bar'])}
                            data-hq-strategy-toggle=""
                            aria-expanded={strategyExpanded}
                            onClick={() => { setStrategyExpanded(v => !v) }}
                          >
                            <span className={cx(s['wk-hq-strategy-bar-left'])}>
                              <span className={cx(s['wk-hq-card-title'])}>{t('strategy.drawerTitle')}</span>
                              <span className={cx(primitivesCss['wk-meta'], s['wk-hq-strategy-summary'])}>{startupSummaryText}</span>
                            </span>
                            <span className={cx(s['wk-hq-strategy-toggle-text'])}>
                              {strategyExpanded ? t('strategy.drawerCollapse') : t('strategy.drawerExpand')}
                            </span>
                          </button>
                          {strategyExpanded ? (
                            <div className={cx(s['wk-hq-strategy-body'])}>
                              <StrategyPanel
                                sessionId={primarySession.id}
                                useSessions={useSessions}
                                useTabInfo={hqTabInfo}
                                store={startupStore}
                                load={loadStartup}
                                save={saveStartup}
                                reset={resetStartup}
                                compact
                                defaultProductType={charterView.charter?.productType}
                                t={t}
                              />
                            </div>
                          ) : null}
                        </section>
                      ) : (
                        <div className={cx(s['wk-hq-zero-session-note'])} data-hq-charter-zero-session-note="">
                          <span className={cx(primitivesCss['wk-meta'])}>{t('hq.charter.zeroSessionNote')}</span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { startRoleSession?.(viewerSeats.primarySeat, scopeWorkspaceId) }}
                          >
                            {t('hq.empty.charter.cta')}
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                },
              },
              {
                id: 'cultivation',
                render: () => (
                  <div className={cx(s['wk-hq-roles-stack'])} data-hq-space="bench">
                    {requestedCultivationRole === null ? renderExecutiveWall(undefined) : renderExecutiveWall(requestedCultivationRole)}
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
                          renderInlineProfile={() => (
                            <HqRoleInlineProfile
                              t={t}
                              roleId={requestedCultivationRole}
                              sessionId={primarySession?.id}
                              readLedger={readLedger}
                              policyLines={charterView.policyLines}
                              onOpenCompanyLedger={() => { selectSection('strategy') }}
                              onReadMotionInArchive={(slug) => {
                                deliverablesFocusStore?.publish(slug)
                                selectSection('ledger')
                              }}
                            />
                          )}
                          t={t}
                        />
                      </div>
                    ) : null}
                    {requestedCultivationRole === null ? (
                      <div data-hq-rules-home="">
                        <HqRulesLibraryCard
                          t={t}
                          primarySeat={viewerSeats.primarySeat}
                          rulesFilterRole={rulesFilterRole}
                          setRulesFilterRole={setRulesFilterRole}
                          rulesFeedback={rulesFeedback}
                          setRulesFeedback={setRulesFeedback}
                          openRuleProposalsCount={rulesSummary.openRuleProposalsCount}
                          filteredRules={filteredRules}
                          rulesLoading={hqRulesData.loading}
                          rulesUnreadable={hqRulesData.unreadable}
                          rulesBusy={rulesBusy}
                          isRulesBusyRef={() => rulesBusyRef.current}
                          revokingSlug={rulesAction.kind === 'revoking' ? rulesAction.slug : null}
                          verifyingId={rulesAction.kind === 'verifying' ? rulesAction.recordId : null}
                          verifyEvidence={rulesAction.kind === 'verifying' ? rulesAction.evidence : ''}
                          verifyingBusy={rulesAction.kind === 'verifying' && rulesAction.busy}
                          setRulesAction={setRulesAction}
                          onTriggerEnact={triggerInlineEnact}
                          onOpenPendingProposals={() => {
                            const rolesWithPending = [...rulesSummary.pendingByRole.entries()].filter(([, count]) => count > 0)
                            const singleRole = rolesWithPending.length === 1 ? rolesWithPending[0]?.[0] : undefined
                            selectCultivationRole?.(singleRole ?? null)
                            selectSection('cultivation')
                          }}
                          onRevokeRule={handleRevokeRule}
                          onVerifyRule={handleVerifyRule}
                        />
                      </div>
                    ) : null}
                  </div>
                ),
              },
            ]
            const active = panels.find(panel => panel.id === section)
            return active === undefined ? null : <div className={cx(isArchiveActive && s['wk-hq-section-bleed'])} data-hq-section={section} id={`company-hq-segments-${section}-panel`}>{active.render()}</div>
          })()}
        </div>
      </div>
      <HqSourcePreviewDrawer
        t={t}
        kind={sourcePreviewKind}
        text={sourcePreviewKind === 'company'
          ? charterView.companyRawText
          : sourcePreviewKind === 'policy'
            ? charterView.policyRawText
            : sourcePreviewKind === 'startup'
              ? startupFaceForSummary?.loaded === true
                ? JSON.stringify(startupFaceForSummary.settings, null, 2)
                : t('strategy.summaryLoading')
              : null}
        sessionId={primarySession?.id}
        onClose={() => { setSourcePreviewKind(null) }}
        openWorkspaceFile={openWorkspaceFile}
      />
      <HqSamplePreviewModal
        t={t}
        open={samplePreviewOpen}
        onClose={() => { setSamplePreviewOpen(false) }}
        onTryCase={() => {
          setSamplePreviewOpen(false)
          triggerCeoStarter(t('hq.starter.signoff.prompt'), 'starter')
        }}
      />
      <HqQuickGuideModal
        t={t}
        open={quickGuideOpen}
        onClose={() => { setQuickGuideOpen(false) }}
        onPreviewSample={() => {
          setQuickGuideOpen(false)
          setSamplePreviewOpen(true)
        }}
        onStartFirst={() => {
          setQuickGuideOpen(false)
          if (startRoleSession !== undefined) startRoleSession(viewerSeats.primarySeat, scopeWorkspaceId)
          else returnToChat()
        }}
      />
      <HqStarterConflictModal
        t={t}
        open={starterConflict !== null}
        conflictSource={starterConflict?.source}
        onCancel={() => { dispatchUi({ type: 'set-starter-conflict', conflict: null }) }}
        onOverwrite={() => {
          const conflict = starterConflict
          dispatchUi({ type: 'set-starter-conflict', conflict: null })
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
