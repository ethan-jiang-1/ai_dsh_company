// 负例留证 2026-12-23：若 `cultivation-actions` 放行 `::`/控制字符/孤立代理项、漏转义前导 `--work=`/`--`，
// 或回执解析 `parseEnactedSlug` 漂移，对应固定种子 `mulberry32` 性质用例立即转红；还原后全绿。
/**
 * Deterministic `mulberry32` property tests for `cultivation-actions` command builders & token guards.
 * Placed under `tests/client/contract/` to respect layer boundaries (`src/client/contract/`).
 */
import { describe, expect, it } from 'vitest'
import {
  adoptLine,
  correctLine,
  dutyCorrectLine,
  enactLine,
  parseEnactedSlug,
  rejectLine,
  revokeLine,
  shareLine,
  suggestLine,
  verifyLine,
} from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { parseCultivationCommandFlags, splitBody } from '../../../packages/company-pack/src/host/cultivation/cultivation-command-parse.ts'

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

const ROLES = ['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales'] as const
const SAFE_CHARS = ['a', 'b', '0', '-', 'x', '9'] as const
const EXPECTATION_PARTS = ['keep', 'verify', '预算', '毛利', ' ', '--work=foo', '--context=bar', '--slug=baz', '-- ', '(', ')'] as const

describe('cultivation-actions command-line printer/parser PBT (mulberry32)', () => {
  it('200 trials: enactLine/correctLine/suggestLine escape leading flags and reject :: or unsafe tokens', () => {
    const rng = mulberry32(202612235)
    for (let i = 0; i < 200; i += 1) {
      const target = pick(rng, ROLES)
      const lead = pick(rng, ['--work=x', '--context=y', '--slug=z', '--', 'normal'] as const)
      const tail = `${pick(rng, EXPECTATION_PARTS)} ${pick(rng, EXPECTATION_PARTS)}`.trim()
      const expectation = `${lead} ${tail}`.trim()
      const work = rng() < 0.5 ? `job-${String(i)}-\ud800-中` : undefined
      const body = `detail-${String(i)}\nline-2`
      const draft = enactLine(target, expectation, body, undefined, work, rng() < 0.5 ? 'zh' : 'en')
      expect(draft.ok, `trial ${String(i)} exp=${JSON.stringify(expectation)}`).toBe(true)
      if (!draft.ok) continue

      const sep = draft.line.indexOf(' :: ')
      expect(sep).toBeGreaterThan(0)
      const head = draft.line.slice('/cultivation enact '.length, sep)
      const parsedBody = draft.line.slice(sep + 4)
      expect(parsedBody).toBe(body)
      const tokens = head.split(/\s+/).filter(Boolean)
      expect(tokens[0]).toBe(target)
      let cursor = 1
      let decodedWork: string | undefined
      while (tokens[cursor]?.startsWith('--work=') === true) {
        decodedWork = decodeURIComponent((tokens[cursor] ?? '').slice('--work='.length))
        cursor += 1
      }
      if (work !== undefined) {
        expect(decodedWork).toBe(`job-${String(i)}--中`)
      }
      if (tokens[cursor] === '--') cursor += 1
      expect(tokens.slice(cursor).join(' ')).toBe(expectation.replace(/\s+/g, ' ').trim())

      expect(enactLine(target, 'bad :: sep', 'ok').ok).toBe(false)
      expect(correctLine('bad :: sep', 'ok').ok).toBe(false)
      expect(suggestLine(target, 'ok', 'body', target).ok).toBe(false)
      expect(rejectLine('id with space', 'reason').ok).toBe(false)
      expect(rejectLine('id::bad', 'reason').ok).toBe(false)
    }
  })

  it('120 trials: safe-token builders emit single-line commands and parseEnactedSlug roundtrips revokeLine', () => {
    const rng = mulberry32(202612236)
    for (let i = 0; i < 120; i += 1) {
      const len = 4 + Math.floor(rng() * 14)
      let slug = 'r'
      for (let k = 0; k < len; k += 1) slug += pick(rng, SAFE_CHARS)
      const role = rng() < 0.5 ? pick(rng, ROLES) : undefined
      const revoked = revokeLine(slug, role)
      expect(revoked.ok).toBe(true)
      const revokedLine = revoked.ok ? revoked.line : ''
      expect(revokedLine).not.toMatch(/[\r\n]/)
      expect(parseEnactedSlug(`ok: ${revokedLine}`)).toBe(slug)
      const id = `20261223-120000-${String(i).padStart(4, '0')}`
      expect(adoptLine(id)).toEqual({ ok: true, line: `/cultivation adopt ${id}` })
      const shared = shareLine(id, rng() < 0.5)
      expect(shared.ok).toBe(true)
      if (shared.ok) expect(shared.line).toMatch(/^\/cultivation share \S+ (on|off)$/)
      const verified = verifyLine(id, rng() < 0.5 ? 'pass' : 'fail', `ev-${String(i)}`, role)
      expect(verified.ok).toBe(true)
      if (verified.ok) expect(verified.line).toContain(id)
      expect(dutyCorrectLine(`duty-${String(i)}`, `fix\nline ${String(i)}`)).toEqual({
        ok: true,
        line: `/cultivation duty-correct duty-${String(i)} :: fix line ${String(i)}`,
      })
    }
    expect(adoptLine('--evil').ok).toBe(false)
    expect(revokeLine('bad::slug').ok).toBe(false)
    expect(verifyLine('id\nnewline', 'pass').ok).toBe(false)
  })

  it('120 trials: host parseCultivationCommandFlags/splitBody roundtrips enactLine, suggestLine, and correctLine', () => {
    const rng = mulberry32(202612237)
    for (let i = 0; i < 120; i += 1) {
      const target = pick(rng, ROLES)
      const viewer = pick(rng, ROLES.filter(r => r !== target))
      const work = `work-${String(i)}-item`
      const expectation = `${pick(rng, ['--work=trap', '--slug=trap', 'keep'] as const)} ${pick(rng, EXPECTATION_PARTS)}`.trim()
      const body = `step-${String(i)}\nverify`
      const enact = enactLine(target, expectation, body, undefined, work, 'en')
      expect(enact.ok).toBe(true)
      if (enact.ok) {
        const split = splitBody(enact.line.slice('/cultivation enact '.length))
        const tokens = split.head.split(/\s+/).filter(Boolean)
        const parsed = parseCultivationCommandFlags(tokens, 1, true)
        expect(decodeURIComponent(parsed.workToken ?? '')).toBe(work)
        expect(tokens.slice(parsed.nextIndex).join(' ')).toBe(expectation.replace(/\s+/g, ' ').trim())
        expect(split.body).toBe(body)
      }
      const suggest = suggestLine(target, expectation, body, viewer, undefined, work, 'en')
      expect(suggest.ok).toBe(true)
      if (suggest.ok) {
        const split = splitBody(suggest.line.slice('/cultivation suggest '.length))
        const tokens = split.head.split(/\s+/).filter(Boolean)
        const parsed = parseCultivationCommandFlags(tokens, 1, false)
        expect(decodeURIComponent(parsed.workToken ?? '')).toBe(work)
        expect(tokens.slice(parsed.nextIndex).join(' ')).toBe(expectation.replace(/\s+/g, ' ').trim())
        expect(split.body).toBe(body)
      }
      const correct = correctLine(expectation, body, undefined, work, 'en')
      expect(correct.ok).toBe(true)
      if (correct.ok) {
        const split = splitBody(correct.line.slice('/cultivation correct '.length))
        const tokens = split.head.split(/\s+/).filter(Boolean)
        const parsed = parseCultivationCommandFlags(tokens, 0, false)
        expect(decodeURIComponent(parsed.workToken ?? '')).toBe(work)
        expect(tokens.slice(parsed.nextIndex).join(' ')).toBe(expectation.replace(/\s+/g, ' ').trim())
        expect(split.body).toBe(body)
      }
    }
  })
})
