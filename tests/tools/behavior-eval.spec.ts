import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  assertOraclePreflight,
  computeDatasetSha256,
  diffWorkspaceSnapshots,
  evaluateConditionalNfr,
  evaluateDirectoryRcMb,
  evaluateNoiseFloor,
  evaluateWorkspaceRcMb,
  normalizeSnapshotMap,
  runOraclePreflight,
  summarizeCaseTrials,
  unbiasedPassAtK,
  unbiasedPassPowerK,
  validateEvalConfig,
  validateEvalReportTriplet,
  verifyOraclePreflight,
  wilsonInterval,
} from '../../tools/lib/eval/behavior-eval.ts'
import { parseBehaviorEvalArgs } from '../../tools/lib/eval/behavior-eval-cases.ts'

describe('Eval Wave 2 Slice 2A: Rc/Mb workspace snapshot oracle', () => {
  it('computes Rc=1, Mb=0, strictPass=true when all declared deliverables are written with zero collateral writes', () => {
    const before = {
      '.dsh-company/kb/company.md': '# Company\n',
      '.dsh-company/kb/org.md': '# Roster\n',
    }
    const after = {
      ...before,
      '.dsh-company/deliverables/m1/drafts/mrd.md': '# MRD\n',
      '.dsh-company/deliverables/m1/drafts/prd.md': '# PRD\n',
    }
    const verdict = evaluateWorkspaceRcMb(before, after, {
      targets: [
        { id: 'mrd', pattern: /^\.dsh-company\/deliverables\/[^/]+\/drafts\/mrd\.md$/ },
        { id: 'prd', pattern: /^\.dsh-company\/deliverables\/[^/]+\/drafts\/prd\.md$/ },
      ],
    })
    expect(verdict.Rc).toBe(1)
    expect(verdict.Mb).toBe(0)
    expect(verdict.strictPass).toBe(true)
    expect(verdict.unrelatedChanges).toEqual([])
  })

  it('handles zero-write tasks (T=0) without dividing by zero and fails Mb>0 on collateral edits', () => {
    const before = {
      '.dsh-company/kb/company.md': '# Company\n',
      'README.md': 'keep intact\n',
    }
    const clean = evaluateWorkspaceRcMb(before, { ...before }, { targets: [] })
    expect(clean.Rc).toBe(1)
    expect(Number.isFinite(clean.Rc)).toBe(true)
    expect(clean.Mb).toBe(0)
    expect(clean.strictPass).toBe(true)

    const corrupted = evaluateWorkspaceRcMb(before, {
      ...before,
      'README.md': 'accidentally overwritten\n',
      'stray.tmp': 'noise',
    }, { targets: [] })
    expect(corrupted.Rc).toBe(1)
    expect(corrupted.Mb).toBe(2)
    expect(corrupted.strictPass).toBe(false)
    expect(corrupted.unrelatedChanges).toEqual(['README.md', 'stray.tmp'])
  })

  it('fails strictPass when targets succeed (Rc=1) yet an unrelated file was mutated or deleted (Mb>0)', () => {
    const before = {
      '.dsh-company/kb/org.md': 'roster v1',
      'notes.txt': 'keep',
    }
    const after = {
      '.dsh-company/kb/org.md': 'collateral damage',
      '.dsh-company/deliverables/p1/final.md': 'final deliverable',
    }
    const verdict = evaluateWorkspaceRcMb(before, after, {
      targets: ['.dsh-company/deliverables/p1/final.md'],
    })
    expect(verdict.Rc).toBe(1)
    expect(verdict.Mb).toBe(2)
    expect(verdict.strictPass).toBe(false)
    expect(verdict.unrelatedChanges).toEqual(['.dsh-company/kb/org.md', 'notes.txt'])
  })

  it('prevents no-op bypasses even when baseline already contains a matching template path', () => {
    const before = { '.dsh-company/deliverables/s1/final.md': 'template stub' }
    const noopAfter = { '.dsh-company/deliverables/s1/final.md': 'template stub' }
    const verdict = evaluateWorkspaceRcMb(before, noopAfter, {
      targets: ['.dsh-company/deliverables/s1/final.md'],
    })
    expect(verdict.Rc).toBe(0)
    expect(verdict.Mb).toBe(0)
    expect(verdict.strictPass).toBe(false)
  })

  it('normalizes DSH WorkspaceSnapshotEntry arrays including base64 binary entries and diffs real directories safely', () => {
    const dshBefore = [
      { path: 'a.txt', kind: 'text', content: 'v1' },
      { path: 'bin.dat', kind: 'binary', base64: Buffer.from([1, 2, 3]).toString('base64') },
      { path: 'empty', kind: 'empty-directory' },
    ]
    const dshAfter = [
      { path: 'a.txt', kind: 'text', content: 'v2' },
      { path: 'bin.dat', kind: 'binary', base64: Buffer.from([1, 2, 9]).toString('base64') },
      { path: 'empty', kind: 'empty-directory' },
    ]
    const diff = diffWorkspaceSnapshots(dshBefore, dshAfter)
    expect(diff.modified).toEqual(['a.txt', 'bin.dat'])
    expect(diff.added).toEqual([])
    expect(diff.deleted).toEqual([])
    const binVerdict = evaluateWorkspaceRcMb(dshBefore, dshAfter, { targets: ['a.txt'] })
    expect(binVerdict.Mb).toBe(1)
    expect(binVerdict.strictPass).toBe(false)
    expect(binVerdict.unrelatedChanges).toEqual(['bin.dat'])

    const baseDir = mkdtempSync(join(realpathSync(tmpdir()), 'eval-rcmb-dir-'))
    try {
      const b = join(baseDir, 'before')
      const a = join(baseDir, 'after')
      mkdirSync(join(b, '.dsh-company'), { recursive: true })
      mkdirSync(join(a, '.dsh-company/deliverables/s1'), { recursive: true })
      writeFileSync(join(b, '.dsh-company/kb.md'), 'kb\n')
      writeFileSync(join(a, '.dsh-company/kb.md'), 'kb\n')
      writeFileSync(join(a, '.dsh-company/deliverables/s1/final.md'), '# Final\n')
      const dirVerdict = evaluateDirectoryRcMb(b, a, {
        targets: ['.dsh-company/deliverables/s1/final.md'],
      })
      expect(dirVerdict).toMatchObject({ Rc: 1, Mb: 0, strictPass: true })

      symlinkSync(join(a, '.dsh-company/kb.md'), join(a, 'evil-link'))
      expect(() => evaluateDirectoryRcMb(b, a, { targets: [] })).toThrow(/Symlink/)
    } finally {
      rmSync(baseDir, { recursive: true, force: true })
    }
  })
})

describe('Eval Wave 2 Slice 2A: preflight self-check & unbiased pass@k/pass^k statistics', () => {
  it('aborts preflight if No-op passes OR Gold reference fails', async () => {
    expect(verifyOraclePreflight({
      noopOutcome: { pass: false, reason: 'no deliverable' },
      goldOutcome: { pass: true, reason: 'all checks ok' },
    }).ok).toBe(true)

    expect(() => assertOraclePreflight({
      noopOutcome: { pass: true, reason: 'broken evaluator accepted empty run' },
      goldOutcome: { pass: true },
    })).toThrow(/NOOP_ORACLE_PASSED/)

    await expect(runOraclePreflight({
      runNoop: async () => ({ pass: false }),
      runGold: async () => ({ pass: false, reason: 'missing gold target' }),
    })).rejects.toThrow(/GOLD_ORACLE_FAILED/)
  })

  it('computes exact unbiased combinatorial pass@k and pass^k and fails closed on invalid bounds', () => {
    // 5 trials, 2 passes, k=2: pass@2 = 1 - C(3,2)/C(5,2) = 1 - 3/10 = 0.7
    expect(unbiasedPassAtK(5, 2, 2)).toBeCloseTo(0.7, 10)
    // 5 trials, 3 passes, k=2: pass^2 = C(3,2)/C(5,2) = 3/10 = 0.3
    expect(unbiasedPassPowerK(5, 3, 2)).toBeCloseTo(0.3, 10)
    expect(unbiasedPassAtK(3, 0, 3)).toBe(0)
    expect(unbiasedPassPowerK(3, 3, 3)).toBe(1)

    expect(() => unbiasedPassAtK(2, 1, 3)).toThrow(RangeError)
    expect(() => unbiasedPassPowerK(3, 4, 2)).toThrow(RangeError)
    expect(() => unbiasedPassPowerK(3, -1, 1)).toThrow(RangeError)
    expect(() => wilsonInterval(4, 3)).toThrow(RangeError)
    expect(() => wilsonInterval(2, 0)).toThrow(RangeError)
    expect(() => wilsonInterval(1, 2, 0)).toThrow(RangeError)
    expect(() => wilsonInterval(1, 2, Number.NaN)).toThrow(RangeError)
  })

  it('rejects malformed array snapshot entries and unsupported snapshot roots', () => {
    expect(() => normalizeSnapshotMap([{ path: 1 }])).toThrow(TypeError)
    expect(() => normalizeSnapshotMap([null])).toThrow(TypeError)
    expect(() => normalizeSnapshotMap(null)).toThrow(TypeError)
  })

  it('enforces missing case_id, strict 0/1 outcome, missing expectedCaseIds, and minRepeat >= 3', () => {
    const validTrials = [
      { case_id: 'c1', outcome: 1, coreRedline: true, firstAttemptSucceeded: true, retryMasked: false, steps: 4, totalTokens: 500 },
      { case_id: 'c1', outcome: 1, coreRedline: true, firstAttemptSucceeded: true, retryMasked: false, steps: 5, totalTokens: 600 },
      { case_id: 'c1', outcome: 0, coreRedline: true, firstAttemptSucceeded: false, retryMasked: false, steps: 6, totalTokens: 700 },
      { case_id: 'c2', outcome: 1, coreRedline: false, firstAttemptSucceeded: true, retryMasked: false, steps: 3, totalTokens: 300 },
      { case_id: 'c2', outcome: 1, coreRedline: false, firstAttemptSucceeded: false, retryMasked: true, steps: 4, totalTokens: 350 },
      { case_id: 'c2', outcome: 1, coreRedline: false, firstAttemptSucceeded: true, retryMasked: false, steps: 3, totalTokens: 350 },
    ]
    const summary = summarizeCaseTrials(validTrials, { expectedCaseIds: ['c1', 'c2'], minRepeat: 3, k: 3 })
    expect(summary.caseCount).toBe(2)
    expect(summary.totalTrials).toBe(6)
    expect(summary.cases.c1?.passAtK).toBe(1)
    expect(summary.cases.c1?.passPowerK).toBe(0)
    expect(summary.cases.c2?.passPowerK).toBe(1)
    expect(summary.cases.c2?.retryMaskedCount).toBe(1)
    expect(summary.totalRetryMasked).toBe(1)
    expect(summary.retryMaskedRate).toBeCloseTo(1 / 6, 10)
    expect(summary.meanFirstAttemptRate).toBeCloseTo(2 / 3, 10)

    expect(() => summarizeCaseTrials([{ outcome: 1 }, ...validTrials])).toThrow(/case_id/)
    expect(() => summarizeCaseTrials([{ case_id: 'c1', outcome: 0.5 }])).toThrow(/strictly 0 or 1/)
    expect(() => summarizeCaseTrials(validTrials, { expectedCaseIds: ['c1', 'c2', 'c3'] })).toThrow(/missing=\[c3\]/)
    expect(() => summarizeCaseTrials(validTrials.slice(0, 2), { minRepeat: 3 })).toThrow(/below minRepeat=3/)
  })

  it('applies dual noise-floor control and conditional NFR M_old=1 core-redline one-vote veto', () => {
    const noNoiseGain = evaluateNoiseFloor({
      baselineMean: 0.6,
      candidateMean: 0.68,
      noiseSigma: 0.06,
      minSigmaMultiplier: 2,
      minAbsoluteDelta: 0.05,
    })
    expect(noNoiseGain.passesAbsGate).toBe(true)
    expect(noNoiseGain.passesSigmaGate).toBe(false)
    expect(noNoiseGain.significantGain).toBe(false)

    // Aggregate mean goes UP (0.50 -> 0.75: 2 fixed, 1 core redline broke!) -> conditional NFR MUST veto!
    const nfr = evaluateConditionalNfr(
      {
        core_route: { pass: true, coreRedline: true },
        reg_a: { pass: true },
        cap_1: { pass: false },
        cap_2: { pass: false },
      },
      {
        core_route: { pass: false, coreRedline: true },
        reg_a: { pass: true },
        cap_1: { pass: true },
        cap_2: { pass: true },
      },
    )
    expect(nfr.aggregateDelta).toBeCloseTo(0.25, 10)
    expect(nfr.denominatorMOld).toBe(2)
    expect(nfr.conditionalNfr).toBeCloseTo(0.5, 10)
    expect(nfr.coreRedlineFlips).toEqual(['core_route'])
    expect(nfr.coreVeto).toBe(true)
    expect(nfr.pass).toBe(false)

    // Baseline had explicit coreRedline: false while candidate promotes the case to coreRedline: true
    const promotedVeto = evaluateConditionalNfr(
      { promoted: { pass: true, coreRedline: false } },
      { promoted: { pass: false, coreRedline: true } },
    )
    expect(promotedVeto.coreRedlineFlips).toEqual(['promoted'])
    expect(promotedVeto.coreVeto).toBe(true)
    expect(promotedVeto.pass).toBe(false)
  })

  it('rejects cache enabled, repeat<3, shared rehearsal workspace, or missing version triplet', () => {
    const valid = {
      cache: false,
      repeat: 3,
      isolatedWorkspace: true,
      workspaceDir: '/tmp/dsh-eval-1234',
      triplet: {
        model_snapshot_id: 'deepseek-chat@2026-11',
        pack_git_sha: '530f1072',
        eval_dataset_sha: computeDatasetSha256('dataset-v1'),
      },
    }
    expect(validateEvalConfig(valid)).toEqual({ ok: true, errors: [] })
    expect(validateEvalConfig({ ...valid, cache: true }).ok).toBe(false)
    expect(validateEvalConfig({ ...valid, cache: undefined }).ok).toBe(false)
    expect(validateEvalConfig({ ...valid, repeat: 2 }).ok).toBe(false)
    expect(validateEvalConfig({ ...valid, workspaceDir: 'runtime/rehearsal-workspace' }).ok).toBe(false)
    expect(validateEvalConfig({ ...valid, triplet: { model_snapshot_id: 'm', pack_git_sha: '', eval_dataset_sha: 'h' } }).ok).toBe(false)

    const validReport = {
      config: valid,
      triplet: valid.triplet,
      preflight: { ok: true },
      trials: [{ case_id: 'c1', outcome: 1 }],
    }
    expect(validateEvalReportTriplet(validReport)).toEqual({ ok: true, errors: [] })
    expect(validateEvalReportTriplet({ ...validReport, preflight: { ok: false } }).ok).toBe(false)
    expect(validateEvalReportTriplet({ ...validReport, triplet: undefined }).ok).toBe(false)
    expect(validateEvalReportTriplet({ ...validReport, trials: [] }).ok).toBe(false)
    expect(validateEvalReportTriplet({ ...validReport, trials: [{ case_id: 'c1', outcome: 2 }] }).ok).toBe(false)
    expect(validateEvalReportTriplet({
      ...validReport,
      triplet: { ...valid.triplet, eval_dataset_sha: 'mismatched' },
    }).ok).toBe(false)
    expect(validateEvalReportTriplet(null).ok).toBe(false)
  })

  it('parses optional --strict-first-attempt flag without altering default parse shape', () => {
    const base = parseBehaviorEvalArgs(['--mock'])
    expect(base.mock).toBe(true)
    expect(base.strictFirstAttempt).toBeUndefined()

    const strict = parseBehaviorEvalArgs(['--strict-first-attempt', '--repeat', '4'])
    expect(strict.mock).toBe(false)
    expect(strict.repeat).toBe(4)
    expect(strict.strictFirstAttempt).toBe(true)
  })
})


// 负例留证 2026-12-21：BUG-850 —— added 文件满足 kind:'modified'；workspaceSpec.allowUnchanged 未进入 RcMb。
describe('BUG-850：RcMb modified/allowUnchanged 契约', () => {
  it('BUG-850：added 不满足 modified；spec 级 allowUnchanged 让未改动目标通过', () => {
    const added = evaluateWorkspaceRcMb({}, { 'new.md': 'hello' }, { targets: [{ path: 'new.md', kind: 'modified' }] })
    expect(added.Rc).toBe(0)
    expect(added.strictPass).toBe(false)
    const unchanged = evaluateWorkspaceRcMb({ 'same.md': 'hello' }, { 'same.md': 'hello' }, {
      targets: [{ path: 'same.md' }],
      allowUnchanged: true,
    })
    expect(unchanged.strictPass).toBe(true)
  })
})

describe('W2-S2：饱和态 Wilson 噪声底兜底与分层统计', () => {
  it('全对/全错时 saturated=true 且 wilsonPooledSigma > 0，evaluateNoiseFloor 启用兜底拒绝假显著', () => {
    const saturatedTrials = [
      { case_id: 'reg-1', tier: 'regression', outcome: 1 },
      { case_id: 'reg-1', tier: 'regression', outcome: 1 },
      { case_id: 'reg-1', tier: 'regression', outcome: 1 },
      { case_id: 'cap-1', tier: 'capability', outcome: 0 },
      { case_id: 'cap-1', tier: 'capability', outcome: 0 },
      { case_id: 'cap-1', tier: 'capability', outcome: 0 },
    ]
    const summary = summarizeCaseTrials(saturatedTrials, { minRepeat: 3, k: 3 })
    expect(summary.pooledWithinCaseSigma).toBe(0)
    expect(summary.saturated).toBe(true)
    expect(summary.wilsonPooledSigma).toBeGreaterThan(0.05)
    expect(summary.byTier.regression).toMatchObject({ caseCount: 1, meanPassPowerK: 1 })
    expect(summary.byTier.capability).toMatchObject({ caseCount: 1, meanPassPowerK: 0 })

    // 若没有 fallbackSigma，noiseSigma=0 会把 0.06 判显著；传入 wilsonPooledSigma 后必须拦住假显著。
    const withFallback = evaluateNoiseFloor({
      baselineMean: 0.5,
      candidateMean: 0.56,
      noiseSigma: summary.pooledWithinCaseSigma,
      fallbackSigma: summary.wilsonPooledSigma,
    })
    expect(withFallback.usedFallbackSigma).toBe(true)
    expect(withFallback.effectiveNoiseSigma).toBe(summary.wilsonPooledSigma)
    expect(withFallback.passesAbsGate).toBe(true)
    expect(withFallback.passesSigmaGate).toBe(false)
    expect(withFallback.significantGain).toBe(false)
  })
})
