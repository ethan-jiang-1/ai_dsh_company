import { describe, expect, it } from 'vitest'
import { buildGolden, compareGolden, firstTextDiff, goldenProblems, normalizeText, refreshFlagProblems } from '../../checks/lib/ui-expected.ts'

// 六维提分 D5：UI 金样纯逻辑（门禁与 ui-scene-smoke 共用；真页面车道另验）。
describe('UI 金样：归一化、构造与比较', () => {
  it('归一化折叠空白、去零宽与首尾，并折叠目录生成时间戳', () => {
    expect(normalizeText('  等\u200b你\n\n处理  ')).toBe('等你 处理')
    expect(normalizeText('静态索引 · 生成于 2026-11-26 12:16 UTC')).toBe('静态索引 · 生成于 <UTC>')
    expect(normalizeText('静态索引 · 生成于 2026-11-26 12:16（世界时）')).toBe('静态索引 · 生成于 <UTC>')
    expect(normalizeText(undefined)).toBe('')
  })

  it('构造金样按目录顺序、不含时间戳', () => {
    const golden = buildGolden({ catalog: ['待办', '看板'], tabTexts: { 待办: '  a\n b ', 看板: 'c' } })
    expect(golden).toEqual({ schema: 1, scene: 'company-shell', catalog: ['待办', '看板'], tabs: { 待办: 'a b', 看板: 'c' } })
  })

  it('比较：目录变化单独报，文本差异逐页签报', () => {
    const golden = buildGolden({ catalog: ['待办', '看板'], tabTexts: { 待办: 'a', 看板: 'b' } })
    const same = compareGolden(golden, { catalog: ['待办', '看板'], tabTexts: { 待办: ' a ', 看板: 'b' } })
    expect(same).toEqual({ catalogProblems: [], tabProblems: [] })
    const changed = compareGolden(golden, { catalog: ['待办', '看板'], tabTexts: { 待办: 'a2', 看板: 'b' } })
    expect(changed.catalogProblems).toEqual([])
    expect(changed.tabProblems).toEqual([{ tab: '待办', expected: 'a', actual: 'a2' }])
    const removed = compareGolden(golden, { catalog: ['待办'], tabTexts: { 待办: 'a' } })
    expect(removed.catalogProblems[0]).toContain('页签目录变了')
  })

  it('金样形状：schema/scene 错、空文本、多余页签都报', () => {
    expect(goldenProblems(null, ['待办'])).toEqual(['金样不是对象'])
    const problems = goldenProblems({ schema: 2, scene: 'x', catalog: [], tabs: { 多出来: 'x' } }, ['待办'])
    expect(problems.join('\n')).toContain('schema 应为 1')
    expect(problems.join('\n')).toContain('scene 应为 company-shell')
    expect(problems.join('\n')).toContain('页签「待办」的金样文本为空')
    expect(problems.join('\n')).toContain('金样含注册面没有的页签：多出来')
  })

  it('首差片段带上下文（失败信息可读）', () => {
    const diff = firstTextDiff('AAA-BBB-CCC', 'AAA-XBB-CCC')
    expect(diff.at).toBe(4)
    expect(diff.expected).toContain('AAA-BBB')
    expect(diff.actual).toContain('AAA-XBB')
  })
})

describe('BUG-1138 UI golden content invariants', () => {
  // 负例留证 2026-12-24：把金样各页签文本改成占位短串 "x" → BUG-1138 修复前 goldenProblems 返回 [] 假绿，修复后必报错。
  it('BUG-1138：占位短串或全同文本金样必须被 goldenProblems 拒绝', () => {
    const catalog = ['作战室', '档案室']
    const gutted = { schema: 1, scene: 'company-shell', catalog, tabs: { 作战室: 'x', 档案室: 'x' } }
    expect(goldenProblems(gutted, catalog).length).toBeGreaterThan(0)

    const realShape = {
      schema: 1,
      scene: 'company-shell',
      catalog,
      tabs: {
        作战室: '公司作战室 '.repeat(8) + '任务与边界摘要信息充足展示',
        档案室: '交付物档案目录 '.repeat(4) + '成品清单与状态索引',
      },
    }
    expect(goldenProblems(realShape, catalog)).toEqual([])
  })
})


// 2026-12-25 覆盖率补齐：refreshFlagProblems 的 package.json 解析失败分支（RE-51）。
describe('refreshFlagProblems（RE-51）', () => {
  it('package.json 不可解析必须报问题，不得放行自动刷新锁', () => {
    expect(refreshFlagProblems([{ rel: 'package.json', text: '{not json' }])).toEqual([
      'package.json 不可解析，refresh-lock 拒绝放行',
    ])
  })
})
