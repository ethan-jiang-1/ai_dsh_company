// 状态：常驻
// 何时跑：改 `probes/analyze/notes-audit-probe.mjs` 或 notes/ 的树形后；`pnpm test:checks`。
// 跑法：`node tests/checks/notes-audit-cli.test.mjs`
//
// 为什么：2026-11-30 迁移到 `{lifecycle}/{class}/` 后，audit 探针仍平铺读目录，`pnpm notes:audit`
//   直接退出 2——它是 notes 宪章的机械面，却在 `pnpm verify` 之外没人守。这里用临时树把 CLI 路径钉住。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const PROBE = join(process.cwd(), 'probes/analyze/notes-audit-probe.mjs')

const write = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

test('notes:audit CLI 能读双轴树与迁移后的收据区', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-audit-cli-'))
  try {
    write(root, 'notes/implemented/process/2026-11-30-a.md', '# Agent Note: a\n\nStatus: implemented\n\n## 问题\n\nx\n\n## 决定\n\nx\n')
    write(root, 'notes/archived/process/2026-10-01-b.md', '# Agent Note: b\n\nStatus: implemented\nArchived: 2026-10-01\n\n## 问题\n\nx\n')
    write(root, 'snapshots/receipts/2026-10-02-c.md', '# receipt\n')
    const result = spawnSync(process.execPath, [PROBE, '--root', root, '--json'], { cwd: root, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    const summary = JSON.parse(result.stdout).summary
    assert.equal(summary.implemented, 1)
    assert.equal(summary.archived, 1)
    assert.equal(summary.receiptsArchived, 1)
    assert.deepEqual(summary.statusMismatch, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
