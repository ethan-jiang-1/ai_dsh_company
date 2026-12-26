/**
 * Pure runtime-agnostic quality-loop `verdict-r<N>.md` body normalization & header helpers.
 * Parity: strips trailing whitespace identically to audit verdict hashing.
 *
 * Header parsing boundary (BUG-682 / BUG-705): the **only** parse surface is the field region
 * captured by `HEADER_RE` (`<!-- quality-loop: <region> -->`). Fields are whitespace-separated
 * `k=v`; `body-sha256` may carry an empty value (`body-sha256=` / `body-sha256= -->`); duplicated
 * keys keep their **first** value for check/audit, while `fixVerdictText` normalizes any repeated
 * `body-sha256=` to exactly one token. Never scan the raw line with `\S+` — that eats `-->`.
 *
 * This file is the canonical implementation; two boundary twins stay in lockstep via the three-parser
 * parity case in `tests/…/quality-loop.spec.ts` (**仓库内，不随包分发**). The twins are
 * `tools/lib/company/quality-loop.ts` (audit side; also **仓库内，不随包分发**) and
 * `presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs` (shipped pure-JS script).
 */

const HEADER_RE = /^<!--\s*quality-loop:\s*(.+?)\s*-->\s*$/u
const FIELD_SPLIT_RE = /\s+/u

/** Header field name carrying the normalized-body sha256. */
export const BODY_SHA256_FIELD = 'body-sha256'
/** Optional header field name carrying the reviewed artifact's raw UTF-8 sha256. */
export const ARTIFACT_SHA256_FIELD = 'artifact-sha256'
/** Shared GFM row matcher for `quality-loop/brief.md` artifact path (ZH `产物路径` or EN `Artifact path` / `Artifact`). */
export const BRIEF_ARTIFACT_PATH_RE = /^\|\s*(?:\u4ea7\u7269\u8def\u5f84|artifact(?:\s+path)?)\s*\|\s*`?([^|`\n]+?)`?\s*(?:\||$)/miu

export interface SplitVerdictResult {
  readonly lines: string[]
  readonly index: number
  readonly header: string
  readonly region: string
  readonly fields: Readonly<Record<string, string>>
  /** BUG-1163：头行之前的全部内容（未 trim；空串 = 头行在第 0 行）。 */
  readonly preamble: string
  readonly body: string
}

/**
 * BUG-1163：body-sha256 覆盖域 = preamble + 头行之后正文；无 preamble（index 0）时与旧口径逐字节相同。
 * 有 preamble 时用 `[index, preamble, body]` 的 JSON 编码：把 body 前缀搬到 preamble 后拼接串不再相同，
 * 单行空串 preamble 与「头行在第 0 行」也可区分（旧版 `${preamble}\n${body}` 两者都相等）。
 */
export function hashedVerdictText(split: Pick<SplitVerdictResult, 'index' | 'preamble' | 'body'>): string {
  return split.index === 0 ? split.body : JSON.stringify([split.index, split.preamble, split.body])
}

/** Normalize verdict body text by stripping trailing whitespace (excluding trailing EOF newlines). */
export function normalizeVerdictBody(text: string): string {
  return text.replace(/\s+$/u, '')
}

/** Captured field region of a quality-loop header line; `null` when the line is not a header. */
function headerRegion(line: string): string | null {
  const match = HEADER_RE.exec(line.trim())
  const region = match?.[1]
  if (region === undefined || region.includes('-->')) return null
  return region
}

/** Ordered field chunks of a region (whitespace-separated; empty chunks dropped, empty values kept). */
function headerChunks(region: string): string[] {
  return region.split(FIELD_SPLIT_RE).filter(chunk => chunk !== '')
}

/** First-wins `k=v` field map of a captured region (duplicated keys keep their first value). */
function fieldsOfRegion(region: string): Readonly<Record<string, string>> {
  const fields: Record<string, string> = {}
  for (const chunk of headerChunks(region)) {
    const eq = chunk.indexOf('=')
    if (eq <= 0) continue
    const key = chunk.slice(0, eq)
    if (!Object.hasOwn(fields, key)) fields[key] = chunk.slice(eq + 1)
  }
  return fields
}

/**
 * Parse one physical line as a quality-loop header.
 * @param line - Raw line (leading/trailing whitespace tolerated).
 * @returns First-wins `k=v` fields, or `null` when the line is not a header comment.
 */
export function parseVerdictHeaderLine(line: string): Readonly<Record<string, string>> | null {
  const region = headerRegion(line)
  return region === null ? null : fieldsOfRegion(region)
}

/**
 * Index of the first quality-loop header line.
 * @param lines - Verdict file split on `\n`.
 * @returns 0-based line index, or -1 when no header exists.
 */
export function findVerdictHeaderIndex(lines: readonly string[]): number {
  return lines.findIndex(line => headerRegion(line) !== null)
}

/**
 * Header `body-sha256` value, first occurrence only.
 * @param fields - Parsed header fields (first-wins map).
 * @returns Hex digest, or `null` when the field is missing or still an empty placeholder.
 */
export function verdictBodySha256(fields: Readonly<Record<string, string>>): string | null {
  const value = fields[BODY_SHA256_FIELD]
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * Optional header `artifact-sha256` value, first occurrence only.
 * @param fields - Parsed header fields (first-wins map).
 * @returns Hex digest, or `null` when absent or empty (legacy verdicts exempt).
 */
export function verdictArtifactSha256(fields: Readonly<Record<string, string>>): string | null {
  const value = fields[ARTIFACT_SHA256_FIELD]
  return typeof value === 'string' && value !== '' ? value : null
}

/** Parse verdict file into header line index, fields, and verbatim body text after header. */
export function splitVerdictText(text: string): SplitVerdictResult {
  const lines = text.split('\n')
  const index = findVerdictHeaderIndex(lines)
  if (index < 0) {
    throw new Error('Missing quality-loop header comment line (`<!-- quality-loop: ... body-sha256=... -->`).')
  }
  const header = lines[index] as string
  const region = headerRegion(header) as string
  return {
    lines,
    index,
    header,
    region,
    fields: fieldsOfRegion(region),
    preamble: lines.slice(0, index).join('\n'),
    body: lines.slice(index + 1).join('\n'),
  }
}

/**
 * Recompute `body-sha256` from the normalized body and rebuild the header line as
 * `<!-- quality-loop: <fields> -->`; every non-`body-sha256` field and the body stay byte-identical.
 * Duplicated `body-sha256=` tokens collapse into the first position (audit reads the first value).
 * @param text - Full verdict file text.
 * @param hashNormalized - Hasher over the already-normalized body text.
 * @returns Rewritten text plus the digest written into the header.
 */
export function fixVerdictText(
  text: string,
  hashNormalized: (normalizedBody: string) => string,
  options?: { readonly artifactSha256?: string | undefined },
): { readonly text: string; readonly hash: string } {
  const split = splitVerdictText(text)
  const { lines, index, header, region } = split
  const hash = hashNormalized(normalizeVerdictBody(hashedVerdictText(split)))
  const artifactHash = options?.artifactSha256?.trim()
  const next: string[] = []
  let filled = false
  let filledArtifact = false
  for (const chunk of headerChunks(region)) {
    const eq = chunk.indexOf('=')
    const key = eq > 0 ? chunk.slice(0, eq) : ''
    if (key === BODY_SHA256_FIELD) {
      if (filled) continue
      next.push(`${BODY_SHA256_FIELD}=${hash}`)
      filled = true
      continue
    }
    if (artifactHash !== undefined && artifactHash !== '' && key === ARTIFACT_SHA256_FIELD) {
      if (filledArtifact) continue
      next.push(`${ARTIFACT_SHA256_FIELD}=${artifactHash}`)
      filledArtifact = true
      continue
    }
    next.push(chunk)
  }
  if (!filled) throw new Error('Missing `body-sha256=` field in quality-loop header line.')
  if (artifactHash !== undefined && artifactHash !== '' && !filledArtifact) {
    next.push(`${ARTIFACT_SHA256_FIELD}=${artifactHash}`)
  }
  const eol = header.endsWith('\r') ? '\r' : ''
  lines[index] = `<!-- quality-loop: ${next.join(' ')} -->${eol}`
  return { text: lines.join('\n'), hash }
}

export interface CheckVerdictResult {
  readonly ok: boolean
  readonly actual: string | null
  readonly expected: string
  readonly artifactOk?: boolean
  readonly actualArtifact?: string | null
  readonly expectedArtifact?: string
}

/** Verify whether the header `body-sha256` (and optional `artifact-sha256` when present) matches. */
export function checkVerdictText(
  text: string,
  hashNormalized: (normalizedBody: string) => string,
  options?: { readonly artifactSha256?: string | undefined },
): CheckVerdictResult {
  const split = splitVerdictText(text)
  const actual = verdictBodySha256(split.fields)
  const expected = hashNormalized(normalizeVerdictBody(hashedVerdictText(split)))
  const bodyOk = actual === expected
  const expectedArtifact = options?.artifactSha256?.trim() ?? ''
  if (expectedArtifact === '') {
    return { ok: bodyOk, actual, expected }
  }
  const actualArtifact = verdictArtifactSha256(split.fields)
  const artifactOk = actualArtifact === null ? true : actualArtifact === expectedArtifact
  return {
    ok: bodyOk && artifactOk,
    actual,
    expected,
    artifactOk,
    actualArtifact,
    expectedArtifact,
  }
}
