// 负例留证 2026-11-27：formatGeneratedAt 无视中文语言硬编码 'UTC' ⇒ 中文界面头部仍印 'UTC'（BUG-397）；按 locale 格式化后绿。BUG-397
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  DeliverablesView,
  catalogProblemOf,
  formatGeneratedAt,
} from '../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import {
  filterCatalog,
  parseCatalog,
  type DeliverablesCatalog,
} from '../../../packages/company-pack/src/client/data/deliverables-index.ts'
import { sessionFileAddress } from '../../../packages/company-pack/src/lib/deliverables/deliverables-address.ts'
import { buildDeliverablesCatalog } from '../../../tools/lib/company/deliverables-catalog.mjs'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'

/**
 * 成品目录的 keyless 层（2026-10-19 成品台账卡）：
 * 解析形状 / 筛选 / 静态渲染 / final.md 的文件资源地址。
 * 真浏览器证据（页签打开、行数、截图）归 `deliverables-catalog-probe`。
 */
const CATALOG = parseCatalog(JSON.stringify({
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

describe('parseCatalog', () => {
  it('接受 schema 1；坏 JSON / 错 schema / 缺 entries 返回 null', () => {
    expect(parseCatalog('{')).toBeNull()
    expect(parseCatalog(JSON.stringify({ schema: 2, entries: [] }))).toBeNull()
    expect(parseCatalog(JSON.stringify({ schema: 1 }))).toBeNull()
    expect(CATALOG.entries).toHaveLength(3)
  })

  it('缺字段的条目跳过；ledgered 缺省按 true（不让缺字段的旧索引全变成台账外）', () => {
    const parsed = parseCatalog(JSON.stringify({
      schema: 1, generatedAt: 'x', entries: [{ slug: 's', path: `${RUN_BUNDLE_PATHS.deliverables}/s/final.md` }, { slug: '', path: 'x' }],
    }))
    expect(parsed?.entries).toHaveLength(1)
    expect(parsed?.entries[0]?.ledgered).toBe(true)
    expect(parsed?.entries[0]?.presented).toBeNull()
  })
})

describe('filterCatalog / formatGeneratedAt', () => {
  it('活跃 / 归档 / 台账外三档各自只留对应项', () => {
    expect(filterCatalog(CATALOG.entries, 'active').map(entry => entry.slug)).toEqual(['ledgered-one', 'active-three'])
    expect(filterCatalog(CATALOG.entries, 'archive').map(entry => entry.slug)).toEqual(['archive-two'])
    expect(filterCatalog(CATALOG.entries, 'unledgered').map(entry => entry.slug)).toEqual(['archive-two', 'active-three'])
    expect(filterCatalog(CATALOG.entries, 'unpresented').map(entry => entry.slug)).toEqual(['archive-two'])
    expect(filterCatalog(CATALOG.entries, 'all')).toHaveLength(3)
  })

  it('生成时间按语言格式化为干净可读的分钟（不暴露裸 UTC/世界时黑话）', () => {
    const tEn = ((key: CompanyKey, params?: Record<string, string | number>) => {
      const tpl = en[key]
      return params === undefined ? tpl : tpl.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
    }) as CompanyT
    const tZh = ((key: CompanyKey, params?: Record<string, string | number>) => {
      const tpl = zh[key]
      return params === undefined ? tpl : tpl.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
    }) as CompanyT
    expect(formatGeneratedAt('2026-10-19T15:14:50.242Z', tZh)).toBe('2026-10-19 15:14')
    expect(formatGeneratedAt('2026-10-19T15:14:50.242Z', tEn)).toBe('2026-10-19 15:14')
    expect(formatGeneratedAt('not-a-date', tZh)).toBe('not-a-date')
  })
})

describe('DeliverablesView（空态）', () => {
  it('空目录明确说“尚无正式交付件”，不指维护者工具', () => {
    const html = renderToStaticMarkup(createElement(DeliverablesView, {
      catalog: { schema: 1, generatedAt: '', entries: [], skipped: 0 },
      sessionId: 'session-empty' as never,
      openFinal: () => {},
    }))
    expect(html).toContain(zh['deliverables.emptyAll'])
    expect(html).not.toContain('tools/deliverables')
  })
})

describe('DeliverablesView（静态渲染）', () => {
  const html = renderToStaticMarkup(createElement(DeliverablesView, {
    catalog: CATALOG,
    sessionId: 'session-test' as never,
    openFinal: () => {},
  }))

  it('先给统计：共 3 份 / 活跃 2 / 归档 1 / 未入台账 2 / 已发布 1 / 未发布 1 / 待核验 1', () => {
    expect(html).toContain('共 <strong>3</strong> 份成品')
    expect(html).toContain('活跃 2')
    expect(html).toContain('归档 1')
    expect(html).toContain('未入台账 2')
    expect(html).toContain('已发布 1')
    expect(html).toContain('未发布 1')
    expect(html).toContain('待核验 1')
  })

  it('将审计来源与只读边界诚实收入折叠说明块，不污染主界面', () => {
    expect(html).toContain('wk-diag-details')
    expect(html).toContain(zh['deliverables.auditDetailsSummary'])
    expect(html).toContain('审计记录')
  })

  it('按月分组，行里同时有 slug、日期/类型、结论、结果 tag 与「打开」', () => {
    expect(html).toContain('2026-10 · 3 份')
    expect(html).toContain('ledgered-one')
    expect(html).toContain('2026-10-19 · 诊断')
    expect(html).toContain('一句结论一')
    expect(html).toContain('打开')
    expect(html).toContain('归档')
    expect(html).toContain('未入台账')
    expect(html).toContain('未发布')
    expect(html).toContain('待核验')
  })

  it('有可访问的目录与筛选面；行/打开按钮不是纯视觉', () => {
    expect(html).toContain('aria-label="成品目录"')
    expect(html).toContain('role="listitem"')
    expect(html).toContain('aria-label="打开 ledgered-one 的终稿"')
    expect(html).toContain('aria-pressed="true"')
  })
})

describe('generator → parser 契约', () => {
  it('工具生成的真实形状可被页签 parser 解析（条目字段；counts 由视图现算、不解析）', () => {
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
    const parsed = parseCatalog(JSON.stringify(built))
    expect(parsed?.entries).toEqual([{
      slug: 'contract', kickoff: '2026-10-20', type: 'decision', result: 'accepted', summary: '一句结论',
      root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-20-contract', path: `${RUN_BUNDLE_PATHS.deliverables}/2026-10-20-contract/final.md`,
      ledgered: true, presented: true, metaProblem: null,
    }])
  })
})

describe('DeliverablesView i18n', () => {
  const tEn = ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = en[key]
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
  }) as CompanyT

  it('en：统计/筛选/目录/打开按钮走字典', () => {
    const html = renderToStaticMarkup(createElement(DeliverablesView, {
      catalog: CATALOG,
      sessionId: 's1' as never,
      openFinal: () => {},
      t: tEn,
    }))
    expect(html).toContain('Total <strong>3</strong> deliverables')
    expect(html).toContain('Active 2')
    expect(html).toContain('Not in ledger 2')
    expect(html).toContain('Deliverable catalog')
    expect(html).toContain('Open')
  })
})

describe('sessionFileAddress', () => {
  it('生成 dsh-resource://file/session 地址；段级编码，空格/# 不丢', () => {
    expect(sessionFileAddress('session-1', 'deliverables/2026-10-19-a/final.md'))
      .toBe('dsh-resource://file/session/session-1/deliverables/2026-10-19-a/final.md')
    expect(sessionFileAddress('session-1', 'deliverables/a b/final #1.md'))
      .toBe('dsh-resource://file/session/session-1/deliverables/a%20b/final%20%231.md')
  })
})

// 截断 ≠ 坏形状：2087 行的合法索引被 2000 行上限截断后，不能再报「形状不符」——
// 那会让人以为文件坏了、等 host 重建，而重建也解决不了。判定顺序本身是判据。
// 负例留证 2026-11-22：把 catalogProblemOf 的 truncated 分支去掉（截断落到 badShape）后 `vitest run tests/client/tabs/deliverables-catalog.spec.ts` 1 failed；还原后 21/21 绿。BUG-298
describe('catalogProblemOf：错误判定的顺序（BUG-298）', () => {
  it('截断 ⇒ too-large（即使解析也失败）', () => {
    expect(catalogProblemOf({ status: 'ready', truncated: true }, null)).toEqual({ key: 'deliverables.tooLarge', params: { limit: 2000 } })
  })

  it('完整但解析失败 ⇒ bad-shape', () => {
    expect(catalogProblemOf({ status: 'ready', truncated: false }, null)).toEqual({ key: 'deliverables.badShape' })
  })

  it('读不到 ⇒ unreadable 优先于一切', () => {
    expect(catalogProblemOf({ status: 'unreadable' }, null)).toEqual({ key: 'deliverables.unreadable' })
  })

  it('完整且解析成功 ⇒ 无错误', () => {
    expect(catalogProblemOf({ status: 'ready', truncated: false }, CATALOG)).toBeNull()
  })
})

// 页签级判据：截断时渲染的是「超出读取上限」，不是「形状不符」——文案面也要钉。
describe('DeliverablesTab：截断文案', () => {
  const catalog = (state: { status: 'ready', truncated: boolean }) => catalogProblemOf(state, null)
  it('truncated ⇒ tooLarge（带上限 2000）', () => {
    expect(catalog({ status: 'ready', truncated: true })).toEqual({ key: 'deliverables.tooLarge', params: { limit: 2000 } })
  })
  it('完整但解析失败 ⇒ badShape', () => {
    expect(catalog({ status: 'ready', truncated: false })).toEqual({ key: 'deliverables.badShape' })
  })
})

// 坏条目必须可见（BUG-310）：5 条只渲染 2 条、面板什么都不说，等于把审计视图当完整。
// 负例留证 2026-11-22：把 parseCatalog 的 skipped 恒置 0 后 `vitest run tests/client/tabs/deliverables-catalog.spec.ts` 1 failed（5 条只渲染 2 条且无提示）。BUG-310
describe('DeliverablesView：坏条目提示（BUG-310）', () => {
  it('skipped > 0 ⇒ 出「形状不对已被跳过」提示', () => {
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
      catalog: catalog!, sessionId: 'session-1' as never, openFinal: () => {},
    }))
    expect(html).toContain('已被跳过')
    expect(html).toContain('2')
  })
})
