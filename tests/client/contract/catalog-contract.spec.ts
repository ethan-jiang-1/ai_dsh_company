import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { buildDeliverablesCatalog, metaProblemsOf as metaProblemsJs } from '../../../tools/lib/company/deliverables-catalog.ts'
import { META_RESULTS } from '../../../tools/lib/company/deliverables.ts'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { parseCatalog } from '../../../packages/company-pack/src/client/contract/deliverables-index.ts'
import { catalogResultLabel, catalogTypeLabel, resultTone } from '../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import { defaultCompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  META_TYPES,
  metaProblemsOf as metaProblemsTs,
  normalizeMetaResult,
  normalizeMetaType,
} from '../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'

/**
 * 成品目录的**契约夹具**（2026-10-23 架构评审候选 2）。
 *
 * 此前同一份 schema 被写三遍：生成器 JSDoc、页签 parser、浏览器探针；真实对账只在最重的浏览器层。
 * 本文件把「生成器的输出形状」落成一个提交的 JSON，两侧共钉：
 *   - 生成器侧：同一输入必须产出与夹具逐字段相等的结果；
 *   - 页签侧：parser 必须把夹具解析回同一批 entries。
 * 加一个字段会同时打破两个断言（生成器产物变、parser 不认），不会静默漂。
 * 夹具只描述形状，不描述业务事实：`tests/fixtures/catalog.contract.json`。
 */
const FIXTURE_TEXT = readFileSync(join(ROOT, 'tests', 'fixtures', 'catalog.contract.json'), 'utf8')
const FIXTURE = JSON.parse(FIXTURE_TEXT) as {
  counts: Record<string, number>
  entries: Array<Record<string, unknown>>
}

/** 与生成夹具时同一份输入：两根、台账内外、present 三态、7 个结果词 + 1 个未知词、缺字段、无 final。 */
const INPUT = {
  generatedAt: '2026-10-23T00:00:00.000Z',
  ledgerSlugs: new Set(['alpha', 'gamma', 'eta']),
  entries: [
    { root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-01-alpha', fields: new Map([['slug', 'alpha'], ['kickoff', '2026-10-01'], ['type', 'decision'], ['result', 'completed'], ['summary', '甲']]), final: true, presented: true },
    { root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-02-beta', fields: new Map([['kickoff', '2026-10-02'], ['type', 'diagnostic'], ['result', 'in-progress'], ['summary', '乙']]), final: true, presented: false },
    { root: RUN_BUNDLE_PATHS.archive, dir: '2026-09-30-gamma', fields: new Map([['slug', 'gamma'], ['kickoff', '2026-09-30'], ['result', 'rejected']]), final: true, presented: null },
    { root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-03-delta', fields: new Map([['slug', 'delta'], ['kickoff', '2026-10-03'], ['result', 'deferred']]), final: true, presented: undefined },
    { root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-04-epsilon', fields: new Map([['slug', 'epsilon'], ['kickoff', '2026-10-04'], ['result', 'obsolete']]), final: true, presented: false },
    { root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-05-zeta', fields: new Map([['slug', 'zeta'], ['kickoff', '2026-10-05'], ['result', 'undecidable']]), final: true, presented: null },
    { root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-06-eta', fields: new Map([['slug', 'eta'], ['kickoff', '2026-10-06'], ['result', 'accepted']]), final: true, presented: true },
    { root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-07-theta', fields: new Map([['slug', 'theta'], ['kickoff', '2026-10-07'], ['result', '未知值']]), final: true, presented: undefined },
    { root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-10-08-iota', fields: new Map([['slug', 'iota'], ['kickoff', '2026-10-08']]), final: false, presented: undefined },
  ],
}

describe('成品目录契约（生成器 ↔ 页签 parser 共钉一份夹具）', () => {
  it('生成器对固定输入产出的就是夹具本身（形状变更先破这里）', () => {
    expect(buildDeliverablesCatalog(INPUT as never)).toEqual(FIXTURE)
  })

  it('parser 把夹具解析回同一批 entries（不解析 counts——视图从 entries 现算）', () => {
    const parsed = parseCatalog(FIXTURE_TEXT)
    expect(parsed?.entries).toEqual(FIXTURE.entries)
    expect(parsed !== null && 'counts' in parsed).toBe(false)
  })

  it('两侧 metaProblemsOf 同判据（防复制后漂移）', () => {
    const cases = [
      new Map([['kickoff', '2026-10-01'], ['type', 'decision'], ['result', 'completed']]),
      new Map([['kickoff', '2026/10/01'], ['type', '未知'], ['result', '完成']]),
      new Map([['kickoff', '2026-10-01'], ['类型', '诊断'], ['结果', '已完成'], ['一句话结论', '旧盘']]),
      new Map([['kickoff', '2026-10-01'], ['类型', '立项评估'], ['结果', '通过（有条件）']]),
      new Map(),
    ]
    for (const fields of cases) expect(metaProblemsTs(fields)).toEqual(metaProblemsJs(fields))
  })

  // 负例留证 2026-12-05：撤掉 `metaFieldOf`/`normalizeMeta*` 的旧盘归一 ⇒ 下列 3 条用例红（旧盘 meta 被整盘判「缺行 type」）。BUG-568
  describe('旧盘中文键 meta 的只读兼容（BUG-568）', () => {
    const legacy = new Map([
      ['slug', 'legacy-one'],
      ['kickoff', '2026-11-05'],
      ['类型', '决策'],
      ['结果', '已完成'],
      ['一句话结论', '旧盘结论'],
    ])

    it('旧盘键取值：type/result/summary 归一后与英文键同一结果', () => {
      const catalog = buildDeliverablesCatalog({
        generatedAt: '2026-12-05T00:00:00.000Z',
        ledgerSlugs: new Set(['legacy-one']),
        entries: [{ root: RUN_BUNDLE_PATHS.deliverables, dir: '2026-11-05-legacy-one', fields: legacy, final: true, presented: true }],
      })
      expect(catalog.entries[0]).toMatchObject({ type: 'decision', result: 'completed', summary: '旧盘结论', metaProblem: null, ledgered: true })
      expect(metaProblemsTs(legacy)).toEqual([])
      expect(metaProblemsJs(legacy)).toEqual([])
    })

    it('规范键优先于旧盘别名；旧盘词表外的值不猜、仍判红', () => {
      expect(metaProblemsTs(new Map([...legacy, ['type', 'qa'], ['result', 'deferred']]))).toEqual([])
      const outside = new Map([['kickoff', '2026-10-07'], ['类型', '立项评估'], ['结果', '通过（有条件）']])
      expect(metaProblemsTs(outside)).toEqual(['type 不在词表：「立项评估」', 'result 不在词表：「通过（有条件）」'])
    })

    it('旧盘词表与 zh 目录标签逐字互逆（映射不引入第三种写法）', () => {
      for (const type of META_TYPES) {
        const label = catalogTypeLabel(type, defaultCompanyT)
        expect(normalizeMetaType(label), label).toBe(type)
      }
      for (const result of META_RESULTS) {
        const label = catalogResultLabel(result, defaultCompanyT)
        expect(normalizeMetaResult(label), label).toBe(result)
      }
    })
  })

  it('结果词表全覆盖：META_RESULTS 的每个值都有色调，未知值才落 outline', () => {
    for (const value of META_RESULTS) expect(resultTone(value), value).not.toBe('outline')
    expect(resultTone('未知值')).toBe('outline')
  })

  // 负例留证 2026-11-23：恢复静默归一化后 `vitest run tests/client/contract/catalog-contract.spec.ts` 1 failed
  // （bogus-root 被当 active、skipped 不是 5）。BUG-324
  it('坏行不装成条目：缺 slug / 缺 path / 字段形状坏的行丢弃并计数（BUG-324）', () => {
    const parsed = parseCatalog(JSON.stringify({
      schema: 1,
      generatedAt: '2026-10-23T00:00:00.000Z',
      entries: [
        { slug: '', path: 'deliverables/x/final.md' },
        { slug: 'ok', path: '' },
        // 给了却是错的类型 ⇒ 跳过（过去会静默归一化成 active / 已入账 / 未核，审计分类就反了）
        { slug: 'bogus-root', path: 'deliverables/kept/final.md', root: 'bogus-root' },
        { slug: 'string-ledgered', path: 'deliverables/kept/final.md', ledgered: 'false' },
        { slug: 'string-presented', path: 'deliverables/kept/final.md', presented: 'true' },
        { slug: 'kept', path: 'deliverables/kept/final.md' },
      ],
    }))
    expect(parsed?.entries.map(entry => entry.slug)).toEqual(['kept'])
    expect(parsed?.skipped).toBe(5)
    expect(parsed?.entries[0]).toMatchObject({ root: RUN_BUNDLE_PATHS.deliverables, ledgered: true, presented: null })
  })

  // 负例留证 2026-12-22：BUG-986 —— resultTone / catalogTypeLabel / catalogResultLabel 用普通对象下标访问，toString/constructor 命中原型函数。
  it('BUG-986：resultTone / catalogTypeLabel / catalogResultLabel 拒绝原型链键', () => {
    expect(resultTone('toString')).toBe('outline')
    expect(resultTone('constructor')).toBe('outline')
    expect(catalogTypeLabel('toString', defaultCompanyT)).toBe('toString')
    expect(catalogTypeLabel('constructor', defaultCompanyT)).toBe('constructor')
    expect(catalogResultLabel('toString', defaultCompanyT)).toBe('toString')
  })

  // 负例留证 2026-12-23：BUG-1044 —— parseCatalog 放行 ..、反斜杠、绝对路径、前导 - 与控制字符。
  it('BUG-1044：parseCatalog 跳过含穿越/绝对路径/前导 -/控制字符的条目', () => {
    const parsed = parseCatalog(JSON.stringify({
      schema: 1,
      entries: [
        { slug: 'bad1', path: '../secret', dir: 'd1' },
        { slug: 'bad2', path: '/etc/passwd', dir: 'd2' },
        { slug: 'bad3', path: 'a\\b/final.md', dir: 'd3' },
        { slug: 'bad4', path: '.dsh-company/deliverables/d4/final.md', dir: '--flag' },
        { slug: 'good', path: '.dsh-company/deliverables/ok/final.md', dir: 'ok' },
      ],
    }))
    expect(parsed?.entries.map(e => e.slug)).toEqual(['good'])
    expect(parsed?.skipped).toBe(4)
  })
})
