// @vitest-environment happy-dom
// 负例留证 2026-12-05：删掉 `installDockTabStripInView` 的接管（或把 `activeChipScroll` 右越界分支改回 undefined）⇒ 本文件 BUG-569 的用例红。BUG-569
/** 右栏页签条几何响应：活动 chip 在容器变窄后仍在可视区内（包内降级，vendor 零改动）。 */
import { beforeEach, describe, expect, it } from 'vitest'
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
})

describe('revealActiveChip（BUG-569）', () => {
  beforeEach(() => { document.body.innerHTML = '' })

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
    await new Promise(resolve => { window.setTimeout(resolve, 5) })
    expect(strip.getAttribute('data-company-tab-strip-bound')).toBe('true')
    expect(strip.scrollLeft).toBe(260 - 100 + TAB_STRIP_FADE)
    dispose()
  })
})
