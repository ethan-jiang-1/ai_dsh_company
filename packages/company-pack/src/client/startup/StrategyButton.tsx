/**
 * composer 工具栏上的「项目策略」入口（槽 `conversation.input.left`，排在 auto-continue 之后）。
 *
 * 管理者减重（2026-12-04）：未读盘、或全自动且处于普通/空白对话时静默隐身（常规配置常驻 HQ「项目策略」）；
 * 一旦用户显式覆盖了策略，或会话进入正式推进/已出成品态，再温和露出当前生效策略，点击直达 HQ 策略区。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { overriddenEntries } from '../../lib/startup/startup-settings.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import { deriveCompanySessionStage, useSessionProjectionValues } from '../contract/workspace-text.ts'
import type { SaveResult } from '../contract/startup-types.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'
import { useIsEmbeddedWorkshop } from '../contract/workshop-sessions.ts'
import { formatStartupOptionLabel, useStartupFace } from './StrategyPanel.tsx'
import type { StartupStore } from '../contract/startup-store.ts'
import { cx } from '../contract/cx.ts'
import s from './StrategyButton.module.css'

/** 注入面：会话 id + 共享仓 + 读盘闭包（`t` 由 `locale: COMPANY_NS` 响应式注入，禁静态覆盖）。 */
export interface StrategyButtonFace {
  readonly sessionId: SessionId
  readonly store: StartupStore
  readonly load: (sessionId: SessionId, signal: AbortSignal) => Promise<void>
  readonly save?: ((sessionId: SessionId, field: 'productType' | 'deliveryMode' | 'wiki', value: string | null) => Promise<SaveResult>) | undefined
  readonly reset?: ((sessionId: SessionId) => Promise<SaveResult>) | undefined
  readonly open: () => void
}

/** `t` 由槽位 `locale: COMPANY_NS` 响应式注入；`useSessions` 由 DSH 原生槽位注入。 */
export type StrategyButtonProps =
  InjectFace<StrategyButtonFace>
  & { readonly t: CompanyT }
  & Partial<Pick<PropsRuntime<'conversation.input.left'>, 'useSessions'>>

/** 字段 → 文案 key（tooltip 列出生效值时用字段名，不只给裸值）。 */
const FIELD_KEY: Readonly<Record<'productType' | 'deliveryMode' | 'wiki', CompanyKey>> = {
  productType: 'strategy.field.productType',
  deliveryMode: 'strategy.field.deliveryMode',
  wiki: 'strategy.field.wiki',
}

/** 值 → 人话（面板/按钮共用；不翻译内容枚举，只翻译「自动」这一态）。 */
export function strategySummary(values: readonly string[]): string {
  return values.join(' · ')
}

export function StrategyButton(props: StrategyButtonProps): ReactNode {
  const { sessionId, load, save, reset, useSessions } = props
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const values = useSessionProjectionValues(useSessions, sessionId)
  const preset = values?.agentPreset
  const isCompanyRole = typeof preset === 'string' && isRoleId(preset)
  const stage = deriveCompanySessionStage(values)
  const face = useStartupFace(props.store, sessionId)
  const [menuOpen, setMenuOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const mountedRef = useRef(true)
  const sessionEpochRef = useRef(0)
  const reloadControllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      reloadControllerRef.current?.abort()
      reloadControllerRef.current = null
    }
  }, [])

  useEffect(() => {
    sessionEpochRef.current += 1
    reloadControllerRef.current?.abort()
    reloadControllerRef.current = null
    setMenuOpen(false)
    setSaving(false)
  }, [sessionId])

  useEffect(() => {
    if (embedded || !isCompanyRole) return
    const controller = new AbortController()
    void load(sessionId, controller.signal).catch((error: unknown) => {
      // intentional-fallback: UI-31 avoid unhandled rejection locking StrategyButton
      warnUnlessAbort('company:strategy-button load', error)
    })
    return () => { controller.abort() }
  }, [embedded, isCompanyRole, load, sessionId])

  if (embedded || !isCompanyRole) return null

  const overrides = overriddenEntries(face.settings)
  if (!face.loaded || (overrides.length === 0 && stage === 'normal')) return null
  const valuesText = overrides
    .map(([field, value]) => (field === 'wiki' ? value : formatStartupOptionLabel(value, props.t)))

  const label = overrides.length === 0
    ? props.t('strategy.button.auto')
    : props.t('strategy.button.value', { value: strategySummary(valuesText) })
  // tooltip 必须能补全被 ellipsis 截断的 label：有覆盖时逐字段列「字段名: 值」（BUG-086）。
  const valueLines = overrides
    .map(([field, value]) => `${props.t(FIELD_KEY[field])}: ${field === 'wiki' ? value : formatStartupOptionLabel(value, props.t)}`)
    .join('\n')
  const tooltip = overrides.length === 0
    ? props.t('strategy.button.tooltip.auto')
    : `${valueLines}\n${props.t('strategy.button.tooltip')}`

  const triggerButton = (
    <button
      type="button"
      className={cx(s['wk-strategy-button'])}
      data-overridden={overrides.length > 0 ? 'true' : 'false'}
      data-strategy-button=""
      aria-haspopup={save !== undefined ? 'menu' : undefined}
      aria-expanded={save !== undefined ? menuOpen : undefined}
      title={tooltip}
      disabled={saving}
      onClick={() => {
        if (save === undefined) {
          props.open()
          return
        }
        setMenuOpen(prev => !prev)
      }}
    >
      <span className={cx(s['wk-strategy-button-glyph'])} aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
          <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="6" cy="4.5" r="1.5" fill="currentColor" />
          <circle cx="10" cy="8" r="1.5" fill="currentColor" />
          <circle cx="5" cy="11.5" r="1.5" fill="currentColor" />
        </svg>
      </span>
      <span className={cx(s['wk-strategy-button-label'])}>{label}</span>
    </button>
  )

  if (save === undefined) return triggerButton

  const formatMenuLabel = (text: string, active: boolean): string => (active ? `✓ ${text}` : text)
  const menuEntries: MenuEntry[] = [
    { type: 'label', id: 'strategy-group-product', text: props.t('strategy.field.productType') },
    {
      id: 'productType:__auto__',
      label: formatMenuLabel(props.t('strategy.auto'), face.settings.productType === null),
      disabled: saving,
    },
    ...face.options.productTypes.map(opt => ({
      id: `productType:${opt}`,
      label: formatMenuLabel(formatStartupOptionLabel(opt, props.t), face.settings.productType === opt),
      disabled: saving,
    })),
    { type: 'separator', id: 'strategy-sep-delivery' },
    { type: 'label', id: 'strategy-group-delivery', text: props.t('strategy.field.deliveryMode') },
    {
      id: 'deliveryMode:__auto__',
      label: formatMenuLabel(props.t('strategy.auto'), face.settings.deliveryMode === null),
      disabled: saving,
    },
    ...face.options.deliveryModes.map(opt => ({
      id: `deliveryMode:${opt}`,
      label: formatMenuLabel(formatStartupOptionLabel(opt, props.t), face.settings.deliveryMode === opt),
      disabled: saving,
    })),
    { type: 'separator', id: 'strategy-sep-actions' },
    ...(reset === undefined ? [] : [{
      id: '__reset__',
      label: props.t('strategy.reset'),
      disabled: overrides.length === 0 || saving,
    }]),
    { id: '__more__', label: props.t('strategy.popover.moreSettings') },
  ]

  const runAction = async (action: () => Promise<SaveResult>): Promise<void> => {
    const capturedEpoch = sessionEpochRef.current
    const targetSessionId = sessionId
    setSaving(true)
    let controller: AbortController | null = null
    try {
      const result = await action()
      if (!mountedRef.current || sessionEpochRef.current !== capturedEpoch) return
      if (!result.ok) {
        console.warn(`[company] strategy quick-switch failed: ${result.message}`)
        return
      }
      reloadControllerRef.current?.abort()
      controller = new AbortController()
      reloadControllerRef.current = controller
      await load(targetSessionId, controller.signal)
    } catch (error: unknown) {
      // intentional-fallback: keep session usable on strategy quick-switch error
      warnUnlessAbort('company:strategy-button save', error)
    } finally {
      if (controller !== null && reloadControllerRef.current === controller) {
        reloadControllerRef.current = null
      }
      if (mountedRef.current && sessionEpochRef.current === capturedEpoch) {
        setSaving(false)
      }
    }
  }

  const handleSelect = (picked: string): void => {
    setMenuOpen(false)
    if (picked === '__more__') {
      props.open()
      return
    }
    if (picked === '__reset__') {
      if (reset !== undefined) void runAction(() => reset(sessionId))
      return
    }
    if (picked.startsWith('productType:')) {
      const raw = picked.slice('productType:'.length)
      void runAction(() => save(sessionId, 'productType', raw === '__auto__' ? null : raw))
      return
    }
    if (picked.startsWith('deliveryMode:')) {
      const raw = picked.slice('deliveryMode:'.length)
      void runAction(() => save(sessionId, 'deliveryMode', raw === '__auto__' ? null : raw))
    }
  }

  return (
    <Menu
      open={menuOpen}
      onClose={() => { setMenuOpen(false) }}
      items={menuEntries}
      onSelect={handleSelect}
      portal
      anchor={triggerButton}
    />
  )
}
