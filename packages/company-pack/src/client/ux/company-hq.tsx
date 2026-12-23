/**
 * Wave S3 全局「梦之队总部 / Dream Team HQ」（`sidebar.panellist` + `main`）：
 * 1) 集中承接跨会话公司总览、待办审批、台账成品与项目策略；
 * 2) 培养工坊使用 DSH 官方内嵌会话（`SessionProvider` + `renderFactorySlot('conversation.content', { variant: 'embedded' })`），
 *    彻底淘汰手写聊天气泡、`<textarea>` 与全局输入框 CSS 隐藏 hack。
 */
import '../contract/session-source.ts'
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { createSnapshotStore, type ObservableSnapshot, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { Button, Input, Modal, Pill, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {
  InjectFace,
  PropsLocale,
  PropsRenderFactories,
  PropsRenderSlots,
  PropsRuntime,
  SessionProviderComponent,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ISessions, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { UseSidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { CultivationContext } from '../../lib/cultivation/cultivation-context.ts'
import { roleLabel } from '../../lib/cultivation/cultivation.ts'
import {
  parseCompanyCharter,
  parsePolicyLinesWithMeta,
  summarizeCrossWorkspacePending,
  type CompanyCharterInfo,
  type PolicyLineSummary,
} from '../../lib/company/charter-docs.ts'
import { parseRoleInterfaceCard, type RoleInterfaceCard } from '../../lib/company/role-interface-card.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import {
  deriveFourBuckets,
  EMPTY_COLLABORATION_INBOX,
  parseCollaborationInbox,
  type CollaborationInboxSnapshot,
} from '../../lib/company/collaboration-inbox.ts'
import {
  EMPTY_COLLABORATION_PULSE,
  parseCollaborationPulse,
  type CollaborationPulseSnapshot,
} from '../../lib/company/collaboration-pulse.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { ASKS_CAP, attentionItemKey, mergeAttention, type LivePending } from '../../lib/presence/attention.ts'
import type { StartupField } from '../../lib/startup/startup-settings.ts'
import { asOptional } from '../../lib/shared/guards.ts'
import { isRoleId, ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole, resolveSessionEffectiveCwd } from '../../lib/delegation/delegation-tree.ts'
import { isValidDeliverableSlug } from '../../lib/accounting/signoff.ts'
import type { CompanyKey } from '../locales.ts'
import {
  HISTORY_PAGE_MESSAGES,
  historyCandidates,
  readPendingAcrossSessions,
  resolveAttentionOpenTarget,
  subagentHistoryTargets,
  type AttentionOpenTarget,
  type HistoryTarget,
  type PendingAcrossSessions,
  type SessionPageFace,
} from '../contract/attention-history.ts'
import {
  clearHiddenWorkshopSidebarRows,
  isWorkshopSessionTitle,
  registerEmbeddedWorkshopSession,
  syncHiddenWorkshopSidebarRows,
} from '../contract/workshop-sessions.ts'
import {
  adoptLine,
  CULTIVATION_CHANGED_EVENT,
  dutyCorrectLine,
  rejectLine,
  revokeLine,
  verifyLine,
  type CultivationActionsFactory,
} from '../contract/cultivation-actions.ts'
import type { CompanyToastSource } from './company-toast.tsx'
import type { InlineCoachingRequest } from './inline-coaching-overlay.tsx'
import { useViewerSeats, type ViewerSeatsStore } from '../contract/viewer-seats.ts'
import type { CultivationContextSources } from '../contract/cultivation-context-data.ts'
import {
  useCultivationFeedbackState,
  useCultivationPanelData,
  useCultivationRecordSummaries,
  workspaceLabelOf,
  type CultivationFiles,
  type CultivationFollowEvents,
  type WorkspaceTextRead,
} from '../contract/cultivation-data.ts'
import {
  COLLABORATION_INBOX_READ_LIMIT,
  COLLABORATION_PULSE_READ_LIMIT,
  INTERFACE_CARD_READ_LIMIT,
  POLICY_LINES_READ_LIMIT,
} from '../contract/read-limits.ts'
import { collectNonCompanySessionIds, deriveCompanySessionStage, expandArchivedSessionIds, filterLivePendingByWorkspace, isNonCompanyPreset, isSubagentEntry, mergeSessionProjectionValues, pickSelfSeatSession, readCompanyPulse, resolveRootSessionId, sessionCwdOf, useArchivedSessionSet, type ProjectionBag } from '../contract/workspace-text.ts'
import type { CompanyT } from '../locales.ts'
import { roleText } from '../roles.ts'
import { formatStartupOptionLabel, type SaveResult, type StrategyPanelProps } from '../contract/startup-types.ts'
import type { StartupStore } from '../contract/startup-store.ts'
import type { ComposeIntentStore } from '../contract/compose-intent-store.ts'
import type { DeliverablesFocusStore } from '../contract/deliverables-focus-store.ts'
import type {
  CultivationBoardProps,
  DeliverablesTabProps,
  HqDomainViews,
  LedgerTabProps,
} from '../contract/hq-views.ts'
import { SegmentedTabPanels } from '../contract/SegmentedTabPanels.tsx'
import { ATTENTION_KEYS, formatAttentionWhat } from '../contract/attention-format.ts'
import { ROLE_MARK, readPresetFromSnapshot } from '../contract/RoleBadge.tsx'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import primitivesCss from '../contract/primitives.module.css'
import s from './company-hq.module.css'
import uxSharedCss from './ux-shared.module.css'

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
    select(section) {
      if (store.getSnapshot() === section) return
      store.set(section)
    },
    selectCultivationRole(role) {
      if (cultivationRole.getSnapshot() === role) return
      cultivationRole.set(role)
    },
    requestFocus(target) {
      focusNonce += 1
      focusTarget.set({ target, nonce: focusNonce })
    },
    clearFocus() {
      if (focusTarget.getSnapshot() === null) return
      focusTarget.set(null)
    },
  }
}

/** 左侧全局导航图标 (`sidebar.panellist`)。 */
export function CompanyHqIcon({ size, active }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      data-company-hq-icon={active ? 'active' : 'idle'}
    >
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
export function HqCultivationConversationSlot({
  renderFactorySlot,
}: HqCultivationConversationSlotProps): ReactNode {
  // BUG-393：内嵌培养工坊永远以 `active` + `hero:false` 渲染，不复用顶层「选择工作区」Hero 阻断与动议模板行。
  // DSH 0.3.0：embedded 形态也要求 onWorkspaceSelected；本 occurrence 恒为 active（无 Hero），回调不会被调用。
  return renderFactorySlot('conversation.content', {
    variant: 'embedded',
    phase: 'active',
    hero: false,
    onWorkspaceSelected: async () => {},
  }, {
    slots: { views: FixedChatConversationView },
  })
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

type WorkshopState =
  | { readonly status: 'waiting' }
  | { readonly status: 'creating' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly scopeKey: string; readonly sessionId: SessionId; readonly reference: SessionReference }

interface WorkshopBoundSession {
  readonly rename?: (title: string) => Promise<unknown>
  readonly getSnapshot?: () => {
    readonly openState?: string
    readonly openError?: { readonly message?: string } | null
  }
}

function readWorkshopBoundSession(ref: SessionReference | undefined): WorkshopBoundSession | undefined {
  return (ref as { readonly binding?: { readonly session?: WorkshopBoundSession } } | undefined)?.binding?.session
}

function WorkshopRefReleaser({
  reference,
  mountedRefs,
  onRelease,
}: {
  readonly reference: SessionReference
  readonly mountedRefs: WeakSet<SessionReference>
  readonly onRelease: (ref: SessionReference) => void
}): null {
  useEffect(() => {
    mountedRefs.add(reference)
    return () => {
      mountedRefs.delete(reference)
      onRelease(reference)
    }
  }, [reference, mountedRefs, onRelease])
  return null
}

const hqTabInfo: UseSidebarRightTabInfo = () => ({
  tab: { id: 'company-hq-tab', contentId: COMPANY_HQ_PANEL_ID },
}) as unknown as ReturnType<UseSidebarRightTabInfo>

const CULTIVATION_STORAGE_PREFIX = 'dsh-company-hq-cultivation:'

function safeStorageGet(storageKey: string): string | null {
  if (typeof localStorage === 'undefined') return null
  try {
    return localStorage.getItem(storageKey)
  } catch {
    return null
  }
}

function safeStorageSet(storageKey: string, value: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(storageKey, value)
  } catch {
    // intentional-fallback: 存储配额受限/隐私模式时忽略写入。
  }
}

function safeStorageRemove(storageKey: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(storageKey)
  } catch {
    // intentional-fallback: 存储受限时忽略删除。
  }
}

function workshopStorageKey(mainSessionId: SessionId, roleId: RoleId): string {
  return `${CULTIVATION_STORAGE_PREFIX}${String(mainSessionId)}:${roleId}`
}

function readKnownCultivationIds(
  inMemory: ReadonlySet<string>,
  byId?: Readonly<Record<string, { readonly title?: unknown; readonly displayTitle?: unknown } | undefined>>,
): Set<string> {
  const ids = new Set<string>(inMemory)
  if (byId !== undefined) {
    for (const [id, entry] of Object.entries(byId)) {
      if (!entry) continue
      if (isWorkshopSessionTitle(entry.title) || isWorkshopSessionTitle(entry.displayTitle)) {
        ids.add(id)
      }
    }
  }
  if (typeof localStorage === 'undefined') return ids
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const storageKey = localStorage.key(i)
      if (storageKey !== null && storageKey.startsWith(CULTIVATION_STORAGE_PREFIX)) {
        const value = safeStorageGet(storageKey)
        if (value !== null && value !== '') ids.add(value)
      }
    }
  } catch {
    // intentional-fallback: localStorage 不可读时仅使用内存已知培养会话集合。
  }
  return ids
}

function sessionSummaryList(
  state: {
    readonly byId: Readonly<Record<string, {
      readonly id: SessionId
      readonly origin?: string
      readonly blank?: boolean
      readonly running?: boolean
      readonly updatedAt?: number
      readonly cwd?: string
      readonly title?: string
      readonly displayTitle?: string
      readonly projectionValues?: Readonly<Record<string, unknown>>
      readonly retainedBy?: { readonly mainView?: number }
    } | undefined>>
    readonly projectionsBySession?: Readonly<Record<string, { readonly values: Readonly<Record<string, unknown>> } | undefined>>
  },
  archivedIds: ReadonlySet<string>,
) {
  return Object.values(state.byId)
    .filter((entry): entry is NonNullable<typeof entry> => {
      if (!entry || entry.origin === 'subagent' || archivedIds.has(String(entry.id))) return false
      // BUG-812：duty-* 会话住独立 duty-workspace，不进入 HQ 主会话候选列表。
      if (isDutySessionId(String(entry.id))) return false
      const preset = state.projectionsBySession?.[entry.id]?.values.agentPreset ?? entry.projectionValues?.agentPreset
      return !isNonCompanyPreset(preset)
    })
    .toSorted((left, right) => {
      const blankOrder = (left.blank === true ? 1 : 0) - (right.blank === true ? 1 : 0)
      return blankOrder !== 0 ? blankOrder : (right.updatedAt ?? 0) - (left.updatedAt ?? 0)
    })
}

function pickPrimarySession<T extends { readonly id: SessionId; readonly retainedBy?: { readonly mainView?: number } }>(
  sessions: readonly T[],
  knownCultivationIds: ReadonlySet<string>,
  pinnedId: SessionId | undefined,
  activeMainRootId?: string,
): T | undefined {
  const nonCultivation = sessions.filter(s => !knownCultivationIds.has(String(s.id)))
  const pool = nonCultivation.length > 0 ? nonCultivation : sessions
  if (activeMainRootId !== undefined) {
    const activeRoot = pool.find(s => String(s.id) === activeMainRootId)
    if (activeRoot !== undefined) return activeRoot
  }
  const activeMain = pool.find(s => (s.retainedBy?.mainView ?? 0) > 0)
  if (activeMain !== undefined) return activeMain
  if (pinnedId !== undefined) {
    const pinned = pool.find(s => s.id === pinnedId)
    if (pinned !== undefined) return pinned
  }
  return pool[0]
}

function refSessionId(ref: { readonly sessionId?: SessionId }, fallback: SessionId): SessionId {
  return ref.sessionId ?? fallback
}

function isSignalAborted(sig: { readonly aborted: boolean }): boolean {
  return sig.aborted
}

function resolveOptionalHook<H>(hook: H | undefined, fallback: H): H {
  return hook ?? fallback
}

function scrollSectionIntoView(el: { scrollIntoView?: (arg?: ScrollIntoViewOptions) => void } | null): void {
  el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

function HqCultivationWorkshop({
  CultivationBoard,
  mainSessionId,
  cwd,
  viewerRole,
  byId,
  projectionsBySession,
  archivedSet,
  requestedRole,
  onSelectRole,
  sessions,
  cultivationFiles,
  cultivationActions,
  followEvents,
  contextSources,
  openContext,
  renderSlot,
  SessionProvider,
  isKnownCultivationSession,
  onCultivationSessionCreated,
  composeIntentStore,
  t,
}: {
  readonly CultivationBoard: ComponentType<CultivationBoardProps>
  readonly mainSessionId: SessionId | undefined
  readonly cwd: string | undefined
  readonly viewerRole: string | null
  readonly byId: Readonly<Record<string, { readonly projectionValues?: Readonly<Record<string, unknown>> } | undefined>>
  readonly projectionsBySession?: Readonly<Record<string, { readonly values: Readonly<Record<string, unknown>> } | undefined>>
  readonly archivedSet: ReadonlySet<string>
  readonly requestedRole?: RoleId | null | undefined
  readonly onSelectRole?: ((role: RoleId | null) => void) | undefined
  readonly sessions: ISessions
  readonly cultivationFiles: CultivationFiles
  readonly cultivationActions: CultivationActionsFactory
  readonly followEvents: CultivationFollowEvents
  readonly contextSources: (sessionId: SessionId) => CultivationContextSources
  readonly openContext: (
    sessionId: SessionId,
    context: CultivationContext,
  ) => Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: string }>
  readonly renderSlot: CompanyHqPageProps['renderSlot']
  readonly SessionProvider: SessionProviderComponent
  readonly isKnownCultivationSession: (id: SessionId) => boolean
  readonly onCultivationSessionCreated: (id: SessionId) => void
  readonly composeIntentStore?: ComposeIntentStore | undefined
  readonly t: CompanyT
}): ReactNode {
  const lang = t('meta.language') === 'en' ? 'en' : 'zh'
  const hasMainSession = mainSessionId !== undefined
  const effectiveSessionId = (mainSessionId ?? 'hq-none') as SessionId
  // BUG-453：无公司主会话时不传假 'hq-none' ID 触发后端 read/follow RPC 与轮询。
  const panelData = useCultivationPanelData(cultivationFiles, effectiveSessionId, { enabled: hasMainSession })
  const feedbackState = useCultivationFeedbackState(followEvents, effectiveSessionId, hasMainSession)
  const feedback = feedbackState.items
  const scopedSources = useMemo(() => contextSources(effectiveSessionId), [contextSources, effectiveSessionId])

  const [localRole, setLocalRole] = useState<RoleId | null>(null)
  const [startedSession, setStartedSession] = useState<string | undefined>(undefined)
  const [retryNonce, setRetryNonce] = useState(0)
  const [workshop, setWorkshop] = useState<WorkshopState>({ status: 'waiting' })
  const mountedRefsRef = useRef(new WeakSet<SessionReference>())
  const releasedRefsRef = useRef(new WeakSet<SessionReference>())
  const releaseWorkshopRefOnce = useCallback((targetRef: SessionReference | undefined): void => {
    if (targetRef === undefined) return
    if (releasedRefsRef.current.has(targetRef)) return
    releasedRefsRef.current.add(targetRef)
    try {
      targetRef.release()
    } catch {
      /* intentional-fallback: already released */
    }
  }, [])

  const isControlledRole = onSelectRole !== undefined
  const effectiveRole: string | null = isControlledRole
    ? (requestedRole ?? viewerRole)
    : (localRole ?? requestedRole ?? viewerRole)
  const effectiveRoleId: RoleId | null = effectiveRole !== null && isRoleId(effectiveRole) ? effectiveRole : null
  // 培养卡 2026-12-09 S1（座位机制）：工坊会话跟随**所选角色**，不再绑 viewerRole。
  // 培养动作（adopt / reject / verify / revoke）经该角色的工坊会话执行，host 角色闸
  // （认执行会话的 agentPreset）天然通过——host 零改动。药丸 ≠ 座位导致的「只读视角」随之消失。
  const workshopRoleId: RoleId | null = effectiveRoleId

  const hasCwd = cwd !== undefined && cwd.trim() !== ''
  const key = mainSessionId !== undefined && workshopRoleId !== null
    ? workshopStorageKey(mainSessionId, workshopRoleId)
    : null
  const startScopeKey = key ?? mainSessionId
  const effectScopeKey = `${String(mainSessionId ?? '')}:${cwd ?? ''}:${workshopRoleId ?? ''}:${String(retryNonce)}`
  const started = mainSessionId !== undefined && hasCwd && workshopRoleId !== null && startedSession === startScopeKey
  const rawStoredId = key === null ? null : safeStorageGet(key)
  const hasStoredKey = rawStoredId !== null && rawStoredId !== ''
  // 显式选中某角色（卡墙「培养」/ 深链 / 页内点选）= 用户已表态要培养这个人 ⇒ 工坊自动起，不再要他点「启动」。
  // 显式选角色（卡墙「培养」/ 深链 / 页内点选）= 用户已表态要培养这个人 ⇒ 工坊自动起一次。
  // 一次性武装：连接发生（含错误态）即解除——切主会话不静默重生（BUG-393 语义保留）；
  // 错误重试按钮重新武装。再次进入（卡墙 → 培养）随 requestedRole 变化重新武装。
  const [autoStartArmed, setAutoStartArmed] = useState(requestedRole !== null && requestedRole !== undefined)
  useEffect(() => { setAutoStartArmed(requestedRole !== null && requestedRole !== undefined) }, [requestedRole])
  const explicitRole = autoStartArmed
  const shouldConnect = workshopRoleId !== null
    && (started || (hasCwd && hasStoredKey && !archivedSet.has(rawStoredId)) || (hasCwd && explicitRole))
  // 工坊未就绪 ≠ 角色不对：就绪前动作面暂不可用（显示准备中），就绪后一律可写。
  const workshopReady = workshop.status === 'ready' && workshop.scopeKey === effectScopeKey
  // S1 座位回落：effectiveRole === viewerRole 时主会话本身就是合格座位（同角色 ⇒ host 闸等价过），
  // 工坊未起也能立规矩 / 采纳（默认视图零回归）；跨角色（药丸 ≠ 座位）必须等该角色的工坊就绪。
  const seatSessionId: SessionId | undefined = workshopReady
    ? workshop.sessionId
    : effectiveRole !== null && effectiveRole === viewerRole
      ? effectiveSessionId
      : undefined
  const actions = useMemo(
    () => (seatSessionId === undefined ? undefined : cultivationActions(seatSessionId)),
    [cultivationActions, seatSessionId],
  )
  const archivedSetRef = useRef(archivedSet)
  archivedSetRef.current = archivedSet
  const byIdRef = useRef(byId)
  byIdRef.current = byId
  const projectionsRef = useRef(projectionsBySession)
  projectionsRef.current = projectionsBySession
  const tRef = useRef(t)
  tRef.current = t
  const isKnownCultivationRef = useRef(isKnownCultivationSession)
  isKnownCultivationRef.current = isKnownCultivationSession

  const prevMainSessionRef = useRef<SessionId | undefined>(mainSessionId)
  useEffect(() => {
    setRetryNonce(0)
    setLocalRole(null)
    if (prevMainSessionRef.current !== undefined && prevMainSessionRef.current !== mainSessionId) {
      onSelectRole?.(null)
    }
    prevMainSessionRef.current = mainSessionId
  }, [mainSessionId, onSelectRole])

  useEffect(() => {
    const targetCwd = cwd
    if (mainSessionId === undefined || targetCwd === undefined || targetCwd.trim() === '' || workshopRoleId === null || !shouldConnect) {
      setWorkshop({ status: 'waiting' })
      return
    }
    const cancelState = { cancelled: false }
    const isCancelled = (): boolean => cancelState.cancelled
    let reference: SessionReference | undefined
    let releaseEmbedded: (() => void) | undefined
    const mountedRefs = mountedRefsRef.current
    const storageKey = workshopStorageKey(mainSessionId, workshopRoleId)
    // 武装一次性消费：startedSession 与手动启动同写——连接态在重渲染中保持稳定，
    // 切主会话后 started 复位 + armed 已清 ⇒ 不静默重生（BUG-393 语义保留）。
    setAutoStartArmed(false)
    setStartedSession(startScopeKey)
    setWorkshop({ status: 'creating' })

    const releaseRef = (targetRef: SessionReference | undefined): void => {
      if (targetRef === undefined) return
      if (targetRef === reference) reference = undefined
      releaseWorkshopRefOnce(targetRef)
    }

    const renameWorkshopSession = async (targetId: SessionId, ref?: SessionReference): Promise<void> => {
      const translate = tRef.current
      const workshopTitle = translate('hq.cultivationSessionTitle', { role: roleText(workshopRoleId, 'short', translate) })
      const managerRename = (sessions as { rename?: (id: SessionId, title: string) => Promise<unknown> }).rename
      if (typeof managerRename === 'function') {
        await Promise.resolve(managerRename.call(sessions, targetId, workshopTitle)).catch(() => { /* intentional-fallback: 重命名失败不阻断工坊 */ })
        return
      }
      const boundSession = readWorkshopBoundSession(ref)
      const sessionRename = boundSession?.rename
      if (typeof sessionRename === 'function') {
        await Promise.resolve(sessionRename.call(boundSession, workshopTitle)).catch(() => { /* intentional-fallback: 重命名失败不阻断工坊 */ })
      }
    }

    const open = async (targetId: SessionId, renameIfCreated: boolean): Promise<void> => {
      const nextRef = sessions.retain(targetId, { source: 'companyCultivation' })
      reference = nextRef
      await nextRef.ready
      if (isCancelled()) {
        if (renameIfCreated) await renameWorkshopSession(refSessionId(nextRef, targetId), nextRef)
        releaseRef(nextRef)
        return
      }
      const snap = readWorkshopBoundSession(nextRef)?.getSnapshot?.()
      if (snap?.openState === 'error') {
        throw new Error(snap.openError?.message ?? 'Session failed to open')
      }
      const readySessionId = refSessionId(nextRef, targetId)
      // 在写入 ready 前同步登记内嵌会话，避免子组件首帧短暂露出顶层指挥带。
      releaseEmbedded = registerEmbeddedWorkshopSession(readySessionId)
      if (renameIfCreated) void renameWorkshopSession(readySessionId, nextRef)
      setWorkshop({ status: 'ready', scopeKey: effectScopeKey, sessionId: readySessionId, reference: nextRef })
    }

    const run = async (): Promise<void> => {
      if (isKnownCultivationRef.current(mainSessionId)) {
        // BUG-1048：isKnownCultivationRef 分支打开失败时同样释放已 retain 的会话引用，防泄漏。
        try {
          await open(mainSessionId, false)
          return
        } catch (error) {
          releaseRef(reference)
          throw error
        }
      }
      const stored = safeStorageGet(storageKey)
      if (stored !== null && stored !== '') {
        const storedArchived = archivedSetRef.current.has(stored)
        const storedPreset = projectionsRef.current?.[stored as SessionId]?.values.agentPreset
          ?? byIdRef.current[stored as SessionId]?.projectionValues?.agentPreset
        const storedPresetOk = typeof storedPreset !== 'string' || storedPreset === '' || storedPreset === workshopRoleId
        if (storedArchived || !storedPresetOk) {
          // 清理失效 key 会把 hasStoredKey 翻成 false，提前标记本轮已接管建会话以免 useEffect 自我取消（BUG-453/482）。
          setStartedSession(storageKey)
          safeStorageRemove(storageKey)
        } else {
          try {
            await open(stored as SessionId, false)
            return
          } catch {
            releaseRef(reference)
            // BUG-348：卸载/切换后 `ready` 才 reject 时不再清 key、更不新建会话。
            if (cancelState.cancelled) return
            // BUG-534：清掉 stale key 会把 hasStoredKey 翻 false，须先标记本轮已接管创建以免 re-render 自取消。
            setStartedSession(storageKey)
            safeStorageRemove(storageKey)
          }
        }
      }
      const created = await sessions.create({
        cwd: targetCwd,
        agentPreset: workshopRoleId,
      })
      const hasManagerRename = typeof (sessions as { rename?: unknown }).rename === 'function'
      const ensureOrphanNamed = async (): Promise<void> => {
        if (hasManagerRename) {
          await renameWorkshopSession(created)
          return
        }
        const orphanRef = sessions.retain(created, { source: 'companyCultivation' })
        try {
          await orphanRef.ready
          await renameWorkshopSession(refSessionId(orphanRef, created), orphanRef)
        } catch {
          /* intentional-fallback: 取消后清理重命名失败不阻断返回 */
        } finally {
          try { orphanRef.release() } catch { /* intentional-fallback: already released */ }
        }
      }
      if (isCancelled()) {
        // BUG-482 & BUG-484：创建期已取消时不写 localStorage 也不进当前登记表，但仍命名后释放，避免留下「未命名」根会话。
        await ensureOrphanNamed()
        return
      }
      if (hasManagerRename) void renameWorkshopSession(created)
      try {
        await open(created, !hasManagerRename)
      } catch (error) {
        releaseRef(reference)
        if (isCancelled()) {
          if (!hasManagerRename) await ensureOrphanNamed()
          return
        }
        setStartedSession(storageKey)
        safeStorageRemove(storageKey)
        throw error
      }
      if (isCancelled()) return
      safeStorageSet(storageKey, String(created))
      onCultivationSessionCreated(created)
    }

    run().catch((error: unknown) => {
      if (isCancelled()) return
      setWorkshop({ status: 'error', message: error instanceof Error ? error.message : String(error) })
    })

    return () => {
      cancelState.cancelled = true
      releaseEmbedded?.()
      if (reference !== undefined && !mountedRefs.has(reference)) {
        releaseRef(reference)
      }
    }
  }, [
    sessions,
    mainSessionId,
    hasCwd,
    cwd,
    workshopRoleId,
    shouldConnect,
    retryNonce,
    effectScopeKey,
    onCultivationSessionCreated,
    releaseWorkshopRefOnce,
    startScopeKey,
  ])

  return (
    <div className={cx(s['wk-hq-cultivation-split'])}>
      <div className={cx(s['wk-hq-cultivation-board'])}>
        {mainSessionId === undefined ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.cultivationWaiting')}</div>
        ) : (
          <>
            {actions === undefined && effectiveRoleId !== null && workshop.status !== 'error' ? (
              <div className={cx(s['wk-hq-readonly-banner'])} data-hq-cultivation-preparing="">
                <span className={cx(primitivesCss['wk-meta'])}>
                  {t('hq.cultivationPreparingSeat', { role: roleText(effectiveRoleId, 'short', t) })}
                </span>
              </div>
            ) : null}
            <CultivationBoard
              language={lang}
              intentScope="hq"
              defaultCollapseJournal
              viewerRole={effectiveRole}
              viewerLabel={effectiveRole === null ? null : roleText(effectiveRole, 'label', t, roleLabel(effectiveRole))}
              workspaceLabel={workspaceLabelOf(cwd)}
              recordsProblem={panelData.recordsProblem}
              roleLabel={role => roleText(role, 'label', t, roleLabel(role))}
              journalRows={panelData.journalRows}
              records={panelData.records}
              brokenRecords={panelData.brokenRecords}
              unexpandedRecords={panelData.unexpandedRecords}
              feedback={feedback}
              feedbackReachable={feedbackState.reachable}
              actions={actions}
              onRefresh={panelData.refresh}
              contextSources={scopedSources}
              currentSessionId={mainSessionId}
              teammate={false}
              composeIntentStore={composeIntentStore}
              openContext={context => openContext(mainSessionId, context)}
            />
          </>
        )}
      </div>
      <section className={cx(s['wk-hq-cultivation-chat'])} aria-label={t('hq.tab.cultivation')}>
        {mainSessionId === undefined ? (
          <div className={cx(s['wk-hq-cultivation-empty'])}>
            <p className={cx(s['wk-hq-subtitle'])}>{t('hq.cultivationWaiting')}</p>
          </div>
        ) : !hasCwd ? (
          <div className={cx(s['wk-hq-cultivation-empty'])}>
            <p className={cx(s['wk-hq-subtitle'])}>{t('hq.cultivationMissingCwd')}</p>
          </div>
        ) : workshopRoleId === null ? (
          <div className={cx(s['wk-hq-cultivation-empty'])}>
            <p className={cx(s['wk-hq-subtitle'])}>{t('hq.cultivationWaiting')}</p>
          </div>
        ) : workshop.status === 'ready' && workshop.scopeKey === effectScopeKey ? (
          <>
            <SessionProvider session={workshop.reference}>
              {renderSlot(COMPANY_HQ_CULTIVATION_SLOT, {})}
            </SessionProvider>
            <WorkshopRefReleaser
              reference={workshop.reference}
              mountedRefs={mountedRefsRef.current}
              onRelease={releaseWorkshopRefOnce}
            />
          </>
        ) : workshop.status === 'creating' ? (
          <div className={cx(s['wk-hq-cultivation-empty'])}>
            <p className={cx(s['wk-hq-subtitle'])}>{t('hq.cultivationCreating')}</p>
          </div>
        ) : workshop.status === 'error' ? (
          <div className={cx(s['wk-hq-cultivation-empty'])}>
            <p className={cx(primitivesCss['wk-error'])}>{workshop.message}</p>
            <Button size="sm" variant="outline" onClick={() => { setAutoStartArmed(true); setRetryNonce(n => n + 1) }}>
              {t('hq.cultivationStart')}
            </Button>
          </div>
        ) : (
          <div className={cx(s['wk-hq-cultivation-empty'])}>
            <span className={cx(uxSharedCss['wk-role-avatar'])} data-role={workshopRoleId}>{roleText(workshopRoleId, 'short', t)}</span>
            <div className={cx(s['wk-hq-card-title'])}>{t('hq.cultivationWorkshopTitle')}</div>
            <p className={cx(s['wk-hq-subtitle'])}>{t('hq.cultivationWorkshopHint')}</p>
            <Button size="sm" variant="primary" onClick={() => { setStartedSession(startScopeKey) }}>
              {t('hq.cultivationStart')}
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}

const STARTER_MOTIONS: ReadonlyArray<{
  readonly id: 'mrd' | 'deadline' | 'signoff'
  readonly titleKey: CompanyKey
  readonly descKey: CompanyKey
  readonly promptKey: CompanyKey
}> = [
  { id: 'mrd', titleKey: 'hq.starter.mrd.title', descKey: 'hq.starter.mrd.desc', promptKey: 'hq.starter.mrd.prompt' },
  { id: 'deadline', titleKey: 'hq.starter.deadline.title', descKey: 'hq.starter.deadline.desc', promptKey: 'hq.starter.deadline.prompt' },
  { id: 'signoff', titleKey: 'hq.starter.signoff.title', descKey: 'hq.starter.signoff.desc', promptKey: 'hq.starter.signoff.prompt' },
]

function noopUseCultivationRole<S>(sel: (value: RoleId | null) => S): S {
  return sel(null)
}

function noopUseHqFocus<S>(sel: (value: HqFocusIntent | null) => S): S {
  return sel(null)
}

function isPlainEnterKey(event: { readonly key: string; readonly nativeEvent: KeyboardEvent }): boolean {
  return event.key === 'Enter' && !event.nativeEvent.isComposing && Reflect.get(event.nativeEvent, 'keyCode') !== 229
}

interface WorkspaceItemFace {
  readonly workspaceId?: unknown
  readonly sessionIds?: readonly unknown[] | undefined
}

const EMPTY_WORKSPACE_ITEMS: readonly WorkspaceItemFace[] = []

/** 读工作区清单：HQ 直渲染/单测可能不提供 `useWorkspaces`，缺省空表而不是崩溃。 */
function useWorkspaceItems(hook: unknown): readonly WorkspaceItemFace[] {
  if (typeof hook !== 'function') return EMPTY_WORKSPACE_ITEMS
  const select = hook as (sel: (state: { readonly items?: readonly WorkspaceItemFace[] }) => unknown) => unknown
  const items = select(state => state.items ?? EMPTY_WORKSPACE_ITEMS)
  return Array.isArray(items) ? items as readonly WorkspaceItemFace[] : EMPTY_WORKSPACE_ITEMS
}

/** 梦之队全局总部主面板（`main` keyed 槽；W3 960px 居中旗舰布局）。 */
export function CompanyHqPage(props: CompanyHqPageProps): ReactNode {
  const {
    t,
    useHqSection,
    useWorkspaces,
    useAttentionItems,
    selectSection,
    selectCultivationRole,
    clearHqFocus,
    returnToChat,
    openSession,
    startRoleSession,
    openRoleProfile,
    startStarterMotion,
    openMotion,
    useSessions,
    sessions,
    cultivationFiles,
    cultivationActions,
    followEvents,
    readLedger,
    readCatalog,
    readCompanyDoc,
    readPolicyLines,
    readWorkspaceFile,
    workspaceFileExists,
    contextSources,
    openContext,
    openFinal,
    openWorkspaceFile,
    openInlineCoaching,
    toastSource,
    pageHistory,
    startupStore,
    loadStartup,
    saveStartup,
    resetStartup,
    composeIntentStore,
    deliverablesFocusStore,
    viewerSeatsStore,
    renderSlot,
    SessionProvider,
    views: { CultivationBoard, DeliverablesTab, LedgerTab, StrategyPanel },
  } = props

  const useCultivationRole = resolveOptionalHook(props.useCultivationRole, noopUseCultivationRole)
  const useHqFocus = resolveOptionalHook(props.useHqFocus, noopUseHqFocus)
  const section = useHqSection(value => value)
  const requestedCultivationRole = useCultivationRole(value => value)
  const hqFocus = useHqFocus(value => value)
  const strategySectionRef = useRef<HTMLElement | null>(null)
  const viewerSeats = useViewerSeats(viewerSeatsStore)
  // null = 尚未有上一帧：首次挂载就落在本页且带受控角色时也算一次「切入」，必须滚。
  const livePendingItems = useAttentionItems(value => value)
  const archivedSet = useArchivedSessionSet(useWorkspaces)
  const workspaceItems = useWorkspaceItems(useWorkspaces)
  const byId = useSessions(state => state.byId)
  const projectionsBySession = useSessions(state => state.projectionsBySession)
  // BUG-563/621：归档只记父会话 id，仅真实子代理沿父链一起退出 HQ 的会话/角色/待办视图。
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
  const activeMainRootId = useMemo(() => {
    for (const row of byIdValues) {
      if (row === undefined) continue
      const retained: { readonly mainView?: number } | undefined = asOptional(row.retainedBy)
      if ((retained?.mainView ?? 0) <= 0) continue
      if (knownCultivationIds.has(row.id) || isDutySessionId(String(row.id))) continue
      const rootId = resolveRootSessionId(byId, row.id, projectionsBySession)
      if (rootId !== undefined) return rootId
    }
    return undefined
  }, [byId, projectionsBySession, knownCultivationIds, byIdValues])
  const primarySession = pickPrimarySession(rawSummaryList, knownCultivationIds, pinnedSessionIdRef.current, activeMainRootId)
  if (primarySession !== undefined && !knownCultivationIds.has(primarySession.id) && !isDutySessionId(String(primarySession.id))) {
    pinnedSessionIdRef.current = primarySession.id
  }
  const primaryCwd = primarySession?.cwd
  // BUG-594：从会话工具栏点「项目策略」打开 HQ 时自动把 [data-hq-strategy-section] 滚入视口并消费一次聚焦意图；切离策略页即清理陈旧意图。
  useEffect(() => {
    if (hqFocus?.target !== 'strategy-panel') return
    if (section !== 'strategy') {
      clearHqFocus?.()
      return
    }
    const target = strategySectionRef.current
    if (target === null) return
    scrollSectionIntoView(target)
    clearHqFocus?.()
  }, [section, hqFocus?.nonce, hqFocus?.target, primarySession?.id, clearHqFocus])

  // BUG-547/565：HQ 已锚定 primarySession，其工作区必须随「以此角色开会」一起下发，
  // 否则主视图停在异盘时会新开在错误工作区；零工作区由 S3 守卫阻止清空主视图。
  const primaryWorkspaceId = useMemo(() => {
    if (primarySession === undefined) return undefined
    const id = primarySession.id
    const hit = workspaceItems.find(item => item.sessionIds?.some(sid => String(sid) === id))
    return typeof hit?.workspaceId === 'string' ? hit.workspaceId : undefined
  }, [workspaceItems, primarySession])
  // BUG-563：活体待办按 HQ 主会话工作区收口，异盘条目不进本盘 HQ（工作区未知时不做假过滤）。
  // 主会话缺席时用当前 mainView 会话的 cwd 兜底锚定；两者都无 = 工作区未知，fail-closed 不展示活体待办。
  const mainViewCwd = useMemo(() => {
    for (const row of byIdValues) {
      if (row === undefined) continue
      if (isDutySessionId(row.id)) continue
      const retained: { readonly mainView?: number } | undefined = asOptional(row.retainedBy)
      if ((retained?.mainView ?? 0) <= 0) continue
      const resolvedCwd = sessionCwdOf(byId, row.id)
      if (typeof resolvedCwd === 'string' && resolvedCwd !== '') return resolvedCwd
    }
    return undefined
  }, [byId, byIdValues])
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
  const roleStatusMap = useMemo(() => {
    const status = new Map<RoleId, 'running' | 'active' | 'ready'>()
    for (const roleId of ROLE_IDS) status.set(roleId, 'ready')
    for (const item of byIdValues) {
      if (item === undefined || isDutySessionId(item.id) || expandedArchivedSet.has(item.id) || knownCultivationIds.has(item.id)) continue
      const isSubagent = isSubagentEntry(item.id, item, byId, projectionsBySession)
      if (isSubagent && !item.running) continue
      const effectiveCwd = isSubagent ? resolveSessionEffectiveCwd(item.id, byId) : item.cwd
      if (primaryCwd !== undefined) {
        if (isSubagent) {
          if (effectiveCwd !== primaryCwd) continue
        } else if (effectiveCwd !== undefined && effectiveCwd !== primaryCwd) {
          continue
        }
      }
      const preset = resolveSessionDisplayRole(item.id, { byId, projectionsBySession })
      if (typeof preset === 'string' && isRoleId(preset)) {
        const current = status.get(preset) ?? 'ready'
        if (item.running) status.set(preset, 'running')
        else if (!isSubagent && current === 'ready') status.set(preset, 'active')
      }
    }
    return status
  }, [byId, byIdValues, expandedArchivedSet, knownCultivationIds, primaryCwd, projectionsBySession])
  const [historyState, setHistoryState] = useState<PendingAcrossSessions>({
    items: [],
    asksCapped: 0,
    scanned: 0,
    failed: 0,
    window: 'none',
  })
  const primaryId = primarySession?.id
  // BUG-864：Bucket 3 同事建议必须由 viewerSeats.self 对应本地席位会话采纳/拒绝。
  const selfSessionId = useMemo(() => {
    const self = viewerSeats.self
    if (self === undefined) return undefined
    const matches = rawSummaryList.filter((row) => {
      const rootId = resolveRootSessionId(byId, row.id, projectionsBySession)
      if (rootId !== String(row.id)) return false
      const preset = projectionsBySession[row.id]?.values.agentPreset ?? row.projectionValues?.agentPreset
      return preset === self
    })
    // BUG-892：primaryCwd 已知时不回退到别的 cwd 的 self 会话（跨工作区投递采纳/拒绝命令）。
    return pickSelfSeatSession(matches, primaryCwd)?.id
  }, [byId, primaryCwd, projectionsBySession, rawSummaryList, viewerSeats.self])
  const effectiveHqSessionId = (primaryId ?? 'hq-none') as SessionId
  // 轻量规矩摘要加载器：仅扫 `cultivation/records`（零 6 路 journal RPC），同步驱动规矩库与高管规矩数。
  // 2026-12-09：高管班子卡墙搬到 cultivation 页后，生效规矩数在该页展示；overview 不再消费这份摘要。
  const hqRulesData = useCultivationRecordSummaries(cultivationFiles, effectiveHqSessionId, {
    enabled: primaryId !== undefined && (section === 'strategy' || section === 'cultivation'),
  })
  const [charterState, setCharterState] = useState<{
    readonly scopeKey: string
    readonly charter: CompanyCharterInfo | null
    readonly policyLines: readonly PolicyLineSummary[]
    readonly policyFileTruncated: boolean
    readonly policyItemsTruncated: boolean
    readonly loaded: boolean
  }>({ scopeKey: '', charter: null, policyLines: [], policyFileTruncated: false, policyItemsTruncated: false, loaded: false })
  const [charterRefreshTick, setCharterRefreshTick] = useState(0)
  const [rulesFilterRole, setRulesFilterRole] = useState<RoleId | 'all'>('all')
  const [revokingSlug, setRevokingSlug] = useState<string | null>(null)
  const [verifyingId, setVerifyingId] = useState<string | null>(null)
  const [verifyEvidence, setVerifyEvidence] = useState('')
  const [verifyingBusy, setVerifyingBusy] = useState(false)
  const [rulesFeedback, setRulesFeedback] = useState<string | null>(null)

  const charterScopeKey = `${String(primaryId ?? '')}::${primaryCwd ?? ''}`
  const [interfaceCards, setInterfaceCards] = useState<Readonly<Partial<Record<RoleId, RoleInterfaceCard>>>>({})
  const [collaborationInbox, setCollaborationInbox] = useState<CollaborationInboxSnapshot>(EMPTY_COLLABORATION_INBOX)
  const [collaborationPulse, setCollaborationPulse] = useState<CollaborationPulseSnapshot>(EMPTY_COLLABORATION_PULSE)
  const [correctingConsultId, setCorrectingConsultId] = useState<string | null>(null)
  const [correctionDraft, setCorrectionDraft] = useState('')
  const [rejectingSuggestionId, setRejectingSuggestionId] = useState<string | null>(null)
  const [rejectDraft, setRejectDraft] = useState('')
  const [requestingSignoffRole, setRequestingSignoffRole] = useState<RoleId | null>(null)
  const [signoffSlugDraft, setSignoffSlugDraft] = useState('')
  const [signoffLineDraft, setSignoffLineDraft] = useState('')
  const [signoffSummaryDraft, setSignoffSummaryDraft] = useState('')
  const [bucketBusyKey, setBucketBusyKey] = useState<string | null>(null)
  const [bucketFeedback, setBucketFeedback] = useState<string | null>(null)
  const [interfaceRefreshTick, setInterfaceRefreshTick] = useState(0)
  const [inboxProblem, setInboxProblem] = useState<'truncated' | 'unreadable' | null>(null)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onChanged = (): void => { setInterfaceRefreshTick(v => v + 1) }
    window.addEventListener(CULTIVATION_CHANGED_EVENT, onChanged)
    window.addEventListener('focus', onChanged)
    return () => {
      window.removeEventListener(CULTIVATION_CHANGED_EVENT, onChanged)
      window.removeEventListener('focus', onChanged)
    }
  }, [])
  useEffect(() => {
    if (viewerSeats.mode !== 'multi-node' || primaryId === undefined) return
    setInterfaceRefreshTick(v => v + 1)
    const timer = setInterval(() => { setInterfaceRefreshTick(v => v + 1) }, 5000)
    return () => { clearInterval(timer) }
  }, [primaryId, section, viewerSeats.mode])
  useEffect(() => {
    if (viewerSeats.mode !== 'multi-node' || primaryId === undefined || readWorkspaceFile === undefined) {
      setInterfaceCards({})
      setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
      setCollaborationPulse(EMPTY_COLLABORATION_PULSE)
      setInboxProblem(null)
      return
    }
    const controller = new AbortController()
    void Promise.all([
      Promise.all(
        ROLE_IDS.map(async (roleId) => {
          const res = await readWorkspaceFile(primaryId, `${RUN_BUNDLE_PATHS.kb}/${roleId}/interface.md`, INTERFACE_CARD_READ_LIMIT, controller.signal)
            .catch(() => ({ ok: false as const, reason: 'read-failed' }))
          return [roleId, res.ok && res.eof ? parseRoleInterfaceCard(res.text) : null] as const
        }),
      ),
      readWorkspaceFile(primaryId, RUN_BUNDLE_PATHS.collaborationInbox, COLLABORATION_INBOX_READ_LIMIT, controller.signal)
        .catch(() => ({ ok: false as const, reason: 'read-failed' })),
      readWorkspaceFile(primaryId, RUN_BUNDLE_PATHS.collaborationPulse, COLLABORATION_PULSE_READ_LIMIT, controller.signal)
        .catch(() => ({ ok: false as const, reason: 'read-failed' })),
    ]).then(async ([entries, inboxRes, pulseRes]) => {
      if (controller.signal.aborted) return
      const next: Partial<Record<RoleId, RoleInterfaceCard>> = {}
      for (const [roleId, card] of entries) {
        if (card !== null) next[roleId] = card
      }
      setInterfaceCards(next)
      if (inboxRes.ok && inboxRes.eof) {
        setCollaborationInbox(parseCollaborationInbox(inboxRes.text))
        setInboxProblem(null)
      } else if (inboxRes.ok) {
        setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
        setInboxProblem('truncated')
      } else if (inboxRes.reason.startsWith('read-denied:') && workspaceFileExists !== undefined) {
        // The client reader folds every failure into `read-denied`; only a real
        // existence probe can tell a missing inbox (normal) from a too-large or
        // unreadable file that must surface an alert instead of empty buckets.
        let exists = false
        try {
          exists = await workspaceFileExists(primaryId, RUN_BUNDLE_PATHS.collaborationInbox, controller.signal)
        } catch {
          exists = false
        }
        // BUG-828：异步探测期间切换工作区已 abort，不得把新工作区收件箱清空或误标 unreadable。
        if (isSignalAborted(controller.signal)) return
        setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
        setInboxProblem(exists ? 'unreadable' : null)
      } else if (inboxRes.reason.startsWith('read-denied:')) {
        // Legacy prop shape (tests/older compositions) has no probe; keep the
        // historical missing-file meaning rather than alarming on every render.
        setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
        setInboxProblem(null)
      } else {
        setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
        setInboxProblem('unreadable')
      }
      setCollaborationPulse(pulseRes.ok && pulseRes.eof ? parseCollaborationPulse(pulseRes.text) : EMPTY_COLLABORATION_PULSE)
    })
    return () => { controller.abort() }
  }, [charterScopeKey, interfaceRefreshTick, primaryId, readWorkspaceFile, viewerSeats.mode, workspaceFileExists])
  const mountedRef = useRef(true)
  const revokingRef = useRef(false)
  const verifyingRef = useRef(false)
  const bucketBusyRef = useRef(false)
  const activeScopeRef = useRef(charterScopeKey)
  activeScopeRef.current = charterScopeKey
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  useEffect(() => {
    revokingRef.current = false
    verifyingRef.current = false
    bucketBusyRef.current = false
    setBucketBusyKey(null)
    setBucketFeedback(null)
    setCorrectingConsultId(null)
    setCorrectionDraft('')
    setRejectingSuggestionId(null)
    setRejectDraft('')
    setRequestingSignoffRole(null)
    setSignoffSlugDraft('')
    setSignoffLineDraft('')
    setSignoffSummaryDraft('')
    setRulesFeedback(null)
    setRevokingSlug(null)
    setVerifyingId(null)
    setVerifyEvidence('')
    setVerifyingBusy(false)
  }, [charterScopeKey])
  // 回到首页或底牌页签、或浏览器重获焦点时刷新底牌与红线，确保用户盘上修改 company.md / policy-lines.md 后立即生效。
  useEffect(() => {
    if (section === 'overview' || section === 'strategy') {
      setCharterRefreshTick(v => v + 1)
    }
  }, [section])
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onFocus = (): void => { setCharterRefreshTick(v => v + 1) }
    window.addEventListener('focus', onFocus)
    return () => { window.removeEventListener('focus', onFocus) }
  }, [])
  useEffect(() => {
    if (primaryId === undefined || (readCompanyDoc === undefined && readPolicyLines === undefined)) {
      setCharterState({
        scopeKey: charterScopeKey,
        charter: null,
        policyLines: [],
        policyFileTruncated: false,
        policyItemsTruncated: false,
        loaded: true,
      })
      return
    }
    const controller = new AbortController()
    setCharterState(prev => (
      prev.scopeKey === charterScopeKey && prev.loaded
        ? prev
        : {
          scopeKey: charterScopeKey,
          charter: null,
          policyLines: [],
          policyFileTruncated: false,
          policyItemsTruncated: false,
          loaded: false,
        }
    ))
    void Promise.all([
      readCompanyDoc !== undefined
        ? readCompanyDoc(primaryId, controller.signal).catch(() => ({ ok: false as const, reason: 'read-failed' }))
        : Promise.resolve({ ok: false as const, reason: 'unavailable' }),
      readPolicyLines !== undefined
        ? readPolicyLines(primaryId, controller.signal).catch(() => ({ ok: false as const, reason: 'read-failed' }))
        : Promise.resolve({ ok: false as const, reason: 'unavailable' }),
    ]).then(([companyRes, policyRes]) => {
      if (controller.signal.aborted) return
      const parsedPolicy = policyRes.ok ? parsePolicyLinesWithMeta(policyRes.text) : { items: [], truncated: false }
      setCharterState({
        scopeKey: charterScopeKey,
        charter: companyRes.ok ? parseCompanyCharter(companyRes.text) : null,
        policyLines: parsedPolicy.items,
        policyFileTruncated: policyRes.ok && !policyRes.eof,
        policyItemsTruncated: policyRes.ok && parsedPolicy.truncated,
        loaded: true,
      })
    })
    return () => { controller.abort() }
  }, [charterScopeKey, charterRefreshTick, primaryId, readCompanyDoc, readPolicyLines])

  const charterLoaded = charterState.scopeKey === charterScopeKey && charterState.loaded
  const activeCharter = charterLoaded ? charterState.charter : null
  const activePolicyLines = charterLoaded ? charterState.policyLines : []
  const activePolicyFileTruncated = charterLoaded && charterState.policyFileTruncated
  const activePolicyItemsTruncated = charterLoaded && charterState.policyItemsTruncated
  const workspaceLabel = workspaceLabelOf(primaryCwd ?? mainViewCwd)
  const activeRulesByRole = useMemo(() => {
    const counts = new Map<RoleId, number>()
    for (const r of ROLE_IDS) counts.set(r, 0)
    for (const rec of hqRulesData.records ?? []) {
      if (rec.status === 'adopted' && rec.revokedAt === undefined && isRoleId(rec.targetRole)) {
        counts.set(rec.targetRole, (counts.get(rec.targetRole) ?? 0) + 1)
      }
    }
    return counts
  }, [hqRulesData.records])
  const allActiveRules = useMemo(
    () => (hqRulesData.records ?? []).filter(rec => rec.status === 'adopted' && rec.revokedAt === undefined),
    [hqRulesData.records],
  )
  const openRuleProposalsCount = useMemo(
    () => (hqRulesData.records ?? []).filter(rec => rec.status === 'open').length,
    [hqRulesData.records],
  )
  // 培养卡 S2：卡墙每卡的「待你批」数（open 记录按目标角色计），让老板不点进去也知道哪位有事。
  const pendingByRole = useMemo(() => {
    const counts = new Map<RoleId, number>()
    for (const rec of hqRulesData.records ?? []) {
      if (rec.status === 'open' && isRoleId(rec.targetRole)) {
        counts.set(rec.targetRole, (counts.get(rec.targetRole) ?? 0) + 1)
      }
    }
    return counts
  }, [hqRulesData.records])
  const triggerInlineEnact = useCallback((defaultRole?: RoleId) => {
    if (primaryId === undefined) return
    const targetRole = defaultRole ?? viewerSeats.primarySeat
    if (openInlineCoaching !== undefined) {
      openInlineCoaching({ sessionId: primaryId, defaultRole: targetRole })
      return
    }
    selectCultivationRole?.(targetRole)
    selectSection('cultivation')
  }, [openInlineCoaching, primaryId, selectCultivationRole, selectSection, viewerSeats.primarySeat])

  const handleRevokeRule = useCallback(async (roleId: string, slug: string): Promise<void> => {
    if (primaryId == null || revokingRef.current || revokingSlug !== null) return
    const capturedScope = charterScopeKey
    revokingRef.current = true
    setRevokingSlug(`${roleId}:${slug}`)
    setRulesFeedback(null)
    try {
      const outcome = await cultivationActions(primaryId).run(revokeLine(slug, roleId))
      if (!mountedRef.current || activeScopeRef.current !== capturedScope) return
      revokingRef.current = false
      setRevokingSlug(null)
      if (outcome.ok) {
        if (typeof window === 'undefined') hqRulesData.refresh()
        toastSource?.notify(t('coaching.undoneToast'), 'success')
      } else {
        setRulesFeedback(outcome.text)
      }
    } catch (error) {
      if (!mountedRef.current || activeScopeRef.current !== capturedScope) return
      revokingRef.current = false
      setRevokingSlug(null)
      setRulesFeedback(error instanceof Error ? error.message : String(error))
    }
  }, [charterScopeKey, cultivationActions, hqRulesData, primaryId, revokingSlug, t, toastSource])

  const handleVerifyRule = useCallback(async (recordId: string, roleId: string, evidence: string): Promise<void> => {
    if (primaryId == null || verifyingRef.current || verifyingBusy) return
    const trimmed = evidence.trim()
    if (trimmed === '') {
      setRulesFeedback(t('hq.rules.verifyEvidenceRequired'))
      return
    }
    const capturedScope = charterScopeKey
    verifyingRef.current = true
    setVerifyingBusy(true)
    setRulesFeedback(null)
    try {
      const outcome = await cultivationActions(primaryId).run(verifyLine(recordId, 'pass', trimmed, roleId))
      if (!mountedRef.current || activeScopeRef.current !== capturedScope) return
      verifyingRef.current = false
      setVerifyingBusy(false)
      if (outcome.ok) {
        setVerifyingId(null)
        setVerifyEvidence('')
        if (typeof window === 'undefined') hqRulesData.refresh()
        toastSource?.notify(outcome.text, 'success')
      } else {
        setRulesFeedback(outcome.text)
      }
    } catch (error) {
      if (!mountedRef.current || activeScopeRef.current !== capturedScope) return
      verifyingRef.current = false
      setVerifyingBusy(false)
      setRulesFeedback(error instanceof Error ? error.message : String(error))
    }
  }, [charterScopeKey, cultivationActions, hqRulesData, primaryId, t, toastSource, verifyingBusy])
  const prevPrimaryIdRef = useRef<SessionId | undefined>(primaryId)
  useEffect(() => {
    if (prevPrimaryIdRef.current !== undefined && prevPrimaryIdRef.current !== primaryId) {
      selectCultivationRole?.(null)
    }
    prevPrimaryIdRef.current = primaryId
  }, [primaryId, selectCultivationRole])
  // BUG-409：把已订阅的主会话投影透传给 HQ 内嵌的 DeliverablesTab / LedgerTab，确保 companySessionPulse 失效刷新生效；
  // 同形支持上游 UseProjection 二参 selector 重载与按 key 回退（projectionsBySession → primarySession.projectionValues）。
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
    if (primaryId === undefined) return { targets: [] as readonly HistoryTarget[], idsKey: '', pulseKey: '', total: 0, capped: 0 }
    const candidates = historyCandidates(
      byId,
      primaryId,
      20,
      excludedSessionIds,
    )
    const ids = [...new Set(candidates.ok ? [primaryId, ...candidates.ids] : [primaryId])]
      .filter(id => !excludedSessionIds.has(id))
    const subTargets = subagentHistoryTargets(
      byId,
      projectionsBySession,
      ids,
      excludedSessionIds,
    )
    const targets: HistoryTarget[] = [...ids, ...subTargets]
    const targetIds = targets.map(target => (typeof target === 'string' ? target : target.id))
    const liveProjections = projectionsBySession as
      | Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>>
      | undefined
    const pulseSig = targetIds.map((id) => {
      const pulse = readCompanyPulse(
        mergeSessionProjectionValues(
          liveProjections?.[id]?.values,
          byId[id as SessionId]?.projectionValues,
        ),
      )
      return `${id}:${String(pulse?.revision ?? 0)}`
    }).join('\n')
    return {
      targets,
      idsKey: targetIds.join('\n'),
      pulseKey: pulseSig,
      total: candidates.ok ? candidates.total : 0,
      capped: candidates.ok ? candidates.capped : 0,
    }
  }, [byId, primaryId, projectionsBySession, excludedSessionIds])

  const lastIdsKeyRef = useRef<string>('')
  useEffect(() => {
    const targets = historyScan.targets
    const idsChanged = lastIdsKeyRef.current !== historyScan.idsKey
    lastIdsKeyRef.current = historyScan.idsKey
    if (targets.length === 0 || pageHistory === undefined) {
      setHistoryState({ items: [], asksCapped: 0, scanned: 0, failed: 0, window: 'none' })
      return
    }
    if (idsChanged) {
      setHistoryState({ items: [], asksCapped: 0, scanned: 0, failed: 0, window: 'none' })
    }
    const controller = new AbortController()
    void readPendingAcrossSessions(pageHistory, targets, controller.signal)
      .then((rebuilt) => {
        if (!isSignalAborted(controller.signal)) setHistoryState(rebuilt)
      })
      .catch(() => {
        if (!isSignalAborted(controller.signal)) {
          setHistoryState({ items: [], asksCapped: 0, scanned: 0, failed: targets.length, window: 'none' })
        }
      })
    return () => { controller.abort() }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- targets identity is encoded in historyScan.idsKey
  }, [historyScan.idsKey, historyScan.pulseKey, pageHistory])

  const pendingItems = useMemo(
    () => mergeAttention(scopedLivePendingItems, historyState.items).filter(
      item => item.kind !== 'completion' && !excludedSessionIds.has(item.jumpTo),
    ),
    [scopedLivePendingItems, historyState.items, excludedSessionIds],
  )
  const fourBuckets = useMemo(
    () => deriveFourBuckets({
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
    }),
    [collaborationInbox, pendingItems, t, viewerSeats.mode, viewerSeats.self],
  )
  const runBucketAction = useCallback(async (
    key: string,
    command: string,
    targetSessionId: SessionId | undefined = primaryId,
  ): Promise<Awaited<ReturnType<ReturnType<typeof cultivationActions>['run']>> | undefined> => {
    if (!targetSessionId || bucketBusyRef.current || bucketBusyKey !== null) return undefined
    const capturedScope = charterScopeKey
    bucketBusyRef.current = true
    setBucketBusyKey(key)
    setBucketFeedback(null)
    let outcome: Awaited<ReturnType<ReturnType<typeof cultivationActions>['run']>>
    try {
      outcome = await cultivationActions(targetSessionId).run(command)
    } catch (error) {
      // BUG-1047：统一捕获治理动作 RPC 拒绝并写入 bucketFeedback，杜绝静默吞错与 unhandled rejection。
      if (mountedRef.current && activeScopeRef.current === capturedScope) {
        setBucketFeedback(error instanceof Error ? error.message : String(error))
      }
      return undefined
    } finally {
      if (mountedRef.current && activeScopeRef.current === capturedScope) {
        bucketBusyRef.current = false
        setBucketBusyKey(null)
      }
    }
    if (!mountedRef.current || activeScopeRef.current !== capturedScope) return undefined
    return outcome
  }, [bucketBusyKey, charterScopeKey, cultivationActions, primaryId])
  const handleDutyCorrect = useCallback(async (consultId: string): Promise<void> => {
    if (!primaryId || bucketBusyRef.current || bucketBusyKey !== null) return
    const text = correctionDraft.trim()
    if (text === '') return
    const outcome = await runBucketAction(`correct:${consultId}`, dutyCorrectLine(consultId, text))
    if (outcome === undefined) return
    if (!outcome.ok) {
      setBucketFeedback(outcome.text)
      return
    }
    setCorrectingConsultId(null)
    setCorrectionDraft('')
    setBucketFeedback(t('hq.fourBuckets.correctSent'))
    setInterfaceRefreshTick(v => v + 1)
  }, [bucketBusyKey, correctionDraft, primaryId, runBucketAction, t])
  const handleSuggestionAdopt = useCallback(async (recordId: string): Promise<void> => {
    const targetSessionId = viewerSeats.mode === 'multi-node' ? selfSessionId : primaryId
    if (targetSessionId === undefined) {
      setBucketFeedback(t('toast.cultivationNeedSession'))
      return
    }
    const outcome = await runBucketAction(`adopt:${recordId}`, adoptLine(recordId), targetSessionId)
    if (outcome === undefined) return
    setBucketFeedback(outcome.text)
    if (outcome.ok) setInterfaceRefreshTick(v => v + 1)
  }, [primaryId, runBucketAction, selfSessionId, t, viewerSeats.mode])
  const handleSuggestionReject = useCallback(async (recordId: string): Promise<void> => {
    if (bucketBusyRef.current || bucketBusyKey !== null) return
    const targetSessionId = viewerSeats.mode === 'multi-node' ? selfSessionId : primaryId
    if (targetSessionId === undefined) {
      setBucketFeedback(t('toast.cultivationNeedSession'))
      return
    }
    const lang = t('meta.language') === 'en' ? 'en' : 'zh'
    const draft = rejectLine(recordId, rejectDraft, lang)
    if (!draft.ok) {
      setBucketFeedback(draft.problem.message)
      return
    }
    const outcome = await runBucketAction(`reject:${recordId}`, draft.line, targetSessionId)
    if (outcome === undefined) return
    if (!outcome.ok) {
      setBucketFeedback(outcome.text)
      return
    }
    setRejectingSuggestionId(null)
    setRejectDraft('')
    setInterfaceRefreshTick(v => v + 1)
  }, [bucketBusyKey, primaryId, rejectDraft, runBucketAction, selfSessionId, t, viewerSeats.mode])
  const handleRequestSignoff = useCallback(async (roleId: RoleId): Promise<void> => {
    if (!primaryId || bucketBusyRef.current || bucketBusyKey !== null) return
    const line = signoffLineDraft.trim()
    const summary = signoffSummaryDraft.trim()
    if (line === '' || summary === '') return
    // BUG-829 / BUG-1051：阻止签字线/摘要里的 ::、--slug= 与 \r/\n/\0 劫持后续命令解析与外发 notice。
    if (line.includes('::') || line.includes('--slug=') || /[\r\n\u0000]/.test(line) || /[\r\n\u0000]/.test(summary)) {
      setBucketFeedback(t('hq.requestSignoff.invalidLine'))
      return
    }
    const slug = signoffSlugDraft.trim()
    if (slug !== '' && !isValidDeliverableSlug(slug)) {
      setBucketFeedback(t('hq.requestSignoff.invalidSlug'))
      return
    }
    const slugFlag = slug === '' ? '' : ` --slug=${slug}`
    const outcome = await runBucketAction(
      `signoff:${roleId}`,
      `/deliverables request-signoff ${roleId} ${line}${slugFlag} :: ${summary}`,
    )
    if (outcome === undefined) return
    setBucketFeedback(outcome.text)
    if (outcome.ok) {
      setRequestingSignoffRole(null)
      setSignoffSlugDraft('')
      setSignoffLineDraft('')
      setSignoffSummaryDraft('')
    }
  }, [bucketBusyKey, primaryId, runBucketAction, signoffLineDraft, signoffSlugDraft, signoffSummaryDraft, t])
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
  const hqPendingBounded = (historyScan.capped > 0 && historyScan.total > 0)
    || historyState.asksCapped > 0
    || historyState.failed > 0
    || historyState.window === 'some'
  const triggerCeoStarter = useCallback((prompt: string): void => {
    const scopeOpts = primaryWorkspaceId === undefined ? undefined : { workspaceId: primaryWorkspaceId }
    const status = startStarterMotion?.(viewerSeats.primarySeat, prompt, scopeOpts)
    if (status === 'draft-blocked') setStarterConflict({ roleId: viewerSeats.primarySeat, prompt, ...scopeOpts })
  }, [primaryWorkspaceId, startStarterMotion, viewerSeats.primarySeat])
  const onCultivationSessionCreated = useCallback(
    (createdId: SessionId) => {
      createdCultivationIdsRef.current.add(String(createdId))
      setCreatedCount(c => c + 1)
    },
    [],
  )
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
  // 培养卡 S2（走查修正 2026-12-10）：未选角色 = 只有卡墙。带培养意图的 fallback 深链
  // （成品页 / 消息下在无浮层仓时 openHq('cultivation')，不带 roleId）不能落在卡墙上失去表单——
  // 意图在场 ⇒ 自动落到当前会话角色的专页（compose 在那里消费意图并预填）。
  const [intentTick, setIntentTick] = useState(0)
  useEffect(() => {
    if (composeIntentStore === undefined) return
    return composeIntentStore.subscribe(() => { setIntentTick(v => v + 1) })
  }, [composeIntentStore])
  useEffect(() => {
    if (requestedCultivationRole !== null || viewerRole === null) return
    const intent = composeIntentStore?.get() ?? null
    if (intent === null || (intent.filePath === undefined && intent.messageId === undefined)) return
    selectCultivationRole?.(viewerRole)
  }, [intentTick, requestedCultivationRole, viewerRole, composeIntentStore, selectCultivationRole])

  const formalSessionEntries = useMemo(() => {
    const entries: Array<{
      readonly item: (typeof sessionList)[number]
      readonly stage: ReturnType<typeof deriveCompanySessionStage>
    }> = []
    let hiddenCasual = 0
    const liveProjections = projectionsBySession as
      | Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>>
      | undefined
    for (const item of sessionList) {
      if (item.blank === true) continue
      const liveValues = liveProjections?.[item.id]?.values
      const summaryValues = item.projectionValues
      // BUG-1049：复用 mergeSessionProjectionValues，防止 liveValues 中的 undefined 键覆盖摘要投影。
      const values = mergeSessionProjectionValues(liveValues, summaryValues)
      const stage = deriveCompanySessionStage(values)
      if (stage !== 'normal' || item.running === true) {
        entries.push({ item, stage })
      } else {
        hiddenCasual += 1
      }
    }
    return { entries, hiddenCasual }
  }, [sessionList, projectionsBySession])

  // 2026-12-09：要务页签自带待拍板数角标——页签名自己就说明「有 N 件事等你」。
  // 历史窗口被截断（hqPendingBounded）时只报下限，不假装精确。
  const pendingBadgeCount = viewerSeats.mode === 'multi-node' ? fourBuckets.actionableCount : pendingItems.length
  const pendingBadgeText = hqPendingBounded
    ? t('hq.tab.pendingBadgeBounded', { count: pendingBadgeCount })
    : t('hq.tab.pendingBadge', { count: pendingBadgeCount })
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

  return (
    <div className={cx(s['wk-hq-page'])} data-company-hq="">
      <header className={cx(s['wk-hq-header'])} data-window-drag="">
        <div className={cx(s['wk-hq-header-inner'])}>
          <div className={cx(s['wk-hq-header-nav'])}>
            <Button
              size="sm"
              variant="ghost"
              className={cx(s['wk-hq-back'])}
              data-hq-back=""
              onClick={returnToChat}
            >
              {t('hq.returnToChat')}
            </Button>
          </div>
          <div className={cx(s['wk-hq-header-title'])}>
            <h1 className={cx(s['wk-hq-title'])}>{t('hq.title')}</h1>
            <div className={cx(s['wk-hq-header-meta'])}>
              <p className={cx(s['wk-hq-subtitle'])}>{t('hq.subtitle')}</p>
              {workspaceLabel !== null ? (
                <span className={cx(primitivesCss['wk-meta'], s['wk-hq-workspace-pill'])} data-hq-workspace-focus="">
                  {t('hq.workspaceFocus', { workspace: workspaceLabel })}
                </span>
              ) : null}
              {crossWsPending.pendingCount > 0 ? (
                <span data-hq-cross-ws-notice="">
                  <Tag tone="warning">
                    {t('hq.crossWsPending', {
                      workspaces: crossWsPending.otherWorkspaces,
                      count: crossWsPending.pendingCount,
                    })}
                  </Tag>
                </span>
              ) : null}
            </div>
          </div>
          <div className={cx(primitivesCss['wk-tablist-scroll'], s['wk-hq-tablist-scroll'])}>
            <SegmentedTabs<HqSection>
              size="sm"
              className={cx(s['wk-hq-tabs'])}
              label={t('hq.title')}
              value={section}
              onChange={selectSection}
              items={[
                { value: 'overview', label: overviewTabLabel, id: 'company-hq-segments-overview', panelId: 'company-hq-segments-overview-panel' },
                { value: 'ledger', label: t('hq.tab.ledger'), id: 'company-hq-segments-ledger', panelId: 'company-hq-segments-ledger-panel' },
                { value: 'strategy', label: t('hq.tab.strategy'), id: 'company-hq-segments-strategy', panelId: 'company-hq-segments-strategy-panel' },
                { value: 'cultivation', label: t('hq.tab.cultivation'), id: 'company-hq-segments-cultivation', panelId: 'company-hq-segments-cultivation-panel' },
              ]}
            />
          </div>
        </div>
      </header>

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
                  const starterGrid = (
                    <div className={cx(s['wk-hq-starter-grid'])}>
                      {STARTER_MOTIONS.map(item => (
                        <article key={item.id} className={cx(s['wk-hq-starter-card'])} data-hq-starter-card={item.id}>
                          <div className={cx(s['wk-hq-starter-title'])}>{t(item.titleKey)}</div>
                          <p className={cx(s['wk-hq-starter-desc'])}>{t(item.descKey)}</p>
                          <div className={cx(s['wk-hq-starter-foot'])}>
                            <Button
                              size="sm"
                              variant="outline"
                              data-hq-starter-launch={item.id}
                              onClick={() => { triggerCeoStarter(t(item.promptKey)) }}
                            >
                              {t('hq.startersLaunch')}
                            </Button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )
                  const historyNotices = (
                    <>
                      {historyScan.capped > 0 && historyScan.total > 0 && (
                        <div className={cx(primitivesCss['wk-meta'])}>{t('attention.candidatesCapped', { count: historyScan.capped })}</div>
                      )}
                      {historyState.asksCapped > 0 && (
                        <div className={cx(primitivesCss['wk-meta'])}>{t('attention.asksCapped', { count: historyState.asksCapped, limit: ASKS_CAP })}</div>
                      )}
                      {historyState.failed > 0 && (
                        <div className={cx(primitivesCss['wk-error'])}>
                          {historyState.failed === 1
                            ? t('attention.historyFailedOne')
                            : t('attention.historyFailed', { count: historyState.failed })}
                        </div>
                      )}
                      {historyState.window === 'some' && (
                        <div className={cx(primitivesCss['wk-meta'])}>{t('attention.historyWindow', { count: HISTORY_PAGE_MESSAGES })}</div>
                      )}
                    </>
                  )
                  return (
                    <div className={cx(uxSharedCss['wk-hq-overview-stack'])} data-hq-space="briefing">
                      {activeCharter?.isSample === true ? (
                        <section className={cx(s['wk-hq-day0-banner'])} data-hq-day0-banner="">
                          <div className={cx(s['wk-hq-day0-copy'])}>
                            <div className={cx(s['wk-hq-day0-head'])}>
                              <Tag tone="info">{t('hq.day0.badge')}</Tag>
                              <span className={cx(s['wk-hq-card-title'])}>{t('hq.day0.title')}</span>
                            </div>
                            <p className={cx(primitivesCss['wk-meta'])}>{t('hq.day0.body')}</p>
                          </div>
                          <div className={cx(s['wk-hq-day0-actions'])}>
                            <Button
                              size="sm"
                              variant="primary"
                              data-hq-day0-ask-ceo=""
                              onClick={() => { triggerCeoStarter(t('hq.day0.askCeoPrompt')) }}
                            >
                              {t('hq.day0.askCeo')}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              data-hq-day0-view-charter=""
                              onClick={() => { selectSection('strategy') }}
                            >
                              {t('hq.day0.viewCharter')}
                            </Button>
                          </div>
                        </section>
                      ) : null}
                      <div className={cx(s['wk-hq-grid'])}>
                        {viewerSeats.mode === 'multi-node' ? (
                          <section className={cx(s['wk-hq-card'])} data-hq-pending="" data-hq-four-buckets="">
                            <div className={cx(s['wk-hq-card-title'])}>{t('hq.fourBuckets.title')}</div>
                            {bucketFeedback !== null ? (
                              <p className={cx(uxSharedCss['wk-signoff-error'])} role="status">{bucketFeedback}</p>
                            ) : null}
                            {inboxProblem !== null ? (
                              <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert" data-hq-inbox-problem={inboxProblem}>
                                {t('hq.fourBuckets.inboxProblem')}
                              </p>
                            ) : null}
                            {historyNotices}
                            <div data-hq-bucket="pending-questions">
                              <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket1')}</div>
                              {fourBuckets.pendingQuestions.length === 0 ? (
                                <div className={cx(s['wk-hq-empty'])}>{t('hq.fourBuckets.bucket1Empty')}</div>
                              ) : (
                                <div className={cx(s['wk-hq-list'])}>
                                  {fourBuckets.pendingQuestions.map(item => (
                                    <div key={item.key} className={cx(s['wk-hq-row'])}>
                                      <Tag tone="warning">{item.fromSeat ?? t('hq.fourBuckets.bucket1')}</Tag>
                                      <span className={cx(s['wk-hq-row-label'])} title={item.summary}>{item.summary}</span>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => {
                                          openSession(resolveAttentionOpenTarget(
                                            {
                                              jumpTo: item.dutySessionId,
                                              ...(item.targetSession === undefined ? {} : { targetSession: item.targetSession }),
                                            },
                                            byId,
                                            projectionsBySession,
                                            primaryId,
                                          ))
                                        }}
                                      >
                                        {t('hq.openSession')}
                                      </Button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div data-hq-bucket="duty-answered">
                              <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket2')}</div>
                              <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket2Note')}</div>
                              {fourBuckets.dutyAnswered.length === 0 ? (
                                <div className={cx(s['wk-hq-empty'])}>{t('hq.fourBuckets.bucket2Empty')}</div>
                              ) : (
                                <div className={cx(s['wk-hq-list'])}>
                                  {fourBuckets.dutyAnswered.map((item) => {
                                    const isCorrecting = correctingConsultId === item.consultId
                                    const statusKey: CompanyKey = item.status === 'corrected'
                                      ? 'hq.fourBuckets.bucket2Status.corrected'
                                      : item.status === 'owner-answered'
                                        ? 'hq.fourBuckets.bucket2Status.owner'
                                        : item.status === 'failed'
                                          ? 'hq.fourBuckets.bucket2Status.failed'
                                          : 'hq.fourBuckets.bucket2Status.tier1'
                                    // BUG-893：失败时把 diagnostic 摆在前面，别被 promptSummary 盖住。
                                    const summary = item.status === 'failed'
                                      ? item.replySummary || item.promptSummary || item.dutySessionId
                                      : item.promptSummary || item.replySummary || item.dutySessionId
                                    return (
                                      <div key={item.consultId} className={cx(s['wk-hq-rule-entry'])}>
                                        <div className={cx(s['wk-hq-row'])}>
                                          <Tag tone={item.status === 'corrected' ? 'info' : 'outline'}>{t(statusKey)}</Tag>
                                          <span className={cx(s['wk-hq-row-label'])} title={summary}>{summary}</span>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => { openSession(item.dutySessionId as SessionId) }}
                                          >
                                            {t('hq.openSession')}
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            data-hq-duty-correct-toggle={item.consultId}
                                            onClick={() => {
                                              if (isCorrecting) {
                                                setCorrectingConsultId(null)
                                                setCorrectionDraft('')
                                              } else {
                                                setCorrectingConsultId(item.consultId)
                                                setCorrectionDraft(item.correctionText ?? '')
                                              }
                                            }}
                                          >
                                            {t('hq.fourBuckets.correctSend')}
                                          </Button>
                                        </div>
                                        {isCorrecting ? (
                                          <div className={cx(s['wk-hq-rule-verify-form'])}>
                                            <Input
                                              value={correctionDraft}
                                              onChange={(e) => { setCorrectionDraft(e.target.value) }}
                                              placeholder={t('hq.fourBuckets.correctPlaceholder')}
                                              data-hq-duty-correct-input={item.consultId}
                                              disabled={bucketBusyKey !== null}
                                              onKeyDown={(e) => {
                                                if (isPlainEnterKey(e)) {
                                                  e.preventDefault()
                                                  void handleDutyCorrect(item.consultId)
                                                }
                                              }}
                                            />
                                            <Button
                                              size="sm"
                                              variant="primary"
                                              disabled={bucketBusyKey !== null || correctionDraft.trim() === ''}
                                              data-hq-duty-correct-send={item.consultId}
                                              onClick={() => { void handleDutyCorrect(item.consultId) }}
                                            >
                                              {t('hq.fourBuckets.correctSend')}
                                            </Button>
                                          </div>
                                        ) : null}
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                              {fourBuckets.corrections.length > 0 ? (
                                <div className={cx(s['wk-hq-list'])} data-hq-received-corrections="">
                                  <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.correctionsReceived')}</div>
                                  {fourBuckets.corrections.map(item => (
                                    <div key={item.hubMessageId} className={cx(s['wk-hq-row'])}>
                                      <Tag tone="info">{isRoleId(item.fromSeat) ? roleText(item.fromSeat, 'short', t) : item.fromSeat}</Tag>
                                      <span className={cx(s['wk-hq-row-label'])} title={item.text}>{item.text}</span>
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                            <div data-hq-bucket="suggestions">
                              <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket3')}</div>
                              {fourBuckets.colleagueSuggestions.length === 0 ? (
                                <div className={cx(s['wk-hq-empty'])}>{t('hq.fourBuckets.bucket3Empty')}</div>
                              ) : (
                                <div className={cx(s['wk-hq-list'])}>
                                  {fourBuckets.colleagueSuggestions.map((item) => {
                                    const isRejecting = rejectingSuggestionId === item.localRecordId
                                    const statusKey: CompanyKey = item.status === 'adopted'
                                      ? 'hq.fourBuckets.suggestionStatus.adopted'
                                      : item.status === 'rejected'
                                        ? 'hq.fourBuckets.suggestionStatus.rejected'
                                        : 'hq.fourBuckets.suggestionStatus.open'
                                    const fromLabel = isRoleId(item.fromSeat) ? roleText(item.fromSeat, 'short', t) : item.fromSeat
                                    return (
                                      <div key={item.suggestionId} className={cx(s['wk-hq-rule-entry'])}>
                                        <div className={cx(s['wk-hq-row'])}>
                                          <Tag tone="outline">{fromLabel}</Tag>
                                          {item.chairmanPinned ? (
                                            <span data-hq-chairman-pinned="">
                                              <Tag tone="info">{t('hq.fourBuckets.chairmanPinned')}</Tag>
                                            </span>
                                          ) : null}
                                          <Tag tone={item.status === 'open' ? 'warning' : item.status === 'adopted' ? 'success' : 'outline'}>
                                            {t(statusKey)}
                                          </Tag>
                                          <span className={cx(s['wk-hq-row-label'])} title={item.body ? `${item.expectation}\n${item.body}` : item.expectation}>
                                            {item.expectation}
                                          </span>
                                          {item.status === 'open' ? (
                                            <>
                                              <Button
                                                size="sm"
                                                variant="primary"
                                                disabled={bucketBusyKey !== null}
                                                data-hq-suggestion-adopt={item.localRecordId}
                                                onClick={() => { void handleSuggestionAdopt(item.localRecordId) }}
                                              >
                                                {t('hq.fourBuckets.adopt')}
                                              </Button>
                                              <Button
                                                size="sm"
                                                variant="ghost"
                                                disabled={bucketBusyKey !== null}
                                                data-hq-suggestion-reject-toggle={item.localRecordId}
                                                onClick={() => {
                                                  if (isRejecting) {
                                                    setRejectingSuggestionId(null)
                                                    setRejectDraft('')
                                                  } else {
                                                    setRejectingSuggestionId(item.localRecordId)
                                                    setRejectDraft('')
                                                  }
                                                }}
                                              >
                                                {t('hq.fourBuckets.reject')}
                                              </Button>
                                            </>
                                          ) : null}
                                        </div>
                                        {isRejecting ? (
                                          <div className={cx(s['wk-hq-rule-verify-form'])}>
                                            <Input
                                              value={rejectDraft}
                                              onChange={(e) => { setRejectDraft(e.target.value) }}
                                              placeholder={t('hq.fourBuckets.rejectPlaceholder')}
                                              data-hq-suggestion-reject-input={item.localRecordId}
                                              disabled={bucketBusyKey !== null}
                                              onKeyDown={(e) => {
                                                if (isPlainEnterKey(e)) {
                                                  e.preventDefault()
                                                  void handleSuggestionReject(item.localRecordId)
                                                }
                                              }}
                                            />
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              disabled={bucketBusyKey !== null || rejectDraft.trim() === ''}
                                              data-hq-suggestion-reject={item.localRecordId}
                                              onClick={() => { void handleSuggestionReject(item.localRecordId) }}
                                            >
                                              {t('hq.fourBuckets.rejectConfirm')}
                                            </Button>
                                          </div>
                                        ) : null}
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                            <div data-hq-bucket="signoffs">
                              <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket4')}</div>
                              {fourBuckets.signoffRequests.length === 0 ? (
                                <div className={cx(s['wk-hq-empty'])}>{t('hq.fourBuckets.bucket4Empty')}</div>
                              ) : (
                                <div className={cx(s['wk-hq-list'])}>
                                  {fourBuckets.signoffRequests.map((item) => {
                                    const fromLabel = isRoleId(item.fromSeat) ? roleText(item.fromSeat, 'short', t) : item.fromSeat
                                    const label = item.deliverableSlug ? `[${item.deliverableSlug}] ${item.line}: ${item.summary}` : `${item.line}: ${item.summary}`
                                    return (
                                      <div key={item.requestId} className={cx(s['wk-hq-row'])}>
                                        <Tag tone="outline">{fromLabel}</Tag>
                                        <span className={cx(s['wk-hq-row-label'])} title={label}>{label}</span>
                                        {item.status === 'open' ? (
                                          <Button
                                            size="sm"
                                            variant="primary"
                                            data-hq-signoff-open={item.requestId}
                                            onClick={() => {
                                              const slugTag = item.deliverableSlug ? `[deliverable: ${item.deliverableSlug}] ` : ''
                                              const requestTag = `[signoff-request: ${item.requestId}] `
                                              triggerCeoStarter(
                                                `${requestTag}${slugTag}${item.line}: ${item.summary} (${fromLabel})\n${t('hq.fourBuckets.signoffPrefillInstruction')}`,
                                              )
                                            }}
                                          >
                                            {t('hq.fourBuckets.signoffOpen')}
                                          </Button>
                                        ) : (
                                          <Tag tone="success">{t('hq.fourBuckets.signoffDecided')}</Tag>
                                        )}
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                              {fourBuckets.outboundSignoffs.length > 0 ? (
                                <div data-hq-outbound-signoffs="">
                                  <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.outboundSignoffsHeading')}</div>
                                  <div className={cx(s['wk-hq-list'])}>
                                    {fourBuckets.outboundSignoffs.map((item) => {
                                      const toLabel = isRoleId(item.toSeat) ? roleText(item.toSeat, 'short', t) : item.toSeat
                                      const base = item.deliverableSlug ? `[${item.deliverableSlug}] ${item.line}: ${item.summary}` : `${item.line}: ${item.summary}`
                                      return (
                                        <div key={item.requestId} className={cx(s['wk-hq-row'])} data-hq-outbound-signoff={item.requestId}>
                                          <Tag tone="outline">{toLabel}</Tag>
                                          <span className={cx(s['wk-hq-row-label'])} title={base}>{base}</span>
                                          {item.status === 'decided' ? (
                                            <span className={cx(primitivesCss['wk-meta'])}>
                                              {t('hq.fourBuckets.outboundSignoffDecided', { decision: item.decision ?? '' })}
                                              {item.signoffPath ? ` · ${item.signoffPath}` : ''}
                                            </span>
                                          ) : (
                                            <Tag tone="info">{t('hq.fourBuckets.outboundSignoffSent')}</Tag>
                                          )}
                                        </div>
                                      )
                                    })}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                            <div data-hq-pulse-controls="">
                              <div className={cx(s['wk-hq-row'])}>
                                <span className={cx(primitivesCss['wk-meta'])}>{t('hq.pulse.title')}</span>
                                <span className={cx(s['wk-hq-row-label'], primitivesCss['wk-meta'])}>{t('hq.pulse.subtitle')}</span>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={bucketBusyKey !== null || primaryId === undefined}
                                  data-hq-pulse-toggle=""
                                  onClick={() => { void handleTogglePulse(!collaborationPulse.enabled) }}
                                >
                                  {collaborationPulse.enabled ? t('hq.pulse.optOut') : t('hq.pulse.optIn')}
                                </Button>
                              </div>
                              {collaborationPulse.enabled ? (
                                <div data-hq-company-pulse="">
                                  <div className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])}>
                                    {t('hq.pulse.finalDocs', { count: collaborationPulse.finalDocs })}
                                  </div>
                                  <div className={cx(s['wk-hq-list'])}>
                                    {collaborationPulse.seats.map(row => (
                                      <div key={row.seat} className={cx(s['wk-hq-row'])}>
                                        <Tag tone="outline">{isRoleId(row.seat) ? roleText(row.seat, 'short', t) : row.seat}</Tag>
                                        <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])}>
                                          {t('hq.pulse.seatRow', { consults: row.consults, pending: row.pending })}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          </section>
                        ) : (
                          <section className={cx(s['wk-hq-card'])} data-hq-pending="">
                            <div className={cx(s['wk-hq-card-title'])}>{t('hq.pendingHeading')}</div>
                            {historyNotices}
                            {pendingItems.length === 0 ? (
                              <div className={cx(s['wk-hq-empty'])}>
                                {hqPendingBounded ? t('attention.emptyWaitingBounded') : t('hq.pendingEmpty')}
                              </div>
                            ) : (
                              <div className={cx(s['wk-hq-list'])}>
                                {pendingItems.map(item => (
                                  <div key={attentionItemKey(item)} className={cx(s['wk-hq-row'])}>
                                    <Tag tone={item.kind === 'approval' ? 'danger' : 'warning'}>
                                      {t(ATTENTION_KEYS[item.kind])}
                                    </Tag>
                                    <span className={cx(s['wk-hq-row-label'])} title={formatAttentionWhat(item, t)}>{formatAttentionWhat(item, t)}</span>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      aria-label={`${t('hq.openSession')}: ${formatAttentionWhat(item, t)}`}
                                      onClick={() => {
                                        openSession(resolveAttentionOpenTarget(
                                          item,
                                          byId,
                                          projectionsBySession,
                                          primaryId,
                                        ))
                                      }}
                                    >
                                      {t('hq.openSession')}
                                    </Button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </section>
                        )}

                        <section className={cx(s['wk-hq-card'])} data-hq-initiatives="">
                          <div className={cx(s['wk-hq-card-head'])}>
                            <div className={cx(s['wk-hq-card-title'])}>{t('hq.sessionsHeading')}</div>
                            {formalSessionEntries.hiddenCasual > 0 ? (
                              <span className={cx(primitivesCss['wk-meta'])}>
                                {formalSessionEntries.hiddenCasual === 1
                                  ? t('hq.sessionsHiddenCasualOne')
                                  : t('hq.sessionsHiddenCasual', { count: formalSessionEntries.hiddenCasual })}
                              </span>
                            ) : null}
                          </div>
                          {formalSessionEntries.entries.length === 0 ? (
                            <div className={cx(s['wk-hq-empty'])}>{t('hq.sessionsEmpty')}</div>
                          ) : (
                            <div className={cx(s['wk-hq-list'])}>
                              {formalSessionEntries.entries.map(({ item, stage }) => {
                                const presetRaw = projectionsOpt?.[item.id]?.values?.agentPreset ?? item.projectionValues?.agentPreset
                                const rolePreset = typeof presetRaw === 'string' && Object.hasOwn(ROLE_MARK, presetRaw) ? presetRaw : null
                                // BUG-410：严格对齐上游 SessionSummary（title 为持久化标题，displayTitle 兜底目录名/sessionId）与 tree.ts
                                const wsLabel = workspaceLabelOf(item.cwd)
                                const isPlaceholderDisplay = (candidate: string | undefined): boolean =>
                                  candidate === undefined
                              || candidate === ''
                              || candidate === String(item.id)
                              || (wsLabel !== null && candidate === wsLabel)
                                const storedTitle = typeof item.title === 'string' ? item.title.trim() : undefined
                                const displayFallback = typeof item.displayTitle === 'string' ? item.displayTitle.trim() : undefined
                                const durableTitle = storedTitle !== undefined && storedTitle !== ''
                                  ? storedTitle
                                  : (!isPlaceholderDisplay(displayFallback) ? displayFallback : undefined)
                                const roleShort = rolePreset === null ? null : roleText(rolePreset, 'short', t, rolePreset)
                                const displayLabel = durableTitle !== undefined
                                  ? durableTitle
                                  : (roleShort !== null ? t('hq.sessionUnnamedRole', { role: roleShort }) : t('hq.sessionUnnamed'))
                                const statusTone = stage === 'delivered' ? 'success' : item.running === true ? 'warning' : 'info'
                                const statusLabel = stage === 'delivered'
                                  ? t('sessionStage.delivered')
                                  : item.running === true
                                    ? t('hq.execStatusRunning')
                                    : t('sessionStage.initiative')
                                return (
                                  <div key={item.id} className={cx(s['wk-hq-row'])} data-hq-initiative-stage={stage}>
                                    {rolePreset !== null ? (
                                      <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={rolePreset} aria-hidden="true">{ROLE_MARK[rolePreset]}</span>
                                    ) : null}
                                    <span className={cx(s['wk-hq-row-label'])} title={displayLabel}>{displayLabel}</span>
                                    <Tag tone={statusTone}>{statusLabel}</Tag>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      aria-label={`${t('hq.openSession')}: ${displayLabel}`}
                                      onClick={() => { openSession(item.id) }}
                                    >
                                      {t('hq.openSession')}
                                    </Button>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </section>
                      </div>

                      <section className={cx(s['wk-hq-section'])} data-hq-starter-motions="">
                        {collapseStarters ? (
                          <details className={cx(s['wk-hq-starters-details'])}>
                            <summary className={cx(s['wk-hq-starters-summary'])}>
                              {t('hq.startersCollapseSummary', { count: STARTER_MOTIONS.length })}
                            </summary>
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
                          {...({
                            sessionId: primarySession.id,
                            useSessions,
                            useProjection: usePrimaryProjection,
                            useTabInfo: hqTabInfo,
                            readCatalog,
                            openFinal,
                            openMotion,
                            deliverablesFocusStore,
                            compact: true,
                            t,
                          } as unknown as DeliverablesTabProps)}
                        />
                      </section>
                      <section className={cx(s['wk-hq-card'])}>
                        <div className={cx(s['wk-hq-card-title'])}>{t('ledger.title')}</div>
                        <LedgerTab
                          {...({
                            sessionId: primarySession.id,
                            useSessions,
                            useProjection: usePrimaryProjection,
                            useTabInfo: hqTabInfo,
                            readLedger,
                            openMotion,
                            compact: true,
                            t,
                          } as unknown as LedgerTabProps)}
                        />
                      </section>
                    </div>
                  )
                ),
              },
              {
                id: 'strategy',
                render: () => {
                  if (primarySession === undefined) {
                    return <div className={cx(s['wk-hq-empty'])} data-hq-space="charter">{t('hq.strategyEmpty')}</div>
                  }
                  const filteredRules = rulesFilterRole === 'all'
                    ? allActiveRules
                    : allActiveRules.filter(rec => rec.targetRole === rulesFilterRole)
                  return (
                    <div className={cx(s['wk-hq-charter-stack'])} data-hq-space="charter">
                      <div className={cx(s['wk-hq-grid'])}>
                        <section className={cx(s['wk-hq-card'])} data-hq-charter-card="">
                          <div className={cx(s['wk-hq-card-head'])}>
                            <div className={cx(s['wk-hq-card-title'])}>{t('hq.charter.title')}</div>
                            {activeCharter?.isSample === true ? (
                              <Tag tone="info">{t('hq.charter.sampleTag')}</Tag>
                            ) : null}
                          </div>
                          {!charterLoaded ? (
                            <div className={cx(s['wk-hq-empty'])}>{t('hq.charter.loading')}</div>
                          ) : activeCharter === null ? (
                            <div className={cx(s['wk-hq-empty'])}>{t('hq.charter.unreadable')}</div>
                          ) : (
                            <dl className={cx(s['wk-hq-kv-list'])}>
                              {activeCharter.company !== '' ? (
                                <div className={cx(s['wk-hq-kv-row'])}>
                                  <dt>{t('hq.charter.companyLabel')}</dt>
                                  <dd>{activeCharter.company}</dd>
                                </div>
                              ) : null}
                              {activeCharter.productName !== '' ? (
                                <div className={cx(s['wk-hq-kv-row'])}>
                                  <dt>{t('hq.charter.productNameLabel')}</dt>
                                  <dd>{activeCharter.productName}</dd>
                                </div>
                              ) : null}
                              {activeCharter.productType !== '' ? (
                                <div className={cx(s['wk-hq-kv-row'])}>
                                  <dt>{t('hq.charter.productTypeLabel')}</dt>
                                  <dd>{formatStartupOptionLabel(activeCharter.productType, t)}</dd>
                                </div>
                              ) : null}
                              {activeCharter.timeZone !== '' ? (
                                <div className={cx(s['wk-hq-kv-row'])}>
                                  <dt>{t('hq.charter.timeZoneLabel')}</dt>
                                  <dd>{activeCharter.timeZone}</dd>
                                </div>
                              ) : null}
                            </dl>
                          )}
                          <div className={cx(s['wk-hq-card-actions'])}>
                            {openWorkspaceFile !== undefined ? (
                              <Button
                                size="sm"
                                variant="outline"
                                data-hq-open-company-file=""
                                onClick={() => { openWorkspaceFile(primarySession.id, RUN_BUNDLE_PATHS.company) }}
                              >
                                {t('hq.charter.openFile')}
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="ghost"
                              data-hq-ask-ceo-charter=""
                              onClick={() => { triggerCeoStarter(t('hq.day0.askCeoPrompt')) }}
                            >
                              {t('hq.charter.askCeoUpdate')}
                            </Button>
                          </div>
                        </section>

                        <section className={cx(s['wk-hq-card'])} data-hq-policy-lines-card="">
                          <div className={cx(s['wk-hq-card-head'])}>
                            <div className={cx(s['wk-hq-card-title'])}>{t('hq.policy.title')}</div>
                            {openWorkspaceFile !== undefined ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                data-hq-open-policy-file=""
                                onClick={() => { openWorkspaceFile(primarySession.id, RUN_BUNDLE_PATHS.policyLines) }}
                              >
                                {t('hq.charter.openFile')}
                              </Button>
                            ) : null}
                          </div>
                          <p className={cx(primitivesCss['wk-meta'])}>{t('hq.policy.subtitle')}</p>
                          {activePolicyFileTruncated ? (
                            <div className={cx(primitivesCss['wk-meta'])} data-hq-policy-truncated="">
                              {t('hq.policy.truncated', { limit: POLICY_LINES_READ_LIMIT })}
                            </div>
                          ) : activePolicyItemsTruncated ? (
                            <div className={cx(primitivesCss['wk-meta'])} data-hq-policy-truncated="">
                              {t('hq.policy.itemsTruncated', { limit: activePolicyLines.length })}
                            </div>
                          ) : null}
                          {!charterLoaded ? (
                            <div className={cx(s['wk-hq-empty'])}>{t('hq.charter.loading')}</div>
                          ) : activePolicyLines.length === 0 ? (
                            <div className={cx(s['wk-hq-empty'])}>{t('hq.policy.empty')}</div>
                          ) : (
                            <ul className={cx(s['wk-hq-policy-list'])}>
                              {activePolicyLines.map((line, idx) => (
                                <li key={`${line.label}:${String(idx)}`} className={cx(s['wk-hq-policy-item'])}>
                                  <span className={cx(s['wk-hq-policy-label'])}>{line.label}</span>
                                  <span className={cx(s['wk-hq-policy-detail'])}>{line.detail}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </section>
                      </div>

                      <section ref={strategySectionRef} className={cx(s['wk-hq-card'])} data-hq-strategy-section="">
                        <StrategyPanel
                          {...({
                            sessionId: primarySession.id,
                            useSessions,
                            useTabInfo: hqTabInfo,
                            store: startupStore,
                            load: loadStartup,
                            save: saveStartup,
                            reset: resetStartup,
                            compact: true,
                            t,
                          } as unknown as StrategyPanelProps)}
                        />
                      </section>

                      <section className={cx(s['wk-hq-card'])} data-hq-rules-library="">
                        <div className={cx(s['wk-hq-card-head'])}>
                          <div>
                            <div className={cx(s['wk-hq-card-title'])}>{t('hq.rules.title')}</div>
                            <p className={cx(primitivesCss['wk-meta'])}>{t('hq.rules.subtitle')}</p>
                          </div>
                          <Button
                            size="sm"
                            variant="primary"
                            data-hq-rules-new=""
                            onClick={() => { triggerInlineEnact(rulesFilterRole === 'all' ? viewerSeats.primarySeat : rulesFilterRole) }}
                          >
                            {t('hq.rules.newRule')}
                          </Button>
                        </div>
                        <div className={cx(uxSharedCss['wk-hq-role-switcher'])} role="group" aria-label={t('hq.rules.title')}>
                          <Pill
                            active={rulesFilterRole === 'all'}
                            aria-pressed={rulesFilterRole === 'all'}
                            data-hq-rules-filter="all"
                            onClick={() => { setRulesFilterRole('all') }}
                          >
                            {t('hq.rules.allRoles')}
                          </Pill>
                          {ROLE_IDS.map(roleId => (
                            <Pill
                              key={roleId}
                              active={rulesFilterRole === roleId}
                              aria-pressed={rulesFilterRole === roleId}
                              data-hq-rules-filter={roleId}
                              onClick={() => { setRulesFilterRole(roleId) }}
                            >
                              <span className={cx(roleBadgeCss['wk-hq-role-pill'])}>
                                <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={roleId} aria-hidden="true">{ROLE_MARK[roleId]}</span>
                                <span>{roleText(roleId, 'short', t)}</span>
                              </span>
                            </Pill>
                          ))}
                        </div>
                        {rulesFeedback !== null ? (
                          <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert">{rulesFeedback}</p>
                        ) : null}
                        {openRuleProposalsCount > 0 ? (
                          <div className={cx(primitivesCss['wk-meta'])}>
                            {t('hq.rules.pendingCount', { count: openRuleProposalsCount })}
                          </div>
                        ) : null}
                        {filteredRules.length === 0 ? (
                          <div className={cx(s['wk-hq-empty'])}>{t('hq.rules.empty')}</div>
                        ) : (
                          <div className={cx(s['wk-hq-list'])}>
                            {filteredRules.map((rec) => {
                              const slug = rec.methodSlug
                              const roleKey = isRoleId(rec.targetRole) ? rec.targetRole : null
                              const busyKey = slug !== undefined ? `${rec.targetRole}:${slug}` : ''
                              const isVerifying = verifyingId === rec.id
                              return (
                                <div key={rec.id} className={cx(s['wk-hq-rule-entry'])} data-hq-rule-row={rec.id}>
                                  <div className={cx(s['wk-hq-row'])}>
                                    {roleKey !== null ? (
                                      <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={roleKey} aria-hidden="true">{ROLE_MARK[roleKey]}</span>
                                    ) : null}
                                    <span className={cx(s['wk-hq-row-label'])} title={rec.expectation}>{rec.expectation}</span>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      data-hq-rule-verify={rec.id}
                                      onClick={() => {
                                        setRulesFeedback(null)
                                        if (isVerifying) {
                                          setVerifyingId(null)
                                          setVerifyEvidence('')
                                        } else {
                                          setVerifyingId(rec.id)
                                          setVerifyEvidence('')
                                        }
                                      }}
                                    >
                                      {t('hq.rules.verifyPass')}
                                    </Button>
                                    {slug !== undefined ? (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={revokingSlug !== null}
                                        data-hq-rule-revoke={slug}
                                        onClick={() => { void handleRevokeRule(rec.targetRole, slug) }}
                                      >
                                        {revokingSlug === busyKey ? t('hq.rules.revoking') : t('hq.rules.revoke')}
                                      </Button>
                                    ) : null}
                                  </div>
                                  {isVerifying ? (
                                    <div className={cx(s['wk-hq-rule-verify-form'])} data-hq-rule-verify-form={rec.id}>
                                      <Input
                                        value={verifyEvidence}
                                        onChange={(e) => { setVerifyEvidence(e.target.value) }}
                                        placeholder={t('hq.rules.verifyPlaceholder')}
                                        data-hq-rule-verify-input=""
                                        disabled={verifyingBusy}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Escape') {
                                            e.preventDefault()
                                            setVerifyingId(null)
                                            setVerifyEvidence('')
                                            setRulesFeedback(null)
                                            return
                                          }
                                          // oxlint-disable-next-line typescript/no-deprecated -- IME keyCode 229 fallback
                                          if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                                            e.preventDefault()
                                            void handleVerifyRule(rec.id, rec.targetRole, verifyEvidence)
                                          }
                                        }}
                                      />
                                      <Button
                                        size="sm"
                                        variant="primary"
                                        disabled={verifyingBusy}
                                        data-hq-rule-verify-confirm=""
                                        onClick={() => { void handleVerifyRule(rec.id, rec.targetRole, verifyEvidence) }}
                                      >
                                        {t('hq.rules.verifyConfirm')}
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={verifyingBusy}
                                        data-hq-rule-verify-cancel=""
                                        onClick={() => {
                                          setVerifyingId(null)
                                          setVerifyEvidence('')
                                          setRulesFeedback(null)
                                        }}
                                      >
                                        {t('hq.rules.verifyCancel')}
                                      </Button>
                                    </div>
                                  ) : null}
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </section>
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
                        <Button
                          size="sm"
                          variant="ghost"
                          data-hq-cultivation-back=""
                          onClick={() => { selectCultivationRole?.(null) }}
                        >
                          {t('hq.cultivationBack')}
                        </Button>
                        <h2 className={cx(s['wk-hq-section-title'])}>
                          {isRoleId(requestedCultivationRole) ? t('hq.cultivateHeading', { role: roleText(requestedCultivationRole, 'label', t) }) : ''}
                        </h2>
                      </div>
                    ) : (
                      <section className={cx(s['wk-hq-section'])} data-hq-executives="">
                        <div className={cx(s['wk-hq-section-head'])}>
                          <h2 className={cx(s['wk-hq-section-title'])}>{t('hq.execWallHeading')}</h2>
                          <p className={cx(s['wk-hq-subtitle'])}>{t('hq.execWallSubtitle')}</p>
                        </div>
                        {bucketFeedback !== null ? (
                          <p className={cx(uxSharedCss['wk-signoff-error'])} role="status" data-hq-signoff-feedback="">
                            {bucketFeedback}
                          </p>
                        ) : null}
                        <div className={cx(s['wk-hq-exec-grid'])}>
                          {ROLE_IDS.map((roleId) => {
                            const status = roleStatusMap.get(roleId) ?? 'ready'
                            const statusTone = status === 'running' ? 'info' : status === 'active' ? 'success' : 'outline'
                            const statusKey: CompanyKey = status === 'running'
                              ? 'hq.execStatusRunning'
                              : status === 'active'
                                ? 'hq.execStatusActive'
                                : 'hq.execStatusReady'
                            const activeRuleCount = activeRulesByRole.get(roleId) ?? 0
                            const seat = viewerSeats.seats.find(candidate => candidate.role === roleId)
                            const seatPosition = seat?.position ?? 'local'
                            const localOnly = viewerSeats.mode === 'multi-node' && seatPosition !== 'self'
                            const seatPositionKey: CompanyKey = seatPosition === 'self'
                              ? 'hq.execSeatSelf'
                              : seatPosition === 'remote'
                                ? 'hq.execSeatRemote'
                                : seatPosition === 'unlisted'
                                  ? 'hq.execSeatUnlisted'
                                  : 'hq.execSeatLocal'
                            const outboundSuggestions = viewerSeats.mode === 'multi-node'
                              ? (fourBuckets.outboundBySeat[roleId] ?? [])
                              : []
                            return (
                              <article key={roleId} className={cx(s['wk-hq-exec-card'])} data-hq-exec-card={roleId}>
                                <div className={cx(s['wk-hq-exec-head'])}>
                                  <span className={cx(uxSharedCss['wk-role-avatar'])} data-role={roleId}>{roleText(roleId, 'short', t)}</span>
                                  <div className={cx(s['wk-hq-exec-id'])}>
                                    <div className={cx(s['wk-hq-exec-name'])}>{roleText(roleId, 'label', t)}</div>
                                    <div className={cx(s['wk-hq-exec-tags'])}>
                                      {viewerSeats.mode === 'multi-node' ? (
                                        <span data-hq-seat-position={roleId} data-position={seatPosition}>
                                          <Tag tone="outline">{t(seatPositionKey)}</Tag>
                                        </span>
                                      ) : null}
                                      {outboundSuggestions.map(entry => (
                                        <span key={entry.suggestionId} data-hq-outbound-suggestion={roleId}>
                                          <Tag tone={entry.status === 'adopted' ? 'success' : entry.status === 'rejected' ? 'outline' : 'info'}>
                                            {t(`hq.fourBuckets.outbound.${entry.status}`)}
                                          </Tag>
                                        </span>
                                      ))}
                                      {localOnly ? null : <Tag tone={statusTone}>{t(statusKey)}</Tag>}
                                      {!localOnly && activeRuleCount > 0 ? (
                                        <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])}>{t('hq.execActiveRules', { count: activeRuleCount })}</span>
                                      ) : null}
                                      {!localOnly && (pendingByRole.get(roleId) ?? 0) > 0 ? (
                                        <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])} data-hq-pending={roleId}>{t('hq.execPendingSuggestions', { count: pendingByRole.get(roleId) ?? 0 })}</span>
                                      ) : null}
                                    </div>
                                  </div>
                                </div>
                                <p className={cx(s['wk-hq-exec-charter'])}>{t(`roleProfile.${roleId}.charter`)}</p>
                                {viewerSeats.mode === 'multi-node' && interfaceCards[roleId] !== undefined ? (
                                  <div data-hq-interface-card={roleId}>
                                    <div className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])} data-hq-interface-count={roleId}>
                                      {t('hq.interface.count', { count: interfaceCards[roleId].adoptedRules })}
                                    </div>
                                    {interfaceCards[roleId].publicTitles.length > 0 ? (
                                      <ul className={cx(s['wk-hq-policy-list'])} data-hq-interface-titles={roleId} aria-label={t('hq.interface.titlesHeading')}>
                                        {interfaceCards[roleId].publicTitles.map((title, idx) => (
                                          <li key={`${roleId}-title-${String(idx)}`} className={cx(primitivesCss['wk-meta'])}>{title}</li>
                                        ))}
                                      </ul>
                                    ) : null}
                                  </div>
                                ) : null}
                                <div className={cx(s['wk-hq-exec-actions'])}>
                                  {localOnly ? null : (
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      data-hq-start-role={roleId}
                                      onClick={() => { startRoleSession?.(roleId, primaryWorkspaceId) }}
                                    >
                                      {t('hq.execStartSession')}
                                    </Button>
                                  )}
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    data-hq-role-profile={roleId}
                                    onClick={() => { openRoleProfile?.(roleId, primarySession?.id) }}
                                  >
                                    {t('hq.execViewProfile')}
                                  </Button>
                                  {primaryId !== undefined && viewerSeats.mode === 'multi-node' && seatPosition === 'remote' ? (
                                    <>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        data-hq-suggest-role={roleId}
                                        onClick={() => { triggerInlineEnact(roleId) }}
                                      >
                                        {t('hq.execSuggestRule')}
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        data-hq-request-signoff={roleId}
                                        onClick={() => {
                                          if (requestingSignoffRole === roleId) {
                                            setRequestingSignoffRole(null)
                                          } else {
                                            setRequestingSignoffRole(roleId)
                                          }
                                        }}
                                      >
                                        {t('hq.execRequestSignoff')}
                                      </Button>
                                    </>
                                  ) : null}
                                  {primaryId !== undefined && !localOnly ? (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      data-hq-enact-role={roleId}
                                      onClick={() => { triggerInlineEnact(roleId) }}
                                    >
                                      {t('hq.execEnactRule')}
                                    </Button>
                                  ) : null}
                                  {primaryId !== undefined && !localOnly ? (
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      data-hq-cultivate={roleId}
                                      onClick={() => { selectCultivationRole?.(roleId) }}
                                    >
                                      {t('hq.cultivateRole')}
                                    </Button>
                                  ) : null}
                                </div>
                                {primaryId !== undefined && viewerSeats.mode === 'multi-node' && seatPosition === 'remote' && requestingSignoffRole === roleId ? (
                                  <div className={cx(s['wk-hq-rule-verify-form'])} data-hq-request-signoff-form={roleId}>
                                    <Input
                                      value={signoffSlugDraft}
                                      onChange={(e) => { setSignoffSlugDraft(e.target.value) }}
                                      placeholder={t('hq.requestSignoff.slugPlaceholder')}
                                      data-hq-request-signoff-slug={roleId}
                                      disabled={bucketBusyKey !== null}
                                    />
                                    <Input
                                      value={signoffLineDraft}
                                      onChange={(e) => { setSignoffLineDraft(e.target.value) }}
                                      placeholder={t('hq.requestSignoff.linePlaceholder')}
                                      data-hq-request-signoff-line={roleId}
                                      disabled={bucketBusyKey !== null}
                                    />
                                    <Input
                                      value={signoffSummaryDraft}
                                      onChange={(e) => { setSignoffSummaryDraft(e.target.value) }}
                                      placeholder={t('hq.requestSignoff.summaryPlaceholder')}
                                      data-hq-request-signoff-summary={roleId}
                                      disabled={bucketBusyKey !== null}
                                      onKeyDown={(e) => {
                                        if (isPlainEnterKey(e)) {
                                          e.preventDefault()
                                          void handleRequestSignoff(roleId)
                                        }
                                      }}
                                    />
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      disabled={bucketBusyKey !== null || signoffLineDraft.trim() === '' || signoffSummaryDraft.trim() === ''}
                                      data-hq-request-signoff-send={roleId}
                                      onClick={() => { void handleRequestSignoff(roleId) }}
                                    >
                                      {t('hq.requestSignoff.send')}
                                    </Button>
                                  </div>
                                ) : null}
                              </article>
                            )
                          })}
                        </div>
                      </section>
                    )}

                    {/* 培养卡 S2（走查修正 2026-12-10）：未选角色 = 只有卡墙；工坊（左板 + 右栏对话）
                        属于「正在培养某个人」的专页——挂在卡墙下面复刻旧双栏正是用户圈红的糊涂源。
                        会话生命周期键按角色分存，进专页即恢复，不丢既有工坊会话。 */}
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
                          renderSlot={renderSlot}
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
      <Modal
        open={starterConflict !== null}
        onClose={() => { setStarterConflict(null) }}
        title={t('hq.starterDraftTitle')}
        closeLabel={t('hq.starterDraftCancel')}
        footer={(
          <div className={cx(uxSharedCss['wk-resource-actions'])}>
            <Button size="sm" variant="ghost" data-starter-draft-cancel="" onClick={() => { setStarterConflict(null) }}>
              {t('hq.starterDraftCancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              data-starter-draft-overwrite=""
              onClick={() => {
                const conflict = starterConflict
                setStarterConflict(null)
                if (conflict !== null) {
                  void startStarterMotion?.(conflict.roleId, conflict.prompt, {
                    force: true,
                    ...(conflict.workspaceId === undefined ? {} : { workspaceId: conflict.workspaceId }),
                  })
                }
              }}
            >
              {t('hq.starterDraftOverwrite')}
            </Button>
          </div>
        )}
      >
        <p className={cx(uxSharedCss['wk-resource-summary'])}>{t('hq.starterDraftBody')}</p>
      </Modal>
    </div>
  )
}
