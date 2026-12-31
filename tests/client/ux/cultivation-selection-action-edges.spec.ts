// @vitest-environment happy-dom
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  CompanyQuoteSelectionAction,
  CultivationSelectionAction,
} from '../../../packages/company-pack/src/client/ux/cultivation-selection-action.tsx'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { makeT } from './company-hq-harness.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const t = makeT(zh)
const sid = 's-selection' as SessionId
const state = {
  byId: { [sid]: { id: sid, removed: false, subagent: null, projectionValues: { agentPreset: 'cmo' } } },
  projectionsBySession: { [sid]: { values: { agentPreset: 'cmo' } } },
}
const useSessions = (sel: (value: typeof state) => unknown) => sel(state)
const useSession = (sel: (value: { removed: boolean; subagent: null }) => unknown) => sel({ removed: false, subagent: null })

afterEach(() => { document.body.innerHTML = '' })

describe('selection action optional branches', () => {
  it('renders nothing without an open-coaching sink and handles empty/refused quotes', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const base = {
      sessionId: sid, readText: () => 'hello', clearSelection: vi.fn(), dismiss: vi.fn(),
      useSessions, useSession, t,
      inputActions: { insertQuote: vi.fn(() => false) },
    }
    await act(async () => {
      root.render(createElement(CultivationSelectionAction, {
        ...base, openInlineCoaching: undefined,
      } as ComponentProps<typeof CultivationSelectionAction>))
    })
    expect(host.innerHTML).toBe('')
    await act(async () => {
      root.render(createElement(CultivationSelectionAction, {
        ...base, openInlineCoaching: vi.fn(),
      } as ComponentProps<typeof CultivationSelectionAction>))
    })
    const cultivate = host.querySelector('[data-cultivate-selection]') as HTMLButtonElement
    expect(cultivate).not.toBeNull()
    await act(async () => { cultivate.dispatchEvent(new Event('pointerdown', { bubbles: true })) })

    await act(async () => {
      root.render(createElement(CompanyQuoteSelectionAction, base as ComponentProps<typeof CompanyQuoteSelectionAction>))
    })
    const quote = host.querySelector('[data-quote-selection]') as HTMLButtonElement
    expect(quote).not.toBeNull()
    await act(async () => { quote.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    await act(async () => { quote.click() })
    expect(base.inputActions.insertQuote).toHaveBeenCalledWith('hello')
    expect(base.dismiss).not.toHaveBeenCalled()
    base.inputActions.insertQuote = vi.fn(() => true)
    await act(async () => {
      root.render(createElement(CompanyQuoteSelectionAction, base as ComponentProps<typeof CompanyQuoteSelectionAction>))
    })
    await act(async () => { (host.querySelector('[data-quote-selection]') as HTMLButtonElement).click() })
    expect(base.clearSelection).toHaveBeenCalled()

    const dismiss = vi.fn()
    await act(async () => {
      root.render(createElement(CompanyQuoteSelectionAction, {
        ...base, dismiss, readText: () => null,
      } as ComponentProps<typeof CompanyQuoteSelectionAction>))
    })
    await act(async () => { (host.querySelector('[data-quote-selection]') as HTMLButtonElement).click() })
    expect(dismiss).toHaveBeenCalled()
    await act(async () => { root.unmount() })
  })

  it('dismisses when both quote and cultivation are unavailable', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const dismiss = vi.fn()
    await act(async () => {
      root.render(createElement(CompanyQuoteSelectionAction, {
        sessionId: sid, readText: () => null, clearSelection: vi.fn(), dismiss,
        useSessions: (sel: (value: { byId: Record<string, never>; projectionsBySession: Record<string, never> }) => unknown) =>
          sel({ byId: {}, projectionsBySession: {} }),
        useSession: (sel: (value: { removed: boolean; subagent: null }) => unknown) => sel({ removed: true, subagent: null }),
        inputActions: { insertQuote: vi.fn(() => true) }, openInlineCoaching: undefined, t,
      } as ComponentProps<typeof CompanyQuoteSelectionAction>))
    })
    expect(dismiss).toHaveBeenCalled()
    expect(host.innerHTML).toBe('')
    await act(async () => { root.unmount() })
  })
})
