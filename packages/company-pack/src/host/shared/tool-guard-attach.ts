/**
 * Shared attachment helpers for host-level and per-agent monotonic `tools.guard()` hooks.
 *
 * Uses `cordisGetService` / `cordisEffectFn` from `./cordis-introspect.ts` so minimal test
 * contexts without `ctx.on`, `ctx.effect`, or `tools.guard` degrade cleanly without throwing.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import { composedPresetOf } from '../prompt/handbook.ts'
import { injectEachAgent, type AgentWithContext } from '../run-bundle/for-each-agent.ts'
import { cordisEffectFn, cordisGetService } from './cordis-introspect.ts'

interface GuardToolsFace {
  guard?(fn: (exec: unknown) => string | undefined): unknown
}

function wireDisposer(ctx: object, dispose: unknown): void {
  if (typeof dispose !== 'function') return
  const effect = cordisEffectFn(ctx)
  if (effect === undefined) return
  effect.call(ctx, () => () => {
    ;(dispose as () => void)()
  })
}

/**
 * Attach a host-level synchronous monotonic `tools.guard` evaluator, falling back to
 * `tools/pre-execute` when `tools.guard` is absent. Disposers are managed through `ctx.effect`
 * whenever available so reload/HMR never stacks duplicate guards.
 */
export function attachHostToolGuard(
  ctx: object,
  evaluate: (exec: unknown) => string | undefined,
): void {
  const tools = cordisGetService(ctx, 'tools') as GuardToolsFace | undefined
  if (tools !== undefined && typeof tools.guard === 'function') {
    wireDisposer(ctx, tools.guard(evaluate))
    return
  }
  const on: unknown = Reflect.get(ctx, 'on')
  if (typeof on !== 'function') return
  const register = on as (
    event: 'tools/pre-execute',
    listener: (exec: unknown, next: () => Promise<PreToolDecision>) => Promise<PreToolDecision>,
  ) => unknown
  const dispose = register.call(
    ctx,
    'tools/pre-execute',
    async (exec: unknown, next: () => Promise<PreToolDecision>): Promise<PreToolDecision> => {
      const reason = evaluate(exec)
      return reason === undefined ? await next() : { kind: 'deny', reason }
    },
  )
  wireDisposer(ctx, dispose)
}

export interface GuardAgent extends AgentWithContext {
  readonly session?: {
    readonly id?: string
    readonly header?: {
      readonly cwd?: string
    }
  }
}

/**
 * Attach a per-agent monotonic `tools.guard` evaluator via `injectEachAgent`.
 * Resolves the composed preset from `scope` (falling back to `agent.ctx`), invokes `onAgent`,
 * and registers the returned evaluator inside `scope.effect` when `scope.tools.guard` exists.
 */
export function attachAgentToolGuard(
  ctx: Context,
  onAgent: (
    scope: Context,
    agent: GuardAgent,
    preset: string | undefined,
  ) => ((exec: unknown) => string | undefined) | undefined,
): () => void {
  return injectEachAgent<GuardAgent>(ctx, ['tools'], (scope, agent) => {
    const agentCtx: unknown = Reflect.get(agent, 'ctx')
    const preset = composedPresetOf(scope)
      ?? (agentCtx !== null && typeof agentCtx === 'object' ? composedPresetOf(agentCtx as Context) : undefined)
    const evaluate = onAgent(scope, agent, preset)
    if (evaluate === undefined) return
    const tools = cordisGetService(scope, 'tools') as GuardToolsFace | undefined
    if (tools === undefined || typeof tools.guard !== 'function') return
    const invokeGuard = (): unknown => tools.guard?.(evaluate)
    const effect = cordisEffectFn(scope)
    if (effect !== undefined) {
      effect.call(scope, () => {
        const dispose = invokeGuard()
        return () => {
          if (typeof dispose === 'function') (dispose as () => void)()
        }
      })
      return
    }
    invokeGuard()
  })
}
