/**
 * First-time onboarding slots on the native Conversation composer:
 * - `conversation.input.placeholder`: quiet, permanent, role-aware prompt guidance replacing
 *   upstream coding-agent copy ("/, @ file or conversation") for the 6 company executive seats.
 * - `conversation.input.dock`: Day-0 blank-session starter capsules (prefill only, never auto-send),
 *   automatically retiring at user level once graduated or dismissed.
 */
import { useEffect, useState, type ReactNode } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole } from '../../lib/delegation/delegation-tree.ts'
import { useArchivedSessionSet, useSessionProjectionValues } from '../contract/workspace-text.ts'
import { useIsEmbeddedWorkshop } from '../contract/workshop-sessions.ts'
import type { COMPANY_NS } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import {
  DAY0_CHIP_SPECS,
  deriveUserOnboardingGraduated,
  dismissUserOnboarding,
  INPUT_PLACEHOLDER_KEY_BY_ROLE,
  persistUserOnboardingGraduated,
  subscribeOnboardingState,
  type OnboardingSessionsSnapshotLike,
} from './onboarding-state.ts'
import s from './onboarding-ux.module.css'

export const COMPANY_INPUT_PLACEHOLDER_ID = 'company-role-placeholder' as const
export const COMPANY_DAY0_DOCK_ID = 'company-day0-starters' as const

export type CompanyInputPlaceholderProps =
  PropsRuntime<'conversation.input.placeholder'>
  & PropsLocale<typeof COMPANY_NS>

function readSeatRole(
  sessionId: string,
  byId: OnboardingSessionsSnapshotLike['byId'],
  projectionsBySession: OnboardingSessionsSnapshotLike['projectionsBySession'],
  ownPreset: unknown,
): RoleId | null {
  const resolved = resolveSessionDisplayRole(sessionId, { byId, projectionsBySession }) ?? ownPreset
  return typeof resolved === 'string' && isRoleId(resolved) ? resolved : null
}

/** Role-aware inline placeholder for empty company editors (`conversation.input.placeholder`). */
export function CompanyInputPlaceholder({
  sessionId,
  useSessions,
  t,
}: CompanyInputPlaceholderProps): ReactNode {
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const byId = useSessions(state => state.byId) as OnboardingSessionsSnapshotLike['byId']
  const projectionsBySession = useSessions(state => state.projectionsBySession) as OnboardingSessionsSnapshotLike['projectionsBySession']
  const values = useSessionProjectionValues(useSessions, sessionId)
  if (embedded) return null
  const roleId = readSeatRole(String(sessionId), byId, projectionsBySession, values?.agentPreset)
  if (roleId === null) return null
  return <>{t(INPUT_PLACEHOLDER_KEY_BY_ROLE[roleId])}</>
}

export interface CompanyDay0DockInjected {
  readonly focusComposer?: (() => void) | undefined
}

export type CompanyDay0ComposerDockProps =
  PropsRuntime<'conversation.input.dock'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CompanyDay0DockInjected>

/**
 * Day-0 blank-session starter capsules rendered above the composer card (`conversation.input.dock`).
 * Prefills an example prompt into the editor without auto-sending so users see good prompt shape.
 */
export function CompanyDay0ComposerDock({
  sessionId,
  useSessions,
  useWorkspaces,
  useInput,
  inputActions,
  focusComposer,
  t,
}: CompanyDay0ComposerDockProps): ReactNode {
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const archivedSet = useArchivedSessionSet(useWorkspaces)
  const byId = useSessions(state => state.byId) as OnboardingSessionsSnapshotLike['byId']
  const projectionsBySession = useSessions(state => state.projectionsBySession) as OnboardingSessionsSnapshotLike['projectionsBySession']
  const values = useSessionProjectionValues(useSessions, sessionId)
  const draft = useInput(state => state.draft)
  const [, setTick] = useState(0)

  useEffect(() => subscribeOnboardingState(() => { setTick(v => v + 1) }), [])

  const entry = byId?.[sessionId]
  const isBlank = entry?.blank === true
  const roleId = readSeatRole(
    String(sessionId),
    byId,
    projectionsBySession,
    values?.agentPreset,
  )
  const shouldCheckDay0 = !embedded
    && roleId !== null
    && isBlank
    && entry.origin !== 'subagent'
    && draft.trim() === ''
  const graduated = shouldCheckDay0
    ? deriveUserOnboardingGraduated({ byId, projectionsBySession }, archivedSet)
    : false

  useEffect(() => {
    if (shouldCheckDay0 && graduated) persistUserOnboardingGraduated()
  }, [shouldCheckDay0, graduated])

  if (!shouldCheckDay0 || graduated) {
    return null
  }

  return (
    <div
      className={cx(s['wk-day0-dock'])}
      data-company-day0-dock=""
      role="group"
      aria-label={t('day0.dock.label')}
    >
      {DAY0_CHIP_SPECS.map(spec => (
        <button
          key={spec.id}
          type="button"
          className={cx(s['wk-day0-chip'])}
          data-day0-chip={spec.id}
          onClick={() => {
            inputActions.setDraft(t(spec.promptKey))
            focusComposer?.()
          }}
        >
          {t(spec.labelKey)}
        </button>
      ))}
      <button
        type="button"
        className={cx(s['wk-day0-dismiss'])}
        data-day0-dismiss=""
        onClick={() => { dismissUserOnboarding() }}
      >
        {t('day0.dock.dismiss')}
      </button>
    </div>
  )
}
