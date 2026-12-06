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

const FENCE_RE = /```board-decision\s*\n([\s\S]*?)```/i
const HTML_MARKER = '<!-- company-board-decision -->'
const MAX_METRICS = 6
const MAX_STANCES = 6

function nonEmpty(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function parseTone(value: unknown): BoardDecisionMetricTone | undefined {
  if (value === 'ok' || value === 'warn' || value === 'danger' || value === 'neutral') return value
  return undefined
}

const ZH_SUPPORT = [
  String.fromCharCode(0x652f, 0x6301),
  String.fromCharCode(0x5efa, 0x8bae, 0x63a8, 0x8fdb),
] as const
const ZH_OPPOSE = [
  String.fromCharCode(0x53cd, 0x5bf9),
  String.fromCharCode(0x5efa, 0x8bae, 0x62d2, 0x7edd),
  String.fromCharCode(0x5426, 0x51b3),
] as const
const ZH_CAUTION = [
  String.fromCharCode(0x8c28, 0x614e),
  String.fromCharCode(0x9644, 0x6761, 0x4ef6),
  String.fromCharCode(0x4fdd, 0x7559, 0x610f, 0x89c1),
  String.fromCharCode(0x6761, 0x4ef6),
] as const

/** 解析高管立场关键字（支持英文标准词与中文短词）。 */
export function parseStanceKind(value: unknown): BoardDecisionStanceKind {
  if (typeof value !== 'string') return 'neutral'
  const lower = value.trim().toLowerCase()
  if (lower === 'support' || lower === 'approve' || lower === 'go' || ZH_SUPPORT.some(w => lower.includes(w))) return 'support'
  if (lower === 'oppose' || lower === 'reject' || lower === 'no-go' || ZH_OPPOSE.some(w => lower.includes(w))) return 'oppose'
  if (lower === 'caution' || lower === 'conditional' || lower === 'warn' || ZH_CAUTION.some(w => lower.includes(w))) return 'caution'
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
  } catch {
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

function parseMarkedLines(source: string, fromQuestion: boolean): BoardDecisionMeta | null {
  const markerIdx = source.indexOf(HTML_MARKER)
  if (markerIdx < 0) return null
  const before = source.slice(0, markerIdx).trim()
  const after = source.slice(markerIdx + HTML_MARKER.length)
  const metrics: BoardDecisionMetric[] = []
  const stances: BoardDecisionStance[] = []
  const noteLines: string[] = !fromQuestion && before !== '' ? [before] : []
  let topic: string | undefined

  for (const rawLine of after.split('\n')) {
    const line = rawLine.trim()
    if (line === '') continue
    if (line.toLowerCase().startsWith('topic:')) {
      topic = nonEmpty(line.slice('topic:'.length))
      continue
    }
    if (line.toLowerCase().startsWith('metric:')) {
      if (metrics.length >= MAX_METRICS) continue
      const parts = line.slice('metric:'.length).split('|').map(part => part.trim())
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
    if (line.toLowerCase().startsWith('stance:')) {
      if (stances.length >= MAX_STANCES) continue
      const parts = line.slice('stance:'.length).split('|').map(part => part.trim())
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
  const notes = noteLines.join('\n').trim()
  return {
    ...(topic === undefined ? {} : { topic }),
    metrics,
    stances,
    ...(notes === '' ? {} : { notes }),
    ...(fromQuestion ? { cleanQuestion: before } : {}),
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
  const block = formatBoardDecisionDetail({
    ...(meta.topic === undefined ? {} : { topic: meta.topic }),
    metrics: meta.metrics,
    stances: meta.stances,
  })
  return cleanPrompt === '' ? block : `${cleanPrompt}\n\n${block}`
}
