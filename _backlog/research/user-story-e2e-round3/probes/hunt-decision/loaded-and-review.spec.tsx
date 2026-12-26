// @vitest-environment happy-dom
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StrategyPanel } from '../../../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { createStartupStore } from '../../../../../packages/company-pack/src/client/contract/startup-store.ts'
import { BoardDecisionCard, type BoardDecisionPendingInteraction } from '../../../../../packages/company-pack/src/client/ux/board-decision-card.tsx'
import { zh, type CompanyT } from '../../../../../packages/company-pack/src/client/locales.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => { document.body.innerHTML = '' })
const tZh = ((key: string, params?: Record<string, string | number>) => {
  const raw = (zh as Record<string, string>)[key] ?? key
  return params === undefined ? raw : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
}) as CompanyT

describe('hunt: StrategyPanel does not honor loaded=false', () => {
  it('unloaded store renders fake auto values and "no options"', () => {
    const store = createStartupStore() // loaded:false, EMPTY settings/options
    const html = renderToStaticMarkup(createElement(StrategyPanel, {
      sessionId: 's1', store, load: async () => {}, save: async () => ({ ok: true }), reset: async () => ({ ok: true }),
      floatTab: () => {}, unfloatTab: () => {}, useTabInfo: () => ({ tab: { id: 't', contentId: 't' } }), t: tZh,
    } as never))
    console.log('loaded=false html has noOptions copy:', html.includes(zh['strategy.noOptions']))
    console.log('loaded=false html has 自动 value:', html.includes('自动'))
    expect(html).not.toContain(zh['strategy.noOptions'])
  })
})

describe('hunt: read-only review hides the recorded skip', () => {
  it('a skipped recorded question shows no skipped indicator in the expanded review', async () => {
    const pending: BoardDecisionPendingInteraction = {
      kind: 'question',
      key: 'question:s-review-skip:call-1',
      questions: [{ id: 'q1', question: 'Pick a path', options: [{ label: 'A' }, { label: 'B' }] }],
      review: [{ id: 'q1', selected: [] }],
      answer: vi.fn(async () => {}),
    }
    const host = document.createElement('div'); document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(BoardDecisionCard, { sessionId: 's-review-skip', pendingInteraction: pending, matched: pending, t: tZh } as ComponentProps<typeof BoardDecisionCard>))
    })
    console.log('review has skip indicator:', host.textContent?.includes(zh['boardDecision.skipped']))
    expect(host.textContent).toContain(zh['boardDecision.skipped'])
    act(() => root.unmount())
  })
})
