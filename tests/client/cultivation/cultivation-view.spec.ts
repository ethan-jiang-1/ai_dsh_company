// 负例留证 2026-11-27：stacked 模式下沿用 vertical 方向与 clientX / ArrowLeft-Right ⇒ ArrowUp/ArrowDown 与 clientY 拖拽均无效（BUG-396）；还原后绿。BUG-396
// @vitest-environment happy-dom
/**
 * 培养主视图（Wave S3 去 DOM/CSS hack 化）：
 * 1) 渲染左培养板 + 右原生总部工坊入口；
 * 2) 不再写入 `document.documentElement.dataset.dshCultivationView`；
 * 3) 分界拖曳与宽度持久化继续成立。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import cultivationViewCss from '../../../packages/company-pack/src/client/cultivation/CultivationView.module.css'
import { BOARD_MIN, CHAT_MIN, createCultivationView, SPLIT_GAP, splitLayout } from '../../../packages/company-pack/src/client/cultivation/CultivationView.tsx'
import { zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import type { CultivationFiles } from '../../../packages/company-pack/src/client/contract/cultivation-data.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => { localStorage.clear() })

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

const files: CultivationFiles = {
  listJournal: async () => [],
  readHead: async () => null,
  readJournalMore: async () => null,
  listRecords: async () => ({ ok: true, names: [] }),
  readRecordHead: async () => null,
  readRecord: async () => ({ ok: false, reason: 'unavailable' }),
}

function props() {
  const state = {
    byId: { 'session-lead': { origin: 'human', cwd: '/tmp/company' } },
    projectionsBySession: { 'session-lead': { values: { agentPreset: 'ceo' } } },
  }
  return {
    sessionId: 'session-lead',
    t: ((key: keyof typeof zh) => zh[key]) as CompanyT,
    useProjection: () => undefined,
    useSessions: (selector: (value: typeof state) => unknown) => selector(state),
  } as never
}

async function mount(over: Record<string, unknown> = {}) {
  const openCompanyOverview = vi.fn()
  const openHqCultivation = vi.fn()
  const View = createCultivationView({
    sessions: { create: async () => 'session-cultivation', retain: () => ({ ready: new Promise(() => {}), release: () => {} }) } as never,
    cultivationFiles: files,
    cultivationActions: () => ({ run: async () => ({ ok: true, text: 'ok' }) }),
    roleSource: { subscribe: () => () => {}, getSnapshot: () => ({ projectionsBySession: {} }) },
    openCompanyOverview,
    openHqCultivation,
    ...over,
  })
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(createElement(View, props())) })
  return { host, openCompanyOverview, openHqCultivation }
}

describe('CultivationView（Wave S3 去 Hack 化）', () => {
  it('左培养板 + 右总部工坊入口；绝不修改 documentElement.dataset.dshCultivationView', async () => {
    const { host, openCompanyOverview, openHqCultivation } = await mount()
    expect(host.textContent).toContain('让角色今后的工作更好')
    expect(host.querySelector('[role="separator"]')).not.toBeNull()
    expect(host.querySelector('[data-company-cultivation-workshop]')).not.toBeNull()
    expect(document.documentElement.dataset.dshCultivationView).toBeUndefined()

    const overview = [...host.querySelectorAll('button')].find(node => node.textContent?.includes('公司总览'))
    await act(async () => { overview?.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(openCompanyOverview).toHaveBeenCalledOnce()

    const workshopBtn = [...host.querySelectorAll('button')].find(node => node.textContent?.includes(zh['hq.cultivationOpenWorkshop']))
    await act(async () => { workshopBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(openHqCultivation).toHaveBeenCalledOnce()
  })

  it('分界可拖/键盘调宽，宽度持久化', async () => {
    const { host } = await mount()
    const handle = host.querySelector('[role="separator"]') as HTMLElement
    const split = handle.parentElement as HTMLElement
    expect(handle.getAttribute('aria-orientation')).toBe('vertical')
    expect(split.style.getPropertyValue('--wk-cult-chat-width')).toBe('390px')
    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })
    expect(split.style.getPropertyValue('--wk-cult-chat-width')).toBe('406px')
    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(split.style.getPropertyValue('--wk-cult-chat-width')).toBe('390px')
    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })
    expect(localStorage.getItem('dsh-company-cultivation-chat-width')).toBe('406')
    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    expect(split.style.getPropertyValue('--wk-cult-chat-width')).toBe('390px')
  })

  it('BUG-396：垂直堆叠模式分隔条为 horizontal，响应 ArrowUp/ArrowDown/clientY 与 blur 清理', async () => {
    const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 500 })
    try {
      const { host } = await mount()
      const handle = host.querySelector('[role="separator"]') as HTMLElement
      const split = handle.parentElement as HTMLElement
      expect(split.getAttribute('data-stacked')).toBe('true')
      expect(handle.getAttribute('aria-orientation')).toBe('horizontal')
      expect(split.style.getPropertyValue('--wk-cult-chat-height')).toBe('260px')

      await act(async () => {
        handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
      })
      expect(split.style.getPropertyValue('--wk-cult-chat-height')).toBe('276px')

      await act(async () => {
        handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      })
      expect(split.style.getPropertyValue('--wk-cult-chat-height')).toBe('260px')

      const draggingClass = cultivationViewCss.dragging
      expect(draggingClass).toBeTruthy()
      if (draggingClass === undefined) throw new Error('missing CultivationView.module.css .dragging')
      await act(async () => {
        handle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientY: 300, bubbles: true }))
        document.dispatchEvent(new PointerEvent('pointermove', { clientY: 260, bubbles: true }))
      })
      expect(split.style.getPropertyValue('--wk-cult-chat-height')).toBe('300px')
      expect(split.classList.contains(draggingClass)).toBe(true)

      await act(async () => {
        window.dispatchEvent(new Event('blur'))
      })
      expect(split.style.getPropertyValue('--wk-cult-chat-height')).toBe('300px')
      expect(split.classList.contains(draggingClass)).toBe(false)
    } finally {
      if (originalClientWidth !== undefined) {
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth)
      } else {
        delete (HTMLElement.prototype as { clientWidth?: unknown }).clientWidth
      }
    }
  })
})

// 负例留证 2026-11-22：把 splitLayout 改回「永远两栏、右栏按期望宽」后 `vitest run tests/client/cultivation/cultivation-view.spec.ts` 失败（393 容器下两侧都低于下限）。BUG-315
describe('splitLayout：声明下限成为唯一消费点（BUG-315）', () => {
  it('768 视口堆叠、1440 两栏、边界精确、期望过宽钳制、0/NaN 首帧不跳', () => {
    expect(splitLayout(393, 390)).toEqual({ stacked: true, chat: 393 })
    const wide = splitLayout(1100, 390)
    expect(wide.stacked).toBe(false)
    expect(1100 - wide.chat - SPLIT_GAP).toBeGreaterThanOrEqual(BOARD_MIN)
    expect(wide.chat).toBeGreaterThanOrEqual(CHAT_MIN)
    expect(splitLayout(BOARD_MIN + CHAT_MIN + SPLIT_GAP, 390).stacked).toBe(false)
    expect(splitLayout(BOARD_MIN + CHAT_MIN + SPLIT_GAP - 1, 390).stacked).toBe(true)
    const avail = BOARD_MIN + CHAT_MIN + SPLIT_GAP + 100
    const clamped = splitLayout(avail, 700)
    expect(clamped.stacked).toBe(false)
    expect(avail - clamped.chat - SPLIT_GAP).toBeGreaterThanOrEqual(BOARD_MIN)
    expect(splitLayout(0, 390)).toEqual({ stacked: false, chat: 390 })
    expect(splitLayout(Number.NaN, 100)).toEqual({ stacked: false, chat: CHAT_MIN })
  })
})
