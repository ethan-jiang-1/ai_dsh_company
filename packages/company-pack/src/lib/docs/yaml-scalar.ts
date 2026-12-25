/**
 * YAML 标量解析：去成对引号、去行尾 ` #` 注释。
 *
 * 产品类型字段允许 `productType: "business-software" # 默认` 这类合法 YAML 写法；`/req check` 与
 * bootstrap 必须同口径解析（2026-11-11 BUG-062/063 的共用落点；red-team E16 的 C2/C3）。
 * 坏引号（未闭合 / 闭合后仍有尾巴）不静默折成好值（BUG-368）：结构化版本报 `problem`，
 * 旧的 `yamlScalar` 按「未声明」返回空串，调用方再决定拒绝还是回退。
 */
export type YamlScalarProblem = 'unbalanced-quote' | 'trailing-after-quote' | 'invalid-escape'

export interface YamlScalarRead {
  readonly value: string
  readonly problem: YamlScalarProblem | null
}

const SIMPLE_ESCAPES: ReadonlyMap<string, string> = new Map([
  ['0', '\0'],
  ['a', '\u0007'],
  ['b', '\b'],
  ['t', '\t'],
  ['n', '\n'],
  ['v', '\v'],
  ['f', '\f'],
  ['r', '\r'],
  ['e', '\u001b'],
  [' ', ' '],
  ['"', '"'],
  ['/', '/'],
  ['\\', '\\'],
])

/** 找闭合引号（双引号支持 `\"`；单引号支持 `''` 成对转义）；找不到返回 -1。 */
function closingQuoteIndex(value: string, quote: '"' | "'"): number {
  for (let index = 1; index < value.length; index += 1) {
    const char = value[index]
    // 双引号里反斜杠转义任意下一个字符（`\"` / `\\`），避免把合法反斜杠值判成未闭合（BUG-368 复审）。
    if (quote === '"' && char === '\\') { index += 1; continue }
    if (quote === "'" && char === "'" && value[index + 1] === "'") { index += 1; continue }
    if (char === quote) return index
  }
  return -1
}

function unescapeQuotedScalar(inner: string, quote: '"' | "'"): { readonly ok: true; readonly value: string } | { readonly ok: false } {
  if (quote === "'") return { ok: true, value: inner.replaceAll("''", "'") }
  let out = ''
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner.charAt(i)
    if (ch !== '\\') { out += ch; continue }
    // `closingQuoteIndex` always skips `\` + next char, so `i + 1 < inner.length` is guaranteed.
    const next = inner.charAt(i + 1)
    const simple = SIMPLE_ESCAPES.get(next)
    if (simple !== undefined) {
      out += simple
      i += 1
      continue
    }
    // BUG-1074：按 YAML 1.2 解码 \xXX / \uXXXX / \UXXXXXXXX；未知或截断转义一律报 invalid-escape。
    const hexLen = next === 'x' ? 2 : next === 'u' ? 4 : next === 'U' ? 8 : 0
    if (hexLen === 0) return { ok: false }
    const hex = inner.slice(i + 2, i + 2 + hexLen)
    if (hex.length !== hexLen || !/^[0-9a-fA-F]+$/u.test(hex)) return { ok: false }
    const codePoint = Number.parseInt(hex, 16)
    if (codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) return { ok: false }
    out += String.fromCodePoint(codePoint)
    i += 1 + hexLen
  }
  return { ok: true, value: out }
}

/**
 * 解析标量并保留问题（BUG-368 / BUG-1041 / BUG-1074）：反转义引号串、支持行首 `#` 与 `[ \t]#` 注释，
 * 未闭合引号 / 闭合后带非注释尾巴（含 `"foo"#bar`）/ 非法转义都算坏形状。
 * @param raw - `key:` 后的原始值。
 * @returns 解析值与问题代号（合法时 null）。
 */
export function yamlScalarOrProblem(raw: string): YamlScalarRead {
  const value = raw.trim()
  if (value === '' || value.startsWith('#')) return { value: '', problem: null }
  const quote = value[0]
  if (quote === '"' || quote === "'") {
    const end = closingQuoteIndex(value, quote)
    if (end === -1) return { value, problem: 'unbalanced-quote' }
    const afterRaw = value.slice(end + 1)
    const rest = afterRaw.trim()
    const unescaped = unescapeQuotedScalar(value.slice(1, end), quote)
    if (!unescaped.ok) return { value, problem: 'invalid-escape' }
    if (rest !== '' && !(rest.startsWith('#') && /^[ \t]/.test(afterRaw))) {
      return { value: unescaped.value, problem: 'trailing-after-quote' }
    }
    return { value: unescaped.value, problem: null }
  }
  const comment = /[ \t]#/.exec(value)
  return { value: (comment === null ? value : value.slice(0, comment.index)).trim(), problem: null }
}

/**
 * 解析 YAML 标量（宽松版，坏引号按「未声明」返回空串）。
 * @param raw - `key:` 后的原始值。
 * @returns 解析值。
 */
export function yamlScalar(raw: string): string {
  const read = yamlScalarOrProblem(raw)
  return read.problem === null ? read.value : ''
}

/**
 * BUG-1162：把单行自由文本编码为 YAML 标量，保证 `yamlScalarOrProblem` 读回逐字相同。
 * 简单安全值保持裸写（可读性）；含 `#` / 块标量指示符 / 引号 / 控制字符等一律双引号转义。
 */
/** 必须转义的码点：C0/C1 控制字符与 YAML 行分隔符 U+2028/U+2029（否则 parseFrontmatterScalars 的 `.` 读不回 / 写盘守卫拒绝）。 */
function unsafeScalarCodePoint(cp: number): boolean {
  return cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || cp === 0x2028 || cp === 0x2029
}

export function encodeYamlScalar(value: string): string {
  let hasUnsafe = false
  for (const ch of value) {
    if (unsafeScalarCodePoint(Number(ch.codePointAt(0)))) { hasUnsafe = true; break }
  }
  if (!hasUnsafe && /^[A-Za-z0-9_./()\u4e00-\u9fff][^\n\r#:]*$/.test(value) && value === value.trim() && !value.includes(' #')) {
    return value
  }
  let out = '"'
  for (const ch of value) {
    const cp = Number(ch.codePointAt(0))
    if (ch === '\\') out += '\\\\'
    else if (ch === '"') out += '\\"'
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (cp === 0x2028 || cp === 0x2029) out += `\\u${cp.toString(16).padStart(4, '0')}`
    else if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) out += `\\x${cp.toString(16).padStart(2, '0')}`
    else if (cp > 0xffff) out += `\\U${cp.toString(16).padStart(8, '0')}`
    else out += ch
  }
  return `${out}"`
}
