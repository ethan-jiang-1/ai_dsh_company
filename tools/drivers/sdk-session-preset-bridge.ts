/**
 * Eval-only Cordis plugin bridge that binds an Agent preset (`ceo`, `vp-eng`, etc.)
 * to root sessions opened by `@deepseek-ai/dsh-sdk-jsonrpc-server`.
 * Loaded exclusively via `--patch` in eval subprocesses; zero effect on shipped bundles.
 */
import { symbols } from '@deepseek-ai/cordis'

export const name = 'company-session-preset-bridge'
export const inject = ['agents', 'agentPresets']

interface BridgeAgentCreateOptions {
  readonly setup?: ((agentCtx: unknown) => Promise<void>) | undefined
  readonly meta?: {
    readonly origin?: string
    readonly parentSession?: unknown
    readonly agentPreset?: string
  }
}

interface BridgeAgentsService {
  readonly [key: symbol]: BridgeAgentsService | undefined
  create: (this: unknown, options: BridgeAgentCreateOptions) => unknown
}

interface BridgeContext {
  readonly agents: BridgeAgentsService
  readonly agentPresets: {
    mount(agentCtx: unknown, preset: string): Promise<void>
  }
  effect(callback: () => () => void, label?: string): void
}

/**
 * Intercept root session creation (`setup === undefined` and not a subagent/side child)
 * so DSH SDK sessions mount the target company preset before agent announcement.
 */
export function apply(ctx: BridgeContext, config: { readonly preset?: string } = {}): void {
  const rawAgents = ctx.agents[symbols.original] ?? ctx.agents
  const origCreate = rawAgents.create
  rawAgents.create = function patchedCreate(this: unknown, options: BridgeAgentCreateOptions): unknown {
    if (
      options.setup !== undefined
      || options.meta?.origin === 'subagent'
      || options.meta?.origin === 'side'
      || options.meta?.parentSession !== undefined
    ) {
      return origCreate.call(this, options)
    }
    const preset = config.preset ?? process.env.DSH_SESSION_PRESET ?? 'ceo'
    return origCreate.call(this, {
      ...options,
      meta: {
        ...options.meta,
        agentPreset: options.meta?.agentPreset ?? preset,
      },
      setup: async (agentCtx: unknown): Promise<void> => {
        await ctx.agentPresets.mount(agentCtx, preset)
      },
    })
  }
  ctx.effect(() => () => {
    rawAgents.create = origCreate
  }, 'company-session-preset-bridge.restore')
}
