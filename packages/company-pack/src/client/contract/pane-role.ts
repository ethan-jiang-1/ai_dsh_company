/**
 * 将单个会话面板 `[data-conversation-content][data-conversation-session]` 与公司角色绑定（BUG-587），
 * 取代全局 `:root[data-wk-role]`，避免分屏中的非公司 `standard` 会话被公司级 CSS 误伤。
 */
import { isRoleId } from '../../lib/shared/role-copy.ts'

/** 同步指定会话面板元素上的 `data-company-role` 属性；非公司角色时清除。 */
export function syncConversationPaneRole(
  sessionId: string,
  role: string | null | undefined,
  doc: Document | undefined = typeof document === 'undefined' ? undefined : document,
): void {
  if (!doc || sessionId === '') return
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-conversation-content][data-conversation-session]'))) {
    if (el.getAttribute('data-conversation-session') !== sessionId) continue
    if (typeof role === 'string' && isRoleId(role)) {
      el.dataset.companyRole = role
    } else {
      delete el.dataset.companyRole
    }
  }
}

/** 清理全部会话面板上的 `data-company-role` 标记（插件卸载/HMR dispose 时调用）。 */
export function clearConversationPaneRoles(
  doc: Document | undefined = typeof document === 'undefined' ? undefined : document,
): void {
  if (doc === undefined) return
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-conversation-content][data-company-role]'))) {
    delete el.dataset.companyRole
  }
}
