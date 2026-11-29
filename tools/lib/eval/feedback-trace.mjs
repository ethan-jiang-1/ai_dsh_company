import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { redactTokenUrls } from '../session/session-diagnose.mjs'
import { pickSessionLog } from '../session/session-log-generation.mjs'

const SECRET_ASSIGNMENT_RE = /(['"]?)(api[_-]?key|access[_-]?token|auth[_-]?token|access[_-]?key|private[_-]?key|secret|password|passwd|credential|token|deepseek[_-]?api[_-]?key)(['"]?)(\s*[:=]\s*['"]?)(?!<redacted(?:-secret)?>)([^\s'",;}{)\]]{6,})(['"]?)/gi
const PREFIX_SECRET_RE = /\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{12,}|AIza[0-9A-Za-z_-]{16,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g
const BEARER_RE = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi
const HOME_POSIX_RE = /(?<![\w.~/\\-])\/(?:Users|home)\/[A-Za-z0-9][A-Za-z0-9._-]*(?:\/([^\s"'`<>)\]]*))?/g
const HOME_WIN_RE = /\b[A-Za-z]:\\Users\\[A-Za-z0-9._-]+(?:\\([^\s"'`<>)\]]*))?/g
const TMP_PATH_RE = /(?<![\w.~/\\-])(?:\/private\/var\/folders|\/var\/folders|\/tmp)\/[^\s"'`<>)\]]+/g
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g

function textFromMessageContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
    .trim()
}

function safeIdSlug(raw) {
  return String(raw ?? 'session')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'session'
}

/**
 * Sanitize untrusted trace text by removing query tokens, API secrets, OS home paths,
 * tmp paths, and email addresses while preserving workspace-relative `.dsh-company/` tails.
 * @param {unknown} raw - Raw string or printable scalar from session logs.
 * @returns {string} Fail-closed sanitized text safe for exported draft cases.
 */
export function sanitizeFeedbackText(raw) {
  if (raw === null || raw === undefined) return ''
  let text = redactTokenUrls(String(raw))
  text = text.replace(BEARER_RE, '$1<redacted-secret>')
  text = text.replace(PREFIX_SECRET_RE, '<redacted-secret>')
  text = text.replace(SECRET_ASSIGNMENT_RE, '$1$2$3$4<redacted-secret>$6')
  text = text.replace(HOME_POSIX_RE, (_full, tail) => {
    if (!tail) return '<home>'
    const dshIdx = tail.indexOf('.dsh-company/')
    return dshIdx >= 0 ? tail.slice(dshIdx) : `<home>/${tail}`
  })
  text = text.replace(HOME_WIN_RE, (_full, tail) => {
    if (!tail) return '<home>'
    const normalized = String(tail).replaceAll('\\', '/')
    const dshIdx = normalized.indexOf('.dsh-company/')
    return dshIdx >= 0 ? normalized.slice(dshIdx) : `<home>/${normalized}`
  })
  text = text.replace(TMP_PATH_RE, '<tmp>')
  text = text.replace(EMAIL_RE, '<email>')
  return text
}

/**
 * Deeply sanitize strings inside an exported JSON structure without mutating input.
 * @param {unknown} value - Arbitrary JSON-compatible trace payload.
 * @returns {unknown} Sanitized deep clone.
 */
export function sanitizeTraceValue(value) {
  if (typeof value === 'string') return sanitizeFeedbackText(value)
  if (Array.isArray(value)) return value.map(item => sanitizeTraceValue(item))
  if (value !== null && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = sanitizeTraceValue(v)
    }
    return out
  }
  return value
}

/**
 * Verify that exported text contains no remaining secret prefixes, query tokens,
 * raw home directory paths, or unredacted emails.
 * @param {string} text - Sanitized candidate text.
 * @returns {string[]} List of detected leak categories (empty when clean).
 */
export function findUnsanitizedLeaks(text) {
  const input = String(text ?? '')
  const leaks = []
  if (PREFIX_SECRET_RE.test(input)) leaks.push('api-key-prefix')
  PREFIX_SECRET_RE.lastIndex = 0
  if (/\bBearer\s+(?!<redacted-secret>)[A-Za-z0-9._~+/=-]{8,}/i.test(input)) leaks.push('bearer-token')
  if (/[?&]token=(?!<redacted>)[^\s&"'<>]+/.test(input)) leaks.push('token-url')
  if (/(['"]?)(api[_-]?key|access[_-]?token|auth[_-]?token|access[_-]?key|private[_-]?key|secret|password|passwd|credential|token|deepseek[_-]?api[_-]?key)(['"]?)\s*[:=]\s*['"]?(?!<redacted(?:-secret)?>)[^\s'",;}{)\]]{6,}/i.test(input)) {
    leaks.push('secret-assignment')
  }
  if (HOME_POSIX_RE.test(input) || HOME_WIN_RE.test(input)) leaks.push('home-path')
  HOME_POSIX_RE.lastIndex = 0
  HOME_WIN_RE.lastIndex = 0
  if (TMP_PATH_RE.test(input)) leaks.push('tmp-path')
  TMP_PATH_RE.lastIndex = 0
  if (EMAIL_RE.test(input)) leaks.push('email')
  EMAIL_RE.lastIndex = 0
  return leaks
}

/**
 * Fold canonical DSH session records into current message-feedback state (matching DSH
 * `feedback/message-put` + `feedback/message-delete` upsert/delete semantics) plus `/feedback`
 * command `feedback/record` remarks, bound to the triggering user prompt and assistant response.
 * @param {ReadonlyArray<Record<string, unknown>>} records - Parsed JSONL session events.
 * @param {{ includePositive?: boolean }} [options] - Optional inclusion toggle.
 * @returns {{
 *   preset: string,
 *   signals: Array<{
 *     source: 'message-feedback' | 'command-feedback',
 *     rating: 'positive' | 'negative',
 *     messageId?: string,
 *     category?: string,
 *     note?: string,
 *     prompt: string,
 *     assistantExcerpt: string,
 *     toolCalls: string[],
 *     updatedAt: number,
 *   }>,
 * }} Extracted feedback signals ordered chronologically.
 */
export function extractFeedbackSignals(records, options = {}) {
  const includePositive = Boolean(options.includePositive)
  let preset = 'ceo'
  let ownSessionId = ''
  const userMessages = []
  const assistantById = new Map()
  const messageFeedback = new Map()
  const commandFeedbacks = []
  let activePrompt = ''
  let activeTools = []
  let latestAssistantId = null

  for (const event of records) {
    if (!event || typeof event !== 'object') continue
    if (event.type === 'session') {
      if (typeof event.id === 'string' && event.id.trim() !== '') {
        ownSessionId = event.id.trim()
      }
      if (typeof event.agentPreset === 'string' && event.agentPreset.trim() !== '') {
        preset = event.agentPreset.trim()
      }
      continue
    }
    if (event.type === 'user/message') {
      const srcKind = event.data?.source?.kind
      if (srcKind && srcKind !== 'user') continue
      const text = textFromMessageContent(event.data?.content ?? event.data?.message?.content)
      if (text !== '') {
        activePrompt = text
        activeTools = []
        userMessages.push(text)
      }
      continue
    }
    if (event.type === 'tool/call') {
      const name = typeof event.data?.name === 'string' ? event.data.name : ''
      if (name !== '') activeTools.push(name)
      continue
    }
    if (event.type === 'assistant/message') {
      const msg = event.data?.message ?? event.data
      const messageId = typeof msg?.id === 'string' ? msg.id : (typeof event.data?.id === 'string' ? event.data.id : '')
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
      if (ownSessionId !== '' && typeof event.data?.sessionId === 'string' && event.data.sessionId !== '' && event.data.sessionId !== ownSessionId) {
        continue
      }
      const item = event.data?.item
      if (item && typeof item === 'object' && typeof item.messageId === 'string' && (item.rating === 'positive' || item.rating === 'negative')) {
        messageFeedback.set(item.messageId, item)
      }
      continue
    }
    if (event.type === 'feedback/message-delete') {
      if (ownSessionId !== '' && typeof event.data?.sessionId === 'string' && event.data.sessionId !== '' && event.data.sessionId !== ownSessionId) {
        continue
      }
      const msgId = typeof event.data?.messageId === 'string' ? event.data.messageId : ''
      if (msgId !== '') messageFeedback.delete(msgId)
      continue
    }
    if (event.type === 'feedback/record') {
      const ctxAssistant = latestAssistantId ? assistantById.get(latestAssistantId) : undefined
      commandFeedbacks.push({
        source: 'command-feedback',
        rating: 'negative',
        category: typeof event.data?.category === 'string' ? event.data.category : undefined,
        note: typeof event.data?.text === 'string' ? event.data.text : undefined,
        prompt: ctxAssistant?.prompt || activePrompt || userMessages[0] || '',
        assistantExcerpt: (ctxAssistant?.text || '').slice(0, 600),
        toolCalls: ctxAssistant?.toolCalls ?? [...activeTools],
        updatedAt: typeof event.time === 'number' ? event.time : 0,
      })
    }
  }

  const signals = []
  for (const item of messageFeedback.values()) {
    if (!includePositive && item.rating !== 'negative') continue
    const ctxAssistant = assistantById.get(item.messageId)
    signals.push({
      source: 'message-feedback',
      rating: item.rating,
      messageId: item.messageId,
      category: typeof item.category === 'string' ? item.category : undefined,
      note: typeof item.note === 'string' ? item.note : undefined,
      prompt: ctxAssistant?.prompt || userMessages[0] || '',
      assistantExcerpt: (ctxAssistant?.text || '').slice(0, 600),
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
 * @param {{
 *   sessionId: string,
 *   workspaceSlug?: string,
 *   records: ReadonlyArray<Record<string, unknown>>,
 *   includePositive?: boolean,
 * }} input - Session records & identifiers.
 * @returns {{ caseId: string, caseJson: { case_id: string, preset: string, feedbackSignals: unknown[], [key: string]: unknown }, readmeMd: string } | null} Sanitized case draft payload (`caseJson` + `readmeMd`) or null.
 */
export function buildBehaviorCaseDraft({
  sessionId,
  workspaceSlug = 'workspace',
  records,
  includePositive = false,
}) {
  const { preset, signals } = extractFeedbackSignals(records, { includePositive })
  if (signals.length === 0) return null

  const cleanSignals = sanitizeTraceValue(signals)
  const primary = cleanSignals[0]
  const caseId = `feedback-${safeIdSlug(sessionId).slice(0, 24)}`
  const rawPrompt = primary.prompt && String(primary.prompt).trim() !== ''
    ? String(primary.prompt).trim()
    : `[需要人工改写为无工具名自然业务动议] 来自反馈备注：${primary.note ?? '未附文本'}`

  const caseJson = sanitizeTraceValue({
    case_id: caseId,
    title: `Feedback Trace: ${primary.note ? String(primary.note).slice(0, 60) : caseId}`,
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
  })

  const serializedJson = `${JSON.stringify(caseJson, null, 2)}\n`
  const readmeMd = [
    `# Draft Case: ${caseJson.case_id}`,
    '',
    `- **Tier**: \`regression\` (extracted from DSH feedback trace)`,
    `- **Preset**: \`${caseJson.preset}\``,
    `- **Signals**: ${String(cleanSignals.length)}`,
    '',
    '## Sanitized Feedback Notes',
    '',
    ...cleanSignals.map((sig, idx) => `${String(idx + 1)}. [${sig.source}/${sig.rating}${sig.category ? `/${sig.category}` : ''}] ${sig.note || '(no note)'}`),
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
 * @param {{
 *   dshHome: string,
 *   sessionFilter?: string,
 *   includePositive?: boolean,
 *   decodeFile?: (absPath: string) => string,
 * }} options - Scan parameters.
 * @returns {{ scannedSessions: number, matchedSessions: number, drafts: Array<{ caseId: string, sessionId: string, workspaceSlug: string, caseJson: { case_id: string, preset: string, feedbackSignals: unknown[], [key: string]: unknown }, readmeMd: string }> }} Export summary.
 */
export function scanSessionFeedbackDrafts({
  dshHome,
  sessionFilter,
  includePositive = false,
  decodeFile,
}) {
  const sessionsRoot = join(dshHome, 'sessions')
  const drafts = []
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
      if (sessionFilter && sessionFilter !== key && sessionFilter !== sessEntry.name) continue
      const picked = pickSessionLog(join(slugDir, sessEntry.name))
      if (!picked) continue
      scannedSessions += 1
      const raw = readRaw(join(slugDir, sessEntry.name, picked.name))
      if (!raw || raw.trim() === '') continue
      const records = []
      for (const line of raw.split('\n')) {
        if (line.trim() === '') continue
        try { records.push(JSON.parse(line)) } catch { /* skip partial line */ }
      }
      const draft = buildBehaviorCaseDraft({
        sessionId: sessEntry.name,
        workspaceSlug: slugEntry.name,
        records,
        includePositive,
      })
      if (draft) {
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
 * @param {{ outDir: string, drafts: Array<{ caseId: string, caseJson: object, readmeMd: string }> }} params - Output options.
 * @returns {string[]} Written case directory paths.
 */
export function writeFeedbackCaseDrafts({ outDir, drafts }) {
  const written = []
  for (const draft of drafts) {
    const dir = join(outDir, basename(draft.caseId))
    mkdirSync(join(dir, 'before'), { recursive: true })
    writeFileSync(join(dir, 'case.json'), `${JSON.stringify(draft.caseJson, null, 2)}\n`, 'utf8')
    writeFileSync(join(dir, 'README.md'), draft.readmeMd, 'utf8')
    written.push(dir)
  }
  return written
}
