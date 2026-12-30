// @vitest-environment happy-dom
/**
 * Company panel contract generator (`shape: generator`, keyless, DSH-native `createClientTest` + `SlotTestRuntime`).
 *
 * Addresses the recurring client UI failure classes (live locale switching through real `SlotRenderer`
 * `{ ...kit, ...injected }` precedence, `keepMounted` session/address-switch state reset, session-switch
 * out-of-order RPC races, empty/archived state leaks, and two-half HMR dispose safety) by dynamically
 * discovering ALL company panels registered in a real booted client (`sidebar.right.pane.tab` and `main`
 * slots), mounting them through DSH's production `SlotRenderer` (`SlotTestRuntime`), and walking every
 * `role="tab"` sub-section in each panel — zero hardcoded panel/section shadow list and zero hand-assembled
 * `t` prop override.
 *
 * Proves (keyless, ~2s, zero browser):
 * 1. Live `zh ↔ en` switching through real `SlotRenderer` (ZERO manual re-render, ZERO `t` override in
 *    ownerProps — so any `inject()` returning a stale `ctx.locale.bind()` immediately clobbers `kit.t`
 *    and fails `useMemo(..., [t])` recomputation, e.g. `"日期未标"` → `"Undated"`): zero leaked CJK /
 *    Chinese punctuation / raw ISO timestamps in `en`, and zero raw i18n keys in both `zh` and `en`.
 * 2. `keepMounted` session/address switch reset: changing session or motion address without unmounting
 *    resets transient UI state (Deliverables filter/search, MotionDossier check outcome) with zero bleed.
 * 3. Out-of-order session-switch RPC race: slow `workspaceFiles/read` and `session/page` responses from
 *    session A resolving after switching to session B never contaminate session B's DOM.
 * 4. Empty, cross-role read-only, archived, and unreadable states: every discovered panel & sub-section
 *    renders cleanly without throws, never leaks archived sessions, and disables archived check actions.
 * 5. Two-half HMR `dispose()`: disposing `dsh-company-pack` removes 100% of company panel/tab
 *    contributions while preserving all neighbor built-in slot registrations.
 *
 * Does NOT prove: real Chromium CSS geometry, contrast, or narrow-viewport overflow
 * (covered by `checks/lanes/ui-scene.entry.ts --audit-layout`).
 */
// 负例留证 2026-12-05：向 `company-tab-registration.ts` `baseHubInject` 临时注入静态 `t: data.t`（复现 BUG-483）
// ⇒ 真 `SlotRenderer` 按 `{ ...kit, ...injected }` 覆盖 `kit.t`，`observedT` 在 `zh → en` 热切语言前后引用恒等（`tEn === tZh`），本 generator 立即报红；
// 撤回后全绿。BUG-483
// 负例留证 2026-12-05：注释 `company-resources.tsx` `setCheckState(null)`（复现 BUG-489）
// ⇒ `mountCounts === 1` 真 `keepMounted` 切动议残留 `CHECK_OK_MOTION_A` 必红；
// 注释 `workspace-text.ts` `loading` 重置 + `DeliverablesTab.tsx` `useEffect([sessionId])`（复现 BUG-394/BUG-517）
// ⇒ 切会话残留 `"motion-a"` 搜索与筛选必红；恢复后全绿。BUG-489 BUG-517
// 负例留证 2026-12-05：真实 `ResourceRegistry` 管线与升级世界矩阵 —— 撤掉 `motionSlugMatches` 日期前缀归一（BUG-546）或 `translateResourceFailure`（BUG-548）
// 或 `metaFieldOf` 中文键归一（BUG-568）或 `collectNonCompanySessionIds` 父链判根（BUG-558）或 `expandArchivedSessionIds`（BUG-563）
// 或 `canSuggestRoles` 门控（BUG-549）或 `CultivationAdopted` `recordsProblem`（BUG-553）或 `agentTeam.members` 身份覆盖（BUG-555）⇒ 本文件对应扩展断言即红；
// 还原后绿。BUG-546 BUG-548 BUG-549 BUG-553 BUG-555 BUG-558 BUG-563 BUG-568
import { act, createElement, useCallback, useEffect, useSyncExternalStore, type ComponentType } from 'react'
import { afterEach, describe, expect } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { LocaleFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import { frames, ok, openStream } from '@deepseek-ai/dsh-remote-mock'
import { SlotTestRuntime } from '@deepseek-ai/dsh-client-test-runtime'
import { bundleRoster, WEB_PROFILE_BUNDLES } from '@deepseek-ai/dsh-client-test-runtime/assembly/bundle-roster'
import { createClientTest } from '@deepseek-ai/dsh-client-test-runtime/assembly'
import * as companyClient from '../../packages/company-pack/src/client/index.ts'
import liveMatterCss from '../../packages/company-pack/src/client/tabs/live-matter-desk.module.css'
import { en as companyEn, zh as companyZh } from '../../packages/company-pack/src/client/locales.ts'
import {
  companyMotionAddress,
  companyRoleAddress,
  type CompanyMotionResourceData,
  type CompanyRoleResourceData,
} from '../../packages/company-pack/src/client/ux/company-resources.tsx'
import {
  metaFieldOf,
  metaProblemsOf,
  normalizeMetaResult,
  normalizeMetaType,
  parseMeta,
} from '../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import { RUN_BUNDLE_PATHS } from '../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import { assertEnglishUiClean } from '../support/i18n-assertions.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Exact set of real company locale keys (single source of truth from `locales.ts`, zero shadow regex). */
const COMPANY_LOCALE_KEYS: readonly string[] = Object.keys(companyZh)

const roster = bundleRoster(
  [...WEB_PROFILE_BUNDLES, 'dsh-company-pack'],
  undefined,
  { get: (name: string) => name === 'profileContext' ? { name: 'web' } : undefined },
).closure(['dsh-company-pack'])

const clientTest = createClientTest({
  roster,
  provide: { 'dsh-company-pack': companyClient },
})

interface StoredSlotEntry {
  readonly component: ComponentType<Record<string, unknown>>
  readonly options: { readonly key?: string; readonly id?: string }
  readonly inject?: ((...args: unknown[]) => Record<string, unknown>) | undefined
  readonly locale?: string | undefined
  readonly children?: Readonly<Record<string, unknown>> | undefined
}

interface SlotsRegistry {
  entries(slot: string): ReadonlyArray<StoredSlotEntry>
}

interface DiscoveredPanel {
  readonly slot: 'sidebar.right.pane.tab' | 'main'
  readonly key: string
  readonly entry: StoredSlotEntry
}

interface Deferred<T> {
  readonly promise: Promise<T>
  resolve(value: T): void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => { resolve = res })
  return { promise, resolve }
}

interface LocaleController extends LocaleFace {
  setLocale(id: 'zh' | 'en'): void
}

const activeRuntimes: SlotTestRuntime[] = []

afterEach(async () => {
  while (activeRuntimes.length > 0) {
    const rt = activeRuntimes.pop()!
    await rt.dispose()
  }
})

/** All DSH client slot names across which company-pack can register contributions. */
const ALL_COMPANY_SLOT_NAMES = [
  'sidebar.right.pane.tab',
  'main',
  'conversation.input.left',
  'conversation.input.dock',
  'conversation.composer.dock',
  'conversation.session.header.utilities',
  'conversation.session.header.actions',
  'conversation.composer',
  'conversation.chat.turnTail',
  'conversation.chat.commandview',
  'conversation.chat.assistant-actions',
  'conversation.user.text.node',
  'conversation.hero.brand.mark',
  'conversation.hero.agentPreset',
  'sidebar.brand.mark',
  'sidebar.brand.name',
  'sidebar.panellist',
  'sidebar.session.row.leading',
  'sidebar.session.row.hover',
  'sidebar.workspaces.session.menu.item',
  'sidebar.right.pane.tab.title',
  'sidebar.right.tab.guide',
  'sidebar.right.tab.guide.entry',
  'sidebar.right.tab.menu.item',
  'sidebar.right.tab.document.actions',
  'settings.action',
  'settings.general.item',
  'settings.section',
  'tool.call.toolview',
  'shell.overlay',
] as const

function isCompanySlotEntry(entry: StoredSlotEntry): boolean {
  const key = entry.options.key
  const id = entry.options.id
  if (typeof key === 'string' && key.startsWith('dsh-company-pack/')) return true
  if (typeof id === 'string' && (id.startsWith('company-') || id.startsWith('dsh-company-pack/'))) return true
  if (entry.locale === 'company') return true
  return false
}

/** Dynamically discover ALL company-owned entries across all 23 client slot names. */
function discoverAllCompanySlotEntries(slots: SlotsRegistry): ReadonlyArray<{ readonly slot: string; readonly entry: StoredSlotEntry }> {
  const found: Array<{ readonly slot: string; readonly entry: StoredSlotEntry }> = []
  for (const slot of ALL_COMPANY_SLOT_NAMES) {
    for (const entry of slots.entries(slot)) {
      if (isCompanySlotEntry(entry)) found.push({ slot, entry })
    }
  }
  return found
}

/** Dynamically discover all company-owned panel entries from real booted slots. */
function discoverCompanyPanels(slots: SlotsRegistry): readonly DiscoveredPanel[] {
  const found: DiscoveredPanel[] = []
  for (const slot of ['sidebar.right.pane.tab', 'main'] as const) {
    for (const entry of slots.entries(slot)) {
      const key = entry.options.key
      if (typeof key === 'string' && key.startsWith('dsh-company-pack/')) {
        found.push({ slot, key, entry })
      }
    }
  }
  return found
}

function makeLedgerMarkdown(slug: string, summary: string): string {
  return [
    '# Motion Ledger',
    '',
    '| slug | date | type | participants | wallClock | deliverable | summary |',
    '|---|---|---|---|---|---|---|',
    `| ${slug} | 2026-12-01 | decision | CEO | 3m | ✅ | ${summary} |`,
    '',
  ].join('\n')
}

/**
 * Include both a dated entry and an undated entry (`kickoff: ''`) so `DeliverablesTab`'s
 * `useMemo(..., [..., t])` grouping computes `"日期未标"` / `"Undated"` — catching stale `t`
 * reference bugs (BUG-483) immediately on live `zh ↔ en` switching.
 */
function makeCatalogJson(slug: string, summary: string): string {
  return JSON.stringify({
    schema: 1,
    generatedAt: '2026-12-01T10:00:00Z',
    entries: [
      {
        dir: `${RUN_BUNDLE_PATHS.deliverables}/${slug}`,
        path: `${RUN_BUNDLE_PATHS.deliverables}/${slug}/final.md`,
        root: RUN_BUNDLE_PATHS.deliverables,
        slug,
        kickoff: '2026-12-01',
        type: 'decision',
        result: 'go',
        summary,
        ledgered: true,
        presented: true,
        metaProblem: null,
      },
      {
        dir: `${RUN_BUNDLE_PATHS.deliverables}/${slug}-undated`,
        path: `${RUN_BUNDLE_PATHS.deliverables}/${slug}-undated/final.md`,
        root: RUN_BUNDLE_PATHS.deliverables,
        slug: `${slug}-undated`,
        kickoff: '',
        type: 'decision',
        result: 'go',
        summary: `${summary} (undated)`,
        ledgered: false,
        presented: false,
        metaProblem: null,
      },
    ],
  })
}

interface PanelMountContext {
  readonly rt: SlotTestRuntime
  readonly observedT: Map<string, unknown>
  readonly mountCounts: Map<string, number>
  readonly registerPanels: (panels: readonly DiscoveredPanel[]) => void
  readonly seedSession: (opts: {
    readonly id: SessionId
    readonly title: string
    readonly cwd?: string | undefined
    readonly preset: string
    readonly retainedMain?: boolean | undefined
    readonly parentId?: SessionId | undefined
    readonly origin?: 'subagent' | undefined
    readonly agentTeamMembers?: ReadonlyArray<{ readonly name: string; readonly agentId: string; readonly role?: string }> | undefined
  }) => Promise<ReturnType<SlotTestRuntime['sessions']['retain']>>
  readonly setArchivedIds: (ids: readonly SessionId[]) => Promise<void>
  readonly clearSessions: () => Promise<void>
}

/**
 * Create a production-renderer `SlotTestRuntime` sharing the booted client's real `LocaleRuntime`.
 * Every discovered company panel mounts through DSH's real `SlotRenderer` (`{ ...kit, ...injected }`),
 * with ZERO hand-assembled `t` prop override. A transparent passthrough records the exact `t`
 * function reference delivered by `SlotRenderer` so stale `inject()` overrides (`BUG-483`) fail
 * deterministically on live `zh ↔ en` switching.
 */
function renderTestSlot(
  rt: SlotTestRuntime,
  slot: string,
  props: Record<string, unknown>,
  options: Record<string, unknown>,
): ReturnType<SlotTestRuntime['renderSlot']> {
  return Reflect.apply(Reflect.get(rt, 'renderSlot'), rt, [slot, props, options]) as ReturnType<SlotTestRuntime['renderSlot']>
}

async function createRealRendererHarness(locale: LocaleController): Promise<PanelMountContext> {
  const rt = await SlotTestRuntime.create()
  activeRuntimes.push(rt)
  Reflect.apply(Reflect.get(rt.ctx, 'provide'), rt.ctx, ['locale', locale])
  rt.slots.installLocale(locale)
  await (Reflect.apply(Reflect.get(rt, 'declare'), rt, [{
    'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session' },
    'main': { kind: 'keyed', scope: 'root' },
    'conversation.input.left': { kind: 'list', scope: 'session' },
    'conversation.composer.dock': { kind: 'list', scope: 'session' },
    'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
  }]) as Promise<void>)

  const observedT = new Map<string, unknown>()
  const mountCounts = new Map<string, number>()
  return {
    rt,
    observedT,
    mountCounts,
    registerPanels: (panels) => {
      for (const panel of panels) {
        const OriginalComp = panel.entry.component
        const ObservedComp: ComponentType<Record<string, unknown>> = (props) => {
          observedT.set(panel.key, props.t)
          useEffect(() => {
            mountCounts.set(panel.key, (mountCounts.get(panel.key) ?? 0) + 1)
          }, [])
          return createElement(OriginalComp, props)
        }
        Reflect.apply(Reflect.get(rt.slots, 'register'), rt.slots, [{
          name: panel.slot,
          key: panel.key,
          ...(panel.entry.locale === undefined ? {} : { locale: panel.entry.locale }),
          ...(panel.entry.inject === undefined ? {} : { inject: panel.entry.inject }),
          ...(panel.entry.children === undefined ? {} : { children: panel.entry.children }),
        }, ObservedComp])
      }
    },
    seedSession: async ({ id, title, cwd, preset, retainedMain, parentId, origin, agentTeamMembers }) => {
      await rt.sessions.add({ id })
      await act(async () => {
        rt.sessions.list.update((draft) => {
          const existing = draft.byId[id]
          if (existing !== undefined) {
            const next = {
              ...existing,
              title,
              displayTitle: title,
              updatedAt: Date.parse('2026-12-01T10:00:00Z'),
              ...(retainedMain === true ? { retainedBy: { mainView: 1 } } : {}),
              ...(parentId === undefined ? {} : { parentId }),
              ...(origin === undefined ? {} : { origin }),
            } as typeof existing
            if (cwd === undefined) {
              delete (next as { cwd?: string }).cwd
            } else {
              next.cwd = cwd
            }
            draft.byId[id] = next
          }
          draft.projectionsBySession = {
            ...draft.projectionsBySession,
            [id]: {
              revision: 1,
              values: {
                agentPreset: preset,
                agentTeam: { members: agentTeamMembers ?? [], tasks: [] },
              },
            },
          }
        })
      })
      return rt.sessions.retain(id, { source: 'testView' })
    },
    setArchivedIds: async (ids) => {
      await rt.workspaces.update((draft) => {
        draft.archivedSessionIds = [...ids] as typeof draft.archivedSessionIds
      })
    },
    clearSessions: async () => {
      await act(async () => {
        rt.sessions.list.update((draft) => {
          draft.byId = {}
          draft.projectionsBySession = {}
        })
      })
    },
  }
}

/**
 * Build ONLY host-provided panel owner hooks (`useTabInfo` / `useResource`) — NEVER passes `t`,
 * `useSessions`, `useWorkspaces`, or `...injected`, all of which come from DSH's real `SlotRenderer`.
 */
function buildOwnerProps(options: {
  readonly panel: DiscoveredPanel
  readonly sessionId: SessionId
  readonly motionSlug?: string | undefined
  readonly empty?: boolean | undefined
  readonly motionArchived?: boolean | undefined
}): Record<string, unknown> {
  const isMotion = options.panel.key.includes('motion')
  const isRole = options.panel.key.includes('role')
  const slug = options.motionSlug ?? 'demo-motion'
  const contentId = isMotion
    ? companyMotionAddress(options.sessionId, slug)
    : isRole
      ? companyRoleAddress('ceo', options.sessionId)
      : options.panel.key

  const useTabInfo = () => ({
    tab: { id: `tab-${options.panel.key}`, contentId },
    panel: { id: 'sidebar-right' },
    sidebar: { fullscreen: false },
  })
  const useResource = (address: string) => {
    if (options.empty === true) {
      return isRole
        ? { status: 'ready', value: { roleId: 'ceo', recentMotions: [], partialWarnings: [] } }
        : { status: 'failed' }
    }
    if (address.startsWith('dsh-resource://company-motion/')) {
      const value: CompanyMotionResourceData = {
        slug,
        sessionId: options.sessionId,
        dir: `${RUN_BUNDLE_PATHS.deliverables}/${slug}`,
        finalPath: `${RUN_BUNDLE_PATHS.deliverables}/${slug}/final.md`,
        finalPreview: '# Executive Summary\n\nAll gates verified.',
        drafts: [],
        kickoff: '2026-12-01',
        type: 'decision',
        result: 'go',
        participants: 'CEO, VP-Eng',
        wallClock: '3m',
        summary: `Executive kickoff for ${slug} completed cleanly`,
        ledgered: true,
        presented: true,
        archived: options.motionArchived === true,
        partialWarnings: [],
      }
      return { status: 'ready', value }
    }
    const roleValue: CompanyRoleResourceData = {
      roleId: 'ceo',
      recentMotions: [
        { slug, date: '2026-12-01', summary: `Executive kickoff for ${slug} completed cleanly` },
      ],
      partialWarnings: [],
    }
    return { status: 'ready', value: roleValue }
  }
  return { useTabInfo, useResource }
}

async function flushMicrotasks(rounds = 4): Promise<void> {
  await act(async () => {
    for (let i = 0; i < rounds; i += 1) {
      await Promise.resolve()
    }
  })
}

function assertNoRawI18nKeys(text: string, context: string): void {
  const leaked = COMPANY_LOCALE_KEYS.find(key => text.includes(key))
  expect(leaked, `${context}: leaked raw i18n key "${leaked ?? ''}"`).toBeUndefined()
}

describe('company panel contract generator (all registered panels × real SlotRenderer × universal UI invariants)', () => {
  clientTest('every discovered panel & sub-section passes live zh↔en switching through real SlotRenderer (zero manual re-render, BUG-483), empty/archived safety, and zero raw i18n keys', async ({ mock, start }) => {
    const ledgerText = makeLedgerMarkdown('demo-motion', 'Executive kickoff completed cleanly')
    const catalogText = makeCatalogJson('demo-motion', 'Executive kickoff completed cleanly')
    mock.load({
      unary: {
        'workspaceFiles/read': (_sessionId: unknown, path: unknown) => {
          const p = typeof path === 'string' ? path : ''
          if (p.includes('deliverables-index.json')) return ok({ text: catalogText, eof: true })
          if (p.includes('motion-ledger.md')) return ok({ text: ledgerText, eof: true })
          if (p.includes('startup.json')) return ok({ text: JSON.stringify({ v: 1, productType: null, deliveryMode: null }), eof: true })
          return ok({ text: '', eof: true })
        },
        'workspaceFiles/list': ok({ entries: [] }),
        'session/page': ok({ records: [], hasMore: false }),
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'en' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
      stream: {
        'session/follow': frames([]),
      },
    })

    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as LocaleController
    const panels = discoverCompanyPanels(slots)
    // fail-closed: discovering 0 panels would make the loop vacuously pass.
    expect(panels.length, 'must discover all registered company panels (ops/archive/motion/role/hq)').toBeGreaterThanOrEqual(5)

    const activeId = 'sess-gen-active' as SessionId
    const archivedId = 'sess-gen-archived' as SessionId
    const archivedGhost = 'ARCHIVED_GHOST_SHOULD_NEVER_RENDER'

    let totalViewsChecked = 0
    for (const panel of panels) {
      locale.setLocale('zh')
      const harness = await createRealRendererHarness(locale)
      harness.registerPanels([panel])
      const activeRef = await harness.seedSession({
        id: activeId,
        title: `Active Motion ${String(activeId)}`,
        cwd: '/tmp/company-ws',
        preset: 'ceo',
        retainedMain: true,
      })
      await harness.seedSession({
        id: archivedId,
        title: archivedGhost,
        cwd: '/tmp/company-ws',
        preset: 'cfo',
      })
      await harness.setArchivedIds([archivedId])

      const view = renderTestSlot(
        harness.rt,
        panel.slot,
        buildOwnerProps({ panel, sessionId: activeId }),
        panel.slot === 'sidebar.right.pane.tab'
          ? { entryKey: panel.key, session: activeRef }
          : { entryKey: panel.key },
      )
      await flushMicrotasks()

      const initialTabs = [...view.container.querySelectorAll<HTMLElement>('[role="tab"]')]
      const sectionCount = Math.max(1, initialTabs.length)

      for (let idx = 0; idx < sectionCount; idx += 1) {
        if (initialTabs.length > 0) {
          const tabBtnsZh = [...view.container.querySelectorAll<HTMLElement>('[role="tab"]')]
          if (tabBtnsZh[idx] !== undefined) {
            await act(async () => { tabBtnsZh[idx]!.click() })
            await flushMicrotasks()
          }
        }
        const zhText = view.container.textContent ?? ''
        const zhT = harness.observedT.get(panel.key)
        expect(typeof zhT, `${panel.key} must receive SlotRenderer kit.t in zh`).toBe('function')
        expect(zhText.trim(), `${panel.key}[section ${String(idx)}] zh must render non-empty`).not.toBe('')
        expect(zhText, `${panel.key}[section ${String(idx)}] zh must not leak archived session`).not.toContain(archivedGhost)
        assertNoRawI18nKeys(zhText, `${panel.key}[section ${String(idx)}] zh`)

        // Real SlotRenderer live switch to English: ZERO manual re-render, ZERO `t` prop override!
        await act(async () => { locale.setLocale('en') })
        await flushMicrotasks()
        const enT = harness.observedT.get(panel.key)
        expect(
          enT,
          `${panel.key} received stale constant t reference across locale switch (inject() overwrote SlotRenderer kit.t — BUG-483)`,
        ).not.toBe(zhT)
        const enText = view.container.textContent ?? ''
        assertEnglishUiClean(enText, `${panel.key}[section ${String(idx)}] real SlotRenderer live en switch`)
        assertNoRawI18nKeys(enText, `${panel.key}[section ${String(idx)}] en`)
        expect(enText, `${panel.key}[section ${String(idx)}] en must not leak archived session`).not.toContain(archivedGhost)

        // Live restore to Chinese via real SlotRenderer
        await act(async () => { locale.setLocale('zh') })
        await flushMicrotasks()
        assertNoRawI18nKeys(view.container.textContent ?? '', `${panel.key}[section ${String(idx)}] zh restore`)
        totalViewsChecked += 1
      }

      // Single-axis OpsHubTab collapsible <details> (BoardPanel / DagPanel) live zh↔en verification
      const opsDetails = view.container.querySelector<HTMLDetailsElement>('[data-ops-details="tasks-dag"]')
      if (opsDetails !== null) {
        await act(async () => {
          opsDetails.open = true
          opsDetails.dispatchEvent(new Event('toggle'))
        })
        await flushMicrotasks()
        const detailsZh = view.container.textContent ?? ''
        assertNoRawI18nKeys(detailsZh, `${panel.key}[details] zh`)
        await act(async () => { locale.setLocale('en') })
        await flushMicrotasks()
        const detailsEn = view.container.textContent ?? ''
        assertEnglishUiClean(detailsEn, `${panel.key}[details] real SlotRenderer live en switch`)
        assertNoRawI18nKeys(detailsEn, `${panel.key}[details] en`)
        await act(async () => { locale.setLocale('zh') })
        await flushMicrotasks()
        totalViewsChecked += 1
      }

      // Empty state resilience in both languages through a fresh empty real SlotRenderer harness
      await harness.rt.dispose()
      activeRuntimes.pop()

      locale.setLocale('zh')
      const emptyHarness = await createRealRendererHarness(locale)
      emptyHarness.registerPanels([panel])
      const emptyRef = await emptyHarness.seedSession({
        id: activeId,
        title: '',
        cwd: '/tmp/company-ws-empty',
        preset: 'ceo',
      })
      const emptyView = renderTestSlot(
        emptyHarness.rt,
        panel.slot,
        buildOwnerProps({ panel, sessionId: activeId, empty: true }),
        panel.slot === 'sidebar.right.pane.tab'
          ? { entryKey: panel.key, session: emptyRef }
          : { entryKey: panel.key },
      )
      await flushMicrotasks()
      assertNoRawI18nKeys(emptyView.container.textContent ?? '', `${panel.key} empty zh`)
      await act(async () => { locale.setLocale('en') })
      await flushMicrotasks()
      assertEnglishUiClean(emptyView.container.textContent ?? '', `${panel.key} empty en`)
      assertNoRawI18nKeys(emptyView.container.textContent ?? '', `${panel.key} empty en`)

      await emptyHarness.rt.dispose()
      activeRuntimes.pop()
    }

    // fail-closed: ensure panels AND their sub-sections / collapsible detail views were actually walked
    expect(totalViewsChecked, 'generator must walk panels AND their sub-sections').toBeGreaterThanOrEqual(8)
  })

  clientTest('keepMounted session/address switch resets transient filter/check state without unmounting (BUG-489, BUG-517)', async ({ mock, start }) => {
    const sessA = 'sess-km-A' as SessionId
    const sessB = 'sess-km-B' as SessionId
    const markerA = 'KEEP_MOUNTED_ONLY_A'
    const markerB = 'KEEP_MOUNTED_ONLY_B'

    mock.load({
      unary: {
        'workspaceFiles/read': (sessionId: unknown, path: unknown) => {
          const sid = typeof sessionId === 'string' ? sessionId : ''
          const p = typeof path === 'string' ? path : ''
          if (p.includes('deliverables-index.json')) {
            return ok({ text: makeCatalogJson(sid === String(sessA) ? 'motion-a' : 'motion-b', sid === String(sessA) ? markerA : markerB), eof: true })
          }
          if (p.includes('motion-ledger.md')) {
            return ok({ text: makeLedgerMarkdown(sid === String(sessA) ? 'motion-a' : 'motion-b', sid === String(sessA) ? markerA : markerB), eof: true })
          }
          return ok({ text: '', eof: true })
        },
        'session/page': ok({ records: [], hasMore: false }),
        'commands/execute': ok({ result: { kind: 'success', text: 'CHECK_OK_MOTION_A' } }),
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'en' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
      stream: {
        'session/follow': frames([]),
      },
    })

    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as LocaleController
    locale.setLocale('en')
    const panels = discoverCompanyPanels(slots)

    // 1) ArchiveHubTab / DeliverablesTab: changing filter & search on session A must reset on true keepMounted
    //    sessionId switch (A → B → A) with ZERO unmount (verified via mountCounts === 1; same SessionRef keeps
    //    SlotErrorBoundary key stable while ownerProps updates sessionId, matching HqLedgerView / keepMounted tab).
    const archivePanel = panels.find(p => p.key === 'dsh-company-pack/archive')
    expect(archivePanel).toBeDefined()
    const archHarness = await createRealRendererHarness(locale)
    archHarness.registerPanels([archivePanel!])
    const refA = await archHarness.seedSession({ id: sessA, title: 'KM A', cwd: '/tmp/ws-km-a', preset: 'ceo', retainedMain: true })
    await archHarness.seedSession({ id: sessB, title: 'KM B', cwd: '/tmp/ws-km-b', preset: 'ceo', retainedMain: true })

    const archView = renderTestSlot(
      archHarness.rt,
      'sidebar.right.pane.tab',
      { ...buildOwnerProps({ panel: archivePanel!, sessionId: sessA }), sessionId: sessA },
      { entryKey: archivePanel!.key, session: refA },
    )
    await flushMicrotasks()
    expect(archHarness.mountCounts.get(archivePanel!.key), 'ArchiveHubTab mounted once initially').toBe(1)
    expect(archView.container.textContent ?? '').toContain(markerA)

    // Activate BOTH a restrictive filter AND a search query on session A
    const filterButtonsA = [...archView.container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')]
    const nonAllBtn = filterButtonsA.find(b => b.getAttribute('aria-pressed') === 'false')
    expect(nonAllBtn, 'DeliverablesTab must expose selectable filter buttons').toBeDefined()
    await act(async () => { nonAllBtn!.click() })
    const searchInputA = archView.container.querySelector<HTMLInputElement>('input')
    expect(searchInputA, 'DeliverablesTab must expose a search input').not.toBeNull()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(searchInputA, 'motion-a')
      searchInputA!.dispatchEvent(new Event('input', { bubbles: true }))
      searchInputA!.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flushMicrotasks()
    expect(nonAllBtn!.getAttribute('aria-pressed')).toBe('true')
    expect(searchInputA!.value).toBe('motion-a')

    // Switch session A → B WITHOUT unmounting (same refA binding → mountCounts MUST stay 1)
    archView.update(
      { ...buildOwnerProps({ panel: archivePanel!, sessionId: sessB }), sessionId: sessB },
      { entryKey: archivePanel!.key, session: refA },
    )
    await flushMicrotasks()
    expect(archHarness.mountCounts.get(archivePanel!.key), 'ArchiveHubTab must NOT unmount across A → B switch').toBe(1)
    const afterSwitchText = archView.container.textContent ?? ''
    expect(afterSwitchText, 'session B deliverables must be visible after keepMounted switch').toContain(markerB)
    expect(afterSwitchText, 'session A deliverables must not bleed into session B').not.toContain(markerA)
    const filterButtonsB = [...archView.container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')]
    expect(filterButtonsB[0]?.getAttribute('aria-pressed'), 'DeliverablesTab filter must reset to first/all on session switch').toBe('true')
    const searchInputB = archView.container.querySelector<HTMLInputElement>('input')
    expect(searchInputB?.value, 'DeliverablesTab search query must reset on session switch').toBe('')

    // Round-trip B → A WITHOUT unmounting (mountCounts MUST still be 1 and filter/search stay clean)
    archView.update(
      { ...buildOwnerProps({ panel: archivePanel!, sessionId: sessA }), sessionId: sessA },
      { entryKey: archivePanel!.key, session: refA },
    )
    await flushMicrotasks()
    expect(archHarness.mountCounts.get(archivePanel!.key), 'ArchiveHubTab must NOT unmount across B → A round-trip').toBe(1)
    expect(archView.container.textContent ?? '').toContain(markerA)
    const filterButtonsReturn = [...archView.container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')]
    expect(filterButtonsReturn[0]?.getAttribute('aria-pressed'), 'DeliverablesTab filter stays reset on B → A round-trip').toBe('true')
    expect(archView.container.querySelector<HTMLInputElement>('input')?.value).toBe('')

    // 2) MotionDossierTab: running a check on motion-a must reset on keepMounted address switch (motion-a → motion-b → motion-a)
    const motionPanel = panels.find(p => p.key.includes('motion'))
    expect(motionPanel).toBeDefined()
    const motionHarness = await createRealRendererHarness(locale)
    motionHarness.registerPanels([motionPanel!])
    const mRefA = await motionHarness.seedSession({ id: sessA, title: 'Motion A', cwd: '/tmp/ws-km-a', preset: 'ceo', retainedMain: true })
    const motionView = renderTestSlot(
      motionHarness.rt,
      'sidebar.right.pane.tab',
      buildOwnerProps({ panel: motionPanel!, sessionId: sessA, motionSlug: 'motion-a' }),
      { entryKey: motionPanel!.key, session: mRefA },
    )
    await flushMicrotasks()
    expect(motionHarness.mountCounts.get(motionPanel!.key), 'MotionDossierTab mounted once initially').toBe(1)
    const checkBtn = motionView.container.querySelector<HTMLButtonElement>('[data-motion-check]')
    expect(checkBtn, 'MotionDossierTab must expose check buttons').not.toBeNull()
    await act(async () => { checkBtn!.click() })
    await flushMicrotasks()
    expect(motionView.container.textContent ?? '').toContain('CHECK_OK_MOTION_A')

    // Switch motion-a → motion-b WITHOUT unmounting (`keepMounted: true`)
    motionView.update(
      buildOwnerProps({ panel: motionPanel!, sessionId: sessA, motionSlug: 'motion-b' }),
      { entryKey: motionPanel!.key, session: mRefA },
    )
    await flushMicrotasks()
    expect(motionHarness.mountCounts.get(motionPanel!.key), 'MotionDossierTab must NOT unmount across motion-a → motion-b').toBe(1)
    const motionBText = motionView.container.textContent ?? ''
    expect(motionBText).toContain('motion-b')
    expect(motionBText, 'motion-a check result must reset when address changes on keepMounted tab').not.toContain('CHECK_OK_MOTION_A')

    // Round-trip motion-b → motion-a WITHOUT unmounting (`CHECK_OK_MOTION_A` must NOT reappear stale)
    motionView.update(
      buildOwnerProps({ panel: motionPanel!, sessionId: sessA, motionSlug: 'motion-a' }),
      { entryKey: motionPanel!.key, session: mRefA },
    )
    await flushMicrotasks()
    expect(motionHarness.mountCounts.get(motionPanel!.key), 'MotionDossierTab must NOT unmount across motion-b → motion-a').toBe(1)
    expect(motionView.container.textContent ?? '').toContain('motion-a')
    expect(motionView.container.textContent ?? '', 'stale check result must not linger on motion-b → motion-a round-trip').not.toContain('CHECK_OK_MOTION_A')
  })

  clientTest('out-of-order delayed RPC response from session A never contaminates session B across data-loading tabs', async ({ mock, start }) => {
    const sessA = 'sess-race-A' as SessionId
    const sessB = 'sess-race-B' as SessionId
    const staleMarker = 'STALE_SESSION_A_NEVER_SHOW'
    const freshMarker = 'FRESH_SESSION_B_VISIBLE'

    const deferredA: Array<{ readonly kind: 'catalog' | 'ledger'; readonly deferred: Deferred<{ ok: true; value: { text: string; eof: true } }> }> = []

    mock.load({
      unary: {
        'workspaceFiles/read': (sessionId: unknown, path: unknown) => {
          const sid = typeof sessionId === 'string' ? sessionId : ''
          const p = typeof path === 'string' ? path : ''
          const isCatalog = p.includes('deliverables-index.json')
          const isLedger = p.includes('motion-ledger.md')
          if (sid === String(sessA) && (isCatalog || isLedger)) {
            const d = createDeferred<{ ok: true; value: { text: string; eof: true } }>()
            deferredA.push({ kind: isCatalog ? 'catalog' : 'ledger', deferred: d })
            return d.promise
          }
          if (isCatalog) return ok({ text: makeCatalogJson('fresh-b-slug', freshMarker), eof: true })
          if (isLedger) return ok({ text: makeLedgerMarkdown('fresh-b-slug', freshMarker), eof: true })
          return ok({ text: '', eof: true })
        },
        'session/page': ok({ records: [], hasMore: false }),
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'en' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
      stream: {
        'session/follow': frames([]),
      },
    })

    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as LocaleController
    locale.setLocale('en')

    const archivePanel = discoverCompanyPanels(slots).find(p => p.key === 'dsh-company-pack/archive')
    expect(archivePanel, 'dsh-company-pack/archive must be registered').toBeDefined()

    const harness = await createRealRendererHarness(locale)
    harness.registerPanels([archivePanel!])
    const refA = await harness.seedSession({ id: sessA, title: 'Race A', cwd: '/tmp/ws-race', preset: 'ceo', retainedMain: true })
    const refB = await harness.seedSession({ id: sessB, title: 'Race B', cwd: '/tmp/ws-race', preset: 'ceo', retainedMain: true })

    // 1) Mount on session A (in-flight slow catalog request queued in deferredA)
    const view = renderTestSlot(
      harness.rt,
      'sidebar.right.pane.tab',
      buildOwnerProps({ panel: archivePanel!, sessionId: sessA }),
      { entryKey: archivePanel!.key, session: refA },
    )
    await flushMicrotasks()
    const tabs = [...view.container.querySelectorAll<HTMLElement>('[role="tab"]')]
    expect(tabs.length, 'ArchiveHubTab must expose sub-section tabs').toBeGreaterThanOrEqual(2)
    await act(async () => { tabs[1]!.click() })
    await flushMicrotasks()
    expect(deferredA.length, 'slow session-A requests must be in-flight before switch').toBeGreaterThanOrEqual(2)

    // 2) Switch rapidly to session B (resolves immediately with FRESH_SESSION_B_VISIBLE)
    view.update(
      buildOwnerProps({ panel: archivePanel!, sessionId: sessB }),
      { entryKey: archivePanel!.key, session: refB },
    )
    await flushMicrotasks()
    expect(view.container.textContent ?? '').toContain(freshMarker)

    // 3) Now resolve session A's delayed stale responses AFTER session B is active
    for (const item of deferredA) {
      const payload = item.kind === 'catalog'
        ? makeCatalogJson('stale-a-slug', staleMarker)
        : makeLedgerMarkdown('stale-a-slug', staleMarker)
      item.deferred.resolve(ok({ text: payload, eof: true }))
    }
    await flushMicrotasks(6)

    const afterRaceLedger = view.container.textContent ?? ''
    expect(afterRaceLedger).toContain(freshMarker)
    expect(afterRaceLedger, 'late session-A ledger response leaked into session B').not.toContain(staleMarker)

    const tabsAfter = [...view.container.querySelectorAll<HTMLElement>('[role="tab"]')]
    await act(async () => { tabsAfter[0]!.click() })
    await flushMicrotasks()
    const afterRaceCatalog = view.container.textContent ?? ''
    expect(afterRaceCatalog).toContain(freshMarker)
    expect(afterRaceCatalog, 'late session-A catalog response leaked into session B').not.toContain(staleMarker)
  })

  clientTest('out-of-order delayed session/page response from session A never contaminates Ops AttentionTab on session B', async ({ mock, start }) => {
    const sessA = 'sess-ops-A' as SessionId
    const sibA = 'sess-ops-A-sib' as SessionId
    const sessB = 'sess-ops-B' as SessionId
    const sibB = 'sess-ops-B-sib' as SessionId
    const staleApproval = 'STALE_OPS_APPROVAL_FROM_A'
    const freshApproval = 'FRESH_OPS_APPROVAL_FROM_B'

    const deferredPageA: Array<Deferred<unknown>> = []
    const makeApprovalRecord = (id: string, reason: string) => ({
      seq: 1,
      event: {
        type: 'approval/asked',
        seq: 1,
        at: Date.now() - 5_000,
        data: { id, callId: id, toolName: 'request_signoff', reason },
      },
    })

    mock.load({
      unary: {
        'workspaceFiles/read': ok({ text: '', eof: true }),
        'workspaceFiles/list': ok({ entries: [] }),
        'session/page': (req: { address?: { sessionId?: string } }) => {
          const sid = req?.address?.sessionId ?? ''
          if (sid === String(sibA)) {
            const d = createDeferred<unknown>()
            deferredPageA.push(d)
            return d.promise
          }
          if (sid === String(sibB)) {
            return ok({ records: [makeApprovalRecord('apr-b', freshApproval)], hasMore: false })
          }
          return ok({ records: [], hasMore: false })
        },
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'en' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
      stream: {
        'session/follow': frames([]),
      },
    })

    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as LocaleController
    locale.setLocale('en')

    const opsPanel = discoverCompanyPanels(slots).find(p => p.key === 'dsh-company-pack/ops')
    expect(opsPanel, 'dsh-company-pack/ops must be registered').toBeDefined()

    const harness = await createRealRendererHarness(locale)
    harness.registerPanels([opsPanel!])
    const refA = await harness.seedSession({ id: sessA, title: 'A Main', cwd: '/tmp/ws-a', preset: 'ceo', retainedMain: true })
    await harness.seedSession({ id: sibA, title: 'A Sibling', cwd: '/tmp/ws-a', preset: 'cfo' })
    const refB = await harness.seedSession({ id: sessB, title: 'B Main', cwd: '/tmp/ws-b', preset: 'ceo', retainedMain: true })
    await harness.seedSession({ id: sibB, title: 'B Sibling', cwd: '/tmp/ws-b', preset: 'cfo' })

    const view = renderTestSlot(
      harness.rt,
      'sidebar.right.pane.tab',
      buildOwnerProps({ panel: opsPanel!, sessionId: sessA }),
      { entryKey: opsPanel!.key, session: refA },
    )
    await flushMicrotasks()
    // V6.5 Slice 2: OpsHubTab is single-axis (0 sub-tabs) and mounts AttentionTab inline immediately.
    expect(view.container.querySelectorAll('[role="tab"]').length).toBe(0)
    expect(view.container.querySelector('[data-ops-layout="single-axis"]')).not.toBeNull()
    expect(deferredPageA.length, 'slow session/page for session A sibling must be in-flight').toBeGreaterThanOrEqual(1)

    // Switch rapidly to session B (different workspace, immediate response with FRESH_OPS_APPROVAL_FROM_B)
    view.update(
      buildOwnerProps({ panel: opsPanel!, sessionId: sessB }),
      { entryKey: opsPanel!.key, session: refB },
    )
    await flushMicrotasks(6)
    expect(view.container.textContent ?? '').toContain(freshApproval)

    // Resolve session A's delayed session/page AFTER session B is active
    for (const d of deferredPageA) {
      d.resolve(ok({ records: [makeApprovalRecord('apr-a', staleApproval)], hasMore: false }))
    }
    await flushMicrotasks(6)

    const afterText = view.container.textContent ?? ''
    expect(afterText).toContain(freshApproval)
    expect(afterText, 'late session-A session/page response leaked into session B AttentionTab').not.toContain(staleApproval)
  })

  clientTest('read-only & unreadable-data safety across HQ cultivation role inspection, archived motion dossier, and failed workspace reads', async ({ mock, start }) => {
    mock.load({
      unary: {
        'workspaceFiles/read': { ok: false, error: 'permission denied' },
        'workspaceFiles/list': { ok: false, error: 'permission denied' },
        // 培养卡 S1：选中非当前会话角色时工坊会话自动起（真 RPC），在此给确定性应答
        'session/create': ok({ sessionId: 'sess-cult-seat' }),
        'session/page': ok({ records: [], hasMore: false }),
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'en' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
      stream: {
        'session/follow': frames([]),
      },
    })

    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as LocaleController
    const panels = discoverCompanyPanels(slots)
    const activeId = 'sess-ro-active' as SessionId

    // 1) Company Roles page: role wall is a one-click drill-down (no tab row).
    const hqPanel = panels.find(p => p.key === 'dsh-company-pack/hq')
    expect(hqPanel).toBeDefined()
    const rolesPanel = panels.find(p => p.key === 'dsh-company-pack/roles')
    expect(rolesPanel).toBeDefined()
    await act(async () => { locale.setLocale('zh') })
    const hqHarness = await createRealRendererHarness(locale)
    hqHarness.registerPanels([rolesPanel!])
    await hqHarness.seedSession({ id: activeId, title: 'RO Active', cwd: '/tmp/ws-ro', preset: 'ceo', retainedMain: true })
    const hqView = renderTestSlot(
      hqHarness.rt,
      'main',
      buildOwnerProps({ panel: rolesPanel!, sessionId: activeId }),
      { entryKey: rolesPanel!.key },
    )
    await flushMicrotasks()
    expect(hqView.container.querySelectorAll('[role="tab"]')).toHaveLength(0)
    const openRoleBtn = hqView.container.querySelector<HTMLElement>('[data-hq-open-role="cfo"]')
    expect(openRoleBtn, 'Company Roles wall must open the role detail by clicking the role name').not.toBeNull()
    await act(async () => { openRoleBtn!.click() })
    await flushMicrotasks()
    expect(hqView.container.querySelector('[data-hq-cultivation-detail]'), 'clicking a role must land on its detail page').not.toBeNull()
    expect(hqView.container.querySelector('[data-hq-cultivate="cfo"]'), 'role detail must expose the cultivation entry').not.toBeNull()
    const loadingStrings = [...new Set(
      [...Object.entries(companyZh), ...Object.entries(companyEn)]
        .filter(([k, v]) => k.toLowerCase().includes('loading') && /读取中|正在读取|加载中|Loading|Reading/i.test(v))
        .map(([, v]) => v)
        .filter(v => !v.includes('{')),
    )]
    expect(loadingStrings.length).toBeGreaterThan(0)
    const assertNotStuckLoading = (text: string, ctxLabel: string): void => {
      for (const marker of loadingStrings) {
        expect(text, `${ctxLabel}: stuck on loading placeholder "${marker}" (BUG-553)`).not.toContain(marker)
      }
    }

    expect(hqView.container.querySelector('[data-hq-cultivation-detail]'), 'cultivating another role must land on the drilldown detail page').not.toBeNull()
    assertNotStuckLoading(hqView.container.textContent ?? '', 'HQ cultivation detail zh')
    assertNoRawI18nKeys(hqView.container.textContent ?? '', 'HQ cultivation detail zh')
    await act(async () => { locale.setLocale('en') })
    await flushMicrotasks()
    assertNotStuckLoading(hqView.container.textContent ?? '', 'HQ cultivation detail en')
    assertEnglishUiClean(hqView.container.textContent ?? '', 'HQ read-only cultivation en')
    assertNoRawI18nKeys(hqView.container.textContent ?? '', 'HQ read-only cultivation en')
    await hqHarness.rt.dispose()
    activeRuntimes.pop()

    // 2) Archived motion dossier renders in read-only mode cleanly in zh & en (check buttons disabled)
    const motionPanel = panels.find(p => p.key.includes('motion'))
    expect(motionPanel).toBeDefined()
    await act(async () => { locale.setLocale('zh') })
    const motionHarness = await createRealRendererHarness(locale)
    motionHarness.registerPanels([motionPanel!])
    const motionRef = await motionHarness.seedSession({ id: activeId, title: 'RO Active', cwd: '/tmp/ws-ro', preset: 'ceo', retainedMain: true })
    const motionView = renderTestSlot(
      motionHarness.rt,
      'sidebar.right.pane.tab',
      buildOwnerProps({ panel: motionPanel!, sessionId: activeId, motionArchived: true }),
      { entryKey: motionPanel!.key, session: motionRef },
    )
    await flushMicrotasks()
    for (const lang of ['zh', 'en'] as const) {
      await act(async () => { locale.setLocale(lang) })
      await flushMicrotasks()
      expect(
        motionView.container.querySelector('[data-motion-archived-checks]'),
        `archived motion dossier must show archived checks note (${lang})`,
      ).not.toBeNull()
      const checkButtons = [...motionView.container.querySelectorAll<HTMLButtonElement>('[data-motion-check]')]
      expect(checkButtons.length, `archived motion dossier must render check buttons (${lang})`).toBeGreaterThan(0)
      for (const btn of checkButtons) {
        expect(btn.disabled, `archived motion check button must be disabled (${lang})`).toBe(true)
      }
      if (lang === 'en') assertEnglishUiClean(motionView.container.textContent ?? '', 'archived motion dossier en')
      assertNoRawI18nKeys(motionView.container.textContent ?? '', `archived motion dossier ${lang}`)
    }
    await motionHarness.rt.dispose()
    activeRuntimes.pop()

    // 3) Unreadable workspace files across Archive tab fail loudly without crashes or raw keys
    const archivePanel = panels.find(p => p.key === 'dsh-company-pack/archive')
    expect(archivePanel).toBeDefined()
    await act(async () => { locale.setLocale('zh') })
    const archHarness = await createRealRendererHarness(locale)
    archHarness.registerPanels([archivePanel!])
    const archRef = await archHarness.seedSession({ id: activeId, title: 'RO Active', cwd: '/tmp/ws-ro', preset: 'ceo', retainedMain: true })
    const archView = renderTestSlot(
      archHarness.rt,
      'sidebar.right.pane.tab',
      buildOwnerProps({ panel: archivePanel!, sessionId: activeId }),
      { entryKey: archivePanel!.key, session: archRef },
    )
    await flushMicrotasks()
    for (const lang of ['zh', 'en'] as const) {
      await act(async () => { locale.setLocale(lang) })
      await flushMicrotasks()
      assertNotStuckLoading(archView.container.textContent ?? '', `unreadable archive ${lang}`)
      if (lang === 'en') assertEnglishUiClean(archView.container.textContent ?? '', 'unreadable archive en')
      assertNoRawI18nKeys(archView.container.textContent ?? '', `unreadable archive ${lang}`)
    }
  })

  clientTest('multi-dimensional world matrix: standard isolation, dual-workspace switch zero bleed, subagent (cwd:undefined + parentId) resilience, and archived filtering · BUG-549 BUG-555 BUG-557 BUG-558 BUG-563', async ({ mock, start }) => {
    const stdId = 'sess-world-std' as SessionId
    const leadA = 'sess-world-lead-a' as SessionId
    const sibA = 'sess-world-sib-a' as SessionId
    const blankA = 'sess-world-blank-a' as SessionId
    const subA = 'sess-world-sub-a' as SessionId
    const subPresetSubagent = 'sess-world-sub-preset-subagent' as SessionId
    const archA = 'sess-world-arch-a' as SessionId
    const archSubA = 'sess-world-arch-sub-a' as SessionId
    const leadB = 'sess-world-lead-b' as SessionId
    const wsAMarker = 'WORLD_MATRIX_WS_A_DELIVERABLE'
    const wsBMarker = 'WORLD_MATRIX_WS_B_DELIVERABLE'
    const archApproval = 'WORLD_ARCHIVED_SHOULD_HIDE'
    const archSubApproval = 'WORLD_ARCHIVED_CHILD_SUBAGENT_HIDE'
    const abortedAsk = 'WORLD_ABORTED_ASK_SHOULD_CLEAR'
    const leadAApproval = 'WORLD_LEAD_A_PENDING_APPROVAL'
    const sibAApproval = 'WORLD_SIBLING_A_PENDING_APPROVAL'
    const subPresetApproval = 'WORLD_COMPANY_PARENT_SUBAGENT_MUST_SHOW'

    const makeApprovalRecord = (id: string, reason: string, seq = 1) => ({
      seq,
      event: {
        type: 'approval/asked',
        seq,
        time: '2026-12-01T10:00:00.000Z',
        data: { id, callId: id, toolName: 'request_signoff', reason },
      },
    })
    const makeAbortedAskRecords = (question: string) => ([
      {
        seq: 1,
        event: {
          type: 'tool/call',
          seq: 1,
          at: Date.parse('2026-12-01T09:58:00.000Z'),
          data: {
            turn: 1,
            step: 1,
            callId: 'call-aborted-ask',
            name: 'ask_user_question',
            arguments: JSON.stringify({ questions: [{ question, options: [{ label: 'Yes' }] }] }),
          },
        },
      },
      {
        seq: 2,
        event: {
          type: 'turn/end',
          seq: 2,
          at: Date.parse('2026-12-01T09:59:00.000Z'),
          data: { turn: 1, reason: { kind: 'interrupted' } },
        },
      },
    ])

    mock.load({
      unary: {
        'session/list': ok({
          items: [
            { sessionId: stdId, title: 'Plain Standard Chat', cwd: '/tmp/ws-plain', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
            { sessionId: leadA, title: 'Alpha Motion Lead', cwd: '/tmp/ws-alpha', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
            { sessionId: sibA, title: 'Alpha CFO Sibling', cwd: '/tmp/ws-alpha', running: false, blank: false, updatedAt: Date.parse('2026-12-01T09:50:00Z') },
            { sessionId: blankA, title: 'Alpha Blank Session', cwd: '/tmp/ws-alpha', running: false, blank: true, updatedAt: Date.parse('2026-12-01T09:40:00Z') },
            { sessionId: subA, title: 'VP-Eng Subagent', parentSessionId: leadA, origin: 'subagent', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:01:00Z') },
            { sessionId: subPresetSubagent, title: 'Subagent With Subagent Preset', parentSessionId: leadA, origin: 'subagent', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:02:00Z') },
            { sessionId: archA, title: 'Archived Alpha Session', cwd: '/tmp/ws-alpha', running: false, blank: false, updatedAt: Date.parse('2026-12-01T09:00:00Z') },
            { sessionId: archSubA, title: 'Archived Alpha Child Subagent', parentSessionId: archA, origin: 'subagent', running: false, blank: false, updatedAt: Date.parse('2026-12-01T09:05:00Z') },
            { sessionId: leadB, title: 'Beta Motion Lead', cwd: '/tmp/ws-beta', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
          ],
        }),
        'workspaceFiles/read': (sessionId: unknown, path: unknown) => {
          const sid = typeof sessionId === 'string' ? sessionId : ''
          const p = typeof path === 'string' ? path : ''
          const marker = sid === String(leadB) ? wsBMarker : wsAMarker
          const slug = sid === String(leadB) ? 'slug-b' : 'slug-a'
          if (p.endsWith('deliverables-index.json')) return ok({ text: makeCatalogJson(slug, marker), eof: true })
          if (p.endsWith('motion-ledger.md')) return ok({ text: makeLedgerMarkdown(slug, marker), eof: true })
          if (p.endsWith('startup.json')) return ok({ text: JSON.stringify({ deliveryMode: 'productized' }), eof: true })
          if (p.endsWith('startup-options.json')) return ok({ text: JSON.stringify({ productTypes: [], deliveryModes: [] }), eof: true })
          return ok({ text: '', eof: true })
        },
        'workspaceFiles/list': ok({ entries: [] }),
        'session/page': (req: { address?: { kind?: string; sessionId?: string; childSessionId?: string } }) => {
          const sid = req?.address?.kind === 'subagent'
            ? (req.address.childSessionId ?? '')
            : (req?.address?.sessionId ?? '')
          if (sid === String(archA)) return ok({ records: [makeApprovalRecord('apr-arch', archApproval)], hasMore: false })
          if (sid === String(archSubA)) return ok({ records: [makeApprovalRecord('apr-arch-sub', archSubApproval)], hasMore: false })
          if (sid === String(leadA)) return ok({ records: [...makeAbortedAskRecords(abortedAsk), makeApprovalRecord('apr-lead-a', leadAApproval, 3)], hasMore: false })
          if (sid === String(sibA)) return ok({ records: [makeApprovalRecord('apr-sib-a', sibAApproval)], hasMore: false })
          if (sid === String(subPresetSubagent)) return ok({ records: [makeApprovalRecord('apr-sub-preset', subPresetApproval)], hasMore: false })
          // 0-event blank or empty subagent sessions return real DSH `past cursor -1` wire error (BUG-458).
          return { ok: false, error: { message: 'session page through seq 9007199254740991 is past cursor -1' } }
        },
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
    const locale = client.ctx.get('locale') as LocaleController
    locale.setLocale('zh')

    // 0. Check real booted `inputTriggers` @ role autocomplete blocks `standard` session (BUG-549)
    const bootedSessions = client.ctx.get('sessions')!
    const bootedTriggers = client.ctx.get('inputTriggers')!
    await bootedSessions.refresh()
    const stdHandle = bootedSessions.retain(stdId, { source: 'mainView' })
    const leadHandle = bootedSessions.retain(leadA, { source: 'mainView' })
    await flushMicrotasks(4)
    if ('update' in bootedSessions.list && typeof bootedSessions.list.update === 'function') {
      const updateList = bootedSessions.list.update as (
        fn: (draft: { projectionsBySession: Record<string, { revision: number; values: Record<string, unknown> }> }) => void,
      ) => void
      await act(async () => {
        updateList((draft) => {
          draft.projectionsBySession = {
            ...draft.projectionsBySession,
            [stdId]: { revision: 1, values: { agentPreset: 'standard' } },
            [leadA]: { revision: 1, values: { agentPreset: 'ceo' } },
          }
        })
      })
    }
    const stdScope = bootedSessions.scope(stdId)
    const leadScope = bootedSessions.scope(leadA)
    const stdController = stdScope === undefined ? undefined : bootedTriggers.sessionOf(stdScope)
    const leadController = leadScope === undefined ? undefined : bootedTriggers.sessionOf(leadScope)
    expect(stdController).toBeDefined()
    expect(leadController).toBeDefined()
    stdController!.track('@', 1, { tier: 'plain' }, 1)
    leadController!.track('@', 1, { tier: 'plain' }, 1)
    await flushMicrotasks(8)
    const stdRoleGroup = stdController!.menu.getSnapshot().groups.find(g => g.source === 'company-roles')
    expect(stdRoleGroup?.items ?? [], 'standard session must receive 0 @ role autocomplete items (BUG-549)').toHaveLength(0)
    const leadRoleGroup = leadController!.menu.getSnapshot().groups.find(g => g.source === 'company-roles')
    expect(leadRoleGroup?.items.length ?? 0, 'company CEO session must receive >= 6 @ role autocomplete items').toBeGreaterThanOrEqual(6)
    stdHandle.release()
    leadHandle.release()

    const panels = discoverCompanyPanels(slots)
    const harness = await createRealRendererHarness(locale)
    harness.registerPanels(panels)

    // Dynamically discover ALL session-scoped company chrome slots (`locale: 'company'`) to prove `standard` isolation (BUG-439 / BUG-448)
    const chromeSlotNames = [
      'conversation.input.left',
      'conversation.composer.dock',
      'conversation.session.header.utilities',
    ] as const
    const companyChromeSlots: Array<{ readonly slot: typeof chromeSlotNames[number]; readonly id: string }> = []
    for (const slot of chromeSlotNames) {
      for (const entry of slots.entries(slot)) {
        const id = entry.options.id
        if (typeof id === 'string' && (entry.locale === 'company' || id.startsWith('company-'))) {
          const regSlots = harness.rt.slots as { register(opts: unknown, comp: unknown): void }
          regSlots.register({
            name: slot,
            id,
            ...(entry.locale === undefined ? {} : { locale: entry.locale }),
            ...(entry.inject === undefined ? {} : { inject: entry.inject }),
          }, entry.component)
          companyChromeSlots.push({ slot, id })
        }
      }
    }

    const refStd = await harness.seedSession({ id: stdId, title: 'Plain Standard Chat', cwd: '/tmp/ws-plain', preset: 'standard', retainedMain: true })
    const refLeadA = await harness.seedSession({
      id: leadA,
      title: 'Alpha Motion Lead',
      cwd: '/tmp/ws-alpha',
      preset: 'ceo',
      retainedMain: true,
      agentTeamMembers: [{ name: 'vp-eng', agentId: String(subA) }],
    })
    await harness.seedSession({ id: sibA, title: 'Alpha CFO Sibling', cwd: '/tmp/ws-alpha', preset: 'cfo' })
    await harness.seedSession({ id: blankA, title: 'Alpha Blank Session', cwd: '/tmp/ws-alpha', preset: 'cmo' })
    const refSubA = await harness.seedSession({ id: subA, title: 'VP-Eng Subagent', cwd: undefined, preset: 'ceo', parentId: leadA, origin: 'subagent' })
    await harness.seedSession({ id: subPresetSubagent, title: 'Subagent Preset Child', cwd: undefined, preset: 'subagent', parentId: leadA, origin: 'subagent' })
    await harness.seedSession({ id: archA, title: 'Archived Alpha Session', cwd: '/tmp/ws-alpha', preset: 'cfo' })
    await harness.seedSession({ id: archSubA, title: 'Archived Alpha Child Subagent', cwd: undefined, preset: 'ceo', parentId: archA, origin: 'subagent' })
    const refLeadB = await harness.seedSession({ id: leadB, title: 'Beta Motion Lead', cwd: '/tmp/ws-beta', preset: 'ceo' })
    await harness.setArchivedIds([archA])

    const renderUntypedSlot = harness.rt.renderSlot.bind(harness.rt) as (
      slot: string,
      ownerProps: Record<string, unknown>,
      opts?: { readonly entryKey?: string; readonly session?: typeof refStd },
    ) => {
      container: HTMLElement
      update: (ownerProps: Record<string, unknown>, opts?: { readonly entryKey?: string; readonly session?: typeof refStd }) => void
    }

    // 1. Standard session: zero company chrome leak across discovered session-scoped chrome slots
    expect(companyChromeSlots.length, 'must discover company chrome slots').toBeGreaterThan(0)
    for (const slot of chromeSlotNames) {
      if (!companyChromeSlots.some(c => c.slot === slot)) continue
      const chromeView = renderUntypedSlot(slot, {}, { session: refStd })
      await flushMicrotasks()
      expect((chromeView.container.textContent ?? '').trim(), `standard session leaked company chrome in ${slot}`).toBe('')
    }

    // 2. HQ main panel positively surfaces active workspace pending approvals while excluding standard, archived, archived-parent
    // subagent, & aborted asks
    const hqPanel = panels.find(p => p.key === 'dsh-company-pack/hq')!
    const hqView = renderUntypedSlot('main', buildOwnerProps({ panel: hqPanel, sessionId: leadA }), { entryKey: hqPanel.key })
    await flushMicrotasks(6)
    const hqText = hqView.container.textContent ?? ''
    expect(hqText, 'HQ must positively surface active company pending approval').toContain(leadAApproval)
    expect(hqText, 'HQ must preserve company-parent subagent with preset=subagent (BUG-558)').toContain(subPresetApproval)
    expect(hqText, 'HQ must clear aborted ask_user_question on turn/end (BUG-557)').not.toContain(abortedAsk)
    expect(hqText).not.toContain(archApproval)
    expect(hqText, 'HQ must exclude child subagent of archived parent (BUG-563)').not.toContain(archSubApproval)
    expect(hqText).not.toContain('Plain Standard Chat')
    expect(hqText).not.toContain('Archived Alpha Session')
    assertNoRawI18nKeys(hqText, 'world-matrix HQ zh')

    // 3. Dual workspace switch (ws-alpha -> ws-beta) on Archive panel: zero old-workspace bleed
    const archivePanel = panels.find(p => p.key === 'dsh-company-pack/archive')!
    const archView = renderUntypedSlot('sidebar.right.pane.tab', buildOwnerProps({ panel: archivePanel, sessionId: leadA }), {
      entryKey: archivePanel.key,
      session: refLeadA,
    })
    await flushMicrotasks(6)
    expect(archView.container.textContent ?? '').toContain(wsAMarker)
    archView.update(buildOwnerProps({ panel: archivePanel, sessionId: leadB }), {
      entryKey: archivePanel.key,
      session: refLeadB,
    })
    await flushMicrotasks(6)
    const afterSwitchText = archView.container.textContent ?? ''
    expect(afterSwitchText).toContain(wsBMarker)
    expect(afterSwitchText, 'ws-alpha deliverable leaked into ws-beta after workspace switch').not.toContain(wsAMarker)

    // 4. Subagent context (cwd: undefined, parentId: leadA): Ops AttentionTab resolves parent workspace,
    // positively renders sibling & company-parent subagent pending items, treats blank `past cursor -1` sibling as clean empty
    // history (BUG-458),
    // and hides archived parent + archived child subagent approvals (BUG-438 / BUG-563)
    const opsPanel = panels.find(p => p.key === 'dsh-company-pack/ops')!
    const opsView = renderUntypedSlot('sidebar.right.pane.tab', buildOwnerProps({ panel: opsPanel, sessionId: subA }), {
      entryKey: opsPanel.key,
      session: refSubA,
    })
    await flushMicrotasks(8)
    // V6.5 Slice 2: OpsHubTab is single-axis (0 sub-tabs); blockers + executive seats are visible immediately.
    expect(opsView.container.querySelectorAll('[role="tab"]').length).toBe(0)
    const subAttentionText = opsView.container.textContent ?? ''
    expect(subAttentionText, 'subagent main view must positively preserve workspace sibling pending item').toContain(sibAApproval)
    expect(subAttentionText, 'subagent main view must preserve company-parent subagent pending item (BUG-558)').toContain(subPresetApproval)
    expect(subAttentionText, 'subagent main view must resolve parent workspace (BUG-535)').not.toContain('工作区还没就绪')
    expect(subAttentionText, 'blank 0-event sibling past cursor -1 must not fail-loud as read error (BUG-458)').not.toContain('历史读不到')
    expect(subAttentionText, 'approval timestamps must render valid dates (real event.time ISO format)').not.toContain('Invalid Date')
    expect(subAttentionText, 'archived session approval must stay hidden (BUG-438)').not.toContain(archApproval)
    expect(subAttentionText, 'archived parent child subagent approval must stay hidden (BUG-563)').not.toContain(archSubApproval)
    assertNoRawI18nKeys(subAttentionText, 'world-matrix subagent ops zh')

    // 5. Real LiveMatterDesk seats & collapsible DagPanel/DelegationFlowPanel teammate identity from parent `agentTeam.members`
    // overrides inherited `ceo` preset (BUG-555)
    const seatsText = opsView.container.querySelector('[data-ops-section="seats"]')?.textContent ?? ''
    expect(seatsText, 'LiveMatterDesk seats must resolve teammate identity VP-Eng from parent agentTeam.members (BUG-555)').toContain('VP-Eng')
    expect(seatsText, 'LiveMatterDesk seats must NOT misidentify teammate subA as CEO (BUG-555)').not.toContain('CEO')
    const detailsEl = opsView.container.querySelector<HTMLDetailsElement>('[data-ops-details="tasks-dag"]')
    expect(detailsEl).not.toBeNull()
    await act(async () => {
      detailsEl!.open = true
      detailsEl!.dispatchEvent(new Event('toggle'))
    })
    await flushMicrotasks(6)
    const opsDetailsEl = opsView.container.querySelector(`.${liveMatterCss['wk-ops-details-body']}`)
    const l0NodesText = [...(opsDetailsEl?.querySelectorAll('li[data-depth="0"]') ?? [])].map(el => el.textContent ?? '').join(' ')
    const l1NodesText = [...(opsDetailsEl?.querySelectorAll('li[data-depth="1"]') ?? [])].map(el => el.textContent ?? '').join(' ')
    expect(l0NodesText, 'DelegationFlow L0 root Lead should show CEO from live projections (BUG-598)').toContain('CEO')
    expect(l1NodesText, 'DelegationFlow L1 teammate subA must resolve VP-Eng from parent agentTeam.members (BUG-555)').toContain('VP-Eng')
    expect(l1NodesText, 'DagPanel / DelegationFlow L1 teammate subA must NOT misidentify as CEO (BUG-555)').not.toContain('CEO')
  })

  clientTest('real ResourceRegistry pipeline: date-prefixed slug normalization, legacy Chinese-key meta normalization, and reactive error locale switching · BUG-546 BUG-548 BUG-568', async ({ mock, start }) => {
    const legacyMetaBody = [
      'kickoff: 2026-12-01',
      '类型: 决策',
      '结果: 已采纳',
      '一句话结论: LEGACY_CHINESE_META_SUMMARY',
    ].join('\n')
    const parsedLegacy = parseMeta(legacyMetaBody)
    expect(metaProblemsOf(parsedLegacy.fields), 'legacy Chinese-key meta.md must validate cleanly (BUG-568)').toEqual([])
    const legacyType = normalizeMetaType(metaFieldOf(parsedLegacy.fields, 'type'))
    const legacyResult = normalizeMetaResult(metaFieldOf(parsedLegacy.fields, 'result'))
    const legacySummary = metaFieldOf(parsedLegacy.fields, 'summary')
    expect({ legacyType, legacyResult, legacySummary }).toEqual({
      legacyType: 'decision',
      legacyResult: 'accepted',
      legacySummary: 'LEGACY_CHINESE_META_SUMMARY',
    })

    const sessId = 'sess-res-real' as SessionId
    const datedSlug = '2026-12-01-reconciliation-demo'
    const bareSlug = 'reconciliation-demo'
    const realCatalogJson = JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-01T10:00:00Z',
      entries: [
        {
          dir: `${RUN_BUNDLE_PATHS.deliverables}/${datedSlug}`,
          path: `${RUN_BUNDLE_PATHS.deliverables}/${datedSlug}/final.md`,
          root: RUN_BUNDLE_PATHS.deliverables,
          slug: datedSlug,
          kickoff: '2026-12-01',
          type: legacyType,
          result: legacyResult,
          summary: legacySummary,
          ledgered: true,
          presented: true,
          metaProblem: null,
        },
      ],
    })
    const realLedgerMd = makeLedgerMarkdown(bareSlug, legacySummary)

    mock.load({
      unary: {
        'session/list': ok({
          items: [
            { sessionId: sessId, title: 'Resource Lead', cwd: '/tmp/ws-res', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
          ],
        }),
        'workspaceFiles/read': (_sessionId: unknown, path: unknown) => {
          const p = typeof path === 'string' ? path : ''
          if (p.endsWith('deliverables-index.json')) return ok({ text: realCatalogJson, eof: true })
          if (p.endsWith('motion-ledger.md')) return ok({ text: realLedgerMd, eof: true })
          if (p.endsWith('final.md')) return ok({ text: '# Final\n\nDATE_PREFIX_BODY_OK', eof: true })
          return ok({ text: '', eof: true })
        },
        'workspaceFiles/list': ok({ entries: [] }),
        'session/page': ok({ records: [], hasMore: false }),
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'zh' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
      stream: { 'session/follow': frames([]) },
    })

    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as LocaleController
    const resources = client.ctx.get('resources') as {
      source(address: string): {
        getSnapshot(): { status: string; value?: unknown; failure?: unknown }
        subscribe(fn: () => void): () => void
      }
    }
    locale.setLocale('zh')

    const motionPanel = discoverCompanyPanels(slots).find(p => p.key.includes('motion'))!
    const harness = await createRealRendererHarness(locale)
    harness.registerPanels([motionPanel])
    const ref = await harness.seedSession({ id: sessId, title: 'Resource Lead', cwd: '/tmp/ws-res', preset: 'ceo', retainedMain: true })

    const useRealResource = (address: string) => {
      const src = resources.source(address)
      const subscribe = useCallback((cb: () => void) => src.subscribe(cb), [src])
      const getSnapshot = useCallback(() => src.getSnapshot(), [src])
      return useSyncExternalStore(subscribe, getSnapshot)
    }
    const makeRealProps = (address: string): Record<string, unknown> => ({
      useTabInfo: () => ({
        tab: { id: 'tab-real-motion', contentId: address },
        panel: { id: 'sidebar-right' },
        sidebar: { fullscreen: false },
      }),
      useResource: useRealResource,
    })

    // 1. Bare slug resolves date-prefixed catalog dir via real ResourceRegistry + catalog normalization (BUG-546 / BUG-568)
    const renderMotion = harness.rt.renderSlot.bind(harness.rt) as (
      slot: string,
      ownerProps: Record<string, unknown>,
      opts: { readonly entryKey: string; readonly session: typeof ref },
    ) => {
      container: HTMLElement
      update: (ownerProps: Record<string, unknown>, opts: { readonly entryKey: string; readonly session: typeof ref }) => void
    }
    const view = renderMotion('sidebar.right.pane.tab', makeRealProps(companyMotionAddress(sessId, bareSlug)), {
      entryKey: motionPanel.key,
      session: ref,
    })
    await flushMicrotasks(12)
    const matchedText = view.container.textContent ?? ''
    expect(matchedText, 'bare slug must resolve date-prefixed deliverable & legacy meta summary (BUG-546 / BUG-568)').toContain('LEGACY_CHINESE_META_SUMMARY')
    expect(matchedText).toContain('DATE_PREFIX_BODY_OK')

    // 2. Missing resource yields failure in zh, then re-translates reactively on live `zh -> en` switch (BUG-548)
    view.update(makeRealProps(companyMotionAddress(sessId, 'nonexistent-motion')), {
      entryKey: motionPanel.key,
      session: ref,
    })
    await flushMicrotasks(10)
    const zhErrorText = view.container.textContent ?? ''
    expect(zhErrorText).toContain(companyZh['resource.motion.notFound'])
    await act(async () => { locale.setLocale('en') })
    await flushMicrotasks(6)
    const enErrorText = view.container.textContent ?? ''
    expect(enErrorText).toContain(companyEn['resource.motion.notFound'])
    assertEnglishUiClean(enErrorText, 'real ResourceRegistry error switch zh->en (BUG-548)')
    assertNoRawI18nKeys(enErrorText, 'real ResourceRegistry error switch en')
  })

  clientTest('HMR dispose two-halves: all company entries across all 23 client slots disappear AND neighbor built-in slots remain intact', async ({ mock, start }) => {
    mock.load({ unary: { 'workspaceFiles/read': ok({ text: '', eof: true }) } })
    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry

    const allCompanyBefore = discoverAllCompanySlotEntries(slots)
    const neighborCountsBefore = new Map<string, number>()
    for (const slotName of ALL_COMPANY_SLOT_NAMES) {
      const count = slots.entries(slotName).filter(e => !isCompanySlotEntry(e)).length
      neighborCountsBefore.set(slotName, count)
    }
    const totalNeighborsBefore = [...neighborCountsBefore.values()].reduce((a, b) => a + b, 0)

    // fail-closed preconditions: both company and neighbor built-in sets must be non-empty across slots
    expect(allCompanyBefore.length, 'must discover all company entries across client slots').toBeGreaterThanOrEqual(18)
    expect(totalNeighborsBefore, 'must observe non-empty neighbor built-in slots').toBeGreaterThan(0)

    const companyEntry = [...client.ctx.loader.entries()].find(e => e.options.name === 'dsh-company-pack')
    expect(companyEntry?.fiber).toBeDefined()
    await companyEntry!.fiber!.dispose()

    // Half 1: every company entry across all 23 client slot names is gone
    expect(discoverAllCompanySlotEntries(slots), 'all company slot entries across all 23 slots must be 0 after dispose').toEqual([])

    // Half 2: neighbor built-in slots across all 23 slot names are untouched
    for (const slotName of ALL_COMPANY_SLOT_NAMES) {
      const countAfter = slots.entries(slotName).filter(e => !isCompanySlotEntry(e)).length
      expect(countAfter, `neighbor built-in count in slot "${slotName}" changed on dispose`).toBe(neighborCountsBefore.get(slotName))
    }
  })

  clientTest('mounted OpsHubTab/AttentionTab renders StreamErrorNotice, preserves projection data, and recovers when session/follow, workspace/follow, and session/control fail', async ({ mock, start }) => {
    const sessA = 'sess-follow-drop' as SessionId
    const sessB = 'sess-follow-recovery' as SessionId
    const sessStandby = 'sess-follow-blank-standby' as SessionId
    const streamDropMessage = 'simulated-follow-drop'
    mock.load({
      unary: {
        'session/list': ok({
          items: [
            { sessionId: sessA, title: 'Follow Drop CEO', cwd: '/tmp/ws-follow', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
            { sessionId: sessB, title: 'Follow Recovery CEO', cwd: '/tmp/ws-follow', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:01:00Z') },
            { sessionId: sessStandby, title: 'Standby', cwd: '/tmp/ws-follow', running: false, blank: true, updatedAt: Date.parse('2026-12-01T09:59:00Z') },
          ],
        }),
        'session/create': ok({ sessionId: sessStandby }),
        'workspaceFiles/read': ok({ text: '', eof: true }),
        'workspaceFiles/list': ok({ entries: [] }),
        'commands/execute': ok({ result: { kind: 'success', text: 'CHECK_OK' } }),
        'session/page': ok({ records: [], hasMore: false }),
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'en' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
      stream: {
        'workspace/follow': openStream([{
          type: 'baseline',
          value: {
            items: [{ workspaceId: 'ws-follow', path: '/tmp/ws-follow', title: 'Follow WS', sessionIds: [sessA, sessB, sessStandby], createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T10:00:00Z' }],
            archivedSessionIds: [],
            pinnedSessionIds: [],
          },
        }]),
        'session/control': openStream([{
          type: 'baseline',
          value: {
            projections: {
              [sessA]: { asOfSeq: 0, values: { agentPreset: 'ceo' } },
              [sessB]: { asOfSeq: 0, values: { agentPreset: 'ceo' } },
              [sessStandby]: { asOfSeq: 0, values: { agentPreset: 'ceo' } },
            },
          },
        }]),
        'session/follow': openStream([{
          type: 'snapshot',
          header: { version: 3, id: sessA, createdAt: Date.parse('2026-12-01T10:00:00Z'), cwd: '/tmp/ws-follow', isSeeded: false },
          cursor: -1,
          records: [],
          hasMore: false,
          projections: { kind: 'sequenced', asOfSeq: -1, values: { agentPreset: 'ceo' } },
          assistantStream: { revision: 0 },
        }]),
      },
    })

    const client = await start()
    const bootedSessions = client.ctx.get('sessions')!
    await bootedSessions.refresh()
    const handle = bootedSessions.retain(sessA, { source: 'mainView' })
    await mock.streams.opened('session/follow', 1)
    await mock.streams.opened('workspace/follow', 1)
    await mock.streams.opened('session/control', 1)

    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as LocaleController
    locale.setLocale('en')

    const opsPanel = discoverCompanyPanels(slots).find(p => p.key === 'dsh-company-pack/ops')
    expect(opsPanel, 'dsh-company-pack/ops must be registered').toBeDefined()

    const harness = await createRealRendererHarness(locale)
    harness.registerPanels([opsPanel!])
    const refA = await harness.seedSession({
      id: sessA,
      title: 'Follow Drop CEO',
      cwd: '/tmp/ws-follow',
      preset: 'ceo',
      retainedMain: true,
      agentTeamMembers: [{ name: 'PreservedSeatMarker', agentId: 'child-vp', role: 'vp-eng' }],
    })
    const refB = await harness.seedSession({
      id: sessB,
      title: 'Follow Recovery CEO',
      cwd: '/tmp/ws-follow',
      preset: 'ceo',
      retainedMain: true,
      agentTeamMembers: [{ name: 'RecoveredSeatMarker', agentId: 'child-cmo', role: 'cmo' }],
    })

    const renderSlotView = harness.rt.renderSlot.bind(harness.rt) as (
      slot: string,
      ownerProps: Record<string, unknown>,
      opts: { readonly entryKey: string; readonly session: typeof refA },
    ) => {
      container: HTMLElement
      update: (ownerProps: Record<string, unknown>, opts: { readonly entryKey: string; readonly session: typeof refA }) => void
    }
    const view = renderSlotView('sidebar.right.pane.tab', buildOwnerProps({ panel: opsPanel!, sessionId: sessA }), {
      entryKey: opsPanel!.key,
      session: refA,
    })
    await flushMicrotasks(8)
    await mock.streams.opened('session/follow', 1)
    expect(view.container.textContent ?? '').toContain('PreservedSeatMarker')
    expect(view.container.textContent ?? '').not.toContain(streamDropMessage)

    // Drop all three live streams while OpsHubTab + inline AttentionTab remain mounted
    expect(mock.streams.fail('session/follow', new Error(streamDropMessage))).toBeGreaterThanOrEqual(1)
    expect(mock.streams.fail('workspace/follow', new Error('simulated-ws-drop'))).toBeGreaterThanOrEqual(1)
    expect(mock.streams.fail('session/control', new Error('simulated-ctrl-drop'))).toBeGreaterThanOrEqual(1)
    await Promise.all([
      mock.streams.drained('session/follow'),
      mock.streams.drained('workspace/follow'),
      mock.streams.drained('session/control'),
    ])
    await flushMicrotasks(10)

    const errorDomText = view.container.textContent ?? ''
    expect(errorDomText).toContain(streamDropMessage)
    const statusBanner = view.container.querySelector('[role="status"]')
    expect(statusBanner?.textContent ?? '').toContain(streamDropMessage)
    // Projected team seat stays visible when live stream drops (BUG-105)
    expect(errorDomText).toContain('PreservedSeatMarker')

    // Switch session on mounted OpsHubTab + re-retain cleanly -> streamError clears and new session renders
    view.update(buildOwnerProps({ panel: opsPanel!, sessionId: sessB }), {
      entryKey: opsPanel!.key,
      session: refB,
    })
    await flushMicrotasks(10)
    const recoveredDomText = view.container.textContent ?? ''
    expect(recoveredDomText).toContain('RecoveredSeatMarker')
    expect(recoveredDomText).not.toContain(streamDropMessage)

    handle.release()
    const nextHandle = bootedSessions.retain(sessB, { source: 'mainView' })
    await flushMicrotasks(6)
    expect(nextHandle.binding).toBeDefined()
    nextHandle.release()
  })
})
