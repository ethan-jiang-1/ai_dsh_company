import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { backlogLivenessProblems } from '../../checks/lib/backlog-liveness.ts'
import { coverageReport, fixedBugs, renderCoverage } from '../../tools/lib/repo/bug-coverage.ts'
import { classLabelForId, computeEscapeRateLedger, extractBugModules, loadBugRecords, parseFrontmatterDate } from '../../tools/lib/repo/escape-ledger.ts'
import {
  BUG_COVERAGE_RATCHET_SINCE,
  ESCAPE_STATS_REL_PATH,
  LEDGER_REL_PATH,
  backlogEscapeStatsProblems,
  backlogLedgerProblems,
  bugFileMatchesNumber,
  bugIntervalsContain,
  buildPrunedColdBugsForStats,
  compareBugIds,
  countBugIntervals,
  derivePrunedIds,
  emptyBacklogArchiveLedger,
  expandBugIntervals,
  findEpochForBugId,
  findEpochForResearch,
  findEpochForSettledIssue,
  findPrunableArchiveRefsInMarkdown,
  formatBugId,
  idsToBugIntervals,
  isPrunableArchiveRelPath,
  isPrunedArchiveRelPath,
  issueStemDate,
  maxBugIdInIntervals,
  maxSettledIssueDate,
  mergeBugIntervals,
  parseBugNumber,
  normalizeBugIntervals,
  parseBacklogArchiveLedger,
  parseBacklogEscapeStatsFile,
  prunableArchivePinKey,
  readBacklogArchiveLedger,
  readBacklogEscapeStatsFile,
  renderBacklogArchiveLedger,
  renderBacklogEscapeStatsFile,
  rollEscapeStats,
  totalFixedCountInEscapeStats,
} from '../../tools/lib/repo/backlog-ledger.ts'

const temps: string[] = []

function makeTempDir(prefix = 'ledger-spec-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  temps.push(dir)
  return dir
}

function writeRel(root: string, rel: string, content: string): void {
  const full = join(root, rel)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, content, 'utf8')
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

function validEpoch() {
  const bugIntervals: Array<readonly [number, number]> = [[1, 3], [5, 5], [10, 12]]
  const postRatchetBugIntervals: Array<readonly [number, number]> = [[10, 12]]
  return {
    id: 'epoch-001',
    gcAt: '2026-12-13T00:00:00Z',
    parentSha: 'a'.repeat(40),
    settledIssues: ['261001-alpha', '2026-10-05-beta'],
    bugIntervals,
    nonFixedBugIds: [2],
    postRatchetBugIntervals,
    research: ['topic-a'],
    prunedCount: 12,
    prunedBytes: 4096,
  }
}

describe('backlog-ledger: 区间运算与日期工具', () => {
  it('normalizeBugIntervals / mergeBugIntervals / idsToBugIntervals 排序并合并相邻与重叠区间', () => {
    expect(normalizeBugIntervals([])).toEqual([])
    expect(normalizeBugIntervals([[8, 5], [1, 3], [4, 4], [10, 12], [11, 14]])).toEqual([[1, 8], [10, 14]])
    expect(mergeBugIntervals([[1, 2]], [[3, 5], [9, 9]])).toEqual([[1, 5], [9, 9]])
    expect(idsToBugIntervals([5, 3, 4, 3, 1, 0, -2])).toEqual([[1, 1], [3, 5]])
    expect(expandBugIntervals([[1, 2], [5, 6]])).toEqual([1, 2, 5, 6])
    expect(countBugIntervals([[1, 3], [5, 5]])).toBe(4)
    expect(maxBugIdInIntervals([])).toBe(0)
    expect(maxBugIdInIntervals([[2, 4], [10, 12]])).toBe(12)
  })

  it('bugIntervalsContain 二分查找边界精确', () => {
    const intervals = [[2, 4], [8, 10], [20, 20]] as const
    for (const hit of [2, 3, 4, 8, 9, 10, 20]) expect(bugIntervalsContain(intervals, hit)).toBe(true)
    for (const miss of [0, 1, 5, 7, 11, 19, 21]) expect(bugIntervalsContain(intervals, miss)).toBe(false)
  })

  it('issueStemDate 与 maxSettledIssueDate 识别长短日期并过滤非法月日', () => {
    expect(issueStemDate('2026-11-05-card')).toBe('2026-11-05')
    expect(issueStemDate('261108-card')).toBe('2026-11-08')
    expect(issueStemDate('261301-bad-month')).toBeNull()
    expect(issueStemDate('261100-bad-day')).toBeNull()
    expect(issueStemDate('2026-02-30-rollover')).toBeNull()
    expect(issueStemDate('260230-short-rollover')).toBeNull()
    expect(issueStemDate('no-date-stem')).toBeNull()
    expect(maxSettledIssueDate(['260928-a', '2026-10-12-b', 'misc'])).toBe('2026-10-12')
  })
})

describe('backlog-ledger: 闭式 Schema 校验与查找边界', () => {
  it('空账本、序列化往返与合法 epoch 通过闭式校验并支持派生查找', () => {
    const empty = emptyBacklogArchiveLedger('2026-12-13T00:00:00Z')
    const emptyText = renderBacklogArchiveLedger(empty)
    expect(emptyText).toContain('"epochs": []')
    const emptyParsed: unknown = JSON.parse(emptyText)
    expect(parseBacklogArchiveLedger(emptyParsed).problems).toEqual([])

    const full = {
      version: 1 as const,
      updatedAt: '2026-12-13T01:00:00Z',
      watermark: { maxPrunedBugId: 12, maxPrunedIssueDate: '2026-10-05' },
      epochs: [validEpoch()],
    }
    const twoEpochsLedger = {
      version: 1 as const,
      updatedAt: '2026-12-13T02:00:00Z',
      watermark: { maxPrunedBugId: 20, maxPrunedIssueDate: '2026-10-12' },
      epochs: [
        validEpoch(),
        {
          id: 'epoch-002',
          gcAt: '2026-12-13T02:00:00Z',
          parentSha: 'd'.repeat(40),
          settledIssues: ['2026-10-12-gamma'],
          bugIntervals: [[15, 20]] as Array<readonly [number, number]>,
          nonFixedBugIds: [],
          postRatchetBugIntervals: [],
          research: ['topic-b'],
          prunedCount: 8,
          prunedBytes: 2048,
        },
      ],
    }
    const twoEpochsText = renderBacklogArchiveLedger(twoEpochsLedger)
    expect(twoEpochsText).not.toContain('"pinnedOut"')
    expect(twoEpochsText.trimEnd().split('\n').length).toBeLessThan(35)
    const twoEpochsParsed: unknown = JSON.parse(twoEpochsText)
    expect(parseBacklogArchiveLedger(twoEpochsParsed).problems).toEqual([])

    const emptyStatsText = renderBacklogEscapeStatsFile({
      version: 1,
      updatedAt: '2026-12-13T01:00:00Z',
      windowDays: 90,
      asOf: '2026-12-13',
      olderFixedCount: 0,
      daily: [],
    })
    expect(emptyStatsText).toContain('"daily": []')
    expect(emptyStatsText).not.toContain('"undatedFixed"')
    const emptyStatsParsed: unknown = JSON.parse(emptyStatsText)
    expect(parseBacklogEscapeStatsFile(emptyStatsParsed).problems).toEqual([])

    const statsPayload = {
      version: 1 as const,
      updatedAt: '2026-12-13T01:00:00Z',
      windowDays: 90,
      asOf: '2026-12-13',
      olderFixedCount: 1,
      undatedFixed: {
        fixedCount: 1,
        classCounts: { '1': 1 },
        moduleCounts: { 'theme:old': 1 },
        bugIntervals: [[1, 1]] as Array<readonly [number, number]>,
      },
      daily: [
        {
          date: '2026-11-20',
          fixedCount: 2,
          classCounts: { '1': 1, '9': 1 },
          moduleCounts: { 'checks/a.ts': 2 },
          bugIntervals: [[10, 11]] as Array<readonly [number, number]>,
        },
        {
          date: '2026-11-21',
          fixedCount: 1,
          classCounts: { '1': 1 },
          moduleCounts: { 'checks/b.ts': 1 },
          bugIntervals: [[12, 12]] as Array<readonly [number, number]>,
        },
      ],
    }
    const statsText = renderBacklogEscapeStatsFile(statsPayload)
    expect(statsText.trimEnd().split('\n').filter(l => l.trimStart().startsWith('{"date":'))).toHaveLength(2)
    const statsParsed: unknown = JSON.parse(statsText)
    const parsedStats = parseBacklogEscapeStatsFile(statsParsed)
    expect(parsedStats.problems).toEqual([])
    expect(parsedStats.stats).not.toBeNull()
    const parsed = parseBacklogArchiveLedger(full)
    expect(parsed.problems).toEqual([])
    expect(parsed.ledger).not.toBeNull()
    const ledger = parsed.ledger
    if (ledger === null) return

    const derived = derivePrunedIds(ledger)
    expect(derived.nonFixedBugIds.has(2)).toBe(true)
    expect(derived.settledIssues.has('261001-alpha')).toBe(true)
    expect(derived.researchSlugs.has('topic-a')).toBe(true)
    expect(findEpochForBugId(ledger, 5)?.id).toBe('epoch-001')
    expect(findEpochForBugId(ledger, 99)).toBeUndefined()
    expect(findEpochForSettledIssue(ledger, '261001-alpha')?.id).toBe('epoch-001')
    expect(findEpochForResearch(ledger, 'topic-a')?.id).toBe('epoch-001')

    expect(isPrunedArchiveRelPath('./_backlog/_archive/fixed_bugs/BUG-005-x.md', derived)).toBe(true)
    expect(isPrunedArchiveRelPath('_backlog/_archive/fixed_bugs/BUG-009-x.md', derived)).toBe(false)
    expect(isPrunedArchiveRelPath('_backlog/_archive/settled_issues/261001-alpha.md', derived)).toBe(true)
    expect(isPrunedArchiveRelPath('_backlog/_archive/settled_issues/README.md', derived)).toBe(false)
    expect(isPrunedArchiveRelPath('_backlog/_archive/research/topic-a/notes.md', derived)).toBe(true)
    expect(isPrunedArchiveRelPath('_backlog/_archive/research/README.md', derived)).toBe(false)
    expect(isPrunedArchiveRelPath('_backlog/_archive/legacy/polish.md', derived)).toBe(false)
  })

  it('拒绝未知键、无效类型、重叠区间、nonFixed/postRatchet 越界与 watermark 漂移', () => {
    expect(parseBacklogArchiveLedger(null).problems[0]).toContain('JSON 对象')

    const broken = {
      version: 2,
      updatedAt: 'bad-date',
      extraTop: true,
      watermark: { maxPrunedBugId: -1, maxPrunedIssueDate: '2026-99-99', extraWm: 1 },
      epochs: [
        {
          id: 'bad-id',
          gcAt: 'Dec 13, 2026',
          parentSha: 'short',
          settledIssues: ['README', 'AGENTS', '../escape', 42],
          bugIntervals: [[5, 3], [1, 2], [2, 4], [10]],
          nonFixedBugIds: [99, 1, 1],
          postRatchetBugIntervals: [[1, 2], [99, 100]],
          research: ['', '..', 'a/b', 'README', 'README.md', 'AGENTS', 'AGENTS.md', 'a\\b', { slug: 'legacy' }],
          pinnedOut: [''],
          prunedCount: -1,
          prunedBytes: 'x',
          extraEpoch: 1,
        },
        'not-an-obj',
      ],
    }
    const { ledger, problems } = parseBacklogArchiveLedger(broken)
    expect(ledger).toBeNull()
    const joined = problems.join('\n')
    expect(joined).toContain('extraTop')
    expect(joined).toContain('ledger.version')
    expect(joined).toContain('extraWm')
    expect(joined).toContain('存在未定义字段 pinnedOut')
    expect(joined).toContain('必须为非空字符串')
    expect(joined).toContain('必须为不含 / 的非空研究题目录名')

    expect(parseBacklogEscapeStatsFile(null).problems[0]).toContain('JSON 对象')
    const brokenStats = parseBacklogEscapeStatsFile({
      version: 2,
      updatedAt: 'bad',
      windowDays: 0,
      asOf: 'invalid',
      olderFixedCount: -1,
      extraStats: true,
      daily: [
        'not-obj',
        { date: '2026-11-20', fixedCount: 1, classCounts: { '99': 1, '': 1 }, moduleCounts: { a: 3 }, bugIntervals: [[1, 2]], extraB: 1 },
        { date: '2026-11-19', fixedCount: 1, classCounts: 'bad', moduleCounts: null, bugIntervals: [[1, 1]] },
      ],
      undatedFixed: 'not-obj',
    })
    expect(brokenStats.stats).toBeNull()
    const statsJoined = brokenStats.problems.join('\n')
    expect(statsJoined).toContain('escape-stats.version')
    expect(statsJoined).toContain('classCounts 总和')
    expect(statsJoined).toContain('严格按日期升序排列')
  })

  it('拒绝跨 epoch 重叠、重复 settledIssues/research、nonFixed 与 postRatchet 冲突及 watermark/escape-stats 失配', () => {
    const ep1 = validEpoch()
    const ep2 = {
      ...validEpoch(),
      id: 'epoch-001',
      bugIntervals: [[12, 15]],
      nonFixedBugIds: [12],
      postRatchetBugIntervals: [[12, 13]],
    }
    const { problems } = parseBacklogArchiveLedger({
      version: 1,
      updatedAt: '2026-12-13T00:00:00Z',
      watermark: { maxPrunedBugId: 1, maxPrunedIssueDate: '2026-01-01' },
      epochs: [ep1, ep2],
    })
    const msg = problems.join('\n')
    expect(msg).toContain('重复 epoch id')
    expect(msg).toContain('与前序 epoch 重叠')
    expect(msg).toContain('settledIssues 重复记录')
    expect(msg).toContain('research 重复记录')
    expect(msg).toContain('不能包含非已修撤回卡')
    expect(msg).toContain('maxPrunedBugId')
    expect(msg).toContain('maxPrunedIssueDate')

    const overlapStats = parseBacklogEscapeStatsFile({
      version: 1,
      updatedAt: '2026-12-13T00:00:00Z',
      windowDays: 90,
      asOf: '2026-12-13',
      olderFixedCount: 0,
      daily: [
        { date: '2026-11-10', fixedCount: 1, classCounts: { '1': 1 }, moduleCounts: {}, bugIntervals: [[3, 3]] },
      ],
      undatedFixed: { fixedCount: 1, classCounts: { '1': 1 }, moduleCounts: {}, bugIntervals: [[3, 3]] },
    })
    expect(overlapStats.problems.join('\n')).toContain('与 daily 桶编号重叠')
  })
})

describe('backlog-ledger: 盘面读取、L0-L1 非重检查与逃逸滚动统计', () => {
  it('readBacklogArchiveLedger 与 backlogLedgerProblems 检测缺失/损坏 JSON 及 L0-L1 重叠残件', () => {
    const root = makeTempDir()
    expect(readBacklogArchiveLedger(root)).toEqual({ exists: false, ledger: null, problems: [] })
    expect(backlogLedgerProblems(join(root, '_backlog'))).toEqual([])

    writeRel(root, LEDGER_REL_PATH, '{not valid json')
    expect(readBacklogArchiveLedger(root).problems[0]).toContain('JSON 解析失败')
    expect(backlogLedgerProblems(join(root, '_backlog'))[0]).toContain('JSON 解析失败')

    const ledger = {
      version: 1 as const,
      updatedAt: '2026-12-13T00:00:00Z',
      watermark: { maxPrunedBugId: 12, maxPrunedIssueDate: '2026-10-05' },
      epochs: [validEpoch()],
    }
    writeRel(root, LEDGER_REL_PATH, renderBacklogArchiveLedger(ledger))
    expect(backlogLedgerProblems(join(root, '_backlog'))).toEqual([])

    // Inject overlapping L0 ghosts across all 3 prunable pools
    writeRel(root, '_backlog/_archive/fixed_bugs/BUG-003-ghost.md', '# ghost\n')
    writeRel(root, '_backlog/_archive/settled_issues/261001-alpha.md', '# ghost\n')
    writeRel(root, '_backlog/_archive/research/topic-a/README.md', '# ghost\n')
    const overlapProblems = backlogLedgerProblems(join(root, '_backlog')).join('\n')
    expect(overlapProblems).toContain('BUG-003-ghost.md')
    expect(overlapProblems).toContain('261001-alpha.md')
    expect(overlapProblems).toContain('topic-a/')
  })

  it('rollEscapeStats 滚动窗口并归并 olderFixedCount/undatedFixed，buildPrunedColdBugsForStats 精确还原', () => {
    const first = rollEscapeStats({
      prunedFixed: [
        { bugNumber: 1, date: null, classId: 1, modules: ['checks/old.ts'] },
        { bugNumber: 2, date: '2026-08-01', classId: 2, modules: ['tools/ancient.ts'] },
        { bugNumber: 10, date: '2026-11-20', classId: 9, modules: ['src/a.ts', 'src/b.ts'] },
        { bugNumber: 11, date: '2026-11-20', classId: 1, modules: ['src/a.ts'] },
      ],
      asOf: '2026-12-13',
      windowDays: 90,
    })
    expect(first.olderFixedCount).toBe(1)
    expect(first.undatedFixed?.fixedCount).toBe(1)
    expect(first.daily).toHaveLength(1)

    // Roll forward so 2026-11-20 drops out of 10-day window into olderFixedCount
    const rolled = rollEscapeStats({
      prev: first,
      prunedFixed: [
        { bugNumber: 11, date: '2026-11-20', classId: 1, modules: ['src/a.ts'] },
        { bugNumber: 20, date: '2026-12-25', classId: 6, modules: ['src/c.ts'] },
      ],
      asOf: '2026-12-31',
      windowDays: 10,
    })
    expect(rolled.olderFixedCount).toBe(3)
    expect(rolled.daily.map(d => d.date)).toEqual(['2026-12-25'])

    const cold = buildPrunedColdBugsForStats(
      first,
      id => `Class-${String(id)}`,
      new Set(['BUG-011']),
    )
    expect(buildPrunedColdBugsForStats(null, id => String(id))).toEqual([])
    expect(totalFixedCountInEscapeStats(first)).toBe(4)
    // BUG-011 skipped due to existingBugIds; BUG-010 (daily) + BUG-001 (undated) + COLD-OLDER-1 (older)
    expect(cold.map(c => c.bugId).sort()).toEqual(['BUG-001', 'BUG-010', 'COLD-OLDER-1'])
    const computed = computeEscapeRateLedger({ bugs: cold, totalCommits: 10, sinceDate: '2026-11-01' })
    expect(computed.inWindowBugs).toBe(2)
    expect(computed.undatedBugs).toBe(1)
    expect(computed.totalPoolBugs).toBe(3)
  })

  it('priorBugRefsByBug 经 roll → render → parse → cold 保留（FixBites 不随 GC 丢失）', () => {
    const rolled = rollEscapeStats({
      prunedFixed: [{ bugNumber: 1217, date: '2026-12-28', classId: 9, modules: ['src/x.ts'], priorBugRefs: ['BUG-1185', 'BUG-1189'] }],
      asOf: '2026-12-28',
    })
    expect(rolled.daily[0]?.priorBugRefsByBug).toEqual({ 'BUG-1217': ['BUG-1185', 'BUG-1189'] })
    const file = { version: 1 as const, updatedAt: '2026-12-28T00:00:00Z', ...rolled }
    const text = renderBacklogEscapeStatsFile(file)
    const parsed = parseBacklogEscapeStatsFile(JSON.parse(text))
    expect(parsed.problems).toEqual([])
    const cold = buildPrunedColdBugsForStats(parsed.stats, id => `Class-${String(id)}`)
    expect(cold.find(c => c.bugId === 'BUG-1217')?.priorBugRefs).toEqual(['BUG-1185', 'BUG-1189'])
    const again = rollEscapeStats({ prev: rolled, prunedFixed: [], asOf: '2026-12-28' })
    expect(again.daily[0]?.priorBugRefsByBug).toEqual({ 'BUG-1217': ['BUG-1185', 'BUG-1189'] })
    const bad = parseBacklogEscapeStatsFile({
      ...file,
      daily: [{ ...(file.daily[0] ?? {}), priorBugRefsByBug: { NOTBUG: [] } }],
    })
    expect(bad.problems.length).toBeGreaterThan(0)
  })

  it('fixedBugs 与 loadBugRecords 正确合并 L0 热池与 L1 冷账，排除 nonFixedBugIds 并保留棘轮日', () => {
    const root = makeTempDir('ledger-merge-')
    writeRel(
      root,
      '_backlog/_archive/fixed_bugs/BUG-020-live.md',
      '---\nstatus: 已修\nseverity: P1\nopened: 2026-12-10\n---\n\n# BUG-020 实时卡\n',
    )
    const mergeBugIntervalsList: Array<readonly [number, number]> = [[10, 12], [15, 15]]
    const mergeRatchetList: Array<readonly [number, number]> = [[15, 15]]
    const ledger = {
      version: 1 as const,
      updatedAt: '2026-12-13T00:00:00Z',
      watermark: { maxPrunedBugId: 15, maxPrunedIssueDate: '' },
      epochs: [{
        id: 'epoch-001',
        gcAt: '2026-12-13T00:00:00Z',
        parentSha: 'b'.repeat(40),
        settledIssues: [],
        bugIntervals: mergeBugIntervalsList,
        nonFixedBugIds: [11],
        postRatchetBugIntervals: mergeRatchetList,
        research: [],
        prunedCount: 4,
        prunedBytes: 2048,
      }],
    }
    const statsFile = {
      version: 1 as const,
      updatedAt: '2026-12-13T00:00:00Z',
      ...rollEscapeStats({
        prunedFixed: [
          { bugNumber: 10, date: '2026-11-10', classId: 1, modules: ['checks/x.ts'] },
          { bugNumber: 12, date: null, classId: 9, modules: ['theme:cold'] },
          { bugNumber: 15, date: '2026-11-25', classId: 6, modules: ['tools/y.ts'] },
        ],
        asOf: '2026-12-13',
      }),
    }
    writeRel(root, LEDGER_REL_PATH, renderBacklogArchiveLedger(ledger))
    writeRel(root, ESCAPE_STATS_REL_PATH, renderBacklogEscapeStatsFile(statsFile))

    const bugs = fixedBugs(root)
    expect(bugs.map(b => [b.id, b.opened, b.slug])).toEqual([
      ['010', '—', 'cold (epoch-001)'],
      ['012', '—', 'cold (epoch-001)'],
      ['015', BUG_COVERAGE_RATCHET_SINCE, 'cold (epoch-001)'],
      ['020', '2026-12-10', 'live'],
    ])

    const records = loadBugRecords({
      fixedDir: join(root, '_backlog/_archive/fixed_bugs'),
      includeLedger: true,
    })
    expect(records.filter(r => r.fromLedger === true).map(r => r.bugId).sort()).toEqual(['BUG-010', 'BUG-012', 'BUG-015'])
    expect(records.some(r => r.bugId === 'BUG-020' && r.fromLedger === undefined)).toBe(true)

    const diskOnly = loadBugRecords({
      fixedDir: join(root, '_backlog/_archive/fixed_bugs'),
      includeLedger: false,
    })
    expect(diskOnly.map(r => r.bugId)).toEqual(['BUG-020'])

    // Branch coverage for fixedBugs & loadBugRecords fallback/error paths
    const emptyRoot = makeTempDir('empty-cov-')
    mkdirSync(join(emptyRoot, 'tests'), { recursive: true })
    expect(fixedBugs(emptyRoot)).toEqual([])
    expect(renderCoverage(coverageReport(emptyRoot))).toContain('| 覆盖率 | — |')

    const nonArchiveFixed = join(emptyRoot, 'custom_fixed')
    writeRel(emptyRoot, 'custom_fixed/BUG-001-x.md', '# bug 1\n')
    expect(loadBugRecords({ fixedDir: nonArchiveFixed })).toHaveLength(1)

    // Overlapping L0+L1 ID in fixedBugs and missing H1 card fallback
    writeRel(
      root,
      '_backlog/_archive/fixed_bugs/BUG-010-dup.md',
      '---\nstatus: 已修\nseverity: P2\nopened: 2026-10-01\n---\n\nno h1 heading here\n',
    )
    const deduped = fixedBugs(root)
    expect(deduped.filter(b => b.id === '010')).toHaveLength(1)
    expect(deduped.find(b => b.id === '010')?.title).toBe('BUG-010-dup.md')

    // Invalid ledger.json throws in fixedBugs; invalid escape-stats.json throws in loadBugRecords
    writeRel(root, LEDGER_REL_PATH, '{broken')
    expect(() => fixedBugs(root)).toThrow(/ledger\.json 无效/)
    expect(backlogEscapeStatsProblems(join(root, '_backlog'))).toEqual([])
    writeRel(root, ESCAPE_STATS_REL_PATH, '{broken')
    expect(readBacklogEscapeStatsFile(root).problems[0]).toContain('JSON 解析失败')
    expect(() => loadBugRecords({ fixedDir: join(root, '_backlog/_archive/fixed_bugs') })).toThrow(/escape-stats\.json 无效/)

    // Conservation checks in backlogEscapeStatsProblems
    writeRel(root, LEDGER_REL_PATH, renderBacklogArchiveLedger(ledger))
    expect(backlogEscapeStatsProblems(join(root, '_backlog'))[0]).toContain('JSON 解析失败')
    writeRel(root, ESCAPE_STATS_REL_PATH, renderBacklogEscapeStatsFile({ ...statsFile, olderFixedCount: 9 }))
    expect(backlogEscapeStatsProblems(join(root, '_backlog'))[0]).toContain('累计已修卡数')
    rmSync(join(root, ESCAPE_STATS_REL_PATH))
    expect(backlogEscapeStatsProblems(join(root, '_backlog'))[0]).toContain('缺少 _backlog/_archive/escape-stats.json')
    writeRel(root, ESCAPE_STATS_REL_PATH, renderBacklogEscapeStatsFile(statsFile))
    expect(backlogEscapeStatsProblems(join(root, '_backlog'))).toEqual([])

    // Orphan escape-stats.json when ledger.json missing, and non-zero stats when expectedFixed === 0
    rmSync(join(root, LEDGER_REL_PATH))
    expect(backlogEscapeStatsProblems(join(root, '_backlog'))[0]).toContain('孤立冷账逃逸统计')
    writeRel(root, LEDGER_REL_PATH, renderBacklogArchiveLedger({
      version: 1,
      updatedAt: '2026-12-13T00:00:00Z',
      watermark: { maxPrunedBugId: 11, maxPrunedIssueDate: '' },
      epochs: [{
        id: 'epoch-001',
        gcAt: '2026-12-13T00:00:00Z',
        parentSha: 'b'.repeat(40),
        settledIssues: [],
        bugIntervals: [[11, 11]],
        nonFixedBugIds: [11],
        postRatchetBugIntervals: [],
        research: [],
        prunedCount: 1,
        prunedBytes: 128,
      }],
    }))
    expect(backlogEscapeStatsProblems(join(root, '_backlog'))[0]).toContain('已剪枝已修卡数 (0) 不一致')
    writeRel(root, LEDGER_REL_PATH, renderBacklogArchiveLedger(ledger))

    // Direct escape-ledger helpers & edge fallback branches
    expect(classLabelForId(999)).toBe('纯逻辑 / 数据变换')
    expect(extractBugModules('BUG-900-singleword.md', '# plain')).toEqual(['theme:singleword'])
    expect(extractBugModules('BUG-901-.md', '# plain')).toEqual([])
    expect(parseFrontmatterDate('# no frontmatter or inline date', '2026-10-05-card.md')).toBe('2026-10-05')
  })

  it('backlogLivenessProblems 检出无效 ledger、Next BUG ID 单调水位回归、缺失水位与 triggers 断链', () => {
    const root = makeTempDir('liveness-wm-')
    for (const dir of [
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
    ]) {
      writeRel(root, `_backlog/${dir ? `${dir}/` : ''}README.md`, `# ${dir || 'root'}\n`)
    }
    const ledger = {
      version: 1 as const,
      updatedAt: '2026-12-13T00:00:00Z',
      watermark: { maxPrunedBugId: 12, maxPrunedIssueDate: '' },
      epochs: [{
        id: 'epoch-001',
        gcAt: '2026-12-13T00:00:00Z',
        parentSha: 'c'.repeat(40),
        settledIssues: [],
        bugIntervals: [[1, 12]] as Array<readonly [number, number]>,
        nonFixedBugIds: [],
        postRatchetBugIntervals: [],
        research: [],
        prunedCount: 12,
        prunedBytes: 512,
      }],
    }
    writeRel(root, LEDGER_REL_PATH, renderBacklogArchiveLedger(ledger))
    writeRel(root, ESCAPE_STATS_REL_PATH, renderBacklogEscapeStatsFile({
      version: 1,
      updatedAt: '2026-12-13T00:00:00Z',
      windowDays: 90,
      asOf: '2026-12-13',
      olderFixedCount: 12,
      daily: [],
    }))
    writeRel(root, '_backlog/bugs/README.md', '# bugs\n\n未声明水位\n')
    writeRel(root, '_backlog/triggers.md', '# triggers\n\n- [dead](missing.md)\n')

    const missingWm = backlogLivenessProblems(join(root, '_backlog'), { skipArchivePools: true }).join('\n')
    expect(missingWm).toContain('缺少 `Next BUG ID = <n>`')
    expect(missingWm).toContain('triggers.md: 相对链接目标不存在')

    writeRel(root, '_backlog/bugs/README.md', '# bugs\n\nNext BUG ID = 12\n')
    const staleWm = backlogLivenessProblems(join(root, '_backlog')).join('\n')
    expect(staleWm).toContain('Next BUG ID = 12 必须大于')

    writeRel(root, '_backlog/bugs/README.md', '# bugs\n\nNext BUG ID = 20\n- [b15](BUG-015-live.md)\n')
    writeRel(
      root,
      '_backlog/bugs/BUG-015-live.md',
      '---\nstatus: 调查中\nseverity: P2\nopened: 2026-12-12\n---\n\n# b15\n> 严重级别：P2 ｜ 发现：2026-12-12 ｜ 状态：调查中\n',
    )
    writeRel(root, '_backlog/triggers.md', '# triggers\n\n- [ok](bugs/README.md)\n')
    expect(backlogLivenessProblems(join(root, '_backlog'))).toEqual([])

    // Exercise research banner validation branches & missing suspended_bugs bugDir skip
    writeRel(root, '_backlog/research/bad-topic/README.md', '---\nfoo: bar\nstatus: bad\n---\n\n# Bad\n> 问题：x\n> 消费者：y\n> 产出的卡：z\n')
    writeRel(root, '_backlog/research/README.md', '# research\n- [bad](bad-topic/README.md)\n')
    rmSync(join(root, '_backlog/_archive/suspended_bugs'), { recursive: true, force: true })
    const bannerMsgs = backlogLivenessProblems(join(root, '_backlog')).join('\n')
    expect(bannerMsgs).toContain('frontmatter 首字段须为 status')
    expect(bannerMsgs).toContain('缺 opened: YYYY-MM-DD')
  })

  it('isPrunableArchiveRelPath 与 findPrunableArchiveRefsInMarkdown 区分可剪枝单卡与永久 hub', () => {
    expect(isPrunableArchiveRelPath('_backlog/_archive/fixed_bugs/BUG-001-x.md')).toBe(true)
    expect(isPrunableArchiveRelPath('_backlog/_archive/settled_issues/2026-11-01-x.md#sec')).toBe(true)
    expect(isPrunableArchiveRelPath('_backlog/_archive/research/topic-a/README.md')).toBe(true)
    expect(isPrunableArchiveRelPath('_backlog/_archive/research/topic-a/2026-11-01-notes.md:12-20')).toBe(true)

    expect(isPrunableArchiveRelPath('_backlog/_archive/AGENTS.md')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/README.md')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/fixed_bugs/README.md')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/fixed_bugs/AGENTS.md')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/settled_issues/README.md')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/research/README.md')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/research/')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/research/<slug>/')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/research/**')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/legacy/suspended.md')).toBe(false)
    expect(isPrunableArchiveRelPath('_backlog/_archive/suspended_bugs/BUG-212-x.md')).toBe(false)

    const md = [
      '# Agent Note: test',
      '',
      'Status: implemented',
      '',
      '> Owns: `_backlog/_archive/README.md#退役约束`',
      '',
      '合法 hub：[fixed](../../../_backlog/_archive/fixed_bugs/README.md) 与 `_backlog/_archive/AGENTS.md`。',
      '外部 URL 忽略：[ext](https://example.com/_backlog/_archive/fixed_bugs/BUG-099-ext.md) 与 `https://example.com/_backlog/_archive/fixed_bugs/BUG-098-ext.md`。',
      '违规链接：[BUG-001](../../../_backlog/_archive/fixed_bugs/BUG-001-foo.md) 和 [issue](../../../_backlog/_archive/settled_issues/2026-11-01-bar.md)。',
      '带标题与转义与括号：[titled](../../../_backlog/_archive/fixed_bugs/BUG-003-t.md "title")、',
      '[enc](../../../_backlog/_archive/settled%5Fissues/2026-11-01-enc.md?v=1#s)、[spaced](../../../_backlog/_archive/research/my%20topic/README.md)、',
      '[nested](../../../_backlog/_archive/fixed_bugs/BUG-005-(1).md) 与 [angle](<../../../_backlog/_archive/fixed_bugs/BUG-006-(1).md>)。',
      '违规裸路径：`_backlog/_archive/research/topic-b/2026-11-01-doc.md:10` 与 `_backlog/_archive/fixed_bugs/BUG-007-(1).md`。',
      '负例占位忽略：`_backlog/_archive/settled_issues/zz-probe.md` 与 `_backlog/_archive/research/<slug>/`。',
      '```md',
      '[fenced](../../../_backlog/_archive/fixed_bugs/BUG-002-fenced.md)',
      '`_backlog/_archive/fixed_bugs/BUG-097-fenced.md`',
      '```',
      '',
      '[ref]: ../../../_backlog/_archive/settled_issues/2026-10-01-ref.md',
    ].join('\n')

    const hits = findPrunableArchiveRefsInMarkdown('notes/implemented/process/2026-12-13-sample.md', md)
    expect(hits).toEqual([
      { line: 9, target: '_backlog/_archive/fixed_bugs/BUG-001-foo.md' },
      { line: 9, target: '_backlog/_archive/settled_issues/2026-11-01-bar.md' },
      { line: 10, target: '_backlog/_archive/fixed_bugs/BUG-003-t.md' },
      { line: 11, target: '_backlog/_archive/research/my topic/README.md' },
      { line: 11, target: '_backlog/_archive/settled_issues/2026-11-01-enc.md' },
      { line: 12, target: '_backlog/_archive/fixed_bugs/BUG-005-(1).md' },
      { line: 12, target: '_backlog/_archive/fixed_bugs/BUG-006-(1).md' },
      { line: 13, target: '_backlog/_archive/fixed_bugs/BUG-007-(1).md' },
      { line: 13, target: '_backlog/_archive/research/topic-b/2026-11-01-doc.md' },
      { line: 20, target: '_backlog/_archive/settled_issues/2026-10-01-ref.md' },
    ])
    expect(prunableArchivePinKey('_backlog/_archive/research/topic-b/2026-11-01-doc.md')).toBe('_backlog/_archive/research/topic-b')
    expect(prunableArchivePinKey('_backlog/_archive/fixed_bugs/BUG-001-foo.md')).toBe('_backlog/_archive/fixed_bugs/BUG-001-foo.md')
    expect(prunableArchivePinKey('_backlog/_archive/AGENTS.md')).toBeNull()
  })

  it('4 位编号（1000+）格式化、解析、数值比较与文件名匹配', () => {
    expect(formatBugId(832)).toBe('BUG-832')
    expect(formatBugId(1000)).toBe('BUG-1000')
    expect(parseBugNumber('BUG-1000')).toBe(1000)
    expect(parseBugNumber('BUG-0832')).toBe(832)
    expect(parseBugNumber('0999')).toBe(999)
    expect(parseBugNumber('BUG-12')).toBeUndefined()
    expect(compareBugIds('BUG-999', 'BUG-1000')).toBeLessThan(0)
    expect(compareBugIds('BUG-1000', 'BUG-999')).toBeGreaterThan(0)
    expect(compareBugIds('BUG-0832', 'BUG-832')).not.toBe(0)
    expect(bugFileMatchesNumber('BUG-1000-x.md', 1000)).toBe(true)
    expect(bugFileMatchesNumber('BUG-0832-x.md', 832)).toBe(true)
    expect(bugFileMatchesNumber('BUG-1000-x.md', 100)).toBe(false)
  })
})
