// @vitest-environment happy-dom
// 负例留证 2026-11-27：DeliverablesView 直接使用未回正的 filter state ⇒ 台账外/未 present 归零隐藏按钮后画面卡死在空态（BUG-395）；还原后绿。BUG-395
// 负例留证 2026-11-27：DeliverablesView 未订阅 deliverablesFocusStore ⇒ 从 final.md 点核对草稿跳转成品面板时无对应动议高亮且隐藏筛选不复位（BUG-398）；还原后绿。BUG-398
// 负例留证 2026-11-27：formatGeneratedAt 无视中文语言硬编码 'UTC' ⇒ 中文界面头部仍印 'UTC'（BUG-397）；按 locale 格式化后绿。BUG-397
// 负例留证 2026-12-04：DeliverablesView 英文单数成品数仍用 deliverables.totalSuffix ⇒ 显示 "Total 1 deliverables"，BUG-447 用例红；
// 切 deliverables.totalSuffixOne 后绿。BUG-447
/**
 * 成品页签与目录解析的完整 keyless 判据（错误态、筛选、焦目标、契约与 zh/en 实时切语）。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  catalogProblemOf,
  catalogResultLabel,
  catalogTypeLabel,
  DeliverablesTab,
  DeliverablesView,
  formatGeneratedAt,
  resultTone,
} from '../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import { filterCatalog, parseCatalog, type DeliverablesCatalog } from '../../../packages/company-pack/src/client/contract/deliverables-index.ts'
import { createDeliverablesFocusStore, extractDeliverableRelativePath, extractDeliverableTarget } from '../../../packages/company-pack/src/client/contract/deliverables-focus-store.ts'
import { en, zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { sessionFileAddress } from '../../../packages/company-pack/src/lib/deliverables/deliverables-address.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import { buildDeliverablesCatalog } from '../../../tools/lib/company/deliverables-catalog.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'
import { translateWithLocaleRuntime as translateWith } from '../../support/company-slot-runtime.ts'
import tabsCss from '../../../packages/company-pack/src/client/tabs/tabs.module.css'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  const template: string = zh[key]
  return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
}) as CompanyT

function props(over: Partial<Parameters<typeof DeliverablesTab>[0]> = {}): Parameters<typeof DeliverablesTab>[0] {
  type TabProps = Parameters<typeof DeliverablesTab>[0]
  type TabInfoResult = ReturnType<TabProps['useTabInfo']>
  const controller = new AbortController()
  const tabInfo: TabInfoResult = {
    sidebar: { expanded: true, fullscreen: false },
    panel: { id: 'pane-1' as TabInfoResult['panel']['id'], isFloating: false },
    tab: {
      id: 'tab-1' as TabInfoResult['tab']['id'],
      kind: 'dsh-company-pack/deliverables',
      title: 'Deliverables',
      contentId: 'dsh-company-pack/deliverables',
      visible: true,
      navigation: { address: 'dsh-company-pack/deliverables', params: undefined, revision: 1 },
      signal: controller.signal,
      actions: {
        bindCommands: () => () => {},
        openResource: () => {},
        openTab: () => {},
        close: () => {},
      },
    },
  }
  return {
    sessionId: asSessionId('session-test'),
    readCatalog: async () => ({ ok: true as const, eof: true, text: '{}' }),
    useTabInfo: () => tabInfo,
    floatTab: () => {},
    unfloatTab: () => {},
    openFinal: () => {},
    t,
    ...over,
  }
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0) }) })
  return host
}

describe('DeliverablesTab：截断 ≠ 形状不符', () => {
  it('读到但文件更长 ⇒ 说「超出读取上限」，不说「形状不符」', async () => {
    const host = await mount(createElement(DeliverablesTab, props({
      readCatalog: async () => ({ ok: true as const, eof: false, text: '{"schema":1,"entries":[' }),
    })))
    expect(host.textContent).toContain('超出读取上限')
    expect(host.textContent).not.toContain('形状不符')
  })

  it('读完但内容坏 ⇒ 报「格式异常」', async () => {
    const host = await mount(createElement(DeliverablesTab, props({
      readCatalog: async () => ({ ok: true as const, eof: true, text: 'not json' }),
    })))
    expect(host.textContent).toContain('格式异常')
  })

  it('读不到 ⇒ 「不可读」', async () => {
    const host = await mount(createElement(DeliverablesTab, props({
      readCatalog: async () => ({ ok: false as const, reason: 'EACCES' }),
    })))
    expect(host.textContent).toContain('不可读')
  })

  it('P1.7：compact 态取消顶栏空白行并将刷新按钮内联至摘要/空态/错误行', async () => {
    const readCatalog = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, eof: true, text: '{"schema":1,"generatedAt":"2026-11-28T01:00:00Z","entries":[]}' })
      .mockResolvedValueOnce({ ok: false as const, reason: 'EACCES' })
    const host = await mount(createElement(DeliverablesTab, props({ compact: true, readCatalog })))
    expect(host.querySelector('h1, h2, h3, header')).toBeNull()
    const refreshBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['deliverables.reread'])
    expect(refreshBtn).toBeDefined()
    await act(async () => {
      refreshBtn!.click()
      await new Promise((resolve) => { setTimeout(resolve, 0) })
    })
    expect(host.querySelector('h1, h2, h3, header')).toBeNull()
    expect(host.textContent).toContain('不可读')
    expect([...host.querySelectorAll('button')].some(b => b.textContent?.trim() === zh['deliverables.reread'])).toBe(true)
  })

  it('BUG-395：选中「台账外/未 present」筛选且计数归零后自动退回「全部」，不卡死空态', async () => {
    const makeCatalog = (unledgered: boolean) => ({
      schema: 1 as const,
      generatedAt: '2026-11-27T01:00:00Z',
      skipped: 0,
      entries: [{
        slug: 'item-1',
        kickoff: '2026-11-27',
        type: 'production',
        result: 'completed',
        summary: 'done summary',
        root: RUN_BUNDLE_PATHS.deliverables,
        dir: '2026-11-27-item-1',
        path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-27-item-1/final.md`,
        ledgered: !unledgered,
        presented: true,
        metaProblem: null,
      }],
    })
    const host = await mount(createElement(DeliverablesView, {
      catalog: makeCatalog(true),
      sessionId: asSessionId('session-1'),
      openFinal: () => {},
      t,
    }))
    const unledgeredBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes(zh['deliverables.filter.unledgered']))!
    await act(async () => { unledgeredBtn.click() })
    expect(unledgeredBtn.getAttribute('aria-pressed')).toBe('true')

    await act(async () => {
      mounted?.render(createElement(DeliverablesView, {
        catalog: makeCatalog(false),
        sessionId: asSessionId('session-1'),
        openFinal: () => {},
        t,
      }))
    })
    expect([...host.querySelectorAll('button')].find(b => b.textContent?.includes(zh['deliverables.filter.unledgered']))).toBeUndefined()
    expect(host.textContent).toContain('item-1')
    expect(host.textContent).not.toContain(zh['deliverables.emptyFilter'])
  })

  it('BUG-398：deliverablesFocusStore 发布路径后重置筛选并高亮匹配成品行', async () => {
    const deliverablesFocusStore = createDeliverablesFocusStore()
    deliverablesFocusStore.publish('/ws/.dsh-company/deliverables/2026-11-27-item-1/final.md')
    const catalog = {
      schema: 1 as const,
      generatedAt: '2026-11-27T00:00:00Z',
      skipped: 0,
      entries: [{
        slug: 'item-1',
        kickoff: '2026-11-27',
        type: 'production',
        result: 'completed',
        summary: 'done summary',
        root: RUN_BUNDLE_PATHS.deliverables,
        dir: '2026-11-27-item-1',
        path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-27-item-1/final.md`,
        ledgered: true,
        presented: true,
        metaProblem: null,
      }],
    }
    const openFinal = vi.fn()
    const host = await mount(createElement(DeliverablesView, {
      catalog,
      sessionId: asSessionId('session-1'),
      openFinal,
      focusStore: deliverablesFocusStore,
      t,
    }))
    const row = host.querySelector('[data-highlighted="true"]')
    expect(row).not.toBeNull()
    expect(row?.textContent).toContain('item-1')
    expect(deliverablesFocusStore.get()).toBeNull()

    const openBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['deliverables.open']) as HTMLButtonElement
    await act(async () => { openBtn.click() })
    expect(openFinal).toHaveBeenCalledWith('session-1', `${RUN_BUNDLE_PATHS.deliverables}/2026-11-27-item-1/final.md`)

    // W2: openMotion slug click + instant search filtering
    const openMotion = vi.fn()
    await act(async () => {
      mounted?.render(createElement(DeliverablesView, {
        catalog,
        sessionId: asSessionId('session-1'),
        openFinal,
        openMotion,
        t,
      }))
    })
    const slugBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('item-1'))
    expect(slugBtn).toBeDefined()
    await act(async () => { slugBtn!.click() })
    expect(openMotion).toHaveBeenCalledWith('session-1', 'item-1')
    const searchInput = host.querySelector('[data-deliverables-search]') as HTMLInputElement | null
    expect(searchInput).not.toBeNull()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(searchInput!, 'no-such-match')
      searchInput!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).toContain(zh['deliverables.emptySearch'].replace('{query}', 'no-such-match'))
    expect(host.textContent).toContain(zh['deliverables.clearSearch'])

    expect(extractDeliverableTarget(undefined)).toBeNull()
    expect(extractDeliverableTarget('   ')).toBeNull()
    expect(extractDeliverableTarget('custom-slug')).toBe('custom-slug')
    const focusStore = createDeliverablesFocusStore()
    expect(focusStore.publish('')).toBeNull()
    const published = focusStore.publish('custom-slug')!
    focusStore.consume(published.id + 99)
    expect(focusStore.get()?.id).toBe(published.id)
    focusStore.consume(published.id)
    expect(focusStore.get()).toBeNull()

    // formatGeneratedAt defaultT fallback (L121), emptyFilter/emptyAll (L215), unpresented drop-to-zero (L164), slug highlight (L223)
    expect(formatGeneratedAt('2026-11-27T01:00:00Z')).toContain('01:00')
    expect(extractDeliverableRelativePath(undefined)).toBeNull()
    expect(extractDeliverableRelativePath('   ')).toBeNull()
    expect(extractDeliverableRelativePath('C:\\ws\\.dsh-company\\deliverables\\2026-11-27-demo\\final.md')).toBe('.dsh-company/deliverables/2026-11-27-demo/final.md')
    expect(extractDeliverableRelativePath('./deliverables/demo/final.md')).toBe('deliverables/demo/final.md')
    expect(extractDeliverableRelativePath('/tmp/outside.md')).toBeNull()
    expect(extractDeliverableRelativePath('/ws/.dsh-company/deliverables-archive/2026-11-27-old/final.md')).toBe('.dsh-company/deliverables-archive/2026-11-27-old/final.md')
    expect(extractDeliverableTarget('/ws/.dsh-company/deliverables-archive/2026-11-27-old/final.md')).toBe('2026-11-27-old')
    act(() => { mounted?.unmount(); mounted = null })

    const makeUnpresented = (presented: boolean) => ({
      schema: 1 as const,
      generatedAt: '2026-11-27T01:00:00Z',
      skipped: 0,
      entries: [{
        slug: 'slug-match',
        kickoff: '2026-11-27',
        type: 'production',
        result: 'completed',
        summary: 'done',
        root: RUN_BUNDLE_PATHS.deliverables,
        dir: '2026-11-27-other',
        path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-27-other/final.md`,
        ledgered: true,
        presented,
        metaProblem: null,
      }],
    })
    deliverablesFocusStore.publish('slug-match')
    const h2 = await mount(createElement(DeliverablesView, {
      catalog: makeUnpresented(false),
      sessionId: asSessionId('session-1'),
      openFinal,
      focusStore: deliverablesFocusStore,
      t,
    }))
    expect(h2.querySelector('[data-highlighted="true"]')).not.toBeNull()
    const unpresentedBtn = [...h2.querySelectorAll('button')].find(b => b.textContent?.includes(zh['deliverables.filter.unpresented']))!
    await act(async () => { unpresentedBtn.click() })
    await act(async () => {
      mounted?.render(createElement(DeliverablesView, {
        catalog: makeUnpresented(true),
        sessionId: asSessionId('session-1'),
        openFinal,
        t,
      }))
    })
    expect(h2.textContent).toContain('slug-match')
    const archiveBtn = [...h2.querySelectorAll('button')].find(b => b.textContent?.includes(zh['deliverables.filter.archive']))!
    await act(async () => { archiveBtn.click() })
    expect(h2.textContent).toContain(zh['deliverables.emptyFilter'])
    const allBtn = [...h2.querySelectorAll('button')].find(b => b.textContent?.includes(zh['deliverables.filter.all']))!
    await act(async () => { allBtn.click() })
    await act(async () => {
      mounted?.render(createElement(DeliverablesView, {
        catalog: { schema: 1, generatedAt: '', skipped: 0, entries: [] },
        sessionId: asSessionId('session-1'),
        openFinal,
        t,
      }))
    })
    expect(h2.textContent).toContain(zh['deliverables.emptyAll'])
  })

  it('B4：点击 REQ-###/MR-### 语义芯片发布焦目标后自动填入搜索并高亮关联成品行', async () => {
    const deliverablesFocusStore = createDeliverablesFocusStore()
    deliverablesFocusStore.publish('REQ-042')
    const catalog = {
      schema: 1 as const,
      generatedAt: '2026-11-28T01:00:00Z',
      skipped: 0,
      entries: [
        {
          slug: 'flagship-ux',
          kickoff: '2026-11-28',
          type: 'production',
          result: 'completed',
          summary: '实现 REQ-042 高管档案与动议卷宗联调',
          root: RUN_BUNDLE_PATHS.deliverables,
          dir: '2026-11-28-flagship-ux',
          path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-flagship-ux/final.md`,
          ledgered: true,
          presented: true,
          metaProblem: null,
        },
        {
          slug: 'other-motion',
          kickoff: '2026-11-28',
          type: 'decision',
          result: 'accepted',
          summary: '无关动议',
          root: RUN_BUNDLE_PATHS.deliverables,
          dir: '2026-11-28-other-motion',
          path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-other-motion/final.md`,
          ledgered: true,
          presented: true,
          metaProblem: null,
        },
      ],
    }
    const host = await mount(createElement(DeliverablesView, {
      catalog,
      sessionId: asSessionId('session-1'),
      openFinal: () => {},
      focusStore: deliverablesFocusStore,
      t,
    }))
    const searchInput = host.querySelector('[data-deliverables-search]') as HTMLInputElement | null
    expect(searchInput?.value).toBe('REQ-042')
    const highlighted = host.querySelectorAll('[data-highlighted="true"]')
    expect(highlighted).toHaveLength(1)
    expect(highlighted[0]?.textContent).toContain('flagship-ux')
    expect(host.textContent).not.toContain('other-motion')

    // Unknown result/type fallbacks stay truthful without guessing
    expect(resultTone('unknown-value')).toBe('outline')
    expect(resultTone('obsolete')).toBe('danger')
    expect(resultTone('deferred')).toBe('warning')
    expect(catalogTypeLabel('custom-kind', t)).toBe('custom-kind')
    expect(catalogResultLabel('custom-status', t)).toBe('custom-status')
  })

  // 负例留证 2026-11-28：DeliverablesTab 传 variant="compact" 且 slug button 保留 title ⇒ 右栏溢裁且悬停叠原生 tooltip（BUG-412）；切 inline 去 title 后绿。BUG-412
  it('BUG-412：DeliverablesTab 悬停预览锚点去掉冲突原生 title 且可打开动议', async () => {
    const openMotion = vi.fn()
    const host = await mount(createElement(DeliverablesView, {
      catalog: {
        schema: 1,
        generatedAt: '2026-11-28T01:00:00Z',
        skipped: 0,
        entries: [{
          slug: 'hover-motion',
          kickoff: '2026-11-28',
          type: 'decision',
          result: 'accepted',
          summary: '长摘要用于测试悬停预览',
          root: RUN_BUNDLE_PATHS.deliverables,
          dir: '2026-11-28-hover-motion',
          path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-hover-motion/final.md`,
          ledgered: true,
          presented: true,
          metaProblem: null,
        }],
      },
      sessionId: asSessionId('session-1'),
      openFinal: () => {},
      openMotion,
      t,
    }))
    const slugBtn = [...host.querySelectorAll('button')].find(b => b.getAttribute('aria-label')?.includes('hover-motion'))
    expect(slugBtn).toBeDefined()
    expect(slugBtn?.getAttribute('title')).toBeNull()
    expect(slugBtn?.getAttribute('aria-label')).toContain('hover-motion')
    await act(async () => { slugBtn!.click() })
    expect(openMotion).toHaveBeenCalledWith('session-1', 'hover-motion')
  })

  // 负例留证 2026-11-28：DeliverablesView 仅 REQ 目标改搜索、非 REQ 焦目标被旧搜索词藏匿、缺 scrollIntoView 且切会话残留搜索（BUG-418）；全部修齐即绿。BUG-418
  it('BUG-418：非 REQ 焦目标清空旧 searchQuery 并滚动高亮，切 sessionId 清空搜索与高亮', async () => {
    const catalog = {
      schema: 1 as const,
      generatedAt: '2026-11-28T01:00:00Z',
      skipped: 0,
      entries: [
        {
          slug: 'alpha-doc',
          kickoff: '2026-11-28',
          type: 'decision',
          result: 'accepted',
          summary: 'REQ-010 结论',
          root: RUN_BUNDLE_PATHS.deliverables,
          dir: '2026-11-28-alpha-doc',
          path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-alpha-doc/final.md`,
          ledgered: true,
          presented: true,
          metaProblem: null,
        },
        {
          slug: 'beta-doc',
          kickoff: '2026-11-28',
          type: 'production',
          result: 'completed',
          summary: '第二份交付',
          root: RUN_BUNDLE_PATHS.deliverables,
          dir: '2026-11-28-beta-doc',
          path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-beta-doc/final.md`,
          ledgered: true,
          presented: true,
          metaProblem: null,
        },
      ],
    }

    const deliverablesFocusStore = createDeliverablesFocusStore()
    deliverablesFocusStore.publish('REQ-010')
    const host = await mount(createElement(DeliverablesView, {
      catalog,
      sessionId: asSessionId('session-1'),
      openFinal: () => {},
      focusStore: deliverablesFocusStore,
      t,
    }))
    const search = host.querySelector('[data-deliverables-search]') as HTMLInputElement
    expect(search.value).toBe('REQ-010')
    expect(host.textContent).not.toContain('beta-doc')

    const scrollSpy = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollSpy })
    try {
      await act(async () => {
        deliverablesFocusStore.publish('beta-doc')
        await Promise.resolve()
      })
      expect(search.value).toBe('')
      expect(host.textContent).toContain('beta-doc')
      expect(host.querySelector('[data-highlighted="true"]')?.textContent).toContain('beta-doc')
      expect(scrollSpy).toHaveBeenCalled()

      await act(async () => {
        mounted?.render(createElement(DeliverablesView, {
          catalog,
          sessionId: asSessionId('session-2'),
          openFinal: () => {},
          focusStore: deliverablesFocusStore,
          t,
        }))
      })
      expect(host.querySelector('[data-highlighted="true"]')).toBeNull()

      // 空筛选结果时点 clearSearch 清空搜索词
      await act(async () => {
        deliverablesFocusStore.publish('REQ-999')
        await Promise.resolve()
      })
      const clearPopulated = [...host.querySelectorAll('button')].find(b => b.textContent === zh['deliverables.clearSearch'])
      expect(clearPopulated).not.toBeUndefined()
      await act(async () => { clearPopulated!.click() })
      expect((host.querySelector('[data-deliverables-search]') as HTMLInputElement).value).toBe('')

      // total===0 且有搜索词时点 clearSearch
      await act(async () => {
        mounted?.render(createElement(DeliverablesView, {
          catalog: { schema: 1, generatedAt: '2026-11-28T01:00:00Z', skipped: 0, entries: [] },
          sessionId: asSessionId('session-3'),
          openFinal: () => {},
          focusStore: deliverablesFocusStore,
          t,
        }))
        await Promise.resolve()
      })
      await act(async () => {
        deliverablesFocusStore.publish('REQ-998')
        await Promise.resolve()
      })
      const clearEmpty = [...host.querySelectorAll('button')].find(b => b.textContent === zh['deliverables.clearSearch'])
      expect(clearEmpty).not.toBeUndefined()
      await act(async () => { clearEmpty!.click() })
      expect(host.querySelector('[data-deliverables-search]')).toBeNull()
    } finally {
      delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })
})

const SAMPLE_CATALOG = parseCatalog(JSON.stringify({
  schema: 1,
  generatedAt: '2026-10-19T15:14:50.242Z',
  counts: { total: 3, active: 2, archive: 1, unledgered: 2, presented: 1, notPresented: 1, presentUnknown: 1 },
  entries: [
    {
      slug: 'ledgered-one', kickoff: '2026-10-19', type: 'diagnostic', result: 'completed',
      summary: '一句结论一：这是看板上的成品摘要。', root: RUN_BUNDLE_PATHS.deliverables,
      dir: '2026-10-19-ledgered-one', path: `${RUN_BUNDLE_PATHS.deliverables}/2026-10-19-ledgered-one/final.md`, ledgered: true, presented: true,
    },
    {
      slug: 'archive-two', kickoff: '2026-10-12', type: 'production', result: 'accepted',
      summary: '一句结论二：归档件。', root: RUN_BUNDLE_PATHS.archive,
      dir: '2026-10-12-archive-two', path: `${RUN_BUNDLE_PATHS.archive}/2026-10-12-archive-two/final.md`, ledgered: false, presented: false,
    },
    {
      slug: 'active-three', kickoff: '2026-10-19', type: 'qa', result: 'undecidable',
      summary: '一句结论三：台账外。', root: RUN_BUNDLE_PATHS.deliverables,
      dir: '2026-10-19-active-three', path: `${RUN_BUNDLE_PATHS.deliverables}/2026-10-19-active-three/final.md`, ledgered: false, presented: null,
      metaProblem: '结果不在词表：「完成」',
    },
  ],
})) as DeliverablesCatalog

describe('Deliverables 目录解析、筛选、地址与契约（含 BUG-298 / BUG-310）', () => {
  const tZh = translateWith(zh)
  const tEn = translateWith(en)

  it('parseCatalog / filterCatalog / formatGeneratedAt / sessionFileAddress / generator→parser 契约', () => {
    expect(parseCatalog('{')).toBeNull()
    expect(parseCatalog(JSON.stringify({ schema: 2, entries: [] }))).toBeNull()
    expect(parseCatalog(JSON.stringify({ schema: 1 }))).toBeNull()
    expect(SAMPLE_CATALOG.entries).toHaveLength(3)
    const parsedPartial = parseCatalog(JSON.stringify({
      schema: 1, generatedAt: 'x', entries: [{ slug: 's', path: `${RUN_BUNDLE_PATHS.deliverables}/s/final.md` }, { slug: '', path: 'x' }],
    }))
    expect(parsedPartial?.entries).toHaveLength(1)
    expect(parsedPartial?.entries[0]?.ledgered).toBe(true)
    expect(parsedPartial?.entries[0]?.presented).toBeNull()

    expect(filterCatalog(SAMPLE_CATALOG.entries, 'active').map(entry => entry.slug)).toEqual(['ledgered-one', 'active-three'])
    expect(filterCatalog(SAMPLE_CATALOG.entries, 'archive').map(entry => entry.slug)).toEqual(['archive-two'])
    expect(filterCatalog(SAMPLE_CATALOG.entries, 'unledgered').map(entry => entry.slug)).toEqual(['archive-two', 'active-three'])
    expect(filterCatalog(SAMPLE_CATALOG.entries, 'unpresented').map(entry => entry.slug)).toEqual(['archive-two'])
    expect(filterCatalog(SAMPLE_CATALOG.entries, 'all')).toHaveLength(3)

    expect(formatGeneratedAt('2026-10-19T15:14:50.242Z', tZh)).toBe('2026-10-19 15:14')
    expect(formatGeneratedAt('2026-10-19T15:14:50.242Z', tEn)).toBe('2026-10-19 15:14')
    expect(formatGeneratedAt('not-a-date', tZh)).toBe('not-a-date')

    expect(sessionFileAddress('session-1', 'deliverables/2026-10-19-a/final.md'))
      .toBe('dsh-resource://file/session/session-1/deliverables/2026-10-19-a/final.md')
    expect(sessionFileAddress('session-1', 'deliverables/a b/final #1.md'))
      .toBe('dsh-resource://file/session/session-1/deliverables/a%20b/final%20%231.md')

    const built = buildDeliverablesCatalog({
      entries: [{
        root: RUN_BUNDLE_PATHS.deliverables,
        dir: '2026-10-20-contract',
        fields: new Map([['slug', 'contract'], ['kickoff', '2026-10-20'], ['type', 'decision'], ['result', 'accepted'], ['summary', '一句结论']]),
        final: true,
        presented: true,
      }],
      ledgerSlugs: new Set(['contract']),
      generatedAt: '2026-10-20T00:00:00.000Z',
    })
    expect(parseCatalog(JSON.stringify(built))?.entries).toEqual([{
      slug: 'contract', kickoff: '2026-10-20', type: 'decision', result: 'accepted', summary: '一句结论',
      root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-20-contract', path: `${RUN_BUNDLE_PATHS.deliverables}/2026-10-20-contract/final.md`,
      ledgered: true, presented: true, metaProblem: null,
    }])
  })

  it('DeliverablesView 静态渲染（统计、折叠审计说明、按月分组、可访问性与 en 字典）', () => {
    const emptyHtml = renderToStaticMarkup(createElement(DeliverablesView, {
      catalog: { schema: 1, generatedAt: '', entries: [], skipped: 0 },
      sessionId: asSessionId('session-empty'),
      openFinal: () => {},
    }))
    expect(emptyHtml).toContain(zh['deliverables.emptyAll'])
    expect(emptyHtml).not.toContain('tools/deliverables')

    const html = renderToStaticMarkup(createElement(DeliverablesView, {
      catalog: SAMPLE_CATALOG,
      sessionId: asSessionId('session-test'),
      openFinal: () => {},
    }))
    expect(html).toContain('共 <strong>3</strong> 份成品')
    expect(html).toContain('活跃 2')
    expect(html).toContain('归档 1')
    expect(html).toContain('未入台账 2')
    expect(html).toContain('已发布 1')
    expect(html).toContain('未发布 1')
    expect(html).toContain('待核验 1')
    expect(html).toContain('<details')
    expect(html).toContain(zh['deliverables.auditDetailsSummary'])
    expect(html).toContain('2026-10 · 3 份')
    expect(html).toContain('aria-label="成品目录"')
    expect(html).toContain('role="listitem"')
    expect(html).toContain('aria-label="打开 ledgered-one 的终稿"')
    expect(html).toContain('aria-pressed="true"')

    const enHtml = renderToStaticMarkup(createElement(DeliverablesView, {
      catalog: SAMPLE_CATALOG,
      sessionId: asSessionId('s1'),
      openFinal: () => {},
      t: tEn,
    }))
    expect(enHtml).toContain('Total <strong>3</strong> deliverables')
    expect(enHtml).toContain('Active 2')
    expect(enHtml).toContain('Not in ledger 2')
    expect(enHtml).toContain('Deliverable catalog')
    expect(enHtml).toContain('Open')
  })

  // 负例留证 2026-11-22：把 catalogProblemOf 的 truncated 分支去掉（截断落到 badShape）
  // 后 `vitest run tests/client/tabs/deliverables-tab-states.spec.ts` 失败；还原后绿。BUG-298
  it('catalogProblemOf 错误判定顺序（BUG-298）', () => {
    expect(catalogProblemOf({ status: 'ready', truncated: true }, null)).toEqual({ key: 'deliverables.tooLarge', params: { limit: 2000 } })
    expect(catalogProblemOf({ status: 'ready', truncated: false }, null)).toEqual({ key: 'deliverables.badShape' })
    expect(catalogProblemOf({ status: 'unreadable' }, null)).toEqual({ key: 'deliverables.unreadable' })
    expect(catalogProblemOf({ status: 'ready', truncated: false }, SAMPLE_CATALOG)).toBeNull()
  })

  // 负例留证 2026-11-22：把 parseCatalog 的 skipped 恒置 0 后 `vitest run tests/client/tabs/deliverables-tab-states.spec.ts` 失败（5 条只渲染 2
  // 条且无提示）。BUG-310
  it('DeliverablesView 坏条目跳过提示（BUG-310）', () => {
    const catalog = parseCatalog(JSON.stringify({
      schema: 1,
      generatedAt: '2026-11-22T00:00:00.000Z',
      entries: [
        { slug: 'ok-1', path: 'deliverables/ok-1/final.md', kickoff: '2026-11-22', root: RUN_BUNDLE_PATHS.deliverables },
        { slug: '', path: 'x', kickoff: '2026-11-22' },
        null,
        { slug: 'ok-2', path: 'deliverables/ok-2/final.md', kickoff: '2026-11-22', root: RUN_BUNDLE_PATHS.deliverables },
      ],
    }))
    expect(catalog?.entries).toHaveLength(2)
    expect(catalog?.skipped).toBe(2)
    const html = renderToStaticMarkup(createElement(DeliverablesView, {
      catalog: catalog!, sessionId: asSessionId('session-1'), openFinal: () => {},
    }))
    expect(html).toContain('已被跳过')
    expect(html).toContain('2')
  })

  it('DeliverablesTab & DeliverablesView zh↔en 实时切换重算月份分组头（回归 hooks deps）', async () => {
    const catalogJson = JSON.stringify({
      schema: 1,
      generatedAt: '2026-11-23T01:00:00Z',
      entries: [
        { slug: 'launch-brief', kickoff: '', type: 'production', result: 'completed', root: RUN_BUNDLE_PATHS.deliverables, path: 'deliverables/launch-brief/final.md', summary: 'Ready for review', ledgered: true, presented: true, metaProblem: null },
        { slug: 'broken-item', path: '' },
      ],
    })
    const host = await mount(createElement(DeliverablesTab, props({
      sessionId: asSessionId('s1'),
      readCatalog: async () => ({ ok: true as const, eof: true, text: catalogJson }),
      t: tZh,
    })))
    expect(host.textContent).toContain('日期未记')
    await act(async () => {
      mounted?.render(createElement(DeliverablesTab, props({
        sessionId: asSessionId('s1'),
        readCatalog: async () => ({ ok: true as const, eof: true, text: catalogJson }),
        t: tEn,
      })))
    })
    expect(host.textContent).toContain('Date missing')
    expect(host.textContent).not.toContain('日期未记')
    assertEnglishUiClean(host.textContent ?? '', 'DeliverablesTab switched en')

    const stableCatalog = parseCatalog(catalogJson)!
    const viewHost = await mount(createElement(DeliverablesView, { catalog: stableCatalog, sessionId: asSessionId('s1'), openFinal: () => {}, t: tZh }))
    expect(viewHost.textContent).toContain('日期未记')
    await act(async () => { mounted?.render(createElement(DeliverablesView, { catalog: stableCatalog, sessionId: asSessionId('s1'), openFinal: () => {}, t: tEn })) })
    expect(viewHost.textContent).toContain('Date missing')
    expect(viewHost.textContent).not.toContain('日期未记')
  })

  it('BUG-447：英文单数条目（1 份）渲染 "Total 1 deliverable" 而非复数 deliverables', () => {
    const singleCatalog = parseCatalog(JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-04T01:00:00Z',
      entries: [
        { slug: 'single-brief', kickoff: '2026-12-04', type: 'production', result: 'completed', root: RUN_BUNDLE_PATHS.deliverables, path: 'deliverables/single-brief/final.md', summary: 'One item', ledgered: true, presented: true, metaProblem: null },
      ],
    }))!
    const html = renderToStaticMarkup(createElement(DeliverablesView, { catalog: singleCatalog, sessionId: asSessionId('s1'), openFinal: () => {}, t: tEn }))
    expect(html).toContain('Total <strong>1</strong> deliverable')
    expect(html).not.toContain('<strong>1</strong> deliverables')
  })

  // 负例留证 2026-12-04：BUG-517 —— DeliverablesView 切换 sessionId 不重置 filter 且 activeFilter 漏 active/archive 归零回全 ⇒ 本用例红；修复后绿。BUG-517
  it('BUG-517：切换 sessionId 时重置 archive/active 过滤态，且目标工作区对应分组为空时自动回到全部', async () => {
    const catA = parseCatalog(JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-04T01:00:00Z',
      entries: [
        { slug: 'arch-a', kickoff: '2026-12-04', type: 'production', result: 'completed', root: RUN_BUNDLE_PATHS.archive, path: `${RUN_BUNDLE_PATHS.archive}/arch-a/final.md`, summary: 'Archived A', ledgered: true, presented: true, metaProblem: null },
        { slug: 'live-a', kickoff: '2026-12-04', type: 'production', result: 'completed', root: RUN_BUNDLE_PATHS.deliverables, path: `${RUN_BUNDLE_PATHS.deliverables}/live-a/final.md`, summary: 'Live A', ledgered: true, presented: true, metaProblem: null },
      ],
    }))!
    const catB = parseCatalog(JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-04T01:00:00Z',
      entries: [
        { slug: 'live-b', kickoff: '2026-12-04', type: 'production', result: 'completed', root: RUN_BUNDLE_PATHS.deliverables, path: `${RUN_BUNDLE_PATHS.deliverables}/live-b/final.md`, summary: 'Live B only', ledgered: true, presented: true, metaProblem: null },
      ],
    }))!
    const catBWithBoth = parseCatalog(JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-04T01:00:00Z',
      entries: [
        { slug: 'arch-b', kickoff: '2026-12-04', type: 'production', result: 'completed', root: RUN_BUNDLE_PATHS.archive, path: `${RUN_BUNDLE_PATHS.archive}/arch-b/final.md`, summary: 'Archived B', ledgered: true, presented: true, metaProblem: null },
        { slug: 'live-b2', kickoff: '2026-12-04', type: 'production', result: 'completed', root: RUN_BUNDLE_PATHS.deliverables, path: `${RUN_BUNDLE_PATHS.deliverables}/live-b2/final.md`, summary: 'Live B2', ledgered: true, presented: true, metaProblem: null },
      ],
    }))!

    const host = await mount(createElement(DeliverablesView, { catalog: catA, sessionId: asSessionId('sA'), openFinal: () => {}, t: tZh }))
    const archiveChip = [...host.querySelectorAll(`.${tabsCss['wk-catalog-filters']} button`)].find(b => b.textContent?.includes(zh['deliverables.filter.archive'])) as HTMLButtonElement | undefined
    expect(archiveChip).toBeDefined()
    await act(async () => { archiveChip!.click() })
    expect(host.textContent).not.toContain('live-a')

    // 1. 同会话目录更新（archived 从 1 归 0）→ 自动回到「全部」展现 live-b
    await act(async () => { mounted?.render(createElement(DeliverablesView, { catalog: catB, sessionId: asSessionId('sA'), openFinal: () => {}, t: tZh })) })
    expect(host.textContent).toContain('live-b')

    // 2. 在 archive 选中时切换新会话 sB（sB 有两种条目）→ sessionId 切换重置为全部，live-b2 可见
    await act(async () => { mounted?.render(createElement(DeliverablesView, { catalog: catA, sessionId: asSessionId('sA'), openFinal: () => {}, t: tZh })) })
    const archiveChipAgain = [...host.querySelectorAll(`.${tabsCss['wk-catalog-filters']} button`)].find(b => b.textContent?.includes(zh['deliverables.filter.archive'])) as HTMLButtonElement
    await act(async () => { archiveChipAgain.click() })
    expect(host.textContent).not.toContain('live-a')
    await act(async () => { mounted?.render(createElement(DeliverablesView, { catalog: catBWithBoth, sessionId: asSessionId('sB'), openFinal: () => {}, t: tZh })) })
    expect(host.textContent).toContain('live-b2')
    expect(host.textContent).toContain('arch-b')

    const searchInput = host.querySelector<HTMLInputElement>('[data-deliverables-search]')
    expect(searchInput).not.toBeNull()
    if (searchInput === null) throw new Error('missing [data-deliverables-search]')
    const catSearch = parseCatalog(JSON.stringify({
      schema: 1,
      generatedAt: 'unformatted-date',
      entries: [
        { slug: 'plain', dir: '2026-12-04-req-9', kickoff: '2026-12-04', type: '', result: 'completed', root: RUN_BUNDLE_PATHS.deliverables, path: `${RUN_BUNDLE_PATHS.deliverables}/2026-12-04-req-9/final.md`, summary: '', ledgered: false, presented: false, metaProblem: null },
      ],
    }))
    expect(catSearch).not.toBeNull()
    if (catSearch === null) throw new Error('catSearch parse failed')
    await act(async () => { mounted?.render(createElement(DeliverablesView, { catalog: catSearch, sessionId: asSessionId('sC'), openFinal: () => {}, t: tZh })) })
    const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
    await act(async () => {
      proto?.set?.call(searchInput, 'REQ-9')
      searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).toContain('plain')
  })
})

// 负例留证 2026-12-27：highlightedTarget 从未消费、scroll effect 依赖每次新 identity 的 filtered → 无关重渲染重滚，BUG-1199 用例红；一次性 scrollRequest 后绿。BUG-1199
describe('BUG-1199：highlightedTarget 只滚一次，无关重渲染不重滚', () => {
  it('publish 后 1 次 scrollIntoView；fresh catalog 重渲染不再滚；再次 publish 可再滚', async () => {
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    const scrollSpy = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scrollSpy, configurable: true, writable: true })
    try {
      const focusStore = createDeliverablesFocusStore()
      const entry = {
        slug: '2026-11-05-foo', kickoff: '2026-11-05', type: 'decision', result: 'completed',
        summary: 'foo summary', root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-11-05-foo',
        path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-05-foo/final.md`, ledgered: true, presented: null, metaProblem: null,
      }
      const catalog = { schema: 1 as const, generatedAt: '2026-12-27T00:00:00Z', skipped: 0, entries: [entry] }
      focusStore.publish(entry.path)
      const host = await mount(createElement(DeliverablesView, {
        catalog,
        sessionId: asSessionId('session-1'),
        openFinal: () => {},
        focusStore,
        t,
      }))
      expect(host.querySelector('[data-highlighted="true"]')).not.toBeNull()
      expect(scrollSpy).toHaveBeenCalledTimes(1)

      // 无关重渲染：fresh catalog 对象/数组（DeliverablesTab 每次 parseCatalog 都是新 identity）
      await act(async () => {
        mounted?.render(createElement(DeliverablesView, {
          catalog: { ...catalog, entries: [...catalog.entries] },
          sessionId: asSessionId('session-1'),
          openFinal: () => {},
          focusStore,
          t,
        }))
      })
      expect(scrollSpy).toHaveBeenCalledTimes(1)

      // 再次 focus 同一目标 → 允许再滚一次
      focusStore.publish(entry.path)
      await act(async () => {
        mounted?.render(createElement(DeliverablesView, {
          catalog: { ...catalog, entries: [...catalog.entries] },
          sessionId: asSessionId('session-1'),
          openFinal: () => {},
          focusStore,
          t,
        }))
      })
      expect(scrollSpy).toHaveBeenCalledTimes(2)
    } finally {
      if (original !== undefined) Object.defineProperty(Element.prototype, 'scrollIntoView', original)
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('BUG-1199 盲审：focus 时目标尚不在目录，目录到货后仍补滚一次（成功后不再滚）', async () => {
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    const scrollSpy = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scrollSpy, configurable: true, writable: true })
    try {
      const focusStore = createDeliverablesFocusStore()
      const entry = {
        slug: '2026-11-05-late', kickoff: '2026-11-05', type: 'decision', result: 'completed',
        summary: 'late entry', root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-11-05-late',
        path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-05-late/final.md`, ledgered: true, presented: null, metaProblem: null,
      }
      const base = { schema: 1 as const, generatedAt: '2026-12-27T00:00:00Z', skipped: 0, entries: [] as typeof entry[] }
      focusStore.publish(entry.path)
      const host = await mount(createElement(DeliverablesView, {
        catalog: base,
        sessionId: asSessionId('session-1'),
        openFinal: () => {},
        focusStore,
        t,
      }))
      expect(scrollSpy).not.toHaveBeenCalled()
      await act(async () => {
        mounted?.render(createElement(DeliverablesView, {
          catalog: { ...base, entries: [entry] },
          sessionId: asSessionId('session-1'),
          openFinal: () => {},
          focusStore,
          t,
        }))
      })
      expect(host.querySelector('[data-highlighted="true"]')).not.toBeNull()
      expect(scrollSpy).toHaveBeenCalledTimes(1)
      await act(async () => {
        mounted?.render(createElement(DeliverablesView, {
          catalog: { ...base, entries: [{ ...entry }] },
          sessionId: asSessionId('session-1'),
          openFinal: () => {},
          focusStore,
          t,
        }))
      })
      expect(scrollSpy).toHaveBeenCalledTimes(1)
    } finally {
      if (original !== undefined) Object.defineProperty(Element.prototype, 'scrollIntoView', original)
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('目录非空但目标未命中时跳过 scrollIntoView，并支持按 dir/path 匹配 REQ、空日期与空类型分组', async () => {
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    const scrollSpy = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scrollSpy, configurable: true, writable: true })
    try {
      const focusStore = createDeliverablesFocusStore()
      const existing = {
        slug: '2026-11-01-existing', kickoff: '', type: '', result: 'completed',
        summary: 'existing entry', root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-11-01-req-099',
        path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-01-req-099/final.md`, ledgered: true, presented: null, metaProblem: null,
      }
      const late = {
        slug: '2026-11-05-late', kickoff: '2026-11-05', type: 'decision', result: 'completed',
        summary: 'late entry', root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-11-05-late',
        path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-05-late/final.md`, ledgered: true, presented: null, metaProblem: null,
      }
      const base = { schema: 1 as const, generatedAt: '2026-12-27T00:00:00Z', skipped: 0, entries: [existing] }
      focusStore.publish(late.path)
      const host = await mount(createElement(DeliverablesView, {
        catalog: base,
        sessionId: asSessionId('session-1'),
        openFinal: () => {},
        focusStore,
        t,
      }))
      expect(scrollSpy).not.toHaveBeenCalled()
      expect(host.textContent).toContain(zh['deliverables.dateMissing'])

      await act(async () => {
        mounted?.render(createElement(DeliverablesView, {
          catalog: { ...base, entries: [existing, late] },
          sessionId: asSessionId('session-1'),
          openFinal: () => {},
          focusStore,
          t,
        }))
      })
      expect(scrollSpy).toHaveBeenCalledTimes(1)

      focusStore.publish('REQ-099')
      await act(async () => {
        mounted?.render(createElement(DeliverablesView, {
          catalog: { ...base, entries: [existing, late] },
          sessionId: asSessionId('session-1'),
          openFinal: () => {},
          focusStore,
          t,
        }))
      })
      expect(host.querySelector('[data-highlighted="true"]')?.textContent).toContain('2026-11-01-existing')

      const pathOnly = {
        slug: 'plain-slug', kickoff: '2026-11-06', type: '', result: 'completed',
        summary: 'plain summary', root: RUN_BUNDLE_PATHS.deliverables, dir: 'plain-dir',
        path: `${RUN_BUNDLE_PATHS.deliverables}/req-100/final.md`, ledgered: true, presented: null, metaProblem: null,
      }
      focusStore.publish('REQ-100')
      await act(async () => {
        mounted?.render(createElement(DeliverablesView, {
          catalog: { ...base, entries: [existing, pathOnly] },
          sessionId: asSessionId('session-1'),
          openFinal: () => {},
          focusStore,
          t,
        }))
      })
      expect(host.querySelector('[data-highlighted="true"]')?.textContent).toContain('plain-slug')
    } finally {
      if (original !== undefined) Object.defineProperty(Element.prototype, 'scrollIntoView', original)
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('UX-04 & UI-24：主标题优先展示 H1 title（slug 退居次行），切会话不抹除跨会话聚焦意图', async () => {
    const focusStore = createDeliverablesFocusStore()
    focusStore.publish('pricing-v2')
    const catalog = {
      schema: 1 as const,
      generatedAt: '2026-12-30T00:00:00Z',
      skipped: 0,
      entries: [{
        slug: 'pricing-v2',
        title: '年度渠道定价终稿',
        kickoff: '2026-12-30',
        type: 'decision',
        result: 'accepted',
        summary: '确定三档折扣线',
        root: RUN_BUNDLE_PATHS.deliverables,
        dir: '2026-12-30-pricing-v2',
        path: `${RUN_BUNDLE_PATHS.deliverables}/2026-12-30-pricing-v2/final.md`,
        ledgered: true,
        presented: true,
        metaProblem: null,
      }],
    }
    const host = await mount(createElement(DeliverablesView, {
      catalog,
      sessionId: asSessionId('session-a'),
      openFinal: () => {},
      focusStore,
      t,
    }))
    expect(host.textContent).toContain('年度渠道定价终稿')
    expect(host.textContent).toContain('pricing-v2')
    expect(host.querySelector('[data-highlighted="true"]')).not.toBeNull()

    await act(async () => {
      focusStore.publish('pricing-v2')
      mounted?.render(createElement(DeliverablesView, {
        catalog,
        sessionId: asSessionId('session-b'),
        openFinal: () => {},
        focusStore,
        t,
      }))
    })
    expect(host.querySelector('[data-highlighted="true"]')).not.toBeNull()
    expect(host.textContent).toContain('年度渠道定价终稿')
  })
})
