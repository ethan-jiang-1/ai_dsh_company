/**
 * notes/ 树的走查判据（目录即清单，结构违规一条一错）。
 *
 * 为什么：`notes-format` / `notes-archive-seal` / `notes-audit` 都从这棵树取事实；
 * 走查漏一类目录，坏文件就变成「走查不可见」——vendor 用三条 structure 报错专门防这个。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  AGENT_NOTE_ARCHIVE,
  hasIndexFile,
  isCalendarDate,
  toPosixPath,
  walkAgentNoteTree,
} from '../../tools/lib/core/agent-note-tree.mjs'

const roots: string[] = []
afterEach(() => { while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true }) })

/** 建一棵最小可用的 notes/ 树并返回仓库根。 */
function tree(layout: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'note-tree-'))
  roots.push(root)
  mkdirSync(join(root, 'notes'), { recursive: true })
  writeFileSync(join(root, 'notes/README.md'), '# notes\n')
  writeFileSync(join(root, 'notes/AGENTS.md'), '# notes agents\n')
  for (const [rel, body] of Object.entries(layout)) {
    const abs = join(root, rel)
    mkdirSync(join(abs, '..'), { recursive: true })
    writeFileSync(abs, body)
  }
  return root
}

describe('isCalendarDate', () => {
  it('真实日历日才过（形状对但日期不存在的要拒）', () => {
    expect(isCalendarDate('2026-12-01')).toBe(true)
    expect(isCalendarDate('2024-02-29')).toBe(true)   // 闰年
    expect(isCalendarDate('2026-02-29')).toBe(false)  // 非闰年
    expect(isCalendarDate('2026-13-01')).toBe(false)
    expect(isCalendarDate('2026-1-01')).toBe(false)
    expect(isCalendarDate('not-a-date')).toBe(false)
  })
})

describe('walkAgentNoteTree：合法树', () => {
  it('收到带日期 Note 与伴生件，errors 为空', () => {
    const root = tree({
      'notes/implemented/feature/2026-12-01-ok.md': '# ok\n',
      'notes/implemented/feature/2026-12-01-ok.json': '{}\n',
      'notes/archived/feature/2026-11-01-old.md': '# old\n',
      'notes/archived/AGENTS.md': '# archived\n',
      'notes/archived/manifest.json': '{}\n',
    })
    const { notes, companions, errors } = walkAgentNoteTree(root)
    expect(errors).toEqual([])
    expect(notes.map(note => note.rel).sort()).toEqual([
      'archived/feature/2026-11-01-old.md',
      'implemented/feature/2026-12-01-ok.md',
    ])
    expect(companions).toEqual(['notes/implemented/feature/2026-12-01-ok.json'])
    expect(notes.find(note => note.archived)?.lifecycle).toBe(AGENT_NOTE_ARCHIVE)
  })

  it('notes/ 不在盘上直接报结构错', () => {
    const root = mkdtempSync(join(tmpdir(), 'note-tree-empty-'))
    roots.push(root)
    expect(walkAgentNoteTree(root).errors.join()).toContain('notes/ 不在盘上')
  })
})

describe('walkAgentNoteTree：结构违规', () => {
  it('根目录：INDEX.md、散落文件、未知 lifecycle、非目录项各一条', () => {
    const root = tree({
      'notes/INDEX.md': '# index\n',
      'notes/stray.md': '# stray\n',
      'notes/half-baked/2026-12-01-x.md': '# x\n',
    })
    const { errors } = walkAgentNoteTree(root)
    expect(errors.join('\n')).toContain('禁止集中索引')
    expect(errors.join('\n')).toContain('根目录只允许 README.md / AGENTS.md')
    expect(errors.join('\n')).toContain('未知 lifecycle 目录')
  })

  it('lifecycle 根：INDEX.md 与非白名单文件', () => {
    const root = tree({
      'notes/implemented/INDEX.md': '# index\n',
      'notes/implemented/notes.md': '# x\n',
      'notes/archived/stray.txt': 'x\n',
    })
    const { errors } = walkAgentNoteTree(root)
    expect(errors.join('\n')).toContain('implemented/INDEX.md — 禁止集中索引')
    expect(errors.join('\n')).toContain('implemented/ 根只允许 AGENTS.md')
    expect(errors.join('\n')).toContain('archived/ 根只允许 AGENTS.md / manifest.json')
  })

  it('class 目录：未知 class、嵌套目录、文件名形状、日期非法', () => {
    const root = tree({
      'notes/implemented/unknown-class/2026-12-01-x.md': '# x\n',
      'notes/implemented/feature/nested/2026-12-01-x.md': '# x\n',
      'notes/implemented/feature/bad-name.md': '# x\n',
      'notes/implemented/feature/2026-02-29-leap.md': '# x\n',
      'notes/implemented/feature/2026-12-01-x.txt': 'x\n',
    })
    const { errors } = walkAgentNoteTree(root)
    expect(errors.join('\n')).toContain('未知 class 目录')
    expect(errors.join('\n')).toContain('class 目录下只允许普通文件')
    expect(errors.join('\n')).toContain('文件名必须是 yyyy-mm-dd-topic.md')
    expect(errors.join('\n')).toContain('文件名日期不是真实日历日期')
  })
})

describe('hasIndexFile / toPosixPath', () => {
  it('INDEX.md 存在即 true；notes/ 不存在也 false', () => {
    const root = tree({ 'notes/INDEX.md': '# x\n' })
    expect(hasIndexFile(root)).toBe(true)
    const empty = mkdtempSync(join(tmpdir(), 'note-tree-none-'))
    roots.push(empty)
    expect(hasIndexFile(empty)).toBe(false)
  })

  it('相对仓库根转 POSIX 斜杠', () => {
    const root = tree()
    expect(toPosixPath(root, join(root, 'notes/implemented/feature/2026-12-01-x.md')))
      .toBe('notes/implemented/feature/2026-12-01-x.md')
  })
})
