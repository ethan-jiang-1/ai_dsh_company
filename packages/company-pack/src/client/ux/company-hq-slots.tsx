/** 总部面板 id / 图标 / 培养会话槽（W5 从 company-hq.tsx 抽出）。 */
import type { ReactNode } from 'react'
import type { PropsRenderFactories, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'

export const COMPANY_HQ_PANEL_ID = 'dsh-company-pack/hq' as MainPanelId
export const COMPANY_HQ_CULTIVATION_SLOT = 'company.hq.cultivation.conversation' as const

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

