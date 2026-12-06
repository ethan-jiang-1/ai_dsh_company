/**
 * Read-only session-header preset label shadowed into `conversation.session.header.actions`
 * (`id: 'agent-preset'`, `priority: -1`).
 */
import { useEffect, type ReactNode } from 'react'
import { IconAgentPresetOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { COMPANY_NS } from '../locales.ts'
import { syncConversationPaneRole } from '../ui/styles.ts'
import type { CuratedPresetHeaderLabelInjected } from './types.ts'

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
    const row = state as {
      readonly byId?: Readonly<Record<string, { readonly projectionValues?: { readonly agentPreset?: unknown } } | undefined>>
      readonly projectionsBySession?: Readonly<Record<string, { readonly values?: { readonly agentPreset?: unknown } } | undefined>>
    }
    const raw = row.projectionsBySession?.[sessionId]?.values?.agentPreset
      ?? row.byId?.[sessionId]?.projectionValues?.agentPreset
    return typeof raw === 'string' && raw !== '' ? raw : undefined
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

  const display = resolveDisplay(preset, allById()[preset])
  return (
    <span
      className="wk-preset-header-label"
      data-company-preset-header={preset}
      aria-label={display.name}
      title={display.description ?? t('presetPicker.headerHint')}
    >
      {display.badge === undefined
        ? <IconAgentPresetOutlineRegular size={14} className="wk-preset-header-icon" />
        : (
          <span className="wk-role-badge" data-wk-role={preset} aria-hidden="true">
            {display.badge}
          </span>
        )}
      <span className="wk-preset-header-text">{display.name}</span>
    </span>
  )
}
