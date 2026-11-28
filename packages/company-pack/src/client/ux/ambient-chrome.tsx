/**
 * 轻量化环境扩展槽组件（W1 收敛与去挤压）：
 * - `HeaderAttentionUtility` (`conversation.session.header.utilities`, order: 20)：仅 `pendingCount > 0` 才现身，0 态隐身；
 * - `HeroMotionOptions` (`conversation.hero.options`, order: 20)：收敛为 1 枚紧凑 `Menu` 按钮，在 960/1280/1440px 永不溢框；
 * - `MotionCommandDock` (`conversation.input.left`, order: 12)：仅非空白公司会话显示 1 枚紧凑 `Menu`（消除空白态与斜杠提示矛盾，省下 40px 垂直空间）；
 * - `ComposerStatusPill` (`conversation.composer.dock`, order: 20)：紧凑角色标识（有待办才附加警示 Tag，不挤压原生 Token 统计或竖折）。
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

export interface DraftNotifyInjected {
  readonly notifyDraft: (label: string) => void
}

const HERO_TEMPLATES_CEO: ReadonlyArray<{ readonly id: string; readonly labelKey: CompanyKey; readonly promptKey: CompanyKey }> = [
  { id: 'prd', labelKey: 'hero.template.prd', promptKey: 'hero.template.prdPrompt' },
  { id: 'review', labelKey: 'hero.template.review', promptKey: 'hero.template.reviewPrompt' },
  { id: 'brief', labelKey: 'hero.template.brief', promptKey: 'hero.template.briefPrompt' },
]

const HERO_TEMPLATES_FUNC: ReadonlyArray<{ readonly id: string; readonly labelKey: CompanyKey; readonly promptKey: CompanyKey }> = [
  { id: 'assess', labelKey: 'hero.template.roleAssess', promptKey: 'hero.template.roleAssessPrompt' },
  { id: 'draft', labelKey: 'hero.template.roleDraft', promptKey: 'hero.template.roleDraftPrompt' },
  { id: 'review', labelKey: 'hero.template.review', promptKey: 'hero.template.reviewPrompt' },
]

export type HeroMotionOptionsProps =
  PropsRuntime<'conversation.hero.options'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<DraftNotifyInjected>

function emptyDraftHook(sel: (s: { readonly draft: string }) => string): string {
  return sel({ draft: '' })
}

type HeroUseSessions = NonNullable<HeroMotionOptionsProps['useSessions']>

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

/** 新会话 Hero 态的紧凑单钮「动议模板」下拉菜单（永不在 `.heroWorkspaceRow` 单行布局中裁断）。 */
export function HeroMotionOptions({ sessionId, useSessions, useInput, inputActions, notifyDraft, t }: HeroMotionOptionsProps): ReactNode {
  const [open, setOpen] = useState(false)
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const useSessionState: HeroUseSessions = typeof useSessions === 'function' ? useSessions : (emptySessionsHook as unknown as HeroUseSessions)
  const presetRaw = useSessionState(s => s.projectionsBySession[sessionId]?.values.agentPreset)
  const roleId = readCompanyRole(presetRaw)
  const useDraftInput = typeof useInput === 'function' ? useInput : emptyDraftHook
  const currentDraft = useDraftInput(s => s.draft)
  if (embedded || roleId === null) return null

  const templates = roleId === 'ceo' ? HERO_TEMPLATES_CEO : HERO_TEMPLATES_FUNC
  const roleDisplay = roleText(roleId, 'label', t)
  const items: readonly MenuEntry[] = templates.map(item => ({
    id: item.id,
    label: t(item.labelKey),
  }))

  return (
    <span className="wk-hero-options" data-company-hero-options="">
      <Menu
        open={open}
        onClose={() => { setOpen(false) }}
        items={items}
        align="end"
        portal
        onSelect={(pickedId) => {
          setOpen(false)
          const item = templates.find(candidate => candidate.id === pickedId) ?? templates[0]!
          const label = t(item.labelKey)
          const prompt = t(item.promptKey, { role: roleDisplay })
          const next = currentDraft.trim() === '' ? prompt : `${currentDraft.trimEnd()}\n\n${prompt}`
          inputActions.setDraft(next)
          notifyDraft(label)
        }}
        anchor={(
          <Button
            size="sm"
            variant="outline"
            aria-haspopup="menu"
            aria-expanded={open}
            data-company-hero-menu=""
            onClick={() => { setOpen(prev => !prev) }}
          >
            {t('hero.templatesButton')} ▾
          </Button>
        )}
      />
    </span>
  )
}

export interface MotionDockInjected extends AttentionObservableInjected, TabOpenerInjected {
  readonly onDraftCommand: (cmd: string) => void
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

/** 输入工具栏紧凑「检核命令」菜单（仅非空白公司会话展示，消除空白态矛盾并省下 40px 对话高度）。 */
export function MotionCommandDock({
  sessionId,
  useInput,
  inputActions,
  useSessions,
  useAttentionItems,
  openTab,
  onDraftCommand,
  t,
}: MotionCommandDockProps): ReactNode {
  const [open, setOpen] = useState(false)
  const embedded = useIsEmbeddedWorkshop(sessionId)
  const presetRaw = useSessions(s => s.projectionsBySession[sessionId]?.values.agentPreset)
  const isBlank = useSessions(s => (s.byId as Record<string, { readonly blank?: boolean } | undefined> | undefined)?.[sessionId]?.blank === true)
  const useDraftInput = typeof useInput === 'function' ? useInput : emptyDraftHook
  const currentDraft = useDraftInput(s => s.draft)
  const roleId = readCompanyRole(presetRaw)
  const pendingCount = useAttentionItems((items: readonly Pick<AttentionItem, 'kind'>[]) => items.length)
  if (embedded || roleId === null || isBlank) return null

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
            {t('dock.checksButton')} ▾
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

/** 活跃会话输入框下方脚手栏超紧凑状态胶囊：仅短角色名 + 有待办才附警示计数，绝不挤压原生 Token 统计。 */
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
