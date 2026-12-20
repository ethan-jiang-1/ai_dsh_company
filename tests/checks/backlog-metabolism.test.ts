// 状态：常驻
// 何时跑：改三层归档代谢（tools/repo/backlog-gc.ts、backlog-history.ts、ledger.json 或联动门禁）后跑；
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/backlog-metabolism.test.ts`
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import * as backlogLivenessGate from '../../checks/gates/backlog-liveness.ts'
import * as companyRootCarriersGate from '../../checks/gates/company-root-carriers.ts'
import * as guardRedRecordGate from '../../checks/gates/guard-red-record.ts'
import * as retiredPathGate from '../../checks/gates/retired-path.ts'
import {
  applyBacklogGc,
  collectLiveArchivePins,
  planBacklogGc,
  renderArchivePoolReadme,
  writeAtomic,
  writeL1StateFiles,
} from '../../tools/repo/backlog-gc.ts'
import { listBacklogEpochs, lookupBacklogHistory, normalizeHistoryQuery } from '../../tools/repo/backlog-history.ts'
import {
  ESCAPE_STATS_REL_PATH,
  LEDGER_REL_PATH,
  readBacklogArchiveLedger,
  readBacklogEscapeStatsFile,
} from '../../tools/lib/repo/backlog-ledger.ts'
import { loadBugRecords } from '../../tools/lib/repo/escape-ledger.ts'

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
}

function runGitChecked(cwd: string, args: readonly string[]): string {
  const res = spawnSync('git', [...args], { cwd, encoding: 'utf8', env: GIT_ENV })
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`)
  return res.stdout.trim()
}

function writeFileRel(root: string, rel: string, text: string): void {
  const full = join(root, rel)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, text, 'utf8')
}

interface SimpleGate {
  run: (ctx: {
    root: string
    ok: (m: string) => void
    fail: (g: string, m: string) => void
    warn?: (g: string, m: string) => void
  }) => void
}

function runGateMsgs(gate: SimpleGate, root: string): string[] {
  const msgs: string[] = []
  gate.run({
    root,
    ok: msg => msgs.push(`OK ${msg}`),
    fail: (g, msg) => msgs.push(`FAIL ${g}: ${msg}`),
    warn: (g, msg) => msgs.push(`WARN ${g}: ${msg}`),
  })
  return msgs
}

function buildArchiveRepoFixture(): { root: string; initialSha: string } {
  const root = mkdtempSync(join(tmpdir(), 'backlog-metabolism-'))
  runGitChecked(root, ['init', '-q', '--initial-branch', 'main'])

  const requiredDirs = [
    '_backlog',
    '_backlog/issues',
    '_backlog/bugs',
    '_backlog/research',
    '_backlog/methods',
    '_backlog/_archive',
    '_backlog/_archive/settled_issues',
    '_backlog/_archive/suspended_issues',
    '_backlog/_archive/fixed_bugs',
    '_backlog/_archive/suspended_bugs',
    '_backlog/_archive/research',
    '_backlog/_archive/legacy',
  ]
  for (const dir of requiredDirs) writeFileRel(root, `${dir}/README.md`, `# ${dir}\n`)

  writeFileRel(
    root,
    '_backlog/bugs/README.md',
    '# bugs\n\n**下一个缺陷号**：Next BUG ID = 220；已分配 BUG-001..212。\n',
  )
  writeFileRel(root, '_backlog/_archive/AGENTS.md', '# archive agents\n')
  writeFileRel(root, '_backlog/_archive/fixed_bugs/AGENTS.md', '# fixed agents\n')
  writeFileRel(root, '_backlog/_archive/legacy/suspended.md', '# suspended legacy\n')
  writeFileRel(root, '_backlog/_archive/legacy/polish.md', '# polish legacy\n')
  writeFileRel(root, '_backlog/_archive/suspended_bugs/BUG-212-wait.md', '# BUG-212\n')
  writeFileRel(
    root,
    '_backlog/_archive/suspended_bugs/README.md',
    '# suspended_bugs\n\n- [BUG-212](BUG-212-wait.md)\n',
  )
  writeFileRel(
    root,
    '_backlog/_archive/legacy/README.md',
    '# legacy\n\n- [suspended](suspended.md)\n- [polish](polish.md)\n',
  )

  const bugCards = [
    ['BUG-001-alpha.md', '已修', '2026-10-01', 'alpha'],
    ['BUG-002-pinned.md', '已修', '2026-10-05', 'pinned'],
    ['BUG-003-retracted.md', '已结', '2026-11-20', 'retracted（撤回）'],
    ['BUG-004-postratchet.md', '已修', '2026-11-25', 'post ratchet'],
    ['BUG-006-newest.md', '已修', '2026-12-10', 'newest'],
  ] as const
  for (const [file, status, opened, title] of bugCards) {
    const headerNote = status === '已结'
      ? `> 严重级别：P2（次要）｜发现：${opened}｜状态：已结（撤回：测试反证）\n`
      : `> 严重级别：P2（次要）｜发现：${opened}｜状态：已修（2026-12-01）\n> 留痕：none — fixture\n`
    writeFileRel(
      root,
      `_backlog/_archive/fixed_bugs/${file}`,
      `---\nstatus: ${status}\nseverity: P2\nopened: ${opened}\n---\n\n# BUG: ${title}\n\n${headerNote}`,
    )
  }
  // Undated frontmatterless legacy discussion must go to nonFixedBugIds, not 已修 escapeStats
  writeFileRel(root, '_backlog/_archive/fixed_bugs/BUG-005-legacy-nofm.md', '# BUG-005 legacy discussion without frontmatter\n')

  const issueCards = [
    ['261001-oldest.md', '2026-10-01', 'oldest issue'],
    ['261015-pinned.md', '2026-10-15', 'pinned issue'],
    ['261210-newest.md', '2026-12-10', 'newest issue'],
  ] as const
  for (const [file, opened, title] of issueCards) {
    writeFileRel(
      root,
      `_backlog/_archive/settled_issues/${file}`,
      [
        '---',
        'status: 已结',
        `opened: ${opened}`,
        '---',
        '',
        `# ${title}`,
        `> 立卡：${opened} ｜ 状态：已结 ｜ 毕业：不做 ｜ 可关闭：是 ｜ 审查：agent — ok`,
        '> **结论/去向**：none — 测试夹具',
      ].join('\n') + '\n',
    )
  }

  writeFileRel(
    root,
    '_backlog/_archive/research/old-topic/README.md',
    '# old-topic\n\n> 问题：old\n> 消费者：none\n> 产出的卡：[old](../../settled_issues/261001-oldest.md)\n> 归档：2026-10-01\n\n- [detail](detail.md)\n',
  )
  writeFileRel(root, '_backlog/_archive/research/old-topic/detail.md', '# old-topic detail\n')
  writeFileRel(
    root,
    '_backlog/_archive/research/pinned-topic/README.md',
    '# pinned-topic\n\n> 问题：pin\n> 消费者：none\n> 产出的卡：—\n> 归档：2026-10-02\n',
  )

  // Live pins in docs/ protecting BUG-002, 261015-pinned, and pinned-topic
  writeFileRel(
    root,
    'docs/live-ref.md',
    [
      '# live',
      '- [bug002](../_backlog/_archive/fixed_bugs/BUG-002-pinned.md)',
      '- ` _backlog/_archive/settled_issues/261015-pinned.md `'.replaceAll(' ', ''),
      '- [topic](../_backlog/_archive/research/pinned-topic/README.md)',
    ].join('\n') + '\n',
  )
  // Guard spec citing BUG-001 (cold) and BUG-006 (live)
  writeFileRel(
    root,
    'tests/unit/demo.spec.ts',
    [
      '// 负例留证 2026-12-13：测试守卫 BUG-001 与 BUG-006',
      "it('guards BUG-001', () => {})",
      "it('guards BUG-006', () => {})",
    ].join('\n') + '\n',
  )
  // Minimal current-home stubs required for retired-path gate self-check & Rule C
  const stubTargets = [
    'AGENTS.md',
    'docs/README.md',
    'docs/contracts/runtime.md',
    'packages/company-pack/content/AGENTS.md',
    'checks/lanes/ui-scene.entry.ts',
    'probes/analyze/AGENTS.md',
    'checks/audit/refactor-drift-audit.ts',
    'tools/lib/company/delegation-model.ts',
    'tools/lib/company/candidate-scan.ts',
    'tools/lib/core/pin.ts',
    'tests/support/mutation.ts',
    'checks/lib/coverage-baseline.json',
    'checks/lib/coverage-baseline.ts',
  ]
  for (const stub of stubTargets) writeFileRel(root, stub, '# stub\n')
  writeFileRel(root, '.github/workflows/ci.yml', 'name: ci\non: push\n')
  writeFileRel(root, '_backlog/triggers.md', '# triggers\n\n- [live bug](../_backlog/_archive/fixed_bugs/BUG-002-pinned.md)\n')

  runGitChecked(root, ['add', '-A'])
  runGitChecked(root, ['commit', '-q', '-m', 'seed archive repo'])
  // Make an initial R/D commit before GC so retired-path autoRetired sees >=1 historical change too
  writeFileRel(root, 'docs/obsolete.md', '# obs\n')
  runGitChecked(root, ['add', 'docs/obsolete.md'])
  runGitChecked(root, ['commit', '-q', '-m', 'add obsolete'])
  runGitChecked(root, ['rm', '-q', 'docs/obsolete.md'])
  runGitChecked(root, ['commit', '-q', '-m', 'remove obsolete'])

  const initialSha = runGitChecked(root, ['rev-parse', 'HEAD'])
  return { root, initialSha }
}

test('backlog:gc 与 backlog:history 端到端闭环（dry-run / 脏树拒绝 / 剪枝 / 幂等 / L0-L2 / 浅克隆 / 联动门禁）', () => {
  const { root, initialSha } = buildArchiveRepoFixture()
  try {
    // 0. Live pin extraction covers markdown links, backticks, CJK prose, tests/**/*.md, and snapshots/README.md
    // while ignoring fenced blocks, placeholders, external URLs, and zz- fixtures (P5 Finding 4)
    writeFileRel(
      root,
      'tests/pin-check.md',
      [
        '> Ref: `_backlog/_archive/research/old-topic/`。',
        '> Ignore placeholders: `_backlog/_archive/research/**`, `_backlog/_archive/research/<slug>/`,',
        '> `_backlog/_archive/settled_issues/zz-probe.md`, `https://example.com/_backlog/_archive/fixed_bugs/BUG-001-alpha.md`。',
        '```md',
        '[fenced-pin](../_backlog/_archive/fixed_bugs/BUG-003-retracted.md)',
        '```',
      ].join('\n') + '\n',
    )
    writeFileRel(root, 'snapshots/README.md', '# snapshots\n\nSee _backlog/_archive/fixed_bugs/BUG-002-pinned.md。\n')
    const pinsWithTest = collectLiveArchivePins(root)
    assert.equal(pinsWithTest.has('_backlog/_archive/research/old-topic'), true)
    assert.equal(pinsWithTest.has('_backlog/_archive/fixed_bugs/BUG-002-pinned.md'), true)
    assert.equal(pinsWithTest.has('_backlog/_archive/fixed_bugs/BUG-001-alpha.md'), false)
    assert.equal(pinsWithTest.has('_backlog/_archive/fixed_bugs/BUG-003-retracted.md'), false)
    assert.equal(pinsWithTest.has('_backlog/_archive/research/**'), false)
    assert.equal(pinsWithTest.has('_backlog/_archive/research/<slug'), false)
    assert.equal(pinsWithTest.has('_backlog/_archive/settled_issues/zz-probe.md'), false)
    rmSync(join(root, 'tests/pin-check.md'))
    const pins = collectLiveArchivePins(root)
    assert.equal(pins.has('_backlog/_archive/fixed_bugs/BUG-002-pinned.md'), true)
    assert.equal(pins.has('_backlog/_archive/settled_issues/261015-pinned.md'), true)
    assert.equal(pins.has('_backlog/_archive/research/pinned-topic'), true)

    // 1. Dry-run leaves disk untouched
    const dry = applyBacklogGc(root, {
      dryRun: true,
      fixedBugsHot: 1,
      settledIssuesHot: 1,
      pruneResearch: true,
      researchHotDays: 30,
      now: new Date('2026-12-13T10:00:00Z'),
    })
    assert.equal(dry.applied, false)
    assert.equal(dry.plan.prunedBugs.map(b => b.bugNumber).join(','), '1,3,4,5')
    assert.equal(dry.plan.prunedIssues.map(i => i.stem).join(','), '261001-oldest')
    assert.equal(dry.plan.prunedResearch.map(r => r.slug).join(','), 'old-topic')
    assert.equal(existsSync(join(root, '_backlog/_archive/ledger.json')), false)
    assert.equal(existsSync(join(root, '_backlog/_archive/fixed_bugs/BUG-001-alpha.md')), true)

    // 2. Dirty _archive/ refuses --apply unless committed
    writeFileRel(root, '_backlog/_archive/fixed_bugs/uncommitted.md', '# dirty\n')
    assert.throws(
      () => applyBacklogGc(root, { dryRun: false, fixedBugsHot: 1, settledIssuesHot: 1 }),
      /存在未提交或未跟踪改动/,
    )
    rmSync(join(root, '_backlog/_archive/fixed_bugs/uncommitted.md'))

    // 3. Apply GC (epoch-001)
    const applied = applyBacklogGc(root, {
      dryRun: false,
      fixedBugsHot: 1,
      settledIssuesHot: 1,
      pruneResearch: true,
      researchHotDays: 30,
      now: new Date('2026-12-13T10:00:00Z'),
    })
    assert.equal(applied.applied, true)
    assert.equal(applied.plan.epochId, 'epoch-001')
    assert.equal(applied.plan.parentSha, initialSha)

    // Pinned cards, hot cards, and exempt pools stay on disk; pruned files are gone
    assert.equal(existsSync(join(root, '_backlog/_archive/fixed_bugs/BUG-006-newest.md')), true)
    assert.equal(existsSync(join(root, '_backlog/_archive/fixed_bugs/BUG-002-pinned.md')), true)
    assert.equal(existsSync(join(root, '_backlog/_archive/fixed_bugs/BUG-001-alpha.md')), false)
    assert.equal(existsSync(join(root, '_backlog/_archive/fixed_bugs/BUG-003-retracted.md')), false)
    assert.equal(existsSync(join(root, '_backlog/_archive/fixed_bugs/BUG-004-postratchet.md')), false)
    assert.equal(existsSync(join(root, '_backlog/_archive/fixed_bugs/BUG-005-legacy-nofm.md')), false)
    assert.equal(existsSync(join(root, '_backlog/_archive/settled_issues/261001-oldest.md')), false)
    assert.equal(existsSync(join(root, '_backlog/_archive/settled_issues/261015-pinned.md')), true)
    assert.equal(existsSync(join(root, '_backlog/_archive/settled_issues/261210-newest.md')), true)
    assert.equal(existsSync(join(root, '_backlog/_archive/research/old-topic')), false)
    assert.equal(existsSync(join(root, '_backlog/_archive/research/pinned-topic')), true)
    assert.equal(existsSync(join(root, '_backlog/_archive/suspended_bugs/BUG-212-wait.md')), true)
    assert.equal(existsSync(join(root, '_backlog/_archive/legacy/polish.md')), true)

    const ledgerRes = readBacklogArchiveLedger(root)
    assert.equal(ledgerRes.problems.length, 0)
    assert.equal(ledgerRes.ledger?.epochs[0]?.nonFixedBugIds.join(','), '3,5')
    assert.deepEqual(ledgerRes.ledger?.epochs[0]?.postRatchetBugIntervals, [[4, 4]])
    assert.deepEqual(ledgerRes.ledger?.epochs[0]?.research, ['old-topic'])
    assert.equal(ledgerRes.ledger?.watermark.maxPrunedBugId, 5)
    assert.equal(ledgerRes.ledger?.watermark.maxPrunedIssueDate, '2026-10-01')
    const ledgerRawText = readFileSync(join(root, LEDGER_REL_PATH), 'utf8')
    assert.equal(ledgerRawText.includes('"pinnedOut"'), false)
    assert.equal(ledgerRawText.trimEnd().split('\n').length < 30, true)

    const statsRes = readBacklogEscapeStatsFile(root)
    assert.equal(statsRes.problems.length, 0)
    assert.equal(statsRes.stats?.undatedFixed, undefined)
    const statsRawLines = readFileSync(join(root, ESCAPE_STATS_REL_PATH), 'utf8').trimEnd().split('\n')
    assert.equal(
      statsRawLines.filter(line => line.trimStart().startsWith('{"date":')).length,
      statsRes.stats?.daily.length,
    )

    const mergedRecords = loadBugRecords({
      fixedDir: join(root, '_backlog/_archive/fixed_bugs'),
      includeLedger: true,
    })
    assert.deepEqual(
      mergedRecords.map(r => r.bugId).sort(),
      ['BUG-001', 'BUG-002', 'BUG-004', 'BUG-006'],
    )
    assert.equal(
      mergedRecords.some(r => r.bugId === 'BUG-001' && r.fromLedger === true && r.file.startsWith(ESCAPE_STATS_REL_PATH)),
      true,
    )

    // Regenerated fixed_bugs/README.md links AGENTS.md and ../ledger.json
    const fixedReadme = readFileSync(join(root, '_backlog/_archive/fixed_bugs/README.md'), 'utf8')
    assert.equal(fixedReadme.includes('[AGENTS.md](AGENTS.md)'), true)
    assert.equal(fixedReadme.includes('[../ledger.json](../ledger.json)'), true)

    // 4. Commit epoch-001 so git log sees deletions & verify idempotency
    runGitChecked(root, ['add', '-A'])
    runGitChecked(root, ['commit', '-q', '-m', 'apply epoch-001'])

    const noop = planBacklogGc(root, { fixedBugsHot: 1, settledIssuesHot: 1, pruneResearch: true, researchHotDays: 30 })
    assert.equal(noop.prunedCount, 0)

    // 5. backlog:history L0, L1+L2, list, normalization, and missing query
    assert.equal(normalizeHistoryQuery('1').normalized, 'BUG-001')
    assert.equal(normalizeHistoryQuery('bug-006').bugNumber, 6)
    assert.equal(listBacklogEpochs(root).epochs.length, 1)

    const l0Bug = lookupBacklogHistory(root, 'BUG-006')
    assert.equal(l0Bug.tier, 'L0')
    assert.match(l0Bug.content, /newest/)

    const l2Bug = lookupBacklogHistory(root, '1')
    assert.equal(l2Bug.tier, 'L1+L2')
    assert.equal(l2Bug.epochId, 'epoch-001')
    assert.match(l2Bug.content, /alpha/)

    const l2Issue = lookupBacklogHistory(root, '261001-oldest')
    assert.equal(l2Issue.tier, 'L1+L2')
    assert.match(l2Issue.content, /oldest issue/)

    const l2Research = lookupBacklogHistory(root, 'old-topic', { file: 'detail.md' })
    assert.equal(l2Research.tier, 'L1+L2')
    assert.deepEqual(l2Research.files, ['README.md', 'detail.md'])
    assert.match(l2Research.content, /old-topic detail/)

    assert.throws(() => lookupBacklogHistory(root, 'BUG-9999'), /未在 L0 活池或 L1\+L2 历史账本中找到/)

    // 5b. Path traversal / slash-separated stem rejection (P5 Blocker 1)
    assert.throws(() => lookupBacklogHistory(root, '_backlog/../package.json'), /查询路径非法/)
    assert.throws(() => lookupBacklogHistory(root, '../../README'), /查询路径非法/)
    assert.throws(() => lookupBacklogHistory(root, 'foo/bar'), /不能包含斜杠/)

    // 5c. renderArchivePoolReadme degrades pruned research/settled_issues links cleanly to topic slug / key
    writeFileRel(
      root,
      '_backlog/_archive/research/README.md',
      '| 名头 | 材料 | 历史消费者 | 产出的卡 | 归档 |\n|---|---|---|---|---|\n'
      + '| [pinned-topic/](pinned-topic/README.md) | 1 份 | [old](../research/old-topic/README.md) | — | 2026-10-02 |\n',
    )
    const degradedResearchReadme = renderArchivePoolReadme(root, 'research')
    assert.equal(degradedResearchReadme.includes('old（`old-topic`）'), true)

    // 6. Coupled gates stay green after real GC
    const liveMsgs = runGateMsgs(backlogLivenessGate, root)
    assert.equal(liveMsgs.some(m => m.startsWith('OK backlog-liveness')), true, liveMsgs.join(' | '))
    const guardMsgs = runGateMsgs(guardRedRecordGate, root)
    assert.equal(guardMsgs.some(m => m.startsWith('OK guard-red-record')), true, guardMsgs.join(' | '))
    const retiredMsgs = runGateMsgs(retiredPathGate, root)
    assert.equal(retiredMsgs.some(m => m.startsWith('OK retired-path')), true, retiredMsgs.join(' | '))

    // 7. Negative controls on coupled gates
    // 7a. guard-red-record rejects unknown BUG-9999
    writeFileRel(root, 'tests/unit/bad.spec.ts', "it('guards BUG-9999', () => {})\n")
    assert.equal(
      runGateMsgs(guardRedRecordGate, root).some(m => m.startsWith('FAIL guard-red-record:') && m.includes('BUG-9999')),
      true,
    )
    rmSync(join(root, 'tests/unit/bad.spec.ts'))

    // 7b. backlog-liveness rejects stale Next BUG ID <= watermark.maxPrunedBugId
    writeFileRel(root, '_backlog/bugs/README.md', '# bugs\n\nNext BUG ID = 4\n')
    assert.equal(
      runGateMsgs(backlogLivenessGate, root).some(m => m.startsWith('FAIL backlog-liveness:') && m.includes('Next BUG ID = 4')),
      true,
    )
    writeFileRel(root, '_backlog/bugs/README.md', '# bugs\n\nNext BUG ID = 220\n')

    // 7c. backlog-liveness rejects broken link in _backlog/triggers.md and missing/corrupt/unconserved escape-stats.json
    const origStatsText = readFileSync(join(root, ESCAPE_STATS_REL_PATH), 'utf8')
    rmSync(join(root, ESCAPE_STATS_REL_PATH))
    assert.equal(
      runGateMsgs(backlogLivenessGate, root).some(m => m.startsWith('FAIL backlog-liveness:') && m.includes('escape-stats.json')),
      true,
    )
    assert.throws(() => planBacklogGc(root), /拒绝规划 GC/)

    writeFileRel(root, ESCAPE_STATS_REL_PATH, '{broken json')
    assert.equal(
      runGateMsgs(backlogLivenessGate, root).some(m => m.startsWith('FAIL backlog-liveness:') && m.includes('JSON 解析失败')),
      true,
    )
    const driftedStats = JSON.parse(origStatsText) as Record<string, unknown>
    driftedStats.olderFixedCount = 99
    writeFileRel(root, ESCAPE_STATS_REL_PATH, `${JSON.stringify(driftedStats, null, 2)}\n`)
    assert.equal(
      runGateMsgs(backlogLivenessGate, root).some(m => m.startsWith('FAIL backlog-liveness:') && m.includes('累计已修卡数')),
      true,
    )
    assert.throws(() => planBacklogGc(root), /累计已修卡数/)
    writeFileRel(root, ESCAPE_STATS_REL_PATH, origStatsText)

    // Rollback & temp cleanup guarantees on writeL1StateFiles / writeAtomic (P5 Finding 2)
    const ledgerAbs = join(root, LEDGER_REL_PATH)
    const statsAbs = join(root, ESCAPE_STATS_REL_PATH)
    const beforeRollback = readFileSync(ledgerAbs, 'utf8')
    assert.throws(
      () => {
        writeL1StateFiles(ledgerAbs, '{"mutated":true}\n', statsAbs, '{"s":1}\n', (path, content) => {
          if (path === statsAbs) throw new Error('disk full on second file')
          writeAtomic(path, content)
        })
      },
      /disk full on second file/,
    )
    assert.equal(readFileSync(ledgerAbs, 'utf8'), beforeRollback)
    const dirCollisionTarget = join(root, '_backlog/_archive/zz-dir-target')
    mkdirSync(dirCollisionTarget, { recursive: true })
    assert.throws(() => {
      writeAtomic(dirCollisionTarget, 'x')
    })
    assert.equal(existsSync(join(root, `_backlog/_archive/.tmp-zz-dir-target-${String(process.pid)}`)), false)
    rmSync(dirCollisionTarget, { recursive: true, force: true })

    writeFileRel(root, '_backlog/triggers.md', '# triggers\n\n- [dead](_archive/fixed_bugs/BUG-001-alpha.md)\n')
    assert.equal(
      runGateMsgs(backlogLivenessGate, root).some(m => m.startsWith('FAIL backlog-liveness:') && m.includes('triggers.md')),
      true,
    )
    writeFileRel(root, '_backlog/triggers.md', '# triggers\n')

    // 7c-2. >120 cards in L0 fixed_bugs & settled_issues emit non-blocking WARN backlog-gc-due even on cache hit
    const savedBugsReadme = readFileSync(join(root, '_backlog/_archive/fixed_bugs/README.md'), 'utf8')
    const savedIssuesReadme = readFileSync(join(root, '_backlog/_archive/settled_issues/README.md'), 'utf8')
    const extraBugLines: string[] = []
    const extraIssueLines: string[] = []
    for (let id = 300; id < 425; id += 1) {
      const bugName = `BUG-${String(id)}-extra.md`
      writeFileRel(
        root,
        `_backlog/_archive/fixed_bugs/${bugName}`,
        `---\nstatus: 已修\nseverity: P2\nopened: 2026-12-10\n---\n\n# extra ${String(id)}\n`
        + '> 严重级别：P2 ｜ 发现：2026-12-10 ｜ 状态：已修（2026-12-10）\n> 留痕：none — pressure\n',
      )
      extraBugLines.push(`- [BUG-${String(id)}](${bugName})`)
      const issueName = `2026-12-10-extra-${String(id)}.md`
      writeFileRel(
        root,
        `_backlog/_archive/settled_issues/${issueName}`,
        `---\nstatus: 已结\nopened: 2026-12-10\n---\n\n# issue ${String(id)}\n`
        + '> 立卡：2026-12-10 ｜ 状态：已结 ｜ 毕业：不做 ｜ 可关闭：是 ｜ 审查：agent — ok\n> **结论/去向**：none — pressure\n',
      )
      extraIssueLines.push(`- [${issueName}](${issueName})`)
    }
    writeFileRel(root, '_backlog/bugs/README.md', '# bugs\n\nNext BUG ID = 999\n')
    writeFileRel(root, '_backlog/_archive/fixed_bugs/README.md', `${savedBugsReadme}\n${extraBugLines.join('\n')}\n`)
    writeFileRel(root, '_backlog/_archive/settled_issues/README.md', `${savedIssuesReadme}\n${extraIssueLines.join('\n')}\n`)
    runGitChecked(root, ['add', '-A'])
    runGitChecked(root, ['commit', '-q', '-m', 'populate 125 pressure cards in clean archive'])
    // First run populates archive cache; second run hits cache (`cacheHit === true`) and still warns twice!
    const pressureCold = runGateMsgs(backlogLivenessGate, root)
    assert.equal(pressureCold.filter(m => m.startsWith('WARN backlog-gc-due:')).length, 2)
    const pressureWarm = runGateMsgs(backlogLivenessGate, root)
    assert.equal(pressureWarm.filter(m => m.startsWith('WARN backlog-gc-due:')).length, 2)
    assert.equal(pressureWarm.some(m => m.startsWith('OK backlog-liveness')), true)
    assert.equal(pressureWarm.some(m => m.startsWith('FAIL')), false)
    for (let id = 300; id < 425; id += 1) {
      rmSync(join(root, `_backlog/_archive/fixed_bugs/BUG-${String(id)}-extra.md`))
      rmSync(join(root, `_backlog/_archive/settled_issues/2026-12-10-extra-${String(id)}.md`))
    }
    writeFileRel(root, '_backlog/_archive/fixed_bugs/README.md', savedBugsReadme)
    writeFileRel(root, '_backlog/_archive/settled_issues/README.md', savedIssuesReadme)
    writeFileRel(root, '_backlog/bugs/README.md', '# bugs\n\nNext BUG ID = 220\n')
    runGitChecked(root, ['add', '-A'])
    runGitChecked(root, ['commit', '-q', '-m', 'restore clean archive after pressure check'])

    // 7d. retired-path STILL catches unrecorded manual deletion outside ledger.json
    rmSync(join(root, '_backlog/_archive/settled_issues/261210-newest.md'))
    writeFileRel(root, '_backlog/_archive/settled_issues/README.md', '# settled\n')
    runGitChecked(root, ['add', '-A'])
    runGitChecked(root, ['commit', '-q', '-m', 'manual unrecorded delete'])
    writeFileRel(root, 'docs/ref-deleted.md', '# ref\n\n`_backlog/_archive/settled_issues/261210-newest.md`\n')
    writeFileRel(root, '.github/workflows/ci.yml', 'name: ci\n# _backlog/_archive/settled_issues/261210-newest.md\n')
    assert.equal(
      runGateMsgs(retiredPathGate, root).some(m => m.startsWith('FAIL retired-path:') && m.includes('261210-newest.md')),
      true,
    )

    // 7e. company-root-carriers resolves pruned cold BUG-001 via ledger.json and fails dangling BUG-9999 (P5 Blocker 3)
    writeFileRel(root, 'packages/company-pack/src/host/dummy.ts', '// dummy host\n')
    const runCarrierCheck = (bug: string): string[] => {
      const msgs: string[] = []
      companyRootCarriersGate.run({
        root,
        ok: msg => msgs.push(`OK ${msg}`),
        fail: (g, msg) => msgs.push(`FAIL ${g}: ${msg}`),
        carriers: [],
        exempt: [],
        markdownPrimitives: [],
        tooling: [],
        knownGap: [{ kind: 'writer', module: 'packages/company-pack/src/host/dummy.ts', bug }],
      })
      return msgs
    }
    assert.equal(runCarrierCheck('BUG-001').some(m => m.startsWith('OK company-root-carriers')), true)
    assert.equal(
      runCarrierCheck('BUG-9999').some(m => m.startsWith('FAIL company-root-carriers:') && m.includes('BUG-9999 卡不存在')),
      true,
    )

    // 8. Shallow clone / missing parentSha commit yields explicit fetch instruction
    const headSha = runGitChecked(root, ['rev-parse', 'HEAD'])
    writeFileRel(root, '.git/shallow', `${headSha}\n`)
    // Point ledger epoch parentSha to a nonexistent object so cat-file fails even cleanly
    const ledgerObj = readBacklogArchiveLedger(root).ledger
    assert.ok(ledgerObj !== null)
    const missingSha = 'f'.repeat(40)
    const ep = ledgerObj.epochs[0]
    assert.ok(ep !== undefined)
    ledgerObj.epochs[0] = { ...ep, parentSha: missingSha }
    writeFileRel(root, '_backlog/_archive/ledger.json', `${JSON.stringify(ledgerObj, null, 2)}\n`)
    assert.throws(() => lookupBacklogHistory(root, '1'), /git fetch --unshallow/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('4 位 BUG 编号（1000+）：guard-red-record 精确边界与 backlog-liveness 单调水位', () => {
  const root = mkdtempSync(join(tmpdir(), 'backlog-4digit-'))
  try {
    // 1. guard-red-record: 4-digit card + matching red-record passes
    writeFileRel(root, '_backlog/_archive/fixed_bugs/BUG-1000-four-digit.md', '---\nstatus: 已修\nseverity: P2\nopened: 2026-12-20\n---\n\n# BUG-1000：four\n')
    writeFileRel(
      root,
      'tests/four-digit.spec.ts',
      [
        '// 负例留证 2026-12-20：BUG-1000 回归',
        "it('guards BUG-1000', () => {})",
      ].join('\n'),
    )
    const okMsgs = runGateMsgs(guardRedRecordGate, root)
    assert.equal(okMsgs.some(m => m.startsWith('OK guard-red-record')), true, okMsgs.join(' | '))

    // 2. guard-red-record: BUG-1000 in comment must NOT satisfy claim for BUG-100
    writeFileRel(root, '_backlog/_archive/fixed_bugs/BUG-100-old.md', '---\nstatus: 已修\nseverity: P2\nopened: 2026-10-01\n---\n\n# BUG-100：old\n')
    writeFileRel(
      root,
      'tests/prefix-collision.spec.ts',
      [
        '// 负例留证 2026-12-20：BUG-1000 回归',
        "it('guards BUG-100', () => {})",
      ].join('\n'),
    )
    const collisionMsgs = runGateMsgs(guardRedRecordGate, root)
    assert.equal(
      collisionMsgs.some(m => m.startsWith('FAIL guard-red-record:') && m.includes('BUG-100')),
      true,
      collisionMsgs.join(' | '),
    )

    // 3. backlog-liveness: Next BUG ID must be strictly greater than 1000
    writeFileRel(root, '_backlog/bugs/BUG-1000-live.md', '---\nstatus: 调查中\nseverity: P2\nopened: 2026-12-20\n---\n\n# BUG-1000：live\n')
    writeFileRel(root, '_backlog/bugs/README.md', '# bugs\n\nNext BUG ID = 1000\n')
    const staleMsgs = runGateMsgs(backlogLivenessGate, root)
    assert.equal(
      staleMsgs.some(m => m.includes('Next BUG ID = 1000 必须大于') && m.includes('(1000)')),
      true,
      staleMsgs.join(' | '),
    )
    writeFileRel(root, '_backlog/bugs/README.md', '# bugs\n\nNext BUG ID = 1001\n')
    const bumpedMsgs = runGateMsgs(backlogLivenessGate, root)
    assert.equal(
      bumpedMsgs.some(m => m.includes('Next BUG ID')),
      false,
      bumpedMsgs.join(' | '),
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
