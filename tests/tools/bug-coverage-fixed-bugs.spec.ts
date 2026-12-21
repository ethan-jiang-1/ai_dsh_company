/**
 * `fixedBugs()` 的读取口径（2026-11-22）：`fixed_bugs/` 也住「撤回/非缺陷」卡（`status: 已结`），
 * 它们不该被当成「需要具名守卫的已修卡」——目录位置不等于状态。这条判据钉住「按 status 过滤」。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bugGuards, coverageReport, fixedBugs, renderCoverage } from '../../tools/lib/repo/bug-coverage.ts'

function card(status: string, opened = '2026-11-20'): string {
  return ['---', `status: ${status}`, 'severity: P2', `opened: ${opened}`, '---', '', '# BUG-999：示例', ''].join('\n')
}

describe('fixedBugs：目录里有撤回卡时只收「已修」', () => {
  it('已修卡收入 / 已结（撤回）卡排除', () => {
    const root = mkdtempSync(join(tmpdir(), 'bugcov-'))
    try {
      const dir = join(root, '_backlog/_archive/fixed_bugs')
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'BUG-901-real-fix.md'), card('已修'))
      writeFileSync(join(dir, 'BUG-902-retracted.md'), card('已结'))
      // 无 frontmatter 的卡：status 取不到 ⇒ 不进「已修」清单
      writeFileSync(join(dir, 'BUG-903-no-frontmatter.md'), '# BUG-903：裸卡\n')
      // opened 不是 YYYY-MM-DD：仍收入，但 opened 记「—」（不给下游一个假日期）
      writeFileSync(join(dir, 'BUG-904-bad-opened.md'), card('已修', '昨天'))
      const bugs = fixedBugs(root)
      expect(bugs.map(bug => bug.id)).toEqual(['901', '904'])
      expect(bugs[0]?.opened).toBe('2026-11-20')
      expect(bugs[1]?.opened).toBe('—')
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('去行号与头扫描：增删注释行号位移及 >2KB 头部均不引起产物抖动或丢卡（Issue 3）', () => {
    const root = mkdtempSync(join(tmpdir(), 'bugcov-stable-'))
    try {
      const dir = join(root, '_backlog/_archive/fixed_bugs')
      mkdirSync(dir, { recursive: true })
      const longFrontmatter = `note: ${'x'.repeat(2200)}`
      writeFileSync(
        join(dir, 'BUG-901-long-header.md'),
        ['---', 'status: 已修', 'severity: P2', 'opened: 2026-11-20', longFrontmatter, '---', '', '# BUG-901：长头', ''].join('\n'),
      )
      const specDir = join(root, 'tests/unit')
      mkdirSync(specDir, { recursive: true })
      const specPath = join(specDir, 'demo.spec.ts')
      const baseSpec = [
        "import { it } from 'vitest'",
        "it('守卫 1（BUG-901）', () => {})",
        "it('守卫 2（BUG-901）', () => {})",
      ].join('\n')
      writeFileSync(specPath, baseSpec)

      const firstModel = coverageReport(root)
      const firstMd = renderCoverage(firstModel)
      expect(firstModel.rows[0]?.title).toBe('BUG-901：长头')
      expect(firstModel.covered[0]?.guards).toEqual(['tests/unit/demo.spec.ts'])
      expect(firstMd).not.toContain('.spec.ts:')

      // 在测试上方插入 10 行注释导致行号位移，渲染产物须 100% 字节相等
      writeFileSync(specPath, `${Array.from({ length: 10 }, (_, i) => `// shift ${String(i)}`).join('\n')}\n${baseSpec}`)
      const shiftedMd = renderCoverage(coverageReport(root))
      expect(shiftedMd).toBe(firstMd)

      // H1 跨过 2KB 边界 + 2KB 内无换行均安全回落读取完整标题
      const straddlePrefix = ['---', 'status: 已修', 'severity: P2', 'opened: 2026-11-20', `pad: ${'a'.repeat(1985)}`, '---', ''].join('\n')
      writeFileSync(
        join(dir, 'BUG-902-straddle-h1.md'),
        `${straddlePrefix}# BUG-902：跨两千字节完整标题后缀\n`,
      )
      writeFileSync(join(dir, 'BUG-903-no-newline.md'), 'x'.repeat(2200))
      const boundaryBugs = fixedBugs(root)
      expect(boundaryBugs.find(b => b.id === '902')?.title).toBe('BUG-902：跨两千字节完整标题后缀')
      expect(boundaryBugs.some(b => b.id === '903')).toBe(false)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('4 位编号（1000+）与 3 位编号按数值排序且具名守卫精确匹配', () => {
    const root = mkdtempSync(join(tmpdir(), 'bugcov-4digit-'))
    try {
      const dir = join(root, '_backlog/_archive/fixed_bugs')
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'BUG-100-old.md'), card('已修', '2026-12-20'))
      writeFileSync(join(dir, 'BUG-998-uncovered3.md'), card('已修', '2026-12-20'))
      writeFileSync(join(dir, 'BUG-999-last3.md'), card('已修', '2026-12-20'))
      writeFileSync(join(dir, 'BUG-1000-first4.md'), card('已修', '2026-12-20'))
      writeFileSync(join(dir, 'BUG-1001-uncovered4.md'), card('已修', '2026-12-20'))
      const specDir = join(root, 'tests/unit')
      mkdirSync(specDir, { recursive: true })
      writeFileSync(
        join(specDir, 'four.spec.ts'),
        [
          "import { it } from 'vitest'",
          "it('guards BUG-999 and BUG-1000', () => {})",
        ].join('\n'),
      )

      const bugs = fixedBugs(root)
      expect(bugs.map(bug => bug.id)).toEqual(['100', '998', '999', '1000', '1001'])

      const model = coverageReport(root)
      expect(model.covered.map(bug => bug.id)).toEqual(['999', '1000'])
      expect(model.uncovered.map(bug => bug.id)).toEqual(['100', '998', '1001'])
      expect(model.byGuard[0]?.bugs).toEqual(['999', '1000'])

      const md = renderCoverage(model)
      const idx1001 = md.indexOf('| 1001 | 2026-12-20 |')
      const idx998 = md.indexOf('| 998 | 2026-12-20 |')
      expect(idx1001).toBeGreaterThan(-1)
      expect(idx998).toBeGreaterThan(idx1001)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-12-21：BUG-895 —— bugGuards 只按单行扫 it/test/describe，多行 it( 与嵌套 .each(...) 的守卫声明漏检。
describe('BUG-895：多行 it / 嵌套 each 的守卫声明', () => {
  it('BUG-895：多行 it( 与 it.each(cases.map(...)) 里的 BUG 号都能扫到', () => {
    const root = mkdtempSync(join(tmpdir(), 'bugcov-895-'))
    try {
      mkdirSync(join(root, 'tests/x'), { recursive: true })
      writeFileSync(join(root, 'tests/x/multi.spec.ts'), [
        'it(',
        "  'BUG-121 multiline title',",
        '  () => { expect(1).toBe(1) }',
        ')',
        "it.each(cases.map(c => c))('BUG-122 each nested', () => {})",
        "it.each([[1],[2]])('BUG-123 each plain', () => {})",
        '',
      ].join('\n'))
      const guards = bugGuards(root)
      expect(guards.get('121')).toBeDefined()
      expect(guards.get('122')).toBeDefined()
      expect(guards.get('123')).toBeDefined()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
