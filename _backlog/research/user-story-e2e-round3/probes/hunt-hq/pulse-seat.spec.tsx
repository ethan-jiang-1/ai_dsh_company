// @vitest-environment happy-dom
// hunt-hq-attention / round 3: multi-node self-seat action falls back to primaryId when the self
// seat has no session. Every explicit self action (adopt/reject) refuses in that state
// (hq.fourBuckets + toast.cultivationNeedSession), but runBucketAction's default target falls
// back to primaryId -> a command meant for the self seat lands on another seat's session.
import { act, createElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh, type CompanyKey, type CompanyT } from '../../../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { CultivationBoard } from '../../../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import { StrategyPanel } from '../../../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { DeliverablesTab } from '../../../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import { LedgerTab } from '../../../../../packages/company-pack/src/client/tabs/LedgerTab.tsx'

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

describe('hunt-hq-attention: multi-node self action routes to primary when no self session', () => {
  it('pulse toggle in multi-node with self=cfo but no cfo session invokes cultivationActions(primary ceo session)', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const byId = {
      'lead-a': { id: 'lead-a' as SessionId, cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
    }
    const projectionsBySession = { 'lead-a': { values: { agentPreset: 'ceo' } } }
    const seatsStore = createViewerSeatsStore()
    expect(seatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'cfo',
      seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' } },
    }))).toBe(true)
    const actionFactory = vi.fn(() => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, {
          t: makeT(zh),
          views: HQ_VIEWS,
          useHqSection: <S,>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S,>(sel: (v: readonly unknown[]) => S) => sel([]),
          useSessions: <S,>(sel: (v: { byId: typeof byId; projectionsBySession: typeof projectionsBySession }) => S) =>
            sel({ byId, projectionsBySession }),
          viewerSeatsStore: seatsStore,
          selectSection: vi.fn(),
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: actionFactory,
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
        } as never))
        await Promise.resolve()
        await new Promise(resolve => setTimeout(resolve, 0))
      })
      const toggle = host.querySelector('[data-hq-pulse-toggle]') as HTMLButtonElement | null
      console.log('[E] pulse toggle present:', toggle !== null, 'disabled:', toggle?.disabled)
      console.log('[E] exec cards:', host.querySelectorAll('[data-hq-exec-card]').length)
      expect(toggle).not.toBeNull()
      await act(async () => {
        toggle!.click()
        await Promise.resolve()
        await Promise.resolve()
      })
      console.log('[E] cultivationActions factory calls:', JSON.stringify(actionFactory.mock.calls.map(call => call[0])))
      console.log('[E] action run command:', JSON.stringify((actionFactory.mock.results[0]?.value as { run?: { mock?: { calls?: unknown[][] } } })?.run?.mock?.calls))
      // OBSERVED (wrong): the multi-node self-seat pulse command was dispatched on the primary ceo session.
      expect(actionFactory).toHaveBeenCalledWith('lead-a')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})
