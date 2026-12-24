import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { unknownText } from '../core/window-contract.ts'
import { redactTokenUrls } from '../session/session-diagnose.ts'
import { pickSessionLog } from '../session/session-log-generation.ts'

const SECRET_ASSIGNMENT_RE = new RegExp(
  [
    '(["\']?)',
    '(api[_-]?key|access[_-]?token|auth[_-]?token|access[_-]?key|private[_-]?key|',
    'secret|password|passwd|credential|token|deepseek[_-]?api[_-]?key)',
    '(["\']?)(\\s*[:=]\\s*["\']?)(?!<redacted(?:-secret)?>)([^\\s\'",;}{)\\]]{6,})(["\']?)',
  ].join(''),
  'gi',
)
const PREFIX_SECRET_RE = /\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{12,}|AIza[0-9A-Za-z_-]{16,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g
const BEARER_RE = /\b(Bearer\s+)[a-z0-9._~+/=-]{8,}/gi
const BASIC_RE = new RegExp(
  '\\b((?:[Aa]uthorization:\\s*)?[Bb]asic\\s+)'
  + '(?=[A-Za-z0-9+/=_-]*[0-9+/=_-]|[A-Za-z]*[A-Z][A-Za-z]*[a-z]|[A-Za-z]*[a-z][A-Za-z]*[A-Z])'
  + '[A-Za-z0-9+/=_-]{6,}',
  'g',
)
const BASIC_AUTH_HDR_RE = /\b(Authorization:\s*Basic\s+)[a-z0-9+/=_-]{4,}/gi
const COOKIE_HEADER_RE = /\b((?:Set-)?Cookie:)(?![ \t]*<redacted-secret>[ \t]*\r?$)[ \t]*[^\r\n"]+/gim
const COOKIE_JSON_RE = /("(?:Set-)?Cookie"\s*:\s*")(?![<]redacted-secret[>])(?:\\.|[^"\\\r\n])*(")/gi
const PEM_DASH = '-----'
const PEM_BLOCK_RE = new RegExp(
  `${PEM_DASH}BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?${PEM_DASH}[\\s\\S]*?`
  + `(?:${PEM_DASH}END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?${PEM_DASH}|$)`,
  'g',
)
const PEM_HEADER_RE = new RegExp(`${PEM_DASH}BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?${PEM_DASH}`)
// BUG-1149（2026-12-24）：CLI 空格旗标、裸 JWT、多词口令值、URL userinfo 密码段四类载体。
const CLI_SECRET_FLAG_RE = /(--(?:api[-_]?key|token|auth[-_]?token|access[-_]?token|password|passwd|secret))\s+(?!<redacted)[^\s"'<>]{6,}/gi
const BARE_JWT_RE = /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/g
const QUOTED_SECRET_KV_RE = new RegExp(
  String.raw`((?:api[_-]?key|access[_-]?token|auth[_-]?token|private[_-]?key|secret|password|passwd|credential|token)`
  + String.raw`\s*[:=]\s*)"(?!<redacted)[^"\r\n]{4,}"`,
  'gi',
)
const URL_USERINFO_PASS_RE = /([a-z][a-z0-9+.-]*:\/\/)[^\s/:?'"]+:[^\s/@'"]+@/gi
const HOME_POSIX_RE = /(?<![\w.~/\\-])\/(?:Users|home)\/[a-zA-Z0-9][a-zA-Z0-9._-]*(?:\/([^\s"'`<>)\]]*))?/g
const HOME_WIN_RE = /\b[a-zA-Z]:\\Users\\[a-zA-Z0-9._-]+(?:\\([^\s"'`<>)\]]*))?/g
const TMP_PATH_RE = /(?<![\w.~/\\-])(?:\/private\/var\/folders|\/var\/folders|\/tmp)\/[^\s"'`<>)\]]+/g
const EMAIL_RE = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g

export interface FeedbackSignal {
  source: 'message-feedback' | 'command-feedback'
  rating: 'positive' | 'negative'
  messageId?: string | undefined
  category?: string | undefined
  note?: string | undefined
  prompt: string
  assistantExcerpt: string
  toolCalls: string[]
  updatedAt: number
}

export interface FeedbackCaseJson {
  case_id: string
  title: string
  tier: string
  preset: string
  coreRedline: boolean
  category: string
  provenance: {
    source: string
    sessionId: string
    workspaceSlug: string
    feedbackCount: number
  }
  prompt: string
  workspaceSpec: {
    targets: unknown[]
    allowUnchanged: boolean
    note: string
  }
  trajectorySpec: {
    allowedRoster: string[]
    requireFinalSuccess: boolean
    milestones: unknown[]
    observedToolCalls: string[]
  }
  feedbackSignals: FeedbackSignal[]
  [key: string]: unknown
}

export interface FeedbackCaseDraft {
  caseId: string
  caseJson: FeedbackCaseJson
  readmeMd: string
}

function asObj(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function textFromMessageContent(content: unknown): string {
  if (typeof content === 'string') return content
  const blocks: unknown[] = Array.isArray(content) ? content : []
  return blocks
    .filter((block): block is { type: string; text: string } => {
      const rec = asObj(block)
      return rec !== undefined && rec.type === 'text' && typeof rec.text === 'string'
    })
    .map(block => block.text)
    .join('\n')
    .trim()
}

function safeIdSlug(raw: unknown): string {
  return unknownText(raw, 'session')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'session'
}

/**
 * Sanitize untrusted trace text by removing query tokens, API secrets, OS home paths,
 * tmp paths, and email addresses while preserving workspace-relative `.dsh-company/` tails.
 */
export function sanitizeFeedbackText(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  let text = redactTokenUrls(unknownText(raw))
  text = text.replace(PEM_BLOCK_RE, '<redacted-secret>')
  text = text.replace(BEARER_RE, '$1<redacted-secret>')
  text = text.replace(BASIC_AUTH_HDR_RE, '$1<redacted-secret>')
  text = text.replace(BASIC_RE, '$1<redacted-secret>')
  text = text.replace(COOKIE_JSON_RE, '$1<redacted-secret>$2')
  text = text.replace(COOKIE_HEADER_RE, '$1 <redacted-secret>')
  text = text.replace(PREFIX_SECRET_RE, '<redacted-secret>')
  text = text.replace(QUOTED_SECRET_KV_RE, '$1"<redacted-secret>"')
  text = text.replace(SECRET_ASSIGNMENT_RE, '$1$2$3$4<redacted-secret>$6')
  text = text.replace(CLI_SECRET_FLAG_RE, '$1 <redacted-secret>')
  text = text.replace(BARE_JWT_RE, '<redacted-secret>')
  text = text.replace(URL_USERINFO_PASS_RE, '$1<redacted-secret>@')
  text = text.replace(HOME_POSIX_RE, (_full: string, tail?: string) => {
    if (tail === undefined || tail === '') return '<home>'
    const dshIdx = tail.indexOf('.dsh-company/')
    return dshIdx >= 0 ? tail.slice(dshIdx) : `<home>/${tail}`
  })
  text = text.replace(HOME_WIN_RE, (_full: string, tail?: string) => {
    if (tail === undefined || tail === '') return '<home>'
    const normalized = tail.replaceAll('\\', '/')
    const dshIdx = normalized.indexOf('.dsh-company/')
    return dshIdx >= 0 ? normalized.slice(dshIdx) : `<home>/${normalized}`
  })
  text = text.replace(TMP_PATH_RE, '<tmp>')
  text = text.replace(EMAIL_RE, '<email>')
  return text
}

/**
 * Deeply sanitize strings inside an exported JSON structure without mutating input.
 */
export function sanitizeTraceValue(value: unknown): unknown {
  if (typeof value === 'string') return sanitizeFeedbackText(value)
  if (Array.isArray(value)) {
    const items: unknown[] = value
    return items.map(item => sanitizeTraceValue(item))
  }
  const rec = asObj(value)
  if (rec !== undefined) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(rec)) {
      out[k] = sanitizeTraceValue(v)
    }
    return out
  }
  return value
}

/**
 * Verify that exported text contains no remaining secret prefixes, query tokens,
 * raw home directory paths, or unredacted emails.
 */
export function findUnsanitizedLeaks(text: unknown): string[] {
  const input = unknownText(text)
  const leaks: string[] = []
  PREFIX_SECRET_RE.lastIndex = 0
  if (PREFIX_SECRET_RE.test(input)) leaks.push('api-key-prefix')
  PREFIX_SECRET_RE.lastIndex = 0
  if (/\bBearer\s+(?!<redacted-secret>)[a-z0-9._~+/=-]{8,}/i.test(input)) leaks.push('bearer-token')
  if (/\bAuthorization:\s*Basic\s+(?!<redacted-secret>)[a-z0-9+/=_-]{4,}/i.test(input)
    || /\b[Bb]asic\s+(?!<redacted-secret>)(?=[A-Za-z0-9+/=_-]*[0-9+/=_-]|[A-Za-z]*[A-Z][A-Za-z]*[a-z]|[A-Za-z]*[a-z][A-Za-z]*[A-Z])[A-Za-z0-9+/=_-]{6,}/.test(input)) leaks.push('basic-auth')
  COOKIE_HEADER_RE.lastIndex = 0
  COOKIE_JSON_RE.lastIndex = 0
  if (COOKIE_HEADER_RE.test(input) || COOKIE_JSON_RE.test(input)) leaks.push('cookie-header')
  COOKIE_HEADER_RE.lastIndex = 0
  COOKIE_JSON_RE.lastIndex = 0
  if (PEM_HEADER_RE.test(input)) leaks.push('private-key')
  if (/[?&]token=(?!<redacted>)[^\s&"'<>]+/.test(input)) leaks.push('token-url')
  SECRET_ASSIGNMENT_RE.lastIndex = 0
  if (SECRET_ASSIGNMENT_RE.test(input)) leaks.push('secret-assignment')
  SECRET_ASSIGNMENT_RE.lastIndex = 0
  HOME_POSIX_RE.lastIndex = 0
  HOME_WIN_RE.lastIndex = 0
  if (HOME_POSIX_RE.test(input) || HOME_WIN_RE.test(input)) leaks.push('home-path')
  HOME_POSIX_RE.lastIndex = 0
  HOME_WIN_RE.lastIndex = 0
  TMP_PATH_RE.lastIndex = 0
  if (TMP_PATH_RE.test(input)) leaks.push('tmp-path')
  TMP_PATH_RE.lastIndex = 0
  EMAIL_RE.lastIndex = 0
  if (EMAIL_RE.test(input)) leaks.push('email')
  EMAIL_RE.lastIndex = 0
  // BUG-1149：独立探测器（不依赖脱敏替换函数）——对四类载体独立反向探针。
  if (/(--(?:api[-_]?key|token|auth[-_]?token|access[-_]?token|password|passwd|secret))\s+(?!<redacted)[^\s"'<>]{6,}/i.test(input)) leaks.push('cli-flag-secret')
  if (/\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/.test(input)) leaks.push('bare-jwt')
  if (/(?:password|passwd|secret|token)\s*[:=]\s*"(?!<redacted)(?=[^"\r\n]{4,})[^"\r\n]*[ \t][^"\r\n]*"/i.test(input)) leaks.push('multiword-secret')
  if (/[a-z][a-z0-9+.-]*:\/\/[^\s/:?'"]+:[^\s/@'"]+@/i.test(input)) leaks.push('url-userinfo')
  return leaks
}

/**
 * Fold canonical DSH session records into current message-feedback state (matching DSH
 * `feedback/message-put` + `feedback/message-delete` upsert/delete semantics) plus `/feedback`
 * command `feedback/record` remarks, bound to the triggering user prompt and assistant response.
 */
export function extractFeedbackSignals(
  records: readonly Record<string, unknown>[],
  options: { includePositive?: boolean } = {},
): { preset: string; signals: FeedbackSignal[] } {
  const includePositive = Boolean(options.includePositive)
  let preset = 'ceo'
  let ownSessionId = ''
  const userMessages: string[] = []
  const assistantById = new Map<string, { text: string; prompt: string; toolCalls: string[] }>()
  const messageFeedback = new Map<string, {
    messageId: string
    rating: 'positive' | 'negative'
    category?: unknown
    note?: unknown
    updatedAt?: unknown
  }>()
  const commandFeedbacks: FeedbackSignal[] = []
  let activePrompt = ''
  let activeTools: string[] = []
  let latestAssistantId: string | null = null

  for (const rawEvent of records) {
    const event = asObj(rawEvent)
    if (event === undefined) continue
    if (event.type === 'session') {
      if (typeof event.id === 'string' && event.id.trim() !== '') {
        ownSessionId = event.id.trim()
      }
      if (typeof event.agentPreset === 'string' && event.agentPreset.trim() !== '') {
        preset = event.agentPreset.trim()
      }
      continue
    }
    const data = asObj(event.data)
    if (event.type === 'user/message') {
      const srcKind = asObj(data?.source)?.kind
      if (typeof srcKind === 'string' && srcKind !== '' && srcKind !== 'user') continue
      const text = textFromMessageContent(data?.content ?? asObj(data?.message)?.content)
      if (text !== '') {
        activePrompt = text
        activeTools = []
        userMessages.push(text)
      }
      continue
    }
    if (event.type === 'tool/call') {
      const name = typeof data?.name === 'string' ? data.name : ''
      if (name !== '') activeTools.push(name)
      continue
    }
    if (event.type === 'assistant/message') {
      const msg = asObj(data?.message) ?? data
      const messageId = typeof msg?.id === 'string' ? msg.id : (typeof data?.id === 'string' ? data.id : '')
      const text = textFromMessageContent(msg?.content)
      if (messageId !== '') {
        latestAssistantId = messageId
        assistantById.set(messageId, {
          text,
          prompt: activePrompt,
          toolCalls: [...activeTools],
        })
      }
      continue
    }
    if (event.type === 'feedback/message-put') {
      if (ownSessionId !== '' && typeof data?.sessionId === 'string' && data.sessionId !== '' && data.sessionId !== ownSessionId) {
        continue
      }
      const item = asObj(data?.item)
      if (item !== undefined && typeof item.messageId === 'string' && (item.rating === 'positive' || item.rating === 'negative')) {
        messageFeedback.set(item.messageId, {
          messageId: item.messageId,
          rating: item.rating,
          category: item.category,
          note: item.note,
          updatedAt: item.updatedAt,
        })
      }
      continue
    }
    if (event.type === 'feedback/message-delete') {
      if (ownSessionId !== '' && typeof data?.sessionId === 'string' && data.sessionId !== '' && data.sessionId !== ownSessionId) {
        continue
      }
      const msgId = typeof data?.messageId === 'string' ? data.messageId : ''
      if (msgId !== '') messageFeedback.delete(msgId)
      continue
    }
    if (event.type === 'feedback/record') {
      const ctxAssistant = latestAssistantId !== null ? assistantById.get(latestAssistantId) : undefined
      commandFeedbacks.push({
        source: 'command-feedback',
        rating: 'negative',
        category: typeof data?.category === 'string' ? data.category : undefined,
        note: typeof data?.text === 'string' ? data.text : undefined,
        prompt: ctxAssistant?.prompt ?? (activePrompt || userMessages[0] || ''),
        assistantExcerpt: (ctxAssistant?.text ?? '').slice(0, 600),
        toolCalls: ctxAssistant?.toolCalls ?? [...activeTools],
        updatedAt: typeof event.time === 'number' ? event.time : 0,
      })
    }
  }

  const signals: FeedbackSignal[] = []
  for (const item of messageFeedback.values()) {
    if (!includePositive && item.rating !== 'negative') continue
    const ctxAssistant = assistantById.get(item.messageId)
    signals.push({
      source: 'message-feedback',
      rating: item.rating,
      messageId: item.messageId,
      category: typeof item.category === 'string' ? item.category : undefined,
      note: typeof item.note === 'string' ? item.note : undefined,
      prompt: ctxAssistant?.prompt ?? (userMessages[0] || ''),
      assistantExcerpt: (ctxAssistant?.text ?? '').slice(0, 600),
      toolCalls: ctxAssistant?.toolCalls ?? [],
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : 0,
    })
  }
  signals.push(...commandFeedbacks)
  signals.sort((a, b) => a.updatedAt - b.updatedAt)
  return { preset, signals }
}

/**
 * Build a sanitized, review-ready behavioral regression case draft from a session's
 * negative feedback records. Returns null when the session has zero qualifying signals.
 * Enforces fail-closed leak verification before returning.
 */
export function buildBehaviorCaseDraft({
  sessionId,
  workspaceSlug = 'workspace',
  records,
  includePositive = false,
}: {
  sessionId: string
  workspaceSlug?: string
  records: readonly Record<string, unknown>[]
  includePositive?: boolean
}): FeedbackCaseDraft | null {
  const { preset, signals } = extractFeedbackSignals(records, { includePositive })
  if (signals.length === 0) return null

  const cleanSignals = sanitizeTraceValue(signals) as FeedbackSignal[]
  const primary = cleanSignals[0]
  if (primary === undefined) return null
  const caseId = `feedback-${safeIdSlug(sessionId).slice(0, 24)}`
  const trimmedPrompt = primary.prompt.trim()
  const rawPrompt = trimmedPrompt !== ''
    ? trimmedPrompt
    : `[需要人工改写为无工具名自然业务动议] 来自反馈备注：${primary.note ?? '未附文本'}`

  const caseJson = sanitizeTraceValue({
    case_id: caseId,
    title: `Feedback Trace: ${primary.note !== undefined && primary.note !== '' ? primary.note.slice(0, 60) : caseId}`,
    tier: 'regression',
    preset,
    coreRedline: true,
    category: 'Regression',
    provenance: {
      source: 'dsh-feedback-trace',
      sessionId: safeIdSlug(sessionId),
      workspaceSlug: safeIdSlug(workspaceSlug),
      feedbackCount: cleanSignals.length,
    },
    prompt: rawPrompt,
    workspaceSpec: {
      targets: [],
      allowUnchanged: false,
      note: 'Promote from draft: fill target pattern(s) or set allowUnchanged/T=0 before adding to canonical corpus.',
    },
    trajectorySpec: {
      allowedRoster: [preset],
      requireFinalSuccess: true,
      milestones: [],
      observedToolCalls: [...new Set(cleanSignals.flatMap(s => s.toolCalls))],
    },
    feedbackSignals: cleanSignals,
  }) as FeedbackCaseJson

  const serializedJson = `${JSON.stringify(caseJson, null, 2)}\n`
  const readmeMd = [
    `# Draft Case: ${caseJson.case_id}`,
    '',
    '- **Tier**: `regression` (extracted from DSH feedback trace)',
    `- **Preset**: \`${caseJson.preset}\``,
    `- **Signals**: ${String(cleanSignals.length)}`,
    '',
    '## Sanitized Feedback Notes',
    '',
    ...cleanSignals.map((sig, idx) => {
      const cat = sig.category !== undefined && sig.category !== '' ? `/${sig.category}` : ''
      return `${String(idx + 1)}. [${sig.source}/${sig.rating}${cat}] ${sig.note ?? '(no note)'}`
    }),
    '',
    '## Promotion Checklist',
    '',
    '- Verify prompt contains zero internal tool names (no spoon-feeding).',
    '- Populate `before/` minimal synthetic workspace files and target `workspaceSpec` / `trajectorySpec` Minefields.',
  ].join('\n') + '\n'

  const leaks = [
    ...findUnsanitizedLeaks(serializedJson),
    ...findUnsanitizedLeaks(readmeMd),
  ]
  if (leaks.length > 0) {
    throw new Error(`FAIL-CLOSED redaction leak detected in ${caseId}: ${[...new Set(leaks)].join(', ')}`)
  }
  return { caseId, caseJson, readmeMd }
}

/**
 * Scan a DSH home directory's `sessions/` tree for persisted negative feedback entries and
 * return sanitized drafts (optionally filtering to a specific `<slug>/<id>` or `<id>`).
 */
export function scanSessionFeedbackDrafts({
  dshHome,
  sessionFilter,
  includePositive = false,
  decodeFile,
}: {
  dshHome: string
  sessionFilter?: string | undefined
  includePositive?: boolean
  decodeFile?: ((absPath: string) => string) | undefined
}): {
  scannedSessions: number
  matchedSessions: number
  drafts: (FeedbackCaseDraft & { sessionId: string; workspaceSlug: string })[]
} {
  const sessionsRoot = join(dshHome, 'sessions')
  const drafts: (FeedbackCaseDraft & { sessionId: string; workspaceSlug: string })[] = []
  let scannedSessions = 0
  if (!existsSync(sessionsRoot)) {
    return { scannedSessions: 0, matchedSessions: 0, drafts: [] }
  }
  const readRaw = decodeFile ?? (absPath => readFileSync(absPath, 'utf8'))

  for (const slugEntry of readdirSync(sessionsRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!slugEntry.isDirectory()) continue
    const slugDir = join(sessionsRoot, slugEntry.name)
    for (const sessEntry of readdirSync(slugDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!sessEntry.isDirectory()) continue
      const key = `${slugEntry.name}/${sessEntry.name}`
      if (sessionFilter !== undefined && sessionFilter !== '' && sessionFilter !== key && sessionFilter !== sessEntry.name) continue
      const picked = pickSessionLog(join(slugDir, sessEntry.name))
      if (!picked) continue
      scannedSessions += 1
      const raw = readRaw(join(slugDir, sessEntry.name, picked.name))
      if (raw.trim() === '') continue
      const records: Record<string, unknown>[] = []
      for (const line of raw.split('\n')) {
        if (line.trim() === '') continue
        try {
          const parsed: unknown = JSON.parse(line)
          if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
            records.push(parsed as Record<string, unknown>)
          }
        } catch { /* skip partial line */ }
      }
      const draft = buildBehaviorCaseDraft({
        sessionId: sessEntry.name,
        workspaceSlug: slugEntry.name,
        records,
        includePositive,
      })
      if (draft !== null) {
        drafts.push({
          ...draft,
          sessionId: sessEntry.name,
          workspaceSlug: slugEntry.name,
        })
      }
    }
  }
  return { scannedSessions, matchedSessions: drafts.length, drafts }
}

/**
 * Write sanitized feedback case drafts onto disk inside `outDir`.
 */
export function writeFeedbackCaseDrafts({
  outDir,
  drafts,
}: {
  outDir: string
  drafts: readonly { caseId: string; caseJson: Record<string, unknown>; readmeMd: string }[]
}): string[] {
  const written: string[] = []
  for (const draft of drafts) {
    const dir = join(outDir, basename(draft.caseId))
    mkdirSync(join(dir, 'before'), { recursive: true })
    writeFileSync(join(dir, 'case.json'), `${JSON.stringify(draft.caseJson, null, 2)}\n`, 'utf8')
    writeFileSync(join(dir, 'README.md'), draft.readmeMd, 'utf8')
    written.push(dir)
  }
  return written
}
