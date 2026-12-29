/**
 * Pure motion close-out helpers shared by `close_motion` host tool and tests (R4 Wave 3).
 *
 * Zero Node builtins, zero CJK in error messages, zero cross-subdomain `src/lib/` imports.
 * Derives terminal result vocabulary directly from `META_RESULTS` (single source of truth).
 */
import { META_RESULTS, isMotionLedgerHeaderLine } from './deliverables-catalog.ts'

export type MotionMetaResult = (typeof META_RESULTS)[number]
export type TerminalMotionResult = Exclude<MotionMetaResult, 'in-progress'>

export const TERMINAL_MOTION_RESULTS: readonly TerminalMotionResult[] = META_RESULTS.filter(
  (value): value is TerminalMotionResult => value !== 'in-progress',
)

const TERMINAL_SET: ReadonlySet<string> = new Set(TERMINAL_MOTION_RESULTS)

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/u
const PLACEHOLDER_TO_FILL_RE = /\bto-fill\b/iu
const PLACEHOLDER_ANGLE_RE = /<[^>\n]+>/u
const LEDGER_CANONICAL_HEADER = '| slug | date | type | participants | wallClock | deliverable | summary |'
const LEDGER_SEPARATOR = '|---|---|---|---|---|---|---|'

export function isTerminalMotionResult(value: string): value is TerminalMotionResult {
  return TERMINAL_SET.has(value)
}

export function isIsoCalendarDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value)
  if (match === null) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return (
    parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day
  )
}

function hasPlaceholderToken(text: string): boolean {
  return PLACEHOLDER_TO_FILL_RE.test(text) || PLACEHOLDER_ANGLE_RE.test(text)
}

export interface ValidatedCloseMotionArgs {
  readonly ok: true
  readonly slug: string
  readonly result: TerminalMotionResult
  readonly participants: string
  readonly summary: string
  readonly closed: string
  readonly wallClock: string | undefined
  readonly archive: boolean
}

export interface InvalidCloseMotionArgs {
  readonly ok: false
  readonly errorCode:
    | 'INVALID_ARGS'
    | 'INVALID_SLUG'
    | 'INVALID_RESULT'
    | 'INVALID_PARTICIPANTS'
    | 'INVALID_SUMMARY'
    | 'INVALID_CLOSED_DATE'
    | 'INVALID_WALL_CLOCK'
  readonly reason: string
}

/** Validate raw `close_motion` arguments without any I/O or silent defaults on required close-out fields. */
export function validateCloseMotionArgs(
  raw: unknown,
  defaultClosedDate: string,
  isValidSlug: (slug: string) => boolean,
): ValidatedCloseMotionArgs | InvalidCloseMotionArgs {
  if (raw === null || typeof raw !== 'object') {
    return { ok: false, errorCode: 'INVALID_ARGS', reason: 'close_motion arguments must be an object.' }
  }
  const input = raw as {
    readonly slug?: unknown
    readonly result?: unknown
    readonly participants?: unknown
    readonly summary?: unknown
    readonly closed?: unknown
    readonly wallClock?: unknown
    readonly archive?: unknown
  }
  const slug = typeof input.slug === 'string' ? input.slug.trim() : ''
  if (!isValidSlug(slug)) {
    return { ok: false, errorCode: 'INVALID_SLUG', reason: 'slug must be a valid lowercase-hyphen deliverable slug.' }
  }
  const resultRaw = typeof input.result === 'string' ? input.result.trim() : ''
  if (!isTerminalMotionResult(resultRaw)) {
    return {
      ok: false,
      errorCode: 'INVALID_RESULT',
      reason: `result must be a terminal status (${TERMINAL_MOTION_RESULTS.join(' | ')}).`,
    }
  }
  const participantsRaw = typeof input.participants === 'string' ? input.participants.trim() : ''
  if (participantsRaw === '' || /[\r\n]/u.test(participantsRaw) || hasPlaceholderToken(participantsRaw)) {
    return {
      ok: false,
      errorCode: 'INVALID_PARTICIPANTS',
      reason: 'participants must be a non-empty single line without template placeholders.',
    }
  }
  const summaryRaw = typeof input.summary === 'string' ? input.summary.replace(/[\r\n]+/gu, ' ').trim() : ''
  if (summaryRaw === '' || hasPlaceholderToken(summaryRaw)) {
    return {
      ok: false,
      errorCode: 'INVALID_SUMMARY',
      reason: 'summary must be a non-empty conclusion without template placeholders.',
    }
  }
  const closedRaw = input.closed === undefined ? defaultClosedDate : (typeof input.closed === 'string' ? input.closed.trim() : '')
  if (!isIsoCalendarDate(closedRaw)) {
    return { ok: false, errorCode: 'INVALID_CLOSED_DATE', reason: 'closed must be a valid YYYY-MM-DD calendar date.' }
  }
  let wallClock: string | undefined
  if (input.wallClock !== undefined) {
    const candidate = typeof input.wallClock === 'string' ? input.wallClock.trim() : ''
    if (candidate === '' || /[\r\n]/u.test(candidate) || hasPlaceholderToken(candidate)) {
      return {
        ok: false,
        errorCode: 'INVALID_WALL_CLOCK',
        reason: 'wallClock must be a non-empty single line without template placeholders.',
      }
    }
    wallClock = candidate
  }
  return {
    ok: true,
    slug,
    result: resultRaw,
    participants: participantsRaw,
    summary: summaryRaw,
    closed: closedRaw,
    wallClock,
    archive: input.archive === true,
  }
}

/** Read a single flat `field: value` line from `meta.md`, ignoring blank values. */
export function extractMetaField(metaText: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const re = new RegExp(`^${escaped}:[ \\t]*(.*)$`, 'mu')
  const match = re.exec(metaText)
  if (match === null) return undefined
  const value = (match[1] ?? '').trim()
  return value === '' ? undefined : value
}

export interface MotionMetaCloseFields {
  readonly result: TerminalMotionResult
  readonly participants: string
  readonly closed: string
  readonly summary: string
  readonly wallClock?: string | undefined
}

/**
 * Update close-out fields in `meta.md` while preserving all non-updated header fields and trailing notes verbatim.
 */
export function updateMotionMetaText(existingMeta: string, fields: MotionMetaCloseFields): string {
  const lines = existingMeta.replace(/\r\n/gu, '\n').split('\n')
  const updates = new Map<string, string>([
    ['result', fields.result],
    ['participants', fields.participants],
    ['closed', fields.closed],
    ['summary', fields.summary],
  ])
  if (fields.wallClock !== undefined) {
    updates.set('wallClock', fields.wallClock)
  }

  const seen = new Set<string>()
  const output: string[] = []
  let lastHeaderIndex = -1

  for (const line of lines) {
    const match = /^([A-Za-z][A-Za-z0-9_-]*):[ \t]*.*$/u.exec(line)
    if (match !== null) {
      const key = match[1] ?? ''
      lastHeaderIndex = output.length
      if (updates.has(key)) {
        if (!seen.has(key)) {
          seen.add(key)
          output.push(`${key}: ${updates.get(key) ?? ''}`)
        }
        continue
      }
      if (key === 'wallClock') seen.add('wallClock')
    }
    output.push(line)
  }

  const missing: string[] = []
  for (const [key, value] of updates.entries()) {
    if (!seen.has(key)) missing.push(`${key}: ${value}`)
  }
  if (!seen.has('wallClock') && !updates.has('wallClock')) {
    missing.push('wallClock: untracked')
  }

  if (missing.length > 0) {
    const insertAt = lastHeaderIndex >= 0 ? lastHeaderIndex + 1 : 0
    output.splice(insertAt, 0, ...missing)
  }

  // Collapse trailing blank lines down to a single newline terminator.
  while (output.length > 0 && output[output.length - 1] === '') {
    output.pop()
  }
  return `${output.join('\n')}\n`
}

export interface MotionLedgerRowInput {
  readonly slug: string
  readonly date: string
  readonly type: string
  readonly participants: string
  readonly wallClock: string
  readonly deliverable: string
  readonly summary: string
}

function escapeLedgerCell(value: string): string {
  return value.replace(/[\r\n]+/gu, ' ').replaceAll('|', '\\|').trim()
}

function formatLedgerRow(row: MotionLedgerRowInput): string {
  return `| ${[
    row.slug,
    row.date,
    row.type,
    row.participants,
    row.wallClock,
    row.deliverable,
    row.summary,
  ].map(escapeLedgerCell).join(' | ')} |`
}

function firstCellOfRow(line: string): string | undefined {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return undefined
  const body = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed
  const cellEnd = body.indexOf('|')
  if (cellEnd === -1) return undefined
  return body.slice(0, cellEnd).trim()
}

/**
 * Append or replace a motion row by `slug` in `kb/motion-ledger.md` using the canonical 7-column GFM header.
 */
export function upsertMotionLedgerRow(existingLedger: string | undefined, row: MotionLedgerRowInput): string {
  const formatted = formatLedgerRow(row)
  if (existingLedger === undefined || existingLedger.trim() === '') {
    return `${LEDGER_CANONICAL_HEADER}\n${LEDGER_SEPARATOR}\n${formatted}\n`
  }
  const normalized = existingLedger.replace(/\r\n/gu, '\n')
  const lines = normalized.split('\n')
  let headerIdx = -1
  let separatorIdx = -1
  let lastTableIdx = -1

  for (const [idx, line] of lines.entries()) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('|')) continue
    if (headerIdx === -1) {
      if (isMotionLedgerHeaderLine(trimmed)) {
        headerIdx = idx
        lastTableIdx = idx
      }
      continue
    }
    if (separatorIdx === -1 && /^\|(?:\s*:?-+:?\s*\|)+$/u.test(trimmed)) {
      separatorIdx = idx
      lastTableIdx = idx
      continue
    }
    lastTableIdx = idx
    if (firstCellOfRow(trimmed) === row.slug) {
      lines[idx] = formatted
      while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
      return `${lines.join('\n')}\n`
    }
  }

  if (headerIdx === -1) {
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
    return `${lines.join('\n')}\n\n${LEDGER_CANONICAL_HEADER}\n${LEDGER_SEPARATOR}\n${formatted}\n`
  }

  const insertAt = lastTableIdx + 1
  if (separatorIdx === -1) {
    lines.splice(insertAt, 0, LEDGER_SEPARATOR, formatted)
  } else {
    lines.splice(insertAt, 0, formatted)
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return `${lines.join('\n')}\n`
}
