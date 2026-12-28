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

describe('bug graduation — error paths（coverage-ratchet）', () => {
  const BASE = { bug: 'BUG-1217', test: 'tests/demo/demo.spec.ts', testTitle: 'covers history bound', kind: 'property', proof: 'property test' }
  const setEntry = (root: string, patch: Record<string, string>): void => {
    writeFileSync(join(root, 'checks/lib/bug-graduation.json'), JSON.stringify({ schemaVersion: 1, entries: [{ ...BASE, ...patch }] }))
  }
  const problemOf = (root: string): string => validateGraduation(root).problems.join('\n')

  it('readGraduation：缺 entries 数组 / schemaVersion≠1 / entry 缺字段 都报 problems', () => {
    const root = mkdtempSync(join(tmpdir(), 'bug-graduation-'))
    try {
      mkdirSync(join(root, 'checks/lib'), { recursive: true })
      const json = join(root, 'checks/lib/bug-graduation.json')
      writeFileSync(json, JSON.stringify({ schemaVersion: 1 }))
      expect(readGraduation(root).problems.length).toBeGreaterThan(0)
      writeFileSync(json, JSON.stringify({ schemaVersion: 2, entries: [] }))
      expect(readGraduation(root).problems.join('\n')).toContain('schemaVersion')
      writeFileSync(json, JSON.stringify({ schemaVersion: 1, entries: [{ bug: 'BUG-1217' }] }))
      expect(readGraduation(root).problems.join('\n')).toContain('缺字符串字段')
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('validateGraduation：tests 缺失 / 非 BUG 号 / 悬空 / test 不在 tests 下', () => {
    let root = fixture()
    try {
      rmSync(join(root, 'tests'), { recursive: true, force: true })
      expect(problemOf(root)).toContain('tests/ 不存在')
    } finally { rmSync(root, { recursive: true, force: true }) }

    root = fixture()
    try {
      setEntry(root, { bug: 'BUG-abc' })
      expect(problemOf(root)).toContain('不是合法 BUG 号')
      setEntry(root, { bug: 'BUG-9999' })
      expect(problemOf(root)).toContain('悬空')
      setEntry(root, { test: 'src/demo.spec.ts' })
      expect(problemOf(root)).toContain('必须在 tests/ 下')
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('validateGraduation：双通道 / 缺 // 负例留证 / tests 判定', () => {
    let root = fixture()
    try {
      writeFileSync(join(root, 'tests/demo/guard.spec.ts'), "it('BUG-1217 已有标题守卫', () => {})\n")
      expect(problemOf(root)).toContain('双通道')
    } finally { rmSync(root, { recursive: true, force: true }) }

    root = fixture()
    try {
      writeFileSync(join(root, 'tests/demo/demo.spec.ts'), "it('covers history bound', () => {})\n")
      expect(problemOf(root)).toContain('负例留证')
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('validateGraduation：fixedBugs 抛错（坏 ledger）→ problem 而不是崩', () => {
    const root = fixture()
    try {
      mkdirSync(join(root, '_backlog/_archive'), { recursive: true })
      writeFileSync(join(root, '_backlog/_archive/ledger.json'), '{not-json')
      expect(problemOf(root)).toContain('无法读取已修卡')
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})
