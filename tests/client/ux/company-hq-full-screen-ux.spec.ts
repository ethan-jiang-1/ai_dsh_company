// @vitest-environment happy-dom
/**
 * Review 02 · Full-screen HQ UX & hot/cold sidebar navigation acceptance spec:
 * 1) Archive moves to bottom-left `sidebar.footer.action` (wide + 56px rail + aria-current + dispose).
 * 2) Full-screen Archive renders master-detail in-place reader (summary, citations, focus mode, keyboard, opt-in openFinal).
 * 3) HQ Overview adds semantic brief line, Dispatch Bar, inline rule-proposal adoption, and Quick Roles rail.
 * 4) Roles Workbench wires default-role badge/button, whole-card drill-down, 6-role top rail, inline profile tab, and workshop starters.
 * 5) Charter Sheet extracts markdown body with expand/collapse, per-line redline adjust, and wide 3-column StrategyPanel grid.
 */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RoleId } from '../../../packages/company-pack/src/lib/shared/role-copy.ts'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import { parseCompanyCharter } from '../../../packages/company-pack/src/lib/company/charter-docs.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createDeliverablesFocusStore } from '../../../packages/company-pack/src/client/contract/deliverables-focus-store.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import {
  COMPANY_HQ_ARCHIVE_PANEL_ID,
  COMPANY_HQ_CHARTER_PANEL_ID,
  COMPANY_HQ_PANEL_ID,
  COMPANY_HQ_ROLES_PANEL_ID,
  CompanyHqPage,
  HqArchiveFooterAction,
  createHqSectionStore,
  type HqSection,
} from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import {
  emptyContextSources,
  emptyCultivationFiles,
  hqFooterProps,
  hqPageProps,
  HQ_VIEWS,
  makeT,
  passthroughSessionProvider,
  type HqPageTestInput,
} from './company-hq-harness.ts'

type HqStore = ReturnType<typeof createHqSectionStore>

const SAMPLE_SESSIONS = {
  byId: {
    'lead-1': {
      id: 'lead-1' as SessionId,
      origin: 'human',
      cwd: '/ws/studio',
      blank: false,
      title: 'Q3 Roadmap Sync',
      updatedAt: 500,
      retainedBy: { mainView: 1 },
      projectionValues: { agentPreset: 'ceo' },
    },
  },
  projectionsBySession: {
    'lead-1': { values: { agentPreset: 'ceo' } },
  },
}

const SAMPLE_CATALOG = JSON.stringify({
  schema: 1,
  generatedAt: '2026-12-31T00:00:00Z',
  entries: [
    {
      slug: '2026-12-30-launch-plan',
      dir: '2026-12-30-launch-plan',
      path: '.dsh-company/deliverables/2026-12-30-launch-plan/final.md',
      root: '.dsh-company/deliverables',
      title: 'Launch Plan Dossier',
      kickoff: '2026-12-30',
      type: 'motion',
      result: 'approved',
      summary: 'Final go-to-market plan aligned across engineering and finance.',
      presented: true,
      ledgered: true,
    },
    {
      slug: '2026-11-18-pricing-review',
      dir: '2026-11-18-pricing-review',
      path: '.dsh-company/deliverables/2026-11-18-pricing-review/final.md',
      root: '.dsh-company/deliverables',
      title: 'Pricing Review Memo',
      kickoff: '2026-11-18',
      type: 'review',
      result: 'approved',
      summary: 'Tier comparison and margin sensitivity summary.',
      presented: true,
      ledgered: true,
    },
  ],
})

const SAMPLE_LEDGER = [
  '| slug | date | type | participants | wallClock | deliverable | summary |',
  '|---|---|---|---|---|---|---|',
  '| 2026-12-30-launch-plan | 2026-12-30 | motion | ceo, cfo, vp-eng | 18m | final.md | Launch plan signed off |',
  '| 2026-11-18-pricing-review | 2026-11-18 | review | ceo, cfo | 12m | final.md | Pricing tier review |',
].join('\n')

function makePageProps(hqStore: HqStore, extra: HqPageTestInput = {}) {
  return hqPageProps({
    t: makeT(zh),
    useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
    useCultivationRole: <S>(sel: (v: string | null) => S) => sel(hqStore.cultivationRole.getSnapshot()),
    selectCultivationRole: (role: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(role) },
    useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
    selectSection: (next: HqSection) => { hqStore.select(next) },
    useSessions: <S>(sel: (v: typeof SAMPLE_SESSIONS) => S) => sel(SAMPLE_SESSIONS),
    sessions: { retain: vi.fn(), create: vi.fn() },
    cultivationFiles: emptyCultivationFiles(),
    cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
    followEvents: async function* () {},
    readLedger: vi.fn(async () => ({ ok: true as const, text: SAMPLE_LEDGER, eof: true })),
    readCatalog: vi.fn(async () => ({ ok: true as const, text: SAMPLE_CATALOG, eof: true })),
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

async function flushUi(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, 10))
  })
}

async function mountPage(hqStore: HqStore, extra: HqPageTestInput = {}) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = async (nextExtra: HqPageTestInput = extra): Promise<void> => {
    await act(async () => {
      root.render(createElement(CompanyHqPage, makePageProps(hqStore, nextExtra)))
      await Promise.resolve()
    })
    await flushUi()
  }
  await render()
  return { host, root, render }
}

describe('Review 02 · Full-screen HQ UX & bottom-left Archive', () => {
  it('HqArchiveFooterAction adapts to wide vs 56px rail, reflects aria-current, and cleans up on dispose', async () => {
    const selectArchive = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      const renderFooter = async (wide: boolean, activePanelId: string | null) => {
        await act(async () => {
          root.render(createElement(HqArchiveFooterAction, hqFooterProps({
            t: makeT(zh),
            wide,
            selectArchive,
            usePanelInfo: (sel: (state: { readonly activePanelId: string | null }) => unknown) =>
              sel({ activePanelId }),
          })))
        })
      }

      await renderFooter(true, null)
      const wideBtn = host.querySelector('[data-hq-footer-archive]') as HTMLButtonElement
      expect(wideBtn).not.toBeNull()
      expect(wideBtn.textContent).toContain(zh['hq.panel.archive'])
      expect(wideBtn.getAttribute('aria-current')).toBeNull()

      await renderFooter(true, COMPANY_HQ_ARCHIVE_PANEL_ID)
      expect(host.querySelector('[data-hq-footer-archive]')?.getAttribute('aria-current')).toBe('page')
      await act(async () => { (host.querySelector('[data-hq-footer-archive]') as HTMLButtonElement).click() })
      expect(selectArchive).toHaveBeenCalledTimes(1)

      await renderFooter(false, null)
      const railBtn = host.querySelector('[data-hq-footer-archive]') as HTMLButtonElement
      expect(railBtn.getAttribute('aria-label')).toBe(zh['hq.panel.archive'])
      expect(railBtn.textContent?.trim()).toBe('')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }

    // Slot lifecycle: 3 top entries + 1 footer archive entry, zero residue after dispose.
    const harness = await createCompanySlotRuntime('zh')
    try {
      harness.provideLayout(vi.fn())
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
      const mounted = await harness.mountPlugin((ctx) => {
        registerWaveS3Ux(ctx, {
          attention: createAttentionRegistry(),
          startupStore: createStartupStore(),
          createStartupHandlers,
          hqViews: HQ_VIEWS,
          toastSource: createCompanyToastSource(),
        })
      })
      expect(harness.slotEntries('sidebar.panellist').map(e => e.options.id)).toEqual([
        COMPANY_HQ_PANEL_ID,
        COMPANY_HQ_ROLES_PANEL_ID,
        COMPANY_HQ_CHARTER_PANEL_ID,
      ])
      expect(harness.slotEntries('sidebar.footer.action').map(e => e.options.id)).toEqual([
        COMPANY_HQ_ARCHIVE_PANEL_ID,
      ])
      await mounted.dispose()
      expect(harness.slotEntries('sidebar.panellist')).toHaveLength(0)
      expect(harness.slotEntries('sidebar.footer.action')).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('Archive master-detail reads final.md and cited drafts in place without kicking back to chat', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('ledger')
    const openFinal = vi.fn()
    const openMotion = vi.fn()
    const finalMd = [
      '# Launch Plan Dossier',
      '',
      'As analyzed in `drafts/cfo.md`, margin protection stays above threshold.',
      '',
      '## Next Quarter Milestones',
      'Rollout starts in wave one.',
    ].join('\n')
    const cfoDraftMd = [
      '# CFO Financial Review',
      '',
      'Margin protection stays above threshold under conservative demand.',
    ].join('\n')
    const readMotionPreview = vi.fn(async (_sid: SessionId, path: string) => {
      if (path.endsWith('final.md')) return finalMd
      if (path.endsWith('drafts/cfo.md')) return cfoDraftMd
      return null
    })
    const listMotionDrafts = vi.fn(async () => [{ name: 'cfo.md', path: '.dsh-company/deliverables/2026-12-30-launch-plan/drafts/cfo.md' }])

    const { host, root } = await mountPage(hqStore, {
      openFinal,
      openMotion,
      readMotionPreview,
      listMotionDrafts,
      readMotionFinalFull: vi.fn(async () => ({ ok: true as const, text: finalMd, eof: true })),
    })
    try {
      expect(host.querySelector('[data-hq-container]')?.getAttribute('data-hq-container')).toBe('1320')
      expect(host.querySelectorAll('[data-hq-archive-item]')).toHaveLength(2)
      const reader = host.querySelector('[data-hq-archive-reader]')
      expect(reader?.textContent).toContain('Launch Plan Dossier')
      expect(reader?.textContent).toContain('Rollout starts in wave one.')
      expect(openFinal).not.toHaveBeenCalled()
      expect(openMotion).not.toHaveBeenCalled()

      // Clicking a draft citation switches to that draft and highlights the excerpt in place.
      const citeBtn = host.querySelector('[data-hq-reader-citation="cfo.md"]') as HTMLButtonElement
      expect(citeBtn).not.toBeNull()
      await act(async () => { citeBtn.click() })
      await flushUi()
      expect(host.querySelector('[data-hq-archive-reader]')?.textContent).toContain('CFO Financial Review')
      expect(host.querySelector('[data-hq-reader-cite-highlight]')).not.toBeNull()

      // Focus toggle expands reading pane to full width.
      const focusToggle = host.querySelector('[data-hq-archive-focus-toggle]') as HTMLButtonElement
      expect(host.querySelector('[data-hq-archive-focus]')?.getAttribute('data-hq-archive-focus')).toBe('false')
      await act(async () => { focusToggle.click() })
      expect(host.querySelector('[data-hq-archive-focus]')?.getAttribute('data-hq-archive-focus')).toBe('true')
      await act(async () => { focusToggle.click() })
      expect(host.querySelector('[data-hq-archive-focus]')?.getAttribute('data-hq-archive-focus')).toBe('false')

      // Keyboard ArrowDown is ignored while an overlay menu is open or focus is inside the reader prose.
      const menuOverlay = document.createElement('div')
      menuOverlay.setAttribute('role', 'menu')
      document.body.append(menuOverlay)
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
      })
      await flushUi()
      expect(host.querySelector('[data-hq-reader-title]')?.textContent).toBe('Launch Plan Dossier')
      menuOverlay.remove()

      const proseEl = host.querySelector('[data-hq-reader-prose]') as HTMLElement | null
      if (proseEl !== null) {
        await act(async () => {
          proseEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
        })
        await flushUi()
        expect(host.querySelector('[data-hq-reader-title]')?.textContent).toBe('Launch Plan Dossier')
      }

      // Keyboard ArrowDown advances selection to the second deliverable and resets activeDoc away from item A's draft.
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
      })
      await flushUi()
      expect(host.querySelector('[data-hq-archive-reader]')?.textContent).toContain('Pricing Review Memo')
      expect(host.querySelector('[data-hq-archive-reader]')?.textContent).not.toContain('CFO Financial Review')

      // Explicit opt-in button opens the deliverable in chat.
      const openInChatBtn = host.querySelector('[data-hq-reader-open-chat]') as HTMLButtonElement
      expect(openInChatBtn).not.toBeNull()
      await act(async () => { openInChatBtn.click() })
      expect(openFinal).toHaveBeenCalledTimes(1)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }

    // 4-state honesty: failed final read surfaces role="alert" instead of folding into empty copy.
    const { host: errHost, root: errRoot } = await mountPage(hqStore, {
      readMotionPreview: vi.fn(async () => { throw new Error('boom') }),
      readMotionFinalFull: vi.fn(async () => ({ ok: false as const, reason: 'unreadable' as const })),
    })
    try {
      expect(errHost.querySelector('[data-hq-reader-error]')?.getAttribute('role')).toBe('alert')
    } finally {
      await act(async () => { errRoot.unmount() })
      errHost.remove()
    }
  })

  it('HQ Overview supports Dispatch Bar (preserving draft on block), inline --role rule adoption + Undo toast, and Quick Roles', async () => {
    const hqStore = createHqSectionStore()
    let dispatchReturn: 'started' | 'draft-blocked' | 'no-workspace' = 'draft-blocked'
    const startStarterMotion = vi.fn((_roleId: RoleId, _prompt: string) => dispatchReturn)
    const startRoleSession = vi.fn()
    const runAction = vi.fn(async () => ({ ok: true as const, text: '已采纳 rec-inline-1：方法 method-rec-inline-1 部署到 CFO · 首席财务官 方法层。' }))
    const toastSource = createCompanyToastSource()
    const openRuleMd = [
      '---',
      'schema: 2',
      'kind: suggestion',
      'targetRole: cfo',
      'proposerRole: ceo',
      'proposerKind: human',
      'source: chairman',
      'status: open',
      'expectation: Attach sensitivity range on every budget memo',
      '---',
      'Attach sensitivity range.',
    ].join('\n')

    const { host, root } = await mountPage(hqStore, {
      startStarterMotion,
      startRoleSession,
      toastSource,
      cultivationActions: () => ({ run: runAction }),
      cultivationFiles: {
        ...emptyCultivationFiles(),
        listRecords: vi.fn(async () => ({ ok: true as const, names: ['rec-inline-1.md'] })),
        readRecordHead: vi.fn(async () => openRuleMd),
        readRecord: vi.fn(async () => ({ ok: true as const, text: openRuleMd, eof: true })),
      },
    })
    try {
      expect(host.querySelector('[data-hq-container]')?.getAttribute('data-hq-container')).toBe('1120')
      expect(host.querySelector('[data-hq-brief-line]')?.textContent).toBeTruthy()
      expect(host.querySelector('[data-hq-dispatch-bar]')).not.toBeNull()
      expect(host.querySelectorAll('[data-hq-quick-role]')).toHaveLength(6)

      // Quick-fill chip fills the dispatch input; when draft-blocked, input text is preserved.
      const chip = host.querySelector('[data-hq-dispatch-chip="deadline"]') as HTMLButtonElement
      expect(chip).not.toBeNull()
      await act(async () => { chip.click() })
      const inputEl = host.querySelector('[data-hq-dispatch-input]') as HTMLInputElement
      expect(inputEl.value).toContain(zh['hq.starter.deadline.prompt'])
      const submitBtn = host.querySelector('[data-hq-dispatch-submit]') as HTMLButtonElement
      expect(submitBtn.disabled).toBe(false)
      await act(async () => { submitBtn.click() })
      expect(startStarterMotion).toHaveBeenCalledTimes(1)
      expect(inputEl.value).toContain(zh['hq.starter.deadline.prompt'])

      // Once allowed ('started'), submitting dispatches to CEO and clears draft.
      dispatchReturn = 'started'
      await act(async () => { submitBtn.click() })
      expect(startStarterMotion).toHaveBeenCalledTimes(2)
      expect(startStarterMotion.mock.calls[1]?.[0]).toBe('ceo')
      expect(inputEl.value).toBe('')

      // Inline rule adoption passes --role=cfo to host and emits a Toast with Undo (/cultivation revoke --role=cfo).
      const adoptBtn = host.querySelector('[data-hq-rule-proposal-adopt]') as HTMLButtonElement
      expect(adoptBtn).not.toBeNull()
      await act(async () => { adoptBtn.click() })
      await flushUi()
      expect(runAction).toHaveBeenCalledWith(expect.stringContaining('/cultivation adopt --role=cfo'))
      const toast = toastSource.store.getSnapshot()
      expect(toast?.tone).toBe('success')
      expect(toast?.actions?.[0]?.label).toBe(zh['coaching.undo'])
      await act(async () => { toast?.actions?.[0]?.onClick() })
      await flushUi()
      expect(runAction).toHaveBeenCalledWith(expect.stringContaining('/cultivation revoke --role=cfo method-rec-inline-1'))

      // Quick Roles rail launches a role session in 1 click.
      const quickCfo = host.querySelector('[data-hq-quick-chat="cfo"]') as HTMLButtonElement
      expect(quickCfo).not.toBeNull()
      await act(async () => { quickCfo.click() })
      expect(startRoleSession).toHaveBeenCalledWith('cfo', undefined)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('Roles Workbench shows default badge, 6-role top switcher, inline profile tab, and clickable workshop starters', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const makeDefaultRole = vi.fn()
    const openRoleProfile = vi.fn()
    const deliverablesFocusStore = createDeliverablesFocusStore()
    const setWorkshopDraft = vi.fn()
    const fakeWorkshopRef = {
      sessionId: 'cult-cfo-1' as SessionId,
      ready: Promise.resolve(),
      release: vi.fn(),
      binding: {
        ctx: {
          get: (name: string) => (name === 'conversation'
            ? { input: { for: () => ({ setDraft: setWorkshopDraft }) } }
            : undefined),
        },
        session: { getSnapshot: () => ({ openState: 'open' }) },
      },
    }
    const { host, root, render } = await mountPage(hqStore, {
      useDefaultRole: ((sel: (id: string) => unknown) => sel('ceo')) as ComponentProps<typeof CompanyHqPage>['useDefaultRole'],
      makeDefaultRole,
      openRoleProfile,
      deliverablesFocusStore,
      sessions: {
        create: vi.fn(async () => ({ id: 'cult-cfo-1' as SessionId })),
        retain: vi.fn(() => fakeWorkshopRef),
      },
    })
    try {
      // CEO card displays [默认] Tag.
      expect(host.querySelector('[data-hq-exec-card="ceo"] [data-hq-role-default-badge]')).not.toBeNull()
      expect(host.querySelector('[data-hq-exec-card="cfo"] [data-hq-role-default-badge]')).toBeNull()

      // Whole-card click drills into CFO single-role workbench.
      const cfoCard = host.querySelector('[data-hq-exec-card="cfo"]') as HTMLElement
      await act(async () => { cfoCard.click() })
      await render()
      expect(hqStore.cultivationRole.getSnapshot()).toBe('cfo')
      expect(host.querySelectorAll('[data-hq-role-switch]')).toHaveLength(6)

      // Set CFO as default directly from Role Hero.
      const setDefaultBtn = host.querySelector('[data-hq-role-set-default="cfo"]') as HTMLButtonElement
      expect(setDefaultBtn).not.toBeNull()
      await act(async () => { setDefaultBtn.click() })
      expect(makeDefaultRole).toHaveBeenCalledWith('cfo')

      // Clicking an empty-state workshop starter starts the embedded session AND prefills the clicked prompt text.
      const starterBtns = host.querySelectorAll('[data-hq-cultivation-sample-launch]')
      expect(starterBtns).toHaveLength(3)
      await act(async () => { (starterBtns[0] as HTMLButtonElement).click() })
      await flushUi()
      expect(setWorkshopDraft).toHaveBeenCalledWith(zh['hq.cultivationWorkshopSample1'])

      // Switching left tab to inline profile renders charter/redline/motions without calling openRoleProfile.
      const profileTab = host.querySelector('[data-hq-role-detail-tab="profile"]') as HTMLButtonElement
      expect(profileTab).not.toBeNull()
      await act(async () => { profileTab.click() })
      await flushUi()
      expect(host.querySelector('[data-hq-role-profile-inline="cfo"]')).not.toBeNull()
      expect(openRoleProfile).not.toHaveBeenCalled()

      // Clicking "阅卷 →" on a recent motion navigates to Archive and publishes focus target.
      const archiveJump = host.querySelector('[data-hq-role-recent-open="2026-12-30-launch-plan"]') as HTMLButtonElement
      expect(archiveJump).not.toBeNull()
      await act(async () => { archiveJump.click() })
      expect(hqStore.store.getSnapshot()).toBe('ledger')
      expect(deliverablesFocusStore.get()?.target).toBe('2026-12-30-launch-plan')

      // Back to Roles and switch directly via top-crumb 6-role pill.
      hqStore.select('cultivation')
      await render()
      const vpSwitch = host.querySelector('[data-hq-role-switch="vp-eng"]') as HTMLButtonElement
      await act(async () => { vpSwitch.click() })
      expect(hqStore.cultivationRole.getSnapshot()).toBe('vp-eng')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }

    // Inline profile 4-state honesty: unreadable ledger renders role="alert"; truncated ledger surfaces truncation notice.
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('cfo')
    const { host: pHost, root: pRoot, render: pRender } = await mountPage(hqStore, {
      readLedger: vi.fn(async () => ({ ok: false as const, reason: 'unreadable' as const })),
    })
    try {
      const tab = pHost.querySelector('[data-hq-role-detail-tab="profile"]') as HTMLButtonElement
      await act(async () => { tab.click() })
      await flushUi()
      expect(pHost.querySelector('[data-hq-role-ledger-unreadable]')?.getAttribute('role')).toBe('alert')

      await pRender({
        readLedger: vi.fn(async () => ({ ok: true as const, text: SAMPLE_LEDGER, eof: false })),
      })
      expect(pHost.querySelector('[data-hq-role-ledger-truncated]')).not.toBeNull()
    } finally {
      await act(async () => { pRoot.unmount() })
      pHost.remove()
    }
  })

  it('Charter Sheet parses bodyMarkdown, toggles full prose, adjusts a single redline, and renders 3-col StrategyPanel', async () => {
    const yamlCharter = [
      '---',
      'company: Northstar Labs',
      'productName: Northstar',
      'productType: Developer tooling',
      'timeZone: UTC',
      '---',
      '## Operating Principles',
      'Ship weekly and validate with real users.',
      '',
      '## Decision Horizon',
      'Keep runway above eighteen months.',
    ].join('\n')
    const parsedYaml = parseCompanyCharter(yamlCharter)
    expect(parsedYaml?.company).toBe('Northstar Labs')
    expect(parsedYaml?.bodyMarkdown).toContain('Ship weekly and validate with real users.')
    expect(parsedYaml?.bodyMarkdown).not.toContain('company: Northstar Labs')

    const legacyCharter = [
      '# Charter',
      '公司：Northstar Legacy',
      '产品名：Compass',
      '',
      'Keep product scope crisp.',
    ].join('\n')
    const parsedLegacy = parseCompanyCharter(legacyCharter)
    expect(parsedLegacy?.company).toBe('Northstar Legacy')
    expect(parsedLegacy?.bodyMarkdown).toContain('Keep product scope crisp.')
    expect(parsedLegacy?.bodyMarkdown).not.toContain('公司：Northstar Legacy')
    expect(parsedLegacy?.bodyMarkdown).not.toContain('产品名：Compass')

    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const startStarterMotion = vi.fn((_roleId: RoleId, _prompt: string) => 'started' as const)
    const longBody = Array.from({ length: 10 }, (_, idx) => `Paragraph ${String(idx + 1)}: concrete operating commitment line for review.`).join('\n\n')
    const fullCharterText = `---\ncompany: Northstar Labs\nproductName: Northstar\nproductType: Tooling\n---\n${longBody}`
    const policiesText = [
      '- **Commitment Cap**：Escalate any external commitment above monthly cap',
      '- **Schema Review**：Require engineering review before schema migration',
    ].join('\n')

    const startupStore = createStartupStore()
    startupStore.set({ ...startupStore.get(), loaded: true }, { workspaceRoot: '/ws/studio', sessionId: 'lead-1' })
    startupStore.set({ ...startupStore.get(), loaded: true }, 'lead-1' as SessionId)
    const { host, root, render } = await mountPage(hqStore, {
      startupStore,
      startStarterMotion,
      readCompanyDoc: vi.fn(async () => ({ ok: true as const, text: fullCharterText, eof: true })),
      readPolicyLines: vi.fn(async () => ({ ok: true as const, text: policiesText, eof: true })),
    })
    try {
      expect(host.querySelector('[data-hq-charter-body]')).not.toBeNull()
      const toggle = host.querySelector('[data-hq-charter-body-toggle]') as HTMLButtonElement
      expect(toggle).not.toBeNull()
      expect(host.querySelector('[data-hq-charter-body]')?.textContent).not.toContain('Paragraph 10')
      await act(async () => { toggle.click() })
      expect(host.querySelector('[data-hq-charter-body]')?.textContent).toContain('Paragraph 10')

      const adjustBtn = host.querySelector('[data-hq-policy-adjust="0"]') as HTMLButtonElement
      expect(adjustBtn).not.toBeNull()
      await act(async () => { adjustBtn.click() })
      expect(startStarterMotion).toHaveBeenCalledTimes(1)
      expect(startStarterMotion.mock.calls[0]?.[0]).toBe('ceo')
      expect(startStarterMotion.mock.calls[0]?.[1]).toContain('Escalate any external commitment above monthly cap')

      // Engineering policy routes to vp-eng rather than CEO.
      const engAdjustBtn = host.querySelector('[data-hq-policy-adjust="1"]') as HTMLButtonElement
      expect(engAdjustBtn?.getAttribute('data-hq-policy-target-role')).toBe('vp-eng')
      await act(async () => { engAdjustBtn.click() })
      expect(startStarterMotion.mock.calls[1]?.[0]).toBe('vp-eng')

      // Role chip on policy line jumps to Company Roles workbench and projects synced redlines read-only.
      const vpEngChip = host.querySelector('[data-hq-policy-role-chip="vp-eng"]') as HTMLButtonElement
      expect(vpEngChip).not.toBeNull()

      // Bottom workspace override drawer defaults collapsed, preloads startup.json, and expands StrategyPanel on click.
      const strategyToggle = host.querySelector('[data-hq-strategy-toggle]') as HTMLButtonElement
      expect(strategyToggle).not.toBeNull()
      expect(host.querySelector('[data-strategy-rows]')).toBeNull()
      await act(async () => { strategyToggle.click() })
      expect(host.querySelector('[data-strategy-rows]')).not.toBeNull()

      // Clicking role chip navigates to Company Roles detail and renders read-only synced company redlines.
      await act(async () => { vpEngChip.click() })
      await render({
        t: makeT(zh),
        startStarterMotion,
        readCompanyDoc: vi.fn(async () => ({ ok: true as const, text: fullCharterText, eof: true })),
        readPolicyLines: vi.fn(async () => ({ ok: true as const, text: policiesText, eof: true })),
      })
      expect(hqStore.store.getSnapshot()).toBe('cultivation')
      expect(hqStore.cultivationRole.getSnapshot()).toBe('vp-eng')
      const profileTab = host.querySelector('[data-hq-role-detail-tab="profile"]') as HTMLButtonElement
      expect(profileTab).not.toBeNull()
      await act(async () => { profileTab.click() })
      const syncedRedlines = host.querySelector('[data-hq-role-synced-redlines]')
      expect(syncedRedlines).not.toBeNull()
      expect(syncedRedlines?.textContent).toContain('Schema Review')

      // Verify single-source cleanliness: roleProfile.vp-sales.redline has no hardcoded discount figure.
      expect(zh['roleProfile.vp-sales.redline']).not.toMatch(/9\s*折/)

      // Verify English locale cleanliness on all four surfaces with zero CJK leakage.
      for (const sec of ['overview', 'ledger', 'cultivation', 'strategy'] as const) {
        hqStore.select(sec)
        await render({
          t: makeT(en),
          startStarterMotion,
          readCompanyDoc: vi.fn(async () => ({ ok: true as const, text: fullCharterText, eof: true })),
          readPolicyLines: vi.fn(async () => ({ ok: true as const, text: policiesText, eof: true })),
        })
        expect(host.textContent, `CJK leaked in EN view ${sec}`).not.toMatch(/[\u3400-\u9fff]/u)
      }
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('P1：行内编辑公司标量、单行 CAS 红线改数与复杂多行条款安全退化', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const saveCompanyIdentity = vi.fn(async () => ({ ok: true as const }))
    const savePolicyLine = vi.fn(async () => ({ ok: true as const }))
    const sampleCharter = '---\ncompany: Sample Co\nproductName: Dream Team\nproductType: business-software\nsample: true\n---\n> Deployment note.'
    const policyText = [
      '- **Parallel cap**: 8 active projects.',
      '- **Service bonus**: quarterly review.',
      '  - Nested SoD step.',
    ].join('\n')
    const { host, root } = await mountPage(hqStore, {
      saveCompanyIdentity,
      savePolicyLine,
      readCompanyDoc: vi.fn(async () => ({ ok: true as const, text: sampleCharter, eof: true })),
      readPolicyLines: vi.fn(async () => ({ ok: true as const, text: policyText, eof: true })),
    })
    try {
      // Inline company identity edit
      const editToggle = host.querySelector('[data-hq-charter-edit-toggle]') as HTMLButtonElement
      expect(editToggle).not.toBeNull()
      await act(async () => { editToggle.click() })
      const companyInput = host.querySelector('[data-hq-charter-edit-company]') as HTMLInputElement
      expect(companyInput).not.toBeNull()
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(companyInput, 'Nova Co')
        companyInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const saveCompanyBtn = host.querySelector('[data-hq-charter-edit-save]') as HTMLButtonElement
      await act(async () => { saveCompanyBtn.click(); await Promise.resolve() })
      expect(saveCompanyIdentity).toHaveBeenCalledWith('/ws/studio', expect.objectContaining({
        company: 'Nova Co',
        clearSample: true,
      }))

      // Single-line policy supports inline CAS edit; complex multi-line policy hides edit button.
      const policyEditBtn = host.querySelector('[data-hq-policy-edit="0"]') as HTMLButtonElement
      expect(policyEditBtn).not.toBeNull()
      expect(host.querySelector('[data-hq-policy-edit="1"]')).toBeNull()
      await act(async () => { policyEditBtn.click() })
      const policyInput = host.querySelector('[data-hq-policy-edit-input="0"]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(policyInput, '5 active projects.')
        policyInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const policySaveBtn = host.querySelector('[data-hq-policy-edit-save="0"]') as HTMLButtonElement
      await act(async () => { policySaveBtn.click(); await Promise.resolve() })
      expect(savePolicyLine).toHaveBeenCalledWith('/ws/studio', {
        label: 'Parallel cap',
        expectedRawLine: '- **Parallel cap**: 8 active projects.',
        nextDetail: '5 active projects.',
      })
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('P1：红线编辑初值取原片段，原样保存不丢 Markdown 粗体与反引号', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const policyText = '- **Margin floor**: margin < **tier-A** → CFO + CEO sign (`request_signoff`).'
    const savePolicyLine = vi.fn(async () => ({ ok: true as const }))
    const { host, root } = await mountPage(hqStore, {
      savePolicyLine,
      readCompanyDoc: vi.fn(async () => ({ ok: true as const, text: '---\ncompany: Nova\n---\nProse.', eof: true })),
      readPolicyLines: vi.fn(async () => ({ ok: true as const, text: policyText, eof: true })),
    })
    try {
      const policyEditBtn = host.querySelector('[data-hq-policy-edit="0"]') as HTMLButtonElement
      await act(async () => { policyEditBtn.click() })
      const policyInput = host.querySelector('[data-hq-policy-edit-input="0"]') as HTMLInputElement
      expect(policyInput.value).toBe('margin < **tier-A** → CFO + CEO sign (`request_signoff`).')
      expect(host.textContent).toContain(zh['hq.policy.casHint'])
      const policySaveBtn = host.querySelector('[data-hq-policy-edit-save="0"]') as HTMLButtonElement
      await act(async () => { policySaveBtn.click(); await Promise.resolve() })
      expect(savePolicyLine).toHaveBeenCalledWith('/ws/studio', {
        label: 'Margin floor',
        expectedRawLine: policyText,
        nextDetail: 'margin < **tier-A** → CFO + CEO sign (`request_signoff`).',
      })
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('P1：清空时区与业务形态发送显式空字符串，不再被省略成旧值', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const charter = '---\ncompany: Nova\nproductName: Dream Team\nproductType: business-software\ntimeZone: Asia/Shanghai\nsample: false\n---\nProse.'
    const saveCompanyIdentity = vi.fn(async () => ({ ok: true as const }))
    const { host, root } = await mountPage(hqStore, {
      saveCompanyIdentity,
      readCompanyDoc: vi.fn(async () => ({ ok: true as const, text: charter, eof: true })),
      readPolicyLines: vi.fn(async () => ({ ok: true as const, text: '- **Cap**: 1 project.\n', eof: true })),
    })
    try {
      const editToggle = host.querySelector('[data-hq-charter-edit-toggle]') as HTMLButtonElement
      await act(async () => { editToggle.click() })
      const timeZoneInput = host.querySelector('[data-hq-charter-edit-timezone]') as HTMLInputElement
      expect(timeZoneInput.value).toBe('Asia/Shanghai')
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(timeZoneInput, '')
        timeZoneInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const productBtn = host.querySelector('[data-hq-charter-edit-product-type]') as HTMLButtonElement
      await act(async () => { productBtn.click() })
      const unsetItem = [...document.querySelectorAll('[role="menuitem"]')].find(
        el => el.textContent?.trim() === zh['strategy.summaryUnset'],
      ) as HTMLElement | undefined
      expect(unsetItem).toBeDefined()
      await act(async () => { unsetItem?.click() })
      const saveBtn = host.querySelector('[data-hq-charter-edit-save]') as HTMLButtonElement
      await act(async () => { saveBtn.click(); await Promise.resolve() })
      expect(saveCompanyIdentity).toHaveBeenCalledWith('/ws/studio', expect.objectContaining({
        company: 'Nova',
        productType: '',
        timeZone: '',
      }))
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('P1：workspace phase pending 时不先报未初始化公司盘，ready 后才出公司盘控件', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const pendingWs = {
      items: [{ workspaceId: 'ws-studio', path: '/ws/studio', title: 'studio', sessionIds: ['lead-1'] }],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      phase: 'pending',
      state: 'loading',
      error: null,
    }
    const readyWs = { ...pendingWs, phase: 'ready', state: 'idle' }
    const { host, root, render } = await mountPage(hqStore, {
      useWorkspaces: <S>(sel: (v: typeof pendingWs | typeof readyWs) => S) => sel(pendingWs),
    })
    try {
      expect(host.querySelector('[data-hq-overview-loading]')).not.toBeNull()
      expect(host.textContent).not.toContain(zh['hq.companyDisk.uninitialized'])
      await render({
        useWorkspaces: <S>(sel: (v: typeof pendingWs | typeof readyWs) => S) => sel(readyWs),
      })
      expect(host.querySelector('[data-hq-overview-loading]')).toBeNull()
      expect(host.textContent).not.toContain(zh['hq.companyDisk.uninitialized'])
      expect(host.querySelector('[data-hq-company-scope]')).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('P1：session list pending 时 HQ 摘要显示读取态，不把空集合写成 0 待拍板 / 0 项推进中', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const pendingSessions = { ...SAMPLE_SESSIONS, phase: 'pending' as const }
    const readySessions = { ...SAMPLE_SESSIONS, phase: 'ready' as const }
    const { host, root, render } = await mountPage(hqStore, {
      useSessions: <S>(sel: (v: typeof pendingSessions | typeof readySessions) => S) => sel(pendingSessions),
    })
    try {
      expect(host.querySelector('[data-hq-brief-loading]')?.textContent).toBe(zh['hq.brief.loading'])
      expect(host.textContent).not.toContain(zh['hq.brief.pendingZero'])
      expect(host.textContent).not.toContain(zh['hq.brief.active'].replace('{count}', '0'))
      // 空盘欢迎区也不能在 pending 时被当作真事实先亮出来。
      expect(host.querySelector('[data-hq-overview-loading]')?.textContent).toBe(zh['hq.brief.loading'])
      expect(host.querySelector('[data-hq-day0-welcome]')).toBeNull()
      await render({
        useSessions: <S>(sel: (v: typeof pendingSessions | typeof readySessions) => S) => sel(readySessions),
      })
      expect(host.querySelector('[data-hq-brief-loading]')).toBeNull()
      expect(host.textContent).toContain(zh['hq.brief.pendingZero'])
      expect(host.querySelector('[data-hq-overview-loading]')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('P1：零会话时经 workspace RPC 直读并展示公司与红线，不吃零会话闭门羹', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const emptySessions = { byId: {}, projectionsBySession: {} }
    const readCharterByWorkspace = vi.fn(async () => ({
      companyRawText: '---\ncompany: Orion Tech\nproductName: Dream Team\nproductType: business-software\n---\nEnterprise platform.',
      companyTruncated: false,
      policyRawText: '- **Margin floor**: margin < 32% requires CFO + CEO request_signoff.',
      policyTruncated: false,
    }))
    const saveCompanyIdentity = vi.fn(async () => ({ ok: true as const }))
    const workspacesSnap = { items: [{ workspaceId: 'ws-orion', path: '/ws/orion', title: 'orion' }] }
    const { host, root } = await mountPage(hqStore, {
      useSessions: <S>(sel: (v: typeof emptySessions) => S) => sel(emptySessions),
      useWorkspaces: <S>(sel: (v: typeof workspacesSnap) => S) => sel(workspacesSnap),
      readCharterByWorkspace,
      saveCompanyIdentity,
    })
    try {
      expect(readCharterByWorkspace).toHaveBeenCalledWith('/ws/orion', expect.any(AbortSignal))
      expect(host.textContent).toContain('Orion Tech')
      expect(host.textContent).toContain('Margin floor')
      expect(host.textContent).toContain(zh['hq.charter.zeroSessionNote'])
      expect(host.querySelector('[data-hq-charter-edit-toggle]')).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('P1 健壮性：传输异常自动解锁编辑态、折叠态主动预读 startup.json、预览抽屉响应 Escape', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const startupStore = createStartupStore()
    const loadStartup = vi.fn(async (sid: SessionId) => {
      startupStore.set({
        loaded: true,
        settings: { ...EMPTY_STARTUP_SETTINGS, productType: 'hardware-software', deliveryMode: null, wiki: 'docs/wiki' },
        options: {
          ...EMPTY_STARTUP_OPTIONS,
          productTypes: ['business-software', 'hardware-software'],
          deliveryModes: [],
        },
        optionsProblem: null,
      }, sid)
    })
    const saveCompanyIdentity = vi.fn(async () => { throw new Error('network dropped') })
    const savePolicyLine = vi.fn(async () => { throw new Error('network dropped') })
    const sampleCharter = '---\ncompany: Orion Tech\nproductName: Dream Team\nproductType: business-software\n---\nBody.'
    const policyText = '- **Parallel cap**: 6 active projects.'
    const { host, root } = await mountPage(hqStore, {
      startupStore,
      loadStartup,
      saveCompanyIdentity,
      savePolicyLine,
      readCompanyDoc: vi.fn(async () => ({ ok: true as const, text: sampleCharter, eof: true })),
      readPolicyLines: vi.fn(async () => ({ ok: true as const, text: policyText, eof: true })),
    })
    try {
      // Cold visit to strategy triggers loadStartup even while drawer stays collapsed.
      expect(loadStartup).toHaveBeenCalledWith('lead-1', expect.any(AbortSignal))
      expect(host.textContent).toContain('docs/wiki')

      // Rejected saveCompanyIdentity unlocks inputs/buttons and renders error alert.
      const editToggle = host.querySelector('[data-hq-charter-edit-toggle]') as HTMLButtonElement
      await act(async () => { editToggle.click() })
      const saveBtn = host.querySelector('[data-hq-charter-edit-save]') as HTMLButtonElement
      await act(async () => { saveBtn.click(); await Promise.resolve() })
      expect(saveBtn.disabled).toBe(false)
      expect(host.querySelector('[data-hq-charter-edit-error]')?.textContent).toBe(zh['hq.charter.err.unavailable'])

      // Rejected savePolicyLine unlocks policy editor and renders error alert.
      const policyEditBtn = host.querySelector('[data-hq-policy-edit="0"]') as HTMLButtonElement
      await act(async () => { policyEditBtn.click() })
      const policySaveBtn = host.querySelector('[data-hq-policy-edit-save="0"]') as HTMLButtonElement
      await act(async () => { policySaveBtn.click(); await Promise.resolve() })
      expect(policySaveBtn.disabled).toBe(false)
      expect(host.querySelector('[data-hq-policy-edit-error]')?.textContent).toBe(zh['hq.charter.err.unavailable'])

      // Source preview drawer opens from header menu and owns modal focus + Escape.
      const sourceMenuBtn = host.querySelector('[data-hq-source-menu]') as HTMLButtonElement
      sourceMenuBtn.focus()
      await act(async () => { sourceMenuBtn.click() })
      const companySourceItem = [...document.querySelectorAll('[role="menuitem"]')].find(
        el => el.textContent?.includes(zh['hq.source.companyTitle']),
      ) as HTMLElement | undefined
      expect(companySourceItem).toBeDefined()
      await act(async () => { companySourceItem?.click() })
      expect(host.querySelector('[data-hq-source-drawer="company"]')).not.toBeNull()
      expect(document.activeElement?.hasAttribute('data-hq-source-close')).toBe(true)
      expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true')
      // A Tab event from outside the dialog is captured and pulled back inside.
      const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      await act(async () => { document.body.dispatchEvent(tab) })
      expect(tab.defaultPrevented).toBe(true)
      expect(document.activeElement?.hasAttribute('data-hq-source-close')).toBe(true)
      await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
      expect(host.querySelector('[data-hq-source-drawer="company"]')).toBeNull()
      expect(document.activeElement).toBe(sourceMenuBtn)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})
