// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { CultivationBoard } from '../../../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import { cultivationCopyFor, type CultivationActions } from '../../../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import type { CultivationRecord } from '../../../../../packages/company-pack/src/lib/cultivation/cultivation.ts'

const CULTIVATION_COPY = cultivationCopyFor('zh')
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mounted: Array<{ root: Root; container: HTMLElement }> = []
afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => { root.unmount() })
    container.remove()
  }
})

function button(container: HTMLElement, label: string): HTMLButtonElement | null {
  return [...container.querySelectorAll('button')].find(n => (n.textContent ?? '').trim() === label) ?? null
}

async function click(target: HTMLElement): Promise<void> {
  await act(async () => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
}

async function type(input: HTMLInputElement | HTMLTextAreaElement, text: string): Promise<void> {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('HUNT D: just-submitted suggestion gets no "刚记下" highlight (only inbox renders highlightId)', () => {
  it('submit a suggestion for CFO: highlightId is set but record only appears in mine (no badge)', async () => {
    const lines: string[] = []
    const actions: CultivationActions = {
      run: async (line) => {
        lines.push(line)
        return { ok: true, text: '已提交培养记录 20261227-000001-abcd（建议 → CFO · 首席财务官，待其本人在 CFO · 首席财务官 会话里处理）。培养页可查收件箱。' }
      },
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const baseProps = {
      viewerRole: 'ceo', viewerLabel: 'CEO', journalRows: [], records: [], feedback: null, feedbackReachable: true,
      actions,
    }
    act(() => { root.render(createElement(CultivationBoard, baseProps)) })
    mounted.push({ root, container })

    await click(button(container, CULTIVATION_COPY.composeOpen)!)
    const areas = [...container.querySelectorAll('textarea')]
    await type(areas[0]!, 'Q4 预算评审没列关键假设')
    const input = container.querySelector('input') as HTMLInputElement
    await type(input, '结论前列关键假设')
    // choose CFO → suggestion
    const cfo = button(container, 'CFO')
    expect(cfo, 'CFO pill').not.toBeNull()
    await click(cfo!)
    await click(button(container, CULTIVATION_COPY.submit)!)
    expect(lines[0]).toMatch(/^\/cultivation suggest cfo --work=/)

    const rec: CultivationRecord = {
      id: '20261227-000001-abcd', kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo', proposerKind: 'human',
      source: '（会话内提交）', expectation: '结论前列关键假设', title: '', body: '', status: 'open',
    }
    act(() => {
      root.render(createElement(CultivationBoard, { ...baseProps, records: [rec] }))
    })
    console.log('after submit text has justSaved?', container.textContent?.includes(CULTIVATION_COPY.justSaved))
    console.log('after submit text:', container.textContent?.slice(0, 800))
    expect(container.textContent).toContain('给 CFO 的建议')
    expect(container.textContent).not.toContain(CULTIVATION_COPY.justSaved)
  })
})
