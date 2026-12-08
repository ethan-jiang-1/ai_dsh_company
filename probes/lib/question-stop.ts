/**
 * 问询停点判定（BUG-022）：驱动"看到停点就停并报"，而不是干等（BUG-021 现场：跑到 26 步的动议挂 40 分钟后掉线）。
 *
 * 只看**会话日志可观测面**：`tool/call`（`name = ask_user_question`）与配对的 `tool/result`。
 * 不依赖 UI、投影或问询服务的私有面——驱动手里只有日志。
 *
 * 三种结论：
 * - `null`：没停在问询上（没有未配对的问询调用，或已拿到 `pending`/答案——后者人仍可后答，驱动该继续干活）；
 * - `window: 'bounded'` + `action: 'wait'`：窗口还在走（默认 120s，preset 钉的值；模型可单次覆盖）；
 * - `window: 'unbounded'` 或逾期 ⇒ `action: 'stop'`：判定给出去向（谁问的、问的哪几问、为什么解不了）；
 * - `window: 'unknown'` ⇒ `action: 'stop'`：**形状漂移**（name 命中却缺 callId、arguments 不是 JSON 对象、
 *   或只靠参数形状认出问询）——认不出就停下点名，绝不静默判"无停点"（静默 = 驱动继续干等 = 原始危害复现）。
 *
 * 实测形状（真跑留证，别照文档猜）：
 * - `tool/call.data = { turn, step, callId, name, arguments }`，**`arguments` 是 JSON 字符串**；
 * - `tool/result.data.message.toolCallId` 与调用配对（老形状兜底 `data.callId`）。
 *
 * keyless 判据 = `tests/tools/question-stop.spec.ts`（原真模型探针 `ask-user-timed-probe.mjs` 已于 2026-11-29 退役）。
 */

/** 默认前台窗口（毫秒）——与六角色 preset 钉的 `timeout: 120` 同值。 */
export const DEFAULT_QUESTION_WINDOW_MS = 120_000
/** 超过这个窗口就"视同无界"（驱动不该陪着等一小时）。 */
export const DEFAULT_MAX_BOUNDED_WINDOW_MS = 900_000
/** 窗口到点后给工具/持久化的宽限；超过它仍无结果 = 逾期。 */
export const DEFAULT_SLACK_MS = 60_000

export interface QuestionStopEvent {
  readonly type?: unknown
  readonly time?: unknown
  readonly data?: {
    readonly name?: unknown
    readonly callId?: unknown
    readonly arguments?: unknown
    readonly message?: { readonly toolCallId?: unknown }
  }
}

export interface QuestionStopOptions {
  readonly now?: number
  readonly defaultWindowMs?: number
  readonly maxBoundedWindowMs?: number
  readonly slackMs?: number
}

export interface QuestionStop {
  readonly callId: string | null
  readonly questionIds: readonly string[]
  readonly askedAt: number
  readonly waitingMs: number
  readonly window: 'bounded' | 'unbounded' | 'unknown'
  readonly windowMs: number | null
  readonly remainingMs: number | null
  readonly action: 'wait' | 'stop'
  readonly reason: string
}

type ParseResult =
  | { readonly ok: true; readonly value: Record<string, unknown> }
  | { readonly ok: false }

/**
 * 解析调用参数。
 * 坏形状**不**折成空对象：窗口无从判定时必须 fail-loud（见下 `unknown` 分支）。
 */
function parseArguments(raw: unknown): ParseResult {
  if (typeof raw !== 'string') return { ok: false }
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? { ok: true, value: parsed as Record<string, unknown> }
      : { ok: false }
  } catch {
    return { ok: false }
  }
}

/** name 明确命中。 */
const isNamedAskCall = (event: QuestionStopEvent | undefined): boolean =>
  event?.type === 'tool/call' && event.data?.name === 'ask_user_question'

/**
 * 形状漂移的兜底识别：name 丢了/改名了，但参数里就是 `questions`（工具改名、字段搬家都要被抓到）。
 */
function looksLikeAskCall(event: QuestionStopEvent | undefined): boolean {
  if (event?.type !== 'tool/call') return false
  if (isNamedAskCall(event)) return true
  const parsed = parseArguments(event.data?.arguments)
  return parsed.ok && Array.isArray(parsed.value.questions)
}

/** 该结果的配对 id（实测走 message.toolCallId；老形状兜底 data.callId）。 */
const resultCallId = (event: QuestionStopEvent | undefined): unknown =>
  event?.data?.message?.toolCallId ?? event?.data?.callId

/**
 * 判定会话是否停在问询上、以及这个停点能不能自己解。
 */
export function questionStopOf(
  events: unknown,
  options: QuestionStopOptions = {},
): QuestionStop | null {
  const now = options.now ?? Date.now()
  const defaultWindowMs = options.defaultWindowMs ?? DEFAULT_QUESTION_WINDOW_MS
  const maxBoundedWindowMs = options.maxBoundedWindowMs ?? DEFAULT_MAX_BOUNDED_WINDOW_MS
  const slackMs = options.slackMs ?? DEFAULT_SLACK_MS
  const list: readonly QuestionStopEvent[] = Array.isArray(events) ? events as readonly QuestionStopEvent[] : []
  const answered = new Set<unknown>(list.filter(event => event.type === 'tool/result').map(resultCallId).filter(id => id !== undefined))
  const pending = list
    .filter(looksLikeAskCall)
    .filter(event => !answered.has(event.data?.callId))
    .sort((left, right) => (typeof left.time === 'number' ? left.time : 0) - (typeof right.time === 'number' ? right.time : 0))
  const oldest = pending[0]
  if (oldest === undefined) return null

  const callId = typeof oldest.data?.callId === 'string' ? oldest.data.callId : null
  const askedAt0 = typeof oldest.time === 'number' ? oldest.time : now
  // 形状漂移三连（fail-loud：认不出就停下并点名，绝不静默判"无停点"——那等于让驱动继续干等）：
  if (callId === null) {
    return {
      callId: null,
      questionIds: [],
      askedAt: askedAt0,
      waitingMs: Math.max(0, now - askedAt0),
      window: 'unknown',
      windowMs: null,
      remainingMs: null,
      action: 'stop',
      reason: '问询调用缺 callId（事件形状与判定不符）⇒ 无法配对/无法作答，需人查现场',
    }
  }
  const parsedArgs = parseArguments(oldest.data?.arguments)
  if (!parsedArgs.ok) {
    return {
      callId,
      questionIds: [],
      askedAt: askedAt0,
      waitingMs: Math.max(0, now - askedAt0),
      window: 'unknown',
      windowMs: null,
      remainingMs: null,
      action: 'stop',
      reason: '问询调用的 arguments 不是 JSON 对象（窗口与题目都无从判定）⇒ 需人查现场或更新判定',
    }
  }
  if (!isNamedAskCall(oldest)) {
    return {
      callId,
      questionIds: [],
      askedAt: askedAt0,
      waitingMs: Math.max(0, now - askedAt0),
      window: 'unknown',
      windowMs: null,
      remainingMs: null,
      action: 'stop',
      reason: '只靠参数形状认出问询（工具名不在 tool/call.name 上）——形状漂移，需人查现场',
    }
  }
  const askedAt = askedAt0
  const waitingMs = Math.max(0, now - askedAt)
  const args = parsedArgs.value
  const questionIds = Array.isArray(args.questions)
    ? args.questions
      .map(question => (question !== null && typeof question === 'object' ? (question as { id?: unknown }).id : undefined))
      .filter((id): id is string => typeof id === 'string')
    : []
  const base = { callId, questionIds, askedAt, waitingMs }

  const asked = args.timeout
  if (asked === -1) {
    return {
      ...base,
      window: 'unbounded',
      windowMs: null,
      remainingMs: null,
      action: 'stop',
      reason: '模型明示 timeout: -1（必须先得到答案）⇒ 前台窗口无界；RPC 答不了 \'open\' 态，需人在 UI 作答',
    }
  }
  const windowMs = typeof asked === 'number' && asked > 0 ? asked * 1000 : defaultWindowMs
  if (windowMs > maxBoundedWindowMs) {
    return {
      ...base,
      window: 'unbounded',
      windowMs,
      remainingMs: null,
      action: 'stop',
      reason: `模型要的窗口 ${String(Math.round(windowMs / 1000))}s 超过阈值 ${String(Math.round(maxBoundedWindowMs / 1000))}s，`
        + '视同无界；需人参与或改小窗口',
    }
  }
  const remainingMs = Math.max(0, windowMs - waitingMs)
  if (remainingMs === 0 && waitingMs > windowMs + slackMs) {
    return {
      ...base,
      window: 'bounded',
      windowMs,
      remainingMs,
      action: 'stop',
      reason: `窗口 ${String(Math.round(windowMs / 1000))}s 已过且逾期 ${String(Math.round((waitingMs - windowMs) / 1000))}s `
        + '仍无 tool/result——工具没按窗口收口，需人查现场',
    }
  }
  return {
    ...base,
    window: 'bounded',
    windowMs,
    remainingMs,
    action: 'wait',
    reason: `窗口 ${String(Math.round(windowMs / 1000))}s 未到点，还剩 ${String(Math.round(remainingMs / 1000))}s`
      + '（到点后工具返回 pending，人仍可后答）',
  }
}
