/**
 * 模型可见人格段的体量与稳定性守卫（维 6 · 上下文卫生）。
 *
 * 只看会进入模型上下文的字段：`persona` 的 `prefix:` 与 `plan-mode` 的 `section:`。
 * YAML 其余注释与 `!!js` 配置不进模型，不计入（否则会把注释体量误当成常驻 token）。
 *
 * - 体量：prefix 字节的唯一权威是 `checks/gates/handbook-budget.ts` 的 persona-budget 棘轮
 *   （先瘦身再收紧）。本模块不再立第二本 prefix 账，只守 plan-mode `section` 不超过 PLAN_SECTION_MAX_BYTES。
 * - 稳定性：prefix 里不得出现每轮会变化的字符串（日期/时刻/UUID/模板插值），否则每轮都会击穿前缀 KV 缓存。
 */

export const PLAN_SECTION_MAX_BYTES = 1536

/** 每轮变化字符串的探测：ISO 日期、HH:MM:SS 时刻、UUID、JS 模板插值。 */
const PER_TURN_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['date', /\b\d{4}-\d{2}-\d{2}\b/],
  ['time', /\b\d{2}:\d{2}:\d{2}\b/],
  ['uuid', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i],
  ['template', /\$\{[^}]*\}/],
]

/**
 * 提取 YAML 中 `<key>: |` 块标量的正文（按缩进边界截取，不解析整份 YAML）。
 * 与 DSH 的 `!!js` 标签兼容：只读文本，不做语义解析。
 */
export function blockScalar(yamlText: string, key: 'prefix' | 'section'): string {
  const lines = yamlText.split('\n')
  const header = new RegExp(`^(\\s*)${key}:\\s*\\|[-+]?\\s*$`)
  const start = lines.findIndex(line => header.test(line))
  if (start < 0) return ''
  const indent = (lines[start] ?? '').search(/\S/)
  const body: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (line.trim() === '') {
      body.push('')
      continue
    }
    const lead = line.search(/\S/)
    if (lead <= indent) break
    body.push(line)
  }
  return body.join('\n').replace(/\n+$/, '')
}

/** 返回命中的每轮变化字符串类别（空数组 = 稳定）。 */
export function perTurnVariableHits(text: string): string[] {
  return PER_TURN_PATTERNS.filter(([, re]) => re.test(text)).map(([name]) => name)
}

export interface PersonaBudgetViolation {
  readonly rule: 'section-bytes' | 'per-turn-variable'
  readonly detail: string
}

/** 单份 preset 的全部违规（无违规 = []）。prefix 字节不在此处判。 */
export function personaBudgetViolations(yamlText: string): PersonaBudgetViolation[] {
  const violations: PersonaBudgetViolation[] = []
  const prefix = blockScalar(yamlText, 'prefix')
  const section = blockScalar(yamlText, 'section')
  const sectionBytes = Buffer.byteLength(section)
  if (sectionBytes > PLAN_SECTION_MAX_BYTES) {
    violations.push({ rule: 'section-bytes', detail: `section ${String(sectionBytes)}B > ${String(PLAN_SECTION_MAX_BYTES)}B` })
  }
  const variable = perTurnVariableHits(prefix)
  if (variable.length > 0) {
    violations.push({ rule: 'per-turn-variable', detail: `prefix 含每轮变化字符串：${variable.join(', ')}` })
  }
  return violations
}
