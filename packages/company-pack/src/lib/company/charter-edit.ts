/**
 * Narrow, fail-closed in-place patchers for company.md top-level scalars and
 * single-line policy-lines.md entries with verbatim CAS (expectedRawLine).
 *
 * Pure browser-safe module (zero Node built-ins, zero CJK literals):
 * - Never builds a general Markdown AST writer;
 * - Preserves comments, blank lines, and body prose byte-for-byte;
 * - Refuses multi-line indented policy clauses and stale CAS edits cleanly.
 */
import {
  LEGACY_CHARTER_KEY_MAP,
  detectComplexPolicyLabels,
  parseCompanyCharter,
  parseFrontmatterScalars,
  parsePolicyLinesWithMeta,
  scanDocumentDetailed,
} from './charter-docs.ts'

export const COMPANY_CHARTER_RPC_CHANNEL = '/company-charter'

export interface CompanyIdentityPatch {
  readonly company?: string | undefined
  readonly productType?: string | undefined
  readonly timeZone?: string | undefined
  readonly clearSample?: boolean | undefined
}

export type CharterPatchErrorCode = 'invalid-input' | 'unanchored' | 'roundtrip-failed'

export type CharterPatchResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly code: CharterPatchErrorCode }

export interface PolicyLineCasPatch {
  readonly label: string
  readonly expectedRawLine: string
  readonly nextDetail: string
}

export type PolicyPatchErrorCode = 'invalid-input' | 'complex-clause' | 'stale-cas' | 'ambiguous' | 'roundtrip-failed'

export type PolicyPatchResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly code: PolicyPatchErrorCode }

const FULLWIDTH_COLON = String.fromCharCode(0xff1a)
const POLICY_BULLET_CAPTURE_RE = new RegExp(`^([-*]\\s+\\*\\*([^*]+)\\*\\*\\s*(?:[:${FULLWIDTH_COLON}]\\s*)?)(.+)$`)
const TRAILING_COLON_RE = new RegExp(`[:${FULLWIDTH_COLON}]\\s*$`)
const OUTER_COLON_RE = new RegExp(`^\\s*[:${FULLWIDTH_COLON}]`)
const LEGACY_LINE_RE = new RegExp(`^([^:#>\\s][^:${FULLWIDTH_COLON}\\r\\n]*)(\\s*[:${FULLWIDTH_COLON}]\\s*)(.*)$`)
const CONTROL_CHAR_RE = /[\r\n\u0000]/

const u = (...codes: readonly number[]): string => String.fromCharCode(...codes)

const LEGACY_INSERT_KEY: Readonly<Record<'company' | 'productType' | 'timeZone' | 'sample', string>> = {
  company: u(0x516c, 0x53f8, 0x540d),
  productType: u(0x4ea7, 0x54c1, 0x7c7b, 0x578b),
  timeZone: u(0x65f6, 0x533a),
  sample: u(0x6837, 0x4f8b),
}

function parseStrictPolicyBullet(rawLine: string): { readonly prefix: string; readonly label: string } | null {
  if (rawLine.startsWith('  ') || rawLine.startsWith('\t')) return null
  const trimmed = rawLine.trim()
  if (trimmed === '' || trimmed.startsWith('>') || trimmed.startsWith('#')) return null
  const match = POLICY_BULLET_CAPTURE_RE.exec(trimmed)
  if (match === null) return null
  const prefix = match[1] ?? ''
  const rawLabel = (match[2] ?? '').trim()
  const hasInnerColon = TRAILING_COLON_RE.test(rawLabel)
  const firstBold = trimmed.indexOf('**')
  const secondBold = trimmed.indexOf('**', firstBold + 2)
  const betweenRaw = secondBold >= 0 ? trimmed.slice(secondBold + 2) : ''
  const hasOuterColon = OUTER_COLON_RE.test(betweenRaw)
  if (!hasInnerColon && !hasOuterColon) return null
  const label = rawLabel.replace(TRAILING_COLON_RE, '').trim()
  if (label === '') return null
  return { prefix, label }
}

function formatYamlScalar(value: string): string {
  if (value === '') return "''"
  const needsQuote = /^[\s#\-?:,[\]{}&*!|>'"%@`]|[\s]$|:\s|\s#|"|'/.test(value)
    || /^(true|false|yes|no|null|~)$/i.test(value)
  return needsQuote ? JSON.stringify(value) : value
}

function hasInvalidControlChars(value: string | undefined): boolean {
  return value !== undefined && CONTROL_CHAR_RE.test(value)
}

/**
 * Extract verbatim raw source lines for single-line, non-complex top-level policy bullets
 * (map of `label -> rawLine`). Multi-line clauses with indented sub-lines are omitted so
 * callers degrade cleanly instead of offering unsafe inline edits.
 */
export function extractPolicyRawLines(markdown: string | null | undefined): Readonly<Record<string, string>> {
  const result: Record<string, string> = {}
  if (typeof markdown !== 'string' || markdown.trim() === '') return result
  const complex = detectComplexPolicyLabels(markdown)
  const counts = new Map<string, number>()
  const firstLine = new Map<string, string>()
  const scan = scanDocumentDetailed(markdown)
  for (const entry of scan.lines) {
    if (!entry.structural) continue
    const parsed = parseStrictPolicyBullet(entry.text)
    if (parsed === null || complex.has(parsed.label)) continue
    counts.set(parsed.label, (counts.get(parsed.label) ?? 0) + 1)
    if (!firstLine.has(parsed.label)) firstLine.set(parsed.label, entry.text)
  }
  for (const [label, line] of firstLine) {
    if (counts.get(label) === 1) result[label] = line
  }
  return result
}

/**
 * Narrowly replace top-level scalar values (`company` / `productType` / `timeZone` / `sample`)
 * in `company.md`, preserving comments and body prose byte-for-byte. Fails closed if the
 * document cannot be anchored or fails strict round-trip parsing.
 */
export function patchCompanyIdentityScalars(rawMarkdown: string, patch: CompanyIdentityPatch): CharterPatchResult {
  if (typeof rawMarkdown !== 'string' || rawMarkdown.trim() === '') {
    return { ok: false, code: 'unanchored' }
  }
  if (
    hasInvalidControlChars(patch.company)
    || hasInvalidControlChars(patch.productType)
    || hasInvalidControlChars(patch.timeZone)
  ) {
    return { ok: false, code: 'invalid-input' }
  }
  const existing = parseCompanyCharter(rawMarkdown)
  if (existing === null) return { ok: false, code: 'unanchored' }

  const desired: Partial<Record<'company' | 'productType' | 'timeZone' | 'sample', string>> = {}
  if (patch.company !== undefined) {
    const trimmed = patch.company.trim()
    if (trimmed === '') return { ok: false, code: 'invalid-input' }
    desired.company = trimmed
  }
  if (patch.productType !== undefined) desired.productType = patch.productType.trim()
  if (patch.timeZone !== undefined) desired.timeZone = patch.timeZone.trim()
  if (patch.clearSample === true) desired.sample = 'false'
  const desiredEntries = Object.entries(desired) as Array<['company' | 'productType' | 'timeZone' | 'sample', string]>
  if (desiredEntries.length === 0) return { ok: false, code: 'invalid-input' }

  const eol = rawMarkdown.includes('\r\n') ? '\r\n' : '\n'
  const lines = rawMarkdown.split(/\r?\n/)
  const fm = parseFrontmatterScalars(rawMarkdown.trimStart(), { allowLooseKeys: true, strictScalar: true })
  let nextText: string

  if (fm.present) {
    const openIdx = lines.findIndex(line => line.trim() === '---')
    let closeIdx = -1
    for (let i = openIdx + 1; i < lines.length; i += 1) {
      if (lines[i]?.trim() === '---') {
        closeIdx = i
        break
      }
    }
    if (openIdx < 0 || closeIdx <= openIdx) return { ok: false, code: 'unanchored' }
    const replaced = new Set<string>()
    const nextLines = [...lines]
    for (let i = openIdx + 1; i < closeIdx; i += 1) {
      const line = nextLines[i] ?? ''
      if (line.startsWith(' ') || line.startsWith('\t')) continue
      const colonIdx = line.indexOf(':')
      if (colonIdx <= 0) continue
      const key = line.slice(0, colonIdx).trim()
      if ((key === 'company' || key === 'productType' || key === 'timeZone' || key === 'sample') && key in desired && !replaced.has(key)) {
        const val = desired[key]
        if (val !== undefined) {
          nextLines[i] = `${key}: ${key === 'sample' ? val : formatYamlScalar(val)}`
          replaced.add(key)
        }
      }
    }
    const insertions: string[] = []
    for (const [key, val] of desiredEntries) {
      if (!replaced.has(key)) {
        insertions.push(`${key}: ${key === 'sample' ? val : formatYamlScalar(val)}`)
      }
    }
    if (insertions.length > 0) {
      nextLines.splice(closeIdx, 0, ...insertions)
    }
    nextText = nextLines.join(eol)
  } else {
    const scan = scanDocumentDetailed(rawMarkdown)
    const nextLines = [...lines]
    const replaced = new Set<string>()
    let lastAnchorIdx = -1
    let usesCjkKeys = false
    for (let i = 0; i < scan.lines.length; i += 1) {
      const entry = scan.lines[i]
      if (entry === undefined || !entry.structural) continue
      const trimmed = entry.text.trim()
      if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('>') || trimmed.startsWith('-') || trimmed.startsWith('*')) {
        continue
      }
      const match = LEGACY_LINE_RE.exec(trimmed)
      if (match === null) continue
      const rawKey = (match[1] ?? '').trim()
      const mapped = LEGACY_CHARTER_KEY_MAP.get(rawKey)
      if (mapped === undefined || mapped === 'productName') continue
      const field = mapped
      if (/[^\x00-\x7f]/.test(rawKey)) usesCjkKeys = true
      lastAnchorIdx = i
      if (field in desired && !replaced.has(field)) {
        const val = desired[field]
        if (val !== undefined) {
          const sep = match[2] ?? ': '
          nextLines[i] = `${rawKey}${sep}${field === 'sample' ? val : formatYamlScalar(val)}`
          replaced.add(field)
        }
      }
    }
    if (lastAnchorIdx < 0) return { ok: false, code: 'unanchored' }
    const insertions: string[] = []
    for (const [field, val] of desiredEntries) {
      if (!replaced.has(field)) {
        const keyLabel = usesCjkKeys ? LEGACY_INSERT_KEY[field] : field
        insertions.push(`${keyLabel}: ${field === 'sample' ? val : formatYamlScalar(val)}`)
      }
    }
    if (insertions.length > 0) {
      nextLines.splice(lastAnchorIdx + 1, 0, ...insertions)
    }
    nextText = nextLines.join(eol)
  }

  const reparsed = parseCompanyCharter(nextText)
  if (reparsed === null) return { ok: false, code: 'roundtrip-failed' }
  if (desired.company !== undefined && reparsed.company !== desired.company) return { ok: false, code: 'roundtrip-failed' }
  if (desired.productType !== undefined && reparsed.productType !== desired.productType) return { ok: false, code: 'roundtrip-failed' }
  if (desired.timeZone !== undefined && reparsed.timeZone !== desired.timeZone) return { ok: false, code: 'roundtrip-failed' }
  if (patch.clearSample === true && reparsed.isSample) return { ok: false, code: 'roundtrip-failed' }
  return { ok: true, text: nextText }
}

/**
 * Replace the detail segment of one single-line top-level bullet in `policy-lines.md`
 * using verbatim CAS (`expectedRawLine`). Refuses complex multi-line clauses and stale edits.
 */
export function patchPolicyLineCas(rawMarkdown: string, input: PolicyLineCasPatch): PolicyPatchResult {
  if (typeof rawMarkdown !== 'string' || rawMarkdown.trim() === '') {
    return { ok: false, code: 'stale-cas' }
  }
  const label = input.label.trim()
  const nextDetail = input.nextDetail.trim()
  if (
    label === ''
    || nextDetail === ''
    || input.expectedRawLine === ''
    || CONTROL_CHAR_RE.test(label)
    || CONTROL_CHAR_RE.test(nextDetail)
    || CONTROL_CHAR_RE.test(input.expectedRawLine)
  ) {
    return { ok: false, code: 'invalid-input' }
  }
  const complexLabels = detectComplexPolicyLabels(rawMarkdown)
  if (complexLabels.has(label)) {
    return { ok: false, code: 'complex-clause' }
  }
  const eol = rawMarkdown.includes('\r\n') ? '\r\n' : '\n'
  const lines = rawMarkdown.split(/\r?\n/)
  const scan = scanDocumentDetailed(rawMarkdown)
  const matches: number[] = []
  for (let i = 0; i < scan.lines.length; i += 1) {
    const entry = scan.lines[i]
    if (entry === undefined || !entry.structural) continue
    if (entry.text === input.expectedRawLine) matches.push(i)
  }
  if (matches.length === 0) return { ok: false, code: 'stale-cas' }
  if (matches.length > 1) return { ok: false, code: 'ambiguous' }
  const targetIdx = matches[0]
  if (targetIdx === undefined) return { ok: false, code: 'stale-cas' }
  const rawTarget = lines[targetIdx] ?? ''
  if (rawTarget.startsWith('  ') || rawTarget.startsWith('\t')) {
    return { ok: false, code: 'complex-clause' }
  }
  const parsedTarget = parseStrictPolicyBullet(rawTarget)
  if (parsedTarget === null) return { ok: false, code: 'invalid-input' }
  if (complexLabels.has(parsedTarget.label)) {
    return { ok: false, code: 'complex-clause' }
  }
  if (parsedTarget.label !== label) {
    return { ok: false, code: 'invalid-input' }
  }
  const nextLine = `${parsedTarget.prefix}${nextDetail}`
  const expectedNormalizedDetail = nextDetail.replace(/\*\*([^*]+)\*\*/g, '$1').trim()
  const singleReparsed = parsePolicyLinesWithMeta(nextLine)
  const singleItem = singleReparsed.items[0]
  if (
    singleReparsed.truncated
    || singleReparsed.items.length !== 1
    || singleItem === undefined
    || singleItem.label !== label
    || singleItem.detail !== expectedNormalizedDetail
  ) {
    return { ok: false, code: 'roundtrip-failed' }
  }
  const nextLines = [...lines]
  nextLines[targetIdx] = nextLine
  const nextText = nextLines.join(eol)
  const reparsed = parsePolicyLinesWithMeta(nextText)
  const updated = reparsed.items.find(item => item.label === label)
  if (!reparsed.truncated && (updated === undefined || updated.detail !== expectedNormalizedDetail)) {
    return { ok: false, code: 'roundtrip-failed' }
  }
  if (reparsed.truncated && updated !== undefined && updated.detail !== expectedNormalizedDetail) {
    return { ok: false, code: 'roundtrip-failed' }
  }
  return { ok: true, text: nextText }
}
