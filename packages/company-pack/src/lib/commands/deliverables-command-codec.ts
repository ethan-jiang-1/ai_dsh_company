/**
 * Symmetric codec for `/deliverables` subcommands (`audit` and `request-signoff`).
 * Client-safe, zero Node builtins, zero CJK literals.
 */
import { extractSignoffDeliverableSlug, isValidDeliverableSlug } from '../accounting/signoff.ts'
import { isRoleId, type RoleId } from '../shared/role-copy.ts'

export type DeliverablesCommand =
  | { readonly kind: 'audit'; readonly path: string; readonly value: boolean }
  | {
    readonly kind: 'request-signoff'
    readonly role: RoleId
    readonly line: string
    readonly summary: string
    readonly deliverableSlug?: string | undefined
  }

export type DeliverablesEncodeErrorCode =
  | 'invalid-line'
  | 'invalid-slug'
  | 'empty-field'
  | 'control-chars'

export type EncodedDeliverablesCommand =
  | { readonly ok: true; readonly line: string }
  | { readonly ok: false; readonly code: DeliverablesEncodeErrorCode }

export type DecodedDeliverablesAudit =
  | { readonly ok: true; readonly path: string; readonly value: boolean }
  | { readonly ok: false; readonly code: 'usage' | 'invalid-verdict' | 'control-chars'; readonly token?: string }

export type DecodedDeliverablesRequestSignoff =
  | {
    readonly ok: true
    readonly role: RoleId
    readonly line: string
    readonly summary: string
    readonly deliverableSlug?: string
  }
  | { readonly ok: false; readonly code: 'usage' | 'invalid-slug' | 'control-chars'; readonly candidate?: string }

const CONTROL_CHARS_RE = /[\r\n\u0000]/

/**
 * Encode a typed `/deliverables` command into its argument string (without leading `/deliverables `).
 * Use {@link encodeDeliverablesSlashLine} when sending a full slash command line from the client.
 */
export function encodeDeliverablesArgs(command: DeliverablesCommand): EncodedDeliverablesCommand {
  if (command.kind === 'audit') {
    if (CONTROL_CHARS_RE.test(command.path)) {
      return { ok: false, code: 'control-chars' }
    }
    const path = command.path.trim()
    if (path === '') {
      return { ok: false, code: 'empty-field' }
    }
    return { ok: true, line: `audit ${path} ${String(command.value)}` }
  }
  if (CONTROL_CHARS_RE.test(command.line) || CONTROL_CHARS_RE.test(command.summary)) {
    return { ok: false, code: 'control-chars' }
  }
  const line = command.line.trim()
  const summary = command.summary.trim()
  if (line === '' || summary === '') {
    return { ok: false, code: 'empty-field' }
  }
  if (line.includes('::') || line.includes('--slug=')) {
    return { ok: false, code: 'invalid-line' }
  }
  const slug = command.deliverableSlug?.trim() ?? ''
  if (slug !== '' && !isValidDeliverableSlug(slug)) {
    return { ok: false, code: 'invalid-slug' }
  }
  const slugPart = slug === '' ? '' : ` --slug=${slug}`
  return { ok: true, line: `request-signoff ${command.role} ${line}${slugPart} :: ${summary}` }
}

/** Encode a full `/deliverables ...` slash command line suitable for `cultivationActions.run`. */
export function encodeDeliverablesCommand(command: DeliverablesCommand): EncodedDeliverablesCommand {
  const encoded = encodeDeliverablesArgs(command)
  return encoded.ok ? { ok: true, line: `/deliverables ${encoded.line}` } : encoded
}

/** Decode `audit <path> true|false`; preserves internal whitespace inside `<path>`. */
export function decodeDeliverablesAudit(rawInput: string): DecodedDeliverablesAudit {
  if (CONTROL_CHARS_RE.test(rawInput)) {
    return { ok: false, code: 'control-chars' }
  }
  const trimmed = rawInput.trim()
  const head = /^audit\s+([\s\S]+)$/.exec(trimmed)
  if (head === null) return { ok: false, code: 'usage' }
  const rest = String(head[1])
  const last = /\s+(\S+)$/.exec(rest)
  if (last === null) return { ok: false, code: 'usage' }
  const valueToken = String(last[1])
  if (valueToken !== 'true' && valueToken !== 'false') {
    return { ok: false, code: 'invalid-verdict', token: valueToken }
  }
  const path = rest.slice(0, last.index).trim()
  if (path === '') return { ok: false, code: 'usage' }
  return { ok: true, path, value: valueToken === 'true' }
}

/** Decode `request-signoff <role> <line> [--slug=<slug>] :: <summary>`. */
export function decodeDeliverablesRequestSignoff(rawInput: string): DecodedDeliverablesRequestSignoff {
  if (CONTROL_CHARS_RE.test(rawInput)) {
    return { ok: false, code: 'control-chars' }
  }
  const trimmed = rawInput.trim()
  const match = /^request-signoff\s+(\S+)\s+([\s\S]+)$/.exec(trimmed)
  if (match === null) return { ok: false, code: 'usage' }
  const role = match[1] ?? ''
  if (!isRoleId(role)) return { ok: false, code: 'usage' }
  const rest = (match[2] ?? '').trim()
  let deliverableSlug: string | undefined
  const sep = rest.indexOf('::')
  if (sep === -1) return { ok: false, code: 'usage' }
  let linePart = rest.slice(0, sep).trim()
  const summary = rest.slice(sep + 2).trim()
  if (linePart === '' || summary === '') return { ok: false, code: 'usage' }
  const slugMarker = '--slug='
  const slugAt = linePart.indexOf(slugMarker)
  if (slugAt !== -1) {
    const candidate = linePart.slice(slugAt + slugMarker.length).trim()
    const hasBoundary = slugAt > 0 && /\s/.test(linePart[slugAt - 1] ?? '')
    if (!hasBoundary || !isValidDeliverableSlug(candidate)) {
      return { ok: false, code: 'invalid-slug', candidate }
    }
    deliverableSlug = candidate
    linePart = linePart.slice(0, slugAt).trim()
  }
  if (linePart === '') return { ok: false, code: 'usage' }
  const inferred = deliverableSlug ?? extractSignoffDeliverableSlug(linePart, summary)
  return {
    ok: true,
    role,
    line: linePart,
    summary,
    ...(inferred === undefined ? {} : { deliverableSlug: inferred }),
  }
}
