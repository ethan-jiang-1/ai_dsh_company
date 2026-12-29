/**
 * 成品目录的纯逻辑（无 I/O，2026-10-25，RFC installed-shape-self-sufficient）。
 *
 * 口径与仓库生成器（tools/lib/company/deliverables-catalog.ts，不随包分发）保持一致：
 * - 成品 = 有 `final.md` 的目录；过程稿目录不进目录。
 * - 数据面 = 盘上 meta/final；`presented` 由部署 host 的 present 事件投影，未观测 = null（未核）。
 * - `ledgered` = slug 能在 kb/motion-ledger.md 找到。
 */
import { z } from 'zod'
import { isMotionLedgerHeaderLine, parseMotionLedger } from '../accounting/ledger.ts'

export { isMotionLedgerHeaderLine }
import { scanDocumentDetailed } from '../docs/markdown-shape.ts'
import { isCalendarDate } from '../docs/prd-check.ts'
import { yamlScalarOrProblem } from '../docs/yaml-scalar.ts'
import { rethrowUnlessSyntaxError } from '../shared/error-message.ts'
import { RUN_BUNDLE_PATHS } from '../shared/run-bundle-paths.ts'

export const CATALOG_ROOTS = [RUN_BUNDLE_PATHS.deliverables, RUN_BUNDLE_PATHS.archive] as const
export type CatalogRoot = (typeof CATALOG_ROOTS)[number]

/** 动议分型（唯一词表；模板与校验共用）。 */
export const META_TYPES = ['decision', 'production', 'diagnostic', 'qa'] as const
/** 决议结果词表（跨型共用）。 */
export const META_RESULTS = ['in-progress', 'accepted', 'rejected', 'deferred', 'obsolete', 'undecidable', 'completed'] as const

/**
 * 旧盘 meta 的别名键 → 规范键（唯一归一入口；BUG-568）。
 *
 * 2026-10 前的公司盘把 meta 写成中文键（`类型:` / `结果:` / `一句话结论:`）。解析器认行、
 * 校验器却只查英文键，于是 62/62 份合法旧 meta 被整盘判「缺行 type」。归一之后旧盘与新盘
 * 走同一套校验与取值；别名是**只读兼容**，新写盘仍按 `content/templates/meta.md` 的 canonical 字段名。
 */
export const META_LEGACY_FIELD_NAMES: Readonly<Record<string, string>> = {
  类型: 'type',
  结果: 'result',
  一句话结论: 'summary',
  // BUG-1205：live 列表式 meta 的旧中文词（`- 启动日期: …`）。
  // 注意：`产品类型` 是 motion-product-type 的独立字段，不是动议分型 `type`——不得映射进 META_TYPES 校验。
  启动日期: 'kickoff',
}

/**
 * 旧盘词表 → 规范值（唯一归一入口；BUG-568）。
 *
 * 映射的**判据**：旧词逐字等于该规范值的 zh 目录标签（`catalog.type.*` / `catalog.result.*`），
 * 于是面板显示与盘上原文一致（`诊断` → diagnostic → `诊断`），不引入第三种写法。
 * 判据的机械守卫 = `tests/client/contract/catalog-contract.spec.ts` 的标签对拍；词表外旧值
 * （例如 `立项评估` / `通过（有条件）`）**不映射**，仍交校验判「不在词表」。
 */
const META_TYPE_LEGACY: ReadonlyMap<string, string> = new Map(Object.entries({
  决策: 'decision',
  生产: 'production',
  诊断: 'diagnostic',
  口径问答: 'qa',
}))
const META_RESULT_LEGACY: ReadonlyMap<string, string> = new Map(Object.entries({
  进行中: 'in-progress',
  已采纳: 'accepted',
  已否决: 'rejected',
  已搁置: 'deferred',
  已废弃: 'obsolete',
  判不了: 'undecidable',
  已完成: 'completed',
}))

/**
 * 读一个 meta 字段：规范键优先，缺失/空白时回落到旧盘别名键（BUG-568）。
 * @param fields - `parseMeta` 的字段表（原样，未归一）。
 * @param key - 规范字段名（`type` / `result` / `summary`）。
 * @returns 去空白的值；两侧都没有 = 空串。
 */
export function metaFieldOf(fields: ReadonlyMap<string, string>, key: string): string {
  const direct = (fields.get(key) ?? '').trim()
  if (direct !== '') return direct
  for (const [legacyName, canonical] of Object.entries(META_LEGACY_FIELD_NAMES)) {
    if (canonical !== key) continue
    const legacy = (fields.get(legacyName) ?? '').trim()
    if (legacy !== '') return legacy
  }
  return ''
}

/** 旧盘类型词 → 规范分型；词表外原样返回（交校验判红）。 */
export function normalizeMetaType(value: string): string {
  return META_TYPE_LEGACY.get(value) ?? value
}

/** 旧盘结果词 → 规范结果；词表外原样返回（交校验判红）。 */
export function normalizeMetaResult(value: string): string {
  return META_RESULT_LEGACY.get(value) ?? value
}

const META_FREE_TEXT_KEYS = new Set(['summary', 'title', 'oneLine', 'one_line', 'description', 'note', 'notes'])

export interface MetaFields {
  readonly fields: ReadonlyMap<string, string>
  readonly events: readonly string[]
  readonly problems?: readonly string[]
}

/** 解析 meta.md 的 `字段: 值` 行；首现优先，忽略围栏与 HTML 注释中的示例字段（BUG-502）。 */
export function parseMeta(body: string): MetaFields {
  const fields = new Map<string, string>()
  const events: string[] = []
  const problems: string[] = []
  const scan = scanDocumentDetailed(body)
  for (const [index, entry] of scan.lines.entries()) {
    const isFrontmatter = scan.frontmatterEndOffset !== undefined && index > 0 && index < scan.frontmatterEndOffset
    if (!entry.structural && !isFrontmatter) continue
    // BUG-1205：列表式 meta（`- 字段: 值` / `* ` / `1. `）先剥列表标记，再走同一 `字段: 值` regex。
    const fieldText = entry.text.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, '')
    const match = /^([\w一-鿿]+)\s*[:：]\s*(.*)$/.exec(fieldText)
    if (match === null) continue
    // 两个捕获组在 `match !== null` 时必然存在（正则 `(.*)`）；String 避免不可达的 `??` 分支/断言空洞。
    const key = String(match[1])
    const rawValue = String(match[2]).trim()
    // BUG-1068：带引号值与结构化字段走 yamlScalarOrProblem（剥 `#` 注释并显式上报坏引号/尾随文本且保留原文）；自由文本字段保留未加引号的 `#`（如 Phase #1 release / C# SDK）。
    let value = rawValue
    const isQuoted = rawValue.startsWith('"') || rawValue.startsWith("'")
    if (isQuoted || !META_FREE_TEXT_KEYS.has(key)) {
      const read = yamlScalarOrProblem(rawValue)
      if (read.problem === null) {
        value = read.value
      } else {
        problems.push(`${key}: ${read.problem}`)
      }
    }
    // 正则 `+` 保证 key 非空，无需再判 `key === ''`（不可达分支）。
    if (key === 'events') {
      if (value !== '') events.push(value)
      continue
    }
    if (!fields.has(key)) fields.set(key, value)
  }
  return problems.length === 0 ? { fields, events } : { fields, events, problems }
}

/** 目录名 → slug（剥日期前缀）。 */
export function slugFromDirName(dirName: string): string {
  return dirName.replace(/^\d{4}-\d{2}-\d{2}-/, '')
}

/** 路径归一成工作区相对的正斜杠形式。 */
export function normalizeRel(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/{2,}/g, '/')
}

const TITLE_MAX_CHARS = 120

function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 从终稿 `final.md` 首个结构化 H1 标题提取人话标题（跳过 frontmatter/围栏代码块）。 */
export function extractDeliverableTitle(markdown: string): string | undefined {
  if (typeof markdown !== 'string' || markdown.trim() === '') return undefined
  const scan = scanDocumentDetailed(markdown)
  for (const [index, entry] of scan.lines.entries()) {
    const isFrontmatter = scan.frontmatterEndOffset !== undefined && index > 0 && index < scan.frontmatterEndOffset
    if (isFrontmatter || !entry.structural) continue
    const match = /^#\s+(.+)$/.exec(entry.text.trim())
    if (match === null) continue
    const cleaned = stripInlineMarkdown(String(match[1]))
    if (cleaned === '') continue
    return cleaned.length > TITLE_MAX_CHARS ? `${cleaned.slice(0, TITLE_MAX_CHARS - 1)}…` : cleaned
  }
  return undefined
}

export interface CatalogEntry {
  readonly slug: string
  readonly title?: string
  readonly kickoff: string
  readonly type: string
  readonly result: string
  readonly summary: string
  readonly root: CatalogRoot
  readonly dir: string
  readonly path: string
  readonly ledgered: boolean
  /** Lead present 背书；null = 部署 host 未观测到（未核，不冒充 false）。 */
  readonly presented: boolean | null
  /** meta 形状问题（缺行/枚举外/日期格式）；null = 形状检查通过。 */
  readonly metaProblem: string | null
}

export interface CatalogCounts {
  readonly total: number
  readonly active: number
  readonly archive: number
  readonly unledgered: number
  readonly presented: number
  readonly notPresented: number
  readonly presentUnknown: number
}

export interface DeliverablesCatalog {
  readonly schema: 1
  readonly generatedAt: string
  readonly counts: CatalogCounts
  readonly entries: readonly CatalogEntry[]
}

export interface CatalogScanEntry {
  readonly root: CatalogRoot
  readonly dir: string
  readonly fields: ReadonlyMap<string, string>
  /** 可选：自 `final.md` 首个 H1 提取的标题（UX-04，零额外 I/O）。 */
  readonly title?: string | undefined
  /** BUG-1159：parseMeta 的标量 problems（坏形状 slug 不得当身份键）。 */
  readonly problems?: readonly string[] | undefined
  readonly final: boolean
  readonly presented?: boolean | null
}

/** 成品 slug：`slug:` 缺失或空/空白 → 目录名（BUG-232 的单一判据）；BUG-1159 坏形状（problems 含 slug:）同样回落目录名。 */
export function deliverableSlug(fields: ReadonlyMap<string, string>, dir: string, problems?: readonly string[]): string {
  const raw = (fields.get('slug') ?? '').trim()
  if (raw === '') return slugFromDirName(dir)
  if (problems !== undefined && problems.some(problem => problem.startsWith('slug:'))) return slugFromDirName(dir)
  return raw
}

/**
 * meta 形状检查（唯一判据；成品面板与 tools/parity 共用；BUG-371）。
 * 语义：`kickoff`/`type` 缺失或空 = 缺行；`result` 可留空（未收口），只在非空时校验词表；
 * `slug` 可省略（由 `deliverableSlug` 回退目录名），但写成日期前缀形式 = 红（与台账 slug 对不上）。
 * 旧盘别名键与中文词先在 `metaFieldOf` / `normalizeMeta*` 归一，再按同一套词表判（BUG-568）。
 * @param fields - `parseMeta` 的字段表。
 * @returns 问题串（空 = 形状合法）。
 */
export function metaProblemsOf(fields: ReadonlyMap<string, string>): string[] {
  const problems: string[] = []
  for (const key of ['kickoff', 'type']) {
    if (metaFieldOf(fields, key) === '') problems.push(`缺行「${key}:」`)
  }
  const kickoff = metaFieldOf(fields, 'kickoff')
  if (kickoff !== '' && !isCalendarDate(kickoff)) problems.push(`kickoff 不是 YYYY-MM-DD：「${kickoff}」`)
  const type = normalizeMetaType(metaFieldOf(fields, 'type'))
  if (type !== '' && !META_TYPES.some(value => value === type)) problems.push(`type 不在词表：「${type}」`)
  const result = normalizeMetaResult(metaFieldOf(fields, 'result'))
  if (result !== '' && !META_RESULTS.some(value => value === result)) problems.push(`result 不在词表：「${result}」`)
  const slug = (fields.get('slug') ?? '').trim()
  if (slug !== '' && /^\d{4}-\d{2}-\d{2}-/.test(slug)) problems.push('slug 字段写剥前缀形式（不带日期前缀——日期住 kickoff 字段）')
  return problems
}
/**
 * BUG-1188：台账 slug 与成品 slug 的基名双向匹配（`2026-11-05-foo` ↔ `foo`）——与卷宗 BUG-546 的
 * `motionSlugMatches` 同判据；日期前缀不改变身份。台账解析本身不改。
 */
export function ledgerHasSlug(ledgerSlugs: ReadonlySet<string>, slug: string): boolean {
  if (ledgerSlugs.has(slug)) return true
  const base = slugFromDirName(slug)
  if (base !== slug && ledgerSlugs.has(base)) return true
  for (const candidate of ledgerSlugs) {
    if (slugFromDirName(candidate) === base) return true
  }
  return false
}

/** 把扫描结果折成稳定目录（kickoff 倒序、同日起 slug 升序）。 */
export function buildDeliverablesCatalog(input: {
  readonly entries: readonly CatalogScanEntry[]
  readonly ledgerSlugs: ReadonlySet<string>
  readonly generatedAt: string
}): DeliverablesCatalog {
  const rows: CatalogEntry[] = []
  for (const entry of input.entries) {
    if (!entry.final) continue
    const slug = deliverableSlug(entry.fields, entry.dir, entry.problems)
    const metaProblems = metaProblemsOf(entry.fields)
    const title = (entry.title ?? metaFieldOf(entry.fields, 'title')).trim()
    rows.push({
      slug,
      ...(title === '' ? {} : { title }),
      kickoff: metaFieldOf(entry.fields, 'kickoff'),
      type: normalizeMetaType(metaFieldOf(entry.fields, 'type')),
      result: normalizeMetaResult(metaFieldOf(entry.fields, 'result')),
      summary: metaFieldOf(entry.fields, 'summary'),
      root: entry.root,
      dir: entry.dir,
      path: `${entry.root}/${entry.dir}/final.md`,
      ledgered: ledgerHasSlug(input.ledgerSlugs, slug),
      presented: entry.presented ?? null,
      metaProblem: metaProblems.length === 0 ? null : metaProblems.join('；'),
    })
  }
  rows.sort((left, right) => right.kickoff.localeCompare(left.kickoff) || left.slug.localeCompare(right.slug))
  return {
    schema: 1,
    generatedAt: input.generatedAt,
    counts: {
      total: rows.length,
      active: rows.filter(row => row.root === RUN_BUNDLE_PATHS.deliverables).length,
      archive: rows.filter(row => row.root === RUN_BUNDLE_PATHS.archive).length,
      unledgered: rows.filter(row => !row.ledgered).length,
      presented: rows.filter(row => row.presented === true).length,
      notPresented: rows.filter(row => row.presented === false).length,
      presentUnknown: rows.filter(row => row.presented === null).length,
    },
    entries: rows,
  }
}

export type DeliverablesCatalogEntry = CatalogEntry

/** 客户端/读侧解析后的目录视图（不带 `counts`——视图从 `entries` 现算，避免第二份计数）。 */
export interface ParsedDeliverablesCatalog {
  readonly schema: 1
  readonly generatedAt: string
  readonly entries: readonly DeliverablesCatalogEntry[]
  /** 被跳过的坏形状条目数（BUG-310）。 */
  readonly skipped: number
}

/** 页签筛选档（UI 词表；纯类型住这里，标签仍在页签体）。 */
export type CatalogFilter = 'all' | 'active' | 'archive' | 'unledgered' | 'unpresented'

function isSafeCatalogRelPath(rel: string): boolean {
  if (rel === '' || rel.startsWith('/') || rel.includes('\\') || /[\u0000-\u001f\u007f]/.test(rel)) return false
  return rel.split('/').every(seg => seg !== '' && seg !== '.' && seg !== '..' && !seg.startsWith('-'))
}

function isSafeCatalogDir(dir: string): boolean {
  return dir === '' || isSafeCatalogRelPath(dir)
}

const catalogEnvelopeSchema = z.object({
  schema: z.literal(1),
  generatedAt: z.string().optional(),
  entries: z.array(z.unknown()),
})

const catalogEntrySchema = z.object({
  root: z.union([z.literal(RUN_BUNDLE_PATHS.deliverables), z.literal(RUN_BUNDLE_PATHS.archive)]).optional(),
  ledgered: z.boolean().optional(),
  presented: z.boolean().nullable().optional(),
  slug: z.string().optional(),
  title: z.string().optional(),
  path: z.string().optional(),
  kickoff: z.string().optional(),
  type: z.string().optional(),
  result: z.string().optional(),
  summary: z.string().optional(),
  dir: z.string().optional(),
  metaProblem: z.string().nullable().optional(),
})

/**
 * 解析生成索引（唯一家；形状校验 + 字段归一）。坏 JSON / 非 schema 1 返回 null。
 * @param text - 索引文件全文。
 * @returns 目录或 null。
 */
export function parseCatalog(text: string): ParsedDeliverablesCatalog | null {
  let raw: unknown
  try { raw = JSON.parse(text) } catch (error: unknown) {
    rethrowUnlessSyntaxError(error)
    return null
  }
  const envelope = catalogEnvelopeSchema.safeParse(raw)
  if (!envelope.success) return null
  const entries: DeliverablesCatalogEntry[] = []
  let skipped = 0
  for (const rawItem of envelope.data.entries) {
    const parsedItem = catalogEntrySchema.safeParse(rawItem)
    if (!parsedItem.success) { skipped += 1; continue }
    const item = parsedItem.data
    const root: CatalogRoot = item.root === RUN_BUNDLE_PATHS.archive ? RUN_BUNDLE_PATHS.archive : RUN_BUNDLE_PATHS.deliverables
    const slug = (item.slug ?? '').trim()
    const title = (item.title ?? '').trim()
    const path = (item.path ?? '').trim()
    const dir = (item.dir ?? '').trim()
    if (slug === '' || path === '' || !isSafeCatalogRelPath(path) || !isSafeCatalogDir(dir)) { skipped += 1; continue }
    entries.push({
      slug,
      ...(title === '' ? {} : { title }),
      kickoff: item.kickoff ?? '',
      type: item.type ?? '',
      result: item.result ?? '',
      summary: item.summary ?? '',
      root,
      dir,
      path,
      ledgered: item.ledgered !== false,
      presented: item.presented === true ? true : item.presented === false ? false : null,
      metaProblem: typeof item.metaProblem === 'string' && item.metaProblem.trim() !== '' ? item.metaProblem.trim() : null,
    })
  }
  return {
    schema: 1,
    generatedAt: envelope.data.generatedAt ?? '',
    entries,
    skipped,
  }
}

/** 过滤目录项。 */
export function filterCatalog(entries: readonly DeliverablesCatalogEntry[], filter: CatalogFilter): readonly DeliverablesCatalogEntry[] {
  if (filter === 'active') return entries.filter(entry => entry.root === RUN_BUNDLE_PATHS.deliverables)
  if (filter === 'archive') return entries.filter(entry => entry.root === RUN_BUNDLE_PATHS.archive)
  if (filter === 'unledgered') return entries.filter(entry => !entry.ledgered)
  if (filter === 'unpresented') return entries.filter(entry => entry.presented === false)
  return entries
}

/**
 * 动议台账里的 slug 集合（只认表行首列；格式家 = kb/motion-ledger.md）。
 * 直接复用台账权威解析的行有效性（列数/空行/分隔行/重复表头，BUG-362）：坏行不进「已入账」。
 * @param text - 台账全文。
 * @returns slug 集合。
 */
export function ledgerSlugsFromText(text: string): Set<string> {
  const { rows, badRows, headerOk } = parseMotionLedger(text)
  // 读齐边界：坏行/表头诊断是行有效性的一部分；坏行与表头不符都不进「已入账」。
  void badRows
  if (!headerOk) return new Set()
  return new Set(rows.map(row => row.slug).filter(slug => slug !== ''))
}
