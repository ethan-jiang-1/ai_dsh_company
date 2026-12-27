/**
 * `subagent_retry` host 原语（P4）：同步等到子代终态，按 `subagentRetryDecision` 最多再派一次。
 *
 * 为什么是 host 工具而不是只写 policy：subagent 失败时父代理不一定能可靠地再派；这是
 * **有界、非静默**的确定性补丁。代价（显式登记）：
 * - 阻塞式：父 turn 会等到子代终态；只适合短任务。长/批量活仍用 workflow（可靠、可聚合）。
 * - 注册面与深度**只**来自 `SUBAGENT_RETRY_SURFACE`（= 各 preset 通用 `subagent` 行的
 *   `maxDepth`；模型 `retrySurface()` 同源）。本工具不另立一份深度预算——BUG-045 的教训：
 *   “普通 spawn 能到多深”与“retry 能到多深”必须是同一个数。CEO/leaf/worker 不挂。
 * - 调用者已在预算底部时不静默起 child：返回 `stopReason: depth-exceeded` + 诊断（attempts 0）。
 * - 取消（BUG-053）：`exec.signal` abort 时 interrupt child 并返回 `stopReason: 'aborted'`，
 *   不悬挂到 300s timeout；child 的 durable 终态由引擎写 `aborted(parent)`。
 * - `delivery: 'caller'`：结果只回本次工具调用，不再发完成通知（避免双重投递）。
 * - 不是新引擎：只调官方 `ctx.subagents.startActivation`；不新增调度语义。
 *
 * 退役条件：上游给 `tool-subagent` 原生 bounded retry 配置后，本工具删除。
 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { composedPresetOf } from '../prompt/handbook.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'
import { abortable } from '../../lib/shared/abortable.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import { SUBAGENT_RETRY, subagentRetryDecision, type SubagentRetrySurface } from '../../lib/delegation/retry-policy.ts'
import { companyLogger, recordCompanySessionTrace } from '../logging/host-observability.ts'
import { sanitizeHostPath } from '../../lib/shared/path-sanitize.ts'
import { cordisInjectFn } from '../shared/cordis-introspect.ts'
import { sanitizeToolContentFinalizer } from '../fs/tool-output-sanitizer.ts'

interface TextBlock {
  readonly type: string
  readonly text?: string
}

interface SubagentResultLike {
  readonly output?: readonly TextBlock[]
  readonly stopReason: string
  readonly diagnostic?: string
}

interface ActivationLike {
  readonly childId: string
  readonly result: Promise<SubagentResultLike>
}

interface SubagentsLike {
  startActivation(spec: {
    readonly provider: string
    readonly label: string
    readonly delivery: 'caller'
    readonly signal: AbortSignal
    readonly prompt: readonly { readonly type: 'text'; readonly text: string }[]
    readonly parent: unknown
    readonly agentPreset: string
    readonly maxDepth: number
  }): Promise<ActivationLike>
  /** 中断一个本 session 的 live child（官方 `ctx.subagents.interrupt`；ancestor 授权）。 */
  interrupt?(targetSessionId: string, authority: { readonly kind: 'ancestor'; readonly agent: unknown }): void
}

interface ToolsLike {
  register(tool: unknown): () => void
}

interface AgentLike {
  readonly ctx: Context
  /** durable header：重启/续跑后仍带着委派深度。 */
  readonly session?: { readonly header?: { readonly delegationDepth?: number } }
  /** 运行时深度（引擎口径 = 与 header 取大）。 */
  readonly options?: { readonly subagentDepth?: number }
}

export interface SubagentRetryOptions {
  /** 注册面与逐 preset 深度预算；唯一来源，不设默认（缺表就不注册）。 */
  readonly surface: SubagentRetrySurface
  /** 默认 spawn。 */
  readonly provider?: string
  /** 最多尝试次数；默认 2（第一次 + 一次重试）。 */
  readonly maxAttempts?: number
  /** 公司语言选择器（BUG-715）：诊断文本随语言；缺省中文。 */
  readonly language?: { readonly text: (zh: string, en: string) => string }
}

/** 读一个深度值：与 vendor `delegationDepthOf` 同口径；非法值抛 TypeError（不静默当 0）。 */
const readDepth = (value: number | undefined, field: string): number => {
  if (value === undefined) return 0
  if (!Number.isSafeInteger(value) || value < 0 || Object.is(value, -0)) {
    throw new TypeError(`${field} must be a non-negative safe integer`)
  }
  return value
}

/** 调用者的委派深度：header 与运行时取大（与 vendor `delegationDepthOf` 同口径）。 */
const depthOf = (agent: AgentLike): number => Math.max(
  readDepth(agent.session?.header?.delegationDepth, 'session.header.delegationDepth'),
  readDepth(agent.options?.subagentDepth, 'agent.options.subagentDepth'),
)

const DEFAULT_PROVIDER = 'spawn'

const textOf = (output: readonly TextBlock[] | undefined): string =>
  (output ?? []).filter(block => block.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n')

const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

interface SessionEndEventLike {
  readonly type?: string
  readonly data?: {
    readonly reason?: {
      readonly kind?: string
      readonly error?: { readonly code?: string }
    }
  }
}

interface SessionPersistenceReader {
  open?(id: string, mode: 'read'): Promise<{
    readonly events?: readonly SessionEndEventLike[]
    read?(offset: number): Promise<{
      readonly events?: readonly SessionEndEventLike[]
    }>
    close?(): Promise<void> | void
  }>
}

/**
 * 判别 `0.2.2-rc.3` 流式拒答 `CONTENT_REFUSED`：
 * `agent-loop` 将 `LlmError('CONTENT_REFUSED')` 记为 `turn/end(kind: 'error', error.code: 'CONTENT_REFUSED')`，
 * `subagent` `epochStopReason` 归成 `stopReason: 'error'`；此处优先按 child 持久化日志核验，
 * 归类为不可重试 `refusal`，防止对安全拒答白白重试一次。
 */
async function resolveEffectiveStopReason(
  ctx: Context,
  childId: string,
  result: SubagentResultLike,
): Promise<string> {
  if (result.stopReason !== 'error') return result.stopReason
  if (typeof result.diagnostic === 'string' && result.diagnostic.includes('CONTENT_REFUSED')) {
    return 'refusal'
  }
  const persistence = typeof ctx.get === 'function'
    ? (ctx.get('sessionPersistence') as SessionPersistenceReader | undefined)
    : undefined
  if (typeof persistence?.open !== 'function') return result.stopReason
  try {
    interface HandleReadResult { readonly events?: readonly SessionEndEventLike[] }
    interface HandleLike {
      read?: (seq: number) => Promise<HandleReadResult | undefined>
      events?: readonly SessionEndEventLike[]
      close?: () => Promise<void> | void
    }
    const handle = (await persistence.open(childId, 'read')) as HandleLike | undefined
    try {
      const events = typeof handle?.read === 'function'
        ? ((await handle.read(0))?.events ?? [])
        : (handle?.events ?? [])
      for (let i = events.length - 1; i >= 0; i -= 1) {
        const event = events[i]
        if (event?.type !== 'turn/end') continue
        const reason = event.data?.reason
        if (reason?.kind === 'error' && reason.error?.code === 'CONTENT_REFUSED') return 'refusal'
        break
      }
    } finally {
      await handle?.close?.()
    }
  } catch (error: unknown) {
    // intentional-fallback: persistence unavailable; keep reported stopReason
    warnUnlessAbort('company-pack:subagent_retry stopReason', error)
  }
  return result.stopReason
}

/**
 * 给 surface 里列出的 preset 注册 `subagent_retry`；agent 作用域，dispose 时随 fiber 摘除。
 * @param ctx - Host 上下文。
 * @param options - `surface`（注册面 + 深度）/ 提供者 / 尝试上限。
 */
export function registerSubagentRetry(ctx: Context, options: SubagentRetryOptions): void {
  // 静态/单元测试的 mock context 可以没有 inject；此时不注册，不把 apply 打断。
  if (cordisInjectFn(ctx) === undefined) return
  const { surface } = options
  const text = (zh: string, en: string): string => options.language?.text(zh, en) ?? zh
  const provider = options.provider ?? DEFAULT_PROVIDER
  const maxAttempts = Math.min(SUBAGENT_RETRY.maxAttempts, Math.max(1, options.maxAttempts ?? SUBAGENT_RETRY.maxAttempts))

  const mountOnOwner = (ownerCtx: Context, subagents: SubagentsLike): void => {
    const warnRetry = (msg: string): void => {
      companyLogger(ownerCtx, 'subagent-retry').warn(msg)
    }
    injectEachAgent<AgentLike>(
      ownerCtx,
      ['tools'],
      (scope, agent) => {
        const preset = composedPresetOf(agent.ctx)
        if (preset === undefined) return
        const maxDepth = surface.presets[preset]
        if (maxDepth === undefined) return
        const tools = Reflect.get(scope, 'tools') as ToolsLike | undefined
        if (tools === undefined) return
        scope.effect(() => {
          const tool = defineTool({
            name: 'subagent_retry',
            description: 'Retry-sensitive subagent: start a fresh worker, wait for its terminal result, and retry at most once '
            + 'when the failure is retryable (error/interrupted/lost) and the task is idempotent. '
            + 'Do NOT retry refusal/aborted/completed/max-tokens; do NOT use for non-idempotent writes. '
            + 'The child depth is capped by THIS preset\'s ordinary `subagent` row: when the caller is already at that '
            + 'budget it returns attempts: 0 / stopReason: depth-exceeded with a diagnostic instead of starting a child. '
            + 'Caller cancellation interrupts the child and returns stopReason: aborted instead of hanging. '
            + 'Returns attempts/childIds/stopReason/exhausted. Blocking — use only for short tasks; long or batch work uses workflow.',
            parameters: {
              prompt: {
                type: 'string',
                required: true,
                description: 'The complete, self-contained task for the worker. It does not share this conversation\'s context.',
              },
              description: {
                type: 'string',
                required: true,
                description: 'One short task label; also the child label.',
              },
              idempotent: {
                type: 'boolean',
                required: true,
                description: 'True only when repeating the task cannot duplicate side effects (reads, checks, drafts with no external writes).',
              },
            },
            timeoutMs: 300_000,
            output: {
              schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  attempts: { type: 'integer', required: true },
                  childIds: { type: 'array', items: { type: 'string' }, required: true },
                  stopReason: { type: 'string', required: true },
                  exhausted: { type: 'boolean', required: true },
                  output: { type: 'string', required: true },
                  diagnostic: { type: 'string' },
                },
              },
              render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
            },
            finalizeContent: sanitizeToolContentFinalizer,
            async execute(args, exec) {
              if (exec.agent === undefined) {
                return { attempts: 0, childIds: [], stopReason: 'unavailable', exhausted: false, output: '', diagnostic: text('需要发起会话（agent）上下文。', 'An originating agent session context is required.') }
              }
              const retryLog = companyLogger(ctx, 'delegation')
              const emitRetryTrace = (
                targetSession: unknown,
                payload: {
                  attempts: number
                  stopReason: string
                  exhausted: boolean
                  childIds: string[]
                  diagnostic?: string
                },
              ): void => {
                recordCompanySessionTrace(targetSession, 'plugin:company/delegation-retry', {
                  preset,
                  attempts: payload.attempts,
                  maxAttempts,
                  stopReason: payload.stopReason,
                  exhausted: payload.exhausted,
                  idempotent: args.idempotent,
                  childIds: payload.childIds,
                  ...(payload.diagnostic === undefined ? {} : { diagnostic: payload.diagnostic }),
                }, retryLog)
                if (payload.attempts > 1 || payload.exhausted || payload.stopReason !== 'completed') {
                  retryLog.warn(
                    `company-pack: subagent_retry preset=${preset} attempts=${String(payload.attempts)}/${String(maxAttempts)} stopReason=${payload.stopReason} exhausted=${String(payload.exhausted)}`,
                  )
                }
              }
              if (exec.signal.aborted) {
                emitRetryTrace((exec.agent as AgentLike).session ?? agent.session, {
                  attempts: 0,
                  stopReason: 'aborted',
                  exhausted: false,
                  childIds: [],
                  diagnostic: 'parent turn already cancelled before start',
                })
                return {
                  attempts: 0,
                  childIds: [],
                  stopReason: 'aborted',
                  exhausted: false,
                  output: '',
                  diagnostic: text('parent turn already cancelled；未启动 child。', 'parent turn already cancelled; no child was started.'),
                }
              }
              // 真实调用者优先（exec.agent）；测试/无 session 的桩回落到安装时的 agent。
              const live = exec.agent as AgentLike
              const caller = live.session === undefined ? agent : live
              const callerDepth = depthOf(caller)
              const childDepth = callerDepth + 1
              if (childDepth > maxDepth) {
                const denial = text(
                  `subagent_retry 拒绝：调用者 preset ${preset} 在 depth ${String(callerDepth)}，`
                    + `子代会是 depth ${String(childDepth)}，超过该 preset 通用 subagent 行的 maxDepth ${String(maxDepth)}。`
                    + '请用普通 subagent 在预算内派活，或改用 workflow；retry 不是深度后门。',
                  `subagent_retry denied: caller preset ${preset} is at depth ${String(callerDepth)}, `
                    + `so the child would run at depth ${String(childDepth)}, exceeding this preset's subagent maxDepth ${String(maxDepth)}. `
                    + 'Use the regular subagent tool within budget or switch to workflow; retry is not a depth bypass.',
                )
                emitRetryTrace(caller.session, {
                  attempts: 0,
                  stopReason: SUBAGENT_RETRY.depthDenial,
                  exhausted: true,
                  childIds: [],
                  diagnostic: denial,
                })
                return {
                  attempts: 0,
                  childIds: [],
                  stopReason: SUBAGENT_RETRY.depthDenial,
                  exhausted: true,
                  output: '',
                  diagnostic: denial,
                }
              }
              const childIds: string[] = []
              let attempt = 0
              let last: SubagentResultLike | undefined
              let diagnostic: string | undefined
              while (attempt < maxAttempts) {
              // BUG-501：每轮重试清空上一轮结果，避免第 2 次异常退出沿用第 1 次 stopReason/output；仅在 startActivation 建子会话成功后递增 attempts。
                last = undefined
                let activation: ActivationLike
                let startPromise: Promise<ActivationLike> | undefined
                try {
                  startPromise = subagents.startActivation({
                    provider,
                    label: args.description,
                    delivery: 'caller',
                    signal: exec.signal,
                    prompt: [{ type: 'text', text: args.prompt }],
                    parent: exec.agent,
                    agentPreset: surface.childPreset,
                    maxDepth,
                  })
                  activation = await abortable(startPromise, exec.signal, 'subagent start')
                } catch (error) {
                  const isAbortedStart = (exec.signal as { readonly aborted: boolean }).aborted
                  if (isAbortedStart) {
                    // BUG-1020：startActivation 晚到 resolve 时补偿 interrupt 并吞掉其 result reject，避免泄漏孤儿 child。
                    void startPromise?.then((late) => {
                      Promise.resolve(late.result).catch((lateError: unknown) => {
                        // intentional-fallback: late interrupted child result ignored
                        warnUnlessAbort('company-pack:subagent_retry late result', lateError, warnRetry)
                      })
                      try {
                        subagents.interrupt?.(late.childId, { kind: 'ancestor', agent: exec.agent })
                      } catch (interruptError: unknown) {
                        // intentional-fallback: child may already be terminal or interrupt unsupported
                        warnUnlessAbort('company-pack:subagent_retry late interrupt', interruptError, warnRetry)
                      }
                    }, () => { /* intentional-fallback: startActivation itself failed */ })
                    const diag = text('parent turn cancelled while starting child。', 'parent turn cancelled while starting child.')
                    emitRetryTrace(caller.session, {
                      attempts: childIds.length,
                      stopReason: 'aborted',
                      exhausted: false,
                      childIds,
                      diagnostic: 'parent turn cancelled while starting child',
                    })
                    return {
                      attempts: childIds.length,
                      childIds,
                      stopReason: 'aborted',
                      exhausted: false,
                      output: '',
                      diagnostic: diag,
                    }
                  }
                  diagnostic = sanitizeHostPath(messageOf(error))
                  break
                }
                attempt += 1
                childIds.push(activation.childId)
                try {
                  last = await abortable(activation.result, exec.signal, 'subagent result')
                } catch (error) {
                  const isAbortedWait = (exec.signal as { readonly aborted: boolean }).aborted
                  if (isAbortedWait) {
                  // 取消 parent turn：先中断 child（官方 interrupt，ancestor 授权），再返回可见 aborted。
                    try {
                      subagents.interrupt?.(activation.childId, { kind: 'ancestor', agent: exec.agent })
                    } catch (interruptError: unknown) {
                      // intentional-fallback: child 已结束/服务未提供，仍返回 aborted
                      warnUnlessAbort('company-pack:subagent_retry abort interrupt', interruptError, warnRetry)
                    }
                    const diag = text(
                      'parent turn cancelled；child 已 interrupt，等 durable turn/end aborted(parent)。',
                      'parent turn cancelled; child interrupted, waiting for durable turn/end aborted(parent).',
                    )
                    emitRetryTrace(caller.session, {
                      attempts: attempt,
                      stopReason: 'aborted',
                      exhausted: false,
                      childIds,
                      diagnostic: 'parent turn cancelled while waiting for child',
                    })
                    return {
                      attempts: attempt,
                      childIds,
                      stopReason: 'aborted',
                      exhausted: false,
                      output: '',
                      diagnostic: diag,
                    }
                  }
                  diagnostic = sanitizeHostPath(messageOf(error))
                  break
                }
                const effectiveStopReason = await resolveEffectiveStopReason(ctx, activation.childId, last)
                if (effectiveStopReason !== last.stopReason) {
                  last = { ...last, stopReason: effectiveStopReason }
                }
                if (last.stopReason === 'completed') break
                const decision = subagentRetryDecision(last.stopReason, attempt, args.idempotent)
                if (!decision.retry) break
              }
              const exhausted = last?.stopReason !== 'completed' && attempt >= maxAttempts
              const finalStopReason = last?.stopReason ?? 'error'
              emitRetryTrace(caller.session, {
                attempts: attempt,
                stopReason: finalStopReason,
                exhausted,
                childIds,
                ...(diagnostic === undefined ? {} : { diagnostic }),
              })
              return {
                attempts: attempt,
                childIds,
                stopReason: finalStopReason,
                exhausted,
                output: textOf(last?.output),
                ...(diagnostic === undefined ? {} : { diagnostic }),
              }
            },
          })
          const unregister = tools.register(tool)
          return () => { unregister() }
        })
      },
      {
        filter: (agent) => {
          const preset = composedPresetOf(agent.ctx)
          return preset !== undefined && surface.presets[preset] !== undefined
        },
      },
    )
  }

  ctx.inject(['subagents'], (scope) => {
    const subagents = (scope as unknown as { subagents?: SubagentsLike }).subagents
    if (subagents === undefined) return
    const ownerCtx = typeof (scope as unknown as { on?: unknown }).on === 'function' ? scope : ctx
    mountOnOwner(ownerCtx, subagents)
  })
}
