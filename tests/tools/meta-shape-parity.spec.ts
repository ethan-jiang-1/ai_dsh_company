// 负例留证 2026-11-24：让 tools `validateMeta` 保留旧判据（强制 slug/空 result 判红）⇒ 本对拍红。BUG-371
// 负例留证 2026-12-05：撤掉 `metaFieldOf`/`normalizeMeta*` 的旧盘归一 ⇒ 本文件 BUG-568 的四条旧盘用例红（三处同报「缺行 type」）。BUG-568
/** meta.md 形状判据三处同源对拍：面板（TS）、catalog 孪生（JS）、仓库审计（validateMeta）。 */
import { describe, expect, it } from 'vitest'
import { metaProblemsOf as metaProblemsTs, parseMeta as parseMetaTs } from '../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import { metaProblemsOf as metaProblemsJs } from '../../tools/lib/company/deliverables-catalog.ts'
import { validateMeta } from '../../tools/lib/company/deliverables.ts'
import { yamlScalarOrProblem } from '../../tools/lib/company/yaml-scalar.ts'

const bodies = {
  'ok': 'slug: foo\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\n',
  'no slug': 'kickoff: 2026-11-20\ntype: decision\nresult: accepted\n',
  'dated slug': 'slug: 2026-11-20-foo\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\n',
  'empty result': 'slug: foo\nkickoff: 2026-11-20\ntype: decision\nresult:   \n',
  'missing result': 'slug: foo\nkickoff: 2026-11-20\ntype: decision\n',
  'bad kickoff': 'slug: foo\nkickoff: 2026/11/20\ntype: decision\nresult: accepted\n',
  'blank type': 'slug: foo\nkickoff: 2026-11-20\ntype:   \nresult: accepted\n',
  'bad type': 'slug: foo\nkickoff: 2026-11-20\ntype: bogus\nresult: accepted\n',
  'bad result': 'slug: foo\nkickoff: 2026-11-20\ntype: decision\nresult: bogus\n',
  // 旧盘形态（BUG-568）：中文键 + 中文词（逐字等于 zh 目录标签）⇒ 三处都必须判合法。
  'legacy keys': 'slug: foo\nkickoff: 2026-11-20\n类型: 诊断\n结果: 已完成\n一句话结论: 旧盘结论\n',
  'legacy keys missing type': 'slug: foo\nkickoff: 2026-11-20\n结果: 已完成\n',
  'legacy type outside zh labels': 'slug: foo\nkickoff: 2026-11-20\n类型: 立项评估\n结果: 已完成\n',
  'legacy key beats blank canonical': 'slug: foo\nkickoff: 2026-11-20\ntype:   \n类型: 决策\n结果: 已采纳\n',
}

describe('meta 形状三处同源（BUG-371）', () => {
  for (const [name, body] of Object.entries(bodies)) {
    it(`${name}：面板 / 孪生 / 审计结论逐字相等`, () => {
      const ts = metaProblemsTs(parseMetaTs(body).fields)
      const js = metaProblemsJs(parseMetaTs(body).fields)
      const audit = validateMeta(body).problems
      expect(js, 'catalog 孪生').toEqual(ts)
      expect(audit, '仓库审计').toEqual(ts)
    })
  }

  it('result 留空与缺行都合法；缺 slug 合法；日期前缀 slug 红', () => {
    expect(metaProblemsTs(parseMetaTs(bodies['empty result']).fields)).toEqual([])
    expect(metaProblemsTs(parseMetaTs(bodies['missing result']).fields)).toEqual([])
    expect(metaProblemsTs(parseMetaTs(bodies['no slug']).fields)).toEqual([])
    expect(metaProblemsTs(parseMetaTs(bodies['dated slug']).fields)).toEqual(['slug 字段写剥前缀形式（不带日期前缀——日期住 kickoff 字段）'])
  })
})

// 负例留证 2026-12-25：不可能日期 twin 判绿；引号/注释/frontmatter 两侧 parseMeta 结论相反；坏引号 slug 未回落目录名
//   → BUG-1140 / BUG-1142 / BUG-1159 修复前红，修复后绿。
describe('R8-F7 meta twin parity: calendar dates, scalar parsing and bad-quote slug (BUG-1140,1142,1159)', () => {
  it('BUG-1140：不可能日期与闰年边界在产品面板、catalog 孪生、仓库审计三处同一结论', () => {
    const cases: Array<readonly [string, boolean]> = [
      ['2026-02-30', false], ['2026-13-01', false], ['2026-00-10', false], ['2026-11-00', false],
      ['2024-02-29', true], ['2026-02-29', false], ['2000-02-29', true], ['1900-02-29', false], ['2026-11-20', true],
    ]
    for (const [kickoff, valid] of cases) {
      const body = `slug: foo\nkickoff: ${kickoff}\ntype: decision\nresult: accepted\n`
      const ts = metaProblemsTs(parseMetaTs(body).fields)
      const js = metaProblemsJs(parseMetaTs(body).fields)
      expect(js, kickoff).toEqual(ts)
      expect(validateMeta(body).problems, kickoff).toEqual(ts)
      expect(ts.some(p => p.includes('kickoff')), kickoff).toBe(!valid)
    }
  })

  it('BUG-1142：引号 / 行内注释 / frontmatter / 坏引号四类输入两侧 fields 与 problems 逐字一致', async () => {
    const { parseMeta: parseMetaJs } = await import('../../tools/lib/company/deliverables.ts')
    const docs = [
      'slug: foo\ntype: "decision"\nresult: accepted\n',
      'slug: foo\ntype: decision # 决策\nresult: accepted\n',
      '---\nslug: fm-slug\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\n---\nresult: body-ignored\n',
      '---\nslug: fm\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\n---\n',
      'slug: foo\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\nsummary: |\n  line1\n  type: bogus\n',
      'slug: foo\nkickoff: 2026-11-20\ntype: "decision" trailing\nresult: accepted\n',
      'slug: "alpha\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\n',
      'slug: foo\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\nsummary: Phase #1 release\ntitle: C# SDK\n',
    ]
    for (const body of docs) {
      const tsParsed = parseMetaTs(body)
      const jsParsed = parseMetaJs(body)
      expect([...jsParsed.fields.entries()], body).toEqual([...tsParsed.fields.entries()])
      expect(jsParsed.problems ?? [], body).toEqual(tsParsed.problems ?? [])
      expect(validateMeta(body).problems, body).toEqual([...(tsParsed.problems ?? []), ...metaProblemsTs(tsParsed.fields)])
    }
  })

  it('BUG-1159：坏引号 slug 回落目录名，catalog 孪生不写带引号键', async () => {
    const { deliverableSlug: deliverableSlugTs } = await import('../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts')
    const { deliverableSlug: deliverableSlugJs } = await import('../../tools/lib/company/deliverables-catalog.ts')
    const { parseMeta: parseMetaJs } = await import('../../tools/lib/company/deliverables.ts')
    const { buildDeliverablesCatalog } = await import('../../tools/lib/company/deliverables-catalog.ts')
    const bad = 'slug: "alpha\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\n'
    const parsedTs = parseMetaTs(bad)
    expect(parsedTs.problems ?? []).toContain('slug: unbalanced-quote')
    expect(deliverableSlugTs(parsedTs.fields, 'alpha', parsedTs.problems)).toBe('alpha')
    const parsedJs = parseMetaJs(bad)
    expect(deliverableSlugJs(parsedJs.fields, 'alpha', parsedJs.problems)).toBe('alpha')
    const cat = buildDeliverablesCatalog({
      entries: [{
        root: '.dsh-company/deliverables',
        dir: 'alpha',
        fields: parsedJs.fields,
        problems: parsedJs.problems,
        final: true,
      }],
      ledgerSlugs: new Set<string>(),
      generatedAt: '2026-12-25T00:00:00Z',
    })
    expect(cat.entries[0]?.slug).toBe('alpha')
    expect(JSON.stringify(cat.entries.map(e => e.slug))).not.toContain('\\"alpha')
  })
})

describe('tools/lib/company/yaml-scalar.ts：与产品侧标量判据同口径', () => {
  it('plain/quoted/comment/escape/坏引号分支', () => {
    const ok = (raw: string, value: string): void => {
      expect(yamlScalarOrProblem(raw)).toEqual({ value, problem: null })
    }
    ok('', '')
    ok('# only comment', '')
    ok('plain # trailing', 'plain')
    ok('plain#not-comment', 'plain#not-comment')
    ok('"a\\nb"', 'a\nb')
    ok('"a\\tb"', 'a\tb')
    ok('"a\\"b"', 'a"b')
    ok("'it''s'", "it's")
    ok('"\\x41"', 'A')
    ok('"\\u0041"', 'A')
    ok('"\\U00000041"', 'A')
    ok('"a" # note', 'a')
    expect(yamlScalarOrProblem('"abc')).toEqual({ value: '"abc', problem: 'unbalanced-quote' })
    expect(yamlScalarOrProblem("'abc")).toEqual({ value: "'abc", problem: 'unbalanced-quote' })
    expect(yamlScalarOrProblem('"abc" x')).toEqual({ value: 'abc', problem: 'trailing-after-quote' })
    expect(yamlScalarOrProblem('"abc"#no-space')).toEqual({ value: 'abc', problem: 'trailing-after-quote' })
    expect(yamlScalarOrProblem('"\\q"').problem).toBe('invalid-escape')
    expect(yamlScalarOrProblem('"\\x4"').problem).toBe('invalid-escape')
    expect(yamlScalarOrProblem('"\\uD800"').problem).toBe('invalid-escape')
    expect(yamlScalarOrProblem('"\\U00110000"').problem).toBe('invalid-escape')
  })
})
