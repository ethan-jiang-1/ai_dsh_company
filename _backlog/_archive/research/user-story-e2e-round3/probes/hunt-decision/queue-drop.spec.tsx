// @vitest-environment happy-dom
import { act, createElement, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { StrategyPanel } from '../../../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { createStartupStore, type StartupStore } from '../../../../../packages/company-pack/src/client/contract/startup-store.ts'
import { zh, type CompanyT } from '../../../../../packages/company-pack/src/client/locales.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../../../packages/company-pack/src/lib/startup/startup-settings.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

const tZh = ((key: string, params?: Record<string, string | number>) => {
  const raw = (zh as Record<string, string>)[key] ?? key
  return params === undefined ? raw : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
}) as CompanyT

describe('hunt: StrategyPanel pending queue only holds one action', () => {
  it('two selections queued while a wiki save is in flight: both are saved (or at least not silently lost)', async () => {
    const store: StartupStore = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: '/old/wiki' },
      options: { ...EMPTY_STARTUP_OPTIONS, productTypes: ['alpha', 'beta'], deliveryModes: ['gamma', 'delta'] },
    })
    const resolvers: Array<(v: { ok: boolean }) => void> = []
    const calls: string[] = []
    const save = (sid: string, field: string, value: string | null): Promise<{ ok: boolean }> => {
      calls.push(`${sid}:${field}:${String(value)}`)
      return new Promise<{ ok: boolean }>((resolve) => { resolvers.push(resolve) })
    }
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    await act(async () => {
      mounted?.render(createElement(StrategyPanel, {
        sessionId: 'session-1',
        store,
        load: async () => {},
        save,
        reset: async () => ({ ok: true }),
        floatTab: () => {},
        unfloatTab: () => {},
        useTabInfo: () => ({ tab: { id: 'tab1', contentId: 'dsh-company-pack/strategy' }, layout: 'dock' }),
        t: tZh,
      } as ComponentProps<typeof StrategyPanel>))
    })
    // 1) wiki blur starts the first save (pending)
    const input = host.querySelector('[data-field="wiki"] input') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/new/wiki')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    expect(calls.length).toBe(1)

    // 2) pick productType = alpha while save pending
    const pick = async (field: string, item: string): Promise<void> => {
      const select = host.querySelector(`[data-strategy-select="${field}"]`) as HTMLButtonElement
      await act(async () => { select.click() })
      const entry = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.trim() === item) as HTMLElement | undefined
      expect(entry).toBeDefined()
      await act(async () => { entry?.click() })
    }
    await pick('productType', 'alpha')
    // 3) pick deliveryMode = gamma while still pending
    await pick('deliveryMode', 'gamma')
    expect(calls.length).toBe(1)

    // 4) resolve first save
    await act(async () => { resolvers[0]?.({ ok: true }); await Promise.resolve(); await Promise.resolve() })
    await act(async () => { await Promise.resolve() })
    console.log('calls after first save resolves:', JSON.stringify(calls))
    expect(calls).toContain('session-1:productType:alpha')
    expect(calls).toContain('session-1:deliveryMode:gamma')
    await act(async () => { resolvers[1]?.({ ok: true }); await Promise.resolve() })
  })
})
