// 状态：常驻
// 何时跑：改 `checks/gates/notes-format.mjs` 的判据后；`pnpm test:checks`。
// 跑法：`node tests/checks/notes-format.test.mjs`
//
// 为什么：格式是机器语法（对齐 vendor verify-agent-note-format.ts）。2026-11-30 迁移前实测
//   157 篇 implemented 里 136 篇状态行带日期（D34 自己明禁），门禁只查前缀所以全绿——
//   这里把每条语法钉成临时树负例，判据改动时先红。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ALTERNATIVES_GRANDFATHER,
  FORMAT_ADOPTED,
  noteFormatProblems,
} from '../../checks/gates/notes-format.mjs'

/** 合法三边：目标都在真仓里存在（门禁按 cwd 解析）。 */
const VALID_EDGES = '> Owns: `notes/README.md`\n> Pin: `notes-format`\n> Supersedes: 无'

/**
 * 造一篇 Note 全文。
 * @param {{ lifecycle?: string, date?: string, status?: string, body?: string, edges?: string }} [options] 参数。
 * @returns {{ file: string, text: string, date: string, lifecycle: string, root: string }} Note 记录。
 */
function makeNote(options = {}) {
  const lifecycle = options.lifecycle ?? 'implemented'
  const date = options.date ?? FORMAT_ADOPTED
  const status = options.status ?? (lifecycle === 'rejected' ? 'rejected — 方案被否' : lifecycle)
  const edges = options.edges ?? VALID_EDGES
  const text = `# Agent Note: 测试决定\n\nStatus: ${status}\n\n${edges}\n\n${options.body ?? ''}`
  return { file: `notes/${lifecycle}/process/${date}-test-note.md`, text, date, lifecycle, root: process.cwd() }
}

const FULL_IMPLEMENTED = '## 问题\n\n动机。\n\n## 决定\n\n已交付的事实。\n\n## 备选方案\n\n**另一个方案**：为什么输。\n\n## 后果\n\n代价与收益。\n'
const problemsOf = note => noteFormatProblems(note)
const hasProblem = (note, needle) => problemsOf(note).some(problem => problem.includes(needle))

test('完整 implemented 骨架（新写日期）零问题', () => {
  assert.deepEqual(problemsOf(makeNote({ body: FULL_IMPLEMENTED })), [])
})

test('第 1 行不是 `# Agent Note:` 红', () => {
  const note = makeNote({ body: FULL_IMPLEMENTED })
  note.text = note.text.replace('# Agent Note: 测试决定', '# 测试决定')
  assert.ok(hasProblem(note, '第 1 行必须是'))
})

test('Status 与目录不同轴红', () => {
  const note = makeNote({ body: FULL_IMPLEMENTED, status: 'proposed' })
  assert.ok(hasProblem(note, '必须匹配 implemented 的状态语法'))
})

test('rejected 必须带一行原因', () => {
  const note = makeNote({ lifecycle: 'rejected', body: '## 问题\n\nx\n\n## 提案\n\nx\n\n## 备选方案\n\nx\n', status: 'rejected' })
  assert.ok(hasProblem(note, '必须匹配 rejected 的状态语法'))
})

test('重复 Status 行红', () => {
  const note = makeNote({ body: `${FULL_IMPLEMENTED}\nStatus: implemented\n` })
  assert.ok(hasProblem(note, '必须恰好 1 行'))
})

test('首个二级节不是 `## 问题` 红', () => {
  const body = FULL_IMPLEMENTED.replace('## 问题\n\n动机。\n\n', '')
  assert.ok(hasProblem(makeNote({ body }), '首个二级节必须是'))
})

test('缺 `## 决定` 红；空 `## 决定` 也红', () => {
  const missing = FULL_IMPLEMENTED.replace('## 决定\n\n已交付的事实。\n\n', '')
  assert.ok(hasProblem(makeNote({ body: missing }), '缺必需节 `## 决定`'))
  const empty = FULL_IMPLEMENTED.replace('已交付的事实。', '')
  assert.ok(hasProblem(makeNote({ body: empty }), '必需节 `## 决定` 不能为空'))
})

test('新写 implemented 缺 `## 后果` 红；迁移前存量豁免', () => {
  const body = FULL_IMPLEMENTED.replace('## 后果\n\n代价与收益。\n', '')
  assert.ok(hasProblem(makeNote({ body }), '必须有 `## 后果`'))
  assert.deepEqual(problemsOf(makeNote({ date: '2026-11-20', body })), [])
})

test('implemented 带提案期标题红', () => {
  const body = `${FULL_IMPLEMENTED}\n## 验收标准\n\nx\n`
  assert.ok(hasProblem(makeNote({ body }), '提案期标题'))
})

test('缺 `## 备选方案` 红；迁移前可用精确注释代替', () => {
  const body = FULL_IMPLEMENTED.replace('## 备选方案\n\n**另一个方案**：为什么输。\n\n', '')
  assert.ok(hasProblem(makeNote({ body }), '缺 `## 备选方案`'))
  const old = makeNote({ date: '2026-11-20', body: `${body}\n${ALTERNATIVES_GRANDFATHER}\n` })
  assert.deepEqual(problemsOf(old), [])
})

test('新旧同时出现 / 新写日期带注释 → 红', () => {
  const both = makeNote({ body: `${FULL_IMPLEMENTED}\n${ALTERNATIVES_GRANDFATHER}\n` })
  assert.ok(hasProblem(both, '删掉注释'))
  const fresh = makeNote({ body: `${FULL_IMPLEMENTED.replace('## 备选方案\n\n**另一个方案**：为什么输。\n\n', '')}\n${ALTERNATIVES_GRANDFATHER}\n` })
  assert.ok(hasProblem(fresh, '只对早于'))
})

test('proposed 缺 提案 / 验收标准 / 风险 → 红', () => {
  const body = '## 问题\n\nx\n\n## 备选方案\n\nx\n'
  const problems = problemsOf(makeNote({ lifecycle: 'proposed', body }))
  assert.equal(problems.filter(problem => problem.includes('缺必需节')).length, 3)
})

test('proposed 骨架齐全 → 零问题', () => {
  const body = '## 问题\n\nx\n\n## 提案\n\nx\n\n## 备选方案\n\nx\n\n## 验收标准\n\nx\n\n## 风险\n\nx\n'
  assert.deepEqual(problemsOf(makeNote({ lifecycle: 'proposed', body })), [])
})

test('rejected 保留提案期标题不红，但缺 提案/备选 红', () => {
  const body = '## 问题\n\nx\n\n## 提案\n\nx\n\n## 验收标准\n\nx\n'
  const note = makeNote({ lifecycle: 'rejected', body, status: 'rejected — 原因' })
  assert.deepEqual(problemsOf(note), ['notes/rejected/process/2026-12-01-test-note.md — 缺 `## 备选方案`（迁移前的存量确实无法复盘时，用精确注释代替）'])
})

test('三边齐全（含 无 — 代价）→ 绿', () => {
  const edges = '> Owns: `notes/README.md`\n> Pin: 无 — 负向保证靠 review\n> Supersedes: 无'
  assert.deepEqual(problemsOf(makeNote({ body: FULL_IMPLEMENTED, edges })), [])
})

test('新写 implemented 缺 Owns / Pin / Supersedes → 各红', () => {
  for (const line of ['Owns', 'Pin', 'Supersedes']) {
    const edges = VALID_EDGES.split('\n').filter(item => !item.startsWith(`> ${line}:`)).join('\n')
    assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges }), `缺 \`> ${line}:\``), line)
  }
})

test('Owns 重复一行红；路径不存在红；锚点找不到红', () => {
  const duplicate = `${VALID_EDGES}\n> Owns: \`notes/AGENTS.md\``
  assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: duplicate }), '只能出现 1 行'))

  const missing = VALID_EDGES.replace('notes/README.md', 'notes/nope.md')
  assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: missing }), '交付面不存在'))

  const badAnchor = VALID_EDGES.replace('notes/README.md', 'notes/README.md#no-such-anchor')
  assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: badAnchor }), '锚点'))
})

test('同一 Owns 两篇 → 重复 owner 红', () => {
  const note = makeNote({ body: FULL_IMPLEMENTED })
  const ownsOwners = new Map([[
    'notes/README.md',
    [note.file, 'notes/implemented/process/2026-12-02-other.md'],
  ]])
  assert.ok(noteFormatProblems({ ...note, ownsOwners }).some(problem => problem.includes('重复')))
})

test('Pin 必须是门禁 id / 存在的路径 / 无 — 代价', () => {
  for (const pin of ['`pnpm verify`', '`checks/gates/nope.mjs`', '无']) {
    const edges = VALID_EDGES.replace('`notes-format`', pin)
    assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges }), '`> Pin:`'), pin)
  }
})

test('Supersedes 必须指向存在的 Note、部分 <path> 或 无', () => {
  const bad = VALID_EDGES.replace('> Supersedes: 无', '> Supersedes: `notes/nope.md`')
  assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: bad }), '`> Supersedes:`'))
  const notNote = VALID_EDGES.replace('> Supersedes: 无', '> Supersedes: `notes/README.md`')
  assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: notNote }), '`> Supersedes:`'))
  const partial = VALID_EDGES.replace('> Supersedes: 无', '> Supersedes: `部分 notes/implemented/process/2026-11-30-dsh-agent-note-alignment.md`')
  assert.deepEqual(problemsOf(makeNote({ body: FULL_IMPLEMENTED, edges: partial })), [])
})

test('迁移前存量缺三边 → 豁免', () => {
  assert.deepEqual(problemsOf(makeNote({ date: '2026-11-20', body: FULL_IMPLEMENTED, edges: '' })), [])
})

test('三边只在头部：放进 `## 决定` 之后 → 缺边红', () => {
  const body = FULL_IMPLEMENTED.replace(
    '## 决定\n\n已交付的事实。\n\n',
    '## 决定\n\n已交付的事实。\n\n> Owns: `notes/README.md`\n> Pin: `notes-format`\n> Supersedes: 无\n\n',
  )
  assert.ok(hasProblem(makeNote({ body, edges: '' }), '缺 `> Owns:`'))
})

test('Owns 锚点拒绝空锚点 / 单字符', () => {
  for (const owns of ['notes/README.md#', 'notes/README.md#e']) {
    assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: VALID_EDGES.replace('notes/README.md', owns) }), '`> Owns:`'), owns)
  }
})

test('Pin 拒绝目录 / 越界 / 非检查根', () => {
  for (const pin of ['`checks/gates`', '`../../../etc/hosts`', '`vendor/dsh/package.json`']) {
    assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: VALID_EDGES.replace('`notes-format`', pin) }), '`> Pin:`'), pin)
  }
  const spec = VALID_EDGES.replace('`notes-format`', '`tests/tools/backlog-liveness.spec.ts`')
  assert.deepEqual(problemsOf(makeNote({ body: FULL_IMPLEMENTED, edges: spec })), [])
})

test('Supersedes 的 `部分` 允许反引号与括号理由', () => {
  const target = 'notes/implemented/process/2026-11-30-backlog-note-handoff-boundary.md'
  for (const value of [`部分 \`${target}\``, `部分 ${target}（只取代决定 A）`]) {
    const edges = VALID_EDGES.replace('> Supersedes: 无', `> Supersedes: ${value}`)
    assert.deepEqual(problemsOf(makeNote({ body: FULL_IMPLEMENTED, edges })), [], value)
  }
})
