/**
 * Unit and invariant coverage for `checks/lib/hotspot-mutants.ts` (Wave 3 Slice 5).
 * Ensures every registered hotspot mutant matches a unique live anchor and exercises
 * every branch of `applyHotspotMutantTransform` (>=80% stmt / >=70% branch coverage floor).
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HOTSPOT_MUTANTS, applyHotspotMutantTransform } from '../../checks/lib/hotspot-mutants.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

describe('checks/lib/hotspot-mutants unit & invariant guard', () => {
  it('registers unique mutants whose fileSuffix anchors appear once and targetSpecs exist', () => {
    expect(HOTSPOT_MUTANTS.length).toBeGreaterThanOrEqual(9)
    const ids = new Set<string>()
    for (const spec of HOTSPOT_MUTANTS) {
      expect(ids.has(spec.id)).toBe(false)
      ids.add(spec.id)
      expect(spec.target).not.toBe(spec.replacement)
      expect(spec.targetSpecs.length).toBeGreaterThan(0)
      const targetFile = join(ROOT, spec.fileSuffix)
      expect(existsSync(targetFile), `Missing mutant target file ${spec.fileSuffix}`).toBe(true)
      const source = readFileSync(targetFile, 'utf8')
      const occurrences = source.split(spec.target).length - 1
      expect(occurrences, `${spec.id} target must match uniquely in ${spec.fileSuffix}`).toBe(1)
      for (const specRel of spec.targetSpecs) {
        expect(existsSync(join(ROOT, specRel)), `Missing targetSpec ${specRel}`).toBe(true)
      }
    }
  })

  it('handles unset, unknown, non-matching suffix, missing anchor, and matching replacement in applyHotspotMutantTransform', () => {
    const sample = HOTSPOT_MUTANTS[0]!
    const applied: string[] = []
    const record = (cleanId: string): void => { applied.push(cleanId) }

    expect(applyHotspotMutantTransform(undefined, sample.target, sample.fileSuffix, record)).toBeNull()
    expect(applyHotspotMutantTransform('', sample.target, sample.fileSuffix, record)).toBeNull()
    expect(applyHotspotMutantTransform('UNKNOWN_MUTANT', sample.target, sample.fileSuffix, record)).toBeNull()
    expect(
      applyHotspotMutantTransform(sample.id, sample.target, '/repo/other/file.ts?v=1', record),
    ).toBeNull()

    expect(() =>
      applyHotspotMutantTransform(
        sample.id,
        'const unrelated = true',
        `/repo/${sample.fileSuffix}?v=42`,
        record,
      ),
    ).toThrow(`[HOTSPOT-MUTANT-TARGET-NOT-FOUND:${sample.id}]`)

    const winId = `C:\\repo\\${sample.fileSuffix.replaceAll('/', '\\')}?t=99`
    const result = applyHotspotMutantTransform(sample.id, `before\n${sample.target}\nafter`, winId, record)
    expect(result).toEqual({
      code: `before\n${sample.replacement}\nafter`,
      map: null,
    })
    expect(applied).toEqual([`C:/repo/${sample.fileSuffix}`])
  })
})
