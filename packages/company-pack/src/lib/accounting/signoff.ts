/**
 * 审批闸门纯函数（驾驶舱②切片二）：签字线触线 → 审批请求的映射。
 *
 * 工具面（`src/index.ts` 的 `request_signoff`）消费；keyless 单测 = `tests/lib/accounting/signoff.spec.ts`。
 * 机制语义（vendor `user-approval`）：一次性审批、轮内有效、无应答者 fail-closed；
 * 事件对 `approval/asked` + `approval/decided` 进会话日志（审计），浏览器侧官方 `ui-approval`
 * 面板应答，注意力中心观察者跨会话显示。
 */

import { RUN_BUNDLE_DIR_RE, RUN_BUNDLE_PATHS } from '../shared/run-bundle-paths.ts'

/** 红线标尺对照（可选结构化字段，供闸门 B 双签卡渲染 `tabular-nums` 红线对比）。 */
export interface SignoffMetricComparison {
  readonly label: string
  readonly actual: string
  readonly threshold: string
}

/** 参与高管立场摘要（可选结构化字段，保留分歧不抹平）。 */
export interface SignoffExecutiveStance {
  readonly role: string
  readonly verdict: string
  readonly summary: string
}

/** `request_signoff` 工具的入参（模型侧 schema 同形；旧版 3 字段 100% 向下兼容）。 */
export interface SignoffRequest {
  /** 触的哪条签字线（如「毛利线双签」「折扣线双签」；具体数值见部署 policy）。 */
  readonly line: string
  /** 一句话：具体要人拍什么（带数字）。 */
  readonly summary: string
  /** 可选补充：考虑过的选项与其数字。 */
  readonly detail?: string
  /** 可选红线标尺对照（实际值 vs 政策阈值）。 */
  readonly metric?: SignoffMetricComparison
  /** 可选参与高管立场摘要（最多保留 6 条）。 */
  readonly stances?: readonly SignoffExecutiveStance[]
}

/** 语言选择（与 `CompanyLanguageState.text` 同签名；缺省 zh 保持旧调用方行为）。 */
type SignoffText = (zh: string, en: string) => string

/** 解析后的签字请求结构（供 client 双签卡结构化展示红线/决策要点/备选对比/高管立场）。 */
export interface ParsedSignoffReason {
  readonly line: string
  readonly summary: string
  readonly detail: string
  readonly metric?: SignoffMetricComparison
  readonly stances?: readonly SignoffExecutiveStance[]
}

const METRIC_LINE_PREFIX = '[metric] '
const STANCE_LINE_PREFIX = '[stance] '
const DETAIL_LINE_PREFIX = '[detail] '
const LINE_LINE_PREFIX = '[line] '
const DETAIL_MARKER_ONLY = '[detail]'
const MAX_SIGNOFF_STANCES = 6

const ZH_CLOSE_PAREN = String.fromCharCode(0xff09)
const ZH_OPEN_PAREN = String.fromCharCode(0xff08)
const ZH_COLON_CHAR = String.fromCharCode(0xff1a)

function cleanSingleLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

function cleanPipeCell(value: string): string {
  return cleanSingleLine(value).replace(/\|/g, '/').trim()
}

/** 逆向平衡括号查找尾段括号起点，兼容 detail 内含嵌套括号（如 `Option A (26%) vs Option B (31%)`）。 */
function findBalancedTrailingGroup(raw: string, openChar: string, closeChar: string): number {
  if (!raw.endsWith(closeChar)) return -1
  let depth = 0
  for (let i = raw.length - 1; i >= 0; i -= 1) {
    const ch = raw[i]
    if (ch === closeChar) {
      depth += 1
    } else if (ch === openChar) {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function hasBalancedParens(text: string, openChar: string, closeChar: string): boolean {
  let depth = 0
  for (const ch of text) {
    if (ch === openChar) depth += 1
    else if (ch === closeChar) {
      depth -= 1
      if (depth < 0) return false
    }
  }
  return depth === 0
}

/** 审批请求的 reason（给应答人看的）：`<签字线>：<摘要>（<补充>）`；有结构化红线/立场时在换行后附带可逆解析行。 */
export function signoffReason(request: SignoffRequest, text: SignoffText = zh => zh): string {
  const line = cleanSingleLine(request.line)
  const summary = cleanSingleLine(request.summary)
  const detail = typeof request.detail === 'string' ? cleanSingleLine(request.detail) : ''
  // BUG-1004：detail 含不平衡括号时也启用结构化 [detail] 行，避免末尾括号往返截断。
  const detailUnbalanced = detail !== '' && (
    !hasBalancedParens(detail, '(', ')') || !hasBalancedParens(detail, ZH_OPEN_PAREN, ZH_CLOSE_PAREN)
  )
  const needsStructuredDetail = summary.endsWith(ZH_CLOSE_PAREN) || summary.endsWith(')') || detailUnbalanced
  const needsStructuredLine = line.includes(ZH_COLON_CHAR) || line.includes(': ')
  const base = text(`${line}${ZH_COLON_CHAR}${summary}`, `${line}: ${summary}`)
  const header = detail === '' || needsStructuredDetail
    ? base
    : text(`${base}${ZH_OPEN_PAREN}${detail}${ZH_CLOSE_PAREN}`, `${base} (${detail})`)

  const extraLines: string[] = []
  if (needsStructuredLine) {
    extraLines.push(`${LINE_LINE_PREFIX}${line}`)
  }
  if (needsStructuredDetail) {
    extraLines.push(detail === '' ? DETAIL_MARKER_ONLY : `${DETAIL_LINE_PREFIX}${detail}`)
  }
  if (request.metric !== undefined) {
    const label = cleanPipeCell(request.metric.label)
    const actual = cleanPipeCell(request.metric.actual)
    const threshold = cleanPipeCell(request.metric.threshold)
    if (label !== '' && actual !== '' && threshold !== '') {
      extraLines.push(`${METRIC_LINE_PREFIX}${label} | ${actual} | ${threshold}`)
    }
  }
  if (request.stances !== undefined && request.stances.length > 0) {
    for (const item of request.stances.slice(0, MAX_SIGNOFF_STANCES)) {
      const role = cleanPipeCell(item.role)
      const verdict = cleanPipeCell(item.verdict)
      const summary = cleanPipeCell(item.summary)
      if (role !== '' && verdict !== '' && summary !== '') {
        extraLines.push(`${STANCE_LINE_PREFIX}${role} | ${verdict} | ${summary}`)
      }
    }
  }
  return extraLines.length === 0 ? header : `${header}\n${extraLines.join('\n')}`
}

/**
 * 反解析 `signoffReason` 生成的审批理由（兼容 zh `：/（）` 与 en `:/()` 两种格式及可选 `[metric]`/`[stance]` 结构行）。
 * 格式不匹配时将原文落入 `summary`，保证不丢信息；无扩展行时返回纯 `{ line, summary, detail }` 保持向下兼容。
 */
export function parseSignoffReason(reason: string | undefined): ParsedSignoffReason {
  const full = reason?.trim() ?? ''
  if (full === '') return { line: '', summary: '', detail: '' }

  const lines = full.split(/\r?\n/)
  const headerLines: string[] = []
  let metric: SignoffMetricComparison | undefined
  let explicitDetail: string | undefined
  let hasExplicitDetail = false
  let explicitLine: string | undefined
  const stances: SignoffExecutiveStance[] = []
  for (const [lineIdx, rawLine] of lines.entries()) {
    const trimmed = rawLine.trim()
    // BUG-998 / BUG-1004：全部扩展标记行均仅在非首行解析，首行标题不得被吞噬或伪造立场/字段。
    if (lineIdx > 0 && trimmed === DETAIL_MARKER_ONLY) {
      hasExplicitDetail = true
      continue
    } else if (lineIdx > 0 && trimmed.startsWith(DETAIL_LINE_PREFIX)) {
      hasExplicitDetail = true
      const value = trimmed.slice(DETAIL_LINE_PREFIX.length).trim()
      if (value !== '') {
        explicitDetail = explicitDetail === undefined ? value : `${explicitDetail} ${value}`
      }
      continue
    } else if (lineIdx > 0 && trimmed.startsWith(LINE_LINE_PREFIX)) {
      const value = trimmed.slice(LINE_LINE_PREFIX.length).trim()
      if (value !== '' && explicitLine === undefined) {
        explicitLine = value
        continue
      }
    } else if (lineIdx > 0 && trimmed.startsWith(METRIC_LINE_PREFIX)) {
      const [label = '', actual = '', threshold = ''] = trimmed.slice(METRIC_LINE_PREFIX.length).split('|').map(p => p.trim())
      if (label !== '' && actual !== '' && threshold !== '') {
        metric = { label, actual, threshold }
        continue
      }
    } else if (lineIdx > 0 && trimmed.startsWith(STANCE_LINE_PREFIX)) {
      const parts = trimmed.slice(STANCE_LINE_PREFIX.length).split('|').map(p => p.trim())
      const [role = '', verdict = ''] = parts
      if (parts.length >= 3 && role !== '' && verdict !== '' && parts[2] !== '' && stances.length < MAX_SIGNOFF_STANCES) {
        stances.push({ role, verdict, summary: parts.slice(2).join(' | ') })
        continue
      }
    }
    headerLines.push(rawLine)
  }

  const raw = headerLines.join('\n').trim()
  let body = raw
  let detail = explicitDetail ?? ''
  // Full-width CJK punctuation produced by zh signoffReason (kept via code points for static-audit ratchet)
  const ZH_CLOSE = String.fromCharCode(0xff09)
  const ZH_OPEN = String.fromCharCode(0xff08)
  const ZH_COLON = String.fromCharCode(0xff1a)
  if (!hasExplicitDetail) {
    if (raw.endsWith(ZH_CLOSE)) {
      const open = findBalancedTrailingGroup(raw, ZH_OPEN, ZH_CLOSE)
      if (open > 0) {
        detail = raw.slice(open + 1, -1).trim()
        body = raw.slice(0, open).trim()
      }
    } else if (raw.endsWith(')')) {
      const open = findBalancedTrailingGroup(raw, '(', ')')
      if (open > 1 && raw[open - 1] === ' ') {
        detail = raw.slice(open + 1, -1).trim()
        body = raw.slice(0, open - 1).trim()
      }
    }
  }

  const extras = {
    ...(metric === undefined ? {} : { metric }),
    ...(stances.length === 0 ? {} : { stances }),
  }
  if (explicitLine !== undefined) {
    const zhPrefix = `${explicitLine}${ZH_COLON}`
    if (body.startsWith(zhPrefix)) {
      return {
        line: explicitLine,
        summary: body.slice(zhPrefix.length).trim(),
        detail,
        ...extras,
      }
    }
    const enPrefix = `${explicitLine}: `
    if (body.startsWith(enPrefix)) {
      return {
        line: explicitLine,
        summary: body.slice(enPrefix.length).trim(),
        detail,
        ...extras,
      }
    }
  }
  const zhSep = body.indexOf(ZH_COLON)
  const enSep = body.indexOf(': ')
  const sepIndex = zhSep >= 0 && (enSep < 0 || zhSep < enSep) ? zhSep : enSep
  if (sepIndex < 0) return { line: '', summary: body, detail, ...extras }
  const sepLen = body[sepIndex] === ZH_COLON ? 1 : 2
  // BUG-1203：空 line 时首个分隔符（sepIndex === 0）不是 summary 的一部分——剥掉它，不留前导冒号。
  if (sepIndex === 0) return { line: '', summary: body.slice(sepLen).trim(), detail, ...extras }
  return {
    line: body.slice(0, sepIndex).trim(),
    summary: body.slice(sepIndex + sepLen).trim(),
    detail,
    ...extras,
  }
}

/** 审批结果 → 模型侧提示语（工具结果带一句人话，模型据此决定落稿 / 调整 / veto）。 */
export function signoffDecisionNote(decision: string, text: SignoffText = zh => zh): string {
  switch (decision) {
    case 'allowed-once': return text('已批准本次（一次性）——可按结论落稿。', 'Allowed once — you may finalize the conclusion.')
    case 'rejected': return text('被拒绝——若有补充条件请按拒绝意见调整结论，否则先追问条件或行使 veto。', 'Rejected — adjust the conclusion per any follow-up rejection condition from the user, or ask for criteria / exercise your veto.')
    case 'cancelled': return text('请求被撤回——不要按原结论落稿，等待新指令。', 'The request was withdrawn — do not finalize the original conclusion; wait for new instructions.')
    default: return text('无人应答（fail-closed）——不要按原结论落稿；把该事项写进稿件未决项并告知 CEO。', 'No decision (fail-closed) — do not finalize the original conclusion; record the item as an open question in the deliverable and tell the CEO.')
  }
}

const DELIVERABLE_SLUG_RE = /^[a-z0-9](?:[a-z0-9._-]{0,78}[a-z0-9_-])?$/i
const DELIVERABLE_TAG_RE = /\[deliverable:\s*([a-z0-9](?:[a-z0-9._-]{0,78}[a-z0-9_-])?)\s*\]/i
const DELIVERABLE_PATH_RE = new RegExp(
  `(?:^|[\\s([{"':=/\`])(?:${RUN_BUNDLE_DIR_RE}/)?deliverables/([a-z0-9](?:[a-z0-9._-]{0,78}[a-z0-9_-])?)(?:/|$|\\s|\\]|\\)|` + '`)',
  'i',
)
const SIGNOFF_REQUEST_TAG_RE = /\[signoff-request:\s*([a-z0-9][a-z0-9_-]{0,127})\s*\]/i

/** Validate a deliverable directory slug for per-deliverable signoff file paths. */
export function isValidDeliverableSlug(slug: string): boolean {
  return DELIVERABLE_SLUG_RE.test(slug) && !slug.includes('..') && !slug.includes('/') && !slug.includes('\\')
}

/** Extract a deliverable slug from text markers (`[deliverable: <slug>]` or `deliverables/<slug>`). */
export function extractSignoffDeliverableSlug(...texts: readonly (string | undefined)[]): string | undefined {
  for (const raw of texts) {
    if (typeof raw !== 'string' || raw.trim() === '') continue
    const tagged = DELIVERABLE_TAG_RE.exec(raw)?.[1]
    if (tagged !== undefined && isValidDeliverableSlug(tagged)) return tagged
    const pathed = DELIVERABLE_PATH_RE.exec(raw)?.[1]
    if (pathed !== undefined && isValidDeliverableSlug(pathed)) return pathed
  }
  return undefined
}

/** Extract the unique signoff request id from the prefill prompt (or any explicit message text). */
export function extractSignoffRequestId(...texts: readonly (string | undefined)[]): string | undefined {
  for (const raw of texts) {
    if (typeof raw !== 'string' || raw.trim() === '') continue
    const requestId = SIGNOFF_REQUEST_TAG_RE.exec(raw)?.[1]
    if (requestId !== undefined) return requestId
  }
  return undefined
}

/** Resolve signoff markdown path: per-deliverable when slug is known, else legacy flat path. */
export function resolveSignoffRecordPath(role: string, deliverableSlug?: string): string {
  if (deliverableSlug !== undefined && isValidDeliverableSlug(deliverableSlug)) {
    return `${RUN_BUNDLE_PATHS.deliverables}/${deliverableSlug}/signoffs/${role}.md`
  }
  return `${RUN_BUNDLE_PATHS.signoffs}/${role}.md`
}

const SHA256_HEX_RE = /^[0-9a-f]{64}$/iu

/** Render the owner-side signoff record written to `.dsh-company/signoffs/<role>.md` or per-deliverable path. */
export function renderSignoffRecord(input: {
  readonly role: string
  readonly decision: string
  readonly decidedAt: string
  readonly request: SignoffRequest
  readonly callId?: string
  readonly deliverableSlug?: string
  readonly artifactSha256?: string
}): string {
  const lines = [
    `# Signoff record · ${input.role}`,
    '',
    `- decision: ${input.decision}`,
    `- decidedAt: ${input.decidedAt}`,
    ...(input.deliverableSlug !== undefined && isValidDeliverableSlug(input.deliverableSlug)
      ? [`- deliverable: ${input.deliverableSlug}`]
      : []),
    ...(input.artifactSha256 !== undefined && SHA256_HEX_RE.test(input.artifactSha256)
      ? [`- artifactSha256: ${input.artifactSha256.toLowerCase()}`]
      : []),
    ...(input.callId === undefined ? [] : [`- callId: ${input.callId}`]),
    `- line: ${cleanSingleLine(input.request.line)}`,
    `- summary: ${cleanSingleLine(input.request.summary)}`,
  ]
  if (input.request.detail !== undefined && input.request.detail.trim() !== '') {
    lines.push(`- detail: ${cleanSingleLine(input.request.detail)}`)
  }
  if (input.request.metric !== undefined) {
    lines.push(`- metric: ${cleanSingleLine(input.request.metric.label)} | actual ${cleanSingleLine(input.request.metric.actual)} | threshold ${cleanSingleLine(input.request.metric.threshold)}`)
  }
  for (const stance of input.request.stances ?? []) {
    lines.push(`- stance: ${cleanSingleLine(stance.role)} | ${cleanSingleLine(stance.verdict)} | ${cleanSingleLine(stance.summary)}`)
  }
  return `${lines.join('\n')}\n`
}
