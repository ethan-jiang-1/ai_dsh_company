/**
 * 上游 DOM 锚点单一家（dim1 收口）。
 *
 * 为什么：上游没有为下面两处提供 slot 等价物，只能读上游的 DOM 属性。读法散落在各组件里时，
 * 上游改名会静默失效。这里集中声明：
 *   1) 属性名常量（`UPSTREAM_DOM_ANCHORS`）——`tests/client/contract/dom-anchors.spec.ts` 守卫它真实存在于 vendor 客户端源；
 *   2) 查询函数——调用方只能拿到「从自身出发」的局部结果，禁止全局 `document.querySelector*`
 *      （`tests/repo/structure/dom-seam.spec.ts` 守卫 client 源里只此一处允许全局查询）。
 * 决定 = notes/implemented/architecture/2026-12-11-upstream-dom-anchors-single-home.md
 */
export const UPSTREAM_DOM_ANCHORS = {
  /** 输入框卡片（上游 ui-conversation InputBar 声明）。 */
  composerCard: 'data-composer-card',
  /** 会话内容面板（上游 ui-conversation ConversationContent 声明）。 */
  conversationContent: 'data-conversation-content',
  /** 会话面板的会话 id（与 conversationContent 同元素）。 */
  conversationSession: 'data-conversation-session',
  /** 用户消息气泡（上游 ui-chat UserContent）。 */
  userBubble: 'data-message-bubble',
  /** 助手推理行根元素（上游 ui-chat ReasoningRow；`data-variant="think"`）。 */
  reasoningRow: 'data-variant',
} as const

/**
 * 选区是否落在用户气泡或推理块里（BUG-693）：这两处也有 `data-text-interaction-source`，
 * 但「培养」入口只属于已完成的助手正式回复。
 */
export function isUserBubbleOrReasoning(from: Element | null | undefined): boolean {
  if (from === null || from === undefined) return false
  const { userBubble, reasoningRow } = UPSTREAM_DOM_ANCHORS
  if (from.closest(`[${userBubble}]`) !== null) return true
  return from.closest(`[${reasoningRow}="think"]`) !== null
}

/** 从 `from` 出发向上找最近的输入框卡片；`from` 为空或不在卡片内返回 null（调用方按无锚点降级）。 */
export function composerCardOf(from: Element | null | undefined): HTMLElement | null {
  return from?.closest<HTMLElement>(`[${UPSTREAM_DOM_ANCHORS.composerCard}]`) ?? null
}

/** 文档级查询的唯一实现。组件不得自己写 `document` / `doc` 的 querySelector。 */
export function elementInDocument(doc: ParentNode, selector: string): Element | null {
  return doc.querySelector(selector)
}

/** 文档级 querySelectorAll 的唯一实现。 */
export function elementsInDocument<T extends Element>(doc: ParentNode, selector: string): T[] {
  return Array.from(doc.querySelectorAll<T>(selector))
}

/** 文档内所有同时带 content 与 session 属性的会话面板。 */
export function conversationPanes(doc: Document): HTMLElement[] {
  const { conversationContent, conversationSession } = UPSTREAM_DOM_ANCHORS
  return elementsInDocument<HTMLElement>(doc, `[${conversationContent}][${conversationSession}]`)
}

/** 带公司角色标记的会话内容面板（卸载清理；session 属性可能已经卸掉）。 */
export function markedConversationPanes(doc: Document): HTMLElement[] {
  return elementsInDocument<HTMLElement>(doc, `[${UPSTREAM_DOM_ANCHORS.conversationContent}][data-company-role]`)
}
