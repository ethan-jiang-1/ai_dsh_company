// @vitest-environment happy-dom
/** 团队工具卡交互：静默轻行的点击展开/inspect 与聚焦卡的键盘展开收起（原 company-tabs-body 的活行为用例）。 */
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { TeamToolCard } from '../../../packages/company-pack/src/client/ui/TeamToolCard.tsx'

describe('团队工具卡交互（静默轻行与聚焦卡）', () => {
  it('交互：静默轻行与聚焦卡支持点击/键盘展开、inspect 与报错/中止态', async () => {
    const { act } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { vi } = await import('vitest')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const inspect = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    let root = createRoot(host)
    try {
      const errorBlock = {
        kind: 'tool-result', seq: 1, time: 0, callId: 'c1',
        call: { name: 'wait_agent', argsRaw: '{}' },
        callTime: 0, content: [{ type: 'text', text: 'timed out' }], isError: true, subCalls: [],
      }
      await act(async () => {
        root.render(createElement(TeamToolCard, { toolName: 'wait_agent', block: errorBlock, inspect } as Parameters<typeof TeamToolCard>[0]))
      })
      const quietToggle = host.querySelector('[role="button"], button') as HTMLElement | null
      await act(async () => { quietToggle?.click() })
      expect(host.textContent).toContain('timed out')
      const inspectQuiet = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('查看'))
      await act(async () => { inspectQuiet?.click() })
      expect(inspect).toHaveBeenCalledOnce()

      const stoppedBlock = {
        kind: 'tool-result', seq: 2, time: 0, callId: 'c2',
        call: { name: 'spawn_teammate', argsRaw: JSON.stringify({ name: 'vp-eng', description: '这是一段超过六十个字符的详细委派任务描述，确保默认处于可展开状态并验证键盘回车与空格键均可切换详情展开收起。' }) },
        callTime: 0, content: [{ type: 'text', text: 'spawned ok' }], isError: false, subCalls: [],
      }
      act(() => { root.unmount() })
      root = createRoot(host)
      await act(async () => {
        root.render(createElement(TeamToolCard, { toolName: 'spawn_teammate', block: stoppedBlock, inspect } as Parameters<typeof TeamToolCard>[0]))
      })
      const trigger = host.querySelector('[role="button"][aria-expanded]') as HTMLDivElement
      await act(async () => { trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      expect(host.textContent).toContain('spawned ok')
      const inspectFocus = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('查看'))
      await act(async () => { inspectFocus?.click() })
      expect(inspect).toHaveBeenCalledTimes(2)
      await act(async () => { trigger.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })) })
      expect(host.textContent).not.toContain('spawned ok')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })
})
