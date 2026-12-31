// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  HqCompanyScopeMenu,
  HqDay0TieredStarters,
  HqQuickRolesCard,
} from '../../../packages/company-pack/src/client/ux/hq-overview-sections.tsx'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import type { HqRoleStatus } from '../../../packages/company-pack/src/client/ux/hq-selectors.ts'
import type { RoleId } from '../../../packages/company-pack/src/lib/shared/role-copy.ts'
import { makeT } from './company-hq-harness.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const t = makeT(zh)

afterEach(() => { document.body.innerHTML = '' })

describe('HQ overview extra components', () => {
  it('Quick Roles shows active-rule count, default badge, chat handoff and open-role actions', async () => {
    const onStartRoleSession = vi.fn()
    const onOpenRole = vi.fn()
    const onOpenAllRoles = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(HqQuickRolesCard, {
        t,
        roleStatusMap: new Map<RoleId, HqRoleStatus>([['ceo', 'running'], ['cfo', 'active']]),
        activeRulesByRole: new Map<RoleId, number>([['ceo', 2]]),
        defaultRoleId: 'ceo',
        scopeWorkspaceId: 'ws-1',
        onStartRoleSession,
        onOpenRole,
        onOpenAllRoles,
      }))
    })
    const ceo = host.querySelector('[data-hq-quick-role="ceo"]') as HTMLElement
    expect(ceo.textContent).toContain(t('hq.execActiveRules', { count: 2 }))
    await act(async () => { (ceo.querySelector('button') as HTMLButtonElement).click() })
    expect(onOpenRole).toHaveBeenCalledWith('ceo')
    await act(async () => { (ceo.querySelector('[data-hq-quick-chat]') as HTMLButtonElement).click() })
    expect(onStartRoleSession).toHaveBeenCalledWith('ceo', 'ws-1')
    await act(async () => { root.unmount() })
  })

  it('CompanyScopeMenu is static with one initialized workspace and becomes a selectable menu with two', async () => {
    const onSelect = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const options = [
      { cwd: '/ws/a', label: 'Alpha', initialized: true },
      { cwd: '/ws/b', label: 'Beta', initialized: true },
      { cwd: '/ws/c', label: 'Gamma', initialized: false },
    ]
    await act(async () => { root.render(createElement(HqCompanyScopeMenu, { t, options: [options[0]!], current: '/ws/a', onSelect })) })
    expect(host.querySelector('[data-hq-company-scope]')?.tagName).toBe('SPAN')
    await act(async () => { root.render(createElement(HqCompanyScopeMenu, { t, options, current: '/ws/a', onSelect })) })
    const trigger = host.querySelector('[data-hq-company-scope]') as HTMLButtonElement
    await act(async () => { trigger.click() })
    const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find(el => (el.textContent ?? '').includes('Beta'))
    expect(item).toBeDefined()
    await act(async () => { item!.click() })
    expect(onSelect).toHaveBeenCalledWith('/ws/b')
    await act(async () => { root.unmount() })
  })

  it('Day0 tiered starters launch both primary and more starters with their source', async () => {
    const onLaunch = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => { root.render(createElement(HqDay0TieredStarters, { t, isSample: true, onLaunch })) })
    const primary = host.querySelector('[data-hq-starter-motions] [data-hq-starter-launch]') as HTMLButtonElement
    await act(async () => { primary.click() })
    expect(onLaunch).toHaveBeenCalledWith(expect.any(String), expect.stringMatching(/day0|starter/))
    const more = host.querySelector('[data-hq-more-starters] [data-hq-starter-launch]') as HTMLButtonElement
    await act(async () => { more.click() })
    expect(onLaunch).toHaveBeenCalledTimes(2)
    await act(async () => { root.unmount() })
  })
})
