// @vitest-environment happy-dom
/**
 * DSH-native whole-client lifecycle, HMR safety, and disabled-UI runtime contract.
 *
 * Proves (keyless, ~1s, zero browser):
 * 1. Real composed web bundle (`WEB_PROFILE_BUNDLES + dsh-company-pack`) actually disables
 *    the 5 closed upstream UI plugins (`ui-trajectory`, `ui-sidebar-terminal`,
 *    `ui-plugin-manager`, `ui-schedule`, `entry-customization`) at bundle/loader level
 *    (not merely YAML regex).
 * 2. Full HMR unload → zero residue across every company slot, tab, custom resource
 *    protocol, stylesheet, and heartbeat → clean reload with identical registration counts.
 * 3. Partial dependency reload (`sidebarRight` / `layout` / `sessions` fiber dispose &
 *    re-provide while `dsh-company-pack` stays mounted) cleanly disposes and re-registers
 *    `userText`, `company-motion://`, `company-role://`, `session-chrome`, `errorRelay`,
 *    and `trackReturnToMain` without leaking or throwing duplicate-registration errors.
 *
 * Does NOT prove: real Chromium CSS layout/contrast/overflow (covered by `ui-scene.entry.mjs --audit-layout`).
 */
import { Context } from '@deepseek-ai/cordis'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { describe, expect, it, vi } from 'vitest'
import { ok } from '@deepseek-ai/dsh-remote-mock'
import { bundleRoster, WEB_PROFILE_BUNDLES } from '@deepseek-ai/dsh-client-test-runtime/assembly/bundle-roster'
import { createClientTest } from '@deepseek-ai/dsh-client-test-runtime/assembly'
import * as companyClient from '../../packages/company-pack/src/client/index.ts'
import { COMPANY_NS } from '../../packages/company-pack/src/client/locales.ts'
import { HEARTBEAT_KEY } from '../../packages/company-pack/src/client/wiring/instance-guard.ts'
import { trackReturnToMain } from '../../packages/company-pack/src/client/wiring/sidebar-right-guard.ts'
import { DELEGATION_TOOL_KEYS } from '../../packages/company-pack/src/client/wiring/delegation-keys.ts'
import { TEAM_TOOL_KEYS } from '../../packages/company-pack/src/client/ui/TeamToolCard.tsx'
import { S1_CLIENT_SURFACE_IDS, S1_TOOL_KEYS } from '../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { COMPANY_HQ_PANEL_ID } from '../../packages/company-pack/src/client/ux/company-hq.tsx'
import { COMPANY_TURN_TAIL_ID } from '../../packages/company-pack/src/client/ux/company-turn-tail.tsx'
import { COMPANY_MOTION_PROTOCOL, COMPANY_ROLE_PROTOCOL, MOTION_TAB_ID, ROLE_TAB_ID } from '../../packages/company-pack/src/client/ux/company-resources.tsx'
import { COMPANY_REQ_RULE_ID, COMPANY_ROLE_RULE_ID } from '../../packages/company-pack/src/client/ux/company-user-text.tsx'
import { SESSION_CULTIVATE_MENU_ID, SESSION_HQ_MENU_ID, SESSION_PULSE_HOVER_ID } from '../../packages/company-pack/src/client/ux/session-chrome.tsx'

const FULL_COMPANY_ROSTER = bundleRoster(
  [...WEB_PROFILE_BUNDLES, 'dsh-company-pack'],
  undefined,
  { get: (name: string) => name === 'profileContext' ? { name: 'web' } : undefined },
)

const CLOSED_ROSTER = FULL_COMPANY_ROSTER.closure(['dsh-company-pack'])

const COEXIST_ROSTER = FULL_COMPANY_ROSTER.closure(['dsh-company-pack', '@deepseek-ai/dsh-client-ui-agent-preset', '@deepseek-ai/dsh-client-ui-settings-general'])

const DISABLED_UPSTREAM_UI_PACKAGES = [
  '@deepseek-ai/dsh-client-ui-trajectory',
  '@deepseek-ai/dsh-client-ui-sidebar-terminal',
  '@deepseek-ai/dsh-client-ui-plugin-manager',
  '@deepseek-ai/dsh-client-ui-schedule',
  '@deepseek-ai/dsh-client-ui-entry-customization',
] as const

interface StoredSlotEntry {
  readonly options: { readonly key?: string; readonly id?: string }
  readonly locale?: string | undefined
}

interface SlotsLike {
  entries(slot: string): ReadonlyArray<StoredSlotEntry>
}

interface TabsLike {
  entries(): ReadonlyArray<{ readonly id: string }>
}

const clientTest = createClientTest({
  roster: CLOSED_ROSTER,
  provide: { 'dsh-company-pack': companyClient },
})

const coexistClientTest = createClientTest({
  roster: COEXIST_ROSTER,
  provide: { 'dsh-company-pack': companyClient },
})

function companySlotCounts(slots: SlotsLike): Record<string, number> {
  const countByPrefix = (slot: string, prefix: string): number =>
    slots.entries(slot).filter(e => typeof e.options.key === 'string' && e.options.key.startsWith(prefix)).length
  const countByIds = (slot: string, ids: readonly string[]): number =>
    slots.entries(slot).filter(e => typeof e.options.id === 'string' && ids.includes(e.options.id)).length
  const countByKeys = (slot: string, keys: readonly string[]): number =>
    slots.entries(slot).filter(e => typeof e.options.key === 'string' && keys.includes(e.options.key)).length

  return {
    tabBody: countByPrefix('sidebar.right.pane.tab', 'dsh-company-pack/'),
    tabTitle: countByPrefix('sidebar.right.pane.tab.title', 'dsh-company-pack/'),
    guideEntry: countByPrefix('sidebar.right.tab.guide.entry', 'dsh-company-pack/'),
    userTextNode: countByKeys('conversation.user.text.node', [COMPANY_ROLE_RULE_ID, COMPANY_REQ_RULE_ID]),
    sessionHover: countByIds('sidebar.session.row.hover', [SESSION_PULSE_HOVER_ID]),
    sessionMenu: countByIds('sidebar.workspaces.session.menu.item', [SESSION_HQ_MENU_ID, SESSION_CULTIVATE_MENU_ID]),
    hqNav: countByIds('sidebar.panellist', [COMPANY_HQ_PANEL_ID]),
    hqMain: countByKeys('main', [COMPANY_HQ_PANEL_ID]),
    turnTail: countByIds('conversation.chat.turnTail', [COMPANY_TURN_TAIL_ID]),
    heroBrandMark: slots.entries('conversation.hero.brand.mark').filter(e => e.locale === COMPANY_NS).length,
    toastOverlay: countByIds('shell.overlay', [S1_CLIENT_SURFACE_IDS.toastOverlay]),
    headerAttention: countByIds('conversation.session.header.utilities', [S1_CLIENT_SURFACE_IDS.headerAttention]),
    // Upstream details-toolview also registers TEAM_TOOL_KEYS at priority 0 without locale:'company';
    // filter by COMPANY_NS so we measure exclusively company-pack's registrations.
    toolCards: slots.entries('tool.call.toolview').filter(
      e => e.locale === COMPANY_NS && typeof e.options.key === 'string'
        && ([...DELEGATION_TOOL_KEYS, ...TEAM_TOOL_KEYS, S1_TOOL_KEYS.signoff] as readonly string[]).includes(e.options.key),
    ).length,
    commandViews: countByKeys('conversation.chat.commandview', [...S1_TOOL_KEYS.commands]),
    heroPresetSeat: slots.entries('conversation.hero.agentPreset').filter(e => e.locale === COMPANY_NS).length,
    headerPresetLabel: slots.entries('conversation.session.header.actions').filter(e => e.locale === COMPANY_NS && e.options.id === 'agent-preset').length,
  }
}

describe('company client runtime surface, HMR unload/reload, and scoped dependency lifecycle', () => {
  it('resolved web+company bundle roster disables all 5 closed upstream UI plugins', () => {
    const activeNames = new Set(FULL_COMPANY_ROSTER.rows.map(row => row.name))
    for (const pkg of DISABLED_UPSTREAM_UI_PACKAGES) {
      expect(activeNames.has(pkg), `${pkg} must be disabled in composed web+company roster`).toBe(false)
    }
    expect(activeNames.has('dsh-company-pack')).toBe(true)
  })

  clientTest('full HMR unload leaves zero company slots, tabs, styles, heartbeats, or protocols and reloads cleanly', async ({ mock, start }) => {
    mock.load({ unary: { 'workspaceFiles/read': ok({ ok: true, value: { text: '' } }) } })
    const client = await start()

    const loaderNames = [...client.ctx.loader.entries()].map(e => e.options.name)
    for (const pkg of DISABLED_UPSTREAM_UI_PACKAGES) {
      expect(loaderNames, `disabled plugin ${pkg} must not load`).not.toContain(pkg)
    }

    const slots = client.ctx.get('slots') as SlotsLike
    const tabs = client.ctx.get('sidebarRightTabs') as TabsLike
    const beforeCounts = companySlotCounts(slots)
    const beforeTabs = tabs.entries().map(t => t.id).filter(id => id.startsWith('dsh-company-pack/'))
    expect(beforeTabs).toEqual(['dsh-company-pack/ops', 'dsh-company-pack/archive', MOTION_TAB_ID, ROLE_TAB_ID])
    expect(beforeCounts.userTextNode).toBe(2)
    expect(beforeCounts.sessionMenu).toBe(1)
    expect(beforeCounts.hqNav).toBe(1)
    expect(beforeCounts.hqMain).toBe(1)
    expect(beforeCounts.heroBrandMark).toBe(1)
    expect(beforeCounts.heroPresetSeat).toBe(1)
    expect(beforeCounts.headerPresetLabel).toBe(1)
    expect(document.querySelectorAll('style[data-company-pack="styles"]').length).toBe(1)
    expect(localStorage.getItem(HEARTBEAT_KEY)).not.toBeNull()

    // Unload company pack fiber (HMR)
    const entry = [...client.ctx.loader.entries()].find(e => e.options.name === 'dsh-company-pack')
    expect(entry?.fiber).toBeDefined()
    await entry!.fiber!.dispose()

    const afterUnloadCounts = companySlotCounts(slots)
    for (const [k, v] of Object.entries(afterUnloadCounts)) {
      expect(v, `slot group ${k} leaked after HMR unload`).toBe(0)
    }
    expect(tabs.entries().filter(t => t.id.startsWith('dsh-company-pack/'))).toEqual([])
    expect(document.querySelectorAll('style[data-company-pack="styles"]').length).toBe(0)
    expect(JSON.parse(localStorage.getItem(HEARTBEAT_KEY) ?? '{}')).toEqual({})

    // Reload company pack and assert exact parity
    await client.ctx.plugin(companyClient)
    const afterReloadCounts = companySlotCounts(slots)
    expect(afterReloadCounts).toEqual(beforeCounts)
    expect(document.querySelectorAll('style[data-company-pack="styles"]').length).toBe(1)
  })

  it('partial dependency reload disposes and re-registers scoped resources/userText/session-chrome without duplicates or throws', async () => {
    const root = new Context()
    const userTextRules = new Map<string, unknown>()
    const resourceProtocols = new Map<string, unknown>()
    const tabEntries = new Map<string, unknown>()
    const listSubscribers = new Set<() => void>()
    const executedCommands: string[] = []
    let layoutSelectCalls = 0

    // Use DSH's REAL SlotRegistry so slot.inject() effects track Cordis child fibers identically to production.
    await root.plugin(SlotRegistry)
    const realSlots = root.get('slots') as unknown as {
      register(options: Record<string, unknown>, component: () => null): () => void
      entries(slot: string): ReadonlyArray<StoredSlotEntry>
    }
    realSlots.register({
      name: 'root',
      children: {
        'sidebar.session.row.hover': { kind: 'multi', scope: 'global' },
        'sidebar.workspaces.session.menu.item': { kind: 'multi', scope: 'global' },
        'conversation.user.text.node': { kind: 'keyed', scope: 'global' },
        'sidebar.right.pane.tab': { kind: 'keyed', scope: 'global' },
        'sidebar.right.pane.tab.title': { kind: 'keyed', scope: 'global' },
        'sidebar.right.tab.guide.entry': { kind: 'keyed', scope: 'global' },
        'sidebar.right.tab.menu.item': { kind: 'multi', scope: 'global' },
        'conversation.input.left': { kind: 'multi', scope: 'global' },
        'tool.call.toolview': { kind: 'keyed', scope: 'global' },
        'sidebar.brand.mark': { kind: 'single', scope: 'global' },
        'sidebar.brand.name': { kind: 'single', scope: 'global' },
        'conversation.hero.brand.mark': { kind: 'single', scope: 'global' },
        'sidebar.session.row.leading': { kind: 'multi', scope: 'global' },
        'shell.overlay': { kind: 'multi', scope: 'global' },
        'conversation.composer': { kind: 'single', scope: 'global' },
        'conversation.session.header.utilities': { kind: 'multi', scope: 'global' },
        'conversation.hero.options': { kind: 'multi', scope: 'global' },
        'conversation.composer.dock': { kind: 'multi', scope: 'global' },
        'conversation.chat.commandview': { kind: 'keyed', scope: 'global' },
        'conversation.chat.assistant-actions': { kind: 'multi', scope: 'global' },
        'sidebar.right.tab.document.actions': { kind: 'multi', scope: 'global' },
        'sidebar.panellist': { kind: 'multi', scope: 'global' },
        'main': { kind: 'keyed', scope: 'global' },
        'conversation.chat.turnTail': { kind: 'multi', scope: 'global' },
        'conversation.hero.agentPreset': { kind: 'single', scope: 'session-maybe' },
        'conversation.session.header.actions': { kind: 'list', scope: 'session' },
        'settings.section': { kind: 'list', scope: 'root' },
      },
    }, () => null)

    const fakeLocale = {
      register: () => () => {},
      bind: () => (key: string) => key,
      setLocale: () => {},
    }
    const fakeSessions = {
      list: {
        getSnapshot: () => ({ byId: { s1: { id: 's1', retainedBy: { mainView: 1 } } } }),
        subscribe: (fn: () => void) => {
          listSubscribers.add(fn)
          return () => { listSubscribers.delete(fn) }
        },
      },
      binding: () => undefined,
    }
    const fakeRemote = {
      session: { page: vi.fn() },
      workspaceFiles: { read: vi.fn().mockResolvedValue({ ok: true, value: { text: '', eof: true } }) },
      commands: { execute: vi.fn((_sid: string, cmd: string) => { executedCommands.push(cmd); return Promise.resolve({ ok: true }) }) },
      agentPresets: {
        list: vi.fn().mockResolvedValue({ ok: true, value: { presets: [] } }),
        select: vi.fn().mockResolvedValue({ ok: true, value: 'ceo' }),
      },
      settings: {
        update: vi.fn().mockResolvedValue({ ok: true, value: {} }),
      },
      $on: vi.fn(() => () => {}),
    }
    const fakeUiConversation = {
      userText: {
        register: (rule: { id: string }) => {
          if (userTextRules.has(rule.id)) throw new Error(`duplicate userText rule: ${rule.id}`)
          userTextRules.set(rule.id, rule)
          return () => { userTextRules.delete(rule.id) }
        },
      },
    }
    const fakeResources = {
      register: (spec: { protocol: string }) => {
        if (resourceProtocols.has(spec.protocol)) throw new Error(`duplicate resource protocol: ${spec.protocol}`)
        resourceProtocols.set(spec.protocol, spec)
        return () => { resourceProtocols.delete(spec.protocol) }
      },
    }
    const fakeSidebarRightTabs = {
      register: (def: { id: string }) => {
        if (tabEntries.has(def.id)) throw new Error(`duplicate tab: ${def.id}`)
        tabEntries.set(def.id, def)
        return () => { tabEntries.delete(def.id) }
      },
    }

    root.provide('locale', fakeLocale as never)
    root.provide('remote', fakeRemote as never)
    root.provide('remote.session', fakeRemote.session as never)
    root.provide('remote.workspaceFiles', fakeRemote.workspaceFiles as never)
    root.provide('remote.commands', fakeRemote.commands as never)
    const provideOptionalRemote = root as { provide(name: string, value: unknown): void }
    provideOptionalRemote.provide('remote.agentPresets', fakeRemote.agentPresets)
    provideOptionalRemote.provide('remote.settings', fakeRemote.settings)
    root.provide('uiConversation', fakeUiConversation as never)
    root.provide('uiWorkspace', { openSession: () => {}, startSession: () => {} } as never)
    root.provide('resources', fakeResources as never)
    root.provide('sidebarRightTabs', fakeSidebarRightTabs as never)

    // Provide sessions, sidebarRight & layout via independent child fibers so each can dispose & reload (HMR)
    const sessionsPlugin = (c: Context) => {
      c.provide('sessions', fakeSessions as never)
    }
    const sidebarRightPlugin = (c: Context) => {
      c.provide('sidebarRight', {
        mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
        openTab: () => {},
        openResource: () => {},
        float: () => {},
        dock: () => {},
      } as never)
    }
    const layoutPlugin = (c: Context) => {
      c.provide('layout', { selectPanel: () => { layoutSelectCalls += 1 } } as never)
    }

    const sessionsFiber1 = await root.plugin(sessionsPlugin)
    const srFiber1 = await root.plugin(sidebarRightPlugin)
    const layoutFiber1 = await root.plugin(layoutPlugin)
    await root.plugin(companyClient)

    expect(userTextRules.has(COMPANY_ROLE_RULE_ID)).toBe(true)
    expect(userTextRules.has(COMPANY_REQ_RULE_ID)).toBe(true)
    expect(resourceProtocols.has(COMPANY_MOTION_PROTOCOL)).toBe(true)
    expect(resourceProtocols.has(COMPANY_ROLE_PROTOCOL)).toBe(true)
    expect(realSlots.entries('sidebar.session.row.hover').length).toBe(1)
    const initialSubscribers = listSubscribers.size
    expect(initialSubscribers, 'both errorRelay and WaveS3 main-watcher subscribe to sessions.list').toBeGreaterThanOrEqual(2)

    // 1) Dispose sidebarRight ONLY while companyClient stays active: scoped effects MUST clean up!
    await srFiber1.dispose()
    expect(userTextRules.size, 'userText rules must dispose when sidebarRight unloads').toBe(0)
    expect(resourceProtocols.size, 'company-motion/role protocols must dispose when sidebarRight unloads').toBe(0)
    expect(realSlots.entries('sidebar.session.row.hover').length, 'session hover slot must dispose when sidebarRight unloads').toBe(0)
    expect(realSlots.entries('sidebar.workspaces.session.menu.item').length, 'session menu slots must dispose when sidebarRight unloads').toBe(0)

    // Re-provide sidebarRight: MUST re-register cleanly with ZERO duplicate-registration errors!
    const srFiber2 = await root.plugin(sidebarRightPlugin)
    expect(userTextRules.size).toBe(2)
    expect(resourceProtocols.size).toBe(2)
    expect(realSlots.entries('sidebar.session.row.hover').length).toBe(1)
    expect(realSlots.entries('sidebar.workspaces.session.menu.item').length).toBe(1)

    // 2) Dispose sessions ONLY while companyClient stays active:
    //    both errorRelay (client/index.ts) AND WaveS3 main-watcher (register-s3-ux.ts) MUST unsubscribe,
    //    and errorReporter.current MUST be cleared so window errors stop relaying to stale remote.commands.
    await sessionsFiber1.dispose()
    expect(listSubscribers.size, 'all sessions.list subscribers (errorRelay + WaveS3) must unsubscribe on sessions dispose').toBe(0)
    const commandsBeforeError = executedCommands.length
    window.dispatchEvent(new ErrorEvent('error', { message: 'post-sessions-dispose-probe' }))
    await Promise.resolve()
    expect(executedCommands.length, 'errorRelay must not forward window errors after sessions fiber disposes').toBe(commandsBeforeError)

    // Re-provide sessions: subscribers restore cleanly with exact parity
    const sessionsFiber2 = await root.plugin(sessionsPlugin)
    expect(listSubscribers.size).toBe(initialSubscribers)
    expect(realSlots.entries('conversation.hero.agentPreset').length).toBe(1)
    expect(realSlots.entries('conversation.session.header.actions').filter(e => e.options.id === 'agent-preset').length).toBe(1)

    // 3) Verify trackReturnToMain stops calling disposed layout service
    const returnToMain = trackReturnToMain(root)
    await Promise.resolve()
    returnToMain()
    expect(layoutSelectCalls).toBe(1)
    await layoutFiber1.dispose()
    returnToMain()
    expect(layoutSelectCalls, 'trackReturnToMain must not call selectPanel on a disposed layout service').toBe(1)

    await sessionsFiber2.dispose()
    await srFiber2.dispose()
    await root.fiber.dispose()
  })

  coexistClientTest('coexists with real upstream @deepseek-ai/dsh-client-ui-agent-preset via priority -1 shadowing and clean two-half HMR unload', async ({ mock, start }) => {
    mock.load({
      unary: {
        'workspaceFiles/read': ok({ text: '', eof: true }),
      },
    })
    const client = await start()

    const loaderNames = [...client.ctx.loader.entries()].map(e => e.options.name)
    expect(loaderNames).toContain('@deepseek-ai/dsh-client-ui-agent-preset')
    expect(loaderNames).toContain('dsh-company-pack')

    const slots = client.ctx.get('slots') as SlotsLike
    const heroEntries = slots.entries('conversation.hero.agentPreset')
    expect(heroEntries[0]?.locale, 'company hero preset chip must lead upstream at index 0').toBe(COMPANY_NS)
    expect(heroEntries.some(e => e.locale !== COMPANY_NS)).toBe(true)

    const headerAgentEntries = slots.entries('conversation.session.header.actions').filter(e => e.options.id === 'agent-preset')
    expect(headerAgentEntries[0]?.locale, 'company header preset label must lead upstream id=agent-preset').toBe(COMPANY_NS)
    expect(headerAgentEntries.some(e => e.locale !== COMPANY_NS)).toBe(true)

    // ui-settings-general reads raw slots.entries('settings.section') for its nav rail; keep single upstream row without duplicate React key.
    const settingsAgentEntries = slots.entries('settings.section').filter(e => e.options.id === 'agent-presets')
    expect(settingsAgentEntries).toHaveLength(1)
    expect(settingsAgentEntries[0]?.locale).not.toBe(COMPANY_NS)

    // Two-half HMR: unload company pack ONLY -> upstream ui-agent-preset remains active.
    await client.unload('dsh-company-pack')
    const countsAfterUnload = companySlotCounts(slots)
    expect(countsAfterUnload.heroPresetSeat).toBe(0)
    expect(countsAfterUnload.headerPresetLabel).toBe(0)
    expect(slots.entries('conversation.hero.agentPreset').length).toBeGreaterThanOrEqual(1)
    expect(slots.entries('conversation.session.header.actions').filter(e => e.options.id === 'agent-preset').length).toBeGreaterThanOrEqual(1)
    expect(slots.entries('settings.section').filter(e => e.options.id === 'agent-presets')).toHaveLength(1)

    // Reload company pack -> priority -1 shadowing restores cleanly at index 0.
    await client.ctx.plugin(companyClient)
    expect(slots.entries('conversation.hero.agentPreset')[0]?.locale).toBe(COMPANY_NS)
    expect(slots.entries('conversation.session.header.actions').filter(e => e.options.id === 'agent-preset')[0]?.locale).toBe(COMPANY_NS)
  })
})
