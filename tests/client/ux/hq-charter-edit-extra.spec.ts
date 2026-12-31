// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HqCharterAndPolicyCards, HqSourcePreviewDrawer } from '../../../packages/company-pack/src/client/ux/hq-governance-sections.tsx'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { makeT } from './company-hq-harness.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const t = makeT(zh)

afterEach(() => { document.body.innerHTML = '' })

function props(overrides: Record<string, unknown> = {}) {
  return {
    t,
    scopeKey: 'scope-a',
    charterLoaded: true,
    activeCharter: { company: 'Acme', productName: 'Widget', productType: 'business-software', timeZone: 'UTC', isSample: false },
    activeCharterTruncated: false,
    activePolicyLines: [
      { label: 'Cap', detail: '2 units.' },
      { label: 'Complex', detail: 'First line' },
      { label: 'Legal', detail: 'requires co-sign by cfo and ceo' },
    ],
    activePolicyFileTruncated: false,
    activePolicyItemsTruncated: false,
    complexPolicyLabels: ['Complex'],
    policyRawLines: { Cap: '- **Cap**: 2 units.', Complex: '- **Complex**: First line' },
    onTriggerStarter: vi.fn(),
    ...overrides,
  } as Parameters<typeof HqCharterAndPolicyCards>[0]
}

describe('HQ charter inline-edit edge paths', () => {
  it('covers empty validation, product/timezone edits, policy escape/enter and scope reset', async () => {
    const onSaveCompanyIdentity = vi.fn(async () => ({ ok: true as const }))
    const onSavePolicyLine = vi.fn(async () => ({ ok: true as const }))
    const onToggleEditCompany = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(HqCharterAndPolicyCards, props({
        editingCompany: true,
        onSaveCompanyIdentity,
        onSavePolicyLine,
        onToggleEditCompany,
      })))
    })
    const company = host.querySelector('[data-hq-charter-edit-company]') as HTMLInputElement
    const saveCompany = host.querySelector('[data-hq-charter-edit-save]') as HTMLButtonElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(company, ' ')
      company.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { saveCompany.click(); await Promise.resolve() })
    expect(onSaveCompanyIdentity).not.toHaveBeenCalled()
    expect(host.querySelector('[data-hq-charter-edit-error]')?.textContent).toBeTruthy()

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(company, 'Nova')
      company.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { (host.querySelector('[data-hq-charter-edit-product-type]') as HTMLButtonElement).click() })
    const productItem = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].at(-1)
    expect(productItem).toBeDefined()
    await act(async () => { productItem!.click() })
    const zone = host.querySelector('[data-hq-charter-edit-timezone]') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(zone, 'Asia/Tokyo')
      zone.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { saveCompany.click(); await Promise.resolve() })
    expect(onSaveCompanyIdentity).toHaveBeenCalledWith(expect.objectContaining({ company: 'Nova', timeZone: 'Asia/Tokyo' }))
    expect(onToggleEditCompany).toHaveBeenCalledWith(false)

    const editPolicy = host.querySelector('[data-hq-policy-edit="0"]') as HTMLButtonElement
    await act(async () => { editPolicy.click() })
    const policyInput = host.querySelector('[data-hq-policy-edit-input="0"]') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(policyInput, ' ')
      policyInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { (host.querySelector('[data-hq-policy-edit-save="0"]') as HTMLButtonElement).click() })
    expect(host.querySelector('[data-hq-policy-edit-error]')).not.toBeNull()
    await act(async () => {
      policyInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(host.querySelector('[data-hq-policy-edit-input="0"]')).toBeNull()

    await act(async () => { editPolicy.click() })
    const secondInput = host.querySelector('[data-hq-policy-edit-input="0"]') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(secondInput, '4 units.')
      secondInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      secondInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await Promise.resolve()
    })
    expect(onSavePolicyLine).toHaveBeenCalledWith({ label: 'Cap', expectedRawLine: '- **Cap**: 2 units.', nextDetail: '4 units.' })

    await act(async () => {
      root.render(createElement(HqCharterAndPolicyCards, props({
        scopeKey: 'scope-b',
        editingCompany: true,
        onSaveCompanyIdentity,
        onSavePolicyLine,
      })))
    })
    expect(host.querySelector('[data-hq-charter-edit-company]')).not.toBeNull()
    await act(async () => { root.unmount() })
  })

  it('closes the source preview drawer only on backdrop press and supports the empty state', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const onClose = vi.fn()
    await act(async () => {
      root.render(createElement(HqSourcePreviewDrawer, {
        t, kind: 'company', text: null, sessionId: undefined, onClose,
      }))
    })
    expect(host.querySelector('[data-hq-source-drawer="company"]')).not.toBeNull()
    await act(async () => { (host.querySelector('[data-hq-source-drawer="company"] aside') as HTMLElement).click() })
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => { (host.querySelector('[data-hq-source-drawer]') as HTMLElement).click() })
    expect(onClose).toHaveBeenCalledTimes(1)
    await act(async () => { root.unmount() })
  })
})
