/**
 * 上游客户端接缝与 DOM 锚点单一家（dim1 收口）。
 *
 * 为什么：上游没有为下面这些点提供 slot 等价物，只能读上游的 DOM 属性/角色/class 后缀/字典键
 * 或 slot id。读法散落在各组件里时，上游改名会静默失效。这里集中声明：
 *   1) 属性名常量（`UPSTREAM_DOM_ANCHORS`）；
 *   2) 非属性接缝 token（`UPSTREAM_CLIENT_LOCALE_KEYS` / `...CSS_FRAGMENTS` / `...SLOTS`）与
 *      逐文件 token 清单（`UPSTREAM_CLIENT_SEAMS`）——仓库内门禁 `checks/gates/cordis-health.ts`
 *      （不随包）对照 pinned `vendor/dsh` 验证；pin 变更时文件/token 缺失即红；
 *   3) 查询函数——调用方只能拿到「从自身出发」的局部结果，禁止全局 `document.querySelector*`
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
  /** 输入区底部 dock（上游 ui-conversation InputBar 的 dock）。 */
  composerDock: 'data-composer-dock',
  /** 会话滚动区（上游 ui-conversation ConversationContent）。 */
  conversationScroll: 'data-conversation-scroll',
  /** 会话分区标记（上游 ui-conversation ConversationContent）。 */
  conversationRegion: 'data-conversation-region',
  /** 右栏页签滚动壳（上游 ui-dockkit）。 */
  dockStripTabs: 'data-dockkit-strip-tabs',
  /** 侧栏工作区/会话行 key（上游 ui-workspace）。 */
  rowKey: 'data-row-key',
  /** slot 内容标记（上游 ui-renderer 渲染层）。 */
  slot: 'data-slot',
  /** 键盘/指针输入模态标记（上游 ui-primitives/theme 挂到 html）。 */
  inputModality: 'data-input-modality',
  /** 右栏官方指南条入口（上游 ui-sidebar-right / terminal）。 */
  sidebarRightGuide: 'data-sidebar-right-guide',
  /** 右栏会话壳（上游 ui-sidebar-right）。 */
  sidebarRightSession: 'data-sidebar-right-session',
  /** 右栏展开态（上游 ui-sidebar-right）。 */
  sidebarRightOpen: 'data-sidebar-right-open',
  /** 右栏折叠态（上游 ui-layout AppFrame）。 */
  rightbarCollapsed: 'data-rightbar-collapsed',
  /** 右栏全屏态（上游 ui-layout AppFrame）。 */
  rightbarFullscreen: 'data-rightbar-fullscreen',
  /** 宿主平台标记（desktop preload 写入 html）。 */
  platform: 'data-platform',
} as const

/** 选中语言包时依赖的上游字典键；键消失意味着 label 匹配会静默失效。 */
export const UPSTREAM_CLIENT_LOCALE_KEYS = {
  searchPlaceholder: 'search.placeholder',
  sessionNewLabel: 'session.new.label',
  newSessionAria: 'actions.newSession.aria',
} as const

/** CSS Modules 的局部类名（运行时前缀为 `_`）；被包内 selector/CSS 依赖。 */
export const UPSTREAM_CLIENT_CSS_FRAGMENTS = {
  searchResultRow: 'searchResultRow',
  rowActions: 'rowActions',
  rowResting: 'rowResting',
  triggerEffort: 'triggerEffort',
} as const

/** 官方槽 id；CSS/注册依赖。 */
export const UPSTREAM_CLIENT_SLOTS = {
  heroBrandMark: 'conversation.hero.brand.mark',
  sidebarBrandName: 'sidebar.brand.name',
} as const

const VENDOR = 'vendor/dsh'
const CONVERSATION = `${VENDOR}/packages/client/ui-conversation/src/client`
const CHAT = `${VENDOR}/packages/client/ui-chat/src/client/chat`
const DOCKKIT = `${VENDOR}/packages/client/ui-dockkit/src/client/components`
const WORKSPACE = `${VENDOR}/packages/client/ui-workspace/src/client`
const SIDEBAR = `${VENDOR}/packages/client/ui-sidebar/src/client`
const SIDEBAR_RIGHT = `${VENDOR}/packages/client/ui-sidebar-right/src/client`
const SIDEBAR_TERMINAL = `${VENDOR}/packages/client/ui-sidebar-terminal/src/client`
const LAYOUT = `${VENDOR}/packages/client/ui-layout/src/client`
const MODEL = `${VENDOR}/packages/client/ui-model-selection/src/client`
const PRIMITIVES = `${VENDOR}/packages/client/ui-primitives/src/client`
const RENDERER = `${VENDOR}/packages/client/ui-renderer/src/client`
const THEME = `${VENDOR}/packages/client/ui-theme/src/styles`
const DESKTOP = `${VENDOR}/apps/desktop/src`

/** 一条上游文件锚：`file` 是 pinned vendor 内的精确文件，token 必须在该文件存在。 */
export interface UpstreamClientSeamAnchor {
  readonly file: string
  readonly tokens: readonly string[]
}

/** 一个上游客户端接缝分组：pin 变更后，任一 anchor/token 缺失都要让体检红。 */
export interface UpstreamClientSeam {
  readonly id: string
  readonly anchors: readonly UpstreamClientSeamAnchor[]
}

/**
 * 包内客户端读到的全部 vendor 客户端接缝（DOM 属性/ARIA/class/locale/slot id）。
 * 每条 `file` 锚把检查钉在精确上游文件，避免“同包别处还有同名 token”的 false-green；
 * 声明与检查的单一所有者是本文件；改 vendor pin 时门禁逐 token 复核。
 * `ContextMeter`/`hero.headline` 是两条 CSS 隐藏规则的退役标记：目标组件消失时门禁报红，
 * 提示同步退役该外挂。
 */
export const UPSTREAM_CLIENT_SEAMS: readonly UpstreamClientSeam[] = [
  {
    id: 'conversation-shell',
    anchors: [
      {
        file: `${CONVERSATION}/skeleton/InputBar.tsx`,
        tokens: [
          UPSTREAM_DOM_ANCHORS.composerCard,
          UPSTREAM_DOM_ANCHORS.composerDock,
          'ContextMeter',
        ],
      },
      {
        file: `${CONVERSATION}/skeleton/ConversationContent.tsx`,
        tokens: [
          UPSTREAM_DOM_ANCHORS.conversationContent,
          UPSTREAM_DOM_ANCHORS.conversationSession,
          UPSTREAM_DOM_ANCHORS.conversationScroll,
          UPSTREAM_DOM_ANCHORS.conversationRegion,
        ],
      },
      { file: `${CONVERSATION}/skeleton/ContextMeter.tsx`, tokens: ['aria-haspopup'] },
      {
        file: `${CONVERSATION}/skeleton/EmptyHero.tsx`,
        tokens: [UPSTREAM_CLIENT_SLOTS.heroBrandMark, 'hero.headline'],
      },
      { file: `${CONVERSATION}/contract/slots.ts`, tokens: [UPSTREAM_CLIENT_SLOTS.heroBrandMark] },
    ],
  },
  {
    id: 'chat-content',
    anchors: [
      { file: `${CHAT}/UserContent.tsx`, tokens: [UPSTREAM_DOM_ANCHORS.userBubble] },
      { file: `${CHAT}/ReasoningRow.tsx`, tokens: [UPSTREAM_DOM_ANCHORS.reasoningRow] },
    ],
  },
  {
    id: 'dockkit-strip',
    anchors: [
      {
        file: `${DOCKKIT}/TabPanel.tsx`,
        tokens: [UPSTREAM_DOM_ANCHORS.dockStripTabs, 'role="tab"', 'aria-selected'],
      },
    ],
  },
  {
    id: 'workspace-tree',
    anchors: [
      {
        file: `${WORKSPACE}/rows/Rows.tsx`,
        tokens: [
          UPSTREAM_DOM_ANCHORS.rowKey,
          'role="treeitem"',
          'aria-expanded',
          'aria-selected',
          'workspace:',
          'session:',
          UPSTREAM_CLIENT_CSS_FRAGMENTS.searchResultRow,
          UPSTREAM_CLIENT_CSS_FRAGMENTS.rowActions,
          UPSTREAM_CLIENT_CSS_FRAGMENTS.rowResting,
        ],
      },
      {
        file: `${WORKSPACE}/rows/WorkspaceBrowser.tsx`,
        tokens: ['role="tree"', 'workspace:', 'session:'],
      },
      {
        file: `${WORKSPACE}/locales.ts`,
        tokens: [
          UPSTREAM_CLIENT_LOCALE_KEYS.searchPlaceholder,
          UPSTREAM_CLIENT_LOCALE_KEYS.newSessionAria,
        ],
      },
    ],
  },
  {
    id: 'sidebar-chrome',
    anchors: [
      {
        file: `${SIDEBAR}/contract/slots.ts`,
        tokens: [UPSTREAM_CLIENT_SLOTS.sidebarBrandName],
      },
      { file: `${SIDEBAR}/locales.ts`, tokens: [UPSTREAM_CLIENT_LOCALE_KEYS.sessionNewLabel] },
    ],
  },
  {
    id: 'model-selector',
    anchors: [
      {
        file: `${MODEL}/ModelSelect.tsx`,
        tokens: [UPSTREAM_CLIENT_CSS_FRAGMENTS.triggerEffort, 'aria-haspopup'],
      },
    ],
  },
  {
    id: 'input-modality',
    anchors: [
      { file: `${PRIMITIVES}/input-modality.ts`, tokens: [UPSTREAM_DOM_ANCHORS.inputModality] },
    ],
  },
  {
    id: 'slot-renderer',
    anchors: [
      { file: `${RENDERER}/scoped-slots.tsx`, tokens: [UPSTREAM_DOM_ANCHORS.slot] },
    ],
  },
  {
    id: 'sidebar-right',
    anchors: [
      {
        file: `${SIDEBAR_RIGHT}/shell/SidebarRight.tsx`,
        tokens: [
          UPSTREAM_DOM_ANCHORS.sidebarRightOpen,
          UPSTREAM_DOM_ANCHORS.sidebarRightSession,
        ],
      },
      {
        file: `${SIDEBAR_RIGHT}/tabs/guide/GuideBody.tsx`,
        tokens: [UPSTREAM_DOM_ANCHORS.sidebarRightGuide],
      },
      {
        file: `${SIDEBAR_TERMINAL}/TerminalGuide.tsx`,
        tokens: [UPSTREAM_DOM_ANCHORS.sidebarRightGuide],
      },
      {
        file: `${LAYOUT}/AppFrame.tsx`,
        tokens: [
          UPSTREAM_DOM_ANCHORS.rightbarCollapsed,
          UPSTREAM_DOM_ANCHORS.rightbarFullscreen,
        ],
      },
    ],
  },
  {
    id: 'platform',
    anchors: [
      { file: `${DESKTOP}/preload-platform.ts`, tokens: ['dataset.platform'] },
      { file: `${THEME}/design-platform.css`, tokens: [UPSTREAM_DOM_ANCHORS.platform] },
    ],
  },
]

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

/** 文档内是否存在打开的浮层（菜单/弹窗/告警框），供全局键盘快捷键让行。 */
export function hasOpenOverlaySurface(doc: Document): boolean {
  return elementInDocument(doc, '[role="menu"], [role="dialog"], [role="alertdialog"]') !== null
}
