// 纯逻辑：把单会话或多角色会话树事件折成「诊断摘要」。只读、零模型、无 I/O。
//
// 为什么：2026-10-20 审计发现日志有数据面（session JSONL / export）但缺查询面；2026-11-28 实跑
// 多角色立项复盘进一步补齐：① 对齐 dsh-session-stats 口径的 steps/llmMs/toolMs/token/缓存指标；
// ② 消费 DSH 原生 `command/run`↔`command/done` 与 `plugin:company/*` 诊断留痕；③ 4 类已知反模式
// 体检（FS_NOT_OBSERVED 重写浪费、/tmp 或源码仓越界、bash 旁路改交付物、重复通知膨胀）；
// ④ `summarizeSessionTree` 展开整棵 Lead→teammate/subagent 树并按时间窗关联宿主/客户端日志。
// 输出里的 token URL 一律脱敏。

import { unknownText } from '../core/window-contract.ts'
import { childLinks } from './session-evidence.ts'

const TOKEN_QUERY = /([?&]token=)[^\s&"'<>]+/g

function asRec(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

/** 脱敏文本里的 token URL（值不留在输出里）。 */
export function redactTokenUrls(text: unknown): string {
  return unknownText(text).replace(TOKEN_QUERY, '$1<redacted>')
}

/** 安全取一段文本（数组 content / message.content 都兼容）。 */
function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return (value as unknown[]).map(item => textOf(item)).filter(Boolean).join(' ')
  const rec = asRec(value)
  if (rec !== undefined) {
    if (typeof rec.text === 'string') return rec.text
    if (rec.message !== undefined) return textOf(rec.message)
    if (rec.content !== undefined) return textOf(rec.content)
  }
  return ''
}

/** Extract only model-visible assistant text (`content[].type === 'text'`), excluding reasoning/thinking blocks. */
function assistantVisibleTextOf(data: Record<string, unknown>): string {
  const msg = asRec(data.message)
  if (msg !== undefined) {
    if (Array.isArray(msg.content)) {
      const texts: string[] = []
      for (const item of msg.content as unknown[]) {
        const block = asRec(item)
        if (block !== undefined && block.type === 'text' && typeof block.text === 'string') {
          texts.push(block.text)
        }
      }
      return texts.join('\n')
    }
    if (typeof msg.content === 'string') return msg.content
    return ''
  }
  if (typeof data.message === 'string') return data.message
  if (typeof data.text === 'string') return data.text
  return ''
}

/** 对象安全取文：字符串原样，对象 JSON 序列化（不渲染 [object Object]）。 */
function detailOf(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value
  try { return JSON.stringify(value) } catch { return '<unserializable>' }
}

/** 解析 tool/call 的参数对象（字符串 JSON 或对象都收）。 */
function parseToolArgs(raw: unknown): Record<string, unknown> | null {
  const direct = asRec(raw)
  if (direct !== undefined) return direct
  if (typeof raw !== 'string' || raw.trim() === '') return null
  try {
    return asRec(JSON.parse(raw)) ?? null
  } catch {
    return null
  }
}

/** 读正有限数字（用于 token/时间戳防脏数据）。 */
function nonNegNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

/** 把时间戳（epoch ms 或 ISO 字符串）统一转 epoch ms；无效返回 null。 */
function toEpochMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

// 审批事件的真实 v4 形状（vendor persistence-catalog）：approval/asked {id,toolName,callId?,reason?}
// 之后必跟 approval/decided {id,outcome}（同一 id）；outcome 枚举 = allowed-once | rejected |
// cancelled | unavailable。BUG-030 教训：不要读想象键（decision/answer）——夹具必须取真形状。
function decisionOf(data: Record<string, unknown>): string {
  return unknownText(data.outcome)
}

function isAllowedDecision(value: string): boolean {
  return value === 'allowed-once'
}

/** 读取对象数组里的有效路径字段（typed `path` 字段，绝不扫描裸串）。 */
function extractPresentedPaths(parsedArgs: Record<string, unknown> | null, explicitFiles?: unknown): string[] {
  const list: unknown[] = Array.isArray(explicitFiles)
    ? explicitFiles
    : (Array.isArray(parsedArgs?.files) ? parsedArgs.files : [])
  const paths: string[] = []
  for (const item of list) {
    const rec = asRec(item)
    if (rec !== undefined && typeof rec.path === 'string' && rec.path.trim() !== '') {
      paths.push(normPath(rec.path))
    }
  }
  return paths
}

const NAMED_DELEGATE_TOOLS = new Set([
  'vp_eng',
  'vp_sales',
  'vp_cmo',
  'coo',
  'cfo',
  'subagent_research',
  'quality_loop_produce',
  'quality_loop_verify',
  'subagent',
  'subagent_fork',
  'workflow',
])
const FILE_WRITE_TOOLS = new Set(['write', 'edit', 'write_file', 'edit_file'])
const FILE_READ_TOOLS = new Set(['read', 'read_file'])

/** 规范化路径用于反模式匹配。 */
function normPath(raw: unknown): string {
  return typeof raw === 'string' ? raw.replaceAll('\\', '/').trim() : ''
}

/** 检测路径是否越界到 /tmp 或源码仓（packages/ / vendor/dsh/）且不在 cwd 下。 */
function detectPathEscape(rawPath: unknown, cwd: string): { target: string; kind: 'tmp' | 'repo-source' } | null {
  const path = normPath(rawPath)
  if (path === '') return null
  if (path === '/tmp' || path.startsWith('/tmp/') || path.startsWith('/private/tmp/')) {
    return { target: path, kind: 'tmp' }
  }
  const normCwd = normPath(cwd)
  const touchesRepoSource = /(?:^|\/)(?:packages\/company-pack|vendor\/dsh)(?:\/|$)/.test(path)
  if (touchesRepoSource && !(normCwd !== '' && path.startsWith(`${normCwd}/`))) {
    return { target: path, kind: 'repo-source' }
  }
  return null
}

/** 单个 shell 语句内检测是否往 /tmp 写盘（区分 cp/mv 目标在 /tmp vs 源在 /tmp，避免 cp /tmp/a ./b 误报）。 */
const BASH_TMP_DIRECT_WRITE =
  /(?:(?:^|[^0-9&])>>?\s*|\btee\s+(?:-a\s+)?|\bmkdir\s+(?:-p\s+)?|\btouch\s+)['"]?(\/(?:private\/)?tmp\/[^\s'";|&]+)/
const BASH_TMP_COPY_DEST = /\b(?:cp|mv)\s+[^\n]*?\s+['"]?(\/(?:private\/)?tmp\/[^\s'";|&]+)['"]?\s*$/

function findBashTmpWriteTarget(cmd: string): string | null {
  const cleaned = cmd.replace(/\b[012]?>&\d+\b/g, ' ').replace(/\b[012]?>>?\s*\/dev\/null\b/g, ' ')
  for (const seg of cleaned.split(/\s*(?:&&|\|\||[;|\n])\s*/)) {
    const direct = BASH_TMP_DIRECT_WRITE.exec(seg)
    if (direct !== null) return String(direct[1])
    const copyDest = BASH_TMP_COPY_DEST.exec(seg.trim())
    if (copyDest !== null) return String(copyDest[1])
  }
  return null
}

/** 单个 shell 语句片段内检测是否旁路修改 `.dsh-company/deliverables/`（先剥离 `2>&1` / `>/dev/null` 与按 `;|&&|||换行` 切分，避免跨语句误报）。 */
const BASH_DELIVERABLES_SEG_PATTERNS = [
  /(?:^|[^0-9&])>>?\s*[^\s;&|]*\.dsh-company\/deliverables\//,
  /\btee\s+(?:-a\s+)?[^\n]*\.dsh-company\/deliverables\//,
  /\bsed\s+-i[^\n]*\.dsh-company\/deliverables\//,
  /\b(?:cp|mv|rm|touch|install)\s+[^\n]*\.dsh-company\/deliverables\//,
  /\b(?:python3?|node)\b[^\n]*(?:writeFile|open\([^)]*['"][wa]|Path\([^)]*\)\.write_)[^\n]*\.dsh-company\/deliverables\//,
  /\b(?:python3?|node)\b[^\n]*\.dsh-company\/deliverables\/[^\n]*(?:writeFile|open\([^)]*['"][wa]|\.write_)/,
]

function hasBashDeliverablesBypass(cmd: string): boolean {
  const cleaned = cmd.replace(/\b[012]?>&\d+\b/g, ' ').replace(/\b[012]?>>?\s*\/dev\/null\b/g, ' ')
  const segments = cleaned.split(/\s*(?:&&|\|\||[;|\n])\s*/)
  return segments.some(seg => seg.includes('.dsh-company/deliverables/') && BASH_DELIVERABLES_SEG_PATTERNS.some(re => re.test(seg)))
}

export interface SessionInfoSummary {
  id: string
  cwd: string
  preset: string
  createdAt: unknown
  parentSession: string
  delegationDepth: number
}

export interface SessionTimeWindow {
  firstEventAt: number | null
  lastEventAt: number | null
  wallClockMs: number
}

export interface SessionStatsSummary {
  steps: number
  llmMs: number
  toolMs: number
  inTok: number
  outTok: number
  cacheRead: number
  cacheWrite: number
  cacheHitRate: number
  maxContext: number
}

export interface SessionCommandSummary {
  commandId: string
  name: string
  args: string
  startedAt: number | null
  outcome: string
  durationMs: number | null
  text?: string | undefined
}

export interface SessionPluginRecordSummary {
  type: string
  seq: unknown
  time: number | null
  data: Record<string, unknown>
}

export interface SessionAttemptsSummary {
  llmAttempts: number
  llmRetries: number
  llmMessages: number
  toolErrors: number
  toolNonZeroExits: number
  teamFailures: number
  nonCompletedTurns: number
  interruptedTurns: number
  firstTurnOutcome: string
  lastTurnOutcome: string
  firstAttemptSucceeded: boolean
  finalSuccess: boolean
  retryMasked: boolean
}

export interface SessionTrajectoryAction {
  index: number
  seq: unknown
  time: number | null
  turn: unknown
  kind: string
  ok?: boolean | undefined
  errorText?: string | undefined
  callId?: unknown
  [key: string]: unknown
}

export interface SessionChildSummary {
  id: string
  name: string
  label: string
  mode: string
  phase: string
}

export interface InterruptedHintSummary {
  turn: unknown
  kind: string
  detail: string
}

export interface SessionSummary {
  session: SessionInfoSummary
  total: number
  turns: number
  timeWindow: SessionTimeWindow
  stats: SessionStatsSummary
  interruptedTurns: unknown[]
  toolCalls: { total: number; byName: Record<string, number> }
  nonCompletedTurns: { turn: unknown; kind: string; detail: string }[]
  toolErrors: { toolCallId: string; text: string }[]
  toolNonZeroExits: { toolCallId: string; toolName: string; code: number; text: string }[]
  approvals: { toolName: string; decision: string }[]
  pendingApprovals: { id: unknown; toolName: string; reason: string }[]
  pendingQuestions: { count: number; first: string }[]
  children: SessionChildSummary[]
  teamFailures: { member: unknown; detail: string }[]
  interruptedHints: InterruptedHintSummary[]
  commands: SessionCommandSummary[]
  pluginRecords: SessionPluginRecordSummary[]
  smells: (Record<string, unknown> & { kind: string })[]
  attempts: SessionAttemptsSummary
  trajectory: { actions: SessionTrajectoryAction[] }
  presentCalls: { callId: string }[]
  lastAssistant: string[]
}

/**
 * 折单会话事件。
 */
export function summarizeSessionEvents(
  records: readonly unknown[],
  { recent = 1, ownOnly = false }: { recent?: number; ownOnly?: boolean } = {},
): SessionSummary {
  const rawHeader = records.find(record => asRec(record)?.type === 'session')
  const headerObj = asRec(rawHeader)
  // 真日志的 session 头字段在顶层（id/cwd/agentPreset）；测试/旧夹具可能包在 data 里，两种都收。
  const header = asRec(headerObj?.data) ?? headerObj ?? {}
  let effectiveRecords = records
  if (ownOnly) {
    let inheritedCut = -1
    for (let i = 0; i < records.length; i += 1) {
      const rec = asRec(records[i])
      if (rec?.type === 'session/end-seed' && asRec(rec.data)?.inherited === true) inheritedCut = i
    }
    if (inheritedCut >= 0) effectiveRecords = records.slice(inheritedCut + 1)
  }
  const summary: SessionSummary = {
    session: {
      id: unknownText(header.id ?? header.sessionId),
      cwd: unknownText(header.cwd),
      preset: unknownText(header.agentPreset ?? header.preset),
      createdAt: header.createdAt ?? '',
      parentSession: unknownText(header.parentSession ?? header.parentSessionId),
      delegationDepth: typeof header.delegationDepth === 'number' ? header.delegationDepth : 0,
    },
    total: records.length,
    turns: 0,
    /** 会话起止时间窗与墙钟耗时（ms）。 */
    timeWindow: { firstEventAt: null, lastEventAt: null, wallClockMs: 0 },
    /** 对齐 dsh-session-stats / token-meter 口径的 whole-log 指标。 */
    stats: {
      steps: 0,
      llmMs: 0,
      toolMs: 0,
      inTok: 0,
      outTok: 0,
      cacheRead: 0,
      cacheWrite: 0,
      cacheHitRate: 0,
      maxContext: 0,
    },
    /** 有 turn/start 但没有配对 turn/end 的轮次（被杀/中断/崩溃——不是「无失败」）。 */
    interruptedTurns: [],
    /** tool/call 总数与按名字的计数（成功的调用此前完全不可见）。 */
    toolCalls: { total: 0, byName: {} },
    nonCompletedTurns: [],
    toolErrors: [],
    /** bash 非零退出（tool/result 或 job/settled）；不是 isError，但绝不能整份摘要绿掉。 */
    toolNonZeroExits: [],
    approvals: [],
    /** asked 后没有 decided 的审批（等待人，不是进程崩溃）。 */
    pendingApprovals: [],
    pendingQuestions: [],
    /** 从 `team/member` 与 `subagent/catalog` 折叠的子会话拓扑（BUG-423）。 */
    children: [],
    /** team/member.phase=failed（队友 provision/运行失败）。 */
    teamFailures: [],
    /** 中断轮的归因（等人回答/等审批/真崩溃）。 */
    interruptedHints: [],
    /** DSH 原生 `command/run` ↔ `command/done` 配对记录。 */
    commands: [],
    /** 公司域原生 `plugin:company/*`（ignorable）诊断留痕。 */
    pluginRecords: [],
    /** 已知低效/越界反模式体检。 */
    smells: [],
    /** 首次成功率与重试穿透账本（对齐 dsh-session-stats）。 */
    attempts: {
      llmAttempts: 0,
      llmRetries: 0,
      llmMessages: 0,
      toolErrors: 0,
      toolNonZeroExits: 0,
      teamFailures: 0,
      nonCompletedTurns: 0,
      interruptedTurns: 0,
      firstTurnOutcome: 'none',
      lastTurnOutcome: 'none',
      firstAttemptSucceeded: false,
      finalSuccess: false,
      retryMasked: false,
    },
    /** 类型化运动轨迹（供 Eval Wave 1 离线 Minefield / DAG 判分复用，零正则裸串扫描）。 */
    trajectory: { actions: [] },
    presentCalls: [],
    lastAssistant: [],
  }
  const assistantTexts: string[] = []
  const askedApprovals = new Map<unknown, string>()
  const pendingApprovalById = new Map<unknown, { id: unknown; toolName: string; reason: string }>()
  const pendingQuestionsByCall = new Map<string, { count: number; first: string }>()
  const childrenById = new Map<string, SessionChildSummary>()
  let questionSeq = 0
  const toolNameByCall = new Map<string, string>()
  const toolMetaByCall = new Map<string, { name: string; path: string }>()
  const actionIndexByCall = new Map<string, number>()
  const pendingToolTime = new Map<string, number>()
  const openCommands = new Map<string, SessionCommandSummary>()
  const lastToolByTurn = new Map<unknown, { name: string; callId: string }>()
  const nonZeroSeen = new Set<string>()
  const startedTurns = new Set<unknown>()
  const settledTurnOutcomes: string[] = []
  let llmAttempts = 0
  let llmRetries = 0
  let llmMessages = 0
  let currentTurn: unknown = null
  let openStep: { turn: unknown; step: unknown; startTime: number | null } | null = null
  const fsNotObservedPaths = new Set<string>()
  const seenNotifications = new Map<string, number>()
  let totalNotifications = 0
  let duplicateNotifications = 0
  let duplicateNotificationChars = 0

  const recordAction = (
    action: Record<string, unknown> & { kind: string },
    eventTime: number | null,
    record: Record<string, unknown>,
    { trackCall = false }: { trackCall?: boolean } = {},
  ): SessionTrajectoryAction => {
    const recData = asRec(record.data)
    const entry: SessionTrajectoryAction = {
      index: summary.trajectory.actions.length,
      seq: record.seq ?? null,
      time: eventTime,
      turn: action.turn ?? recData?.turn ?? currentTurn,
      ...action,
    }
    const idx = summary.trajectory.actions.push(entry) - 1
    if (trackCall && typeof entry.callId === 'string' && entry.callId !== '') {
      actionIndexByCall.set(entry.callId, idx)
    }
    return entry
  }

  const createdMs = toEpochMs(header.createdAt)
  // 优先用真实事件时间窗（排除会话提前创建闲置数天导致的 wallClock/日志关联失真）；无事件时才退化到 header.createdAt。
  const timeBounds: { firstMs: number | null; lastMs: number | null } = { firstMs: null, lastMs: null }

  const touchTime = (rawTime: number | null): void => {
    const ms = toEpochMs(rawTime)
    if (ms === null) return
    if (timeBounds.firstMs === null || ms < timeBounds.firstMs) timeBounds.firstMs = ms
    if (timeBounds.lastMs === null || ms > timeBounds.lastMs) timeBounds.lastMs = ms
  }

  for (const rawRecord of effectiveRecords) {
    const record = asRec(rawRecord) ?? {}
    const type = record.type
    const data = asRec(record.data) ?? {}
    const eventTime = toEpochMs(record.time)
    touchTime(eventTime)

    if (typeof type === 'string' && type.startsWith('plugin:company/')) {
      summary.pluginRecords.push({
        type,
        seq: record.seq ?? null,
        time: eventTime,
        data,
      })
      if (type === 'plugin:company/present-gate') {
        recordAction({
          kind: 'present-gate',
          outcome: unknownText(data.outcome),
          reason: redactTokenUrls(data.reason).slice(0, 200),
          slug: unknownText(data.slug),
          errorsCount: nonNegNumber(data.errorsCount),
        }, eventTime, record)
      } else if (type === 'plugin:company/seat-guard') {
        recordAction({
          kind: 'seat-guard',
          tool: unknownText(data.tool),
          preset: unknownText(data.preset),
          reason: unknownText(data.reason),
        }, eventTime, record)
      }
      continue
    }

    if (type === 'assistant/attempt') {
      llmAttempts += 1
    } else if (type === 'llm/retry') {
      llmRetries += 1
    } else if (type === 'deliverables/presented') {
      recordAction({
        kind: 'presented',
        files: extractPresentedPaths(null, data.files),
        turn: data.turn ?? currentTurn,
        callId: unknownText(data.callId),
        ok: true,
      }, eventTime, record)
    } else if (type === 'team/task') {
      const task = asRec(data.task)
      if (task !== undefined) {
        const rawBlocked = task.blockedBy
        recordAction({
          kind: 'team-task',
          taskId: unknownText(task.id),
          subject: unknownText(task.subject),
          status: unknownText(task.status),
          owner: unknownText(task.owner),
          blockedBy: Array.isArray(rawBlocked) ? rawBlocked : [],
        }, eventTime, record)
      }
    }

    if (type === 'command/run') {
      const commandId = unknownText(data.commandId)
      const entry: SessionCommandSummary = {
        commandId,
        name: unknownText(data.name),
        args: redactTokenUrls(data.args).trim().slice(0, 200),
        startedAt: eventTime,
        outcome: 'pending',
        durationMs: null,
      }
      if (commandId !== '') openCommands.set(commandId, entry)
      summary.commands.push(entry)
    } else if (type === 'command/done') {
      const commandId = unknownText(data.commandId)
      const existing = commandId !== '' ? openCommands.get(commandId) : undefined
      const outcome = unknownText(data.kind, 'unknown')
      const text = redactTokenUrls(data.text).slice(0, 240)
      if (existing !== undefined) {
        existing.outcome = outcome
        if (existing.startedAt !== null && eventTime !== null) {
          existing.durationMs = Math.max(0, eventTime - existing.startedAt)
        }
        if (text !== '') existing.text = text
        openCommands.delete(commandId)
      } else {
        summary.commands.push({
          commandId,
          name: '',
          args: '',
          startedAt: null,
          outcome,
          durationMs: null,
          ...(text === '' ? {} : { text }),
        })
      }
    } else if (type === 'step/start') {
      openStep = { turn: data.turn ?? null, step: data.step ?? null, startTime: eventTime }
    } else if (type === 'step/end') {
      summary.stats.steps += 1
      openStep = null
    } else if (type === 'turn/start') {
      currentTurn = data.turn ?? null
      startedTurns.add(currentTurn)
      lastToolByTurn.delete(currentTurn)
    } else if (type === 'turn/end') {
      startedTurns.delete(data.turn ?? null)
      pendingToolTime.clear()
      summary.turns += 1
      const reason = asRec(data.reason) ?? {}
      const kind = unknownText(reason.kind, reason.error !== undefined ? 'error' : 'unknown')
      settledTurnOutcomes.push(kind)
      if (kind !== 'completed') {
        summary.nonCompletedTurns.push({
          turn: data.turn ?? null,
          kind,
          detail: redactTokenUrls(detailOf(reason.error ?? reason.detail)).slice(0, 300),
        })
      }
    } else if (type === 'tool/result') {
      const message = asRec(data.message) ?? {}
      const msgSource = asRec(message.source)
      const isError = message.isError === true || data.isError === true
      const toolCallId = unknownText(message.toolCallId ?? msgSource?.callId ?? data.toolCallId ?? data.callId)
      if (toolCallId !== '') {
        pendingQuestionsByCall.delete(toolCallId)
        const dispatchedAt = pendingToolTime.get(toolCallId)
        if (dispatchedAt !== undefined && eventTime !== null) {
          summary.stats.toolMs += Math.max(0, eventTime - dispatchedAt)
          pendingToolTime.delete(toolCallId)
        }
      }
      const fullText = redactTokenUrls(textOf(message.content) || detailOf(message.error) || detailOf(data.error))
      const text = fullText.slice(0, 400)
      const callMeta = toolCallId !== '' ? toolMetaByCall.get(toolCallId) : undefined
      if (isError) {
        summary.toolErrors.push({ toolCallId, text })
        const actionIdx = toolCallId !== '' ? actionIndexByCall.get(toolCallId) : undefined
        const targetAction = actionIdx !== undefined ? summary.trajectory.actions[actionIdx] : undefined
        if (targetAction !== undefined) {
          targetAction.ok = false
          targetAction.errorText = text.slice(0, 200)
        }
        const errCode = unknownText(asRec(data.error)?.code)
        if ((errCode === 'FS_NOT_OBSERVED' || fullText.includes('FS_NOT_OBSERVED')) && callMeta?.path !== undefined) {
          fsNotObservedPaths.add(callMeta.path)
        }
      } else if (toolCallId !== '' && !nonZeroSeen.has(toolCallId) && toolNameByCall.get(toolCallId) === 'bash') {
        // 匹配**未截断**全文：bash 把 `[exit code: N]` 追加在输出末尾，先 slice(0,400) 会把
        // 绝大多数非零退出读成 0（R5-30 实测 597 会话 132 条真非零只报 87 条）。
        const match = /\[exit code: (\d+)\]/.exec(fullText)
        if (match !== null && Number(match[1]) !== 0) {
          nonZeroSeen.add(toolCallId)
          // 证据取尾部：退出码 marker 在末尾，截头部会把「为什么失败」唯一线索切掉。
          const excerpt = fullText.length > 300 ? `…${fullText.slice(-280)}` : fullText
          summary.toolNonZeroExits.push({ toolCallId, toolName: 'bash', code: Number(match[1]), text: excerpt })
        }
      }
    } else if (type === 'job/settled') {
      // bash 的 job/settled 也带退出码；和 tool/result 按 callId 去重。
      const toolCallId = unknownText(asRec(data.toolCall)?.callId ?? data.jobId)
      const detail = unknownText(data.detail)
      const match = /exit code: (\d+)/.exec(detail)
      if (data.kind === 'bash' && toolCallId !== '' && match !== null && Number(match[1]) !== 0 && !nonZeroSeen.has(toolCallId)) {
        nonZeroSeen.add(toolCallId)
        summary.toolNonZeroExits.push({ toolCallId, toolName: 'bash', code: Number(match[1]), text: unknownText(data.label, detail).slice(0, 300) })
      }
    } else if (type === 'approval/asked') {
      const toolName = unknownText(data.toolName)
      askedApprovals.set(data.id, toolName)
      pendingApprovalById.set(data.id, {
        id: data.id,
        toolName,
        reason: redactTokenUrls(data.reason).slice(0, 300),
      })
      recordAction({
        kind: 'approval-asked',
        approvalId: unknownText(data.id),
        toolName,
        callId: unknownText(data.callId),
      }, eventTime, record)
    } else if (type === 'approval/decided') {
      pendingApprovalById.delete(data.id)
      const decision = decisionOf(data)
      const toolName = askedApprovals.get(data.id) ?? ''
      recordAction({
        kind: 'approval-decided',
        approvalId: unknownText(data.id),
        toolName,
        outcome: decision,
      }, eventTime, record)
      if (!isAllowedDecision(decision)) {
        summary.approvals.push({
          toolName,
          decision: redactTokenUrls(decision).slice(0, 120),
        })
      }
    } else if (type === 'user/message') {
      const msgObj = asRec(data.message)
      const source = asRec(data.source ?? msgObj?.source)
      if (source?.kind === 'skill-invocation' && typeof source.name === 'string' && source.name.trim() !== '') {
        recordAction({
          kind: 'skill-invoke',
          skillName: source.name.trim(),
          via: 'source',
          ok: true,
        }, eventTime, record)
      }
      if (source?.kind === 'user-question-reply') {
        const replyCallId = typeof source.callId === 'string' ? source.callId : ''
        if (replyCallId !== '') pendingQuestionsByCall.delete(replyCallId)
        else {
          const oldest = pendingQuestionsByCall.keys().next().value
          if (oldest !== undefined) pendingQuestionsByCall.delete(oldest)
        }
      }
      const sourceKind = typeof source?.kind === 'string' ? source.kind : ''
      const contentText = textOf(data.content ?? msgObj?.content).trim()
      const isNotification = sourceKind === 'subagent-settled'
        || sourceKind === 'team-message'
        || sourceKind === 'agent-message'
        || contentText.startsWith('[Team message')
        || contentText.startsWith('[Subagent')
      if (isNotification && contentText !== '') {
        totalNotifications += 1
        const sig = `${sourceKind}:${contentText.slice(0, 160)}`
        const prev = seenNotifications.get(sig) ?? 0
        if (prev >= 1) {
          duplicateNotifications += 1
          duplicateNotificationChars += contentText.length
        }
        seenNotifications.set(sig, prev + 1)
      }
    } else if (type === 'tool/call') {
      const msgObj = asRec(data.message)
      const name = unknownText(data.name ?? data.toolName ?? msgObj?.name)
      const callId = unknownText(data.callId ?? data.id)
      if (callId !== '' && name !== '') {
        toolNameByCall.set(callId, name)
        if (eventTime !== null) pendingToolTime.set(callId, eventTime)
      }
      lastToolByTurn.set(data.turn ?? null, { name, callId })
      summary.toolCalls.total += 1
      if (name !== '') {
        summary.toolCalls.byName[name] = (summary.toolCalls.byName[name] ?? 0) + 1
      }
      const parsedArgs = parseToolArgs(data.arguments ?? data.input ?? msgObj?.arguments)
      if (name === 'present') summary.presentCalls.push({ callId })
      if (name === 'skill') {
        recordAction({
          kind: 'skill-invoke',
          skillName: typeof parsedArgs?.name === 'string' ? parsedArgs.name.trim() : '',
          via: 'tool',
          callId,
          ok: true,
        }, eventTime, record, { trackCall: true })
      } else if (FILE_READ_TOOLS.has(name)) {
        const readPath = normPath(parsedArgs?.path ?? parsedArgs?.file_path ?? parsedArgs?.filePath)
        recordAction({
          kind: 'file-read',
          tool: name,
          path: readPath,
          callId,
          ok: true,
        }, eventTime, record, { trackCall: true })
      } else if (name === 'spawn_teammate') {
        recordAction({
          kind: 'spawn-teammate',
          teammateName: typeof parsedArgs?.name === 'string' ? parsedArgs.name.trim() : '',
          context: typeof parsedArgs?.context === 'string' ? parsedArgs.context.trim() : 'fresh',
          callId,
          ok: true,
        }, eventTime, record, { trackCall: true })
      } else if (name === 'team_task_create') {
        const rawBlocked = parsedArgs?.blocked_by
        const rawScopes = parsedArgs?.write_scopes
        recordAction({
          kind: 'team-task-create',
          subject: typeof parsedArgs?.subject === 'string' ? parsedArgs.subject.trim() : '',
          blockedBy: Array.isArray(rawBlocked) ? rawBlocked : [],
          writeScopes: Array.isArray(rawScopes) ? rawScopes : [],
          callId,
          ok: true,
        }, eventTime, record, { trackCall: true })
      } else if (name === 'request_signoff') {
        recordAction({
          kind: 'signoff-call',
          line: typeof parsedArgs?.line === 'string' ? parsedArgs.line.trim() : '',
          summary: typeof parsedArgs?.summary === 'string' ? redactTokenUrls(parsedArgs.summary).slice(0, 200) : '',
          callId,
          ok: true,
        }, eventTime, record, { trackCall: true })
      } else if (name === 'present') {
        recordAction({
          kind: 'present-call',
          files: extractPresentedPaths(parsedArgs),
          callId,
          ok: true,
        }, eventTime, record, { trackCall: true })
      } else if (NAMED_DELEGATE_TOOLS.has(name)) {
        recordAction({
          kind: 'named-delegate',
          tool: name,
          callId,
          ok: true,
        }, eventTime, record, { trackCall: true })
      }
      if (name === 'ask_user_question') {
        const questions: unknown[] = parsedArgs !== null && Array.isArray(parsedArgs.questions) ? parsedArgs.questions : []
        questionSeq += 1
        const key = callId !== '' ? callId : `__q_${String(questionSeq)}`
        pendingQuestionsByCall.set(key, {
          count: questions.length,
          first: redactTokenUrls(asRec(questions[0])?.question).slice(0, 300),
        })
        recordAction({
          kind: 'ask-user-question',
          count: questions.length,
          callId,
          ok: true,
        }, eventTime, record, { trackCall: true })
      }
      if (FILE_WRITE_TOOLS.has(name)) {
        const targetPath = normPath(parsedArgs?.path ?? parsedArgs?.file_path ?? parsedArgs?.filePath)
        recordAction({
          kind: name.startsWith('edit') ? 'file-edit' : 'file-write',
          tool: name,
          path: targetPath,
          callId,
          ok: true,
        }, eventTime, record, { trackCall: true })
        if (callId !== '' && targetPath !== '') toolMetaByCall.set(callId, { name, path: targetPath })
        const escaped = detectPathEscape(targetPath, summary.session.cwd)
        if (escaped !== null) {
          summary.smells.push({
            kind: 'workspace-escape',
            tool: name,
            scope: escaped.kind,
            target: escaped.target,
            toolCallId: callId,
          })
        }
        const contentLen = typeof parsedArgs?.content === 'string' ? parsedArgs.content.length : 0
        if ((name === 'write' || name === 'write_file') && targetPath !== '' && fsNotObservedPaths.has(targetPath) && contentLen >= 1000) {
          fsNotObservedPaths.delete(targetPath)
          summary.smells.push({
            kind: 'fs-not-observed-rewrite',
            path: targetPath,
            toolCallId: callId,
            chars: contentLen,
            estimatedOutTok: Math.round(contentLen / 3.5),
          })
        }
      } else if (name === 'bash') {
        const cmd = typeof parsedArgs?.command === 'string' ? parsedArgs.command : ''
        if (cmd !== '') {
          const tmpTarget = findBashTmpWriteTarget(cmd)
          if (tmpTarget !== null) {
            summary.smells.push({
              kind: 'workspace-escape',
              tool: 'bash',
              scope: 'tmp',
              target: tmpTarget,
              toolCallId: callId,
              detail: redactTokenUrls(cmd).slice(0, 160),
            })
          }
          if (hasBashDeliverablesBypass(cmd)) {
            summary.smells.push({
              kind: 'bash-deliverables-bypass',
              toolCallId: callId,
              command: redactTokenUrls(cmd).slice(0, 200),
            })
          }
        }
      }
    } else if (type === 'subagent/catalog') {
      const childId = typeof data.childId === 'string' ? data.childId : ''
      if (childId !== '') {
        const prev = childrenById.get(childId) ?? { id: childId, name: '', label: '', mode: '', phase: '' }
        childrenById.set(childId, {
          id: childId,
          name: typeof data.name === 'string' && data.name !== '' ? data.name : prev.name,
          label: typeof data.label === 'string' && data.label !== '' ? data.label : prev.label,
          mode: typeof data.mode === 'string' && data.mode !== '' ? data.mode : prev.mode,
          phase: prev.phase,
        })
      }
    } else if (type === 'team/member' || type === 'agent-team/member') {
      // BUG-352：vendor 真实 v2 事件把 phase/error/name 嵌在 `data.member` 下；旧扁平形状只作退化兼容。
      const member = asRec(data.member) ?? null
      const phase = unknownText(member?.phase ?? data.phase ?? data.status)
      const memberName = member === null
        ? unknownText(typeof data.member === 'string' ? data.member : (data.name ?? data.id))
        : (typeof member.name === 'string' && member.name !== '' ? member.name : (typeof member.id === 'string' ? member.id : ''))
      const childId = member === null
        ? unknownText(data.sessionId ?? data.childId ?? data.id)
        : unknownText(member.sessionId ?? member.childId ?? member.id)
      if (childId !== '' || memberName !== '') {
        const key = childId !== '' ? childId : memberName
        const prev = childrenById.get(key) ?? { id: key, name: '', label: '', mode: '', phase: '' }
        childrenById.set(key, {
          id: prev.id || key,
          name: memberName !== '' ? memberName : prev.name,
          label: typeof member?.description === 'string' && member.description !== '' ? member.description : prev.label,
          mode: prev.mode,
          phase: phase !== '' ? phase : prev.phase,
        })
      }
      if (phase === 'failed') {
        summary.teamFailures.push({
          member: memberName,
          detail: redactTokenUrls(detailOf(member?.error ?? data.error ?? data.detail ?? data.reason)).slice(0, 300),
        })
      }
      if (memberName !== '' || phase !== '') {
        recordAction({
          kind: 'team-member',
          name: memberName,
          phase,
          sessionId: childId,
        }, eventTime, record)
      }
    } else if (type === 'assistant/message') {
      llmMessages += 1
      if (
        openStep !== null
        && openStep.startTime !== null
        && eventTime !== null
        && (openStep.turn === null || data.turn === undefined || openStep.turn === data.turn)
        && (openStep.step === null || data.step === undefined || openStep.step === data.step)
      ) {
        summary.stats.llmMs += Math.max(0, eventTime - openStep.startTime)
        openStep = null
      }
      const usage = asRec(data.usage)
      if (usage !== undefined) {
        const inTok = nonNegNumber(usage.inputTokens)
        const outTok = nonNegNumber(usage.outputTokens)
        const cacheRead = nonNegNumber(usage.cacheReadTokens)
        const cacheWrite = nonNegNumber(usage.cacheWriteTokens)
        summary.stats.inTok += inTok
        summary.stats.outTok += outTok
        summary.stats.cacheRead += cacheRead
        summary.stats.cacheWrite += cacheWrite
        const promptTotal = inTok + cacheRead + cacheWrite
        if (promptTotal > summary.stats.maxContext) summary.stats.maxContext = promptTotal
      }
      const text = redactTokenUrls(assistantVisibleTextOf(data)).trim()
      if (text !== '') {
        assistantTexts.push(text)
        recordAction({
          kind: 'assistant-reply',
          chars: text.length,
          ok: true,
        }, eventTime, record)
      }
    }
  }

  if (duplicateNotifications > 0) {
    summary.smells.push({
      kind: 'duplicate-notifications',
      total: totalNotifications,
      duplicates: duplicateNotifications,
      chars: duplicateNotificationChars,
    })
  }

  const totalPrompt = summary.stats.inTok + summary.stats.cacheRead + summary.stats.cacheWrite
  summary.stats.cacheHitRate = totalPrompt > 0 ? Number((summary.stats.cacheRead / totalPrompt).toFixed(4)) : 0
  const resolvedFirstMs = timeBounds.firstMs ?? createdMs
  const resolvedLastMs = timeBounds.lastMs ?? createdMs
  summary.timeWindow = {
    firstEventAt: resolvedFirstMs,
    lastEventAt: resolvedLastMs,
    wallClockMs: resolvedFirstMs !== null && resolvedLastMs !== null ? Math.max(0, resolvedLastMs - resolvedFirstMs) : 0,
  }
  summary.interruptedTurns = [...startedTurns].sort((left, right) => Number(left ?? 0) - Number(right ?? 0))
  summary.pendingApprovals = [...pendingApprovalById.values()].slice(0, 10)
  summary.pendingQuestions = [...pendingQuestionsByCall.values()]
  // BUG-1150：与 session-evidence.childLinks 收口到同一原语（catalog / team+agent-team member / workflow agent-start）。
  for (const link of childLinks(records)) {
    const prev = childrenById.get(link.id) ?? { id: link.id, name: '', label: '', mode: '', phase: '' }
    childrenById.set(link.id, {
      id: prev.id,
      // 只补缺不覆盖：事件循环里 team/member 的 description 比 catalog label 更具体。
      name: prev.name !== '' ? prev.name : (typeof link.name === 'string' ? link.name : ''),
      label: prev.label !== '' ? prev.label : (typeof link.label === 'string' ? link.label : ''),
      mode: prev.mode !== '' ? prev.mode : (typeof link.mode === 'string' ? link.mode : ''),
      phase: prev.phase,
    })
  }
  summary.children = [...childrenById.values()]
  summary.interruptedHints = summary.interruptedTurns.map((turn) => {
    const last = lastToolByTurn.get(turn)
    if (last?.name === 'ask_user_question') return { turn, kind: 'waiting-user', detail: last.name }
    if (pendingApprovalById.size > 0) return { turn, kind: 'waiting-approval', detail: [...pendingApprovalById.values()][0]?.toolName ?? '' }
    return { turn, kind: 'interrupted', detail: last?.name ?? '' }
  })
  summary.lastAssistant = assistantTexts.slice(-Math.max(1, recent)).map(text => text.slice(-600))
  const firstTurnOutcome = settledTurnOutcomes[0] ?? (summary.interruptedTurns.length > 0 ? 'interrupted' : 'none')
  const lastTurnOutcome = summary.interruptedTurns.length > 0
    ? 'interrupted'
    : (settledTurnOutcomes.at(-1) ?? 'none')
  const finalSuccess = summary.turns > 0
    && lastTurnOutcome === 'completed'
    && summary.interruptedTurns.length === 0
    && summary.pendingApprovals.length === 0
    && summary.pendingQuestions.length === 0
    && summary.teamFailures.length === 0
  const firstAttemptSucceeded = finalSuccess
    && firstTurnOutcome === 'completed'
    && llmAttempts === 0
    && llmRetries === 0
    && summary.toolErrors.length === 0
    && summary.toolNonZeroExits.length === 0
    && summary.nonCompletedTurns.length === 0
    && summary.approvals.length === 0
  summary.attempts = {
    llmAttempts,
    llmRetries,
    llmMessages,
    toolErrors: summary.toolErrors.length,
    toolNonZeroExits: summary.toolNonZeroExits.length,
    teamFailures: summary.teamFailures.length,
    nonCompletedTurns: summary.nonCompletedTurns.length,
    interruptedTurns: summary.interruptedTurns.length,
    firstTurnOutcome,
    lastTurnOutcome,
    firstAttemptSucceeded,
    finalSuccess,
    retryMasked: !firstAttemptSucceeded && finalSuccess,
  }
  return summary
}

export interface ChildSessionEntry {
  id?: string | undefined
  records?: readonly unknown[] | undefined
  log?: string | undefined
  badLines?: number | undefined
}

export interface SessionTreeNodeSummary {
  id: string
  role: string
  memberName: string
  preset: string
  parentId: string
  depth: number
  turns: number
  steps: number
  wallClockMs: number
  llmMs: number
  toolMs: number
  toolCalls: number
  toolCallsByName: Record<string, number>
  toolErrors: number
  bashNonZero: number
  inTok: number
  outTok: number
  cacheRead: number
  cacheWrite: number
  cacheHitRate: number
  maxContext: number
  presentCalls: number
  commands: SessionCommandSummary[]
  pluginRecords: SessionPluginRecordSummary[]
  smells: (Record<string, unknown> & { kind: string; role: string; sessionId: string })[]
  attempts: SessionAttemptsSummary
  trajectory: { actions: SessionTrajectoryAction[] }
  teamFailures: { member: unknown; detail: string }[]
  approvals: { toolName: string; decision: string }[]
  nonCompletedTurns: { turn: unknown; kind: string; detail: string }[]
  interruptedHints: InterruptedHintSummary[]
  pendingApprovals: { id: unknown; toolName: string; reason: string }[]
  pendingQuestions: { count: number; first: string }[]
  log: string
  badLines: number
  timeWindow: SessionTimeWindow
}

export interface SessionTreeTotals {
  roles: number
  turns: number
  steps: number
  wallClockMs: number
  llmMs: number
  toolMs: number
  toolCalls: number
  toolCallsByName: Record<string, number>
  toolErrors: number
  bashNonZero: number
  inTok: number
  outTok: number
  cacheRead: number
  cacheWrite: number
  cacheHitRate: number
  maxContext: number
  presentCalls: number
  llmAttempts: number
  llmRetries: number
  firstAttemptSucceeded: boolean
  finalSuccess: boolean
  retryMasked: boolean
}

export interface SessionTreeSummary {
  lead: SessionInfoSummary
  timeWindow: SessionTimeWindow
  totals: SessionTreeTotals
  firstAttempt: {
    firstAttemptSucceeded: boolean
    finalSuccess: boolean
    retryMasked: boolean
    llmAttempts: number
    llmRetries: number
    toolErrors: number
    toolNonZeroExits: number
    retriesTotal: number
    turns: number
    steps: number
    inTok: number
    outTok: number
  }
  nodes: SessionTreeNodeSummary[]
  /** BUG-1150：有日志但沿已认父子边不可达的子会话 id（判官必须 fail-closed）。 */
  orphanSessions: string[]
  timeline: (SessionTrajectoryAction & { role: string; memberName: string; preset: string; nodeId: string; depth: number })[]
  commands: (SessionCommandSummary & { role: string; sessionId: string })[]
  pluginRecords: (SessionPluginRecordSummary & { role: string; sessionId: string })[]
  smells: (Record<string, unknown> & { kind: string; role: string; sessionId: string })[]
  correlatedLogs: {
    host: { ts: string; level: string; name: string; message: string }[]
    clientErrors: { at: string; kind: string; message: string }[]
  }
}

/**
 * 聚合整棵多角色会话树（Lead + 全部递归子会话）并按时间窗关联宿主/客户端日志。
 * 纯函数、只读、无 I/O。
 */
export function summarizeSessionTree(
  leadRecords: readonly unknown[],
  childEntries: readonly ChildSessionEntry[] = [],
  { hostLogs = [], clientErrors = [] }: {
    hostLogs?: readonly Record<string, unknown>[]
    clientErrors?: readonly Record<string, unknown>[]
  } = {},
): SessionTreeSummary {
  const leadSummary = summarizeSessionEvents(leadRecords, { recent: 1 })
  const leadId = leadSummary.session.id || 'lead'
  const byId = new Map<string, { summary: SessionSummary; log: string; badLines: number }>([
    [leadId, { summary: leadSummary, log: '', badLines: 0 }],
  ])
  for (const child of childEntries) {
    // fork 子会话日志包含父会话继承前缀（截至 session/end-seed { inherited: true }）；只折自有事件避免重复计费。
    const summary = summarizeSessionEvents(child.records ?? [], { recent: 1, ownOnly: true })
    const id = summary.session.id || child.id || ''
    if (id === '' || id === leadId) continue
    byId.set(id, { summary, log: child.log ?? '', badLines: child.badLines ?? 0 })
  }

  // 构建父子边与角色名索引（team/member.name > subagent/catalog.label > header.agentPreset）
  const childrenByParent = new Map<string, string[]>()
  const roleHintById = new Map<string, { name: string; label: string; mode: string; phase: string }>()
  for (const [parentId, entry] of byId.entries()) {
    for (const child of entry.summary.children) {
      if (child.id === '') continue
      if (!roleHintById.has(child.id)) {
        roleHintById.set(child.id, { name: child.name, label: child.label, mode: child.mode, phase: child.phase })
      }
      if (byId.has(child.id)) {
        const list = childrenByParent.get(parentId) ?? []
        if (!list.includes(child.id)) list.push(child.id)
        childrenByParent.set(parentId, list)
      }
    }
  }
  for (const [id, entry] of byId.entries()) {
    if (id === leadId) continue
    const parentId = entry.summary.session.parentSession
    if (parentId !== '' && byId.has(parentId)) {
      const list = childrenByParent.get(parentId) ?? []
      if (!list.includes(id)) list.push(id)
      childrenByParent.set(parentId, list)
    }
  }

  // 前序遍历整棵树，确保不重不漏且防环
  const visited = new Set<string>()
  const nodes: SessionTreeNodeSummary[] = []
  const walk = (id: string, depth: number, fallbackParentId: string): void => {
    if (visited.has(id)) return
    visited.add(id)
    const entry = byId.get(id)
    if (entry === undefined) return
    const s = entry.summary
    const hint = roleHintById.get(id)
    const memberName = hint?.name || ''
    const role = depth === 0
      ? (s.session.preset || 'lead')
      : (memberName || hint?.label || s.session.preset || id)
    nodes.push({
      id,
      role,
      memberName,
      preset: s.session.preset,
      parentId: s.session.parentSession || fallbackParentId,
      depth: s.session.delegationDepth > 0 ? s.session.delegationDepth : depth,
      turns: s.turns,
      steps: s.stats.steps,
      wallClockMs: s.timeWindow.wallClockMs,
      llmMs: s.stats.llmMs,
      toolMs: s.stats.toolMs,
      toolCalls: s.toolCalls.total,
      toolCallsByName: s.toolCalls.byName,
      toolErrors: s.toolErrors.length,
      bashNonZero: s.toolNonZeroExits.length,
      inTok: s.stats.inTok,
      outTok: s.stats.outTok,
      cacheRead: s.stats.cacheRead,
      cacheWrite: s.stats.cacheWrite,
      cacheHitRate: s.stats.cacheHitRate,
      maxContext: s.stats.maxContext,
      presentCalls: s.presentCalls.length,
      commands: s.commands,
      pluginRecords: s.pluginRecords,
      smells: s.smells.map(smell => ({ ...smell, role, sessionId: id })),
      attempts: s.attempts,
      trajectory: s.trajectory,
      teamFailures: s.teamFailures,
      approvals: s.approvals,
      nonCompletedTurns: s.nonCompletedTurns,
      interruptedHints: s.interruptedHints,
      pendingApprovals: s.pendingApprovals,
      pendingQuestions: s.pendingQuestions,
      log: entry.log,
      badLines: entry.badLines,
      timeWindow: s.timeWindow,
    })
    const kids = (childrenByParent.get(id) ?? []).slice().sort((a, b) => {
      const ta = byId.get(a)?.summary.timeWindow.firstEventAt ?? 0
      const tb = byId.get(b)?.summary.timeWindow.firstEventAt ?? 0
      return ta - tb || a.localeCompare(b)
    })
    for (const kid of kids) walk(kid, depth + 1, id)
  }
  walk(leadId, 0, '')
  // BUG-1150：有日志却从 lead 沿已认边不可达的子会话必须显式上报（不再静默丢出 nodes/timeline）。
  const orphanSessions = [...byId.keys()].filter(id => !visited.has(id)).sort()

  let firstAt: number | null = null
  let lastAt: number | null = null
  const totals: SessionTreeTotals = {
    roles: nodes.length,
    turns: 0,
    steps: 0,
    wallClockMs: 0,
    llmMs: 0,
    toolMs: 0,
    toolCalls: 0,
    toolCallsByName: {},
    toolErrors: 0,
    bashNonZero: 0,
    inTok: 0,
    outTok: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cacheHitRate: 0,
    maxContext: 0,
    presentCalls: 0,
    llmAttempts: 0,
    llmRetries: 0,
    firstAttemptSucceeded: false,
    finalSuccess: false,
    retryMasked: false,
  }
  const allCommands: (SessionCommandSummary & { role: string; sessionId: string })[] = []
  const allPluginRecords: (SessionPluginRecordSummary & { role: string; sessionId: string })[] = []
  const allSmells: (Record<string, unknown> & { kind: string; role: string; sessionId: string })[] = []
  const rawTimeline: (SessionTrajectoryAction & {
    role: string
    memberName: string
    preset: string
    nodeId: string
    depth: number
    _hasTime: boolean
    _sortTime: number | null
    _nodeOrder: number
    _localOrder: number
  })[] = []

  for (let nodeOrder = 0; nodeOrder < nodes.length; nodeOrder += 1) {
    const node = nodes[nodeOrder]
    if (node === undefined) continue
    totals.turns += node.turns
    totals.steps += node.steps
    totals.llmMs += node.llmMs
    totals.toolMs += node.toolMs
    totals.toolCalls += node.toolCalls
    for (const [toolName, count] of Object.entries(node.toolCallsByName)) {
      totals.toolCallsByName[toolName] = (totals.toolCallsByName[toolName] ?? 0) + count
    }
    totals.toolErrors += node.toolErrors
    totals.bashNonZero += node.bashNonZero
    totals.inTok += node.inTok
    totals.outTok += node.outTok
    totals.cacheRead += node.cacheRead
    totals.cacheWrite += node.cacheWrite
    totals.presentCalls += node.presentCalls
    totals.llmAttempts += node.attempts.llmAttempts
    totals.llmRetries += node.attempts.llmRetries
    if (node.maxContext > totals.maxContext) totals.maxContext = node.maxContext
    if (node.timeWindow.firstEventAt !== null && (firstAt === null || node.timeWindow.firstEventAt < firstAt)) {
      firstAt = node.timeWindow.firstEventAt
    }
    if (node.timeWindow.lastEventAt !== null && (lastAt === null || node.timeWindow.lastEventAt > lastAt)) {
      lastAt = node.timeWindow.lastEventAt
    }
    for (const cmd of node.commands) allCommands.push({ ...cmd, role: node.role, sessionId: node.id })
    for (const rec of node.pluginRecords) allPluginRecords.push({ ...rec, role: node.role, sessionId: node.id })
    for (const smell of node.smells) allSmells.push(smell)
    let carriedTime = node.timeWindow.firstEventAt
    const actions = node.trajectory.actions
    for (let localOrder = 0; localOrder < actions.length; localOrder += 1) {
      const action = actions[localOrder]
      if (action === undefined) continue
      if (action.time !== null) carriedTime = action.time
      rawTimeline.push({
        ...action,
        role: node.role,
        memberName: node.memberName,
        preset: node.preset,
        nodeId: node.id,
        depth: node.depth,
        _hasTime: action.time !== null,
        _sortTime: carriedTime,
        _nodeOrder: nodeOrder,
        _localOrder: localOrder,
      })
    }
  }
  const hasTimestamps = rawTimeline.some(item => item._hasTime)
  rawTimeline.sort((a, b) => {
    if (hasTimestamps && a._sortTime !== null && b._sortTime !== null && a._sortTime !== b._sortTime) {
      return a._sortTime - b._sortTime
    }
    if (a._nodeOrder !== b._nodeOrder) return a._nodeOrder - b._nodeOrder
    return a._localOrder - b._localOrder
  })
  const timeline = rawTimeline.map(({ _hasTime, _sortTime, _nodeOrder, _localOrder, ...rest }) => rest)

  const leadNode = nodes[0]
  const nodeHasActivity = (n: SessionTreeNodeSummary): boolean => (
    n.turns > 0
    || n.toolCalls > 0
    || n.nonCompletedTurns.length > 0
    || n.interruptedHints.length > 0
    || n.teamFailures.length > 0
    || n.attempts.llmAttempts > 0
    || n.attempts.llmRetries > 0
    || n.trajectory.actions.length > 0
  )
  const hasActivity = nodes.some(nodeHasActivity)
  const allFinalSucceeded = hasActivity
    && Boolean(leadNode?.attempts.finalSuccess)
    && nodes.every(n => (!nodeHasActivity(n) || n.attempts.finalSuccess))
  const allFirstAttemptSucceeded = allFinalSucceeded
    && nodes.every(n => (!nodeHasActivity(n) || n.attempts.firstAttemptSucceeded))
  totals.finalSuccess = allFinalSucceeded
  totals.firstAttemptSucceeded = allFirstAttemptSucceeded
  totals.retryMasked = !allFirstAttemptSucceeded && allFinalSucceeded
  const firstAttempt = {
    firstAttemptSucceeded: allFirstAttemptSucceeded,
    finalSuccess: allFinalSucceeded,
    retryMasked: totals.retryMasked,
    llmAttempts: totals.llmAttempts,
    llmRetries: totals.llmRetries,
    toolErrors: totals.toolErrors,
    toolNonZeroExits: totals.bashNonZero,
    retriesTotal: totals.llmAttempts + totals.llmRetries,
    turns: totals.turns,
    steps: totals.steps,
    inTok: totals.inTok,
    outTok: totals.outTok,
  }
  totals.wallClockMs = firstAt !== null && lastAt !== null ? Math.max(0, lastAt - firstAt) : 0
  const totalPrompt = totals.inTok + totals.cacheRead + totals.cacheWrite
  totals.cacheHitRate = totalPrompt > 0 ? Number((totals.cacheRead / totalPrompt).toFixed(4)) : 0

  // 按时间窗切片关联 host 日志与客户端错误（前后宽容 5s）
  const padMs = 5_000
  const leadCwd = leadSummary.session.cwd
  const inWindow = (tsMs: number | null): boolean => {
    if (tsMs === null || firstAt === null || lastAt === null) return false
    return tsMs >= firstAt - padMs && tsMs <= lastAt + padMs
  }
  const correlatedHostLogs = hostLogs
    .filter((entry) => {
      if (!inWindow(toEpochMs(entry.ts))) return false
      if (leadCwd !== '' && typeof entry.workspace === 'string' && entry.workspace !== '' && entry.workspace !== leadCwd) {
        return false
      }
      return true
    })
    .map(entry => ({
      ts: unknownText(entry.ts),
      level: unknownText(entry.level),
      name: unknownText(entry.name),
      message: redactTokenUrls(entry.message).slice(0, 300),
    }))
  const correlatedClientErrors = clientErrors
    .filter((row) => {
      const entry = asRec(row.entry)
      return inWindow(toEpochMs(row.at ?? entry?.at))
    })
    .map((row) => {
      const entry = asRec(row.entry)
      return {
        at: unknownText(row.at),
        kind: unknownText(entry?.kind, 'error'),
        message: redactTokenUrls(entry?.message).slice(0, 300),
      }
    })

  return {
    lead: leadSummary.session,
    timeWindow: { firstEventAt: firstAt, lastEventAt: lastAt, wallClockMs: totals.wallClockMs },
    totals,
    firstAttempt,
    nodes,
    orphanSessions,
    timeline,
    commands: allCommands,
    pluginRecords: allPluginRecords,
    smells: allSmells,
    correlatedLogs: {
      host: correlatedHostLogs,
      clientErrors: correlatedClientErrors,
    },
  }
}
