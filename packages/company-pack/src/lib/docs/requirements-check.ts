/**
 * 需求编号/层/追溯校验（A5 纯逻辑；`/req check` 的判据唯一家）。
 *
 * 为什么需要它：共识把「ID 只承载身份」当承重规则——层靠文档头、状态靠条目、追溯靠作者写边；
 * 机械可判的部分（重复定义 / 悬空 / 退役词 / 孤儿 / 覆盖 / 计数）必须由代码判红，否则
 * 「每个号都要解到一行」只能靠人记得。边界：只管编号与追溯，不判断需求好坏。
 *
 * 判据口径（合同 = 产品类型包 `content/product-types/<id>/requirements-model.md`）：
 * - 文档头 `layer` ∈ MRD/StRS/PRD/SyRS/IRS/V&V；`definition` ∈ json-ledger/headings/table-rows/none；
 *   层与定义形态必须匹配（MRD = json-ledger；PRD/StRS/SyRS/IRS = headings；V&V = table-rows；附录 = none）。
 *   PRD 的旧 `json-ledger` 文档保留只读兼容（2026-11-13 迁移：新 PRD 用 `### REQ-###` 小节定义）。
 * - 号形 `KIND-NNN`（KIND ∈ MR/REQ/IF/TC），`AC-<REQ号>-<n>` 从属父 REQ。
 * - 字段按行首标签解析（`- traces:`），不子串匹配（V11 实测：散文里的「可追溯性」会误判孤儿）。
 * - 追溯只认作者写的边；`:` 跨动议引用 v1 未支持，不解析、不判红。
 * - 范围：meta 没写 `numbering:` 的旧动议 = skipped（只读豁免）；`layers:` 声明本轮层，缺层 = 红。
 *
 * 2026-11-14：文档结构行判据（平台归一化 + 围栏 + HTML 注释）与 `/prd check` 共用
 * `markdown-shape.ts`——BOM 不再让合法文档「缺头」，围栏/注释里的示例不再进编号索引（BUG-160/162）。
 */
import { isRecord } from '../shared/guards.ts'
import { normalizeDocument, parseFrontmatterScalars, scanDocument, scanDocumentDetailed, splitTableRow } from './markdown-shape.ts'
import { yamlScalarOrProblem, type YamlScalarProblem } from './yaml-scalar.ts'

export type Layer = 'MRD' | 'StRS' | 'PRD' | 'SyRS' | 'IRS' | 'V&V'
export type DefinitionForm = 'json-ledger' | 'headings' | 'table-rows' | 'none'
export type RequirementKind = 'MR' | 'REQ' | 'IF' | 'TC'
export type IdKind = RequirementKind | 'AC'
export type EdgeType = 'source' | 'traces' | 'covers' | 'parent'

export const LAYERS: readonly Layer[] = ['MRD', 'StRS', 'PRD', 'SyRS', 'IRS', 'V&V']
export const DEFINITION_FORMS: readonly DefinitionForm[] = ['json-ledger', 'headings', 'table-rows', 'none']
export const LAYER_FORMS: Readonly<Record<Layer, DefinitionForm>> = {
  MRD: 'json-ledger',
  StRS: 'headings',
  PRD: 'headings',
  SyRS: 'headings',
  IRS: 'headings',
  'V&V': 'table-rows',
}
/** 迁移期只读兼容：旧 PRD（json-ledger）仍可校验，新 PRD 不得再选它。 */
export const LEGACY_LAYER_FORMS: Readonly<Partial<Record<Layer, readonly DefinitionForm[]>>> = {
  PRD: ['json-ledger'],
}
/** 默认范围 = 到 PRD 为止（模板口径）；meta `layers:` 可扩到 SyRS/IRS/V&V。 */
export const DEFAULT_LAYERS: readonly Layer[] = ['MRD', 'StRS', 'PRD']
/** 下游写上游：本层条目的 traces/source 必须指向哪一层。 */
const UPSTREAM_LAYER: Readonly<Record<Layer, readonly Layer[]>> = {
  MRD: [],
  StRS: ['MRD'],
  PRD: ['StRS', 'MRD'],
  SyRS: ['PRD'],
  IRS: ['SyRS'],
  'V&V': ['MRD', 'StRS', 'PRD', 'SyRS', 'IRS'],
}

export interface MotionDoc {
  readonly rel: string
  readonly text: string
}

export interface MotionSnapshot {
  readonly meta?: MotionDoc
  readonly docs: readonly MotionDoc[]
}

export interface CheckOptions {
  /** 期望在场的层（覆盖 meta 声明与默认值）；缺层 = 红。 */
  readonly layers?: readonly Layer[]
  /** meta 没有声明 `layers:` 时的默认范围（产品类型包给；缺省 = 本仓默认到 PRD）。 */
  readonly defaultLayers?: readonly Layer[]
  /** 退役号前缀（产品类型包给；缺省 = 本仓默认）。空数组 = 该产品类型没有退役号概念。 */
  readonly retiredPrefixes?: readonly string[]
  /** 错误明细的双语选择（host 命令按当前 locale 传；缺省 zh，BUG-338）。 */
  readonly text?: (zh: string, en: string) => string
}

export interface Definition {
  readonly id: string
  readonly kind: IdKind
  readonly layer: Layer | null
  readonly rel: string
  readonly line: number
  readonly status: string
  readonly recommendation?: string
  readonly source: readonly string[]
  readonly traces: readonly string[]
  readonly covers: readonly string[]
  /** BUG-939：AC 定义所在 REQ 小节 id（heading / json-ledger 路径）；用于校验 AC 编号与小节一致。 */
  readonly sectionId?: string
}

export interface TraceEdge {
  readonly from: string
  readonly to: string
  readonly type: EdgeType
  readonly rel: string
  readonly line: number
}

export interface RequirementIndex {
  readonly definitions: readonly Definition[]
  readonly edges: readonly TraceEdge[]
  readonly counts: Readonly<Record<IdKind, number>>
  /** 上游 → 直接下游（派生矩阵，不手写）。 */
  readonly matrix: Readonly<Record<string, readonly string[]>>
  /** 应被覆盖但没有任何下游引用的号。 */
  readonly uncovered: readonly string[]
  /** 因 MRD `recommendation === 'no-go'` 而合法豁免下游引用的 MR 号（BUG-420）。 */
  readonly exemptedNoGo: readonly string[]
}

export interface RequirementsCheckResult {
  readonly ok: boolean
  readonly skipped: boolean
  readonly reason: string
  readonly errors: readonly string[]
  readonly warnings: readonly string[]
  readonly layers: readonly Layer[]
  readonly index: RequirementIndex
}

const ID_PATTERN = /^(MR|REQ|IF|TC)-\d{3}$/
const AC_PATTERN = /^AC-(\d{3})-(\d+)$/
/** 退役号形（不是角色名：`VP-Eng` 不匹配）。 */
const DEFAULT_RETIRED_PREFIXES: readonly string[] = ['STR', 'SYR', 'IFR', 'VR', 'VP', 'V']
/** 退役号形（不是角色名：`VP-Eng` 不匹配）；前缀可由产品类型包覆盖。 */
function retiredPattern(prefixes: readonly string[]): RegExp {
  if (prefixes.length === 0) return /(?!x)x/g
  const escaped = prefixes.map(prefix => prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  return new RegExp(`\\b(?:${escaped})-(?:#+|\\d+)`, 'g')
}
const RANGE_CLAIM = /\b(?:MR|REQ|IF|TC)-\d{3}\s*[~～]\s*(?:MR|REQ|IF|TC)-\d{3}/g
const CANONICAL: Readonly<Record<Layer, string>> = {
  MRD: 'mrd.md',
  StRS: 'strs.md',
  PRD: 'prd.md',
  SyRS: 'syrs.md',
  IRS: 'irs.md',
  'V&V': 'vv-plan.md',
}

/** 需求文档清单（存在即读；`/req check` 与 `prd-gate` 共用）。 */
export const REQ_DOCS = ['mrd.md', 'strs.md', 'prd.md', 'syrs.md', 'irs.md', 'vv-plan.md', 'allocation.md'] as const

const emptyIndex = (): RequirementIndex => ({
  definitions: [],
  edges: [],
  counts: { MR: 0, REQ: 0, IF: 0, TC: 0, AC: 0 },
  matrix: {},
  uncovered: [],
  exemptedNoGo: [],
})

export const isLayer = (value: string): value is Layer => (LAYERS as readonly string[]).includes(value)
export const isDefinitionForm = (value: string): value is DefinitionForm => (DEFINITION_FORMS as readonly string[]).includes(value)

/** 取 YAML 头字段（`---` 包起来）；没有头返回 null（= 不是需求文档，或漏写头）。入口先归一化平台差异（BUG-160）。 */
export function parseHeader(text: string): { layer?: string; definition?: string } | null {
  const parsed = parseFrontmatterScalars(normalizeDocument(text), { allowLooseKeys: true })
  if (!parsed.present) return null
  const fields: { layer?: string; definition?: string } = {}
  const layer = parsed.fields.get('layer')
  const definition = parsed.fields.get('definition')
  if (layer !== undefined && layer !== '') fields.layer = layer
  if (definition !== undefined && definition !== '') fields.definition = definition
  if (fields.layer === undefined && fields.definition === undefined) return null
  return fields
}

const parseList = (value: string): string[] => {
  const cleaned = value.trim().replace(/^\[/, '').replace(/\]$/, '')
  if (cleaned === '') return []
  return cleaned
    .split(/[,，、]/)
    .map(item => item.trim().replace(/^["']/, '').replace(/["']$/, ''))
    .filter(item => item !== '')
}

const idKind = (id: string): IdKind => {
  const match = /^([A-Z]+)-/.exec(id)
  const prefix = match?.[1] ?? ''
  return prefix === 'AC' ? 'AC' : (prefix as RequirementKind)
}

/** 从定义行块里取行首字段（`- traces: [MR-001]`）；不子串匹配。 */
function parseBlockFields(lines: readonly string[]): { status: string; source: string[]; traces: string[]; covers: string[] } {
  const out = { status: '', source: [] as string[], traces: [] as string[], covers: [] as string[] }
  for (const line of lines) {
    const field = /^\s*-\s+(source|traces|covers|status):\s*(.*)$/.exec(line)
    if (field === null) continue
    const key = field[1] ?? ''
    const value = (field[2] ?? '').trim()
    if (key === 'status') out.status = value
    else if (key === 'source') out.source = parseList(value)
    else if (key === 'traces') out.traces = parseList(value)
    else if (key === 'covers') out.covers = parseList(value)
  }
  return out
}

function headingDefinitions(rel: string, text: string, layer: Layer): Definition[] {
  const lines = scanDocument(text)
  const headings: { index: number; id: string; level: number }[] = []
  for (const [index, scanned] of lines.entries()) {
    if (!scanned.structural) continue
    const match = /^[ ]{0,3}(#{2,4})\s+((?:MR|REQ|IF|TC)-\d{3})\b/.exec(scanned.text.trimEnd())
    if (match === null) continue
    headings.push({ index, id: match[2] ?? '', level: (match[1] ?? '').length })
  }
  const definitions: Definition[] = []
  for (const [position, heading] of headings.entries()) {
    const nextTarget = headings[position + 1]?.index ?? lines.length
    let end = nextTarget
    for (let offset = heading.index + 1; offset < nextTarget; offset += 1) {
      const scanned = lines[offset]
      if (scanned === undefined || !scanned.structural) continue
      const anyHeading = /^[ ]{0,3}(#{1,6})\s+/.exec(scanned.text)
      if (anyHeading !== null && (anyHeading[1] ?? '').length <= heading.level) {
        end = offset
        break
      }
    }
    const fields = parseBlockFields(lines.slice(heading.index + 1, end).filter(scanned => scanned.structural).map(scanned => scanned.text))
    definitions.push({
      id: heading.id,
      kind: idKind(heading.id),
      layer,
      rel,
      line: heading.index + 1,
      status: fields.status,
      source: fields.source,
      traces: fields.traces,
      covers: fields.covers,
    })
    // PRD（2026-11-13 起 headings）的 AC 是 REQ 小节下的缩进子项；父号边由 AC_PATTERN 派生。
    for (let offset = heading.index + 1; offset < end; offset += 1) {
      const scanned = lines[offset]
      if (scanned === undefined || !scanned.structural) continue
      const ac = /^\s*-\s+(AC-\d{3}-\d+)\s*$/.exec(scanned.text)
      if (ac === null) continue
      definitions.push({
        id: ac[1] ?? '',
        kind: 'AC',
        layer,
        rel,
        line: offset + 1,
        status: '',
        source: [],
        traces: [],
        covers: [],
        sectionId: heading.id,
      })
    }
  }
  return definitions
}

interface JsonRequirement {
  readonly id?: unknown
  readonly status?: unknown
  readonly source?: unknown
  readonly traces?: unknown
  readonly acceptance?: unknown
}

function jsonLedgerDefinitions(
  rel: string,
  text: string,
  layer: Layer,
  errors: string[],
  tr: (zh: string, en: string) => string,
): Definition[] {
  text = normalizeDocument(text)
  // 只认顶层 json 围栏块（与 `/prd check` 同源）：示例围栏不再抢先（BUG-176）。
  const block = scanDocumentDetailed(text).fences.find(fence => /^json\b/i.test(fence.info.trim()))
  if (block === undefined) {
    errors.push(tr(`${rel} 声明 definition: json-ledger 但没有 json 账本代码块`, `${rel} declares definition: json-ledger but has no JSON ledger block`))
    return []
  }
  const lines = text.split('\n')
  const lineOf = (id: string): number => {
    const index = lines.findIndex(line => line.includes(`"${id}"`))
    return index === -1 ? 1 : index + 1
  }
  const ledgerError = (): void => {
    errors.push(tr(`${rel} 的 json 账本不可解析`, `${rel}: the JSON ledger is unparsable`))
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(block.content)
  } catch {
    ledgerError()
    return []
  }
  if (!isRecord(parsed)) {
    ledgerError()
    return []
  }
  const definitions: Definition[] = []
  if (layer === 'MRD') {
    const rawMrd = parsed.mrd
    if (rawMrd !== undefined && !isRecord(rawMrd)) {
      ledgerError()
      return []
    }
    const root = rawMrd as { opportunities?: unknown } | undefined
    const rawOpps = root?.opportunities
    if (rawOpps !== undefined && !Array.isArray(rawOpps)) {
      ledgerError()
      return []
    }
    const opportunities = Array.isArray(rawOpps) ? rawOpps : []
    for (const item of opportunities) {
      if (!isRecord(item)) {
        ledgerError()
        continue
      }
      const record = item as { id?: unknown; status?: unknown; recommendation?: unknown }
      const id = typeof record.id === 'string' ? record.id : ''
      if (!ID_PATTERN.test(id) || idKind(id) !== 'MR') {
        errors.push(tr(`${rel} 的机会条目 id 非法：${String(record.id)}`, `${rel}: invalid opportunity id ${String(record.id)}`))
        continue
      }
      const recommendation = typeof record.recommendation === 'string' ? record.recommendation.trim() : undefined
      definitions.push({
        id,
        kind: 'MR',
        layer,
        rel,
        line: lineOf(id),
        status: typeof record.status === 'string' ? record.status : '',
        ...(recommendation === undefined ? {} : { recommendation }),
        source: [],
        traces: [],
        covers: [],
      })
    }
  } else {
    const rawPrd = parsed.prd
    if (rawPrd !== undefined && !isRecord(rawPrd)) {
      ledgerError()
      return []
    }
    const root = rawPrd as { requirements?: unknown } | undefined
    const rawReqs = root?.requirements
    if (rawReqs !== undefined && !Array.isArray(rawReqs)) {
      ledgerError()
      return []
    }
    const requirements = Array.isArray(rawReqs) ? rawReqs : []
    for (const rawItem of requirements) {
      if (!isRecord(rawItem)) {
        ledgerError()
        continue
      }
      const item = rawItem as JsonRequirement
      const id = typeof item.id === 'string' ? item.id : ''
      if (!ID_PATTERN.test(id) || idKind(id) !== 'REQ') {
        errors.push(tr(`${rel} 的需求条目 id 非法：${String(item.id)}`, `${rel}: invalid requirement id ${String(item.id)}`))
        continue
      }
      const source = Array.isArray(item.source) ? item.source.filter((value): value is string => typeof value === 'string') : []
      const traces = Array.isArray(item.traces) ? item.traces.filter((value): value is string => typeof value === 'string') : []
      definitions.push({
        id,
        kind: 'REQ',
        layer,
        rel,
        line: lineOf(id),
        status: typeof item.status === 'string' ? item.status : '',
        source,
        traces,
        covers: [],
      })
      const acceptance = Array.isArray(item.acceptance) ? item.acceptance : []
      for (const criterion of acceptance) {
        if (!isRecord(criterion)) {
          ledgerError()
          continue
        }
        const entry = criterion as { id?: unknown }
        const acId = typeof entry.id === 'string' ? entry.id : ''
        if (!AC_PATTERN.test(acId)) {
          errors.push(tr(`${rel} 的验收条目 id 非法：${String(entry.id)}`, `${rel}: invalid acceptance id ${String(entry.id)}`))
          continue
        }
        definitions.push({
          id: acId,
          kind: 'AC',
          layer,
          rel,
          line: lineOf(acId),
          status: typeof item.status === 'string' ? item.status : '',
          source: [],
          traces: [],
          covers: [],
          sectionId: id,
        })
      }
    }
  }
  return definitions
}

function tableRowDefinitions(rel: string, text: string, layer: Layer): Definition[] {
  const scanned = scanDocument(text)
  const lines = scanned.map(entry => entry.text)
  const structural = (index: number): boolean => scanned[index]?.structural === true
  const definitions: Definition[] = []
  for (let index = 0; index + 1 < lines.length; index += 1) {
    if (!structural(index) || !structural(index + 1)) continue
    const headerLine = lines[index] ?? ''
    const separator = lines[index + 1] ?? ''
    if (!headerLine.trim().startsWith('|') || !/^\s*\|[\s:|-]+\|\s*$/.test(separator)) continue
    const cells = splitTableRow
    const headers = cells(headerLine).map(cell => cell.toLowerCase())
    const idColumn = headers.findIndex(header => /^(?:id|tc|用例|用例编号|编号)$/i.test(header.replace(/\*/g, '').trim()))
    const targetColumn = idColumn === -1 ? 0 : idColumn
    const coversColumn = headers.findIndex(header => /covers|覆盖/.test(header))
    let cursor = index + 2
    let lineNo = cursor + 1
    for (; cursor < lines.length; cursor += 1, lineNo += 1) {
      const row = lines[cursor] ?? ''
      if (!structural(cursor)) continue
      if (!row.trim().startsWith('|')) break
      const values = cells(row)
      const rawId = (values[targetColumn] ?? '').replace(/[*`]/g, '').trim()
      if (!ID_PATTERN.test(rawId)) continue
      if (layer === 'V&V' && idKind(rawId) !== 'TC') continue
      const id = rawId
      const covers = coversColumn === -1 ? [] : parseList(values[coversColumn] ?? '')
      definitions.push({
        id,
        kind: idKind(id),
        layer,
        rel,
        line: lineNo,
        status: '',
        source: [],
        traces: [],
        covers,
      })
    }
    index = cursor
  }
  return definitions
}

/**
 * meta.md 的 `numbering:` 标记（`/req check` 与 present 交付闸门共用的唯一解析）。
 *
 * 三态是判据本身：整行缺失 = 旧动议只读豁免；声明了但值空/非法 = 坏声明（必须报，不是豁免）；
 * 声明且合法 = 进编号校验。两个消费者对同一 marker 必须给同一答案（BUG-154）。
 */
export interface NumberingMarker {
  /** 整行是否存在。 */
  readonly declared: boolean
  /** 冒号后的原值（已 trim）。 */
  readonly value: string
  /** 声明且值在词表内。 */
  readonly valid: boolean
}

/** 词表唯一源；`/req check` 的报错文案与闸门同读它。 */
export const NUMBERING_VOCABULARY = ['identity'] as const

/** meta 标量字段的结构化读取结果（BUG-370/375：所有 `meta.md` 字段共用这一份判据）。 */
export interface MetaScalarField {
  /** 结构行里是否存在 `name:`（值可空）。 */
  readonly declared: boolean
  /** 冒号后的原始值（未解引号/未去注释）。 */
  readonly raw: string
  /** `yamlScalarOrProblem` 解析后的值（坏标量时为空串）。 */
  readonly value: string
  /** 坏引号等标量问题；合法时 null。 */
  readonly problem: YamlScalarProblem | null
}

/**
 * 读 `meta.md` 的一个标量字段：结构行（跳过围栏/注释）+ YAML 标量解析。
 * @param meta - 全文；undefined = 无 meta。
 * @param name - 字段名（大小写敏感，如 `productType`）。
 * @returns declared/raw/value/problem；未声明时 declared=false。
 */
export function metaScalarField(meta: string | undefined, name: string): MetaScalarField {
  if (meta === undefined) return { declared: false, raw: '', value: '', problem: null }
  const pattern = new RegExp(`^${name}\\s*[:：]\\s*(.*)$`)
  for (const line of metaFieldLines(meta)) {
    const match = pattern.exec(line)
    if (match === null) continue
    const raw = (match[1] ?? '').trim()
    const read = yamlScalarOrProblem(raw)
    return { declared: true, raw, value: read.value, problem: read.problem }
  }
  return { declared: false, raw: '', value: '', problem: null }
}

/**
 * 读 `meta.md` 的一个列表字段（`[A, B]` / `A, B` / 引号包裹），复用 `parseList`。
 * @param meta - 全文。
 * @param name - 字段名。
 * @returns 列表项（未声明/坏标量为空数组）。
 */
export function metaListField(meta: string | undefined, name: string): readonly string[] {
  const field = metaScalarField(meta, name)
  if (!field.declared || field.problem !== null) return []
  return parseList(field.value)
}

function metaFieldLines(meta: string): readonly string[] {
  const scan = scanDocumentDetailed(meta)
  return scan.lines
    .filter((entry, index) =>
      entry.structural || (scan.frontmatterEndOffset !== undefined && index > 0 && index < scan.frontmatterEndOffset))
    .map(entry => entry.text)
}

/**
 * 解析 meta 里的 `numbering:` 标记。
 * @param meta - meta.md 全文；undefined（读不到/没有）与「整行缺失」同义。
 * @returns declared / value / valid 三态。
 */
export function numberingMarker(meta: string | undefined): NumberingMarker {
  const field = metaScalarField(meta, 'numbering')
  if (!field.declared) return { declared: false, value: '', valid: false }
  // 模板占位符 **不**折成未声明（盲审 2026-11-24）：未编辑的交付物若走「旧动议豁免」，
  // 编号/PRD 闸门会被整道跳过；占位符必须是「已声明但非法」，让消费者报错。
  const value = field.value.trim()
  return {
    declared: true,
    // 坏标量保留原文报错，不折成「未声明」而豁免闸门。
    value: field.problem === null ? value : field.raw,
    valid: field.problem === null && (NUMBERING_VOCABULARY as readonly string[]).includes(value),
  }
}

/** 声明了但值不在词表时的统一报错句（命令与闸门复用，避免两套文案）。 */
export function numberingVocabularyError(
  value: string,
  text: (zh: string, en: string) => string = zh => zh,
): string {
  return text(
    `meta 的 \`numbering: ${value}\` 不在词表（只认 ${NUMBERING_VOCABULARY.join('|')}）`,
    `meta \`numbering: ${value}\` is not in the vocabulary (only ${NUMBERING_VOCABULARY.join('|')})`,
  )
}

function metaLayers(
  meta: string | undefined,
  errors: string[],
  text: (zh: string, en: string) => string,
): { layers: readonly Layer[] | undefined; skipped: boolean; reason: string; invalidLayers?: boolean } {
  if (meta === undefined) return { layers: undefined, skipped: false, reason: '' }
  const marker = numberingMarker(meta)
  if (!marker.declared) {
    return { layers: undefined, skipped: true, reason: text('meta 无 `numbering:` 标记——旧动议只读豁免', 'meta has no `numbering:` marker — legacy motions are read-only exempt') }
  }
  if (!marker.valid) {
    errors.push(numberingVocabularyError(marker.value, text))
    return { layers: undefined, skipped: false, reason: '' }
  }
  const layersField = metaScalarField(meta, 'layers')
  if (!layersField.declared) return { layers: undefined, skipped: false, reason: '' }
  if (layersField.problem !== null) {
    errors.push(text(
      `meta 的 \`layers\` 标量语法错误（${layersField.problem}）：${layersField.raw}`,
      `meta \`layers\` scalar syntax error (${layersField.problem}): ${layersField.raw}`,
    ))
    return { layers: undefined, skipped: false, reason: '', invalidLayers: true }
  }
  // BUG-900：与 req-command.parseDeclaredLayers 同口径——裸值按空白/分号/逗号拆；`[...]`/引号走 parseList。
  const rawLayers = layersField.value.trim()
  const parsedItems = rawLayers.startsWith('[') || rawLayers.startsWith('"') || rawLayers.startsWith("'")
    ? parseList(rawLayers)
    : rawLayers.split(/[,，、;；\s]+/).map(item => item.trim()).filter(item => item !== '')
  if (parsedItems.length === 0) {
    errors.push(text('meta 的 `layers` 不能为空', 'meta `layers` must not be empty'))
    return { layers: undefined, skipped: false, reason: '', invalidLayers: true }
  }
  const layers: Layer[] = []
  for (const item of parsedItems) {
    if (!isLayer(item)) {
      errors.push(text(`meta 的 \`需求层\` 含未知层：${item}`, `meta \`需求层\` contains an unknown layer: ${item}`))
      continue
    }
    if (!layers.includes(item)) layers.push(item)
  }
  return { layers: layers.length === 0 ? undefined : layers, skipped: false, reason: '', ...(layers.length === 0 ? { invalidLayers: true } : {}) }
}

/** 纯逻辑入口：给一组文档（+ 可选 meta），返回判红/索引/计数。 */
export function checkRequirements(snapshot: MotionSnapshot, options: CheckOptions = {}): RequirementsCheckResult {
  const errors: string[] = []
  const warnings: string[] = []
  const text = options.text ?? ((zh: string) => zh)
  const scope = metaLayers(snapshot.meta?.text, errors, text)
  if (scope.skipped) {
    return { ok: true, skipped: true, reason: scope.reason, errors: [], warnings: [], layers: [], index: emptyIndex() }
  }
  const declared = options.layers ?? (scope.invalidLayers ? [] : (scope.layers ?? options.defaultLayers ?? DEFAULT_LAYERS))
  const retired = retiredPattern(options.retiredPrefixes ?? DEFAULT_RETIRED_PREFIXES)
  const layers = LAYERS.filter(layer => declared.includes(layer))

  const definitions: Definition[] = []
  const presentLayers = new Set<Layer>()
  for (const doc of snapshot.docs) {
    const header = parseHeader(doc.text)
    const canonicalLayer = (Object.entries(CANONICAL) as [Layer, string][]).find(([, name]) => doc.rel.endsWith(`/${name}`) || doc.rel === name)?.[0]
    if (header === null) {
      if (canonicalLayer !== undefined) errors.push(text(`${doc.rel} 缺 layer/definition 头——机器读不到层与定义形态`, `${doc.rel} has no layer/definition header — the machine cannot read its layer or definition form`))
      continue
    }
    const layerValue = header.layer ?? ''
    const formValue = header.definition ?? ''
    if (layerValue === '' && formValue === 'none') continue // 附录（allocation）：不立号
    if (layerValue === '') {
      errors.push(text(`${doc.rel} 缺 layer（只有 definition: none 的附录可以不声明层）`, `${doc.rel} is missing layer (only appendix documents with definition: none may omit it)`))
      continue
    }
    if (!isLayer(layerValue)) {
      errors.push(text(`${doc.rel} 的 layer 非法：${layerValue}`, `${doc.rel}: invalid layer ${layerValue}`))
      continue
    }
    const layer = layerValue
    if (!isDefinitionForm(formValue)) {
      errors.push(text(`${doc.rel} 的 definition 非法：${formValue === '' ? '（缺失）' : formValue}`, `${doc.rel}: invalid definition ${formValue === '' ? '(missing)' : formValue}`))
      continue
    }
    if (formValue !== LAYER_FORMS[layer] && !(LEGACY_LAYER_FORMS[layer] ?? []).includes(formValue)) {
      const legacy = LEGACY_LAYER_FORMS[layer] ?? []
      const suffix = legacy.length === 0 ? '' : `（旧动议兼容 ${legacy.join('/')}）`
      errors.push(text(`${doc.rel} 的 definition 与层不匹配：${layer} 应为 ${LAYER_FORMS[layer]}${suffix}，实际 ${formValue}`, `${doc.rel}: definition does not match layer ${layer} (expected ${LAYER_FORMS[layer]}${suffix}, got ${formValue})`))
      continue
    }
    const scan = scanDocumentDetailed(doc.text)
    if (scan.unclosedCommentLine !== undefined) {
      errors.push(text(`${doc.rel}：第 ${scan.unclosedCommentLine} 行的 HTML 注释未闭合——后文会被当成注释内容（先补 -->；BUG-169）`, `${doc.rel}: the HTML comment on line ${String(scan.unclosedCommentLine)} is unclosed — later text is treated as comment content (add --> first; BUG-169)`))
      presentLayers.add(layer)
      continue
    }
    presentLayers.add(layer)
    if (formValue === 'json-ledger') definitions.push(...jsonLedgerDefinitions(doc.rel, doc.text, layer, errors, text))
    else if (formValue === 'headings') definitions.push(...headingDefinitions(doc.rel, doc.text, layer))
    else if (formValue === 'table-rows') definitions.push(...tableRowDefinitions(doc.rel, doc.text, layer))
    // 退役词 / 区间断言：只扫声明了层的需求文档（评审稿与 final 是引用面）。
    // 结构与正文一致（BUG-382）：围栏/块注释/行内代码里的引用不是文档声明，正文里仍禁止。
    for (const [index, entry] of scan.lines.entries()) {
      if (!entry.structural) continue
      const line = entry.text.replace(/`[^`]*`/g, '')
      for (const match of line.matchAll(retired)) errors.push(text(`${doc.rel}:${String(index + 1)} 退役词 ${match[0]}`, `${doc.rel}:${String(index + 1)} retired word ${match[0]}`))
      for (const match of line.matchAll(RANGE_CLAIM)) errors.push(text(`${doc.rel}:${String(index + 1)} 区间计数断言 ${match[0]}（R8：计数由索引派生）`, `${doc.rel}:${String(index + 1)} range count claim ${match[0]} (R8: counts are derived from the index)`))
    }
  }

  // 期望层到场（meta 声明 / options / 默认）。
  for (const layer of layers) {
    if (!presentLayers.has(layer)) errors.push(text(`缺层 ${layer}：没有声明 layer: ${layer} 的文档（layers 声明要求它到场）`, `Missing layer ${layer}: no document declares layer: ${layer} (the layers declaration requires it)`))
  }

  // 重复定义。
  const byId = new Map<string, Definition[]>()
  for (const definition of definitions) {
    const list = byId.get(definition.id) ?? []
    list.push(definition)
    byId.set(definition.id, list)
  }
  for (const [id, list] of byId) {
    if (list.length < 2) continue
    errors.push(text(`重复定义 ${id}：${list.map(item => `${item.rel}:${String(item.line)}`).join(' / ')}（一个号只能有一个定义点）`, `Duplicate definition ${id}: ${list.map(item => `${item.rel}:${String(item.line)}`).join(' / ')} (an id may have exactly one definition)`))
  }

  // 边的派生：source / traces / covers / AC 父号。
  const edges: TraceEdge[] = []
  for (const definition of definitions) {
    for (const target of definition.source) edges.push({ from: definition.id, to: target, type: 'source', rel: definition.rel, line: definition.line })
    for (const target of definition.traces) edges.push({ from: definition.id, to: target, type: 'traces', rel: definition.rel, line: definition.line })
    for (const target of definition.covers) edges.push({ from: definition.id, to: target, type: 'covers', rel: definition.rel, line: definition.line })
    const ac = AC_PATTERN.exec(definition.id)
    if (ac !== null) edges.push({ from: definition.id, to: `REQ-${ac[1] ?? ''}`, type: 'parent', rel: definition.rel, line: definition.line })
  }

  // BUG-939：AC 的编号父号必须与它所在的 REQ 小节一致（与 prd-check 同判据）。
  for (const definition of definitions) {
    if (definition.kind !== 'AC' || definition.sectionId === undefined) continue
    const ac = AC_PATTERN.exec(definition.id)
    if (ac === null) continue
    const section = /^REQ-(\d{3})$/.exec(definition.sectionId)
    if (section !== null && section[1] !== ac[1]) {
      errors.push(text(
        `${definition.rel}:${String(definition.line)} 的 ${definition.id} 与所在 REQ 小节 ${definition.sectionId} 不一致（应为 AC-${section[1] ?? ''}-…）`,
        `${definition.rel}:${String(definition.line)} ${definition.id} does not match its REQ section ${definition.sectionId} (expected AC-${section[1] ?? ''}-…)`,
      ))
    }
  }

  // 悬空 + 类型/层不符。
  for (const edge of edges) {
    const targets = byId.get(edge.to)
    if (targets === undefined) {
      errors.push(text(`悬空 ${edge.type} ${edge.from} → ${edge.to}（${edge.rel}:${String(edge.line)}）`, `Dangling ${edge.type} ${edge.from} → ${edge.to} (${edge.rel}:${String(edge.line)})`))
      continue
    }
    const source = byId.get(edge.from)?.[0]
    if (source === undefined) continue
    if (edge.type === 'parent') {
      if (targets[0]?.kind !== 'REQ') errors.push(text(`AC 父号类型不符 ${edge.from} → ${edge.to}（父号必须是 REQ）`, `AC parent type mismatch ${edge.from} → ${edge.to} (the parent must be a REQ)`))
      continue
    }
    const upstreamTable: Readonly<Partial<Record<Layer, readonly Layer[]>>> = UPSTREAM_LAYER
    const allowed = source.layer === null ? [] : (upstreamTable[source.layer] ?? [])
    if (allowed.length > 0) {
      const targetLayer = targets[0]?.layer ?? null
      if (targetLayer !== null && !allowed.includes(targetLayer)) {
        errors.push(text(`追溯指向了不该指的层 ${edge.from} → ${edge.to}（${source.layer} 的上游只能是 ${allowed.join('/')}）`, `Trace points at a disallowed layer ${edge.from} → ${edge.to} (upstream of ${source.layer} may only be ${allowed.join('/')})`))
      }
    }
  }

  // 孤儿：本层条目必须写上游边（缺上游 = 红）。
  for (const definition of definitions) {
    const upstreamEdges = definition.source.length + definition.traces.length + definition.covers.length
    const needsUpstream = definition.kind !== 'MR' && definition.kind !== 'AC'
    if (needsUpstream && upstreamEdges === 0) {
      errors.push(text(`孤儿 ${definition.id}（${definition.rel}:${String(definition.line)}）：没有 source/traces/covers 上游边`, `Orphan ${definition.id} (${definition.rel}:${String(definition.line)}): no source/traces/covers upstream edge`))
    }
  }

  // 覆盖：上游被下游引用（只查声明链上的相邻层）。
  const referencedBy = new Map<string, Set<string>>()
  for (const edge of edges) {
    if (edge.type === 'parent') continue
    const set = referencedBy.get(edge.to) ?? new Set<string>()
    set.add(edge.from)
    referencedBy.set(edge.to, set)
  }
  const downstreamLayer: Readonly<Record<string, Layer | null>> = {
    MRD: 'StRS',
    StRS: 'PRD',
    PRD: 'SyRS',
    SyRS: null, // SyRS 不强制被 IRS 覆盖：接口不是每条系统需求都有
    IRS: null,
    'V&V': null,
  }
  // TC 覆盖：V&V 在范围内时，每条 REQ/IF 须直接或经已覆盖的下游 REQ/IF 传递被 TC 覆盖；
  // 同时保持相邻层覆盖正交校验（不得因命中 tcCovered 跳过 downstreamLayer 检查，BUG-491）。
  const tcScope = layers.includes('V&V')
  const tcCovered = new Set<string>()
  for (const edge of edges) {
    if (edge.type !== 'covers') continue
    if (byId.get(edge.from)?.[0]?.kind === 'TC') tcCovered.add(edge.to)
  }
  const tcCoveredTransitive = new Set<string>(tcCovered)
  let propagated = true
  while (propagated) {
    propagated = false
    for (const edge of edges) {
      if (edge.type !== 'traces' && edge.type !== 'source') continue
      if (tcCoveredTransitive.has(edge.from) && !tcCoveredTransitive.has(edge.to)) {
        tcCoveredTransitive.add(edge.to)
        propagated = true
      }
    }
  }
  const uncovered: string[] = []
  const exemptedNoGo: string[] = []
  for (const definition of definitions) {
    if (definition.kind === 'AC' || definition.layer === 'V&V') continue
    if (definition.kind === 'MR' && definition.recommendation === 'no-go') {
      exemptedNoGo.push(definition.id)
      continue
    }
    const next = definition.layer === null ? null : downstreamLayer[definition.layer] ?? null
    let coveredAdjacent = true
    if (next !== null && layers.includes(next)) {
      const downstream = referencedBy.get(definition.id)
      coveredAdjacent = downstream !== undefined && [...downstream].some(fromId => byId.get(fromId)?.[0]?.layer === next)
    }
    const coveredByTc = !tcScope || (definition.kind !== 'REQ' && definition.kind !== 'IF') || tcCoveredTransitive.has(definition.id)
    if (!coveredAdjacent || !coveredByTc) uncovered.push(definition.id)
  }
  for (const id of uncovered) errors.push(text(`未覆盖 ${id}：没有下游条目引用它（覆盖缺口）`, `Uncovered ${id}: no downstream item references it (coverage gap)`))

  const counts: Record<IdKind, number> = { MR: 0, REQ: 0, IF: 0, TC: 0, AC: 0 }
  const matrix: Record<string, string[]> = {}
  for (const definition of definitions) counts[definition.kind] += 1
  for (const edge of edges) {
    if (edge.type === 'parent') continue
    const list = matrix[edge.to] ?? []
    if (!list.includes(edge.from)) list.push(edge.from)
    matrix[edge.to] = list
  }

  return {
    ok: errors.length === 0,
    skipped: false,
    reason: '',
    errors,
    warnings,
    layers,
    index: { definitions, edges, counts, matrix, uncovered, exemptedNoGo },
  }
}
