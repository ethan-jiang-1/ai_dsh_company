// @vitest-environment happy-dom
/** Wave W1 两合一集成页签（OpsHubTab / ArchiveHubTab）与 tab menu 扩展（CompanyTabMenuItems）单测。 */
// 负例留证 2026-11-27：去掉 Hub 页签在 sidebar.fullscreen=true 时渲染的 [data-company-narrow-close] 收起按钮 ⇒ BUG-387 用例红；还原后绿。BUG-387
// 负例留证 2026-11-27：浮窗仍显示收起侧栏按钮、SegmentedControl 缺配对 tabpanel 或 Archive 切子页销毁 DeliverablesTab ⇒ 浮窗关闭死点、悬空 aria-controls 与筛选状态丢失（BUG-403）；修复后绿。BUG-403
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { zh, type CompanyKey } from '../../../packages/company-pack/src/client/locales.ts'
import { ArchiveHubTab, CompanyTabMenuItems, OpsHubTab } from '../../../packages/company-pack/src/client/tabs/company-hub-tabs.tsx'
import { createHubSubViewStore, type HubSubViewState } from '../../../packages/company-pack/src/client/tabs/hub-subview-store.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/wiring/attention-registry.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const t = ((key: CompanyKey, params?: Record<string, string | number>) => {
  const raw = zh[key]
  return params === undefined
    ? raw
    : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
}) as ComponentProps<typeof OpsHubTab>['t']

function baseRuntime() {
  const store = createHubSubViewStore()
  const floatTab = vi.fn()
  const unfloatTab = vi.fn()
  const useTabInfo = () => ({ tab: { id: 'tab-hub', contentId: 'dsh-company-pack/ops' }, layout: 'dock' })
  const useSessions = (sel: (s: unknown) => unknown) => sel({ byId: {}, projectionsBySession: {} })
  const useProjection = () => undefined
  const useHubState = (sel: (s: HubSubViewState) => unknown) => sel(store.store.getSnapshot())
  return { store, floatTab, unfloatTab, useTabInfo, useSessions, useProjection, useHubState }
}

function opsProps(rt: ReturnType<typeof baseRuntime>, over: Record<string, unknown> = {}) {
  return {
    sessionId: 's-ops-1',
    useTabInfo: rt.useTabInfo,
    useSessions: rt.useSessions,
    useProjection: rt.useProjection,
    useHubState: rt.useHubState,
    selectSection: vi.fn((hub, section) => { rt.store.select(hub, section) }),
    floatTab: rt.floatTab,
    unfloatTab: rt.unfloatTab,
    t,
    attention: createAttentionRegistry(),
    openSession: vi.fn(),
    openMember: vi.fn(async () => {}),
    openMemberAside: vi.fn(),
    pageHistory: vi.fn(async () => ({ ok: false as const })),
    leadOf: (id: string) => id,
    follow: async function* () {},
    ...over,
  } as unknown as ComponentProps<typeof OpsHubTab>
}

function archiveProps(rt: ReturnType<typeof baseRuntime>, over: Record<string, unknown> = {}) {
  return {
    sessionId: 's-arch-1',
    useTabInfo: rt.useTabInfo,
    useSessions: rt.useSessions,
    useProjection: rt.useProjection,
    useHubState: rt.useHubState,
    selectSection: vi.fn((hub, section) => { rt.store.select(hub, section) }),
    floatTab: rt.floatTab,
    unfloatTab: rt.unfloatTab,
    t,
    readLedger: vi.fn(async () => ({ ok: true as const, text: '', eof: true })),
    readCatalog: vi.fn(async () => ({ ok: true as const, text: '', eof: true })),
    openFinal: vi.fn(),
    ...over,
  } as unknown as ComponentProps<typeof ArchiveHubTab>
}

describe('Wave W1 cohesive 2-hub tabs & tab menu actions', () => {
  it('OpsHubTab exposes data-company-tab-title and switches presence / attention / board / dag via SegmentedControl', async () => {
    const rt = baseRuntime()
    const selectSection = vi.fn((hub, section) => { rt.store.select(hub, section) })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const renderOps = async () => {
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, { selectSection })))
      })
    }
    await renderOps()

    const pane = host.querySelector('[data-company-hub="ops"]')
    expect(pane?.getAttribute('data-company-tab-title')).toBe(zh['tabs.ops.label'])

    for (const [section, label] of [
      ['attention', zh['tabs.attention.label']],
      ['board', zh['tabs.board.label']],
      ['dag', zh['tabs.dag.label']],
      ['presence', zh['tabs.presence.label']],
    ] as const) {
      const tab = Array.from(host.querySelectorAll('[role="tab"]'))
        .find(el => el.textContent?.trim() === label) as HTMLButtonElement | undefined
      expect(tab, `missing ops section ${section}`).toBeDefined()
      await act(async () => { tab!.click() })
      await renderOps()
      expect(selectSection).toHaveBeenCalledWith('ops', section)
    }

    act(() => { root.unmount() })
    host.remove()
  })

  it('ArchiveHubTab switches deliverables / ledger and CompanyTabMenuItems dispatches split presets', async () => {
    const rt = baseRuntime()
    const selectSection = vi.fn((hub, section) => { rt.store.select(hub, section) })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const renderArchive = async () => {
      await act(async () => {
        root.render(createElement(ArchiveHubTab, archiveProps(rt, { selectSection })))
      })
    }
    await renderArchive()
    expect(host.querySelector('[data-company-hub="archive"]')?.getAttribute('data-company-tab-title')).toBe(zh['tabs.archive.label'])

    const ledgerTab = Array.from(host.querySelectorAll('[role="tab"]'))
      .find(el => el.textContent?.trim() === zh['tabs.ledger.label']) as HTMLButtonElement | undefined
    await act(async () => { ledgerTab!.click() })
    await renderArchive()
    expect(selectSection).toHaveBeenCalledWith('archive', 'ledger')

    const delivTab = Array.from(host.querySelectorAll('[role="tab"]'))
      .find(el => el.textContent?.trim() === zh['tabs.catalog.label']) as HTMLButtonElement | undefined
    await act(async () => { delivTab!.click() })
    await renderArchive()
    expect(selectSection).toHaveBeenCalledWith('archive', 'deliverables')

    // CompanyTabMenuItems handles ops/archive tabs and ignores non-company tabs
    const openSplit = vi.fn()
    const dismiss = vi.fn()
    await act(async () => {
      root.render(createElement(CompanyTabMenuItems, {
        tab: { id: 't-other', kind: 'files', title: 'Files' },
        dismiss,
        openSplit,
        t,
      } as unknown as ComponentProps<typeof CompanyTabMenuItems>))
    })
    expect(host.innerHTML).toBe('')

    await act(async () => {
      root.render(createElement(CompanyTabMenuItems, {
        tab: { id: 't-ops', kind: 'company-ops', title: zh['tabs.ops.label'] },
        dismiss,
        openSplit,
        t,
      } as unknown as ComponentProps<typeof CompanyTabMenuItems>))
    })
    const opsSplitBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(zh['layout.splitOps']))!
    await act(async () => { opsSplitBtn.click() })
    expect(dismiss).toHaveBeenCalledOnce()
    expect(openSplit).toHaveBeenCalledWith('ops')

    await act(async () => {
      root.render(createElement(CompanyTabMenuItems, {
        tab: { id: 't-arch', kind: 'company-archive', title: zh['tabs.archive.label'] },
        dismiss,
        openSplit,
        t,
      } as unknown as ComponentProps<typeof CompanyTabMenuItems>))
    })
    const reviewSplitBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(zh['layout.splitReview']))!
    await act(async () => { reviewSplitBtn.click() })
    expect(openSplit).toHaveBeenCalledWith('review')
    const quietBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(zh['layout.splitQuiet']))!
    await act(async () => { quietBtn.click() })
    expect(openSplit).toHaveBeenCalledWith('quiet')

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-387：右栏处于窄视口全屏态（fullscreen=true）时提供收起侧栏出口', async () => {
    const rt = baseRuntime()
    const fullscreenTabInfo = () => ({
      sidebar: { expanded: true, fullscreen: true },
      tab: { id: 'tab-hub', contentId: 'dsh-company-pack/ops' },
    })
    const openSplit = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(OpsHubTab, opsProps(rt, { sessionId: 's-ops-narrow', useTabInfo: fullscreenTabInfo, openSplit })))
    })
    const closeBtn = host.querySelector('[data-company-narrow-close]') as HTMLButtonElement | null
    expect(closeBtn).not.toBeNull()
    await act(async () => { closeBtn!.click() })
    expect(openSplit).toHaveBeenCalledWith('quiet')

    await act(async () => {
      root.render(createElement(ArchiveHubTab, archiveProps(rt, { sessionId: 's-arch-narrow', openSplit })))
    })
    expect(host.querySelector('[data-company-narrow-close]')).toBeNull()

    await act(async () => {
      root.render(createElement(ArchiveHubTab, archiveProps(rt, { sessionId: 's-arch-narrow', useTabInfo: fullscreenTabInfo, openSplit })))
    })
    const archCloseBtn = host.querySelector('[data-company-narrow-close]') as HTMLButtonElement | null
    expect(archCloseBtn).not.toBeNull()
    await act(async () => { archCloseBtn!.click() })
    expect(openSplit).toHaveBeenCalledTimes(2)

    await act(async () => {
      root.render(createElement(OpsHubTab, opsProps(rt, { sessionId: 's-ops-undef', useTabInfo: () => ({ tab: { id: 'tab-x', contentId: '' } }), openSplit })))
    })
    expect(host.querySelector('[data-company-narrow-close]')).toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-403：SegmentedControl 配对全部 tabpanel、浮窗隐藏收起按钮、Archive 切子页保留成品筛选态', async () => {
    const rt = baseRuntime()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    // 1. Floating pane suppresses narrow-close button even when fullscreen=true, and resolves all aria-controls
    await act(async () => {
      root.render(createElement(OpsHubTab, opsProps(rt, {
        sessionId: 's-ops-float',
        useTabInfo: () => ({
          sidebar: { expanded: true, fullscreen: true },
          panel: { id: 'float-ops-1' },
          tab: { id: 'tab-float', contentId: 'dsh-company-pack/ops' },
        }),
        openSplit: vi.fn(),
      })))
    })
    expect(host.querySelector('[data-company-narrow-close]')).toBeNull()
    for (const tab of host.querySelectorAll('[role="tab"]')) {
      const targetId = tab.getAttribute('aria-controls')
      expect(targetId).toBeTruthy()
      const panel = host.querySelector(`#${targetId}`)
      expect(panel?.getAttribute('role')).toBe('tabpanel')
    }

    // 2. ArchiveHubTab keeps DeliverablesTab mounted across deliverables -> ledger -> deliverables
    const sampleCatalog = JSON.stringify({
      schema: 1,
      generatedAt: '2026-11-28T00:00:00Z',
      entries: [
        {
          slug: 'active-item', kickoff: '2026-11-28', type: 'production', result: 'completed',
          summary: 'Active summary', root: RUN_BUNDLE_PATHS.deliverables, dir: 'active-item',
          path: `${RUN_BUNDLE_PATHS.deliverables}/active-item/final.md`, ledgered: true, presented: true,
        },
        {
          slug: 'archived-item', kickoff: '2026-11-20', type: 'decision', result: 'accepted',
          summary: 'Archived summary', root: RUN_BUNDLE_PATHS.archive, dir: 'archived-item',
          path: `${RUN_BUNDLE_PATHS.archive}/archived-item/final.md`, ledgered: true, presented: true,
        },
      ],
    })
    const readCatalog = vi.fn(async () => ({ ok: true as const, eof: true, text: sampleCatalog }))
    const renderArchive = async () => {
      await act(async () => {
        root.render(createElement(ArchiveHubTab, archiveProps(rt, {
          sessionId: 's-arch-keep',
          readCatalog,
        })))
        await new Promise(resolve => { setTimeout(resolve, 0) })
      })
    }

    rt.store.select('archive', 'deliverables')
    await renderArchive()
    for (const tab of host.querySelectorAll('[role="tab"]')) {
      const targetId = tab.getAttribute('aria-controls')!
      expect(host.querySelector(`#${targetId}`)?.getAttribute('role')).toBe('tabpanel')
    }

    const archiveFilterBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(zh['deliverables.filter.archive'])) as HTMLButtonElement | undefined
    expect(archiveFilterBtn).toBeDefined()
    await act(async () => { archiveFilterBtn!.click() })
    expect(archiveFilterBtn!.getAttribute('aria-pressed')).toBe('true')

    rt.store.select('archive', 'ledger')
    await renderArchive()
    rt.store.select('archive', 'deliverables')
    await renderArchive()
    const afterFilterBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(zh['deliverables.filter.archive'])) as HTMLButtonElement | undefined
    expect(afterFilterBtn?.getAttribute('aria-pressed')).toBe('true')
    // 3. Visited ledger panel stays mounted (keepAliveVisited) and dual OpsHubTab mounts generate distinct DOM control IDs
    expect(host.querySelector('[data-company-tab-title="台账"]')).not.toBeNull()
    const dualHost = document.createElement('div')
    document.body.append(dualHost)
    const dualRoot = createRoot(dualHost)
    await act(async () => {
      dualRoot.render(createElement('div', null,
        createElement(OpsHubTab, opsProps(rt, { sessionId: 's-ops-1' })),
        createElement(OpsHubTab, opsProps(rt, { sessionId: 's-ops-2' })),
      ))
    })
    const tabIds = [...dualHost.querySelectorAll('[role="tab"]')].map(el => el.getAttribute('id'))
    expect(new Set(tabIds).size).toBe(tabIds.length)
    act(() => { dualRoot.unmount() })
    dualHost.remove()

    act(() => { root.unmount() })
    host.remove()
  })
})
