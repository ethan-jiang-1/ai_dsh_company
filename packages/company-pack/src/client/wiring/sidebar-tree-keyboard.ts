/**
 * 侧栏工作区/会话树与搜索结果的键盘可操作（BUG-570，包内降级；vendor 边界见
 * docs/contracts/client-ui.md §3）。
 *
 * 上游 ui-workspace 的行是 `div[role="treeitem"]`：语义标了 ARIA，却没有 `tabindex` 与
 * 按键处理——树与搜索结果完全不可达，纯键盘用户无法切换/打开会话。公司包在这里补一层
 * **roving tabindex**（整棵树在 Tab 序里只占一个位置）+ 方向键/Home/End/Enter 的树形语义，
 * 行内动作按钮在行获得焦点时显形，随 Tab 可继续进入。
 *
 * 只接管「公司侧栏这一棵树」：带 `data-row-key` 的工作区/会话行，或搜索结果行
 * （`_searchResultRow`）。JsonTree、子代理谱系树等自带键盘语义的树不在范围内。
 */
import {
  elementInDocument,
  elementsInDocument,
  UPSTREAM_CLIENT_CSS_FRAGMENTS,
  UPSTREAM_DOM_ANCHORS,
} from '../contract/dom-anchors.ts'

/** 一次按键要执行的树动作。 */
export type TreeKeyAction =
  | { readonly kind: 'focus'; readonly index: number }
  | { readonly kind: 'activate' }
  | { readonly kind: 'toggle' }

/** 参与键盘导航的一行（只取判据需要的两个事实）。 */
export interface TreeRowShape {
  /** `aria-expanded` 的值；`undefined` = 叶子行。 */
  readonly expanded: boolean | undefined
  /**
   * 树结构：父行下标。`null` = 已知是顶层（无父）；`undefined` = 调用方没给结构（走扁平行序兜底）。
   * 安装器从 DOM 的 role=group 结构算出来；纯函数测试可直接给。
   */
  readonly parentIndex?: number | null | undefined
}

/**
 * 方向键/Home/End/Enter 的树形语义（纯函数，供测试与安装器共用）。
 *
 * - `↑/↓`：在可见行之间移动；`Home/End` 到首/尾。
 * - `←`：可折叠且展开 ⇒ 收起；否则回到上一行（扁平行序里父行就在上一行）。
 * - `→`：可折叠且收起 ⇒ 展开；已展开 ⇒ 进入第一个子行（下一行）。
 * - `Enter`/`Space`：激活行（等价点击：打开会话 / 展开工作区）。
 * @param rows - 可见行（含展开态）。
 * @param index - 当前行下标；越界返回 `undefined`。
 * @param key - 按键名（`KeyboardEvent.key`）。
 * @returns 动作；不识别的按键返回 `undefined`（不拦截）。
 */
function nearestExpandedParent(rows: readonly TreeRowShape[], index: number): number | undefined {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (rows[cursor]?.expanded === true) return cursor
  }
  return undefined
}

export function treeKeyAction(rows: readonly TreeRowShape[], index: number, key: string): TreeKeyAction | undefined {
  if (index < 0 || index >= rows.length) return undefined
  const row = rows[index]
  if (row === undefined) return undefined
  const last = rows.length - 1
  switch (key) {
    case 'ArrowDown': return index < last ? { kind: 'focus', index: index + 1 } : undefined
    case 'ArrowUp': return index > 0 ? { kind: 'focus', index: index - 1 } : undefined
    case 'Home': return { kind: 'focus', index: 0 }
    case 'End': return { kind: 'focus', index: last }
    case 'ArrowLeft': {
      if (row.expanded === true) return { kind: 'toggle' }
      // 有结构就用 parentIndex（根 = null）；没结构时退回「最近的展开祖先」启发式（纯函数旧调用方）。
      const parent = row.parentIndex !== undefined ? row.parentIndex : nearestExpandedParent(rows, index)
      return parent !== null && parent !== undefined && parent >= 0 && parent < rows.length
        ? { kind: 'focus', index: parent }
        : undefined
    }
    case 'ArrowRight': {
      if (row.expanded === false) return { kind: 'toggle' }
      if (row.expanded !== true) return undefined
      const hasStructure = rows.some(item => item.parentIndex !== undefined)
      if (hasStructure) {
        const child = rows.findIndex((item, candidate) => candidate > index && item.parentIndex === index)
        return child === -1 ? undefined : { kind: 'focus', index: child }
      }
      return index < last ? { kind: 'focus', index: index + 1 } : undefined
    }
    case 'Enter':
    case ' ': return { kind: 'activate' }
    default: return undefined
  }
}

/** 本包注入的标记：容器与行各一个，避免与自带键盘语义的树冲突。 */
const TREE_MARK = 'data-company-kbd-tree'
const ROW_MARK = 'data-company-kbd-row'

/** 这一棵树是否属于公司侧栏（工作区/会话行或搜索结果行）。 */
function ownedTree(tree: Element): boolean {
  const rowKey = UPSTREAM_DOM_ANCHORS.rowKey
  if (tree.querySelector(`[${rowKey}^="workspace:"], [${rowKey}^="session:"]`) !== null) return true
  return tree.querySelector(`[role="treeitem"][class*="_${UPSTREAM_CLIENT_CSS_FRAGMENTS.searchResultRow}"]`) !== null
}

function isVisibleTreeRow(row: HTMLElement): boolean {
  if (row.closest('[aria-hidden="true"]') !== null || row.hasAttribute('hidden')) return false
  const getStyle = row.ownerDocument.defaultView?.getComputedStyle
  if (typeof getStyle !== 'function') return true
  const computed = getStyle(row)
  return computed.display !== 'none' && computed.visibility !== 'hidden'
}

/** 树内参与导航的行（文档序，跳过 CSS 隐藏的培养工坊行）。 */
function rowsOf(tree: Element): HTMLElement[] {
  return Array.from(tree.querySelectorAll<HTMLElement>('[role="treeitem"]'))
    .filter(isVisibleTreeRow)
}

/**
 * 给一棵树写 roving tabindex：`preferred`（若还在树里）为 0，其余 -1；
 * 没有 preferred 时回落到 `aria-selected` 行，再回落到第一行。
 * @returns 当前 roving 行（可能为空树）。
 */
export function syncRovingTabIndex(tree: Element, preferred?: HTMLElement): HTMLElement | undefined {
  const rows = rowsOf(tree)
  if (rows.length === 0) return undefined
  const roving = preferred !== undefined && rows.includes(preferred)
    ? preferred
    : rows.find(row => row.getAttribute('aria-selected') === 'true') ?? rows[0]
  for (const row of rows) {
    row.setAttribute(ROW_MARK, 'true')
    row.tabIndex = row === roving ? 0 : -1
  }
  if (roving !== undefined) roving.tabIndex = 0
  return roving
}

/** 工作区头行（`data-row-key="workspace:*"`）。 */
function isWorkspaceRow(row: HTMLElement): boolean {
  return (row.getAttribute(UPSTREAM_DOM_ANCHORS.rowKey) ?? '').startsWith('workspace:')
}

/**
 * 一个 group section（= 含组头的祖先容器）自己的组头行：同级里最靠前、且不在嵌套 role=group 内的
 * workspace 行。不能按「前一个兄弟就是父行」找：上游组头被 HoverCard 的 span 包着，会话行又排在
 * role=group 之后而不是里面（BUG-1253 盲审）。
 */
function owningHeaderOf(section: Element): HTMLElement | undefined {
  const scope = section.closest('[role="group"]')
  return rowsOf(section).find(row => isWorkspaceRow(row) && row.closest('[role="group"]') === scope)
}

/** 从真实 DOM 结构推出父行下标（顶层 / 无组头 = null）。 */
function parentIndexOf(row: HTMLElement, rows: readonly HTMLElement[]): number | null {
  let section: Element | null
  if (isWorkspaceRow(row)) {
    const group = row.closest('[role="group"]')
    if (group === null) return null
    section = group.parentElement
  } else {
    section = row.parentElement
  }
  while (section !== null) {
    const header = owningHeaderOf(section)
    if (header !== undefined && header !== row) {
      const index = rows.indexOf(header)
      return index === -1 ? null : index
    }
    section = section.parentElement
  }
  return null
}

/** 安装器依赖（侧栏搜索框的无障碍名/占位文案随语言热切换）。 */
export interface SidebarTreeKeyboardDeps {
  /** 侧栏搜索框的占位文案（`workspace` 字典的 `search.placeholder`）；用于把 ↓ 入口限定在它身上。 */
  readonly searchPlaceholder: () => string
}

/**
 * 安装侧栏树的键盘导航；返回清理函数（随 fiber dispose 调用）。
 * @param doc - 浏览器 document（测试注入）。
 * @param deps - 搜索框文案来源（缺省则不接管输入框的 ↓）。
 * @returns 清理函数。
 */
export function installSidebarTreeKeyboard(doc: Document, deps: Partial<SidebarTreeKeyboardDeps> = {}): () => void {
  const trees = (): HTMLElement[] => elementsInDocument<HTMLElement>(doc, '[role="tree"]').filter(ownedTree)
  const roving = new WeakMap<Element, HTMLElement>()
  // BUG-1257：安装前记录原始 tabindex 属性（null = 原本没有），dispose 时逐个还原。
  const originalTabIndex = new WeakMap<Element, string | null>()
  const rememberTabIndex = (tree: HTMLElement): void => {
    for (const row of rowsOf(tree)) {
      if (!originalTabIndex.has(row)) originalTabIndex.set(row, row.getAttribute('tabindex'))
    }
  }
  const sync = (): void => {
    for (const tree of trees()) {
      tree.setAttribute(TREE_MARK, 'true')
      rememberTabIndex(tree)
      const previous = roving.get(tree)
      const active = doc.activeElement
      const activeRow = active !== null && active instanceof Element
        ? active.closest<HTMLElement>('[role="treeitem"]') ?? undefined
        : undefined
      const focusInTree = activeRow !== undefined && tree.contains(activeRow)
      // BUG-606：焦点在树内时保持用户当前游标行；焦点在树外且存在 aria-selected=true 时，
      // 让 roving 入口跟随当前激活会话，不再永久锁死在初始化缓存的首行工作区上。
      const selectedRow = rowsOf(tree).find(row => row.getAttribute('aria-selected') === 'true')
      const preferred = focusInTree
        ? activeRow
        : selectedRow !== undefined
          ? selectedRow
          : previous !== undefined && previous.isConnected && tree.contains(previous)
            ? previous
            : undefined
      const next = syncRovingTabIndex(tree, preferred)
      if (next !== undefined) roving.set(tree, next)
    }
  }

  const onFocusIn = (event: Event): void => {
    const target = event.target
    if (!(target instanceof Element)) return
    const row = target.closest<HTMLElement>('[role="treeitem"]')
    if (row === null) return
    const tree = row.closest<HTMLElement>('[role="tree"]')
    if (tree === null || !tree.hasAttribute(TREE_MARK)) return
    roving.set(tree, row)
    rememberTabIndex(tree)
    syncRovingTabIndex(tree, row)
  }

  /** 搜索框 ↓ 进入结果列表：combobox 惯例，也是「搜索结果可用 ↑↓+Enter 打开」的入口。 */
  const enterSearchResults = (target: Element): boolean => {
    if (!(target instanceof HTMLInputElement)) return false
    const placeholder = deps.searchPlaceholder?.() ?? ''
    if (placeholder === '' || target.placeholder !== placeholder) return false
    const tree = elementInDocument(
      doc,
      `[role="tree"] [class*="_${UPSTREAM_CLIENT_CSS_FRAGMENTS.searchResultRow}"]`,
    )?.closest<HTMLElement>('[role="tree"]')
    if (tree === null || tree === undefined || !tree.hasAttribute(TREE_MARK)) return false
    const first = rowsOf(tree)[0]
    if (first === undefined) return false
    first.focus()
    roving.set(tree, first)
    return true
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return
    const target = event.target
    if (!(target instanceof Element)) return
    if (event.key === 'ArrowDown' && enterSearchResults(target)) {
      event.preventDefault()
      return
    }
    const row = target.closest<HTMLElement>('[role="treeitem"]')
    // 行内按钮（… 菜单、新建会话）的按键归它自己。
    if (row === null || target !== row) return
    const tree = row.closest<HTMLElement>('[role="tree"]')
    if (tree === null || !tree.hasAttribute(TREE_MARK)) return
    const rows = rowsOf(tree)
    const index = rows.indexOf(row)
    const action = treeKeyAction(
      rows.map(item => ({ expanded: expandedOf(item), parentIndex: parentIndexOf(item, rows) })),
      index,
      event.key,
    )
    if (action === undefined) return
    event.preventDefault()
    event.stopPropagation()
    if (action.kind === 'focus') {
      const next = rows[action.index]
      next?.focus()
      if (next !== undefined) roving.set(tree, next)
      return
    }
    row.click()
  }

  let scheduled = false
  let disposed = false
  let timer: number | undefined
  const clock = doc.defaultView ?? undefined
  const schedule = (): void => {
    if (scheduled || disposed) return
    scheduled = true
    const run = (): void => { scheduled = false; timer = undefined; if (!disposed) sync() }
    if (clock === undefined) run()
    else timer = clock.setTimeout(run, 0)
  }
  const rowKey = UPSTREAM_DOM_ANCHORS.rowKey
  const searchFrag = `_${UPSTREAM_CLIENT_CSS_FRAGMENTS.searchResultRow}`
  const isRelevantNode = (node: Node): boolean => {
    if (!(node instanceof Element)) return false
    if (node.id === 'wk-hidden-workshop-rows') return true
    if (node.matches('[role="tree"], [role="treeitem"]')) return true
    if (node.matches(`[${rowKey}^="workspace:"], [${rowKey}^="session:"]`)) return true
    return node.querySelector(`[role="tree"], [role="treeitem"], [${rowKey}^="workspace:"], [${rowKey}^="session:"], [class*="${searchFrag}"]`) !== null
  }
  const touchesTree = (records: readonly MutationRecord[]): boolean => {
    for (const record of records) {
      const target = record.target
      if (record.type === 'attributes') {
        if (target instanceof Element && (target.matches('[role="tree"], [role="treeitem"]') || target.closest('[role="tree"]') !== null)) {
          return true
        }
        continue
      }
      if (target instanceof Element && (target.id === 'wk-hidden-workshop-rows' || target.closest('[role="tree"]') !== null)) {
        return true
      }
      for (const node of record.addedNodes) {
        if (isRelevantNode(node)) return true
      }
      for (const node of record.removedNodes) {
        if (isRelevantNode(node)) return true
      }
    }
    return false
  }
  sync()
  const mutations = clock === undefined ? undefined : new clock.MutationObserver((records) => {
    if (touchesTree(records)) schedule()
  })
  mutations?.observe(doc.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-selected', 'aria-expanded', 'class'],
  })
  doc.addEventListener('focusin', onFocusIn, true)
  doc.addEventListener('keydown', onKeyDown, true)
  return () => {
    disposed = true
    if (timer !== undefined) clock?.clearTimeout(timer)
    mutations?.disconnect()
    doc.removeEventListener('focusin', onFocusIn, true)
    doc.removeEventListener('keydown', onKeyDown, true)
    for (const row of elementsInDocument<HTMLElement>(doc, `[${ROW_MARK}]`)) {
      if (originalTabIndex.has(row)) {
        const original = originalTabIndex.get(row)
        if (original === null || original === undefined) row.removeAttribute('tabindex')
        else row.setAttribute('tabindex', original)
      }
      row.removeAttribute(ROW_MARK)
    }
    for (const tree of elementsInDocument<HTMLElement>(doc, `[${TREE_MARK}]`)) tree.removeAttribute(TREE_MARK)
  }
}

/** 读一行的展开态：`aria-expanded` 缺失 ⇒ 叶子；`true`/`false` 供树形按键判据。 */
function expandedOf(row: HTMLElement): boolean | undefined {
  const value = row.getAttribute('aria-expanded')
  if (value === 'true') return true
  if (value === 'false') return false
  return undefined
}
