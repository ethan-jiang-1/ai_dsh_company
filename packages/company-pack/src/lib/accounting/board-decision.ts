/**
 * V6.5 Slice 3 闸门 A：董事会分歧决策元数据纯解析器（`ctx.userQuestions` / `PendingQuestion` 协议复用，零假 RPC）。
 *
 * 严格鸭子类型与显式标记门控：优先读 `AskUserQuestionItem.detail`，缺席时回退读 `AskUserQuestionItem.question`
 * （真 DSH `@deepseek-ai/dsh-tool-ask-user` timed/legacy 与 `user-questions` projection 仅透传 `question` 字段）；
 * 仅当文本含显式 `board-decision` 结构块（```` ```board-decision ... ``` ```` 或 `<!-- company-board-decision -->`）
 * 且成功解析出至少一条红线指标或高管立场时匹配；普通 `ask_user_question` 与 `plan-review` 一律返回 `null` 100% 透传上游 `QuestionComposer`。
 */
import { isRoleId, type RoleId } from '../shared/role-copy.ts'
import { normalizeSeatRoleId } from '../presence/session-events.ts'

export type BoardDecisionMetricTone = 'ok' | 'warn' | 'danger' | 'neutral'
export type BoardDecisionStanceKind = 'support' | 'oppose' | 'caution' | 'neutral'

export interface BoardDecisionMetric {
  readonly label: string
  readonly actual: string
  readonly threshold?: string
  readonly tone?: BoardDecisionMetricTone
}

export interface BoardDecisionStance {
  readonly role: string
  readonly roleId?: RoleId
  readonly stance: BoardDecisionStanceKind
  readonly label?: string
  readonly summary: string
}

export interface BoardDecisionMeta {
  readonly topic?: string
  readonly metrics: readonly BoardDecisionMetric[]
  readonly stances: readonly BoardDecisionStance[]
  readonly notes?: string
  /** 当元数据嵌于 `question.question` 时，剥离标记块后的干净业务提问正文。 */
  readonly cleanQuestion?: string
}

export interface BoardDecisionQuestionLike {
  readonly id?: string
  readonly header?: string
  readonly question?: string
  readonly detail?: string
  readonly intent?: { readonly kind?: string }
}

const FENCE_RE = /```board-decision[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```(?=[ \t]*(?:\r?\n|$))/i
const HTML_MARKER = '<!-- company-board-decision -->'
const FULLWIDTH_COLON = String.fromCharCode(0xff1a)
const FULLWIDTH_PIPE = String.fromCharCode(0xff5c)
const SPLIT_PIPE_RE = new RegExp(`[|${FULLWIDTH_PIPE}]`)
const MAX_METRICS = 6
const MAX_STANCES = 6

function nonEmpty(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function parseTone(value: unknown): BoardDecisionMetricTone | undefined {
  if (typeof value !== 'string') return undefined
  const lower = value.trim().toLowerCase()
  if (lower === 'ok' || lower === 'warn' || lower === 'danger' || lower === 'neutral') return lower
  if (lower === 'warning') return 'warn'
  return undefined
}

const ZH_NOT_OPPOSE = String.fromCharCode(0x4e0d, 0x53cd, 0x5bf9) // 不反对
const ZH_SUPPORT = [
  String.fromCharCode(0x652f, 0x6301), // 支持
  String.fromCharCode(0x5efa, 0x8bae, 0x63a8, 0x8fdb), // 建议推进
] as const
const ZH_OPPOSE = [
  String.fromCharCode(0x4e0d, 0x652f, 0x6301), // 不支持
  String.fromCharCode(0x4e0d, 0x540c, 0x610f), // 不同意
  String.fromCharCode(0x4e0d, 0x5efa, 0x8bae), // 不建议
  String.fromCharCode(0x53cd, 0x5bf9), // 反对
  String.fromCharCode(0x5efa, 0x8bae, 0x62d2, 0x7edd), // 建议拒绝
  String.fromCharCode(0x5426, 0x51b3), // 否决
] as const
const ZH_CAUTION = [
  String.fromCharCode(0x8c28, 0x614e), // 谨慎
  String.fromCharCode(0x9644, 0x6761, 0x4ef6), // 附条件
  String.fromCharCode(0x6709, 0x6761, 0x4ef6), // 有条件
  String.fromCharCode(0x4fdd, 0x7559, 0x610f, 0x89c1), // 保留意见
  String.fromCharCode(0x6761, 0x4ef6), // 条件
] as const

const ZH_UNCONDITIONAL = String.fromCharCode(0x65e0, 0x6761, 0x4ef6) // 无条件
const ZH_UNLESS = String.fromCharCode(0x9664, 0x975e) // 除非

/** 解析高管立场关键字（支持英文标准词与中文短词；先判否定/附条件，防止「附条件支持」「无条件支持」「反对，除非满足条件」误判）。 */
export function parseStanceKind(value: unknown): BoardDecisionStanceKind {
  if (typeof value !== 'string') return 'neutral'
  const lower = value.trim().toLowerCase()
  if (lower === '') return 'neutral'
  // BUG-998：剥除「无条件」再判谨慎词，且排除「不反对」后再判「反对 + 除非…条件」。
  const normalized = lower.replaceAll(ZH_UNCONDITIONAL, '')
  const withoutNotOppose = normalized.replaceAll(ZH_NOT_OPPOSE, '')
  const hasOppose = lower === 'oppose' || lower === 'reject' || lower === 'no-go' || ZH_OPPOSE.some(w => withoutNotOppose.includes(w))
  if (hasOppose && normalized.includes(ZH_UNLESS)) {
    return 'oppose'
  }
  if (normalized === 'caution' || normalized === 'conditional' || normalized === 'warn' || ZH_CAUTION.some(w => normalized.includes(w))) {
    return 'caution'
  }
  if (normalized.includes(ZH_NOT_OPPOSE)) {
    return 'caution'
  }
  if (hasOppose) {
    return 'oppose'
  }
  if (normalized === 'support' || normalized === 'approve' || normalized === 'go' || ZH_SUPPORT.some(w => normalized.includes(w))) {
    return 'support'
  }
  return 'neutral'
}

function resolveRoleId(raw: string): RoleId | undefined {
  const normalized = normalizeSeatRoleId(raw) ?? raw.trim().toLowerCase().replace(/_/g, '-')
  return isRoleId(normalized) ? normalized : undefined
}

interface RawMetricCandidate {
  readonly label?: unknown
  readonly actual?: unknown
  readonly value?: unknown
  readonly threshold?: unknown
  readonly target?: unknown
  readonly tone?: unknown
}

interface RawStanceCandidate {
  readonly role?: unknown
  readonly stance?: unknown
  readonly verdict?: unknown
  readonly label?: unknown
  readonly summary?: unknown
}

interface RawBoardDecisionPayload {
  readonly topic?: unknown
  readonly metrics?: unknown
  readonly stances?: unknown
}

function normalizeMetrics(raw: unknown): readonly BoardDecisionMetric[] {
  if (!Array.isArray(raw)) return []
  const result: BoardDecisionMetric[] = []
  for (const item of raw) {
    if (result.length >= MAX_METRICS) break
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue
    const obj = item as RawMetricCandidate
    const label = nonEmpty(obj.label)
    const actual = nonEmpty(obj.actual) ?? nonEmpty(obj.value)
    if (typeof label !== 'string' || typeof actual !== 'string') continue
    const threshold = nonEmpty(obj.threshold) ?? nonEmpty(obj.target)
    const tone = parseTone(obj.tone)
    result.push({
      label,
      actual,
      ...(threshold === undefined ? {} : { threshold }),
      ...(tone === undefined ? {} : { tone }),
    })
  }
  return result
}

function normalizeStances(raw: unknown): readonly BoardDecisionStance[] {
  if (!Array.isArray(raw)) return []
  const result: BoardDecisionStance[] = []
  for (const item of raw) {
    if (result.length >= MAX_STANCES) break
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue
    const obj = item as RawStanceCandidate
    const role = nonEmpty(obj.role)
    const summary = nonEmpty(obj.summary)
    if (typeof role !== 'string' || typeof summary !== 'string') continue
    const rawVerdict = nonEmpty(obj.verdict) ?? nonEmpty(obj.stance) ?? 'neutral'
    const label = nonEmpty(obj.label) ?? nonEmpty(obj.verdict)
    const roleId = resolveRoleId(role)
    result.push({
      role,
      ...(roleId === undefined ? {} : { roleId }),
      stance: parseStanceKind(rawVerdict),
      ...(label === undefined ? {} : { label }),
      summary,
    })
  }
  return result
}

function parseJsonBlock(body: string, notes: string, cleanQuestion?: string): BoardDecisionMeta | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
  const payload = parsed as RawBoardDecisionPayload
  const topic = nonEmpty(payload.topic)
  const metrics = normalizeMetrics(payload.metrics)
  const stances = normalizeStances(payload.stances)
  if (metrics.length === 0 && stances.length === 0) return null
  return {
    ...(topic === undefined ? {} : { topic }),
    metrics,
    stances,
    ...(notes === '' ? {} : { notes }),
    ...(typeof cleanQuestion === 'string' ? { cleanQuestion } : {}),
  }
}

function stripMarkedPrefix(line: string, key: string): string | undefined {
  const lower = line.toLowerCase()
  if (!lower.startsWith(key)) return undefined
  const sep = line[key.length]
  if (sep !== ':' && sep !== FULLWIDTH_COLON) return undefined
  return line.slice(key.length + 1)
}

function parseMarkedLines(source: string, fromQuestion: boolean): BoardDecisionMeta | null {
  const markerIdx = source.indexOf(HTML_MARKER)
  if (markerIdx < 0) return null
  const before = source.slice(0, markerIdx).trim()
  const after = source.slice(markerIdx + HTML_MARKER.length)
  const metrics: BoardDecisionMetric[] = []
  const stances: BoardDecisionStance[] = []
  const noteLines: string[] = !fromQuestion && before !== '' ? [before] : []
  let topic: string | undefined

  for (const rawLine of after.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line === '') continue
    const topicVal = stripMarkedPrefix(line, 'topic')
    if (topicVal !== undefined) {
      topic = nonEmpty(topicVal)
      continue
    }
    const metricVal = stripMarkedPrefix(line, 'metric')
    if (metricVal !== undefined) {
      if (metrics.length >= MAX_METRICS) continue
      const parts = metricVal.split(SPLIT_PIPE_RE).map(part => part.trim())
      const label = nonEmpty(parts[0])
      const actual = nonEmpty(parts[1])
      if (label !== undefined && actual !== undefined) {
        const threshold = nonEmpty(parts[2])
        const tone = parseTone(parts[3])
        metrics.push({
          label,
          actual,
          ...(threshold === undefined ? {} : { threshold }),
          ...(tone === undefined ? {} : { tone }),
        })
      }
      continue
    }
    const stanceVal = stripMarkedPrefix(line, 'stance')
    if (stanceVal !== undefined) {
      if (stances.length >= MAX_STANCES) continue
      const parts = stanceVal.split(SPLIT_PIPE_RE).map(part => part.trim())
      const role = nonEmpty(parts[0])
      const rawVerdict = nonEmpty(parts[1])
      const summary = parts.length >= 4 ? nonEmpty(parts.slice(3).join(' | ')) : nonEmpty(parts[2])
      const explicitLabel = parts.length >= 4 ? nonEmpty(parts[2]) : rawVerdict
      if (role !== undefined && rawVerdict !== undefined && summary !== undefined) {
        const roleId = resolveRoleId(role)
        stances.push({
          role,
          ...(roleId === undefined ? {} : { roleId }),
          stance: parseStanceKind(rawVerdict),
          ...(explicitLabel === undefined ? {} : { label: explicitLabel }),
          summary,
        })
      }
      continue
    }
    noteLines.push(line)
  }

  if (metrics.length === 0 && stances.length === 0) return null
  // 若 marker 位于 question 开头且正文写在结构化行之后，将首段正文提升为 cleanQuestion，避免问句标题丢失。
  let cleanQuestion = before
  if (fromQuestion && cleanQuestion === '' && noteLines.length > 0) {
    cleanQuestion = noteLines.shift() ?? ''
  }
  const notes = noteLines.join('\n').trim()
  return {
    ...(topic === undefined ? {} : { topic }),
    metrics,
    stances,
    ...(notes === '' ? {} : { notes }),
    ...(fromQuestion ? { cleanQuestion } : {}),
  }
}

function parseBoardDecisionSource(source: string, fromQuestion: boolean): BoardDecisionMeta | null {
  const fenceMatch = FENCE_RE.exec(source)
  if (fenceMatch !== null) {
    const body = fenceMatch[1] ?? ''
    const rest = `${source.slice(0, fenceMatch.index)}${source.slice(fenceMatch.index + fenceMatch[0].length)}`.trim()
    return fromQuestion
      ? parseJsonBlock(body, '', rest)
      : parseJsonBlock(body, rest)
  }
  if (source.includes(HTML_MARKER)) {
    return parseMarkedLines(source, fromQuestion)
  }
  return null
}

/**
 * 从单个 `AskUserQuestionItem` 解析公司董事会决策元数据。
 * 优先解析 `detail`，缺席时回退解析 `question`（真 DSH `tool-ask-user` 与 projection 仅透传 `question`）；
 * 非结构化普通提问与 `plan-review` 永远返回 `null`（零误劫持）。
 */
export function parseBoardDecisionMeta(question: BoardDecisionQuestionLike | null | undefined): BoardDecisionMeta | null {
  if (typeof question !== 'object' || question === null) return null
  if (question.intent?.kind === 'plan-review') return null

  if (typeof question.detail === 'string' && question.detail.trim() !== '') {
    const fromDetail = parseBoardDecisionSource(question.detail, false)
    if (fromDetail !== null) return fromDetail
  }
  if (typeof question.question === 'string' && question.question.trim() !== '') {
    return parseBoardDecisionSource(question.question, true)
  }
  return null
}

/** 序列化董事会决策元数据为标准 `board-decision` fenced detail（便于单测与提示词约定）。 */
export function formatBoardDecisionDetail(meta: BoardDecisionMeta): string {
  const payload = {
    ...(meta.topic === undefined ? {} : { topic: meta.topic }),
    metrics: meta.metrics,
    stances: meta.stances,
  }
  const block = `\`\`\`board-decision\n${JSON.stringify(payload, null, 2)}\n\`\`\``
  return meta.notes !== undefined && meta.notes.trim() !== ''
    ? `${block}\n\n${meta.notes.trim()}`
    : block
}

/** 将提问正文与 `board-decision` 元数据拼入 `question` 字段（适配真 DSH `tool-ask-user` 协议）。 */
export function formatBoardDecisionQuestion(prompt: string, meta: BoardDecisionMeta): string {
  const cleanPrompt = prompt.trim()
  const block = formatBoardDecisionDetail(meta)
  return cleanPrompt === '' ? block : `${cleanPrompt}\n\n${block}`
}
