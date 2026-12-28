import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { run as guardRun } from '../../checks/gates/guard-red-record.ts'

interface FixtureOptions {
  readonly comment?: boolean
  readonly title?: string
  readonly entryTitle?: string
  readonly kind?: string
  readonly proof?: string
  readonly bug?: string
  readonly test?: string
}

function fixture(opts: FixtureOptions = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'bug-graduation-guard-'))
  const title = opts.title ?? 'covers history bound'
  const comment = (opts.comment ?? true) ? '// 负例留证 2026-12-28：… BUG-1217 …\n' : ''
  for (const rel of [
    'tests/demo/demo.spec.ts',
    'checks/lib/bug-graduation.json',
    '_backlog/_archive/fixed_bugs/BUG-1217-demo.md',
  ]) mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, 'tests/demo/demo.spec.ts'), `${comment}it('${title}', () => {})\n`)
  writeFileSync(join(root, 'checks/lib/bug-graduation.json'), JSON.stringify({
    schemaVersion: 1,
    entries: [{
      bug: opts.bug ?? 'BUG-1217',
      test: opts.test ?? 'tests/demo/demo.spec.ts',
      testTitle: opts.entryTitle ?? title,
      kind: opts.kind ?? 'property',
      proof: opts.proof ?? 'property test covers the bound',
    }],
  }))
  writeFileSync(join(root, '_backlog/_archive/fixed_bugs/BUG-1217-demo.md'), '---\nstatus: 已修\nopened: 2026-12-28\n---\n\n# demo\n')
  return root
}

function guardProblems(root: string): string[] {
  const problems: string[] = []
  guardRun({ root, ok: () => {}, fail: (name, detail) => problems.push(`${name}: ${detail}`) })
  return problems
}

describe('bug graduation ledger guard', () => {
  it('正向：graduation-only（标题无 BUG-nnn）也计入 claims，guard 绿', () => {
    const root = fixture()
    try {
      expect(guardProblems(root)).toEqual([])
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('负向：每类非法 graduation 各自命中具体判据', () => {
    const cases: Array<[string, FixtureOptions, RegExp]> = [
      ['no red record', { comment: false }, /缺同款 \/\/ 负例留证 行/],
      ['wrong title', { entryTitle: 'not the title' }, /testTitle 不存在于/],
      ['dual channel', { title: 'BUG-1217 covers history bound' }, /双通道/],
      ['bad kind', { kind: 'vibes' }, /kind 非法/],
      ['empty proof', { proof: '   ' }, /proof 为空/],
      ['missing test file', { test: 'tests/demo/missing.spec.ts' }, /testTitle 不存在于/],
      ['dangling bug', { bug: 'BUG-9999' }, /悬空/],
      ['test outside tests/', { test: 'checks/demo.spec.ts' }, /test 必须在 tests\/ 下/],
    ]
    for (const [label, opts, expected] of cases) {
      const root = fixture(opts)
      try {
        expect(guardProblems(root).join('\n'), label).toMatch(expected)
      } finally { rmSync(root, { recursive: true, force: true }) }
    }
  })

  it('负向：畸形账本（null entry / schemaVersion 错）→ 红且不崩', () => {
    const root = fixture()
    try {
      writeFileSync(join(root, 'checks/lib/bug-graduation.json'), JSON.stringify({ schemaVersion: 1, entries: [null] }))
      expect(guardProblems(root).join('\n')).toMatch(/entry 必须是对象/)
      writeFileSync(join(root, 'checks/lib/bug-graduation.json'), JSON.stringify({ schemaVersion: 2, entries: [] }))
      expect(guardProblems(root).join('\n')).toMatch(/schemaVersion 须为 1/)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})

describe('bug graduation guard when tests/ is missing', () => {
  it('tests/ 不存在时不抛异常，返回红问题', () => {
    const root = mkdtempSync(join(tmpdir(), 'bug-graduation-notests-'))
    try {
      mkdirSync(join(root, 'checks/lib'), { recursive: true })
      writeFileSync(join(root, 'checks/lib/bug-graduation.json'), JSON.stringify({ schemaVersion: 1, entries: [{ bug: 'BUG-1217', test: 'tests/demo/demo.spec.ts', testTitle: 't', kind: 'property', proof: 'p' }] }))
      expect(guardProblems(root).join('\n')).toMatch(/tests\/ 不存在|guard-red-record/)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})
