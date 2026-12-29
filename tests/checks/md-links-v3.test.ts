// 状态：常驻
// 何时跑：改 md-links 的公司文档发现面，或公司状态 v3 迁移时；`pnpm test:checks`。
//
// 证明什么：md-links 扫 v3 `company-workspace/.dsh-company/kb`；该目录里的断链会红；
//   旧 `company-workspace/kb` 路径不再被当成公司文档源。
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { run } from '../../checks/gates/md-links.ts'

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'md-links-v3-'))
  execFileSync('git', ['init', '-q'], { cwd: root })
  writeFileSync(join(root, 'README.md'), '# root\n')
  mkdirSync(join(root, 'checks/gates/lib'), { recursive: true })
  writeFileSync(join(root, 'checks/gates/lib/link-debt.json'), '{"moved":0,"live":0}\n')
  return root
}

function writeDoc(root: string, rel: string, body: string): void {
  const file = join(root, rel)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, body)
}

function runGate(root: string, withWarn = false): { ok: string[]; fail: string[]; warn: string[] } {
  const events = { ok: [] as string[], fail: [] as string[], warn: [] as string[] }
  const base = {
    root,
    ok: (message: string) => events.ok.push(message),
    fail: (name: string, detail: string) => events.fail.push(`${name}: ${detail}`),
  }
  if (withWarn) run({ ...base, warn: (name, detail) => events.warn.push(`${name}: ${detail}`) })
  else run(base)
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

test('有 warn 通道时，公司盘断链只 WARN，不阻塞仓库链接门禁', () => {
  const root = makeRoot()
  try {
    writeDoc(root, 'company-workspace/.dsh-company/kb/org.md', '[broken](missing.md)\n')
    const events = runGate(root, true)
    expect(events.fail).toEqual([])
    expect(events.warn).toHaveLength(1)
    expect(events.ok).toHaveLength(1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
