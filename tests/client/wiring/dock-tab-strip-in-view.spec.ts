// @vitest-environment happy-dom
// 负例留证 2026-12-05：删掉 `installDockTabStripInView` 的接管（或把 `activeChipScroll` 右越界分支改回 undefined）⇒ 本文件 BUG-569 的用例红。BUG-569
/** 右栏页签条几何响应：活动 chip 在容器变窄后仍在可视区内（包内降级，vendor 零改动）。 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  activeChipScroll,
  installDockTabStripInView,
  revealActiveChip,
  TAB_STRIP_FADE,
} from '../../../packages/company-pack/src/client/wiring/dock-tab-strip-in-view.ts'

/** 造一个几何真实的 DOMRect（happy-dom 默认返回全 0）。 */
function rect(left: number, right: number): DOMRect {
  return {
    x: left, y: 0, width: right - left, height: 20, top: 0, bottom: 20, left, right,
    toJSON: () => ({ x: left, y: 0, width: right - left, height: 20, top: 0, bottom: 20, left, right }),
  }
}

/** 造一个页签滚动壳 + 三个 chip（末个为活动）。 */
function buildStrip(): { strip: HTMLDivElement; active: HTMLDivElement } {
  const strip = document.createElement('div')
  strip.setAttribute('data-dockkit-strip-tabs', 'pane-1')
  strip.setAttribute('role', 'presentation')
  for (const [index, title] of ['作战室', '开始', 'final.md'].entries()) {
    const chip = document.createElement('div')
    chip.setAttribute('role', 'tab')
    chip.setAttribute('aria-selected', index === 2 ? 'true' : 'false')
    chip.textContent = title
    strip.append(chip)
  }
  document.body.append(strip)
  const active = strip.querySelector('[aria-selected="true"]') as HTMLDivElement
  return { strip, active }
}

describe('activeChipScroll（BUG-569）', () => {
  const strip = { scrollLeft: 0, stripLeft: 100, stripRight: 300 }

  it('活动 chip 在可视区内：不动', () => {
    expect(activeChipScroll(strip, { left: 140, right: 220 })).toBeUndefined()
  })

  it('右侧越界：右缘对齐并让出渐隐带', () => {
    expect(activeChipScroll(strip, { left: 260, right: 380 })).toBe(80 + TAB_STRIP_FADE)
  })

  it('左侧越界：左缘对齐并让出渐隐带', () => {
    expect(activeChipScroll({ ...strip, scrollLeft: 120 }, { left: 60, right: 140 })).toBe(120 - 40 - TAB_STRIP_FADE)
  })

  // 负例留证 2026-12-07：BUG-589 —— activeChipScroll 在 chipWidth >= stripWidth（窄分屏右栏 87px 放 100px 页签）
  // 或右越界加 fade 越过 chip.left 时把活动页签推到可视左缘外裁掉首字；本用例红；优先保左缘不被裁切后绿。
  it('BUG-589：chip 宽大于容器宽或渐隐带将推出左缘时，绝不把活动页签左缘推到可视区外', () => {
    // 真实窄分屏场景：strip 宽 87px，活动页签「档案室 ×」宽 100px 且已左对齐
    expect(activeChipScroll(
      { scrollLeft: 0, stripLeft: 900, stripRight: 987 },
      { left: 900, right: 1000 },
    )).toBeUndefined()

    // chip 宽大于容器且当前滚在右侧不可见：只对齐左缘，不把首字推出左界
    expect(activeChipScroll(
      { scrollLeft: 0, stripLeft: 900, stripRight: 987 },
      { left: 1050, right: 1150 },
    )).toBe(150)

    // chip 略窄于容器（80px < 87px），右溢 3px：加 24px fade 会左裁 17px，必须钳制到左对齐 10px
    expect(activeChipScroll(
      { scrollLeft: 0, stripLeft: 900, stripRight: 987 },
      { left: 910, right: 990 },
    )).toBe(10)
  })
})

describe('revealActiveChip（BUG-569）', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it('无活动 chip 时返回 false', () => {
    const strip = document.createElement('div')
    expect(revealActiveChip(strip)).toBe(false)
  })

  it('窄容器里活动 chip 越界 ⇒ 写入新的 scrollLeft', () => {
    const { strip, active } = buildStrip()
    strip.getBoundingClientRect = () => rect(1113, 1294)
    active.getBoundingClientRect = () => rect(1333, 1433)
    expect(revealActiveChip(strip)).toBe(true)
    expect(strip.scrollLeft).toBe(1433 - 1294 + TAB_STRIP_FADE)
  })

  it('chip 已可见 ⇒ 一个像素都不动', () => {
    const { strip, active } = buildStrip()
    strip.getBoundingClientRect = () => rect(100, 400)
    active.getBoundingClientRect = () => rect(200, 300)
    expect(revealActiveChip(strip)).toBe(false)
    expect(strip.scrollLeft).toBe(0)
  })
})

describe('installDockTabStripInView（BUG-569）', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it('挂载即校正既有滚动壳，并给容器打本包标记', () => {
    const { strip, active } = buildStrip()
    strip.getBoundingClientRect = () => rect(1113, 1294)
    active.getBoundingClientRect = () => rect(1333, 1433)
    const dispose = installDockTabStripInView(document, window)
    expect(strip.getAttribute('data-company-tab-strip-bound')).toBe('true')
    expect(strip.scrollLeft).toBeGreaterThan(0)
    dispose()
    expect(strip.hasAttribute('data-company-tab-strip-bound')).toBe(false)
  })

  it('右栏后开（DOM 后才出现滚动壳）也会被接管', async () => {
    const dispose = installDockTabStripInView(document, window)
    const { strip, active } = buildStrip()
    strip.getBoundingClientRect = () => rect(0, 100)
    active.getBoundingClientRect = () => rect(200, 260)
    // BUG-569 的 MutationObserver 是异步的；固定 5ms 在满载 CI 上会被调度抖动误杀。
    await vi.waitFor(() => {
      expect(strip.getAttribute('data-company-tab-strip-bound')).toBe('true')
    })
    expect(strip.getAttribute('data-company-tab-strip-bound')).toBe('true')
    expect(strip.scrollLeft).toBe(260 - 100 + TAB_STRIP_FADE)
    dispose()
  })

  it('covers resize callbacks and repeated strip observation with injected window observers', () => {
    const { strip, active } = buildStrip()
    strip.getBoundingClientRect = () => rect(1113, 1294)
    active.getBoundingClientRect = () => rect(1333, 1433)
    let resizeCallback: ((entries: Array<{ target: Element }>) => void) | undefined
    let mutationCallback: (() => void) | undefined
    class FakeResizeObserver {
      constructor(next: (entries: Array<{ target: Element }>) => void) { resizeCallback = next }
      observe(): void {}
      disconnect(): void {}
    }
    class FakeMutationObserver {
      constructor(next: () => void) { mutationCallback = next }
      observe(): void {}
      disconnect(): void {}
    }
    const win = {
      ResizeObserver: FakeResizeObserver,
      MutationObserver: FakeMutationObserver,
      setTimeout: (fn: () => void): number => { fn(); return 1 },
      clearTimeout: (): void => {},
      addEventListener: (): void => {},
      removeEventListener: (): void => {},
    } as unknown as Window & typeof globalThis
    const dispose = installDockTabStripInView(document, win)
    try {
      expect(resizeCallback).toBeTypeOf('function')
      expect(mutationCallback).toBeTypeOf('function')
      resizeCallback?.([{ target: strip }])
      mutationCallback?.()
      expect(strip.getAttribute('data-company-tab-strip-bound')).toBe('true')
    } finally {
      dispose()
    }
  })
})
