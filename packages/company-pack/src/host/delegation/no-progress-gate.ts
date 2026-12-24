/**
 * Per-agent progress-based stall detector (`no-progress-gate`) built on DSH native
 * `tools/post-execute` + `agent/pre-step` waterfalls.
 *
 * Design invariants:
 * - Track progress, NEVER wall-step count (zero fixed `MAX_STEPS` cap).
 * - Exempt read-only / polling / introspection tools (`read`, `glob`, `grep`, `session_*`,
 *   `wait_agent`, `list_agents`, `workflow_runs`, etc.) so multi-step verification or polling
 *   never falsely triggers a warning.
 * - Emit notices with `source.kind = 'company-no-progress'` (`form: 'notice'`), NEVER `'user'`,
 *   so native `repeat-tool-reminder` chains and user-turn projections are never reset.
 * - Registered without `{ prepend: true }` so outer `registerToolOutputSanitizer` scrubs notices.
 */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { PostToolDecision, ToolExecution, ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { companyLogger, recordCompanySessionTrace } from '../logging/host-observability.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'

const COMPANY_ROLE_PRESETS = new Set(['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales'])
const THRESHOLD_FIRST = 3
const THRESHOLD_SECOND = 5
const SUMMARY_MAX_CHARS = 120

const SYNTHETIC_NON_INBOX_SOURCES = new Set([
  'runtime-context',
  'company-no-progress',
  'repeat-tool-reminder',
  'model-selection',
  'tool-registry',
])

const EXEMPT_READ_POLL_TOOLS = new Set([
  'read',
  'read_image',
  'glob',
  'grep',
  'web_search',
  'web_fetch',
  'workflow_runs',
  'list_agents',
  'wait_agent',
  'workspace_doors',
  'todo_write',
  'skill',
  'team_task_list',
  'team_task_get',
  'job_list',
  'job_output',
  'schedule_list',
  'schedule_view',
  'get_goal',
  'cordis_inspect',
])

function isCompanyPolicyPreset(preset: string | undefined): preset is string {
  return typeof preset === 'string' && (COMPANY_ROLE_PRESETS.has(preset) || isSupportPreset(preset))
}

/** Whether `toolName` is a read-only / polling / introspection tool exempt from stall streaks. */
export function isExemptReadOrPollTool(toolName: string): boolean {
  return EXEMPT_READ_POLL_TOOLS.has(toolName) || toolName.startsWith('session_')
}

/** BUG-1156：canonicalJson 的最大递归深度；超过给稳定哨兵（不抛栈溢出）。 */
export const MAX_CANONICAL_JSON_DEPTH = 512

/** 稳定字典序比较（code-unit 顺序；不再用 localeCompare，避免 locale 影响置换不变性）。 */
function compareCanonicalKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Canonical signature serializer handling BigInt, non-finite numbers, built-ins, and circular refs (BUG-1017). */
export function canonicalJson(value: unknown, seen: WeakSet<object> = new WeakSet(), depth = 0): string {
  if (depth > MAX_CANONICAL_JSON_DEPTH) return '{"$depth":1}'
  if (value === undefined) return '{"$undef":1}'
  if (typeof value === 'bigint') return `{"$bigint":${JSON.stringify(value.toString())}}`
  if (typeof value === 'symbol') return `{"$sym":${JSON.stringify(value.toString())}}`
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return '{"$num":"NaN"}'
    if (!Number.isFinite(value)) return `{"$num":${JSON.stringify(String(value))}}`
    return Object.is(value, -0) ? '{"$num":"-0"}' : JSON.stringify(value)
  }
  if (value === null || typeof value !== 'object') {
    const encoded = JSON.stringify(value)
    return typeof encoded === 'string' ? encoded : 'null'
  }
  if (seen.has(value)) return '{"$circular":1}'
  seen.add(value)
  try {
    if (value instanceof Date) {
      const iso = Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString()
      return `{"$date":${JSON.stringify(iso)}}`
    }
    if (value instanceof RegExp) {
      return `{"$re":${JSON.stringify(value.source)},"flags":${JSON.stringify(value.flags)}}`
    }
    if (value instanceof Error) {
      return `{"$err":${JSON.stringify(value.name)},"message":${JSON.stringify(value.message)}}`
    }
    if (value instanceof Map) {
      const pairs = [...value.entries()]
        .map(([k, v]) => [canonicalJson(k, seen, depth + 1), canonicalJson(v, seen, depth + 1)] as const)
        .sort(([a], [b]) => compareCanonicalKeys(a, b))
      return `{"$map":[${pairs.map(([k, v]) => `[${k},${v}]`).join(',')}]}`
    }
    if (value instanceof Set) {
      const items = [...value.values()].map(v => canonicalJson(v, seen, depth + 1)).sort(compareCanonicalKeys)
      return `{"$set":[${items.join(',')}]}`
    }
    if (Array.isArray(value)) return `[${value.map(item => canonicalJson(item, seen, depth + 1)).join(',')}]`
    let entries: Array<[string, unknown]>
    try {
      entries = Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .sort(([a], [b]) => compareCanonicalKeys(a, b))
    } catch {
      return '{"$unreadable":1}'
    }
    // BUG-1156：字面键以 `$` 开头时转义（前加 `$`），避免 `{"$map":…}` 之类字面对象与内建哨兵碰撞。
    return `{${entries.map(([k, v]) => `${JSON.stringify(k.startsWith('$') ? `$${k}` : k)}:${canonicalJson(v, seen, depth + 1)}`).join(',')}}`
  } finally {
    seen.delete(value)
  }
}

function contentSignature(blocks: readonly { readonly type?: unknown; readonly text?: unknown }[]): string {
  // BUG-1156：非文本块改用安全序列化（canonicalJson 处理 BigInt/环引用/深嵌套），不再裸 JSON.stringify 抛错。
  return blocks
    .map(block => (block.type === 'text' && typeof block.text === 'string' ? block.text : canonicalJson(block)))
    .join('\n')
}

function boundSummary(summary: string): string {
  return summary.length <= SUMMARY_MAX_CHARS ? summary : `${summary.slice(0, SUMMARY_MAX_CHARS - 1)}…`
}

interface FrozenNoticePayload {
  readonly id: string
  readonly role: 'user'
  readonly content: readonly Readonly<{ readonly type: 'text'; readonly text: string }>[]
  readonly source: Readonly<{
    readonly kind: 'company-no-progress'
    readonly form: 'notice'
    readonly summary: string
  }>
}

type NoticeList = NonNullable<ToolExecutionResult['additionalContexts']>
type NoticeItem = NoticeList[number]

function createNotice(text: string, summary: string): NoticeItem {
  const raw: FrozenNoticePayload = Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
    source: Object.freeze({
      kind: 'company-no-progress',
      form: 'notice',
      summary: boundSummary(summary),
    }),
  })
  const holder = { value: raw }
  const fieldKey: string = 'value'
  // `MessageId` & ambient `MessageSourceMap` come from internal `@deepseek-ai/dsh-llm`;
  // bridge cleanly without adding a new peerDep or `as never`/`as unknown as` escapes.
  return Reflect.get(holder, fieldKey) as NoticeItem
}

function attachNotice(downstream: PostToolDecision, notice: NoticeItem): PostToolDecision {
  const existing = downstream.additionalContexts ?? []
  if (downstream.kind === 'block') {
    return {
      kind: 'block',
      feedback: downstream.feedback,
      ...(downstream.info === undefined ? {} : { info: downstream.info }),
      additionalContexts: [...existing, notice],
    }
  }
  return {
    ...downstream,
    additionalContexts: [...existing, notice],
  }
}

interface AgentLike {
  readonly ctx: Context
  readonly session?: { readonly id?: unknown }
}

type ScopedOn = (
  event: string,
  listener: (...args: unknown[]) => unknown,
) => () => void

/**
 * Install per-agent progress stall detection on company policy presets (`ceo`/`cfo`/`cmo`/`coo`/`vp-*`
 * and support presets). Disposes cleanly with both the agent scope and the plugin fiber.
 */
export function registerNoProgressGate(ctx: Context): void {
  const gateLog = companyLogger(ctx, 'no-progress')

  injectEachAgent<AgentLike>(ctx, ['tools'], (scope, agent) => {
    const preset = composedPresetOf(scope) ?? composedPresetOf(agent.ctx)
    if (!isCompanyPolicyPreset(preset)) return
    // BUG-756：值班的失败流由值班外壳的超时/限额处理；这里不为 duty 注册硬停，
    // 否则连续模型侧拒绝会先把值班回合判死。
    if (isDutySessionId(agent.session?.id)) return
    const onScoped = Reflect.get(scope, 'on') as ScopedOn | undefined
    if (typeof onScoped !== 'function') return

    let failureStreak = 0
    let noopStreak = 0
    let lastNoopKey = ''
    let hardStopPending: {
      readonly kind: 'consecutive-failures' | 'identical-noop-mutation'
      readonly tool: string
      readonly streak: number
    } | null = null

    const reset = (): void => {
      failureStreak = 0
      noopStreak = 0
      lastNoopKey = ''
      hardStopPending = null
    }

    const postExec = async (
      exec: ToolExecution,
      result: Readonly<ToolExecutionResult>,
      next: () => Promise<PostToolDecision>,
    ): Promise<PostToolDecision> => {
      const downstream = await next()
      if (isExemptReadOrPollTool(exec.name)) return downstream

      const effectiveIsError = downstream.kind === 'block' || result.isError
      if (effectiveIsError) {
        failureStreak += 1
        noopStreak = 0
        lastNoopKey = ''
        if (failureStreak === THRESHOLD_FIRST || failureStreak === THRESHOLD_SECOND) {
          if (failureStreak === THRESHOLD_SECOND) {
            hardStopPending = {
              kind: 'consecutive-failures',
              tool: exec.name,
              streak: failureStreak,
            }
          }
          recordCompanySessionTrace(agent.session, 'plugin:company/no-progress', {
            preset,
            kind: 'consecutive-failures',
            tool: exec.name,
            streak: failureStreak,
            action: 'notice',
          }, gateLog)
          gateLog.warn(
            `company-pack: no-progress consecutive failures preset=${preset} tool=${exec.name} streak=${String(failureStreak)}`,
          )
          const notice = createNotice(
            `No progress notice: ${String(failureStreak)} consecutive failing non-read tool calls (latest: "${exec.name}"). `
              + 'Stop retrying the failing operation with the same assumptions; inspect the error, verify prerequisites or workspace bounds, and change strategy.',
            `${exec.name}: ${String(failureStreak)} consecutive failures`,
          )
          return attachNotice(downstream, notice)
        }
        return downstream
      }

      const replacedValue = 'value' in downstream ? downstream.value : undefined
      const replacedContent = 'content' in downstream ? downstream.content : undefined
      let payloadSig: string
      let key: string
      try {
        payloadSig = replacedValue !== undefined
          ? canonicalJson(replacedValue)
          : contentSignature(replacedContent ?? result.content)
        key = JSON.stringify([exec.name, canonicalJson(exec.arguments), payloadSig])
      } catch {
        // BUG-1156：签名计算失败（如不可枚举 Proxy 抛错）降级为「不计入停滞」，绝不把已成功执行的工具结果判成 isError。
        return downstream
      }
      failureStreak = 0
      if (key === lastNoopKey) {
        noopStreak += 1
        if (noopStreak === THRESHOLD_FIRST || noopStreak === THRESHOLD_SECOND) {
          if (noopStreak === THRESHOLD_SECOND) {
            hardStopPending = {
              kind: 'identical-noop-mutation',
              tool: exec.name,
              streak: noopStreak,
            }
          }
          recordCompanySessionTrace(agent.session, 'plugin:company/no-progress', {
            preset,
            kind: 'identical-noop-mutation',
            tool: exec.name,
            streak: noopStreak,
            action: 'notice',
          }, gateLog)
          gateLog.warn(
            `company-pack: no-progress identical no-op mutation preset=${preset} tool=${exec.name} streak=${String(noopStreak)}`,
          )
          const notice = createNotice(
            `No progress notice: "${exec.name}" produced identical inputs and outputs ${String(noopStreak)} times in a row. `
              + 'Do not repeat the same non-advancing action; inspect the current state or choose a different step.',
            `${exec.name}: ${String(noopStreak)} identical no-op calls`,
          )
          return attachNotice(downstream, notice)
        }
        return downstream
      }

      lastNoopKey = key
      noopStreak = 1
      hardStopPending = null
      return downstream
    }

    const preStep = (
      payload: {
        readonly messages?: readonly { readonly source?: { readonly kind?: unknown } }[]
      },
      next: () => Promise<unknown>,
    ): Promise<unknown> => {
      const hasClaimedInboxDelivery = (payload.messages ?? []).some((msg) => {
        const kind = msg.source?.kind
        return typeof kind !== 'string' || !SYNTHETIC_NON_INBOX_SOURCES.has(kind)
      })
      if (hasClaimedInboxDelivery) {
        reset()
        return next()
      }
      if (hardStopPending !== null) {
        const pending = hardStopPending
        reset()
        recordCompanySessionTrace(agent.session, 'plugin:company/no-progress', {
          preset,
          ...pending,
          action: 'reject-step',
        }, gateLog)
        gateLog.warn(
          `company-pack: no-progress stopping autonomous step preset=${preset} kind=${pending.kind} tool=${pending.tool} streak=${String(pending.streak)}`,
        )
        return Promise.resolve({ kind: 'reject' })
      }
      return next()
    }

    const onHost = Reflect.get(ctx, 'on') as ScopedOn | undefined
    const onSessionEvent = (session: unknown, event: { readonly type?: unknown }): void => {
      if (agent.session !== undefined && session === agent.session && event.type === 'turn/end') {
        reset()
      }
    }

    scope.effect(() => {
      const offPost = onScoped.call(scope, 'tools/post-execute', postExec as (...args: unknown[]) => unknown)
      const offPreStep = onScoped.call(scope, 'agent/pre-step', preStep as (...args: unknown[]) => unknown)
      const offSessionEvent = typeof onHost === 'function'
        ? onHost.call(ctx, 'session/event', onSessionEvent as (...args: unknown[]) => unknown)
        : undefined
      return () => {
        offSessionEvent?.()
        offPreStep()
        offPost()
      }
    })
  })
}
