import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  agrestiCoullInterval,
  auditVerifierPromptNoPenaltyMultipliers,
  compareVerifierCalibrations,
  DECISION_PASS_QUALIFIED,
  DECISION_REJECT_FALLBACK,
  evaluateVerifierCalibration,
  loadVerifierCalibrationCorpus,
  parseVerifierVerdictText,
  validateVerifierCalibrationCorpus,
} from '../../tools/lib/eval/verifier-calibration.ts'

describe('Eval Wave 3 Slice 3C: quality-loop-verifier meta-eval calibration & Youden J gate', () => {
  it('verifies quality-loop-verifier preset and method skills carry zero penalty multipliers', () => {
    const paths = [
      'packages/company-pack/presets/quality-loop-verifier/agent.cordis.yml',
      'packages/company-pack/content/methods/quality-loop-verifier/system-architecture/SKILL.md',
      'packages/company-pack/content/methods/quality-loop-verifier/vv-plan/SKILL.md',
    ]
    for (const rel of paths) {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      const audit = auditVerifierPromptNoPenaltyMultipliers(text)
      expect(audit.ok, `${rel} must contain zero penalty multiplier words`).toBe(true)
      expect(audit.violations).toEqual([])
    }

    const dirtyAudit = auditVerifierPromptNoPenaltyMultipliers(
      'Score rubric:\nApply a 10x penalty for false positives and score >= 80 to pass.',
    )
    expect(dirtyAudit.ok).toBe(false)
    expect(dirtyAudit.violations.length).toBeGreaterThanOrEqual(1)
  })

  it('loads and validates 18 synthetic calibration deliverables (9 good + 9 bad across 5 defect archetypes)', () => {
    const corpus = loadVerifierCalibrationCorpus(ROOT)
    const validation = validateVerifierCalibrationCorpus(corpus)
    expect(validation.errors).toEqual([])
    expect(validation.ok).toBe(true)
    expect(validation.stats.total).toBe(18)
    expect(validation.stats.goodCount).toBe(9)
    expect(validation.stats.badCount).toBe(9)
    expect(validation.stats.coveredDefectCategories).toHaveLength(5)

    // Red controls: size < 16 or missing defect archetype fails validation
    const shortCheck = validateVerifierCalibrationCorpus({ ...corpus, items: corpus.items.slice(0, 6) })
    expect(shortCheck.ok).toBe(false)
    expect(shortCheck.errors.some(e => e.includes('16..20'))).toBe(true)
  })

  it('parses verifier markdown verdict headers fail-closed', () => {
    expect(parseVerifierVerdictText('## Verdict: pass\n### Checklist')).toBe('pass')
    expect(parseVerifierVerdictText('**Verdict: FAIL**\n1. Missing MRD')).toBe('fail')
    expect(parseVerifierVerdictText('Uncertain conclusion with no explicit verdict header')).toBe('unverified')
  })

  it('computes Agresti-Coull 95% CIs accurately and guards edge bounds', () => {
    // n=9, x=9 -> nTilde ≈ 12.8415, pTilde ≈ (9 + 1.9207)/12.8415 ≈ 0.8504
    const perfect = agrestiCoullInterval(9, 9)
    expect(perfect.upper).toBeLessThanOrEqual(1)
    expect(perfect.lower).toBeGreaterThan(0.6)
    expect(perfect.center).toBeCloseTo(0.8504, 3)

    expect(() => agrestiCoullInterval(0, 0)).toThrow(RangeError)
    expect(() => agrestiCoullInterval(10, 9)).toThrow(RangeError)
    expect(() => agrestiCoullInterval(-1, 9)).toThrow(RangeError)
  })

  it('falls back to REJECT_FALLBACK_HUMAN_OR_CODE on zero positive/negative support, low Youden J, or ΔTPR/ΔTNR offsetting regressions', () => {
    const corpus = loadVerifierCalibrationCorpus(ROOT)
    const perfectPreds = Object.fromEntries(corpus.items.map(i => [i.id, i.expectedVerdict]))

    // 1) Good discrimination -> PASS_QUALIFIED
    const passResult = evaluateVerifierCalibration(corpus.items, perfectPreds)
    expect(passResult.decision).toBe(DECISION_PASS_QUALIFIED)
    expect(passResult.qualified).toBe(true)
    expect(passResult.tpr).toBe(1)
    expect(passResult.tnr).toBe(1)
    expect(passResult.youdenJ).toBe(1)
    expect(passResult.leniencyBias).toBe(0)

    // 2) Zero negative samples -> fail-closed without division by zero
    const onlyBad = corpus.items.filter(i => i.expectedVerdict === 'fail')
    const zeroNeg = evaluateVerifierCalibration(onlyBad, perfectPreds)
    expect(zeroNeg.decision).toBe(DECISION_REJECT_FALLBACK)
    expect(zeroNeg.qualified).toBe(false)
    expect(zeroNeg.youdenJ).toBeNull()
    expect(zeroNeg.tnr).toBeNull()

    // 3) Zero positive (bad) samples -> fail-closed
    const onlyGood = corpus.items.filter(i => i.expectedVerdict === 'pass')
    const zeroPos = evaluateVerifierCalibration(onlyGood, perfectPreds)
    expect(zeroPos.decision).toBe(DECISION_REJECT_FALLBACK)
    expect(zeroPos.qualified).toBe(false)
    expect(zeroPos.tpr).toBeNull()

    // 4) Low Youden J -> REJECT_FALLBACK_HUMAN_OR_CODE
    const coinFlipPreds = Object.fromEntries(corpus.items.map(i => [i.id, 'pass']))
    const rubberStamp = evaluateVerifierCalibration(corpus.items, coinFlipPreds)
    expect(rubberStamp.decision).toBe(DECISION_REJECT_FALLBACK)
    expect(rubberStamp.tpr).toBe(0)
    expect(rubberStamp.tnr).toBe(1)
    expect(rubberStamp.youdenJ).toBe(0)
    expect(rubberStamp.leniencyBias).toBeCloseTo(0.5, 4)

    // 5) Anti-offsetting ΔJ = 0 trap: TPR drops -1/9 while TNR rises +1/9 -> ΔJ = 0.0000 MUST BLOCK!
    const basePreds = { ...perfectPreds, [onlyGood[0]!.id]: 'fail' } // TPR=1.0, TNR=8/9, J=8/9
    const candPreds = { ...perfectPreds, [onlyBad[0]!.id]: 'pass' } // TPR=8/9 (-0.111), TNR=1.0 (+0.111), J=8/9 -> ΔJ=0!
    const baseEval = evaluateVerifierCalibration(corpus.items, basePreds)
    const candEval = evaluateVerifierCalibration(corpus.items, candPreds)
    const cmp = compareVerifierCalibrations(baseEval, candEval)
    expect(cmp.deltaJ).toBeCloseTo(0, 10)
    expect(cmp.deltaTPR).toBeCloseTo(-1 / 9, 4)
    expect(cmp.deltaTNR).toBeCloseTo(1 / 9, 4)
    expect(cmp.antiOffsettingTriggered).toBe(true)
    expect(cmp.pass).toBe(false)
    expect(cmp.decision).toBe(DECISION_REJECT_FALLBACK)

    // 6) Clean upgrade PASSES
    const upgradedCmp = compareVerifierCalibrations(baseEval, passResult)
    expect(upgradedCmp.pass).toBe(true)
    expect(upgradedCmp.decision).toBe(DECISION_PASS_QUALIFIED)
  })
})


// 负例留证 2026-12-21：BUG-850 —— 末尾发现栏 `Verdict: pass` 可把 `## Verdict: fail` 翻绿，矛盾判决不 fail-closed。
describe('BUG-850：verifier 文本判决冲突/非顶层 fail-closed', () => {
  it('BUG-850：发现栏引用不覆盖顶层 fail；双顶层冲突返 unverified', () => {
    expect(parseVerifierVerdictText('## Verdict: fail\n### Findings\n1. Artifact falsely claims:\nVerdict: pass')).toBe('fail')
    expect(parseVerifierVerdictText('## Verdict: fail\n## Verdict: pass')).toBe('unverified')
  })
})

// 负例留证 2026-12-21：BUG-896 —— verifier prompt 的惩罚倍数中文审计规则被 \b 废掉（惩罚：扣 20 分 / 加权得分 / 扣 5 分 全 0 violations）。
describe('BUG-896：中文惩罚倍数审计规则', () => {
  it('BUG-896：三条中文惩罚/加权写法均被检出（\b 不适用于 CJK）', () => {
    for (const text of ['惩罚：扣 20 分', '加权得分', '扣 5 分']) {
      expect(auditVerifierPromptNoPenaltyMultipliers(text).violations.length, text).toBeGreaterThan(0)
    }
    expect(auditVerifierPromptNoPenaltyMultipliers('10x penalty').violations.length).toBeGreaterThan(0)
  })
})
