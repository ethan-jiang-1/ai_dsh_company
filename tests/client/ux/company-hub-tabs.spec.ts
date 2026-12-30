// @vitest-environment happy-dom
/** Wave W1 两合一集成页签（OpsHubTab / ArchiveHubTab）与 tab menu 扩展（CompanyTabMenuItems）单测。 */
// 负例留证 2026-11-27：去掉 Hub 页签在 sidebar.fullscreen=true 时渲染的 [data-company-narrow-close] 收起按钮 ⇒ BUG-387 用例红；还原后绿。BUG-387
// 负例留证 2026-11-27：浮窗仍显示收起侧栏按钮、SegmentedControl 缺配对 tabpanel 或 Archive 切子页销毁 DeliverablesTab ⇒ 浮窗关闭死点、
// 悬空 aria-controls 与筛选状态丢失（BUG-403）；修复后绿。BUG-403
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh, type CompanyKey } from '../../../packages/company-pack/src/client/locales.ts'
import { ArchiveHubTab, CompanyTabMenuItems, OpsHubTab } from '../../../packages/company-pack/src/client/tabs/company-hub-tabs.tsx'
import liveMatterCss from '../../../packages/company-pack/src/client/tabs/live-matter-desk.module.css'
import { cancelPendingLeadDelivery, listRecentMotionDraftsBounded, mergeExecutiveSeats, prefillPromptToMain, relayMentionToMain } from '../../../packages/company-pack/src/client/tabs/live-matter-desk.tsx'
import type { LiveDraftList } from '../../../packages/company-pack/src/client/tabs/hub-types.ts'
import { createHubSubViewStore, type HubSubViewState } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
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
  } as ComponentProps<typeof OpsHubTab>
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
  } as ComponentProps<typeof ArchiveHubTab>
}

describe('Wave W1 cohesive 2-hub tabs & tab menu actions', () => {
  it('OpsHubTab renders single-axis Live Matter Desk (zero 4-tab bar), honest continuable/one-shot seats, live drafts, and collapsible tasks/DAG', async () => {
    const rt = baseRuntime()
    const openMemberAside = vi.fn()
    const relayToMain = vi.fn()
    const openDraft = vi.fn()
    const listDrafts = vi.fn(async () => ({
      items: [{ path: '.dsh-company/deliverables/m-1/drafts/mrd.md', slug: 'm-1', fileName: 'mrd.md' }],
      total: 1,
      remaining: 0,
    }))
    const useSessions = (sel: (s: unknown) => unknown) => sel({
      byId: {
        's-ops-1': { id: 's-ops-1', title: '定价方案' },
        'child-cfo': { id: 'child-cfo', parentSessionId: 's-ops-1', origin: 'subagent', title: '财务测算', subagentMode: 'continuable', projectionValues: { agentPreset: 'cfo' } },
        'child-eng': { id: 'child-eng', parentSessionId: 's-ops-1', origin: 'subagent', title: '技术可行性', subagentMode: 'one-shot', projectionValues: { agentPreset: 'vp-eng' } },
      },
      projectionsBySession: {
        's-ops-1': {
          values: {
            agentPreset: 'ceo',
            companySessionPulse: {
              revision: 3,
              activeDelegations: 1,
              delegationCount: 2,
              activeSince: Date.now() - 15_000,
              motionSlugs: ['m-1'],
              seats: [
                { id: 'child-cfo', childSessionId: 'child-cfo', roleId: 'cfo', label: '财务测算', status: 'running', mode: 'continuable' },
                { id: 'child-eng', childSessionId: 'child-eng', roleId: 'vp-eng', label: '技术可行性', status: 'done', mode: 'one-shot' },
              ],
            },
          },
        },
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(OpsHubTab, opsProps(rt, {
        useSessions,
        openMemberAside,
        relayToMain,
        listDrafts,
        openDraft,
      })))
    })
    await act(async () => { await Promise.resolve() })

    const pane = host.querySelector('[data-company-hub="ops"]')
    expect(pane?.getAttribute('data-company-tab-title')).toBe(zh['tabs.ops.label'])
    expect(pane?.getAttribute('data-ops-layout')).toBe('single-axis')
    // 取消 4 格横滚 SegmentedControl：零 role="tab"
    expect(host.querySelectorAll('[role="tab"]').length).toBe(0)

    // 1) continuable 席位显示「推门直聊 ↗」且不显示转主会话按钮
    const cfoRow = host.querySelector('[data-ops-seat="cfo"]')
    expect(cfoRow?.getAttribute('data-seat-mode')).toBe('continuable')
    expect(cfoRow?.textContent).toContain(zh['ops.seatAction.continuable'])
    expect(cfoRow?.querySelector('[data-ops-seat-relay]')).toBeNull()
    const openCfo = cfoRow?.querySelector('[data-ops-seat-open="child-cfo"]') as HTMLButtonElement | null
    expect(openCfo).not.toBeNull()
    await act(async () => { openCfo!.click() })
    expect(openMemberAside).toHaveBeenCalledWith('s-ops-1', 'child-cfo', { parentId: 's-ops-1', mode: 'continuable' })

    // 2) one-shot 席位显示「查看只读现场 ↗」与「转主会话」回填按钮
    const engRow = host.querySelector('[data-ops-seat="vp-eng"]')
    expect(engRow?.getAttribute('data-seat-mode')).toBe('one-shot')
    expect(engRow?.textContent).toContain(zh['ops.seatAction.oneShot'])
    const relayEng = engRow?.querySelector('[data-ops-seat-relay="vp-eng"]') as HTMLButtonElement | null
    expect(relayEng).not.toBeNull()
    await act(async () => { relayEng!.click() })
    expect(relayToMain).toHaveBeenCalledWith('s-ops-1', 'vp-eng')

    // 3) 边跑边读过程草稿展示且点击打开预览
    const draftBtn = host.querySelector('[data-ops-draft=".dsh-company/deliverables/m-1/drafts/mrd.md"]') as HTMLButtonElement | null
    expect(draftBtn).not.toBeNull()
    await act(async () => { draftBtn!.click() })
    expect(openDraft).toHaveBeenCalledWith('s-ops-1', '.dsh-company/deliverables/m-1/drafts/mrd.md')

    // 4) 任务拆解与依赖详情默认折叠，展开后懒挂载 BoardPanel/DagPanel
    const details = host.querySelector<HTMLDetailsElement>('[data-ops-details="tasks-dag"]')
    expect(details).not.toBeNull()
    expect(details!.open).toBe(false)
    expect(host.querySelector(`.${liveMatterCss['wk-ops-details-body']}`)).toBeNull()
    await act(async () => {
      details!.open = true
      details!.dispatchEvent(new Event('toggle'))
    })
    expect(host.querySelector(`.${liveMatterCss['wk-ops-details-body']}`)).not.toBeNull()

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
    expect(host.textContent).toContain(zh['hq.archive.sameSource'])
    expect(host.querySelector('[data-hq-archive-same-source]')).not.toBeNull()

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
      } as ComponentProps<typeof CompanyTabMenuItems>))
    })
    expect(host.innerHTML).toBe('')

    await act(async () => {
      root.render(createElement(CompanyTabMenuItems, {
        tab: { id: 't-ops', kind: 'company-ops', title: zh['tabs.ops.label'] },
        dismiss,
        openSplit,
        t,
      } as ComponentProps<typeof CompanyTabMenuItems>))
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
      } as ComponentProps<typeof CompanyTabMenuItems>))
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
    // V6.5 Slice 2：OpsHubTab 为单一纵轴布局，不含任何子页签（role="tab" 必须为 0）
    expect(host.querySelectorAll('[role="tab"]').length).toBe(0)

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
        await new Promise((resolve) => { setTimeout(resolve, 0) })
      })
    }

    rt.store.select('archive', 'deliverables')
    await renderArchive()
    for (const tab of host.querySelectorAll('[role="tab"]')) {
      const targetId = tab.getAttribute('aria-controls')!
      expect(host.querySelector(`#${targetId}`)?.getAttribute('role')).toBe('tabpanel')
    }

    const archiveFilterBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(zh['deliverables.filter.archive']))
    expect(archiveFilterBtn).toBeDefined()
    await act(async () => { archiveFilterBtn!.click() })
    expect(archiveFilterBtn!.getAttribute('aria-pressed')).toBe('true')

    rt.store.select('archive', 'ledger')
    await renderArchive()
    rt.store.select('archive', 'deliverables')
    await renderArchive()
    const afterFilterBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(zh['deliverables.filter.archive']))
    expect(afterFilterBtn?.getAttribute('aria-pressed')).toBe('true')
    // 3. Visited ledger panel stays mounted (keepAliveVisited) and dual ArchiveHubTab mounts generate distinct DOM control IDs
    expect(host.querySelector('[data-company-tab-title="台账"]')).not.toBeNull()
    const dualHost = document.createElement('div')
    document.body.append(dualHost)
    const dualRoot = createRoot(dualHost)
    await act(async () => {
      dualRoot.render(createElement('div', null,
        createElement(ArchiveHubTab, archiveProps(rt, { sessionId: 's-arch-1', readCatalog })),
        createElement(ArchiveHubTab, archiveProps(rt, { sessionId: 's-arch-2', readCatalog })),
      ))
    })
    const tabIds = [...dualHost.querySelectorAll('[role="tab"]')].map(el => el.getAttribute('id'))
    expect(tabIds.length).toBeGreaterThanOrEqual(4)
    expect(tabIds.every(id => typeof id === 'string' && id.length > 0)).toBe(true)
    expect(new Set(tabIds).size).toBe(tabIds.length)
    act(() => { dualRoot.unmount() })
    dualHost.remove()

    act(() => { root.unmount() })
    host.remove()
  })

  it('V6.5 Slice 2 helpers：listRecentMotionDrafts 对齐真实 WorkspaceDirectoryEntry.type（含带点 slug、无后缀普通文件与非文件草稿项）、treeNodes 状态透传与 relayMentionToMain', async () => {
    const listCalls: string[] = []
    const workspaceFiles = {
      list: vi.fn(async (_sid: string, path: string) => {
        listCalls.push(path)
        if (path === RUN_BUNDLE_PATHS.deliverables) {
          return {
            ok: true as const,
            value: {
              entries: [
                { name: '2026-12-06-v6.5-launch', type: 'directory' as const },
                { name: 'README', type: 'file' as const },
                { name: 'archive', type: 'directory' as const },
                { name: '.hidden', type: 'directory' as const },
              ],
            },
          }
        }
        if (path === `${RUN_BUNDLE_PATHS.deliverables}/2026-12-06-v6.5-launch/drafts`) {
          return {
            ok: true as const,
            value: {
              entries: [
                { name: 'vp-eng.md', type: 'file' as const },
                { name: 'cfo.md', type: 'file' as const },
                { name: 'nested.md', type: 'directory' as const },
                { name: '.tmp.md', type: 'file' as const },
                { name: 'notes.txt', type: 'file' as const },
              ],
            },
          }
        }
        return { ok: false as const }
      }),
    }
    const leadSid = 's-lead-1' as SessionId
    const childSid = 's-child-1' as SessionId
    const drafts = (await listRecentMotionDraftsBounded(
      workspaceFiles,
      sid => sid,
      leadSid,
      new AbortController().signal,
    )).items
    expect(listCalls).toEqual([
      RUN_BUNDLE_PATHS.deliverables,
      `${RUN_BUNDLE_PATHS.deliverables}/2026-12-06-v6.5-launch/drafts`,
    ])
    expect(drafts).toEqual([
      { path: `${RUN_BUNDLE_PATHS.deliverables}/2026-12-06-v6.5-launch/drafts/cfo.md`, slug: '2026-12-06-v6.5-launch', fileName: 'cfo.md' },
      { path: `${RUN_BUNDLE_PATHS.deliverables}/2026-12-06-v6.5-launch/drafts/vp-eng.md`, slug: '2026-12-06-v6.5-launch', fileName: 'vp-eng.md' },
    ])

    // Fallback seats synthesized from treeNodes preserve running / failed status
    const mergedSeats = mergeExecutiveSeats({
      rows: [],
      pulseSeats: [],
      leadSessionId: 's-lead-1',
      t: t!,
      treeNodes: [
        { id: 'c-run', parentId: 's-lead-1', depth: 1, preset: 'vp-eng', label: '架构评估', mode: 'continuable', status: 'running', terminal: 'unavailable' },
        { id: 'c-fail', parentId: 's-lead-1', depth: 1, preset: 'cfo', label: '财务测算', mode: 'one-shot', status: 'inactive', terminal: 'failed' },
      ],
    })
    expect(mergedSeats.find(s => s.id === 'c-run')?.status).toBe('running')
    expect(mergedSeats.find(s => s.id === 'c-fail')?.status).toBe('failed')

    // relayMentionToMain: switches back to lead when on child, prefills empty/non-empty drafts, deduplicates prefix, and focuses
    let draft = ''
    const setDraft = vi.fn((next: string) => { draft = next })
    const focus = vi.fn()
    const openLead = vi.fn()
    expect(relayMentionToMain({
      sessionId: childSid,
      roleId: 'cfo',
      leadOf: () => leadSid,
      openLead,
      composerFor: () => ({ state: { getSnapshot: () => ({ draft }) }, setDraft, focus }),
    })).toBe(true)
    expect(openLead).toHaveBeenCalledWith('s-lead-1')
    expect(draft).toBe('@cfo ')
    expect(focus).toHaveBeenCalledTimes(1)

    // Calling again does not duplicate prefix
    relayMentionToMain({
      sessionId: leadSid,
      roleId: 'cfo',
      leadOf: () => leadSid,
      openLead,
      composerFor: () => ({ state: { getSnapshot: () => ({ draft }) }, setDraft, focus }),
    })
    expect(draft).toBe('@cfo ')
    expect(openLead).toHaveBeenCalledTimes(1)

    // Existing non-empty draft gets prefixed cleanly
    draft = '请补充毛利下限测算'
    relayMentionToMain({
      sessionId: leadSid,
      roleId: 'cfo',
      leadOf: () => leadSid,
      openLead,
      composerFor: () => ({ state: { getSnapshot: () => ({ draft }) }, setDraft, focus }),
    })
    expect(draft).toBe('@cfo 请补充毛利下限测算')

    // V6.5 Slice 3：prefillPromptToMain 切回主会话并追加引导指令而不抹掉未发草稿
    draft = '老板已有草稿'
    expect(prefillPromptToMain({
      sessionId: childSid,
      prompt: '请重派 VP-Eng 继续评估',
      leadOf: () => leadSid,
      openLead,
      composerFor: () => ({ state: { getSnapshot: () => ({ draft }) }, setDraft, focus }),
    })).toBe(true)
    expect(draft).toBe('老板已有草稿\n请重派 VP-Eng 继续评估')
    expect(prefillPromptToMain({
      sessionId: childSid,
      prompt: '   ',
      leadOf: () => leadSid,
      openLead,
      composerFor: () => ({ state: { getSnapshot: () => ({ draft }) }, setDraft, focus }),
    })).toBe(false)
  })

  it('V6.5 Slice 3 异常态恢复：失败高管席位一键「让 CEO 重派」与 pending-sources 缺料双出路恢复卡', async () => {
    const rt = baseRuntime()
    const prefillMainComposer = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const useSessionsFailed = (sel: (s: unknown) => unknown) => sel({
      byId: {
        's-ops-rec': { id: 's-ops-rec' },
      },
      projectionsBySession: {
        's-ops-rec': {
          values: {
            agentPreset: 'ceo',
            companySessionPulse: {
              revision: 2,
              pendingSignoffs: 0,
              activeDelegations: 0,
              delegationCount: 1,
              signoffCount: 0,
              presentedCount: 0,
              motionSlugs: ['2026-12-06-x'],
              seats: [
                { id: 'c-fail-1', childSessionId: 'c-fail-1', roleId: 'vp-eng', label: '技术方案评估', status: 'failed', mode: 'continuable' },
              ],
            },
          },
        },
      },
    })

    await act(async () => {
      root.render(createElement(OpsHubTab, opsProps(rt, {
        sessionId: 's-ops-rec',
        useSessions: useSessionsFailed,
        prefillMainComposer,
        listDrafts: vi.fn(async () => ({
          items: [{ path: `${RUN_BUNDLE_PATHS.deliverables}/2026-12-06-x/drafts/ceo.md`, slug: '2026-12-06-x', fileName: 'ceo.md' }],
          total: 1,
          remaining: 0,
        })),
        readDraftText: vi.fn(async () => 'ASSIGN｜T1｜vp-sales｜竞品报价单｜deps: none｜status: pending-sources｜assumption: 暂按目录价'),
      })))
      await Promise.resolve()
      await Promise.resolve()
    })

    // Failed executive seat shows 1-click re-dispatch button
    const redispatchBtn = host.querySelector('[data-ops-redispatch-seat="c-fail-1"]') as HTMLButtonElement | null
    expect(redispatchBtn).not.toBeNull()
    await act(async () => { redispatchBtn!.click() })
    expect(prefillMainComposer).toHaveBeenCalledWith('s-ops-rec', expect.stringContaining('技术方案评估'))

    // Pending-sources calm recovery card offers both local-file and conservative-assumption paths
    expect(host.querySelector('[data-pending-sources-recovery]')).not.toBeNull()
    const attachBtn = host.querySelector('[data-recovery-attach-file]') as HTMLButtonElement | null
    const provisionalBtn = host.querySelector('[data-recovery-provisional]') as HTMLButtonElement | null
    expect(attachBtn).not.toBeNull()
    expect(provisionalBtn).not.toBeNull()
    await act(async () => { attachBtn!.click() })
    expect(prefillMainComposer).toHaveBeenLastCalledWith('s-ops-rec', expect.stringContaining('竞品报价单'))

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-583 —— mergeExecutiveSeats / LiveMatterDesk 让过期 pulseSeats/rows 与 pulse.activeDelegations 压过权威
  // treeNodes(inactive+interrupted) ⇒ 中断子会话仍亮推进中+狂飙计时器且缺重派按钮；本用例红；权威对齐后绿。
  it('BUG-583：权威 treeNodes (inactive+interrupted) 覆盖过期 pulseSeats/rows 且 LiveMatterDesk 不再回退到过期 pulse.activeDelegations', async () => {
    const seats = mergeExecutiveSeats({
      rows: [
        { id: 'c-vpeng', name: 'vp-eng', displayName: 'VP-Eng', role: 'teammate', status: 'running', statusLabel: '执行中', currentTasks: ['技术评审'] },
      ],
      pulseSeats: [
        { id: 'c-vpeng', childSessionId: 'c-vpeng', roleId: 'vp-eng', label: '技术评审', status: 'running', mode: 'continuable' },
      ],
      treeNodes: [
        { id: 'lead-s', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'inactive', terminal: 'completed' },
        { id: 'c-vpeng', parentId: 'lead-s', depth: 1, preset: 'vp-eng', label: 'vp-eng', mode: 'continuable', status: 'inactive', terminal: 'interrupted' },
      ],
      leadSessionId: 'lead-s',
      t: t!,
    })
    expect(seats.find(s => s.id === 'c-vpeng')?.status).toBe('failed')

    const rt = baseRuntime()
    const prefillMainComposer = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const useSessionsStale = (sel: (s: unknown) => unknown) => sel({
      byId: {
        'lead-s': {
          id: 'lead-s',
          running: false,
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'c-vpeng', name: 'vp-eng', mode: 'continuable', label: 'VP-Eng' }],
            companySessionPulse: {
              revision: 3,
              activeDelegations: 1,
              delegationCount: 1,
              activeSince: Date.now() - 136_000_000,
              seats: [
                { id: 'c-vpeng', childSessionId: 'c-vpeng', roleId: 'vp-eng', label: '技术评审', status: 'running', mode: 'continuable' },
              ],
            },
          },
        },
        'c-vpeng': {
          id: 'c-vpeng',
          parentId: 'lead-s',
          running: false,
          projectionValues: { agentPreset: 'vp-eng', companyDelegationTerminal: { lastTurnEnd: 'interrupted' } },
        },
      },
      projectionsBySession: {},
    })
    await act(async () => {
      root.render(createElement(OpsHubTab, opsProps(rt, {
        sessionId: 'lead-s',
        useSessions: useSessionsStale,
        prefillMainComposer,
      })))
    })
    expect(host.querySelector('[data-ops-elapsed]')).toBeNull()
    expect(host.querySelector('[data-ops-seat="vp-eng"]')?.getAttribute('data-seat-status')).toBe('failed')
    expect(host.querySelector('[data-ops-redispatch-seat="c-vpeng"]')).not.toBeNull()
    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-585 —— mergeExecutiveSeats 循环 2 (pulseSeats) 与循环 3 (treeNodes) 未拦截 mode === 'external' ⇒ 外部子代理仍带
  // childSessionId 并暴露坏的「推门看看」按钮；本用例红；补齐 external 守卫后绿。
  it('BUG-585：mergeExecutiveSeats 全部三路来源均对 mode=external 置空 childSessionId 禁止暴露「推门看看」', () => {
    const fromPulse = mergeExecutiveSeats({
      rows: [],
      pulseSeats: [
        { id: 'ext-1', childSessionId: 'ext-1', roleId: 'cfo', label: '外部核账', status: 'done', mode: 'external' },
      ],
      treeNodes: [
        { id: 'lead-e', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'inactive', terminal: 'completed' },
        { id: 'ext-1', parentId: 'lead-e', depth: 1, preset: 'cfo', label: 'cfo', mode: 'external', status: 'inactive', terminal: 'completed' },
        { id: 'ext-2', parentId: 'lead-e', depth: 1, preset: 'vp-sales', label: 'vp-sales', mode: 'external', status: 'inactive', terminal: 'completed' },
      ],
      leadSessionId: 'lead-e',
      t: t!,
    })
    expect(fromPulse.find(s => s.id === 'ext-1')?.childSessionId).toBeNull()
    expect(fromPulse.find(s => s.id === 'ext-1')?.mode).toBe('unknown')
    expect(fromPulse.find(s => s.id === 'ext-2')?.childSessionId).toBeNull()
    expect(fromPulse.find(s => s.id === 'ext-2')?.mode).toBe('unknown')
  })

  // 负例留证 2026-12-07：BUG-596 —— LiveMatterDesk 仅消费 hubSection === 'board'|'dag' 而忽略 'attention' 与 'presence' 锚点定位 ⇒ Alt+Shift+2
  // 与顶栏待拍板角标无法滚回卡点区（含已在 attention 时重复触发）；本用例红；补齐 opsRequestNonce 与卡点/席位区锚点滚动后绿。
  it('BUG-596：hubStore 选中 attention / presence 时 LiveMatterDesk 滚向对应锚点区，且重复选中同一区仍可再次定位', async () => {
    const rt = baseRuntime()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const renderDesk = async () => {
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, {
          sessionId: 's-ops-scroll',
          consumeOpsFocus: () => { rt.store.consumeOpsFocus() },
        })))
      })
    }

    await renderDesk()
    const blockersEl = host.querySelector('[data-ops-section="blockers"]') as HTMLElement | null
    const seatsEl = host.querySelector('[data-ops-section="seats"]') as HTMLElement | null
    expect(blockersEl).not.toBeNull()
    expect(seatsEl).not.toBeNull()
    const blockersScroll = vi.fn()
    const seatsScroll = vi.fn()
    blockersEl!.scrollIntoView = blockersScroll
    seatsEl!.scrollIntoView = seatsScroll

    // 1) Alt+Shift+2 / 顶栏待拍板角标 → attention → 滚到 blockers 并消费一次性聚焦意图
    rt.store.select('ops', 'attention')
    await renderDesk()
    expect(blockersScroll).toHaveBeenCalledTimes(1)
    expect(rt.store.store.getSnapshot().opsFocusPending).toBe(false)

    // 2) 仍在 attention 时再次触发 → 仍须重新滚动到 blockers
    rt.store.select('ops', 'attention')
    await renderDesk()
    expect(blockersScroll).toHaveBeenCalledTimes(2)

    // 3) 消费后重新挂载 LiveMatterDesk（切页签回来）不得重复意外跳滚
    act(() => { root.unmount() })
    const protoScroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {})
    const root2 = createRoot(host)
    try {
      await act(async () => {
        root2.render(createElement(OpsHubTab, opsProps(rt, {
          sessionId: 's-ops-scroll',
          consumeOpsFocus: () => { rt.store.consumeOpsFocus() },
        })))
      })
      expect(protoScroll).not.toHaveBeenCalled()
    } finally {
      protoScroll.mockRestore()
    }
    const seats2 = host.querySelector('[data-ops-section="seats"]') as HTMLElement
    const seatsScroll2 = vi.fn()
    seats2.scrollIntoView = seatsScroll2

    // 4) Alt+Shift+1 → presence → 滚到 seats
    rt.store.select('ops', 'presence')
    await act(async () => {
      root2.render(createElement(OpsHubTab, opsProps(rt, {
        sessionId: 's-ops-scroll',
        consumeOpsFocus: () => { rt.store.consumeOpsFocus() },
      })))
    })
    expect(seatsScroll2).toHaveBeenCalledTimes(1)

    act(() => { root2.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-603 —— prefillPromptToMain 与 relayMentionToMain 在 switched===false 跳过重试或仅单次 50ms 盲等时本用例红；
  // 接回有界重试 deliverToLeadComposer 后绿。
  it('BUG-603：prefillPromptToMain 与 relayMentionToMain 在 switched===false（如从 HQ 切回 Lead）或 >50ms 冷挂载时仍重试写入主输入框', async () => {
    vi.useFakeTimers()
    try {
      const leadSid = 'lead-cold-603' as SessionId
      const childSid = 'child-603' as SessionId
      let draft = ''
      let mounted = false
      const focus = vi.fn()
      const setDraft = vi.fn((next: string) => { draft = next })
      const openLead = vi.fn(() => {
        // 模拟冷会话 120ms 后才挂载 composer（晚于原先 50ms 且 switched === false）
        setTimeout(() => { mounted = true }, 120)
      })
      const composerFor = () => (mounted
        ? { state: { getSnapshot: () => ({ draft }) }, setDraft, focus }
        : undefined)

      // 1) sessionId === leadSid (switched === false)，例如从 MotionDossierTab 或 HQ 触发「要求修订」
      prefillPromptToMain({
        sessionId: leadSid,
        prompt: '请按新版毛利红线修订',
        leadOf: () => leadSid,
        openLead,
        composerFor,
      })
      expect(openLead).toHaveBeenCalledWith(leadSid)
      await vi.advanceTimersByTimeAsync(200)
      expect(draft).toBe('请按新版毛利红线修订')
      expect(focus).toHaveBeenCalled()

      // 2) relayMentionToMain 跨子会话且冷挂载 > 50ms（120ms）
      draft = ''
      mounted = false
      focus.mockClear()
      relayMentionToMain({
        sessionId: childSid,
        roleId: 'vp-eng',
        leadOf: () => leadSid,
        openLead,
        composerFor,
      })
      await vi.advanceTimersByTimeAsync(200)
      expect(draft).toBe('@vp-eng ')
      expect(focus).toHaveBeenCalled()

      // 3) 盲审补强：模拟 client/index 每次构造全新 inline openLead/composerFor 闭包、通过共享 cancelKey 作用域令牌取消前序轮询；
      //    同时覆盖 prefillPromptToMain -> relayMentionToMain 跨入口连续触发及 HMR cancelPendingLeadDelivery 清理。
      draft = ''
      mounted = false
      const deliveryScope: object = {}
      prefillPromptToMain({
        sessionId: leadSid,
        prompt: '旧指令 A',
        leadOf: () => leadSid,
        cancelKey: deliveryScope,
        openLead: () => { openLead() },
        composerFor: () => composerFor(),
      })
      await vi.advanceTimersByTimeAsync(20)
      relayMentionToMain({
        sessionId: childSid,
        roleId: 'cmo',
        leadOf: () => leadSid,
        cancelKey: deliveryScope,
        openLead: () => { openLead() },
        composerFor: () => composerFor(),
      })
      await vi.advanceTimersByTimeAsync(200)
      expect(draft).toBe('@cmo ')

      // 4) cancelPendingLeadDelivery 在 HMR/fiber 卸载时清理挂起定时器，挂载后不再迟写
      draft = ''
      mounted = false
      prefillPromptToMain({
        sessionId: leadSid,
        prompt: '卸载后应作废的指令',
        leadOf: () => leadSid,
        cancelKey: deliveryScope,
        openLead: () => { openLead() },
        composerFor: () => composerFor(),
      })
      await vi.advanceTimersByTimeAsync(20)
      cancelPendingLeadDelivery(deliveryScope)
      await vi.advanceTimersByTimeAsync(200)
      expect(draft).toBe('')

      // 5) relayMentionToMain 在 switched===false 且 composer 未挂载（如在 HQ 浮窗）时同样调 openLead
      draft = ''
      mounted = false
      openLead.mockClear()
      relayMentionToMain({
        sessionId: leadSid,
        roleId: 'cfo',
        leadOf: () => leadSid,
        cancelKey: deliveryScope,
        openLead,
        composerFor,
      })
      expect(openLead).toHaveBeenCalledWith(leadSid)
      await vi.advanceTimersByTimeAsync(200)
      expect(draft).toBe('@cfo ')
    } finally {
      vi.useRealTimers()
    }
  })

  // 负例留证 2026-12-07：BUG-622 —— 主视图停留在 subagent 会话时 LiveMatterDesk 与 ArchiveHubTab 直接按 props.sessionId 读 pulse 而非归回 leadSessionId ⇒
  // 丢失在途席位/计时且停止随 Lead 交付物重读红；改读 Lead 脉冲后绿。BUG-622
  it('BUG-622：主视图在 subagent 会话时 ArchiveHubTab（成品/台账）从 Lead 会话读取 companySessionPulse 触发重读', async () => {
    const rt = baseRuntime()
    let leadPresentedCount = 0
    const useSessionsSub = (sel: (s: unknown) => unknown) => sel({
      byId: {
        'lead-1': { id: 'lead-1', projectionValues: { agentPreset: 'ceo', companySessionPulse: { revision: 1, presentedCount: leadPresentedCount } } },
        'sub-1': { id: 'sub-1', origin: 'subagent', parentId: 'lead-1', projectionValues: { agentPreset: 'vp-eng' } },
      },
      projectionsBySession: {
        'lead-1': { values: { agentPreset: 'ceo', companySessionPulse: { revision: 1, presentedCount: leadPresentedCount } } },
        'sub-1': { values: { agentPreset: 'vp-eng' } },
      },
    })
    const readCatalog = vi.fn(async () => ({ ok: true as const, text: JSON.stringify({ schema: 1, generatedAt: '2026-12-07T00:00:00Z', entries: [] }), eof: true }))
    const readLedger = vi.fn(async () => ({ ok: true as const, text: '', eof: true }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(ArchiveHubTab, archiveProps(rt, {
          sessionId: 'sub-1',
          useSessions: useSessionsSub,
          useProjection: () => undefined,
          readCatalog,
          readLedger,
          leadOf: (id: string) => (id === 'sub-1' ? 'lead-1' : id),
        })))
      })
      const initialReads = readCatalog.mock.calls.length
      expect(initialReads).toBeGreaterThanOrEqual(1)

      leadPresentedCount = 2
      await act(async () => {
        root.render(createElement(ArchiveHubTab, archiveProps(rt, {
          sessionId: 'sub-1',
          useSessions: useSessionsSub,
          useProjection: () => undefined,
          readCatalog,
          readLedger,
          leadOf: (id: string) => (id === 'sub-1' ? 'lead-1' : id),
        })))
      })
      expect(readCatalog.mock.calls.length).toBeGreaterThan(initialReads)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('createHubSubViewStore：consumeOpsFocus 仅在待滚动时清零并支持缺省 nonce 状态', async () => {
    const { createHubSubViewStore } = await import('../../../packages/company-pack/src/client/contract/hub-subview-store.ts')
    const hubStore = createHubSubViewStore()
    hubStore.consumeOpsFocus()
    expect(hubStore.store.getSnapshot().opsFocusPending).toBe(false)
    hubStore.store.set({ ops: 'presence', archive: 'deliverables' })
    hubStore.select('ops', 'board')
    expect(hubStore.store.getSnapshot()).toMatchObject({ ops: 'board', opsRequestNonce: 1, opsFocusPending: true })
    hubStore.consumeOpsFocus()
    expect(hubStore.store.getSnapshot().opsFocusPending).toBe(false)
  })

  it('OpsHubTab 在未注入 t 时回落内置默认译者正常渲染', async () => {
    const rt = baseRuntime()
    const rtEn = {
      ...rt,
      store: rt.store,
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rtEn, { t: undefined })))
      })
      expect(host.querySelector('[data-company-hub="ops"]')).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

describe('OpsHubTab coverage edges', () => {
  it('consumes ops focus, opens details and supports redraw', async () => {
    const rt = baseRuntime()
    rt.store.select('ops', 'board')
    const consumeOpsFocus = vi.fn(() => { rt.store.consumeOpsFocus() })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, { consumeOpsFocus })))
        await Promise.resolve()
      })
      expect(consumeOpsFocus).toHaveBeenCalled()
      const redraw = [...host.querySelectorAll('button')].find(button => button.textContent?.trim() === zh['dag.redraw'])
      expect(redraw).not.toBeUndefined()
      await act(async () => { redraw!.click(); await Promise.resolve() })
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('pulse motionSlugs [] suppresses draft list reads', async () => {
    const rt = baseRuntime()
    const useSessionsEmpty = (sel: (s: unknown) => unknown) => sel({
      byId: {
        's-empty': { id: 's-empty', cwd: '/ws', updatedAt: 1, running: false, blank: false, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {
        's-empty': {
          values: {
            agentPreset: 'ceo',
            companySessionPulse: { revision: 1, presentedCount: 0, delegationCount: 0, motionSlugs: [] },
          },
        },
      },
    })
    const listDrafts = vi.fn(async () => ({ items: [], total: 0, capped: 0, truncated: false }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, {
          sessionId: 's-empty',
          useSessions: useSessionsEmpty,
          listDrafts,
          readDraftText: vi.fn(async () => ''),
        })))
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(listDrafts).not.toHaveBeenCalled()
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })
})


// 负例留证 2026-12-21：BUG-863 —— 字典序前 3 个无日期目录把 2026-* 活跃草稿永久挤出。
describe('BUG-863：日期动议草稿不被无日期目录饿死', () => {
  it('BUG-863：alpha/beta/gamma 空目录存在时日期草稿仍可见', async () => {
    const workspaceFiles = {
      list: vi.fn(async (_sid: string, path: string) => {
        if (path === RUN_BUNDLE_PATHS.deliverables) {
          return { ok: true as const, value: { entries: [
            { name: 'alpha', type: 'directory' as const },
            { name: 'beta', type: 'directory' as const },
            { name: 'gamma', type: 'directory' as const },
            { name: '2026-12-20-active', type: 'directory' as const },
          ] } }
        }
        if (path.endsWith('/2026-12-20-active/drafts')) {
          return { ok: true as const, value: { entries: [{ name: 'ceo.md', type: 'file' as const }] } }
        }
        return { ok: true as const, value: { entries: [] } }
      }),
    }
    const drafts = (await listRecentMotionDraftsBounded(workspaceFiles, sid => sid, 's-lead' as SessionId, new AbortController().signal)).items
    expect(drafts.some(draft => draft.slug === '2026-12-20-active')).toBe(true)
  })

  it('listRecentMotionDraftsBounded 处理根失败/异常子目录与预中止；relayMentionToMain / prefillPromptToMain 覆盖延迟重试与耗尽清理', async () => {
    const failRoot = { list: vi.fn(async () => ({ ok: false as const })) }
    expect((await listRecentMotionDraftsBounded(failRoot, s => s, 's-1' as SessionId, new AbortController().signal)).items).toEqual([])

    const preAborted = new AbortController()
    preAborted.abort()
    const okRoot = {
      list: vi.fn(async (_sid: string, path: string) => {
        if (path === RUN_BUNDLE_PATHS.deliverables) {
          return {
            ok: true as const,
            value: {
              entries: [
                { name: '', type: 'directory' as const },
                { name: '.hidden', type: 'directory' as const },
                { name: 'archive', type: 'directory' as const },
                { name: '2026-12-22-throws', type: 'directory' as const },
                { name: '2026-12-22-not-ok', type: 'directory' as const },
                { name: '2026-12-21-ok', type: 'directory' as const },
                { name: 'no-date-b', type: 'directory' as const },
                { name: 'no-date-a', type: 'directory' as const },
              ],
            },
          }
        }
        if (path.includes('throws')) throw new Error('missing drafts')
        if (path.includes('not-ok')) return { ok: false as const }
        return { ok: true as const, value: { entries: [{ name: 'a.md', type: 'file' as const }] } }
      }),
    }
    expect((await listRecentMotionDraftsBounded(okRoot, s => s, 's-1' as SessionId, preAborted.signal)).items).toEqual([])
    const got = (await listRecentMotionDraftsBounded(okRoot, s => s, 's-1' as SessionId, new AbortController().signal)).items
    expect(got.map(d => d.slug)).toEqual(['2026-12-21-ok', 'no-date-b', 'no-date-a'])
    expect((await listRecentMotionDraftsBounded(
      okRoot, s => s, 's-1' as SessionId, new AbortController().signal, { allowedSlugs: [] },
    )).items).toEqual([])
    expect((await listRecentMotionDraftsBounded(
      okRoot, s => s, 's-1' as SessionId, new AbortController().signal, { allowedSlugs: ['2026-12-21-ok'] },
    )).items.map(d => d.slug)).toEqual(['2026-12-21-ok'])

    const midLoop = new AbortController()
    const abortMidLoop = {
      list: vi.fn(async (_sid: string, path: string) => {
        if (path === RUN_BUNDLE_PATHS.deliverables) {
          return {
            ok: true as const,
            value: {
              entries: [
                { name: '2026-12-25-a', type: 'directory' as const },
                { name: '2026-12-24-b', type: 'directory' as const },
              ],
            },
          }
        }
        midLoop.abort()
        return { ok: true as const, value: { entries: [{ name: 'a.md', type: 'file' as const }] } }
      }),
    }
    expect((await listRecentMotionDraftsBounded(abortMidLoop, s => s, 's-1' as SessionId, midLoop.signal)).items).toEqual([])

    vi.useFakeTimers()
    try {
      let draft = ''
      let focusCount = 0
      let ready = false
      const control = {
        state: { getSnapshot: () => ({ draft }) },
        setDraft: (next: string) => { draft = next },
        focus: () => { focusCount += 1 },
      }
      const scope = {}
      const late = relayMentionToMain({
        sessionId: 'child-1' as SessionId,
        roleId: 'cfo',
        leadOf: () => 'lead-1' as SessionId,
        openLead: vi.fn(),
        composerFor: () => (ready ? control : undefined),
        cancelKey: scope,
      })
      expect(late).toBe(false)
      ready = true
      await vi.advanceTimersByTimeAsync(200)
      expect(draft).toContain('@cfo ')
      expect(focusCount).toBe(1)

      // 耗尽重试后自动清理 pendingLeadDeliveries
      const exhausted = prefillPromptToMain({
        sessionId: 'lead-2' as SessionId,
        prompt: 'hello',
        leadOf: s => s,
        composerFor: () => undefined,
        cancelKey: {},
      })
      expect(exhausted).toBe(false)
      await vi.advanceTimersByTimeAsync(3_000)

      // 主动取消 pending 投递
      const cancelScope = {}
      prefillPromptToMain({
        sessionId: 'lead-3' as SessionId,
        prompt: 'cancelled',
        leadOf: s => s,
        composerFor: () => undefined,
        cancelKey: cancelScope,
      })
      cancelPendingLeadDelivery(cancelScope)
      await vi.advanceTimersByTimeAsync(3_000)
    } finally {
      vi.useRealTimers()
    }
  })

  it('OpsHubTab LiveElapsedClock 在存在 activeSince 时每秒更新计时并在卸载时清理定时器', async () => {
    vi.useFakeTimers()
    const rt = baseRuntime()
    const startedAt = Date.now() - 5_000
    const useSessions = (sel: (s: unknown) => unknown) => sel({
      byId: { 's-ops-1': { id: 's-ops-1', title: '计时测试' } },
      projectionsBySession: {
        's-ops-1': {
          values: {
            agentPreset: 'ceo',
            companySessionPulse: {
              revision: 1,
              activeDelegations: 1,
              delegationCount: 1,
              activeSince: startedAt,
              seats: [{ id: 'child-1', childSessionId: 'child-1', roleId: 'cfo', label: '财务', status: 'running', mode: 'continuable' }],
            },
          },
        },
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, { useSessions })))
      })
      const before = host.querySelector('[data-ops-elapsed]')?.textContent?.trim() ?? ''
      expect(before.length).toBeGreaterThan(0)
      await act(async () => { await vi.advanceTimersByTimeAsync(1_100) })
      const after = host.querySelector('[data-ops-elapsed]')?.textContent?.trim() ?? ''
      expect(after).not.toBe(before)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
      expect(vi.getTimerCount()).toBe(0)
      vi.useRealTimers()
    }
  })
})

// 负例留证 2026-12-27：authoritativeTreeSeatStatus 把 inactive+terminal=unavailable 兜成 done（已交稿），BUG-1185 用例红；只有 completed 才算 done 后绿。BUG-1185
describe('BUG-1185：terminal=unavailable 不再被当成 done', () => {
  it('inactive+unavailable → unknown（不是 done）；inactive+completed 仍是 done（负控）', () => {
    const seats = mergeExecutiveSeats({
      rows: [],
      pulseSeats: [],
      leadSessionId: 'lead',
      t: t!,
      treeNodes: [
        { id: 'lead', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'inactive', terminal: 'completed' },
        { id: 'child-unavailable', parentId: 'lead', depth: 1, preset: 'cfo', label: 'cfo', mode: 'continuable', status: 'inactive', terminal: 'unavailable' },
        { id: 'child-completed', parentId: 'lead', depth: 1, preset: 'coo', label: 'coo', mode: 'continuable', status: 'inactive', terminal: 'completed' },
      ],
    })
    expect(seats.find(seat => seat.id === 'child-unavailable')?.status).toBe('unknown')
    expect(seats.find(seat => seat.id === 'child-completed')?.status).toBe('done')
  })
})

// 负例留证 2026-12-27：BUG-1185 盲审 blocker —— unknown 覆盖了 row/pulse 已明确报告的 failed，BUG-1185 用例红；unknown 只当「无成功证据」、保留 failed 后绿。BUG-1185
describe('BUG-1185 盲审：unknown 不得盖掉 row/pulse 的 failed', () => {
  it('tree inactive+unavailable 时，row 报 failed 或 pulse 报 failed 都保持 failed', () => {
    const tree = [
      { id: 'lead', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'inactive' as const, terminal: 'completed' as const },
      { id: 'c-row', parentId: 'lead', depth: 1, preset: 'cfo', label: 'cfo', mode: 'continuable', status: 'inactive' as const, terminal: 'unavailable' as const },
      { id: 'c-pulse', parentId: 'lead', depth: 1, preset: 'coo', label: 'coo', mode: 'continuable', status: 'inactive' as const, terminal: 'unavailable' as const },
    ]
    const withRow = mergeExecutiveSeats({
      rows: [{ id: 'c-row', name: 'cfo', displayName: 'CFO', role: 'teammate', status: 'failed', statusLabel: 'failed', currentTasks: null }],
      pulseSeats: [],
      treeNodes: tree,
      leadSessionId: 'lead',
      t: t!,
    })
    expect(withRow.find(seat => seat.id === 'c-row')?.status).toBe('failed')

    const withPulse = mergeExecutiveSeats({
      rows: [],
      pulseSeats: [{ id: 'c-pulse', childSessionId: 'c-pulse', roleId: 'coo', label: 'coo', status: 'failed', mode: 'continuable' }],
      treeNodes: tree,
      leadSessionId: 'lead',
      t: t!,
    })
    expect(withPulse.find(seat => seat.id === 'c-pulse')?.status).toBe('failed')
  })
})

// B5 回归组：desk 抬头/席位合并/草稿边界。
// 负例留证 2026-12-27：done seat + activeDelegations=1 被说成「已交稿」；failed-only 被说成「暂无在途协同」，BUG-1242 用例红；合并 activeDelegations + failed 抬头后绿。BUG-1242
// 负例留证 2026-12-27：row+tree node mode unknown 被强改成 continuable，BUG-1244 用例红；保持 unknown 后绿。BUG-1244
// 负例留证 2026-12-27：tree running 盖掉 row 明确 failed → 遇阻/重派消失，BUG-1245 用例红；failed 优先后绿。BUG-1245
// 负例留证 2026-12-27：listRecentMotionDrafts 截 8 无 capped → 9 条只印「8 份草稿」，BUG-1248 用例红；bounded 返回 total/capped + UI 提示后绿。BUG-1248
describe('B5 · 本案现场状态汇总与草稿边界', () => {
  it('BUG-1242：done seat + activeDelegations=1 仍显示在途 + elapsed；failed-only 不显示暂无在途', async () => {
    const rt1 = baseRuntime()
    const host1 = document.createElement('div')
    document.body.append(host1)
    const root1 = createRoot(host1)
    const useSessionsDone = (sel: (s: unknown) => unknown) => sel({
      byId: {
        'lead-1242': {
          id: 'lead-1242', running: true,
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'c-1242-done', name: 'cfo', mode: 'one-shot', label: 'CFO' }],
            companySessionPulse: {
              revision: 1, activeDelegations: 1, activeSince: Date.now() - 5_000,
              seats: [{ id: 'c-1242-done', childSessionId: 'c-1242-done', roleId: 'cfo', label: '财务', status: 'done', mode: 'one-shot' }],
            },
          },
        },
        'c-1242-done': {
          id: 'c-1242-done', parentId: 'lead-1242', origin: 'subagent', running: false,
          projectionValues: { agentPreset: 'cfo', companyDelegationTerminal: { lastTurnEnd: 'completed' } },
        },
      },
      projectionsBySession: {},
    })
    await act(async () => { root1.render(createElement(OpsHubTab, opsProps(rt1, { sessionId: 'lead-1242', useSessions: useSessionsDone }))) })
    expect(host1.querySelector('[data-ops-elapsed]')).not.toBeNull()
    expect(host1.textContent).toContain(zh['ops.statusActive'].replace('{active}', '1').replace('{done}', '1'))
    expect(host1.textContent).not.toContain(zh['ops.statusDone'].replace('{done}', '1'))
    act(() => { root1.unmount() }); host1.remove()

    const rt2 = baseRuntime()
    const host2 = document.createElement('div')
    document.body.append(host2)
    const root2 = createRoot(host2)
    const useSessionsFailed = (sel: (s: unknown) => unknown) => sel({
      byId: {
        'lead-1242f': {
          id: 'lead-1242f', running: false,
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'c-1242-fail', name: 'vp-eng', mode: 'continuable', label: 'VP-Eng' }],
            companySessionPulse: {
              revision: 1, activeDelegations: 0, activeSince: Date.now() - 5_000,
              seats: [{ id: 'c-1242-fail', childSessionId: 'c-1242-fail', roleId: 'vp-eng', label: '技术评审', status: 'running', mode: 'continuable' }],
            },
          },
        },
        'c-1242-fail': {
          id: 'c-1242-fail', parentId: 'lead-1242f', origin: 'subagent', running: false,
          projectionValues: { agentPreset: 'vp-eng', companyDelegationTerminal: { lastTurnEnd: 'interrupted' } },
        },
      },
      projectionsBySession: {},
    })
    await act(async () => { root2.render(createElement(OpsHubTab, opsProps(rt2, { sessionId: 'lead-1242f', useSessions: useSessionsFailed }))) })
    expect(host2.querySelector('[data-ops-elapsed]')).toBeNull()
    expect(host2.textContent).toContain(zh['ops.statusFailed'].replace('{failed}', '1').replace('{done}', '0'))
    expect(host2.textContent).not.toContain(zh['ops.statusIdle'])
    act(() => { root2.unmount() }); host2.remove()
  })

  it('BUG-1242 盲审：failed seat + activeDelegations=1（wf 还在跑）仍显示在途，并同时报遇阻', async () => {
    const rt = baseRuntime()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const useSessionsWf = (sel: (s: unknown) => unknown) => sel({
      byId: {
        'lead-1242w': {
          id: 'lead-1242w', running: true,
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'c-1242-wf', name: 'vp-eng', mode: 'continuable', label: 'VP-Eng' }],
            companySessionPulse: {
              revision: 2, activeDelegations: 1, activeSince: Date.now() - 5_000,
              seats: [{ id: 'c-1242-wf', childSessionId: 'c-1242-wf', roleId: 'vp-eng', label: '技术', status: 'failed', mode: 'continuable' }],
            },
          },
        },
        'c-1242-wf': {
          id: 'c-1242-wf', parentId: 'lead-1242w', origin: 'subagent', running: false,
          projectionValues: { agentPreset: 'vp-eng', companyDelegationTerminal: { lastTurnEnd: 'error' } },
        },
      },
      projectionsBySession: {},
    })
    try {
      await act(async () => { root.render(createElement(OpsHubTab, opsProps(rt, { sessionId: 'lead-1242w', useSessions: useSessionsWf }))) })
      expect(host.querySelector('[data-ops-elapsed]')).not.toBeNull()
      expect(host.textContent).toContain('1 位推进中')
      expect(host.textContent).toContain('1 位遇阻')
    } finally {
      act(() => { root.unmount() }); host.remove()
    }
  })

  it('BUG-1244：row + tree node mode unknown 保持 unknown，不造 continuable', () => {
    const seats = mergeExecutiveSeats({
      rows: [{ id: 'c-mode', name: 'cfo', displayName: 'CFO', role: 'teammate', status: 'running', statusLabel: 'running', currentTasks: null }],
      pulseSeats: [],
      leadSessionId: 'lead',
      t: t!,
      treeNodes: [
        { id: 'lead', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'running' },
        { id: 'c-mode', parentId: 'lead', depth: 1, preset: 'cfo', label: 'cfo', mode: 'unknown', status: 'running' },
      ],
    })
    expect(seats.find(seat => seat.id === 'c-mode')?.mode).toBe('unknown')
  })

  it('BUG-1245：authoritative tree running 不得盖掉 row 明确的 failed', () => {
    const seats = mergeExecutiveSeats({
      rows: [{ id: 'c-run-fail', name: 'cfo', displayName: 'CFO', role: 'teammate', status: 'failed', statusLabel: 'failed', currentTasks: null }],
      pulseSeats: [],
      leadSessionId: 'lead',
      t: t!,
      treeNodes: [
        { id: 'lead', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'running' },
        { id: 'c-run-fail', parentId: 'lead', depth: 1, preset: 'cfo', label: 'cfo', mode: 'continuable', status: 'running' },
      ],
    })
    expect(seats.find(seat => seat.id === 'c-run-fail')?.status).toBe('failed')
  })

  it('BUG-1248：9 份草稿 → 可见 8 + 「还有 1 份草稿未显示」', async () => {
    const files = Array.from({ length: 9 }, (_, i) => ({ name: `cfo-${String(i)}.md`, type: 'file' as const }))
    const workspaceFiles = {
      list: vi.fn(async (_sid: string, path: string) => (
        path === RUN_BUNDLE_PATHS.deliverables
          ? { ok: true as const, value: { entries: [{ name: '2026-12-27-x', type: 'directory' as const }] } }
          : { ok: true as const, value: { entries: files } }
      )),
    }
    const result = await listRecentMotionDraftsBounded(workspaceFiles, sid => sid, 's-lead' as SessionId, new AbortController().signal)
    expect(result.items).toHaveLength(8)
    expect(result.total).toBe(9)
    expect(result.capped).toBe(1)
    expect(result.truncated).toBe(true)

    const rt = baseRuntime()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const useSessionsOk = (sel: (s: unknown) => unknown) => sel({
      byId: {
        's-1248': { id: 's-1248', cwd: '/ws', updatedAt: 1, running: false, blank: false, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {},
    })
    try {
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, {
          sessionId: 's-1248', useSessions: useSessionsOk,
          listDrafts: vi.fn(async () => result),
        })))
        await Promise.resolve(); await Promise.resolve()
      })
      expect(host.querySelectorAll('[data-ops-draft]')).toHaveLength(8)
      expect(host.querySelector('[data-ops-drafts-capped]')?.textContent).toContain('还有 1 份草稿未显示')
    } finally {
      act(() => { root.unmount() }); host.remove()
    }
  })

  it('W1B loading state: OpsHubTab distinguishes drafts loading and read errors from empty', async () => {
    let resolveDrafts!: (v: LiveDraftList) => void
    const deferredDrafts = new Promise<LiveDraftList>((resolve) => { resolveDrafts = resolve })
    const rt = baseRuntime()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const useSessionsOk = (sel: (s: unknown) => unknown) => sel({
      byId: {
        's-load-draft': { id: 's-load-draft', cwd: '/ws', updatedAt: 1, running: false, blank: false, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {},
    })
    const listDeferred = vi.fn(() => deferredDrafts)
    const listFail = vi.fn(async () => { throw new Error('draft dir down') })
    try {
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, { sessionId: 's-load-draft', useSessions: useSessionsOk, listDrafts: listDeferred })))
        await Promise.resolve()
      })
      expect(host.querySelector('[data-ops-drafts-loading]')).not.toBeNull()
      expect(host.textContent).not.toContain('高管产出过程草稿后将实时出现在这里')

      await act(async () => {
        resolveDrafts({ items: [], total: 0, capped: 0, truncated: false })
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(host.querySelector('[data-ops-drafts-loading]')).toBeNull()
      expect(host.textContent).toContain('高管产出过程草稿后将实时出现在这里')

      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, { sessionId: 's-load-draft', useSessions: useSessionsOk, listDrafts: listFail })))
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(host.querySelector('[data-ops-drafts-error]')).not.toBeNull()
      expect(host.textContent).not.toContain('高管产出过程草稿后将实时出现在这里')
    } finally {
      act(() => { root.unmount() }); host.remove()
    }
  })

  it('UX-14 / UX-09 / UI-21：草稿与 pending-sources 仅限定本会话 motionSlugs；已交付含历史失败态语气平静；EN 单数语法正确', async () => {
    const rt = baseRuntime()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const useSessionsScoped = (sel: (s: unknown) => unknown) => sel({
      byId: {
        's-scoped': { id: 's-scoped', cwd: '/ws', updatedAt: 1, running: false, blank: false, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {
        's-scoped': {
          values: {
            agentPreset: 'ceo',
            companySessionPulse: {
              revision: 4,
              presentedCount: 1,
              postDeliveryFailedCount: 0,
              delegationCount: 2,
              motionSlugs: ['m-bound'],
              seats: [
                { id: 'c-old', childSessionId: 'c-old', roleId: 'cfo', status: 'failed', mode: 'one-shot' },
                { id: 'c-ok', childSessionId: 'c-ok', roleId: 'vp-eng', status: 'done', mode: 'one-shot' },
              ],
            },
          },
        },
      },
    })
    const listDrafts = vi.fn(async () => ({
      items: [
        { path: `${RUN_BUNDLE_PATHS.deliverables}/m-bound/drafts/mrd.md`, slug: 'm-bound', fileName: 'mrd.md' },
        { path: `${RUN_BUNDLE_PATHS.deliverables}/m-other/drafts/ceo.md`, slug: 'm-other', fileName: 'ceo.md' },
      ],
      total: 2,
      capped: 0,
      truncated: false,
    }))
    const readDraftText = vi.fn(async (_sid: SessionId, path: string) => (
      path.includes('m-other')
        ? 'ASSIGN｜T9｜vp-sales｜无关动议｜deps: none｜status: pending-sources｜assumption: leak'
        : '# bound draft'
    ))
    try {
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, {
          sessionId: 's-scoped',
          useSessions: useSessionsScoped,
          listDrafts,
          readDraftText,
        })))
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(listDrafts).toHaveBeenCalledTimes(1)
      expect(host.querySelector(`[data-ops-draft="${RUN_BUNDLE_PATHS.deliverables}/m-bound/drafts/mrd.md"]`)).not.toBeNull()
      expect(host.querySelector(`[data-ops-draft="${RUN_BUNDLE_PATHS.deliverables}/m-other/drafts/ceo.md"]`)).toBeNull()
      expect(host.querySelector('[data-pending-sources-recovery]')).toBeNull()
      expect(readDraftText).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('m-other'))
      expect(host.textContent).toContain(zh['ops.statusDoneOne'])
      expect(host.textContent).not.toContain('位高管遇阻')

      // EN singular for 1 completed executive seat
      const useSessionsEnOne = (sel: (s: unknown) => unknown) => sel({
        byId: {
          's-en-one': { id: 's-en-one', cwd: '/ws', updatedAt: 1, running: false, blank: false, projectionValues: { agentPreset: 'ceo' } },
        },
        projectionsBySession: {
          's-en-one': {
            values: {
              agentPreset: 'ceo',
              companySessionPulse: {
                revision: 2,
                presentedCount: 0,
                delegationCount: 1,
                seats: [{ id: 'c-1', childSessionId: 'c-1', roleId: 'cfo', status: 'done', mode: 'one-shot' }],
              },
            },
          },
        },
      })
      const tEn = ((key: CompanyKey, params?: Record<string, string | number>) => {
        const raw = en[key]
        return params === undefined
          ? raw
          : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
      }) as ComponentProps<typeof OpsHubTab>['t']
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, {
          sessionId: 's-en-one',
          useSessions: useSessionsEnOne,
          t: tEn,
        })))
        await Promise.resolve()
      })
      expect(host.textContent).toContain('1 executive output ready')
    } finally {
      act(() => { root.unmount() }); host.remove()
    }
  })

  it('Wave 3 UI-23/UI-31: LiveMatterDesk wires DagPanel.onInspectAssignee and retries failed draft scans', async () => {
    const rt = baseRuntime()
    const openMemberAside = vi.fn()
    let draftCalls = 0
    const listDrafts = vi.fn(async () => {
      draftCalls += 1
      if (draftCalls === 1) throw new Error('draft scan down')
      return { items: [], capped: 0 }
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      const useSessions = ((sel: (s: unknown) => unknown) => sel({
        byId: {
          's-dag-w3': {
            id: 's-dag-w3',
            running: true,
            projectionValues: {
              agentPreset: 'ceo',
              agentTeam: {
                members: [{ name: 'cfo', agentType: 'cfo', status: 'active' }],
                tasks: [{ id: 'T1', subject: 'Audit margin', ownerName: 'cfo', status: 'in_progress', blockedBy: [] }],
              },
              subagentCatalog: [{ id: 'child-cfo', label: 'cfo', mode: 'continuable' }],
            },
          },
          'child-cfo': {
            id: 'child-cfo',
            parentId: 's-dag-w3',
            origin: 'subagent',
            running: true,
            projectionValues: { agentPreset: 'cfo' },
          },
        },
        projectionsBySession: {
          's-dag-w3': {
            values: {
              agentPreset: 'ceo',
              agentTeam: {
                members: [{ name: 'cfo', agentType: 'cfo', status: 'active' }],
                tasks: [{ id: 'T1', subject: 'Audit margin', ownerName: 'cfo', status: 'in_progress', blockedBy: [] }],
              },
              subagentCatalog: [{ id: 'child-cfo', label: 'cfo', mode: 'continuable' }],
            },
          },
          'child-cfo': { values: { agentPreset: 'cfo' } },
        },
      })) as ComponentProps<typeof OpsHubTab>['useSessions']
      await act(async () => {
        root.render(createElement(OpsHubTab, opsProps(rt, {
          sessionId: 's-dag-w3',
          useSessions,
          openMemberAside,
          listDrafts,
          t,
        })))
        await new Promise(resolve => setTimeout(resolve, 10))
      })
      const retryBtn = host.querySelector('[data-ops-drafts-retry]') as HTMLButtonElement | null
      expect(retryBtn).not.toBeNull()
      await act(async () => { retryBtn!.click(); await new Promise(resolve => setTimeout(resolve, 10)) })
      expect(draftCalls).toBe(2)

      const details = host.querySelector('[data-ops-details="tasks-dag"]') as HTMLDetailsElement
      await act(async () => {
        details.open = true
        details.dispatchEvent(new Event('toggle'))
        await Promise.resolve()
      })
      const node = host.querySelector('[data-task-id="T1"]') as SVGGElement | null
      expect(node).not.toBeNull()
      await act(async () => { node!.dispatchEvent(new MouseEvent('click', { bubbles: true })); await Promise.resolve() })
      const inspectBtn = host.querySelector('[data-dag-inspect-owner]') as HTMLButtonElement | null
      expect(inspectBtn).not.toBeNull()
      await act(async () => { inspectBtn!.click() })
      expect(openMemberAside).toHaveBeenCalledWith('s-dag-w3', 'child-cfo', expect.objectContaining({ parentId: 's-dag-w3' }))
    } finally {
      act(() => { root.unmount() }); host.remove()
    }
  })
})
