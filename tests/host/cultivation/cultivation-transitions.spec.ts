/** Unit tests for pure discriminated-union guards in `cultivation-transitions.ts`. */
import { describe, expect, it } from 'vitest'
import type { CultivationRecord } from '../../../packages/company-pack/src/lib/cultivation/cultivation.ts'
import {
  classifyArchiveCandidate,
  isActiveAdoptedRecord,
  parseAdoptSlug,
  parseArchivePurgeDays,
  parseCheckArgs,
  parseRevokeArgs,
  parseShareArgs,
  parseVerifyArgs,
  validateAdoptTransition,
  validateRejectTransition,
  validateShareTransition,
  validateVerifyTransition,
} from '../../../packages/company-pack/src/host/cultivation/cultivation-transitions.ts'

const ROSTER = new Set(['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales'])
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/

const BASE_RECORD = {
  id: '20261220-001',
  kind: 'correction' as const,
  targetRole: 'ceo',
  proposerRole: 'ceo',
  proposerKind: 'human' as const,
  source: 'chairman',
  expectation: 'Check cash impact first',
  title: 'Check cash impact first',
  body: 'Always verify cash impact before signing.',
}

const openRec = (overrides: { targetRole?: string } = {}): CultivationRecord => ({
  ...BASE_RECORD,
  ...overrides,
  status: 'open',
})

const adoptedRec = (overrides: {
  targetRole?: string
  revokedAt?: string
  verificationHistoryProblem?: string | null
} = {}): CultivationRecord => ({
  ...BASE_RECORD,
  ...overrides,
  status: 'adopted',
  methodSlug: 'cash-first',
  decidedAt: '2026-12-20T01:00:00Z',
})

const rejectedRec = (overrides: { targetRole?: string } = {}): CultivationRecord => ({
  ...BASE_RECORD,
  ...overrides,
  status: 'rejected',
  reason: 'duplicate',
  decidedAt: '2026-12-20T01:00:00Z',
})

describe('cultivation-transitions pure guards', () => {
  it('isActiveAdoptedRecord requires adopted status, matching role, and no revokedAt', () => {
    expect(isActiveAdoptedRecord(adoptedRec(), 'ceo')).toBe(true)
    expect(isActiveAdoptedRecord(adoptedRec(), 'cfo')).toBe(false)
    expect(isActiveAdoptedRecord(adoptedRec({ revokedAt: '2026-12-21T00:00:00Z' }), 'ceo')).toBe(false)
    expect(isActiveAdoptedRecord(openRec(), 'ceo')).toBe(false)
  })

  it('parseAdoptSlug validates default slug, explicit as-slug, usage errors, and invalid slug', () => {
    expect(parseAdoptSlug([], 'rec-1', SLUG_RE)).toEqual({ ok: true, slug: 'method-rec-1' })
    expect(parseAdoptSlug(['as', 'cash-first'], 'rec-1', SLUG_RE)).toEqual({ ok: true, slug: 'cash-first' })
    expect(parseAdoptSlug(['as'], 'rec-1', SLUG_RE)).toEqual({ ok: false, code: 'usage' })
    expect(parseAdoptSlug(['extra', 'cash-first'], 'rec-1', SLUG_RE)).toEqual({ ok: false, code: 'usage' })
    expect(parseAdoptSlug(['as', ''], 'rec-1', SLUG_RE)).toEqual({ ok: false, code: 'usage' })
    expect(parseAdoptSlug(['as', 'BAD_SLUG'], 'rec-1', SLUG_RE)).toEqual({ ok: false, code: 'invalid-slug', slug: 'BAD_SLUG' })
    expect(parseAdoptSlug([], 'BAD_ID', SLUG_RE)).toEqual({ ok: false, code: 'invalid-slug', slug: 'method-BAD_ID' })
    expect(parseRevokeArgs(['revoke', '--role=cfo', 'my-rule'], 'ceo', ROSTER, SLUG_RE)).toEqual({
      ok: true,
      slug: 'my-rule',
      targetRole: 'cfo',
      explicitRole: 'cfo',
      orphanConfirmed: false,
    })
    expect(parseVerifyArgs(['verify', 'rec-1', 'pass'], '', ROSTER, 20)).toEqual({
      ok: false,
      code: 'empty-evidence',
    })
    expect(parseCheckArgs(['check', '--role=cfo', 'extra'], ROSTER)).toEqual({ ok: false, code: 'usage' })
    expect(parseVerifyArgs(['other'], 'ev', ROSTER, 20)).toEqual({ ok: false, code: 'usage' })
    expect(parseRevokeArgs(['other'], 'ceo', ROSTER, SLUG_RE)).toEqual({ ok: false, code: 'usage' })
    expect(parseShareArgs(['other'])).toEqual({ ok: false, code: 'usage' })
    expect(parseCheckArgs(['other'], ROSTER)).toEqual({ ok: false, code: 'usage' })
    expect(parseVerifyArgs(['check'], 'ev', ROSTER, 20)).toEqual({ ok: false, code: 'usage' })
    expect(parseRevokeArgs(['check'], 'ceo', ROSTER, SLUG_RE)).toEqual({ ok: false, code: 'usage' })
  })

  it('validateAdoptTransition and validateRejectTransition enforce open status and target role', () => {
    expect(validateAdoptTransition(openRec(), 'ceo')).toEqual({ ok: true })
    expect(validateAdoptTransition(adoptedRec(), 'ceo')).toEqual({
      ok: false,
      code: 'already-processed',
      status: 'adopted',
    })
    expect(validateAdoptTransition(openRec({ targetRole: 'cfo' }), 'ceo')).toEqual({ ok: false, code: 'wrong-role' })

    expect(validateRejectTransition(openRec(), 'ceo')).toEqual({ ok: true })
    expect(validateRejectTransition(rejectedRec(), 'ceo')).toEqual({
      ok: false,
      code: 'already-processed',
      status: 'rejected',
    })
    expect(validateRejectTransition(openRec({ targetRole: 'cmo' }), 'ceo')).toEqual({ ok: false, code: 'wrong-role' })
  })

  it('parseVerifyArgs validates role flag, positional args, outcome, and evidence limits', () => {
    expect(parseVerifyArgs(['verify', 'rec-1', 'pass'], '  worked well  ', ROSTER, 20)).toEqual({
      ok: true,
      id: 'rec-1',
      outcome: 'pass',
      evidence: 'worked well',
    })
    expect(parseVerifyArgs(['verify', '--role=cfo', 'rec-2', 'fail'], 'missed gate', ROSTER, 20)).toEqual({
      ok: true,
      id: 'rec-2',
      outcome: 'fail',
      evidence: 'missed gate',
      explicitRole: 'cfo',
    })
    expect(parseVerifyArgs(['verify', '--unknown', 'rec-1', 'pass'], 'ev', ROSTER, 20)).toEqual({ ok: false, code: 'usage' })
    expect(parseVerifyArgs(['verify', '--role=ghost', 'rec-1', 'pass'], 'ev', ROSTER, 20)).toEqual({
      ok: false,
      code: 'unknown-role',
      role: 'ghost',
    })
    expect(parseVerifyArgs(['verify', 'rec-1', 'maybe'], 'ev', ROSTER, 20)).toEqual({ ok: false, code: 'usage' })
    expect(parseVerifyArgs(['verify', 'rec-1'], 'ev', ROSTER, 20)).toEqual({ ok: false, code: 'usage' })
    expect(parseVerifyArgs(['verify', 'rec-1', 'pass'], '   ', ROSTER, 20)).toEqual({ ok: false, code: 'empty-evidence' })
    expect(parseVerifyArgs(['verify', 'rec-1', 'pass'], 'x'.repeat(21), ROSTER, 20)).toEqual({ ok: false, code: 'evidence-too-long' })
  })

  it('validateVerifyTransition rejects non-adopted, revoked, corrupt history, and wrong role', () => {
    expect(validateVerifyTransition(adoptedRec(), 'ceo')).toEqual({ ok: true })
    expect(validateVerifyTransition(openRec(), 'ceo')).toEqual({ ok: false, code: 'not-adopted' })
    expect(validateVerifyTransition(adoptedRec({ revokedAt: '2026-12-21' }), 'ceo')).toEqual({
      ok: false,
      code: 'revoked',
    })
    expect(validateVerifyTransition(adoptedRec({ verificationHistoryProblem: 'bad yaml' }), 'ceo')).toEqual({
      ok: false,
      code: 'corrupt-history',
    })
    expect(validateVerifyTransition(adoptedRec({ targetRole: 'cfo' }), 'ceo')).toEqual({
      ok: false,
      code: 'wrong-role',
    })
  })

  it('parseRevokeArgs handles --role, --orphan, duplicate/unknown flags, and slug validation', () => {
    expect(parseRevokeArgs(['revoke', 'my-rule'], 'ceo', ROSTER, SLUG_RE)).toEqual({
      ok: true,
      slug: 'my-rule',
      targetRole: 'ceo',
      orphanConfirmed: false,
    })
    expect(parseRevokeArgs(['revoke', '--role=cfo', 'my-rule', '--orphan'], 'ceo', ROSTER, SLUG_RE)).toEqual({
      ok: true,
      slug: 'my-rule',
      targetRole: 'cfo',
      explicitRole: 'cfo',
      orphanConfirmed: true,
    })
    expect(parseRevokeArgs(['revoke'], 'ceo', ROSTER, SLUG_RE)).toEqual({ ok: false, code: 'usage' })
    expect(parseRevokeArgs(['revoke', '--bogus', 'my-rule'], 'ceo', ROSTER, SLUG_RE)).toEqual({ ok: false, code: 'usage' })
    expect(parseRevokeArgs(['revoke', 'a', 'b'], 'ceo', ROSTER, SLUG_RE)).toEqual({ ok: false, code: 'usage' })
    expect(parseRevokeArgs(['revoke', '--role=nobody', 'my-rule'], 'ceo', ROSTER, SLUG_RE)).toEqual({
      ok: false,
      code: 'unknown-role',
      role: 'nobody',
    })
    expect(parseRevokeArgs(['revoke', 'INVALID'], 'ceo', ROSTER, SLUG_RE)).toEqual({
      ok: false,
      code: 'invalid-slug',
      slug: 'INVALID',
    })
  })

  it('parseShareArgs and validateShareTransition enforce exact grammar, owner role, and active adopted state', () => {
    expect(parseShareArgs(['share', 'rec-1', 'on'])).toEqual({ ok: true, id: 'rec-1', publicTitle: true })
    expect(parseShareArgs(['share', 'rec-1', 'off'])).toEqual({ ok: true, id: 'rec-1', publicTitle: false })
    expect(parseShareArgs(['share', 'rec-1', 'yes'])).toEqual({ ok: false, code: 'usage' })
    expect(parseShareArgs(['share', '', 'on'])).toEqual({ ok: false, code: 'usage' })
    expect(parseShareArgs(['share', 'rec-1'])).toEqual({ ok: false, code: 'usage' })

    expect(validateShareTransition(adoptedRec(), 'ceo')).toEqual({ ok: true })
    expect(validateShareTransition(adoptedRec({ targetRole: 'cfo' }), 'ceo')).toEqual({
      ok: false,
      code: 'wrong-role',
    })
    expect(validateShareTransition(openRec(), 'ceo')).toEqual({ ok: false, code: 'not-eligible' })
    expect(validateShareTransition(adoptedRec({ revokedAt: '2026-12-21' }), 'ceo')).toEqual({
      ok: false,
      code: 'not-eligible',
    })
  })

  it('parseArchivePurgeDays, classifyArchiveCandidate, and parseCheckArgs cover all boundary conditions', () => {
    expect(parseArchivePurgeDays('1')).toEqual({ ok: true, days: 1 })
    expect(parseArchivePurgeDays('3650')).toEqual({ ok: true, days: 3650 })
    expect(parseArchivePurgeDays('0')).toEqual({ ok: false, code: 'usage' })
    expect(parseArchivePurgeDays('3651')).toEqual({ ok: false, code: 'usage' })
    expect(parseArchivePurgeDays('1.5')).toEqual({ ok: false, code: 'usage' })
    expect(parseArchivePurgeDays(undefined)).toEqual({ ok: false, code: 'usage' })

    expect(classifyArchiveCandidate(openRec(), 1000, () => 500)).toBe('skip-open')
    expect(classifyArchiveCandidate(adoptedRec(), 1000, () => 500)).toBe('keep-active')
    expect(classifyArchiveCandidate(rejectedRec(), 1000, () => null)).toBe('skip-recent-or-unknown')
    expect(classifyArchiveCandidate(rejectedRec(), 1000, () => 1000)).toBe('skip-recent-or-unknown')
    expect(classifyArchiveCandidate(rejectedRec(), 1000, () => 999)).toBe('archive')
    expect(classifyArchiveCandidate(adoptedRec({ revokedAt: '2026-12-21' }), 1000, () => 500)).toBe('archive')

    expect(parseCheckArgs(['check'], ROSTER)).toEqual({ ok: true })
    expect(parseCheckArgs(['check', '--role=cfo'], ROSTER)).toEqual({ ok: true, explicitRole: 'cfo' })
    expect(parseCheckArgs(['check', '--bad'], ROSTER)).toEqual({ ok: false, code: 'usage' })
    expect(parseCheckArgs(['check', '--role=unknown'], ROSTER)).toEqual({ ok: false, code: 'unknown-role', role: 'unknown' })
  })
})
