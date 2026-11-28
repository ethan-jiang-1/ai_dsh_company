// @vitest-environment happy-dom
// 负例留证 2026-11-27：DelegationFlowPanel 直接渲染裸 preset/mode 且 delegation-tree labelOf 未剥离 session- 前缀 ⇒ 中文列表印出 ceo/subagent/continuable 与 session-xxx（BUG-397）；还原后绿。BUG-397
/** DelegationFlowPanel 静态渲染：只读树 → 流程列表；缺数据不伪造终态。 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DelegationFlowPanel } from '../../../packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx'
import { buildDelegationTree } from '../../../packages/company-pack/src/lib/delegation/delegation-tree.ts'
import { en, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

const tree = buildDelegationTree({
  byId: {
    root: { displayTitle: 'CEO', running: true, projectionValues: { agentPreset: 'ceo', subagentCatalog: [
      { id: 'w1', label: 'worker-1', mode: 'subagent' },
      { id: 'w2', label: 'worker-2', mode: 'subagent' },
    ] } },
    w1: { parentId: 'root', origin: 'subagent', running: true, projectionValues: { agentPreset: 'worker', subagentTiming: { lastTurnCompleted: true } } },
    w2: { parentId: 'root', origin: 'subagent', running: false, projectionValues: { agentPreset: 'worker', subagentTiming: { lastTurnCompleted: false } } },
  },
}, 'root')

describe('DelegationFlowPanel', () => {
  it('渲染流程头、节点、preset/mode/depth，并明确终态以 host 图为准', () => {
    const html = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree }))
    expect(html).toContain('委派流程')
    expect(html).toContain('3 个节点')
    expect(html).toContain('最深 1 层')
    expect(html).toContain('终态由运行态状态实时同步')
    expect(html).toContain('worker-1')
    expect(html).toContain('worker-2')
    expect(html).toContain('>worker<')
    expect(html).toContain('>子代理<')
    expect(html).toContain('L1')
    expect(html).toContain('data-company-delegation="flow"')
    expect(html.match(/wk-delegation-flow-branch/g)?.length).toBe(2)
    expect(html).toContain('data-last="true"')
    expect(html).toContain('完成')
    expect(html).toContain('未完成')
    const interrupted = buildDelegationTree({ byId: { root: { displayTitle: 'Lead', projectionValues: { subagentCatalog: [{ id: 'x', mode: 'continuable' }] } }, x: { parentId: 'root', origin: 'subagent', projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'interrupted' } } } } }, 'root')
    const interruptedHtml = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: interrupted }))
    expect(interruptedHtml).toContain('中断')
  })

  it('根缺席 → 空态，不渲染假流程', () => {
    const html = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: buildDelegationTree({ byId: {} }, 'root') }))
    expect(html).toContain('当前会话还没有委派记录')
    expect(html).not.toContain('data-company-delegation="flow"')
  })
})

// 负例留证 2026-11-23：把 missing 标签改回硬编码英文 ⇒ 中文用例红（BUG-337）。
describe('DelegationFlowPanel 的缺失标签（BUG-337）', () => {
  const missingTree = buildDelegationTree({
    byId: { root: { displayTitle: 'Lead', projectionValues: { subagentCatalog: [{ id: 'gone', label: 'vp-eng', mode: 'one-shot' }] } } },
  }, 'root')
  const tEn = ((key: keyof typeof en, params?: Record<string, string | number>) => {
    const template = en[key]
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
  }) as CompanyT

  it('zh 渲染「缺失」，en 渲染 missing', () => {
    const zhHtml = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: missingTree }))
    expect(zhHtml).toContain('缺失')
    const enHtml = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: missingTree, t: tEn }))
    expect(enHtml).toContain('>missing<')
    expect(enHtml).toContain('>One-shot<')
    assertEnglishUiClean(enHtml)
  })

  it('BUG-397：DelegationFlowPanel 本地化 ceo/subagent 与 continuable/one-shot，labelOf 剥离 session- 前缀', () => {
    const richTree = buildDelegationTree({
      byId: {
        'session-root01': {
          running: true,
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'session-ff123456', mode: 'continuable' }],
          },
        },
        'session-ff123456': {
          parentId: 'session-root01',
          origin: 'subagent',
          running: false,
          projectionValues: { agentPreset: 'subagent' },
        },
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

    const enHtml = renderToStaticMarkup(createElement(DelegationFlowPanel, { tree: richTree, t: tEn }))
    expect(enHtml).toContain('>Subagent<')
    expect(enHtml).toContain('>Continuable<')
    assertEnglishUiClean(enHtml)
  })

  it('W2：点击子节点触发 onInspectNode，点击根节点或缺失节点显示无可打开提示', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const interactiveTree = buildDelegationTree({
      byId: {
        root: {
          displayTitle: 'CEO',
          running: true,
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [
              { id: 'child-1', label: 'vp-eng', mode: 'subagent' },
              { id: 'gone-1', label: 'cfo', mode: 'custom-mode' },
            ],
          },
        },
        'child-1': {
          parentId: 'root',
          origin: 'subagent',
          running: false,
          projectionValues: { agentPreset: 'vp-eng', companyDelegationTerminal: { lastTurnEnd: 'aborted' } },
        },
      },
    }, 'root')
    const onInspectNode = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(DelegationFlowPanel, { tree: interactiveTree, onInspectNode }))
    })
    const rows = [...host.querySelectorAll('.wk-delegation-flow-row')] as HTMLLIElement[]
    // Click root (depth 0) → shows notice, does not call onInspectNode or stick data-selected
    await act(async () => { rows[0]!.click() })
    expect(onInspectNode).not.toHaveBeenCalled()
    expect(rows[0]!.getAttribute('data-selected')).toBeNull()
    expect(rows[0]!.getAttribute('tabindex')).toBeNull()
    expect(host.querySelector('[role="status"]')?.textContent).toBeTruthy()

    // Click live child (depth 1) → clears notice and calls onInspectNode; keyboard Enter/Space supported (BUG-418)
    await act(async () => { rows[1]!.click() })
    expect(onInspectNode).toHaveBeenCalledWith(expect.objectContaining({ id: 'child-1' }))
    expect(rows[1]!.getAttribute('tabindex')).toBe('0')
    expect(rows[1]!.getAttribute('role')).toBe('button')
    expect(host.querySelector('[role="status"]')).toBeNull()
    await act(async () => {
      rows[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onInspectNode).toHaveBeenCalledTimes(2)

    // Click missing child → shows notice
    await act(async () => { rows[2]!.click() })
    expect(host.querySelector('[role="status"]')?.textContent).toBeTruthy()

    act(() => { root.unmount() })
    host.remove()
  })
})
