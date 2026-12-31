/**
 * Extracted async data-loading hooks for Dream Team HQ (`company-hq.tsx`).
 *
 * Isolates collaboration-inbox / role-interface / pulse polling and
 * charter / policy-lines loading behind clean scope-guarded React hooks.
 * Zero CJK string literals and zero type escapes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  detectComplexPolicyLabels,
  parseCompanyCharter,
  parsePolicyLinesWithMeta,
  type PolicyLineSummary,
} from '../../lib/company/charter-docs.ts'
import { extractPolicyRawLines } from '../../lib/company/charter-edit.ts'
import { emptyBounded } from '../../lib/shared/bounded.ts'
import { type RoleInterfaceCard } from '../../lib/company/role-interface-card.ts'
import {
  EMPTY_COLLABORATION_INBOX,
  parseCollaborationInboxResult,
  type CollaborationInboxSnapshot,
} from '../../lib/company/collaboration-inbox.ts'
import {
  EMPTY_COLLABORATION_PULSE,
  parseCollaborationPulse,
  type CollaborationPulseSnapshot,
} from '../../lib/company/collaboration-pulse.ts'
import { ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import type { ViewerSeatsMode } from '../../lib/company/viewer-seats.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import {
  COLLABORATION_INBOX_READ_LIMIT,
  COLLABORATION_PULSE_READ_LIMIT,
  INTERFACE_CARD_READ_LIMIT,
} from '../contract/read-limits.ts'
import { isSafeCultivationToken } from '../../lib/commands/cultivation-command-codec.ts'
import { encodeSettingsCommand } from '../../lib/commands/company-settings-codec.ts'
import { encodeDeliverablesCommand } from '../../lib/commands/deliverables-command-codec.ts'
import type { CompanyT } from '../locales.ts'
import {
  adoptLine,
  CULTIVATION_CHANGED_EVENT,
  dutyCorrectLine,
  parseEnactedSlug,
  rejectLine,
  resolveDraftProblem,
  revokeLine,
  verifyLine,
  type CultivationActionsFactory,
} from '../contract/cultivation-actions.ts'
import type { CompanyToastSource } from './company-toast.tsx'
import type { InlineCoachingRequest } from './inline-coaching-overlay.tsx'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import { useScopedAsyncLoad } from '../contract/use-scoped-async-load.ts'
import type { SharedHistorySnapshot } from '../contract/attention-source.ts'
import {
  readPendingAcrossSessions,
  type PendingHistoryPlan,
  type SessionPageFace,
} from '../contract/attention-history.ts'
import {
  beginHistoryScan,
  beginRevokeRule,
  beginScopeEpoch,
  clearCompletedBucketAction,
  deriveRoleInterfaceCardState,
  disableHistoryScan,
  failHistoryScan,
  finishHistoryScan,
  initialHistoryScanState,
  isCurrentScopeEpoch,
  isRulesActionBusy,
  resolveBucketActionTarget,
  setBucketActionBusy,
  setVerifyBusy,
  type BucketFeedbackScope,
  type BucketFeedbackTone,
  type CharterLoadState,
  type CollaborationBucketActionState,
  type HqHistoryScanState,
  type HqPageAction,
  type RulesActionState,
  type ScopeEpoch,
} from './hq-state.ts'

export type HqInboxProblem = 'truncated' | 'unreadable' | 'malformed' | null

interface HqCollaborationData {
  readonly interfaceCards: Readonly<Partial<Record<RoleId, RoleInterfaceCard>>>
  readonly truncatedInterfaces: readonly RoleId[]
  readonly cappedInterfaceTitles: Readonly<Partial<Record<RoleId, number>>>
  readonly collaborationInbox: CollaborationInboxSnapshot
  readonly collaborationPulse: CollaborationPulseSnapshot
  readonly pulseTruncated: boolean
  readonly inboxProblem: HqInboxProblem
}

const EMPTY_COLLABORATION_DATA: HqCollaborationData = {
  interfaceCards: {},
  truncatedInterfaces: [],
  cappedInterfaceTitles: {},
  collaborationInbox: EMPTY_COLLABORATION_INBOX,
  collaborationPulse: EMPTY_COLLABORATION_PULSE,
  pulseTruncated: false,
  inboxProblem: null,
}

export interface CharterWorkspaceReadResult {
  readonly companyRawText: string | null
  readonly companyTruncated: boolean
  readonly policyRawText: string | null
  readonly policyTruncated: boolean
}

interface HqCharterData {
  readonly charter: ReturnType<typeof parseCompanyCharter>
  readonly policyLines: readonly PolicyLineSummary[]
  readonly policyFileTruncated: boolean
  readonly policyItemsTruncated: boolean
  readonly charterTruncated: boolean
  readonly companyRawText: string | null
  readonly policyRawText: string | null
  readonly complexPolicyLabels: readonly string[]
  readonly policyRawLines: Readonly<Record<string, string>>
}

const EMPTY_COMPLEX_LABELS: readonly string[] = []
const EMPTY_POLICY_RAW_LINES: Readonly<Record<string, string>> = {}

const EMPTY_CHARTER_DATA: HqCharterData = {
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

function isSignalAborted(sig: { readonly aborted: boolean }): boolean {
  return sig.aborted
}

export function useHqFocusRefresh(): number {
  const [focusTick, setFocusTick] = useState(0)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onFocus = (): void => { setFocusTick(v => v + 1) }
    window.addEventListener('focus', onFocus)
    return () => { window.removeEventListener('focus', onFocus) }
  }, [])
  return focusTick
}

export function useHqCollaborationData({
  mode,
  primaryId,
  charterScopeKey,
  section,
  refreshTick,
  focusTick = 0,
  setRefreshTick,
  readWorkspaceFile,
  workspaceFileExists,
}: {
  readonly mode: ViewerSeatsMode
  readonly primaryId: SessionId | undefined
  readonly charterScopeKey: string
  readonly section: string
  readonly refreshTick: number
  readonly focusTick?: number
  readonly setRefreshTick: (updater: (v: number) => number) => void
  readonly readWorkspaceFile?: ((
    sessionId: SessionId,
    path: string,
    limit: number,
    signal: AbortSignal,
  ) => Promise<WorkspaceTextRead>) | undefined
  readonly workspaceFileExists?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<boolean>) | undefined
}): HqCollaborationData & { readonly collaborationLoading: boolean } {
  const inFlightRef = useRef(false)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onChanged = (): void => { setRefreshTick(v => v + 1) }
    window.addEventListener(CULTIVATION_CHANGED_EVENT, onChanged)
    return () => { window.removeEventListener(CULTIVATION_CHANGED_EVENT, onChanged) }
  }, [setRefreshTick])

  useEffect(() => {
    if (focusTick > 0) setRefreshTick(v => v + 1)
  }, [focusTick, setRefreshTick])

  useEffect(() => {
    if (mode !== 'multi-node' || primaryId === undefined) return
    if (section !== 'overview' && section !== 'cultivation') return
    setRefreshTick(v => v + 1)
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      if (inFlightRef.current) return
      setRefreshTick(v => v + 1)
    }, 5000)
    return () => { clearInterval(timer) }
  }, [mode, primaryId, section, setRefreshTick])

  const loadCollaboration = useCallback(async (signal: AbortSignal): Promise<HqCollaborationData> => {
    if (primaryId === undefined || readWorkspaceFile === undefined) return EMPTY_COLLABORATION_DATA
    inFlightRef.current = true
    try {
      const [entries, inboxRes, pulseRes] = await Promise.all([
        Promise.all(
          ROLE_IDS.map(async (roleId) => {
            const res = await readWorkspaceFile(primaryId, `${RUN_BUNDLE_PATHS.kb}/${roleId}/interface.md`, INTERFACE_CARD_READ_LIMIT, signal)
              .catch((error: unknown) => {
                warnUnlessAbort(`company:hq role-interface ${roleId}`, error)
                return { ok: false as const, reason: 'read-failed' }
              })
            return { roleId, res }
          }),
        ),
        readWorkspaceFile(primaryId, RUN_BUNDLE_PATHS.collaborationInbox, COLLABORATION_INBOX_READ_LIMIT, signal)
          .catch((error: unknown) => {
            warnUnlessAbort('company:hq collaboration-inbox', error)
            return { ok: false as const, reason: 'read-failed' }
          }),
        readWorkspaceFile(primaryId, RUN_BUNDLE_PATHS.collaborationPulse, COLLABORATION_PULSE_READ_LIMIT, signal)
          .catch((error: unknown) => {
            warnUnlessAbort('company:hq collaboration-pulse', error)
            return { ok: false as const, reason: 'read-failed' }
          }),
      ])
      const { interfaceCards: next, truncatedInterfaces: nextTruncated, cappedInterfaceTitles: nextCapped } =
        deriveRoleInterfaceCardState(entries)
      let collaborationInbox: CollaborationInboxSnapshot = EMPTY_COLLABORATION_INBOX
      let inboxProblem: HqInboxProblem = null
      if (inboxRes.ok && inboxRes.eof) {
        const parsedInbox = parseCollaborationInboxResult(inboxRes.text)
        if (parsedInbox.ok) {
          collaborationInbox = parsedInbox.snapshot
        } else if (parsedInbox.reason !== 'empty') {
          inboxProblem = 'malformed'
        }
      } else if (inboxRes.ok) {
        inboxProblem = 'truncated'
      } else if (inboxRes.reason.startsWith('read-denied:') && workspaceFileExists !== undefined) {
        let exists = false
        try {
          exists = await workspaceFileExists(primaryId, RUN_BUNDLE_PATHS.collaborationInbox, signal)
        } catch (error: unknown) {
          warnUnlessAbort('company:hq inbox exists probe', error)
          exists = false
        }
        if (isSignalAborted(signal)) return EMPTY_COLLABORATION_DATA
        inboxProblem = exists ? 'unreadable' : null
      } else if (!inboxRes.reason.startsWith('read-denied:')) {
        inboxProblem = 'unreadable'
      }
      return {
        interfaceCards: next,
        truncatedInterfaces: nextTruncated,
        cappedInterfaceTitles: nextCapped,
        collaborationInbox,
        collaborationPulse: pulseRes.ok && pulseRes.eof ? parseCollaborationPulse(pulseRes.text) : EMPTY_COLLABORATION_PULSE,
        pulseTruncated: pulseRes.ok && !pulseRes.eof,
        inboxProblem,
      }
    } finally {
      inFlightRef.current = false
    }
  }, [primaryId, readWorkspaceFile, workspaceFileExists])

  const loadState = useScopedAsyncLoad<HqCollaborationData>({
    scopeKey: charterScopeKey,
    enabled: mode === 'multi-node' && primaryId !== undefined && readWorkspaceFile !== undefined,
    fallbackData: EMPTY_COLLABORATION_DATA,
    refreshKey: refreshTick,
    keepDataOnRefresh: true,
    load: loadCollaboration,
    onError: (error) => { warnUnlessAbort('company:hq collaboration-data', error) },
  })
  const data = loadState.status === 'ready' ? loadState.data : EMPTY_COLLABORATION_DATA
  return {
    ...data,
    collaborationLoading: loadState.status === 'loading',
  }
}

export function useHqCharterData({
  primaryId,
  workspacePath,
  charterScopeKey,
  section,
  focusTick = 0,
  refreshNonce = 0,
  readCompanyDoc,
  readPolicyLines,
  readCharterByWorkspace,
}: {
  readonly primaryId: SessionId | undefined
  readonly workspacePath?: string | undefined
  readonly charterScopeKey: string
  readonly section: string
  readonly focusTick?: number
  readonly refreshNonce?: number
  readonly readCompanyDoc?: ((sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly readPolicyLines?: ((sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly readCharterByWorkspace?: ((workspacePath: string, signal: AbortSignal) => Promise<CharterWorkspaceReadResult | null>) | undefined
}): CharterLoadState {
  const [charterRefreshTick, setCharterRefreshTick] = useState(0)

  useEffect(() => {
    if (section === 'overview' || section === 'strategy' || section === 'cultivation') {
      setCharterRefreshTick(v => v + 1)
    }
  }, [section])

  useEffect(() => {
    if (focusTick > 0) setCharterRefreshTick(v => v + 1)
  }, [focusTick])

  useEffect(() => {
    if (refreshNonce > 0) setCharterRefreshTick(v => v + 1)
  }, [refreshNonce])

  const loadCharter = useCallback(async (signal: AbortSignal): Promise<HqCharterData> => {
    if (primaryId === undefined) {
      if (workspacePath === undefined || workspacePath === '' || readCharterByWorkspace === undefined) {
        return EMPTY_CHARTER_DATA
      }
      const direct = await readCharterByWorkspace(workspacePath, signal).catch((error: unknown) => {
        warnUnlessAbort('company:hq charter-by-workspace', error)
        return null
      })
      if (direct === null) return EMPTY_CHARTER_DATA
      const parsedPolicy = direct.policyRawText !== null
        ? parsePolicyLinesWithMeta(direct.policyRawText)
        : emptyBounded<PolicyLineSummary>()
      return {
        charter: direct.companyRawText !== null ? parseCompanyCharter(direct.companyRawText) : null,
        policyLines: parsedPolicy.items,
        policyFileTruncated: direct.policyTruncated,
        policyItemsTruncated: direct.policyRawText !== null && parsedPolicy.truncated,
        charterTruncated: direct.companyTruncated,
        companyRawText: direct.companyRawText,
        policyRawText: direct.policyRawText,
        complexPolicyLabels: direct.policyRawText !== null ? [...detectComplexPolicyLabels(direct.policyRawText)] : EMPTY_COMPLEX_LABELS,
        policyRawLines: direct.policyRawText !== null ? extractPolicyRawLines(direct.policyRawText) : EMPTY_POLICY_RAW_LINES,
      }
    }
    const [companyRes, policyRes] = await Promise.all([
      readCompanyDoc !== undefined
        ? readCompanyDoc(primaryId, signal).catch((error: unknown) => {
          warnUnlessAbort('company:hq charter', error)
          return { ok: false as const, reason: 'read-failed' }
        })
        : Promise.resolve({ ok: false as const, reason: 'unavailable' }),
      readPolicyLines !== undefined
        ? readPolicyLines(primaryId, signal).catch((error: unknown) => {
          warnUnlessAbort('company:hq policy-lines', error)
          return { ok: false as const, reason: 'read-failed' }
        })
        : Promise.resolve({ ok: false as const, reason: 'unavailable' }),
    ])
    const parsedPolicy = policyRes.ok ? parsePolicyLinesWithMeta(policyRes.text) : emptyBounded<PolicyLineSummary>()
    return {
      charter: companyRes.ok ? parseCompanyCharter(companyRes.text) : null,
      policyLines: parsedPolicy.items,
      policyFileTruncated: policyRes.ok && !policyRes.eof,
      policyItemsTruncated: policyRes.ok && parsedPolicy.truncated,
      charterTruncated: companyRes.ok && !companyRes.eof,
      companyRawText: companyRes.ok ? companyRes.text : null,
      policyRawText: policyRes.ok ? policyRes.text : null,
      complexPolicyLabels: policyRes.ok ? [...detectComplexPolicyLabels(policyRes.text)] : EMPTY_COMPLEX_LABELS,
      policyRawLines: policyRes.ok ? extractPolicyRawLines(policyRes.text) : EMPTY_POLICY_RAW_LINES,
    }
  }, [primaryId, workspacePath, readCompanyDoc, readPolicyLines, readCharterByWorkspace])

  const loadState = useScopedAsyncLoad<HqCharterData>({
    scopeKey: charterScopeKey,
    enabled: (primaryId !== undefined && (readCompanyDoc !== undefined || readPolicyLines !== undefined))
      || (primaryId === undefined && workspacePath !== undefined && workspacePath !== '' && readCharterByWorkspace !== undefined),
    fallbackData: EMPTY_CHARTER_DATA,
    refreshKey: charterRefreshTick,
    keepDataOnRefresh: true,
    load: loadCharter,
    onError: (error) => { warnUnlessAbort('company:hq charter-data', error) },
  })

  if (loadState.status === 'loading') {
    return { kind: 'loading', scopeKey: charterScopeKey }
  }
  const data = loadState.status === 'ready' ? loadState.data : EMPTY_CHARTER_DATA
  return {
    kind: 'ready',
    scopeKey: charterScopeKey,
    ...data,
  }
}

export function useHqHistoryScan({
  historyScan,
  pageHistory,
  useSharedHistory,
  sharedHistory,
  isSharedHistoryCovering,
  primaryCwd,
  hasUncoveredWorkshopSession,
}: {
  readonly historyScan: PendingHistoryPlan
  readonly pageHistory: SessionPageFace | undefined
  readonly useSharedHistory: boolean
  readonly sharedHistory: { getSnapshot(): SharedHistorySnapshot } | undefined
  readonly isSharedHistoryCovering: (snap: SharedHistorySnapshot | undefined) => boolean
  readonly primaryCwd: string | undefined
  readonly hasUncoveredWorkshopSession: boolean
}): HqHistoryScanState {
  const [historyScanState, setHistoryScanState] = useState<HqHistoryScanState>(() => initialHistoryScanState(pageHistory !== undefined))
  useEffect(() => {
    if (useSharedHistory || isSharedHistoryCovering(sharedHistory?.getSnapshot())) {
      setHistoryScanState(prev => (prev.kind === 'disabled' ? prev : disableHistoryScan()))
      return
    }
    const targets = historyScan.targets
    if (targets.length === 0 || pageHistory === undefined) {
      setHistoryScanState(disableHistoryScan())
      return
    }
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
  }, [historyScan.idsKey, historyScan.pulseKey, pageHistory, useSharedHistory, sharedHistory, primaryCwd, hasUncoveredWorkshopSession])
  return historyScanState
}

/**
 * Cohesive controller hook encapsulating HQ rules & four-bucket async mutations,
 * ref-guarded concurrency locks, and `ScopeEpoch` cancellation on scope changes.
 */
export function useHqActionControllers({
  t,
  charterScopeKey,
  viewerMode,
  primarySeat,
  primaryId,
  selfSessionId,
  rulesAction,
  bucketAction,
  bucketBusyKey,
  dispatchUi,
  cultivationActions,
  refreshRules,
  toastSource,
  openInlineCoaching,
  selectCultivationRole,
  selectSection,
}: {
  readonly t: CompanyT
  readonly charterScopeKey: string
  readonly viewerMode: ViewerSeatsMode
  readonly primarySeat: RoleId
  readonly primaryId: SessionId | undefined
  readonly selfSessionId: SessionId | undefined
  readonly rulesAction: RulesActionState
  readonly bucketAction: CollaborationBucketActionState
  readonly bucketBusyKey: string | null
  readonly dispatchUi: (action: HqPageAction) => void
  readonly cultivationActions: CultivationActionsFactory
  readonly refreshRules: () => void
  readonly toastSource: CompanyToastSource | undefined
  readonly openInlineCoaching: ((request: InlineCoachingRequest) => void) | undefined
  readonly selectCultivationRole: ((role: RoleId | null) => void) | undefined
  readonly selectSection: (next: 'overview' | 'ledger' | 'strategy' | 'cultivation') => void
}) {
  const mountedRef = useRef(true)
  const rulesBusyRef = useRef(false)
  const bucketBusyRef = useRef(false)
  const scopeEpochRef = useRef<ScopeEpoch>({ key: charterScopeKey, epoch: 0 })
  const rulesBusy = isRulesActionBusy(rulesAction)

  const setters = useMemo(() => ({
    setInterfaceRefreshTick: (next: number | ((v: number) => number)) => { dispatchUi({ type: 'bump-interface-refresh', next }) },
    setRulesFilterRole: (next: RoleId | 'all' | ((v: RoleId | 'all') => RoleId | 'all')) => { dispatchUi({ type: 'set-rules-filter', next }) },
    setRulesAction: (next: RulesActionState | ((v: RulesActionState) => RulesActionState)) => { dispatchUi({ type: 'set-rules-action', next }) },
    setRulesFeedback: (next: string | null | ((v: string | null) => string | null)) => { dispatchUi({ type: 'set-rules-feedback', next }) },
    setBucketAction: (next: CollaborationBucketActionState | ((v: CollaborationBucketActionState) => CollaborationBucketActionState)) => { dispatchUi({ type: 'set-bucket-action', next }) },
    setBucketFeedback: (
      next: string | null | ((v: string | null) => string | null),
      opts?: { readonly tone?: BucketFeedbackTone; readonly scope?: BucketFeedbackScope },
    ) => {
      dispatchUi({
        type: 'set-bucket-feedback',
        next,
        ...(opts?.tone === undefined ? {} : { tone: opts.tone }),
        ...(opts?.scope === undefined ? {} : { scope: opts.scope }),
      })
    },
  }), [dispatchUi])

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  useEffect(() => {
    scopeEpochRef.current = beginScopeEpoch(scopeEpochRef.current, charterScopeKey)
    rulesBusyRef.current = false
    bucketBusyRef.current = false
    dispatchUi({ type: 'scope-changed' })
  }, [charterScopeKey, dispatchUi])

  const triggerInlineEnact = useCallback((defaultRole?: RoleId) => {
    const target = resolveBucketActionTarget({ mode: viewerMode, selfSessionId, primaryId })
    if (!target.ok) {
      if (target.reason === 'need-self-session') setters.setBucketFeedback(t('toast.cultivationNeedSession'))
      return
    }
    const targetRole = defaultRole ?? primarySeat
    if (openInlineCoaching !== undefined) {
      openInlineCoaching({ sessionId: target.sessionId, defaultRole: targetRole })
      return
    }
    selectCultivationRole?.(targetRole)
    selectSection('cultivation')
  }, [openInlineCoaching, primaryId, primarySeat, selectCultivationRole, selectSection, selfSessionId, setters, t, viewerMode])

  const resolveRuleSessionTarget = useCallback((): SessionId | undefined => {
    const target = resolveBucketActionTarget({ mode: viewerMode, selfSessionId, primaryId })
    if (!target.ok) {
      if (target.reason === 'need-self-session') setters.setRulesFeedback(t('toast.cultivationNeedSession'))
      return undefined
    }
    return rulesBusyRef.current || rulesBusy ? undefined : target.sessionId
  }, [primaryId, rulesBusy, selfSessionId, setters, t, viewerMode])

  const handleRevokeRule = useCallback(async (roleId: string, slug: string): Promise<void> => {
    const sessionId = resolveRuleSessionTarget()
    if (sessionId === undefined) return
    const lang = t('meta.language') === 'en' ? 'en' : 'zh'
    const draft = revokeLine(slug, roleId, lang)
    if (!draft.ok) { setters.setRulesFeedback(resolveDraftProblem(draft.problem, lang)); return }
    const capturedEpoch = scopeEpochRef.current
    rulesBusyRef.current = true
    setters.setRulesAction(beginRevokeRule(`${roleId}:${slug}`))
    setters.setRulesFeedback(null)
    try {
      const outcome = await cultivationActions(sessionId).run(draft.line)
      if (!mountedRef.current || !isCurrentScopeEpoch(scopeEpochRef.current, capturedEpoch)) return
      rulesBusyRef.current = false
      setters.setRulesAction({ kind: 'idle' })
      if (outcome.ok) {
        if (typeof window === 'undefined') refreshRules()
        toastSource?.notify(t('coaching.undoneToast'), 'success')
      } else setters.setRulesFeedback(outcome.text)
    } catch (error) {
      if (!mountedRef.current || !isCurrentScopeEpoch(scopeEpochRef.current, capturedEpoch)) return
      rulesBusyRef.current = false
      setters.setRulesAction({ kind: 'idle' })
      setters.setRulesFeedback(error instanceof Error ? error.message : String(error))
    }
  }, [cultivationActions, refreshRules, resolveRuleSessionTarget, setters, t, toastSource])

  const handleVerifyRule = useCallback(async (recordId: string, roleId: string, evidence: string): Promise<void> => {
    const sessionId = resolveRuleSessionTarget()
    if (sessionId === undefined) return
    const trimmed = evidence.trim()
    if (trimmed === '') { setters.setRulesFeedback(t('hq.rules.verifyEvidenceRequired')); return }
    const lang = t('meta.language') === 'en' ? 'en' : 'zh'
    const draft = verifyLine(recordId, 'pass', trimmed, roleId, lang)
    if (!draft.ok) { setters.setRulesFeedback(resolveDraftProblem(draft.problem, lang)); return }
    const capturedEpoch = scopeEpochRef.current
    rulesBusyRef.current = true
    setters.setRulesAction(cur => setVerifyBusy(cur, true))
    setters.setRulesFeedback(null)
    try {
      const outcome = await cultivationActions(sessionId).run(draft.line)
      if (!mountedRef.current || !isCurrentScopeEpoch(scopeEpochRef.current, capturedEpoch)) return
      rulesBusyRef.current = false
      if (outcome.ok) {
        setters.setRulesAction({ kind: 'idle' })
        if (typeof window === 'undefined') refreshRules()
        toastSource?.notify(outcome.text, 'success')
      } else {
        setters.setRulesAction(cur => setVerifyBusy(cur, false))
        setters.setRulesFeedback(outcome.text)
      }
    } catch (error) {
      if (!mountedRef.current || !isCurrentScopeEpoch(scopeEpochRef.current, capturedEpoch)) return
      rulesBusyRef.current = false
      setters.setRulesAction(cur => setVerifyBusy(cur, false))
      setters.setRulesFeedback(error instanceof Error ? error.message : String(error))
    }
  }, [cultivationActions, refreshRules, resolveRuleSessionTarget, setters, t, toastSource])

  const runBucketAction = useCallback(async (
    key: string,
    command: string,
    explicitTargetSessionId?: SessionId,
    scope: 'overview' | 'cultivation' = 'overview',
  ): Promise<Awaited<ReturnType<ReturnType<CultivationActionsFactory>['run']>> | undefined> => {
    const target = resolveBucketActionTarget({
      mode: viewerMode,
      selfSessionId,
      primaryId,
      explicitTargetSessionId,
    })
    if (!target.ok) {
      if (target.reason === 'need-self-session') {
        setters.setBucketFeedback(t('toast.cultivationNeedSession'), { tone: 'error', scope })
      }
      return undefined
    }
    if (bucketBusyRef.current || bucketBusyKey !== null) return undefined
    const capturedEpoch = scopeEpochRef.current
    bucketBusyRef.current = true
    setters.setBucketAction(cur => setBucketActionBusy(cur, key, true))
    setters.setBucketFeedback(null)
    try {
      const outcome = await cultivationActions(target.sessionId).run(command)
      return !mountedRef.current || !isCurrentScopeEpoch(scopeEpochRef.current, capturedEpoch) ? undefined : outcome
    } catch (error) {
      if (mountedRef.current && isCurrentScopeEpoch(scopeEpochRef.current, capturedEpoch)) {
        setters.setBucketFeedback(error instanceof Error ? error.message : String(error), { tone: 'error', scope })
      }
      return undefined
    } finally {
      if (mountedRef.current && isCurrentScopeEpoch(scopeEpochRef.current, capturedEpoch)) {
        bucketBusyRef.current = false
        setters.setBucketAction(cur => setBucketActionBusy(cur, key, false))
      }
    }
  }, [bucketBusyKey, cultivationActions, primaryId, selfSessionId, setters, t, viewerMode])

  const handleDutyCorrect = useCallback(async (consultId: string): Promise<void> => {
    if (!primaryId || bucketBusyRef.current || bucketBusyKey !== null) return
    const text = bucketAction.kind === 'correcting' ? bucketAction.draft.trim() : ''
    if (text === '') return
    const lang = t('meta.language') === 'en' ? 'en' : 'zh'
    const draft = dutyCorrectLine(consultId, text, lang)
    if (!draft.ok) {
      setters.setBucketFeedback(resolveDraftProblem(draft.problem, lang), { tone: 'error', scope: 'overview' })
      return
    }
    const outcome = await runBucketAction(`correct:${consultId}`, draft.line)
    if (outcome === undefined) return
    if (!outcome.ok) { setters.setBucketFeedback(outcome.text, { tone: 'error', scope: 'overview' }); return }
    setters.setBucketAction(cur => clearCompletedBucketAction(cur, { kind: 'correcting', consultId }))
    setters.setBucketFeedback(t('hq.fourBuckets.correctSent'), { tone: 'info', scope: 'overview' })
    setters.setInterfaceRefreshTick(v => v + 1)
  }, [bucketAction, bucketBusyKey, primaryId, runBucketAction, setters, t])

  const handleSuggestionAdopt = useCallback(async (recordId: string, targetRole?: string): Promise<void> => {
    const target = resolveBucketActionTarget({ mode: viewerMode, selfSessionId, primaryId })
    if (!target.ok) { setters.setBucketFeedback(t('toast.cultivationNeedSession'), { tone: 'error', scope: 'overview' }); return }
    const lang = t('meta.language') === 'en' ? 'en' : 'zh'
    const draft = adoptLine(recordId, lang, targetRole)
    if (!draft.ok) { setters.setBucketFeedback(resolveDraftProblem(draft.problem, lang), { tone: 'error', scope: 'overview' }); return }
    const outcome = await runBucketAction(`adopt:${recordId}`, draft.line, target.sessionId)
    if (outcome === undefined) return
    setters.setBucketFeedback(outcome.text, { tone: outcome.ok ? 'info' : 'error', scope: 'overview' })
    if (!outcome.ok) return
    setters.setInterfaceRefreshTick(v => v + 1)
    if (toastSource === undefined) return
    const defaultAdoptSlug = `method-${recordId}`
    const adoptedSlug = parseEnactedSlug(outcome.text) ?? (isSafeCultivationToken(defaultAdoptSlug) ? defaultAdoptSlug : null)
    let undoing = false
    const toastSeq = toastSource.notify(outcome.text, {
      tone: 'success',
      holdMs: 8000,
      ...(adoptedSlug === null ? {} : {
        actions: [{
          label: t('coaching.undo'),
          prefix: ' · ',
          onClick: () => {
            if (undoing) return
            undoing = true
            toastSource.dismiss(toastSeq)
            const undoDraft = revokeLine(adoptedSlug, targetRole, lang)
            if (!undoDraft.ok) {
              undoing = false
              toastSource.notify(t('coaching.undoFailed', { message: resolveDraftProblem(undoDraft.problem, lang) }))
              return
            }
            void cultivationActions(target.sessionId).run(undoDraft.line).then((revoked) => {
              if (revoked.ok) {
                if (typeof window === 'undefined') refreshRules()
                setters.setInterfaceRefreshTick(v => v + 1)
                toastSource.notify(t('coaching.undoneToast'), 'success')
              } else {
                undoing = false
                toastSource.notify(t('coaching.undoFailed', { message: revoked.text }))
              }
            }).catch((error: unknown) => {
              undoing = false
              toastSource.notify(t('coaching.undoFailed', { message: error instanceof Error ? error.message : String(error) }))
            })
          },
        }],
      }),
    })
  }, [cultivationActions, primaryId, refreshRules, runBucketAction, selfSessionId, setters, t, toastSource, viewerMode])

  const handleSuggestionReject = useCallback(async (recordId: string): Promise<void> => {
    if (bucketBusyRef.current || bucketBusyKey !== null) return
    const target = resolveBucketActionTarget({ mode: viewerMode, selfSessionId, primaryId })
    if (!target.ok) { setters.setBucketFeedback(t('toast.cultivationNeedSession'), { tone: 'error', scope: 'overview' }); return }
    const lang = t('meta.language') === 'en' ? 'en' : 'zh'
    const draft = rejectLine(recordId, bucketAction.kind === 'rejecting' ? bucketAction.draft : '', lang)
    if (!draft.ok) { setters.setBucketFeedback(draft.problem.message, { tone: 'error', scope: 'overview' }); return }
    const outcome = await runBucketAction(`reject:${recordId}`, draft.line, target.sessionId)
    if (outcome === undefined) return
    if (!outcome.ok) { setters.setBucketFeedback(outcome.text, { tone: 'error', scope: 'overview' }); return }
    setters.setBucketAction(cur => clearCompletedBucketAction(cur, { kind: 'rejecting', suggestionId: recordId }))
    setters.setInterfaceRefreshTick(v => v + 1)
  }, [bucketAction, bucketBusyKey, primaryId, runBucketAction, selfSessionId, setters, t, viewerMode])

  const handleRequestSignoff = useCallback(async (roleId: RoleId): Promise<void> => {
    if (!primaryId || bucketBusyRef.current || bucketBusyKey !== null || bucketAction.kind !== 'requesting-signoff') return
    const line = bucketAction.line.trim()
    const summary = bucketAction.summary.trim()
    if (line === '' || summary === '') return
    const slug = bucketAction.slug.trim()
    const encoded = encodeDeliverablesCommand({
      kind: 'request-signoff',
      role: roleId,
      line,
      summary,
      ...(slug === '' ? {} : { deliverableSlug: slug }),
    })
    if (!encoded.ok) {
      setters.setBucketFeedback(
        encoded.code === 'invalid-slug' ? t('hq.requestSignoff.invalidSlug') : t('hq.requestSignoff.invalidLine'),
        { tone: 'error', scope: 'cultivation' },
      )
      return
    }
    const outcome = await runBucketAction(`signoff:${roleId}`, encoded.line, undefined, 'cultivation')
    if (outcome === undefined) return
    setters.setBucketFeedback(outcome.text, { tone: outcome.ok ? 'info' : 'error', scope: 'cultivation' })
    if (outcome.ok) setters.setBucketAction(cur => clearCompletedBucketAction(cur, { kind: 'requesting-signoff', role: roleId }))
  }, [bucketAction, bucketBusyKey, primaryId, runBucketAction, setters, t])

  const handleTogglePulse = useCallback(async (enabled: boolean): Promise<void> => {
    const outcome = await runBucketAction('pulse-toggle', `/company-settings ${encodeSettingsCommand({ kind: 'pulse', enabled })}`)
    if (outcome === undefined) return
    setters.setBucketFeedback(outcome.text, { tone: outcome.ok ? 'info' : 'error', scope: 'overview' })
    if (outcome.ok) setters.setInterfaceRefreshTick(v => v + 1)
  }, [runBucketAction, setters])

  return {
    ...setters,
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
  }
}
