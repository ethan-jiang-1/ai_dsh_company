// @vitest-environment happy-dom
/**
 * PanelFrame 浮出接线判据（真实 `SidebarRightTabInfo` 契约，不伪造 `.floating` 字段）。
 * 浮窗收回/拖拽/几何由 DSH `<DockLayout>` 原生标题栏持有；`PanelFrame` 负责「浮出」动作与保存几何钳制。
 */
// 负例留证 2026-11-27：PanelFrame 对缺省 floatTab 仍渲染「浮出」按钮 ⇒ BUG-391 用例红；条件隐藏后绿。BUG-391
// 负例留证 2026-11-27：locales panel.floatTitle 保留未实现的「下次浮出回到上次位置」承诺（BUG-398）；对齐诚实提示后绿。BUG-398
// 负例留证 2026-11-27：PanelFrame 对 panel.id 以 float 开头的浮窗仍渲染「浮出」按钮 ⇒ 浮窗内留无意义冗余按钮（BUG-403）；按 isFloatingPaneInfo 隐藏后绿。BUG-403
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import { PanelFrame, type PanelFrameProps } from '../../../packages/company-pack/src/client/tabs/company-tabs.tsx'
import { LedgerTab } from '../../../packages/company-pack/src/client/tabs/LedgerTab.tsx'
import { storageKey } from '../../../packages/company-pack/src/client/contract/float-geometry.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mounted: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => { window.localStorage.clear() })

afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  host?.remove()
  host = null
  document.body.innerHTML = ''
  window.localStorage.clear()
})

function realTabInfo(tabId = 'tab-1', contentId = 'dsh-company-pack/ops', paneId = 'pane-dock') {
  return ({
    sidebar: { expanded: true, fullscreen: false },
    panel: { id: paneId },
    tab: { id: tabId, contentId },
  }) as unknown as ReturnType<PanelFrameProps['useTabInfo']>
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  return host
}

function buttonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find(node => node.textContent?.includes(text))
  if (found === undefined) throw new Error(`找不到按钮：${text}`)
  return found
}

describe('PanelFrame 浮出接线（真实 SidebarRightTabInfo 契约）', () => {
  it('有存档几何时，点「浮出」会把钳制后的 rect 交给平台 floatTab', async () => {
    const tabProps = {
      useTabInfo: () => realTabInfo('tab-1', 'dsh-company-pack/ops'),
      floatTab: vi.fn(),
    }
    window.localStorage.setItem(storageKey('dsh-company-pack/ops'), JSON.stringify({ x: 5, y: 6, width: 300, height: 200 }))
    const root = await mount(createElement(PanelFrame, {
      title: '作战板',
      tone: 'overview',
      refreshLabel: '投影更新',
      tabProps,
      children: createElement('div', null, 'panel body'),
    }))
    await act(async () => { buttonByText(root, '浮出').click() })
    expect(tabProps.floatTab).toHaveBeenCalledWith('tab-1', { x: 5, y: 6, width: 300, height: 200 })
    expect(root.querySelector('[data-company-tab-title="作战板"]')).not.toBeNull()
  })

  it('无存档几何且 contentId 为空时回落 tab.id 键并传 undefined 给 floatTab', async () => {
    const tabProps = {
      useTabInfo: () => realTabInfo('tab-fallback', ''),
      floatTab: vi.fn(),
    }
    const root = await mount(createElement(PanelFrame, {
      title: '团队',
      tone: 'people',
      tabProps,
      children: createElement('div', null, 'panel body'),
    }))
    expect(root.textContent).toContain('实时')
    await act(async () => { buttonByText(root, '浮出').click() })
    expect(tabProps.floatTab).toHaveBeenCalledWith('tab-fallback', undefined)
  })

  it('UI-06：window.localStorage getter 抛 SecurityError 时浮出动作不崩溃并回落 undefined rect', async () => {
    const floatTab = vi.fn()
    const origDesc = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('denied', 'SecurityError') },
      configurable: true,
    })
    try {
      const root = await mount(createElement(PanelFrame, {
        title: '作战板',
        tone: 'overview',
        tabProps: { useTabInfo: () => realTabInfo('tab-sec', 'dsh-company-pack/ops'), floatTab },
        children: createElement('div', null, 'panel body'),
      }))
      await act(async () => { buttonByText(root, '浮出').click() })
      expect(floatTab).toHaveBeenCalledWith('tab-sec', undefined)
    } finally {
      if (origDesc !== undefined) Object.defineProperty(window, 'localStorage', origDesc)
    }
  })

  it('未传 floatTab（如 HQ 内嵌容器）时不渲染死「浮出」按钮（BUG-391）', async () => {
    const root = await mount(createElement(PanelFrame, {
      title: '台账',
      tone: 'ledger',
      tabProps: { useTabInfo: () => realTabInfo('hq-tab', 'dsh-company-pack/hq') },
      children: createElement('div', null, 'embedded body'),
    }))
    const floatBtn = [...root.querySelectorAll('button')].find(node => node.textContent?.includes('浮出'))
    expect(floatBtn).toBeUndefined()
  })

  it('BUG-398：panel.floatTitle 移除未实现的位置记忆虚假承诺', () => {
    expect(zh['panel.floatTitle']).not.toContain('回到上次位置')
    expect(en['panel.floatTitle']).not.toContain('returns to its last position')
  })

  it('BUG-403：浮窗（panel.id=float-*）隐藏冗余「浮出」按钮', async () => {
    const root = await mount(createElement(PanelFrame, {
      title: '作战板',
      tone: 'overview',
      tabProps: { useTabInfo: () => realTabInfo('tab-float', 'dsh-company-pack/ops', 'float-1'), floatTab: vi.fn() },
      children: createElement('div', null, 'floating body'),
    }))
    const floatBtn = [...root.querySelectorAll('button')].find(node => node.textContent?.includes('浮出'))
    expect(floatBtn).toBeUndefined()
  })

  it('页签新鲜度文案：PanelFrame 默认实时；LedgerTab 无投影报每 30 秒同步，接通 useProjection 报实时', () => {
    const baseTab = {
      useTabInfo: () => ({ tab: { id: 'stub-tab', contentId: 'stub-content' } }),
      floatTab: () => {},
      unfloatTab: () => {},
    } as never
    const frameHtml = renderToStaticMarkup(createElement(PanelFrame, {
      title: '看板',
      tone: 'overview',
      tabProps: baseTab,
      children: null,
    }))
    expect(frameHtml).toContain('实时')
    expect(frameHtml).not.toContain('每 5 秒')

    const pollHtml = renderToStaticMarkup(createElement(LedgerTab, {
      sessionId: 'session-test',
      readLedger: async () => null,
      useTabInfo: () => ({ tab: { id: 'stub-tab', contentId: 'stub-content' } }),
      floatTab: () => {},
      unfloatTab: () => {},
    } as never))
    expect(pollHtml).toContain('每 30 秒同步')
    expect(pollHtml).not.toContain('每 5 秒')

    const pulseHtml = renderToStaticMarkup(createElement(LedgerTab, {
      sessionId: 'session-test',
      readLedger: async () => null,
      useProjection: () => ({ revision: 1 }),
      useTabInfo: () => ({ tab: { id: 'stub-tab', contentId: 'stub-content' } }),
      floatTab: () => {},
      unfloatTab: () => {},
    } as never))
    expect(pulseHtml).toContain('实时')
    expect(pulseHtml).not.toContain('每 30 秒同步')
  })
})
