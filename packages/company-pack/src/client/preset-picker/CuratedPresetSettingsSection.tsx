/**
 * Curated default-role Settings section shadowed into `settings.section`
 * (`id: 'agent-presets'`, `priority: -1`).
 *
 * Replaces the full 15-item upstream preset YAML roster with a clean list of
 * user-facing roles while keeping Host `agent-preset-registry` intact.
 */
import { useEffect, type ReactNode } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { COMPANY_NS } from '../locales.ts'
import type { CuratedPresetSettingsSectionInjected } from './types.ts'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import s from './CuratedPresetSettingsSection.module.css'

export type CuratedPresetSettingsSectionProps =
  { readonly close?: () => void }
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CuratedPresetSettingsSectionInjected>

/** Render the curated default-role selector inside DSH Settings. */
export function CuratedPresetSettingsSection({
  useCuratedPresetSettings,
  load,
  makeDefault,
  resolveDisplay,
  t,
}: CuratedPresetSettingsSectionProps): ReactNode {
  const state = useCuratedPresetSettings(snapshot => snapshot)
  const hasPrimary = state.options.some(item => item.group === 'primary')
  const hasSecondary = state.options.some(item => item.group === 'secondary')
  const showGroups = hasPrimary && hasSecondary

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className={cx(s['wk-preset-settings'])} data-company-preset-settings="">
      <h2 className={cx(s['wk-preset-settings-title'])}>{t('presetPicker.settingsNav')}</h2>
      <p className={cx(s['wk-preset-settings-intro'])}>{t('presetPicker.settingsIntro')}</p>
      {state.error === null ? null : (
        <p className={cx(s['wk-preset-settings-error'])} role="alert">{state.error}</p>
      )}
      {state.options.length === 0 ? (
        // BUG-1209：只有 unavailable / ready-but-empty 说「未加载可用公司角色」；idle/loading 说加载中，
        // error 只留错误提示（盲审 blocker：不能把 loading/error 也当成空 roster 文案）。
        state.status === 'unavailable' || state.status === 'ready' ? (
          <p className={cx(s['wk-preset-settings-empty'])}>{t('presetPicker.settingsEmpty')}</p>
        ) : state.status === 'idle' || state.status === 'loading' ? (
          <p className={cx(s['wk-preset-settings-empty'])} data-preset-settings-loading="">{t('presetPicker.settingsLoading')}</p>
        ) : null
      ) : (
        <ul className={cx(s['wk-preset-settings-list'])}>
          {state.options.flatMap((option, index) => {
            const display = resolveDisplay(option.id, option)
            const isDefault = option.id === state.defaultId
            const prevGroup = index > 0 ? state.options[index - 1]?.group : undefined
            const groupHeading = showGroups && option.group !== prevGroup
              ? (
                <li
                  key={`group-${option.group}`}
                  className={cx(s['wk-preset-settings-group'])}
                  data-curated-preset-group={option.group}
                >
                  {t(option.group === 'primary' ? 'presetPicker.group.lead' : 'presetPicker.group.specialists')}
                </li>
              )
              : null
            return [
              ...(groupHeading === null ? [] : [groupHeading]),
              <li
                key={option.id}
                data-curated-preset-id={option.id}
                className={isDefault ? cx(s['wk-preset-settings-row'], s['is-default']) : cx(s['wk-preset-settings-row'])}
              >
                <div className={cx(s['wk-preset-settings-meta'])}>
                  <div className={cx(s['wk-preset-settings-head'])}>
                    {display.badge === undefined ? null : (
                      <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={option.id} aria-hidden="true">
                        {display.badge}
                      </span>
                    )}
                    <strong className={cx(s['wk-preset-settings-name'])}>{display.name}</strong>
                  </div>
                  <p className={cx(s['wk-preset-settings-desc'])}>
                    {display.description ?? t('presetPicker.noDescription')}
                  </p>
                </div>
                <div className={cx(s['wk-preset-settings-action'])}>
                  {isDefault ? (
                    <Tag tone="solid">{t('presetPicker.inUse')}</Tag>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={state.saving}
                      onClick={() => { void makeDefault(option.id) }}
                    >
                      {t('presetPicker.setDefault')}
                    </Button>
                  )}
                </div>
              </li>,
            ]
          })}
        </ul>
      )}
    </section>
  )
}
