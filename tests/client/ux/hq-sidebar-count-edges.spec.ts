import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { CompanyCharterIcon, CompanyRolesIcon, HqSidebarCount } from '../../../packages/company-pack/src/client/ux/company-hq-slots.tsx'
import { makeT } from './company-hq-harness.ts'

const t = makeT(zh)

describe('HqSidebarCount and navigation icons edge states', () => {
  it('renders zero-count as nothing and caps large counts at 99+', () => {
    const zero = renderToStaticMarkup(createElement(HqSidebarCount, {
      t, useHqPendingCount: (sel: (value: number) => unknown) => sel(0),
    } as ComponentProps<typeof HqSidebarCount>))
    expect(zero).toBe('')
    const big = renderToStaticMarkup(createElement(HqSidebarCount, {
      t, useHqPendingCount: (sel: (value: number) => unknown) => sel(120),
    } as ComponentProps<typeof HqSidebarCount>))
    expect(big).toContain('99+')
    expect(big).toContain('data-hq-sidebar-count')
  })

  it('renders the roles and charter navigation icons', () => {
    for (const Icon of [CompanyRolesIcon, CompanyCharterIcon]) {
      const html = renderToStaticMarkup(createElement(Icon, { size: 18, active: true } as ComponentProps<typeof Icon>))
      expect(html).toContain('data-company-hq-icon="active"')
      const idle = renderToStaticMarkup(createElement(Icon, { size: 18, active: false } as ComponentProps<typeof Icon>))
      expect(idle).toContain('data-company-hq-icon="idle"')
    }
  })
})
