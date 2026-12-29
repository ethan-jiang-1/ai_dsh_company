// @vitest-environment happy-dom
/** HQ Round 3 deep-seam property invariants & lean SlotTestRuntime mounted journey (replaces 490L scar micro-tests). */
// 负例留证 2026-12-29：把 resolveBucketActionTarget 在 multi-node 缺 selfSessionId 时改回回落 primaryId ⇒ 下方 150 轮属性测试当场红；恢复 fail-closed 后绿。BUG-1214
// 负例留证 2026-12-29：sessionSummaryList 若只按 origin=subagent 过滤 ⇒ catalog-only 子代理进入清单并当选 primary，120 轮属性测试红；改用 isSubagentEntry 后绿。BUG-1215
// 负例留证 2026-12-29：deriveRoleInterfaceCardState 若把 eof=false 丢弃为空卡 ⇒ 名片消失且无 truncated 提示，120 轮属性测试红；保留前缀并置 truncated 后绿。BUG-1218
import { act, createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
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
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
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

  it('mounts HQ via real SlotTestRuntime LocaleRuntime verifying pulse block without self seat and truncated interface card', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const hqStore = createHqSectionStore()
      hqStore.select('overview')
      const viewerSeatsStore = createViewerSeatsStore()
      expect(viewerSeatsStore.applyText(JSON.stringify({
        enabled: true,
        self: 'cfo',
        seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' } },
      }))).toBe(true)
      const actionFactory = vi.fn(() => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }))
      const byId = {
        'lead-a': { id: 'lead-a' as SessionId, cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      }
      const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) =>
        path === '.dsh-company/kb/ceo/interface.md'
          ? { ok: true as const, eof: false, text: '---\nrole: ceo\nadoptedRules: 2\n---\n\n## Public titles\n\n- Cash check\n' }
          : { ok: false as const, reason: 'missing' })
      const renderProps = () => hqPageProps({
        t: harness.t(),
        views: HQ_VIEWS,
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
        useSessions: <S>(sel: (v: {
          byId: typeof byId
          projectionsBySession: Record<string, never>
        }) => S) => sel({ byId, projectionsBySession: {} }),
        selectSection: (s: HqSection) => { hqStore.select(s) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        sessions: { retain: vi.fn(), create: vi.fn() },
        cultivationFiles: emptyCultivationFiles(),
        cultivationActions: actionFactory,
        followEvents: async function* () {},
        readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readWorkspaceFile,
        contextSources: vi.fn(emptyContextSources),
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
      const { host, root } = await mountHq(createElement(CompanyHqPage, renderProps()))
      try {
        await act(async () => { (host.querySelector('[data-hq-pulse-toggle]') as HTMLButtonElement).click(); await Promise.resolve() })
        expect(actionFactory).not.toHaveBeenCalled()
        expect(host.textContent).toContain(zh['toast.cultivationNeedSession'])

        hqStore.select('cultivation')
        await act(async () => { root.render(createElement(CompanyHqPage, renderProps())); await Promise.resolve() })
        expect(host.querySelector('[data-hq-interface-count="ceo"]')?.textContent).toContain('2')
        expect(host.querySelector('[data-hq-interface-truncated="ceo"]')).not.toBeNull()
        expect(hqPageReducer({ ...INITIAL_HQ_PAGE_STATE, rulesFilterRole: 'cfo', bucketFeedback: 'stale' }, { type: 'scope-changed' }).rulesFilterRole).toBe('all')
      } finally {
        await act(async () => { root.unmount() })
        host.remove()
      }
    } finally {
      await harness.dispose()
    }
  })
})
