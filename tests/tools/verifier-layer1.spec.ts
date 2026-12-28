import { describe, expect, it } from 'vitest'
import { VERIFIER_CALIBRATION_BASELINE_FILES, loadVerifierCalibrationCorpus } from '../../tools/lib/eval/verifier-calibration.ts'
import { runVerifierLayer1Precheck } from '../../tools/lib/eval/verifier-layer1.ts'

const corpus = loadVerifierCalibrationCorpus()
const baseline = Object.values(VERIFIER_CALIBRATION_BASELINE_FILES).join('\n')
const precheck = (item: (typeof corpus.items)[number]) =>
  runVerifierLayer1Precheck({ methodPack: item.methodPack, artifact: item.content, baseline })

describe('verifier Layer 1 deterministic precheck (W3)', () => {
  it('good 9 份全部零 finding（不误伤好稿）', () => {
    const good = corpus.items.filter(item => item.expectedVerdict === 'pass')
    expect(good.length).toBeGreaterThanOrEqual(6)
    for (const item of good) expect(precheck(item), item.id).toEqual([])
  })

  it('机制可判的坏稿被各自 check-id 命中', () => {
    const expected: Record<string, string> = {
      'cal-bad-01': 'SA-P04',
      'cal-bad-04': 'VV-P03',
      'cal-bad-06': 'VV-P06',
      'cal-bad-07': 'SA-P05',
      'cal-bad-08': 'SA-P02',
    }
    for (const [id, checkId] of Object.entries(expected)) {
      const item = corpus.items.find(candidate => candidate.id === id)
      expect(item, id).toBeDefined()
      const found = precheck(item!).map(finding => finding.checkId)
      expect(found, id).toContain(checkId)
    }
  })

  it('未知方法包不产 finding（fail-open 交给语义层）', () => {
    expect(runVerifierLayer1Precheck({ methodPack: 'other-pack@1.0.0', artifact: 'anything', baseline })).toEqual([])
  })
})
