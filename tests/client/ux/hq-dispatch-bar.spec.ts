// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { HqDispatchBar } from '../../../packages/company-pack/src/client/ux/hq-overview-sections.tsx'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { roleText } from '../../../packages/company-pack/src/client/roles.ts'
import type { RoleId } from '../../../packages/company-pack/src/lib/shared/role-copy.ts'
import { makeT } from './company-hq-harness.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const t = makeT(zh)

async function mount(onDispatch: (role: RoleId, prompt: string) => 'started' | 'draft-blocked' | undefined) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(createElement(HqDispatchBar, { t, defaultRole: 'cfo', onDispatch }))
  })
  return { host, root }
}

afterEach(() => { document.body.innerHTML = '' })

describe('HqDispatchBar edge interactions', () => {
  it('covers empty submit, chips, Enter submit and the role Menu without dropping drafts on blocked sends', async () => {
    const seen: Array<[RoleId, string]> = []
    let outcome: 'started' | 'draft-blocked' | undefined = 'draft-blocked'
    const { host, root } = await mount((role, prompt) => { seen.push([role, prompt]); return outcome })
    const input = host.querySelector('[data-hq-dispatch-input]') as HTMLInputElement
    const submit = host.querySelector('[data-hq-dispatch-submit]') as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(seen).toHaveLength(0)

    for (const chip of ['deadline', 'signoff', 'mrd']) {
      await act(async () => { (host.querySelector(`[data-hq-dispatch-chip="${chip}"]`) as HTMLButtonElement).click() })
      expect(input.value).not.toBe('')
      await act(async () => { submit.click(); await Promise.resolve() })
      expect(seen.at(-1)?.[0]).toBe('ceo')
      // draft-blocked must keep the draft for retry; then 'started' clears it.
      outcome = 'started'
      await act(async () => { submit.click(); await Promise.resolve() })
      expect(input.value).toBe('')
      outcome = 'draft-blocked'
    }

    await act(async () => { (host.querySelector('[data-hq-dispatch-role]') as HTMLButtonElement).click() })
    const cfoItem = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find(el => (el.textContent ?? '').includes(roleText('cfo', 'label', t)))
    expect(cfoItem).toBeDefined()
    await act(async () => { cfoItem!.click() })

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '  next step  ')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await Promise.resolve()
    })
    expect(seen.at(-1)).toEqual(['cfo', 'next step'])
    await act(async () => { root.unmount() })
  })
})
