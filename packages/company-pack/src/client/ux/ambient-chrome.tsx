/**
 * 轻量化环境扩展槽组件（W1 收敛 + 管理者减重收口）：
 * - `HeaderAttentionUtility` (`conversation.session.header.utilities`, order: 20)：仅 `pendingCount > 0` 才现身，0 态隐身；
 * - `MotionCommandDock` (`conversation.input.left`, order: 12)：仅正式推进 / 已出成品态显示「交付前检查」紧凑 `Menu`，空白态与普通纯对话静默隐身；
 * - `ComposerStatusPill`：历史兼容导出（V6.5 Slice 1 已停止在 `conversation.composer.dock` 注册，避免与顶栏角色/待办重复）。
 * （Hero `conversation.hero.options` 模板按钮已卸载，归还 DSH 原生白纸起手。）
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { Button, Menu, Pill, Tag, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { AttentionItem } from '../../lib/presence/attention.ts'
import { ROLE_COPY, type RoleId } from '../../lib/shared/role-copy.ts'
import { deriveCompanySessionStage } from '../data/workspace-text.ts'
import type { COMPANY_NS, CompanyKey } from '../locales.ts'
import { roleText } from '../roles.ts'
import { isEmbeddedWorkshopSession, subscribeEmbeddedWorkshopSessions } from './workshop-sessions.ts'

export interface AttentionObservableInjected {
  readonly hooks: { readonly attentionItems: ObservableSnapshot<readonly Pick<AttentionItem, 'kind'>[]> }
}

export interface TabOpenerInjected {
  readonly openTab: (tabId: 'company-attention' | 'company-board') => void
}

export type HeaderAttentionUtilityProps =
  PropsRuntime<'conversation.session.header.utilities'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<AttentionObservableInjected & TabOpenerInjected>

/** 活跃会话顶栏待办角标（order >= 10；非公司会话、内嵌培养工坊及 0 待办时克制隐身，释放顶栏标题宽度）。 */
export function HeaderAttentionUtility({ sessionId, useSessions, useAttentionItems, openTab, t }: HeaderAttentionUtilityProps): ReactNode {
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const useSessionState: HeroUseSessions = typeof useSessions === 'function' ? useSessions : (emptySessionsHook as unknown as HeroUseSessions)
  const presetRaw = useSessionState(s => s.projectionsBySession[sessionId]?.values.agentPreset)
  const roleId = readCompanyRole(presetRaw)
  const pendingCount = useAttentionItems((items: readonly Pick<AttentionItem, 'kind'>[]) => items.length)
  if (embedded || roleId === null || pendingCount <= 0) return null
  return (
    <span className="wk-ux-header-badge" data-company-header-attention="">
      <Button
        size="sm"
        variant="outline"
        title={t('header.attentionTooltip')}
        onClick={() => openTab('company-attention')}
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
    <span className="wk-ux-footer-action" data-company-footer-action="">
      <Button
        size="sm"
        variant="ghost"
        title={t('footer.hqTooltip')}
        onClick={() => openTab('company-attention')}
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

function emptyDraftHook(sel: (s: { readonly draft: string }) => string): string {
  return sel({ draft: '' })
}

type HeroUseSessions = NonNullable<HeaderAttentionUtilityProps['useSessions']>

function emptySessionsHook<S>(sel: (state: {
  readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> }>
  readonly byId?: Record<string, { readonly blank?: boolean } | undefined>
}) => S): S {
  return sel({ projectionsBySession: {}, byId: {} })
}

function useIsEmbeddedWorkshop(sessionId: SessionId | undefined): boolean {
  const [embedded, setEmbedded] = useState(() => isEmbeddedWorkshopSession(sessionId))
  useEffect(() => {
    setEmbedded(isEmbeddedWorkshopSession(sessionId))
    return subscribeEmbeddedWorkshopSessions(() => {
      setEmbedded(isEmbeddedWorkshopSession(sessionId))
    })
  }, [sessionId])
  return embedded
}

function readCompanyRole(raw: unknown): RoleId | null {
  return typeof raw === 'string' && raw in ROLE_COPY ? (raw as RoleId) : null
}

export interface MotionDockInjected extends AttentionObservableInjected, TabOpenerInjected {
  readonly onDraftCommand: (cmd: string) => void
  /** 选中检核命令后把键盘焦点还给本会话 composer（BUG-550：上游 Menu 会抢回菜单锚点）。 */
  readonly focusComposer?: (() => void) | undefined
}

export type MotionCommandDockProps =
  PropsRuntime<'conversation.input.left'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<MotionDockInjected>

const DOCK_COMMANDS: ReadonlyArray<{ readonly id: string; readonly cmd: string; readonly labelKey: CompanyKey }> = [
  { id: 'req', cmd: '/req check ', labelKey: 'dock.action.req' },
  { id: 'prd', cmd: '/prd check ', labelKey: 'dock.action.prd' },
  { id: 'delivery', cmd: '/delivery check ', labelKey: 'dock.action.delivery' },
]

/** 输入工具栏紧凑「交付前检查」菜单（仅正式推进 / 已出成品态展示，空白态与普通纯对话静默隐身）。 */
export function MotionCommandDock({
  sessionId,
  useInput,
  inputActions,
  useSessions,
  useAttentionItems,
  openTab,
  onDraftCommand,
  focusComposer,
  t,
}: MotionCommandDockProps): ReactNode {
  const [open, setOpen] = useState(false)
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const values = useSessions(s => s.projectionsBySession[sessionId]?.values)
  const presetRaw = values?.agentPreset
  const isBlank = useSessions(s => (s.byId as Record<string, { readonly blank?: boolean } | undefined> | undefined)?.[sessionId]?.blank === true)
  const useDraftInput = typeof useInput === 'function' ? useInput : emptyDraftHook
  const currentDraft = useDraftInput(s => s.draft)
  const roleId = readCompanyRole(presetRaw)
  const stage = deriveCompanySessionStage(values)
  const pendingCount = useAttentionItems((items: readonly Pick<AttentionItem, 'kind'>[]) => items.length)
  if (embedded || roleId === null || isBlank || stage === 'normal') return null

  const draftCommand = (cmd: string): void => {
    const trimmed = currentDraft.trimStart()
    const matchedPrefix = DOCK_COMMANDS.find(item => {
      const prefix = item.cmd.trim()
      return trimmed === prefix || trimmed.startsWith(`${prefix} `)
    })
    let next: string
    if (trimmed === '') {
      next = cmd
    } else if (matchedPrefix !== undefined) {
      const rest = trimmed.slice(matchedPrefix.cmd.trim().length).trimStart()
      next = rest === '' ? cmd : `${cmd}${rest}`
    } else {
      next = `${cmd}${trimmed}`
    }
    inputActions.setDraft(next)
    // 同步（非微任务）还焦点：Menu 的 refocusAfterSelection 只在 active 为 body/列表内时才抢回锚点。
    focusComposer?.()
    onDraftCommand(cmd)
  }

  const items: readonly MenuEntry[] = [
    ...DOCK_COMMANDS.map(item => ({ id: item.id, label: t(item.labelKey) })),
    { type: 'separator', id: 'sep-nav' },
    { id: 'board', label: t('dock.action.board') },
    ...(pendingCount > 0 ? [{ id: 'attention', label: t('dock.action.attention', { count: pendingCount }) }] : []),
  ]

  return (
    <span className="wk-motion-trigger" data-company-motion-dock="">
      <Menu
        open={open}
        onClose={() => { setOpen(false) }}
        items={items}
        side="top"
        align="start"
        portal
        onSelect={(pickedId) => {
          setOpen(false)
          if (pickedId === 'board') { openTab('company-board'); return }
          if (pickedId === 'attention') { openTab('company-attention'); return }
          const cmdItem = DOCK_COMMANDS.find(c => c.id === pickedId)
          if (cmdItem !== undefined) draftCommand(cmdItem.cmd)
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
  const presetRaw = useSessions(s => s.projectionsBySession[sessionId]?.values.agentPreset)
  const roleId = readCompanyRole(presetRaw)
  const pendingCount = useAttentionItems((items: readonly Pick<AttentionItem, 'kind'>[]) => items.length)
  if (embedded || roleId === null) return null

  const roleLabel = roleText(roleId, 'short', t)
  const pillTarget = pendingCount > 0 ? t('tabs.attention.label') : t('tabs.ops.label')
  const pillTitle = t('composerDock.tooltip', { target: pillTarget, role: roleText(roleId, 'label', t) })
  return (
    <span className="wk-composer-status" data-company-composer-dock="">
      <Pill
        title={pillTitle}
        aria-label={pillTitle}
        onClick={() => openTab(pendingCount > 0 ? 'company-attention' : 'company-board')}
      >
        <span>{roleLabel}</span>
        {pendingCount > 0 ? (
          <Tag tone="warning">{t('composerDock.pending', { count: pendingCount })}</Tag>
        ) : null}
      </Pill>
    </span>
  )
}
