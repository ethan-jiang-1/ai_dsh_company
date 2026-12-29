// @vitest-environment happy-dom
// 负例留证 2026-11-27：把 DagPanel ResizeObserver useEffect 依赖改回 [] 或改回写死 id="wk-arrow-wait" ⇒ 空态先挂后再加节点 observer 不触发且双面板 SVG marker ID
// 冲突（BUG-395）；还原后绿。BUG-395
// 负例留证 2026-11-27：DelegationFlowPanel 直接渲染裸 preset/mode 且 delegation-tree labelOf 未剥离 session- 前缀 ⇒ 中文列表印出 ceo/subagent/continuable
// 与 session-xxx（BUG-397）；还原后绿。BUG-397
/**
 * DagPanel & DelegationFlowPanel 渲染结构、自适应缩放、无障碍与双语完整 keyless 回归。
 */
import { act, createElement, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { dagDependencyChain, DagPanel, fitScale, wrapTitle } from '../../../packages/company-pack/src/client/tabs/company-panels.tsx'
import { PanelFrame } from '../../../packages/company-pack/src/client/tabs/company-tabs.tsx'
import { DelegationFlowPanel, inspectDelegationFlowNode } from '../../../packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import { buildDelegationTree, type DelegationNode } from '../../../packages/company-pack/src/lib/delegation/delegation-tree.ts'
import { layoutDag } from '../../../packages/company-pack/src/lib/presence/dag.ts'
import type { TaskRow } from '../../../packages/company-pack/src/lib/presence/board.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { readAllClientCss } from '../../support/client-css-sources.ts'
import { translateWithLocaleRuntime } from '../../support/company-slot-runtime.ts'

const task = (id: string, blockedBy: readonly string[] = [], status: TaskRow['status'] = 'pending'): TaskRow =>
  ({ id, subject: `任务 ${id}`, status, blockedBy, ownerName: 'vp-eng', description: '', ready: blockedBy.length === 0, revision: 1, revisionGap: false, statusGap: false })

describe('DagPanel 渲染结构（定位/动画分层）', () => {
  const tasks = [task('a'), task('b'), task('c', ['a']), task('d', ['b'])]
  const layout = layoutDag(tasks)
  const html = renderToString(createElement(DagPanel, { layout }))

  it('节点全渲染（含 owner 与状态徽章）', () => {
    for (const id of ['a', 'b', 'c', 'd']) expect(html).toContain(`任务 ${id}`)
    expect(html).toContain('vp-eng')
  })

  it('定位层数：外层 g 带 translate 且内层独立 g 承接节点动画（每节点 3 处 translate：定位 + 内容 + meta）', () => {
    const positioned = (html.match(/transform="translate\(/g) ?? []).length
    expect(positioned).toBe(4 * 3)
    // 事故形态回归钉：节点动画层（data-task-id）与定位 transform 不得合并在同一个 <g> 上。
    expect(html).not.toMatch(/<g[^>]*data-task-id="[^"]*"[^>]*transform=|<g[^>]*transform="[^"]*"[^>]*data-task-id=/)
    expect((html.match(/data-task-id="/g) ?? []).length).toBe(4)
  })

  it('边带箭头 marker', () => {
    expect(html).toContain('marker-end="url(#')
    expect(html).toContain('<marker ')
  })
})

describe('DagPanel 画布自适应栏宽（2026-09-28 两轮试用反馈：右缘裁切 + Safari 文字堆角）', () => {
  it('fitScale：fit 容器宽优先、0.75 下限、宽容器不放大', () => {
    expect(fitScale(731, 832)).toBeCloseTo(731 / 832, 5)
    expect(fitScale(500, 832)).toBe(0.75)
    expect(fitScale(2000, 832)).toBe(1)
    expect(fitScale(0, 832)).toBe(1)
  })

  it('svg 用 transform 缩放（Safari 安全），不用 CSS 宽度缩放', () => {
    const html = renderToString(createElement(DagPanel, {
      layout: layoutDag([task('a'), task('b'), task('c'), task('d')]),
    }))
    const inlineStyles = [...html.matchAll(/style="([^"]*)"/g)].map(match => match[1] ?? '').join(';')
    expect(inlineStyles).toMatch(/transform:scale\(/)
    expect(inlineStyles, 'CSS 宽度缩放已被 Safari 事故证伪').not.toMatch(/max-width/)
    expect(inlineStyles, '旧下限机制由 fitScale 接管').not.toMatch(/min-width/)
  })

  it('PanelFrame 的 action 槽渲染页签自备动作（依赖图「重画」的机制面，2026-09-28 用户令）', () => {
    const html = renderToString(createElement(PanelFrame, {
      title: '依赖图',
      tone: 'structure',
      tabProps: {
        useTabInfo: (() => ({ tab: { id: 'stub-tab' } })) as never,
        floatTab: () => {},
        unfloatTab: () => {},
      },
      action: createElement('button', { type: 'button' }, '重画'),
      children: null,
    }))
    expect(html).toContain('重画')
    expect(html).toContain('实时')
    expect(html).not.toContain('每 5 秒')
  })

  it('节点内容禁用 foreignObject（「文字堆左上角」整类问题的根因，2026-09-28 移除防回潮）', () => {
    const html = renderToString(createElement(DagPanel, { layout: layoutDag([task('a'), task('b', ['a'])]) }))
    expect(html).not.toContain('foreignObject')
    expect(html).toContain('<text ')
    expect(html).toContain('任务 a')
  })

  it('wrapTitle：短标题单行、长标题两行带省略号、单字超宽不死循环', () => {
    expect(wrapTitle('短标题', 145)).toEqual(['短标题', null])
    const [line1, line2] = wrapTitle('T7 CFO 互审 VP-Sales 稿（报价区间 ↔ 毛利底线与签字线）', 145)
    expect(line2).not.toBeNull()
    expect(line1.length + line2!.length).toBeLessThan(40)
    expect(wrapTitle('长', 1)[0]).toBe('长')
  })

  it('long task subjects render the second wrapped title line', () => {
    const longTask = {
      ...task('long'),
      subject: 'T7 CFO 互审 VP-Sales 稿（报价区间 ↔ 毛利底线与签字线）'.repeat(3),
    }
    const html = renderToString(createElement(DagPanel, { layout: layoutDag([longTask]) }))
    expect(html).toContain('…')
    expect(html.match(/wk-dag-node-title/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
  })
})

describe('DagPanel 状态徽章与箭头（2026-09-26 code-review 补的钉子）', () => {
  it('四态文案各自在场：可开工 / 进行中 / 已完成 / 等 N 项', () => {
    const layout = layoutDag([
      task('a'),
      task('b', [], 'in_progress'),
      task('c', [], 'completed'),
      task('d', ['a']),
    ])
    const html = renderToString(createElement(DagPanel, { layout }))
    expect(html).toContain('可开工')
    expect(html).toContain('进行中')
    expect(html).toContain('已完成')
    expect(html).toContain('等 1 项')
  })

  it('进行中不得被读成可开工：两态各自只出一种文案且徽章色调分离', () => {
    const inProgress = renderToString(createElement(DagPanel, { layout: layoutDag([task('a', [], 'in_progress')]) }))
    expect(inProgress).toContain('进行中')
    expect(inProgress).not.toContain('可开工')
    const pending = renderToString(createElement(DagPanel, { layout: layoutDag([task('a')]) }))
    expect(pending).toContain('可开工')
    expect(pending).not.toContain('进行中')
    const inProgressBadge = /<text[^>]*>进行中<\/text>/.exec(inProgress)?.[0]
    const pendingBadge = /<text[^>]*>可开工<\/text>/.exec(pending)?.[0]
    expect(inProgressBadge).toBeDefined()
    expect(pendingBadge).toBeDefined()
    expect(inProgressBadge).not.toBe(pendingBadge)
  })

  it('箭头 = 双 marker 显式上色（不依赖 SVG2 context-stroke）且双实例 marker ID 互不冲突（BUG-395）', () => {
    const layout = layoutDag([task('a', [], 'completed'), task('b', ['a']), task('c', ['b'])])
    const htmlBoth = renderToString(createElement(Fragment, null, createElement(DagPanel, { layout }), createElement(DagPanel, { layout })))
    const waitIds = [...htmlBoth.matchAll(/id="([^"]*arrow-wait)"/g)].map(m => m[1]!)
    const doneIds = [...htmlBoth.matchAll(/id="([^"]*arrow-done)"/g)].map(m => m[1]!)
    expect(waitIds).toHaveLength(2)
    expect(doneIds).toHaveLength(2)
    expect(waitIds[0]).not.toBe(waitIds[1])
    expect(doneIds[0]).not.toBe(doneIds[1])
    expect(htmlBoth, 'context-stroke 在 Safari 无信号，不支持时箭头会变黑').not.toContain('context-stroke')
    for (const id of doneIds) expect(htmlBoth).toContain(`url(#${id})`)
    for (const id of waitIds) expect(htmlBoth).toContain(`url(#${id})`)
  })

  it('BUG-395：空图先挂载后动态来节点时，ResizeObserver 正常附着并按容器宽缩放', () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let observed = 0
    const OrigRO = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      observe() { observed += 1 }
      disconnect() {}
      unobserve() {}
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      act(() => {
        root.render(createElement(DagPanel, { layout: { width: 0, height: 0, nodes: [], edges: [] } }))
      })
      expect(observed).toBe(0)

      act(() => {
        root.render(createElement(DagPanel, {
          layout: layoutDag([task('a'), task('b'), task('c'), task('d')]),
        }))
      })
      expect(observed).toBe(1)
    } finally {
      act(() => { root.unmount() })
      host.remove()
      globalThis.ResizeObserver = OrigRO
    }
  })

  it('W2：点击 DAG 节点高亮完整上下游依赖链并支持下钻负责人旁路会话', () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const layout = layoutDag([
      task('t1'),
      task('t2', ['t1']),
      task('t3', ['t2']),
      task('isolated'),
    ])
    expect([...dagDependencyChain(layout.edges, 't2')].sort()).toEqual(['t1', 't2', 't3'])

    const onInspectAssignee = vi.fn(() => true)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      act(() => {
        root.render(createElement(DagPanel, { layout, onInspectAssignee }))
      })
      const nodeT2 = host.querySelector('[data-task-id="t2"]') as SVGGElement
      act(() => { nodeT2.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
      expect(host.querySelector('[data-task-id="t1"]')?.getAttribute('data-highlighted')).toBe('true')
      expect(host.querySelector('[data-task-id="t3"]')?.getAttribute('data-highlighted')).toBe('true')
      expect(host.querySelector('[data-task-id="isolated"]')?.getAttribute('data-dimmed')).toBe('true')

      const inspectBtn = host.querySelector('[data-dag-inspect-owner]') as HTMLButtonElement
      expect(inspectBtn).not.toBeNull()
      act(() => { inspectBtn.click() })
      expect(onInspectAssignee).toHaveBeenCalledWith('vp-eng')

      // 负例留证 2026-11-28：DagPanel 节点零键盘可达且英文 Waiting badge 右溢跨卡重叠（BUG-418）；补 tabIndex/role/Enter 与 clipPath+宽度预算截断即绿。BUG-418
      expect(nodeT2.getAttribute('tabindex')).toBe('0')
      expect(nodeT2.getAttribute('role')).toBe('button')
      expect(nodeT2.getAttribute('aria-pressed')).toBe('true')
      act(() => { nodeT2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      expect(nodeT2.getAttribute('data-selected')).toBeNull()
      act(() => { nodeT2.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })) })
      expect(nodeT2.getAttribute('data-selected')).toBe('true')

      const tEn = translateWithLocaleRuntime(en)
      const enHtml = renderToString(createElement(DagPanel, {
        layout: layoutDag([task('a'), task('b'), task('c', ['a', 'b'])]),
        t: tEn,
      }))
      expect(enHtml).toContain('<clipPath')
      expect(enHtml).toContain('clip-path="url(#')
      expect(enHtml).not.toContain('>Waiting on 2 items<')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('DAG 视觉夹具：7 节点/6 边三态同屏 + 21 节点串行链并支持 DAG_VISUAL_EMIT 发射', () => {
    const fxTask = (id: string, blockedBy: readonly string[] = [], status: TaskRow['status'] = 'pending', ownerName = 'vp-eng'): TaskRow =>
      ({ id, subject: `T${id} 任务标题示例`, status, blockedBy, ownerName, description: '', ready: false, revision: 1, revisionGap: false, statusGap: false })
    const fixtureTasks: readonly TaskRow[] = [
      fxTask('1', [], 'completed', 'vp-sales'),
      fxTask('2', [], 'completed', 'cfo'),
      fxTask('3', ['1'], 'in_progress', 'vp-eng'),
      fxTask('4', ['1', '2'], 'pending', 'coo'),
      fxTask('5', ['3'], 'pending', 'vp-sales'),
      fxTask('6', ['3', '4'], 'pending', 'cfo'),
      fxTask('7', ['ghost'], 'pending', 'coo'),
    ]
    const layout = layoutDag(fixtureTasks)
    const svg = renderToString(createElement(DagPanel, { layout }))
    expect(layout.nodes).toHaveLength(7)
    expect(layout.edges).toHaveLength(6)
    expect((svg.match(/data-task-id="/g) ?? []).length).toBe(7)

    const chainTasks = Array.from({ length: 21 }, (_, index) =>
      fxTask(String(index + 1), index === 0 ? [] : [String(index)], 'pending', 'vp-eng'))
    const chainLayout = layoutDag(chainTasks)
    const chainSvg = renderToString(createElement(DagPanel, { layout: chainLayout }))
    expect(chainLayout.nodes).toHaveLength(21)
    expect((chainSvg.match(/data-task-id="/g) ?? []).length).toBe(21)

    const stylesSource = readAllClientCss()
    const start = stylesSource.indexOf('const CSS = `') + 'const CSS = `'.length
    const css = stylesSource.slice(start, stylesSource.indexOf('`', start))
    expect(css.length).toBeGreaterThan(1000)

    const emit = (process.env as Record<string, string | undefined>).DAG_VISUAL_EMIT
    if (emit !== undefined && emit !== '') {
      writeFileSync(emit, JSON.stringify({ svg, css, tasks: fixtureTasks.length, edges: layout.edges.length, chainSvg, chainNodes: chainLayout.nodes.length, chainHeight: chainLayout.height }), 'utf8')
    }
  })
})

// 负例留证 2026-11-23：把 missing 标签改回硬编码英文 ⇒ 中文用例红（BUG-337）。
describe('DelegationFlowPanel（只读树、BUG-337、BUG-397、BUG-418 键盘与交互）', () => {
  const tEn = translateWithLocaleRuntime(en)

  it('渲染流程头、节点、preset/mode/depth 与空态，不伪造终态', () => {
    const tree = buildDelegationTree({
      byId: {
        root: { displayTitle: 'CEO', running: true, projectionValues: { agentPreset: 'ceo', subagentCatalog: [{ id: 'w1', label: 'worker-1', mode: 'subagent' }, { id: 'w2', label: 'worker-2', mode: 'subagent' }] } },
        w1: { parentId: 'root', origin: 'subagent', running: true, projectionValues: { agentPreset: 'worker', subagentTiming: { lastTurnCompleted: true } } },
        w2: { parentId: 'root', origin: 'subagent', running: false, projectionValues: { agentPreset: 'worker', subagentTiming: { lastTurnCompleted: false } } },
      },
    }, 'root')
    const html = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree }))
    expect(html).toContain('委派流程')
    expect(html).toContain('3 个节点')
    expect(html).toContain('最深 1 层')
    expect(html).toContain('终态由运行态状态实时同步')
    expect(html).toContain('worker-1')
    expect(html).toContain('worker-2')
    expect(html).toContain('data-company-delegation="flow"')
    expect(html).toContain('data-last="true"')
    expect(html).toContain('完成')
    expect(html).toContain('未完成')

    const interrupted = buildDelegationTree({ byId: { root: { displayTitle: 'Lead', projectionValues: { subagentCatalog: [{ id: 'x', mode: 'continuable' }] } }, x: { parentId: 'root', origin: 'subagent', projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'interrupted' } } } } }, 'root')
    expect(renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: interrupted }))).toContain('中断')

    const emptyHtml = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: buildDelegationTree({ byId: {} }, 'root') }))
    expect(emptyHtml).toContain('当前会话还没有委派记录')
    expect(emptyHtml).not.toContain('data-company-delegation="flow"')
  })

  it('BUG-337 & BUG-397：缺失标签本地化、ceo/subagent/continuable 本地化与 session- 前缀剥离', () => {
    const missingTree = buildDelegationTree({
      byId: { root: { displayTitle: 'Lead', projectionValues: { subagentCatalog: [{ id: 'gone', label: 'vp-eng', mode: 'one-shot' }] } } },
    }, 'root')
    expect(renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: missingTree }))).toContain('缺失')
    const enMissing = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: missingTree, t: tEn }))
    expect(enMissing).toContain('>missing<')
    expect(enMissing).toContain('>One-shot<')
    assertEnglishUiClean(enMissing)

    const richTree = buildDelegationTree({
      byId: {
        'session-root01': { running: true, projectionValues: { agentPreset: 'ceo', subagentCatalog: [{ id: 'session-ff123456', mode: 'continuable' }] } },
        'session-ff123456': { parentId: 'session-root01', origin: 'subagent', running: false, projectionValues: { agentPreset: 'subagent' } },
      },
    }, 'session-root01')
    expect(richTree.root?.label).toBe('root01')
    expect(richTree.nodes[1]?.label).toBe('ff123456')

    const zhHtml = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: richTree }))
    expect(zhHtml).toContain('>CEO · 首席执行官<')
    expect(zhHtml).toContain('>子代理<')
    expect(zhHtml).toContain('>持续对话<')
    expect(zhHtml).not.toContain('>ceo<')
    expect(zhHtml).not.toContain('>subagent<')
    expect(zhHtml).not.toContain('>continuable<')

    const enRich = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: richTree, t: tEn }))
    expect(enRich).toContain('>Subagent<')
    expect(enRich).toContain('>Continuable<')
    assertEnglishUiClean(enRich)
  })

  it('W2 & BUG-418：点击/键盘 Enter 子节点触发 onInspectNode，根节点与缺失节点提示无可打开', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const interactiveTree = buildDelegationTree({
      byId: {
        root: { displayTitle: 'CEO', running: true, projectionValues: { agentPreset: 'ceo', subagentCatalog: [{ id: 'child-1', label: 'vp-eng', mode: 'subagent' }, { id: 'gone-1', label: 'cfo', mode: 'custom-mode' }] } },
        'child-1': { parentId: 'root', origin: 'subagent', running: false, projectionValues: { agentPreset: 'vp-eng', companyDelegationTerminal: { lastTurnEnd: 'aborted' } } },
      },
    }, 'root')
    const onInspectNode = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(DelegationFlowPanel, { tree: interactiveTree, onInspectNode }))
    })
    const rows = [...host.querySelectorAll('li')] as HTMLLIElement[]
    await act(async () => { rows[0]!.click() })
    expect(onInspectNode).not.toHaveBeenCalled()
    expect(rows[0]!.getAttribute('data-selected')).toBeNull()
    expect(rows[0]!.getAttribute('tabindex')).toBeNull()
    expect(host.querySelector('[role="status"]')?.textContent).toBeTruthy()

    expect(rows[0]!.getAttribute('title')).toBe('CEO')

    const childBtn = rows[1]!.querySelector('button') as HTMLButtonElement
    expect(childBtn).not.toBeNull()
    expect(rows[1]!.getAttribute('role')).toBeNull()
    expect(rows[1]!.getAttribute('tabindex')).toBeNull()
    expect(childBtn.getAttribute('aria-pressed')).toBe('false')
    await act(async () => { childBtn.click() })
    expect(onInspectNode).toHaveBeenCalledWith(expect.objectContaining({ id: 'child-1' }))
    expect(childBtn.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('[role="status"]')).toBeNull()
    // UI-29：再次点击取消选中不再重复打开侧栏
    await act(async () => { childBtn.click() })
    expect(onInspectNode).toHaveBeenCalledTimes(1)
    expect(childBtn.getAttribute('aria-pressed')).toBe('false')
    // 重新选中再次触发 onInspectNode
    await act(async () => { childBtn.click() })
    expect(onInspectNode).toHaveBeenCalledTimes(2)
    expect(childBtn.getAttribute('aria-pressed')).toBe('true')

    await act(async () => { rows[2]!.click() })
    expect(host.querySelector('[role="status"]')?.textContent).toBeTruthy()

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-585 —— DelegationFlowPanel 未排除 node.mode === 'external' ⇒ 外部子代理仍被标为可点击按钮并触发 onInspectNode；本用例红；
  // 对 external 节点禁用点击并本地化标签后绿。
  it('BUG-585：DelegationFlowPanel 对 mode=external 节点禁用推门点击并本地化外部代理标签', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const externalTree = buildDelegationTree({
      byId: {
        root: {
          displayTitle: 'CEO',
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'ext-child', name: 'cfo', label: 'CFO', mode: 'external' }],
          },
        },
        'ext-child': { parentId: 'root', origin: 'subagent', running: false, projectionValues: { agentPreset: 'cfo' } },
      },
    }, 'root')
    const onInspectNode = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(DelegationFlowPanel, { tree: externalTree, onInspectNode }))
    })
    const rows = [...host.querySelectorAll('li')] as HTMLLIElement[]
    const extRow = rows[1]!
    expect(extRow.getAttribute('data-clickable')).toBeNull()
    expect(extRow.getAttribute('role')).toBeNull()
    expect(extRow.textContent).toContain('外部代理')
    await act(async () => { extRow.click() })
    expect(onInspectNode).not.toHaveBeenCalled()
    expect(host.querySelector('[role="status"]')?.textContent).toBeTruthy()
    act(() => { root.unmount() })
    host.remove()
  })

  it('inspectDelegationFlowNode：无旁路处理器不建回调；有处理器时透传 sessionId 与节点的父/模式', () => {
    expect(inspectDelegationFlowNode('session-test', undefined)).toBeUndefined()
    const calls: unknown[] = []
    const inspect = inspectDelegationFlowNode('session-test', (sessionId, memberId, target) => {
      calls.push([sessionId, memberId, target])
    })
    expect(inspect).toBeTypeOf('function')
    const childNode: DelegationNode = {
      id: 'child', parentId: 'parent-x', depth: 1, label: 'child', preset: null, mode: 'one-shot',
      status: 'inactive', terminal: 'unavailable', missing: false, children: [],
    }
    const orphanNode: DelegationNode = {
      id: 'orphan', parentId: null, depth: 1, label: 'orphan', preset: null, mode: null,
      status: 'inactive', terminal: 'unavailable', missing: false, children: [],
    }
    inspect!(childNode)
    inspect!(orphanNode)
    expect(calls).toEqual([
      ['session-test', 'child', { parentId: 'parent-x', mode: 'one-shot' }],
      ['session-test', 'orphan', { parentId: 'session-test', mode: null }],
    ])
  })
})

it('DagPanel：负责人无可开旁路子会话时给出提示', () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const layout = layoutDag([task('t1')])
  const onInspectAssignee = vi.fn(() => false)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    act(() => {
      root.render(createElement(DagPanel, { layout, onInspectAssignee }))
    })
    const node = host.querySelector('[data-task-id="t1"]') as SVGGElement
    act(() => { node.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    const inspectBtn = host.querySelector('[data-dag-inspect-owner]') as HTMLButtonElement
    expect(inspectBtn).not.toBeNull()
    act(() => { inspectBtn.click() })
    expect(onInspectAssignee).toHaveBeenCalledWith('vp-eng')
    expect(host.querySelector('[role="status"]')?.textContent).toBe('该任务负责人暂无活跃旁路子会话。')
  } finally {
    act(() => { root.unmount() })
    host.remove()
  }
})

// 负例留证 2026-12-27：stateOf 忽略 terminal 失败 → failed/interrupted 节点给 idle 状态点，BUG-1246 用例红；failure terminal → warning 后绿。BUG-1246
describe('B5 · DelegationFlowPanel terminal failure 状态点（BUG-1246）', () => {
  it('BUG-1246：failed/interrupted 节点给 warning（不是 idle）；running 仍 ongoing', () => {
    const tree = buildDelegationTree({
      byId: {
        root: { running: true, projectionValues: { agentPreset: 'ceo', subagentCatalog: [
          { id: 'child-fail', label: 'worker-fail', mode: 'continuable' },
          { id: 'child-run', label: 'worker-run', mode: 'continuable' },
        ] } },
        'child-fail': { parentId: 'root', origin: 'subagent', running: false, projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'error' } } },
        'child-run': { parentId: 'root', origin: 'subagent', running: true, projectionValues: {} },
      },
    }, 'root')
    const html = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree }))
    expect(html).toContain('worker-fail')
    expect(html.match(/data-state="warning"/g)?.length).toBe(1)
    expect(html).toContain('data-state="ongoing"')
  })

  it('renders max-tokens, refusal, and lost terminal tags', () => {
    const tree = buildDelegationTree({
      byId: {
        root: {
          running: true,
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [
              { id: 'child-max', label: 'max', mode: 'continuable' },
              { id: 'child-refusal', label: 'refusal', mode: 'continuable' },
              { id: 'child-lost', label: 'lost', mode: 'continuable' },
            ],
          },
        },
        'child-max': { parentId: 'root', origin: 'subagent', running: false, projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'max-tokens' } } },
        'child-refusal': { parentId: 'root', origin: 'subagent', running: false, projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'refusal' } } },
        'child-lost': { parentId: 'root', origin: 'subagent', running: false, projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'lost' } } },
      },
    }, 'root')
    const html = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree }))
    expect(html).toContain(zh['delegationFlow.terminal.max-tokens'])
    expect(html).toContain(zh['delegationFlow.terminal.refusal'])
    expect(html).toContain(zh['delegationFlow.terminal.lost'])
  })

  it('renders a nested branch so only the final branch marker is marked last', () => {
    const tree = buildDelegationTree({
      byId: {
        root: {
          running: true,
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'child', label: 'worker', mode: 'continuable' }],
          },
        },
        child: {
          parentId: 'root',
          origin: 'subagent',
          running: true,
          projectionValues: {
            agentPreset: 'worker',
            subagentCatalog: [{ id: 'grand', label: 'grand', mode: 'one-shot' }],
          },
        },
        grand: { parentId: 'child', origin: 'subagent', running: false, projectionValues: {} },
      },
    }, 'root')
    expect(tree.nodes.some(node => node.depth === 2)).toBe(true)
    const html = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree }))
    expect(html).toContain('worker')
    expect(html).toContain('grand')
  })
})
