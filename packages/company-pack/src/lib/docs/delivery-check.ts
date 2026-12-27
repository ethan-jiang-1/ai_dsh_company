/**
 * 交付模式规则解析与文档/section 校验（纯逻辑，零 node:fs、零 CJK 字面量；`/delivery check` 与 `prd-gate` 共用）。
 *
 * 返回结构化 `problems`（BUG-421 + R2 CJK 棘轮 = 0），由 host 命令层统一格式化中英文文案。
 */
import { scanDocumentDetailed, sectionStructuralText, splitTableRow } from './markdown-shape.ts'
import { metaScalarField } from './requirements-check.ts'

export interface DeliveryDocument {
  readonly file?: string
  readonly owner?: string
  readonly template?: string
}

export interface DeliveryRules {
  readonly deliveryMode?: string
  readonly documents?: Record<string, DeliveryDocument>
  readonly requiredSections?: Record<string, string[]>
}

export type DeliveryFileLookup =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'missing' }
  | { readonly kind: 'unsafe'; readonly reason: string }

export type DeliveryProblem =
  | { readonly code: 'bad-file'; readonly key: string; readonly value: string }
  | { readonly code: 'unsafe'; readonly key: string; readonly file: string; readonly reason: string }
  | { readonly code: 'missing'; readonly key: string; readonly file: string }
  | { readonly code: 'missing-section'; readonly key: string; readonly file: string; readonly needle: string }

export interface DeliveryCheckResult {
  readonly ok: boolean
  readonly problems: readonly DeliveryProblem[]
  readonly unsafePaths: readonly { readonly file: string; readonly reason: string }[]
  readonly docs: number
  readonly sections: number
}

/**
 * BUG-930：`deliveryMode` 的标量语法问题（坏引号等）是「已声明但非法」，不得当未声明回落 productized。
 * Returns the scalar problem message, or null when the field is absent/valid.
 */
export function deliveryModeScalarProblem(text: string | undefined): string | null {
  const field = metaScalarField(text, 'deliveryMode')
  return field.declared && field.problem !== null ? field.problem : null
}

/** 读 `deliveryMode:` 行；缺省/占位符 = `'productized'`（与 `/req check`、`/delivery check` 同口径）。 */
export function parseDeliveryMode(text: string | undefined): string {
  const field = metaScalarField(text, 'deliveryMode')
  if (!field.declared || field.problem !== null) return 'productized'
  const value = field.value.trim()
  if (value === '' || (value.startsWith('<') && value.endsWith('>'))) return 'productized'
  return value
}

/** 解析 `delivery-rules.json` 文本；非法 JSON/非对象返回 null。 */
export function parseDeliveryRulesJson(rulesText: string): DeliveryRules | null {
  try {
    const parsed: unknown = JSON.parse(rulesText)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    return parsed
  } catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error
    return null
  }
}

/**
 * 必填小节是否以**结构**出现（BUG-373）：围栏/HTML 注释里的模板样例不算。
 * `## x` → 结构标题；`| a | b |` → 结构表行的前缀匹配；其它 → 结构行包含。
 */
export function hasStructuralSection(text: string, needle: string): boolean {
  const wanted = needle.trim()
  const heading = /^(#{1,6})\s+(.*)$/.exec(wanted)
  if (heading !== null) return sectionStructuralText(text, heading[2] ?? '', (heading[1] ?? '##').length) !== undefined
  const scan = scanDocumentDetailed(text)
  if (wanted.startsWith('|')) {
    const cells = splitTableRow(wanted)
    return scan.lines.some((line) => {
      if (!line.structural || !line.text.trim().startsWith('|')) return false
      const row = splitTableRow(line.text)
      return cells.length <= row.length && cells.every((cell, index) => row[index] === cell)
    })
  }
  return scan.lines.some(line => line.structural && line.text.includes(wanted))
}

/** `drafts/` 下的相对路径：拒绝 `..`/空段/反斜杠与绝对路径（BUG-915）。 */
function isSafeDraftRel(file: string): boolean {
  if (!file.startsWith('drafts/') || file.includes('\\')) return false
  return file.split('/').every(seg => seg !== '' && seg !== '.' && seg !== '..')
}

/** 按 `delivery-rules.json` 校验交付文档是否在场及必填 section 是否结构出现。 */
export function validateDeliveryRules(
  rules: DeliveryRules,
  readDraft: (rel: string) => DeliveryFileLookup,
): DeliveryCheckResult {
  const problems: DeliveryProblem[] = []
  const unsafePaths: Array<{ readonly file: string; readonly reason: string }> = []
  let docs = 0
  let sections = 0
  const documents: Readonly<Record<string, { readonly file?: unknown } | null | undefined>> = rules.documents ?? {}
  for (const [key, doc] of Object.entries(documents)) {
    // BUG-914：doc 不是对象（null/字符串…）时给结构化 bad-file，不抛 TypeError。
    if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) {
      problems.push({ code: 'bad-file', key, value: String(doc) })
      continue
    }
    const file = doc.file
    // BUG-915：drafts/ 前缀不够——拒绝 .. 段 / 空段 / 反斜杠（`drafts/../../kb/company.md` 曾穿过）。
    if (typeof file !== 'string' || !isSafeDraftRel(file)) {
      problems.push({ code: 'bad-file', key, value: String(file) })
      continue
    }
    const read = readDraft(file)
    if (read.kind === 'unsafe') {
      unsafePaths.push({ file, reason: read.reason })
      problems.push({ code: 'unsafe', key, file, reason: read.reason })
      continue
    }
    if (read.kind === 'missing') {
      problems.push({ code: 'missing', key, file })
      continue
    }
    docs += 1
    const rawNeedles = rules.requiredSections !== undefined && Object.hasOwn(rules.requiredSections, key)
      ? rules.requiredSections[key]
      : undefined
    const needles = Array.isArray(rawNeedles) ? rawNeedles.filter((item): item is string => typeof item === 'string') : []
    for (const needle of needles) {
      sections += 1
      if (!hasStructuralSection(read.text, needle)) {
        problems.push({ code: 'missing-section', key, file, needle })
      }
    }
  }
  return { ok: problems.length === 0, problems, unsafePaths, docs, sections }
}
