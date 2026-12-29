/**
 * Shared symmetric codec for `/req check <slug>`, `/prd check <slug>`, and `/delivery check <slug>`.
 * Client-safe, zero Node builtins, zero CJK literals.
 */

export type CheckCommandKind = 'req' | 'prd' | 'delivery'

export interface CheckCommand {
  readonly kind: 'check'
  readonly slug: string
}

export type CheckCommandErrorCode = 'usage' | 'control-chars'

export type ParsedCheckCommand =
  | { readonly ok: true; readonly slug: string }
  | { readonly ok: false; readonly code: CheckCommandErrorCode }

export type EncodedCheckCommand =
  | { readonly ok: true; readonly line: string }
  | { readonly ok: false; readonly code: 'invalid-slug' | 'control-chars' }

const CONTROL_CHARS_RE = /[\r\n\u0000]/

/**
 * Encode a typed `check <slug>` argument string (inverse of `decodeCheckCommand`).
 * Rejects control characters, empty strings, and whitespace inside `slug`.
 */
export function encodeCheckCommand(command: CheckCommand): EncodedCheckCommand {
  if (CONTROL_CHARS_RE.test(command.slug)) {
    return { ok: false, code: 'control-chars' }
  }
  const slug = command.slug.trim()
  if (slug === '' || /\s/.test(slug)) {
    return { ok: false, code: 'invalid-slug' }
  }
  return { ok: true, line: `check ${slug}` }
}

/**
 * Decode arguments for `/req`, `/prd`, or `/delivery` (`check <single-token>`).
 * Rejects control characters (`\r`, `\n`, `\0`) and wrong arity with structured error codes.
 */
export function decodeCheckCommand(rawInput: string): ParsedCheckCommand {
  if (CONTROL_CHARS_RE.test(rawInput)) {
    return { ok: false, code: 'control-chars' }
  }
  const tokens = rawInput.trim().split(/\s+/).filter(token => token !== '')
  if (tokens[0] !== 'check' || tokens.length !== 2) {
    return { ok: false, code: 'usage' }
  }
  return { ok: true, slug: String(tokens[1]) }
}
