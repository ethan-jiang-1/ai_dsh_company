/**
 * Duty 会话的工具边界（BUG-756 / BUG-808）。
 *
 * Host 级同步单调守卫对所有 `duty-*` 会话（含 Web UI / 外部 `agents.resume` 恢复路径）
 * 统一强制 `DUTY_ALLOWED_TOOLS`、`tier1Scope` 草稿写围栏与 `ask_user_question` 1..60s 必填上限。
 * owner 会话仍按 vendor 默认语义。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import {
  DUTY_ASK_TIMEOUT_MAX_SECONDS,
  dutyAskTimeoutDenial,
  dutyDraftWriteProblem,
  dutyToolDenialReason,
  resolveDutySessionCwd,
} from '../company-node/duty-tools.ts'
import { companyWriteBlockReason, companyWriteBlockReasonEn } from '../run-bundle/write-gate.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'

/** 值班咨询/等待上限（秒），与 `duty-tools.ts` 保持单一事实源。 */
export const DUTY_ASK_USER_TIMEOUT_MAX_SECONDS = DUTY_ASK_TIMEOUT_MAX_SECONDS

const ASK_USER_QUESTION = 'ask_user_question'

export interface DutyToolGuardOptions {
  readonly self?: string
  readonly dutyWorkspace?: string
  readonly tier1Scope?: 'consult-only' | 'draft'
}

interface DutyToolGuardExecution {
  readonly name?: unknown
  readonly arguments?: unknown
  readonly agent?: {
    readonly ctx?: { readonly get?: (name: string) => unknown }
    readonly session?: {
      readonly id?: unknown
      readonly header?: { readonly id?: unknown; readonly cwd?: unknown }
    }
  }
}

interface GuardToolsFace {
  guard?(fn: (exec: unknown) => string | undefined): () => void
}

/** 判一次调用；返回拒绝原因，`undefined` = 放行。纯函数，供接线与直测。 */
export function dutyToolDenyReason(
  exec: DutyToolGuardExecution,
  options: DutyToolGuardOptions = {},
): string | undefined {
  const rawSessionId = exec.agent?.session?.id
  const sessionId = typeof rawSessionId === 'string' && rawSessionId !== ''
    ? rawSessionId
    : exec.agent?.session?.header?.id
  if (!isDutySessionId(sessionId)) return undefined
  const toolName = typeof exec.name === 'string' ? exec.name : ''
  if (
    options.tier1Scope === 'draft'
    && (toolName === 'write' || toolName === 'edit')
    && options.self !== undefined
    && options.dutyWorkspace !== undefined
  ) {
    const blocked = companyWriteBlockReason()
    if (blocked !== null) {
      return `Duty draft writes paused: ${companyWriteBlockReasonEn() ?? blocked}`
    }
    if (options.dutyWorkspace.trim() === '') {
      // BUG-984：空 dutyWorkspace 必须 fail-closed，绝不回退 process.cwd()。
      return 'Duty draft writes blocked: duty workspace is missing.'
    }
    const targetBlock = targetWorkspaceWriteBlockReason(options.dutyWorkspace)
    if (targetBlock !== null) return targetBlock.en
    return dutyDraftWriteProblem(exec.arguments, options.self, options.dutyWorkspace, resolveDutySessionCwd(exec.agent))
  }
  const allowlistDenial = dutyToolDenialReason(toolName)
  if (allowlistDenial !== undefined) return allowlistDenial
  if (toolName === ASK_USER_QUESTION) return dutyAskTimeoutDenial(exec.arguments)
  return undefined
}

/** 注册同步单调的 duty 工具守卫；`tools.guard` 缺席时退回 `tools/pre-execute`，经 `ctx.effect` 管理卸载。 */
export function registerDutyToolGuard(ctx: Context, options: DutyToolGuardOptions = {}): void {
  const evaluate = (exec: unknown): string | undefined => dutyToolDenyReason(exec as DutyToolGuardExecution, options)
  const lookup = (ctx as { get?: (name: string) => unknown }).get
  const tools = typeof lookup === 'function' ? lookup.call(ctx, 'tools') as GuardToolsFace | undefined : undefined
  const register = (dispose: unknown): void => {
    if (typeof dispose !== 'function') return
    // BUG-984：将 disposer 交给 ctx.effect 管理，避免 HMR 反复叠加守卫泄漏。
    if (typeof (ctx as { effect?: unknown }).effect === 'function') {
      ctx.effect(() => () => { (dispose as () => void)() })
    }
  }
  if (typeof tools?.guard === 'function') {
    register(tools.guard(evaluate))
    return
  }
  if (typeof (ctx as { on?: unknown }).on === 'function') {
    const dispose = ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
      const reason = evaluate(exec)
      return reason === undefined ? await next() : { kind: 'deny', reason }
    })
    register(dispose)
  }
}
