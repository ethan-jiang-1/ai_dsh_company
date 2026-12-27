// @vitest-environment happy-dom
// 负例留证 2026-12-27：HQ 要务历史扫描在途不置 loading → 渲染 hq.pendingEmpty 并给 0 角标，BUG-1212 用例红；加 loading 边界后绿。BUG-1212
// 负例留证 2026-12-27：multi-node self 席位会话缺席时 runBucketAction 回落 primaryId → 命令打到 ceo 会话，BUG-1214 用例红；无 self 会话拒绝后绿。BUG-1214
// 负例留证 2026-12-27：sessionSummaryList 只按 origin=subagent 过滤 → catalog-only 子代理进入官方清单，BUG-1215 用例红；改用 isSubagentEntry 后绿。BUG-1215
// 负例留证 2026-12-27：interface.md eof=false 时直接当无名片 → 整张卡消失，BUG-1218 用例红；用前缀渲染 + truncated 提示后绿。BUG-1218
/** Round 3 · B1-a/c HQ 回归：在途 loading 边界、self 席位拒绝、catalog-only 过滤、interface 截断边界。 */
import { act, createElement, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { CultivationBoard } from '../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import { StrategyPanel } from '../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { DeliverablesTab } from '../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import { LedgerTab } from '../../../packages/company-pack/src/client/tabs/LedgerTab.tsx'
import { sessionSummaryList } from '../../../packages/company-pack/src/client/ux/hq-state.ts'
import { isSubagentEntry } from '../../../packages/company-pack/src/client/contract/workspace-text.ts'
import { INTERFACE_CARD_READ_LIMIT } from '../../../packages/company-pack/src/client/contract/read-limits.ts'
import type { SessionPageFace } from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import { makeSessionHistoryRecord, makeSessionPageOk } from '../../support/dsh-client-contract-fixtures.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = dict[key]
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, n: string) => String(params[n] ?? ''))
  }) as CompanyT

const HQ_VIEWS = { CultivationBoard, StrategyPanel, DeliverablesTab, LedgerTab }
const passthroughSessionProvider = (({ children }: { children?: ReactNode }) => children) as ComponentProps<
  typeof CompanyHqPage
>['SessionProvider']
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

type HqPageProps = ComponentProps<typeof CompanyHqPage>
type HqLooseKeys =
  | 'useSessions'
  | 'useWorkspaces'
  | 'useHqSection'
  | 'useAttentionItems'
  | 'useCultivationRole'
  | 'sessions'
  | 'cultivationFiles'
  | 'readLedger'
  | 'readCatalog'
  | 'contextSources'
  | 'renderSlot'
  | 'pageHistory'
type HqPageTestInput = { [K in keyof HqPageProps]?: K extends HqLooseKeys ? unknown : HqPageProps[K] }
const hqPageProps = (p: HqPageTestInput): HqPageProps => ({ views: HQ_VIEWS, ...p }) as HqPageProps

function baseProps(t: CompanyT, extra: HqPageTestInput): HqPageProps {
  return hqPageProps({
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
  })
}

async function mount(element: ReturnType<typeof createElement>): Promise<{ host: HTMLDivElement; root: ReturnType<typeof createRoot> }> {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(element)
    await Promise.resolve()
    await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  return { host, root }
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

describe('B1-a · HQ 历史扫描在途 loading 边界（BUG-1212）', () => {
  it('BUG-1212：pageHistory 永不 resolve 时不出现「没有需要你拍板的事项」绝对空态，无精确 0 角标；resolve 后正常显示', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const byId = {
      'lead-a': { id: 'lead-a' as SessionId, cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 } },
      'sib-a': { id: 'sib-a' as SessionId, cwd: '/ws/a', updatedAt: 50 },
    }
    let resolveFull!: (value: ReturnType<typeof makeSessionPageOk>) => void
    const pending = new Promise<ReturnType<typeof makeSessionPageOk>>((resolve) => { resolveFull = resolve })
    const pageHistory = vi.fn<SessionPageFace>(async (request) => {
      if (request.maxMessages === 1) return makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 1, time: 1, data: {} })])
      return await pending
    })
    const pageProps = baseProps(makeT(zh), {
      useHqSection: <S,>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useSessions: <S,>(sel: (v: { byId: typeof byId; projectionsBySession: Record<string, never> }) => S) =>
        sel({ byId, projectionsBySession: {} }),
      pageHistory,
    })
    // 盲审补：无 effect 的首帧（SSR）也不许闪 pendingEmpty。
    const firstPaint = renderToStaticMarkup(createElement(CompanyHqPage, pageProps))
    expect(firstPaint).not.toContain(zh['hq.pendingEmpty'])
    expect(firstPaint).toContain(zh['attention.historyScanning'])
    const { host, root } = await mount(createElement(CompanyHqPage, pageProps))
    try {
      expect(pageHistory).toHaveBeenCalled()
      expect(host.textContent).not.toContain(zh['hq.pendingEmpty'])
      expect(host.textContent).toContain(zh['attention.historyScanning'])
      expect(host.querySelector('[data-hq-pending-badge]')).toBeNull()

      await act(async () => {
        resolveFull(makeSessionPageOk([
          makeSessionHistoryRecord({
            type: 'approval/asked',
            seq: 2,
            time: 1000,
            data: { id: 'apr-inflight', toolName: 'bash', reason: 'P1 approval after scan' },
          }),
        ]))
        await Promise.resolve()
      })
      await flush()
      expect(host.textContent).toContain('P1 approval after scan')
      expect(host.textContent).not.toContain(zh['attention.historyScanning'])
      expect(host.querySelector('[data-hq-pending-badge]')).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

describe('B1-c · multi-node self 席位缺席不回落 primary（BUG-1214）', () => {
  it('BUG-1214：self=cfo 无席位会话时点 pulse toggle 不调用 cultivationActions，且给出拒绝提示', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const byId = {
      'lead-a': {
        id: 'lead-a' as SessionId,
        cwd: '/ws/a',
        updatedAt: 100,
        retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: 'ceo' },
      },
    }
    const projectionsBySession = { 'lead-a': { values: { agentPreset: 'ceo' } } }
    const seatsStore = createViewerSeatsStore()
    expect(seatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'cfo',
      seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' } },
    }))).toBe(true)
    const actionFactory = vi.fn(() => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }))
    const { host, root } = await mount(createElement(CompanyHqPage, baseProps(makeT(zh), {
      useHqSection: <S,>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useSessions: <S,>(sel: (v: { byId: typeof byId; projectionsBySession: typeof projectionsBySession }) => S) =>
        sel({ byId, projectionsBySession }),
      viewerSeatsStore: seatsStore,
      cultivationActions: actionFactory,
    })))
    try {
      const toggle = host.querySelector('[data-hq-pulse-toggle]') as HTMLButtonElement | null
      expect(toggle).not.toBeNull()
      await act(async () => {
        toggle!.click()
        await Promise.resolve()
        await Promise.resolve()
      })
      await flush()
      expect(actionFactory).not.toHaveBeenCalled()
      expect(host.textContent).toContain(zh['toast.cultivationNeedSession'])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

describe('B1-c · HQ 会话清单只用 isSubagentEntry 判据（BUG-1215）', () => {
  it('BUG-1215：catalog-only 子代理不进 sessionSummaryList，也不能当 primary', () => {
    const catalog = [{ id: 'child-worker', mode: 'continuable', label: '调研员' }]
    const byId = {
      'lead-a': {
        id: 'lead-a' as SessionId,
        cwd: '/ws/a',
        updatedAt: 100,
        retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: 'ceo', subagentCatalog: catalog },
      },
      'child-worker': {
        id: 'child-worker' as SessionId,
        cwd: '/ws/a',
        updatedAt: 110,
        parentId: 'lead-a' as SessionId,
        projectionValues: { agentPreset: 'ceo' },
      },
    }
    expect(isSubagentEntry('child-worker', byId['child-worker'], byId, {})).toBe(true)
    const list = sessionSummaryList({ byId, projectionsBySession: {} }, new Set())
    expect(list.map(row => String(row.id))).toEqual(['lead-a'])
  })
})

describe('B1-a · interface.md eof=false 仍出名片并带截断边界（BUG-1218）', () => {
  it('BUG-1218：120 行上限的 eof=false 前缀仍有名片 + truncated 提示', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const viewerSeatsStore = createViewerSeatsStore()
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/kb/cfo/interface.md') {
        return {
          ok: true as const,
          eof: false,
          text: '---\nrole: cfo\nadoptedRules: 2\n---\n\n# Role interface card: cfo\n\n## Public titles\n\n- Margin floor check\n',
        }
      }
      return { ok: false as const, reason: 'missing' }
    })
    const session = { id: 's-1' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const { host, root } = await mount(createElement(CompanyHqPage, baseProps(makeT(zh), {
      useHqSection: <S,>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useSessions: <S,>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
        sel({ byId: { 's-1': session }, projectionsBySession: {} }),
      selectSection: (s: HqSection) => { hqStore.select(s) },
      readWorkspaceFile,
      viewerSeatsStore,
    })))
    try {
      expect(viewerSeatsStore.applyText(JSON.stringify({
        enabled: true,
        self: 'ceo',
        seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
      }))).toBe(true)
      await flush()
      expect(host.querySelector('[data-hq-interface-count="cfo"]')?.textContent).toContain('已采纳 2 条规矩')
      expect(host.querySelector('[data-hq-interface-titles="cfo"]')?.textContent).toContain('Margin floor check')
      const truncated = host.querySelector('[data-hq-interface-truncated="cfo"]')
      expect(truncated?.textContent).toContain(zh['hq.interface.truncated'].replace('{limit}', String(INTERFACE_CARD_READ_LIMIT)))
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})
