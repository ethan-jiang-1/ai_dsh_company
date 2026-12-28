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
      bug: 'BUG-1217',
      test: 'tests/demo/demo.spec.ts',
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

  it('负向：缺负例留证 / 错 testTitle / 双通道 / 非法 kind / 空 proof → guard-red-record 红', () => {
    const cases: Array<[string, FixtureOptions]> = [
      ['no red record', { comment: false }],
      ['wrong title', { entryTitle: 'not the title' }],
      ['dual channel', { title: 'BUG-1217 covers history bound' }],
      ['bad kind', { kind: 'vibes' }],
      ['empty proof', { proof: '   ' }],
    ]
    for (const [label, opts] of cases) {
      const root = fixture(opts)
      try {
        expect(guardProblems(root).join('\n'), label).toMatch(/guard-red-record/)
      } finally { rmSync(root, { recursive: true, force: true }) }
    }
  })
})
