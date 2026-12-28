/**
 * Extracted async data-loading hooks for Dream Team HQ (`company-hq.tsx`).
 *
 * Isolates collaboration-inbox / role-interface / pulse polling and
 * charter / policy-lines loading behind clean scope-guarded React hooks.
 * Zero CJK string literals and zero type escapes.
 */
import { useCallback, useEffect, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  parseCompanyCharter,
  parsePolicyLinesWithMeta,
  type PolicyLineSummary,
} from '../../lib/company/charter-docs.ts'
import { emptyBounded } from '../../lib/shared/bounded.ts'
import { parseRoleInterfaceCard, type RoleInterfaceCard } from '../../lib/company/role-interface-card.ts'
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
import { CULTIVATION_CHANGED_EVENT } from '../contract/cultivation-actions.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import { useScopedAsyncLoad } from '../contract/use-scoped-async-load.ts'
import type { CharterLoadState } from './hq-state.ts'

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

interface HqCharterData {
  readonly charter: ReturnType<typeof parseCompanyCharter>
  readonly policyLines: readonly PolicyLineSummary[]
  readonly policyFileTruncated: boolean
  readonly policyItemsTruncated: boolean
  readonly charterTruncated: boolean
}

const EMPTY_CHARTER_DATA: HqCharterData = {
  charter: null,
  policyLines: [],
  policyFileTruncated: false,
  policyItemsTruncated: false,
  charterTruncated: false,
}

function isSignalAborted(sig: { readonly aborted: boolean }): boolean {
  return sig.aborted
}

export function useHqCollaborationData({
  mode,
  primaryId,
  charterScopeKey,
  section,
  refreshTick,
  setRefreshTick,
  readWorkspaceFile,
  workspaceFileExists,
}: {
  readonly mode: ViewerSeatsMode
  readonly primaryId: SessionId | undefined
  readonly charterScopeKey: string
  readonly section: string
  readonly refreshTick: number
  readonly setRefreshTick: (updater: (v: number) => number) => void
  readonly readWorkspaceFile?: ((
    sessionId: SessionId,
    path: string,
    limit: number,
    signal: AbortSignal,
  ) => Promise<WorkspaceTextRead>) | undefined
  readonly workspaceFileExists?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<boolean>) | undefined
}): HqCollaborationData & { readonly collaborationLoading: boolean } {
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onChanged = (): void => { setRefreshTick(v => v + 1) }
    window.addEventListener(CULTIVATION_CHANGED_EVENT, onChanged)
    window.addEventListener('focus', onChanged)
    return () => {
      window.removeEventListener(CULTIVATION_CHANGED_EVENT, onChanged)
      window.removeEventListener('focus', onChanged)
    }
  }, [setRefreshTick])

  useEffect(() => {
    if (mode !== 'multi-node' || primaryId === undefined) return
    setRefreshTick(v => v + 1)
    const timer = setInterval(() => { setRefreshTick(v => v + 1) }, 5000)
    return () => { clearInterval(timer) }
  }, [mode, primaryId, section, setRefreshTick])

  const loadCollaboration = useCallback(async (signal: AbortSignal): Promise<HqCollaborationData> => {
    if (primaryId === undefined || readWorkspaceFile === undefined) return EMPTY_COLLABORATION_DATA
    const [entries, inboxRes, pulseRes] = await Promise.all([
      Promise.all(
        ROLE_IDS.map(async (roleId) => {
          const res = await readWorkspaceFile(primaryId, `${RUN_BUNDLE_PATHS.kb}/${roleId}/interface.md`, INTERFACE_CARD_READ_LIMIT, signal)
            .catch((error: unknown) => {
              warnUnlessAbort(`company:hq role-interface ${roleId}`, error)
              return { ok: false as const, reason: 'read-failed' }
            })
          const card = res.ok ? parseRoleInterfaceCard(res.text) : null
          return [roleId, card, res.ok && !res.eof, card?.publicTitlesCapped ?? 0] as const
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
    const next: Partial<Record<RoleId, RoleInterfaceCard>> = {}
    const nextTruncated: RoleId[] = []
    const nextCapped: Partial<Record<RoleId, number>> = {}
    for (const [roleId, card, truncated, titlesCapped] of entries) {
      if (card !== null) next[roleId] = card
      if (card !== null && truncated) nextTruncated.push(roleId)
      if (card !== null && titlesCapped > 0) nextCapped[roleId] = titlesCapped
    }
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
  charterScopeKey,
  section,
  readCompanyDoc,
  readPolicyLines,
}: {
  readonly primaryId: SessionId | undefined
  readonly charterScopeKey: string
  readonly section: string
  readonly readCompanyDoc?: ((sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly readPolicyLines?: ((sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
}): CharterLoadState {
  const [charterRefreshTick, setCharterRefreshTick] = useState(0)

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

  const loadCharter = useCallback(async (signal: AbortSignal): Promise<HqCharterData> => {
    if (primaryId === undefined) return EMPTY_CHARTER_DATA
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
    }
  }, [primaryId, readCompanyDoc, readPolicyLines])

  const loadState = useScopedAsyncLoad<HqCharterData>({
    scopeKey: charterScopeKey,
    enabled: primaryId !== undefined && (readCompanyDoc !== undefined || readPolicyLines !== undefined),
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
