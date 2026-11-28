// @vitest-environment happy-dom
// 负例留证 2026-11-27：去掉 useWorkspaceText 按 sessionId 切换立即重置 state 为 loading 的逻辑 ⇒ 切会话未完前仍显示上一盘文本（BUG-394）；还原后绿。BUG-394
/**
 * `useWorkspaceText` 的加载状态机（R4-05，2026-10-28 第四轮六维审计）。
 *
 * 为什么补：台账/成品/身份条三个用户可见面都靠这台状态机；此前 0 用例。
 * 一个“永远 loading”、null 被吞成空白、卸载后仍 setState 的回归，954 例全绿。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useWorkspaceText, type WorkspaceTextLoader } from '../../../packages/company-pack/src/client/data/workspace-text.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

function Probe({
  load,
  refreshMs,
  invalidationKey,
  sessionId = 'session-lead',
}: {
  readonly load: WorkspaceTextLoader
  readonly refreshMs?: number
  readonly invalidationKey?: string | number
  readonly sessionId?: string
}) {
  const { state, reload } = useWorkspaceText(load, sessionId as never, {
    ...(refreshMs === undefined ? {} : { refreshMs }),
    ...(invalidationKey === undefined ? {} : { invalidationKey }),
  })
  return createElement('div', null,
    createElement('span', { 'data-status': state.status }, state.status),
    createElement('span', { 'data-text': '' }, state.status === 'ready' ? state.text : ''),
    createElement('span', { 'data-truncated': '' }, state.status === 'ready' ? String(state.truncated) : ''),
    createElement('button', { onClick: reload }, 'reload'),
  )
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  return host
}

const status = (host: HTMLElement): string | null => host.querySelector('[data-status]')?.textContent ?? null

describe('useWorkspaceText：loading → ready / null → unreadable / 卸载中止', () => {
  it('读取成功进入 ready，正文可见', async () => {
    const load = vi.fn(async () => ({ ok: true as const, eof: true, text: '台账正文' }))
    const host = await mount(createElement(Probe, { load }))
    expect(status(host)).toBe('ready')
    expect(host.textContent).toContain('台账正文')
  })

  it('读完但文件更长（eof=false）⇒ ready + truncated，面板能说「只读了前 N 行」', async () => {
    const load = vi.fn(async () => ({ ok: true as const, eof: false, text: '前半段' }))
    const host = await mount(createElement(Probe, { load }))
    expect(status(host)).toBe('ready')
    expect(host.textContent).toContain('前半段')
    expect(host.querySelector('[data-truncated]')?.textContent).toBe('true')
  })

  it('读取失败（null）进入 unreadable，不静默成空白', async () => {
    const load = vi.fn(async () => ({ ok: false as const, reason: 'unreadable' }))
    const host = await mount(createElement(Probe, { load }))
    expect(status(host)).toBe('unreadable')
    expect(host.querySelector('[data-text]')?.textContent).toBe('')
  })

  it('卸载会 abort 读取信号，晚到结果不再 setState', async () => {
    let signal: AbortSignal | undefined
    const load = vi.fn((_sessionId: never, nextSignal: AbortSignal) => {
      signal = nextSignal
      return new Promise<never>(() => { /* never resolves */ })
    }) as unknown as WorkspaceTextLoader
    await mount(createElement(Probe, { load }))
    expect(signal?.aborted).toBe(false)
    await act(async () => { mounted?.unmount() })
    mounted = null
    expect(signal?.aborted).toBe(true)
  })

  it('reload 触发重读，展示最新正文', async () => {
    let value = '第一版'
    const load = vi.fn(async () => ({ ok: true as const, eof: true, text: value }))
    const host = await mount(createElement(Probe, { load }))
    expect(host.textContent).toContain('第一版')
    value = '第二版'
    const button = [...host.querySelectorAll('button')].find(node => node.textContent === 'reload')
    await act(async () => { button?.click() })
    expect(load).toHaveBeenCalledTimes(2)
    expect(host.textContent).toContain('第二版')
  })

  it('切换 sessionId 时在新会话异步加载完成前立刻回到 loading 并清空前盘正文（BUG-394）', async () => {
    let resolveB!: (v: { readonly ok: true; readonly eof: true; readonly text: string }) => void
    const load: WorkspaceTextLoader = (sessionId) => (
      sessionId === ('sA' as never)
        ? Promise.resolve({ ok: true as const, eof: true, text: 'WORKSPACE_A_TEXT' })
        : new Promise(resolve => { resolveB = resolve })
    )
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    await act(async () => { mounted?.render(createElement(Probe, { load, sessionId: 'sA' })) })
    expect(status(host)).toBe('ready')
    expect(host.textContent).toContain('WORKSPACE_A_TEXT')

    await act(async () => { mounted?.render(createElement(Probe, { load, sessionId: 'sB' })) })
    expect(status(host)).toBe('loading')
    expect(host.querySelector('[data-text]')?.textContent).toBe('')

    await act(async () => { resolveB({ ok: true, eof: true, text: 'WORKSPACE_B_TEXT' }) })
    expect(status(host)).toBe('ready')
    expect(host.textContent).toContain('WORKSPACE_B_TEXT')
  })

  it('invalidationKey 变化时立即重读，且隐藏页签跳过后台定时轮询、恢复可见后立即补读（W4）', async () => {
    vi.useFakeTimers()
    const origVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    let visibility: DocumentVisibilityState = 'hidden'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
    try {
      let version = 1
      const load = vi.fn(async () => ({ ok: true as const, eof: true, text: `V${String(version)}` }))
      const host = document.createElement('div')
      document.body.append(host)
      mounted = createRoot(host)
      await act(async () => { mounted?.render(createElement(Probe, { load, refreshMs: 10_000, invalidationKey: 0 })) })
      expect(load).toHaveBeenCalledTimes(1)

      // Hidden tab: periodic refresh must NOT fire blind background RPCs
      await act(async () => { vi.advanceTimersByTime(35_000) })
      expect(load).toHaveBeenCalledTimes(1)

      // Host projection revision changes → immediate reactive reload
      version = 2
      await act(async () => { mounted?.render(createElement(Probe, { load, refreshMs: 10_000, invalidationKey: 1 })) })
      expect(load).toHaveBeenCalledTimes(2)
      expect(host.textContent).toContain('V2')

      // Tab returns to visible → immediate catch-up reload
      version = 3
      visibility = 'visible'
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
      expect(load).toHaveBeenCalledTimes(3)
      expect(host.textContent).toContain('V3')
    } finally {
      if (origVisibility !== undefined) Object.defineProperty(document, 'visibilityState', origVisibility)
      else delete (document as unknown as { visibilityState?: unknown }).visibilityState
      vi.useRealTimers()
    }
  })
})
