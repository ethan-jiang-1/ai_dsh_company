/**
 * composer 工具栏上的「项目策略」入口（槽 `conversation.input.left`，排在 auto-continue 之后）。
 *
 * 管理者减重（2026-12-04）：未读盘、或全自动且处于普通/空白对话时静默隐身（常规配置常驻 HQ「项目策略」）；
 * 一旦用户显式覆盖了策略，或会话进入正式推进/已出成品态，再温和露出当前生效策略，点击直达 HQ 策略区。
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { overriddenEntries, startupRows } from '../../lib/startup/startup-settings.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { deriveCompanySessionStage, mergeSessionProjectionValues, type ProjectionBag } from '../data/workspace-text.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'
import { isEmbeddedWorkshopSession, subscribeEmbeddedWorkshopSessions } from '../ux/workshop-sessions.ts'
import { formatStartupOptionLabel } from './StrategyPanel.tsx'
import type { StartupStore } from './startup-store.ts'

/** 注入面：会话 id + 共享仓 + 读盘闭包（`t` 由 `locale: COMPANY_NS` 响应式注入，禁静态覆盖）。 */
export interface StrategyButtonFace {
  readonly sessionId: SessionId
  readonly store: StartupStore
  readonly load: (sessionId: SessionId, signal: AbortSignal) => Promise<void>
  readonly open: () => void
}

/** `t` 由槽位 `locale: COMPANY_NS` 响应式注入；`useSessions` 由 DSH 原生槽位注入。 */
export type StrategyButtonProps =
  InjectFace<StrategyButtonFace>
  & { readonly t: CompanyT }
  & Partial<Pick<PropsRuntime<'conversation.input.left'>, 'useSessions'>>

function emptyStrategySessions<S>(sel: (state: {
  readonly projectionsBySession: Record<string, { readonly values: ProjectionBag } | undefined>
  readonly byId?: Readonly<Record<string, { readonly projectionValues?: ProjectionBag } | undefined>>
}) => S): S {
  return sel({ projectionsBySession: {} })
}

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
  const { sessionId, load, useSessions } = props
  const [faceEntry, setFaceEntry] = useState(() => ({ sessionId, face: props.store.get(sessionId) }))
  const [embedded, setEmbedded] = useState(() => isEmbeddedWorkshopSession(sessionId))
  const readSessions = typeof useSessions === 'function'
    ? useSessions
    : (emptyStrategySessions as unknown as NonNullable<StrategyButtonProps['useSessions']>)
  const liveValues = readSessions(s => s.projectionsBySession?.[sessionId]?.values)
  const summaryValues = readSessions(s => s.byId?.[sessionId]?.projectionValues)
  const values = mergeSessionProjectionValues(liveValues, summaryValues)
  const preset = values?.agentPreset
  const isCompanyRole = typeof preset === 'string' && isRoleId(preset)
  const stage = deriveCompanySessionStage(values)

  useEffect(() => {
    setEmbedded(isEmbeddedWorkshopSession(sessionId))
    return subscribeEmbeddedWorkshopSessions(() => {
      setEmbedded(isEmbeddedWorkshopSession(sessionId))
    })
  }, [sessionId])

  useEffect(() => {
    setFaceEntry({ sessionId, face: props.store.get(sessionId) })
    return props.store.subscribe(() => { setFaceEntry({ sessionId, face: props.store.get(sessionId) }) })
  }, [props.store, sessionId])

  const face = faceEntry.sessionId === sessionId ? faceEntry.face : props.store.get(sessionId)

  useEffect(() => {
    if (embedded || !isCompanyRole) return
    const controller = new AbortController()
    void load(sessionId, controller.signal)
    return () => { controller.abort() }
  }, [embedded, isCompanyRole, load, sessionId])

  if (embedded || !isCompanyRole) return null

  const rows = startupRows(face.settings, face.options)
  const valuesText = rows
    .filter(row => !row.isAuto)
    .map(row => (row.field === 'wiki' ? (row.value ?? '') : formatStartupOptionLabel(row.value ?? '', props.t)))
  const overrides = overriddenEntries(face.settings)
  if (!face.loaded || (overrides.length === 0 && stage === 'normal')) return null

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

  return (
    <button
      type="button"
      className="wk-strategy-button"
      data-overridden={overrides.length > 0 ? 'true' : 'false'}
      title={tooltip}
      onClick={() => { props.open() }}
    >
      <span className="wk-strategy-button-glyph" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
          <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="6" cy="4.5" r="1.5" fill="currentColor" />
          <circle cx="10" cy="8" r="1.5" fill="currentColor" />
          <circle cx="5" cy="11.5" r="1.5" fill="currentColor" />
        </svg>
      </span>
      <span className="wk-strategy-button-label">{label}</span>
    </button>
  )
}
