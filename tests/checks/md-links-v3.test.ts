// 状态：常驻
// 何时跑：改 md-links 的公司文档发现面，或公司状态 v3 迁移时；`pnpm test:checks`。
//
// 证明什么：md-links 扫 v3 `company-workspace/.dsh-company/kb`；该目录里的断链会红；
//   旧 `company-workspace/kb` 路径不再被当成公司文档源。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { run } from '../../checks/gates/md-links.ts'

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'md-links-v3-'))
  writeFileSync(join(root, 'README.md'), '# root\n')
  return root
}

function writeDoc(root: string, rel: string, body: string): void {
  const file = join(root, rel)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, body)
}

function runGate(root: string): { ok: string[]; fail: string[] } {
  const events = { ok: [] as string[], fail: [] as string[] }
  run({
    root,
    ok: message => events.ok.push(message),
    fail: (name, detail) => events.fail.push(`${name}: ${detail}`),
  })
  return events
}

test('v3 company kb 里的断链会红', () => {
  const root = makeRoot()
  try {
    writeDoc(root, 'company-workspace/.dsh-company/kb/org.md', '[broken](missing.md)\n')
    const events = runGate(root)
    expect(events.ok).toEqual([])
    expect(events.fail).toHaveLength(1)
    expect(events.fail[0]).toContain('company-workspace/.dsh-company/kb/org.md')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('旧 company-workspace/kb 不再被扫描：旧断链不红', () => {
  const root = makeRoot()
  try {
    writeDoc(root, 'company-workspace/kb/org.md', '[broken](missing.md)\n')
    const events = runGate(root)
    expect(events.fail).toEqual([])
    expect(events.ok).toHaveLength(1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
