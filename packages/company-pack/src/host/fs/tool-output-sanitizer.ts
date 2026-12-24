/**
 * Global `tools/post-execute` output sanitizer + synchronous `finalizeContent` helper.
 *
 * Strips host filesystem prefixes (while preserving workspace-relative `.dsh-company/` and
 * `company/methods/` anchors, HTTP(S) URLs, and slash commands) from model-facing tool outputs,
 * `error.message` / `error.info.reason`, deferred `additionalContexts` on error results, and
 * `tools/post-execute` `additionalContexts`.
 *
 * Waterfall ordering: `{ prepend: true }` places this listener outermost, and `await next()` runs
 * first so inner guards (`repeat-tool-reminder`) attach their reminders before inspection.
 * Zero-op fast path returns `downstream` verbatim when nothing changes.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {
  PostToolDecision,
  ToolErrorInfo,
  ToolExecution,
  ToolExecutionResult,
} from '@deepseek-ai/dsh-tools'
import { redactCredentialsInText, sanitizeHostPath } from '../../lib/shared/path-sanitize.ts'

/** 模型可见面：先脱路径再脱凭据（BUG-1158 补齐凭据脱敏缺口）。 */
const sanitizeOutputText = (text: string): string => redactCredentialsInText(sanitizeHostPath(text))

type ContentBlock = ToolExecutionResult['content'][number]
type UserMessage = NonNullable<ToolExecutionResult['additionalContexts']>[number]
type ValueAcceptDecision = Extract<PostToolDecision, { readonly kind: 'accept'; readonly value: unknown }>
type JsonValue = ValueAcceptDecision['value']

interface BlocksSanitizeResult {
  readonly changed: boolean
  readonly blocks: readonly ContentBlock[]
}

function sanitizeContentBlocks(blocks: readonly ContentBlock[]): BlocksSanitizeResult {
  const nextBlocks: ContentBlock[] = []
  let changed = false
  for (const block of blocks) {
    if (block.type !== 'text') {
      nextBlocks.push(block)
      continue
    }
    const nextText = sanitizeOutputText(block.text)
    if (nextText === block.text) {
      nextBlocks.push(block)
      continue
    }
    changed = true
    nextBlocks.push({ ...block, text: nextText })
  }
  return { changed, blocks: changed ? nextBlocks : blocks }
}

interface MessagesSanitizeResult {
  readonly changed: boolean
  readonly messages: readonly UserMessage[] | undefined
}

function sanitizeUserMessages(messages: readonly UserMessage[] | undefined): MessagesSanitizeResult {
  if (messages === undefined) return { changed: false, messages: undefined }
  if (messages.length === 0) return { changed: false, messages: undefined }
  const nextMessages: UserMessage[] = []
  let changed = false
  for (const msg of messages) {
    const contentRes = sanitizeContentBlocks(msg.content)
    if (!contentRes.changed) {
      nextMessages.push(msg)
      continue
    }
    changed = true
    nextMessages.push({ ...msg, content: [...contentRes.blocks] })
  }
  return { changed, messages: changed ? nextMessages : messages }
}

interface InfoSanitizeResult {
  readonly changed: boolean
  readonly info: ToolErrorInfo | undefined
}

function sanitizeErrorInfo(info: ToolErrorInfo | undefined): InfoSanitizeResult {
  if (info === undefined) return { changed: false, info: undefined }
  const nextName = sanitizeOutputText(info.name)
  const nextReason = info.reason === undefined ? undefined : sanitizeOutputText(info.reason)
  const changed = nextName !== info.name || nextReason !== info.reason
  if (!changed) return { changed: false, info }
  return {
    changed: true,
    info: {
      name: nextName,
      code: info.code,
      ...(nextReason === undefined ? {} : { reason: nextReason }),
    },
  }
}

interface JsonSanitizeResult {
  readonly changed: boolean
  readonly value: JsonValue
}

const MAX_JSON_SANITIZE_DEPTH = 32

function sanitizeJsonValue(value: JsonValue, depth = 0, seen: WeakSet<object> = new WeakSet()): JsonSanitizeResult {
  if (typeof value === 'string') {
    const next = sanitizeOutputText(value)
    return next === value ? { changed: false, value } : { changed: true, value: next }
  }
  if (value === null || typeof value !== 'object') {
    return { changed: false, value }
  }
  // BUG-1098：深度封顶 + WeakSet 环检测，防栈溢出与原对象未脱敏回边泄露；键名脱敏并用 defineProperty 保留 '__proto__'。
  if (seen.has(value)) {
    return { changed: true, value: '[circular]' }
  }
  if (depth >= MAX_JSON_SANITIZE_DEPTH) {
    return { changed: true, value: '[truncated]' }
  }
  seen.add(value)
  try {
    if (Array.isArray(value)) {
      const nextArr: JsonValue[] = []
      let changed = false
      for (const item of value) {
        const res = sanitizeJsonValue(item, depth + 1, seen)
        if (res.changed) changed = true
        nextArr.push(res.value)
      }
      return changed ? { changed: true, value: nextArr } : { changed: false, value }
    }
    let changed = false
    const out: Record<string, JsonValue> = {}
    for (const [key, entry] of Object.entries(value)) {
      const nextKey = sanitizeOutputText(key)
      if (nextKey !== key) changed = true
      const res = sanitizeJsonValue(entry, depth + 1, seen)
      if (res.changed) changed = true
      Object.defineProperty(out, nextKey, { value: res.value, enumerable: true, writable: true, configurable: true })
    }
    return changed ? { changed: true, value: out } : { changed: false, value }
  } finally {
    seen.delete(value)
  }
}

function mergeSanitizedContexts(
  base: readonly UserMessage[] | undefined,
  downstream: readonly UserMessage[] | undefined,
): UserMessage[] | undefined {
  const b = sanitizeUserMessages(base)
  const d = sanitizeUserMessages(downstream)
  const combined = [...(b.messages ?? []), ...(d.messages ?? [])]
  return combined.length > 0 ? combined : undefined
}

/**
 * Synchronous JSON-rendered output projection shared by host tools using `render: (_args, v) => ...`.
 */
export function renderJsonToolResult(_args: unknown, value: JsonValue): ContentBlock[] {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

/**
 * Synchronous `ToolDefinition.finalizeContent` helper for custom company tools.
 * Runs even on pipeline failures that bypass `tools/post-execute`; returns `undefined` when unchanged.
 */
export function sanitizeToolContentFinalizer(
  _exec: Readonly<ToolExecution>,
  result: Readonly<ToolExecutionResult>,
): ContentBlock[] | undefined {
  const res = sanitizeContentBlocks(result.content)
  return res.changed ? [...res.blocks] : undefined
}

/**
 * Register global `tools/post-execute` output sanitization on `ctx`.
 * Runs downstream handlers (`await next()`) first, preserves structured `error.info` and
 * `additionalContexts`, and leaves clean results untouched via a zero-op fast path.
 */
export function registerToolOutputSanitizer(ctx: Context): void {
  ctx.on('tools/post-execute', async (_exec, result, next): Promise<PostToolDecision> => {
    const downstream = await next()

    if (downstream.kind === 'block') {
      const fb = sanitizeContentBlocks(downstream.feedback)
      const inf = sanitizeErrorInfo(downstream.info)
      const ctxs = sanitizeUserMessages(downstream.additionalContexts)
      if (!fb.changed && !inf.changed && !ctxs.changed) return downstream
      return {
        kind: 'block',
        feedback: [...fb.blocks],
        ...(inf.info === undefined ? {} : { info: inf.info }),
        ...(ctxs.messages === undefined ? {} : { additionalContexts: [...ctxs.messages] }),
      }
    }

    if (result.isError) {
      const baseContent = downstream.content ?? result.content
      const sc = sanitizeContentBlocks(baseContent)
      const errMsgSanitized = sanitizeOutputText(result.error.message)
      const errMsgChanged = errMsgSanitized !== result.error.message
      const inf = sanitizeErrorInfo(result.error.info)
      const baseCtx = sanitizeUserMessages(result.additionalContexts)
      const downCtx = sanitizeUserMessages(downstream.additionalContexts)

      if (!sc.changed && !errMsgChanged && !inf.changed && !baseCtx.changed && !downCtx.changed) {
        return downstream
      }

      const hasTextFeedback = sc.blocks.some(block => block.type === 'text' && block.text.trim() !== '')
      const feedback: ContentBlock[] = hasTextFeedback
        ? [...sc.blocks]
        : [{ type: 'text', text: errMsgSanitized }]
      const mergedContexts = mergeSanitizedContexts(result.additionalContexts, downstream.additionalContexts)
      return {
        kind: 'block',
        feedback,
        ...(inf.info === undefined ? {} : { info: inf.info }),
        ...(mergedContexts === undefined ? {} : { additionalContexts: mergedContexts }),
      }
    }

    if (Object.hasOwn(downstream, 'value') && downstream.value !== undefined) {
      const sv = sanitizeJsonValue(downstream.value)
      const downCtx = sanitizeUserMessages(downstream.additionalContexts)
      if (!sv.changed && !downCtx.changed) return downstream
      return {
        kind: 'accept',
        value: sv.value,
        ...(downCtx.messages === undefined ? {} : { additionalContexts: [...downCtx.messages] }),
      }
    }

    const baseContent = downstream.content ?? result.content
    const sc = sanitizeContentBlocks(baseContent)
    const downCtx = sanitizeUserMessages(downstream.additionalContexts)
    if (!sc.changed && !downCtx.changed) return downstream
    return {
      kind: 'accept',
      content: [...sc.blocks],
      ...(downCtx.messages === undefined ? {} : { additionalContexts: [...downCtx.messages] }),
    }
  }, { prepend: true })
}
