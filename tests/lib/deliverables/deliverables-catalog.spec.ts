/**
 * 成品目录的纯函数（2026-11-15，src↔tests 目录对齐卡：src/lib/deliverables/ 的测试家）。
 *
 * 判据：`meta.md` 的 `字段: 值` 行（中英文冒号都认、首现优先、events 累加、坏行忽略）；
 * 目录名去日期前缀成 slug；路径归一成工作区相对正斜杠；文件地址段级 encode 且保留盘符冒号。
 * 为什么这条 spec 存在：`tests/lib/deliverables/` 要与 `src/lib/deliverables/` 同名——目录对齐
 * 不能靠 `.gitkeep` 占位，得有一条真断言。
 * 不证明：生成器 `tools/repo/deliverables-index.ts` 的产物形状（那在 tests/tools）。
 */
// 负例留证 2026-12-04：BUG-502 —— parseMeta 改回 bare split('\n') 时，HTML 注释与围栏内的示例字段污染 real slug/result 令本用例红；改用 scanDocumentDetailed 后绿。
import { describe, expect, it } from 'vitest'
import { parseMeta, slugFromDirName, normalizeRel } from '../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import { sessionFileAddress } from '../../../packages/company-pack/src/lib/deliverables/deliverables-address.ts'

describe('成品目录：meta 解析与路径归一', () => {
  it('中英文冒号都认，首现优先，坏行忽略', () => {
    const meta = parseMeta('type: decision\ntype: production\n标题：周报\n这行没有冒号\n\n结果: accepted')
    expect(meta.fields.get('type')).toBe('decision')
    expect(meta.fields.get('标题')).toBe('周报')
    expect(meta.fields.get('结果')).toBe('accepted')
  })

  it('events 累加且不占字段位', () => {
    const meta = parseMeta('events: kickoff\nkicker: x\nevents: review\n')
    expect(meta.events).toEqual(['kickoff', 'review'])
    expect(meta.fields.has('events')).toBe(false)
  })

  it('目录名去日期前缀；无前缀原样保留', () => {
    expect(slugFromDirName('2026-10-24-coding-harness-v2')).toBe('coding-harness-v2')
    expect(slugFromDirName('adhoc')).toBe('adhoc')
  })

  it('路径归一：反斜杠、开头 ./、重复斜杠', () => {
    expect(normalizeRel('.\\drafts\\\\mrd.md')).toBe('drafts/mrd.md')
    expect(normalizeRel('./a//b.md')).toBe('a/b.md')
  })

  it('文件地址段级 encode，保留盘符冒号', () => {
    expect(sessionFileAddress('s1', 'drafts/a b#c.md')).toBe('dsh-resource://file/session/s1/drafts/a%20b%23c.md')
    expect(sessionFileAddress('s1', 'C:\\work\\x.md')).toBe('dsh-resource://file/session/s1/C:/work/x.md')
  })

  it('忽略 HTML 注释与代码围栏里的示例字段（BUG-502）', () => {
    const text = [
      '<!--',
      'slug: old',
      'result: deferred',
      'events: fake',
      '-->',
      '```yaml',
      'slug: fenced',
      'type: diagnostic',
      '```',
      'slug: real',
      'type: production',
      'result: accepted',
      'events: real-event',
    ].join('\n')
    const meta = parseMeta(text)
    expect(meta.fields.get('slug')).toBe('real')
    expect(meta.fields.get('type')).toBe('production')
    expect(meta.fields.get('result')).toBe('accepted')
    expect(meta.events).toEqual(['real-event'])
  })
})

// 负例留证 2026-12-23：BUG-1068 —— parseMeta 调有损 yamlScalar 截断 #1 并清空带尾随文本的引号值。
describe('BUG-1068：parseMeta 保留 # 文本且不静默清空非法引号值', () => {
  it('BUG-1068：Phase #1 release / C# SDK / "hello" trailing 不再被静默截断或置空，结构化字段仍剥 # 注释', () => {
    const meta = parseMeta('type: decision # 决策\nkickoff: 2026-12-23 # 启动日\nresult: # 待定\nsummary: Phase #1 release\ntitle: C# SDK\nquoted: "hello" trailing')
    expect(meta.fields.get('type')).toBe('decision')
    expect(meta.fields.get('kickoff')).toBe('2026-12-23')
    expect(meta.fields.get('result')).toBe('')
    expect(meta.fields.get('summary')).toBe('Phase #1 release')
    expect(meta.fields.get('title')).toBe('C# SDK')
    expect(meta.fields.get('quoted')).not.toBe('')
    expect(meta.problems).toEqual(['quoted: trailing-after-quote'])
  })
})

// 负例留证 2026-12-27：ledgered 直接用 ledgerSlugs.has(slug) → 日期前缀 slug 对不上基名台账行，BUG-1188 用例红；基名双向匹配后绿。BUG-1188
// 负例留证 2026-12-27：parseMeta 只认行首字段 → 列表式 meta（- 字段: 值）解析 0 字段，BUG-1205 用例红；剥列表标记 + 旧词映射后绿。BUG-1205
describe('BUG-1188 / BUG-1205：台账基名匹配与列表式 meta', () => {
  it('BUG-1188：日期前缀 slug 用基名匹配 ledger → ledgered true；无基名匹配仍 false；反向也匹配', async () => {
    const { buildDeliverablesCatalog, ledgerHasSlug } = await import('../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts')
    const fields = (slug: string) => new Map<string, string>([['slug', slug], ['kickoff', '2026-11-05'], ['type', 'decision'], ['summary', 's']])
    const catalog = buildDeliverablesCatalog({
      entries: [
        { root: '.dsh-company/deliverables', dir: '2026-11-05-reconciliation-product', fields: fields('2026-11-05-reconciliation-product'), final: true },
        { root: '.dsh-company/deliverables', dir: '2026-11-06-not-in-ledger', fields: fields('2026-11-06-not-in-ledger'), final: true },
      ],
      ledgerSlugs: new Set(['reconciliation-product']),
      generatedAt: '2026-12-27T00:00:00Z',
    })
    const bySlug = new Map(catalog.entries.map(entry => [entry.slug, entry]))
    expect(bySlug.get('2026-11-05-reconciliation-product')?.ledgered).toBe(true)
    expect(bySlug.get('2026-11-06-not-in-ledger')?.ledgered).toBe(false)
    expect(catalog.counts.unledgered).toBe(1)
    expect(ledgerHasSlug(new Set(['2026-11-05-foo']), 'foo')).toBe(true)
    expect(ledgerHasSlug(new Set(['foo']), 'bar')).toBe(false)
  })

  it('BUG-1205：列表式 meta 解析出字段，启动日期/产品类型 legacy 词可读，且 tools 孪生同判据', async () => {
    const { metaFieldOf, metaProblemsOf } = await import('../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts')
    const { parseMeta: parseMetaTools } = await import('../../../tools/lib/company/deliverables.ts')
    const body = [
      '# meta',
      '',
      '- 事项: MindsLeap 心智悦动融资 BP',
      '- slug: mindsleap-fundraising-bp',
      '- 启动日期: 2026-12-08',
      '- 产品类型: 不适用（对外融资材料，非产品定义件）',
      '- 一句话结论: 主线收敛为「AI 原生组织转型的产业化交付网络」',
    ].join('\n')
    const meta = parseMeta(body)
    expect(meta.fields.size).toBeGreaterThan(0)
    expect(meta.fields.get('slug')).toBe('mindsleap-fundraising-bp')
    expect(metaFieldOf(meta.fields, 'kickoff')).toBe('2026-12-08')
    // 盲审 blocker：产品类型 是独立字段（motion-product-type），不是动议分型 type——不得制造假的 type 词表问题。
    expect(metaFieldOf(meta.fields, 'type')).toBe('')
    expect(metaProblemsOf(meta.fields).some(problem => problem.includes('不在词表'))).toBe(false)
    expect(metaFieldOf(meta.fields, 'summary')).toContain('主线收敛为')
    // 负控：产品类型: business-software 不产生「type 不在词表」的假问题
    const pt = parseMeta('kickoff: 2026-12-08\n产品类型: business-software\nsummary: s\n')
    expect(metaFieldOf(pt.fields, 'type')).toBe('')
    expect(metaProblemsOf(pt.fields).some(problem => problem.includes('不在词表'))).toBe(false)
    // 两侧 parseMeta 对列表式同判据（字段逐字相同）
    const toolsMeta = parseMetaTools(body)
    expect([...toolsMeta.fields.entries()]).toEqual([...meta.fields.entries()])
    // 正常 line 解析不受影响
    expect(parseMeta('kickoff: 2026-12-08\ntype: decision\n').fields.get('type')).toBe('decision')
    expect(metaProblemsOf(parseMeta('kickoff: 2026-12-08\ntype: decision\n').fields)).toEqual([])
    expect(parseMeta('events:\nevents: ok-event\n').events).toEqual(['ok-event'])
  })

  it('UX-04：extractDeliverableTitle 跳过 frontmatter/围栏并剥离行内 Markdown', async () => {
    const { extractDeliverableTitle } = await import('../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts')
    const md = [
      '---',
      'slug: demo',
      '# frontmatter fake heading',
      '---',
      '```md',
      '# fenced fake heading',
      '```',
      '',
      '# **核心方案**与[路线图](https://example.com) `v2`',
    ].join('\n')
    expect(extractDeliverableTitle(md)).toBe('核心方案与路线图 v2')
    expect(extractDeliverableTitle('   \n')).toBeUndefined()
    expect(extractDeliverableTitle('# ** **')).toBeUndefined()
    expect(extractDeliverableTitle(`# ${'x'.repeat(121)}`)).toBe(`${'x'.repeat(119)}…`)
  })
})
