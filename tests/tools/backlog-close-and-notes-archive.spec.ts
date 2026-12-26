import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { backlogLivenessProblems } from '../../checks/lib/backlog-liveness.ts'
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
    expect(() => stampArchivedHeader('# bad\n\nStatus: implemented\n', 'bad-date')).toThrow(/invalid date/)
    expect(() => stampArchivedHeader('# bad\n\nStatus: implemented\nArchived: 2026-12-01\n', '2026-12-26')).toThrow(/already contains Archived/)
    expect(() => planNotesArchive(root, { noteRel: 'docs/policy.md', date: '2026-12-26' })).toThrow(/must match/)
    expect(() => planNotesArchive(root, { noteRel: 'notes/implemented/process/README.md', date: '2026-12-26' })).toThrow(/index file/)
    expect(() => planNotesArchive(root, { noteRel: 'notes/implemented/process/missing.md', date: '2026-12-26' })).toThrow(/not found/)
  })
})
