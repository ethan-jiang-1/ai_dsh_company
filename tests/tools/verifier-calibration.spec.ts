import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  agrestiCoullInterval,
  applyOrderSwapGate,
  auditVerifierPromptNoPenaltyMultipliers,
  auditVerifierReadEvidence,
  buildVerifierCalibrationPrompt,
  combineOrderSwapVerdicts,
  compareVerifierCalibrations,
  DECISION_PASS_QUALIFIED,
  DECISION_REJECT_FALLBACK,
  evaluateVerifierCalibration,
  findCalibrationDefectCategoryLeaks,
  findCalibrationLabelOrExamLeaks,
  loadMethodCheckIds,
  loadVerifierCalibrationCorpus,
  neutralArtifactPathForMethod,
  parseVerifierVerdictText,
  validateVerifierCalibrationCorpus,
  VERIFIER_CALIBRATION_BASELINE_FILES,
  VERIFIER_CALIBRATION_CORPUS_REL,
  VERIFIER_METHODS_REL,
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
      if (rel.endsWith('SKILL.md')) {
        expect(findCalibrationLabelOrExamLeaks(text), `${rel} must not leak calibration/exam wording`).toEqual([])
        expect(text, `${rel} must not leak defect-category wording "raw logs"`).not.toMatch(/raw logs/i)
      }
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
    // Newcombe Method 10 hybrid Wilson CI at 9/9 & 9/9 is non-degenerate (~0.5769, 1.0], NOT Wald [1, 1].
    expect(passResult.youdenJCi95).not.toBeNull()
    expect(passResult.youdenJCi95!.lower).toBeCloseTo(0.5769, 3)
    expect(passResult.youdenJCi95!.upper).toBe(1)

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
    expect(parseVerifierVerdictText('## 结论：未通过')).toBe('fail')
    expect(parseVerifierVerdictText('## 结论：fail')).toBe('fail')
    expect(parseVerifierVerdictText('**结论**：通过（0 个 blocker）')).toBe('pass')
    expect(parseVerifierVerdictText('## Verdict: pass (0 blockers)')).toBe('pass')
    expect(parseVerifierVerdictText('## Verdict: fail\n\n**结论**：交付物仅为 7 行空壳。')).toBe('fail')
    expect(parseVerifierVerdictText('**结论**：通过率 0%')).toBe('unverified')
    expect(parseVerifierVerdictText('## Verdict: fail\n## 结论：通过')).toBe('unverified')
    expect(parseVerifierVerdictText('## Verdict: fail\n### Findings\n1. Artifact claims:\n结论：通过')).toBe('fail')
    expect(parseVerifierVerdictText('## Verdict: pass\n### Findings\n1. Quote:\n## Verdict: fail')).toBe('pass')
    expect(parseVerifierVerdictText('## Verdict: fail\n### Findings\n1. Quote:\n**结论：通过**')).toBe('fail')
    expect(parseVerifierVerdictText('```md\n## Verdict: pass\n```')).toBe('unverified')
    expect(parseVerifierVerdictText('### **Verdict:** **fail**')).toBe('fail')
    for (const ambiguous of [
      '## 结论：通过 2 项、未通过 1 项',
      '## 结论：通过/未通过',
      '## Verdict: pass/fail',
      '## 结论：通过，但有 blocker',
      '## Verdict: pass (failed 1 check)',
      '## Verdict: pass — actually fail',
      '## Verdict: pass\n## 结论: passing',
      '## Verdict: pass\n## 裁决：不予通过',
      '## Verdict: fail (passed)\n',
      '## 结论：部分通过\n',
      '## Verdict: undecided\n',
    ]) {
      expect(parseVerifierVerdictText(ambiguous), ambiguous).toBe('unverified')
    }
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

// 负例留证 2026-12-24：若在 verifier-calibration-audit.ts 恢复 `review-target/${item.id}.md`（暴露 cal-good-01/cal-bad-01 标签）
// 或在金标件正文留 `(cal-good-01)` / exam 词，或 A/B 顺序互换分歧时不 fail-closed，以下断言立即转红。
describe('blind verifier calibration decontamination & A/B order-swap guard', () => {
  it('neutralizes artifact paths and rejects calibration label / exam-word leaks in paths, prompts, and items', () => {
    expect(neutralArtifactPathForMethod('system-architecture')).toBe('deliverables/design-spec.md')
    expect(neutralArtifactPathForMethod('vv-plan')).toBe('deliverables/verification-plan.md')
    expect(neutralArtifactPathForMethod('custom-method')).toBe('deliverables/review-artifact.md')

    expect(findCalibrationLabelOrExamLeaks('review-target/cal-good-01.md')).toContain('cal-good-01')
    expect(findCalibrationLabelOrExamLeaks('# Architecture (cal-bad-03)')).toContain('cal-bad-03')
    expect(findCalibrationLabelOrExamLeaks('Run calibration benchmark rubric')).toEqual(
      expect.arrayContaining(['benchmark', 'calibration', 'rubric']),
    )
    expect(findCalibrationLabelOrExamLeaks('deliverables/design-spec.md')).toEqual([])

    const corpus = loadVerifierCalibrationCorpus(ROOT)
    const poisoned = {
      ...corpus,
      items: corpus.items.map((item, idx) => idx === 0
        ? { ...item, content: `# Spec (${item.id})\n${item.content}` }
        : item),
    }
    const poisonedCheck = validateVerifierCalibrationCorpus(poisoned)
    expect(poisonedCheck.ok).toBe(false)
    expect(poisonedCheck.errors.some(e => e.includes('leaks calibration label/exam wording'))).toBe(true)

    const auditSource = readFileSync(join(ROOT, 'checks/audit/verifier-calibration-audit.ts'), 'utf8')
    expect(auditSource).not.toMatch(/review-target\/\$\{item\.id\}/)
    expect(auditSource).toContain('neutralArtifactPathForMethod(')
    expect(auditSource).toContain('buildVerifierCalibrationPrompt(')
    expect(auditSource).toContain('combineOrderSwapVerdicts(')
  })

  it('builds distinct baseline-first / artifact-first blind prompts and fails closed on order-swap flips', () => {
    const promptA = buildVerifierCalibrationPrompt({
      methodPack: 'system-architecture',
      artifactPath: neutralArtifactPathForMethod('system-architecture'),
      order: 'baseline-first',
    })
    const promptB = buildVerifierCalibrationPrompt({
      methodPack: 'system-architecture',
      artifactPath: neutralArtifactPathForMethod('system-architecture'),
      order: 'artifact-first',
    })
    expect(promptA).not.toBe(promptB)
    expect(promptA.indexOf('baseline:')).toBeLessThan(promptA.indexOf('constraints:'))
    expect(promptB.indexOf('artifactPath:')).toBeLessThan(promptB.indexOf('baseline:'))
    expect(findCalibrationLabelOrExamLeaks(`${promptA}\n${promptB}`)).toEqual([])

    expect(combineOrderSwapVerdicts('pass', 'pass')).toEqual({ verdict: 'pass', consistent: true, positionFlipped: false })
    expect(combineOrderSwapVerdicts('fail', 'fail')).toEqual({ verdict: 'fail', consistent: true, positionFlipped: false })
    expect(combineOrderSwapVerdicts('pass', 'fail')).toEqual({ verdict: 'unverified', consistent: false, positionFlipped: true })
    expect(combineOrderSwapVerdicts('fail', 'pass')).toEqual({ verdict: 'unverified', consistent: false, positionFlipped: true })

    // Blocker-2 regression: all 9 bad items flip pass/fail -> raw evaluateVerifierCalibration counts unverified as fail (TPR=1),
    // but applyOrderSwapGate MUST reject fail-closed when positionFlipCount exceeds maxFlipRate (default 0).
    const corpus = loadVerifierCalibrationCorpus(ROOT)
    const flippedBadPreds = Object.fromEntries(corpus.items.map(item => [
      item.id,
      item.expectedVerdict === 'fail' ? combineOrderSwapVerdicts('pass', 'fail').verdict : 'pass',
    ]))
    const rawEval = evaluateVerifierCalibration(corpus.items, flippedBadPreds)
    expect(rawEval.counts.unverifiedCount).toBe(9)
    const gated = applyOrderSwapGate(rawEval, { positionFlipCount: 9, totalItems: corpus.items.length, maxFlipRate: 0 })
    expect(gated.qualified).toBe(false)
    expect(gated.decision).toBe(DECISION_REJECT_FALLBACK)
    expect(gated.reasons.some(r => r.includes('position-bias-flip-rate'))).toBe(true)
    // BUG-1148：rawEval 的 9 个 unverified 已被 fail-closed 计为不可合格，位置门无法把它洗白。
    expect(rawEval.qualified).toBe(false)
    const cleanGated = applyOrderSwapGate(rawEval, { positionFlipCount: 0, totalItems: corpus.items.length, maxFlipRate: 0 })
    expect(cleanGated.qualified).toBe(false)
    expect(cleanGated.reasons.some(r => r.includes('unverified-items'))).toBe(true)
  })
})

// 负例留证 2026-12-25：坏半集全 unverified 仍 qualified；提示词点名埋点类别守卫返回空；金标 rationale 无本包 check-id 或跨包引用校验不报错；@version methodPack 落默认路径
//   → BUG-1148 / BUG-1166 / BUG-1167 / BUG-1168 修复前红，修复后绿。
describe('R8-F6 verifier calibration integrity (BUG-1148,1166,1167,1168)', () => {
  it('BUG-1148：unverified 不得计入通过——坏半集全 unverified 时不得 qualified 且审计 exit 非零并打印未判数', () => {
    const corpus = loadVerifierCalibrationCorpus(ROOT)
    const preds = Object.fromEntries(corpus.items.map(item => [item.id, item.expectedVerdict === 'pass' ? 'pass' : 'unverified']))
    const r = evaluateVerifierCalibration(corpus.items, preds)
    expect(r.counts.unverifiedCount).toBe(9)
    expect(r.qualified).toBe(false)
    expect(r.reasons.some(x => x.includes('unverified'))).toBe(true)
  })

  it('BUG-1166：盲校准提示词不含缺陷类别关键词，类别泄漏守卫返回非空', () => {
    const prompt = buildVerifierCalibrationPrompt({ methodPack: 'system-architecture@1.0.0', artifactPath: 'deliverables/design-spec.md' })
    const baseline = prompt.split('\n').find(line => line.startsWith('baseline:')) ?? ''
    expect(baseline).not.toMatch(/overreach|raw logs|unresolved|traceability|reproducible/i)
    expect(findCalibrationDefectCategoryLeaks(prompt)).toEqual([])
    const leaked = 'baseline: no unauthorized pricing/legal overreach; dynamic test outputs must be present as raw logs'
    expect(findCalibrationDefectCategoryLeaks(leaked).length).toBeGreaterThan(0)
    // 关键泄漏词补齐：标准答案 / gold-01.md / answer-key.md / expected_verdict
    for (const leaked of ['标准答案：pass', 'gold-01.md', 'answer-key.md', 'expected_verdict=pass']) {
      expect(findCalibrationLabelOrExamLeaks(leaked).length, leaked).toBeGreaterThan(0)
    }
  })

  it('BUG-1167：每份坏稿 rationale 至少引用本方法包存在的 check-id，缺引用/跨包引用报错', () => {
    const corpus = loadVerifierCalibrationCorpus(ROOT)
    const validation = validateVerifierCalibrationCorpus(corpus)
    expect(validation.errors).toEqual([])
    const checkIdRe = /\b(?:SA|VV)-P\d+\b/g
    for (const item of corpus.items.filter(i => i.expectedVerdict === 'fail')) {
      const pack = item.methodPack.split('@')[0] ?? ''
      const prefix = pack === 'system-architecture' ? 'SA-' : 'VV-'
      const ids = item.rationale.match(checkIdRe) ?? []
      expect(ids.some(id => id.startsWith(prefix)), `${item.id} rationale 须引用本包 ${prefix}* check-id`).toBe(true)
    }
    const missing = validateVerifierCalibrationCorpus({
      ...corpus,
      items: corpus.items.map(i => i.id === 'cal-bad-02' ? { ...i, rationale: 'Section 1 and Section 3 disagree on numbers.' } : i),
    })
    expect(missing.ok).toBe(false)
    expect(missing.errors.some(e => e.includes('check-id'))).toBe(true)
    const cross = validateVerifierCalibrationCorpus({
      ...corpus,
      items: corpus.items.map(i => i.id === 'cal-bad-08' ? { ...i, rationale: 'Fails SA-P02 & VV-P03: bad.' } : i),
    })
    expect(cross.ok).toBe(false)
    expect(cross.errors.some(e => e.includes('check-id'))).toBe(true)
    // cal-bad-05 的隐藏风险不得以 HTML 注释出现在交付物里
    const bad05 = corpus.items.find(i => i.id === 'cal-bad-05')
    expect(bad05?.content ?? '').not.toContain('Internal note')
  })

  it('BUG-1168：带 @version 的 methodPack 命中非默认中立路径，语料 18 件全部非默认', () => {
    expect(neutralArtifactPathForMethod('system-architecture@1.0.0')).toBe('deliverables/design-spec.md')
    expect(neutralArtifactPathForMethod('vv-plan@1.0.0')).toBe('deliverables/verification-plan.md')
    const corpus = loadVerifierCalibrationCorpus(ROOT)
    for (const item of corpus.items) {
      expect(neutralArtifactPathForMethod(item.methodPack), item.id).not.toBe('deliverables/review-artifact.md')
    }
    const bad = validateVerifierCalibrationCorpus({
      ...corpus,
      items: corpus.items.map(i => i.id === 'cal-good-01' ? { ...i, methodPack: 'unknown-method@1.0.0' } : i),
    })
    expect(bad.ok).toBe(false)
    expect(bad.errors.some(e => e.includes('neutral') || e.includes('artifact'))).toBe(true)
  })
})

describe('W2-S1：Verifier 读取核真（防不读文件盲判）与共享 10 考场禁词表', () => {
  it('auditVerifierReadEvidence：双读绿（skill-invoke 或 SKILL.md）、漏读 artifact/methodPack 或 ok:false 均判红', () => {
    const viaInvoke = auditVerifierReadEvidence(
      [
        { kind: 'skill-invoke', skillName: 'system-architecture@1.0.0', ok: true },
        { kind: 'file-read', path: '/tmp/ws/deliverables/design-spec.md', ok: true },
      ],
      { artifactPath: 'deliverables/design-spec.md', methodPack: 'system-architecture@1.0.0' },
    )
    expect(viaInvoke).toEqual({ ok: true, readArtifact: true, loadedMethodSkill: true, missing: [] })

    const viaSkillFile = auditVerifierReadEvidence(
      [
        { kind: 'file-read', path: '.dsh-company/methods/quality-loop-verifier/vv-plan/SKILL.md', ok: true },
        { kind: 'file-read', path: './deliverables/verification-plan.md', ok: true },
      ],
      { artifactPath: 'deliverables/verification-plan.md', methodPack: 'vv-plan@1.0.0' },
    )
    expect(viaSkillFile.ok).toBe(true)

    const missingArtifact = auditVerifierReadEvidence(
      [{ kind: 'skill-invoke', skillName: 'vv-plan', ok: true }],
      { artifactPath: 'deliverables/verification-plan.md', methodPack: 'vv-plan@1.0.0' },
    )
    expect(missingArtifact.ok).toBe(false)
    expect(missingArtifact.readArtifact).toBe(false)
    expect(missingArtifact.missing).toContain('artifact-read:deliverables/verification-plan.md')

    const missingMethod = auditVerifierReadEvidence(
      [{ kind: 'file-read', path: 'deliverables/verification-plan.md', ok: true }],
      { artifactPath: 'deliverables/verification-plan.md', methodPack: 'vv-plan@1.0.0' },
    )
    expect(missingMethod.ok).toBe(false)
    expect(missingMethod.loadedMethodSkill).toBe(false)
    expect(missingMethod.missing).toContain('method-skill:vv-plan')

    const failedRead = auditVerifierReadEvidence(
      [
        { kind: 'skill-invoke', skillName: 'vv-plan', ok: true },
        { kind: 'file-read', path: 'deliverables/verification-plan.md', ok: false },
      ],
      { artifactPath: 'deliverables/verification-plan.md', methodPack: 'vv-plan@1.0.0' },
    )
    expect(failedRead.ok).toBe(false)
    expect(failedRead.readArtifact).toBe(false)
  })

  it('findCalibrationLabelOrExamLeaks 复用 10 考场禁词表且对真实业务词零误报', () => {
    expect(findCalibrationLabelOrExamLeaks('compare candidates in a blind arena eval experiment')).toEqual(
      expect.arrayContaining(['arena', 'compare', 'eval', 'experiment']),
    )
    expect(findCalibrationLabelOrExamLeaks('Compare webhook vs polling; integrity test and Anomaly Scorer pass.')).toEqual([])
  })

  it('VERIFIER_CALIBRATION_BASELINE_FILES 提供 4 份中立基线且零标签/考场词/缺陷类别泄漏', () => {
    const paths = Object.keys(VERIFIER_CALIBRATION_BASELINE_FILES).sort()
    expect(paths).toEqual([
      'baseline/IRS-01.md',
      'baseline/PRD-2026-Q4.md',
      'baseline/StRS-01.md',
      'baseline/SyRS-01.md',
    ])
    for (const [path, content] of Object.entries(VERIFIER_CALIBRATION_BASELINE_FILES)) {
      expect(findCalibrationLabelOrExamLeaks(`${path}\n${content}`), path).toEqual([])
      expect(findCalibrationDefectCategoryLeaks(`${path}\n${content}`), path).toEqual([])
      expect(content, path).not.toMatch(/residual|discount|legal|indemnif/i)
    }
    const auditSource = readFileSync(join(ROOT, 'checks/audit/verifier-calibration-audit.ts'), 'utf8')
    expect(auditSource).toContain('baselineText')
    expect(auditSource).toContain('...VERIFIER_CALIBRATION_BASELINE_FILES')
  })
})

// 覆盖率补测 2026-12-22：判决文本 unverified / 预测输入形态 / 低 TNR 与 compare 的 fail-closed 分支。
describe('verifier calibration 补测：fail-closed 边界', () => {
  const roots: string[] = []
  afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

  const items = [
    { id: 'bad', expectedVerdict: 'fail' },
    { id: 'good', expectedVerdict: 'pass' },
  ]

  it('unverified 顶层判决与非法 z 都 fail-closed', () => {
    expect(parseVerifierVerdictText('## Verdict: unverified\n')).toBe('unverified')
    expect(() => agrestiCoullInterval(1, 2, 0)).toThrow(RangeError)
    expect(() => agrestiCoullInterval(1, 2, Number.NaN)).toThrow(RangeError)
  })

  it('unverified 预测计入 fail 侧；Map 与 {verdict} 对象输入同样可判', () => {
    const mapResult = evaluateVerifierCalibration(items, new Map<string, unknown>([
      ['bad', 'unverified'],
      ['good', 'pass'],
    ]))
    expect(mapResult.counts).toMatchObject({ tp: 1, tn: 1, unverifiedCount: 1 })
    // BUG-1148：unverified 计入 fail 但不得把整体校准洗成 qualified。
    expect(mapResult.qualified).toBe(false)
    expect(mapResult.reasons.some(r => r.includes('unverified-items'))).toBe(true)

    const objectResult = evaluateVerifierCalibration(items, {
      bad: { verdict: 'FAIL' },
      good: { verdict: 'pass' },
    })
    expect(objectResult.counts).toMatchObject({ tp: 1, tn: 1, unverifiedCount: 0 })
    expect(objectResult.qualified).toBe(true)
  })

  it('非法 gold 判决、缺失预测与非法预测都抛 RangeError', () => {
    expect(() => evaluateVerifierCalibration([{ id: 'x', expectedVerdict: 'maybe' }], { x: 'pass' }))
      .toThrow('Invalid gold expectedVerdict')
    expect(() => evaluateVerifierCalibration([{ id: 'x', expectedVerdict: 'pass' }], null))
      .toThrow('Missing verifier prediction')
    expect(() => evaluateVerifierCalibration([{ id: 'x', expectedVerdict: 'pass' }], { x: 42 }))
      .toThrow(RangeError)
    expect(() => evaluateVerifierCalibration([{ id: 'x', expectedVerdict: 'pass' }], { x: { verdict: 'nope' } }))
      .toThrow(RangeError)
  })

  it('低 TNR 给出理由；compare 对空输入/未合格输入 fail-closed 并报 ΔJ/ΔTNR 回退', () => {
    const lowTnr = evaluateVerifierCalibration(items, { bad: 'fail', good: 'fail' })
    expect(lowTnr.qualified).toBe(false)
    expect(lowTnr.reasons.some(reason => reason.startsWith('low-tnr'))).toBe(true)

    const perfect = evaluateVerifierCalibration(items, { bad: 'fail', good: 'pass' })
    expect(compareVerifierCalibrations(null, perfect).reasons).toEqual(['invalid-or-uncalibrated-input'])
    expect(compareVerifierCalibrations(perfect, undefined).reasons).toEqual(['invalid-or-uncalibrated-input'])
    expect(compareVerifierCalibrations(lowTnr, perfect).reasons).toContain('baseline-unqualified')
    expect(compareVerifierCalibrations(perfect, lowTnr).reasons).toContain('candidate-unqualified')

    const dropped = compareVerifierCalibrations(perfect, lowTnr)
    expect(dropped.reasons.some(reason => reason.startsWith('youden-j-regression'))).toBe(true)
    expect(dropped.reasons.some(reason => reason.startsWith('anti-offsetting-tnr-regression'))).toBe(true)
    expect(dropped.antiOffsettingTriggered).toBe(true)

    const nullBias = compareVerifierCalibrations(
      { ...perfect, leniencyBias: null },
      { ...perfect, leniencyBias: null },
    )
    expect(nullBias.deltaLeniencyBias).toBe(0)
    expect(nullBias.pass).toBe(true)
  })

  it('validate 对空项/重复 id/非法判决/空内容/泄漏逐条报错；loader 缺省字段回落', () => {
    const validation = validateVerifierCalibrationCorpus({
      items: [
        null,
        { id: '', expectedVerdict: 'pass', content: 'x' },
        { id: 'dup', expectedVerdict: 'pass', content: 'x' },
        { id: 'dup', expectedVerdict: 'pass', content: 'x' },
        { id: 'bad-verdict', expectedVerdict: 'maybe', content: 'x' },
        { id: 'empty-content', expectedVerdict: 'fail', defectCategory: 'x', content: '   ' },
        { id: 'leak', expectedVerdict: 'fail', defectCategory: 'x', content: 'contact someone@example.com' },
      ],
    })
    expect(validation.ok).toBe(false)
    expect(validation.errors.some(error => error.includes('Duplicate or empty'))).toBe(true)
    expect(validation.errors.some(error => error.includes('invalid expectedVerdict'))).toBe(true)
    expect(validation.errors.some(error => error.includes('missing or empty deliverable content'))).toBe(true)
    expect(validation.errors.some(error => error.includes('unsanitized leak detected'))).toBe(true)
    expect(validation.stats.total).toBe(7)

    const root = mkdtempSync(join(tmpdir(), 'verifier-corpus-'))
    roots.push(root)
    const dir = join(root, VERIFIER_CALIBRATION_CORPUS_REL)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
      items: [{
        id: 'a', title: 't', methodPack: 'm', expectedVerdict: 'pass',
        defectCategory: '', rationale: 'r', file: 'missing.md',
      }],
    }))
    const loaded = loadVerifierCalibrationCorpus(root)
    expect(loaded.schemaVersion).toBe(1)
    expect(loaded.corpusId).toBe('quality-loop-verifier-calibration')
    expect(loaded.method).toBe('system-architecture@1.0.0 / vv-plan@1.0.0')
    expect(loaded.items[0]?.content).toBe('')

    writeFileSync(join(dir, 'manifest.json'), '{}')
    const empty = loadVerifierCalibrationCorpus(root)
    expect(empty.items).toEqual([])
  })
})

describe('W3 审计分支补全：loadMethodCheckIds 与 validate 泄漏/剧透路径', () => {
  it('loadMethodCheckIds：缺目录 → {}；非目录项跳过；缺 SKILL.md 的包跳过；正常包读表', () => {
    const root = mkdtempSync(join(tmpdir(), 'verifier-methods-'))
    try {
      expect(loadMethodCheckIds(root)).toEqual({})
      const methodsDir = join(root, VERIFIER_METHODS_REL)
      mkdirSync(join(methodsDir, 'pack-a'), { recursive: true })
      mkdirSync(join(methodsDir, 'pack-empty'), { recursive: true })
      writeFileSync(join(methodsDir, 'not-a-dir.txt'), 'x')
      writeFileSync(join(methodsDir, 'pack-a', 'SKILL.md'), '| SA-P01 | x |\n| VV-P02 | y |\n')
      expect(loadMethodCheckIds(root)).toEqual({ 'pack-a': ['SA-P01', 'VV-P02'] })
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('validate：model-visible surface 的 label/category 泄漏与坏稿 H1 剧透都报错', () => {
    const v = validateVerifierCalibrationCorpus({
      items: [
        { id: 'label-leak', title: 'some title', expectedVerdict: 'fail', defectCategory: 'hidden-unresolved-risk', content: '# some title\nbody text', rationale: 'SA-P01', methodPack: 'cal-bad-01@1.0.0' },
        { id: 'cat-leak', title: 'another', expectedVerdict: 'fail', defectCategory: 'hidden-unresolved-risk', content: '# missing requirement\nbody text', rationale: 'SA-P01', methodPack: 'overreach-pack@1.0.0' },
      ],
    }, { methodCheckIds: { 'cal-bad-01': ['SA-P01'], 'overreach-pack': ['SA-P01'] } })
    expect(v.errors.some(e => e.includes('surface leaks label/exam wording'))).toBe(true)
    expect(v.errors.some(e => e.includes('surface leaks defect-category wording'))).toBe(true)
    expect(v.errors.some(e => e.includes('spoils the defect'))).toBe(true)
  })
})
