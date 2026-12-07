/**
 * Host session projection: latest `turn/end` reason per session.
 *
 * 为什么不用 client 猜：`subagentTiming.lastTurnCompleted` 只有 boolean；要把
 * interrupted / aborted / refusal / max-tokens 在 UI 里说清，必须由 host 的
 * `turn/end.reason.kind` 折成投影。它是**只读观测**，不驱动任何调度。
 *
 * 注册是可选贡献：没有 sessionProjections 的测试 mock/旧宿主不挂，客户端按
 * absent=unknown 处理，不伪造终态。
 */
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'

export const DELEGATION_TERMINAL_KEY = 'companyDelegationTerminal'

interface TerminalState {
  lastTurnEnd?: string
  inheritedEventCount: number
}
interface TurnEndLike {
  readonly seq?: number
  readonly type: string
  readonly data?: {
    readonly reason?: {
      readonly kind?: string
      readonly error?: { readonly code?: string }
    }
  }
}

const stateSchema = z.object({
  lastTurnEnd: z.string().optional(),
  inheritedEventCount: z.number().int().nonnegative(),
}).strict()
const viewSchema = z.object({ lastTurnEnd: z.string().optional() }).strict()

export const delegationTerminalDefinition = {
  key: DELEGATION_TERMINAL_KEY,
  stateSchema,
  init: (_header?: unknown, inheritedEventCount = 0): TerminalState => ({
    inheritedEventCount: typeof inheritedEventCount === 'number' && inheritedEventCount > 0 ? inheritedEventCount : 0,
  }),
  apply: (state: TerminalState, event: TurnEndLike): TerminalState => {
    // BUG-526：fork 子会话跳过继承前缀事件，不继承父会话历史 turn/end。
    if (typeof event.seq === 'number' && event.seq < state.inheritedEventCount) return state
    if (event.type !== 'turn/end') return state
    const reason = event.data?.reason
    const rawKind = reason?.kind
    const kind = rawKind === 'error' && reason?.error?.code === 'CONTENT_REFUSED' ? 'refusal' : rawKind
    return typeof kind === 'string' ? { ...state, lastTurnEnd: kind } : state
  },
  wire: {
    viewSchema,
    view: (state: TerminalState) => state.lastTurnEnd === undefined ? {} : { lastTurnEnd: state.lastTurnEnd },
  },
  stateVersion: 3,
} as const

/**
 * Register a read-only projection; effect-scoped and optional.
 * @param ctx - host context.
 * @param definition - session projection definition.
 */
export function registerOptionalSessionProjection(ctx: Context, definition: unknown): void {
  if (typeof (ctx as unknown as { inject?: unknown }).inject !== 'function') return
  ctx.inject(['sessionProjections'], async (scope) => {
    const registry = (scope as unknown as {
      readonly sessionProjections?: { register(def: unknown): unknown }
    }).sessionProjections
    if (registry === undefined) return
    await registry.register(definition)
  })
}

/**
 * Register the read-only projection; effect-scoped and optional.
 * @param ctx - host context.
 */
export function registerDelegationTerminal(ctx: Context): void {
  registerOptionalSessionProjection(ctx, delegationTerminalDefinition)
}
