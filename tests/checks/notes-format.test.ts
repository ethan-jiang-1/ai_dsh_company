// 状态：常驻
// 何时跑：改 `checks/gates/notes-format.ts` 的判据后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/notes-format.test.ts`
//
// 为什么：格式是机器语法（对齐 vendor verify-agent-note-format.ts）。2026-11-30 迁移前实测
//   157 篇 implemented 里 136 篇状态行带日期（D34 自己明禁），门禁只查前缀所以全绿——
//   这里把每条语法钉成临时树负例，判据改动时先红。
import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  ALTERNATIVES_GRANDFATHER,
  FORMAT_ADOPTED,
  noteFormatProblems,
} from '../../checks/gates/notes-format.ts'

/** 合法三边：目标都在真仓里存在（门禁按 cwd 解析）。 */
const VALID_EDGES = '> Owns: `notes/README.md`\n> Pin: `notes-format`\n> Supersedes: 无'

interface NoteOptions {
  readonly lifecycle?: string
  readonly date?: string
  readonly status?: string
  readonly body?: string
  readonly edges?: string
}

interface NoteRecord {
  readonly file: string
  text: string
  readonly date: string
  readonly lifecycle: string
  readonly root: string
  readonly ownsOwners?: Map<string, string[]>
}

/** 造一篇 Note 全文。 */
function makeNote(options: NoteOptions = {}): NoteRecord {
  const lifecycle = options.lifecycle ?? 'implemented'
  const date = options.date ?? FORMAT_ADOPTED
  const status = options.status ?? (lifecycle === 'rejected' ? 'rejected — 方案被否' : lifecycle)
  const edges = options.edges ?? VALID_EDGES
  const text = `# Agent Note: 测试决定\n\nStatus: ${status}\n\n${edges}\n\n${options.body ?? ''}`
  return { file: `notes/${lifecycle}/process/${date}-test-note.md`, text, date, lifecycle, root: process.cwd() }
}

const FULL_IMPLEMENTED = '## 问题\n\n动机。\n\n## 决定\n\n已交付的事实。\n\n'
  + '## 备选方案\n\n**另一个方案**：为什么输。\n\n## 后果\n\n代价与收益。\n'
const problemsOf = (note: NoteRecord): string[] => noteFormatProblems(note)
const hasProblem = (note: NoteRecord, needle: string): boolean => problemsOf(note).some(problem => problem.includes(needle))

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
  const note = makeNote({
    lifecycle: 'rejected',
    body: '## 问题\n\nx\n\n## 提案\n\nx\n\n## 备选方案\n\nx\n',
    status: 'rejected',
  })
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

test('2026-12-29 起 ## 验证 严拦变体计数收据（77 绿 / 全绿(N) / statements %），不误伤体积与耗时', () => {
  const withZhCount = `${FULL_IMPLEMENTED}\n## 验证\n\n- 77 绿。\n`
  assert.ok(hasProblem(makeNote({ date: '2026-12-29', body: withZhCount }), 'N 绿/红/通过'))
  assert.deepEqual(problemsOf(makeNote({ date: '2026-11-11', body: withZhCount })), [])

  const withFullGreen = `${FULL_IMPLEMENTED}\n## 验证\n\n- preset-smoke 全绿（6 角色）。\n`
  assert.ok(hasProblem(makeNote({ date: '2026-12-29', body: withFullGreen }), '全绿（N）'))

  const withCoveragePct = `${FULL_IMPLEMENTED}\n## 验证\n\n- statements 95.2%。\n`
  assert.ok(hasProblem(makeNote({ date: '2026-12-29', body: withCoveragePct }), '覆盖率百分比收据'))

  const benignSizeAndTime = `${FULL_IMPLEMENTED}\n## 验证\n\n- 体积 74.5KB → 40.8KB，单测耗时 0.109s，具体红形态见 spec。\n`
  assert.deepEqual(problemsOf(makeNote({ date: '2026-12-29', body: benignSizeAndTime })), [])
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
  const fresh = makeNote({
    body: `${FULL_IMPLEMENTED.replace('## 备选方案\n\n**另一个方案**：为什么输。\n\n', '')}\n${ALTERNATIVES_GRANDFATHER}\n`,
  })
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
  assert.deepEqual(noteFormatProblems(note), [
    'notes/rejected/process/2026-12-01-test-note.md — 缺 `## 备选方案`（迁移前的存量确实无法复盘时，用精确注释代替）',
  ])
})

test('`## 验证` 指针节：全部 implemented 带收据即红（退日期切片）', () => {
  const pointer = '## 验证\n\n`pnpm verify` 的 `notes-format` 会红：缺 `> Owns:`。\n'
  const receipt = '## 验证\n\n- 修前 **3 failed / 3 passed**，修后 **6 passed**；`pnpm test` 194 files / 1561 tests；commit 85e6fec9。\n'
  assert.deepEqual(problemsOf(makeNote({ body: `${FULL_IMPLEMENTED}${pointer}` })), [])
  for (const [needle, text] of [
    ['`N/M` 比值', '## 验证\n\n6/6 通过。\n'],
    ['`N passed/tests/files`', '## 验证\n\n21 passed。\n'],
    ['`×N` 计数', '## 验证\n\n`fix-evidence ×24` 张卡。\n'],
    ['`ALL PASS`/`N PASS`', '## 验证\n\n`pnpm verify` ALL PASS。\n'],
    ['commit SHA', '## 验证\n\n提交 85e6fec9。\n'],
  ] as const) {
    assert.ok(hasProblem(makeNote({ body: `${FULL_IMPLEMENTED}${text}` }), `收据不是指针（${needle}`), needle)
  }
  // 计数按**行**不按信号：同一行命中多类信号只报一次（去噪），所以这行收据报「共 1 处」
  assert.ok(hasProblem(makeNote({ body: `${FULL_IMPLEMENTED}${receipt}` }), '共 1 处'))
  const twoLines = '## 验证\n\n修前 3 failed / 3 passed。\n\n提交 85e6fec9。\n'
  assert.ok(hasProblem(makeNote({ body: `${FULL_IMPLEMENTED}${twoLines}` }), '共 2 处'))
  // 2026-12-03 全量清洗收口后，旧日期 implemented Note 带收据同样判红
  assert.ok(hasProblem(makeNote({ date: '2026-11-20', body: `${FULL_IMPLEMENTED}${receipt}` }), '收据不是指针'))
  // 围栏里的示例不算
  const fenced = '## 验证\n\n```text\n314 passed\n```\n'
  assert.deepEqual(problemsOf(makeNote({ body: `${FULL_IMPLEMENTED}${fenced}` })), [])
})

test('`## 验证` 收据在节的最后一行也抓（盲审 B2 的 off-by-one）', () => {
  // endLine = 末行正文本身；用 `>=` 会把这一行排掉。两种绕法：下一标题前无空行 / 文件末行无尾换行。
  const noBlank = '## 验证\n\n指针行\ncommit 85e6fec9\n## 相关\n\nx\n'
  assert.ok(hasProblem(makeNote({ body: `${FULL_IMPLEMENTED}${noBlank}` }), 'commit SHA'))
  const eofNoNewline = `${FULL_IMPLEMENTED}## 验证\n\n指针行\ncommit 85e6fec9`
  assert.ok(hasProblem(makeNote({ body: eofNoNewline }), 'commit SHA'))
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
  for (const pin of ['`pnpm verify`', '`checks/gates/nope.ts`', '无']) {
    const edges = VALID_EDGES.replace('`notes-format`', pin)
    assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges }), '`> Pin:`'), pin)
  }
})

test('Supersedes 必须指向存在的 Note、部分 <path> 或 无', () => {
  const bad = VALID_EDGES.replace('> Supersedes: 无', '> Supersedes: `notes/nope.md`')
  assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: bad }), '`> Supersedes:`'))
  const notNote = VALID_EDGES.replace('> Supersedes: 无', '> Supersedes: `notes/README.md`')
  assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: notNote }), '`> Supersedes:`'))
  const partial = VALID_EDGES.replace(
    '> Supersedes: 无',
    '> Supersedes: `部分 notes/implemented/process/2026-11-30-dsh-agent-note-alignment.md`',
  )
  assert.deepEqual(problemsOf(makeNote({ body: FULL_IMPLEMENTED, edges: partial })), [])
})

test('迁移前存量缺三边 → 仍红（2026-11-30 退切片：日期不再豁免）', () => {
  const note = makeNote({ date: '2026-11-20', body: FULL_IMPLEMENTED, edges: '' })
  assert.ok(hasProblem(note, '缺 `> Owns:`'))
  assert.ok(hasProblem(note, '缺 `> Pin:`'))
  assert.ok(hasProblem(note, '缺 `> Supersedes:`'))
})

test('archived/ 冻结件不出边（判不了也改不了）', () => {
  // 只证「三边不判」：骨架其它节照常，所以 body 要带齐 决定 + 备选方案。
  const note = makeNote({ date: '2026-11-20', body: '## 决定\n\n已交付的事实。\n\n## 备选方案\n\n另一个：为什么输。\n\n', edges: '' })
  const archived = { ...note, file: 'notes/archived/process/2026-11-20-test-note.md' }
  assert.ok(hasProblem(note, '缺 `> Owns:`'), '同篇在活跃树必须红，否则豁免没被证明')
  assert.deepEqual(noteFormatProblems(archived), [])
})

test('`无 — 代价` 里的占位词红；真代价绿', () => {
  for (const cost of ['存量未钉住', '待回填', 'TODO', '尚未钉']) {
    const edges = VALID_EDGES.replace('`notes-format`', `无 — ${cost}`)
    assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges }), '占位词不是理由'), cost)
  }
  const real = VALID_EDGES.replace('`notes-format`', '无 — 这条决定是取舍不是行为，没有可观察的失败')
  assert.deepEqual(problemsOf(makeNote({ body: FULL_IMPLEMENTED, edges: real })), [])
})

test('Owns 锚点认标题 slug（带空格的中文标题只能这样引用）', () => {
  const owns = 'docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家'
  assert.deepEqual(problemsOf(makeNote({ body: FULL_IMPLEMENTED, edges: VALID_EDGES.replace('notes/README.md', owns) })), [])
  const wrong = VALID_EDGES.replace('notes/README.md', 'docs/policy.md#p9-不存在的标题')
  assert.ok(hasProblem(makeNote({ body: FULL_IMPLEMENTED, edges: wrong }), '锚点'))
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

test('活跃 implemented/rejected 禁止直连可剪枝 _backlog/_archive 单卡/研究目录；永久 hub 与逻辑 ID 绿', () => {
  const linkBug = makeNote({
    body: `${FULL_IMPLEMENTED}\n上游：[BUG-001](../../../_backlog/_archive/fixed_bugs/BUG-001-x.md)\n`,
  })
  assert.ok(hasProblem(linkBug, '可剪枝归档物理路径'))

  const bareIssue = makeNote({
    body: `${FULL_IMPLEMENTED}\n问题卡：\`_backlog/_archive/settled_issues/2026-11-01-x.md\`\n`,
  })
  assert.ok(hasProblem(bareIssue, '可剪枝归档物理路径'))

  const rejectedResearch = makeNote({
    lifecycle: 'rejected',
    status: 'rejected — 方案被否',
    edges: '',
    body: '## 问题\n\nx\n\n## 提案\n\n[topic](../../../_backlog/_archive/research/some-topic/README.md)\n\n## 备选方案\n\nx\n',
  })
  assert.ok(hasProblem(rejectedResearch, '可剪枝归档物理路径'))

  const allowedPermanent = makeNote({
    body: `${FULL_IMPLEMENTED}\n`
      + '规则：[AGENTS](../../../_backlog/_archive/AGENTS.md)、[fixed](../../../_backlog/_archive/fixed_bugs/README.md)、\n'
      + '外部：[ext](https://example.com/_backlog/_archive/fixed_bugs/BUG-003-ext.md) 与 `https://example.com/_backlog/_archive/fixed_bugs/BUG-004-ext.md`、\n'
      + '逻辑：`BUG-001` / `settled_issue: 2026-11-01-x` / `research:some-topic`。\n'
      + '```md\n[fenced](../../../_backlog/_archive/fixed_bugs/BUG-002-x.md)\n```\n',
  })
  assert.deepEqual(problemsOf(allowedPermanent), [])

  const titledAndEncoded = makeNote({
    body: `${FULL_IMPLEMENTED}\n`
      + '[titled](../../../_backlog/_archive/fixed_bugs/BUG-005-x.md "title") / '
      + '[encoded](../../../_backlog/_archive/fixed_bugs/BUG-006%2Dx.md) / '
      + '[nested](../../../_backlog/_archive/fixed_bugs/BUG-007-(1).md)\n',
  })
  assert.ok(hasProblem(titledAndEncoded, '共 3 处'))

  const proposedExempt = makeNote({
    lifecycle: 'proposed',
    edges: '',
    body: '## 问题\n\n[card](../../../_backlog/_archive/settled_issues/2026-11-01-x.md)\n\n## 提案\n\nx\n\n## 备选方案\n\nx\n\n## 验收标准\n\nx\n\n## 风险\n\nx\n',
  })
  assert.deepEqual(problemsOf(proposedExempt), [])
})
