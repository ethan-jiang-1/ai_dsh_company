// @vitest-environment happy-dom
// hunt-hq-attention / round 3: stale/loading-boundary candidates in the HQ attention scan.
import { act, createElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh, type CompanyKey, type CompanyT } from '../../../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../../../packages/company-pack/src/client/contract/startup-store.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { CultivationBoard } from '../../../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import { StrategyPanel } from '../../../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { DeliverablesTab } from '../../../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import { LedgerTab } from '../../../../../packages/company-pack/src/client/tabs/LedgerTab.tsx'
import { createAttentionRegistry } from '../../../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createMergedAttentionObservable } from '../../../../../packages/company-pack/src/client/contract/attention-source.ts'
import { sessionSummaryList } from '../../../../../packages/company-pack/src/client/ux/hq-state.ts'
import { isSubagentEntry } from '../../../../../packages/company-pack/src/client/contract/workspace-text.ts'
import { streamAttention, type AttentionEventLike } from '../../../../../packages/company-pack/src/lib/presence/attention.ts'
import type { SessionPageFace } from '../../../../../packages/company-pack/src/client/contract/attention-history.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = dict[key]
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, n: string) => String(params[n] ?? ''))
  }) as CompanyT

const HQ_VIEWS = { CultivationBoard, StrategyPanel, DeliverablesTab, LedgerTab }
const passthroughSessionProvider = (({ children }: { children?: ReactNode }) => children) as never
const emptyCultivationFiles = () => ({
  listJournal: vi.fn(async () => []),
  readHead: vi.fn(async () => null),
  listRecords: vi.fn(async () => ({ ok: true as const, names: [] })),
  readRecord: vi.fn(async () => null),
})
const emptyContextSources = () => ({
  listSessions: () => ({ ok: true as const, value: [] }),
  listDeliverables: async () => ({ ok: true as const, value: [] }),
  readPreview: async () => ({ ok: true as const }),
})

function baseProps(t: CompanyT, extra: Record<string, unknown>): never {
  return {
    t,
    views: HQ_VIEWS,
    useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
    selectSection: vi.fn(),
    returnToChat: vi.fn(),
    openSession: vi.fn(),
    sessions: { retain: vi.fn(), create: vi.fn() },
    cultivationFiles: emptyCultivationFiles(),
    cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
    followEvents: async function* () {},
    readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
    readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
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
  } as never
}

const s = (id: string) => id as SessionId

describe('hunt-hq-attention: HQ history scan in-flight has no loading boundary', () => {
  it('shows the exact "nothing waiting" empty state while pageHistory scan is unresolved', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const byId = {
      'lead-a': { id: s('lead-a'), cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 } },
      'sib-a': { id: s('sib-a'), cwd: '/ws/a', updatedAt: 50 },
    }
    const projectionsBySession = {}
    const never: Promise<never> = new Promise<never>(() => {})
    const pageHistory = vi.fn<SessionPageFace>(async (_req) => await never)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, baseProps(makeT(zh), {
          useHqSection: <S,>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useSessions: <S,>(sel: (v: { byId: typeof byId; projectionsBySession: typeof projectionsBySession }) => S) =>
            sel({ byId, projectionsBySession }),
          pageHistory,
        })))
        await Promise.resolve()
        await Promise.resolve()
        await new Promise(resolve => setTimeout(resolve, 0))
      })
      const text = host.textContent ?? ''
      console.log('[A] pageHistory calls in flight:', pageHistory.mock.calls.length)
      console.log('[A] has hq.pendingEmpty (absolute):', text.includes(zh['hq.pendingEmpty']))
      console.log('[A] has attention.historyScanning:', text.includes(zh['attention.historyScanning']))
      console.log('[A] has any boundary node:', host.querySelector('[data-hq-pending] [class*="wk-meta"]') !== null)
      console.log('[A] badge present:', host.querySelector('[data-hq-pending-badge]') !== null)
      // OBSERVED (wrong): exact empty text is rendered while the scan is pending.
      expect(text).toContain(zh['hq.pendingEmpty'])
      expect(text).not.toContain(zh['attention.historyScanning'])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

describe('hunt-hq-attention: shared history snapshot says ready before the first scan settles', () => {
  it('historyObservable.ready === true immediately after subscribe, with zero boundary', async () => {
    const attention = createAttentionRegistry()
    const byId = {
      'lead-a': { id: s('lead-a'), cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 } },
    }
    let current = { byId, projectionsBySession: {} }
    const sessionsList = {
      getSnapshot: () => current,
      subscribe: () => () => {},
    }
    const pageHistory = vi.fn<SessionPageFace>(async (_req) => await new Promise<never>(() => {}))
    const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 0 })
    const notifications: Array<{ ready: boolean; cwd: string | undefined; items: number }> = []
    const off = handle.historyObservable.subscribe(() => {
      const snap = handle.historyObservable.getSnapshot()
      notifications.push({ ready: snap.ready, cwd: snap.cwd, items: snap.items.length })
    })
    try {
      const snap = handle.historyObservable.getSnapshot()
      console.log('[B] immediate shared history snap:', JSON.stringify({
        ready: snap.ready,
        cwd: snap.cwd,
        items: snap.items.length,
        boundary: snap.boundary,
      }))
      console.log('[B] notifications so far:', JSON.stringify(notifications))
      console.log('[B] pageHistory calls started:', pageHistory.mock.calls.length)
      // OBSERVED (wrong): ready is already true although no scan has completed.
      expect(snap.ready).toBe(true)
      expect(snap.cwd).toBe('/ws/a')
      expect(snap.items).toEqual([])
    } finally {
      off()
      handle.dispose()
    }
  })
})

describe('hunt-hq-attention: sessionSummaryList includes catalog-subagent rows', () => {
  it('a byId row that is a subagent only via subagentCatalog stays in HQ session list', () => {
    const catalog = [{ id: 'child-worker', mode: 'continuable', label: '调研员' }]
    const byId = {
      'lead-a': {
        id: s('lead-a'),
        cwd: '/ws/a',
        updatedAt: 100,
        retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: 'ceo', subagentCatalog: catalog },
      },
      'child-worker': {
        id: s('child-worker'),
        cwd: '/ws/a',
        updatedAt: 110,
        parentSessionId: s('lead-a'),
        projectionValues: { agentPreset: 'ceo' },
      },
    }
    const isSub = isSubagentEntry('child-worker', byId['child-worker'] as never, byId as never, {} as never)
    const list = sessionSummaryList({ byId: byId as never, projectionsBySession: {} }, new Set())
    console.log('[C] isSubagentEntry(child-worker):', isSub)
    console.log('[C] sessionSummaryList ids:', list.map(row => String(row.id)))
    console.log('[C] sessionSummaryList length:', list.length)
    // OBSERVED (wrong): the catalog-subagent row is in the HQ session list.
    expect(isSub).toBe(true)
    expect(list.map(row => String(row.id))).toContain('child-worker')
  })
})

describe('hunt-hq-attention: streamAttention silently caps per kind', () => {
  it('6 escalations in => 5 out, with no capped count exposed anywhere', () => {
    const events: AttentionEventLike[] = Array.from({ length: 6 }, (_, i) => ({
      type: 'team/message/queued',
      time: 1_000 + i,
      seq: 10 + i,
      data: {
        message: {
          senderName: 'vp-eng',
          content: [{ type: 'text', text: `[NEEDS-CLARIFICATION] question ${i}` }],
        },
      },
    }))
    const out = streamAttention(events, 'lead-a', 'CEO')
    console.log('[D] streamAttention input escalations: 6, out:', out.length, out.map(i => i.what))
    // OBSERVED: the return type carries no capped count; the panel has no boundary for this slice.
    expect(out.length).toBe(5)
  })
})
