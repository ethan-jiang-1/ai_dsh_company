// @vitest-environment happy-dom
// 负例留证 2026-11-27：DeliverablesView 直接使用未回正的 filter state ⇒ 台账外/未 present 归零隐藏按钮后画面卡死在空态（BUG-395）；还原后绿。BUG-395
// 负例留证 2026-11-27：DeliverablesView 未订阅 deliverablesFocusStore ⇒ 从 final.md 点核对草稿跳转成品面板时无对应动议高亮且隐藏筛选不复位（BUG-398）；还原后绿。BUG-398
/**
 * 成品页签的**错误态渲染判据**：真挂 `DeliverablesTab`，喂三种读取结果，
 * 断言面板说的那句话对得上状态——尤其「截断」不能报成「形状不符」。
 *
 * 为什么单独立一条：`catalogProblemOf` 的纯函数已有断言，但把结果翻成文案的那一层在组件体里；
 * 不挂组件，那一层就永远没有判据（覆盖率也会掉）。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  catalogResultLabel,
  catalogTypeLabel,
  DeliverablesTab,
  DeliverablesView,
  formatGeneratedAt,
  resultTone,
} from '../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import { createDeliverablesFocusStore, deliverablesFocusStore, extractDeliverableRelativePath, extractDeliverableTarget } from '../../../packages/company-pack/src/client/tabs/deliverables-focus-store.ts'
import { zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  const template = String(zh[key])
  return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
}) as CompanyT

function props(over: Record<string, unknown> = {}) {
  return {
    sessionId: 'session-test',
    readCatalog: async () => ({ ok: true as const, eof: true, text: '{}' }),
    useTabInfo: () => ({ tab: { id: 'tab-1', contentId: 'dsh-company-pack/deliverables' } }),
    floatTab: () => {},
    unfloatTab: () => {},
    openFinal: async () => ({ ok: true }),
    t,
    ...over,
  } as never
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  await act(async () => { await new Promise(resolve => { setTimeout(resolve, 0) }) })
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
    expect(host.querySelector('.wk-pane-head')).toBeNull()
    const refreshBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['deliverables.reread']) as HTMLButtonElement | undefined
    expect(refreshBtn).toBeDefined()
    await act(async () => {
      refreshBtn!.click()
      await new Promise(resolve => { setTimeout(resolve, 0) })
    })
    expect(host.querySelector('.wk-pane-head')).toBeNull()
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
      sessionId: 'session-1' as never,
      openFinal: () => {},
      t,
    }))
    const unledgeredBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes(zh['deliverables.filter.unledgered']))!
    await act(async () => { unledgeredBtn.click() })
    expect(unledgeredBtn.getAttribute('aria-pressed')).toBe('true')

    await act(async () => {
      mounted?.render(createElement(DeliverablesView, {
        catalog: makeCatalog(false),
        sessionId: 'session-1' as never,
        openFinal: () => {},
        t,
      }))
    })
    expect([...host.querySelectorAll('button')].find(b => b.textContent?.includes(zh['deliverables.filter.unledgered']))).toBeUndefined()
    expect(host.textContent).toContain('item-1')
    expect(host.textContent).not.toContain(zh['deliverables.emptyFilter'])
  })

  it('BUG-398：deliverablesFocusStore 发布路径后重置筛选并高亮匹配成品行', async () => {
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
      sessionId: 'session-1' as never,
      openFinal,
      t,
    }))
    const row = host.querySelector('.wk-deliverable-row[data-highlighted="true"]')
    expect(row).not.toBeNull()
    expect(row?.textContent).toContain('item-1')
    expect(deliverablesFocusStore.get()).toBeNull()

    const openBtn = host.querySelector('.wk-deliverable-open') as HTMLButtonElement
    await act(async () => { openBtn.click() })
    expect(openFinal).toHaveBeenCalledWith('session-1', `${RUN_BUNDLE_PATHS.deliverables}/2026-11-27-item-1/final.md`)

    // W2: openMotion slug click + instant search filtering
    const openMotion = vi.fn()
    await act(async () => {
      mounted?.render(createElement(DeliverablesView, {
        catalog,
        sessionId: 'session-1' as never,
        openFinal,
        openMotion,
        t,
      }))
    })
    const slugBtn = host.querySelector('button.wk-deliverable-slug') as HTMLButtonElement | null
    expect(slugBtn).not.toBeNull()
    await act(async () => { slugBtn!.click() })
    expect(openMotion).toHaveBeenCalledWith('session-1', 'item-1')
    const searchInput = host.querySelector('[data-deliverables-search]') as HTMLInputElement | null
    expect(searchInput).not.toBeNull()
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(searchInput!, 'no-such-match')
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
      sessionId: 'session-1' as never,
      openFinal,
      t,
    }))
    expect(h2.querySelector('.wk-deliverable-row[data-highlighted="true"]')).not.toBeNull()
    const unpresentedBtn = [...h2.querySelectorAll('button')].find(b => b.textContent?.includes(zh['deliverables.filter.unpresented']))!
    await act(async () => { unpresentedBtn.click() })
    await act(async () => {
      mounted?.render(createElement(DeliverablesView, {
        catalog: makeUnpresented(true),
        sessionId: 'session-1' as never,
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
        sessionId: 'session-1' as never,
        openFinal,
        t,
      }))
    })
    expect(h2.textContent).toContain(zh['deliverables.emptyAll'])
  })

  it('B4：点击 REQ-###/MR-### 语义芯片发布焦目标后自动填入搜索并高亮关联成品行', async () => {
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
      sessionId: 'session-1' as never,
      openFinal: () => {},
      t,
    }))
    const searchInput = host.querySelector('[data-deliverables-search]') as HTMLInputElement | null
    expect(searchInput?.value).toBe('REQ-042')
    const highlighted = host.querySelectorAll('.wk-deliverable-row[data-highlighted="true"]')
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
      sessionId: 'session-1' as never,
      openFinal: () => {},
      openMotion,
      t,
    }))
    const slugBtn = host.querySelector('.wk-deliverable-slug') as HTMLButtonElement | null
    expect(slugBtn).not.toBeNull()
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

    deliverablesFocusStore.publish('REQ-010')
    const host = await mount(createElement(DeliverablesView, {
      catalog,
      sessionId: 'session-1' as never,
      openFinal: () => {},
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
          sessionId: 'session-2' as never,
          openFinal: () => {},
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
          sessionId: 'session-3' as never,
          openFinal: () => {},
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
