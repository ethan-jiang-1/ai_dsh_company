// @vitest-environment happy-dom
/** Whole-client composition evidence for the company pack browser half.
 *
 * Boots the production `bootClient` over the real web-profile bundle roster
 * (dsh-base + dsh-web-app + dsh-company-pack, composed by bundleRoster the way
 * the profile launcher composes patch layers) with the pack's dependency cone,
 * then asserts the actual `apply` surface: the three cohesive company tabs, the
 * three keyed slot groups, and the instance guard's fiber-owned heartbeat —
 * including their removal on unload and return on reload. Remote endpoints are
 * answered by the tier's RemoteMock (network boundary only; real composition
 * everywhere else). */
import { act, createElement, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, vi } from 'vitest'
import { frames, ok } from '@deepseek-ai/dsh-remote-mock'
import { bundleRoster, WEB_PROFILE_BUNDLES } from '@deepseek-ai/dsh-client-test-runtime/assembly/bundle-roster'
import { createClientTest } from '@deepseek-ai/dsh-client-test-runtime/assembly'
// 源码面供本包 client 行（tier 的 provide 机制）：动态 import 走 exports 落到 tsdown 的 CJS
// 构建产物会炸；provide 与根仓「vitest 一律走 src 源码面」纪律一致，模块本体仍是生产实现。
// 负例留证 2026-11-23：把 registerSidebarIdentity 的 sessions.list 订阅去掉改回一次性 void loadIdentity() ⇒ BUG-341 冷启动用例红；还原 ⇒ 绿。BUG-341
// 负例留证 2026-12-04：client/index.ts openCultivation 漏传 archivedSessionIdsFromContext(ctx) ⇒ 仅余已归档会话时仍发孤立意图，BUG-469 红；对齐后绿。BUG-469
import * as companyClient from '../../packages/company-pack/src/client/index.ts'
import type { CompanyIdentityStore } from '../../packages/company-pack/src/client/contract/company-identity.ts'
import { HEARTBEAT_KEY } from '../../packages/company-pack/src/client/wiring/instance-guard.ts'
import { COMPANY_NS, en as companyEn, zh as companyZh } from '../../packages/company-pack/src/client/locales.ts'
import { DELEGATION_TOOL_KEYS } from '../../packages/company-pack/src/client/wiring/delegation-keys.ts'
import { TEAM_TOOL_KEYS } from '../../packages/company-pack/src/client/ui/TeamToolCard.tsx'
import { S1_CLIENT_SURFACE_IDS, S1_TOOL_KEYS } from '../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { COMPANY_SHORTCUT_IDS } from '../../packages/company-pack/src/client/ux/company-triggers-shortcuts.ts'
import { COMPANY_HQ_PANEL_ID } from '../../packages/company-pack/src/client/ux/company-hq.tsx'
import { COMPANY_TURN_TAIL_ID } from '../../packages/company-pack/src/client/ux/company-turn-tail.tsx'
import { MOTION_TAB_ID, ROLE_TAB_ID } from '../../packages/company-pack/src/client/ux/company-resources.tsx'
import { COMPANY_REQ_RULE_ID, COMPANY_ROLE_RULE_ID } from '../../packages/company-pack/src/client/ux/company-user-text.tsx'
import { SESSION_CULTIVATE_MENU_ID, SESSION_HQ_MENU_ID, SESSION_PULSE_HOVER_ID } from '../../packages/company-pack/src/client/ux/session-chrome.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The web profile's browser roster with the company pack as an extra bundle layer. */
const roster = bundleRoster(
  [...WEB_PROFILE_BUNDLES, 'dsh-company-pack'],
  undefined,
  { get: (name: string) => name === 'profileContext' ? { name: 'web' } : undefined },
).closure(['dsh-company-pack'])

const COMPANY_TAB_IDS = [
  'dsh-company-pack/ops',
  'dsh-company-pack/archive',
] as const

const ALL_COMPANY_TAB_IDS = [
  ...COMPANY_TAB_IDS,
  MOTION_TAB_ID,
  ROLE_TAB_ID,
] as const

/**
 * `sidebarRightTabs` 类型注册的完整清单（= 有 pane 槽位的四个）。
 *
 * 2026-12-10（BUG-668）：本包**不再注册任何 `subagentchat` 的 kind 定义**——早先为修标题用
 * `extension` 接管该 kind，但上游契约是整体接管（body 也按接管者 id 取 entry）⇒ 页签正文空白。
 * 现在标题改在 `sidebar.right.pane.tab.title` 座位按上游 builtin id 注册（见 `ALL_COMPANY_SLOTS`
 * 的 `sidebar.right.pane.tab.title` 计数），kind 注册面回到四个 hub 页签。
 */
const ALL_COMPANY_TAB_TYPES = [
  ...COMPANY_TAB_IDS,
  MOTION_TAB_ID,
  ROLE_TAB_ID,
] as const

const COMPANY_SLOTS = [
  'sidebar.right.pane.tab',
  'sidebar.right.pane.tab.title',
  'sidebar.right.tab.guide.entry',
] as const

const HEARTBEATS = HEARTBEAT_KEY

interface TabsRegistry { entries(): ReadonlyArray<{ id: string }> }
interface StoredSlotEntry {
  component: ComponentType<Record<string, unknown>>
  options: { key?: string; id?: string; priority?: number }
  inject?: ((...args: unknown[]) => Record<string, unknown>) | undefined
  select?: ((...args: unknown[]) => unknown) | undefined
  locale?: string | undefined
}
interface SlotsRegistry { entries(key: string): ReadonlyArray<StoredSlotEntry> }
/** 本用例只消费会话服务的两条测试面（真 roster 里 `sessions` 的真实类型含更多成员）。 */
interface SessionsFace {
  handleSessionAdded(session: {
    readonly sessionId: string
    readonly cwd: string
    readonly running: boolean
    readonly blank: boolean
    readonly updatedAt: number
  }): void
  retain(id: string, info: { readonly source: string }): { release(): void }
}

/** 结构收窄：只读地断言某个服务对象具备会话面（避免 `as unknown as`，R3 棘轮）。 */
function asSessionsFace(value: unknown): SessionsFace | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  return value as SessionsFace
}

/** 选区交互注册表的最小读面（真 `uiConversation.interactions`）。 */
interface TextInteractionsFace {
  readonly interactions: {
    entries(): ReadonlyArray<{ readonly id: string }>
    dispatch(sessionId: string, gesture: unknown): string | null
  }
}


/** The tab registration injects `remote.workspaceFiles`; the tier's namespace
 * derivation needs a mock rule with that URL prefix (real browser: the dropped
 * api-remotes row provides the generated client). Unused by registration itself. */
function declareWorkspaceFilesNamespace(mock: { load(rules: unknown): unknown }): void {
  mock.load({ unary: { 'workspaceFiles/read': ok({ ok: true, value: { text: '' } }) } })
}

const test = createClientTest({ roster, provide: { 'dsh-company-pack': companyClient } })

/**
 * BUG-669 专用 roster：把官方 `@deepseek-ai/dsh-message-quotes` 也纳入闭包。
 *
 * 默认 `roster.closure(['dsh-company-pack'])` 只带本包需要的行，`message-quotes` 被裁掉；
 * 而「同 key 影子 + 官方 `quote` 先 open 胜出」正是本卡要钉的组合事实，必须把它拉进来。
 */
const rosterWithQuotes = bundleRoster(
  [...WEB_PROFILE_BUNDLES, 'dsh-company-pack'],
  undefined,
  { get: (name: string) => name === 'profileContext' ? { name: 'web' } : undefined },
).closure(['dsh-company-pack', '@deepseek-ai/dsh-message-quotes'])
const quotesTest = createClientTest({ roster: rosterWithQuotes, provide: { 'dsh-company-pack': companyClient } })

describe('company client apply through the whole-client tier', () => {
  test('boots the pack row and registers the three company hubs with keyed slots（含 BUG-544 工坊选项透传）', async ({ mock, start }) => {
    declareWorkspaceFilesNamespace(mock)
    // A1：setLocale 会写 settings/mutate；给 mock 一个最小 namespace view，避免 unmatched。
    mock.load({
      unary: {
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'zh' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
    })
    const client = await start()

    const entry = [...client.ctx.loader.entries()].find(e => e.options.name === 'dsh-company-pack')
    expect(entry?.fiber, 'the company row imported and activated').toBeDefined()

    // A1：locale 服务在真 web roster 里组合成功，且 company 字典可切换。
    const locale = client.ctx.get('locale') as {
      bind(ns: string): (key: string) => string
      setLocale(id: string): void
    } | undefined
    expect(locale, 'locale service composed by the roster').toBeDefined()
    locale!.setLocale('zh')
    expect(locale!.bind('company')('brand.name')).toBe(companyZh['brand.name'])
    locale!.setLocale('en')
    expect(locale!.bind('company')('brand.name')).toBe(companyEn['brand.name'])

    const tabs = client.ctx.get('sidebarRightTabs')
    expect(tabs, 'sidebarRightTabs service composed by the roster').toBeDefined()
    const registered = (tabs as TabsRegistry).entries()
      .map(definition => definition.id)
      .filter(id => id.startsWith('dsh-company-pack/'))
    expect(registered).toEqual([...ALL_COMPANY_TAB_TYPES])

    const slots = client.ctx.get('slots')
    expect(slots, 'slots service composed by the roster').toBeDefined()
    for (const slot of COMPANY_SLOTS) {
      const keys = (slots as SlotsRegistry)
        .entries(slot)
        .map(stored => stored.options.key)
        .filter((key): key is string => typeof key === 'string' && key.startsWith('dsh-company-pack/'))
      expect(keys).toEqual(slot === 'sidebar.right.tab.guide.entry' ? [...COMPANY_TAB_IDS] : [...ALL_COMPANY_TAB_IDS])
    }

    // W2 语义芯片、会话悬停脉搏与会话菜单项均成功注册
    expect((slots as SlotsRegistry).entries('conversation.user.text.node').map(s => s.options.key)).toEqual(
      expect.arrayContaining([COMPANY_ROLE_RULE_ID, COMPANY_REQ_RULE_ID]),
    )
    expect((slots as SlotsRegistry).entries('sidebar.session.row.hover').map(s => s.options.id)).toContain(SESSION_PULSE_HOVER_ID)
    expect((slots as SlotsRegistry).entries('sidebar.workspaces.session.menu.item').map(s => s.options.id)).toContain(SESSION_HQ_MENU_ID)
    expect((slots as SlotsRegistry).entries('sidebar.workspaces.session.menu.item').map(s => s.options.id)).not.toContain(SESSION_CULTIVATE_MENU_ID)

    // S1 / W1 / V6.5 Slice 1 原生扩展槽（Hero 模板、footerStatus、ComposerStatusPill 均已卸载归还纯净壳层）
    expect((slots as SlotsRegistry).entries('shell.overlay').map(s => s.options.id)).toContain(S1_CLIENT_SURFACE_IDS.toastOverlay)
    expect((slots as SlotsRegistry).entries('conversation.session.header.utilities').map(s => s.options.id)).toContain(S1_CLIENT_SURFACE_IDS.headerAttention)
    // DSH 0.2.2 / D3: header open-in-app & sidebar session-id moved to additive-only ctx.contextMenus and are retired here
    // (live settings.action/open-document & settings.general.item/developer-tools shadows are proved in coexistClientTest).
    expect((slots as SlotsRegistry).entries('conversation.session.header.utilities').map(s => s.options.id)).not.toContain('open-in-app')
    expect((slots as SlotsRegistry).entries('sidebar.workspaces.session.menu.item').map(s => s.options.id)).not.toContain('session-id')
    expect((slots as SlotsRegistry).entries('conversation.hero.options').filter(s => s.locale === 'company')).toHaveLength(0)
    expect((slots as SlotsRegistry).entries('conversation.input.left').map(s => s.options.id)).toContain(S1_CLIENT_SURFACE_IDS.motionDock)
    expect((slots as SlotsRegistry).entries('conversation.composer.dock').map(s => s.options.id)).not.toContain(S1_CLIENT_SURFACE_IDS.composerDock)
    expect((slots as SlotsRegistry).entries('conversation.chat.assistant-actions').map(s => s.options.id)).toContain(S1_CLIENT_SURFACE_IDS.assistantCultivate)
    expect((slots as SlotsRegistry).entries('sidebar.right.tab.document.actions').map(s => s.options.id)).toContain(S1_CLIENT_SURFACE_IDS.docFinalActions)
    expect((slots as SlotsRegistry).entries('sidebar.right.tab.menu.item').map(s => s.options.id)).toContain('dsh-company-pack/tab-actions')
    const heroMarkEntries = (slots as SlotsRegistry).entries('conversation.hero.brand.mark').filter(s => s.locale === 'company')
    expect(heroMarkEntries).toHaveLength(1)
    expect((heroMarkEntries[0]?.inject?.({}) as { identityStore?: unknown } | undefined)?.identityStore).toBeDefined()
    expect((slots as SlotsRegistry).entries('tool.call.toolview').map(s => s.options.key)).toContain(S1_TOOL_KEYS.signoff)
    for (const cmd of S1_TOOL_KEYS.commands) {
      expect((slots as SlotsRegistry).entries('conversation.chat.commandview').map(s => s.options.key)).toContain(cmd)
    }

    // S3 全局 HQ 面板与左侧导航项注册
    expect((slots as SlotsRegistry).entries('sidebar.panellist').map(s => s.options.id)).toContain(COMPANY_HQ_PANEL_ID)
    expect((slots as SlotsRegistry).entries('main').map(s => s.options.key)).toContain(COMPANY_HQ_PANEL_ID)
    // S4 turnTail & preset-picker 注册
    expect((slots as SlotsRegistry).entries('conversation.chat.turnTail').map(s => s.options.id)).toContain(COMPANY_TURN_TAIL_ID)
    expect((slots as SlotsRegistry).entries('conversation.hero.agentPreset').filter(s => s.locale === COMPANY_NS)).toHaveLength(1)
    expect((slots as SlotsRegistry).entries('conversation.session.header.actions').filter(s => s.locale === COMPANY_NS && s.options.id === 'agent-preset')).toHaveLength(1)
    const shortcuts = client.ctx.get('shortcuts') as {
      fixedCatalog?: { getSnapshot(): ReadonlyArray<{ id: string }> }
    } | undefined
    if (shortcuts?.fixedCatalog !== undefined) {
      const fixedIds = shortcuts.fixedCatalog.getSnapshot().map(item => item.id)
      expect(fixedIds).toContain(COMPANY_SHORTCUT_IDS.ops)
      expect(fixedIds).toContain(COMPANY_SHORTCUT_IDS.team)
      expect(fixedIds).toContain(COMPANY_SHORTCUT_IDS.archive)
    }

    // The instance guard ran inside the real apply and owns one heartbeat.
    const beats = JSON.parse(localStorage.getItem(HEARTBEATS) ?? '{}') as Record<string, number>
    expect(Object.keys(beats).filter(id => id.startsWith('tab-'))).toHaveLength(1)
  })

  test('unloading the pack row removes its tab types, slot entries, and guard heartbeat', async ({ mock, start }) => {
    declareWorkspaceFilesNamespace(mock)
    const client = await start()
    const tabs = client.ctx.get('sidebarRightTabs') as TabsRegistry
    const slots = client.ctx.get('slots') as SlotsRegistry
    expect(tabs.entries().some(definition => definition.id.startsWith('dsh-company-pack/'))).toBe(true)

    await client.unload('dsh-company-pack')

    expect(tabs.entries().map(definition => definition.id).filter(id => id.startsWith('dsh-company-pack/'))).toEqual([])
    for (const slot of COMPANY_SLOTS) {
      expect(slots.entries(slot).map(stored => stored.options.key).filter((key): key is string => typeof key === 'string' && key.startsWith('dsh-company-pack/'))).toEqual([])
    }
    expect(slots.entries('shell.overlay').map(s => s.options.id)).not.toContain(S1_CLIENT_SURFACE_IDS.toastOverlay)
    expect(slots.entries('conversation.chat.assistant-actions').map(s => s.options.id)).not.toContain(S1_CLIENT_SURFACE_IDS.assistantCultivate)
    expect(slots.entries('tool.call.toolview').map(s => s.options.key)).not.toContain(S1_TOOL_KEYS.signoff)
    expect(slots.entries('sidebar.right.tab.menu.item').map(s => s.options.id)).not.toContain('dsh-company-pack/tab-actions')
    expect(slots.entries('conversation.user.text.node').map(s => s.options.key)).not.toContain(COMPANY_ROLE_RULE_ID)
    expect(slots.entries('conversation.user.text.node').map(s => s.options.key)).not.toContain(COMPANY_REQ_RULE_ID)
    expect(slots.entries('sidebar.session.row.hover').map(s => s.options.id)).not.toContain(SESSION_PULSE_HOVER_ID)
    expect(slots.entries('sidebar.workspaces.session.menu.item').map(s => s.options.id)).not.toContain(SESSION_HQ_MENU_ID)
    expect(slots.entries('sidebar.panellist').map(s => s.options.id)).not.toContain(COMPANY_HQ_PANEL_ID)
    expect(slots.entries('main').map(s => s.options.key)).not.toContain(COMPANY_HQ_PANEL_ID)
    expect(slots.entries('conversation.chat.turnTail').map(s => s.options.id)).not.toContain(COMPANY_TURN_TAIL_ID)
    expect(slots.entries('conversation.hero.brand.mark').filter(s => s.locale === 'company')).toEqual([])
    expect(slots.entries('conversation.hero.agentPreset').filter(s => s.locale === COMPANY_NS)).toEqual([])
    expect(slots.entries('conversation.session.header.actions').filter(s => s.locale === COMPANY_NS && s.options.id === 'agent-preset')).toEqual([])
    // The guard's disposer is fiber-owned (ctx.effect): unload removes its heartbeat.
    const beats = JSON.parse(localStorage.getItem(HEARTBEATS) ?? '{}') as Record<string, number>
    expect(Object.keys(beats).filter(id => id.startsWith('tab-'))).toEqual([])
  })

  test('BUG-341：冷启动 sessions.list 为 pending 空快照后到达会话时自动加载 company.md', async ({ mock, start }) => {
    let readCount = 0
    const readSessionIds: string[] = []
    mock.load({
      unary: {
        'workspaceFiles/read': (sessionId?: string) => {
          readCount += 1
          if (sessionId !== undefined) readSessionIds.push(sessionId)
          return ok({ text: '---\ncompany: Cold Boot Inc\nproductName: Cold Brand\n---\n', eof: true })
        },
      },
      stream: {
        'session/follow': frames([]),
      },
    })
    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const brandSlot = slots.entries('sidebar.brand.name').find(
      entry => entry.locale === 'company',
    ) as unknown as {
      inject?: () => { identityStore?: CompanyIdentityStore }
    } | undefined
    const identityStore = brandSlot?.inject?.().identityStore
    expect(identityStore).toBeDefined()
    expect(readCount).toBe(0)
    expect(identityStore!.get().company).toBe('')

    const sessions = client.ctx.get('sessions') as unknown as {
      handleSessionAdded(summary: {
        sessionId: string
        cwd?: string
        origin?: 'subagent'
        parentId?: string
        running: boolean
        blank: boolean
        updatedAt: number
      }): void
      handleSessionRemoved(sessionId: string): void
    }
    sessions.handleSessionAdded({
      sessionId: 's-cold-boot-1',
      cwd: '/tmp/ws-cold',
      running: false,
      blank: false,
      updatedAt: 1000,
    })
    await vi.waitFor(() => {
      expect(readCount).toBe(2)
      expect(identityStore!.get()).toEqual({
        company: 'Cold Boot Inc',
        productName: 'Cold Brand',
        productType: '',
        timeZone: '',
      })
    })
    expect(readSessionIds).toEqual(['s-cold-boot-1', 's-cold-boot-1'])
    try { (client.ctx.get('uiWorkspace') as { openSession(id: string): void }).openSession('s-cold-boot-1') } catch { /* ok */ }

    // Removing the only session triggers target === undefined -> identityStore.reset()
    sessions.handleSessionRemoved('s-cold-boot-1')
    await vi.waitFor(() => {
      expect(identityStore!.get().productName).toBe('')
    })

    // Subagent-only session without cwd falls back to rows[0] & empty cwd key
    sessions.handleSessionAdded({
      sessionId: 's-sub-only',
      origin: 'subagent',
      parentId: 's-parent',
      running: false,
      blank: false,
      updatedAt: 1500,
    })
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(readSessionIds).not.toContain('s-sub-only')

    // Subsequent session whose workspaceFiles/read rejects falls back cleanly
    let secondReadAttempted = false
    mock.load({
      unary: {
        'workspaceFiles/read': () => {
          secondReadAttempted = true
          throw new Error('read failed')
        },
      },
    })
    sessions.handleSessionAdded({
      sessionId: 's-cold-boot-2',
      cwd: '/tmp/ws-cold-2',
      running: false,
      blank: false,
      updatedAt: 2000,
    })
    await vi.waitFor(() => {
      expect(secondReadAttempted).toBe(true)
      expect(identityStore!.get().productName).toBe('')
    })
  })

  test('reloading the pack row re-registers the same surface', async ({ mock, start }) => {
    declareWorkspaceFilesNamespace(mock)
    const client = await start()
    const tabs = client.ctx.get('sidebarRightTabs') as TabsRegistry

    await client.reload('dsh-company-pack')

    const registered = tabs.entries().map(definition => definition.id).filter(id => id.startsWith('dsh-company-pack/'))
    expect(registered).toEqual([...ALL_COMPANY_TAB_TYPES])
    const beats = JSON.parse(localStorage.getItem(HEARTBEATS) ?? '{}') as Record<string, number>
    expect(Object.keys(beats).filter(id => id.startsWith('tab-'))).toHaveLength(1)
  })

  test('invokes every company slot inject() and mounts every tab and non-tab slot in happy-dom with zero errors', async ({ mock, start }) => {
    mock.load({
      unary: {
        'workspaceFiles/read': ok({ text: '', eof: true }),
        'workspaceFiles/list': ok({ entries: [] }),
        // BUG-1184 起 AttentionTab 也会对当前 lead 调 session/page（follow 50 消息窗口外的历史）。
        'session/page': ok({ records: [], hasMore: false }),
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'zh' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
      stream: {
        'session/follow': frames([]),
      },
    })
    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as { bind(ns: string): (key: string) => unknown }
    const sessions = client.ctx.get('sessions') as unknown as {
      list: { getSnapshot(): unknown; subscribe(fn: () => void): () => void }
    }

    const sessionId = 's-mount-1'
    const useSessions = (selector: (s: unknown) => unknown) => selector(sessions.list.getSnapshot())
    const useProjection = () => undefined
    const tCompany = locale.bind('company')

    const errors: unknown[] = []
    const errorSpy = vi.spyOn(console, 'error').mockImplementation((...args) => { errors.push(args) })

    const targets: Array<{ slot: string; entry: StoredSlotEntry; owner: Record<string, unknown> }> = []
    for (const key of COMPANY_TAB_IDS) {
      const body = slots.entries('sidebar.right.pane.tab').find(e => e.options.key === key)
      const title = slots.entries('sidebar.right.pane.tab.title').find(e => e.options.key === key)
      const guide = slots.entries('sidebar.right.tab.guide.entry').find(e => e.options.key === key)
      expect(body, `missing tab body ${key}`).toBeDefined()
      expect(title, `missing tab title ${key}`).toBeDefined()
      expect(guide, `missing guide entry ${key}`).toBeDefined()
      targets.push(
        { slot: `tab.body:${key}`, entry: body!, owner: { sessionId, useSessions, useProjection, useTabInfo: () => ({ sidebar: { expanded: true, fullscreen: false }, panel: { id: 'pane-1' }, tab: { id: 'tab-1', contentId: key } }) } },
        { slot: `tab.title:${key}`, entry: title!, owner: { sessionId, active: true, tab: { id: 'tab-1', contentId: key } } },
        { slot: `tab.guide:${key}`, entry: guide!, owner: { id: key, title: key, description: key } },
      )
    }

    const inputLeft = slots.entries('conversation.input.left').filter(e =>
      e.options.id === 'company-strategy'
      || e.options.id === 'company-command-scope'
      || e.options.id === S1_CLIENT_SURFACE_IDS.motionDock)
    expect(inputLeft).toHaveLength(3)
    for (const entry of inputLeft) {
      targets.push({ slot: `conversation.input.left:${entry.options.id}`, entry, owner: { sessionId, inputActions: { setDraft: () => {} }, useSessions, useProjection } })
    }

    const brandMark = slots.entries('sidebar.brand.mark').find(e => e.locale === 'company')
    expect(brandMark).toBeDefined()
    targets.push({ slot: 'sidebar.brand.mark', entry: brandMark!, owner: { size: 24 } })

    const brand = slots.entries('sidebar.brand.name').find(e => e.locale === 'company')
    expect(brand).toBeDefined()
    targets.push({ slot: 'sidebar.brand.name', entry: brand!, owner: {} })

    const heroMark = slots.entries('conversation.hero.brand.mark').find(e => e.locale === 'company')
    expect(heroMark).toBeDefined()
    targets.push({ slot: 'conversation.hero.brand.mark', entry: heroMark!, owner: {} })

    const badge = slots.entries('sidebar.session.row.leading').find(e => e.options.id === 'company-role-badge')
    expect(badge).toBeDefined()
    targets.push({ slot: 'sidebar.session.row.leading', entry: badge!, owner: { sessionId } })

    const tabMenu = slots.entries('sidebar.right.tab.menu.item').find(e => e.options.id === 'dsh-company-pack/tab-actions')
    expect(tabMenu).toBeDefined()
    targets.push({ slot: 'sidebar.right.tab.menu.item', entry: tabMenu!, owner: { tab: { id: 't1', kind: 'company-ops', title: '作战室' }, dismiss: () => {} } })

    // `tool.call.toolview` only activates once an owner declares it; if the minimal web closure
    // didn't mount ui-tool's conversation node owner, declare it via `shell.overlay` so our own
    // `scoped.slots.inject('tool.call.toolview', ...)` fires for every DELEGATION + TEAM key.
    if (slots.entries('tool.call.toolview').filter(e => e.locale === 'company').length === 0) {
      await client.ctx.plugin({
        inject: ['slots'],
        apply: (scoped) => {
          scoped.slots.inject('shell.overlay', () =>
            (scoped.slots as unknown as { register(opts: unknown, comp: unknown): () => void }).register({
              name: 'shell.overlay',
              id: 'test-toolview-host',
              children: { 'tool.call.toolview': { kind: 'keyed', scope: 'session' } },
            }, () => null))
        },
      })
    }

    for (const key of [...DELEGATION_TOOL_KEYS, ...TEAM_TOOL_KEYS, S1_TOOL_KEYS.signoff]) {
      const tool = slots.entries('tool.call.toolview').find(e => e.options.key === key && e.locale === 'company')
      expect(tool, `missing tool.call.toolview ${key}`).toBeDefined()
      targets.push({ slot: `tool.call.toolview:${key}`, entry: tool!, owner: { sessionId, toolName: key, block: { name: key, argsRaw: '{}' } } })
    }

    // S1–S4 + W1 + V6.5 扩展槽真 inject() + 挂载守卫（含 chain selector & injected callbacks；Hero 模板与 ComposerStatusPill 已卸载）
    const s1Toast = slots.entries('shell.overlay').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.toastOverlay)
    const s1Header = slots.entries('conversation.session.header.utilities').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.headerAttention)
    const s1Assist = slots.entries('conversation.chat.assistant-actions').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.assistantCultivate)
    const s1DocAct = slots.entries('sidebar.right.tab.document.actions').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.docFinalActions)
    const s1BoardDecision = slots.entries('conversation.composer').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.boardDecision)
    const s1Composer = slots.entries('conversation.composer').find(e => e.locale === 'company' && e.options.id !== S1_CLIENT_SURFACE_IDS.boardDecision)
    const s3Icon = slots.entries('sidebar.panellist').find(e => e.options.id === COMPANY_HQ_PANEL_ID)
    const s3Main = slots.entries('main').find(e => e.options.key === COMPANY_HQ_PANEL_ID)
    const s4TurnTail = slots.entries('conversation.chat.turnTail').find(e => e.options.id === COMPANY_TURN_TAIL_ID)

    expect(s1Toast && s1Header && s1Assist && s1DocAct).toBeDefined()
    expect(slots.entries('conversation.composer.dock').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.composerDock)).toBeUndefined()
    expect(s1BoardDecision && s1Composer && s3Icon && s3Main && s4TurnTail).toBeDefined()

    for (const cmd of S1_TOOL_KEYS.commands) {
      const cmdEntry = slots.entries('conversation.chat.commandview').find(e => e.options.key === cmd)
      expect(cmdEntry, `missing commandview ${cmd}`).toBeDefined()
      targets.push({ slot: `commandview:${cmd}`, entry: cmdEntry!, owner: { sessionId, name: cmd, node: { name: cmd, outcome: { kind: 'success', text: 'OK' } } } })
    }
    targets.push(
      { slot: 'shell.overlay:toast', entry: s1Toast!, owner: {} },
      { slot: 'header.utilities:attention', entry: s1Header!, owner: { sessionId } },
      { slot: 'assistant-actions', entry: s1Assist!, owner: { sessionId, message: { id: 'm1', content: [] } } },
      { slot: 'document.actions', entry: s1DocAct!, owner: { absolutePath: '.dsh-company/deliverables/m1/final.md' } },
      {
        slot: 'conversation.composer:board-decision',
        entry: s1BoardDecision!,
        owner: {
          pendingInteraction: {
            kind: 'question',
            key: 'q:composition',
            questions: [{
              id: 'q1',
              question: 'Decision?',
              detail: '```board-decision\n{"stances":[{"role":"cfo","stance":"oppose","summary":"Below floor"}]}\n```',
              options: [{ label: 'Keep' }],
            }],
            answer: () => {},
          },
        },
      },
      {
        slot: 'conversation.composer:signoff',
        entry: s1Composer!,
        owner: { pendingInteraction: { kind: 'approval', toolName: 'request_signoff', reason: 'Margin: test', answer: () => {} } },
      },
      { slot: 'sidebar.panellist:hq', entry: s3Icon!, owner: { size: 18, active: false } },
      {
        slot: 'main:hq',
        entry: s3Main!,
        owner: {
          renderSlot: () => null,
          SessionProvider: ({ children }: { children?: unknown }) => children,
          useSessions,
          useProjection,
        },
      },
      { slot: 'conversation.chat.turnTail', entry: s4TurnTail!, owner: { turn: { data: new Map() } } },
    )

    const sidebarRight = client.ctx.get('sidebarRight') as {
      mounted?: { getSnapshot(): string | undefined }
      openTab(id: string): void
      openResource(ref: unknown): void
      float(id: string, rect?: unknown): void
      dock(id: string): void
    }
    const mountedSpy = sidebarRight.mounted !== undefined
      ? vi.spyOn(sidebarRight.mounted, 'getSnapshot').mockReturnValue('surface-test')
      : undefined
    const openTabSpy = vi.spyOn(sidebarRight, 'openTab').mockImplementation(() => {})
    const openResourceSpy = vi.spyOn(sidebarRight, 'openResource').mockImplementation(() => {})
    const floatSpy = vi.spyOn(sidebarRight, 'float').mockImplementation(() => {})
    const dockSpy = vi.spyOn(sidebarRight, 'dock').mockImplementation(() => {})

    try {
      for (const target of targets) {
        const selected = target.entry.select !== undefined ? target.entry.select(target.owner) : undefined
        if (target.slot === 'conversation.composer:board-decision') {
          expect(selected).not.toBeNull()
          expect(target.entry.select?.({ pendingInteraction: { kind: 'question', key: 'q:plain', questions: [{ id: 'q1', question: 'Plain?' }], answer: () => {} } })).toBeNull()
          expect(target.entry.select?.({ pendingInteraction: { kind: 'plan-review', key: 'q:plan', questions: [{ id: 'q1', question: 'Plan?' }], answer: () => {} } })).toBeNull()
        }
        if (target.slot === 'conversation.composer:signoff') {
          expect(selected).not.toBeNull()
          expect(target.entry.select?.({ pendingInteraction: { kind: 'approval', toolName: 'bash', answer: () => {} } })).toBeNull()
        }
        const injected = target.entry.inject !== undefined ? target.entry.inject(sessionId) : {}
        // Exercise safe navigation / callback wires injected by S1–S4 & company-tab-registration
        if (target.slot === 'tab.body:dsh-company-pack/archive') {
          try {
            const tabActs = injected as {
              openFinal?: (sid: string, p: string) => void
              openMotion?: (sid: string, slug: string) => void
              floatTab?: (id: string) => void
              unfloatTab?: (id: string) => void
              openSplit?: (preset: string) => void
            }
            tabActs.openFinal?.(sessionId, '.dsh-company/deliverables/m1/final.md')
            tabActs.openMotion?.(sessionId, 'm1')
            tabActs.floatTab?.('tab-1')
            tabActs.unfloatTab?.('pane-1')
            tabActs.openSplit?.('ops')
          } catch { /* ok when no surface */ }
        } else if (target.slot === 'conversation.input.left:company-strategy') {
          try { (injected as { open?: () => void }).open?.() } catch { /* ok */ }
        } else if (target.slot === 'tab.body:dsh-company-pack/ops') {
          try { (injected as { openMemberAside?: (sid: string, m: string) => void }).openMemberAside?.(sessionId, 'child-1') } catch { /* ok when no surface */ }
        } else if (target.slot === 'header.utilities:attention' || target.slot === `conversation.input.left:${S1_CLIENT_SURFACE_IDS.motionDock}` || target.slot === 'conversation.composer.dock') {
          const openTabFn = injected.openTab as ((id: string) => void) | undefined
          openTabFn?.('company-attention')
          openTabFn?.('company-board')
          if (target.slot === 'header.utilities:attention') {
            openTabSpy.mockImplementationOnce(() => { throw new Error('surface unavailable') })
            openTabFn?.('company-board')
          }
          if (target.slot === `conversation.input.left:${S1_CLIENT_SURFACE_IDS.motionDock}`) {
            ;(injected.onDraftCommand as ((cmd: string) => void) | undefined)?.('/req check ')
          }
        } else if (target.slot === 'conversation.hero.options') {
          ;(injected.notifyDraft as ((label: string) => void) | undefined)?.('PRD')
        } else if (target.slot === 'assistant-actions') {
          const openCult = injected.openCultivation as ((ctx?: { messageId?: string; filePath?: string }) => void) | undefined
          openCult?.({ messageId: 'm1' })
          openCult?.({ filePath: '.dsh-company/deliverables/m1/final.md' })
          openCult?.({ messageId: '  ', filePath: '   ' })
          openCult?.()
        } else if (target.slot === 'document.actions') {
          ;(injected.openDeliverables as ((p?: string) => void) | undefined)?.('.dsh-company/deliverables/m1/final.md')
        } else if (target.slot === 'sidebar.right.tab.menu.item') {
          try { (injected.openSplit as ((p: string) => void) | undefined)?.('ops') } catch { /* ok */ }
          try { (injected.openSplit as ((p: string) => void) | undefined)?.('quiet') } catch { /* ok */ }
        } else if (target.slot === 'main:hq') {
          ;(injected.selectSection as ((s: string) => void) | undefined)?.('overview')
          ;(injected.returnToChat as (() => void) | undefined)?.()
          try { (injected.openSession as ((id: string) => void) | undefined)?.(sessionId) } catch { /* ok */ }
          try { (injected.startRoleSession as ((r: string) => void) | undefined)?.('vp-eng') } catch { /* ok */ }
          try { (injected.openRoleProfile as ((r: string) => void) | undefined)?.('cfo') } catch { /* ok */ }
          try { (injected.startStarterMotion as ((r: string, p: string) => void) | undefined)?.('ceo', 'Starter motion') } catch { /* ok */ }
          try { (injected.openMotion as ((sid: string, slug: string) => void) | undefined)?.(sessionId, 'demo-slug') } catch { /* ok */ }
          try { (injected.openFinal as ((sid: string, p: string) => void) | undefined)?.(sessionId, 'final.md') } catch { /* ok */ }
          // Exercise company-data-plane cultivationActions, contextWiring, and live zh/en currentLanguage
          try { (injected.cultivationActions as ((sid: string) => unknown) | undefined)?.(sessionId) } catch { /* ok */ }
          try {
            const followCtrl = new AbortController()
            ;(injected.followEvents as ((sid: string, sig: AbortSignal) => unknown) | undefined)?.(sessionId, followCtrl.signal)
            followCtrl.abort()
          } catch { /* ok */ }
          try {
            const msgCtrl = new AbortController()
            const contextSources = injected.contextSources as
              ((sid: string) => { listMessages?: (sig: AbortSignal) => Promise<unknown> }) | undefined
            const pending = contextSources?.(sessionId)?.listMessages?.(msgCtrl.signal)
            msgCtrl.abort()
            await pending?.catch(() => {})
          } catch { /* ok */ }
          const openContextFn = injected.openContext as
            ((sid: string, ctx: unknown) => Promise<{ ok: boolean; problem?: string }>) | undefined
          if (openContextFn !== undefined) {
            const localeWithSetter = locale as { setLocale?: (next: string) => void }
            localeWithSetter.setLocale?.('zh')
            const zhMissing = await openContextFn(sessionId, { kind: 'session', ref: 'missing-session', title: 't', excerpt: '' })
            expect(zhMissing.ok).toBe(false)
            expect(zhMissing.problem).toMatch(/[\u4e00-\u9fff]/)
            localeWithSetter.setLocale?.('en')
            try {
              const enMissing = await openContextFn(sessionId, { kind: 'session', ref: 'missing-session', title: 't', excerpt: '' })
              expect(enMissing.ok).toBe(false)
              expect(enMissing.problem).not.toMatch(/[\u4e00-\u9fff]/)
            } finally {
              localeWithSetter.setLocale?.('zh')
            }
          }
          expect(openResourceSpy).toHaveBeenCalled()
        } else if (target.slot === 'conversation.chat.turnTail') {
          try { (injected.openOps as (() => void) | undefined)?.() } catch { /* ok when no surface */ }
          try { (injected.openArchive as (() => void) | undefined)?.() } catch { /* ok when no surface */ }
        }
        const hooks = (injected as { readonly hooks?: Record<string, { getSnapshot(): unknown }> }).hooks
        const hookProps = hooks === undefined
          ? {}
          : Object.fromEntries(
            Object.entries(hooks).map(([name, src]) => [
              `use${name.charAt(0).toUpperCase()}${name.slice(1)}`,
              (selector: (value: unknown) => unknown) => selector(src.getSnapshot()),
            ]),
          )
        const props = {
          ...target.owner,
          ...(selected !== undefined ? { matched: selected } : {}),
          ...injected,
          ...hookProps,
          ...(target.entry.locale ? { t: tCompany } : {}),
        }
        const host = document.createElement('div')
        document.body.append(host)
        const root = createRoot(host)
        await act(async () => {
          root.render(createElement(target.entry.component, props))
          await Promise.resolve()
        })
        act(() => { root.unmount() })
        host.remove()
        if (target.slot === 'sidebar.brand.name' || target.slot === 'conversation.hero.brand.mark') {
          const fallbackHost = document.createElement('div')
          document.body.append(fallbackHost)
          const fallbackRoot = createRoot(fallbackHost)
          act(() => {
            fallbackRoot.render(createElement(target.entry.component, { t: tCompany }))
          })
          expect(fallbackHost.textContent).toContain(tCompany('brand.name'))
          act(() => { fallbackRoot.unmount() })
          fallbackHost.remove()
        }
      }
      const toastInjected = s1Toast!.inject?.(sessionId) as { dismiss?: () => void } | undefined
      toastInjected?.dismiss?.()

      // Exercise W2 userText node chips, session chrome menu items, and custom resource wires on real bootClient
      const userTextNodes = slots.entries('conversation.user.text.node')
      for (const nodeEntry of userTextNodes) {
        const nodeInj = nodeEntry.inject?.(sessionId) ?? {}
        ;(nodeInj.openRole as ((r: string) => void) | undefined)?.('ceo')
        ;(nodeInj.openReq as ((s: string, r: string) => void) | undefined)?.(sessionId, 'REQ-001')
      }
      const sessionMenuItems = slots.entries('sidebar.workspaces.session.menu.item')
      for (const itemEntry of sessionMenuItems) {
        const itemInj = itemEntry.inject?.(sessionId) ?? {}
        try { (itemInj.openHq as ((s: string) => void) | undefined)?.(sessionId) } catch { /* ok */ }
        try { (itemInj.openCultivation as ((s: string) => void) | undefined)?.(sessionId) } catch { /* ok */ }
      }
      const resourceTabs = slots.entries('sidebar.right.pane.tab').filter(e =>
        e.options.key === 'dsh-company-pack/motion-dossier' || e.options.key === 'dsh-company-pack/role-profile')
      expect(resourceTabs).toHaveLength(2)
      for (const resTab of resourceTabs) {
        const resInj = resTab.inject?.(sessionId) ?? {}
        ;(resInj.openFinal as ((s: string, p: string) => void) | undefined)?.(sessionId, '.dsh-company/deliverables/m1/final.md')
        ;(resInj.openCultivation as ((c?: { filePath?: string }) => void) | undefined)?.({ filePath: '.dsh-company/deliverables/m1/final.md' })
        ;(resInj.openCultivation as ((c?: { filePath?: string }) => void) | undefined)?.({ filePath: '   ' })
        ;(resInj.openCultivation as ((c?: { filePath?: string }) => void) | undefined)?.()
        try { (resInj.startRoleSession as ((r: string) => void) | undefined)?.('cfo') } catch { /* ok */ }
      }
      // 负例留证 2026-12-05：BUG-544 —— client/index.ts 的 W2 openHq 只转发 section（丢弃 options）⇒ 本断言红：
      // 资源页签「培养此角色」带 roleId 的 openCultivation 必须把 HQ 工坊的 cultivationRole 切到该角色。
      const hqMainEntry = slots.entries('main').find(e => e.options.key === COMPANY_HQ_PANEL_ID)
      const roleTabEntry = resourceTabs.find(e => e.options.key === ROLE_TAB_ID)
      ;(roleTabEntry?.inject?.(sessionId) as { openCultivation?: (roleId?: string) => void } | undefined)?.openCultivation?.('vp-eng')
      const hqHandle = hqMainEntry?.inject?.() as { hooks?: { cultivationRole?: { getSnapshot(): unknown } } } | undefined
      expect(hqHandle?.hooks?.cultivationRole?.getSnapshot()).toBe('vp-eng')
      // BUG-469：仅剩已归档会话时，经资源页签触发 openCultivation 须弹需要会话提示而非向 HQ 注入孤立意图
      const wsService = (client.ctx as unknown as {
        get?: (name: string) => { list?: { getSnapshot?: () => { archivedSessionIds?: readonly string[] } } }
      }).get?.('workspaces')
      const toastHooks = (
        s1Toast!.inject?.(sessionId) as { hooks?: { toastState?: { getSnapshot?: () => { text?: string } | null } } } | undefined
      )?.hooks?.toastState
      if (wsService?.list?.getSnapshot !== undefined && resourceTabs[0] !== undefined) {
        const allIds = Object.keys((client.ctx.get('sessions') as { list: { getSnapshot(): { byId: Record<string, unknown> } } }).list.getSnapshot().byId)
        const snapSpy = vi.spyOn(wsService.list, 'getSnapshot').mockReturnValue({ archivedSessionIds: allIds })
        try {
          const resInj = resourceTabs[0].inject?.(sessionId) ?? {}
          ;(resInj.openCultivation as ((c?: { filePath?: string }) => void) | undefined)?.({ filePath: '.dsh-company/deliverables/m1/final.md' })
          expect(toastHooks?.getSnapshot?.()?.text).toBe(companyZh['toast.cultivationNeedSession'])
        } finally {
          snapSpy.mockRestore()
        }
      }
      const resourcesSvc = client.ctx.get('resources') as {
        open?: (address: string, signal?: AbortSignal) => AsyncIterable<unknown>
      } | undefined
      if (typeof resourcesSvc?.open === 'function') {
        for (const addr of [
          `dsh-resource://company-motion/session/${sessionId}/demo-slug`,
          'dsh-resource://company-role/ceo',
        ]) {
          const ctrl = new AbortController()
          try {
            for await (const _frame of resourcesSvc.open(addr, ctrl.signal)) {
              break
            }
          } catch { /* ok */ } finally {
            ctrl.abort()
          }
        }
      }
    } finally {
      mountedSpy?.mockRestore()
      openTabSpy.mockRestore()
      openResourceSpy.mockRestore()
      floatSpy.mockRestore()
      dockSpy.mockRestore()
      errorSpy.mockRestore()
    }
    expect(errors).toEqual([])
  })

  // 负例留证 2026-12-13：BUG-669 —— 官方 `message-quotes` 的交互派发是「首个 open() 胜出」，`ChatView` 只渲染
  // 胜出者的 entryKey（`quote`）；本包若只注册自己的 selection 条目，真实组合下培养按钮永远不可达。
  // 现行修法 = 同 key `quote`、priority -1 遮蔽渲染，条目内保住「引用文本」再并列「培养 <角色>」。
  quotesTest('BUG-669：真 message-quotes 派发仍返回 quote，且该 key 上本包条目并列渲染引用与培养', async ({ mock, start }) => {
    mock.load({
      unary: {
        'workspaceFiles/read': ok({ text: '', eof: true }),
        'workspaceFiles/list': ok({ entries: [] }),
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'zh' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
      stream: { 'session/follow': frames([]) },
    })
    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as { bind(ns: string): (key: string) => unknown; setLocale(id: string): void }
    locale.setLocale('zh')
    const tCompany = locale.bind(COMPANY_NS)
    const sessions = asSessionsFace(client.ctx.get('sessions'))
    expect(sessions, 'sessions service composed by the roster').toBeDefined()
    const interactions = client.ctx.get('uiConversation') as TextInteractionsFace

    // ① 真组合里官方 `quote` 与本包条目同 key 并存：官方 priority 0、本包 -1（最低者渲染）
    // 同 key 共存靠 priority 分流：本包影子 -1 必存在，且该 key 上其它条目（官方若在本 tier 注册）priority 必须更高
    const quoteEntries = slots.entries('conversation.chat.text-interaction')
      .filter(entry => entry.options.key === 'quote')
    const companyEntry = quoteEntries.find(entry => (entry.options.priority ?? 0) < 0)
    expect(companyEntry, '本包的 quote 影子条目').toBeDefined()
    expect(companyEntry?.options.priority).toBe(-1)
    for (const other of quoteEntries) {
      if (other === companyEntry) continue
      expect(other.options.priority ?? 0, '同 key 其它条目必须高于影子 priority').toBeGreaterThan(-1)
    }

    // ② 真派发：公司角色会话的选区仍由官方 `quote` 打开（渲染影子与派发顺序无关，但依赖官方胜出）
    const sessionId = 's-quote-coexist'
    sessions!.handleSessionAdded({ sessionId, cwd: '/tmp/ws-quote', running: false, blank: false, updatedAt: 2000 })
    // 官方 quote 交互的打开条件是 `sessions.binding(id)` 存在（docs: 引用只对已保留会话开放）
    const retained = sessions!.retain(sessionId, { source: 'testView' })
    const gesture = {
      trigger: 'selection' as const,
      hasSelection: true,
      readText: () => '目标市场规模约 300 亿（无来源）',
      preventDefault: () => {},
      contextmenu: undefined,
    }
    expect(interactions.interactions.dispatch(sessionId, gesture)).toBe('quote')
    expect(interactions.interactions.entries().map(def => def.id)).toEqual(expect.arrayContaining(['quote']))

    interface RenderedQuote {
      readonly text: string
      readonly quote: boolean
      readonly cultivate: boolean
    }
    const renderQuote = async (agentPreset: string): Promise<RenderedQuote> => {
      const snapshot = {
        byId: { [sessionId]: { projectionValues: { agentPreset } } },
        projectionsBySession: {},
      }
      const useSessions = (selector: (state: unknown) => unknown) => selector(snapshot)
      const injected = companyEntry?.inject?.() ?? {}
      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      await act(async () => {
        root.render(createElement(companyEntry!.component, {
          sessionId,
          trigger: 'selection' as const,
          dismiss: () => {},
          readText: () => '目标市场规模约 300 亿（无来源）',
          clearSelection: () => {},
          inputActions: { insertQuote: () => true },
          useSession: (selector: (state: unknown) => unknown) => selector({ removed: false, subagent: null }),
          useSessions,
          ...injected,
          t: tCompany,
        }))
        await Promise.resolve()
      })
      const text = host.textContent ?? ''
      // 卸载会清空 DOM：断言材料必须在这之前取走
      const quote = host.querySelector('[data-quote-selection]') !== null
      const cultivate = host.querySelector('[data-cultivate-selection]') !== null
      act(() => { root.unmount() })
      host.remove()
      return { text, quote, cultivate }
    }

    // ③ 公司会话：引用（官方同词）+ 培养 <角色> 并列
    const company = await renderQuote('cmo')
    expect(company.text).toContain(companyZh['selectionAction.quote'])
    expect(company.text).toContain('培养')
    expect(company.quote, '引用按钮').toBe(true)
    expect(company.cultivate, '培养按钮').toBe(true)

    // ④ standard 会话：只留引用，不劫持官方选区 UI
    const standard = await renderQuote('standard')
    expect(standard.text).toContain(companyZh['selectionAction.quote'])
    expect(standard.quote, 'standard 只留引用').toBe(true)
    expect(standard.cultivate, 'standard 不出现培养').toBe(false)
    retained.release()
  })
})

test('S1 viewerSeats 经既有 workspaceFiles 通道读取 collaboration.json 并广播给 HQ', async ({ mock, start }) => {
  const readPaths: string[] = []
  mock.load({
    unary: {
      'workspaceFiles/read': (_sessionId: unknown, path: unknown) => {
        const text = typeof path === 'string' ? path : ''
        readPaths.push(text)
        if (text.includes('collaboration.json')) {
          return ok({
            text: JSON.stringify({
              enabled: true,
              self: 'cfo',
              seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' } },
            }),
            eof: true,
          })
        }
        return ok({ text: '', eof: true })
      },
    },
    stream: { 'session/follow': frames([]) },
  })
  const client = await start()
  const sessions = asSessionsFace(client.ctx.get('sessions'))
  expect(sessions).toBeDefined()
  sessions!.handleSessionAdded({
    sessionId: 's-viewer-seats',
    cwd: '/tmp/ws-viewer-seats',
    running: false,
    blank: false,
    updatedAt: 1000,
  })
  const slots = client.ctx.get('slots') as SlotsRegistry
  const mainEntry = slots.entries('main').find(entry => entry.options.key === COMPANY_HQ_PANEL_ID)
  const injected = mainEntry?.inject?.('s-viewer-seats') as {
    readonly viewerSeatsStore?: { get(): { readonly mode?: unknown; readonly primarySeat?: unknown; readonly self?: unknown } }
  } | undefined
  await vi.waitFor(() => {
    expect(readPaths.some(path => path.includes('collaboration.json'))).toBe(true)
    expect(injected?.viewerSeatsStore?.get().mode).toBe('multi-node')
  })
  expect(injected?.viewerSeatsStore?.get().self).toBe('cfo')
  expect(injected?.viewerSeatsStore?.get().primarySeat).toBe('cfo')
})


// 负例留证 2026-12-21：BUG-844 —— identityFiles.read 瞬态失败后 lastTargetKey 锁死，focus 永不重读恢复。
test('BUG-844：seat 读盘瞬态失败后 focus 重试恢复多节点 viewerSeatsStore', async ({ mock, start }) => {
  let failSeats = true
  mock.load({
    unary: {
      'workspaceFiles/read': (_sessionId: unknown, path: unknown) => {
        const text = typeof path === 'string' ? path : ''
        if (text.includes('collaboration.json')) {
          if (failSeats) return { ok: false as const }
          return ok({ text: JSON.stringify({
            enabled: true, self: 'cfo', seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' } },
          }), eof: true })
        }
        return ok({ text: '', eof: true })
      },
    },
    stream: { 'session/follow': frames([]) },
  })
  const client = await start()
  const sessions = asSessionsFace(client.ctx.get('sessions'))
  expect(sessions).toBeDefined()
  sessions!.handleSessionAdded({ sessionId: 's-844-retry', cwd: '/tmp/ws-844', running: false, blank: false, updatedAt: 1000 })
  const slots = client.ctx.get('slots') as SlotsRegistry
  const mainEntry = slots.entries('main').find(entry => entry.options.key === COMPANY_HQ_PANEL_ID)
  const injected = mainEntry?.inject?.('s-844-retry') as {
    readonly viewerSeatsStore?: { get(): { readonly mode?: unknown; readonly self?: unknown } }
  } | undefined
  await vi.waitFor(() => { expect(injected?.viewerSeatsStore).toBeDefined() })
  failSeats = false
  window.dispatchEvent(new Event('focus'))
  await vi.waitFor(() => { expect(injected?.viewerSeatsStore?.get().mode).toBe('multi-node') })
  expect(injected?.viewerSeatsStore?.get().self).toBe('cfo')
})
