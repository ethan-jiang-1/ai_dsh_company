// @vitest-environment happy-dom
/**
 * Company panel contract generator (`shape: generator`, keyless, DSH-native `createClientTest`).
 *
 * Addresses the recurring client UI failure classes (live locale switching, session-switch
 * out-of-order RPC races, empty/archived state leaks, and two-half HMR dispose safety) by
 * dynamically discovering ALL company panels registered in a real booted client (`sidebar.right.pane.tab`
 * and `main` slots) and walking every `role="tab"` sub-section in each panel — zero hardcoded
 * panel/section shadow list. Any future company tab or sub-section is automatically covered.
 *
 * Proves (keyless, ~2s, zero browser):
 * 1. Live `zh ↔ en` switching across every discovered company panel & every sub-section:
 *    zero leaked CJK / Chinese punctuation / raw ISO timestamps in `en`, and zero raw i18n keys
 *    in both `zh` and `en`.
 * 2. Out-of-order session-switch RPC race: slow `workspaceFiles/read` and `session/page` responses
 *    from session A resolving after switching to session B never contaminate session B's DOM.
 * 3. Empty & archived states: every discovered panel & sub-section renders cleanly with empty data,
 *    never leaks archived sessions, and survives interactive sub-tab switching without throws.
 * 4. Two-half HMR `dispose()`: disposing `dsh-company-pack` removes 100% of company panel/tab
 *    contributions while preserving all neighbor built-in slot registrations.
 *
 * Does NOT prove: real Chromium CSS geometry, contrast, or narrow-viewport overflow
 * (covered by `checks/lanes/ui-scene.entry.mjs --audit-layout`).
 */
import { act, createElement, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { frames, ok } from '@deepseek-ai/dsh-remote-mock'
import { bundleRoster, WEB_PROFILE_BUNDLES } from '@deepseek-ai/dsh-client-test-runtime/assembly/bundle-roster'
import { createClientTest } from '@deepseek-ai/dsh-client-test-runtime/assembly'
import * as companyClient from '../../packages/company-pack/src/client/index.ts'
import { COMPANY_NS, zh as companyZh, type CompanyT } from '../../packages/company-pack/src/client/locales.ts'
import {
  companyMotionAddress,
  companyRoleAddress,
  type CompanyMotionResourceData,
  type CompanyRoleResourceData,
} from '../../packages/company-pack/src/client/ux/company-resources.tsx'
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

const mountedRoots: Array<{ unmount: () => void; host: HTMLElement }> = []

function mountHost(): { host: HTMLElement; root: ReturnType<typeof createRoot> } {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  mountedRoots.push({ unmount: () => root.unmount(), host })
  return { host, root }
}

afterEach(() => {
  while (mountedRoots.length > 0) {
    const item = mountedRoots.pop()!
    act(() => { item.unmount() })
    item.host.remove()
  }
})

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

/** Materialize `hooks` injected by a slot entry into `use<Name>` selector hooks. */
function materializeHooks(injected: Record<string, unknown>): Record<string, unknown> {
  const hooks = (injected as { readonly hooks?: Record<string, { getSnapshot(): unknown; subscribe?: (fn: () => void) => () => void }> }).hooks
  if (hooks === undefined) return {}
  return Object.fromEntries(
    Object.entries(hooks).map(([name, src]) => [
      `use${name.charAt(0).toUpperCase()}${name.slice(1)}`,
      (sel: (v: unknown) => unknown) => sel(src.getSnapshot()),
    ]),
  )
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
    ],
  })
}

function makeSessionState(options: {
  readonly activeId: SessionId
  readonly archivedId?: SessionId | undefined
  readonly archivedTitle?: string | undefined
  readonly empty?: boolean | undefined
}) {
  if (options.empty === true) {
    return {
      sessionsState: { byId: {}, projectionsBySession: {} },
      workspacesState: { archivedSessionIds: [] as readonly SessionId[] },
    }
  }
  const byId: Record<string, Record<string, unknown>> = {
    [options.activeId]: {
      id: options.activeId,
      title: `Active Motion ${String(options.activeId)}`,
      displayTitle: `Active Motion ${String(options.activeId)}`,
      cwd: '/tmp/company-ws',
      updatedAt: Date.parse('2026-12-01T10:00:00Z'),
      retainedBy: { mainView: 1 },
    },
  }
  const projectionsBySession: Record<string, { values: Record<string, unknown> }> = {
    [options.activeId]: {
      values: { agentPreset: 'ceo', agentTeam: { members: [], tasks: [] } },
    },
  }
  const archivedSessionIds: SessionId[] = []
  if (options.archivedId !== undefined) {
    byId[options.archivedId] = {
      id: options.archivedId,
      title: options.archivedTitle ?? 'ARCHIVED_GHOST_SESSION',
      displayTitle: options.archivedTitle ?? 'ARCHIVED_GHOST_SESSION',
      cwd: '/tmp/company-ws',
      updatedAt: Date.parse('2026-12-01T09:00:00Z'),
    }
    projectionsBySession[options.archivedId] = { values: { agentPreset: 'cfo' } }
    archivedSessionIds.push(options.archivedId)
  }
  return {
    sessionsState: { byId, projectionsBySession },
    workspacesState: { archivedSessionIds },
  }
}

function buildPanelProps(options: {
  readonly panel: DiscoveredPanel
  readonly sessionId: SessionId
  readonly t: CompanyT
  readonly sessionsState: { byId: Record<string, unknown>; projectionsBySession: Record<string, { values: Record<string, unknown> }> }
  readonly workspacesState: { archivedSessionIds: readonly SessionId[] }
  readonly empty?: boolean | undefined
  readonly motionArchived?: boolean | undefined
}): Record<string, unknown> {
  const injected = options.panel.entry.inject?.(options.sessionId) ?? {}
  const hookProps = materializeHooks(injected)
  const useSessions = <S,>(sel: (state: typeof options.sessionsState) => S): S => sel(options.sessionsState)
  const useWorkspaces = <S,>(sel: (state: typeof options.workspacesState) => S): S => sel(options.workspacesState)
  const useProjection = <S,>(_key: string, sel?: (v: unknown) => S): unknown => (sel === undefined ? undefined : sel(undefined))
  const isMotion = options.panel.key.includes('motion')
  const isRole = options.panel.key.includes('role')
  // Use real address builders from company-resources.tsx (zero shadow URI format)
  const contentId = isMotion
    ? companyMotionAddress(options.sessionId, 'demo-motion')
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
        slug: 'demo-motion',
        sessionId: options.sessionId,
        dir: `${RUN_BUNDLE_PATHS.deliverables}/demo-motion`,
        finalPath: `${RUN_BUNDLE_PATHS.deliverables}/demo-motion/final.md`,
        finalPreview: '# Executive Summary\n\nAll gates verified.',
        drafts: [],
        kickoff: '2026-12-01',
        type: 'decision',
        result: 'go',
        participants: 'CEO, VP-Eng',
        wallClock: '3m',
        summary: 'Executive kickoff completed cleanly',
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
        { slug: 'demo-motion', date: '2026-12-01', summary: 'Executive kickoff completed cleanly' },
      ],
      partialWarnings: [],
    }
    return { status: 'ready', value: roleValue }
  }
  return {
    sessionId: options.sessionId,
    renderSlot: () => null,
    renderFactorySlot: () => null,
    SessionProvider: ({ children }: { children?: unknown }) => children,
    useSessions,
    useWorkspaces,
    useProjection,
    useTabInfo,
    useResource,
    ...injected,
    ...hookProps,
    t: options.t,
  }
}

async function flushMicrotasks(rounds = 3): Promise<void> {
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

describe('company panel contract generator (all registered panels × universal UI invariants)', () => {
  clientTest('every discovered panel & sub-section passes live zh↔en switching, empty/archived safety, and zero raw i18n keys', async ({ mock, start }) => {
    const ledgerText = makeLedgerMarkdown('demo-motion', 'Executive kickoff completed cleanly')
    const catalogText = makeCatalogJson('demo-motion', 'Executive kickoff completed cleanly')
    mock.load({
      unary: {
        'workspaceFiles/read': (_sessionId: unknown, path: unknown) => {
          const p = String(path ?? '')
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
    const locale = client.ctx.get('locale') as {
      bind(ns: string): CompanyT
      setLocale(id: 'zh' | 'en'): void
    }

    const panels = discoverCompanyPanels(slots)
    // fail-closed: discovering 0 panels would make the loop vacuously pass.
    expect(panels.length, 'must discover all registered company panels (ops/archive/motion/role/hq)').toBeGreaterThanOrEqual(3)

    const activeId = 'sess-gen-active' as SessionId
    const archivedId = 'sess-gen-archived' as SessionId
    const archivedGhost = 'ARCHIVED_GHOST_SHOULD_NEVER_RENDER'
    const populated = makeSessionState({ activeId, archivedId, archivedTitle: archivedGhost })
    const empty = makeSessionState({ activeId, empty: true })

    let totalViewsChecked = 0
    for (const panel of panels) {
      const { host, root } = mountHost()
      const renderPanel = async (lang: 'zh' | 'en', state: typeof populated, emptyMode = false) => {
        locale.setLocale(lang)
        await act(async () => {
          root.render(createElement(panel.entry.component, buildPanelProps({
            panel,
            sessionId: activeId,
            t: locale.bind(COMPANY_NS),
            sessionsState: state.sessionsState,
            workspacesState: state.workspacesState,
            empty: emptyMode,
          })))
        })
        await flushMicrotasks()
      }

      // 1) Populated state: zh → en → zh across every discovered role="tab" sub-section
      await renderPanel('zh', populated)
      const initialTabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
      const sectionCount = Math.max(1, initialTabs.length)

      for (let idx = 0; idx < sectionCount; idx += 1) {
        if (initialTabs.length > 0) {
          const tabBtnsZh = [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
          if (tabBtnsZh[idx] !== undefined) {
            await act(async () => { tabBtnsZh[idx]!.click() })
            await flushMicrotasks(2)
          }
        }
        const zhText = host.textContent ?? ''
        expect(zhText.trim(), `${panel.key}[section ${String(idx)}] zh must render non-empty`).not.toBe('')
        expect(zhText, `${panel.key}[section ${String(idx)}] zh must not leak archived session`).not.toContain(archivedGhost)
        assertNoRawI18nKeys(zhText, `${panel.key}[section ${String(idx)}] zh`)

        // Live switch to English without unmounting
        await renderPanel('en', populated)
        const enText = host.textContent ?? ''
        assertEnglishUiClean(enText, `${panel.key}[section ${String(idx)}] live en switch`)
        assertNoRawI18nKeys(enText, `${panel.key}[section ${String(idx)}] en`)
        expect(enText, `${panel.key}[section ${String(idx)}] en must not leak archived session`).not.toContain(archivedGhost)

        // Live switch back to Chinese (keeps active section ready for next tab click)
        await renderPanel('zh', populated)
        assertNoRawI18nKeys(host.textContent ?? '', `${panel.key}[section ${String(idx)}] zh restore`)
        totalViewsChecked += 1
      }

      // 2) Empty state resilience in both languages
      await renderPanel('zh', empty, true)
      assertNoRawI18nKeys(host.textContent ?? '', `${panel.key} empty zh`)
      await renderPanel('en', empty, true)
      assertEnglishUiClean(host.textContent ?? '', `${panel.key} empty en`)
      assertNoRawI18nKeys(host.textContent ?? '', `${panel.key} empty en`)
    }

    // fail-closed: ensure sub-sections were actually walked (ops 4 + archive 2 + hq 4 + resource tabs >= 10)
    expect(totalViewsChecked, 'generator must walk panels AND their sub-sections').toBeGreaterThanOrEqual(10)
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
          const sid = String(sessionId ?? '')
          const p = String(path ?? '')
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
    const locale = client.ctx.get('locale') as { bind(ns: string): CompanyT; setLocale(id: 'zh' | 'en'): void }
    locale.setLocale('en')

    const archivePanel = discoverCompanyPanels(slots).find(p => p.key === 'dsh-company-pack/archive')
    expect(archivePanel, 'dsh-company-pack/archive must be registered').toBeDefined()

    const { host, root } = mountHost()
    const renderArchive = async (sid: SessionId) => {
      const state = makeSessionState({ activeId: sid })
      await act(async () => {
        root.render(createElement(archivePanel!.entry.component, buildPanelProps({
          panel: archivePanel!,
          sessionId: sid,
          t: locale.bind(COMPANY_NS),
          sessionsState: state.sessionsState,
          workspacesState: state.workspacesState,
        })))
      })
      await flushMicrotasks()
    }

    // 1) Mount on session A (in-flight slow catalog request queued in deferredA)
    await renderArchive(sessA)
    // Switch Archive sub-tab to Ledger as well so both DeliverablesTab & LedgerTab start slow requests for session A
    const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
    expect(tabs.length, 'ArchiveHubTab must expose sub-section tabs').toBeGreaterThanOrEqual(2)
    await act(async () => { tabs[1]!.click() })
    await renderArchive(sessA)
    expect(deferredA.length, 'slow session-A requests must be in-flight before switch').toBeGreaterThanOrEqual(2)

    // 2) Switch rapidly to session B (resolves immediately with FRESH_SESSION_B_VISIBLE)
    await renderArchive(sessB)
    expect(host.textContent ?? '').toContain(freshMarker)

    // 3) Now resolve session A's delayed stale responses AFTER session B is active
    for (const item of deferredA) {
      const payload = item.kind === 'catalog'
        ? makeCatalogJson('stale-a-slug', staleMarker)
        : makeLedgerMarkdown('stale-a-slug', staleMarker)
      item.deferred.resolve(ok({ text: payload, eof: true }))
    }
    await flushMicrotasks(6)

    // Session B's DOM must stay clean — zero contamination from late session A responses
    const afterRaceLedger = host.textContent ?? ''
    expect(afterRaceLedger).toContain(freshMarker)
    expect(afterRaceLedger, 'late session-A ledger response leaked into session B').not.toContain(staleMarker)

    // Also switch back to Deliverables sub-tab on session B and verify zero stale contamination
    const tabsAfter = [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
    await act(async () => { tabsAfter[0]!.click() })
    await renderArchive(sessB)
    const afterRaceCatalog = host.textContent ?? ''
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
        time: Date.now() - 5_000,
        data: { id, callId: id, toolName: 'request_signoff', reason },
      },
    })

    mock.load({
      unary: {
        'workspaceFiles/read': ok({ text: '', eof: true }),
        'session/page': (req: { address?: { sessionId?: string } }) => {
          const sid = String(req?.address?.sessionId ?? '')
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
    const locale = client.ctx.get('locale') as { bind(ns: string): CompanyT; setLocale(id: 'zh' | 'en'): void }
    locale.setLocale('en')

    const opsPanel = discoverCompanyPanels(slots).find(p => p.key === 'dsh-company-pack/ops')
    expect(opsPanel, 'dsh-company-pack/ops must be registered').toBeDefined()

    const stateA = {
      sessionsState: {
        byId: {
          [sessA]: { id: sessA, title: 'A Main', displayTitle: 'A Main', cwd: '/tmp/ws-a', updatedAt: 1000, retainedBy: { mainView: 1 } },
          [sibA]: { id: sibA, title: 'A Sibling', displayTitle: 'A Sibling', cwd: '/tmp/ws-a', updatedAt: 999 },
        },
        projectionsBySession: { [sessA]: { values: { agentPreset: 'ceo' } }, [sibA]: { values: { agentPreset: 'cfo' } } },
      },
      workspacesState: { archivedSessionIds: [] as readonly SessionId[] },
    }
    const stateB = {
      sessionsState: {
        byId: {
          [sessB]: { id: sessB, title: 'B Main', displayTitle: 'B Main', cwd: '/tmp/ws-b', updatedAt: 2000, retainedBy: { mainView: 1 } },
          [sibB]: { id: sibB, title: 'B Sibling', displayTitle: 'B Sibling', cwd: '/tmp/ws-b', updatedAt: 1999 },
        },
        projectionsBySession: { [sessB]: { values: { agentPreset: 'ceo' } }, [sibB]: { values: { agentPreset: 'cfo' } } },
      },
      workspacesState: { archivedSessionIds: [] as readonly SessionId[] },
    }

    const { host, root } = mountHost()
    const renderOps = async (sid: SessionId, state: typeof stateA) => {
      await act(async () => {
        root.render(createElement(opsPanel!.entry.component, buildPanelProps({
          panel: opsPanel!,
          sessionId: sid,
          t: locale.bind(COMPANY_NS),
          sessionsState: state.sessionsState,
          workspacesState: state.workspacesState,
        })))
      })
      await flushMicrotasks()
    }

    // 1) Render Ops on session A and switch to Attention sub-section (triggers slow session/page for sibA)
    await renderOps(sessA, stateA)
    const opsTabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
    expect(opsTabs.length).toBeGreaterThanOrEqual(4)
    await act(async () => { opsTabs[1]!.click() })
    await renderOps(sessA, stateA)
    expect(deferredPageA.length, 'slow session/page for session A sibling must be in-flight').toBeGreaterThanOrEqual(1)

    // 2) Switch rapidly to session B (different workspace, immediate response with FRESH_OPS_APPROVAL_FROM_B)
    await renderOps(sessB, stateB)
    await flushMicrotasks(6)
    expect(host.textContent ?? '').toContain(freshApproval)

    // 3) Resolve session A's delayed session/page AFTER session B is active
    for (const d of deferredPageA) {
      d.resolve(ok({ records: [makeApprovalRecord('apr-a', staleApproval)], hasMore: false }))
    }
    await flushMicrotasks(6)

    const afterText = host.textContent ?? ''
    expect(afterText).toContain(freshApproval)
    expect(afterText, 'late session-A session/page response leaked into session B AttentionTab').not.toContain(staleApproval)
  })

  clientTest('read-only & unreadable-data safety across HQ cultivation role inspection, archived motion dossier, and failed workspace reads', async ({ mock, start }) => {
    mock.load({
      unary: {
        'workspaceFiles/read': { ok: false, error: 'permission denied' },
        'workspaceFiles/list': { ok: false, error: 'permission denied' },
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
    const locale = client.ctx.get('locale') as { bind(ns: string): CompanyT; setLocale(id: 'zh' | 'en'): void }
    const panels = discoverCompanyPanels(slots)
    const activeId = 'sess-ro-active' as SessionId
    const state = makeSessionState({ activeId })

    // 1) HQ cultivation read-only cross-role inspection: switching from CEO viewer to CFO shows read-only banner cleanly in zh & en
    const hqPanel = panels.find(p => p.key === 'dsh-company-pack/hq')
    expect(hqPanel).toBeDefined()
    const { host: hqHost, root: hqRoot } = mountHost()
    const renderHq = async (lang: 'zh' | 'en') => {
      locale.setLocale(lang)
      await act(async () => {
        hqRoot.render(createElement(hqPanel!.entry.component, buildPanelProps({
          panel: hqPanel!,
          sessionId: activeId,
          t: locale.bind(COMPANY_NS),
          sessionsState: state.sessionsState,
          workspacesState: state.workspacesState,
        })))
      })
      await flushMicrotasks()
    }
    await renderHq('zh')
    const hqTabs = [...hqHost.querySelectorAll<HTMLElement>('[role="tab"]')]
    expect(hqTabs.length).toBeGreaterThanOrEqual(4)
    await act(async () => { hqTabs[3]!.click() }) // cultivation section
    await renderHq('zh')
    const cfoPill = hqHost.querySelector<HTMLElement>('[data-hq-cultivation-role="cfo"]')
    expect(cfoPill, 'HQ cultivation role switcher must expose non-viewer CFO pill').not.toBeNull()
    await act(async () => { cfoPill!.click() })
    await renderHq('zh')
    expect(hqHost.querySelector('[data-hq-cultivation-readonly]'), 'inspecting another role must show read-only banner').not.toBeNull()
    assertNoRawI18nKeys(hqHost.textContent ?? '', 'HQ read-only cultivation zh')
    await renderHq('en')
    assertEnglishUiClean(hqHost.textContent ?? '', 'HQ read-only cultivation en')
    assertNoRawI18nKeys(hqHost.textContent ?? '', 'HQ read-only cultivation en')

    // 2) Archived motion dossier renders in read-only mode cleanly in zh & en (check buttons disabled/absent)
    const motionPanel = panels.find(p => p.key.includes('motion'))
    expect(motionPanel).toBeDefined()
    const { host: motionHost, root: motionRoot } = mountHost()
    for (const lang of ['zh', 'en'] as const) {
      locale.setLocale(lang)
      await act(async () => {
        motionRoot.render(createElement(motionPanel!.entry.component, buildPanelProps({
          panel: motionPanel!,
          sessionId: activeId,
          t: locale.bind(COMPANY_NS),
          sessionsState: state.sessionsState,
          workspacesState: state.workspacesState,
          motionArchived: true,
        })))
      })
      await flushMicrotasks()
      expect(
        motionHost.querySelector('[data-motion-archived-checks]'),
        `archived motion dossier must show archived checks note (${lang})`,
      ).not.toBeNull()
      const checkButtons = [...motionHost.querySelectorAll<HTMLButtonElement>('[data-motion-check]')]
      expect(checkButtons.length, `archived motion dossier must render check buttons (${lang})`).toBeGreaterThan(0)
      for (const btn of checkButtons) {
        expect(btn.disabled, `archived motion check button must be disabled (${lang})`).toBe(true)
      }
      if (lang === 'en') assertEnglishUiClean(motionHost.textContent ?? '', 'archived motion dossier en')
      assertNoRawI18nKeys(motionHost.textContent ?? '', `archived motion dossier ${lang}`)
    }

    // 3) Unreadable workspace files across Archive tab fail loudly without crashes or raw keys
    const archivePanel = panels.find(p => p.key === 'dsh-company-pack/archive')
    expect(archivePanel).toBeDefined()
    const { host: archHost, root: archRoot } = mountHost()
    for (const lang of ['zh', 'en'] as const) {
      locale.setLocale(lang)
      await act(async () => {
        archRoot.render(createElement(archivePanel!.entry.component, buildPanelProps({
          panel: archivePanel!,
          sessionId: activeId,
          t: locale.bind(COMPANY_NS),
          sessionsState: state.sessionsState,
          workspacesState: state.workspacesState,
        })))
      })
      await flushMicrotasks()
      if (lang === 'en') assertEnglishUiClean(archHost.textContent ?? '', 'unreadable archive en')
      assertNoRawI18nKeys(archHost.textContent ?? '', `unreadable archive ${lang}`)
    }
  })

  clientTest('HMR dispose two-halves: all company panels disappear AND neighbor built-in slots remain intact', async ({ mock, start }) => {
    mock.load({ unary: { 'workspaceFiles/read': ok({ text: '', eof: true }) } })
    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry

    const companyPanelsBefore = discoverCompanyPanels(slots)
    const neighborRightTabsBefore = slots.entries('sidebar.right.pane.tab')
      .filter(e => !String(e.options.key ?? '').startsWith('dsh-company-pack/'))
    const neighborMainBefore = slots.entries('main')
      .filter(e => !String(e.options.key ?? '').startsWith('dsh-company-pack/'))

    // fail-closed preconditions: both company and neighbor built-in sets must be non-empty
    expect(companyPanelsBefore.length).toBeGreaterThanOrEqual(3)
    expect(neighborRightTabsBefore.length + neighborMainBefore.length, 'must observe non-empty neighbor built-in slots').toBeGreaterThan(0)

    const companyEntry = [...client.ctx.loader.entries()].find(e => e.options.name === 'dsh-company-pack')
    expect(companyEntry?.fiber).toBeDefined()
    await companyEntry!.fiber!.dispose()

    // Half 1: every company panel contribution is gone
    expect(discoverCompanyPanels(slots), 'company panels must be 0 after dispose').toEqual([])

    // Half 2: neighbor built-in slots are untouched
    const neighborRightTabsAfter = slots.entries('sidebar.right.pane.tab')
      .filter(e => !String(e.options.key ?? '').startsWith('dsh-company-pack/'))
    const neighborMainAfter = slots.entries('main')
      .filter(e => !String(e.options.key ?? '').startsWith('dsh-company-pack/'))
    expect(neighborRightTabsAfter.length).toBe(neighborRightTabsBefore.length)
    expect(neighborMainAfter.length).toBe(neighborMainBefore.length)
  })
})
