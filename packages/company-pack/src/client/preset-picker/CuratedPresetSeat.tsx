/**
 * Hero agent-preset picker chip shadowed into `conversation.hero.agentPreset` (`priority: -1`).
 *
 * Uses DSH `Menu` and `Toast` primitives and renders only allowlisted options.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  IconAgentPresetOutlineRegular,
  IconChevronDownOutlineRegular,
  IconWarningOutlineRegular,
  Menu,
  Toast,
  type MenuEntry,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { COMPANY_NS } from '../locales.ts'
import type { CuratedPresetSeatInjected, CuratedPresetSeatState } from './types.ts'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import s from './CuratedPresetSeat.module.css'

const REFUSAL_HOLD_MS = 8000

export type CuratedPresetSeatProps =
  PropsRuntime<'conversation.hero.agentPreset'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CuratedPresetSeatInjected>

/** Render the curated preset picker chip on the new-session / blank-session hero row. */
export function CuratedPresetSeat({
  sessionId,
  useSessionRetainInfo,
  useCuratedPresetSeat,
  load,
  select,
  dismissRefusal,
  resolveDisplay,
  t,
}: CuratedPresetSeatProps): ReactNode {
  const state = useCuratedPresetSeat(snapshot => snapshot)
  const main = useSessionRetainInfo(info => (sessionId === undefined ? true : (info?.retainedBy.mainView ?? 0) > 0))
  const [open, setOpen] = useState(false)
  const toastSeq = useRef(0)
  const seatRef = useRef<HTMLButtonElement>(null)
  const [toast, setToast] = useState<{
    readonly seq: number
    readonly error: Exclude<CuratedPresetSeatState['error'], string | null>
  } | null>(null)

  useEffect(() => {
    if (state.error !== null && typeof state.error === 'object') {
      toastSeq.current += 1
      setToast({ seq: toastSeq.current, error: state.error })
    } else {
      setToast(null)
    }
  }, [state.error])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    setOpen(false)
  }, [state.options.length, sessionId])

  if (!main) return null

  const currentHostRow = Object.hasOwn(state.allById, state.current) ? state.allById[state.current] : undefined
  const currentDisplay = state.current === '' ? undefined : resolveDisplay(state.current, currentHostRow)
  const label = currentDisplay?.name ?? (state.current !== '' ? state.current : t('presetPicker.selectPlaceholder'))
  const ready = state.options.length > 0 && (state.current !== '' || state.selectable === true)

  const hasPrimary = state.options.some(option => option.group === 'primary')
  const hasSecondary = state.options.some(option => option.group === 'secondary')
  const showGroupHeaders = hasPrimary && hasSecondary

  const menuEntries: MenuEntry[] = []
  let prevGroup: 'primary' | 'secondary' | undefined
  for (const option of state.options) {
    if (prevGroup === undefined && showGroupHeaders && option.group === 'primary') {
      menuEntries.push({
        type: 'label',
        id: 'preset-picker-primary-label',
        text: t('presetPicker.group.lead'),
      })
    }
    if (prevGroup !== undefined && option.group !== prevGroup) {
      menuEntries.push({ type: 'separator', id: 'preset-picker-secondary-sep' })
      if (showGroupHeaders && option.group === 'secondary') {
        menuEntries.push({
          type: 'label',
          id: 'preset-picker-secondary-label',
          text: t('presetPicker.group.specialists'),
        })
      }
    }
    prevGroup = option.group
    const display = resolveDisplay(option.id, option)
    menuEntries.push({
      id: option.id,
      label: (
        <span className={cx(s['wk-preset-menu-item'])}>
          <span className={cx(s['wk-preset-menu-item-head'])}>
            {display.badge === undefined ? null : (
              <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={option.id} aria-hidden="true">
                {display.badge}
              </span>
            )}
            <span className={cx(s['wk-preset-menu-item-name'])}>{display.name}</span>
          </span>
          <span className={cx(s['wk-preset-menu-item-desc'])}>
            {display.description ?? t('presetPicker.noDescription')}
          </span>
        </span>
      ),
    })
  }

  return (
    <>
      {ready && (
        <Menu
          open={open && state.options.length > 0}
          onClose={() => { setOpen(false) }}
          items={menuEntries}
          selectedId={state.current}
          onSelect={(id) => {
            setOpen(false)
            void select(id)
          }}
          align="start"
          side="bottom"
          dense
          portal
          className={cx(s['wk-preset-menu-anchor'])}
          listClassName={cx(s['wk-preset-menu-list'])}
          anchor={(
            <button
              ref={seatRef}
              type="button"
              className={cx(s['wk-preset-seat'])}
              data-company-preset-seat=""
              aria-haspopup="menu"
              aria-expanded={open && state.options.length > 0}
              title={(typeof state.error === 'object' ? state.error?.reason : state.error) ?? t('presetPicker.seatHint')}
              disabled={state.busy || state.options.length === 0}
              onClick={() => { setOpen(value => !value) }}
            >
              {currentDisplay?.badge === undefined
                ? <IconAgentPresetOutlineRegular className={cx(s['wk-preset-seat-icon'])} />
                : (
                  <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={state.current} aria-hidden="true">
                    {currentDisplay.badge}
                  </span>
                )}
              <span className={cx(s['wk-preset-seat-label'])}>{label}</span>
              <IconChevronDownOutlineRegular className={cx(s['wk-preset-seat-chevron'])} />
            </button>
          )}
        />
      )}
      {toast !== null && (
        <Toast
          key={toast.seq}
          text={t('presetPicker.switchRefused', {
            name: resolveDisplay(toast.error.preset.id, toast.error.preset).name,
            reason: toast.error.reason,
          })}
          icon={<IconWarningOutlineRegular />}
          holdMs={REFUSAL_HOLD_MS}
          anchor={seatRef.current}
          onDone={() => { dismissRefusal(toast.error) }}
        />
      )}
    </>
  )
}
