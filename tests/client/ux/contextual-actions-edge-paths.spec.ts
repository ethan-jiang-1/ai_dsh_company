// @vitest-environment happy-dom
/**
 * AssistantCultivateAction 的源会话元数据补测：
 * - 子代理只有 parentSessionId 时也能回退成 parentSessionId；
 * - subagentCatalog 的 mode=one-shot 与缺失 catalog 时的 'unknown' 都原样透传；
 * - 子代理无角色名册归属时静默不渲染。
 */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { AssistantCultivateAction } from '../../../packages/company-pack/src/client/ux/contextual-actions.tsx'
import { translateWithLocaleRuntime } from '../../support/company-slot-runtime.ts'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'
import { makeSessionSummary, makeSessionsHook } from '../../support/dsh-client-contract-fixtures.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mounted: Array<{ root: Root; container: HTMLDivElement }> = []

afterEach(() => {
  while (mounted.length > 0) {
    const item = mounted.pop()!
    act(() => { item.root.unmount() })
    item.container.remove()
  }
})

const t = translateWithLocaleRuntime(zh)

type AssistantProps = ComponentProps<typeof AssistantCultivateAction>

function mountAssistant(
  rows: Parameters<typeof makeSessionsHook>[0],
  sessionId: string,
  messageId: string,
) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const openCultivation = vi.fn()
  // 只提供组件消费的 props 子集：其余由真实 SlotRenderer 的标准 props 提供。
  const messageIdValue = messageId as NonNullable<AssistantProps['messageId']>
  const props: Partial<AssistantProps> = {
    sessionId: asSessionId(sessionId),
    messageId: messageIdValue,
    useSessions: makeSessionsHook(rows),
    t,
    openCultivation,
  }
  act(() => {
    root.render(createElement(AssistantCultivateAction, props as AssistantProps))
  })
  mounted.push({ root, container })
  return { container, openCultivation }
}

describe('AssistantCultivateAction 源会话元数据补测', () => {
  it('子代理仅带 parentSessionId 时回退为 parentSessionId，one-shot 目录模式原样透传', () => {
    const rows = [
      makeSessionSummary({
        id: 'lead-ps',
        projectionValues: {
          agentPreset: 'ceo',
          subagentCatalog: [{ id: asSessionId('child-ps'), createdAt: 1, mode: 'one-shot' }],
        },
      }),
      Object.assign(
        makeSessionSummary({ id: 'child-ps', origin: 'subagent', projectionValues: { agentPreset: 'vp-eng' } }),
        { parentSessionId: 'lead-ps' },
      ),
    ]
    const { container, openCultivation } = mountAssistant(rows, 'child-ps', 'msg-ps')
    const button = container.querySelector('button')
    expect(button).not.toBeNull()
    act(() => { button!.click() })
    expect(openCultivation).toHaveBeenCalledWith({
      sessionId: 'child-ps',
      roleId: 'vp-eng',
      parentSessionId: 'lead-ps',
      mode: 'one-shot',
      messageId: 'msg-ps',
    })
  })

  it('无 subagentCatalog 时 mode 为 unknown；无继承 preset 且目录名无法归一为角色时不渲染', () => {
    const noCatalog = [
      makeSessionSummary({ id: 'lead-nc', projectionValues: { agentPreset: 'ceo' } }),
      makeSessionSummary({ id: 'child-nc', origin: 'subagent', parentId: asSessionId('lead-nc'), projectionValues: { agentPreset: 'ceo' } }),
    ]
    const first = mountAssistant(noCatalog, 'child-nc', 'msg-nc')
    expect(first.container.querySelector('button')).not.toBeNull()
    act(() => { first.container.querySelector('button')!.click() })
    expect(first.openCultivation).toHaveBeenCalledWith({
      sessionId: 'child-nc',
      roleId: 'ceo',
      parentSessionId: 'lead-nc',
      mode: 'unknown',
      messageId: 'msg-nc',
    })

    const unknownCatalogName = [
      makeSessionSummary({
        id: 'lead-un',
        projectionValues: {
          agentPreset: 'ceo',
          subagentCatalog: [{
            id: asSessionId('child-un'),
            createdAt: 1,
            mode: 'continuable',
            label: 'Special Probe',
            name: 'special-probe',
          }],
        },
      }),
      makeSessionSummary({ id: 'child-un', origin: 'subagent', parentId: asSessionId('lead-un') }),
    ]
    const second = mountAssistant(unknownCatalogName, 'child-un', 'msg-un')
    expect(second.container.querySelector('button')).toBeNull()
    expect(second.openCultivation).not.toHaveBeenCalled()
  })
})
