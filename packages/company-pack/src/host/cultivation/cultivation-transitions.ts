/**
 * Pure state-transition and argument-validation guards for cultivation commands.
 *
 * Strictly ASCII and free of Node I/O, CJK literals, and type escapes so every
 * command guard returns a closed discriminated union mapped to localized copy
 * by `cultivation.ts`.
 */
import type { CultivationRecord } from '../../lib/cultivation/cultivation.ts'

export function isActiveAdoptedRecord(record: CultivationRecord, role: string): boolean {
  return record.status === 'adopted' && record.targetRole === role && record.revokedAt === undefined
}

export type AdoptSlugResult =
  | { readonly ok: true; readonly slug: string }
  | { readonly ok: false; readonly code: 'usage' }
  | { readonly ok: false; readonly code: 'invalid-slug'; readonly slug: string }

export function parseAdoptSlug(rest: readonly string[], id: string, slugRe: RegExp): AdoptSlugResult {
  let slug: string
  if (rest.length === 0) slug = `method-${id}`
  else if (rest.length === 2 && rest[0] === 'as' && (rest[1] ?? '') !== '') slug = rest[1] as string
  else return { ok: false, code: 'usage' }
  if (!slugRe.test(slug)) return { ok: false, code: 'invalid-slug', slug }
  return { ok: true, slug }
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
  let explicitRole: string | undefined
  const positional: string[] = []
  for (const token of tokens.slice(1)) {
    if (token.startsWith('--role=')) {
      explicitRole = token.slice('--role='.length)
      continue
    }
    if (token.startsWith('--')) return { ok: false, code: 'usage' }
    positional.push(token)
  }
  if (explicitRole !== undefined && !roster.has(explicitRole)) {
    return { ok: false, code: 'unknown-role', role: explicitRole }
  }
  const id = positional[0]
  const outcome = positional[1]
  if (positional.length !== 2 || id === undefined || (outcome !== 'pass' && outcome !== 'fail')) {
    return { ok: false, code: 'usage' }
  }
  const normalizedEvidence = evidence.trim()
  if (normalizedEvidence === '') return { ok: false, code: 'empty-evidence' }
  if (normalizedEvidence.length > evidenceLimit) return { ok: false, code: 'evidence-too-long' }
  return explicitRole === undefined
    ? { ok: true, id, outcome, evidence: normalizedEvidence }
    : { ok: true, id, outcome, evidence: normalizedEvidence, explicitRole }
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
  let orphanConfirmed = false
  let explicitRole: string | undefined
  let slug: string | undefined
  for (const token of tokens.slice(1)) {
    if (token === '--orphan') {
      orphanConfirmed = true
      continue
    }
    if (token.startsWith('--role=')) {
      explicitRole = token.slice('--role='.length)
      continue
    }
    if (token.startsWith('--') || slug !== undefined) return { ok: false, code: 'usage' }
    slug = token
  }
  if (slug === undefined) return { ok: false, code: 'usage' }
  const targetRole = explicitRole ?? callerRole
  if (explicitRole !== undefined && !roster.has(targetRole)) {
    return { ok: false, code: 'unknown-role', role: targetRole }
  }
  if (!slugRe.test(slug)) return { ok: false, code: 'invalid-slug', slug }
  return explicitRole === undefined
    ? { ok: true, slug, targetRole, orphanConfirmed }
    : { ok: true, slug, targetRole, explicitRole, orphanConfirmed }
}

export type ShareArgsResult =
  | { readonly ok: true; readonly id: string; readonly publicTitle: boolean }
  | { readonly ok: false; readonly code: 'usage' }

export function parseShareArgs(tokens: readonly string[]): ShareArgsResult {
  const id = tokens[1]
  const mode = tokens[2]
  if (tokens.length !== 3 || !id || (mode !== 'on' && mode !== 'off')) {
    return { ok: false, code: 'usage' }
  }
  return { ok: true, id, publicTitle: mode === 'on' }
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
  const days = Number(raw)
  if (!Number.isSafeInteger(days) || days < 1 || days > 3650) return { ok: false, code: 'usage' }
  return { ok: true, days }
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
  let explicitRole: string | undefined
  for (const token of tokens.slice(1)) {
    if (token.startsWith('--role=')) {
      explicitRole = token.slice('--role='.length)
      continue
    }
    return { ok: false, code: 'usage' }
  }
  if (explicitRole !== undefined && !roster.has(explicitRole)) {
    return { ok: false, code: 'unknown-role', role: explicitRole }
  }
  return explicitRole === undefined ? { ok: true } : { ok: true, explicitRole }
}
