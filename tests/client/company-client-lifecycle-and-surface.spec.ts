// @vitest-environment happy-dom
/**
 * DSH-native whole-client lifecycle, HMR safety, and disabled-UI runtime contract.
 *
 * Proves (keyless, ~1s, zero browser):
 * 1. Real composed web bundle (`WEB_PROFILE_BUNDLES + dsh-company-pack`) actually disables
 *    the 19 closed upstream client UI packages (5 prior + 14 V6.5 Layer 0 rows) at
 *    bundle/loader level (not merely YAML regex).
 * 2. Full HMR unload → zero residue across every company slot, tab, custom resource
 *    protocol, stylesheet, and heartbeat → clean reload with identical registration counts.
 * 3. Partial dependency reload (`sidebarRight` / `layout` / `sessions` fiber dispose &
 *    re-provide while `dsh-company-pack` stays mounted) cleanly disposes and re-registers
 *    `userText`, `company-motion://`, `company-role://`, `session-chrome`, `errorRelay`,
 *    and `trackReturnToMain` without leaking or throwing duplicate-registration errors.
 *
 * Does NOT prove: real Chromium CSS layout/contrast/overflow (covered by `ui-scene.entry.mjs --audit-layout`).
 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Context } from '@deepseek-ai/cordis'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { describe, expect, it, vi } from 'vitest'
import { ok } from '@deepseek-ai/dsh-remote-mock'
import { StaticRemoteAccess, contextMenuHook } from '../support/company-slot-runtime.ts'
import { bundleRoster, WEB_PROFILE_BUNDLES } from '@deepseek-ai/dsh-client-test-runtime/assembly/bundle-roster'
import { createClientTest } from '@deepseek-ai/dsh-client-test-runtime/assembly'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import * as companyClient from '../../packages/company-pack/src/client/index.ts'
import { COMPANY_NS } from '../../packages/company-pack/src/client/locales.ts'
import { HEARTBEAT_KEY } from '../../packages/company-pack/src/client/wiring/instance-guard.ts'
import { errorText } from '../../packages/company-pack/src/client/wiring/error-text.ts'
import { trackReturnToMain } from '../../packages/company-pack/src/client/contract/sidebar-right-guard.ts'
import { DELEGATION_TOOL_KEYS } from '../../packages/company-pack/src/client/wiring/delegation-keys.ts'
import { TEAM_TOOL_KEYS } from '../../packages/company-pack/src/client/ui/TeamToolCard.tsx'
import { S1_CLIENT_SURFACE_IDS, S1_TOOL_KEYS } from '../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import {
  COMPANY_HQ_ARCHIVE_PANEL_ID,
  COMPANY_HQ_CHARTER_PANEL_ID,
  COMPANY_HQ_CULTIVATION_SLOT,
  COMPANY_HQ_PANEL_ID,
  COMPANY_HQ_ROLES_PANEL_ID,
} from '../../packages/company-pack/src/client/ux/company-hq.tsx'

const UPSTREAM_SUBAGENT_CHAT_ID = '@deepseek-ai/dsh-client-ui-subagent'
import { COMPANY_TURN_TAIL_ID } from '../../packages/company-pack/src/client/ux/company-turn-tail.tsx'
import { COMPANY_MOTION_PROTOCOL, COMPANY_ROLE_PROTOCOL, MOTION_TAB_ID, ROLE_TAB_ID } from '../../packages/company-pack/src/client/ux/company-resources.tsx'
import { COMPANY_REQ_RULE_ID, COMPANY_ROLE_RULE_ID } from '../../packages/company-pack/src/client/ux/company-user-text.tsx'
import { SESSION_CULTIVATE_MENU_ID, SESSION_HQ_MENU_ID, SESSION_PULSE_HOVER_ID } from '../../packages/company-pack/src/client/ux/session-chrome.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FULL_COMPANY_ROSTER = bundleRoster(
  [...WEB_PROFILE_BUNDLES, 'dsh-company-pack'],
  undefined,
  { get: (name: string) => name === 'profileContext' ? { name: 'web' } : undefined },
)

const CLOSED_ROSTER = FULL_COMPANY_ROSTER.closure(['dsh-company-pack'])

const COEXIST_ROSTER = FULL_COMPANY_ROSTER.closure([
  'dsh-company-pack',
  '@deepseek-ai/dsh-client-ui-settings-general',
  '@deepseek-ai/dsh-client-ui-open-in-app',
  '@deepseek-ai/dsh-client-ui-workspace',
])

const WATERFALL_COEXIST_ROSTER = FULL_COMPANY_ROSTER.closure([
  'dsh-company-pack',
  '@deepseek-ai/dsh-client-ui-approval',
  '@deepseek-ai/dsh-client-ui-user-questions',
  '@deepseek-ai/dsh-client-ui-sidebar-right',
  '@deepseek-ai/dsh-client-ui-session',
])

const DISABLED_UPSTREAM_UI_PACKAGES = [
  '@deepseek-ai/dsh-client-ui-trajectory',
  '@deepseek-ai/dsh-client-ui-sidebar-terminal',
  '@deepseek-ai/dsh-client-ui-plugin-manager',
  '@deepseek-ai/dsh-client-ui-schedule',
  '@deepseek-ai/dsh-client-ui-entry-customization',
  '@deepseek-ai/dsh-client-ui-permission-presets',
  '@deepseek-ai/dsh-client-ui-agent-preset',
  '@deepseek-ai/dsh-client-ui-skill',
  '@deepseek-ai/dsh-client-ui-goal',
  '@deepseek-ai/dsh-client-ui-jobs',
  '@deepseek-ai/dsh-client-ui-cordis',
  '@deepseek-ai/dsh-session-log-export',
  '@deepseek-ai/dsh-client-ui-settings-shell',
  '@deepseek-ai/dsh-client-ui-settings-agent-loop',
  '@deepseek-ai/dsh-client-ui-settings-subagent',
  '@deepseek-ai/dsh-client-ui-settings-web-search',
  '@deepseek-ai/dsh-client-ui-settings-session-log',
  '@deepseek-ai/dsh-client-ui-agent-team',
  '@deepseek-ai/dsh-client-ui-brand-official',
  // DSH 0.3.0（D3）：新增 UI 行净化
  '@deepseek-ai/dsh-client-ui-session-panel',
  '@deepseek-ai/dsh-action-cards',
  '@deepseek-ai/dsh-client-ui-action-cards',
  '@deepseek-ai/dsh-creation-recommendations',
  '@deepseek-ai/dsh-client-ui-creation-recommendations',
  '@deepseek-ai/dsh-plugin-recommendations',
  '@deepseek-ai/dsh-client-ui-plugin-recommendations',
  '@deepseek-ai/dsh-deepseek-chat-import',
] as const

const PRESERVED_UPSTREAM_UI_PACKAGES = [
  '@deepseek-ai/dsh-client-ui-workspace',
  '@deepseek-ai/dsh-client-ui-plan',
  '@deepseek-ai/dsh-client-ui-message-feedback',
  '@deepseek-ai/dsh-client-ui-shortcuts',
] as const

interface StoredSlotEntry {
  readonly options: {
    readonly key?: string
    readonly id?: string
    readonly priority?: number
  }
  readonly inject?: ((...args: readonly unknown[]) => Record<string, unknown>) | undefined
  readonly locale?: string | undefined
}

interface RealTestSlots extends SlotsLike {
  register(options: Record<string, unknown>, component: () => null): () => void
}

function provideSvc(ctx: Context, name: string, value: object): void {
  Reflect.apply(Reflect.get(ctx, 'provide'), ctx, [name, value])
}

function realSlotsOf(root: Context): RealTestSlots {
  const slots: unknown = Reflect.apply(Reflect.get(root, 'get'), root, ['slots'])
  return slots as RealTestSlots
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

const waterfallCoexistTest = createClientTest({
  roster: WATERFALL_COEXIST_ROSTER,
  provide: { 'dsh-company-pack': companyClient },
})

const fullCompanyClientTest = createClientTest({
  roster: FULL_COMPANY_ROSTER,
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
    hqNav: countByIds('sidebar.panellist', [COMPANY_HQ_PANEL_ID, COMPANY_HQ_ROLES_PANEL_ID, COMPANY_HQ_CHARTER_PANEL_ID]),
    hqFooterArchive: countByIds('sidebar.footer.action', [COMPANY_HQ_ARCHIVE_PANEL_ID]),
    hqMain: countByKeys('main', [COMPANY_HQ_PANEL_ID, COMPANY_HQ_ARCHIVE_PANEL_ID, COMPANY_HQ_ROLES_PANEL_ID, COMPANY_HQ_CHARTER_PANEL_ID]),
    hqTrailing: countByIds('sidebar.panellist.trailing', [COMPANY_HQ_PANEL_ID]),
    turnTail: countByIds('conversation.chat.turnTail', [COMPANY_TURN_TAIL_ID]),
    heroBrandMark: slots.entries('conversation.hero.brand.mark').filter(e => e.locale === COMPANY_NS).length,
    toastOverlay: countByIds('shell.overlay', [S1_CLIENT_SURFACE_IDS.toastOverlay]),
    inlineCoachingOverlay: countByIds('shell.overlay', [S1_CLIENT_SURFACE_IDS.inlineCoachingOverlay]),
    boardDecision: countByIds('conversation.composer', [S1_CLIENT_SURFACE_IDS.boardDecision]),
    headerAttention: countByIds('conversation.session.header.utilities', [S1_CLIENT_SURFACE_IDS.headerAttention]),
    huddleRibbon: countByIds('conversation.input.dock', [S1_CLIENT_SURFACE_IDS.huddleRibbon]),
    guideChain: slots.entries('sidebar.right.tab.guide').filter(e => e.locale === COMPANY_NS).length,
    // Upstream details-toolview also registers TEAM_TOOL_KEYS at priority 0 without locale:'company';
    // filter by COMPANY_NS so we measure exclusively company-pack's registrations.
    toolCards: slots.entries('tool.call.toolview').filter(
      e => e.locale === COMPANY_NS && typeof e.options.key === 'string'
        && ([...DELEGATION_TOOL_KEYS, ...TEAM_TOOL_KEYS, S1_TOOL_KEYS.signoff] as readonly string[]).includes(e.options.key),
    ).length,
    commandViews: countByKeys('conversation.chat.commandview', [...S1_TOOL_KEYS.commands]),
    heroPresetSeat: slots.entries('conversation.hero.agentPreset').filter(e => e.locale === COMPANY_NS).length,
    headerPresetLabel: slots.entries('conversation.session.header.actions').filter(e => e.locale === COMPANY_NS && e.options.id === 'agent-preset').length,
    hqRoleDefault: slots.entries('company.hq.roles.default').filter(e => e.locale === COMPANY_NS).length,
    layer0Shadows:
      slots.entries('settings.action').filter(e => e.locale === COMPANY_NS && e.options.id === 'open-document').length
      + slots.entries('settings.general.group.display.item').filter(e => e.locale === COMPANY_NS && e.options.id === 'developer-tools').length,
  }
}

function fullCompanySlotCounts(slots: SlotsLike): Record<string, number> {
  const base = companySlotCounts(slots)
  const byLocale = (slot: string): number =>
    slots.entries(slot).filter(e => e.locale === COMPANY_NS).length
  const { layer0Shadows: _combinedLayer0, ...baseRest } = base
  return {
    ...baseRest,
    settingsOpenDocument: slots.entries('settings.action').filter(e => e.locale === COMPANY_NS && e.options.id === 'open-document').length,
    settingsDevTools: slots.entries('settings.general.group.display.item').filter(e => e.locale === COMPANY_NS && e.options.id === 'developer-tools').length,
    inputLeft: byLocale('conversation.input.left'),
    assistantActions: byLocale('conversation.chat.assistant-actions'),
    sidebarBrandMark: byLocale('sidebar.brand.mark'),
    sidebarBrandName: byLocale('sidebar.brand.name'),
    sessionLeading: byLocale('sidebar.session.row.leading'),
    tabMenuItem: byLocale('sidebar.right.tab.menu.item'),
    tabDocActions: byLocale('sidebar.right.tab.document.actions'),
    subagentChatTitle: slots.entries('sidebar.right.pane.tab.title')
      .filter(e => e.locale === COMPANY_NS && e.options.key === UPSTREAM_SUBAGENT_CHAT_ID).length,
    textInteraction: byLocale('conversation.chat.text-interaction'),
    hqCultivation: byLocale(COMPANY_HQ_CULTIVATION_SLOT),
    signoffComposer: slots.entries('conversation.composer')
      .filter(e => e.locale === COMPANY_NS && e.options.id === undefined).length,
  }
}

async function withOpenInAppFetchStub(run: () => Promise<void>): Promise<void> {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const parsed = new URL(raw, 'http://localhost:3000/')
    if (parsed.pathname === '/open-in-app/apps') {
      return Promise.resolve(new Response(JSON.stringify({ apps: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }))
    }
    return Promise.reject(new Error(`Unexpected unstubbed fetch in open-in-app client test: ${parsed.href}`))
  })
  try {
    await run()
  } finally {
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        resolve()
      }, 0)
    })
    fetchSpy.mockRestore()
  }
}

describe('company client runtime surface, HMR unload/reload, and scoped dependency lifecycle', () => {
  it('resolved web+company bundle roster disables all 19 closed upstream UI plugins while keeping core 4 capabilities', () => {
    const activeNames = new Set(FULL_COMPANY_ROSTER.rows.map(row => row.name))
    for (const pkg of DISABLED_UPSTREAM_UI_PACKAGES) {
      expect(activeNames.has(pkg), `${pkg} must be disabled in composed web+company roster`).toBe(false)
    }
    for (const pkg of PRESERVED_UPSTREAM_UI_PACKAGES) {
      expect(activeNames.has(pkg), `${pkg} must remain enabled in composed web+company roster`).toBe(true)
    }
    expect(activeNames.has('dsh-company-pack')).toBe(true)
  })

  clientTest('full HMR unload leaves zero company slots, tabs, styles, heartbeats, or protocols and reloads cleanly', async ({ mock, start }) => {
    const sampleCatalog = JSON.stringify({ schema: 1, generatedAt: '2026-12-06T00:00:00Z', entries: [] })
    mock.load({ unary: { 'workspaceFiles/read': ok({ text: sampleCatalog, eof: true }) } })
    const client = await start()

    const loaderNames = [...client.ctx.loader.entries()].map(e => e.options.name)
    for (const pkg of DISABLED_UPSTREAM_UI_PACKAGES) {
      expect(loaderNames, `disabled plugin ${pkg} must not load`).not.toContain(pkg)
    }

    const slots = client.ctx.get('slots') as SlotsLike
    const tabs = client.ctx.get('sidebarRightTabs') as TabsLike
    // Prove Today's Desk readCatalog uses properly injected remote.workspaceFiles/remote.session in real Cordis (no proxy throw).
    const guideEntry = slots.entries('sidebar.right.tab.guide').find(e => e.locale === COMPANY_NS)
    expect(guideEntry?.inject).toBeTypeOf('function')
    const guideInjected = guideEntry!.inject!() as {
      readonly readCatalog?: (
        sid: string, signal: AbortSignal,
      ) => Promise<{ readonly ok: boolean; readonly text?: string; readonly eof?: boolean }>
    }
    const readRes = await guideInjected.readCatalog!('s-real-cordis', new AbortController().signal)
    expect(readRes).toEqual({ ok: true, text: sampleCatalog, eof: true })
    const beforeCounts = companySlotCounts(slots)
    const beforeTabs = tabs.entries().map(t => t.id).filter(id => id.startsWith('dsh-company-pack/'))
    // BUG-668：kind 接管已撤（body 座位落空），页签类型注册面回到本包四个 hub 页签
    expect(beforeTabs).toEqual(['dsh-company-pack/ops', 'dsh-company-pack/archive', MOTION_TAB_ID, ROLE_TAB_ID])
    expect(beforeCounts.userTextNode).toBe(2)
    expect(beforeCounts.sessionMenu).toBe(1)
    expect(beforeCounts.hqNav).toBe(3)
    expect(beforeCounts.hqFooterArchive).toBe(1)
    expect(beforeCounts.hqMain).toBe(4)
    expect(beforeCounts.hqTrailing).toBe(1)
    expect(beforeCounts.heroBrandMark).toBe(1)
    expect(beforeCounts.heroPresetSeat).toBe(1)
    expect(beforeCounts.headerPresetLabel).toBe(1)
    expect(beforeCounts.toastOverlay).toBe(1)
    expect(beforeCounts.inlineCoachingOverlay).toBe(1)
    expect(beforeCounts.boardDecision).toBe(1)
    expect(beforeCounts.huddleRibbon).toBe(1)
    expect(beforeCounts.guideChain).toBe(1)
    expect(document.querySelectorAll('style[data-company-pack="styles"]').length).toBe(1)
    expect(localStorage.getItem(HEARTBEAT_KEY)).not.toBeNull()

    // Reload company pack via DSH 0.2.2 native `TestClient.reload()` (`tearDownEntryFiber` + `entry.refresh()`) and assert exact parity
    await client.reload('dsh-company-pack')
    const afterReloadCounts = companySlotCounts(slots)
    const afterReloadTabs = tabs.entries().map(t => t.id).filter(id => id.startsWith('dsh-company-pack/'))
    expect(afterReloadCounts).toEqual(beforeCounts)
    expect(afterReloadTabs).toEqual(beforeTabs)
    expect(document.querySelectorAll('style[data-company-pack="styles"]').length).toBe(1)
    expect(localStorage.getItem(HEARTBEAT_KEY)).not.toBeNull()

    // Full unload via native `TestClient.unload()` must still leave zero company slots, tabs, styles, or heartbeats
    await client.unload('dsh-company-pack')
    const afterUnloadCounts = companySlotCounts(slots)
    for (const [k, v] of Object.entries(afterUnloadCounts)) {
      expect(v, `slot group ${k} leaked after TestClient.unload`).toBe(0)
    }
    expect(tabs.entries().filter(t => t.id.startsWith('dsh-company-pack/'))).toEqual([])
    expect(document.querySelectorAll('style[data-company-pack="styles"]').length).toBe(0)
    expect(JSON.parse(localStorage.getItem(HEARTBEAT_KEY) ?? '{}')).toEqual({})
  })

  const fullCompanyText = 'full-peer FULL_COMPANY_ROSTER boots with every enabled upstream peer active, preserves all active company slot families on reload, and clears all state on unload'
  fullCompanyClientTest(fullCompanyText, async ({ mock, start }) => {
    await withOpenInAppFetchStub(async () => {
      mock.load({ unary: { 'workspaceFiles/read': ok({ text: '', eof: true }) } })
      const client = await start()
      const loaderNames = [...client.ctx.loader.entries()].map(e => e.options.name)
      for (const pkg of DISABLED_UPSTREAM_UI_PACKAGES) {
        expect(loaderNames, `disabled plugin ${pkg} must not load in FULL_COMPANY_ROSTER`).not.toContain(pkg)
      }
      for (const pkg of PRESERVED_UPSTREAM_UI_PACKAGES) {
        expect(loaderNames, `preserved peer ${pkg} must activate in FULL_COMPANY_ROSTER`).toContain(pkg)
      }
      expect(loaderNames).toContain('dsh-company-pack')
      expect(client.connection.state.getSnapshot()).toBe('connected')

      const slots = client.ctx.get('slots') as SlotsLike
      const tabs = client.ctx.get('sidebarRightTabs') as TabsLike
      const beforeCounts = fullCompanySlotCounts(slots)
      const beforeTabs = tabs.entries().map(t => t.id).filter(id => id.startsWith('dsh-company-pack/'))
      expect(beforeTabs).toEqual(['dsh-company-pack/ops', 'dsh-company-pack/archive', MOTION_TAB_ID, ROLE_TAB_ID])
      for (const [k, v] of Object.entries(beforeCounts)) {
        // `hqCultivation` now registers via `registerCompanySlot` (with `locale: COMPANY_NS`),
        // so `byLocale` observes it before reload and 0 after unload.
        expect(v, `full-peer slot group ${k} must mount (>0) before reload`).toBeGreaterThan(0)
      }
      expect(document.querySelectorAll('style[data-company-pack="styles"]').length).toBe(1)
      expect(localStorage.getItem(HEARTBEAT_KEY)).not.toBeNull()

      await client.reload('dsh-company-pack')
      expect(fullCompanySlotCounts(slots)).toEqual(beforeCounts)
      expect(tabs.entries().map(t => t.id).filter(id => id.startsWith('dsh-company-pack/'))).toEqual(beforeTabs)
      expect(document.querySelectorAll('style[data-company-pack="styles"]').length).toBe(1)
      expect(localStorage.getItem(HEARTBEAT_KEY)).not.toBeNull()

      await client.unload('dsh-company-pack')
      const afterUnloadCounts = fullCompanySlotCounts(slots)
      for (const [k, v] of Object.entries(afterUnloadCounts)) {
        expect(v, `full-peer slot group ${k} leaked after TestClient.unload`).toBe(0)
      }
      expect(tabs.entries().filter(t => t.id.startsWith('dsh-company-pack/'))).toEqual([])
      expect(document.querySelectorAll('style[data-company-pack="styles"]').length).toBe(0)
      expect(JSON.parse(localStorage.getItem(HEARTBEAT_KEY) ?? '{}')).toEqual({})
    })
  })

  it('StaticRemoteAccess 与 contextMenuHook 按真实行为管控副作用和右键坐标分发', async () => {
    const root = new Context()
    const access = new StaticRemoteAccess(root, action => action === 'session/list')
    expect(access.source('session', 's1', 'session/list').getSnapshot()).toBe(true)
    expect(access.source('workspace', 'w1', 'workspaceFiles/read').getSnapshot()).toBe(false)

    let allowedMounts = 0
    let allowedDisposes = 0
    let refusedMounts = 0
    const stopAllowed = access.whenAccess('session/list', () => {
      allowedMounts += 1
      return () => { allowedDisposes += 1 }
    })
    const stopRefused = access.whenAccess('workspaceFiles/read', () => {
      refusedMounts += 1
      return () => {}
    })
    expect(allowedMounts).toBe(1)
    expect(refusedMounts).toBe(0)
    stopAllowed()
    stopRefused()
    expect(allowedDisposes).toBe(1)

    interface CtxTarget { readonly sid: string }
    const events: Array<{ readonly sid: string; readonly x: number; readonly y: number }> = []
    const useMenu = contextMenuHook<CtxTarget>((target, point) => {
      events.push({ sid: target.sid, x: point.x, y: point.y })
    })
    const host = document.createElement('div')
    document.body.append(host)
    const reactRoot = createRoot(host)
    await act(async () => {
      reactRoot.render(createElement('button', {
        type: 'button',
        ...useMenu().getTriggerProps({ sid: 'sess-menu-1' }),
      }, 'Row'))
    })
    const btn = host.querySelector('button')!
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 48, clientY: 96 }))
    })
    expect(events).toEqual([{ sid: 'sess-menu-1', x: 48, y: 96 }])
    await act(async () => { reactRoot.unmount() })
    host.remove()
    await root.fiber.dispose()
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
    const realSlots = realSlotsOf(root)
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
        'conversation.input.dock': { kind: 'multi', scope: 'global' },
        'conversation.input.placeholder': { kind: 'chain', scope: 'session', inline: true },
        'sidebar.right.tab.guide': { kind: 'chain', scope: 'global' },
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
        'settings.action': { kind: 'list', scope: 'root' },
      },
    }, () => null)

    const fakeLocale = {
      register: () => () => {},
      bind: () => (key: string) => key,
      setLocale: () => {},
    }
    const fakeBinding = { sessionId: 's1', ctx: root }
    const fakeSessions = {
      list: {
        getSnapshot: () => ({ byId: { s1: { id: 's1', blank: false, retainedBy: { mainView: 1 } } } }),
        subscribe: (fn: () => void) => {
          listSubscribers.add(fn)
          return () => { listSubscribers.delete(fn) }
        },
      },
      binding: (id?: string) => (id === 's1' ? fakeBinding : undefined),
      retainInfo: () => ({ getSnapshot: () => ({ retainedBy: { mainView: 1 } }) }),
    }
    const fakeRemote = {
      session: { page: vi.fn() },
      workspaceFiles: { read: vi.fn().mockResolvedValue({ ok: true, value: { text: '', eof: true } }) },
      commands: { execute: vi.fn((_sid: string, cmd: string) => { executedCommands.push(cmd); return Promise.resolve({ ok: true }) }) },
      agentPresets: {
        list: vi.fn().mockResolvedValue({ ok: true, value: { presets: [] } }),
        select: vi.fn().mockResolvedValue({ ok: true, value: 'ceo' }),
        composed: vi.fn().mockRejectedValue(new Error('composed boom')),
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

    provideSvc(root, 'locale', fakeLocale)
    provideSvc(root, 'remote', fakeRemote)
    provideSvc(root, 'remote.session', fakeRemote.session)
    provideSvc(root, 'remote.workspaceFiles', fakeRemote.workspaceFiles)
    provideSvc(root, 'remote.commands', fakeRemote.commands)
    provideSvc(root, 'remote.agentPresets', fakeRemote.agentPresets)
    provideSvc(root, 'remote.settings', fakeRemote.settings)
    provideSvc(root, 'uiConversation', fakeUiConversation)
    provideSvc(root, 'uiWorkspace', { openSession: () => {}, startSession: () => {} })
    provideSvc(root, 'resources', fakeResources)
    provideSvc(root, 'sidebarRightTabs', fakeSidebarRightTabs)

    // Provide sessions, sidebarRight & layout via independent child fibers so each can dispose & reload (HMR)
    const sessionsPlugin = (c: Context) => {
      provideSvc(c, 'sessions', fakeSessions)
    }
    const sidebarRightPlugin = (c: Context) => {
      provideSvc(c, 'sidebarRight', {
        mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
        openTab: () => {},
        openResource: () => {},
        float: () => {},
        dock: () => {},
      })
    }
    const layoutPlugin = (c: Context) => {
      provideSvc(c, 'layout', { selectPanel: () => { layoutSelectCalls += 1 } })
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

    // 0) Defensive browser error relay path when the host command is absent (e.g. host half failed to load):
    //    first error sends once, subsequent errors past the 1s throttle skip futile RPCs while keeping __DSH_COMPANY_ERRORS__.
    vi.useFakeTimers()
    try {
      window.dispatchEvent(new ErrorEvent('error', { message: 'prod-unregistered-diag-1' }))
      await Promise.resolve()
      await Promise.resolve()
      expect(executedCommands.length).toBe(1)
      expect(executedCommands[0]).toContain('/company-diagnostics client-error ')
      vi.advanceTimersByTime(1200)
      window.dispatchEvent(new ErrorEvent('error', { message: 'prod-unregistered-diag-2' }))
      await Promise.resolve()
      await Promise.resolve()
      expect(executedCommands.length).toBe(1)
    } finally {
      vi.useRealTimers()
    }

    // 0b) Trigger client/index.ts onComposedError across ring-present, errorReporter-fallback, and console.warn-fallback
    const heroInjected = realSlots.entries('conversation.hero.agentPreset')[0]?.inject?.('s1') as { load?: () => Promise<void> } | undefined
    await heroInjected?.load?.()
    const savedRing: unknown = Reflect.get(window, '__DSH_COMPANY_ERRORS__')
    Reflect.deleteProperty(window, '__DSH_COMPANY_ERRORS__')
    await heroInjected?.load?.()
    Reflect.set(window, '__DSH_COMPANY_ERRORS__', savedRing)
    fakeRemote.agentPresets.composed.mockRejectedValueOnce('composed string boom')
    await heroInjected?.load?.()

    // 1) Dispose sidebarRight ONLY while companyClient stays active: scoped effects MUST clean up!
    await srFiber1.dispose()
    expect(userTextRules.size, 'userText rules must dispose when sidebarRight unloads').toBe(0)
    expect(resourceProtocols.size, 'company-motion/role protocols must dispose when sidebarRight unloads').toBe(0)
    expect(realSlots.entries('sidebar.session.row.hover').length, 'session hover slot must dispose when sidebarRight unloads').toBe(0)
    expect(
      realSlots.entries('sidebar.workspaces.session.menu.item').filter(e => e.options.id === SESSION_HQ_MENU_ID).length,
      'sidebarRight-scoped session menu slot must dispose when sidebarRight unloads',
    ).toBe(0)
    expect(
      realSlots.entries('settings.action').filter(e => e.options.id === 'open-document').length,
      'slot-only Layer 0 open-document shadow stays mounted across sidebarRight reload',
    ).toBe(1)

    // Re-provide sidebarRight: MUST re-register cleanly with ZERO duplicate-registration errors!
    const srFiber2 = await root.plugin(sidebarRightPlugin)
    expect(userTextRules.size).toBe(2)
    expect(resourceProtocols.size).toBe(2)
    expect(realSlots.entries('sidebar.session.row.hover').length).toBe(1)
    expect(realSlots.entries('sidebar.workspaces.session.menu.item').filter(e => e.options.id === SESSION_HQ_MENU_ID).length).toBe(1)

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

  coexistClientTest('owns company-role default slot after settings exit and shadows 2 live upstream controls via priority -1 with clean HMR restore', async ({ mock, start }) => {
    await withOpenInAppFetchStub(async () => {
      mock.load({
        unary: {
          'workspaceFiles/read': ok({ text: '', eof: true }),
        },
      })
      const client = await start()

      const loaderNames = [...client.ctx.loader.entries()].map(e => e.options.name)
      expect(loaderNames).not.toContain('@deepseek-ai/dsh-client-ui-agent-preset')
      expect(loaderNames).not.toContain('@deepseek-ai/dsh-client-ui-agent-team')
      expect(loaderNames).toContain('@deepseek-ai/dsh-client-ui-settings-general')
      expect(loaderNames).toContain('@deepseek-ai/dsh-client-ui-open-in-app')
      expect(loaderNames).toContain('@deepseek-ai/dsh-client-ui-workspace')
      expect(loaderNames).toContain('dsh-company-pack')

      const slots = client.ctx.get('slots') as SlotsLike
      expect(slots.entries('conversation.hero.agentPreset')[0]?.locale).toBe(COMPANY_NS)
      expect(slots.entries('conversation.session.header.actions').filter(e => e.options.id === 'agent-preset')[0]?.locale).toBe(COMPANY_NS)

      // The old settings.section company-role entry is gone; the compact default-role selector lives in HQ.
      expect(slots.entries('settings.section').filter(e => e.options.id === 'agent-presets')).toHaveLength(0)
      expect(slots.entries('company.hq.roles.default').filter(e => e.locale === COMPANY_NS)).toHaveLength(1)

      // Layer 0 priority -1 shadows lead upstream priority 0 entries across settings while leaving right-bar document open-in-app
      // untouched; retired dead shadows (#3 open-in-app header & #4 session-id menu, moved to ctx.contextMenus in 0.2.2) are omitted.
      expect(slots.entries('settings.action').filter(e => e.options.id === 'open-document')[0]?.locale).toBe(COMPANY_NS)
      expect(slots.entries('settings.general.group.display.item').filter(e => e.options.id === 'developer-tools')[0]?.locale).toBe(COMPANY_NS)
      expect(slots.entries('conversation.session.header.utilities').filter(e => e.options.id === 'open-in-app')).toHaveLength(0)
      expect(slots.entries('sidebar.workspaces.session.menu.item').filter(e => e.options.id === 'session-id')).toHaveLength(0)
      expect(slots.entries('sidebar.right.tab.document.actions').filter(e => e.options.id === 'open-in-app' && e.locale !== COMPANY_NS).length).toBeGreaterThanOrEqual(1)
      const docAction = slots.entries('sidebar.right.tab.document.actions').find(e => e.locale === COMPANY_NS)
      const docInjected = docAction?.inject?.('s1') as { openCultivation?: (context?: { filePath?: string }) => void } | undefined
      docInjected?.openCultivation?.({ filePath: '/ws/.dsh-company/deliverables/2026-01-01-x/final.md' })

      // Two-half HMR: unload company pack ONLY -> company entries vanish AND upstream controls resurface cleanly.
      await client.unload('dsh-company-pack')
      const countsAfterUnload = companySlotCounts(slots)
      expect(countsAfterUnload.heroPresetSeat).toBe(0)
      expect(countsAfterUnload.headerPresetLabel).toBe(0)
      expect(countsAfterUnload.hqRoleDefault).toBe(0)
      expect(countsAfterUnload.layer0Shadows).toBe(0)
      expect(slots.entries('settings.action').filter(e => e.options.id === 'open-document' && e.locale === COMPANY_NS)).toHaveLength(0)
      expect(slots.entries('settings.general.group.display.item').filter(e => e.options.id === 'developer-tools')).toHaveLength(1)

      // Reload company pack -> curated picker and both Layer 0 shadows restore cleanly at index 0.
      await client.ctx.plugin(companyClient)
      expect(slots.entries('settings.section').filter(e => e.options.id === 'agent-presets')).toHaveLength(0)
      expect(slots.entries('company.hq.roles.default').filter(e => e.locale === COMPANY_NS)).toHaveLength(1)
      expect(slots.entries('settings.action').filter(e => e.options.id === 'open-document')[0]?.locale).toBe(COMPANY_NS)
      expect(slots.entries('settings.general.group.display.item').filter(e => e.options.id === 'developer-tools')[0]?.locale).toBe(COMPANY_NS)
    })
  })

  // 负例留证 2026-12-07：BUG-595 —— client/index.ts 给 RoleProfileTab 注入的 startRoleSession 丢弃 workspaceId 且无零工作区守卫 ⇒ 零工作区清空主视图、
  // 多工作区在错误工作区开会；本用例红；按 sessionId 反查 workspaceId 并加零工作区守卫后绿。
  clientTest('BUG-595：RoleProfileTab startRoleSession 按 sessionId 解析 workspaceId 并在零工作区时拒绝清空主视图', async ({ mock, start }) => {
    mock.load({ unary: { 'workspaceFiles/read': ok({ text: '', eof: true }) } })
    const client = await start()

    const startSessionSpy = vi.fn()
    const selectPanelSpy = vi.fn()
    const uiWorkspace = client.ctx.get('uiWorkspace') as { startSession: (...args: unknown[]) => unknown }
    const origStart = uiWorkspace.startSession
    uiWorkspace.startSession = startSessionSpy
    const layout = client.ctx.get('layout') as { selectPanel: (...args: unknown[]) => unknown }
    const origSelect = layout.selectPanel
    layout.selectPanel = selectPanelSpy

    const workspaces = client.ctx.get('workspaces') as {
      list: { getSnapshot: () => { items?: readonly { workspaceId: string; sessionIds: readonly string[] }[] } }
    } | undefined
    const origGetSnap = workspaces?.list.getSnapshot
    let fakeItems: readonly { workspaceId: string; sessionIds: readonly string[] }[] = []
    if (workspaces?.list !== undefined) {
      workspaces.list.getSnapshot = () => ({ items: fakeItems })
    }

    try {
      const slots = client.ctx.get('slots') as SlotsLike
      const roleEntry = slots.entries('sidebar.right.pane.tab').find(e => e.options.key === ROLE_TAB_ID)
      expect(roleEntry?.inject).toBeTypeOf('function')
      const injected = roleEntry!.inject!() as {
        startRoleSession: (roleId: string, sessionId?: string) => void
        closeRightbar?: () => void
      }

      // 1) 零工作区时拦截：不得调用 startSession 也不得先清主视图
      fakeItems = []
      injected.startRoleSession('cfo', 's-none')
      expect(startSessionSpy).not.toHaveBeenCalled()
      expect(selectPanelSpy).not.toHaveBeenCalled()

      // 2) 多工作区时按 sessionId 精准解析对应 workspaceId
      fakeItems = [
        { workspaceId: 'ws-1', sessionIds: ['s-1'] },
        { workspaceId: 'ws-2', sessionIds: ['s-2'] },
      ]
      injected.startRoleSession('cfo', 's-2')
      expect(startSessionSpy).toHaveBeenCalledWith('ws-2', { agentPreset: 'cfo' })
      expect(injected.closeRightbar).toBeTypeOf('function')
      expect(() => injected.closeRightbar?.()).not.toThrow()
    } finally {
      uiWorkspace.startSession = origStart
      layout.selectPanel = origSelect
      if (workspaces?.list !== undefined && origGetSnap !== undefined) {
        workspaces.list.getSnapshot = origGetSnap
      }
    }
  })

  waterfallCoexistTest('preserves live approval attention across real web-app mount order when upstream ui-approval short-circuits remote.$on, and cleans up guide chain on HMR', async ({ mock, start }) => {
    const names = WATERFALL_COEXIST_ROSTER.rows.map(row => row.name)
    const companyIdx = names.indexOf('dsh-company-pack')
    expect(companyIdx).toBeGreaterThan(-1)
    for (const upstreamPkg of [
      '@deepseek-ai/dsh-client-ui-sidebar-right',
      '@deepseek-ai/dsh-client-ui-approval',
      '@deepseek-ai/dsh-client-ui-user-questions',
    ] as const) {
      const idx = names.indexOf(upstreamPkg)
      expect(idx, `${upstreamPkg} must load in real mount-order roster`).toBeGreaterThan(-1)
      expect(idx, `${upstreamPkg} must mount before dsh-company-pack`).toBeLessThan(companyIdx)
    }

    const wfSessionId = 'wf-order-session' as SessionId
    mock.load({
      unary: {
        'workspaceFiles/read': ok({ text: '', eof: true }),
        '$events/result': ok(undefined),
      },
    })
    const client = await start()

    const slots = client.ctx.get('slots') as SlotsLike
    const headerAttentionEntry = slots.entries('conversation.session.header.utilities')
      .find(e => e.options.id === S1_CLIENT_SURFACE_IDS.headerAttention)
    expect(headerAttentionEntry?.inject).toBeTypeOf('function')
    const injectedAttention = headerAttentionEntry!.inject!() as {
      readonly hooks: {
        readonly attentionItems: {
          readonly getSnapshot: () => readonly {
            readonly kind: string
            readonly jumpTo: string
            readonly callId?: string | undefined
          }[]
        }
      }
    }

    // 真实 $events approval/request 瀑布被先挂载的 ui-approval 短路后，公司待办观察者仍能经 uiSession.sessionStatus 实时入账并随 cancel 销账（BUG-597）
    mock.streams.push('$events', {
      type: 'waterfall',
      event: 'approval/request',
      eventId: 'evt-wf-approval-1',
      agentId: wfSessionId,
      request: {
        toolName: 'request_signoff',
        callId: 'call-wf-1',
        reason: 'Approve launch budget',
      },
    })
    await mock.streams.drained('$events')
    await client.flush()

    const uiSession = client.ctx.get('uiSession') as {
      readonly sessionStatus: {
        readonly getSnapshot: () => ReadonlyMap<string, { readonly pendingInteraction?: { readonly kind?: string } }>
      }
    }
    await vi.waitFor(() => {
      const status = uiSession.sessionStatus.getSnapshot().get(wfSessionId)
      expect(status?.pendingInteraction?.kind).toBe('approval')
      const items = injectedAttention.hooks.attentionItems.getSnapshot()
      expect(items).toHaveLength(1)
      expect(items[0]).toMatchObject({
        kind: 'approval',
        jumpTo: wfSessionId,
        callId: 'call-wf-1',
      })
    })

    mock.streams.push('$events', {
      type: 'cancel',
      eventId: 'evt-wf-approval-1',
    })
    await mock.streams.drained('$events')
    await client.flush()

    await vi.waitFor(() => {
      expect(injectedAttention.hooks.attentionItems.getSnapshot()).toHaveLength(0)
    })

    // 真实 ui-sidebar-right 先挂载时，sidebar.right.tab.guide chain 保留公司条目，且两半 HMR 卸载与重载零残留（BUG-593）
    expect(slots.entries('sidebar.right.tab.guide').filter(e => e.locale === COMPANY_NS)).toHaveLength(1)
    await client.unload('dsh-company-pack')
    expect(slots.entries('sidebar.right.tab.guide').filter(e => e.locale === COMPANY_NS)).toHaveLength(0)
    await client.ctx.plugin(companyClient)
    expect(slots.entries('sidebar.right.tab.guide').filter(e => e.locale === COMPANY_NS)).toHaveLength(1)
  })

  // 负例留证 2026-12-07：BUG-610 —— registerSidebarIdentity 未设 priority:-1 且 cordis.patch.yml 未禁用 ui-brand-official ⇒ 与 priority:0
  // 官方品牌槽同优先级撞车抛错；设置 priority:-1 且禁用后绿。
  it('BUG-610：registerSidebarIdentity 以 priority:-1 安全压过 priority:0 官方品牌槽且 dispose 恢复两半', async () => {
    const root = new Context()
    await root.plugin(SlotRegistry)
    const realSlots = realSlotsOf(root)
    const disposeDecl = realSlots.register({
      name: 'root',
      children: {
        'sidebar.brand.mark': { kind: 'single', scope: 'global' },
        'sidebar.brand.name': { kind: 'single', scope: 'global' },
        'conversation.hero.brand.mark': { kind: 'single', scope: 'global' },
        'sidebar.session.row.leading': { kind: 'multi', scope: 'global' },
      },
    }, () => null)
    const OfficialMark = () => null
    const OfficialName = () => null
    realSlots.register({ name: 'sidebar.brand.mark', priority: 0 }, OfficialMark)
    realSlots.register({ name: 'sidebar.brand.name', priority: 0 }, OfficialName)

    const fakeLocale = {
      register: () => () => {},
      bind: () => (key: string) => key,
      setLocale: () => {},
    }
    const fakeSessions = {
      list: {
        getSnapshot: () => ({ byId: { s1: { id: 's1', retainedBy: { mainView: 1 }, title: 'T1' } } }),
        subscribe: () => () => {},
      },
      binding: () => undefined,
    }
    const fakeRemote = {
      session: { page: async () => ({ ok: true, value: { events: [], cursor: 0 } }) },
      commands: { execute: async () => ({ ok: true, value: { result: { kind: 'success', text: '' } } }) },
      workspaceFiles: { read: async () => ({ ok: true, text: '', eof: true }) },
    }
    root.provide('locale', fakeLocale)
    root.provide('sessions', fakeSessions)
    root.provide('remote', fakeRemote)
    root.provide('remote.workspaceFiles', fakeRemote.workspaceFiles)
    root.provide('approval', {})
    root.provide('commands', {})
    root.provide('tools', {})
    root.provide('workspaceRegistry', {})

    try {
      const fiber = await root.plugin(companyClient)
      const markEntries = realSlots.entries('sidebar.brand.mark')
      const nameEntries = realSlots.entries('sidebar.brand.name')
      expect(markEntries.some(e => e.locale === COMPANY_NS && e.options.priority === -1)).toBe(true)
      expect(nameEntries.some(e => e.locale === COMPANY_NS && e.options.priority === -1)).toBe(true)
      await fiber.dispose()
      expect(realSlots.entries('sidebar.brand.mark')).toHaveLength(1)
      expect(realSlots.entries('sidebar.brand.name')).toHaveLength(1)
    } finally {
      disposeDecl()
      await root.fiber.dispose()
    }
  })

  // 负例留证 2026-12-07：BUG-612 —— registerTitle 仅同步改 document.title 且卸载不清 dataset.wkRole ⇒ DocumentTitle 异步覆写后丢【CEO】、
  // 卸载残留 data-wk-role；接入标题守护 observer 与清理后绿。
  it('BUG-612：上游异步覆写 document.title 时守住【角色】前缀，且卸载清干净 dataset.wkRole 与标题', async () => {
    const titleEl = document.querySelector('title') ?? document.head.appendChild(document.createElement('title'))
    document.title = 'Local Build'
    const root = new Context()
    await root.plugin(SlotRegistry)
    const listeners = new Set<() => void>()
    const snapshot = {
      byId: { s1: { id: 's1', retainedBy: { mainView: 1 }, title: 'Q4 预算', projectionValues: { agentPreset: 'ceo' } } },
    }
    root.provide('locale', {
      register: () => () => {},
      bind: (ns: string) => (key: string, params?: Record<string, string>) => {
        if (ns === COMPANY_NS && key === 'window.roleTitle') return `【${params?.short ?? ''}】${params?.title ?? ''}`
        if (ns === COMPANY_NS && key === 'role.short.ceo') return 'CEO'
        return key
      },
      setLocale: () => {},
    })
    root.provide('sessions', {
      list: {
        getSnapshot: () => snapshot,
        subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
      },
      binding: () => undefined,
    })
    root.provide('remote', {
      session: { page: async () => ({ ok: true, value: { events: [], cursor: 0 } }) },
      commands: { execute: async () => ({ ok: true, value: { result: { kind: 'success', text: '' } } }) },
      workspaceFiles: { read: async () => ({ ok: true, text: '', eof: true }) },
    })

    try {
      const fiber = await root.plugin(companyClient)
      expect(document.title).toBe('【CEO】Q4 预算')
      expect(document.documentElement.dataset.wkRole).toBe('ceo')

      // Simulate DSH 0.2.2 DocumentTitle useEffect overwriting document.title asynchronously
      titleEl.textContent = 'Q4 预算 — Local Build'
      document.title = 'Q4 预算 — Local Build'
      await Promise.resolve()
      await new Promise(resolve => setTimeout(resolve, 10))
      expect(document.title).toBe('【CEO】Q4 预算')

      await fiber.dispose()
      expect(document.documentElement.dataset.wkRole).toBeUndefined()
      expect(document.title).toBe('Local Build')
    } finally {
      await root.fiber.dispose()
    }
  })

  // 负例留证 2026-12-07：dev-tab-diag × BUG-612 —— @dsh-dev/tab-diag 的 titleObserver 强制加 `[dev:<port>] ` 前缀，
  // registerTitle 的 observer 强制去掉前缀重写 `【CEO】...` ⇒ 双方在微任务队里无限 ping-pong 互改；
  // registerTitle 识别并保留 `[dev:<port>] ` 前缀后收敛（写次数 <= 3，终值 `[dev:59251] 【CEO】Q4 预算`）。
  it('BUG-612：与 @dsh-dev/tab-diag 的 [dev:<port>] 标题前缀共存有限收敛（零 MutationObserver 无限互改）', async () => {
    const titleEl = document.querySelector('title') ?? document.head.appendChild(document.createElement('title'))
    document.title = '[dev:59251] Local Build'
    const root = new Context()
    await root.plugin(SlotRegistry)
    const snapshot = {
      byId: { s1: { id: 's1', retainedBy: { mainView: 1 }, title: 'Q4 预算', projectionValues: { agentPreset: 'ceo' } } },
    }
    root.provide('locale', {
      register: () => () => {},
      bind: (ns: string) => (key: string, params?: Record<string, string>) => {
        if (ns === COMPANY_NS && key === 'window.roleTitle') return `【${params?.short ?? ''}】${params?.title ?? ''}`
        if (ns === COMPANY_NS && key === 'role.short.ceo') return 'CEO'
        return key
      },
      setLocale: () => {},
    })
    root.provide('sessions', {
      list: {
        getSnapshot: () => snapshot,
        subscribe: () => () => {},
      },
      binding: () => undefined,
    })
    root.provide('remote', {
      session: { page: async () => ({ ok: true, value: { events: [], cursor: 0 } }) },
      commands: { execute: async () => ({ ok: true, value: { result: { kind: 'success', text: '' } } }) },
      workspaceFiles: { read: async () => ({ ok: true, text: '', eof: true }) },
    })

    // Simulate dev-tab-diag ensureTitleTag MutationObserver on <title>
    let titleMutations = 0
    const devDiagObserver = new MutationObserver(() => {
      if (titleMutations >= 25) return
      const tag = '[dev:59251]'
      if (document.title !== tag && !document.title.startsWith(`${tag} `)) {
        titleMutations += 1
        const cleaned = document.title.replace(/^\[dev:[^\]]+\]\s*/u, '')
        document.title = cleaned ? `${tag} ${cleaned}` : tag
      }
    })
    devDiagObserver.observe(titleEl, { childList: true, characterData: true, subtree: true })

    try {
      const fiber = await root.plugin(companyClient)
      await Promise.resolve()
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(document.title).toBe('[dev:59251] 【CEO】Q4 预算')
      expect(titleMutations).toBeLessThan(5)

      // Even if upstream DocumentTitle overwrites without prefix, both observers converge cleanly
      titleEl.textContent = 'Q4 预算 — Local Build'
      document.title = 'Q4 预算 — Local Build'
      await Promise.resolve()
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(document.title).toBe('[dev:59251] 【CEO】Q4 预算')
      expect(titleMutations).toBeLessThan(5)

      await fiber.dispose()
      expect(document.title).toBe('[dev:59251] Local Build')
    } finally {
      devDiagObserver.disconnect()
      await root.fiber.dispose()
    }
  })

  // 负例留证 2026-12-23：BUG-1105 —— registerSidebarIdentity 切盘在途期间未立即重置 identityStore / viewerSeatsStore。
  it('BUG-1105：切换工作区在途期间立即重置 identityStore 与 viewerSeatsStore，不泄漏上一盘品牌或席位路由', async () => {
    const root = new Context()
    await root.plugin(SlotRegistry)
    const realSlots = realSlotsOf(root)
    const disposeDecl = realSlots.register({
      name: 'root',
      children: {
        'sidebar.brand.mark': { kind: 'single', scope: 'global' },
        'sidebar.brand.name': { kind: 'single', scope: 'global' },
        'conversation.hero.brand.mark': { kind: 'single', scope: 'global' },
        'sidebar.session.row.leading': { kind: 'multi', scope: 'global' },
        'shell.overlay': { kind: 'multi', scope: 'global' },
      },
    }, () => null)
    const listeners = new Set<() => void>()
    let snapshot: { byId: Record<string, unknown> } = {
      byId: { s1: { id: 's1', cwd: '/ws-a', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } } },
    }
    root.provide('locale', {
      register: () => () => {},
      bind: () => (key: string) => key,
      setLocale: () => {},
    })
    root.provide('sessions', {
      list: {
        getSnapshot: () => snapshot,
        subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
      },
      binding: () => undefined,
    })
    let hangB = false
    const workspaceFiles = {
      read: async (sid: string, path: string) => {
        if (hangB || sid === 's2') return await new Promise(() => {})
        if (path.endsWith('company.md')) {
          return { ok: true, value: { text: '---\ncompany: AlphaCorp\nproductName: AlphaDesk\n---\n', eof: true } }
        }
        return { ok: true, value: { text: JSON.stringify({ enabled: true, self: 'cfo', seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:4100' } } }), eof: true } }
      },
    }
    const fakeRemote = {
      session: { page: async () => ({ ok: true, value: { events: [], cursor: 0 } }) },
      commands: { execute: async () => ({ ok: true, value: { result: { kind: 'success', text: '' } } }) },
      workspaceFiles,
    }
    root.provide('remote', fakeRemote)
    root.provide('remote.workspaceFiles', workspaceFiles)
    root.provide('remote.commands', fakeRemote.commands)
    root.provide('remote.session', fakeRemote.session)
    root.provide('approval', {})
    root.provide('commands', {})
    root.provide('tools', {})
    root.provide('workspaceRegistry', {})
    try {
      const fiber = await root.plugin(companyClient)
      await Promise.resolve()
      await new Promise(resolve => setTimeout(resolve, 25))
      const heroEntry = realSlots.entries('sidebar.brand.name').find(e => e.locale === COMPANY_NS)
      const injected = heroEntry?.inject?.() as {
        readonly identityStore?: { get: () => { readonly company: string; readonly productName: string } }
      } | undefined
      expect(injected?.identityStore?.get().company).toBe('AlphaCorp')

      const overlayEntry = realSlots.entries('shell.overlay')
        .find(e => e.locale === COMPANY_NS && e.options.id === S1_CLIENT_SURFACE_IDS.inlineCoachingOverlay)
      const overlayInjected = overlayEntry?.inject?.() as {
        readonly viewerSeatsStore?: { get: () => { readonly primarySeat: string; readonly remoteSeats: readonly string[] } }
      } | undefined
      expect(overlayInjected?.viewerSeatsStore?.get().primarySeat).toBe('cfo')

      hangB = true
      snapshot = {
        byId: { s2: { id: 's2', cwd: '/ws-b', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } } },
      }
      for (const fn of listeners) fn()
      expect(injected?.identityStore?.get().company).not.toBe('AlphaCorp')
      expect(overlayInjected?.viewerSeatsStore?.get().primarySeat).not.toBe('cfo')
      await fiber.dispose()
    } finally {
      disposeDecl()
      await root.fiber.dispose()
    }
  })
})

describe('client index errorText helper（coverage）', () => {
  it('Error / string / {message} / 普通对象 / 不可序列化对象 → 可读文本', () => {
    expect(errorText(new Error('boom'))).toBe('boom')
    expect(errorText('plain')).toBe('plain')
    expect(errorText({ message: 'msg-obj' })).toBe('msg-obj')
    expect(errorText({ a: 1 })).toBe('{"a":1}')
    const circular: { self?: unknown } = {}
    circular.self = circular
    expect(errorText(circular)).toMatch(/circular/i)
    expect(errorText({ toJSON: () => { throw 'stringly' } })).toBe('unknown error')
  })
})
