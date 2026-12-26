import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { backlogLivenessProblems } from '../../checks/lib/backlog-liveness.ts'
import { noteEdgeProblems } from '../../tools/lib/core/agent-note-edges.ts'
import { validateMarkdownLinks } from '../../tools/lib/core/markdown-links.ts'
import { applyBacklogClosePlan, planBacklogClose } from '../../tools/lib/repo/backlog-close.ts'
import { applyNotesArchivePlan, planNotesArchive, stampArchivedHeader } from '../../tools/lib/repo/notes-archive.ts'

const sandboxes: string[] = []
afterEach(() => {
  while (sandboxes.length > 0) rmSync(sandboxes.pop()!, { recursive: true, force: true })
})

function write(root: string, rel: string, content: string): void {
  const abs = join(root, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, content, 'utf8')
}

function seedBacklogSkeleton(root: string): void {
  const pools = [
    '',
    '_archive',
    'issues',
    'bugs',
    'research',
    'methods',
    '_archive/settled_issues',
    '_archive/suspended_issues',
    '_archive/fixed_bugs',
    '_archive/suspended_bugs',
    '_archive/research',
    '_archive/legacy',
  ]
  for (const pool of pools) {
    write(root, `_backlog/${pool === '' ? '' : `${pool}/`}README.md`, '# Index\n')
  }
}

describe('W4-S1：backlog-close 与 notes-archive 纯逻辑沙盒闭环', () => {
  it('backlog-close 结案 issue + 归档失活 research 后直过 backlogLivenessProblems 零错，且 dry-run 零写盘', () => {
    const root = mkdtempSync(join(tmpdir(), 'w4-backlog-close-'))
    sandboxes.push(root)
    seedBacklogSkeleton(root)

    write(root, 'tests/tools/backlog-close-and-notes-archive.spec.ts', '// fixture pin target\n')
    write(root, 'notes/implemented/process/2026-12-26-demo.md', [
      '# Agent Note: demo',
      '',
      'Status: implemented',
      '',
      '> Owns: `docs/policy.md`',
      '> Pin: `tests/tools/backlog-close-and-notes-archive.spec.ts`',
      '> Supersedes: 无',
      '',
    ].join('\n'))
    write(root, 'notes/archived/process/2026-10-01-sealed.md', '# Agent Note: sealed\n\nStatus: implemented\nArchived: 2026-10-01\n\n[old](../../../_backlog/issues/2026-12-26-demo-issue.md)\n')
    write(root, '_backlog/issues/README.md', [
      '# issues',
      '| 问题卡 | 状态 |',
      '|---|---|',
      '| [2026-12-26-demo-issue.md](2026-12-26-demo-issue.md) | 待落地 |',
      '',
    ].join('\n'))
    write(root, '_backlog/_archive/settled_issues/README.md', [
      '# settled_issues',
      '本页独占索引（共 10 张）。',
      '| 日期 | 结论卡 | 状态 | 标题 |',
      '|---|---|---|---|',
      '',
    ].join('\n'))
    write(root, '_backlog/research/README.md', [
      '# research',
      '| 研究题 | 状态 | 一句话 |',
      '|---|---|---|',
      '| [demo-topic](demo-topic/README.md) | 已定性 | 示例研究 |',
      '',
    ].join('\n'))
    write(root, '_backlog/_archive/research/README.md', [
      '# archived research',
      '本页独占索引（共 2 题）。',
      '| 名头 | 材料 | 历史消费者 | 产出的卡 | 归档 |',
      '|---|---|---|---|---|',
      '',
    ].join('\n'))
    write(root, '_backlog/research/demo-topic/2026-12-26-findings.md', '---\ntopic: 示例\nintent: Verify archive.\n---\n# Findings\n')
    write(root, '_backlog/research/demo-topic/README.md', [
      '---',
      'status: 已定性',
      'opened: 2026-12-26',
      '---',
      '',
      '# Demo Research',
      '',
      '> 问题：示例研究问题',
      '> 消费者：[示例问题卡](../../issues/2026-12-26-demo-issue.md)',
      '> 产出的卡：[示例问题卡](../../issues/2026-12-26-demo-issue.md)',
      '> 结论：已收敛。',
      '',
      '## 材料',
      '- [findings](2026-12-26-findings.md)',
      '',
    ].join('\n'))
    write(root, '_backlog/issues/2026-12-26-demo-issue.md', [
      '---',
      'status: 待落地',
      'opened: 2026-12-26',
      '---',
      '',
      '# 推敲：示例问题卡',
      '',
      '> 立卡：2026-12-26 ｜ 状态：待落地 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否',
      '>',
      '> **结论/去向**：note — 待写',
      '> **来源研究**：[研究题](../research/demo-topic/README.md)',
      '',
      '参考 [Note](../../notes/implemented/process/2026-12-26-demo.md)。',
      '',
      '```markdown',
      '[fenced](../research/demo-topic/README.md)',
      '```',
      '',
    ].join('\n'))
    write(root, 'docs/policy.md', '活跃引用：[demo](../_backlog/issues/2026-12-26-demo-issue.md#节)\n')

    // 未传 --archive-research 时给出孤儿研究提醒
    const warnPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-demo-issue.md',
      date: '2026-12-26',
    })
    expect(warnPlan.orphanResearch).toEqual(['_backlog/research/demo-topic'])
    expect(warnPlan.warnings[0]).toContain('--archive-research')

    const dryPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-demo-issue.md',
      review: 'agent — 独立只读子代理盲审 BLOCKER=0',
      destination: 'note — 已落于 [demo](../../../notes/implemented/process/2026-12-26-demo.md)',
      date: '2026-12-26',
      archiveResearch: true,
    })

    // dry-run 必须零改盘
    applyBacklogClosePlan(root, dryPlan, { dryRun: true })
    expect(existsSync(join(root, '_backlog/issues/2026-12-26-demo-issue.md'))).toBe(true)
    expect(existsSync(join(root, '_backlog/_archive/settled_issues/2026-12-26-demo-issue.md'))).toBe(false)

    // 真实落地
    applyBacklogClosePlan(root, dryPlan)
    expect(existsSync(join(root, '_backlog/issues/2026-12-26-demo-issue.md'))).toBe(false)
    const archivedCard = readFileSync(join(root, '_backlog/_archive/settled_issues/2026-12-26-demo-issue.md'), 'utf8')
    expect(archivedCard).toContain('status: 已结')
    expect(archivedCard).toContain('状态：已结')
    expect(archivedCard).toContain('可关闭：是')
    expect(archivedCard).toContain('审查：agent — 独立只读子代理盲审 BLOCKER=0')
    // 目标相对路径 --destination 不被二次 rebase 破坏，且代码块内链接保持不动
    expect(archivedCard).toContain('note — 已落于 [demo](../../../notes/implemented/process/2026-12-26-demo.md)')
    expect(archivedCard).toContain('参考 [Note](../../../notes/implemented/process/2026-12-26-demo.md)')
    expect(archivedCard).toContain('../research/demo-topic/README.md')
    expect(archivedCard).toContain('[fenced](../research/demo-topic/README.md)')

    // 双边 README 更新与计数递增
    expect(readFileSync(join(root, '_backlog/issues/README.md'), 'utf8')).not.toContain('2026-12-26-demo-issue.md')
    const settledReadme = readFileSync(join(root, '_backlog/_archive/settled_issues/README.md'), 'utf8')
    expect(settledReadme).toContain('共 11 张')
    expect(settledReadme).toContain('| 2026-12-26 | [2026-12-26-demo-issue](2026-12-26-demo-issue.md) | 已结 | 推敲：示例问题卡 |')

    // 失活 research 同步归档、加归档横幅、并按 5 列索引与「共 N 题」登记
    expect(existsSync(join(root, '_backlog/research/demo-topic/README.md'))).toBe(false)
    const archivedRes = readFileSync(join(root, '_backlog/_archive/research/demo-topic/README.md'), 'utf8')
    expect(archivedRes).toContain('> 归档：2026-12-26')
    expect(archivedRes).toContain('../../settled_issues/2026-12-26-demo-issue.md')
    const archivedResIndex = readFileSync(join(root, '_backlog/_archive/research/README.md'), 'utf8')
    expect(archivedResIndex).toContain('共 3 题')
    expect(archivedResIndex).toContain('[demo-topic/](demo-topic/README.md) · Demo Research | 1 份 |')
    expect(archivedResIndex).toContain('../settled_issues/2026-12-26-demo-issue.md')

    // 活文档入链重写并保留 #anchor，而冻结 notes/archived/ 零改动
    expect(readFileSync(join(root, 'docs/policy.md'), 'utf8'))
      .toContain('../_backlog/_archive/settled_issues/2026-12-26-demo-issue.md#节')
    expect(readFileSync(join(root, 'notes/archived/process/2026-10-01-sealed.md'), 'utf8'))
      .toContain('../../../_backlog/issues/2026-12-26-demo-issue.md')

    // 真实门禁检验：归档后的整棵 _backlog 树过 backlogLivenessProblems 必须零错！
    expect(backlogLivenessProblems(join(root, '_backlog'))).toEqual([])
  })

  it('backlog-close 支持 bug 卡归档（fixed_bugs 格式）与叫停 issue（suspended_issues 格式）及非法入参 fail-closed', () => {
    const root = mkdtempSync(join(tmpdir(), 'w4-backlog-bug-'))
    sandboxes.push(root)
    seedBacklogSkeleton(root)

    write(root, '_backlog/bugs/README.md', '| BUG |\n|---|\n| [BUG-900](BUG-900-sample.md) |\n')
    write(root, '_backlog/_archive/fixed_bugs/README.md', '# fixed_bugs\n本页（共 1 张）\n| BUG | 状态 | opened | 标题 |\n|---|---|---|---|\n')
    write(root, '_backlog/bugs/BUG-900-sample.md', [
      '---',
      'status: 修复就绪',
      'severity: P1',
      'opened: 2026-12-26',
      '---',
      '',
      '# BUG-900：示例缺陷',
      '',
      '> 严重级别：P1（重要）｜发现：2026-12-26｜状态：修复就绪',
      '',
    ].join('\n'))
    const bugPlan = planBacklogClose(root, {
      cardRel: '_backlog/bugs/BUG-900-sample.md',
      review: 'agent — BLOCKER=0',
      date: '2026-12-26',
    })
    applyBacklogClosePlan(root, bugPlan)
    const fixedReadme = readFileSync(join(root, '_backlog/_archive/fixed_bugs/README.md'), 'utf8')
    expect(fixedReadme).toContain('共 2 张')
    expect(fixedReadme).toContain('| [BUG-900](BUG-900-sample.md) | 已修 | 2026-12-26 | BUG-900：示例缺陷 |')
    expect(readFileSync(join(root, '_backlog/_archive/fixed_bugs/BUG-900-sample.md'), 'utf8')).toContain('审查：agent — BLOCKER=0')
    expect(backlogLivenessProblems(join(root, '_backlog'))).toEqual([])

    write(root, '_backlog/issues/2026-12-26-pause.md', '---\nstatus: 推敲中\nopened: 2026-12-26\n---\n\n# 叫停卡\n\n> 立卡：2026-12-26 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：未定 ｜ 可关闭：否\n')
    write(root, '_backlog/_archive/suspended_issues/README.md', '# suspended\n| 问题卡 | 叫停日 | 一句话 |\n|---|---|---|\n')
    const suspPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-pause.md',
      outcome: 'suspended',
      date: '2026-12-26',
    })
    applyBacklogClosePlan(root, suspPlan)
    expect(readFileSync(join(root, '_backlog/_archive/suspended_issues/README.md'), 'utf8'))
      .toContain('| [2026-12-26-pause.md](2026-12-26-pause.md) | 2026-12-26 | 叫停卡 |')

    // 负例 fail-closed
    expect(() => planBacklogClose(root, { cardRel: 'docs/policy.md', date: '2026-12-26' })).toThrow(/must live under/)
    expect(() => planBacklogClose(root, { cardRel: '_backlog/issues/README.md', date: '2026-12-26' })).toThrow(/index file/)
    expect(() => planBacklogClose(root, { cardRel: '_backlog/issues/missing.md', date: '2026-12-26' })).toThrow(/not found/)
    write(root, '_backlog/bugs/BUG-901-bad.md', '---\nstatus: 待修\nopened: 2026-12-26\n---\n# Bad\n')
    expect(() => planBacklogClose(root, { cardRel: '_backlog/bugs/BUG-901-bad.md', outcome: 'settled', date: '2026-12-26' })).toThrow(/only close to "fixed"/)
    write(root, '_backlog/issues/2026-12-26-bad.md', '---\nstatus: 推敲中\nopened: 2026-12-26\n---\n# Bad\n')
    expect(() => planBacklogClose(root, { cardRel: '_backlog/issues/2026-12-26-bad.md', outcome: 'fixed', date: '2026-12-26' })).toThrow(/not "fixed"/)
  })

  it('notes-archive 在第 4 行精准插 Archived、重写活入链且绝不改冻结归档件出链，并拒绝非法输入', () => {
    const root = mkdtempSync(join(tmpdir(), 'w4-notes-archive-'))
    sandboxes.push(root)

    const liveNote = [
      '# Agent Note: sample decision',
      '',
      'Status: implemented',
      '',
      '> Owns: `docs/policy.md`',
      '',
      '## 问题',
      '见 [policy](../../../docs/policy.md)。',
      '',
    ].join('\n')
    const sealedSibling = [
      '# Agent Note: old sealed',
      '',
      'Status: implemented',
      'Archived: 2026-10-01',
      '',
      '引用 [sample](../../implemented/process/2026-12-01-sample.md)',
      '',
    ].join('\n')
    write(root, 'notes/implemented/process/2026-12-01-sample.md', liveNote)
    write(root, 'notes/archived/process/2026-10-01-old.md', sealedSibling)
    write(root, 'docs/policy.md', '依据 = [sample](../notes/implemented/process/2026-12-01-sample.md#决定)\n')

    const plan = planNotesArchive(root, {
      noteRel: 'notes/implemented/process/2026-12-01-sample.md',
      date: '2026-12-26',
    })
    // dry-run 零写盘
    applyNotesArchivePlan(root, plan, { dryRun: true })
    expect(existsSync(join(root, 'notes/implemented/process/2026-12-01-sample.md'))).toBe(true)

    applyNotesArchivePlan(root, plan)
    expect(existsSync(join(root, 'notes/implemented/process/2026-12-01-sample.md'))).toBe(false)
    const archived = readFileSync(join(root, 'notes/archived/process/2026-12-01-sample.md'), 'utf8')
    const lines = archived.split('\n')
    expect(lines[2]).toBe('Status: implemented')
    expect(lines[3]).toBe('Archived: 2026-12-26')
    // 归档件自身出链保持原样不改写
    expect(archived).toContain('../../../docs/policy.md')
    // 活文档入链已重写并保留 #anchor
    expect(readFileSync(join(root, 'docs/policy.md'), 'utf8'))
      .toContain('../notes/archived/process/2026-12-01-sample.md#决定')
    // 已有冻结归档件一字未改
    expect(readFileSync(join(root, 'notes/archived/process/2026-10-01-old.md'), 'utf8')).toBe(sealedSibling)

    // 负例 fail-closed
    expect(() => stampArchivedHeader('# bad\n\nStatus: proposed\n', '2026-12-26')).toThrow(/Status: implemented/)
    expect(() => stampArchivedHeader('# bad\n\nStatus: implemented\n', 'bad-date')).toThrow(/invalid calendar date/)
    expect(() => stampArchivedHeader('# bad\n\nStatus: implemented\nArchived: 2026-12-01\n', '2026-12-26')).toThrow(/already contains Archived/)
    expect(() => planNotesArchive(root, { noteRel: 'docs/policy.md', date: '2026-12-26' })).toThrow(/must match/)
    expect(() => planNotesArchive(root, { noteRel: 'notes/implemented/process/README.md', date: '2026-12-26' })).toThrow(/index file/)
    expect(() => planNotesArchive(root, { noteRel: 'notes/implemented/process/missing.md', date: '2026-12-26' })).toThrow(/not found/)
    expect(() => stampArchivedHeader('# ok\n\nStatus: implemented\n', '2026-99-99')).toThrow(/invalid calendar date/)
  })

  it('盲审回归：正文含 审查： 不污染状态行、ASCII 竖线不截断、suspended 保留可关闭、活 bug 消费者保住 research、notes-archive 覆盖全 md-links 源树与 settled_issues', () => {
    const root = mkdtempSync(join(tmpdir(), 'w4-interrogate-reg-'))
    sandboxes.push(root)
    seedBacklogSkeleton(root)

    write(root, 'tests/tools/pin-target.spec.ts', '// pin\n')
    write(root, 'notes/implemented/process/2026-12-26-reg.md', [
      '# Agent Note: reg',
      '',
      'Status: implemented',
      '',
      '> Owns: `docs/policy.md`',
      '> Pin: `tests/tools/pin-target.spec.ts`',
      '> Supersedes: 无',
      '',
    ].join('\n'))
    write(root, 'docs/policy.md', '# Policy\n')
    write(root, '_backlog/issues/README.md', '| 问题卡 |\n|---|\n| [2026-12-26-body-review.md](2026-12-26-body-review.md) |\n| [2026-12-26-ascii-pipe.md](2026-12-26-ascii-pipe.md) |\n')
    write(root, '_backlog/_archive/settled_issues/README.md', '# settled\n（共 0 张）\n| 日期 | 结论卡 | 状态 | 标题 |\n|---|---|---|---|\n')
    write(root, '_backlog/_archive/suspended_issues/README.md', '# suspended\n| 问题卡 | 叫停日 | 一句话 |\n|---|---|---|\n')

    // 1. BLOCKER 1: body prose contains `审查：` AND card uses ASCII `|` pipe — must NOT corrupt body or truncate status line
    write(root, '_backlog/issues/2026-12-26-body-review.md', [
      '---',
      'status: 待落地',
      'opened: 2026-12-26',
      '---',
      '',
      '# 推敲：正文含审查字样',
      '',
      '> 立卡：2026-12-26 | 状态：待落地 | 类型：Task | 毕业：做 | 可关闭：否',
      '>',
      '> **结论/去向**：note — 待定',
      '',
      '## 关闭条件',
      '状态行严禁写 `审查：跳过`，必须走独立盲审。',
      '',
    ].join('\n'))
    const bodyPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-body-review.md',
      review: 'agent — 独立只读盲审 BLOCKER=0',
      destination: 'note — 已落于 [reg](../../../notes/implemented/process/2026-12-26-reg.md)',
      date: '2026-12-26',
    })
    applyBacklogClosePlan(root, bodyPlan)
    const closedBody = readFileSync(join(root, '_backlog/_archive/settled_issues/2026-12-26-body-review.md'), 'utf8')
    expect(closedBody).toContain('> 立卡：2026-12-26 | 状态：已结 | 类型：Task | 毕业：做 | 可关闭：是 | 审查：agent — 独立只读盲审 BLOCKER=0')
    expect(closedBody).toContain('状态行严禁写 `审查：跳过`，必须走独立盲审。')
    expect(backlogLivenessProblems(join(root, '_backlog'))).toEqual([])

    // 2. NIT 5: suspended outcome keeps 可关闭：否 intact & NIT 6 rejects invalid calendar date
    write(root, '_backlog/issues/2026-12-26-ascii-pipe.md', '---\nstatus: 推敲中\nopened: 2026-12-26\n---\n\n# 叫停示例\n\n> 立卡：2026-12-26 | 状态：推敲中 | 类型：Task | 毕业：未定 | 可关闭：否\n')
    expect(() => planBacklogClose(root, { cardRel: '_backlog/issues/2026-12-26-ascii-pipe.md', outcome: 'suspended', date: '2026-02-30' })).toThrow(/invalid calendar date/)
    const suspPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-ascii-pipe.md',
      outcome: 'suspended',
      date: '2026-12-26',
    })
    applyBacklogClosePlan(root, suspPlan)
    const suspendedText = readFileSync(join(root, '_backlog/_archive/suspended_issues/2026-12-26-ascii-pipe.md'), 'utf8')
    expect(suspendedText).toContain('状态：叫停')
    expect(suspendedText).toContain('可关闭：否')

    // 3. WARNING 4: active bug in research > 消费者： prevents prematurely classifying research as orphan
    write(root, '_backlog/bugs/README.md', '# bugs\n| [BUG-905](BUG-905-active.md) |\n')
    write(root, '_backlog/bugs/BUG-905-active.md', '---\nstatus: 调查中\nseverity: P1\nopened: 2026-12-26\n---\n# BUG-905\n\n> 严重级别：P1 ｜ 发现：2026-12-26 ｜ 状态：调查中\n')
    write(root, '_backlog/research/README.md', '# research\n| [shared-topic](shared-topic/README.md) |\n')
    write(root, '_backlog/research/shared-topic/README.md', [
      '---',
      'status: 已定性',
      'opened: 2026-12-26',
      '---',
      '# Shared Topic',
      '> 问题：共享研究',
      '> 消费者：[issue](../../issues/2026-12-26-shared.md) · [BUG-905](../../bugs/BUG-905-active.md)',
      '> 产出的卡：—',
      '> 结论：持续跟踪',
      '',
    ].join('\n'))
    write(root, '_backlog/issues/README.md', '# issues\n| [2026-12-26-shared.md](2026-12-26-shared.md) |\n')
    write(root, '_backlog/issues/2026-12-26-shared.md', [
      '---',
      'status: 推敲中',
      'opened: 2026-12-26',
      '---',
      '# Shared Issue',
      '> 立卡：2026-12-26 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：未定 ｜ 可关闭：否',
      '> **来源研究**：[shared](../research/shared-topic/README.md)',
      '',
    ].join('\n'))
    const sharedPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-shared.md',
      date: '2026-12-26',
      archiveResearch: true,
    })
    expect(sharedPlan.orphanResearch).toEqual([])

    // 4. BLOCKER 2: notes-archive rewrites tools/, tests/, AND _backlog/_archive/settled_issues/
    //    so md-links & backlogLivenessProblems both stay green
    write(root, 'tools/sim/README.md', '# Sim\n\nSee [reg](../../notes/implemented/process/2026-12-26-reg.md).\n')
    write(root, 'tests/README.md', '# Tests\n\nSee [reg](../notes/implemented/process/2026-12-26-reg.md).\n')
    const notePlan = planNotesArchive(root, {
      noteRel: 'notes/implemented/process/2026-12-26-reg.md',
      date: '2026-12-26',
    })
    applyNotesArchivePlan(root, notePlan)
    expect(readFileSync(join(root, 'tools/sim/README.md'), 'utf8')).toContain('../../notes/archived/process/2026-12-26-reg.md')
    expect(readFileSync(join(root, 'tests/README.md'), 'utf8')).toContain('../notes/archived/process/2026-12-26-reg.md')
    expect(readFileSync(join(root, '_backlog/_archive/settled_issues/2026-12-26-body-review.md'), 'utf8'))
      .toContain('../../../notes/archived/process/2026-12-26-reg.md')
    expect(validateMarkdownLinks(root).violations).toEqual([])
    expect(backlogLivenessProblems(join(root, '_backlog'))).toEqual([])
  })

  it('终审回归：非 md 研究资产链接保留、bug 卡独占研究同迁、docs 消费者保住研究、notes-archive 同步改写 Supersedes 过 noteEdgeProblems', () => {
    const root = mkdtempSync(join(tmpdir(), 'w4-round2-reg-'))
    sandboxes.push(root)
    seedBacklogSkeleton(root)

    write(root, 'docs/policy.md', '# Policy\n')
    write(root, 'tests/tools/pin.spec.ts', '// pin\n')

    // 1. BLOCKER 1: non-.md asset (prototype.html + ux/shot.png) inside moved research topic stays relative
    const resIndex = [
      '# research',
      '| [proto-topic](proto-topic/README.md) |',
      '| [bug-topic](bug-topic/README.md) |',
      '| [doc-topic](doc-topic/README.md) |',
      '',
    ].join('\n')
    write(root, '_backlog/research/README.md', resIndex)
    const archResIndex = [
      '# archived research',
      '（共 0 题）',
      '| 名头 | 材料 | 历史消费者 | 产出的卡 | 归档 |',
      '|---|---|---|---|---|',
      '',
    ].join('\n')
    write(root, '_backlog/_archive/research/README.md', archResIndex)
    write(root, '_backlog/_archive/settled_issues/README.md', '# settled\n（共 0 张）\n| 日期 | 结论卡 | 状态 | 标题 |\n|---|---|---|---|\n')
    write(root, '_backlog/_archive/fixed_bugs/README.md', '# fixed\n（共 0 张）\n| BUG | 状态 | opened | 标题 |\n|---|---|---|---|\n')
    write(root, '_backlog/research/proto-topic/prototype.html', '<html>ok</html>\n')
    write(root, '_backlog/research/proto-topic/ux/shot.png', 'png\n')
    write(root, '_backlog/research/proto-topic/README.md', [
      '---',
      'status: 已定性',
      'opened: 2026-12-26',
      '---',
      '# Proto Topic',
      '> 问题：原型调研',
      '> 消费者：[t1](../../issues/2026-12-26-t1.md)',
      '> 产出的卡：[t1](../../issues/2026-12-26-t1.md)',
      '> 结论：完成',
      '',
      '## 材料',
      '- [原型](prototype.html)',
      '- [截图](ux/shot.png)',
      '',
    ].join('\n'))
    write(root, '_backlog/issues/README.md', '# issues\n| [2026-12-26-t1.md](2026-12-26-t1.md) |\n| [2026-12-26-t3.md](2026-12-26-t3.md) |\n')
    write(root, '_backlog/issues/2026-12-26-t1.md', [
      '---',
      'status: 待落地',
      'opened: 2026-12-26',
      '---',
      '# T1',
      '> 立卡：2026-12-26 ｜ 状态：待落地 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否',
      '> **结论/去向**：note — 待定',
      '> **来源研究**：[proto](../research/proto-topic/README.md) · [html](../research/proto-topic/prototype.html)',
      '',
    ].join('\n'))
    write(root, 'notes/implemented/process/2026-12-01-old.md', [
      '# Agent Note: old',
      '',
      'Status: implemented',
      '',
      '> Owns: `docs/policy.md`',
      '> Pin: `tests/tools/pin.spec.ts`',
      '> Supersedes: 无',
      '',
    ].join('\n'))
    write(root, 'notes/implemented/process/2026-12-26-new.md', [
      '# Agent Note: new',
      '',
      'Status: implemented',
      '',
      '> Owns: `tests/tools/pin.spec.ts`',
      '> Pin: `tests/tools/pin.spec.ts`',
      '> Supersedes: 部分 notes/implemented/process/2026-12-01-old.md（收口替代）',
      '',
      '详见 `notes/implemented/process/2026-12-01-old.md`。',
      '',
    ].join('\n'))

    const protoPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-t1.md',
      review: 'agent — BLOCKER=0',
      destination: 'note — 已落于 [new](../../../notes/implemented/process/2026-12-26-new.md)',
      date: '2026-12-26',
      archiveResearch: true,
    })
    applyBacklogClosePlan(root, protoPlan)
    const archivedProtoReadme = readFileSync(join(root, '_backlog/_archive/research/proto-topic/README.md'), 'utf8')
    expect(archivedProtoReadme).toContain('[原型](./prototype.html)')
    expect(archivedProtoReadme).toContain('[截图](./ux/shot.png)')
    expect(archivedProtoReadme).not.toContain('../../../research/proto-topic')
    const archivedT1 = readFileSync(join(root, '_backlog/_archive/settled_issues/2026-12-26-t1.md'), 'utf8')
    expect(archivedT1).toContain('[html](../research/proto-topic/prototype.html)')

    // 2. BLOCKER 2: closing a bug card that is sole consumer of an active research topic detects & archives it
    write(root, '_backlog/bugs/README.md', '# bugs\n| [BUG-999](BUG-999-test.md) |\n')
    write(root, '_backlog/bugs/BUG-999-test.md', [
      '---',
      'status: 修复就绪',
      'severity: P1',
      'opened: 2026-12-26',
      '---',
      '# BUG-999：独占研究缺陷',
      '> 严重级别：P1 ｜ 发现：2026-12-26 ｜ 状态：修复就绪',
      '',
    ].join('\n'))
    write(root, '_backlog/research/bug-topic/README.md', [
      '---',
      'status: 已定性',
      'opened: 2026-12-26',
      '---',
      '# Bug Topic',
      '> 问题：缺陷根因调研',
      '> 消费者：[BUG-999](../../bugs/BUG-999-test.md)',
      '> 产出的卡：[BUG-999](../../bugs/BUG-999-test.md)',
      '> 结论：根因明确',
      '',
    ].join('\n'))
    const bugPlan = planBacklogClose(root, {
      cardRel: '_backlog/bugs/BUG-999-test.md',
      review: 'agent — BLOCKER=0',
      date: '2026-12-26',
      archiveResearch: true,
    })
    expect(bugPlan.orphanResearch).toEqual(['_backlog/research/bug-topic'])
    applyBacklogClosePlan(root, bugPlan)
    expect(existsSync(join(root, '_backlog/_archive/research/bug-topic/README.md'))).toBe(true)

    // 3. WARNING 4: live docs/ consumer in > 消费者： prevents classifying research as orphan
    write(root, '_backlog/research/doc-topic/README.md', [
      '---',
      'status: 已定性',
      'opened: 2026-12-26',
      '---',
      '# Doc Topic',
      '> 问题：被活文档引用的研究',
      '> 消费者：[t3](../../issues/2026-12-26-t3.md) · [policy](../../../docs/policy.md)',
      '> 产出的卡：[t3](../../issues/2026-12-26-t3.md)',
      '> 结论：长期参考',
      '',
    ].join('\n'))
    write(root, '_backlog/issues/2026-12-26-t3.md', [
      '---',
      'status: 待落地',
      'opened: 2026-12-26',
      '---',
      '# T3',
      '> 立卡：2026-12-26 ｜ 状态：待落地 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否',
      '> **结论/去向**：note — 待定',
      '> **来源研究**：[doc-topic](../research/doc-topic/README.md)',
      '',
    ].join('\n'))
    const docConsumerPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-t3.md',
      review: 'agent — BLOCKER=0',
      destination: 'note — 已落于 [new](../../../notes/implemented/process/2026-12-26-new.md)',
      date: '2026-12-26',
      archiveResearch: true,
    })
    expect(docConsumerPlan.orphanResearch).toEqual([])
    applyBacklogClosePlan(root, docConsumerPlan)
    expect(backlogLivenessProblems(join(root, '_backlog'))).toEqual([])

    // 4. BLOCKER 3: notes-archive rewrites repo-relative > Supersedes: & backticked path so noteEdgeProblems stays clean
    const archiveOldPlan = planNotesArchive(root, {
      noteRel: 'notes/implemented/process/2026-12-01-old.md',
      date: '2026-12-26',
    })
    applyNotesArchivePlan(root, archiveOldPlan)
    const updatedNew = readFileSync(join(root, 'notes/implemented/process/2026-12-26-new.md'), 'utf8')
    expect(updatedNew).toContain('> Supersedes: 部分 notes/archived/process/2026-12-01-old.md（收口替代）')
    expect(updatedNew).toContain('详见 `notes/archived/process/2026-12-01-old.md`。')
    expect(noteEdgeProblems({
      text: updatedNew,
      file: 'notes/implemented/process/2026-12-26-new.md',
      lifecycle: 'implemented',
      root,
    })).toEqual([])

    // 5. WARNING 1-3 收尾：bugs/README 研究提示随迁改链、缺「结论/去向」自动插入、ASCII 冒号与多行消费者均识别
    write(root, '_backlog/bugs/README.md', '# bugs\n> 关联：[w1-topic](../research/w1-topic/README.md)\n| [BUG-998](BUG-998-w.md) |\n')
    const bug998 = [
      '---',
      'status: 修复就绪',
      'severity: P1',
      'opened: 2026-12-26',
      '---',
      '# BUG-998',
      '> 严重级别：P1 ｜ 发现：2026-12-26 ｜ 状态：修复就绪',
      '',
    ].join('\n')
    write(root, '_backlog/bugs/BUG-998-w.md', bug998)
    const resIndex2 = [
      '# research',
      '| [doc-topic](doc-topic/README.md) |',
      '| [w1-topic](w1-topic/README.md) |',
      '| [multi-topic](multi-topic/README.md) |',
      '',
    ].join('\n')
    write(root, '_backlog/research/README.md', resIndex2)
    const w1Topic = [
      '---',
      'status: 已定性',
      'opened: 2026-12-26',
      '---',
      '# W1',
      '> 问题：p',
      '> 消费者：[BUG-998](../../bugs/BUG-998-w.md)',
      '> 产出的卡：—',
      '> 结论：ok',
      '',
    ].join('\n')
    write(root, '_backlog/research/w1-topic/README.md', w1Topic)
    const w1Plan = planBacklogClose(root, {
      cardRel: '_backlog/bugs/BUG-998-w.md',
      review: 'agent — BLOCKER=0',
      date: '2026-12-26',
      archiveResearch: true,
    })
    applyBacklogClosePlan(root, w1Plan)
    expect(readFileSync(join(root, '_backlog/bugs/README.md'), 'utf8')).toContain('../_archive/research/w1-topic/README.md')

    write(root, '_backlog/research/multi-topic/README.md', [
      '---',
      'status: 已定性',
      'opened: 2026-12-26',
      '---',
      '# Multi',
      '> 问题：p',
      '> 消费者: [nodest](../../issues/2026-12-26-nodest.md)',
      '>   · [policy](../../../docs/policy.md)',
      '> 产出的卡：—',
      '> 结论：ok',
      '',
    ].join('\n'))
    write(root, '_backlog/issues/README.md', '# issues\n| [2026-12-26-nodest.md](2026-12-26-nodest.md) |\n')
    const nodestCard = [
      '---',
      'status: 推敲中',
      'opened: 2026-12-26',
      '---',
      '# NoDest',
      '> 立卡：2026-12-26 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否',
      '',
    ].join('\n')
    write(root, '_backlog/issues/2026-12-26-nodest.md', nodestCard)
    const nodestPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-nodest.md',
      review: 'agent — BLOCKER=0',
      destination: 'note — [new](../../../notes/implemented/process/2026-12-26-new.md)',
      date: '2026-12-26',
      archiveResearch: true,
    })
    expect(nodestPlan.orphanResearch).toEqual([])
    applyBacklogClosePlan(root, nodestPlan)
    expect(readFileSync(join(root, '_backlog/_archive/settled_issues/2026-12-26-nodest.md'), 'utf8'))
      .toContain('> **结论/去向**：note — [new](../../../notes/implemented/process/2026-12-26-new.md)')
    expect(backlogLivenessProblems(join(root, '_backlog'))).toEqual([])
  })
})
