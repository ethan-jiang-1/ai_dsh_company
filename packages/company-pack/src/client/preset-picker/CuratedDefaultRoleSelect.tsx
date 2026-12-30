/**
 * Compact default-role control for the Company Roles page.
 *
 * Replaces the old Settings section after the company role IA moved: one
 * control, same controller, no duplicated roster.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { IconChevronDownOutlineRegular, Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { COMPANY_NS } from '../locales.ts'
import type { CuratedPresetSettingsSectionInjected } from './types.ts'
import { cx } from '../contract/cx.ts'
import s from './CuratedDefaultRoleSelect.module.css'

export type CuratedDefaultRoleSelectProps =
  PropsLocale<typeof COMPANY_NS>
  & InjectFace<CuratedPresetSettingsSectionInjected>

/** Render the compact "new session default" selector for the Company Roles page. */
export function CuratedDefaultRoleSelect({
  t,
  useCuratedPresetSettings,
  load,
  makeDefault,
  resolveDisplay,
}: CuratedDefaultRoleSelectProps): ReactNode {
  const state = useCuratedPresetSettings(snapshot => snapshot)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (state.options.length === 0) setOpen(false)
  }, [state.options.length])

  const current = state.options.find(option => option.id === state.defaultId)
  const display = current === undefined ? undefined : resolveDisplay(current.id, current)
  const items: MenuEntry[] = state.options.map(option => ({
    id: option.id,
    label: resolveDisplay(option.id, option).name,
  }))

  return (
    <div className={cx(s['wk-default-role'])} data-company-default-role="">
      <span className={cx(s['wk-default-role-label'])}>{t('presetPicker.inUse')}</span>
      {state.options.length === 0 ? (
        // BUG-1209: only unavailable/ready-but-empty says "no roles"; loading/idle says loading,
        // and an error leaves just its error line (never fold a read failure into "empty").
        state.status === 'unavailable' || state.status === 'ready' ? (
          <span className={cx(s['wk-default-role-empty'])}>{t('presetPicker.settingsEmpty')}</span>
        ) : state.status === 'idle' || state.status === 'loading' ? (
          <span className={cx(s['wk-default-role-empty'])}>{t('presetPicker.settingsLoading')}</span>
        ) : null
      ) : (
        <Menu
          open={open}
          onClose={() => { setOpen(false) }}
          items={items}
          selectedId={state.defaultId}
          onSelect={(id) => {
            setOpen(false)
            void makeDefault(id)
          }}
          align="start"
          side="bottom"
          dense
          portal
          anchor={(
            <button
              type="button"
              className={cx(s['wk-default-role-button'])}
              data-company-default-role-button=""
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label={t('presetPicker.seatHint')}
              disabled={state.saving || state.options.length === 0}
              onClick={() => { setOpen(value => !value) }}
            >
              <span className={cx(s['wk-default-role-name'])}>
                {display?.name ?? (state.defaultId === '' ? t('presetPicker.selectPlaceholder') : state.defaultId)}
              </span>
              <IconChevronDownOutlineRegular className={cx(s['wk-default-role-chevron'])} />
            </button>
          )}
        />
      )}
      {state.error === null ? null : <span className={cx(s['wk-default-role-error'])} role="alert">{state.error}</span>}
    </div>
  )
}
