// @vitest-environment happy-dom
/**
 * 会话面板角色隔离标记单测（BUG-587）：只同步目标 session 面板的 `data-company-role`，
 * 拒绝污染兄弟 standard 会话，支持清理全部面板标记及无 DOM 静默回退。
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  clearConversationPaneRoles,
  syncConversationPaneRole,
} from '../../../packages/company-pack/src/client/contract/pane-role.ts'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('syncConversationPaneRole / clearConversationPaneRoles', () => {
  it('只对匹配 sessionId 的公司角色面板写入 data-company-role，并随清理移除', () => {
    const ceoPane = document.createElement('div')
    ceoPane.setAttribute('data-conversation-content', '')
    ceoPane.setAttribute('data-conversation-session', 's-ceo')

    const stdPane = document.createElement('div')
    stdPane.setAttribute('data-conversation-content', '')
    stdPane.setAttribute('data-conversation-session', 's-std')

    document.body.append(ceoPane, stdPane)

    syncConversationPaneRole('s-ceo', 'ceo', document)
    syncConversationPaneRole('s-std', 'standard', document)
    syncConversationPaneRole('', 'ceo', document)

    expect(ceoPane.dataset.companyRole).toBe('ceo')
    expect(stdPane.dataset.companyRole).toBeUndefined()

    syncConversationPaneRole('s-ceo', null, document)
    expect(ceoPane.dataset.companyRole).toBeUndefined()

    syncConversationPaneRole('s-ceo', 'cfo', document)
    expect(ceoPane.dataset.companyRole).toBe('cfo')

    clearConversationPaneRoles(document)
    expect(ceoPane.dataset.companyRole).toBeUndefined()

    expect(() => {
      syncConversationPaneRole('s-ceo', 'ceo', undefined)
      clearConversationPaneRoles(undefined)
    }).not.toThrow()
  })
})
