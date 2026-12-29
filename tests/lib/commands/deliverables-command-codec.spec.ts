import { describe, expect, it } from 'vitest'
import {
  decodeDeliverablesAudit,
  decodeDeliverablesRequestSignoff,
  encodeDeliverablesArgs,
  encodeDeliverablesCommand,
} from '../../../packages/company-pack/src/lib/commands/deliverables-command-codec.ts'
import { ROLE_IDS } from '../../../packages/company-pack/src/lib/shared/role-copy.ts'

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

const SLUG_ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789'

function randToken(rng: () => number, len: number): string {
  let out = ''
  for (let i = 0; i < len; i += 1) out += SLUG_ALPHA[Math.floor(rng() * SLUG_ALPHA.length)] ?? ''
  return out
}

describe('deliverables-command-codec', () => {
  it('round-trips 150 random audit commands (including consecutive internal spaces)', () => {
    const rng = mulberry32(202612292)
    for (let i = 0; i < 150; i += 1) {
      const gap = rng() < 0.5 ? '  ' : '/'
      const path = `.dsh-company/deliverables/${randToken(rng, 6)}${gap}${randToken(rng, 4)}/final.md`
      const value = rng() < 0.5
      const encoded = encodeDeliverablesArgs({ kind: 'audit', path, value })
      expect(encoded.ok).toBe(true)
      if (!encoded.ok) continue
      expect(decodeDeliverablesAudit(encoded.line)).toEqual({ ok: true, path, value })
    }
  })

  it('round-trips 150 random request-signoff commands across all roles with and without slug', () => {
    const rng = mulberry32(202612293)
    for (let i = 0; i < 150; i += 1) {
      const role = ROLE_IDS[Math.floor(rng() * ROLE_IDS.length)]!
      const line = `margin-${randToken(rng, 4)} check ${randToken(rng, 5)}`
      const summary = `approval summary ${randToken(rng, 6)} :: tail`.replaceAll('::', 'with')
      const deliverableSlug = rng() < 0.7 ? `${randToken(rng, 4)}-${randToken(rng, 4)}` : undefined
      const encoded = encodeDeliverablesArgs({
        kind: 'request-signoff',
        role,
        line,
        summary,
        ...(deliverableSlug === undefined ? {} : { deliverableSlug }),
      })
      expect(encoded.ok).toBe(true)
      if (!encoded.ok) continue
      const full = encodeDeliverablesCommand({
        kind: 'request-signoff',
        role,
        line,
        summary,
        ...(deliverableSlug === undefined ? {} : { deliverableSlug }),
      })
      expect(full).toEqual({ ok: true, line: `/deliverables ${encoded.line}` })
      const decoded = decodeDeliverablesRequestSignoff(encoded.line)
      expect(decoded).toEqual({
        ok: true,
        role,
        line,
        summary,
        ...(deliverableSlug === undefined ? {} : { deliverableSlug }),
      })
    }
  })

  it('rejects control chars, delimiter injection, invalid slugs, and invalid verdicts', () => {
    expect(encodeDeliverablesCommand({
      kind: 'request-signoff', role: 'cfo', line: 'a :: b', summary: 'ok',
    })).toEqual({ ok: false, code: 'invalid-line' })
    expect(encodeDeliverablesCommand({
      kind: 'request-signoff', role: 'cfo', line: 'a --slug=bad', summary: 'ok',
    })).toEqual({ ok: false, code: 'invalid-line' })
    expect(encodeDeliverablesCommand({
      kind: 'request-signoff', role: 'cfo', line: 'margin', summary: 'ok\nline2',
    })).toEqual({ ok: false, code: 'control-chars' })
    expect(encodeDeliverablesCommand({
      kind: 'request-signoff', role: 'cfo', line: 'margin', summary: 'ok', deliverableSlug: 'BAD/SLUG',
    })).toEqual({ ok: false, code: 'invalid-slug' })
    expect(encodeDeliverablesArgs({ kind: 'audit', path: 'a\u0000b', value: true })).toEqual({ ok: false, code: 'control-chars' })
    expect(decodeDeliverablesAudit('audit foo/final.md yes')).toEqual({ ok: false, code: 'invalid-verdict', token: 'yes' })
    expect(decodeDeliverablesAudit('audit foo/final.md true\n')).toEqual({ ok: false, code: 'control-chars' })
    expect(decodeDeliverablesRequestSignoff('request-signoff cfo line --slug=BAD/SLUG :: sum')).toEqual({
      ok: false,
      code: 'invalid-slug',
      candidate: 'BAD/SLUG',
    })
    expect(decodeDeliverablesRequestSignoff('request-signoff cfo line :: sum\r')).toEqual({ ok: false, code: 'control-chars' })
    expect(encodeDeliverablesArgs({ kind: 'audit', path: '   ', value: true })).toEqual({ ok: false, code: 'empty-field' })
    expect(encodeDeliverablesArgs({ kind: 'request-signoff', role: 'cfo', line: '  ', summary: 'ok' })).toEqual({ ok: false, code: 'empty-field' })
    expect(encodeDeliverablesArgs({ kind: 'request-signoff', role: 'cfo', line: 'margin', summary: '  ' })).toEqual({ ok: false, code: 'empty-field' })
    expect(decodeDeliverablesAudit('other foo true')).toEqual({ ok: false, code: 'usage' })
    expect(decodeDeliverablesAudit('audit onlypath')).toEqual({ ok: false, code: 'usage' })
    expect(decodeDeliverablesRequestSignoff('other cfo line :: sum')).toEqual({ ok: false, code: 'usage' })
    expect(decodeDeliverablesRequestSignoff('request-signoff ghost line :: sum')).toEqual({ ok: false, code: 'usage' })
    expect(decodeDeliverablesRequestSignoff('request-signoff cfo no-separator')).toEqual({ ok: false, code: 'usage' })
    expect(decodeDeliverablesRequestSignoff('request-signoff cfo :: empty-line')).toEqual({ ok: false, code: 'usage' })
    expect(decodeDeliverablesRequestSignoff('request-signoff cfo --slug=ok-slug :: sum')).toEqual({ ok: false, code: 'invalid-slug', candidate: 'ok-slug' })
    expect(decodeDeliverablesRequestSignoff('request-signoff cfo x --slug=ok-slug :: sum').ok).toBe(true)
  })
})
