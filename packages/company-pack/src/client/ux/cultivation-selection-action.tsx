/**
 * 培养卡 2026-12-09 S3 · 事故现场划选入口（`conversation.chat.text-interaction` keyed 槽）。
 *
 * 在已完成的助手回复里划选一段话 ⇒ 选区旁浮出「培养 <角色>」按钮（与官方「引用」同一交互面，
 * 注册面 = `uiConversation.interactions.register` + `trigger: 'selection'`，官方 message-quotes 先例）。
 * 点击后经 `inlineCoachingStore` 打开一句话立规矩浮层，选中文字作为现场依据（`sceneText`）。
 */
import type { ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole, type DelegationSessionStoreLike } from '../../lib/delegation/delegation-tree.ts'
import { roleText } from '../roles.ts'
import { cx } from '../contract/cx.ts'
import type { COMPANY_NS } from '../locales.ts'
import css from './cultivation-selection-action.module.css'

/** 注册进 `uiConversation.interactions` 的定义 id（同时是槽的 entryKey）。 */
export const CULTIVATION_SELECTION_ID = 'company-cultivate-selection' as const

export interface CultivationSelectionInjected {
  /** 打开一句话立规矩浮层（带现场）；未接浮层仓时入口整体静默（真闸在调用方，这里只管 UX）。 */
  readonly openInlineCoaching?: ((req: { readonly sessionId: import('@deepseek-ai/dsh-session/types').SessionId; readonly defaultRole: RoleId; readonly sceneText: string }) => void) | undefined
}

export type CultivationSelectionActionProps =
  PropsRuntime<'conversation.chat.text-interaction'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CultivationSelectionInjected>

/** 选区旁的「培养 <角色>」动作；非公司角色会话（角色解析不出）自动隐藏。 */
export function CultivationSelectionAction({
  sessionId,
  readText,
  clearSelection,
  dismiss,
  useSessions,
  openInlineCoaching,
  t,
}: CultivationSelectionActionProps): ReactNode {
  type ByIdState = DelegationSessionStoreLike
  const byId = useSessions((state: ByIdState) => state.byId ?? {})
  const projections = useSessions((state: ByIdState) => state.projectionsBySession ?? {})
  if (openInlineCoaching === undefined) return null
  const rawRole = resolveSessionDisplayRole(String(sessionId), { byId, projectionsBySession: projections })
  if (rawRole === undefined || !isRoleId(rawRole)) return null
  return (
    <Button
      type="button"
      size="sm"
      variant="primary"
      className={cx(css['wk-cultivate-selection'])}
      data-cultivate-selection=""
      onPointerDown={(event) => { event.preventDefault() }}
      onClick={() => {
        const text = readText()
        if (text === null || text.trim() === '') { dismiss(); return }
        openInlineCoaching({ sessionId, defaultRole: rawRole, sceneText: text.trim() })
        clearSelection()
        dismiss()
      }}
    >
      {t('selectionAction.cultivate', { role: roleText(rawRole, 'short', t) })}
    </Button>
  )
}
