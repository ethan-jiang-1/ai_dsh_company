import { yamlScalar } from '../docs/yaml-scalar.ts'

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
}

export interface PolicyLineSummary {
  readonly label: string
  readonly detail: string
}

export interface PolicyLinesParseResult {
  readonly items: readonly PolicyLineSummary[]
  readonly truncated: boolean
}

export interface CrossWorkspacePendingSummary {
  readonly otherWorkspaces: number
  readonly pendingCount: number
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---/
const FULLWIDTH_COLON = String.fromCharCode(0xff1a)
// 同时兼容 `- **标签**: 说明`、`- **标签：** 说明`（中文冒号在加粗内）及 `* **Label**: ...`
const POLICY_BULLET_RE = new RegExp(`^[-*]\\s+\\*\\*([^*]+)\\*\\*\\s*(?:[:${FULLWIDTH_COLON}]\\s*)?(.+)$`)
const TRAILING_COLON_RE = new RegExp(`[:${FULLWIDTH_COLON}]\\s*$`)
const MAX_POLICY_LINES = 24

function cleanCharterScalar(raw: string): string {
  const parsed = yamlScalar(raw).trim()
  if (parsed === '' || (parsed.startsWith('<') && parsed.endsWith('>'))) return ''
  return parsed
}

/** 从 `.dsh-company/kb/company.md` 的 YAML frontmatter 解析公司底牌与 `sample: true` 出厂标记（复用仓内唯一 `yamlScalar`）。 */
export function parseCompanyCharter(markdown: string | null | undefined): CompanyCharterInfo | null {
  if (typeof markdown !== 'string' || markdown.trim() === '') return null
  const match = FRONTMATTER_RE.exec(markdown.trimStart())
  if (match === null) return null
  const fields = new Map<string, string>()
  for (const rawLine of (match[1] ?? '').split(/\r?\n/)) {
    const idx = rawLine.indexOf(':')
    if (idx <= 0) continue
    const key = rawLine.slice(0, idx).trim()
    const value = cleanCharterScalar(rawLine.slice(idx + 1))
    if (key !== '') fields.set(key, value)
  }
  const company = fields.get('company') ?? ''
  const productName = fields.get('productName') ?? ''
  const productType = fields.get('productType') ?? ''
  const timeZone = fields.get('timeZone') ?? ''
  const sampleRaw = (fields.get('sample') ?? '').toLowerCase()
  const isSample = sampleRaw === 'true'
  if (company === '' && productName === '' && productType === '' && timeZone === '' && !fields.has('sample')) {
    return null
  }
  return {
    company,
    productName,
    productType,
    timeZone,
    isSample,
  }
}

/**
 * 动态提取 `.dsh-company/kb/policy-lines.md` 的一级签字与预算红线条目并诚实回报是否触发上限截断。
 */
export function parsePolicyLinesWithMeta(markdown: string | null | undefined): PolicyLinesParseResult {
  if (typeof markdown !== 'string' || markdown.trim() === '') return { items: [], truncated: false }
  const items: PolicyLineSummary[] = []
  let truncated = false
  let inFence = false
  for (const rawLine of markdown.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (trimmed.startsWith('```')) {
      inFence = !inFence
      continue
    }
    if (inFence || trimmed === '' || trimmed.startsWith('>') || trimmed.startsWith('#')) continue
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
      if (items.length >= MAX_POLICY_LINES) {
        truncated = true
        break
      }
      items.push({ label, detail })
    }
  }
  return { items, truncated }
}

/**
 * 动态提取 `.dsh-company/kb/policy-lines.md` 的一级签字与预算红线条目（零硬编码数值）。
 * 跳过 blockquote 注释与二级缩进说明行，仅取当前盘上真实写出的红线。
 */
export function parsePolicyLines(markdown: string | null | undefined): readonly PolicyLineSummary[] {
  const { items } = parsePolicyLinesWithMeta(markdown)
  return items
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
    cursor = typeof row?.parentId === 'string' && row.parentId !== ''
      ? row.parentId
      : typeof row?.parentSessionId === 'string' && row.parentSessionId !== ''
        ? row.parentSessionId
        : undefined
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
