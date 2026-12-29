// @vitest-environment happy-dom
/** HQ Round 3 deep-seam property invariants & real `registerWaveS3Ux` SlotTestRuntime mounted journey (replaces wave3-b). */
// 负例留证 2026-12-29：把 resolveBucketActionTarget 在 multi-node 缺 selfSessionId 时改回回落 primaryId ⇒ 下方 150 轮属性测试当场红；恢复 fail-closed 后绿。BUG-1214
// 负例留证 2026-12-29：sessionSummaryList 若只按 origin=subagent 过滤 ⇒ catalog-only 子代理进入清单并当选 primary，120 轮属性测试红；改用 isSubagentEntry 后绿。BUG-1215
// 负例留证 2026-12-29：deriveRoleInterfaceCardState 若把 eof=false 丢弃为空卡 ⇒ 名片消失且无 truncated 提示，120 轮属性测试红；保留前缀并置 truncated 后绿。BUG-1218
// 负例留证 2026-12-29：registerWaveS3Ux 主会话切换不复位受控 cultivationRole 或 dispose 漏卸槽位 ⇒ 下方真槽生命周期用例红；复位且卸载零残留后绿。BUG-415
// 负例留证 2026-12-29：HQ 非 viewer 角色专页 contextSources 错传 primarySession 而非工坊 seat 会话 ⇒ 下方断言红；传 seat 会话后绿。BUG-1230
// 负例留证 2026-12-29：HQ 台账/成品漏透传主会话 useProjection 或未水合非空白会话暴露目录名 ⇒ 对应行为断言红；透传与过滤后绿。BUG-409 BUG-410
import { act, createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import {
  deriveRoleInterfaceCardState,
  hqPageReducer,
  INITIAL_HQ_PAGE_STATE,
  pickPrimarySession,
  resolveBucketActionTarget,
  sessionSummaryList,
  type HqSessionSummaryRow,
} from '../../../packages/company-pack/src/client/ux/hq-state.ts'
import { ROLE_IDS, type RoleId } from '../../../packages/company-pack/src/lib/shared/role-copy.ts'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import {
  emptyContextSources,
  emptyCultivationFiles,
  HQ_VIEWS,
  hqPageProps,
  mountHq,
  passthroughSessionProvider,
} from './company-hq-harness.ts'

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

beforeEach(() => { localStorage.clear() })

describe('HQ Round 3 property invariants and mounted journey', () => {
  it('resolveBucketActionTarget enforces fail-closed multi-node self routing across 150 trials', () => {
    const rng = mulberry32(202612294)
    for (let i = 0; i < 150; i += 1) {
      const mode = rng() < 0.55 ? 'multi-node' : 'single-host'
      const selfSessionId = rng() < 0.5 ? (`self-${String(i)}` as SessionId) : undefined
      const primaryId = rng() < 0.8 ? (`primary-${String(i)}` as SessionId) : undefined
      const explicitTargetSessionId = rng() < 0.25 ? (`explicit-${String(i)}` as SessionId) : undefined
      const res = resolveBucketActionTarget({ mode, selfSessionId, primaryId, explicitTargetSessionId })
      if (explicitTargetSessionId !== undefined) {
        expect(res).toEqual({ ok: true, sessionId: explicitTargetSessionId })
      } else if (mode === 'multi-node') {
        expect(res).toEqual(selfSessionId === undefined
          ? { ok: false, reason: 'need-self-session' }
          : { ok: true, sessionId: selfSessionId })
      } else {
        expect(res).toEqual(primaryId === undefined
          ? { ok: false, reason: 'no-session' }
          : { ok: true, sessionId: primaryId })
      }
    }
  })

  it('sessionSummaryList excludes catalog-only subagents and pickPrimarySession never selects them across 120 trials', () => {
    const rng = mulberry32(202612295)
    for (let i = 0; i < 120; i += 1) {
      const leadId = `lead-${String(i)}` as SessionId
      const catalogChildId = `cat-child-${String(i)}` as SessionId
      const peerId = `peer-${String(i)}` as SessionId
      const byId: Record<string, HqSessionSummaryRow> = {
        [leadId]: {
          id: leadId,
          cwd: '/ws/a',
          updatedAt: 100,
          retainedBy: { mainView: 1 },
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: catalogChildId, mode: 'continuable', label: 'worker' }],
          },
        },
        [catalogChildId]: {
          id: catalogChildId,
          cwd: '/ws/a',
          updatedAt: 999 + Math.floor(rng() * 50),
          parentId: leadId,
          projectionValues: { agentPreset: 'ceo' },
        },
      }
      if (rng() < 0.5) {
        byId[peerId] = { id: peerId, cwd: '/ws/a', updatedAt: 120, projectionValues: { agentPreset: 'cfo' } }
      }
      const list = sessionSummaryList({ byId, projectionsBySession: {} }, new Set())
      expect(list.some(row => String(row.id) === String(catalogChildId))).toBe(false)
      const primary = pickPrimarySession(list, new Set(), undefined)
      expect(String(primary?.id)).not.toBe(String(catalogChildId))
    }
  })

  it('deriveRoleInterfaceCardState preserves valid truncated interface prefixes and capped counts across 120 trials', () => {
    const rng = mulberry32(202612296)
    for (let i = 0; i < 120; i += 1) {
      const role: RoleId = ROLE_IDS[i % ROLE_IDS.length]!
      const eof = rng() < 0.5
      const capped = rng() < 0.5 ? 1 + Math.floor(rng() * 9) : 0
      const text = [
        '---',
        `role: ${role}`,
        'adoptedRules: 3',
        ...(capped > 0 ? [`publicTitlesCapped: ${String(capped)}`] : []),
        '---',
        '',
        `# Role interface card: ${role}`,
        '',
        '## Public titles',
        '',
        '- Margin floor rule',
      ].join('\n')
      const state = deriveRoleInterfaceCardState([
        { roleId: role, res: { ok: true, eof, text } },
      ])
      expect(state.interfaceCards[role]?.adoptedRules).toBe(3)
      expect(state.interfaceCards[role]?.publicTitles).toEqual(['Margin floor rule'])
      expect(state.truncatedInterfaces.includes(role)).toBe(!eof)
      expect(state.cappedInterfaceTitles[role]).toBe(capped > 0 ? capped : undefined)
    }
  })

  it('mounts HQ via real registerWaveS3Ux + SlotTestRuntime verifying slot lifecycle, dispose cleanup, pulse/unhydrated-title, and seat context routing', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const ceoId = await harness.sessions.add({ id: 's-ceo' })
      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[ceoId]
          if (cur !== undefined) {
            draft.byId[ceoId] = {
              ...cur,
              cwd: '/ws/company-workspace',
              blank: false,
              displayTitle: 'company-workspace',
              retainedBy: { mainView: 1 },
            }
          }
        })
      })
      harness.provideLayout(() => {})
      harness.provideSidebarRight({ initialMounted: ceoId, onOpenResource: () => {} })
      Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['uiWorkspace', { openSession: () => {}, startSession: () => {} }])
      harness.remote.provideNamespaces({
        session: { page: async () => ({ ok: true, value: { events: [], hasMore: false } }) },
        workspaceFiles: {},
        commands: {},
      })
      await declareTestSlots(harness.runtime, {
        'sidebar.panellist': { kind: 'list', scope: 'root' },
        main: { kind: 'keyed', scope: 'root' },
      })

      let handle!: ReturnType<typeof registerWaveS3Ux>
      const mounted = await harness.mountPlugin((ctx) => {
        handle = registerWaveS3Ux(ctx, {
          attention: createAttentionRegistry(),
          startupStore: createStartupStore(),
          createStartupHandlers,
          hqViews: HQ_VIEWS,
        })
      })
      handle.openHq('cultivation', { cultivationRole: 'cfo' })
      const mainDef = harness.slotEntries('main')[0]
      expect(mainDef).toBeDefined()
      const readRole = () => {
        const props = mainDef?.inject?.() as { hooks?: { cultivationRole?: { getSnapshot: () => string | null } } } | undefined
        return props?.hooks?.cultivationRole?.getSnapshot()
      }
      expect(readRole()).toBe('cfo')

      // Switching primary session resets controlled cultivationRole (BUG-415)
      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[ceoId]
          if (cur !== undefined) draft.byId[ceoId] = { ...cur, retainedBy: { mainView: 0 } }
        })
      })
      const vpId = await harness.sessions.add({ id: 's-vpeng' })
      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[vpId]
          if (cur !== undefined) draft.byId[vpId] = { ...cur, retainedBy: { mainView: 1 } }
        })
      })
      expect(readRole()).toBeNull()

      // Mount injected HQ component verifying pulse block without self seat, truncated interface card,
      // unhydrated displayTitle hiding workspace dirname (BUG-410), and workshop seat contextSources routing (BUG-1230)
      const hqStore = createHqSectionStore()
      hqStore.select('overview')
      const viewerSeatsStore = createViewerSeatsStore()
      expect(viewerSeatsStore.applyText(JSON.stringify({
        enabled: true,
        self: 'cfo',
        seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' } },
      }))).toBe(true)
      const actionFactory = vi.fn(() => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }))
      const contextSourcesMock = vi.fn((_sessionId: SessionId) => emptyContextSources())
      const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) =>
        path === '.dsh-company/kb/ceo/interface.md'
          ? { ok: true as const, eof: false, text: '---\nrole: ceo\nadoptedRules: 2\n---\n\n## Public titles\n\n- Cash check\n' }
          : { ok: false as const, reason: 'missing' })
      const baseById = {
        'lead-a': {
          id: 'lead-a' as SessionId,
          cwd: '/ws/company-workspace',
          blank: false,
          displayTitle: 'company-workspace',
          updatedAt: 100,
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
      }
      const seatById = {
        ...baseById,
        'cult-cfo-x': {
          id: 'cult-cfo-x' as SessionId,
          cwd: '/ws/company-workspace',
          blank: false,
          title: 'CFO Workshop',
          updatedAt: 90,
          projectionValues: { agentPreset: 'cfo' },
        },
      }
      const renderProps = (requestedRole: RoleId | null = null, withSelfSeat = false) => hqPageProps({
        t: harness.t(),
        views: HQ_VIEWS,
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useCultivationRole: <S>(sel: (v: RoleId | null) => S) => sel(requestedRole),
        useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
        useSessions: <S>(sel: (v: {
          byId: Record<string, unknown>
          projectionsBySession: Record<string, { values: Record<string, unknown> }>
        }) => S) => sel({
          byId: withSelfSeat ? seatById : baseById,
          projectionsBySession: withSelfSeat
            ? { 'lead-a': { values: { agentPreset: 'ceo' } }, 'cult-cfo-x': { values: { agentPreset: 'cfo' } } }
            : { 'lead-a': { values: { agentPreset: 'ceo' } } },
        }),
        selectSection: (s: HqSection) => { hqStore.select(s) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        sessions: {
          retain: vi.fn((id: SessionId) => ({ id, ready: Promise.resolve({}), release: vi.fn() })),
          create: vi.fn(async () => 'cult-cfo-x' as SessionId),
        },
        cultivationFiles: emptyCultivationFiles(),
        cultivationActions: actionFactory,
        followEvents: async function* () {},
        readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readWorkspaceFile,
        contextSources: contextSourcesMock,
        openContext: vi.fn(async () => ({ ok: true as const })),
        openFinal: vi.fn(),
        startupStore: createStartupStore(),
        loadStartup: vi.fn(async () => {}),
        saveStartup: vi.fn(async () => ({ ok: true as const })),
        resetStartup: vi.fn(async () => ({ ok: true as const })),
        renderSlot: () => null,
        SessionProvider: passthroughSessionProvider,
        viewerSeatsStore,
      })
      const { host, root } = await mountHq(createElement(CompanyHqPage, renderProps(null, false)))
      try {
        await act(async () => { (host.querySelector('[data-hq-pulse-toggle]') as HTMLButtonElement).click(); await Promise.resolve() })
        expect(actionFactory).not.toHaveBeenCalled()
        expect(host.textContent).toContain(zh['toast.cultivationNeedSession'])
        // BUG-410: unhydrated non-blank session hides workspace basename fallback inside session rows
        const sessionRowsText = [...host.querySelectorAll('[data-hq-session-row], [data-hq-session-item]')].map(el => el.textContent ?? '').join(' ')
        expect(sessionRowsText).not.toContain('company-workspace')

        hqStore.select('cultivation')
        await act(async () => { root.render(createElement(CompanyHqPage, renderProps(null, true))); await Promise.resolve() })
        expect(host.querySelector('[data-hq-interface-count="ceo"]')?.textContent).toContain('2')
        expect(host.querySelector('[data-hq-interface-truncated="ceo"]')).not.toBeNull()
        expect(hqPageReducer({ ...INITIAL_HQ_PAGE_STATE, rulesFilterRole: 'cfo', bucketFeedback: 'stale' }, { type: 'scope-changed' }).rulesFilterRole).toBe('all')

        // BUG-1230 + UX-01: lazy workshop routes contextSources via mainSessionId before start, then workshop seat session after start
        contextSourcesMock.mockClear()
        await act(async () => { root.render(createElement(CompanyHqPage, renderProps('cfo', true))); await new Promise(r => setTimeout(r, 15)) })
        expect(contextSourcesMock.mock.calls.map(call => call[0])).toContain('lead-a')
        const startBtn = host.querySelector('[data-hq-cultivation-start]') as HTMLButtonElement | null
        expect(startBtn).not.toBeNull()
        contextSourcesMock.mockClear()
        await act(async () => { startBtn!.click(); await new Promise(r => setTimeout(r, 15)) })
        expect(contextSourcesMock.mock.calls.map(call => call[0])).toContain('cult-cfo-x')
      } finally {
        await act(async () => { root.unmount() })
        host.remove()
      }

      // HMR dispose leaves zero residual slots
      await mounted.dispose()
      expect(harness.slots.entries('main')).toHaveLength(0)
      expect(harness.slots.entries('sidebar.panellist')).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('BUG-409: HQ ledger and catalog pass primary useProjection so companySessionPulse increments trigger re-read', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const hqStore = createHqSectionStore()
      hqStore.select('ledger')
      const readCatalog = vi.fn(async () => ({
        ok: true as const,
        eof: true,
        text: JSON.stringify({ schema: 1, generatedAt: '2026-12-29T00:00:00Z', entries: [] }),
      }))
      const readLedger = vi.fn(async () => ({
        ok: true as const,
        eof: true,
        text: '| slug | date | type | participants | wallClock | deliverable | summary |\n|---|---|---|---|---|---|---|\n',
      }))
      let pulse = { revision: 1, presentedCount: 1, pendingSignoffs: 0, activeDelegations: 0 }
      const renderProps = () => hqPageProps({
        t: harness.t(),
        views: HQ_VIEWS,
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
        useSessions: <S>(sel: (v: {
          byId: Record<string, unknown>
          projectionsBySession: Record<string, { values: Record<string, unknown> }>
        }) => S) => sel({
          byId: { 's-main': { id: 's-main' as SessionId, origin: 'human', blank: false, cwd: '/ws', title: 'Main', updatedAt: 100 } },
          projectionsBySession: { 's-main': { values: { agentPreset: 'ceo', companySessionPulse: pulse } } },
        }),
        selectSection: (s: HqSection) => { hqStore.select(s) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        sessions: { retain: vi.fn(), create: vi.fn() },
        cultivationFiles: emptyCultivationFiles(),
        cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
        followEvents: async function* () {},
        readLedger,
        readCatalog,
        contextSources: vi.fn(emptyContextSources),
        openContext: vi.fn(async () => ({ ok: true as const })),
        openFinal: vi.fn(),
        startupStore: createStartupStore(),
        loadStartup: vi.fn(async () => {}),
        saveStartup: vi.fn(async () => ({ ok: true as const })),
        resetStartup: vi.fn(async () => ({ ok: true as const })),
        renderSlot: () => null,
        SessionProvider: passthroughSessionProvider,
      })
      const { host, root } = await mountHq(createElement(CompanyHqPage, renderProps()))
      try {
        expect(readCatalog).toHaveBeenCalledTimes(1)
        expect(readLedger).toHaveBeenCalledTimes(0)
        pulse = { revision: 2, presentedCount: 2, pendingSignoffs: 0, activeDelegations: 0 }
        await act(async () => { root.render(createElement(CompanyHqPage, renderProps())); await Promise.resolve() })
        expect(readCatalog).toHaveBeenCalledTimes(2)
        const ledgerTab = host.querySelector('#company-hq-outcomes-segments-ledger') as HTMLButtonElement | null
        expect(ledgerTab).not.toBeNull()
        await act(async () => { ledgerTab!.click(); await Promise.resolve() })
        expect(readLedger).toHaveBeenCalledTimes(1)
        pulse = { revision: 3, presentedCount: 3, pendingSignoffs: 0, activeDelegations: 0 }
        await act(async () => { root.render(createElement(CompanyHqPage, renderProps())); await Promise.resolve() })
        expect(readLedger).toHaveBeenCalledTimes(2)
      } finally {
        await act(async () => { root.unmount() })
        host.remove()
      }
    } finally {
      await harness.dispose()
    }
  })
})
