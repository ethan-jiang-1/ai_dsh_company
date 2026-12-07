// 状态：常驻
// 何时跑：改 `checks/gates/notes-tree.mjs` 或 `tools/lib/core/agent-note-tree.mjs` 的判据后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/notes-tree.test.ts`
//
// 为什么：真树红证在门禁头注，但那只证明「今天会红一次」。本文件用临时树把每条判据钉成可回归形状——
// 判据被改动时这里先红。2026-11-30 迁移到 DSH 双轴（lifecycle × class）后重写。
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import * as gate from '../../checks/gates/notes-tree.mjs'

const LIFECYCLES = ['proposed', 'implemented', 'rejected', 'archived']

/** 建一棵合法的最小 notes 树；返回根。 */
function makeTree(): string {
  const root = mkdtempSync(join(tmpdir(), 'notes-tree-'))
  mkdirSync(join(root, 'notes'), { recursive: true })
  writeFileSync(join(root, 'notes/README.md'), '# notes\n')
  writeFileSync(join(root, 'notes/AGENTS.md'), '# 门牌\n')
  for (const lifecycle of LIFECYCLES) {
    mkdirSync(join(root, 'notes', lifecycle, 'process'), { recursive: true })
    writeFileSync(join(root, 'notes', lifecycle, 'AGENTS.md'), '# 门牌\n')
  }
  mkdirSync(join(root, 'notes/implemented/feature'), { recursive: true })
  writeFileSync(
    join(root, 'notes/implemented/feature/2026-11-30-legal-note.md'),
    '# Agent Note: x\n\nStatus: implemented\n\n## 问题\n\nx\n',
  )
  return root
}

const write = (root: string, rel: string, text = '# note\n'): void => {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}
const problemsOf = (root: string): string[] => gate.notesTreeProblems(root).problems
const has = (root: string, needle: string): boolean => problemsOf(root).some(problem => problem.includes(needle))
const withTree = (body: (root: string) => void): void => {
  const root = makeTree()
  try {
    body(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('合法双轴树零问题，且 Note 带 class 与日期', () => {
  withTree((root) => {
    assert.deepEqual(problemsOf(root), [])
    const { notes } = gate.notesTreeProblems(root)
    assert.ok(notes.some(note => note.cls === 'feature' && note.date === '2026-11-30'))
  })
})

test('门禁 ok 行点名 notes-tree', () => {
  withTree((root) => {
    const messages: string[] = []
    gate.run({
      root,
      ok: (message: string) => messages.push(`OK ${message}`),
      fail: (name: string, message: string) => messages.push(`FAIL ${name}: ${message}`),
    })
    assert.equal(messages.length, 1)
    assert.match(messages[0] ?? '', /^OK notes-tree ×/)
  })
})

test('lifecycle 根平铺 Note 红（深度必须 3）', () => {
  withTree((root) => {
    write(root, 'notes/implemented/2026-11-30-flat.md')
    assert.ok(has(root, 'implemented/ 根只允许 AGENTS.md'))
  })
})

test('未知 class 目录红', () => {
  withTree((root) => {
    write(root, 'notes/implemented/style/2026-11-30-x.md')
    assert.ok(has(root, '未知 class 目录'))
  })
})

test('未知 lifecycle 目录红', () => {
  withTree((root) => {
    mkdirSync(join(root, 'notes/zz-lifecycle'))
    assert.ok(has(root, '未知 lifecycle 目录'))
  })
})

test('notes 根散件红', () => {
  withTree((root) => {
    write(root, 'notes/2026-11-30-root-stray.md')
    assert.ok(has(root, '根目录只允许 README.md / AGENTS.md'))
  })
})

test('class 下嵌套目录（深度 4）红', () => {
  withTree((root) => {
    write(root, 'notes/implemented/feature/nested/2026-11-30-x.md')
    assert.ok(has(root, 'class 目录下只允许普通文件'))
  })
})

test('非规范文件名红（大写 slug）', () => {
  withTree((root) => {
    write(root, 'notes/implemented/feature/2026-11-30-X.md')
    assert.ok(has(root, '文件名必须是 yyyy-mm-dd-topic.md'))
  })
})

test('不是真实日历日期红（2026-13-01 / 2026-02-29）', () => {
  withTree((root) => {
    write(root, 'notes/implemented/feature/2026-13-01-x.md')
    assert.ok(has(root, '不是真实日历日期'))
  })
  withTree((root) => {
    write(root, 'notes/implemented/feature/2026-02-29-x.md')
    assert.ok(has(root, '不是真实日历日期'))
  })
})

test('闰年 2-29 合法', () => {
  withTree((root) => {
    write(root, 'notes/implemented/feature/2024-02-29-x.md')
    assert.deepEqual(problemsOf(root), [])
  })
})

test('INDEX.md 红（禁集中索引）', () => {
  withTree((root) => {
    write(root, 'notes/implemented/INDEX.md')
    assert.ok(has(root, '禁止集中索引'))
  })
})

test('lifecycle 门牌缺失红', () => {
  withTree((root) => {
    rmSync(join(root, 'notes/archived/AGENTS.md'))
    assert.ok(has(root, 'notes/archived/AGENTS.md 不在盘上'))
  })
})

test('零 Note 时门禁 fail-closed，不报假绿', () => {
  withTree((root) => {
    rmSync(join(root, 'notes/implemented/feature/2026-11-30-legal-note.md'))
    const messages: string[] = []
    gate.run({
      root,
      ok: (message: string) => messages.push(message),
      fail: (name: string, message: string) => messages.push(`FAIL ${name}: ${message}`),
    })
    assert.ok(messages.some(message => message.startsWith('FAIL notes-tree:')))
  })
})

test('notes/ 缺失时报「不在盘上」不崩', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-tree-empty-'))
  try {
    assert.ok(has(root, '不在盘上'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('class 目录里的符号链接红（链接内容绕不过形状门）', () => {
  withTree((root) => {
    writeFileSync(join(root, 'outside.md'), '# note\n')
    symlinkSync(join(root, 'outside.md'), join(root, 'notes/implemented/process/2026-11-30-link.md'))
    assert.ok(has(root, 'class 目录下只允许普通文件'))
  })
})
