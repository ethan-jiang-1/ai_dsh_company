/**
 * notes/ 树的走查判据（目录即清单，结构违规一条一错）。
 *
 * 为什么：`notes-format` / `notes-archive-seal` / `notes-audit` 都从这棵树取事实；
 * 走查漏一类目录，坏文件就变成「走查不可见」——vendor 用三条 structure 报错专门防这个。
 */
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  AGENT_NOTE_ARCHIVE,
  hasIndexFile,
  isCalendarDate,
  toPosixPath,
  walkAgentNoteTree,
} from '../../tools/lib/core/agent-note-tree.ts'
import {
  NOTE_EDGE_KEYS,
  edgeValue,
  headingSlug,
  noteEdgeProblems,
  parseNoteEdges,
} from '../../tools/lib/core/agent-note-edges.ts'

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


// 2026-12-25 覆盖率补齐：非文件非目录项（软链）与 hasIndexFile 的 ENOENT 分支。
describe('walkAgentNoteTree：软链项与无 INDEX 的 notes 根', () => {
  it('notes 根与 lifecycle 根的非文件非目录项都报结构错', () => {
    const root = tree()
    symlinkSync(join(root, 'notes/README.md'), join(root, 'notes/link.md'))
    mkdirSync(join(root, 'notes/implemented'), { recursive: true })
    symlinkSync(join(root, 'notes/README.md'), join(root, 'notes/implemented/link.md'))
    const { errors } = walkAgentNoteTree(root)
    expect(errors.join('\n')).toContain('notes/link.md — 只允许普通文件与 lifecycle 目录')
    expect(errors.join('\n')).toContain('notes/implemented/link.md — 只允许普通文件与 class 目录')
  })

  it('notes/ 存在但没有 INDEX.md 时 hasIndexFile=false（lstat ENOENT 分支）', () => {
    expect(hasIndexFile(tree())).toBe(false)
  })
})

// ── 以下为原 agent-note-edges.spec.ts 合并（W5 补丁测试并入主 spec）────────────────────

const root = mkdtempSync(join(tmpdir(), 'note-edges-'))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

/** 造一个「存在且含指定符号」的交付面文件。 */
function surface(rel: string, body: string): string {
  const abs = join(root, rel)
  mkdirSync(join(abs, '..'), { recursive: true })
  writeFileSync(abs, body)
  return rel
}

describe('parseNoteEdges：只认头部 blockquote', () => {
  const head = '# Agent Note: x\n\nStatus: implemented\n\n> Owns: `packages/a.ts`\n> Pin: `tests/a.spec.ts`\n> Supersedes: 无\n\n## 问题\n\n正文\n'

  it('头部三行解析成三项，顺序与 NOTE_EDGE_KEYS 一致', () => {
    const { edges, problems } = parseNoteEdges(head)
    expect(problems).toEqual([])
    expect(Object.keys(edges)).toEqual([...NOTE_EDGE_KEYS])
    expect(edges.Owns).toBe('`packages/a.ts`')
  })

  it('放在 `## 决定` 之后的示例不认（不是边）', () => {
    const text = '# x\n\nStatus: implemented\n\n## 决定\n\n> Owns: `packages/a.ts`\n'
    expect(parseNoteEdges(text).edges).toEqual({})
  })

  it('重复同一字段报问题（只留第一行）', () => {
    const text = '# x\n\nStatus: implemented\n\n> Owns: `packages/a.ts`\n> Owns: `packages/b.ts`\n'
    const { edges, problems } = parseNoteEdges(text)
    expect(edges.Owns).toBe('`packages/a.ts`')
    expect(problems.join()).toContain('只能出现 1 行')
  })

  it('Status 之前的 blockquote 不算（三边属于头部之后）', () => {
    const text = '# x\n\n> Owns: `packages/a.ts`\n\nStatus: implemented\n'
    expect(parseNoteEdges(text).edges).toEqual({})
  })

  it('没有冒号的行、非边字段一律跳过', () => {
    const text = '# x\n\nStatus: implemented\n\n> 引言无冒号\n> Other: x\n> Pin: 无\n'
    expect(parseNoteEdges(text).edges).toEqual({ Pin: '无' })
  })
})

describe('edgeValue / headingSlug', () => {
  it('去一层反引号与空白；无包裹原样去空白', () => {
    expect(edgeValue(' `a/b.ts` ')).toBe('a/b.ts')
    expect(edgeValue('tests/x.spec.ts')).toBe('tests/x.spec.ts')
    // 边界输入：undefined / null 在运行时兜底为空串
    expect(edgeValue(undefined)).toBe('')
    expect(edgeValue(null)).toBe('')
  })

  it('slug：小写、去标点、空格换连字符，保留中文字母', () => {
    expect(headingSlug('  Hello, World! ')).toBe('hello-world')
    expect(headingSlug('决定：为什么')).toBe('决定为什么')
  })
})

describe('noteEdgeProblems：三边判据', () => {
  const base = (edges: string, body = '# Agent Note: t\n\n') => `${body}Status: implemented\n\n${edges}\n\n## 问题\n\nx\n`
  const okOwns = () => surface('packages/a.ts', 'export const A = 1\n')
  const okPin = () => surface('tests/a.spec.ts', 'x\n')

  it('非 implemented / archived 直接跳过（冻结层不出边）', () => {
    expect(noteEdgeProblems({ root, file: 'notes/implemented/x/y.md', text: '# x', date: '2026-01-01', lifecycle: 'proposed' })).toEqual([])
    expect(noteEdgeProblems({ root, file: 'notes/archived/feature/2026-01-01-x.md', text: '# x', date: '2026-01-01', lifecycle: 'implemented' })).toEqual([])
  })

  it('缺三边各报一条', () => {
    const problems = noteEdgeProblems({ root, file: 'notes/implemented/feature/2026-01-01-t.md', text: base(''), date: '2026-01-01', lifecycle: 'implemented' })
    expect(problems.join('\n')).toContain('缺 `> Owns:`')
    expect(problems.join('\n')).toContain('缺 `> Pin:`')
    expect(problems.join('\n')).toContain('缺 `> Supersedes:`')
  })

  it('Owns 的路径前缀、空白、`..`、缺文件、空锚点、找不到锚点各自报错', () => {
    okOwns(); okPin()
    const note = (owns: string) => noteEdgeProblems({
      root,
      file: 'notes/implemented/feature/2026-01-01-t.md',
      text: base(`> Owns: ${owns}\n> Pin: tests/a.spec.ts\n> Supersedes: 无`),
      date: '2026-01-01',
      lifecycle: 'implemented',
    })

    expect(note('src/nowhere.ts').join()).toContain('必须是仓库根相对路径')
    expect(note('packages/a.ts #x').join()).toContain('不能含空白')
    expect(note('packages/../a.ts').join()).toContain('不能含 `..`')
    expect(note('packages/missing.ts').join()).toContain('指向的交付面不存在')
    expect(note('packages/a.ts#').join()).toContain('`#` 后不能为空')
    expect(note('packages/a.ts#NoSuchSymbol').join()).toContain('在 packages/a.ts 里找不到')
  })

  it('Owns 的锚点三种写法都认：符号、标题原文、slug', () => {
    okPin()
    surface('packages/anchor.ts', 'export function runThing() {}\n# 决定：为什么\nexport const Q = 1\n')
    const withAnchor = (anchor: string) => noteEdgeProblems({
      root,
      file: 'notes/implemented/feature/2026-01-01-t.md',
      text: base(`> Owns: packages/anchor.ts#${anchor}\n> Pin: tests/a.spec.ts\n> Supersedes: 无`),
      date: '2026-01-01',
      lifecycle: 'implemented',
    })
    expect(withAnchor('runThing')).toEqual([])
    expect(withAnchor('决定：为什么')).toEqual([])
    expect(withAnchor('决定为什么')).toEqual([])
    // 单字符锚点太弱，不认（防 `#e` 命中任意 e）
    expect(withAnchor('e').join()).toContain('找不到')
  })

  it('Owns 重复（同值出现在另一篇）报冲突', () => {
    okOwns(); okPin()
    const owners = new Map([['packages/a.ts', ['notes/implemented/feature/2026-01-01-a.md', 'notes/implemented/feature/2026-01-01-b.md']]])
    const problems = noteEdgeProblems({
      root,
      file: 'notes/implemented/feature/2026-01-01-b.md',
      text: base('> Owns: packages/a.ts\n> Pin: tests/a.spec.ts\n> Supersedes: 无'),
      date: '2026-01-01',
      lifecycle: 'implemented',
      ownsOwners: owners,
    })
    expect(problems.join()).toContain('重复')
  })

  it('Pin：门禁 id / 检查路径 / `无 — 代价` 三档', () => {
    okOwns()
    const pin = (value: string) => noteEdgeProblems({
      root,
      file: 'notes/implemented/feature/2026-01-01-t.md',
      text: base(`> Owns: packages/a.ts\n> Pin: ${value}\n> Supersedes: 无`),
      date: '2026-01-01',
      lifecycle: 'implemented',
    }).filter(problem => problem.startsWith('`> Pin:`'))

    expect(pin('无 — 这条决定没有可观察的失败')).toEqual([])
    expect(pin('无').join()).toContain('必须带代价')
    expect(pin('无 — 存量未钉住').join()).toContain('占位词')
    expect(pin('no-such-gate').join()).toContain('找不到门禁 id')
    expect(pin('src/x.ts').join()).toContain('必须是门禁 id')
    expect(pin('tests/missing.spec.ts').join()).toContain('路径不存在')
  })

  it('Pin 指向目录要报「不能是目录」', () => {
    okOwns()
    mkdirSync(join(root, 'tests/dir-only'), { recursive: true })
    const problems = noteEdgeProblems({
      root,
      file: 'notes/implemented/feature/2026-01-01-t.md',
      text: base('> Owns: packages/a.ts\n> Pin: tests/dir-only\n> Supersedes: 无'),
      date: '2026-01-01',
      lifecycle: 'implemented',
    })
    expect(problems.join()).toContain('不能是目录')
  })

  it('Supersedes：`无` / 部分 / 存在 / 不存在 / 形状错', () => {
    okOwns(); okPin()
    surface('notes/implemented/feature/2026-01-01-old.md', '# old\n')
    const sup = (value: string) => noteEdgeProblems({
      root,
      file: 'notes/implemented/feature/2026-01-01-t.md',
      text: base(`> Owns: packages/a.ts\n> Pin: tests/a.spec.ts\n> Supersedes: ${value}`),
      date: '2026-01-01',
      lifecycle: 'implemented',
    }).filter(problem => problem.startsWith('`> Supersedes:`'))

    expect(sup('无')).toEqual([])
    expect(sup('部分 notes/implemented/feature/2026-01-01-old.md')).toEqual([])
    expect(sup('notes/implemented/feature/2026-01-01-missing.md').join()).toContain('不存在')
    expect(sup('packages/a.ts').join()).toContain('必须指向 Note 文件')
  })
})
