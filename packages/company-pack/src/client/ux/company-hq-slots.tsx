/** 总部面板 id / 图标 / 左下档案室入口 / 培养会话槽（W5 从 company-hq.tsx 抽出）。 */
import type { ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRenderFactories, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { COMPANY_NS } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import s from './company-hq.module.css'

export const COMPANY_HQ_PANEL_ID = 'dsh-company-pack/hq' as MainPanelId
export const COMPANY_HQ_ARCHIVE_PANEL_ID = 'dsh-company-pack/archive' as MainPanelId
export const COMPANY_HQ_ROLES_PANEL_ID = 'dsh-company-pack/roles' as MainPanelId
export const COMPANY_HQ_CHARTER_PANEL_ID = 'dsh-company-pack/charter' as MainPanelId
export const COMPANY_HQ_CULTIVATION_SLOT = 'company.hq.cultivation.conversation' as const

/** Left-bottom Archive entry injected action (`sidebar.footer.action`). */
export interface HqArchiveFooterInjected {
  readonly selectArchive: () => void
}

export type HqArchiveFooterActionProps =
  PropsRuntime<'sidebar.footer.action'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<HqArchiveFooterInjected>

function noopPanelInfo<S>(sel: (info: { readonly activePanelId: MainPanelId | null }) => S): S {
  return sel({ activePanelId: null })
}

/**
 * Left-bottom Archive entry pinned directly above Settings (`sidebar.footer.action`).
 * Archive holds historical deliverables & motion ledger, so it stays in the quiet
 * footer zone instead of occupying the top active navigation rail.
 */
export function HqArchiveFooterAction({ wide, usePanelInfo, selectArchive, t }: HqArchiveFooterActionProps): ReactNode {
  const resolvePanelInfo = typeof usePanelInfo === 'function' ? usePanelInfo : noopPanelInfo
  const active = resolvePanelInfo(info => info.activePanelId === COMPANY_HQ_ARCHIVE_PANEL_ID)
  const label = t('hq.panel.archive')
  const button = (
    <button
      type="button"
      className={cx(s['wk-hq-footer-btn'], !wide && s['wk-hq-footer-btn-rail'], active && s['wk-hq-footer-btn-active'])}
      data-hq-footer-archive=""
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      title={wide ? t('hq.footer.archiveTooltip') : undefined}
      onClick={selectArchive}
    >
      <span className={cx(s['wk-hq-footer-glyph'])} aria-hidden="true">
        <CompanyArchiveIcon size={wide ? 16 : 18} active={active} />
      </span>
      {wide ? <span className={cx(s['wk-hq-footer-label'])}>{label}</span> : null}
    </button>
  )
  return (
    <div className={cx(s['wk-hq-footer-wrap'], !wide && s['wk-hq-footer-wrap-rail'])}>
      {wide ? button : (
        <Tooltip label={label} side="right" delayMs={500}>
          {button}
        </Tooltip>
      )}
    </div>
  )
}

/** The HQ page writes this count; the sidebar row reads it through the trailing slot. */
export interface HqSidebarCountInjected {
  readonly hooks: { readonly hqPendingCount: ObservableSnapshot<number> }
}

export type HqSidebarCountProps =
  Pick<PropsRuntime<'sidebar.panellist.trailing'>, 'wide' | 'active'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<HqSidebarCountInjected>

/** Count of things waiting for the chairman, shown beside the HQ sidebar row. */
export function HqSidebarCount({ useHqPendingCount, t }: HqSidebarCountProps): ReactNode {
  const count = useHqPendingCount(value => value)
  if (count <= 0) return null
  const label = t('hq.tab.pendingBadge', { count })
  return (
    <span className={cx(s['wk-hq-tab-badge'])} data-hq-sidebar-count="" title={label}>
      <span aria-hidden="true">{count > 99 ? '99+' : String(count)}</span>
      <span className={cx(s['wk-hq-sr-only'])}>{label}</span>
    </span>
  )
}

/** 左侧全局导航图标 (`sidebar.panellist`)。 */
export function CompanyHqIcon({ size, active }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" data-company-hq-icon={active ? 'active' : 'idle'}>
      <rect x="2.5" y="3" width="13" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.35" />
      <path d="M5.5 7.5h7M5.5 10.5h4.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <circle cx="12.5" cy="10.5" r="1" fill="currentColor" />
    </svg>
  )
}

/** 档案室入口图标。 */
export function CompanyArchiveIcon({ size, active }: Pick<PropsRuntime<'sidebar.panellist'>, 'size' | 'active'>): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" data-company-hq-icon={active ? 'active' : 'idle'}>
      <path d="M2.5 6.2a1.4 1.4 0 0 1 1.4-1.4h3.2l1.6 1.7h5.4a1.4 1.4 0 0 1 1.4 1.4v6a1.4 1.4 0 0 1-1.4 1.4H3.9a1.4 1.4 0 0 1-1.4-1.4z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
      <path d="M5.4 10.4h7.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  )
}

/** 公司角色入口图标。 */
export function CompanyRolesIcon({ size, active }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" data-company-hq-icon={active ? 'active' : 'idle'}>
      <circle cx="7" cy="6.2" r="2.4" stroke="currentColor" strokeWidth="1.35" />
      <path d="M2.9 14.5c.3-2.5 1.8-3.8 4.1-3.8s3.8 1.3 4.1 3.8M12.7 7a1.8 1.8 0 1 0 0-3.6M12.3 10.4c1.7.2 2.8 1.3 3.1 3.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  )
}

/** 底牌与红线入口图标。 */
export function CompanyCharterIcon({ size, active }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" data-company-hq-icon={active ? 'active' : 'idle'}>
      <path d="M9 2.6 3.8 4.6v3.5c0 3 2.1 5.1 5.2 6.3 3.1-1.2 5.2-3.3 5.2-6.3V4.6z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
      <path d="M6.7 8.9 8.4 10.6l3-3.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** 固定 Chat 视图供总部培养工坊的 `embedded` 会话槽使用（仿 `ui-subagent`）。 */
export function FixedChatConversationView(props: ConversationViewsProps): ReactNode {
  return <>{props.renderSlot('conversation.session', { view: 'chat' })}</>
}

export type HqCultivationConversationSlotProps =
  PropsRuntime<'company.hq.cultivation.conversation'>
  & PropsRenderFactories

/** 在总部培养工坊内挂载官方 DSH 内嵌会话视图 (`conversation.content` embedded)。 */
export function HqCultivationConversationSlot({ renderFactorySlot }: HqCultivationConversationSlotProps): ReactNode {
  // BUG-393：内嵌培养工坊永远以 `active` + `hero:false` 渲染，不复用顶层「选择工作区」Hero 阻断与动议模板行。
  // DSH 0.3.0：embedded 形态也要求 onWorkspaceSelected；本 occurrence 恒为 active（无 Hero），回调不会被调用。
  return renderFactorySlot('conversation.content', {
    variant: 'embedded',
    phase: 'active',
    hero: false,
    onWorkspaceSelected: async () => {},
  }, { slots: { views: FixedChatConversationView } })
}
