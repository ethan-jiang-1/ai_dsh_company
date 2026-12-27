/**
 * Dual-owner per-agent registration primitive for Host plugins (`@deepseek-ai/cordis`).
 *
 * Upstream contract (`cordis-plugin-development/references/practices.md`):
 * A registration on `agent.ctx` has TWO owners — the agent scope and this plugin's fiber.
 * Unloading the plugin does NOT dispose `agent.ctx` registrations by itself; conversely,
 * disposing an agent while the plugin stays loaded must release its entry from our map so
 * long-lived hosts do not retain dead fibers. In addition, live plugin enable/reload must
 * attach to agents already present in `ctx.agents.list()` as well as future `agent/created`.
 */
import type { Context } from '@deepseek-ai/cordis'
import { errorMessage, isAbortError } from '../../lib/shared/error-message.ts'

export interface DisposableFiber {
  dispose?: () => unknown
}

export interface AgentWithContext {
  readonly ctx: Context
}

export interface InjectEachAgentOptions<A extends AgentWithContext> {
  /** Optional predicate checked once per agent before opening an `agent.ctx.inject` fiber. */
  readonly filter?: (agent: A) => boolean
}

interface AgentRegistryLike<A> {
  list?(): readonly A[]
}

function disposeFiberSafely(fiber: DisposableFiber | undefined): void {
  if (typeof fiber?.dispose !== 'function') return
  try {
    const out = fiber.dispose()
    if (
      out !== null
      && (typeof out === 'object' || typeof out === 'function')
      && typeof (out as { catch?: unknown }).catch === 'function'
    ) {
      ;(out as Promise<unknown>).catch((error: unknown) => {
        // intentional-fallback: async fiber teardown after scope close is best-effort
        if (!isAbortError(error)) {
          console.warn(`[company-pack] async agent fiber dispose failed: ${errorMessage(error)}`)
        }
      })
    }
  } catch (error: unknown) {
    // intentional-fallback: idempotent teardown when agent scope already unwound
    if (!isAbortError(error)) {
      console.warn(`[company-pack] agent fiber dispose threw: ${errorMessage(error)}`)
    }
  }
}

function hasCallable<K extends string>(obj: object, key: K): obj is Record<K, (...args: never[]) => unknown> {
  return typeof Reflect.get(obj, key) === 'function'
}

function readAgentRegistry<A>(ctx: Context): AgentRegistryLike<A> | undefined {
  if (hasCallable(ctx, 'get')) {
    const raw: unknown = ctx.get('agents')
    if (raw !== null && typeof raw === 'object') return raw
    return undefined
  }
  const direct: unknown = Reflect.get(ctx, 'agents')
  return direct !== null && typeof direct === 'object' ? direct : undefined
}

type PresetLookup = { readonly ok: true; readonly preset: string | undefined } | { readonly ok: false }

function readAgentPreset(agent: AgentWithContext): PresetLookup {
  try {
    if (!hasCallable(agent.ctx, 'get')) return { ok: true, preset: undefined }
    const raw: unknown = agent.ctx.get('agentPresets')
    const presets = raw !== null && typeof raw === 'object'
      ? raw as { composedPreset?(ctx: Context): string | undefined }
      : undefined
    return { ok: true, preset: presets?.composedPreset?.(agent.ctx) }
  } catch {
    return { ok: false }
  }
}

/**
 * Install an `agent.ctx.inject(deps, ...)` fiber on every live and future agent,
 * tearing down cleanly on EITHER `agent/disposed` OR plugin `ctx` disposal, and
 * re-attaching whenever `tools/change` indicates the agent's composed preset changed.
 */
export function injectEachAgent<A extends AgentWithContext>(
  ctx: Context,
  deps: readonly string[],
  callback: (scope: Context, agent: A) => void,
  options: InjectEachAgentOptions<A> = {},
): () => void {
  const fibers = new Map<A, DisposableFiber | undefined>()
  const attaching = new Set<A>()
  const pendingReconcile = new Set<A>()
  const knownAgents = new Set<A>()
  const lastPresets = new Map<A, string | undefined>()
  const reconciling = new Set<A>()
  let disposed = false

  const attach = (agent: A): void => {
    if (disposed || fibers.has(agent) || attaching.has(agent)) return
    knownAgents.add(agent)
    if (!lastPresets.has(agent)) {
      const initial = readAgentPreset(agent)
      if (initial.ok) lastPresets.set(agent, initial.preset)
    }
    if (options.filter !== undefined && !options.filter(agent)) return
    attaching.add(agent)
    let fiber: DisposableFiber | undefined
    try {
      const injectFn = Reflect.get(agent.ctx, 'inject') as (
        names: readonly string[],
        fn: (scope: Context) => void,
      ) => DisposableFiber | undefined
      fiber = injectFn.call(agent.ctx, deps, (scope: Context) => {
        if (disposed) return
        callback(scope, agent)
      })
    } catch (error: unknown) {
      // intentional-fallback: agent scope rejected registration because it is already closing
      if (!isAbortError(error)) {
        console.warn(`[company-pack] agent fiber inject threw: ${errorMessage(error)}`)
      }
      return
    } finally {
      attaching.delete(agent)
    }
    // BUG-1095：回调内可能重入 plugin dispose 或 agent/disposed 或 tools/change。
    const stillActive = (): boolean => !disposed && knownAgents.has(agent)
    if (!stillActive()) {
      pendingReconcile.delete(agent)
      disposeFiberSafely(fiber)
      return
    }
    fibers.set(agent, fiber)
    if (pendingReconcile.delete(agent)) {
      reconcileAgent(agent)
    }
  }

  const detach = (agent: A): void => {
    if (!fibers.has(agent)) return
    const fiber = fibers.get(agent)
    fibers.delete(agent)
    disposeFiberSafely(fiber)
  }

  const forget = (agent: A): void => {
    knownAgents.delete(agent)
    pendingReconcile.delete(agent)
    lastPresets.delete(agent)
    reconciling.delete(agent)
    detach(agent)
  }

  const reconcileAgent = (agent: A): void => {
    if (disposed) return
    // BUG-1160：reconcile 进行中到达的 tools/change 也要入队（旧顺序先 reconciling 短路 → 该分支成死代码）。
    if (reconciling.has(agent) || attaching.has(agent)) {
      pendingReconcile.add(agent)
      return
    }
    // BUG-1095：readAgentPreset 瞬时抛错时保留既有活跃守卫，绝不误判 preset 变更而 detach。
    const lookup = readAgentPreset(agent)
    if (!lookup.ok) return
    const nextPreset = lookup.preset
    if (lastPresets.has(agent) && lastPresets.get(agent) === nextPreset) return
    reconciling.add(agent)
    try {
      knownAgents.add(agent)
      lastPresets.set(agent, nextPreset)
      detach(agent)
      attach(agent)
    } finally {
      reconciling.delete(agent)
    }
    // 本轮 reconcile 期间到达的变更：结束后自动再跑一轮（直到 preset 收敛，同 preset 时下一轮自然早退）。
    if (pendingReconcile.delete(agent)) reconcileAgent(agent)
  }

  type DynamicEventRegistrar = (
    event: string,
    listener: (payload: { agent?: A } | undefined) => void,
  ) => (() => void) | undefined
  const rawOn = Reflect.get(ctx, 'on') as DynamicEventRegistrar

  const offCreated = rawOn.call(ctx, 'agent/created', (payload: { agent?: A } | undefined) => {
    if (payload?.agent === undefined) return
    attach(payload.agent)
  })

  const offDisposed = rawOn.call(ctx, 'agent/disposed', (payload: { agent?: A } | undefined) => {
    if (payload?.agent === undefined) return
    forget(payload.agent)
  })

  const offToolsChange = rawOn.call(ctx, 'tools/change', () => {
    if (disposed) return
    const candidates = new Set<A>(knownAgents)
    const listed = readAgentRegistry<A>(ctx)?.list?.()
    if (listed !== undefined) {
      for (const agent of listed) candidates.add(agent)
    }
    for (const agent of candidates) reconcileAgent(agent)
  })

  const existing = readAgentRegistry<A>(ctx)?.list?.()
  if (existing !== undefined) {
    for (const agent of existing) attach(agent)
  } else if (hasCallable(ctx, 'inject') && hasCallable(ctx, 'effect')) {
    const injectFn = Reflect.get(ctx, 'inject') as (names: readonly string[], fn: (scope: Context) => void) => unknown
    injectFn.call(ctx, ['agents'], (scope: Context) => {
      if (disposed) return
      for (const agent of readAgentRegistry<A>(scope)?.list?.() ?? []) attach(agent)
    })
  }

  const disposeAll = (): void => {
    if (disposed) return
    disposed = true
    offCreated?.()
    offDisposed?.()
    offToolsChange?.()
    const active = [...fibers.values()]
    fibers.clear()
    knownAgents.clear()
    lastPresets.clear()
    reconciling.clear()
    for (const fiber of active) disposeFiberSafely(fiber)
  }

  if (hasCallable(ctx, 'effect')) {
    ctx.effect(() => () => { disposeAll() })
  }

  return disposeAll
}
