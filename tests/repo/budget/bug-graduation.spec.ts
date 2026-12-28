import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { coverageReport, readGraduation, testTitleIndex, validateGraduation } from '../../../tools/lib/repo/bug-coverage.ts'

interface FixtureOptions {
  readonly kind?: string
  readonly proof?: string
  readonly testTitle?: string
}

function fixture(opts: FixtureOptions = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'bug-graduation-'))
  for (const rel of [
    'tests/demo/demo.spec.ts',
    'checks/lib/bug-graduation.json',
    '_backlog/_archive/fixed_bugs/BUG-1217-demo.md',
  ]) mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, 'tests/demo/demo.spec.ts'), "// 负例留证 2026-12-28：… BUG-1217 …\nit('covers history bound', () => {})\n")
  writeFileSync(join(root, 'checks/lib/bug-graduation.json'), JSON.stringify({
    schemaVersion: 1,
    entries: [{
      bug: 'BUG-1217',
      test: 'tests/demo/demo.spec.ts',
      testTitle: opts.testTitle ?? 'covers history bound',
      kind: opts.kind ?? 'property',
      proof: opts.proof ?? 'property test covers the bound',
    }],
  }))
  writeFileSync(join(root, '_backlog/_archive/fixed_bugs/BUG-1217-demo.md'), '---\nstatus: 已修\nopened: 2026-12-28\n---\n\n# demo\n')
  return root
}

describe('bug graduation ledger coverage', () => {
  it('正向：标题无 BUG-nnn 的测试经 graduation 记录计入 covered', () => {
    const root = fixture()
    try {
      const report = coverageReport(root)
      expect(report.total).toBe(1)
      expect(report.covered.map(b => b.id)).toEqual(['1217'])
      expect(report.covered[0]?.guards).toEqual(['tests/demo/demo.spec.ts'])
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('负向：未通过 validateGraduation 的 entry 不计入 covered', () => {
    for (const [label, opts] of [
      ['bad kind', { kind: 'vibes' }],
      ['empty proof', { proof: '   ' }],
      ['wrong title', { testTitle: 'nope' }],
    ] as const) {
      const root = fixture(opts)
      try {
        expect(validateGraduation(root).problems.length, label).toBeGreaterThan(0)
        expect(coverageReport(root).covered, label).toEqual([])
      } finally { rmSync(root, { recursive: true, force: true }) }
    }
  })

  it('readGraduation 缺文件返回空；非法 JSON / null entry 返回 problems；testTitleIndex 收标题', () => {
    const root = mkdtempSync(join(tmpdir(), 'bug-graduation-'))
    try {
      expect(readGraduation(root)).toEqual({ entries: [], problems: [] })
      mkdirSync(join(root, 'checks/lib'), { recursive: true })
      writeFileSync(join(root, 'checks/lib/bug-graduation.json'), '{not json')
      expect(readGraduation(root).problems.length).toBeGreaterThan(0)
      writeFileSync(join(root, 'checks/lib/bug-graduation.json'), JSON.stringify({ schemaVersion: 1, entries: [null] }))
      expect(readGraduation(root).problems.length).toBeGreaterThan(0)
      expect(validateGraduation(root).valid).toEqual([])
      mkdirSync(join(root, 'tests/demo'), { recursive: true })
      writeFileSync(join(root, 'tests/demo/demo.spec.ts'), "it('a title', () => {})\n")
      expect(testTitleIndex(root).get('tests/demo/demo.spec.ts')?.has('a title')).toBe(true)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})
