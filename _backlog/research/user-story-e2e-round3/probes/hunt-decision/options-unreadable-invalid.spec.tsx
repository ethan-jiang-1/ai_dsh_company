// @vitest-environment happy-dom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { StrategyPanel } from '../../../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { createStartupStore } from '../../../../../packages/company-pack/src/client/contract/startup-store.ts'
import { zh, type CompanyT } from '../../../../../packages/company-pack/src/client/locales.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../../../packages/company-pack/src/lib/startup/startup-settings.ts'

const tZh = ((key: string, params?: Record<string, string | number>) => {
  const raw = (zh as Record<string, string>)[key] ?? key
  return params === undefined ? raw : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
}) as CompanyT

describe('hunt: unreadable options file falsely marks chosen strategy values invalid', () => {
  it('optionsProblem=unreadable must not claim the stored productType is no longer in company content', () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, productType: 'SaaS' },
      options: EMPTY_STARTUP_OPTIONS,
      optionsProblem: 'unreadable',
    })
    const html = renderToStaticMarkup(createElement(StrategyPanel, {
      sessionId: 's1',
      store,
      load: async () => {},
      save: async () => ({ ok: true }),
      reset: async () => ({ ok: true }),
      floatTab: () => {},
      unfloatTab: () => {},
      useTabInfo: () => ({ tab: { id: 't', contentId: 't' } }),
      t: tZh,
    } as never))
    console.log('has unreadable banner:', html.includes(zh['strategy.optionsUnreadable']))
    console.log('has false invalid copy:', html.includes(zh['strategy.invalid']))
    expect(html).toContain(zh['strategy.optionsUnreadable'])
    expect(html).not.toContain(zh['strategy.invalid'])
  })
})
