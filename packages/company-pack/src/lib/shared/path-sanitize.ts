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
const STOP_CLASS = '\\s\\x00-\\x1f\'"()\\uff08\\uff09:\\uff1a,\\uff0c\\u3002'
// BUG-1157：分号不作停止符（彩色 ls/日志里 `;34m` 可能嵌在路径段中；ESC 控制字符已由 `\x00-\x1f` 终止）。
const REDACT_STOP_CLASS = `${STOP_CLASS}<>`
const HOST_ROOTS = '(?:Users|home|root|Volumes|private\\/(?:tmp|var)|tmp|var\\/(?:folders|tmp|log|lib)|opt|usr|srv|etc)'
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
  `${URL_SHIELD}|((?:file:\\/\\/)?)\\/${HOST_ROOTS}\\/[^${REDACT_STOP_CLASS}]+`,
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
/** URL 内 userinfo（`user:pass@`）脱敏——保留主机与路径，不把口令带进模型可见面。 */
function cleanShieldedUrl(url: string): string {
  return url.replace(/^(https?:\/\/)[^\s/?#@]+@/i, '$1<redacted>@')
}

export function sanitizeHostPath(text: string): string {
  return text
    .replace(/\\\/(Users|home|opt|etc|var)\//g, '/$1/')
    .replace(ANCHOR_QUOTED_COMPANY_RE, (_m, quote: string) => `${quote}${RUN_BUNDLE_DIR}/`)
    .replace(ANCHOR_POSIX_COMPANY_RE, (_m, url: string | undefined) => (url !== undefined ? cleanShieldedUrl(url) : `${RUN_BUNDLE_DIR}/`))
    .replace(ANCHOR_QUOTED_METHODS_RE, (_m, quote: string) => `${quote}company/methods/`)
    .replace(ANCHOR_POSIX_METHODS_RE, (_m, url: string | undefined) => (url !== undefined ? cleanShieldedUrl(url) : 'company/methods/'))
    .replace(ANCHOR_WIN_COMPANY_RE, (_m, tail: string) => `${RUN_BUNDLE_DIR}/${tail.replaceAll('\\', '/')}`)
    .replace(ANCHOR_WIN_METHODS_RE, (_m, tail: string) => `company/methods/${tail.replaceAll('\\', '/')}`)
    .replace(QUOTED_HOST_PATH_RE, (_m, url: string | undefined, quote: string | undefined) => (
      url !== undefined ? cleanShieldedUrl(url) : `${quote ?? ''}<host-path>${quote ?? ''}`
    ))
    .replace(POSIX_HOST_PATH_RE, (_m, url: string | undefined, scheme: string | undefined) => (
      url !== undefined ? cleanShieldedUrl(url) : `${scheme ?? ''}<host-path>`
    ))
    .replace(WIN_HOST_PATH_RE, (_m, url: string | undefined) => (url !== undefined ? cleanShieldedUrl(url) : '<host-path>'))
}

const CRED_URL_USERINFO_RE = /([a-z][a-z0-9+.-]*:\/\/)[^\s/?#"'<>@]+@/gi
const CRED_BEARER_RE = /\b(Bearer\s+)[^\s\"'<>]{8,}/gi
const CRED_BASIC_RE = /\b(Basic\s+)(?=[A-Za-z0-9+/=_-]*[0-9+/=])[A-Za-z0-9+/=_-]{6,}/g
const CRED_PREFIX_TOKEN_RE = /\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{12,}|npm_[A-Za-z0-9]{16,})\b/g
const CRED_ENV_ASSIGN_RE = /((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password|passwd|_authToken))\s*=\s*)[^\s"',;}\]]{3,}/gi
const CRED_JSON_ASSIGN_RE = /((?:password|passwd|secret|token|api[_-]?key|_authToken)\s*:\s*)"[^"\r\n]{3,}"/gi

/**
 * 模型可见文本的凭据脱敏（BUG-1158，纯函数零依赖）：URL userinfo、Bearer/Basic、常见密钥前缀、
 * `token=`/`_authToken=` 赋值与 JSON 口令字段。与路径脱敏分离，供工具输出与宿主日志共用。
 */
export function redactCredentialsInText(text: string): string {
  return text
    .replace(CRED_URL_USERINFO_RE, '$1<redacted>@')
    .replace(CRED_BEARER_RE, '$1<redacted>')
    .replace(CRED_BASIC_RE, '$1<redacted>')
    .replace(CRED_PREFIX_TOKEN_RE, '<redacted>')
    .replace(CRED_ENV_ASSIGN_RE, '$1<redacted>')
    .replace(CRED_JSON_ASSIGN_RE, '$1"<redacted>"')
}

/**
 * BUG-945：`path.relative()` 的结果是否越出 base。
 * 只认 `..` 本身或 `../` / `..\\` 开头的段——`..notes.md` 是界内的合法名字，不是越界。
 * （旧写法 `rel.startsWith('..')` 会把界内 `..foo` 误判成 outside。）
 */
export function isRelativeEscape(rel: string): boolean {
  return rel === '..' || rel.startsWith('../') || rel.startsWith('..\\')
}
