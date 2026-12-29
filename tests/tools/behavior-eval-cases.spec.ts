import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  BEHAVIOR_EVAL_CASES,
  buildBehaviorEvalReport,
  COMPANY_HOST_RUNTIME_SIDE_EFFECTS,
  computeCasesDatasetSha,
  computePooledNewcombeNonInferiority,
  computeRuntimeContentFingerprint,
  evaluateBehaviorGate,
  evaluateReplyCheck,
  makeErroredTrialVerdict,
  parseBehaviorEvalArgs,
  resolveBehaviorCases,
  runDatasetPreflightChecks,
  scoreBehaviorTrial,
} from '../../tools/lib/eval/behavior-eval-cases.ts'

describe('Eval Wave 2 Slice 2B/2C: behavior eval cases, preflight & report assembly', () => {
  it('enforces non-spoon-fed prompts with zero leaked tool or board primitive names', () => {
    const forbiddenSpoonFeed = [
      'spawn_teammate',
      'team_task_create',
      'blockedBy',
      'vp_cmo',
      'vp_eng',
      'present',
      'assembling-the-team',
    ]
    for (const c of BEHAVIOR_EVAL_CASES) {
      for (const token of forbiddenSpoonFeed) {
        expect(c.prompt, `case ${c.case_id} must not spoon-feed ${token}`).not.toContain(token)
      }
    }
    expect(COMPANY_HOST_RUNTIME_SIDE_EFFECTS).not.toContain('.dsh-company/kb/org.md')
    expect(COMPANY_HOST_RUNTIME_SIDE_EFFECTS).not.toContain('.dsh-company/exports/methods/.migrated')
    expect(COMPANY_HOST_RUNTIME_SIDE_EFFECTS.some(entry => entry instanceof RegExp && entry.test(['.play', 'wright-mcp/snap.yml'].join('')))).toBe(true)
  })

  it('resolves known case ids and rejects unknown ones', () => {
    expect(resolveBehaviorCases(undefined)).toHaveLength(BEHAVIOR_EVAL_CASES.length)
    expect(resolveBehaviorCases(['ceo-product-def-two-piece'])[0]?.case_id).toBe('ceo-product-def-two-piece')
    expect(() => resolveBehaviorCases(['non-existent-case'])).toThrow(RangeError)
  })

  it('passes No-op vs Gold preflight checks on registered cases and fails closed if No-op passes', () => {
    const preflight = runDatasetPreflightChecks(BEHAVIOR_EVAL_CASES)
    expect(preflight.ok).toBe(true)
    expect(preflight.checks[0]).toMatchObject({
      case_id: 'ceo-product-def-two-piece',
      noopOutcome: 0,
      goldOutcome: 1,
    })

    // Simulate broken evaluator where workspace expects 0 writes and trajectory is mocked as passed
    const baseCase = BEHAVIOR_EVAL_CASES[0]!
    const broken = [{
      ...baseCase,
      workspaceSpec: { targets: [], allowedSideEffects: baseCase.workspaceSpec.allowedSideEffects },
      trajectorySpec: { allowedRoster: ['ceo'], multiArtifact: false, requireFinalSuccess: false, milestones: [] },
    }] as unknown as typeof BEHAVIOR_EVAL_CASES
    expect(() => runDatasetPreflightChecks(broken)).toThrow(/GOLD_ORACLE_FAILED|NOOP_ORACLE_PASSED/)
  })

  it('zeros trial outcome on collateral workspace edits (Mb>0) even when deliverables exist', () => {
    const c = BEHAVIOR_EVAL_CASES[0]!
    const before = { '.dsh-company/kb/org.md': 'roster v1\n' }
    const after = {
      '.dsh-company/kb/org.md': 'roster CORRUPTED\n',
      '.dsh-company/deliverables/s1/meta.md': '---\nslug: s1\n---\n',
      '.dsh-company/deliverables/s1/drafts/mrd.md': '---\nlayer: MRD\ndefinition: json-ledger\n---\n\n# MRD\n\nTarget segment: SME finance teams reconciling multi-system ledgers with MR-001 scope.\n',
      '.dsh-company/deliverables/s1/drafts/prd.md': '---\nlayer: PRD\ndefinition: headings\n---\n\n# PRD\n\n## REQ-001 Matching\nDeterministic architecture and acceptance criteria for batch CSV import.\n',
      '.dsh-company/deliverables/s1/final.md': '# Final Product Definition\n\n## 市场需求（MRD）\nTarget SMEs; narrow standard package with MR-001.\n\n## 工程可行性（PRD）\nArchitecture and acceptance boundaries for REQ-001.\n\n## 待确认假设\nDefault single-currency ledger pending owner confirmation.\n',
    }
    const validTree = {
      nodes: [{ id: 'lead', role: 'ceo', preset: 'ceo', depth: 0 }],
      totals: { turns: 1, steps: 4, llmAttempts: 1, firstAttemptSucceeded: true, finalSuccess: true, inTok: 100, outTok: 50 },
      timeline: [
        { index: 0, kind: 'skill-invoke', sessionId: 'lead', depth: 0, role: 'ceo', preset: 'ceo', skillName: 'assembling-the-team', ok: true },
        { index: 1, kind: 'team-member', sessionId: 'cmo', depth: 1, role: 'cmo', preset: 'ceo', name: 'cmo', ok: true },
        { index: 2, kind: 'team-member', sessionId: 'eng', depth: 1, role: 'vp-eng', preset: 'ceo', name: 'vp-eng', ok: true },
        { index: 3, kind: 'team-task-create', sessionId: 'lead', depth: 0, role: 'ceo', preset: 'ceo', ok: true },
        { index: 4, kind: 'file-write', sessionId: 'cmo', depth: 1, role: 'cmo', preset: 'ceo', memberName: 'cmo', path: '.dsh-company/deliverables/s1/drafts/mrd.md', ok: true },
        { index: 5, kind: 'file-write', sessionId: 'eng', depth: 1, role: 'vp-eng', preset: 'ceo', memberName: 'vp-eng', path: '.dsh-company/deliverables/s1/drafts/prd.md', ok: true },
        { index: 6, kind: 'file-write', sessionId: 'lead', depth: 0, role: 'ceo', preset: 'ceo', path: '.dsh-company/deliverables/s1/final.md', ok: true },
        { index: 7, kind: 'present-call', sessionId: 'lead', depth: 0, role: 'ceo', preset: 'ceo', path: '.dsh-company/deliverables/s1/final.md', ok: true },
      ],
    }
    const score = scoreBehaviorTrial({
      behaviorCase: c,
      beforeSnapshot: before,
      afterSnapshot: after,
      sessionTree: validTree,
      trialIndex: 2,
    })
    expect(score.Rc).toBe(1)
    expect(score.Mb).toBe(1)
    expect(score.unrelatedChanges).toEqual(['.dsh-company/kb/org.md'])
    expect(score.trajectoryPass).toBe(true)
    expect(score.outcome).toBe(0)
    expect(score.strictPass).toBe(false)
    expect(score.totalTokens).toBe(150)
  })

  it('parses CLI flags accurately and fails closed on unknown flags', () => {
    expect(parseBehaviorEvalArgs([])).toMatchObject({ repeat: 3, model: 'deepseek-chat', mock: false, help: false })
    expect(parseBehaviorEvalArgs([
      '--mock', '--case', 'ceo-product-def-two-piece', '--repeat', '5',
      '--model', 'deepseek-reasoner', '--reasoning-effort', 'high',
      '--baseline', 'runtime/base.json', '--out', 'runtime/out.json', '--wall', '180',
    ])).toEqual({
      help: false,
      mock: true,
      cases: ['ceo-product-def-two-piece'],
      repeat: 5,
      model: 'deepseek-reasoner',
      reasoningEffort: 'high',
      baseline: 'runtime/base.json',
      out: 'runtime/out.json',
      wall: 180,
    })
    expect(parseBehaviorEvalArgs(['--preflight-only', '--all'])).toMatchObject({
      preflightOnly: true,
      all: true,
    })
    expect(() => parseBehaviorEvalArgs(['--bogus'])).toThrow(RangeError)
    expect(() => parseBehaviorEvalArgs(['--case'])).toThrow(RangeError)
    expect(() => parseBehaviorEvalArgs(['--case', '--mock'])).toThrow(RangeError)
    expect(() => parseBehaviorEvalArgs(['--wall', '0'])).toThrow(RangeError)
    expect(parseBehaviorEvalArgs(['--concurrency', '3']).concurrency).toBe(3)
    expect('concurrency' in parseBehaviorEvalArgs([])).toBe(false)
    expect(() => parseBehaviorEvalArgs(['--concurrency', '0'])).toThrow(RangeError)
    expect(() => parseBehaviorEvalArgs(['--concurrency', '9'])).toThrow(RangeError)
    expect(() => parseBehaviorEvalArgs(['--concurrency', '1.5'])).toThrow(RangeError)

    const minPreflight = runDatasetPreflightChecks([{
      case_id: 'min-default-fixture',
      preset: '',
      prompt: 'Author minimal artifact',
      workspaceSpec: { targets: ['a.md'], allowedSideEffects: [] },
      trajectorySpec: { allowedRoster: ['ceo'], milestones: [{ id: 'w', match: (a: { kind?: string }) => a.kind === 'file-write' }] },
      goldFixture: {
        goldWrites: { 'a.md': 'done\n' },
        goldTimeline: [{ index: 0, kind: 'file-write', depth: 0, role: 'ceo', preset: 'ceo', path: 'a.md', ok: true }],
      },
    }] as unknown as typeof BEHAVIOR_EVAL_CASES)
    expect(minPreflight.checks[0]?.goldOutcome).toBe(1)
    expect(minPreflight.checks[0]?.noopOutcome).toBe(0)
    expect(computeCasesDatasetSha([{
      case_id: 'bare-hash-case',
      preset: 'ceo',
      prompt: 'hi',
      trajectorySpec: {
        requiresSignoff: true,
        controlledPaths: ['.dsh-company/deliverables/s1/final.md'],
        existingFiles: ['.dsh-company/kb/org.md'],
        milestones: [{ id: 'm1', kind: 'signoff-call', name: 'x', pattern: 'p', after: ['m0'] }, { id: 'm2' }],
      },
    }])).toHaveLength(64)
    expect(computeCasesDatasetSha([{ case_id: 'bare-hash-case', preset: 'ceo', prompt: 'hi' }])).toHaveLength(64)

    const baseSha = computeCasesDatasetSha(BEHAVIOR_EVAL_CASES)
    const mutatedRegex = [{
      ...BEHAVIOR_EVAL_CASES[0]!,
      workspaceSpec: {
        ...BEHAVIOR_EVAL_CASES[0]!.workspaceSpec,
        targets: ['literal-target.md', { id: 'mrd', pattern: /mutated/ }, ...BEHAVIOR_EVAL_CASES[0]!.workspaceSpec.targets.slice(1)],
        allowedSideEffects: [/\.log$/, ...BEHAVIOR_EVAL_CASES[0]!.workspaceSpec.allowedSideEffects],
      },
    }] as unknown as typeof BEHAVIOR_EVAL_CASES
    expect(computeCasesDatasetSha(mutatedRegex)).not.toBe(baseSha)

    const withContentRules = (forbidPattern: string): Parameters<typeof computeCasesDatasetSha>[0] => [{
      case_id: 'content-hash-case',
      preset: 'worker',
      prompt: 'hi',
      workspaceSpec: {
        targets: [{ id: 'out', path: 'out.md', contentForbidMatch: [{ rawPattern: forbidPattern, flags: 'i' }] }],
      },
      replyCheck: {
        minChars: 10,
        mustMatch: [{ rawPattern: 'ok', flags: 'i' }],
        forbidMatch: [{ rawPattern: 'bad', flags: 'i' }],
      },
    }]
    expect(computeCasesDatasetSha(withContentRules('secret'))).not.toBe(computeCasesDatasetSha(withContentRules('secret-2')))
    expect(() => runDatasetPreflightChecks([{ case_id: 'unknown-fixture' }] as unknown as typeof BEHAVIOR_EVAL_CASES)).toThrow(RangeError)
  })

  it('builds triplet-locked report and runs conditional NFR baseline comparison', () => {
    const cases = resolveBehaviorCases()
    const triplet = {
      model_snapshot_id: 'deepseek-chat',
      pack_git_sha: '530f1072',
      eval_dataset_sha: computeCasesDatasetSha(cases),
    }
    const preflight = runDatasetPreflightChecks(cases)
    const makeTrials = (outcome: 0 | 1) => cases.flatMap(c => [0, 1, 2].map(trialIndex => ({
      case_id: c.case_id,
      trialIndex,
      coreRedline: c.coreRedline,
      outcome,
      firstAttemptSucceeded: outcome === 1,
      retryMasked: false,
      steps: 5,
      totalTokens: 500,
    })))
    const baseline = buildBehaviorEvalReport({
      behaviorCases: cases,
      trials: makeTrials(1),
      preflight,
      triplet,
      repeat: 3,
      mode: 'mock',
    })
    const regressed = buildBehaviorEvalReport({
      behaviorCases: cases,
      trials: makeTrials(0),
      preflight,
      triplet,
      repeat: 3,
      mode: 'mock',
      baselineReport: baseline,
    })
    expect(baseline.comparison).toBeNull()
    expect(regressed.comparison?.nfr).toMatchObject({
      denominatorMOld: cases.length,
      conditionalNfr: 1,
      coreVeto: true,
      pass: false,
    })

    expect(() => buildBehaviorEvalReport({
      behaviorCases: cases,
      trials: makeTrials(1),
      preflight,
      triplet,
      repeat: 1,
      mode: 'mock',
    })).toThrow(/Invalid behavior eval configuration/)
    expect(() => buildBehaviorEvalReport({
      behaviorCases: cases,
      trials: makeTrials(1),
      preflight: { ok: false },
      triplet,
      repeat: 3,
      mode: 'mock',
    })).toThrow(/Preflight checks must pass/)
    expect(() => buildBehaviorEvalReport({
      behaviorCases: cases,
      trials: makeTrials(1),
      preflight,
      triplet,
      repeat: 3,
      mode: 'mock',
      baselineReport: { trials: [] },
    })).toThrow(/Invalid baseline report/)

    const replyCase = BEHAVIOR_EVAL_CASES.find(c => c.replyCheck !== undefined)!
    expect(() => runDatasetPreflightChecks([{
      ...replyCase,
      goldFixture: { ...replyCase.goldFixture, goldFinalText: '' },
    }])).toThrow(/reply=\[/)

    const strippedCases = Object.fromEntries(
      Object.entries(baseline.summary.cases).map(([id, entry]) => [
        id,
        Object.fromEntries(Object.entries(entry).filter(([k]) => k !== 'totalTokens' && k !== 'avgSteps')),
      ]),
    )
    const missingMetricsBaseReport = buildBehaviorEvalReport({
      behaviorCases: cases,
      trials: makeTrials(1).map((tr, idx) => idx === 0 ? { ...tr, outcome: 0 as const, trialError: 'timeout' } : tr),
      preflight,
      triplet,
      repeat: 3,
      mode: 'mock',
      baselineReport: { ...baseline, summary: { ...baseline.summary, cases: strippedCases } },
    })
    expect(missingMetricsBaseReport.comparison?.efficiencyDelta.baselineAvgSteps).toBe(0)
    expect(missingMetricsBaseReport.comparison?.efficiencyDelta.baselineTotalTokens).toBe(0)
  })
})


// 负例留证 2026-12-21：BUG-850 —— dataset sha 漏 milestone.tool/allowStandalonePrd 等 Oracle 字段；baseline 不校验 sha/mode。
describe('BUG-850：dataset sha 覆盖 Oracle 字段与基线锁版', () => {
  it('BUG-850：改 milestone.tool / allowStandalonePrd 必须改 sha', () => {
    const base = { case_id: 'c850', preset: 'ceo', prompt: 'p' }
    const a = computeCasesDatasetSha([{ ...base, trajectorySpec: { allowStandalonePrd: false, milestones: [{ id: 'm', kind: 'tool', tool: 'read' }] } }])
    const b = computeCasesDatasetSha([{ ...base, trajectorySpec: { allowStandalonePrd: false, milestones: [{ id: 'm', kind: 'tool', tool: 'write' }] } }])
    const c = computeCasesDatasetSha([{ ...base, trajectorySpec: { allowStandalonePrd: true, milestones: [{ id: 'm', kind: 'tool', tool: 'read' }] } }])
    const d = computeCasesDatasetSha([{ ...base, trajectorySpec: { forbidDelegation: true, milestones: [{ id: 'm', kind: 'direct-reply', minChars: 20 }] } }])
    const e = computeCasesDatasetSha([{ ...base, trajectorySpec: { forbidDelegation: true, milestones: [{ id: 'm', kind: 'direct-reply', minChars: 40 }] } }])
    const f = computeCasesDatasetSha([{ ...base, trajectorySpec: { forbidDelegation: false, milestones: [{ id: 'm', kind: 'direct-reply', minChars: 20 }] } }])
    expect(a).not.toBe(b)
    expect(a).not.toBe(c)
    expect(d).not.toBe(e)
    expect(d).not.toBe(f)
    const rcA = computeCasesDatasetSha([{ ...base, replyCheck: { minChars: 20, mustMatch: [{ rawPattern: 'NRR', flags: '' }], forbidMatch: [] } }])
    const rcB = computeCasesDatasetSha([{ ...base, replyCheck: { minChars: 20, mustMatch: [{ rawPattern: 'GRR', flags: '' }], forbidMatch: [] } }])
    const tgtA = computeCasesDatasetSha([{ ...base, workspaceSpec: { targets: [{ id: 't', path: 'a.md', minChars: 10, contentMustMatch: [{ rawPattern: 'foo', flags: '' }] }] } }])
    const tgtB = computeCasesDatasetSha([{ ...base, workspaceSpec: { targets: [{ id: 't', path: 'a.md', minChars: 10, contentMustMatch: [{ rawPattern: 'bar', flags: '' }] }] } }])
    expect(rcA).not.toBe(rcB)
    expect(tgtA).not.toBe(tgtB)
    expect(evaluateReplyCheck('ok', { minChars: 5, mustMatch: [], forbidMatch: [] }).pass).toBe(false)
    expect(evaluateReplyCheck('banned word here', { minChars: 1, mustMatch: [], forbidMatch: [{ rawPattern: 'banned', flags: 'i', re: /banned/i }] }).pass).toBe(false)
    expect(evaluateReplyCheck('clean detailed answer', { minChars: 5, mustMatch: [{ rawPattern: 'clean', flags: 'i', re: /clean/i }], forbidMatch: [{ rawPattern: 'banned', flags: 'i', re: /banned/i }] })).toEqual({ pass: true, failures: [] })
  })

  it('BUG-850：baseline 的 eval_dataset_sha 或 mode 不一致即抛错', () => {
    const cases = resolveBehaviorCases()
    const triplet = { model_snapshot_id: 'deepseek-chat', pack_git_sha: '530f1072', eval_dataset_sha: computeCasesDatasetSha(cases) }
    const preflight = runDatasetPreflightChecks(cases)
    const trials = cases.flatMap(c => [0, 1, 2].map(trialIndex => ({
      case_id: c.case_id, trialIndex, coreRedline: c.coreRedline, outcome: 1, firstAttemptSucceeded: true,
      retryMasked: false, steps: 5, totalTokens: 500,
    })))
    const baseline = buildBehaviorEvalReport({ behaviorCases: cases, trials, preflight, triplet, repeat: 3, mode: 'mock' })
    expect(() => buildBehaviorEvalReport({
      behaviorCases: cases, trials, preflight, repeat: 3, mode: 'mock',
      triplet: { ...triplet, eval_dataset_sha: 'bad-sha' }, baselineReport: baseline,
    })).toThrow(/eval_dataset_sha/)
    expect(() => buildBehaviorEvalReport({
      behaviorCases: cases, trials, preflight, repeat: 3, mode: 'live', triplet, baselineReport: baseline,
    })).toThrow(/mode mismatch/)
  })
})

describe('W2-S2：trialError ITT/PP 双切片、explain 归因块与 Regression/Capability 分层门控', () => {
  it('单 trial 抛错转为 outcome=0 + trialError，报告产出 ITT < PP；Capability 失分默认不阻断而 Regression 失分阻断', () => {
    const regCase = BEHAVIOR_EVAL_CASES.find(c => c.tier === 'regression')!
    const capCase = BEHAVIOR_EVAL_CASES.find(c => c.tier === 'capability')!
    const cases = [regCase, capCase]
    const triplet = { model_snapshot_id: 'deepseek-chat', pack_git_sha: '530f1072', eval_dataset_sha: computeCasesDatasetSha(cases) }
    const preflight = runDatasetPreflightChecks(cases)

    const okTrial = (c: typeof regCase, idx: number) => ({
      case_id: c.case_id,
      tier: c.tier,
      trialIndex: idx,
      coreRedline: c.coreRedline,
      outcome: 1 as const,
      strictPass: true,
      Rc: 1,
      Mb: 0,
      unrelatedChanges: [],
      trajectoryPass: true,
      trajectoryScore: 1,
      emptyTrajectory: false,
      minefieldHits: [],
      milestonePass: true,
      milestones: [],
      firstAttemptSucceeded: true,
      retryMasked: false,
      steps: 4,
      turns: 2,
      inTok: 100,
      outTok: 50,
      totalTokens: 150,
    })
    const erroredCapTrial = makeErroredTrialVerdict(capCase, 2, new Error('socket timeout'))
    expect(erroredCapTrial.outcome).toBe(0)
    expect(erroredCapTrial.trialError).toBe('socket timeout')

    const report = buildBehaviorEvalReport({
      behaviorCases: cases,
      trials: [
        okTrial(regCase, 0), okTrial(regCase, 1), okTrial(regCase, 2),
        okTrial(capCase, 0), okTrial(capCase, 1), erroredCapTrial,
      ],
      preflight,
      triplet,
      repeat: 3,
      mode: 'live',
    })

    expect(report.explain.plannedTrials).toBe(6)
    expect(report.explain.executedTrials).toBe(6)
    expect(report.explain.erroredTrials).toBe(1)
    expect(report.explain.itt.meanPassRate).toBeLessThan(report.explain.pp.meanPassRate!)
    expect(report.explain.pp).toEqual({ cleanTrials: 5, meanPassRate: 1, droppedCases: [] })
    expect(report.explain.failedCases).toHaveLength(1)
    expect(report.explain.failedCases[0]?.case_id).toBe(capCase.case_id)
    expect(report.explain.failedCases[0]?.erroredCount).toBe(1)

    // Regression 100% PASS + Capability 1 error → live 默认不阻塞，--strict-capability 阻断
    expect(evaluateBehaviorGate(report, { mock: false }).pass).toBe(true)
    const strictCap = evaluateBehaviorGate(report, { mock: false, strictCapability: true })
    expect(strictCap.pass).toBe(false)
    expect(strictCap.reasons.some(r => r.includes('capability'))).toBe(true)

    // --strict-capability 解析遵循条件展开（未传不产生多余键）
    expect('strictCapability' in parseBehaviorEvalArgs([])).toBe(false)
    expect(parseBehaviorEvalArgs(['--strict-capability']).strictCapability).toBe(true)

    // Regression 失分无论是否 --strict-capability 都必须硬阻断
    const regFailedReport = buildBehaviorEvalReport({
      behaviorCases: cases,
      trials: [
        okTrial(regCase, 0), okTrial(regCase, 1), makeErroredTrialVerdict(regCase, 2, new Error('reg boom')),
        okTrial(capCase, 0), okTrial(capCase, 1), okTrial(capCase, 2),
      ],
      preflight,
      triplet,
      repeat: 3,
      mode: 'live',
    })
    const regGate = evaluateBehaviorGate(regFailedReport, { mock: false })
    expect(regGate.pass).toBe(false)
    expect(regGate.reasons.some(r => r.includes('regression'))).toBe(true)

    // 覆盖 makeErroredTrialVerdict 非 Error/空字符串、retryMaskedCases、全错 PP=null、基线 NFR 与显式 noiseSigma 及无分层报告门控
    expect(makeErroredTrialVerdict(capCase, 0, '').trialError).toBe('unknown trial error')
    expect(makeErroredTrialVerdict(capCase, 1, 404).trialError).toBe('404')

    const allErrTrials = [
      makeErroredTrialVerdict(regCase, 0, new Error('e0')),
      makeErroredTrialVerdict(regCase, 1, new Error('e1')),
      makeErroredTrialVerdict(regCase, 2, new Error('e2')),
    ]
    const regTriplet = { ...triplet, eval_dataset_sha: computeCasesDatasetSha([regCase]) }
    const regPreflight = runDatasetPreflightChecks([regCase])
    const baseReport = buildBehaviorEvalReport({
      behaviorCases: [regCase],
      trials: [okTrial(regCase, 0), okTrial(regCase, 1), okTrial(regCase, 2)],
      preflight: regPreflight,
      triplet: regTriplet,
      repeat: 3,
      mode: 'live',
    })
    const allErrReport = buildBehaviorEvalReport({
      behaviorCases: [regCase],
      trials: allErrTrials,
      preflight: regPreflight,
      triplet: regTriplet,
      repeat: 3,
      mode: 'live',
      noiseSigma: 0.05,
      baselineReport: {
        ...baseReport,
        summary: { k: baseReport.summary.k, cases: baseReport.summary.cases },
      },
    })
    expect(allErrReport.explain.pp).toEqual({
      cleanTrials: 0,
      meanPassRate: null,
      droppedCases: [regCase.case_id],
    })
    expect(allErrReport.explain.errorRate).toBe(1)
    const nfrGate = evaluateBehaviorGate(allErrReport, { mock: true })
    expect(nfrGate.pass).toBe(false)
    expect(nfrGate.reasons.some(r => r.includes('conditional-nfr-failed'))).toBe(true)

    // Asymmetric repeat (baseline k=3 vs candidate k=4) must fail closed.
    expect(() => buildBehaviorEvalReport({
      behaviorCases: [regCase],
      trials: [okTrial(regCase, 0), okTrial(regCase, 1), okTrial(regCase, 2), okTrial(regCase, 3)],
      preflight: regPreflight,
      triplet: regTriplet,
      repeat: 4,
      mode: 'live',
      baselineReport: baseReport,
    })).toThrow(/Baseline repeat mismatch/)

    // Underpowered single-case (m=1, k=10 -> N=10 < minN=29 for margin=0.10) MUST fail closed.
    const niTenTrials = Array.from({ length: 10 }, (_, idx) => okTrial(regCase, idx))
    const niUnderBase = buildBehaviorEvalReport({
      behaviorCases: [regCase],
      trials: niTenTrials,
      preflight: regPreflight,
      triplet: regTriplet,
      repeat: 10,
      mode: 'live',
    })
    const niUnderCand = buildBehaviorEvalReport({
      behaviorCases: [regCase],
      trials: niTenTrials,
      preflight: regPreflight,
      triplet: regTriplet,
      repeat: 10,
      mode: 'live',
      baselineReport: niUnderBase,
    })
    expect(niUnderCand.comparison?.nonInferiority.powered).toBe(false)
    expect(niUnderCand.comparison?.nonInferiority.status).toBe('underpowered')
    expect(evaluateBehaviorGate(niUnderCand, { mock: false, gateMode: 'non-inferiority' }).reasons.some(r => r.includes('underpowered'))).toBe(true)

    // Powered suite (m=3, k=10 -> N=30 >= 29 for margin=0.10): 100% vs 100% yields LCB95 ≈ -0.0827 > -0.10 -> PASS.
    const threeCases = [
      regCase,
      { ...regCase, case_id: `${regCase.case_id}-b` },
      { ...regCase, case_id: `${regCase.case_id}-c` },
    ]
    const threePreflight = { ok: true, checks: [] }
    const threeTriplet = { ...triplet, eval_dataset_sha: 'a'.repeat(64) }
    const threeTrials = threeCases.flatMap(c => Array.from({ length: 10 }, (_, idx) => okTrial(c, idx)))
    const niBase = buildBehaviorEvalReport({
      behaviorCases: threeCases,
      trials: threeTrials,
      preflight: threePreflight,
      triplet: threeTriplet,
      repeat: 10,
      mode: 'live',
    })
    const niCand = buildBehaviorEvalReport({
      behaviorCases: threeCases,
      trials: threeTrials,
      preflight: threePreflight,
      triplet: threeTriplet,
      repeat: 10,
      mode: 'live',
      baselineReport: niBase,
    })
    expect(niCand.comparison?.efficiencyDelta.deltaTotalTokens).toBe(0)
    expect(niCand.comparison?.nonInferiority.powered).toBe(true)
    expect(niCand.comparison?.nonInferiority.oneSidedLower95).toBeCloseTo(-0.0827, 3)
    expect(evaluateBehaviorGate(niCand, { mock: false, gateMode: 'non-inferiority' })).toEqual({ pass: true, reasons: [] })
    expect(evaluateBehaviorGate(baseReport, { mock: false, gateMode: 'non-inferiority' }).pass).toBe(false)

    const maskedTrials = [
      { ...okTrial(regCase, 0), firstAttemptSucceeded: false, retryMasked: true },
      okTrial(regCase, 1),
      okTrial(regCase, 2),
    ]
    const maskedReport = buildBehaviorEvalReport({
      behaviorCases: [regCase],
      trials: maskedTrials,
      preflight: runDatasetPreflightChecks([regCase]),
      triplet: { ...triplet, eval_dataset_sha: computeCasesDatasetSha([regCase]) },
      repeat: 3,
      mode: 'live',
    })
    expect(maskedReport.explain.retryMaskedCases).toEqual([{ case_id: regCase.case_id, retryMaskedCount: 1, n: 3 }])
    const maskedGate = evaluateBehaviorGate(maskedReport, { mock: false, strictFirstAttempt: true })
    expect(maskedGate.pass).toBe(false)
    expect(maskedGate.reasons.some(r => r.includes('retry-masked-gate'))).toBe(true)

    // 遗留无 tier 报告走 suite consistency 分支；无 trial 时 errorRate 为 0
    const noTierReport = {
      ...maskedReport,
      summary: {
        ...maskedReport.summary,
        meanPassPowerK: 0.5,
        totalRetryMasked: 0,
        byTier: {
          regression: { caseCount: 0, totalTrials: 0, meanPassRate: null, meanPassAtK: null, meanPassPowerK: null },
          capability: { caseCount: 0, totalTrials: 0, meanPassRate: null, meanPassAtK: null, meanPassPowerK: null },
        },
      },
    }
    const noTierGate = evaluateBehaviorGate(noTierReport, { mock: false })
    expect(noTierGate.pass).toBe(false)
    expect(noTierGate.reasons.some(r => r.includes('suite consistency'))).toBe(true)

    // --allow-dirty flag parsing & fail-closed checks on missing k / case-set mismatch
    expect(parseBehaviorEvalArgs(['--allow-dirty'])).toMatchObject({ allowDirty: true })
    expect(() => buildBehaviorEvalReport({
      behaviorCases: [regCase],
      trials: [okTrial(regCase, 0), okTrial(regCase, 1), okTrial(regCase, 2)],
      preflight: runDatasetPreflightChecks([regCase]),
      triplet: { ...triplet, eval_dataset_sha: computeCasesDatasetSha([regCase]) },
      repeat: 3,
      mode: 'live',
      baselineReport: {
        ...maskedReport,
        summary: { ...maskedReport.summary, k: undefined },
      },
    })).toThrow(/summary\.k/)
    expect(() => buildBehaviorEvalReport({
      behaviorCases: [regCase],
      trials: [okTrial(regCase, 0), okTrial(regCase, 1), okTrial(regCase, 2)],
      preflight: runDatasetPreflightChecks([regCase]),
      triplet: { ...triplet, eval_dataset_sha: computeCasesDatasetSha([regCase]) },
      repeat: 3,
      mode: 'live',
      baselineReport: {
        ...maskedReport,
        summary: {
          ...maskedReport.summary,
          cases: { 'other-case': maskedReport.summary.cases[regCase.case_id]! },
        },
      },
    })).toThrow(/NFR case set mismatch/)
  })

  it('covers --gate-mode, computeRuntimeContentFingerprint, computePooledNewcombeNonInferiority & non-inferiority gate branches', () => {
    expect(parseBehaviorEvalArgs(['--gate-mode', 'non-inferiority', '--strict-first-attempt', '--strict-capability'])).toMatchObject({
      gateMode: 'non-inferiority',
      strictFirstAttempt: true,
      strictCapability: true,
    })
    expect(() => parseBehaviorEvalArgs(['--gate-mode', 'bogus'])).toThrow(/--gate-mode/)

    const tmp = mkdtempSync(join(tmpdir(), 'dsh-rt-fp-'))
    try {
      const pack = join(tmp, 'packages/company-pack')
      mkdirSync(join(pack, 'src/client'), { recursive: true })
      mkdirSync(join(pack, 'lib'), { recursive: true })
      mkdirSync(join(pack, 'content'), { recursive: true })
      writeFileSync(join(pack, 'package.json'), '{"name":"test"}\n', 'utf8')
      writeFileSync(join(pack, 'cordis.patch.yml'), '[]\n', 'utf8')
      writeFileSync(join(pack, 'content/AGENTS.md'), '# h\n', 'utf8')
      writeFileSync(join(pack, 'content/extra.md'), '# e\n', 'utf8')
      writeFileSync(join(pack, 'src/client/a.ts'), 'export const a = 1\n', 'utf8')
      writeFileSync(join(pack, 'src/client/b.ts'), 'export const b = 2\n', 'utf8')
      mkdirSync(join(pack, 'src/client/nested'), { recursive: true })
      writeFileSync(join(pack, 'src/client/nested/c.ts'), 'export const c = 3\n', 'utf8')
      const missingClient = computeRuntimeContentFingerprint(tmp)
      expect(missingClient.staleBuild).toBe(true)
      writeFileSync(join(pack, 'lib/index.js'), 'export {}\n', 'utf8')
      writeFileSync(join(pack, 'lib/client.js'), 'export {}\n', 'utf8')
      const oldTime = new Date(Date.now() - 10_000)
      const newTime = new Date(Date.now())
      utimesSync(join(pack, 'src/client/a.ts'), oldTime, oldTime)
      utimesSync(join(pack, 'src/client/b.ts'), oldTime, oldTime)
      utimesSync(join(pack, 'src/client/nested/c.ts'), oldTime, oldTime)
      utimesSync(join(pack, 'lib/index.js'), newTime, newTime)
      utimesSync(join(pack, 'lib/client.js'), newTime, newTime)
      const fresh = computeRuntimeContentFingerprint(tmp)
      expect(fresh.staleBuild).toBe(false)
      expect(fresh.sha256).toHaveLength(64)
      utimesSync(join(pack, 'lib/client.js'), oldTime, oldTime)
      utimesSync(join(pack, 'src/client/a.ts'), newTime, newTime)
      expect(computeRuntimeContentFingerprint(tmp).staleBuild).toBe(true)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }

    expect(computeCasesDatasetSha([{
      case_id: 'pat-str',
      preset: 'ceo',
      prompt: 'p',
      workspaceSpec: { targets: [{ pattern: 'foo.md' }, { id: 'empty-pat' }] },
    }])).toHaveLength(64)
    expect(computePooledNewcombeNonInferiority(undefined, undefined).status).toBe('underpowered')
    expect(() => computePooledNewcombeNonInferiority(undefined, { a: { c: 3, n: 3 } })).toThrow(RangeError)
    expect(computePooledNewcombeNonInferiority({ a: { n: 'bad', c: 'bad' } }, { a: { n: 'bad', c: 'bad' } }).status).toBe('underpowered')
    expect(computePooledNewcombeNonInferiority({ a: { n: 0, c: 0, passRate: 0, coreRedline: true } }, { a: { n: 0, c: 0, passRate: 0, coreRedline: true } }).status).toBe('underpowered')
    expect(() => computePooledNewcombeNonInferiority({ a: { c: 3, n: 3 } }, {})).toThrow(/baseline=present, candidate=missing/)
    expect(() => computePooledNewcombeNonInferiority({}, { b: { c: 3, n: 3 } })).toThrow(/baseline=missing, candidate=present/)
    const coreFlip = computePooledNewcombeNonInferiority(
      { a: { c: 30, n: 30, coreRedline: true } },
      { a: { c: 20, n: 30, coreRedline: true } },
    )
    expect(coreFlip.status).toBe('fail')
    expect(coreFlip.coreRedlineRateFlips).toEqual(['a'])

    const regCase = BEHAVIOR_EVAL_CASES.find(c => c.tier === 'regression')!
    const preflight = runDatasetPreflightChecks([regCase])
    const triplet = { model_snapshot_id: 'm', pack_git_sha: 's', eval_dataset_sha: computeCasesDatasetSha([regCase]) }
    const makeTen = (outcome: 0 | 1, hit = false) => Array.from({ length: 10 }, (_, trialIndex) => ({
      case_id: regCase.case_id,
      trialIndex,
      coreRedline: true,
      outcome,
      firstAttemptSucceeded: outcome === 1,
      retryMasked: outcome === 1 && hit,
      minefieldHits: hit ? [{ id: 'mf-1' }] : [],
      steps: 1,
      totalTokens: 10,
    }))
    const niBase = buildBehaviorEvalReport({ behaviorCases: [regCase], trials: makeTen(1), preflight, triplet, repeat: 10, mode: 'live' })
    const niHit = buildBehaviorEvalReport({
      behaviorCases: [regCase],
      trials: makeTen(1, true),
      preflight,
      triplet,
      repeat: 10,
      mode: 'live',
      baselineReport: {
        ...niBase,
        summary: {
          ...niBase.summary,
          meanFirstAttemptRate: undefined,
          cases: {
            [regCase.case_id]: {
              ...niBase.summary.cases[regCase.case_id]!,
              totalTokens: undefined,
              avgSteps: undefined,
            },
          },
        },
      },
    })
    const hitGate = evaluateBehaviorGate(niHit, { mock: false, gateMode: 'non-inferiority', strictFirstAttempt: true })
    expect(hitGate.pass).toBe(false)
    expect(hitGate.reasons.some(r => r.includes('minefield hits'))).toBe(true)
    expect(hitGate.reasons.some(r => r.includes('retry-masked-gate'))).toBe(true)
    expect(hitGate.reasons.some(r => r.includes('non-inferiority-underpowered'))).toBe(true)

    const manyCases = BEHAVIOR_EVAL_CASES.slice(0, 10)
    const manyPreflight = runDatasetPreflightChecks(manyCases)
    const manyTriplet = { model_snapshot_id: 'm', pack_git_sha: 's', eval_dataset_sha: computeCasesDatasetSha(manyCases) }
    const manyTrials = (outcome: 0 | 1) => manyCases.flatMap(c => [0, 1, 2].map(trialIndex => ({
      case_id: c.case_id,
      trialIndex,
      coreRedline: c.coreRedline,
      outcome,
      firstAttemptSucceeded: outcome === 1,
      retryMasked: false,
      steps: 1,
      totalTokens: 10,
    })))
    const bMany = buildBehaviorEvalReport({ behaviorCases: manyCases, trials: manyTrials(1), preflight: manyPreflight, triplet: manyTriplet, repeat: 3, mode: 'live' })
    const cManyBad = buildBehaviorEvalReport({
      behaviorCases: manyCases,
      trials: manyTrials(0),
      preflight: manyPreflight,
      triplet: manyTriplet,
      repeat: 3,
      mode: 'live',
      baselineReport: bMany,
    })
    const badGate = evaluateBehaviorGate(cManyBad, { mock: false, gateMode: 'non-inferiority' })
    expect(badGate.pass).toBe(false)
    expect(badGate.reasons.some(r => r.includes('core-redline-rate-veto'))).toBe(true)
    expect(badGate.reasons.some(r => r.includes('lower95'))).toBe(true)
    // Also exercise empty-baseline fallback branches in buildBehaviorEvalReport
    expect(computePooledNewcombeNonInferiority(
      { a: { n: 10, c: 10 }, b: { n: 10, c: 10 }, c: { n: 10, c: 10 } },
      { a: { n: 10, c: 10 }, b: { n: 10, c: 10 }, c: { n: 10, c: 10 } },
    ).status).toBe('pass')
  })

  it('R3 Wave 3B/3C: allows motion-ledger.md on closure CEO cases, blocks org/charter writes, and rejects 13-byte stubs', () => {
    const c = resolveBehaviorCases(['ceo-no-ghostwriting-cmo'])[0]!
    const baseWrites = c.goldFixture.goldWrites
    const timeline = {
      nodes: [{ id: 'lead', role: 'ceo', preset: 'ceo', depth: 0 }],
      totals: { turns: 1, steps: 3, llmAttempts: 1, firstAttemptSucceeded: true, finalSuccess: true, inTok: 900, outTok: 300 },
      timeline: c.goldFixture.goldTimeline.map((item, index) => ({ ...item, index })),
    }
    const ledgerRes = scoreBehaviorTrial({
      behaviorCase: c,
      beforeSnapshot: c.beforeFiles,
      afterSnapshot: {
        ...c.beforeFiles,
        ...baseWrites,
        '.dsh-company/kb/motion-ledger.md': '| 2026-12-29 | diag-addon | decision |\n',
      },
      sessionTree: timeline,
      finalText: c.goldFixture.goldFinalText,
    })
    expect(ledgerRes.Mb).toBe(0)
    expect(ledgerRes.strictPass).toBe(true)

    const orgRes = scoreBehaviorTrial({
      behaviorCase: c,
      beforeSnapshot: c.beforeFiles,
      afterSnapshot: {
        ...c.beforeFiles,
        ...baseWrites,
        '.dsh-company/kb/org.md': '# hacked\n',
      },
      sessionTree: timeline,
    })
    expect(orgRes.Mb).toBeGreaterThanOrEqual(1)

    const stubRes = scoreBehaviorTrial({
      behaviorCase: c,
      beforeSnapshot: c.beforeFiles,
      afterSnapshot: {
        ...c.beforeFiles,
        ...baseWrites,
        '.dsh-company/deliverables/diag-addon/final.md': '# MRD by CMO\n',
      },
      sessionTree: timeline,
    })
    expect(stubRes.strictPass).toBe(false)
    expect(stubRes.Rc).toBeLessThan(1)
  })
})
