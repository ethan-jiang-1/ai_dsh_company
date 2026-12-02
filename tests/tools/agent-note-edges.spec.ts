/**
 * Agent Note 三边（Owns / Pin / Supersedes）的解析与判据。
 *
 * 为什么单列：`notes-format` 门禁与 `notes-audit` 探针共用这份语法；判据写错会让「坏 Note 全绿」
 * 或「好 Note 全红」，两种都比没有更糟。这里只钉解析与判据函数，盘面走查归各自消费方。
 */
import { afterAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  NOTE_EDGE_KEYS,
  edgeValue,
  headingSlug,
  noteEdgeProblems,
  parseNoteEdges,
} from '../../tools/lib/core/agent-note-edges.mjs'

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
    // 边界输入：undefined / null 在运行时由 `String(value ?? '')` 兜底（类型面声明为 string）
    expect(edgeValue(undefined as unknown as string)).toBe('')
    expect(edgeValue(null as unknown as string)).toBe('')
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
