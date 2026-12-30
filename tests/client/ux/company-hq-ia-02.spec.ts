// @vitest-environment happy-dom
/**
 * Review 02 acceptance: four top-level entries replace HQ tabs; the Company
 * Roles page owns the rules/default-role; the HQ header owns the company-disk
 * scope and the single pending count; zero-session archive/charter are safe.
 */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import {
  COMPANY_HQ_ARCHIVE_PANEL_ID,
  COMPANY_HQ_CHARTER_PANEL_ID,
  COMPANY_HQ_PANEL_ID,
  COMPANY_HQ_ROLES_PANEL_ID,
  CompanyHqPage,
  HqSidebarCount,
  createHqSectionStore,
  type HqSection,
} from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { COMPANY_PRESET_PICKER_CONFIG } from '../../../packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import {
  emptyContextSources,
  emptyCultivationFiles,
  hqPageProps,
  HQ_VIEWS,
  makeT,
  passthroughSessionProvider,
  type HqPageTestInput,
} from './company-hq-harness.ts'

type HqStore = ReturnType<typeof createHqSectionStore>

function makePageProps(hqStore: HqStore, extra: HqPageTestInput = {}) {
  return hqPageProps({
    t: makeT(zh),
    useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
    useCultivationRole: <S>(sel: (v: string | null) => S) => sel(hqStore.cultivationRole.getSnapshot()),
    selectCultivationRole: (role: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(role) },
    useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
    selectSection: (next: HqSection) => { hqStore.select(next) },
    useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
      sel({ byId: {}, projectionsBySession: {} }),
    sessions: { retain: vi.fn(), create: vi.fn() },
    cultivationFiles: emptyCultivationFiles(),
    cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
    followEvents: async function* () {},
    readLedger: vi.fn(async () => ({ ok: true as const, text: '', eof: true })),
    readCatalog: vi.fn(async () => ({ ok: true as const, text: '', eof: true })),
    contextSources: vi.fn(emptyContextSources),
    openContext: vi.fn(async () => ({ ok: true as const })),
    openFinal: vi.fn(),
    startupStore: createStartupStore(),
    loadStartup: vi.fn(async () => {}),
    saveStartup: vi.fn(async () => ({ ok: true as const })),
    resetStartup: vi.fn(async () => ({ ok: true as const })),
    renderSlot: () => null,
    SessionProvider: passthroughSessionProvider,
    ...extra,
  })
}

async function mountPage(hqStore: HqStore, extra: HqPageTestInput = {}) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = async (): Promise<void> => {
    await act(async () => {
      root.render(createElement(CompanyHqPage, makePageProps(hqStore, extra)))
      await Promise.resolve()
    })
  }
  await render()
  return { host, root, render }
}

describe('Review 02 · HQ whole-screen information architecture', () => {
  it('removes the HQ tab row and uses single-button zero-session archive/charter states', async () => {
    const hqStore = createHqSectionStore()
    const { host, root, render } = await mountPage(hqStore)
    try {
      expect(host.querySelectorAll('[role="tab"]')).toHaveLength(0)
      expect(host.querySelector('[role="tablist"]')).toBeNull()
      expect(host.querySelector('header h1')?.textContent).toBe(zh['hq.panel'])

      hqStore.select('ledger')
      await render()
      expect(host.querySelector('header h1')?.textContent).toBe(zh['hq.panel.archive'])
      expect(host.querySelector('[data-hq-zero-session="archive"]')?.textContent).toContain(zh['hq.empty.archive.title'])
      expect(host.querySelectorAll('[data-hq-zero-session="archive"] button')).toHaveLength(1)

      hqStore.select('strategy')
      await render()
      expect(host.querySelector('header h1')?.textContent).toBe(zh['hq.panel.charter'])
      expect(host.querySelector('[data-hq-zero-session="charter"]')?.textContent).toContain(zh['hq.empty.charter.title'])
      expect(host.querySelectorAll('[data-hq-zero-session="charter"] button')).toHaveLength(1)
      expect(host.textContent).not.toContain(zh['hq.strategyEmpty'])

      hqStore.select('cultivation')
      await render()
      expect(host.querySelector('header h1')?.textContent).toBe(zh['hq.panel.roles'])
      expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(6)
      expect(host.querySelector('[data-hq-exec-detail]')?.getAttribute('data-hq-exec-detail')).toBe('false')
      expect(host.querySelector('[data-hq-rules-library]')).not.toBeNull()

      hqStore.select('strategy')
      await render()
      expect(host.querySelector('[data-hq-rules-library]')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('Archive names the right-rail Archive as the same source', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('ledger')
    const sessionsState = {
      byId: {
        's-1': { id: 's-1' as SessionId, cwd: '/ws', blank: false, updatedAt: 100, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {},
    }
    const { host, root } = await mountPage(hqStore, {
      useSessions: <S>(sel: (value: typeof sessionsState) => S) => sel(sessionsState),
    })
    try {
      expect(host.querySelector('[data-hq-archive-same-source]')?.textContent).toBe(zh['hq.archive.sameSource'])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('Company Roles: role-name click drills into one role detail; 6-card wall remains the default', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const { host, root, render } = await mountPage(hqStore)
    try {
      const open = host.querySelector('[data-hq-open-role="cfo"]') as HTMLButtonElement
      expect(open).not.toBeNull()
      await act(async () => { open.click() })
      await render()
      expect(hqStore.cultivationRole.getSnapshot()).toBe('cfo')
      expect(host.querySelector('[data-hq-cultivation-detail]')).not.toBeNull()
      expect(host.querySelector('[data-hq-exec-detail]')?.getAttribute('data-hq-exec-detail')).toBe('true')
      expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(1)
      expect(host.querySelector('[data-hq-exec-card="cfo"]')).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('HQ merges open rule proposals into the pending count; the same store feeds the trailing badge', async () => {
    const hqStore = createHqSectionStore()
    const record = [
      '---',
      'kind: suggestion',
      'targetRole: cfo',
      'proposerRole: ceo',
      'proposerKind: human',
      'source: chairman',
      'status: open',
      'expectation: 报价前先核对现金流',
      '---',
      '核对现金流。',
    ].join('\n')
    const sessionsState = {
      byId: {
        's-1': { id: 's-1' as SessionId, cwd: '/ws', blank: false, updatedAt: 100, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {},
    }
    const { host, root } = await mountPage(hqStore, {
      setPendingCount: (count: number) => { hqStore.setPendingCount(count) },
      useSessions: <S>(sel: (value: typeof sessionsState) => S) => sel(sessionsState),
      cultivationFiles: {
        ...emptyCultivationFiles(),
        listRecords: vi.fn(async () => ({ ok: true as const, names: ['r-open.md'] })),
        readRecordHead: vi.fn(async () => record),
        readRecord: vi.fn(async () => ({ ok: true as const, text: record, eof: true })),
      },
    })
    try {
      await act(async () => { await Promise.resolve(); await Promise.resolve() })
      expect(host.querySelector('[data-hq-rule-proposals]')?.textContent).toContain('报价前先核对现金流')
      expect(hqStore.pendingCount.getSnapshot()).toBe(1)

      const badgeHtml = renderToStaticMarkup(createElement(HqSidebarCount, {
        useHqPendingCount: (sel: (value: number) => unknown) => sel(hqStore.pendingCount.getSnapshot()),
        t: makeT(zh),
      } as ComponentProps<typeof HqSidebarCount>))
      expect(badgeHtml).toContain('data-hq-sidebar-count')
      expect(badgeHtml).toContain('>1<')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('company-disk scope switches the sessions used by the HQ and stays on the store', async () => {
    const hqStore = createHqSectionStore()
    const sessionsState = {
      byId: {
        's-a': {
          id: 's-a' as SessionId,
          cwd: '/ws/alpha',
          blank: false,
          updatedAt: 100,
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
        's-b': {
          id: 's-b' as SessionId,
          cwd: '/ws/beta',
          blank: false,
          updatedAt: 200,
          projectionValues: { agentPreset: 'cfo' },
        },
      },
      projectionsBySession: {},
    }
    const workspacesState = {
      archivedSessionIds: [],
      items: [
        { workspaceId: 'ws-alpha', path: '/ws/alpha', title: 'Alpha', sessionIds: ['s-a'], updatedAt: '2026-12-30T00:00:00Z' },
        { workspaceId: 'ws-beta', path: '/ws/beta', title: 'Beta', sessionIds: ['s-b'], updatedAt: '2026-12-30T00:00:00Z' },
      ],
    }
    const { host, root, render } = await mountPage(hqStore, {
      useCompanyScope: <S>(sel: (value: string | null) => S) => sel(hqStore.companyScope.getSnapshot()),
      selectCompanyScope: (cwd: string | null) => { hqStore.selectCompanyScope(cwd) },
      useWorkspaces: <S>(sel: (value: typeof workspacesState) => S) => sel(workspacesState),
      useSessions: <S>(sel: (value: typeof sessionsState) => S) => sel(sessionsState),
    })
    try {
      expect(host.querySelector('[data-hq-company-scope]')?.textContent).toContain('Alpha')
      await act(async () => { hqStore.selectCompanyScope('/ws/beta') })
      await render()
      expect(host.querySelector('[data-hq-company-scope]')?.textContent).toContain('Beta')
      for (const section of ['overview', 'ledger', 'cultivation', 'strategy'] as const) {
        hqStore.select(section)
        await render()
        expect(host.querySelector('[data-hq-company-scope]')?.textContent).toContain('Beta')
      }
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('registers three top sidebar entries, one bottom-left footer archive entry, four main panels, and one trailing badge', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const selectPanel = vi.fn()
      harness.provideLayout(selectPanel)
      harness.provideSidebarRight()
      Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['uiWorkspace', { openSession: vi.fn(), startSession: vi.fn() }])
      harness.remote.provideNamespaces({
        session: { follow: async function* () {} },
        workspaceFiles: { read: async () => ({ ok: true, value: { text: '', eof: true } }) },
        commands: { execute: async () => ({ ok: true }) },
      })
      await declareTestSlots(harness.runtime, {
        'sidebar.panellist': { kind: 'list', scope: 'root' },
        'sidebar.panellist.trailing': { kind: 'list', scope: 'root' },
        'sidebar.footer.action': { kind: 'list', scope: 'root' },
        main: { kind: 'keyed', scope: 'root' },
        'shell.overlay': { kind: 'list', scope: 'root' },
      })
      let handle!: ReturnType<typeof registerWaveS3Ux>
      await harness.mountPlugin((ctx) => {
        handle = registerWaveS3Ux(ctx, {
          attention: createAttentionRegistry(),
          startupStore: createStartupStore(),
          createStartupHandlers,
          hqViews: HQ_VIEWS,
          toastSource: createCompanyToastSource(),
        })
      })

      expect(COMPANY_PRESET_PICKER_CONFIG.settingsMode).toBe('company-role-page')
      const nav = harness.slotEntries('sidebar.panellist')
      expect(nav.map(entry => entry.options.id)).toEqual([
        COMPANY_HQ_PANEL_ID,
        COMPANY_HQ_ROLES_PANEL_ID,
        COMPANY_HQ_CHARTER_PANEL_ID,
      ])
      expect(nav.map(entry => entry.options.order)).toEqual([20, 21, 22])
      expect(nav.map(entry => entry.options.label?.())).toEqual([
        zh['hq.panel'],
        zh['hq.panel.roles'],
        zh['hq.panel.charter'],
      ])
      const footer = harness.slotEntries('sidebar.footer.action')
      expect(footer.map(entry => entry.options.id)).toEqual([COMPANY_HQ_ARCHIVE_PANEL_ID])
      expect(footer.map(entry => entry.options.order)).toEqual([20])

      const mains = harness.slotEntries('main').filter(entry => typeof entry.options.key === 'string' && entry.options.key.startsWith('dsh-company-pack/'))
      expect(mains.map(entry => entry.options.key)).toEqual([
        COMPANY_HQ_PANEL_ID,
        COMPANY_HQ_ARCHIVE_PANEL_ID,
        COMPANY_HQ_ROLES_PANEL_ID,
        COMPANY_HQ_CHARTER_PANEL_ID,
      ])
      const sections = mains.map((entry) => {
        const injected = entry.inject?.() as { readonly panelSection?: string } | undefined
        return injected?.panelSection
      })
      expect(sections).toEqual(['overview', 'ledger', 'cultivation', 'strategy'])
      expect(harness.slotEntries('sidebar.panellist.trailing')).toHaveLength(1)
      const observer = harness.slotEntries('shell.overlay').find(entry => entry.options.id === 'dsh-company-pack/hq-pending-observer')
      expect(observer).toBeDefined()
      expect((observer?.inject?.() as { readonly headless?: boolean } | undefined)?.headless).toBe(true)

      const hqEntry = mains.find(entry => entry.options.key === COMPANY_HQ_PANEL_ID)
      const injected = hqEntry?.inject?.() as { readonly selectSection?: (section: HqSection) => void } | undefined
      injected?.selectSection?.('ledger')
      expect(selectPanel).toHaveBeenLastCalledWith(COMPANY_HQ_ARCHIVE_PANEL_ID)
      injected?.selectSection?.('cultivation')
      expect(selectPanel).toHaveBeenLastCalledWith(COMPANY_HQ_ROLES_PANEL_ID)
      handle.openHq('strategy')
      expect(selectPanel).toHaveBeenLastCalledWith(COMPANY_HQ_CHARTER_PANEL_ID)
      handle.openHq('ledger')
      expect(selectPanel).toHaveBeenLastCalledWith(COMPANY_HQ_ARCHIVE_PANEL_ID)
    } finally {
      await harness.dispose()
    }
  })

  it('headless observer computes pendingCount without rendering HQ UI', async () => {
    const hqStore = createHqSectionStore()
    const sessionsState = {
      byId: {
        's-1': { id: 's-1' as SessionId, cwd: '/ws', blank: false, updatedAt: 100, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {},
    }
    const pending = [{ kind: 'approval' as const, sessionId: 's-1' as SessionId, id: 'a1', what: 'Signoff item', since: 10 }]
    const { host, root } = await mountPage(hqStore, {
      headless: true,
      setPendingCount: (count: number) => { hqStore.setPendingCount(count) },
      useSessions: <S>(sel: (value: typeof sessionsState) => S) => sel(sessionsState),
      useAttentionItems: <S>(sel: (value: typeof pending) => S) => sel(pending),
    })
    try {
      expect(host.querySelector('[data-company-hq]')).toBeNull()
      expect(hqStore.pendingCount.getSnapshot()).toBe(1)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

})
