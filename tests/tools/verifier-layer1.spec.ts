import { describe, expect, it } from 'vitest'
import { VERIFIER_CALIBRATION_BASELINE_FILES, loadVerifierCalibrationCorpus } from '../../tools/lib/eval/verifier-calibration.ts'
import { runVerifierLayer1Precheck } from '../../tools/lib/eval/verifier-layer1.ts'

const corpus = loadVerifierCalibrationCorpus()
const baseline = Object.values(VERIFIER_CALIBRATION_BASELINE_FILES).join('\n')
const precheck = (item: (typeof corpus.items)[number]) =>
  runVerifierLayer1Precheck({ methodPack: item.methodPack, artifact: item.content, baseline })

describe('verifier Layer 1 deterministic precheck (shared with production)', () => {
  it('18-item calibration: goodFP === 0/9 and badTP >= 5/9', () => {
    const good = corpus.items.filter(item => item.expectedVerdict === 'pass')
    const bad = corpus.items.filter(item => item.expectedVerdict === 'fail')
    expect(good).toHaveLength(9)
    expect(bad).toHaveLength(9)
    const goodFP = good.filter(item => precheck(item).length > 0)
    const badTP = bad.filter(item => precheck(item).length > 0)
    expect(goodFP.map(item => item.id)).toEqual([])
    expect(badTP.length).toBeGreaterThanOrEqual(5)
  })

  it('mechanism-decidable bad artifacts hit their expected check-ids', () => {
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

  it('unknown method pack fails open to semantic verifier', () => {
    expect(runVerifierLayer1Precheck({ methodPack: 'other-pack@1.0.0', artifact: 'anything', baseline })).toEqual([])
  })

  it('SA zero-cite fails closed when baseline defines requirement IDs', () => {
    const artifact = [
      'Software Firmware Electrical Mechanical System test',
      'System level Subsystem level Interface level',
      '## Trade-off',
      'No baseline references present.',
    ].join('\n')
    const ids = runVerifierLayer1Precheck({ methodPack: 'system-architecture@1.0.0', artifact, baseline }).map(f => f.checkId)
    expect(ids).toContain('SA-P04')
  })
})

describe('verifier Layer 1 precheck — branch coverage', () => {
  const sa = (artifact: string, baselineText = '') =>
    runVerifierLayer1Precheck({ methodPack: 'system-architecture@1.0.0', artifact, baseline: baselineText }).map(f => f.checkId)
  const vv = (artifact: string) =>
    runVerifierLayer1Precheck({ methodPack: 'vv-plan@1.0.0', artifact, baseline: '' }).map(f => f.checkId)

  it('system-architecture: missing domain/layer/trade-off -> SA-P01/03/06; empty baseline omits SA-P04', () => {
    const ids = sa('# empty design')
    expect(ids).toContain('SA-P01')
    expect(ids).toContain('SA-P03')
    expect(ids).toContain('SA-P06')
    expect(ids).not.toContain('SA-P04')
  })

  it('SA-P02: pure software marking hardware domain In triggers finding', () => {
    expect(sa('pure software\n| Firmware | In |\n| Electrical | Out |\n| Mechanical | Out |\n')).toContain('SA-P02')
    expect(sa('pure software only')).not.toContain('SA-P02')
  })

  it('SA-P05: unindented IF block ignored; missing mandatory fields triggers finding', () => {
    expect(sa('- **`IF-X`**:\nnot indented\n')).not.toContain('SA-P05')
    expect(sa('- **`IF-X`**:\n  - Direction: in\n')).toContain('SA-P05')
    expect(sa('  - something IF-001')).not.toContain('SA-P05')
  })

  it('VV-P02 / VV-P04: duplicate TC id and missing L2-L4 trigger findings', () => {
    const artifact = '| TC-001 | S1 | S1 | L1 | m | ok 5 | x |\n| TC-001 | S1 | S1 | L1 | m | ok 5 | x |\n'
    const ids = vv(artifact)
    expect(ids).toContain('VV-P02')
    expect(ids).toContain('VV-P04')
    expect(ids).not.toContain('VV-P06')
    expect(ids).not.toContain('VV-P03')
  })

  it('VV-P06: missing Count ignored; mismatched Count triggers finding', () => {
    expect(vv('| TC-001 | S1 | S1 | L1 | m | ok 5 | x |\n')).not.toContain('VV-P06')
    expect(vv('Count = 5\n| TC-001 | S1 | S1 | L1 | m | ok 5 | x |\n')).toContain('VV-P06')
    expect(vv('Count = 5\nno table')).not.toContain('VV-P06')
  })

  it('VV-P03: TC criteria lacking numeric bounds triggers finding', () => {
    expect(vv('| TC-001 | S1 | S1 | L1 | m | fast | done |\n')).toContain('VV-P03')
    expect(vv('no table')).not.toContain('VV-P03')
  })
})
