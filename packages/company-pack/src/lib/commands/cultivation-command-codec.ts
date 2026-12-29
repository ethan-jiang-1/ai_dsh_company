/**
 * Shared symmetric codec for all 12 `/cultivation` subcommands.
 *
 * Strictly ASCII, zero Node builtins, zero CJK literals, and zero cross-subdomain
 * `src/lib/` imports so both client and host share one encode/decode contract while
 * preserving the `src/lib/` coupling ratchet. Callers supply roster/limits/slug rules.
 */

export const CULTIVATION_SUBCOMMANDS = [
  'correct',
  'suggest',
  'enact',
  'adopt',
  'reject',
  'verify',
  'revoke',
  'share',
  'duty-correct',
  'archive',
  'purge',
  'check',
] as const

export type CultivationSubcommand = (typeof CULTIVATION_SUBCOMMANDS)[number]

export const CULTIVATION_EXPECTATION_LIMIT = 500
export const CULTIVATION_BODY_LIMIT = 16_000
export const CULTIVATION_ARCHIVE_MAX_DAYS = 3_650

const UNSAFE_COMMAND_TOKEN_RE = /[\s\u0000-\u0008\u000e-\u001f\u007f]|::/
const LEADING_OPTION_FLAG_RE = /^--(?:(?:context|work|slug)=|(?:\s|$))/
const ENACTED_SLUG_RE = /\/cultivation revoke(?: --role=[a-z0-9-]+)? ([a-z0-9][a-z0-9-]{0,63})/i

export interface ParsedCultivationFlags {
  readonly nextIndex: number
  readonly contextToken: string | undefined
  readonly workToken: string | undefined
  readonly explicitSlug: string | undefined
}

export type CultivationCommand =
  | {
    readonly sub: 'correct'
    readonly expectation: string
    readonly body: string
    readonly contextToken?: string
    readonly work?: string
  }
  | {
    readonly sub: 'suggest'
    readonly targetRole: string
    readonly expectation: string
    readonly body: string
    readonly contextToken?: string
    readonly work?: string
  }
  | {
    readonly sub: 'enact'
    readonly targetRole: string
    readonly expectation: string
    readonly body?: string
    readonly contextToken?: string
    readonly work?: string
    readonly slug?: string
  }
  | { readonly sub: 'adopt'; readonly id: string; readonly slug?: string; readonly role?: string }
  | { readonly sub: 'reject'; readonly id: string; readonly reason: string; readonly role?: string }
  | {
    readonly sub: 'verify'
    readonly id: string
    readonly outcome: 'pass' | 'fail'
    readonly evidence?: string
    readonly role?: string
  }
  | {
    readonly sub: 'revoke'
    readonly slug: string
    readonly role?: string
    readonly orphan?: boolean
  }
  | { readonly sub: 'share'; readonly id: string; readonly publicTitle: boolean; readonly role?: string }
  | { readonly sub: 'duty-correct'; readonly dutySessionId: string; readonly correction: string }
  | { readonly sub: 'archive'; readonly days: number }
  | { readonly sub: 'purge'; readonly days: number }
  | { readonly sub: 'check'; readonly role?: string }

export type CultivationCodecErrorCode =
  | 'unknown-subcommand'
  | 'usage'
  | 'expectation-empty'
  | 'expectation-too-long'
  | 'expectation-separator'
  | 'work-empty'
  | 'work-too-long'
  | 'work-malformed'
  | 'body-empty'
  | 'body-too-long'
  | 'context-invalid'
  | 'unknown-role'
  | 'invalid-slug'
  | 'unsafe-token'
  | 'reason-empty'
  | 'empty-evidence'
  | 'evidence-too-long'

export interface CultivationCodecOptions {
  readonly roles?: ReadonlySet<string> | readonly string[]
  readonly workLimit?: number
  readonly evidenceLimit?: number
  readonly slugRe?: RegExp
  readonly requireEvidence?: boolean
}

export type EncodeCultivationResult =
  | { readonly ok: true; readonly line: string }
  | { readonly ok: false; readonly code: CultivationCodecErrorCode }

type DetailRequiredErrorCode = 'unknown-role' | 'invalid-slug' | 'unknown-subcommand'
type PlainErrorCode = Exclude<CultivationCodecErrorCode, DetailRequiredErrorCode>

export type DecodeCultivationResult =
  | { readonly ok: true; readonly command: CultivationCommand }
  | { readonly ok: false; readonly code: DetailRequiredErrorCode; readonly detail: string }
  | { readonly ok: false; readonly code: PlainErrorCode; readonly detail?: string }

/** Split `<head> :: <body>` on the first `::` delimiter. */
export function splitCultivationBody(raw: string): { readonly head: string; readonly body: string } {
  const at = raw.indexOf('::')
  if (at === -1) return { head: raw.trim(), body: '' }
  return { head: raw.slice(0, at).trim(), body: raw.slice(at + 2).trim() }
}

/** Reject whitespace, control chars, `::`, or leading `-` to stop argument smuggling. */
export function isSafeCultivationToken(value: string): boolean {
  return value !== '' && !value.startsWith('-') && !UNSAFE_COMMAND_TOKEN_RE.test(value)
}

/** Check whether a context token is safe to emit inside `--context=<token>`. */
export function isSafeContextToken(token: string): boolean {
  return token !== '' && !UNSAFE_COMMAND_TOKEN_RE.test(token)
}

/** Strip lone UTF-16 surrogates before URI-encoding `--work=` so `encodeURIComponent` never throws. */
export function encodeWorkFlag(workText: string): string {
  const safe = workText.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
  return `--work=${encodeURIComponent(safe)}`
}

/** Insert `-- ` when an expectation begins with a flag token parsed by `parseCultivationFlags`. */
export function escapeLeadingCultivationFlags(trimmedExpectation: string): string {
  return LEADING_OPTION_FLAG_RE.test(trimmedExpectation)
    ? `-- ${trimmedExpectation}`
    : trimmedExpectation
}

/** Flatten multi-line rejection reasons into one line (CRLF / CR / LF safe). */
export function flattenSingleLineReason(reason: string): string {
  return reason.split(/\r\n|\r|\n/).map(line => line.trim()).filter(line => line !== '').join(' ')
}

/** Extract the enacted method slug from a `/cultivation revoke [--role=<r>] <slug>` receipt line. */
export function parseEnactedSlug(receiptText: string): string | null {
  const match = ENACTED_SLUG_RE.exec(receiptText)
  return match?.[1] ?? null
}

/**
 * Consume leading `--context=`, `--work=`, and (when `allowSlug`) `--slug=` flags starting at
 * `startIndex`. Stops on `--` (consuming it) or the first non-flag / unrecognized token.
 */
export function parseCultivationFlags(
  tokens: readonly string[],
  startIndex: number,
  allowSlug: boolean,
): ParsedCultivationFlags {
  let from = startIndex
  let contextToken: string | undefined
  let workToken: string | undefined
  let explicitSlug: string | undefined
  while (from < tokens.length) {
    const flag = tokens[from]
    if (flag === undefined || flag === '') break
    if (!flag.startsWith('--')) break
    if (flag === '--') {
      from += 1
      break
    }
    if (flag.startsWith('--context=')) {
      contextToken = flag.slice('--context='.length)
      from += 1
      continue
    }
    if (flag.startsWith('--work=')) {
      workToken = flag.slice('--work='.length)
      from += 1
      continue
    }
    if (allowSlug && flag.startsWith('--slug=')) {
      explicitSlug = flag.slice('--slug='.length)
      from += 1
      continue
    }
    break
  }
  return { nextIndex: from, contextToken, workToken, explicitSlug }
}

function hasRole(role: string, roles: CultivationCodecOptions['roles']): boolean {
  if (roles === undefined) return isSafeCultivationToken(role)
  return 'has' in roles ? roles.has(role) : roles.includes(role)
}

function formatDraftFlags(
  contextToken: string | undefined,
  work: string | undefined,
  slug: string | undefined,
  options: CultivationCodecOptions,
):
  | { readonly ok: true; readonly prefix: string; readonly workText: string }
  | { readonly ok: false; readonly code: CultivationCodecErrorCode } {
  if (contextToken !== undefined && !isSafeContextToken(contextToken)) {
    return { ok: false, code: 'context-invalid' }
  }
  const workText = work?.trim() ?? ''
  if (work !== undefined && workText === '') return { ok: false, code: 'work-empty' }
  if (options.workLimit !== undefined && workText.length > options.workLimit) {
    return { ok: false, code: 'work-too-long' }
  }
  if (slug !== undefined && ((options.slugRe !== undefined && !options.slugRe.test(slug)) || !isSafeCultivationToken(slug))) {
    return { ok: false, code: 'invalid-slug' }
  }
  const flags = [
    contextToken === undefined ? '' : `--context=${contextToken}`,
    workText === '' ? '' : encodeWorkFlag(workText),
    slug === undefined ? '' : `--slug=${slug}`,
  ].filter(flag => flag !== '')
  return { ok: true, prefix: flags.length === 0 ? '' : ` ${flags.join(' ')}`, workText }
}

function validateExpectation(
  expectation: string,
): { readonly ok: true; readonly value: string } | { readonly ok: false; readonly code: CultivationCodecErrorCode } {
  const trimmed = expectation.trim()
  if (trimmed === '') return { ok: false, code: 'expectation-empty' }
  if (trimmed.length > CULTIVATION_EXPECTATION_LIMIT) return { ok: false, code: 'expectation-too-long' }
  if (trimmed.includes('::')) return { ok: false, code: 'expectation-separator' }
  return { ok: true, value: trimmed }
}

function validateDays(days: number): boolean {
  return Number.isSafeInteger(days) && days >= 1 && days <= CULTIVATION_ARCHIVE_MAX_DAYS
}

/** Encode a typed `/cultivation <subcommand> ...` command line (symmetric with `decodeCultivationCommand`). */
function resolveOptionalRoleFlag(
  rawRole: string | undefined,
  options: CultivationCodecOptions,
): { readonly ok: true; readonly flag: string } | { readonly ok: false; readonly code: 'unsafe-token' | 'unknown-role' } {
  if (rawRole === undefined || rawRole.trim() === '') return { ok: true, flag: '' }
  const role = rawRole.trim()
  if (!isSafeCultivationToken(role)) return { ok: false, code: 'unsafe-token' }
  if (!hasRole(role, options.roles)) return { ok: false, code: 'unknown-role' }
  return { ok: true, flag: ` --role=${role}` }
}

function parseRoleAndPositionals(
  args: readonly string[],
  options: CultivationCodecOptions,
): { readonly ok: true; readonly role: string | undefined; readonly positional: readonly string[] }
  | { readonly ok: false; readonly code: 'usage' }
  | { readonly ok: false; readonly code: 'unknown-role'; readonly detail: string } {
  let role: string | undefined
  const positional: string[] = []
  for (const token of args) {
    if (token.startsWith('--role=')) { role = token.slice('--role='.length); continue }
    if (token.startsWith('--')) return { ok: false, code: 'usage' }
    positional.push(token)
  }
  if (role !== undefined && !hasRole(role, options.roles)) {
    return { ok: false, code: 'unknown-role', detail: role }
  }
  return { ok: true, role, positional }
}

export function encodeCultivationCommand(
  command: CultivationCommand,
  options: CultivationCodecOptions = {},
): EncodeCultivationResult {
  switch (command.sub) {
    case 'adopt': {
      const id = command.id.trim()
      if (!isSafeCultivationToken(id)) return { ok: false, code: 'unsafe-token' }
      const roleRes = resolveOptionalRoleFlag(command.role, options)
      if (!roleRes.ok) return roleRes
      if (command.slug === undefined) return { ok: true, line: `/cultivation adopt${roleRes.flag} ${id}` }
      const slug = command.slug.trim()
      if (!isSafeCultivationToken(slug) || (options.slugRe !== undefined && !options.slugRe.test(slug))) {
        return { ok: false, code: 'invalid-slug' }
      }
      return { ok: true, line: `/cultivation adopt${roleRes.flag} ${id} as ${slug}` }
    }
    case 'reject': {
      const id = command.id.trim()
      if (!isSafeCultivationToken(id)) return { ok: false, code: 'unsafe-token' }
      const roleRes = resolveOptionalRoleFlag(command.role, options)
      if (!roleRes.ok) return roleRes
      const reason = flattenSingleLineReason(command.reason)
      if (reason === '') return { ok: false, code: 'reason-empty' }
      return { ok: true, line: `/cultivation reject${roleRes.flag} ${id} :: ${reason}` }
    }
    case 'share': {
      const id = command.id.trim()
      if (!isSafeCultivationToken(id)) return { ok: false, code: 'unsafe-token' }
      const roleRes = resolveOptionalRoleFlag(command.role, options)
      if (!roleRes.ok) return roleRes
      return { ok: true, line: `/cultivation share${roleRes.flag} ${id} ${command.publicTitle ? 'on' : 'off'}` }
    }
    case 'duty-correct': {
      const dutySessionId = command.dutySessionId.trim()
      if (!isSafeCultivationToken(dutySessionId)) return { ok: false, code: 'unsafe-token' }
      const oneLine = command.correction.replace(/\s+/g, ' ').trim()
      return { ok: true, line: `/cultivation duty-correct ${dutySessionId} :: ${oneLine}` }
    }
    case 'verify': {
      const id = command.id.trim()
      if (!isSafeCultivationToken(id)) return { ok: false, code: 'unsafe-token' }
      const roleRes = resolveOptionalRoleFlag(command.role, options)
      if (!roleRes.ok) return roleRes
      const evidence = command.evidence?.trim() ?? ''
      if (options.requireEvidence && evidence === '') return { ok: false, code: 'empty-evidence' }
      if (options.evidenceLimit !== undefined && evidence.length > options.evidenceLimit) {
        return { ok: false, code: 'evidence-too-long' }
      }
      return {
        ok: true,
        line: evidence === ''
          ? `/cultivation verify${roleRes.flag} ${id} ${command.outcome}`
          : `/cultivation verify${roleRes.flag} ${id} ${command.outcome} :: ${evidence}`,
      }
    }
    case 'revoke': {
      const slug = command.slug.trim()
      if (!isSafeCultivationToken(slug)) return { ok: false, code: 'unsafe-token' }
      if (options.slugRe !== undefined && !options.slugRe.test(slug)) return { ok: false, code: 'invalid-slug' }
      const roleRes = resolveOptionalRoleFlag(command.role, options)
      if (!roleRes.ok) return roleRes
      const parts: string[] = [`/cultivation revoke${roleRes.flag}`, slug]
      if (command.orphan === true) parts.push('--orphan')
      return { ok: true, line: parts.join(' ') }
    }
    case 'archive':
    case 'purge': {
      if (!validateDays(command.days)) return { ok: false, code: 'usage' }
      return { ok: true, line: `/cultivation ${command.sub} ${String(command.days)}` }
    }
    case 'check': {
      if (command.role === undefined || command.role.trim() === '') return { ok: true, line: '/cultivation check' }
      const role = command.role.trim()
      if (!isSafeCultivationToken(role)) return { ok: false, code: 'unsafe-token' }
      if (!hasRole(role, options.roles)) return { ok: false, code: 'unknown-role' }
      return { ok: true, line: `/cultivation check --role=${role}` }
    }
    case 'enact': {
      if (!hasRole(command.targetRole, options.roles)) return { ok: false, code: 'unknown-role' }
      const exp = validateExpectation(command.expectation)
      if (!exp.ok) return exp
      const body = command.body?.trim() ?? ''
      if (body.length > CULTIVATION_BODY_LIMIT) return { ok: false, code: 'body-too-long' }
      const flagRes = formatDraftFlags(command.contextToken, command.work, command.slug, options)
      if (!flagRes.ok) return flagRes
      const suffix = body === '' ? '' : ` :: ${body}`
      return {
        ok: true,
        line: `/cultivation enact ${command.targetRole}${flagRes.prefix} ${escapeLeadingCultivationFlags(exp.value)}${suffix}`,
      }
    }
    case 'correct':
    case 'suggest': {
      const targetRole = command.sub === 'suggest' ? command.targetRole : undefined
      if (targetRole !== undefined && !hasRole(targetRole, options.roles)) {
        return { ok: false, code: 'unknown-role' }
      }
      const exp = validateExpectation(command.expectation)
      if (!exp.ok) return exp
      const body = command.body.trim()
      if (body.length > CULTIVATION_BODY_LIMIT) return { ok: false, code: 'body-too-long' }
      const flagRes = formatDraftFlags(command.contextToken, command.work, undefined, options)
      if (!flagRes.ok) return flagRes
      if (body === '' && command.contextToken === undefined && flagRes.workText === '') {
        return { ok: false, code: 'body-empty' }
      }
      const head = targetRole === undefined ? command.sub : `${command.sub} ${targetRole}`
      return {
        ok: true,
        line: `/cultivation ${head}${flagRes.prefix} ${escapeLeadingCultivationFlags(exp.value)} :: ${body}`,
      }
    }
  }
}

function decodeWorkToken(
  workToken: string | undefined,
  workLimit: number | undefined,
): { readonly ok: true; readonly work?: string } | { readonly ok: false; readonly code: PlainErrorCode } {
  if (workToken === undefined) return { ok: true }
  if (workToken === '') return { ok: false, code: 'work-empty' }
  let decoded: string
  try {
    decoded = decodeURIComponent(workToken)
  } catch {
    return { ok: false, code: 'work-malformed' }
  }
  const trimmed = decoded.trim()
  if (trimmed === '') return { ok: false, code: 'work-empty' }
  if (workLimit !== undefined && trimmed.length > workLimit) return { ok: false, code: 'work-too-long' }
  return { ok: true, work: trimmed }
}

function decodeDraftFields(
  tokens: readonly string[],
  nextIndex: number,
  body: string,
  contextToken: string | undefined,
  workToken: string | undefined,
  workLimit: number | undefined,
):
  | { readonly ok: true; readonly expectation: string; readonly work?: string }
  | { readonly ok: false; readonly code: PlainErrorCode } {
  const expectation = tokens.slice(nextIndex).join(' ').trim()
  if (expectation === '') return { ok: false, code: 'expectation-empty' }
  if (expectation.length > CULTIVATION_EXPECTATION_LIMIT) return { ok: false, code: 'expectation-too-long' }
  if (body.length > CULTIVATION_BODY_LIMIT) return { ok: false, code: 'body-too-long' }
  if (contextToken !== undefined && !isSafeContextToken(contextToken)) return { ok: false, code: 'context-invalid' }
  const workRes = decodeWorkToken(workToken, workLimit)
  if (!workRes.ok) return workRes
  return workRes.work === undefined
    ? { ok: true, expectation }
    : { ok: true, expectation, work: workRes.work }
}

/**
 * Decode either a full `/cultivation <subcommand> ...` line or raw command arguments (`<subcommand> ...`).
 */
export function decodeCultivationCommand(
  rawInput: string,
  options: CultivationCodecOptions = {},
): DecodeCultivationResult {
  const trimmed = rawInput.trim()
  const withoutPrefix = trimmed.startsWith('/cultivation ')
    ? trimmed.slice('/cultivation '.length)
    : trimmed === '/cultivation' ? '' : trimmed
  const { head, body } = splitCultivationBody(withoutPrefix)
  const tokens = head.split(/\s+/).filter(token => token !== '')
  const sub = tokens[0] ?? ''

  switch (sub) {
    case 'correct':
    case 'suggest': {
      const isSuggest = sub === 'suggest'
      const targetRole = isSuggest ? tokens[1] : undefined
      if (isSuggest && (targetRole === undefined || !hasRole(targetRole, options.roles))) {
        return { ok: false, code: 'usage', ...(targetRole === undefined ? {} : { detail: targetRole }) }
      }
      const { nextIndex, contextToken, workToken } = parseCultivationFlags(tokens, isSuggest ? 2 : 1, false)
      const draft = decodeDraftFields(tokens, nextIndex, body, contextToken, workToken, options.workLimit)
      if (!draft.ok) return draft
      if (body === '' && contextToken === undefined && draft.work === undefined) {
        return { ok: false, code: 'body-empty' }
      }
      if (isSuggest) {
        return {
          ok: true,
          command: {
            sub: 'suggest',
            targetRole: targetRole ?? '',
            expectation: draft.expectation,
            body,
            ...(contextToken === undefined ? {} : { contextToken }),
            ...(draft.work === undefined ? {} : { work: draft.work }),
          },
        }
      }
      return {
        ok: true,
        command: {
          sub: 'correct',
          expectation: draft.expectation,
          body,
          ...(contextToken === undefined ? {} : { contextToken }),
          ...(draft.work === undefined ? {} : { work: draft.work }),
        },
      }
    }
    case 'enact': {
      const targetRole = tokens[1]
      if (targetRole === undefined || !hasRole(targetRole, options.roles)) {
        return { ok: false, code: 'unknown-role', detail: targetRole ?? '' }
      }
      const { nextIndex, contextToken, workToken, explicitSlug } = parseCultivationFlags(tokens, 2, true)
      if (explicitSlug !== undefined) {
        const badSlug = options.slugRe !== undefined && !options.slugRe.test(explicitSlug)
        if (badSlug || !isSafeCultivationToken(explicitSlug)) {
          return { ok: false, code: 'invalid-slug', detail: explicitSlug }
        }
      }
      const draft = decodeDraftFields(tokens, nextIndex, body, contextToken, workToken, options.workLimit)
      if (!draft.ok) return draft
      return {
        ok: true,
        command: {
          sub: 'enact',
          targetRole,
          expectation: draft.expectation,
          ...(body === '' ? {} : { body }),
          ...(contextToken === undefined ? {} : { contextToken }),
          ...(draft.work === undefined ? {} : { work: draft.work }),
          ...(explicitSlug === undefined ? {} : { slug: explicitSlug }),
        },
      }
    }
    case 'adopt': {
      const parsed = parseRoleAndPositionals(tokens.slice(1), options)
      if (!parsed.ok) return parsed
      const { role, positional } = parsed
      const id = positional[0]
      if (id === undefined || !isSafeCultivationToken(id)) return { ok: false, code: 'usage' }
      const rest = positional.slice(1)
      if (rest.length === 0) {
        return { ok: true, command: { sub: 'adopt', id, ...(role === undefined ? {} : { role }) } }
      }
      if (rest.length === 2 && rest[0] === 'as' && (rest[1] ?? '') !== '') {
        const slug = String(rest[1])
        if (!isSafeCultivationToken(slug) || (options.slugRe !== undefined && !options.slugRe.test(slug))) {
          return { ok: false, code: 'invalid-slug', detail: slug }
        }
        return { ok: true, command: { sub: 'adopt', id, slug, ...(role === undefined ? {} : { role }) } }
      }
      return { ok: false, code: 'usage' }
    }
    case 'reject': {
      const parsed = parseRoleAndPositionals(tokens.slice(1), options)
      if (!parsed.ok) return parsed
      const { role, positional } = parsed
      const id = positional[0]
      if (positional.length !== 1 || id === undefined || !isSafeCultivationToken(id)) return { ok: false, code: 'usage' }
      const reason = flattenSingleLineReason(body)
      if (reason === '') return { ok: false, code: 'reason-empty' }
      return { ok: true, command: { sub: 'reject', id, reason, ...(role === undefined ? {} : { role }) } }
    }
    case 'verify': {
      const parsed = parseRoleAndPositionals(tokens.slice(1), options)
      if (!parsed.ok) return parsed
      const { role, positional } = parsed
      const id = positional[0]
      const outcome = positional[1]
      if (positional.length !== 2 || id === undefined || !isSafeCultivationToken(id) || (outcome !== 'pass' && outcome !== 'fail')) {
        return { ok: false, code: 'usage' }
      }
      const evidence = body.trim()
      if (options.requireEvidence && evidence === '') return { ok: false, code: 'empty-evidence' }
      if (options.evidenceLimit !== undefined && evidence.length > options.evidenceLimit) {
        return { ok: false, code: 'evidence-too-long' }
      }
      return {
        ok: true,
        command: {
          sub: 'verify',
          id,
          outcome,
          ...(evidence === '' ? {} : { evidence }),
          ...(role === undefined ? {} : { role }),
        },
      }
    }
    case 'revoke': {
      let orphan = false
      let role: string | undefined
      let slug: string | undefined
      for (const token of tokens.slice(1)) {
        if (token === '--orphan') { orphan = true; continue }
        if (token.startsWith('--role=')) { role = token.slice('--role='.length); continue }
        if (token.startsWith('--') || slug !== undefined) return { ok: false, code: 'usage' }
        slug = token
      }
      if (slug === undefined) return { ok: false, code: 'usage' }
      if (role !== undefined && !hasRole(role, options.roles)) {
        return { ok: false, code: 'unknown-role', detail: role }
      }
      if (!isSafeCultivationToken(slug) || (options.slugRe !== undefined && !options.slugRe.test(slug))) {
        return { ok: false, code: 'invalid-slug', detail: slug }
      }
      return {
        ok: true,
        command: {
          sub: 'revoke',
          slug,
          ...(role === undefined ? {} : { role }),
          ...(orphan ? { orphan: true } : {}),
        },
      }
    }
    case 'share': {
      const parsed = parseRoleAndPositionals(tokens.slice(1), options)
      if (!parsed.ok) return parsed
      const { role, positional } = parsed
      const id = positional[0]
      const mode = positional[1]
      if (positional.length !== 2 || id === undefined || !isSafeCultivationToken(id) || (mode !== 'on' && mode !== 'off')) {
        return { ok: false, code: 'usage' }
      }
      return { ok: true, command: { sub: 'share', id, publicTitle: mode === 'on', ...(role === undefined ? {} : { role }) } }
    }
    case 'duty-correct': {
      const dutySessionId = tokens[1]
      if (tokens.length !== 2 || dutySessionId === undefined || !isSafeCultivationToken(dutySessionId)) {
        return { ok: false, code: 'usage' }
      }
      return { ok: true, command: { sub: 'duty-correct', dutySessionId, correction: body.replace(/\s+/g, ' ').trim() } }
    }
    case 'archive':
    case 'purge': {
      if (tokens.length !== 2) return { ok: false, code: 'usage' }
      const days = Number(tokens[1])
      if (!validateDays(days)) return { ok: false, code: 'usage' }
      return { ok: true, command: { sub, days } }
    }
    case 'check': {
      let role: string | undefined
      for (const token of tokens.slice(1)) {
        if (token.startsWith('--role=')) { role = token.slice('--role='.length); continue }
        return { ok: false, code: 'usage' }
      }
      if (role !== undefined && !hasRole(role, options.roles)) {
        return { ok: false, code: 'unknown-role', detail: role }
      }
      return { ok: true, command: { sub: 'check', ...(role === undefined ? {} : { role }) } }
    }
    default:
      return { ok: false, code: 'unknown-subcommand', detail: sub }
  }
}
