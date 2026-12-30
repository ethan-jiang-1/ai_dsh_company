/**
 * Self-contained Dream Team HQ cultivation workshop split pane.
 *
 * Extracted from `company-hq.tsx` to isolate embedded-session lifecycle/retain/release logic.
 * Contains zero `as unknown as`, zero `Record<string, unknown>`, zero CJK literals, and zero
 * back-imports to `company-hq.tsx`.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionProviderComponent } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ISessions, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { CultivationContext } from '../../lib/cultivation/cultivation-context.ts'
import { roleLabel } from '../../lib/cultivation/cultivation.ts'
import { errorMessage, isAbortError } from '../../lib/shared/error-message.ts'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import type { CompanyT } from '../locales.ts'
import { roleText } from '../roles.ts'
import type { CultivationActionsFactory } from '../contract/cultivation-actions.ts'
import type { ComposeIntentStore } from '../contract/compose-intent-store.ts'
import type { CultivationContextSources } from '../contract/cultivation-context-data.ts'
import {
  useCultivationFeedbackState,
  useCultivationPanelData,
  workspaceLabelOf,
  type CultivationFiles,
  type CultivationFollowEvents,
} from '../contract/cultivation-data.ts'
import type { CultivationBoardProps } from '../contract/hq-views.ts'
import { registerEmbeddedWorkshopSession } from '../contract/workshop-sessions.ts'
import type { ProjectionBag } from '../contract/workspace-text.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './company-hq.module.css'
import uxSharedCss from './ux-shared.module.css'
import { safeStorageGet, safeStorageRemove, safeStorageSet, workshopStorageKey } from './hq-state.ts'

export type WorkshopState =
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

interface WorkshopInputHandle {
  readonly setDraft?: (text: string) => void
}

interface WorkshopBindingLike {
  readonly session?: WorkshopBoundSession
  readonly ctx?: {
    readonly get?: (name: string) => {
      readonly input?: { readonly for?: (ctx: unknown) => WorkshopInputHandle | undefined }
    } | undefined
  }
}

function readWorkshopBinding(ref: SessionReference | undefined): WorkshopBindingLike | undefined {
  return (ref as { readonly binding?: WorkshopBindingLike } | undefined)?.binding
}

function readWorkshopBoundSession(ref: SessionReference | undefined): WorkshopBoundSession | undefined {
  return readWorkshopBinding(ref)?.session
}

function prefillWorkshopDraft(sessions: ISessions, sessionId: SessionId, ref: SessionReference | undefined, text: string): boolean {
  const fromManager = typeof (sessions as { readonly binding?: (id: SessionId) => WorkshopBindingLike | undefined }).binding === 'function'
    ? (sessions as { readonly binding: (id: SessionId) => WorkshopBindingLike | undefined }).binding(sessionId)
    : undefined
  const binding = fromManager ?? readWorkshopBinding(ref)
  const ctx = binding?.ctx
  const input = ctx?.get?.('conversation')?.input?.for?.(ctx)
  if (typeof input?.setDraft === 'function') {
    input.setDraft(text)
    return true
  }
  return false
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

function refSessionId(ref: { readonly sessionId?: SessionId }, fallback: SessionId): SessionId {
  return ref.sessionId ?? fallback
}

export interface HqCultivationWorkshopProps {
  readonly CultivationBoard: ComponentType<CultivationBoardProps>
  readonly mainSessionId: SessionId | undefined
  readonly cwd: string | undefined
  readonly viewerRole: string | null
  readonly byId: Readonly<Record<string, { readonly projectionValues?: ProjectionBag } | undefined>>
  readonly projectionsBySession?: Readonly<Record<string, { readonly values: ProjectionBag } | undefined>>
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
  readonly renderConversationSlot: () => ReactNode
  readonly SessionProvider: SessionProviderComponent
  readonly isKnownCultivationSession: (id: SessionId) => boolean
  readonly onCultivationSessionCreated: (id: SessionId) => void
  readonly composeIntentStore?: ComposeIntentStore | undefined
  /** Optional inline profile tab rendered in the left workbench column without leaving Roles. */
  readonly renderInlineProfile?: (() => ReactNode) | undefined
  readonly t: CompanyT
}

/** Embedded role cultivation board paired with an isolated DSH workshop session pane. */
export function HqCultivationWorkshop({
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
  renderConversationSlot,
  SessionProvider,
  isKnownCultivationSession,
  onCultivationSessionCreated,
  composeIntentStore,
  renderInlineProfile,
  t,
}: HqCultivationWorkshopProps): ReactNode {
  const [leftTab, setLeftTab] = useState<'rules' | 'profile'>('rules')
  const lang = t('meta.language') === 'en' ? 'en' : 'zh'
  const hasMainSession = mainSessionId !== undefined
  const effectiveSessionId = (mainSessionId ?? 'hq-none') as SessionId
  const panelData = useCultivationPanelData(cultivationFiles, effectiveSessionId, { enabled: hasMainSession })
  const feedbackState = useCultivationFeedbackState(followEvents, effectiveSessionId, hasMainSession)
  const feedback = feedbackState.items

  const [localRole, setLocalRole] = useState<RoleId | null>(null)
  const [startedSession, setStartedSession] = useState<string | undefined>(undefined)
  const [retryNonce, setRetryNonce] = useState(0)
  const [workshop, setWorkshop] = useState<WorkshopState>({ status: 'waiting' })
  const pendingStarterPromptRef = useRef<string | null>(null)
  const mountedRefsRef = useRef(new WeakSet<SessionReference>())
  const releasedRefsRef = useRef(new WeakSet<SessionReference>())
  const releaseWorkshopRefOnce = useCallback((targetRef: SessionReference | undefined): void => {
    if (targetRef === undefined) return
    if (releasedRefsRef.current.has(targetRef)) return
    releasedRefsRef.current.add(targetRef)
    try {
      targetRef.release()
    } catch (error: unknown) {
      // intentional-fallback: already released
      if (!isAbortError(error)) console.warn(`[company] workshop releaseRef failed: ${errorMessage(error)}`)
    }
  }, [])

  const isControlledRole = onSelectRole !== undefined
  const effectiveRole: string | null = isControlledRole
    ? (requestedRole ?? viewerRole)
    : (localRole ?? requestedRole ?? viewerRole)
  const effectiveRoleId: RoleId | null = effectiveRole !== null && isRoleId(effectiveRole) ? effectiveRole : null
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
  // UX-01 方案 A：浏览培养专页不再自动创建持久化幽灵工坊会话；仅当已存在未归档工坊会话或用户显式启动时才连接。
  const shouldConnect = workshopRoleId !== null
    && (started || (hasCwd && hasStoredKey && !archivedSet.has(rawStoredId)))
  const workshopReady = workshop.status === 'ready' && workshop.scopeKey === effectScopeKey
  const seatSessionId: SessionId | undefined = workshopReady
    ? workshop.sessionId
    : hasMainSession
      ? effectiveSessionId
      : undefined
  const actions = useMemo(
    () => (seatSessionId === undefined ? undefined : cultivationActions(seatSessionId)),
    [cultivationActions, seatSessionId],
  )
  const actionRole = !workshopReady && effectiveRoleId !== null && effectiveRoleId !== viewerRole
    ? effectiveRoleId
    : undefined
  const callerRole = workshopReady
    ? (effectiveRoleId ?? undefined)
    : (viewerRole ?? undefined)
  // BUG-1230：背景源/选择器/提交必须与动作的 caller 同一会话（非 viewer 角色专页的动作走 seat 工坊会话，
  // 不能拿 mainSessionId 的目录去列/提交——host 会按 caller 拒掉不同 parent 的子会话。
  const contextSessionId = seatSessionId ?? effectiveSessionId
  const scopedSources = useMemo(() => contextSources(contextSessionId), [contextSources, contextSessionId])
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
    if (prevMainSessionRef.current === mainSessionId) return
    setRetryNonce(0)
    setLocalRole(null)
    setLeftTab('rules')
    pendingStarterPromptRef.current = null
    if (prevMainSessionRef.current !== undefined) {
      onSelectRole?.(null)
    }
    prevMainSessionRef.current = mainSessionId
  }, [mainSessionId, onSelectRole])

  // Prefill the clicked workshop starter prompt once the embedded session is ready.
  useEffect(() => {
    if (workshop.status !== 'ready' || workshop.scopeKey !== effectScopeKey) return
    const prompt = pendingStarterPromptRef.current
    if (prompt === null) return
    pendingStarterPromptRef.current = null
    if (prefillWorkshopDraft(sessions, workshop.sessionId, workshop.reference, prompt)) return
    if (typeof window === 'undefined') return
    const frame = window.requestAnimationFrame(() => {
      prefillWorkshopDraft(sessions, workshop.sessionId, workshop.reference, prompt)
    })
    return () => { window.cancelAnimationFrame(frame) }
  }, [workshop, effectScopeKey, sessions])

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
        await Promise.resolve(managerRename.call(sessions, targetId, workshopTitle)).catch((error: unknown) => {
          // intentional-fallback: rename failure must not block workshop
          if (!isAbortError(error)) {
            console.warn(`[company] workshop manager rename failed: ${errorMessage(error)}`)
          }
        })
        return
      }
      const boundSession = readWorkshopBoundSession(ref)
      const sessionRename = boundSession?.rename
      if (typeof sessionRename === 'function') {
        await Promise.resolve(sessionRename.call(boundSession, workshopTitle)).catch((error: unknown) => {
          // intentional-fallback: rename failure must not block workshop
          if (!isAbortError(error)) {
            console.warn(`[company] workshop session rename failed: ${errorMessage(error)}`)
          }
        })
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
      releaseEmbedded = registerEmbeddedWorkshopSession(readySessionId)
      if (renameIfCreated) void renameWorkshopSession(readySessionId, nextRef)
      setWorkshop({ status: 'ready', scopeKey: effectScopeKey, sessionId: readySessionId, reference: nextRef })
    }

    const run = async (): Promise<void> => {
      if (isKnownCultivationRef.current(mainSessionId)) {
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
          setStartedSession(storageKey)
          safeStorageRemove(storageKey)
        } else {
          try {
            await open(stored as SessionId, false)
            return
          } catch {
            releaseRef(reference)
            if (cancelState.cancelled) return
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
        } catch (cleanupError: unknown) {
          // intentional-fallback: orphan cleanup rename failure must not block return
          if (!isAbortError(cleanupError)) console.warn(`[company] workshop orphan rename failed: ${errorMessage(cleanupError)}`)
        } finally {
          try {
            orphanRef.release()
          } catch (releaseError: unknown) {
            // intentional-fallback: already released
            if (!isAbortError(releaseError)) console.warn(`[company] workshop orphan release failed: ${errorMessage(releaseError)}`)
          }
        }
      }
      if (isCancelled()) {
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
        {renderInlineProfile !== undefined ? (
          <div className={cx(s['wk-hq-underline-tabs'])} role="group" aria-label={t('hq.roles.tabRules')}>
            <button
              type="button"
              aria-pressed={leftTab === 'rules'}
              data-hq-role-detail-tab="rules"
              className={cx(s['wk-hq-underline-tab'], leftTab === 'rules' && s['wk-hq-underline-tab-active'])}
              onClick={() => { setLeftTab('rules') }}
            >
              {t('hq.roles.tabRules')}
            </button>
            <button
              type="button"
              aria-pressed={leftTab === 'profile'}
              data-hq-role-detail-tab="profile"
              className={cx(s['wk-hq-underline-tab'], leftTab === 'profile' && s['wk-hq-underline-tab-active'])}
              onClick={() => { setLeftTab('profile') }}
            >
              {t('hq.roles.tabProfile')}
            </button>
          </div>
        ) : null}
        {leftTab === 'profile' && renderInlineProfile !== undefined ? (
          renderInlineProfile()
        ) : mainSessionId === undefined ? (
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
              actionRole={actionRole}
              callerRole={callerRole}
              composeKey={`${mainSessionId}:${effectiveRole ?? ''}`}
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
              currentSessionId={contextSessionId}
              teammate={false}
              composeIntentStore={composeIntentStore}
              openContext={context => openContext(contextSessionId, context)}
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
              {renderConversationSlot()}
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
            <Button size="sm" variant="outline" onClick={() => { setStartedSession(startScopeKey); setRetryNonce(n => n + 1) }}>
              {t('hq.cultivationStart')}
            </Button>
          </div>
        ) : (
          <div className={cx(s['wk-hq-cultivation-empty'])}>
            <span className={cx(uxSharedCss['wk-role-avatar'])} data-role={workshopRoleId}>{roleText(workshopRoleId, 'short', t)}</span>
            <div className={cx(s['wk-hq-card-title'])}>{roleText(workshopRoleId, 'label', t)}</div>
            <p className={cx(s['wk-hq-subtitle'])}>{t('hq.cultivationWorkshopHint')}</p>
            <div className={cx(s['wk-hq-cultivation-samples'])} data-hq-cultivation-samples="">
              <span className={cx(primitivesCss['wk-meta'])}>{t('hq.roles.openWorkshopPrompt')}</span>
              {(['hq.cultivationWorkshopSample1', 'hq.cultivationWorkshopSample2', 'hq.cultivationWorkshopSample3'] as const).map(key => (
                <button
                  key={key}
                  type="button"
                  className={cx(s['wk-hq-sample-starter-btn'])}
                  data-hq-cultivation-sample-launch={key}
                  onClick={() => {
                    pendingStarterPromptRef.current = t(key)
                    setStartedSession(startScopeKey)
                  }}
                >
                  <span>{t(key)}</span>
                  <span aria-hidden="true">→</span>
                </button>
              ))}
            </div>
            <Button size="sm" variant="primary" data-hq-cultivation-start="" onClick={() => { setStartedSession(startScopeKey) }}>
              {t('hq.cultivationStart')}
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}
