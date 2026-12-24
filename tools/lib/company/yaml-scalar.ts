/**
 * YAML 标量解析的 tools 孪生（BUG-1142；与 `packages/company-pack/src/lib/docs/yaml-scalar.ts` 同判据，
 * 由 tests/tools/meta-shape-parity.spec.ts 对拍）：去成对引号、去行尾 ` #` 注释；
 * 坏引号（未闭合 / 闭合后仍有尾巴 / 非法转义）保留原文并上报 problem（BUG-1068/1074）。
 */
export type YamlScalarProblem = 'unbalanced-quote' | 'trailing-after-quote' | 'invalid-escape'

export interface YamlScalarRead {
  readonly value: string
  readonly problem: YamlScalarProblem | null
}

const SIMPLE_ESCAPES: ReadonlyMap<string, string> = new Map([
  ['0', '\0'], ['a', '\u0007'], ['b', '\b'], ['t', '\t'], ['n', '\n'], ['v', '\v'], ['f', '\f'],
  ['r', '\r'], ['e', '\u001b'], [' ', ' '], ['"', '"'], ['/', '/'], ['\\', '\\'],
])

function closingQuoteIndex(value: string, quote: '"' | "'"): number {
  for (let index = 1; index < value.length; index += 1) {
    const char = value[index]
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
    const next = inner.charAt(i + 1)
    const simple = SIMPLE_ESCAPES.get(next)
    if (simple !== undefined) { out += simple; i += 1; continue }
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

/** 解析标量并保留问题（同 TS `yamlScalarOrProblem`）。 */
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
