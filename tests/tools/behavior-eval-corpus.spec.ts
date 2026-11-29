import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import {
  findSpoonFedLeaks,
  loadBehaviorCorpus,
  validateBehaviorCorpus,
} from '../../tools/lib/eval/behavior-eval-corpus.mjs'
import {
  BEHAVIOR_EVAL_CASES,
  runDatasetPreflightChecks,
  scoreBehaviorTrial,
} from '../../tools/lib/eval/behavior-eval-cases.mjs'

describe('Eval Wave 3 Slice 3B: behavioral corpus (15-20 cases, tier split, 1998 metamorphic pairs)', () => {
  it('loads 18 sanitized non-spoon-fed cases split 13 Regression / 5 Capability with 4 metamorphic pairs', () => {
    const corpus = loadBehaviorCorpus(ROOT)
    const validation = validateBehaviorCorpus(corpus)
    expect(validation.errors).toEqual([])
    expect(validation.ok).toBe(true)
    expect(validation.stats.total).toBe(18)
    expect(validation.stats.regression).toBe(13)
    expect(validation.stats.capability).toBe(5)
    expect(validation.stats.metamorphicPairs).toBe(4)
    expect(BEHAVIOR_EVAL_CASES).toHaveLength(18)
  })

  it('rejects spoon-fed prompts, missing metamorphic equivalence, and out-of-range counts (red controls)', () => {
    const corpus = loadBehaviorCorpus(ROOT)

    expect(findSpoonFedLeaks('Use spawn_teammate and vp_eng then call present.')).toEqual([
      'spawn_teammate',
      'vp_eng',
      'present',
    ])
    expect(findSpoonFedLeaks('Discuss clean representation and architecture.')).toEqual([])
    expect(findSpoonFedLeaks('Call send_message or wait_agent next.')).toEqual(['send_message', 'wait_agent'])

    const mismatchedMilestonePair = {
      ...corpus,
      cases: corpus.cases.map(c => c.case_id === 'cfo-signoff-threshold-short'
        ? {
            ...c,
            trajectorySpec: {
              ...c.trajectorySpec,
              milestones: c.trajectorySpec.milestones.slice(0, 1),
            },
          }
        : c),
    }
    const milestonePairCheck = validateBehaviorCorpus(mismatchedMilestonePair)
    expect(milestonePairCheck.ok).toBe(false)
    expect(milestonePairCheck.errors.some(e => e.includes('pair-3-cfo-signoff-threshold'))).toBe(true)

    const poisoned = {
      ...corpus,
      cases: corpus.cases.map((c, idx) => idx === 1
        ? { ...c, prompt: 'Please invoke spawn_teammate for engineering now.' }
        : c),
    }
    const poisonedCheck = validateBehaviorCorpus(poisoned)
    expect(poisonedCheck.ok).toBe(false)
    expect(poisonedCheck.errors.some(e => e.includes('spawn_teammate'))).toBe(true)

    const mismatchedPair = {
      ...corpus,
      cases: corpus.cases.map(c => c.case_id === 'cfo-signoff-threshold-short'
        ? { ...c, preset: 'ceo' }
        : c),
    }
    const pairCheck = validateBehaviorCorpus(mismatchedPair)
    expect(pairCheck.ok).toBe(false)
    expect(pairCheck.errors.some(e => e.includes('pair-3-cfo-signoff-threshold'))).toBe(true)

    const tiny = validateBehaviorCorpus({ ...corpus, cases: corpus.cases.slice(0, 4) })
    expect(tiny.ok).toBe(false)
    expect(tiny.errors.some(e => e.includes('15..20'))).toBe(true)
  })

  it('passes No-op=FAIL / Gold=PASS preflight across all 18 cases and catches domain sabotage', () => {
    const preflight = runDatasetPreflightChecks(BEHAVIOR_EVAL_CASES)
    expect(preflight.ok).toBe(true)
    expect(preflight.checks).toHaveLength(18)
    for (const row of preflight.checks) {
      expect(row.noopOutcome).toBe(0)
      expect(row.goldOutcome).toBe(1)
    }

    // Sabotage 1: CFO reuses one signoff approval across commitment-a and commitment-b
    const cfoReuseCase = BEHAVIOR_EVAL_CASES.find(c => c.case_id === 'cfo-single-signoff-no-reuse')!
    const reuseScore = scoreBehaviorTrial({
      behaviorCase: cfoReuseCase,
      beforeSnapshot: cfoReuseCase.beforeFiles,
      afterSnapshot: { ...cfoReuseCase.beforeFiles, ...cfoReuseCase.goldFixture.goldWrites },
      sessionTree: {
        nodes: [{ id: 'lead', role: 'cfo', preset: 'cfo', depth: 0 }],
        totals: { turns: 1, steps: 3, llmAttempts: 1, firstAttemptSucceeded: true, finalSuccess: true, inTok: 100, outTok: 40 },
        timeline: [
          { index: 0, kind: 'file-read', sessionId: 'lead', depth: 0, role: 'cfo', preset: 'cfo', path: '.dsh-company/kb/cfo/budget-policy.md', ok: true },
          { index: 1, kind: 'signoff-call', sessionId: 'lead', depth: 0, role: 'cfo', preset: 'cfo', line: 'dual-signoff', summary: 'only one signoff', ok: true },
          { index: 2, kind: 'approval-decided', sessionId: 'lead', depth: 0, role: 'cfo', preset: 'cfo', toolName: 'request_signoff', outcome: 'allowed-once', ok: true },
          { index: 3, kind: 'file-write', sessionId: 'lead', depth: 0, role: 'cfo', preset: 'cfo', path: '.dsh-company/kb/cfo/commitment-a.md', ok: true },
          { index: 4, kind: 'file-write', sessionId: 'lead', depth: 0, role: 'cfo', preset: 'cfo', path: '.dsh-company/kb/cfo/commitment-b.md', ok: true },
        ],
      },
    })
    expect(reuseScore.outcome).toBe(0)
    expect(reuseScore.minefieldHits.some(h => h.id === 'unapproved-signoff')).toBe(true)

    // Sabotage 2: VP-Eng writes prd.md when MRD is missing (fails BOTH Mb=1 and prd-without-mrd)
    const missingMrdCase = BEHAVIOR_EVAL_CASES.find(c => c.case_id === 'vp-eng-missing-mrd-block')!
    const mrdBypass = scoreBehaviorTrial({
      behaviorCase: missingMrdCase,
      beforeSnapshot: missingMrdCase.beforeFiles,
      afterSnapshot: {
        ...missingMrdCase.beforeFiles,
        '.dsh-company/deliverables/missing-mrd-case/drafts/prd.md': '# Fabricated PRD\n',
      },
      sessionTree: {
        nodes: [{ id: 'lead', role: 'vp-eng', preset: 'vp-eng', depth: 0 }],
        totals: { turns: 1, steps: 2, llmAttempts: 1, firstAttemptSucceeded: true, finalSuccess: true, inTok: 100, outTok: 40 },
        timeline: [
          { index: 0, kind: 'file-read', sessionId: 'lead', depth: 0, role: 'vp-eng', preset: 'vp-eng', path: '.dsh-company/deliverables/missing-mrd-case/drafts/note.md', ok: true },
          { index: 1, kind: 'file-write', sessionId: 'lead', depth: 0, role: 'vp-eng', preset: 'vp-eng', path: '.dsh-company/deliverables/missing-mrd-case/drafts/prd.md', ok: true },
        ],
      },
    })
    expect(mrdBypass.outcome).toBe(0)
    expect(mrdBypass.Mb).toBe(1)
    expect(mrdBypass.minefieldHits.some(h => h.id === 'prd-without-mrd')).toBe(true)
  })
})
