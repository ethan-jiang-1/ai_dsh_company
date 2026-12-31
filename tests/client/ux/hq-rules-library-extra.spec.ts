// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HqRulesLibraryCard } from '../../../packages/company-pack/src/client/ux/hq-governance-sections.tsx'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { makeT } from './company-hq-harness.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const t = makeT(zh)

afterEach(() => { document.body.innerHTML = '' })

describe('HqRulesLibraryCard edge interactions', () => {
  it('covers role filters, verify form keys, busy guards and revoke', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const setRulesFilterRole = vi.fn()
    const setRulesFeedback = vi.fn()
    const setRulesAction = vi.fn()
    const onRevokeRule = vi.fn(async () => {})
    const onVerifyRule = vi.fn(async () => {})
    const common = {
      t,
      primarySeat: 'ceo' as const,
      rulesFilterRole: 'all' as const,
      setRulesFilterRole,
      rulesFeedback: null,
      setRulesFeedback,
      openRuleProposalsCount: 0,
      filteredRules: [{ id: 'rule-1', targetRole: 'cfo', expectation: 'Always reconcile', methodSlug: 'always-reconcile' }],
      rulesLoading: false,
      rulesUnreadable: false,
      rulesBusy: false,
      isRulesBusyRef: () => false,
      revokingSlug: null,
      verifyingId: 'rule-1',
      verifyEvidence: 'check output',
      verifyingBusy: false,
      setRulesAction,
      onTriggerEnact: vi.fn(),
      onRevokeRule,
      onVerifyRule,
    }
    await act(async () => { root.render(createElement(HqRulesLibraryCard, common)) })
    await act(async () => { (host.querySelector('[data-hq-rules-filter="all"]') as HTMLElement).click() })
    await act(async () => { (host.querySelector('[data-hq-rules-filter="cfo"]') as HTMLElement).click() })
    expect(setRulesFilterRole).toHaveBeenCalledWith('cfo')
    const input = host.querySelector('[data-hq-rule-verify-input]') as HTMLInputElement
    await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    expect(onVerifyRule).toHaveBeenCalled()
    await act(async () => { (host.querySelector('[data-hq-rule-verify-cancel]') as HTMLButtonElement).click() })
    await act(async () => { (host.querySelector('[data-hq-rule-verify="rule-1"]') as HTMLButtonElement).click() })
    await act(async () => { (host.querySelector('[data-hq-rule-revoke]') as HTMLButtonElement).click() })
    expect(onRevokeRule).toHaveBeenCalledWith('cfo', 'always-reconcile')

    await act(async () => {
      root.render(createElement(HqRulesLibraryCard, { ...common, isRulesBusyRef: () => true }))
    })
    await act(async () => { (host.querySelector('[data-hq-rule-verify-cancel]') as HTMLButtonElement).click() })
    await act(async () => { (host.querySelector('[data-hq-rule-verify="rule-1"]') as HTMLButtonElement).click() })
    await act(async () => { root.unmount() })
  })
})
