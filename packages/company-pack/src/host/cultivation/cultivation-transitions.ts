/**
 * Pure state-transition and argument-validation guards for cultivation commands.
 *
 * Strictly ASCII and free of Node I/O, CJK literals, and type escapes so every
 * command guard returns a closed discriminated union mapped to localized copy
 * by `cultivation.ts`.
 */
import { decodeCultivationCommand } from '../../lib/commands/cultivation-command-codec.ts'
import type { CultivationRecord } from '../../lib/cultivation/cultivation.ts'

export function isActiveAdoptedRecord(record: CultivationRecord, role: string): boolean {
  return record.status === 'adopted' && record.targetRole === role && record.revokedAt === undefined
}

export type AdoptSlugResult =
  | { readonly ok: true; readonly slug: string }
  | { readonly ok: false; readonly code: 'usage' }
  | { readonly ok: false; readonly code: 'invalid-slug'; readonly slug: string }

export function parseAdoptSlug(rest: readonly string[], id: string, slugRe: RegExp): AdoptSlugResult {
  if (rest.length === 0) {
    const slug = `method-${id}`
    return slugRe.test(slug) ? { ok: true, slug } : { ok: false, code: 'invalid-slug', slug }
  }
  const decoded = decodeCultivationCommand(['adopt', id, ...rest].join(' '), { slugRe })
  if (decoded.ok && decoded.command.sub === 'adopt' && decoded.command.slug !== undefined) {
    return { ok: true, slug: decoded.command.slug }
  }
  if (!decoded.ok && decoded.code === 'invalid-slug') return { ok: false, code: 'invalid-slug', slug: decoded.detail }
  return { ok: false, code: 'usage' }
}

export type OpenRecordTransitionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: 'already-processed'; readonly status: CultivationRecord['status'] }
  | { readonly ok: false; readonly code: 'wrong-role' }

export function validateOpenRecordTransition(record: CultivationRecord, callerRole: string): OpenRecordTransitionResult {
  if (record.status !== 'open') return { ok: false, code: 'already-processed', status: record.status }
  if (record.targetRole !== callerRole) return { ok: false, code: 'wrong-role' }
  return { ok: true }
}

export const validateAdoptTransition = validateOpenRecordTransition
export const validateRejectTransition = validateOpenRecordTransition

export type VerifyArgsResult =
  | {
    readonly ok: true
    readonly id: string
    readonly outcome: 'pass' | 'fail'
    readonly evidence: string
    readonly explicitRole?: string
  }
  | { readonly ok: false; readonly code: 'usage' }
  | { readonly ok: false; readonly code: 'unknown-role'; readonly role: string }
  | { readonly ok: false; readonly code: 'empty-evidence' }
  | { readonly ok: false; readonly code: 'evidence-too-long' }

export function parseVerifyArgs(
  tokens: readonly string[],
  evidence: string,
  roster: ReadonlySet<string>,
  evidenceLimit: number,
): VerifyArgsResult {
  const raw = evidence.trim() === '' ? tokens.join(' ') : `${tokens.join(' ')} :: ${evidence}`
  const decoded = decodeCultivationCommand(raw, { roles: roster, evidenceLimit, requireEvidence: true })
  if (decoded.ok && decoded.command.sub === 'verify') {
    const cmd = decoded.command
    const ev = cmd.evidence ?? ''
    return cmd.role === undefined
      ? { ok: true, id: cmd.id, outcome: cmd.outcome, evidence: ev }
      : { ok: true, id: cmd.id, outcome: cmd.outcome, evidence: ev, explicitRole: cmd.role }
  }
  if (!decoded.ok) {
    if (decoded.code === 'unknown-role') return { ok: false, code: 'unknown-role', role: decoded.detail }
    if (decoded.code === 'empty-evidence') return { ok: false, code: 'empty-evidence' }
    if (decoded.code === 'evidence-too-long') return { ok: false, code: 'evidence-too-long' }
  }
  return { ok: false, code: 'usage' }
}

export type VerifyTransitionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: 'not-adopted' }
  | { readonly ok: false; readonly code: 'revoked' }
  | { readonly ok: false; readonly code: 'corrupt-history' }
  | { readonly ok: false; readonly code: 'wrong-role' }

export function validateVerifyTransition(record: CultivationRecord, effectiveRole: string): VerifyTransitionResult {
  if (record.status !== 'adopted') return { ok: false, code: 'not-adopted' }
  if (record.revokedAt !== undefined) return { ok: false, code: 'revoked' }
  if (record.verificationHistoryProblem !== null && record.verificationHistoryProblem !== undefined) {
    return { ok: false, code: 'corrupt-history' }
  }
  if (record.targetRole !== effectiveRole) return { ok: false, code: 'wrong-role' }
  return { ok: true }
}

export type RevokeArgsResult =
  | {
    readonly ok: true
    readonly slug: string
    readonly targetRole: string
    readonly explicitRole?: string
    readonly orphanConfirmed: boolean
  }
  | { readonly ok: false; readonly code: 'usage' }
  | { readonly ok: false; readonly code: 'unknown-role'; readonly role: string }
  | { readonly ok: false; readonly code: 'invalid-slug'; readonly slug: string }

export function parseRevokeArgs(
  tokens: readonly string[],
  callerRole: string,
  roster: ReadonlySet<string>,
  slugRe: RegExp,
): RevokeArgsResult {
  const decoded = decodeCultivationCommand(tokens.join(' '), { roles: roster, slugRe })
  if (decoded.ok && decoded.command.sub === 'revoke') {
    const cmd = decoded.command
    const targetRole = cmd.role ?? callerRole
    return cmd.role === undefined
      ? { ok: true, slug: cmd.slug, targetRole, orphanConfirmed: cmd.orphan === true }
      : { ok: true, slug: cmd.slug, targetRole, explicitRole: cmd.role, orphanConfirmed: cmd.orphan === true }
  }
  if (!decoded.ok) {
    if (decoded.code === 'unknown-role') return { ok: false, code: 'unknown-role', role: decoded.detail }
    if (decoded.code === 'invalid-slug') return { ok: false, code: 'invalid-slug', slug: decoded.detail }
  }
  return { ok: false, code: 'usage' }
}

export type AdoptArgsResult =
  | { readonly ok: true; readonly id: string; readonly slug?: string; readonly explicitRole?: string }
  | { readonly ok: false; readonly code: 'usage' }
  | { readonly ok: false; readonly code: 'unknown-role'; readonly role: string }
  | { readonly ok: false; readonly code: 'invalid-slug'; readonly slug: string }

export function parseAdoptArgs(tokens: readonly string[], roster: ReadonlySet<string>, slugRe: RegExp): AdoptArgsResult {
  const decoded = decodeCultivationCommand(tokens.join(' '), { roles: roster, slugRe })
  if (decoded.ok && decoded.command.sub === 'adopt') {
    const cmd = decoded.command
    return {
      ok: true,
      id: cmd.id,
      ...(cmd.slug === undefined ? {} : { slug: cmd.slug }),
      ...(cmd.role === undefined ? {} : { explicitRole: cmd.role }),
    }
  }
  if (!decoded.ok && decoded.code === 'unknown-role') return { ok: false, code: 'unknown-role', role: decoded.detail }
  if (!decoded.ok && decoded.code === 'invalid-slug') return { ok: false, code: 'invalid-slug', slug: decoded.detail }
  return { ok: false, code: 'usage' }
}

export type RejectArgsResult =
  | { readonly ok: true; readonly id: string; readonly reason: string; readonly explicitRole?: string }
  | { readonly ok: false; readonly code: 'usage' }
  | { readonly ok: false; readonly code: 'unknown-role'; readonly role: string }
  | { readonly ok: false; readonly code: 'reason-empty' }

export function parseRejectArgs(tokens: readonly string[], body: string, roster: ReadonlySet<string>): RejectArgsResult {
  const raw = body.trim() === '' ? tokens.join(' ') : `${tokens.join(' ')} :: ${body}`
  const decoded = decodeCultivationCommand(raw, { roles: roster })
  if (decoded.ok && decoded.command.sub === 'reject') {
    const cmd = decoded.command
    return {
      ok: true,
      id: cmd.id,
      reason: cmd.reason,
      ...(cmd.role === undefined ? {} : { explicitRole: cmd.role }),
    }
  }
  if (!decoded.ok && decoded.code === 'unknown-role') return { ok: false, code: 'unknown-role', role: decoded.detail }
  if (!decoded.ok && decoded.code === 'reason-empty') return { ok: false, code: 'reason-empty' }
  return { ok: false, code: 'usage' }
}

export type ShareArgsResult =
  | { readonly ok: true; readonly id: string; readonly publicTitle: boolean; readonly explicitRole?: string }
  | { readonly ok: false; readonly code: 'usage' }
  | { readonly ok: false; readonly code: 'unknown-role'; readonly role: string }

export function parseShareArgs(tokens: readonly string[], roster?: ReadonlySet<string>): ShareArgsResult {
  const decoded = decodeCultivationCommand(tokens.join(' '), roster === undefined ? {} : { roles: roster })
  if (decoded.ok && decoded.command.sub === 'share') {
    return {
      ok: true,
      id: decoded.command.id,
      publicTitle: decoded.command.publicTitle,
      ...(decoded.command.role === undefined ? {} : { explicitRole: decoded.command.role }),
    }
  }
  if (!decoded.ok && decoded.code === 'unknown-role') return { ok: false, code: 'unknown-role', role: decoded.detail }
  return { ok: false, code: 'usage' }
}

export type ShareTransitionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: 'wrong-role' }
  | { readonly ok: false; readonly code: 'not-eligible' }

export function validateShareTransition(record: CultivationRecord, callerRole: string): ShareTransitionResult {
  if (record.targetRole !== callerRole) return { ok: false, code: 'wrong-role' }
  if (record.status !== 'adopted' || record.revokedAt !== undefined) return { ok: false, code: 'not-eligible' }
  return { ok: true }
}

export type ArchivePurgeDaysResult =
  | { readonly ok: true; readonly days: number }
  | { readonly ok: false; readonly code: 'usage' }

export function parseArchivePurgeDays(raw: string | undefined): ArchivePurgeDaysResult {
  if (raw === undefined) return { ok: false, code: 'usage' }
  const decoded = decodeCultivationCommand(`archive ${raw}`)
  if (decoded.ok && decoded.command.sub === 'archive') return { ok: true, days: decoded.command.days }
  return { ok: false, code: 'usage' }
}

export type ArchiveCandidateDisposition = 'skip-open' | 'keep-active' | 'skip-recent-or-unknown' | 'archive'

export function classifyArchiveCandidate(
  record: CultivationRecord,
  cutoffMs: number,
  stampOf: (id: string) => number | null,
): ArchiveCandidateDisposition {
  if (record.status === 'open') return 'skip-open'
  if (record.status === 'adopted' && record.revokedAt === undefined) return 'keep-active'
  const stamp = stampOf(record.id)
  if (stamp === null || stamp >= cutoffMs) return 'skip-recent-or-unknown'
  return 'archive'
}

export type CheckArgsResult =
  | { readonly ok: true; readonly explicitRole?: string }
  | { readonly ok: false; readonly code: 'usage' }
  | { readonly ok: false; readonly code: 'unknown-role'; readonly role: string }

export function parseCheckArgs(tokens: readonly string[], roster: ReadonlySet<string>): CheckArgsResult {
  const decoded = decodeCultivationCommand(tokens.join(' '), { roles: roster })
  if (decoded.ok && decoded.command.sub === 'check') {
    return decoded.command.role === undefined ? { ok: true } : { ok: true, explicitRole: decoded.command.role }
  }
  if (!decoded.ok && decoded.code === 'unknown-role') return { ok: false, code: 'unknown-role', role: decoded.detail }
  return { ok: false, code: 'usage' }
}
