// @vitest-environment happy-dom
// 负例留证 2026-12-05：撤掉 `installSidebarTreeKeyboard` 的安装（或 `treeKeyAction` 的 ArrowDown 分支）⇒ 本文件 BUG-570 的用例红。BUG-570
/** 侧栏工作区/会话树与搜索结果的键盘导航（roving tabindex；包内降级，vendor 零改动）。 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { COMPANY_GLOBAL_STYLE_ID, COMPANY_PLUGIN_ID, installGlobalStyles } from '../../../packages/company-pack/src/client/contract/global-style-mount.ts'
import { readClientGlobalCss } from '../../support/client-css-sources.ts'
import {
  installSidebarTreeKeyboard,
  syncRovingTabIndex,
  treeKeyAction,
} from '../../../packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts'

const workspaceRow = (key: string, expanded: boolean): HTMLDivElement => {
  const row = document.createElement('div')
  row.setAttribute('role', 'treeitem')
  row.setAttribute('data-row-key', `workspace:${key}`)
  row.setAttribute('aria-expanded', String(expanded))
  return row
}

const sessionRow = (id: string): HTMLDivElement => {
  const row = document.createElement('div')
  row.setAttribute('role', 'treeitem')
  row.setAttribute('data-row-key', `session:${id}`)
  return row
}

/** 一棵三行树：展开的工作区 + 两条会话。 */
function buildTree(): { tree: HTMLDivElement; rows: HTMLDivElement[] } {
  const tree = document.createElement('div')
  tree.setAttribute('role', 'tree')
  const rows = [workspaceRow('ws', true), sessionRow('a'), sessionRow('b')]
  rows[1]!.setAttribute('aria-selected', 'true')
  for (const row of rows) tree.append(row)
  document.body.append(tree)
  return { tree, rows }
}

const press = (row: Element, key: string): void => {
  row.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
}

describe('treeKeyAction（BUG-570）', () => {
  const rows = [{ expanded: true }, { expanded: undefined }, { expanded: false }]

  it('方向键在可见行之间移动；Home/End 到首尾', () => {
    expect(treeKeyAction(rows, 0, 'ArrowDown')).toEqual({ kind: 'focus', index: 1 })
    expect(treeKeyAction(rows, 1, 'ArrowUp')).toEqual({ kind: 'focus', index: 0 })
    expect(treeKeyAction(rows, 1, 'Home')).toEqual({ kind: 'focus', index: 0 })
    expect(treeKeyAction(rows, 1, 'End')).toEqual({ kind: 'focus', index: 2 })
  })

  it('←→ 有树形语义：展开/收起，已展开的 → 进入子行', () => {
    expect(treeKeyAction(rows, 0, 'ArrowLeft')).toEqual({ kind: 'toggle' })
    expect(treeKeyAction(rows, 0, 'ArrowRight')).toEqual({ kind: 'focus', index: 1 })
    expect(treeKeyAction(rows, 2, 'ArrowRight')).toEqual({ kind: 'toggle' })
  })

  it('Enter/Space 激活行；修饰键组合与不认识的键不拦截', () => {
    expect(treeKeyAction(rows, 1, 'Enter')).toEqual({ kind: 'activate' })
    expect(treeKeyAction(rows, 1, ' ')).toEqual({ kind: 'activate' })
    expect(treeKeyAction(rows, 1, 'a')).toBeUndefined()
  })
})

describe('installSidebarTreeKeyboard（BUG-570）', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it('roving tabindex：整棵树在 Tab 序里只占一个位置（选中行）', () => {
    const { tree, rows } = buildTree()
    const dispose = installSidebarTreeKeyboard(document)
    expect(tree.getAttribute('data-company-kbd-tree')).toBe('true')
    expect(rows.map(row => row.tabIndex)).toEqual([-1, 0, -1])
    expect(rows[1]!.getAttribute('data-company-kbd-row')).toBe('true')
    dispose()
    expect(tree.hasAttribute('data-company-kbd-tree')).toBe(false)
  })

  it('↑↓ 移动焦点、Enter 点击行（打开会话）、→ 展开工作区', () => {
    const { rows } = buildTree()
    const dispose = installSidebarTreeKeyboard(document)
    let opened = 0
    rows[1]!.addEventListener('click', () => { opened += 1 })
    let toggled = 0
    rows[0]!.addEventListener('click', () => { toggled += 1 })

    rows[1]!.focus()
    expect(document.activeElement).toBe(rows[1])
    press(rows[1]!, 'ArrowDown')
    expect(document.activeElement).toBe(rows[2])
    press(rows[2]!, 'ArrowUp')
    expect(document.activeElement).toBe(rows[1])
    press(rows[1]!, 'Enter')
    expect(opened).toBe(1)
    rows[0]!.focus()
    press(rows[0]!, 'ArrowLeft')
    expect(toggled).toBe(1)
    dispose()
  })

  it('搜索结果行（无 data-row-key）同样可键盘打开；行内按钮的按键不归树', () => {
    const tree = document.createElement('div')
    tree.setAttribute('role', 'tree')
    const first = document.createElement('div')
    first.setAttribute('role', 'treeitem')
    first.className = 'a6BzpG_searchResultRow'
    const second = first.cloneNode(true) as HTMLDivElement
    tree.append(first, second)
    document.body.append(tree)
    const dispose = installSidebarTreeKeyboard(document)
    let opened = 0
    first.addEventListener('click', () => { opened += 1 })
    expect(first.tabIndex).toBe(0)
    first.focus()
    press(first, 'Enter')
    expect(opened).toBe(1)

    const inner = document.createElement('button')
    second.append(inner)
    inner.focus()
    press(inner, 'ArrowDown')
    expect(document.activeElement).toBe(inner)
    dispose()
  })

  it('搜索框按 ↓ 进入结果列表（combobox 惯例），别的输入框不劫持', () => {
    const input = document.createElement('input')
    input.placeholder = '搜索会话名称'
    document.body.append(input)
    const other = document.createElement('input')
    other.placeholder = '重命名'
    document.body.append(other)
    const tree = document.createElement('div')
    tree.setAttribute('role', 'tree')
    const first = document.createElement('div')
    first.setAttribute('role', 'treeitem')
    first.className = 'a6BzpG_searchResultRow'
    tree.append(first)
    document.body.append(tree)
    const dispose = installSidebarTreeKeyboard(document, { searchPlaceholder: () => '搜索会话名称' })
    other.focus()
    press(other, 'ArrowDown')
    expect(document.activeElement).toBe(other)
    input.focus()
    press(input, 'ArrowDown')
    expect(document.activeElement).toBe(first)
    dispose()
  })

  it('非公司侧栏的树（JsonTree/子代理谱系）不被接管', () => {
    const tree = document.createElement('div')
    tree.setAttribute('role', 'tree')
    const row = document.createElement('div')
    row.setAttribute('role', 'treeitem')
    tree.append(row)
    document.body.append(tree)
    const dispose = installSidebarTreeKeyboard(document)
    expect(tree.hasAttribute('data-company-kbd-tree')).toBe(false)
    expect(row.hasAttribute('data-company-kbd-row')).toBe(false)
    dispose()
  })

  it('树外 treeitem 的 focusin 不接管（没有 tree 祖先）', () => {
    const row = document.createElement('div')
    row.setAttribute('role', 'treeitem')
    row.tabIndex = 0
    document.body.append(row)
    const dispose = installSidebarTreeKeyboard(document)
    row.focus()
    expect(row.hasAttribute('data-company-kbd-row')).toBe(false)
    dispose()
  })

  it('syncRovingTabIndex 对空树返回 undefined、不抛', () => {
    const empty = document.createElement('div')
    expect(syncRovingTabIndex(empty)).toBeUndefined()
    expect(treeKeyAction([], -1, 'ArrowDown')).toBeUndefined()
    expect(treeKeyAction([{ expanded: undefined }], 0, 'ArrowRight')).toBeUndefined()
    expect(treeKeyAction([{ expanded: false }, { expanded: false }], 0, 'ArrowLeft')).toBeUndefined()
  })

  // 负例留证 2026-12-07：BUG-606 —— sync() 树外仍死锁初始缓存 previous 时 tabIndex=0 停在首行工作区红；焦点在树外优先对齐 aria-selected=true 后绿。
  it('BUG-606：焦点在树外时，激活会话变更（aria-selected=true）必须把 roving tabIndex=0 从首行工作区同步到激活会话行', async () => {
    const tree = document.createElement('div')
    tree.setAttribute('role', 'tree')
    const ws = workspaceRow('ws', true)
    const s1 = sessionRow('s1')
    const s2 = sessionRow('s2')
    tree.append(ws, s1, s2)
    document.body.append(tree)

    // 初始无选中行：roving 落到首行工作区 ws
    const dispose = installSidebarTreeKeyboard(document)
    expect([ws.tabIndex, s1.tabIndex, s2.tabIndex]).toEqual([0, -1, -1])

    // 用户通过其它路径激活 s2（焦点仍在树外），aria-selected 落在 s2 上
    s2.setAttribute('aria-selected', 'true')
    await Promise.resolve()
    await new Promise((resolve) => { window.setTimeout(resolve, 0) })
    expect([ws.tabIndex, s1.tabIndex, s2.tabIndex]).toEqual([-1, -1, 0])

    // 焦点在树内用方向键移到 s1 时不被 aria-selected 抢走
    s2.focus()
    press(s2, 'ArrowUp')
    expect(document.activeElement).toBe(s1)
    expect([ws.tabIndex, s1.tabIndex, s2.tabIndex]).toEqual([-1, 0, -1])

    dispose()
  })
})

// 负例留证 2026-12-05：BUG-570 / 2026-12-07：BUG-614 —— 撤掉 keyboard 模态守卫或漏掉隐藏 _rowResting 时鼠标点击会话行会把快捷动作与时间戳/置顶标叠在一起形成双置顶图标 ⇒ 本条红；
// 按 html[data-input-modality='keyboard'] 门控并隐藏 _rowResting 后绿。
describe('行内动作的键盘显形（BUG-570 / BUG-614）', () => {
  it('注入的样式表钉住焦点环与仅键盘模态下的 :focus-within 显形及 _rowResting 隐藏', () => {
    const dispose = installGlobalStyles(readClientGlobalCss())
    const css = document.head.querySelector(`style[data-plugin="${COMPANY_PLUGIN_ID}"][data-path="${COMPANY_GLOBAL_STYLE_ID}"]`)?.textContent ?? ''
    expect(css).toContain("[data-company-kbd-tree] [role='treeitem']:focus-visible")
    expect(css).toContain("html[data-input-modality='keyboard'] [data-company-kbd-tree] [role='treeitem']:focus-within [class*='_rowActions']")
    expect(css).toContain("html[data-input-modality='keyboard'] [data-company-kbd-tree] [role='treeitem']:focus-within [class*='_rowResting']")
    expect(css).toMatch(/\[class\*='_rowActions'\]\s*\{\s*display:\s*inline-flex/)
    expect(css).toMatch(/\[class\*='_rowResting'\]\s*\{\s*display:\s*none/)
    dispose()
  })

  // 负例留证 2026-12-07：BUG-620 —— rowsOf(tree) 未过滤 CSS display:none/visibility:hidden 隐藏工坊行 ⇒ 初始 tabIndex=0 落在不可见首行或 ↑/↓ 聚焦死墙；
  // 过滤 CSS 不可见行后绿。BUG-620
  it('BUG-620：跳过 CSS display:none 隐藏的工坊行，roving tabIndex 与方向键只落可见行', () => {
    const tree = document.createElement('div')
    tree.setAttribute('role', 'tree')
    const hiddenFirst = sessionRow('hidden-workshop')
    hiddenFirst.style.display = 'none'
    const visibleOne = sessionRow('visible-1')
    const hiddenMid = sessionRow('hidden-mid')
    hiddenMid.style.display = 'none'
    const visibleTwo = sessionRow('visible-2')
    tree.append(hiddenFirst, visibleOne, hiddenMid, visibleTwo)
    document.body.append(tree)

    const dispose = installSidebarTreeKeyboard(document)
    expect(hiddenFirst.hasAttribute('tabindex')).toBe(false)
    expect(hiddenMid.hasAttribute('tabindex')).toBe(false)
    expect([visibleOne.tabIndex, visibleTwo.tabIndex]).toEqual([0, -1])

    visibleOne.focus()
    press(visibleOne, 'ArrowDown')
    expect(document.activeElement).toBe(visibleTwo)
    expect([visibleOne.tabIndex, visibleTwo.tabIndex]).toEqual([-1, 0])

    dispose()
  })
})

// 负例留证 2026-12-27：leaf 的 ← 跳上一行（不是父）、展开行 → 盲跳下一行（不是首子），BUG-1253 用例红；parentIndex 结构语义后绿。BUG-1253
// 负例留证 2026-12-27：dispose 只删 data-* 不清 tabindex → 卸载后行仍 tabbable，BUG-1257 用例红；还原原 tabindex 后绿。BUG-1257
describe('B6 · 侧栏树键盘方向键与 dispose', () => {
  it('BUG-1253：parentIndex 结构下 ← 回父、→ 首子；无结构回退也回最近的展开父行', () => {
    const rows = [
      { expanded: true, parentIndex: null },
      { expanded: undefined, parentIndex: 0 },
      { expanded: true, parentIndex: 0 },
      { expanded: undefined, parentIndex: 2 },
      { expanded: undefined, parentIndex: 0 },
    ]
    expect(treeKeyAction(rows, 3, 'ArrowLeft')).toEqual({ kind: 'focus', index: 2 })
    expect(treeKeyAction(rows, 4, 'ArrowLeft')).toEqual({ kind: 'focus', index: 0 })
    expect(treeKeyAction(rows, 2, 'ArrowRight')).toEqual({ kind: 'focus', index: 3 })
    expect(treeKeyAction(rows, 0, 'ArrowRight')).toEqual({ kind: 'focus', index: 1 })
    // 已展开但没有子行 → no-op
    expect(treeKeyAction([{ expanded: true, parentIndex: null }], 0, 'ArrowRight')).toBeUndefined()

    // 旧式纯函数调用（无 parentIndex）仍按最近的展开祖先回父。
    const flat = [{ expanded: true }, { expanded: undefined }, { expanded: undefined }]
    expect(treeKeyAction(flat, 2, 'ArrowLeft')).toEqual({ kind: 'focus', index: 0 })
  })

  it('BUG-1253：真实上游 DOM 形状（HoverCard span 包组头、会话行在 role=group 外）也回父/到首子', () => {
    document.body.innerHTML = ''
    const tree = document.createElement('div')
    tree.setAttribute('role', 'tree')
    const groupSection = (ws: HTMLDivElement, childSections: HTMLElement[], sessions: HTMLDivElement[]): HTMLElement => {
      const section = document.createElement('div')
      section.style.setProperty('--dsh-workspace-indent', '0px')
      const hover = document.createElement('span')
      hover.append(ws)
      section.append(hover)
      if (childSections.length > 0) {
        const group = document.createElement('div')
        group.setAttribute('role', 'group')
        group.append(...childSections)
        section.append(group)
      }
      section.append(...sessions)
      return section
    }
    const ws = workspaceRow('ws', true)
    const child = workspaceRow('child', true)
    const leafWs = workspaceRow('leaf', false)
    const s1 = sessionRow('s1')
    const s2 = sessionRow('s2')
    const childSection = groupSection(child, [], [s1, s2])
    const leafSection = groupSection(leafWs, [], [])
    const rootSection = groupSection(ws, [childSection, leafSection], [])
    tree.append(rootSection)
    document.body.append(tree)
    const dispose = installSidebarTreeKeyboard(document)
    try {
      s1.focus()
      press(s1, 'ArrowLeft')
      expect(document.activeElement).toBe(child)
      leafWs.focus()
      press(leafWs, 'ArrowLeft')
      expect(document.activeElement).toBe(ws)
      ws.focus()
      press(ws, 'ArrowRight')
      expect(document.activeElement).toBe(child)
      child.focus()
      press(child, 'ArrowRight')
      expect(document.activeElement).toBe(s1)
    } finally {
      dispose()
      document.body.innerHTML = ''
    }
  })

  it('BUG-1257：install→dispose 还原原始 tabindex 并清掉 data-* 残留', () => {
    document.body.innerHTML = ''
    const { tree, rows } = buildTree()
    rows[0]!.setAttribute('tabindex', '0')
    const before = rows.map(row => row.getAttribute('tabindex'))
    const dispose = installSidebarTreeKeyboard(document)
    expect(rows.map(row => row.getAttribute('tabindex'))).not.toEqual(before)
    dispose()
    expect(rows.map(row => row.getAttribute('tabindex'))).toEqual(before)
    expect(rows.every(row => !row.hasAttribute('data-company-kbd-row'))).toBe(true)
    expect(tree.hasAttribute('data-company-kbd-tree')).toBe(false)
    document.body.innerHTML = ''
  })

  it('Wave 3 UI-30: ignores streaming chat mutations outside [role="tree"]', async () => {
    document.body.innerHTML = ''
    const { tree, rows } = buildTree()
    const chatArea = document.createElement('div')
    document.body.append(chatArea)
    const styleSpy = vi.spyOn(window, 'getComputedStyle')
    const dispose = installSidebarTreeKeyboard(document)
    try {
      styleSpy.mockClear()
      chatArea.textContent = 'streaming token...'
      const span = document.createElement('span')
      span.textContent = 'more text'
      chatArea.append(span)
      await Promise.resolve()
      await new Promise((resolve) => { window.setTimeout(resolve, 0) })
      expect(styleSpy).not.toHaveBeenCalled()
      expect(rows[0]!.hasAttribute('data-company-kbd-row')).toBe(true)
      expect(tree.hasAttribute('data-company-kbd-tree')).toBe(true)
    } finally {
      styleSpy.mockRestore()
      dispose()
      document.body.innerHTML = ''
    }
  })

  it('tree mutations re-sync when relevant rows or the hidden workshop host are added', async () => {
    document.body.innerHTML = ''
    const { tree } = buildTree()
    const dispose = installSidebarTreeKeyboard(document)
    try {
      const added = sessionRow('added')
      tree.append(added)
      await Promise.resolve()
      await new Promise((resolve) => { window.setTimeout(resolve, 0) })
      expect(added.hasAttribute('data-company-kbd-row')).toBe(true)

      const hidden = document.createElement('div')
      hidden.id = 'wk-hidden-workshop-rows'
      tree.append(hidden)
      await Promise.resolve()
      await new Promise((resolve) => { window.setTimeout(resolve, 0) })
      expect(tree.hasAttribute('data-company-kbd-tree')).toBe(true)

      added.remove()
      await Promise.resolve()
      await new Promise((resolve) => { window.setTimeout(resolve, 0) })
      expect(tree.hasAttribute('data-company-kbd-tree')).toBe(true)
    } finally {
      dispose()
      document.body.innerHTML = ''
    }
  })
})
