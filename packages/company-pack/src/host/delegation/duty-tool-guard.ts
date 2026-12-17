/**
 * Duty 会话的工具参数边界（BUG-756）。
 *
 * 值班在无人值守时用 `ask_user_question` 挂起等本人，vendor 允许 `timeout:-1` 无限等；
 * duty 必须把每次前台等待限制在 120 秒咨询预算内，否则请求方/线程会被无限占住。
 * 只拦 duty；owner 仍按 vendor 默认语义。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { isRecord } from '../../lib/shared/guards.ts'

/** 值班咨询/等待的上限（秒），与 provider 的 120 秒预算同轴。 */
export const DUTY_ASK_USER_TIMEOUT_MAX_SECONDS = 120

const ASK_USER_QUESTION = 'ask_user_question'

interface DutyToolGuardExecution {
  readonly name?: unknown
  readonly arguments?: unknown
  readonly agent?: { readonly session?: { readonly id?: unknown } }
}

interface GuardToolsFace {
  guard?(fn: (exec: unknown) => string | undefined): () => void
}

/** 判一次调用；返回拒绝原因，`undefined` = 放行。纯函数，供接线与直测。 */
export function dutyToolDenyReason(exec: DutyToolGuardExecution): string | undefined {
  if (exec.name !== ASK_USER_QUESTION) return undefined
  if (!isDutySessionId(exec.agent?.session?.id)) return undefined
  if (!isRecord(exec.arguments)) return undefined
  const timeout = exec.arguments.timeout
  if (timeout === undefined) return undefined
  if (
    typeof timeout !== 'number'
    || !Number.isInteger(timeout)
    || timeout < 1
    || timeout > DUTY_ASK_USER_TIMEOUT_MAX_SECONDS
  ) {
    return `Duty sessions may only wait for the owner for 1..${String(DUTY_ASK_USER_TIMEOUT_MAX_SECONDS)} seconds. `
      + 'Omit timeout to use the 120-second default, or state the pending decision in your answer without waiting indefinitely.'
  }
  return undefined
}

/** 注册同步单调的 duty 工具守卫；`tools.guard` 缺席时退回 `tools/pre-execute`。 */
export function registerDutyToolGuard(ctx: Context): void {
  const evaluate = (exec: unknown): string | undefined => dutyToolDenyReason(exec as DutyToolGuardExecution)
  const lookup = (ctx as { get?: (name: string) => unknown }).get
  const tools = typeof lookup === 'function' ? lookup.call(ctx, 'tools') as GuardToolsFace | undefined : undefined
  if (typeof tools?.guard === 'function') {
    tools.guard(evaluate)
    return
  }
  if (typeof (ctx as { on?: unknown }).on === 'function') {
    ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
      const reason = evaluate(exec)
      return reason === undefined ? await next() : { kind: 'deny', reason }
    })
  }
}
