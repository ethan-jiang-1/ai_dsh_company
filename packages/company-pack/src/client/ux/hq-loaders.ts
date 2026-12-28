/**
 * Extracted async data-loading hooks for Dream Team HQ (`company-hq.tsx`).
 *
 * Isolates collaboration-inbox / role-interface / pulse polling and
 * charter / policy-lines loading behind clean scope-guarded React hooks.
 * Zero CJK string literals and zero type escapes.
 */
import { useEffect, useRef, useState } from 'react'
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
import type { CharterLoadState } from './hq-state.ts'

export type HqInboxProblem = 'truncated' | 'unreadable' | 'malformed' | null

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
}): {
  readonly interfaceCards: Readonly<Partial<Record<RoleId, RoleInterfaceCard>>>
  readonly truncatedInterfaces: readonly RoleId[]
  readonly cappedInterfaceTitles: Readonly<Partial<Record<RoleId, number>>>
  readonly collaborationInbox: CollaborationInboxSnapshot
  readonly collaborationPulse: CollaborationPulseSnapshot
  readonly pulseTruncated: boolean
  readonly inboxProblem: HqInboxProblem
} {
  const [interfaceCards, setInterfaceCards] = useState<Readonly<Partial<Record<RoleId, RoleInterfaceCard>>>>({})
  const [truncatedInterfaces, setTruncatedInterfaces] = useState<readonly RoleId[]>([])
  const [cappedInterfaceTitles, setCappedInterfaceTitles] = useState<Readonly<Partial<Record<RoleId, number>>>>({})
  const [collaborationInbox, setCollaborationInbox] = useState<CollaborationInboxSnapshot>(EMPTY_COLLABORATION_INBOX)
  const [collaborationPulse, setCollaborationPulse] = useState<CollaborationPulseSnapshot>(EMPTY_COLLABORATION_PULSE)
  const [pulseTruncated, setPulseTruncated] = useState(false)
  const [inboxProblem, setInboxProblem] = useState<HqInboxProblem>(null)
  const inboxScopeRef = useRef<string | null>(null)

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

  useEffect(() => {
    if (mode !== 'multi-node' || primaryId === undefined || readWorkspaceFile === undefined) {
      inboxScopeRef.current = charterScopeKey
      setInterfaceCards({})
      setTruncatedInterfaces([])
      setCappedInterfaceTitles({})
      setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
      setCollaborationPulse(EMPTY_COLLABORATION_PULSE)
      setPulseTruncated(false)
      setInboxProblem(null)
      return
    }
    if (inboxScopeRef.current !== charterScopeKey) {
      inboxScopeRef.current = charterScopeKey
      setInterfaceCards({})
      setTruncatedInterfaces([])
      setCappedInterfaceTitles({})
      setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
      setCollaborationPulse(EMPTY_COLLABORATION_PULSE)
      setPulseTruncated(false)
      setInboxProblem(null)
    }
    const controller = new AbortController()
    void Promise.all([
      Promise.all(
        ROLE_IDS.map(async (roleId) => {
          const res = await readWorkspaceFile(primaryId, `${RUN_BUNDLE_PATHS.kb}/${roleId}/interface.md`, INTERFACE_CARD_READ_LIMIT, controller.signal)
            .catch((error: unknown) => {
              warnUnlessAbort(`company:hq role-interface ${roleId}`, error)
              return { ok: false as const, reason: 'read-failed' }
            })
          const card = res.ok ? parseRoleInterfaceCard(res.text) : null
          return [roleId, card, res.ok && !res.eof, card?.publicTitlesCapped ?? 0] as const
        }),
      ),
      readWorkspaceFile(primaryId, RUN_BUNDLE_PATHS.collaborationInbox, COLLABORATION_INBOX_READ_LIMIT, controller.signal)
        .catch((error: unknown) => {
          warnUnlessAbort('company:hq collaboration-inbox', error)
          return { ok: false as const, reason: 'read-failed' }
        }),
      readWorkspaceFile(primaryId, RUN_BUNDLE_PATHS.collaborationPulse, COLLABORATION_PULSE_READ_LIMIT, controller.signal)
        .catch((error: unknown) => {
          warnUnlessAbort('company:hq collaboration-pulse', error)
          return { ok: false as const, reason: 'read-failed' }
        }),
    ]).then(async ([entries, inboxRes, pulseRes]) => {
      if (controller.signal.aborted) return
      const next: Partial<Record<RoleId, RoleInterfaceCard>> = {}
      const nextTruncated: RoleId[] = []
      const nextCapped: Partial<Record<RoleId, number>> = {}
      for (const [roleId, card, truncated, titlesCapped] of entries) {
        if (card !== null) next[roleId] = card
        if (card !== null && truncated) nextTruncated.push(roleId)
        if (card !== null && titlesCapped > 0) nextCapped[roleId] = titlesCapped
      }
      setInterfaceCards(next)
      setTruncatedInterfaces(nextTruncated)
      setCappedInterfaceTitles(nextCapped)
      if (inboxRes.ok && inboxRes.eof) {
        const parsedInbox = parseCollaborationInboxResult(inboxRes.text)
        if (parsedInbox.ok) {
          setCollaborationInbox(parsedInbox.snapshot)
          setInboxProblem(null)
        } else if (parsedInbox.reason === 'empty') {
          setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
          setInboxProblem(null)
        } else {
          setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
          setInboxProblem('malformed')
        }
      } else if (inboxRes.ok) {
        setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
        setInboxProblem('truncated')
      } else if (inboxRes.reason.startsWith('read-denied:') && workspaceFileExists !== undefined) {
        let exists = false
        try {
          exists = await workspaceFileExists(primaryId, RUN_BUNDLE_PATHS.collaborationInbox, controller.signal)
        } catch (error: unknown) {
          warnUnlessAbort('company:hq inbox exists probe', error)
          exists = false
        }
        if (isSignalAborted(controller.signal)) return
        setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
        setInboxProblem(exists ? 'unreadable' : null)
      } else if (inboxRes.reason.startsWith('read-denied:')) {
        setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
        setInboxProblem(null)
      } else {
        setCollaborationInbox(EMPTY_COLLABORATION_INBOX)
        setInboxProblem('unreadable')
      }
      setCollaborationPulse(pulseRes.ok && pulseRes.eof ? parseCollaborationPulse(pulseRes.text) : EMPTY_COLLABORATION_PULSE)
      setPulseTruncated(pulseRes.ok && !pulseRes.eof)
    })
    return () => { controller.abort() }
  }, [charterScopeKey, mode, primaryId, readWorkspaceFile, refreshTick, workspaceFileExists])

  return {
    interfaceCards,
    truncatedInterfaces,
    cappedInterfaceTitles,
    collaborationInbox,
    collaborationPulse,
    pulseTruncated,
    inboxProblem,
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
  const [charterState, setCharterState] = useState<CharterLoadState>({ kind: 'loading', scopeKey: '' })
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

  useEffect(() => {
    if (primaryId === undefined || (readCompanyDoc === undefined && readPolicyLines === undefined)) {
      setCharterState({
        kind: 'ready',
        scopeKey: charterScopeKey,
        charter: null,
        policyLines: [],
        policyFileTruncated: false,
        policyItemsTruncated: false,
        charterTruncated: false,
      })
      return
    }
    const controller = new AbortController()
    setCharterState(prev => (
      prev.kind === 'ready' && prev.scopeKey === charterScopeKey
        ? prev
        : { kind: 'loading', scopeKey: charterScopeKey }
    ))
    void Promise.all([
      readCompanyDoc !== undefined
        ? readCompanyDoc(primaryId, controller.signal).catch((error: unknown) => {
          warnUnlessAbort('company:hq charter', error)
          return { ok: false as const, reason: 'read-failed' }
        })
        : Promise.resolve({ ok: false as const, reason: 'unavailable' }),
      readPolicyLines !== undefined
        ? readPolicyLines(primaryId, controller.signal).catch((error: unknown) => {
          warnUnlessAbort('company:hq policy-lines', error)
          return { ok: false as const, reason: 'read-failed' }
        })
        : Promise.resolve({ ok: false as const, reason: 'unavailable' }),
    ]).then(([companyRes, policyRes]) => {
      if (controller.signal.aborted) return
      const parsedPolicy = policyRes.ok ? parsePolicyLinesWithMeta(policyRes.text) : emptyBounded<PolicyLineSummary>()
      setCharterState({
        kind: 'ready',
        scopeKey: charterScopeKey,
        charter: companyRes.ok ? parseCompanyCharter(companyRes.text) : null,
        policyLines: parsedPolicy.items,
        policyFileTruncated: policyRes.ok && !policyRes.eof,
        policyItemsTruncated: policyRes.ok && parsedPolicy.truncated,
        charterTruncated: companyRes.ok && !companyRes.eof,
      })
    })
    return () => { controller.abort() }
  }, [charterScopeKey, charterRefreshTick, primaryId, readCompanyDoc, readPolicyLines])

  return charterState
}
