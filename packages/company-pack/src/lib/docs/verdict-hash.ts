/**
 * Pure runtime-agnostic quality-loop `verdict-r<N>.md` body normalization & header helpers.
 * Parity: identical trailing-whitespace normalization to `tools/lib/company/quality-loop.mjs`.
 */

const HEADER_RE = /^<!--\s*quality-loop:\s*(.+?)\s*-->\s*$/u
const HASH_RE = /^body-sha256=(.+)$/u
const HASH_TOKEN_RE = /body-sha256=\S+/u

export interface SplitVerdictResult {
  readonly lines: string[]
  readonly index: number
  readonly header: string
  readonly fields: Readonly<Record<string, string>>
  readonly body: string
}

/** Normalize verdict body text by stripping trailing whitespace (excluding trailing EOF newlines). */
export function normalizeVerdictBody(text: string): string {
  return String(text ?? '').replace(/\s+$/u, '')
}

/** Parse verdict file into header line index, fields, and verbatim body text after header. */
export function splitVerdictText(text: string): SplitVerdictResult {
  const source = String(text ?? '')
  const lines = source.split('\n')
  const index = lines.findIndex(line => HEADER_RE.test(line.trim()))
  if (index < 0) {
    throw new Error('Missing quality-loop header comment line (`<!-- quality-loop: ... body-sha256=... -->`).')
  }
  const header = lines[index]!
  const match = HEADER_RE.exec(header.trim())
  const fields: Record<string, string> = {}
  if (match?.[1] !== undefined) {
    for (const chunk of match[1].split(/\s+/)) {
      const eq = chunk.indexOf('=')
      if (eq > 0) fields[chunk.slice(0, eq)] = chunk.slice(eq + 1)
    }
  }
  return { lines, index, header, fields, body: lines.slice(index + 1).join('\n') }
}

/** Recompute `body-sha256` from normalized body using `hashNormalized` and update only that header token. */
export function fixVerdictText(
  text: string,
  hashNormalized: (normalizedBody: string) => string,
): { readonly text: string; readonly hash: string } {
  const { lines, index, header, body } = splitVerdictText(text)
  if (!HASH_TOKEN_RE.test(header)) {
    throw new Error('Missing `body-sha256=` field in quality-loop header line.')
  }
  const hash = hashNormalized(normalizeVerdictBody(body))
  lines[index] = header.replace(HASH_TOKEN_RE, `body-sha256=${hash}`)
  return { text: lines.join('\n'), hash }
}

/** Verify whether the header `body-sha256` matches the normalized verdict body hash. */
export function checkVerdictText(
  text: string,
  hashNormalized: (normalizedBody: string) => string,
): {
  readonly ok: boolean
  readonly actual: string | null
  readonly expected: string
} {
  const { header, body } = splitVerdictText(text)
  const match = HEADER_RE.exec(header.trim())
  const chunk = match?.[1]?.split(/\s+/).find(token => token.startsWith('body-sha256=')) ?? ''
  const actual = HASH_RE.exec(chunk)?.[1] ?? null
  const expected = hashNormalized(normalizeVerdictBody(body))
  return { ok: actual === expected, actual, expected }
}
