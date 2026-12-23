/**
 * Pure runtime-agnostic path & guard token normalization + host-path sanitization helpers.
 * Zero `node:*` imports so both `src/lib/`, `src/host/`, and browser-bundled callers stay `src-layering` clean.
 */

const INVISIBLE_AND_BIDI_RE = /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu
const INVISIBLE_AND_BIDI_TEST_RE = /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/u
const DANGEROUS_BIDI_RE = /[\u202a-\u202e\u2066-\u2069]/u

/**
 * Split a filesystem path into non-empty, non-`.` segments using the platform's separator set.
 * POSIX only treats `/` as a separator (a backslash is a legal filename character); win32 treats both.
 */
export function splitPathSegments(value: string, platform: string): readonly string[] {
  const separator = platform === 'win32' ? /[\\/]/u : /\//u
  return value.split(separator).filter(part => part !== '' && part !== '.')
}

/** Strip invisible zero-width and Unicode bidirectional override characters from a guard input token. */
export function stripInvisibleAndBidi(value: string): string {
  return value.replace(INVISIBLE_AND_BIDI_RE, '')
}

/** Whether `value` contains invisible zero-width or Unicode bidirectional control characters. */
export function hasInvisibleOrBidiChars(value: string): boolean {
  return INVISIBLE_AND_BIDI_TEST_RE.test(value)
}

/** Whether `value` contains explicit Unicode bidi formatting/override characters (e.g. U+202E RTL override). */
export function hasDangerousBidiChars(value: string): boolean {
  return DANGEROUS_BIDI_RE.test(value)
}

/**
 * Canonicalize an identifier or path segment across fullwidth NFKC variants, Unicode combining marks,
 * invisible characters, and bidi override markers.
 */
export function canonicalizeGuardToken(value: string): string {
  return stripInvisibleAndBidi(value).normalize('NFKD').replace(/\p{M}+/gu, '').normalize('NFKC')
}

// Double-escaped ASCII escapes keep TS AST string literal text free of CJK/fullwidth chars (R2).
const STOP_CLASS = '\\s\'"()\\uff08\\uff09:\\uff1a,\\uff0c\\u3002'
const REDACT_STOP_CLASS = `${STOP_CLASS};\\uff1b<>`
const HOST_ROOTS = '(?:Users|home|root|Volumes|private\\/(?:tmp|var)|tmp|var\\/(?:folders|tmp)|etc)'
const URL_SHIELD = '(https?:\\/\\/[^\\s\'"()\\uff08\\uff09<>]+)'

import { RUN_BUNDLE_DIR, RUN_BUNDLE_DIR_RE } from './run-bundle-paths.ts'

const ANCHOR_QUOTED_COMPANY_RE = new RegExp(`(['"])\\/[^'"\\n]*\\/${RUN_BUNDLE_DIR_RE}\\/`, 'g')
const ANCHOR_POSIX_COMPANY_RE = new RegExp(
  `${URL_SHIELD}|\\/[^${STOP_CLASS}]*\\/${RUN_BUNDLE_DIR_RE}\\/`,
  'g',
)
const ANCHOR_QUOTED_METHODS_RE = /(['"])\/[^'"\n]*\/company\/methods\//g
const ANCHOR_POSIX_METHODS_RE = new RegExp(
  `${URL_SHIELD}|\\/[^${STOP_CLASS}]*\\/company\\/methods\\/`,
  'g',
)
const ANCHOR_WIN_COMPANY_RE = new RegExp(
  `[A-Za-z]:\\\\[^${STOP_CLASS}]*\\\\${RUN_BUNDLE_DIR_RE}\\\\([^${STOP_CLASS}]*)`,
  'g',
)
const ANCHOR_WIN_METHODS_RE = new RegExp(
  `[A-Za-z]:\\\\[^${STOP_CLASS}]*\\\\company\\\\methods\\\\([^${STOP_CLASS}]*)`,
  'g',
)
const QUOTED_HOST_PATH_RE = new RegExp(
  `${URL_SHIELD}|(['"])(?:\\/${HOST_ROOTS}\\/|[A-Za-z]:\\\\)[^'"\n]+\\2`,
  'gi',
)
const POSIX_HOST_PATH_RE = new RegExp(
  `${URL_SHIELD}|(?:(?<=file:\\/\\/)|(?<![A-Za-z0-9_.\\-/]))\\/${HOST_ROOTS}\\/[^${REDACT_STOP_CLASS}]+`,
  'gi',
)
const WIN_HOST_PATH_RE = new RegExp(
  `${URL_SHIELD}|(?<![A-Za-z0-9_\\\\])[A-Za-z]:\\\\[^${REDACT_STOP_CLASS}]+`,
  'g',
)

/**
 * Redact host absolute paths while preserving workspace-relative `.dsh-company/` and `company/methods/`
 * anchors (for both POSIX `/` and Windows `\` separators), HTTP/HTTPS URLs, and slash commands.
 */
export function sanitizeHostPath(text: string): string {
  return text
    .replace(ANCHOR_QUOTED_COMPANY_RE, (_m, quote: string) => `${quote}${RUN_BUNDLE_DIR}/`)
    .replace(ANCHOR_POSIX_COMPANY_RE, (_m, url: string | undefined) => (url !== undefined ? url : `${RUN_BUNDLE_DIR}/`))
    .replace(ANCHOR_QUOTED_METHODS_RE, (_m, quote: string) => `${quote}company/methods/`)
    .replace(ANCHOR_POSIX_METHODS_RE, (_m, url: string | undefined) => (url !== undefined ? url : 'company/methods/'))
    .replace(ANCHOR_WIN_COMPANY_RE, (_m, tail: string) => `${RUN_BUNDLE_DIR}/${tail.replaceAll('\\', '/')}`)
    .replace(ANCHOR_WIN_METHODS_RE, (_m, tail: string) => `company/methods/${tail.replaceAll('\\', '/')}`)
    .replace(QUOTED_HOST_PATH_RE, (_m, url: string | undefined, quote: string | undefined) => (
      url !== undefined ? url : `${quote ?? ''}<host-path>${quote ?? ''}`
    ))
    .replace(POSIX_HOST_PATH_RE, (_m, url: string | undefined) => (url !== undefined ? url : '<host-path>'))
    .replace(WIN_HOST_PATH_RE, (_m, url: string | undefined) => (url !== undefined ? url : '<host-path>'))
}

/**
 * BUG-945：`path.relative()` 的结果是否越出 base。
 * 只认 `..` 本身或 `../` / `..\\` 开头的段——`..notes.md` 是界内的合法名字，不是越界。
 * （旧写法 `rel.startsWith('..')` 会把界内 `..foo` 误判成 outside。）
 */
export function isRelativeEscape(rel: string): boolean {
  return rel === '..' || rel.startsWith('../') || rel.startsWith('..\\')
}
