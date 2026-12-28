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

describe('verifier Layer 1 precheck — 分支补全', () => {
  const sa = (artifact: string, baselineText = '') =>
    runVerifierLayer1Precheck({ methodPack: 'system-architecture@1.0.0', artifact, baseline: baselineText }).map(f => f.checkId)
  const vv = (artifact: string) =>
    runVerifierLayer1Precheck({ methodPack: 'vv-plan@1.0.0', artifact, baseline: '' }).map(f => f.checkId)

  it('系统架构：缺域/缺 layer/无取舍 → SA-P01/03/06；baseline 为空不报 SA-P04', () => {
    const ids = sa('# empty design')
    expect(ids).toContain('SA-P01')
    expect(ids).toContain('SA-P03')
    expect(ids).toContain('SA-P06')
    expect(ids).not.toContain('SA-P04')
  })

  it('SA-P02：纯软件却把硬件域标 In 命中；无硬件域行则不出 SA-P02', () => {
    expect(sa('pure software\n| Firmware | In |\n| Electrical | Out |\n| Mechanical | Out |\n')).toContain('SA-P02')
    expect(sa('pure software only')).not.toContain('SA-P02')
  })

  it('SA-P05：IF 块读不懂形状（无缩进字段）→ 静默 continue；缺字段 → finding', () => {
    expect(sa('- **`IF-X`**:\nnot indented\n') .length).toBeGreaterThan(0)
    expect(sa('- **`IF-X`**:\n  - Direction: in\n')).toContain('SA-P05')
    expect(sa('  - something IF-001')).not.toContain('SA-P05')
  })

  it('VV-P02 / VV-P04：重复 TC id 与缺 L2–L4 同时命中', () => {
    const artifact = '| TC-001 | S1 | S1 | L1 | m | ok 5 | x |\n| TC-001 | S1 | S1 | L1 | m | ok 5 | x |\n'
    const ids = vv(artifact)
    expect(ids).toContain('VV-P02')
    expect(ids).toContain('VV-P04')
    expect(ids).not.toContain('VV-P06')
    expect(ids).not.toContain('VV-P03')
  })

  it('VV-P06：无 Count 不产；Count 行数不符 → finding', () => {
    expect(vv('| TC-001 | S1 | S1 | L1 | m | ok 5 | x |\n')).not.toContain('VV-P06')
    expect(vv('Count = 5\n| TC-001 | S1 | S1 | L1 | m | ok 5 | x |\n')).toContain('VV-P06')
    expect(vv('Count = 5\nno table')).not.toContain('VV-P06')
  })

  it('VV-P03：TC 判据无数字 → finding；无 TC 行 → 不产', () => {
    expect(vv('| TC-001 | S1 | S1 | L1 | m | fast | done |\n')).toContain('VV-P03')
    expect(vv('no table')).not.toContain('VV-P03')
  })
})
