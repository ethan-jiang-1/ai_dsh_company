/**
 * Symmetric round-trip and deterministic `mulberry32` property tests for all 12 `/cultivation`
 * subcommands in `lib/commands/cultivation-command-codec.ts` (zero `fast-check` dependency).
 */
import { describe, expect, it } from 'vitest'
import {
  CULTIVATION_SUBCOMMANDS,
  decodeCultivationCommand,
  encodeCultivationCommand,
  parseEnactedSlug,
  type CultivationCommand,
} from '../../../packages/company-pack/src/lib/commands/cultivation-command-codec.ts'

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
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/
const OPTS = { roles: new Set(ROLES), workLimit: 2_000, evidenceLimit: 1_000, slugRe: SLUG_RE } as const
const EXPECTATION_PARTS = ['verify', 'budget', '--work=trap', '--context=trap', '--slug=trap', '--', 'margin'] as const

describe('cultivation-command-codec (all 12 subcommands)', () => {
  it('covers all 12 subcommands symmetrically under deterministic mulberry32 fuzzing', () => {
    const rng = mulberry32(202612299)
    const seenSubs = new Set<string>()
    for (let i = 0; i < 240; i += 1) {
      const sub = CULTIVATION_SUBCOMMANDS[i % CULTIVATION_SUBCOMMANDS.length]!
      seenSubs.add(sub)
      const role = pick(rng, ROLES)
      const id = `20261229-${String(i).padStart(6, '0')}`
      const slug = `rule-${String(i)}`
      const expectation = `${pick(rng, EXPECTATION_PARTS)} ${pick(rng, EXPECTATION_PARTS)}`.trim()
      const body = `detail-${String(i)}\nline-2`
      const contextToken = rng() < 0.4 ? `ctx-${String(i)}` : undefined
      const work = rng() < 0.4 ? `work-${String(i)}-fact` : undefined

      let command: CultivationCommand
      switch (sub) {
        case 'correct':
          command = {
            sub,
            expectation,
            body,
            ...(contextToken === undefined ? {} : { contextToken }),
            ...(work === undefined ? {} : { work }),
          }
          break
        case 'suggest':
          command = {
            sub,
            targetRole: role,
            expectation,
            body,
            ...(contextToken === undefined ? {} : { contextToken }),
            ...(work === undefined ? {} : { work }),
          }
          break
        case 'enact':
          command = {
            sub,
            targetRole: role,
            expectation,
            ...(rng() < 0.7 ? { body } : {}),
            ...(contextToken === undefined ? {} : { contextToken }),
            ...(work === undefined ? {} : { work }),
            ...(rng() < 0.5 ? { slug } : {}),
          }
          break
        case 'adopt':
          command = rng() < 0.5 ? { sub, id } : { sub, id, slug }
          break
        case 'reject':
          command = { sub, id, reason: `reason-${String(i)}` }
          break
        case 'verify':
          command = {
            sub,
            id,
            outcome: rng() < 0.5 ? 'pass' : 'fail',
            ...(rng() < 0.7 ? { evidence: `ev-${String(i)}` } : {}),
            ...(rng() < 0.5 ? { role } : {}),
          }
          break
        case 'revoke':
          command = {
            sub,
            slug,
            ...(rng() < 0.5 ? { role } : {}),
            ...(rng() < 0.4 ? { orphan: true } : {}),
          }
          break
        case 'share':
          command = { sub, id, publicTitle: rng() < 0.5 }
          break
        case 'duty-correct':
          command = { sub, dutySessionId: `duty-${String(i)}`, correction: `fix ${String(i)}` }
          break
        case 'archive':
        case 'purge':
          command = { sub, days: 1 + Math.floor(rng() * 3650) }
          break
        case 'check':
          command = rng() < 0.5 ? { sub } : { sub, role }
          break
      }

      const encoded = encodeCultivationCommand(command, OPTS)
      expect(encoded.ok, `encode failed for ${JSON.stringify(command)}`).toBe(true)
      if (!encoded.ok) continue
      expect(encoded.line.startsWith(`/cultivation ${sub}`)).toBe(true)

      const decoded = decodeCultivationCommand(encoded.line, OPTS)
      expect(decoded.ok, `decode failed for ${encoded.line}`).toBe(true)
      if (!decoded.ok) continue
      expect(decoded.command).toEqual(command)

      if (sub === 'revoke') {
        expect(parseEnactedSlug(`ok: ${encoded.line}`)).toBe(slug)
      }
    }
    expect([...seenSubs].sort()).toEqual([...CULTIVATION_SUBCOMMANDS].sort())
  })

  it('rejects adversarial separators, control chars, invalid roles/slugs/days, and strips lone UTF-16 surrogates', () => {
    expect(encodeCultivationCommand({ sub: 'correct', expectation: 'a :: b', body: 'ok' }, OPTS)).toEqual({
      ok: false,
      code: 'expectation-separator',
    })
    expect(encodeCultivationCommand({ sub: 'adopt', id: '--evil' }, OPTS)).toEqual({
      ok: false,
      code: 'unsafe-token',
    })
    expect(encodeCultivationCommand({ sub: 'reject', id: 'r1', reason: ' \r\n ' }, OPTS)).toEqual({
      ok: false,
      code: 'reason-empty',
    })
    expect(encodeCultivationCommand({ sub: 'revoke', slug: 'BAD_SLUG' }, OPTS)).toEqual({
      ok: false,
      code: 'invalid-slug',
    })
    expect(encodeCultivationCommand({ sub: 'archive', days: 0 }, OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(encodeCultivationCommand({ sub: 'purge', days: 3651 }, OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(encodeCultivationCommand({ sub: 'check', role: 'hacker' }, OPTS)).toEqual({ ok: false, code: 'unknown-role' })

    const loneSurrogate = encodeCultivationCommand({
      sub: 'enact',
      targetRole: 'cfo',
      expectation: '--work=tricky keep',
      work: 'a-\ud800-b',
      body: 'ok',
    }, OPTS)
    expect(loneSurrogate.ok).toBe(true)
    if (loneSurrogate.ok) {
      const decoded = decodeCultivationCommand(loneSurrogate.line, OPTS)
      expect(decoded.ok).toBe(true)
      if (decoded.ok && decoded.command.sub === 'enact') {
        expect(decoded.command.work).toBe('a--b')
        expect(decoded.command.expectation).toBe('--work=tricky keep')
      }
    }

    expect(decodeCultivationCommand('/cultivation unknown foo', OPTS)).toEqual({
      ok: false,
      code: 'unknown-subcommand',
      detail: 'unknown',
    })
    expect(decodeCultivationCommand('/cultivation verify r1 pass', { ...OPTS, requireEvidence: true })).toEqual({
      ok: false,
      code: 'empty-evidence',
    })
  })

  it('covers remaining encode/decode validation branches across all 12 subcommands', () => {
    expect(encodeCultivationCommand({ sub: 'adopt', id: 'r1', slug: 'BAD' }, OPTS)).toEqual({ ok: false, code: 'invalid-slug' })
    expect(encodeCultivationCommand({ sub: 'reject', id: 'bad id', reason: 'ok' }, OPTS)).toEqual({ ok: false, code: 'unsafe-token' })
    expect(encodeCultivationCommand({ sub: 'share', id: '--bad', publicTitle: true }, OPTS)).toEqual({ ok: false, code: 'unsafe-token' })
    expect(encodeCultivationCommand({ sub: 'reject', id: 'r1', reason: 'why', role: 'ghost' }, OPTS))
      .toMatchObject({ ok: false, code: 'unknown-role' })
    expect(encodeCultivationCommand({ sub: 'share', id: 'r1', publicTitle: true, role: 'ghost' }, OPTS))
      .toMatchObject({ ok: false, code: 'unknown-role' })
    expect(encodeCultivationCommand({ sub: 'duty-correct', dutySessionId: 'a b', correction: 'fix' }, OPTS)).toEqual({ ok: false, code: 'unsafe-token' })
    expect(encodeCultivationCommand({ sub: 'verify', id: 'a b', outcome: 'pass' }, OPTS)).toEqual({ ok: false, code: 'unsafe-token' })
    expect(encodeCultivationCommand({ sub: 'verify', id: 'r1', outcome: 'pass', role: 'a b' }, OPTS)).toEqual({ ok: false, code: 'unsafe-token' })
    expect(encodeCultivationCommand({ sub: 'verify', id: 'r1', outcome: 'pass', role: 'ghost' }, OPTS)).toEqual({ ok: false, code: 'unknown-role' })
    expect(encodeCultivationCommand({ sub: 'verify', id: 'r1', outcome: 'pass' }, { ...OPTS, requireEvidence: true })).toEqual({ ok: false, code: 'empty-evidence' })
    expect(encodeCultivationCommand({ sub: 'verify', id: 'r1', outcome: 'pass', evidence: 'x'.repeat(1001) }, OPTS)).toEqual({ ok: false, code: 'evidence-too-long' })
    expect(encodeCultivationCommand({ sub: 'revoke', slug: 'a b' }, OPTS)).toEqual({ ok: false, code: 'unsafe-token' })
    expect(encodeCultivationCommand({ sub: 'revoke', slug: 'ok-1', role: 'a b' }, OPTS)).toEqual({ ok: false, code: 'unsafe-token' })
    expect(encodeCultivationCommand({ sub: 'revoke', slug: 'ok-1', role: 'ghost' }, OPTS)).toEqual({ ok: false, code: 'unknown-role' })
    expect(encodeCultivationCommand({ sub: 'check', role: 'a b' }, OPTS)).toEqual({ ok: false, code: 'unsafe-token' })
    expect(encodeCultivationCommand({ sub: 'enact', targetRole: 'ghost', expectation: 'ok' }, OPTS)).toEqual({ ok: false, code: 'unknown-role' })
    expect(encodeCultivationCommand({ sub: 'enact', targetRole: 'cfo', expectation: '  ' }, OPTS)).toEqual({ ok: false, code: 'expectation-empty' })
    expect(encodeCultivationCommand({ sub: 'enact', targetRole: 'cfo', expectation: 'x'.repeat(501) }, OPTS)).toEqual({ ok: false, code: 'expectation-too-long' })
    expect(encodeCultivationCommand({ sub: 'enact', targetRole: 'cfo', expectation: 'ok', body: 'x'.repeat(16_001) }, OPTS)).toEqual({ ok: false, code: 'body-too-long' })
    expect(encodeCultivationCommand({ sub: 'enact', targetRole: 'cfo', expectation: 'ok', contextToken: 'bad tok' }, OPTS)).toEqual({ ok: false, code: 'context-invalid' })
    expect(encodeCultivationCommand({ sub: 'enact', targetRole: 'cfo', expectation: 'ok', work: '   ' }, OPTS)).toEqual({ ok: false, code: 'work-empty' })
    expect(encodeCultivationCommand({ sub: 'enact', targetRole: 'cfo', expectation: 'ok', work: 'x'.repeat(2001) }, OPTS)).toEqual({ ok: false, code: 'work-too-long' })
    expect(encodeCultivationCommand({ sub: 'enact', targetRole: 'cfo', expectation: 'ok', slug: 'BAD' }, OPTS)).toEqual({ ok: false, code: 'invalid-slug' })
    expect(encodeCultivationCommand({ sub: 'suggest', targetRole: 'ghost', expectation: 'ok', body: 'b' }, OPTS)).toEqual({ ok: false, code: 'unknown-role' })
    expect(encodeCultivationCommand({ sub: 'correct', expectation: '', body: 'b' }, OPTS)).toEqual({ ok: false, code: 'expectation-empty' })
    expect(encodeCultivationCommand({ sub: 'correct', expectation: 'ok', body: 'x'.repeat(16_001) }, OPTS)).toEqual({ ok: false, code: 'body-too-long' })
    expect(encodeCultivationCommand({ sub: 'correct', expectation: 'ok', body: '' }, OPTS)).toEqual({ ok: false, code: 'body-empty' })
    expect(encodeCultivationCommand({ sub: 'correct', expectation: 'ok', body: 'b', work: '  ' }, OPTS)).toEqual({ ok: false, code: 'work-empty' })

    // Array roles option & missing options fallback
    expect(encodeCultivationCommand({ sub: 'check', role: 'cfo' }, { roles: ['cfo'] }).ok).toBe(true)
    expect(encodeCultivationCommand({ sub: 'check', role: 'cfo' }).ok).toBe(true)

    // Decode error branches
    expect(decodeCultivationCommand('/cultivation', OPTS)).toEqual({ ok: false, code: 'unknown-subcommand', detail: '' })
    expect(decodeCultivationCommand('correct --work= rule :: body', OPTS)).toEqual({ ok: false, code: 'work-empty' })
    expect(decodeCultivationCommand('correct --work=%E0%A4%A rule :: body', OPTS)).toEqual({ ok: false, code: 'work-malformed' })
    expect(decodeCultivationCommand('correct --work=%20 rule :: body', OPTS)).toEqual({ ok: false, code: 'work-empty' })
    expect(decodeCultivationCommand(`correct --work=${'x'.repeat(2001)} rule :: body`, OPTS)).toEqual({ ok: false, code: 'work-too-long' })
    expect(decodeCultivationCommand('correct --context= rule :: body', OPTS)).toEqual({ ok: false, code: 'context-invalid' })
    expect(decodeCultivationCommand('correct -- :: body', OPTS)).toEqual({ ok: false, code: 'expectation-empty' })
    expect(decodeCultivationCommand(`correct ${'x'.repeat(501)} :: body`, OPTS)).toEqual({ ok: false, code: 'expectation-too-long' })
    expect(decodeCultivationCommand(`correct ok :: ${'x'.repeat(16_001)}`, OPTS)).toEqual({ ok: false, code: 'body-too-long' })
    expect(decodeCultivationCommand('correct ok :: ', OPTS)).toEqual({ ok: false, code: 'body-empty' })
    expect(decodeCultivationCommand('suggest', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('suggest ghost ok :: body', OPTS)).toEqual({ ok: false, code: 'usage', detail: 'ghost' })
    expect(decodeCultivationCommand('enact', OPTS)).toEqual({ ok: false, code: 'unknown-role', detail: '' })
    expect(decodeCultivationCommand('enact cfo --slug=BAD ok :: body', OPTS)).toEqual({ ok: false, code: 'invalid-slug', detail: 'BAD' })
    expect(decodeCultivationCommand('enact cfo -- :: body', OPTS)).toEqual({ ok: false, code: 'expectation-empty' })
    expect(decodeCultivationCommand('adopt', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('adopt r1 extra', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('adopt r1 as BAD', OPTS)).toEqual({ ok: false, code: 'invalid-slug', detail: 'BAD' })
    expect(decodeCultivationCommand('reject r1 extra :: why', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('reject r1 ::   ', OPTS)).toEqual({ ok: false, code: 'reason-empty' })
    expect(decodeCultivationCommand('verify --bad r1 pass :: ev', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('verify --role=ghost r1 pass :: ev', OPTS)).toEqual({ ok: false, code: 'unknown-role', detail: 'ghost' })
    expect(decodeCultivationCommand('verify r1 maybe :: ev', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand(`verify r1 pass :: ${'x'.repeat(1001)}`, OPTS)).toEqual({ ok: false, code: 'evidence-too-long' })
    expect(decodeCultivationCommand('revoke', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('revoke --bad s1', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('revoke --role=ghost s1', OPTS)).toEqual({ ok: false, code: 'unknown-role', detail: 'ghost' })
    expect(decodeCultivationCommand('revoke BAD_SLUG', OPTS)).toEqual({ ok: false, code: 'invalid-slug', detail: 'BAD_SLUG' })
    expect(decodeCultivationCommand('share r1 maybe', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('duty-correct a b :: fix', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('archive 1 2', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('archive 0', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('check --bad', OPTS)).toEqual({ ok: false, code: 'usage' })
    expect(decodeCultivationCommand('check --role=ghost', OPTS)).toEqual({ ok: false, code: 'unknown-role', detail: 'ghost' })
  })

  it('Wave 3 UX-01 Path A: round-trips optional --role on adopt/reject/share and rejects unknown roles', () => {
    const cases: readonly CultivationCommand[] = [
      { sub: 'adopt', id: 'r-1', role: 'cfo' },
      { sub: 'adopt', id: 'r-2', slug: 'margin-floor', role: 'vp-eng' },
      { sub: 'reject', id: 'r-3', reason: 'too vague', role: 'cmo' },
      { sub: 'share', id: 'r-4', publicTitle: true, role: 'coo' },
    ]
    for (const cmd of cases) {
      const encoded = encodeCultivationCommand(cmd, OPTS)
      expect(encoded.ok).toBe(true)
      if (!encoded.ok) continue
      const decoded = decodeCultivationCommand(encoded.line, OPTS)
      expect(decoded).toEqual({ ok: true, command: cmd })
    }
    expect(encodeCultivationCommand({ sub: 'adopt', id: 'r-1', role: 'ghost' }, OPTS)).toEqual({ ok: false, code: 'unknown-role' })
    expect(decodeCultivationCommand('adopt --role=ghost r-1', OPTS)).toEqual({ ok: false, code: 'unknown-role', detail: 'ghost' })
    expect(decodeCultivationCommand('reject --role=ghost r-1 :: why', OPTS)).toEqual({ ok: false, code: 'unknown-role', detail: 'ghost' })
    expect(decodeCultivationCommand('share --role=ghost r-1 on', OPTS)).toEqual({ ok: false, code: 'unknown-role', detail: 'ghost' })
  })
})
