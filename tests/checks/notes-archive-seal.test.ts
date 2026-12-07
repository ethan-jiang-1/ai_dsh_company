// 状态：常驻
// 何时跑：改 `checks/gates/notes-archive-seal.mjs` 或 `tools/lib/core/note-archive.mjs` 后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/notes-archive-seal.test.ts`
//
// 为什么：封存是「冻结」从承诺变成事实的唯一证据。这里用临时树把三类漂移钉死：
//   改一字节、删/改封存条目、缺归档元数据——任何一条都不许静默通过。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { archiveSealProblems } from '../../checks/gates/notes-archive-seal.mjs'
import { renderArchiveManifest, sha256Text } from '../../tools/lib/core/note-archive.mjs'

const NOTE_REL = 'process/2026-11-30-sealed-note.md'
const NOTE_TEXT = '# Agent Note: 已归档\n\nStatus: implemented\nArchived: 2026-11-30\n\n## 问题\n\nx\n\n## 决定\n\nx\n'

/** 建一棵最小的带封存清单的归档树。 */
function makeTree(noteText = NOTE_TEXT): string {
  const root = mkdtempSync(join(tmpdir(), 'notes-seal-'))
  for (const dir of [join(root, 'notes/archived/process')]) mkdirSync(dir, { recursive: true })
  writeFileSync(join(root, 'notes/README.md'), '# notes\n')
  writeFileSync(join(root, 'notes/AGENTS.md'), '# 门牌\n')
  writeFileSync(join(root, 'notes/archived/AGENTS.md'), '# 门牌\n')
  writeFileSync(join(root, 'notes/archived', NOTE_REL), noteText)
  const manifest = { version: 1, files: { [NOTE_REL]: sha256Text(noteText) } }
  writeFileSync(join(root, 'notes/archived/manifest.json'), renderArchiveManifest(manifest))
  return root
}

const problemsOf = (root: string): string[] =>
  archiveSealProblems(root, { baseline: { files: {} } }).problems
const withTree = (body: (root: string) => void, noteText = NOTE_TEXT): void => {
  const root = makeTree(noteText)
  try {
    body(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('合法封存 → 零问题，且计入检查件数', () => {
  withTree((root) => {
    assert.deepEqual(problemsOf(root), [])
    assert.equal(archiveSealProblems(root, { baseline: { files: {} } }).checked, 1)
  })
})

test('改一字节 → 封条不一致红', () => {
  withTree((root) => {
    writeFileSync(join(root, 'notes/archived', NOTE_REL), NOTE_TEXT.replace('x\n', 'y\n'))
    assert.ok(problemsOf(root).some(problem => problem.includes('内容与封条不一致')))
  })
})

test('删掉清单条目 → 未封存红', () => {
  withTree((root) => {
    writeFileSync(join(root, 'notes/archived/manifest.json'), renderArchiveManifest({ version: 1, files: {} }))
    assert.ok(problemsOf(root).some(problem => problem.includes('未封存')))
  })
})

test('删掉归档文件 → 清单条目对不上红', () => {
  withTree((root) => {
    rmSync(join(root, 'notes/archived', NOTE_REL))
    assert.ok(problemsOf(root).some(problem => problem.includes('盘上文件已消失')))
  })
})

test('缺 Archived 行 / 日期非法 → 元数据红', () => {
  withTree((root) => {
    const text = NOTE_TEXT.replace('Archived: 2026-11-30', 'Archived: 2026-11-31')
    writeFileSync(join(root, 'notes/archived', NOTE_REL), text)
    writeFileSync(
      join(root, 'notes/archived/manifest.json'),
      renderArchiveManifest({ version: 1, files: { [NOTE_REL]: sha256Text(text) } }),
    )
    assert.ok(problemsOf(root).some(problem => problem.includes('Archived 日期不是真实日历日期')))
  })
  withTree((root) => {
    const text = NOTE_TEXT.replace('Archived: 2026-11-30\n', '')
    writeFileSync(join(root, 'notes/archived', NOTE_REL), text)
    writeFileSync(
      join(root, 'notes/archived/manifest.json'),
      renderArchiveManifest({ version: 1, files: { [NOTE_REL]: sha256Text(text) } }),
    )
    assert.ok(problemsOf(root).some(problem => problem.includes('第 4 行必须是')))
  })
})

test('Status 不是 implemented → 元数据红', () => {
  withTree((root) => {
    const text = NOTE_TEXT.replace('Status: implemented', 'Status: archived')
    writeFileSync(join(root, 'notes/archived', NOTE_REL), text)
    writeFileSync(
      join(root, 'notes/archived/manifest.json'),
      renderArchiveManifest({ version: 1, files: { [NOTE_REL]: sha256Text(text) } }),
    )
    assert.ok(problemsOf(root).some(problem => problem.includes('第 3 行必须是')))
  })
})

test('manifest 缺失 → 红（拒绝无封存归档）', () => {
  withTree((root) => {
    rmSync(join(root, 'notes/archived/manifest.json'))
    assert.ok(problemsOf(root).some(problem => problem.includes('manifest.json 不在盘上')))
  })
})

test('append-only：基线条目被改写或被删 → 红', () => {
  withTree((root) => {
    const baseline = {
      version: 1,
      files: { [NOTE_REL]: `sha256:${'0'.repeat(64)}`, 'process/gone.md': `sha256:${'1'.repeat(64)}` },
    }
    const problems = archiveSealProblems(root, { baseline }).problems
    assert.ok(problems.some(problem => problem.includes('封存条目被改写')))
    assert.ok(problems.some(problem => problem.includes('封存条目被删除')))
  })
})

test('append-only：只新增条目 → 绿', () => {
  withTree((root) => {
    const baseline = { version: 1, files: {} }
    assert.deepEqual(archiveSealProblems(root, { baseline }).problems, [])
  })
})

test('非 git 根（读不到 HEAD 基线）→ append-only 无法确认，红', () => {
  withTree((root) => {
    assert.ok(archiveSealProblems(root).problems.some(problem => problem.includes('无法确认 append-only')))
  })
})
