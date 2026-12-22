/**
 * 轻量化环境扩展槽组件（W1 收敛 + 管理者减重收口）：
 * - `HeaderAttentionUtility` (`conversation.session.header.utilities`, order: 20)：仅 `pendingCount > 0` 才现身，0 态隐身；
 * - `MotionCommandDock` (`conversation.input.left`, order: 12)：仅正式推进 / 已出成品态显示「交付前检查」紧凑 `Menu`，空白态与普通纯对话静默隐身；
 * - `ComposerStatusPill`：历史兼容导出（V6.5 Slice 1 已停止在 `conversation.composer.dock` 注册，避免与顶栏角色/待办重复）。
 * （Hero `conversation.hero.options` 模板按钮已卸载，归还 DSH 原生白纸起手。）
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { Button, Menu, Pill, Tag, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { AttentionItem } from '../../lib/presence/attention.ts'
import { ROLE_COPY, type RoleId } from '../../lib/shared/role-copy.ts'
import {
  deriveCompanySessionStage,
  mergeSessionProjectionValues,
  type ProjectionBag,
  type SessionProjectionSnapshotLike,
} from '../contract/workspace-text.ts'
import type { COMPANY_NS } from '../locales.ts'
import { roleText } from '../roles.ts'
import { useIsEmbeddedWorkshop } from '../contract/workshop-sessions.ts'
import { cx } from '../contract/cx.ts'
import s from './ambient-chrome.module.css'
import uxSharedCss from './ux-shared.module.css'

export interface AttentionObservableInjected {
  readonly hooks: { readonly attentionItems: ObservableSnapshot<readonly Pick<AttentionItem, 'kind'>[]> }
}

export interface TabOpenerInjected {
  readonly openTab: (tabId: 'company-attention' | 'company-board' | 'company-deliverables') => void
}

export type HeaderAttentionUtilityProps =
  PropsRuntime<'conversation.session.header.utilities'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<AttentionObservableInjected & TabOpenerInjected>

/** 活跃会话顶栏待办角标（order >= 10；非公司会话、内嵌培养工坊及 0 待办时克制隐身，释放顶栏标题宽度）。 */
function readAmbientPreset(
  state: SessionProjectionSnapshotLike,
  sessionId: SessionId,
): unknown {
  return state.projectionsBySession?.[sessionId]?.values?.agentPreset
    ?? state.byId?.[sessionId]?.projectionValues?.agentPreset
}

export function HeaderAttentionUtility({ sessionId, useSessions, useAttentionItems, openTab, t }: HeaderAttentionUtilityProps): ReactNode {
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const useSessionState: HeroUseSessions = typeof useSessions === 'function' ? useSessions : (emptySessionsHook as unknown as HeroUseSessions)
  const presetRaw = useSessionState(s => readAmbientPreset(s, sessionId))
  const roleId = readCompanyRole(presetRaw)
  const pendingCount = useAttentionItems((items: readonly Pick<AttentionItem, 'kind'>[]) => items.length)
  if (embedded || roleId === null || pendingCount <= 0) return null
  return (
    <span className={cx(uxSharedCss['wk-ux-header-badge'])} data-company-header-attention="">
      <Button
        size="sm"
        variant="outline"
        title={t('header.attentionTooltip')}
        onClick={() => { openTab('company-attention') }}
      >
        <Tag tone="warning">{t('header.attentionBadge', { count: pendingCount })}</Tag>
      </Button>
    </span>
  )
}

export type SidebarFooterCompanyActionProps =
  PropsRuntime<'sidebar.footer.action'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<AttentionObservableInjected & TabOpenerInjected>

/**
 * 历史兼容导出（W1 已停止在 `sidebar.footer.action` 注册，仅保留供既有单测/类型引用；0 态返回 null）。
 */
export function SidebarFooterCompanyAction({ wide, useAttentionItems, openTab, t }: SidebarFooterCompanyActionProps): ReactNode {
  const pendingCount = useAttentionItems((items: readonly Pick<AttentionItem, 'kind'>[]) => items.length)
  if (pendingCount <= 0) return null
  return (
    <span className={cx(uxSharedCss['wk-ux-footer-action'])} data-company-footer-action="">
      <Button
        size="sm"
        variant="ghost"
        title={t('footer.hqTooltip')}
        onClick={() => { openTab('company-attention') }}
      >
        {wide ? (
          <Tag tone="warning">{t('footer.hqBadge', { count: pendingCount })}</Tag>
        ) : (
          <Tag tone="warning">{String(pendingCount)}</Tag>
        )}
      </Button>
    </span>
  )
}

type HeroUseSessions = NonNullable<HeaderAttentionUtilityProps['useSessions']>

function emptySessionsHook<S>(sel: (state: {
  readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> }>
  readonly byId?: Record<string, { readonly blank?: boolean } | undefined>
}) => S): S {
  return sel({ projectionsBySession: {}, byId: {} })
}

function readCompanyRole(raw: unknown): RoleId | null {
  return typeof raw === 'string' && Object.hasOwn(ROLE_COPY, raw) ? (raw as RoleId) : null
}

export interface MotionDockInjected extends AttentionObservableInjected, TabOpenerInjected {
  /** V6.5 Slice 3：直接触发「交付前复核」或打开最新卷宗（不再往输入框塞半截工程命令）。 */
  readonly onRunPreDeliveryCheck?: (() => void) | undefined
  /** 选中动作后把键盘焦点还给本会话 composer（BUG-550：上游 Menu 会抢回菜单锚点）。 */
  readonly focusComposer?: (() => void) | undefined
}

export type MotionCommandDockProps =
  PropsRuntime<'conversation.input.left'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<MotionDockInjected>

/** 输入工具栏紧凑「交付与现场」菜单（V6.5 Slice 3：撤除半截斜杠命令注入，改为直接复核或直达本案现场/阅卷台）。 */
export function MotionCommandDock({
  sessionId,
  useSessions,
  useAttentionItems,
  openTab,
  onRunPreDeliveryCheck,
  focusComposer,
  t,
}: MotionCommandDockProps): ReactNode {
  const [open, setOpen] = useState(false)
  useEffect(() => { setOpen(false) }, [sessionId])
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const liveValues = useSessions(s => (s as {
    readonly projectionsBySession?: Readonly<{ [id: string]: { readonly values?: ProjectionBag } | undefined }>
  }).projectionsBySession?.[sessionId]?.values)
  const summaryValues = useSessions(s => (s as {
    readonly byId?: Readonly<{ [id: string]: { readonly projectionValues?: ProjectionBag } | undefined }>
  }).byId?.[sessionId]?.projectionValues)
  const values = mergeSessionProjectionValues(liveValues, summaryValues)
  const presetRaw = values?.agentPreset
  const isBlank = useSessions(s =>
    (s.byId as Record<string, { readonly blank?: boolean } | undefined> | undefined)?.[sessionId]?.blank === true)
  const roleId = readCompanyRole(presetRaw)
  const stage = deriveCompanySessionStage(values)
  const pendingCount = useAttentionItems((items: readonly Pick<AttentionItem, 'kind'>[]) => items.length)
  if (embedded || roleId === null || isBlank || stage === 'normal') return null

  const items: readonly MenuEntry[] = [
    { id: 'pre-delivery-check', label: t('dock.action.preDeliveryCheck') },
    { id: 'deliverables', label: t('dock.action.dossier') },
    { type: 'separator', id: 'sep-nav' },
    { id: 'board', label: t('dock.action.board') },
    ...(pendingCount > 0 ? [{ id: 'attention', label: t('dock.action.attention', { count: pendingCount }) }] : []),
  ]

  return (
    <span className={cx(s['wk-motion-trigger'])} data-company-motion-dock="">
      <Menu
        open={open}
        onClose={() => { setOpen(false) }}
        items={items}
        side="top"
        align="start"
        portal
        onSelect={(pickedId) => {
          setOpen(false)
          if (pickedId === 'pre-delivery-check') {
            if (onRunPreDeliveryCheck !== undefined) {
              onRunPreDeliveryCheck()
            } else {
              openTab('company-deliverables')
            }
            focusComposer?.()
            return
          }
          openTab(
            pickedId === 'deliverables'
              ? 'company-deliverables'
              : pickedId === 'board'
                ? 'company-board'
                : 'company-attention',
          )
        }}
        anchor={(
          <Button
            size="sm"
            variant="ghost"
            aria-haspopup="menu"
            aria-expanded={open}
            data-company-checks-menu=""
            onClick={() => { setOpen(prev => !prev) }}
          >
            {t('dock.checksButton')} <span aria-hidden="true">▾</span>
          </Button>
        )}
      />
    </span>
  )
}

export type ComposerStatusPillProps =
  PropsRuntime<'conversation.composer.dock'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<AttentionObservableInjected & TabOpenerInjected>

/** 历史兼容导出（V6.5 Slice 1 已停止在 `conversation.composer.dock` 注册，仅保留供既有单测/类型引用）。 */
export function ComposerStatusPill({
  sessionId,
  useSessions,
  useAttentionItems,
  openTab,
  t,
}: ComposerStatusPillProps): ReactNode {
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const presetRaw = useSessions(s => readAmbientPreset(s, sessionId))
  const roleId = readCompanyRole(presetRaw)
  const pendingCount = useAttentionItems((items: readonly Pick<AttentionItem, 'kind'>[]) => items.length)
  if (embedded || roleId === null) return null

  const roleLabel = roleText(roleId, 'short', t)
  const pillTarget = pendingCount > 0 ? t('tabs.attention.label') : t('tabs.ops.label')
  const pillTitle = t('composerDock.tooltip', { target: pillTarget, role: roleText(roleId, 'label', t) })
  return (
    <span className={cx(uxSharedCss['wk-composer-status'])} data-company-composer-dock="">
      <Pill
        title={pillTitle}
        aria-label={pillTitle}
        onClick={() => { openTab(pendingCount > 0 ? 'company-attention' : 'company-board') }}
      >
        <span>{roleLabel}</span>
        {pendingCount > 0 ? (
          <Tag tone="warning">{t('composerDock.pending', { count: pendingCount })}</Tag>
        ) : null}
      </Pill>
    </span>
  )
}
