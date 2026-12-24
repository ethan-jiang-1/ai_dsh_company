import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  VERIFIER_CALIBRATION_CORPUS_REL,
  agrestiCoullInterval,
  compareVerifierCalibrations,
  evaluateVerifierCalibration,
  loadVerifierCalibrationCorpus,
  parseVerifierVerdictText,
  validateVerifierCalibrationCorpus,
} from '../../tools/lib/eval/verifier-calibration.ts'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

const items = [
  { id: 'bad', expectedVerdict: 'fail' },
  { id: 'good', expectedVerdict: 'pass' },
]

// 覆盖率补测 2026-12-22：判决文本 unverified / 预测输入形态 / 低 TNR 与 compare 的 fail-closed 分支。
describe('verifier calibration 补测：fail-closed 边界', () => {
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
