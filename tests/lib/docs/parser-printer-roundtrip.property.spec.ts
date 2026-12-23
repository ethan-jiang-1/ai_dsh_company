// 负例留证 2026-12-23：若 `yamlScalarOrProblem` 误解引号/转义、`signoffReason`↔`parseSignoffReason` 截断尾括号或吞扩展行、
// 或 `recordText`↔`parseRecord` 丢失字段/换行，对应固定种子 `mulberry32` 性质用例立即转红；还原后全绿。
/**
 * Pure parser/printer roundtrip & differential property-based tests (zero external deps, `mulberry32`).
 * Covers:
 * 1. `yamlScalarOrProblem` / `yamlScalar` vs real `yaml` package `parse()` on adversarial scalars.
 * 2. `signoffReason` ↔ `parseSignoffReason` across zh/en, nested/unbalanced parens, colons, `[metric]`, `[stance]`.
 * 3. `recordText` ↔ `parseRecord` on adversarial cultivation drafts (newlines, colons, CJK, work, contexts).
 */
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import {
  yamlScalar,
  yamlScalarOrProblem,
} from '../../../packages/company-pack/src/lib/docs/yaml-scalar.ts'
import {
  parseSignoffReason,
  signoffReason,
  type SignoffExecutiveStance,
  type SignoffMetricComparison,
} from '../../../packages/company-pack/src/lib/accounting/signoff.ts'
import {
  parseRecord,
  recordText,
} from '../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts'
import {
  parseFrontmatterScalars,
  splitFrontmatter,
} from '../../../packages/company-pack/src/lib/docs/markdown-shape-core.ts'

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]!
}

function randomText(rng: () => number, alphabet: readonly string[], maxLen = 18): string {
  const len = 1 + Math.floor(rng() * maxLen)
  let out = ''
  for (let i = 0; i < len; i += 1) out += pick(rng, alphabet)
  return out
}

const YAML_ATOMS = [
  'a', 'Z', '0', ' ', '\t', '_', '-', ':', '#', '"', "'", '\\',
  '[', ']', '{', '}', '中', '文', 'true', 'false', 'null', 'yes', '0x10', '1e5', '!', '|',
] as const

const SIGNOFF_ATOMS = [
  'A', 'b', '0', ' ', '(', ')', '（', '）', ':', '：', '|', '-', '[', ']',
  '毛', '利', '率', '28%', '\n', '\r\n', 'x', '/', '.',
] as const

const RECORD_ATOMS = [
  'a', 'b', '1', ' ', ':', '：', '-', '#', '中', '文', '(', ')', '\n', '\r\n', "'", '"', '`',
] as const

const normalizeLine = (s: string): string => s.replace(/[\r\n]+/g, ' ').trim()
const normalizeCell = (s: string): string => normalizeLine(s).replace(/\|/g, '/').trim()

describe('parser/printer roundtrip & differential PBT (mulberry32)', () => {
  it('yamlScalarOrProblem / yamlScalar matches yaml.parse() for 240 valid double/single-quoted scalars', () => {
    const rng = mulberry32(202612231)
    for (let i = 0; i < 240; i += 1) {
      const value = randomText(rng, YAML_ATOMS, 14)
      const useSingle = rng() < 0.5
      const raw = useSingle
        ? `'${value.replaceAll("'", "''")}'`
        : JSON.stringify(value)
      const suffix = rng() < 0.35 ? ' # trailing comment' : ''
      const read = yamlScalarOrProblem(`${raw}${suffix}`)
      expect(read.problem, `case ${String(i)} raw=${raw}${suffix}`).toBeNull()
      expect(read.value, `case ${String(i)} value mismatch`).toBe(value)
      expect(yamlScalar(`${raw}${suffix}`)).toBe(value)

      const parsed = parseYaml(`k: ${raw}${suffix}`) as { readonly k?: unknown }
      expect(read.value, `case ${String(i)} vs yaml.parse`).toBe(typeof parsed.k === 'string' ? parsed.k : '')
    }
  })

  it('yamlScalarOrProblem rejects unbalanced quotes, trailing junk, and invalid escapes fail-closed', () => {
    const rng = mulberry32(202612232)
    for (let i = 0; i < 80; i += 1) {
      const core = randomText(rng, ['a', 'b', '0', '_', '-'], 10)
      const unbalanced = rng() < 0.5 ? `"${core}` : `'${core}`
      expect(yamlScalarOrProblem(unbalanced).problem).toBe('unbalanced-quote')
      expect(yamlScalar(unbalanced)).toBe('')

      const trailing = `"${core}"junk`
      expect(yamlScalarOrProblem(trailing).problem).toBe('trailing-after-quote')
      expect(yamlScalar(trailing)).toBe('')

      expect(yamlScalarOrProblem(`"${core}\\q"`).problem).toBe('invalid-escape')
      expect(yamlScalarOrProblem(`"${core}\\xZZ"`).problem).toBe('invalid-escape')
    }
  })

  it('signoffReason ↔ parseSignoffReason roundtrips line/summary/detail/metric/stances across 240 zh/en trials', () => {
    const rng = mulberry32(202612233)
    for (let i = 0; i < 240; i += 1) {
      const isEn = rng() < 0.5
      const rawLine = `L-${randomText(rng, SIGNOFF_ATOMS, 10)}`
      const rawSummary = `S-${randomText(rng, SIGNOFF_ATOMS, 14)}`
      const hasDetail = rng() < 0.7
      const rawDetail = hasDetail ? `D-${randomText(rng, SIGNOFF_ATOMS, 14)}` : undefined
      const hasMetric = rng() < 0.6
      const metric: SignoffMetricComparison | undefined = hasMetric
        ? {
          label: `m-${randomText(rng, SIGNOFF_ATOMS, 6)}`,
          actual: `a-${randomText(rng, SIGNOFF_ATOMS, 5)}`,
          threshold: `t-${randomText(rng, SIGNOFF_ATOMS, 5)}`,
        }
        : undefined
      const stanceCount = Math.floor(rng() * 8)
      const stances: SignoffExecutiveStance[] = Array.from({ length: stanceCount }, (_, idx) => ({
        role: `r${String(idx)}`,
        verdict: pick(rng, ['approve', 'reject', 'conditional'] as const),
        summary: `st-${randomText(rng, SIGNOFF_ATOMS, 8)}`,
      }))

      const expectedLine = normalizeLine(rawLine)
      const expectedSummary = normalizeLine(rawSummary)
      const expectedDetail = rawDetail === undefined ? '' : normalizeLine(rawDetail)
      // Skip degenerate cases where embedded `[metric] ` etc. have no effect on single-line header
      const encoded = signoffReason(
        {
          line: rawLine,
          summary: rawSummary,
          ...(rawDetail === undefined ? {} : { detail: rawDetail }),
          ...(metric === undefined ? {} : { metric }),
          ...(stances.length === 0 ? {} : { stances }),
        },
        isEn ? (_zh, en) => en : zh => zh,
      )
      const decoded = parseSignoffReason(encoded)
      expect(decoded.line, `trial ${String(i)} en=${String(isEn)} enc=${JSON.stringify(encoded)}`).toBe(expectedLine)
      expect(decoded.summary, `trial ${String(i)} en=${String(isEn)} enc=${JSON.stringify(encoded)}`).toBe(expectedSummary)
      expect(decoded.detail, `trial ${String(i)} en=${String(isEn)} enc=${JSON.stringify(encoded)}`).toBe(expectedDetail)
      if (metric !== undefined) {
        const expLabel = normalizeCell(metric.label)
        const expActual = normalizeCell(metric.actual)
        const expThreshold = normalizeCell(metric.threshold)
        if (expLabel !== '' && expActual !== '' && expThreshold !== '') {
          expect(decoded.metric).toEqual({ label: expLabel, actual: expActual, threshold: expThreshold })
        }
      }
      if (stances.length > 0) {
        const expStances = stances
          .slice(0, 6)
          .map(st => ({ role: st.role, verdict: st.verdict, summary: normalizeCell(st.summary) }))
          .filter(st => st.summary !== '')
        expect(decoded.stances ?? []).toEqual(expStances)
      }
    }
  })

  it('recordText ↔ parseRecord roundtrips 200 adversarial cultivation drafts cleanly', () => {
    const rng = mulberry32(202612234)
    const roles = ['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales'] as const
    for (let i = 0; i < 200; i += 1) {
      const kind = rng() < 0.5 ? 'correction' : 'suggestion'
      const targetRole = pick(rng, roles)
      const proposerRole = pick(rng, roles)
      const proposerKind = rng() < 0.5 ? 'human' : 'agent'
      const source = `src-${randomText(rng, RECORD_ATOMS, 12)}`
      const expectation = `exp-${randomText(rng, RECORD_ATOMS, 16)}`
      const hasWork = rng() < 0.65
      const work = hasWork ? `wrk-${randomText(rng, RECORD_ATOMS, 14)}` : undefined
      // Avoid embedding frontmatter closing fence `---` as sole line inside body? Actually parseRecord slices after closing `---`!
      const bodyLines = Array.from({ length: 1 + Math.floor(rng() * 4) }, () => randomText(rng, RECORD_ATOMS, 20))
      const body = `body-${bodyLines.join('\n')}`

      const text = recordText({
        kind,
        targetRole,
        proposerRole,
        proposerKind,
        source,
        ...(work === undefined ? {} : { work }),
        expectation,
        body,
      })
      const parsed = parseRecord(`20261223-120000-${String(i).padStart(4, '0')}`, text)
      expect(parsed, `trial ${String(i)} text=${JSON.stringify(text)}`).not.toBeNull()
      if (parsed === null) continue
      expect(parsed.kind).toBe(kind)
      expect(parsed.targetRole).toBe(targetRole)
      expect(parsed.proposerRole).toBe(proposerRole)
      expect(parsed.proposerKind).toBe(proposerKind)
      expect(parsed.source).toBe(normalizeLine(source))
      expect(parsed.expectation).toBe(normalizeLine(expectation))
      expect(parsed.work).toBe(work === undefined ? undefined : normalizeLine(work))
      expect(parsed.body).toBe(body.trim())
      expect(parsed.status).toBe('open')
    }
  })

  it('splitFrontmatter preserves CRLF after closing fence and parseFrontmatterScalars handles strict/map safety', () => {
    const crlf = splitFrontmatter('---\r\nfoo: bar\r\n---\r\nbody')
    expect(crlf).toEqual({
      present: true,
      unclosed: false,
      block: 'foo: bar',
      afterClosingFence: '\r\n',
      body: 'body',
    })
    const scalars = parseFrontmatterScalars('---\r\ncompany: "Acme Corp" # note\r\n__proto__: nope\r\nconstructor: safe\r\n---\r\nbody', { strictScalar: true })
    expect(scalars.present).toBe(true)
    expect(scalars.invalid).toBe(false)
    expect(scalars.fields.get('company')).toBe('Acme Corp')
    expect(scalars.fields.get('__proto__')).toBeUndefined()
    expect(scalars.fields.get('constructor')).toBe('safe')
    expect(scalars.fields.get('toString')).toBeUndefined()
    const broken = parseFrontmatterScalars('---\ncompany: "unterminated\n---\nbody', { strictScalar: true })
    expect(broken.invalid).toBe(true)

    // 负例留证 2026-12-23：L1 盲审 Blocker 4 —— 缩进嵌套键与 block scalar 正文不得覆盖顶层标量。
    const nestedCompany = parseFrontmatterScalars('---\ncompany: "Real Corp"\nmetadata:\n  company: "Spoofed"\n---\nbody\n')
    expect(nestedCompany.fields.get('company')).toBe('Real Corp')
    const nestedPrd = parseFrontmatterScalars('---\nlayer: PRD\ndefinition: headings\nmeta:\n  layer: MRD\n  definition: json-ledger\n---\n')
    expect(nestedPrd.fields.get('layer')).toBe('PRD')
    expect(nestedPrd.fields.get('definition')).toBe('headings')
    const blockScalar = parseFrontmatterScalars('---\ncompany: Real Corp\nnotes: |\n  company: Fake From Notes\n---\nbody\n')
    expect(blockScalar.fields.get('company')).toBe('Real Corp')
    expect(blockScalar.fields.get('notes')).toBeUndefined()
    const indentChomp = parseFrontmatterScalars('---\nproductType: |2-\n  ignored\nsummary: >2+\n  also ignored\ncompany: Acme\n---\n')
    expect(indentChomp.fields.get('productType')).toBeUndefined()
    expect(indentChomp.fields.get('summary')).toBeUndefined()
    expect(indentChomp.fields.get('company')).toBe('Acme')
  })
})
