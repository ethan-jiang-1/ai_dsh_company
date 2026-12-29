// 负例留证 2026-11-24：让 picker 在 listSessions ok:false 时忽略 problem、回落通用空态 ⇒ 本用例红。BUG-366
// 负例留证 2026-11-27：在容器级 onKeyDown 无差别捕获 ArrowUp/ArrowDown ⇒ 搜索框按 ArrowUp 焦点跳至末条选项且首条按 ArrowUp 无法退回输入框（BUG-396）；还原后绿。BUG-396
// 负例留证 2026-11-27：listDeliverables().then() 缺 .catch() ⇒ Promise reject 时 loading 永驻「正在读取」并报未捕获异常（BUG-400）；接上 .catch 降级错误后绿。BUG-400
// @vitest-environment happy-dom
/**
 * 背景选择面板的 keyless 渲染/交互判据（R5-27，2026-11-03 第五轮七维审计）。
 *
 * 为什么补：`CultivationContextPicker.tsx` 此前 **没有任何 spec**（56.5% 行、0 分支）；
 * 会话/成果检索是培养页的“引用背景”入口，空白/过滤失效不会有任何 keyless 红灯。
 * 本档用 happy-dom 真挂：三组候选、搜索过滤、点选回传、Escape 取消。
 * **不主张**真浏览器键盘焦点/滚动（归 ui-scene-smoke / 真页面走查）。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CultivationContextPicker } from '../../../packages/company-pack/src/client/cultivation/CultivationContextPicker.tsx'
import type { ContextDeliverableRow, ContextSessionRow } from '../../../packages/company-pack/src/client/contract/cultivation-context-data.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

const flush = async (): Promise<void> => {
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0) }) })
}

const current: ContextSessionRow = {
  sessionId: 'session-current', title: '当前会话', member: false, at: 3, current: true, ref: {} as never,
}
const recent: ContextSessionRow = {
  sessionId: 'session-alpha', title: 'Alpha 定价复盘', role: 'cfo', member: false, at: 2, current: false, ref: {} as never,
}
const deliverable: ContextDeliverableRow = {
  slug: 'pricing-alpha', result: 'completed', kickoff: '2026-10-30', path: '.dsh-company/deliverables/pricing-alpha/final.md', summary: 'Alpha 定价结论',
}

function props(over: Record<string, unknown> = {}) {
  return {
    sources: {
      listSessions: () => ({ ok: true as const, value: [current, recent] }),
      listDeliverables: async () => ({ ok: true as const, value: [deliverable] }),
      readPreview: async () => ({ ok: true as const }),
    },
    currentSessionId: 'session-current',
    targetRole: 'ceo',
    onPick: vi.fn(),
    onCancel: vi.fn(),
    ...over,
  } as never
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  await flush()
  return host
}

function option(root: HTMLElement, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(node => node.textContent?.includes(text))
  if (found === undefined) throw new Error(`找不到候选项：${text}`)
  return found
}

// 负例留证 2026-11-24：把 `listSessions` 的 `ok:false` 分支折回空候选（`sessionsProblem: null`）
// 后 `vitest run tests/client/cultivation/cultivation-context-picker.spec.ts` 1 failed（面板说「没有可用的参考背景」而不是原因）；还原后 8/8 绿。BUG-366
describe('背景选择面板（R5-27）', () => {
  it('会话源 ok:false 时显示具体原因而不是「没有候选」（BUG-366）', async () => {
    const host = await mount(createElement(CultivationContextPicker, props({
      sources: {
        listSessions: () => ({ ok: false as const, problem: '还不知道这个会话属于哪个工作区' }),
        listDeliverables: async () => ({ ok: true as const, value: [] }),
        readPreview: async () => ({ ok: true as const }),
      },
    })))
    expect(host.textContent).toContain('还不知道这个会话属于哪个工作区')
    expect(host.textContent).not.toContain('没有可用的参考背景')
  })

  it('渲染三组候选与隐私说明（不是空面板）', async () => {
    const host = await mount(createElement(CultivationContextPicker, props()))
    expect(host.textContent).toContain('选择参考背景')
    expect(host.textContent).toContain('本次会话')
    expect(host.textContent).toContain('最近会话')
    expect(host.textContent).toContain('最近成品')
    expect(host.textContent).toContain('背景会写进公司盘的培养记录')
  })

  it('点选候选项把 pick 回传给调用方', async () => {
    const onPick = vi.fn()
    const host = await mount(createElement(CultivationContextPicker, props({ onPick })))
    await act(async () => { option(host, 'Alpha 定价复盘').click() })
    expect(onPick).toHaveBeenCalledWith({ kind: 'session', row: recent })
  })

  it('搜索过滤会话与成品；清空后恢复', async () => {
    const host = await mount(createElement(CultivationContextPicker, props()))
    const input = host.querySelector('input')
    expect(input).not.toBeNull()
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(input, 'alpha')
      input?.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    await flush()
    expect(host.textContent).toContain('Alpha 定价复盘')
    expect(host.textContent).toContain('pricing-alpha')
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(input, 'zzz-no-match')
      input?.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    await flush()
    expect(host.textContent).toContain('没有匹配的会话或成品')
    expect(host.textContent).not.toContain('还没有可引用的会话或成品')
  })

  it('成品目录不可达时显示 problem，不静默空面板', async () => {
    const host = await mount(createElement(CultivationContextPicker, props({
      sources: {
        listSessions: () => ({ ok: true as const, value: [current, recent] }),
        listDeliverables: async () => ({ ok: false as const, problem: '成品索引不可读' }),
        readPreview: async () => ({ ok: true as const }),
      },
    })))
    expect(host.textContent).toContain('成品索引不可读')
  })

  it('会话或成品候选被上限截断时明确显示截断数量（不静默少条目）', async () => {
    const host = await mount(createElement(CultivationContextPicker, props({
      sources: {
        listSessions: () => ({ ok: true as const, value: [current, recent], capped: 3 }),
        listDeliverables: async () => ({ ok: true as const, value: [deliverable], skipped: 2, capped: 5 }),
        readPreview: async () => ({ ok: true as const }),
      },
    })))
    expect(host.textContent).toContain('另有 3 条未显示')
    expect(host.textContent).toContain('另有 5 条未显示')
    expect(host.textContent).toContain('2 条坏形状成品索引条目已跳过')
  })

  it('Escape 取消（不选中任何项）', async () => {
    const onCancel = vi.fn()
    const host = await mount(createElement(CultivationContextPicker, props({ onCancel })))
    await act(async () => {
      host.querySelector('[role="group"]')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('成品目录有 skipped 时展示提示条，切回无 skipped 源后清除', async () => {
    const withSkipped = props({
      sources: {
        listSessions: () => ({ ok: true as const, value: [current] }),
        listDeliverables: async () => ({ ok: true as const, value: [deliverable], skipped: 3 }),
        readPreview: async () => ({ ok: true as const }),
      },
    })
    const host = await mount(createElement(CultivationContextPicker, withSkipped))
    expect(host.textContent).toContain('3')
    await act(async () => {
      mounted?.render(createElement(CultivationContextPicker, props({ currentSessionId: 'session-2' })))
    })
    await flush()
    expect(host.textContent).not.toContain('3 条坏形状')
  })

  it('BUG-396：搜索框按 ArrowUp 不劫持焦点，ArrowDown 进首项且首项 ArrowUp 可退回搜索框', async () => {
    const host = await mount(createElement(CultivationContextPicker, props()))
    const input = host.querySelector('input') as HTMLInputElement
    const group = host.querySelector('[role="group"]') as HTMLElement
    input.focus()
    expect(document.activeElement).toBe(input)

    await act(async () => {
      input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    expect(document.activeElement).toBe(input)

    await act(async () => {
      group.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    const options = [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')]
    expect(options.length).toBeGreaterThan(0)
    expect(document.activeElement).toBe(options[0])

    await act(async () => {
      options[0]?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    expect(document.activeElement).toBe(input)
  })

  it('BUG-400：listDeliverables reject 时退出 loading 并显示可读错误', async () => {
    const host = await mount(createElement(CultivationContextPicker, props({
      sources: {
        listSessions: () => ({ ok: true as const, value: [current] }),
        listDeliverables: async () => { throw new Error('disk offline') },
        readPreview: async () => ({ ok: true as const }),
      },
    })))
    expect(host.textContent).not.toContain('正在读取这段背景')
    expect(host.textContent).toContain('disk offline')
  })

  // 负例留证 2026-12-23：BUG-1101 —— 切盘至 { ok: false } 失败工作区未清空 deliverables，残留旧盘选项。
  it('BUG-1101：切至返回 { ok: false } 的工作区后立即清空上一工作区成品选项', async () => {
    const host = await mount(createElement(CultivationContextPicker, props({
      currentSessionId: 'ws-a',
      sources: {
        listSessions: () => ({ ok: true as const, value: [current] }),
        listDeliverables: async () => ({ ok: true as const, value: [deliverable] }),
        readPreview: async () => ({ ok: true as const }),
      },
    })))
    expect(host.textContent).toContain(deliverable.slug)
    await act(async () => {
      mounted?.render(createElement(CultivationContextPicker, props({
        currentSessionId: 'ws-b',
        sources: {
          listSessions: () => ({ ok: true as const, value: [current] }),
          listDeliverables: async () => ({ ok: false as const, problem: 'ws-b unreadable' }),
          readPreview: async () => ({ ok: true as const }),
        },
      })))
    })
    await flush()
    expect(host.textContent).toContain('ws-b unreadable')
    expect(host.textContent).not.toContain(deliverable.slug)
  })

  it('Wave 3 UI-27: ignores Escape and ArrowDown while IME composition is active', async () => {
    const onCancel = vi.fn()
    const host = await mount(createElement(CultivationContextPicker, props({ onCancel })))
    const input = host.querySelector('input')!
    input.focus()
    await act(async () => {
      input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }))
      input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', isComposing: true, bubbles: true }))
    })
    expect(onCancel).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(input)
  })
})
