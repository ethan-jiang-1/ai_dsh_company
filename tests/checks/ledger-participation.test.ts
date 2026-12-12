// 状态：常驻
// 何时跑：改 ledger-participation 的台账路径/口径，或公司状态 v3 迁移时；`pnpm test:checks`。
//
// 证明什么：门禁读的是 v3 `<workspace>/.dsh-company/kb/motion-ledger.md`；合法行 PASS、非规范序 FAIL、
//   台账缺席走正式 SKIP；旧 `company-workspace/kb` 的坏数据不再被读。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { run } from '../../checks/gates/ledger-participation.ts'

const LEDGER_REL = 'company-workspace/.dsh-company/kb/motion-ledger.md'

function makeRoot(): string {
  return mkdtempSync(join(tmpdir(), 'ledger-participation-'))
}

function writeLedger(root: string, rel: string, participation: string): void {
  const file = join(root, rel)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, [
    '| slug | date | title | 参与 | notes |',
    '|---|---|---|---|---|',
    `| m1 | 2026-12-12 | 测试 | ${participation} | — |`,
    '',
  ].join('\n'))
}

function runGate(root: string): { ok: string[]; fail: string[]; skip: string[] } {
  const events = { ok: [] as string[], fail: [] as string[], skip: [] as string[] }
  run({
    root,
    ok: message => events.ok.push(message),
    fail: (name, detail) => events.fail.push(`${name}: ${detail}`),
    skip: (name, reason) => events.skip.push(`${name}: ${reason}`),
  })
  return events
}

test('v3 台账：合法参与列 PASS，且审计的是 .dsh-company 路径', () => {
  const root = makeRoot()
  try {
    writeLedger(root, LEDGER_REL, 'CEO+VP-Eng')
    const events = runGate(root)
    expect(events.fail).toEqual([])
    expect(events.skip).toEqual([])
    expect(events.ok).toHaveLength(1)
    expect(events.ok[0]).toContain('×1')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('v3 台账：非规范顺序 FAIL 并点名应为规范序', () => {
  const root = makeRoot()
  try {
    writeLedger(root, LEDGER_REL, 'COO+CEO')
    const events = runGate(root)
    expect(events.ok).toEqual([])
    expect(events.fail).toHaveLength(1)
    expect(events.fail[0]).toContain('非规范')
    expect(events.fail[0]).toContain('CEO+COO')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('台账缺席：走正式 SKIP，不把空当 PASS', () => {
  const root = makeRoot()
  try {
    const events = runGate(root)
    expect(events.ok).toEqual([])
    expect(events.fail).toEqual([])
    expect(events.skip).toHaveLength(1)
    expect(events.skip[0]).toContain('.dsh-company')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('旧 company-workspace/kb 路径不再被读：旧坏数据 + v3 好数据仍 PASS', () => {
  const root = makeRoot()
  try {
    writeLedger(root, 'company-workspace/kb/motion-ledger.md', 'COO+CEO')
    writeLedger(root, LEDGER_REL, 'CEO+VP-Eng')
    const events = runGate(root)
    expect(events.fail).toEqual([])
    expect(events.ok).toHaveLength(1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
