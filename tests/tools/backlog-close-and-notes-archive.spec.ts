import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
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

describe('W4-S1：backlog-close 与 notes-archive 纯逻辑沙盒闭环', () => {
  it('backlog-close 结案 issue、重写相对链、更新双边 README、检测并归档失活 research，且 dry-run 零写盘', () => {
    const root = mkdtempSync(join(tmpdir(), 'w4-backlog-close-'))
    sandboxes.push(root)

    write(root, 'notes/implemented/process/2026-12-26-demo.md', '# Agent Note: demo\n\nStatus: implemented\n')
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
      '| 2026-12-01 | [old](old.md) | 已结 | 旧卡 |',
      '',
    ].join('\n'))
    write(root, '_backlog/research/README.md', [
      '# research',
      '| 题 |',
      '|---|',
      '| [demo-topic](demo-topic/README.md) |',
      '',
    ].join('\n'))
    write(root, '_backlog/_archive/research/README.md', [
      '# archived research',
      '本页独占索引（共 2 张）。',
      '| 日期 | 题 | 标题 |',
      '|---|---|---|',
      '',
    ].join('\n'))
    write(root, '_backlog/research/demo-topic/README.md', [
      '# Demo Research',
      '',
      '见 [issue](../../issues/2026-12-26-demo-issue.md)。',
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
    ].join('\n'))
    write(root, 'docs/policy.md', '活跃引用：[demo](../_backlog/issues/2026-12-26-demo-issue.md)\n')

    const dryPlan = planBacklogClose(root, {
      cardRel: '_backlog/issues/2026-12-26-demo-issue.md',
      review: 'agent — BLOCKER=0',
      destination: 'note — 已落于 [demo](../../../notes/implemented/process/2026-12-26-demo.md)',
      date: '2026-12-26',
      archiveResearch: true,
    })
    expect(dryPlan.orphanResearch).toEqual(['_backlog/research/demo-topic'])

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
    expect(archivedCard).toContain('审查：agent — BLOCKER=0')
    expect(archivedCard).toContain('../../../notes/implemented/process/2026-12-26-demo.md')
    expect(archivedCard).toContain('../research/demo-topic/README.md')

    // 双边 README 更新与计数递增
    expect(readFileSync(join(root, '_backlog/issues/README.md'), 'utf8')).not.toContain('2026-12-26-demo-issue.md')
    const settledReadme = readFileSync(join(root, '_backlog/_archive/settled_issues/README.md'), 'utf8')
    expect(settledReadme).toContain('共 11 张')
    expect(settledReadme).toContain('[2026-12-26-demo-issue](2026-12-26-demo-issue.md)')

    // 失活 research 同步归档并加归档横幅
    expect(existsSync(join(root, '_backlog/research/demo-topic/README.md'))).toBe(false)
    const archivedRes = readFileSync(join(root, '_backlog/_archive/research/demo-topic/README.md'), 'utf8')
    expect(archivedRes).toContain('> 归档：2026-12-26')
    expect(archivedRes).toContain('../../settled_issues/2026-12-26-demo-issue.md')

    // 活文档入链重写，而冻结 notes/archived/ 零改动
    expect(readFileSync(join(root, 'docs/policy.md'), 'utf8')).toContain('../_backlog/_archive/settled_issues/2026-12-26-demo-issue.md')
    expect(readFileSync(join(root, 'notes/archived/process/2026-10-01-sealed.md'), 'utf8'))
      .toContain('../../../_backlog/issues/2026-12-26-demo-issue.md')
  })

  it('notes-archive 在第 4 行精准插 Archived、重写活入链且绝不改冻结归档件出链', () => {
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

    expect(() => stampArchivedHeader('# bad\n\nStatus: proposed\n', '2026-12-26')).toThrow(/Status: implemented/)
  })
})
