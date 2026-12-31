/**
 * Pure discriminated-union state machines and storage/session helpers for Dream Team HQ.
 *
 * Kept free of JSX, `Record<string, unknown>`, `as unknown as`, and CJK literals so
 * transitions are unit-tested directly and illegal overlapping UI states are unrepresentable.
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import type { CompanyCharterInfo, PolicyLineSummary } from '../../lib/company/charter-docs.ts'
import { parseRoleInterfaceCard, type RoleInterfaceCard } from '../../lib/company/role-interface-card.ts'
import type { ViewerSeatsMode } from '../../lib/company/viewer-seats.ts'
import type { RoleId } from '../../lib/shared/role-copy.ts'
import type { CompanyKey } from '../locales.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import type { SharedHistorySnapshot } from '../contract/attention-source.ts'
import { isNonCompanyPreset, isSubagentEntry, type ProjectionBag } from '../contract/workspace-text.ts'
import { isWorkshopSessionTitle } from '../contract/workshop-sessions.ts'
import type { PendingAcrossSessions } from '../contract/attention-history.ts'

export const EMPTY_HISTORY_STATE: PendingAcrossSessions = {
  items: [],
  asksCapped: 0,
  scanned: 0,
  failed: 0,
  window: 'none',
}

/** Closed discriminated union replacing separate `historyState` + `historyLoading` booleans. */
export type HqHistoryScanState =
  | { readonly kind: 'disabled' }
  | { readonly kind: 'loading'; readonly idsKey: string; readonly lastKnown: PendingAcrossSessions }
  | { readonly kind: 'ready'; readonly idsKey: string; readonly data: PendingAcrossSessions }

export function initialHistoryScanState(hasPageHistory: boolean): HqHistoryScanState {
  return hasPageHistory
    ? { kind: 'loading', idsKey: '', lastKnown: EMPTY_HISTORY_STATE }
    : { kind: 'disabled' }
}

export function disableHistoryScan(): HqHistoryScanState {
  return { kind: 'disabled' }
}

export function beginHistoryScan(prev: HqHistoryScanState, idsKey: string): HqHistoryScanState {
  const prevKey = prev.kind === 'disabled' ? null : prev.idsKey
  const prevData = prev.kind === 'ready'
    ? prev.data
    : prev.kind === 'loading'
      ? prev.lastKnown
      : EMPTY_HISTORY_STATE
  return {
    kind: 'loading',
    idsKey,
    lastKnown: prevKey === idsKey ? prevData : EMPTY_HISTORY_STATE,
  }
}

export function finishHistoryScan(idsKey: string, data: PendingAcrossSessions): HqHistoryScanState {
  return { kind: 'ready', idsKey, data }
}

export function failHistoryScan(idsKey: string, targetCount: number): HqHistoryScanState {
  return {
    kind: 'ready',
    idsKey,
    data: { items: [], asksCapped: 0, scanned: 0, failed: targetCount, window: 'none' },
  }
}

export function historyDataOf(state: HqHistoryScanState): PendingAcrossSessions {
  if (state.kind === 'ready') return state.data
  if (state.kind === 'loading') return state.lastKnown
  return EMPTY_HISTORY_STATE
}

export function isHistoryScanInFlight(
  state: HqHistoryScanState,
  useSharedHistory: boolean,
  hasTargetsAndReader: boolean,
): boolean {
  if (useSharedHistory || !hasTargetsAndReader) return false
  if (state.kind === 'loading') return true
  if (state.kind === 'disabled') return false
  return state.data.scanned === 0 && state.data.failed === 0 && state.data.items.length === 0
}

/** Charter & policy-line loading state keyed by `<primaryId>::<primaryCwd>`. */
export type CharterLoadState =
  | { readonly kind: 'loading'; readonly scopeKey: string }
  | {
    readonly kind: 'ready'
    readonly scopeKey: string
    readonly charter: CompanyCharterInfo | null
    readonly policyLines: readonly PolicyLineSummary[]
    readonly policyFileTruncated: boolean
    readonly policyItemsTruncated: boolean
    /** BUG-1190：company.md 读至 CHARTER_READ_LIMIT 行上限（eof=false）——底牌被截断必须可见。 */
    readonly charterTruncated: boolean
    readonly companyRawText?: string | null | undefined
    readonly policyRawText?: string | null | undefined
    readonly complexPolicyLabels?: readonly string[] | undefined
    readonly policyRawLines?: Readonly<Record<string, string>> | undefined
  }

/** Mutually exclusive action state for adopted rules (`idle` | `revoking` | `verifying`). */
export type RulesActionState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'revoking'; readonly slug: string }
  | { readonly kind: 'verifying'; readonly recordId: string; readonly evidence: string; readonly busy: boolean }

/** Mutually exclusive action state across collaboration buckets & signoff requests. */
export type CollaborationBucketActionState =
  | { readonly kind: 'idle' }
  | {
    readonly kind: 'correcting'
    readonly consultId: string
    readonly draft: string
    readonly busy: boolean
    readonly unrelatedBusyKey?: string | undefined
  }
  | {
    readonly kind: 'rejecting'
    readonly suggestionId: string
    readonly draft: string
    readonly busy: boolean
    readonly unrelatedBusyKey?: string | undefined
  }
  | {
    readonly kind: 'requesting-signoff'
    readonly role: RoleId
    readonly slug: string
    readonly line: string
    readonly summary: string
    readonly busy: boolean
    readonly unrelatedBusyKey?: string | undefined
  }
  | { readonly kind: 'busy'; readonly key: string }

const EMPTY_COMPLEX_LABELS: readonly string[] = []
const EMPTY_POLICY_RAW_LINES: Readonly<Record<string, string>> = {}

/** Project charter fields strictly for `scopeKey`; stale scopes return unloaded empty values. */
export function charterForScope(state: CharterLoadState, scopeKey: string): {
  readonly loaded: boolean
  readonly charter: CompanyCharterInfo | null
  readonly policyLines: readonly PolicyLineSummary[]
  readonly policyFileTruncated: boolean
  readonly policyItemsTruncated: boolean
  readonly charterTruncated: boolean
  readonly companyRawText: string | null
  readonly policyRawText: string | null
  readonly complexPolicyLabels: readonly string[]
  readonly policyRawLines: Readonly<Record<string, string>>
} {
  if (state.kind !== 'ready' || state.scopeKey !== scopeKey) {
    return {
      loaded: false,
      charter: null,
      policyLines: [],
      policyFileTruncated: false,
      policyItemsTruncated: false,
      charterTruncated: false,
      companyRawText: null,
      policyRawText: null,
      complexPolicyLabels: EMPTY_COMPLEX_LABELS,
      policyRawLines: EMPTY_POLICY_RAW_LINES,
    }
  }
  return {
    loaded: true,
    charter: state.charter,
    policyLines: state.policyLines,
    policyFileTruncated: state.policyFileTruncated,
    policyItemsTruncated: state.policyItemsTruncated,
    charterTruncated: state.charterTruncated,
    companyRawText: state.companyRawText ?? null,
    policyRawText: state.policyRawText ?? null,
    complexPolicyLabels: state.complexPolicyLabels ?? EMPTY_COMPLEX_LABELS,
    policyRawLines: state.policyRawLines ?? EMPTY_POLICY_RAW_LINES,
  }
}

export function resetActionState(): { readonly kind: 'idle' } {
  return { kind: 'idle' }
}

/** Reset `bucketAction` only when it still represents the exact action that just finished. */
export function clearCompletedBucketAction(
  state: CollaborationBucketActionState,
  expected:
    | { readonly kind: 'correcting'; readonly consultId: string }
    | { readonly kind: 'rejecting'; readonly suggestionId: string }
    | { readonly kind: 'requesting-signoff'; readonly role: RoleId },
): CollaborationBucketActionState {
  if (expected.kind === 'correcting') {
    return state.kind === 'correcting' && state.consultId === expected.consultId ? resetActionState() : state
  }
  if (expected.kind === 'rejecting') {
    return state.kind === 'rejecting' && state.suggestionId === expected.suggestionId ? resetActionState() : state
  }
  return state.kind === 'requesting-signoff' && state.role === expected.role ? resetActionState() : state
}

export function beginRevokeRule(slug: string): RulesActionState {
  return { kind: 'revoking', slug }
}

export function beginVerifyRule(recordId: string, evidence = ''): RulesActionState {
  return { kind: 'verifying', recordId, evidence, busy: false }
}

export function updateVerifyEvidence(state: RulesActionState, evidence: string): RulesActionState {
  return state.kind === 'verifying' ? { ...state, evidence } : state
}

export function setVerifyBusy(state: RulesActionState, busy: boolean): RulesActionState {
  return state.kind === 'verifying' ? { ...state, busy } : state
}

/** True when any mutually exclusive rules action (revoke or verify submit) is in flight. */
export function isRulesActionBusy(state: RulesActionState): boolean {
  return state.kind === 'revoking' || (state.kind === 'verifying' && state.busy)
}

export function beginCorrectConsult(consultId: string, draft = ''): CollaborationBucketActionState {
  return { kind: 'correcting', consultId, draft, busy: false }
}

export function beginRejectSuggestion(suggestionId: string, draft = ''): CollaborationBucketActionState {
  return { kind: 'rejecting', suggestionId, draft, busy: false }
}

export function beginRequestSignoff(role: RoleId): CollaborationBucketActionState {
  return { kind: 'requesting-signoff', role, slug: '', line: '', summary: '', busy: false }
}

export function beginBucketBusy(key: string): CollaborationBucketActionState {
  return { kind: 'busy', key }
}

export function activeBucketBusyKey(state: CollaborationBucketActionState): string | null {
  if (state.kind === 'busy') return state.key
  if (state.kind === 'correcting') return state.unrelatedBusyKey ?? (state.busy ? `correct:${state.consultId}` : null)
  if (state.kind === 'rejecting') return state.unrelatedBusyKey ?? (state.busy ? `reject:${state.suggestionId}` : null)
  if (state.kind === 'requesting-signoff') return state.unrelatedBusyKey ?? (state.busy ? `signoff:${state.role}` : null)
  return null
}

export function updateBucketDraft(
  state: CollaborationBucketActionState,
  draft: string,
): CollaborationBucketActionState {
  if (state.kind === 'correcting') return { ...state, draft }
  if (state.kind === 'rejecting') return { ...state, draft }
  return state
}

export function updateSignoffDraft(
  state: CollaborationBucketActionState,
  patch: { readonly slug?: string; readonly line?: string; readonly summary?: string },
): CollaborationBucketActionState {
  if (state.kind !== 'requesting-signoff') return state
  return {
    ...state,
    ...(patch.slug === undefined ? {} : { slug: patch.slug }),
    ...(patch.line === undefined ? {} : { line: patch.line }),
    ...(patch.summary === undefined ? {} : { summary: patch.summary }),
  }
}

export function setBucketActionBusy(
  state: CollaborationBucketActionState,
  key: string,
  busy: boolean,
): CollaborationBucketActionState {
  if (busy) {
    if (state.kind === 'correcting') {
      return `correct:${state.consultId}` === key
        ? { ...state, busy: true, unrelatedBusyKey: undefined }
        : { ...state, unrelatedBusyKey: key }
    }
    if (state.kind === 'rejecting') {
      return `reject:${state.suggestionId}` === key
        ? { ...state, busy: true, unrelatedBusyKey: undefined }
        : { ...state, unrelatedBusyKey: key }
    }
    if (state.kind === 'requesting-signoff') {
      return `signoff:${state.role}` === key
        ? { ...state, busy: true, unrelatedBusyKey: undefined }
        : { ...state, unrelatedBusyKey: key }
    }
    return { kind: 'busy', key }
  }
  if (state.kind === 'correcting') {
    if (`correct:${state.consultId}` === key) return { ...state, busy: false }
    return state.unrelatedBusyKey === key ? { ...state, unrelatedBusyKey: undefined } : state
  }
  if (state.kind === 'rejecting') {
    if (`reject:${state.suggestionId}` === key) return { ...state, busy: false }
    return state.unrelatedBusyKey === key ? { ...state, unrelatedBusyKey: undefined } : state
  }
  if (state.kind === 'requesting-signoff') {
    if (`signoff:${state.role}` === key) return { ...state, busy: false }
    return state.unrelatedBusyKey === key ? { ...state, unrelatedBusyKey: undefined } : state
  }
  return state.kind === 'busy' && state.key === key ? { kind: 'idle' } : state
}

export const CULTIVATION_STORAGE_PREFIX = 'dsh-company-hq-cultivation:'

export function safeStorageGet(storageKey: string): string | null {
  if (typeof localStorage === 'undefined') return null
  try {
    return localStorage.getItem(storageKey)
  } catch (error: unknown) {
    // intentional-fallback: restricted storage refuses reads; treat as absent
    const name: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'name') : undefined
    if (name !== 'SecurityError') console.warn(`[company] hq storage get failed: ${String(error)}`)
    return null
  }
}

export function safeStorageSet(storageKey: string, value: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(storageKey, value)
  } catch (error: unknown) {
    // intentional-fallback: storage quota or private mode may refuse writes.
    const name: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'name') : undefined
    if (name !== 'SecurityError' && name !== 'QuotaExceededError') console.warn(`[company] hq storage set failed: ${String(error)}`)
  }
}

export function safeStorageRemove(storageKey: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(storageKey)
  } catch (error: unknown) {
    // intentional-fallback: restricted storage may refuse removals.
    const name: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'name') : undefined
    if (name !== 'SecurityError') console.warn(`[company] hq storage remove failed: ${String(error)}`)
  }
}

export function workshopStorageKey(mainSessionId: SessionId, roleId: RoleId): string {
  return `${CULTIVATION_STORAGE_PREFIX}${String(mainSessionId)}:${roleId}`
}

export function readKnownCultivationIds(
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
  } catch (error: unknown) {
    // intentional-fallback: fall back to in-memory set when localStorage is unreadable.
    const name: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'name') : undefined
    if (name !== 'SecurityError') console.warn(`[company] hq storage scan failed: ${String(error)}`)
  }
  return ids
}

export interface HqSessionSummaryRow {
  readonly id: SessionId
  readonly origin?: string
  readonly parentId?: string
  readonly parentSessionId?: string
  readonly blank?: boolean
  readonly running?: boolean
  readonly updatedAt?: number
  readonly cwd?: string
  readonly title?: string
  readonly displayTitle?: string
  readonly projectionValues?: ProjectionBag
  readonly retainedBy?: { readonly mainView?: number }
}

export interface HqSessionListSnapshot {
  readonly byId: Readonly<Record<string, HqSessionSummaryRow | undefined>>
  readonly projectionsBySession?: Readonly<Record<string, { readonly values: ProjectionBag } | undefined>>
}

export function sessionSummaryList(
  state: HqSessionListSnapshot,
  archivedIds: ReadonlySet<string>,
): HqSessionSummaryRow[] {
  return Object.values(state.byId)
    .filter((entry): entry is HqSessionSummaryRow => {
      if (!entry || archivedIds.has(String(entry.id))) return false
      // BUG-1215：subagent 判据用全仓同一 isSubagentEntry（含 subagentCatalog 宣告的 catalog-only 子代理）。
      if (isSubagentEntry(String(entry.id), entry, state.byId, state.projectionsBySession)) return false
      if (isDutySessionId(String(entry.id))) return false
      const preset = state.projectionsBySession?.[entry.id]?.values.agentPreset ?? entry.projectionValues?.agentPreset
      return !isNonCompanyPreset(preset)
    })
    .toSorted((left, right) => {
      const blankOrder = (left.blank === true ? 1 : 0) - (right.blank === true ? 1 : 0)
      return blankOrder !== 0 ? blankOrder : (right.updatedAt ?? 0) - (left.updatedAt ?? 0)
    })
}

export function pickPrimarySession<T extends { readonly id: SessionId; readonly retainedBy?: { readonly mainView?: number } }>(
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

export const STARTER_MOTIONS: ReadonlyArray<{
  readonly id: 'mrd' | 'deadline' | 'signoff'
  readonly titleKey: CompanyKey
  readonly descKey: CompanyKey
  readonly promptKey: CompanyKey
}> = [
  { id: 'mrd', titleKey: 'hq.starter.mrd.title', descKey: 'hq.starter.mrd.desc', promptKey: 'hq.starter.mrd.prompt' },
  { id: 'deadline', titleKey: 'hq.starter.deadline.title', descKey: 'hq.starter.deadline.desc', promptKey: 'hq.starter.deadline.prompt' },
  { id: 'signoff', titleKey: 'hq.starter.signoff.title', descKey: 'hq.starter.signoff.desc', promptKey: 'hq.starter.signoff.prompt' },
]

export interface Day0TieredStarterSpec {
  readonly id: 'warmup' | 'charter' | 'priorities' | 'signoff'
  readonly source: 'day0' | 'starter'
  readonly badgeKey: CompanyKey
  readonly badgeTone: 'info' | 'outline' | 'warning'
  readonly titleKey: CompanyKey
  readonly descKey: CompanyKey
  readonly promptKey: CompanyKey
}

/** Build the 3-tier Day-0 starter deck (15s warm-up / 1m customize or priorities / 2-3m signoff). */
export function buildDay0TieredStarters(isSample: boolean): readonly Day0TieredStarterSpec[] {
  return [
    {
      id: 'warmup',
      source: 'starter',
      badgeKey: 'hq.starter.warmup.badge',
      badgeTone: 'outline',
      titleKey: 'hq.starter.warmup.title',
      descKey: 'hq.starter.warmup.desc',
      promptKey: 'hq.starter.warmup.prompt',
    },
    isSample
      ? {
        id: 'charter',
        source: 'day0',
        badgeKey: 'hq.starter.charter.badge',
        badgeTone: 'info',
        titleKey: 'hq.starter.charter.title',
        descKey: 'hq.starter.charter.desc',
        promptKey: 'hq.starter.charter.prompt',
      }
      : {
        id: 'priorities',
        source: 'starter',
        badgeKey: 'hq.starter.priorities.badge',
        badgeTone: 'outline',
        titleKey: 'hq.starter.priorities.title',
        descKey: 'hq.starter.priorities.desc',
        promptKey: 'hq.starter.priorities.prompt',
      },
    {
      id: 'signoff',
      source: 'starter',
      badgeKey: 'hq.starter.signoff.badge',
      badgeTone: 'warning',
      titleKey: 'hq.starter.signoff.title',
      descKey: 'hq.starter.signoff.desc',
      promptKey: 'hq.starter.signoff.prompt',
    },
  ]
}

export const MORE_SHOWCASE_STARTERS = STARTER_MOTIONS.filter(item => item.id !== 'signoff')

/** 作用域代际（W4 ABA）：只比字符串相等时，A→B→A 回切会让旧请求被当成当前作用域。 */
export interface ScopeEpoch {
  readonly key: string
  readonly epoch: number
}

export function beginScopeEpoch(previous: ScopeEpoch, key: string): ScopeEpoch {
  return previous.key === key ? previous : { key, epoch: previous.epoch + 1 }
}

export function isCurrentScopeEpoch(current: ScopeEpoch, captured: ScopeEpoch): boolean {
  return current.epoch === captured.epoch
}

export type BucketActionTargetResult =
  | { readonly ok: true; readonly sessionId: SessionId }
  | { readonly ok: false; readonly reason: 'need-self-session' | 'no-session' }

/**
 * Single source of truth for routing HQ bucket/cultivation actions.
 * In `multi-node` mode without `explicitTargetSessionId`, missing `selfSessionId`
 * fails closed (`need-self-session`) and never falls back to `primaryId`.
 */
export function resolveBucketActionTarget(input: {
  readonly mode: ViewerSeatsMode
  readonly selfSessionId: SessionId | undefined
  readonly primaryId: SessionId | undefined
  readonly explicitTargetSessionId?: SessionId | undefined
}): BucketActionTargetResult {
  if (input.explicitTargetSessionId !== undefined) {
    return { ok: true, sessionId: input.explicitTargetSessionId }
  }
  if (input.mode === 'multi-node') {
    return input.selfSessionId === undefined
      ? { ok: false, reason: 'need-self-session' }
      : { ok: true, sessionId: input.selfSessionId }
  }
  return input.primaryId === undefined
    ? { ok: false, reason: 'no-session' }
    : { ok: true, sessionId: input.primaryId }
}

export interface RoleInterfaceCardState {
  readonly interfaceCards: Readonly<Partial<Record<RoleId, RoleInterfaceCard>>>
  readonly truncatedInterfaces: readonly RoleId[]
  readonly cappedInterfaceTitles: Readonly<Partial<Record<RoleId, number>>>
}

/**
 * Aggregate per-role `interface.md` reads into display cards while preserving truncated
 * prefixes (`res.ok && !res.eof`) and surfacing `publicTitlesCapped`.
 */
export function deriveRoleInterfaceCardState(
  reads: ReadonlyArray<{ readonly roleId: RoleId; readonly res: WorkspaceTextRead }>,
): RoleInterfaceCardState {
  const interfaceCards: Partial<Record<RoleId, RoleInterfaceCard>> = {}
  const truncatedInterfaces: RoleId[] = []
  const cappedInterfaceTitles: Partial<Record<RoleId, number>> = {}
  for (const { roleId, res } of reads) {
    const card = res.ok ? parseRoleInterfaceCard(res.text) : null
    if (card === null || !res.ok) continue
    interfaceCards[roleId] = card
    if (!res.eof) truncatedInterfaces.push(roleId)
    const capped = card.publicTitlesCapped ?? 0
    if (capped > 0) cappedInterfaceTitles[roleId] = capped
  }
  return { interfaceCards, truncatedInterfaces, cappedInterfaceTitles }
}

export interface HqHistoryPlanSummary {
  readonly targetsCount: number
  readonly candidatesCapped: number
  readonly candidatesTotal: number
  readonly subagentsCapped?: number | undefined
  readonly workspaceUnknown: boolean
}

export interface HqEffectiveHistoryView {
  readonly items: PendingAcrossSessions['items']
  readonly boundary: {
    readonly candidatesCapped: number
    readonly candidatesTotal: number
    readonly asksCapped: number
    readonly failed: number
    readonly window: PendingAcrossSessions['window']
    readonly subagentsCapped?: number | undefined
  }
  readonly loading: boolean
  readonly workspaceUnknown: boolean
}

/** Derive the effective pending-history view across shared and fallback local scan states. */
export function deriveHqEffectiveHistory(input: {
  readonly scanState: HqHistoryScanState
  readonly scanPlan: HqHistoryPlanSummary
  readonly sharedHistorySnap: SharedHistorySnapshot | undefined
  readonly useSharedHistory: boolean
  readonly hasPageHistory: boolean
}): HqEffectiveHistoryView {
  const historyData = historyDataOf(input.scanState)
  const items = input.useSharedHistory && input.sharedHistorySnap !== undefined
    ? input.sharedHistorySnap.items
    : historyData.items
  const boundary = input.useSharedHistory && input.sharedHistorySnap !== undefined
    ? input.sharedHistorySnap.boundary
    : {
      candidatesCapped: input.scanPlan.candidatesCapped,
      candidatesTotal: input.scanPlan.candidatesTotal,
      asksCapped: historyData.asksCapped,
      failed: historyData.failed,
      window: historyData.window,
      ...(input.scanPlan.subagentsCapped === undefined ? {} : { subagentsCapped: input.scanPlan.subagentsCapped }),
    }
  const loading = isHistoryScanInFlight(
    input.scanState,
    input.useSharedHistory,
    input.scanPlan.targetsCount > 0 && input.hasPageHistory,
  )
  return {
    items,
    boundary,
    loading,
    workspaceUnknown: !input.useSharedHistory && input.scanPlan.workspaceUnknown,
  }
}

export interface HqStarterConflict {
  readonly roleId: RoleId
  readonly prompt: string
  readonly workspaceId?: string
  readonly source?: 'day0' | 'starter'
}

export type BucketFeedbackTone = 'info' | 'error'
export type BucketFeedbackScope = 'overview' | 'cultivation'

export interface HqPageState {
  readonly rulesFilterRole: RoleId | 'all'
  readonly rulesAction: RulesActionState
  readonly rulesFeedback: string | null
  readonly bucketAction: CollaborationBucketActionState
  readonly bucketFeedback: string | null
  readonly bucketFeedbackTone: BucketFeedbackTone
  readonly bucketFeedbackScope: BucketFeedbackScope
  readonly starterConflict: HqStarterConflict | null
  readonly interfaceRefreshTick: number
  readonly createdCount: number
  readonly intentTick: number
}

export const INITIAL_HQ_PAGE_STATE: HqPageState = {
  rulesFilterRole: 'all',
  rulesAction: { kind: 'idle' },
  rulesFeedback: null,
  bucketAction: { kind: 'idle' },
  bucketFeedback: null,
  bucketFeedbackTone: 'error',
  bucketFeedbackScope: 'overview',
  starterConflict: null,
  interfaceRefreshTick: 0,
  createdCount: 0,
  intentTick: 0,
}

type StateUpdater<T> = T | ((prev: T) => T)

function applyUpdater<T>(prev: T, next: StateUpdater<T>): T {
  return typeof next === 'function' ? (next as (value: T) => T)(prev) : next
}

export type HqPageAction =
  | { readonly type: 'scope-changed' }
  | { readonly type: 'set-rules-filter'; readonly next: StateUpdater<RoleId | 'all'> }
  | { readonly type: 'set-rules-action'; readonly next: StateUpdater<RulesActionState> }
  | { readonly type: 'set-rules-feedback'; readonly next: StateUpdater<string | null> }
  | { readonly type: 'set-bucket-action'; readonly next: StateUpdater<CollaborationBucketActionState> }
  | {
    readonly type: 'set-bucket-feedback'
    readonly next: StateUpdater<string | null>
    readonly tone?: BucketFeedbackTone | undefined
    readonly scope?: BucketFeedbackScope | undefined
  }
  | { readonly type: 'set-starter-conflict'; readonly conflict: HqStarterConflict | null }
  | { readonly type: 'bump-interface-refresh'; readonly next?: StateUpdater<number> }
  | { readonly type: 'bump-created-count' }
  | { readonly type: 'bump-intent-tick' }

/** Pure reducer unifying `CompanyHqPage` interactive state with atomic `scope-changed` reset. */
export function hqPageReducer(state: HqPageState, action: HqPageAction): HqPageState {
  switch (action.type) {
    case 'scope-changed':
      return {
        ...state,
        rulesFilterRole: 'all',
        rulesAction: resetActionState(),
        rulesFeedback: null,
        bucketAction: resetActionState(),
        bucketFeedback: null,
        bucketFeedbackTone: 'error',
        bucketFeedbackScope: 'overview',
      }
    case 'set-rules-filter':
      return { ...state, rulesFilterRole: applyUpdater(state.rulesFilterRole, action.next) }
    case 'set-rules-action':
      return { ...state, rulesAction: applyUpdater(state.rulesAction, action.next) }
    case 'set-rules-feedback':
      return { ...state, rulesFeedback: applyUpdater(state.rulesFeedback, action.next) }
    case 'set-bucket-action':
      return { ...state, bucketAction: applyUpdater(state.bucketAction, action.next) }
    case 'set-bucket-feedback':
      return {
        ...state,
        bucketFeedback: applyUpdater(state.bucketFeedback, action.next),
        ...(action.tone === undefined ? {} : { bucketFeedbackTone: action.tone }),
        ...(action.scope === undefined ? {} : { bucketFeedbackScope: action.scope }),
      }
    case 'set-starter-conflict':
      return { ...state, starterConflict: action.conflict }
    case 'bump-interface-refresh':
      return {
        ...state,
        interfaceRefreshTick: action.next === undefined
          ? state.interfaceRefreshTick + 1
          : applyUpdater(state.interfaceRefreshTick, action.next),
      }
    case 'bump-created-count':
      return { ...state, createdCount: state.createdCount + 1 }
    case 'bump-intent-tick':
      return { ...state, intentTick: state.intentTick + 1 }
  }
}
