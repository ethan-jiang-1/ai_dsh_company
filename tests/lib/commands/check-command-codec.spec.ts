import { describe, expect, it } from 'vitest'
import {
  decodeCheckCommand,
  encodeCheckCommand,
} from '../../../packages/company-pack/src/lib/commands/check-command-codec.ts'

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

const SLUG_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789-_.'

describe('check-command-codec', () => {
  it('round-trips 150 random valid slugs through encode <-> decode', () => {
    const rng = mulberry32(202612291)
    for (let i = 0; i < 150; i += 1) {
      const len = 1 + Math.floor(rng() * 32)
      let slug = ''
      for (let j = 0; j < len; j += 1) {
        slug += SLUG_CHARS[Math.floor(rng() * SLUG_CHARS.length)] ?? ''
      }
      const encoded = encodeCheckCommand({ kind: 'check', slug })
      expect(encoded.ok).toBe(true)
      if (!encoded.ok) continue
      expect(decodeCheckCommand(encoded.line)).toEqual({ ok: true, slug })
    }
  })

  it('rejects control characters, whitespace slugs, empty slugs, and wrong arity', () => {
    expect(encodeCheckCommand({ kind: 'check', slug: 'alpha\nbeta' })).toEqual({ ok: false, code: 'control-chars' })
    expect(encodeCheckCommand({ kind: 'check', slug: 'alpha\rbeta' })).toEqual({ ok: false, code: 'control-chars' })
    expect(encodeCheckCommand({ kind: 'check', slug: 'alpha\u0000beta' })).toEqual({ ok: false, code: 'control-chars' })
    expect(encodeCheckCommand({ kind: 'check', slug: 'alpha beta' })).toEqual({ ok: false, code: 'invalid-slug' })
    expect(encodeCheckCommand({ kind: 'check', slug: '   ' })).toEqual({ ok: false, code: 'invalid-slug' })
    expect(decodeCheckCommand('check alpha\n')).toEqual({ ok: false, code: 'control-chars' })
    expect(decodeCheckCommand('check alpha beta')).toEqual({ ok: false, code: 'usage' })
    expect(decodeCheckCommand('audit alpha')).toEqual({ ok: false, code: 'usage' })
    expect(decodeCheckCommand('check')).toEqual({ ok: false, code: 'usage' })
  })
})
