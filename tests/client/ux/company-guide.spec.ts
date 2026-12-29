// @vitest-environment happy-dom
// 负例留证 2026-11-27：CompanyGuideHub 调用 tab.actions.openTab(kind) 未传 { replaceTab: true } ⇒ 跳转后残留空「开始」页签（BUG-403）；
// 透传 { replaceTab: true } 后绿。BUG-403
/** Wave S2 Guide Hub (`sidebar.right.tab.guide` chain 替换 + 上游透传) 单测。 */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import type { SidebarRightGuideBox } from '../../../vendor/dsh/packages/client/ui-sidebar-right/src/client/tab-registry.ts'
import { zh, en, type CompanyKey } from '../../../packages/company-pack/src/client/locales.ts'
import {
  CompanyGuideHub,
  partitionGuideEntries,
  selectRecentDeliverables,
  selectRecentDeliverablesWithMeta,
} from '../../../packages/company-pack/src/client/ux/company-guide.tsx'
import { registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import companyGuideCss from '../../../packages/company-pack/src/client/ux/company-guide.module.css'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const t = ((key: CompanyKey) => zh[key]) as ComponentProps<typeof CompanyGuideHub>['t']

const SAMPLE_ENTRIES: readonly SidebarRightGuideBox[] = [
  {
    id: 'dsh-company-pack/ops',
    providerId: 'dsh-company-pack/ops',
    kind: 'company-ops',
    order: 20,
    title: () => '作战板',
    description: () => '看板与任务',
  },
  {
    id: 'dsh-company-pack/team',
    providerId: 'dsh-company-pack/team',
    kind: 'company-team',
    order: 30,
    title: () => '团队',
    description: () => '待办与在场',
  },
  {
    id: '@deepseek-ai/dsh-client-ui-sidebar-files:files',
    providerId: '@deepseek-ai/dsh-client-ui-sidebar-files',
    kind: 'files',
    order: 10,
    title: () => '文件',
  },
]

describe('Wave S2 CompanyGuideHub', () => {
  it('partitionGuideEntries separates company hubs from upstream tools without dropping upstream', () => {
    const parts = partitionGuideEntries(SAMPLE_ENTRIES)
    expect(parts.company.map(item => item.kind)).toEqual(['company-ops', 'company-team'])
    expect(parts.upstream.map(item => item.kind)).toEqual(['files'])
  })

  it('renders company guide entries, split presets, and passes through upstream files openTab', async () => {
    const openTab = vi.fn()
    const openSplit = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(CompanyGuideHub, {
        useTabInfo: () => ({
          tab: { id: 'guide-tab', contentId: 'guide', actions: { openTab } },
        }),
        useGuideEntries: (sel: (items: readonly SidebarRightGuideBox[]) => unknown) => sel(SAMPLE_ENTRIES),
        openSplit,
        t,
      } as unknown as ComponentProps<typeof CompanyGuideHub>))
    })

    const companyEntries = Array.from(host.querySelectorAll('[data-sidebar-right-guide-entry^="company-"]'))
    expect(companyEntries.map(el => el.getAttribute('data-sidebar-right-guide-entry'))).toEqual(['company-ops', 'company-team'])
    expect(companyEntries[0]?.textContent).toContain('作战板')
    expect(companyEntries[1]?.textContent).toContain('团队')

    const opsEntry = host.querySelector('[data-sidebar-right-guide-entry="company-ops"]') as HTMLButtonElement | null
    expect(opsEntry).not.toBeNull()
    await act(async () => { opsEntry!.click() })
    expect(openTab).toHaveBeenCalledWith('company-ops', { replaceTab: true })

    const filesTool = host.querySelector('[data-sidebar-right-guide-entry="files"]') as HTMLButtonElement | null
    expect(filesTool).not.toBeNull()
    await act(async () => { filesTool!.click() })
    expect(openTab).toHaveBeenCalledWith('files', { replaceTab: true })

    const opsSplitBtn = Array.from(host.querySelectorAll('button'))
      .find(btn => btn.textContent?.trim() === zh['layout.splitOps'])
    expect(opsSplitBtn).toBeDefined()
    await act(async () => { opsSplitBtn!.click() })
    expect(openSplit).toHaveBeenCalledWith('ops')

    const reviewBtn = Array.from(host.querySelectorAll('button'))
      .find(btn => btn.textContent?.trim() === zh['layout.splitReview'])
    expect(reviewBtn).toBeDefined()
    await act(async () => { reviewBtn!.click() })
    expect(openSplit).toHaveBeenCalledWith('review')

    const quietBtn = Array.from(host.querySelectorAll('button'))
      .find(btn => btn.textContent?.trim() === zh['layout.splitQuiet'])
    expect(quietBtn).toBeDefined()
    await act(async () => { quietBtn!.click() })
    expect(openSplit).toHaveBeenCalledWith('quiet')

    // Render with custom icon + no description + empty upstream (covers optional icon/desc/upstream branches)
    const iconEntries: readonly SidebarRightGuideBox[] = [
      {
        id: 'dsh-company-pack/ops',
        providerId: 'dsh-company-pack/ops',
        kind: 'company-ops',
        order: 20,
        title: () => '作战室',
        icon: () => createElement('svg', { 'data-custom-icon': '1' }),
      },
    ]
    await act(async () => {
      root.render(createElement(CompanyGuideHub, {
        useTabInfo: () => ({ tab: { id: 'guide-tab', contentId: 'guide', actions: { openTab } } }),
        useGuideEntries: (sel: (items: readonly SidebarRightGuideBox[]) => unknown) => sel(iconEntries),
        openSplit,
        t,
      } as unknown as ComponentProps<typeof CompanyGuideHub>))
    })
    expect(host.querySelector('[data-custom-icon="1"]')).not.toBeNull()
    expect(host.textContent).not.toContain(zh['guide.upstreamSection'])
    expect(host.querySelector('[data-sidebar-right-guide-entry="files"]')).toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  it('V6.5 Slice 2 Today\'s Desk: shows Day 0 soft prompt, pending decisions callout, recent deliverables (fail-closed on eof:false), and hides company semantics in standard sessions', async () => {
    const openTab = vi.fn()
    const openSplit = vi.fn()
    const openHq = vi.fn()
    const openFinal = vi.fn()
    const catalogJson = JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-06T00:00:00Z',
      entries: [
        { dir: 'd/m-null', path: '.dsh-company/deliverables/m-null/final.md', root: '.dsh-company/deliverables', slug: 'draft-null', kickoff: '2026-12-05', type: 'decision', result: 'open', summary: 'Null presented', ledgered: false, presented: null, metaProblem: null },
        { dir: 'd/m-false', path: '.dsh-company/deliverables/m-false/final.md', root: '.dsh-company/deliverables', slug: 'draft-false', kickoff: '2026-12-04', type: 'decision', result: 'open', summary: 'False presented', ledgered: false, presented: false, metaProblem: null },
        { dir: 'd/m-1', path: '.dsh-company/deliverables/m-1/final.md', root: '.dsh-company/deliverables', slug: 'pricing-v2', kickoff: '2026-12-06', type: 'decision', result: 'go', summary: 'Adopt tiered pricing', ledgered: true, presented: true, metaProblem: null },
        { bad: 'invalid-entry' },
      ],
    })
    // Strict weak ordering across presented: true / null / false and skipped preservation
    const selectedMeta = selectRecentDeliverablesWithMeta(catalogJson, 3)
    expect(selectedMeta.items.map(e => e.slug)).toEqual(['pricing-v2', 'draft-null', 'draft-false'])
    expect(selectedMeta.skipped).toBe(1)
    expect(selectRecentDeliverables(catalogJson, 3).map(e => e.slug)).toEqual(['pricing-v2', 'draft-null', 'draft-false'])

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const propsBase = {
      sessionId: 's-ceo-1',
      useSessions: (sel: (s: { readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> }> }) => unknown) =>
        sel({ projectionsBySession: { 's-ceo-1': { values: { agentPreset: 'ceo' } } } }),
      useTabInfo: () => ({ tab: { id: 'guide-tab', contentId: 'guide', actions: { openTab } } }),
      useGuideEntries: (sel: (items: readonly SidebarRightGuideBox[]) => unknown) => sel(SAMPLE_ENTRIES),
      useAttentionItems: (sel: (items: readonly { readonly kind: 'approval' }[]) => unknown) => sel([{ kind: 'approval' }]),
      useIdentity: (sel: (id: {
        readonly company: string
        readonly productName: string
        readonly productType: string
        readonly timeZone: string
        readonly sample: boolean
      }) => unknown) =>
        sel({ company: 'Dream Team (sample)', productName: '', productType: 'business-software', timeZone: 'Asia/Shanghai', sample: true }),
      openSplit,
      openHq,
      openFinal,
      readCatalog: vi.fn(async () => ({ ok: true as const, text: catalogJson, eof: true })),
      t: ((key: CompanyKey, params?: Record<string, string | number>) => {
        const raw = en[key]
        return params === undefined ? raw : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
      }) as ComponentProps<typeof CompanyGuideHub>['t'],
    } as ComponentProps<typeof CompanyGuideHub>

    await act(async () => { root.render(createElement(CompanyGuideHub, propsBase)) })
    await act(async () => { await Promise.resolve() })

    expect(host.querySelector('[data-guide-surface="todays-desk"]')).not.toBeNull()
    expect(host.querySelector('[data-guide-pending]')).not.toBeNull()
    expect(host.querySelector('[data-guide-day0]')).not.toBeNull()
    expect(host.querySelector('[data-guide-deliverables]')?.textContent).toContain('pricing-v2')
    expect(host.querySelector('[data-guide-deliverables-skipped="1"]')).not.toBeNull()
    expect(host.querySelector('[data-guide-raw-files]')?.textContent).toContain(en['guide.rawFilesLink'])
    assertEnglishUiClean(host.querySelector('[data-guide-day0]')?.textContent ?? '', 'Guide Day 0 en')
    assertEnglishUiClean(host.querySelector('[data-guide-pending]')?.textContent ?? '', 'Guide pending en')

    const day0Btn = host.querySelector('[data-guide-day0] button') as HTMLButtonElement | null
    await act(async () => { day0Btn?.click() })
    expect(openHq).toHaveBeenCalledWith('strategy')

    const delivBtn = host.querySelector(`.${companyGuideCss['wk-guide-deliverable-row']}`) as HTMLButtonElement | null
    await act(async () => { delivBtn?.click() })
    expect(openFinal).toHaveBeenCalledWith('s-ceo-1', '.dsh-company/deliverables/m-1/final.md')

    // Explicit fail-closed on eof: false (truncated catalog must not render deliverables list)
    const truncatedProps = {
      ...propsBase,
      sessionId: 's-ceo-eof',
      useSessions: (sel: (s: { readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> }> }) => unknown) =>
        sel({ projectionsBySession: { 's-ceo-eof': { values: { agentPreset: 'ceo' } } } }),
      readCatalog: vi.fn(async () => ({ ok: true as const, text: catalogJson, eof: false })),
    } as ComponentProps<typeof CompanyGuideHub>
    await act(async () => { root.render(createElement(CompanyGuideHub, truncatedProps)) })
    await act(async () => { await Promise.resolve() })
    expect(host.querySelectorAll(`.${companyGuideCss['wk-guide-deliverable-row']}`).length).toBe(0)
    expect(host.querySelector('[data-guide-deliverables-truncated]')?.textContent).not.toContain('{limit}')

    // Non-company standard session: neutral upstream tools only, zero company desk leakage
    const stdProps = {
      ...propsBase,
      sessionId: 's-std-1',
      useSessions: (sel: (s: { readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> }> }) => unknown) =>
        sel({ projectionsBySession: { 's-std-1': { values: { agentPreset: 'standard' } } } }),
    } as ComponentProps<typeof CompanyGuideHub>
    await act(async () => { root.render(createElement(CompanyGuideHub, stdProps)) })
    expect(host.querySelector('[data-guide-surface="todays-desk"]')).toBeNull()
    expect(host.querySelector('[data-company-guide-neutral]')).not.toBeNull()
    expect(host.querySelector('[data-guide-day0]')).toBeNull()
    expect(host.querySelector('[data-sidebar-right-guide-entry="company-ops"]')).toBeNull()
    expect(host.querySelector('[data-sidebar-right-guide-entry="files"]')).not.toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-593 —— CompanyGuideHub.openEntry 仅调 openTab(kind, { replaceTab: true }) 未跟调 tab.actions.close() ⇒
  // 目标页签已在同栏打开被 reveal 时残留僵尸「开始」页签；本用例红；对齐 0.2.2 GuideBody 补调 tab.actions.close() 后绿。
  it('BUG-593：点击今日案头任意入口时跟调 tab.actions.close() 防止 reveal 场景残留僵尸「开始」页签', async () => {
    const openTab = vi.fn()
    const close = vi.fn()
    const openFinal = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const sessionState: Partial<Parameters<Parameters<ComponentProps<typeof CompanyGuideHub>['useSessions']>[0]>[0]> = {
      ids: [],
      byId: {},
      phase: 'ready',
      projectionsBySession: { 's-ceo-guide': { values: { agentPreset: 'ceo' } } } as Parameters<Parameters<ComponentProps<typeof CompanyGuideHub>['useSessions']>[0]>[0]['projectionsBySession'],
    }
    type GuideTabRec = ReturnType<ComponentProps<typeof CompanyGuideHub>['useTabInfo']>['tab']
    const partialTab: Partial<GuideTabRec> = {
      id: 'guide-tab' as GuideTabRec['id'],
      contentId: 'guide',
      actions: { openTab, close } as Partial<GuideTabRec['actions']> as GuideTabRec['actions'],
    }
    const tabInfo: Partial<ReturnType<ComponentProps<typeof CompanyGuideHub>['useTabInfo']>> = {
      tab: partialTab as GuideTabRec,
    }
    const guideProps: Partial<ComponentProps<typeof CompanyGuideHub>> = {
      sessionId: 's-ceo-guide' as ComponentProps<typeof CompanyGuideHub>['sessionId'],
      useSessions: sel => sel(sessionState as Parameters<typeof sel>[0]),
      useTabInfo: () => tabInfo as ReturnType<ComponentProps<typeof CompanyGuideHub>['useTabInfo']>,
      useGuideEntries: sel => sel(SAMPLE_ENTRIES),
      openSplit: vi.fn(),
      openFinal,
      t,
    }
    await act(async () => {
      root.render(createElement(CompanyGuideHub, guideProps as ComponentProps<typeof CompanyGuideHub>))
    })

    const opsEntry = host.querySelector('[data-sidebar-right-guide-entry="company-ops"]') as HTMLButtonElement | null
    await act(async () => { opsEntry!.click() })
    expect(openTab).toHaveBeenCalledWith('company-ops', { replaceTab: true })
    expect(close).toHaveBeenCalledTimes(1)

    const filesTool = host.querySelector('[data-sidebar-right-guide-entry="files"]') as HTMLButtonElement | null
    await act(async () => { filesTool!.click() })
    expect(openTab).toHaveBeenCalledWith('files', { replaceTab: true })
    expect(close).toHaveBeenCalledTimes(2)

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-618 —— CompanyGuideHub 近期终稿只调用 openFinal + tab.actions.close() ⇒ 浮窗/分屏点开近期成品会把当前浮窗/分屏关闭；
  // 优先 tab.actions.openResource(..., { replaceTab: true }) 后绿。BUG-618
  it('BUG-618：点击近期终稿优先走 tab.actions.openResource({ replaceTab: true }) 在原窗格替换而不关掉浮窗', async () => {
    const openTab = vi.fn()
    const openResource = vi.fn()
    const close = vi.fn()
    const openFinal = vi.fn()
    const catalogJson = JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-07T00:00:00Z',
      entries: [
        { dir: 'd/m-1', path: '.dsh-company/deliverables/m-1/final.md', root: '.dsh-company/deliverables', slug: 'pricing-v2', kickoff: '2026-12-07', type: 'decision', result: 'go', summary: 'Go', ledgered: true, presented: true, metaProblem: null },
      ],
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const sessionState = {
      ids: [],
      byId: {},
      phase: 'ready',
      projectionsBySession: { 's-ceo-float': { values: { agentPreset: 'ceo' } } },
    }
    type GuideTabRec = ReturnType<ComponentProps<typeof CompanyGuideHub>['useTabInfo']>['tab']
    const partialTab: Partial<GuideTabRec> = {
      id: 'float-guide' as GuideTabRec['id'],
      contentId: 'guide',
      actions: { openTab, openResource, close } as Partial<GuideTabRec['actions']> as GuideTabRec['actions'],
    }
    const tabInfo: Partial<ReturnType<ComponentProps<typeof CompanyGuideHub>['useTabInfo']>> = {
      tab: partialTab as GuideTabRec,
    }
    await act(async () => {
      root.render(createElement(CompanyGuideHub, {
        sessionId: 's-ceo-float' as ComponentProps<typeof CompanyGuideHub>['sessionId'],
        useSessions: sel => sel(sessionState as Parameters<typeof sel>[0]),
        useTabInfo: () => tabInfo as ReturnType<ComponentProps<typeof CompanyGuideHub>['useTabInfo']>,
        useGuideEntries: sel => sel(SAMPLE_ENTRIES),
        openSplit: vi.fn(),
        openFinal,
        readCatalog: vi.fn(async () => ({ ok: true as const, text: catalogJson, eof: true })),
        t,
      } as ComponentProps<typeof CompanyGuideHub>))
    })
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    const row = host.querySelector(`.${companyGuideCss['wk-guide-deliverable-row']}`) as HTMLButtonElement | null
    expect(row).not.toBeNull()
    await act(async () => { row!.click() })
    expect(openResource).toHaveBeenCalledWith('dsh-resource://file/session/s-ceo-float/.dsh-company/deliverables/m-1/final.md', { replaceTab: true })
    expect(close).toHaveBeenCalledTimes(1)
    expect(openFinal).not.toHaveBeenCalled()

    expect(selectRecentDeliverablesWithMeta('not-json')).toEqual({ items: [], skipped: 0, badShape: true })

    // readCatalog rejects + non-company session with no upstream entries returns null
    const failingRead = vi.fn(async () => Promise.reject(new Error('read failed')))
    await act(async () => {
      root.render(createElement(CompanyGuideHub, {
        sessionId: 's-ceo-float' as ComponentProps<typeof CompanyGuideHub>['sessionId'],
        useSessions: sel => sel(sessionState as Parameters<typeof sel>[0]),
        useTabInfo: () => tabInfo as ReturnType<ComponentProps<typeof CompanyGuideHub>['useTabInfo']>,
        useGuideEntries: sel => sel(SAMPLE_ENTRIES),
        openSplit: vi.fn(),
        openFinal,
        readCatalog: failingRead,
        t,
      } as ComponentProps<typeof CompanyGuideHub>))
    })
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    const stdState = {
      ids: [],
      byId: {},
      phase: 'ready',
      projectionsBySession: { 's-std': { values: { agentPreset: 'standard' } } },
    }
    await act(async () => {
      root.render(createElement(CompanyGuideHub, {
        sessionId: 's-std' as ComponentProps<typeof CompanyGuideHub>['sessionId'],
        useSessions: sel => sel(stdState as Parameters<typeof sel>[0]),
        useTabInfo: () => tabInfo as ReturnType<ComponentProps<typeof CompanyGuideHub>['useTabInfo']>,
        useGuideEntries: sel => sel([]),
        openSplit: vi.fn(),
        t,
      } as ComponentProps<typeof CompanyGuideHub>))
    })
    expect(host.querySelector('[data-company-guide-neutral]')).toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })
})

// 负例留证 2026-12-09：BUG-644。把 `isNonCompanyPreset` 换回内联表达式（`typeof presetRaw === 'string' && …`）
// ⇒ 本用例红：同一判据出现两份，改一处漏一处。
describe('公司指南：非公司会话判据单一事实源（BUG-644）', () => {
  it('BUG-644：company-guide 复用 isNonCompanyPreset，不再内联复制判据', () => {
    // happy-dom 档既不能用 repository-layout（它走 new URL(import.meta.url)），也没有 node 的 process.cwd()；
    // vitest 的工作目录即仓根，直接用相对路径读。
    const source = readFileSync('packages/company-pack/src/client/ux/company-guide.tsx', 'utf8')
    expect(source).toContain('isNonCompanyPreset(presetRaw)')
    expect(source, '不允许再出现内联判据副本').not.toContain("typeof presetRaw === 'string' && presetRaw !== ''")
  })
})

// 负例留证 2026-12-09：BUG-666（覆盖回归）。`partitionGuideEntries` / `selectRecentDeliverablesWithMeta` 的分支
// （缺 order、presented 排序、同 kickoff、空文本）此前没有用例——它们决定指南页签顺序与"最近成品"裁剪。

// 负例留证 2026-12-09：BUG-666（覆盖回归）。`partitionGuideEntries` / `selectRecentDeliverablesWithMeta` 的分支
// （公司 vs 上游来源、presented 优先、kickoff 倒序、缺 kickoff、坏文本）此前没有用例。
describe('BUG-666：指南分区与最近成品的分支', () => {
  it('BUG-666：按 providerId 分公司/上游两组', () => {
    // SidebarRightGuideBox 的最小合法形状（id/order/title 必填；providerId/kind 用于分流）
    const entry = (providerId: string, id: string) => ({ providerId, kind: 'company-ops', id, order: 1, title: () => id })
    const companyEntry = entry('dsh-company-pack/ops', 'a')
    const upstreamEntry = entry('dsh-client-ui-sidebar-right', 'b')
    const partitioned = partitionGuideEntries([companyEntry, upstreamEntry])
    expect(partitioned.company.length).toBe(1)
    expect(partitioned.upstream.length).toBe(1)
  })

  it('BUG-666：最近成品按 presented 优先、kickoff 倒序；坏文本返回空', () => {
    const catalog = JSON.stringify({
      schema: 1,
      // parseCatalog 要求 slug 与 path 都非空，否则整条被 skipped（BUG-324 的字段形状规则）
      entries: [
        { slug: 'alpha', path: '.dsh-company/deliverables/a/final.md', kickoff: '2026-12-01', presented: false },
        { slug: 'beta', path: '.dsh-company/deliverables/b/final.md', kickoff: '2026-12-02', presented: true },
        { slug: 'gamma', path: '.dsh-company/deliverables/c/final.md', kickoff: '', presented: false },
      ],
    })
    const out = selectRecentDeliverablesWithMeta(catalog, 3)
    expect(out.items.map(i => i.slug)).toEqual(['beta', 'alpha', 'gamma'])
    expect(selectRecentDeliverablesWithMeta('', 3)).toEqual({ items: [], skipped: 0, badShape: false })
    expect(selectRecentDeliverablesWithMeta('not-json', 3)).toEqual({ items: [], skipped: 0, badShape: true })
  })

  // 负例留证 2026-12-23：BUG-1106 —— CompanyGuideHub 静默吞掉损坏 deliverables-index.json 解析失败。
  it('BUG-1106：deliverables-index.json 损坏时指南页显式渲染错误提示', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const t = ((key: CompanyKey, params?: Record<string, string | number>) => {
      const raw = en[key]
      return params === undefined ? raw : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
    }) as ComponentProps<typeof CompanyGuideHub>['t']
    try {
      await act(async () => {
        root.render(createElement(CompanyGuideHub, {
          sessionId: 's-corrupt-guide',
          useSessions: (
            sel: (s: { readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> }> }) => unknown,
          ) => sel({ projectionsBySession: { 's-corrupt-guide': { values: { agentPreset: 'ceo' } } } }),
          useTabInfo: () => ({ tab: { id: 'g', contentId: 'guide', actions: { openTab: vi.fn(), close: vi.fn() } } }),
          useGuideEntries: (sel: (v: unknown[]) => unknown) => sel([]),
          useAttentionItems: (sel: (v: unknown[]) => unknown) => sel([]),
          useIdentity: (sel: (v: Record<string, unknown>) => unknown) =>
            sel({ company: 'Acme', productName: '', productType: 'business-software', timeZone: 'UTC', sample: false }),
          openSplit: vi.fn(),
          openHq: vi.fn(),
          openFinal: vi.fn(),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '{broken json', eof: true })),
          t,
        } as ComponentProps<typeof CompanyGuideHub>))
      })
      await act(async () => { await Promise.resolve() })
      expect(host.querySelector('[data-guide-deliverables-bad-shape]')).not.toBeNull()
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })
})

// B1-d 回归组：待办 CTA 子视图 + 待拍板计数口径。
// 负例留证 2026-12-27：guide pending CTA 只 openEntry('company-ops') 不先 selectAttention → 停在 presence 子视图，BUG-1251 用例红；先 select 后绿。BUG-1251
// 负例留证 2026-12-27：待拍板计数用 pendingItems.length 把 completion 也算进去，BUG-1256 用例红；pendingDecisionCount 过滤后绿。BUG-1256
describe('B1-d · guide pending CTA 与待拍板计数（BUG-1251 / BUG-1256）', () => {
  const guideProps = (
    items: readonly { readonly kind: 'approval' | 'question' | 'escalation' | 'completion' }[],
    extra: Record<string, unknown> = {},
  ): ComponentProps<typeof CompanyGuideHub> => ({
    sessionId: 's-ceo-1',
    useSessions: (sel: (s: { readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> }> }) => unknown) =>
      sel({ projectionsBySession: { 's-ceo-1': { values: { agentPreset: 'ceo' } } } }),
    useTabInfo: () => ({ tab: { id: 'guide-tab', contentId: 'guide', actions: { openTab: vi.fn() } } }),
    useGuideEntries: (sel: (it: readonly SidebarRightGuideBox[]) => unknown) => sel([]),
    useAttentionItems: (sel: (it: typeof items) => unknown) => sel(items),
    useIdentity: (sel: (id: {
      readonly company: string
      readonly productName: string
      readonly productType: string
      readonly timeZone: string
    }) => unknown) =>
      sel({ company: 'Dream Team', productName: '', productType: '', timeZone: 'Asia/Shanghai' }),
    openSplit: vi.fn(),
    t,
    ...extra,
  } as ComponentProps<typeof CompanyGuideHub>)

  it('BUG-1251：点待办 CTA 时先 select attention 子视图，再 openTab(company-ops)', async () => {
    const calls: string[] = []
    const selectAttention = vi.fn(() => { calls.push('selectAttention') })
    const openTab = vi.fn(() => { calls.push('openTab') })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyGuideHub, guideProps([{ kind: 'approval' }], {
          selectAttention,
          useTabInfo: () => ({ tab: { id: 'guide-tab', contentId: 'guide', actions: { openTab } } }),
        })))
      })
      const cta = host.querySelector('[data-guide-pending] button') as HTMLButtonElement | null
      expect(cta).not.toBeNull()
      await act(async () => { cta!.click() })
      expect(selectAttention).toHaveBeenCalledTimes(1)
      expect(openTab).toHaveBeenCalledWith('company-ops', { replaceTab: true })
      expect(calls).toEqual(['selectAttention', 'openTab'])
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1256：只有 1 条 completion 时不显示「1 项待你拍板」；1 条 question 才显示', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyGuideHub, guideProps([{ kind: 'completion' }])))
      })
      expect(host.querySelector('[data-guide-pending]')).toBeNull()
      await act(async () => {
        root.render(createElement(CompanyGuideHub, guideProps([{ kind: 'question' }])))
      })
      expect(host.querySelector('[data-guide-pending]')).not.toBeNull()
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('W1B loading state: shows deliverables loading while in flight, hides empty on resolve, and surfaces read error', async () => {
    let resolveCatalog!: (v: { ok: true; text: string; eof: true }) => void
    const deferredCatalog = new Promise<{ ok: true; text: string; eof: true }>((resolve) => { resolveCatalog = resolve })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyGuideHub, guideProps([], { readCatalog: vi.fn(() => deferredCatalog) })))
        await Promise.resolve()
      })
      expect(host.querySelector('[data-guide-deliverables-loading]')).not.toBeNull()

      await act(async () => {
        resolveCatalog({ ok: true, text: '', eof: true })
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(host.querySelector('[data-guide-deliverables-loading]')).toBeNull()
      expect(host.querySelector('[data-guide-deliverables]')).toBeNull()

      await act(async () => {
        root.render(createElement(CompanyGuideHub, guideProps([], {
          readCatalog: vi.fn(async () => ({ ok: false as const, reason: 'catalog offline' })),
        })))
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(host.querySelector('[data-guide-deliverables-error]')).not.toBeNull()
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })
})

describe('CompanyGuideHub edge branches', () => {
  const iconStub = () => createElement('span', { 'data-stub-icon': '' })

  const baseProps = (
    over: Omit<
      Partial<ComponentProps<typeof CompanyGuideHub>>,
      'sessionId' | 'useSessions' | 'useTabInfo' | 'useGuideEntries' | 'useAttentionItems' | 'useIdentity'
    > & {
      readonly sessionId?: string | undefined
      readonly useSessions?: (sel: (s: {
        readonly byId?: Record<string, {
          readonly id: string
          readonly origin?: string
          readonly parentId?: string
          readonly projectionValues?: Record<string, unknown>
        }>
        readonly projectionsBySession?: Record<string, { readonly values?: Record<string, unknown> }>
      }) => unknown) => unknown
      readonly useTabInfo?: () => {
        readonly tab: {
          readonly id: string
          readonly contentId: string
          readonly actions: {
            readonly openTab: (kind: string, opts?: { readonly replaceTab?: boolean }) => void
            readonly openResource?: (addr: string, opts?: { readonly replaceTab?: boolean }) => void
            readonly close?: () => void
          }
        }
      }
      readonly useGuideEntries?: (sel: (items: readonly SidebarRightGuideBox[]) => unknown) => unknown
      readonly useAttentionItems?: (sel: (items: readonly { readonly kind: 'approval' | 'question' | 'escalation' | 'completion' }[]) => unknown) => unknown
      readonly useIdentity?: (sel: (id: {
        readonly company: string
        readonly productName: string
        readonly productType: string
        readonly timeZone: string
        readonly sample?: boolean
      }) => unknown) => unknown
    } = {},
  ): ComponentProps<typeof CompanyGuideHub> => ({
    sessionId: 's-edge-guide',
    useSessions: ((sel: (s: { readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> }> }) => unknown) =>
      sel({ projectionsBySession: { 's-edge-guide': { values: { agentPreset: 'ceo' } } } })),
    useTabInfo: () => ({ tab: { id: 'guide-tab', contentId: 'guide', actions: { openTab: vi.fn() } } }),
    useGuideEntries: sel => sel([]),
    useAttentionItems: sel => sel([]),
    useIdentity: sel => sel({ company: 'Dream Team', productName: '', productType: '', timeZone: 'Asia/Shanghai' }),
    openSplit: vi.fn(),
    t,
    ...over,
  } as ComponentProps<typeof CompanyGuideHub>)

  it('sorts deliverables cleanly when kickoff is absent', () => {
    const catalog = JSON.stringify({
      schema: 1,
      entries: [
        { slug: 'no-kickoff-a', path: 'finals/a.md', summary: '' },
        { slug: 'no-kickoff-b', path: 'finals/b.md', summary: 'b' },
      ],
    })
    const res = selectRecentDeliverablesWithMeta(catalog)
    expect(res.items).toHaveLength(2)
    expect(res.badShape).toBe(false)
  })

  it('treats read-denied and unavailable catalog reads as empty rather than error', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      for (const reason of ['read-denied: missing', 'unavailable']) {
        await act(async () => {
          root.render(createElement(CompanyGuideHub, baseProps({
            readCatalog: vi.fn(async () => ({ ok: false as const, reason })),
          })))
        })
        await act(async () => { await Promise.resolve(); await Promise.resolve() })
        expect(host.querySelector('[data-guide-deliverables-error]')).toBeNull()
        expect(host.querySelector('[data-guide-deliverables]')).toBeNull()
      }
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('switches live to neutral mode on workshop registration and opens upstream tool entry with icon', async () => {
    const openTab = vi.fn()
    const close = vi.fn()
    const upstream: SidebarRightGuideBox = {
      id: 'upstream-search',
      providerId: '@deepseek-ai/search',
      kind: 'search',
      order: 5,
      title: () => 'Search',
      icon: iconStub,
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const unregisterRef: { fn: (() => void) | null } = { fn: null }
    try {
      await act(async () => {
        root.render(createElement(CompanyGuideHub, baseProps({
          sessionId: 's-live-workshop',
          useSessions: sel => sel({ projectionsBySession: { 's-live-workshop': { values: { agentPreset: 'ceo' } } } }),
          useGuideEntries: sel => sel([upstream]),
          useTabInfo: () => ({ tab: { id: 'guide-tab', contentId: 'guide', actions: { openTab, close } } }),
        })))
      })
      expect(host.querySelector('[data-company-guide]')).not.toBeNull()
      // Footer renders non-files upstream tool with icon
      expect(host.querySelector('[data-guide-raw-files] [data-stub-icon]')).not.toBeNull()
      expect(host.querySelector('[data-guide-raw-files]')?.textContent).toContain('Search')

      await act(async () => {
        unregisterRef.fn = registerEmbeddedWorkshopSession('s-live-workshop' as Parameters<typeof registerEmbeddedWorkshopSession>[0])
      })
      expect(host.querySelector('[data-company-guide-neutral]')).not.toBeNull()
      expect(host.querySelector('[data-company-guide-neutral] [data-stub-icon]')).not.toBeNull()
      const btn = host.querySelector('[data-company-guide-neutral] button') as HTMLButtonElement | null
      expect(btn).not.toBeNull()
      await act(async () => { btn!.click() })
      expect(openTab).toHaveBeenCalledWith('search', { replaceTab: true })
      expect(close).toHaveBeenCalledTimes(1)
    } finally {
      unregisterRef.fn?.()
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('handles undefined sessionId, subagent inheriting root preset from byId, plural pending, day0 openHq, and openFinal/openEntry fallbacks', async () => {
    const openTab = vi.fn()
    const openFinal = vi.fn()
    const openHq = vi.fn()
    const catalogText = JSON.stringify({
      schema: 1,
      entries: [{ slug: 'alpha', path: 'finals/alpha.md', summary: '', presented: true, kickoff: '2026-12-01' }],
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      // Undefined sessionId hits optionalGuide* and rootId undefined branches
      await act(async () => {
        root.render(createElement(CompanyGuideHub, baseProps({
          sessionId: undefined,
          useSessions: sel => sel({}),
        })))
      })
      expect(host.querySelector('[data-company-guide]')).not.toBeNull()

      // Subagent inherits root preset='standard' from byId without projectionsBySession
      await act(async () => {
        root.render(createElement(CompanyGuideHub, baseProps({
          sessionId: 'child-std',
          useSessions: sel => sel({
            byId: {
              'root-std': { id: 'root-std', projectionValues: { agentPreset: 'standard' } },
              'child-std': { id: 'child-std', origin: 'subagent', parentId: 'root-std' },
            },
          }),
          useGuideEntries: sel => sel([]),
        })))
      })
      expect(host.innerHTML).toBe('')

      // Plural pending count, sample company openHq, and deliverable click openFinal fallback
      await act(async () => {
        root.render(createElement(CompanyGuideHub, baseProps({
          sessionId: 's-full',
          useSessions: sel => sel({ projectionsBySession: { 's-full': { values: { agentPreset: 'ceo' } } } }),
          useAttentionItems: sel => sel([{ kind: 'approval' }, { kind: 'question' }]),
          useIdentity: sel => sel({ company: 'Sample', productName: '', productType: '', timeZone: 'UTC', sample: true }),
          openHq,
          openFinal,
          useTabInfo: () => ({ tab: { id: 'guide-tab', contentId: 'guide', actions: { openTab } } }),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: catalogText, eof: true })),
        })))
      })
      await act(async () => { await Promise.resolve(); await Promise.resolve() })
      expect(host.querySelector('[data-guide-pending]')?.textContent).toContain(zh['guide.pendingTitle'])
      const day0Btn = host.querySelector('[data-guide-day0] button') as HTMLButtonElement | null
      expect(day0Btn).not.toBeNull()
      await act(async () => { day0Btn!.click() })
      expect(openHq).toHaveBeenCalledWith('strategy')

      const row = host.querySelector('[data-guide-deliverables] button') as HTMLButtonElement | null
      expect(row).not.toBeNull()
      await act(async () => { row!.click() })
      expect(openFinal).toHaveBeenCalledWith('s-full', 'finals/alpha.md')

      // Without openResource or openFinal → falls back to openEntry('company-archive')
      await act(async () => {
        root.render(createElement(CompanyGuideHub, baseProps({
          sessionId: 's-full',
          useSessions: sel => sel({ projectionsBySession: { 's-full': { values: { agentPreset: 'ceo' } } } }),
          useTabInfo: () => ({ tab: { id: 'guide-tab', contentId: 'guide', actions: { openTab } } }),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: catalogText, eof: true })),
        })))
      })
      await act(async () => { await Promise.resolve(); await Promise.resolve() })
      const row2 = host.querySelector('[data-guide-deliverables] button') as HTMLButtonElement | null
      expect(row2).not.toBeNull()
      await act(async () => { row2!.click() })
      expect(openTab).toHaveBeenCalledWith('company-archive', { replaceTab: true })
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('Wave 3 UX-10/UX-13: openSplit closes guide tab and footer renders raw-files hint + quick docs', async () => {
    const openTab = vi.fn()
    const close = vi.fn()
    const openSplit = vi.fn()
    const openResource = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyGuideHub, baseProps({
          sessionId: 's-guide-w3',
          useSessions: sel => sel({ projectionsBySession: { 's-guide-w3': { values: { agentPreset: 'ceo' } } } }),
          useTabInfo: () => ({ tab: { id: 'guide-w3', contentId: 'guide', actions: { openTab, close, openResource } } }),
          useGuideEntries: sel => sel([{ providerId: 'upstream/files', id: 'files', kind: 'files', order: 1, title: () => 'Files' }]),
          openSplit,
          readCatalog: async () => ({ ok: true as const, text: '{"schema":1,"entries":[]}', eof: true }),
        })))
        await Promise.resolve()
      })
      const opsSplitBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['layout.splitOps'])!
      await act(async () => { opsSplitBtn.click() })
      expect(openSplit).toHaveBeenCalledWith('ops')
      expect(close).toHaveBeenCalledTimes(1)

      expect(host.querySelector('[data-guide-raw-files-hint]')?.textContent).toBe(zh['guide.rawFilesHint'])
      const docBtn = host.querySelector('[data-guide-quick-doc=".dsh-company/kb/company.md"]') as HTMLButtonElement
      expect(docBtn).not.toBeNull()
      await act(async () => { docBtn.click() })
      expect(openResource).toHaveBeenCalledWith(expect.stringContaining('.dsh-company/kb/company.md'), { replaceTab: true })
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('quick docs fall back to openFinal when the tab has no openResource action', async () => {
    const openFinal = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyGuideHub, baseProps({
          sessionId: 's-guide-open-final',
          useGuideEntries: sel => sel(SAMPLE_ENTRIES),
          openFinal,
        })))
        await Promise.resolve()
      })
      const docBtn = host.querySelector('[data-guide-quick-doc=".dsh-company/kb/company.md"]') as HTMLButtonElement | null
      expect(docBtn).not.toBeNull()
      await act(async () => { docBtn!.click() })
      expect(openFinal).toHaveBeenCalledWith('s-guide-open-final', '.dsh-company/kb/company.md')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })
})
