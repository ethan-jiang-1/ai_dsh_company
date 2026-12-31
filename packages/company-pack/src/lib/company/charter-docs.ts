import { parseFrontmatterScalars, scanDocumentDetailed } from '../docs/markdown-shape.ts'
export { parseFrontmatterScalars, scanDocumentDetailed }
import { yamlScalar, yamlScalarOrProblem } from '../docs/yaml-scalar.ts'
import { isDutySessionId } from './duty-session.ts'
import { parentSessionIdOf } from '../shared/session-lineage.ts'
import { boundedFromCount, emptyBounded, type Bounded } from '../shared/bounded.ts'
import type { RoleId } from '../shared/role-copy.ts'

/**
 * V6.5 Slice 4：公司底牌（`.dsh-company/kb/company.md`）、签字红线（`.dsh-company/kb/policy-lines.md`）
 * 与跨工作区低调未决计数的纯函数解析器（浏览器安全，严禁硬编码政策数字，严守 `content-single-home`）。
 */
export interface PendingWorkspaceItemLike {
  readonly kind: string
  readonly sessionId: string
  readonly cwd?: string | undefined
}

export interface CompanyCharterInfo {
  readonly company: string
  readonly productName: string
  readonly productType: string
  readonly timeZone: string
  readonly isSample: boolean
  readonly bodyMarkdown?: string | undefined
}

export interface PolicyLineSummary {
  readonly label: string
  readonly detail: string
}

export type PolicyGateKind = 'signoff' | 'cosign' | 'guardrail'

export interface PolicyLineClassification {
  readonly gate: PolicyGateKind
  /** Co-guarding roles derived from visible text (empty = general company scope). */
  readonly roles: readonly RoleId[]
  /** Preferred lead specialist role to discuss adjustments with (defaults to 'ceo'). */
  readonly primaryRole: RoleId
}

export type PolicyLinesParseResult = Bounded<PolicyLineSummary>

export interface CrossWorkspacePendingSummary {
  readonly otherWorkspaces: number
  readonly pendingCount: number
}

const FULLWIDTH_COLON = String.fromCharCode(0xff1a)
// 同时兼容 `- **标签**: 说明`、`- **标签：** 说明`（中文冒号在加粗内）及 `* **Label**: ...`
const POLICY_BULLET_RE = new RegExp(`^[-*]\\s+\\*\\*([^*]+)\\*\\*\\s*(?:[:${FULLWIDTH_COLON}]\\s*)?(.+)$`)
const TRAILING_COLON_RE = new RegExp(`[:${FULLWIDTH_COLON}]\\s*$`)
const MAX_POLICY_LINES = 24

/** Shared line-read limits for `company.md` and `policy-lines.md` across Host RPC and Client workspace reads. */
export const CHARTER_READ_LIMIT = 200
export const POLICY_LINES_READ_LIMIT = 500

const u = (...codes: readonly number[]): string => String.fromCharCode(...codes)

// Legacy Chinese/English company.md top-level keys (non-UI parser tokens; encoded via char codes to keep src/lib CJK-literal-free).
export const LEGACY_CHARTER_KEY_MAP: ReadonlyMap<string, 'company' | 'productName' | 'productType' | 'timeZone' | 'sample'> = new Map([
  ['company', 'company'],
  [u(0x516c, 0x53f8, 0x540d), 'company'],
  [u(0x516c, 0x53f8), 'company'],
  ['productName', 'productName'],
  [u(0x4ea7, 0x54c1, 0x540d), 'productName'],
  [u(0x54c1, 0x724c, 0x540d), 'productName'],
  ['productType', 'productType'],
  [u(0x4ea7, 0x54c1, 0x7c7b, 0x578b), 'productType'],
  [u(0x54c1, 0x7c7b), 'productType'],
  ['timeZone', 'timeZone'],
  [u(0x65f6, 0x533a), 'timeZone'],
  ['sample', 'sample'],
  [u(0x6837, 0x4f8b), 'sample'],
])

const LEGACY_YES_TOKEN = u(0x662f)
const LEGACY_NO_TOKEN = u(0x5426)

const LEGACY_CHARTER_LINE_RE = new RegExp(`^([^:#>\\s][^:${FULLWIDTH_COLON}\\r\\n]*)\\s*[:${FULLWIDTH_COLON}]\\s*(.*)$`)

function unwrapPlaceholder(value: string): string {
  const trimmed = value.trim()
  if (trimmed === '' || (trimmed.startsWith('<') && trimmed.endsWith('>'))) return ''
  return trimmed
}

function isLegacySampleToken(value: string): boolean {
  const norm = value.trim().toLowerCase()
  return norm === 'true' || norm === 'false' || norm === LEGACY_YES_TOKEN || norm === LEGACY_NO_TOKEN
}

/**
 * 解析无 YAML frontmatter 的旧版中文/英文顶层键值对 `company.md`（BUG-592）。
 * 跳过 `#` 标题、`>` 注释与围栏代码块；同键首见优先避免正文示例行覆盖顶层配置；
 * `sample/样例` 仅认布尔词（避免正文 `样例：见下文` 误判）；`strictScalar: true` 遇坏引号返回 `null`。
 */
export function parseLegacyCharterFields(
  markdown: string,
  options?: { readonly strictScalar?: boolean },
): ReadonlyMap<string, string> | null {
  const fields = new Map<string, string>()
  const scan = scanDocumentDetailed(markdown)
  for (const entry of scan.lines) {
    if (!entry.structural) continue
    const trimmed = entry.text.trim()
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('>') || trimmed.startsWith('-') || trimmed.startsWith('*')) {
      continue
    }
    const match = LEGACY_CHARTER_LINE_RE.exec(trimmed)
    if (match === null) continue
    const rawKey = (match[1] ?? '').trim()
    const canonical = LEGACY_CHARTER_KEY_MAP.get(rawKey)
    if (!canonical || fields.has(canonical)) continue
    const rawValue = match[2] ?? ''
    if (options?.strictScalar === true) {
      const parsed = yamlScalarOrProblem(rawValue)
      if (parsed.problem !== null) return null
      const cleaned = unwrapPlaceholder(parsed.value)
      if (canonical === 'sample' && !isLegacySampleToken(cleaned)) continue
      fields.set(canonical, cleaned)
    } else {
      const cleaned = unwrapPlaceholder(yamlScalar(rawValue))
      if (canonical === 'sample' && !isLegacySampleToken(cleaned)) continue
      fields.set(canonical, cleaned)
    }
  }
  return fields.size === 0 ? null : fields
}

export function isSampleFlag(raw: string | undefined): boolean {
  const norm = (raw ?? '').trim().toLowerCase()
  return norm === 'true' || norm === LEGACY_YES_TOKEN
}

function extractCharterBody(trimmedMarkdown: string, hasFrontmatter: boolean): string | undefined {
  if (hasFrontmatter) {
    const lines = trimmedMarkdown.split(/\r?\n/)
    let closeIndex = -1
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i]?.trim() === '---') {
        closeIndex = i
        break
      }
    }
    if (closeIndex < 0) return undefined
    const body = lines.slice(closeIndex + 1).join('\n').trim()
    return body === '' ? undefined : body
  }
  const scan = scanDocumentDetailed(trimmedMarkdown)
  const strippedKeys = new Set<string>()
  const remaining: string[] = []
  for (const entry of scan.lines) {
    if (entry.structural) {
      const stripped = entry.text.trim()
      if (
        stripped !== ''
        && !stripped.startsWith('#')
        && !stripped.startsWith('>')
        && !stripped.startsWith('-')
        && !stripped.startsWith('*')
      ) {
        const match = LEGACY_CHARTER_LINE_RE.exec(stripped)
        const canonical = match === null ? undefined : LEGACY_CHARTER_KEY_MAP.get((match[1] ?? '').trim())
        if (canonical !== undefined && !strippedKeys.has(canonical)) {
          const cleaned = unwrapPlaceholder(yamlScalar(match?.[2] ?? ''))
          if (canonical !== 'sample' || isLegacySampleToken(cleaned)) {
            strippedKeys.add(canonical)
            continue
          }
        }
      }
    }
    remaining.push(entry.text)
  }
  const body = remaining.join('\n').trim()
  return body === '' ? undefined : body
}

/** 从 `.dsh-company/kb/company.md` 的 YAML frontmatter 或旧版中文键值对解析公司底牌与 `sample: true` 出厂标记（复用仓内唯一 `yamlScalar`）。 */
export function parseCompanyCharter(markdown: string | null | undefined): CompanyCharterInfo | null {
  if (typeof markdown !== 'string' || markdown.trim() === '') return null
  const trimmed = markdown.trimStart()
  // BUG-1154：与 client parseCompanyIdentity 统一 strictScalar 口径（坏引号整份作废，不再一侧 null 一侧部分保留）。
  const parsed = parseFrontmatterScalars(trimmed, { allowLooseKeys: true, strictScalar: true })
  if (parsed.unclosed || parsed.invalid) return null
  let fields: ReadonlyMap<string, string> | null
  if (parsed.present) {
    const map = new Map<string, string>()
    for (const [key, value] of parsed.fields) {
      map.set(key, unwrapPlaceholder(value))
    }
    // 与 client parseCompanyIdentity 同口径：frontmatter 分支只用 frontmatter 字段，不混正文 legacy 覆盖。
    fields = map
  } else {
    fields = parseLegacyCharterFields(trimmed, { strictScalar: true })
  }
  if (fields === null) return null
  const company = fields.get('company') ?? ''
  const productName = fields.get('productName') ?? ''
  const productType = fields.get('productType') ?? ''
  const timeZone = fields.get('timeZone') ?? ''
  const isSample = isSampleFlag(fields.get('sample'))
  if (company === '' && productName === '' && productType === '' && timeZone === '' && !fields.has('sample')) {
    return null
  }
  const bodyMarkdown = extractCharterBody(trimmed, parsed.present)
  return {
    company,
    productName,
    productType,
    timeZone,
    isSample,
    ...(bodyMarkdown === undefined ? {} : { bodyMarkdown }),
  }
}

/**
 * 动态提取 `.dsh-company/kb/policy-lines.md` 的一级签字与预算红线条目并诚实回报是否触发上限截断。
 */
export function parsePolicyLinesWithMeta(markdown: string | null | undefined): PolicyLinesParseResult {
  if (typeof markdown !== 'string' || markdown.trim() === '') return emptyBounded()
  const items: PolicyLineSummary[] = []
  let total = 0
  const scan = scanDocumentDetailed(markdown)
  for (const entry of scan.lines) {
    if (!entry.structural) continue
    const rawLine = entry.text
    const trimmed = rawLine.trim()
    if (trimmed === '' || trimmed.startsWith('>') || trimmed.startsWith('#')) continue
    // 只取顶格 `- **标签**: 说明`（不误拆缩进细则）
    if (rawLine.startsWith('  ') || rawLine.startsWith('\t')) continue
    const match = POLICY_BULLET_RE.exec(trimmed)
    if (match === null) continue
    const rawLabel = (match[1] ?? '').trim()
    const hasInnerColon = TRAILING_COLON_RE.test(rawLabel)
    const label = rawLabel.replace(TRAILING_COLON_RE, '').trim()
    const detail = (match[2] ?? '').replace(/\*\*([^*]+)\*\*/g, '$1').trim()
    // 若冒号既不在加粗内也不在加粗后，说明只是普通加粗段落而非 `标签: 说明` 红线行
    const betweenRaw = trimmed.slice(trimmed.indexOf('**', trimmed.indexOf('**') + 2) + 2)
    const hasOuterColon = new RegExp(`^\\s*[:${FULLWIDTH_COLON}]`).test(betweenRaw)
    if (!hasInnerColon && !hasOuterColon) continue
    if (label !== '' && detail !== '') {
      total += 1
      if (items.length < MAX_POLICY_LINES) {
        items.push({ label, detail })
      }
    }
  }
  return boundedFromCount(items, total)
}

/**
 * Verbatim detail segment of a top-level single-line policy bullet, before
 * `parsePolicyLinesWithMeta` strips Markdown emphasis. Inline editing uses this
 * source segment so a save-without-edit roundtrips byte-for-byte.
 */
export function extractPolicyDetailRaw(rawLine: string): string | null {
  if (rawLine.startsWith('  ') || rawLine.startsWith('\t')) return null
  const trimmed = rawLine.trim()
  const match = POLICY_BULLET_RE.exec(trimmed)
  if (match === null) return null
  const rawLabel = (match[1] ?? '').trim()
  const hasInnerColon = TRAILING_COLON_RE.test(rawLabel)
  const afterLabel = trimmed.slice(trimmed.indexOf('**', trimmed.indexOf('**') + 2) + 2)
  const hasOuterColon = new RegExp(`^\\s*[:${FULLWIDTH_COLON}]`).test(afterLabel)
  if (!hasInnerColon && !hasOuterColon) return null
  return match[2] ?? null
}

// Non-UI keyword tokens for CJK policy-line classification (encoded via char codes to keep src/lib CJK-literal-free).
const KW_DUAL_SIGN = u(0x53cc, 0x7b7e) // 双签
const KW_NO_SIGN = u(0x4e0d, 0x7b7e, 0x5b57) // 不签字
const KW_NOT_TRIGGER = u(0x4e0d, 0x53d1, 0x8d77) // 不发起
const KW_COSIGN = u(0x4f1a, 0x7b7e) // 会签
const KW_MARGIN = u(0x6bdb, 0x5229) // 毛利
const KW_FINANCE = u(0x8d22, 0x52a1) // 财务
const KW_FIXED_COST = u(0x56fa, 0x5b9a, 0x652f, 0x51fa) // 固定支出
const KW_PARALLEL = u(0x5e76, 0x884c) // 并行
const KW_DELIVERY_CAP = u(0x4ea4, 0x4ed8, 0x4e0a, 0x9650) // 交付上限
const KW_INFRA = u(0x57fa, 0x7840, 0x8bbe, 0x65bd) // 基础设施
const KW_PILOT = u(0x8bd5, 0x70b9) // 试点
const KW_CLOUD = u(0x4e91) // 云
const KW_DISCOUNT = u(0x6298, 0x6263) // 折扣
const KW_CUSTOMER_CONCESSION = u(0x5bf9, 0x5ba2) // 对客
const KW_QUOTE = u(0x62a5, 0x4ef7) // 报价
const KW_MAINT_FEE = u(0x7ef4, 0x62a4, 0x5e74, 0x8d39) // 维护年费
const KW_BRAND = u(0x54c1, 0x724c) // 品牌
const KW_MARKET = u(0x5e02, 0x573a) // 市场

function hasAnyKeyword(lower: string, patterns: readonly (string | RegExp)[]): boolean {
  for (const pat of patterns) {
    if (typeof pat === 'string') {
      if (lower.includes(pat)) return true
    } else if (pat.test(lower)) {
      return true
    }
  }
  return false
}

/**
 * Derive execution gate kind and co-guarding roles strictly from visible policy text
 * (zero hidden HTML comments; preserves policy-lines.md as clean human Markdown).
 */
export function classifyPolicyLine(line: PolicyLineSummary): PolicyLineClassification {
  const combined = `${line.label} ${line.detail}`.toLowerCase()
  // Strip negated request_signoff disclaimers (e.g. "no request_signoff" / "不发起 request_signoff")
  // so written co-sign lines are not misclassified as dual-signoff approval gates.
  const positiveGateText = combined
    .replace(new RegExp(`${KW_NOT_TRIGGER}\\s*\`?request_signoff\`?`, 'g'), '')
    .replace(/\bno\s+`?request_signoff`?/g, '')
  const isSignoff = hasAnyKeyword(positiveGateText, [
    'request_signoff',
    'dual sign',
    'double sign',
    'dual approval',
    'dual-sign',
    KW_DUAL_SIGN,
    KW_NO_SIGN,
  ])
  const isCosign = !isSignoff && hasAnyKeyword(positiveGateText, ['co-sign', 'cosign', KW_COSIGN])
  const gate: PolicyGateKind = isSignoff ? 'signoff' : isCosign ? 'cosign' : 'guardrail'

  const roles: RoleId[] = []
  const addRole = (role: RoleId): void => {
    if (!roles.includes(role)) roles.push(role)
  }
  if (hasAnyKeyword(combined, [/\bcfo\b/, 'finance', 'margin', 'fixed cost', 'fixed expense', 'cash', KW_MARGIN, KW_FINANCE, KW_FIXED_COST])) {
    addRole('cfo')
  }
  if (hasAnyKeyword(combined, [/\bceo\b/, 'dual sign', 'double sign', 'dual approval', KW_DUAL_SIGN])) {
    addRole('ceo')
  }
  if (hasAnyKeyword(combined, [/\bcoo\b/, /\bpmo\b/, 'parallel', 'delivery cap', 'capacity', 'throughput', KW_PARALLEL, KW_DELIVERY_CAP])) {
    addRole('coo')
  }
  if (hasAnyKeyword(combined, ['vp-eng', 'vp_eng', /\bsre\b/, 'infra', 'cloud', /\bapi\b/, 'pilot', 'engineering', 'schema', KW_INFRA, KW_PILOT, KW_CLOUD])) {
    addRole('vp-eng')
  }
  if (hasAnyKeyword(combined, ['vp-sales', 'vp_sales', 'discount', 'pricing', 'quote', 'maintenance fee', 'maintenance', KW_DISCOUNT, KW_CUSTOMER_CONCESSION, KW_QUOTE, KW_MAINT_FEE])) {
    addRole('vp-sales')
  }
  if (hasAnyKeyword(combined, [/\bcmo\b/, 'brand', 'marketing', KW_BRAND, KW_MARKET])) {
    addRole('cmo')
  }

  const specialist = roles.find(role => role !== 'ceo')
  const primaryRole: RoleId = specialist ?? 'ceo'
  return { gate, roles, primaryRole }
}

/**
 * Identify top-level policy labels that have indented multi-line sub-clauses
 * (e.g. SoD checklists), so UI & CAS writers treat them as complex clauses and degrade safely.
 */
export function detectComplexPolicyLabels(markdown: string | null | undefined): ReadonlySet<string> {
  const complex = new Set<string>()
  if (typeof markdown !== 'string' || markdown.trim() === '') return complex
  const scan = scanDocumentDetailed(markdown)
  let currentLabel: string | null = null
  for (const entry of scan.lines) {
    if (!entry.structural) continue
    const rawLine = entry.text
    const trimmed = rawLine.trim()
    if (trimmed === '') continue
    if (trimmed.startsWith('#') || trimmed.startsWith('>')) {
      currentLabel = null
      continue
    }
    if (rawLine.startsWith('  ') || rawLine.startsWith('\t')) {
      if (currentLabel !== null) complex.add(currentLabel)
      continue
    }
    const match = POLICY_BULLET_RE.exec(trimmed)
    if (match === null) {
      currentLabel = null
      continue
    }
    const rawLabel = (match[1] ?? '').trim()
    const hasInnerColon = TRAILING_COLON_RE.test(rawLabel)
    const betweenRaw = trimmed.slice(trimmed.indexOf('**', trimmed.indexOf('**') + 2) + 2)
    const hasOuterColon = new RegExp(`^\\s*[:${FULLWIDTH_COLON}]`).test(betweenRaw)
    currentLabel = (hasInnerColon || hasOuterColon) ? rawLabel.replace(TRAILING_COLON_RE, '').trim() : null
  }
  return complex
}

/**
 * Clean company.md body for end-user display: strips deployment/hash blockquote notes (`> ...`),
 * and hides bare template headings when no business prose exists. The latter depends on
 * the body shape, never on the sample flag: activating a real company must not expose a
 * template-only `公司身份（部署配置——出厂样例）` heading as the business intro.
 */
export function formatCharterBodyForDisplay(bodyMarkdown: string | undefined): string {
  if (typeof bodyMarkdown !== 'string' || bodyMarkdown.trim() === '') return ''
  const scan = scanDocumentDetailed(bodyMarkdown)
  const kept: string[] = []
  let hasNonHeadingProse = false
  for (const entry of scan.lines) {
    const trimmed = entry.text.trim()
    if (entry.structural && trimmed.startsWith('>')) continue
    if (trimmed !== '' && (!entry.structural || !trimmed.startsWith('#'))) {
      hasNonHeadingProse = true
    }
    kept.push(entry.text)
  }
  if (!hasNonHeadingProse) return ''
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export interface PendingSessionSummaryLike {
  readonly cwd?: string
  readonly parentId?: string
  readonly parentSessionId?: string
}

function resolveSessionCwd(
  byId: Readonly<Record<string, PendingSessionSummaryLike | undefined>>,
  sessionId: string,
): string | undefined {
  let cursor: string | undefined = sessionId
  const visited = new Set<string>()
  while (cursor !== undefined) {
    if (visited.has(cursor)) break
    visited.add(cursor)
    const row: PendingSessionSummaryLike | undefined = byId[cursor]
    if (typeof row?.cwd === 'string' && row.cwd.trim() !== '') return row.cwd
    cursor = parentSessionIdOf(row)
  }
  return undefined
}

/**
 * 在严守 `BUG-563` 多工作区隔离（不把异盘条目混进本盘列表）的前提下，
 * 统计「其它工作区」的未决拍板数与工作区数（沿子代理父链追溯 cwd，缺席时回退 `item.cwd`），供 HQ 顶栏低调防漏提醒。
 */
export function summarizeCrossWorkspacePending(
  items: readonly PendingWorkspaceItemLike[],
  byId: Readonly<Record<string, PendingSessionSummaryLike | undefined>>,
  currentCwd: string | undefined,
  excludedSessionIds?: ReadonlySet<string>,
): CrossWorkspacePendingSummary {
  if (typeof currentCwd !== 'string' || currentCwd.trim() === '') {
    return { otherWorkspaces: 0, pendingCount: 0 }
  }
  const workspaces = new Set<string>()
  let pendingCount = 0
  for (const item of items) {
    if (item.kind === 'completion') continue
    // BUG-828：duty-* 升级提问属于本节点值班会话，不计入「其它工作区」提醒。
    if (isDutySessionId(item.sessionId)) continue
    if (excludedSessionIds?.has(item.sessionId) === true) continue
    const cwd = resolveSessionCwd(byId, item.sessionId) ?? (typeof item.cwd === 'string' && item.cwd.trim() !== '' ? item.cwd : undefined)
    if (typeof cwd !== 'string' || cwd.trim() === '' || cwd === currentCwd) continue
    workspaces.add(cwd)
    pendingCount += 1
  }
  return {
    otherWorkspaces: workspaces.size,
    pendingCount,
  }
}
