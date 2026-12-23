/**
 * Read-only session-header preset label shadowed into `conversation.session.header.actions`
 * (`id: 'agent-preset'`, `priority: -1`).
 */
import { useEffect, type ReactNode } from 'react'
import { IconAgentPresetOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { COMPANY_NS } from '../locales.ts'
import { resolveSessionDisplayRole, type DelegationSessionStoreLike } from '../../lib/delegation/delegation-tree.ts'
import { syncConversationPaneRole } from '../contract/pane-role.ts'
import type { CuratedPresetHeaderLabelInjected } from './types.ts'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import s from './CuratedPresetHeaderLabel.module.css'

export type CuratedPresetHeaderLabelProps =
  PropsRuntime<'conversation.session.header.actions'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CuratedPresetHeaderLabelInjected>

/** Render the active session's locked preset badge/name beside its title. */
export function CuratedPresetHeaderLabel({
  sessionId,
  useSessions,
  useCuratedPresetSettings,
  allById,
  load,
  resolveDisplay,
  t,
}: CuratedPresetHeaderLabelProps): ReactNode {
  const preset = useSessions((state) => {
    const row: DelegationSessionStoreLike = state
    return resolveSessionDisplayRole(String(sessionId), row)
  })
  // Subscribe to settings store so roster metadata refresh updates non-allowlist fallback names.
  useCuratedPresetSettings(snapshot => snapshot.status)

  useEffect(() => {
    if (preset !== undefined) {
      void load()
    }
  }, [preset, load])

  useEffect(() => {
    syncConversationPaneRole(String(sessionId), preset)
  }, [sessionId, preset])

  if (preset === undefined) return null

  const all = allById()
  const display = resolveDisplay(preset, Object.hasOwn(all, preset) ? all[preset] : undefined)
  return (
    <span
      className={cx(s['wk-preset-header-label'])}
      data-company-preset-header={preset}
      aria-label={display.name}
      title={display.description ?? t('presetPicker.headerHint')}
    >
      {display.badge === undefined
        ? <IconAgentPresetOutlineRegular size={14} className={cx(s['wk-preset-header-icon'])} />
        : (
          <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={preset} aria-hidden="true">
            {display.badge}
          </span>
        )}
      <span className={cx(s['wk-preset-header-text'])}>{display.name}</span>
    </span>
  )
}
