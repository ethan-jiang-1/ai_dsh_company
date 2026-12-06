/**
 * Eval-only Cordis plugin bridge that binds an Agent preset (`ceo`, `vp-eng`, etc.)
 * to root sessions opened by `@deepseek-ai/dsh-sdk-jsonrpc-server`.
 * Loaded exclusively via `--patch` in eval subprocesses; zero effect on shipped bundles.
 */
import { symbols } from '@deepseek-ai/cordis'

export const name = 'company-eval-preset-bridge'
export const inject = ['agents', 'agentPresets']

/**
 * Intercept root session creation (`setup === undefined` and not a subagent)
 * so DSH SDK sessions mount the target company preset before agent announcement.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host Cordis context.
 * @param {{ preset?: string }} [config] - Target preset config.
 */
export function apply(ctx, config = {}) {
  const rawAgents = ctx.agents[symbols.original] ?? ctx.agents
  const origCreate = rawAgents.create
  rawAgents.create = function patchedCreate(options) {
    if (
      options.setup !== undefined
      || options.meta?.origin === 'subagent'
      || options.meta?.parentSession !== undefined
    ) {
      return origCreate.call(this, options)
    }
    const preset = config.preset ?? process.env.DSH_EVAL_PRESET ?? 'ceo'
    return origCreate.call(this, {
      ...options,
      meta: {
        ...options.meta,
        agentPreset: options.meta?.agentPreset ?? preset,
      },
      setup: async (agentCtx) => {
        await ctx.agentPresets.mount(agentCtx, preset)
      },
    })
  }
  ctx.effect(() => () => {
    rawAgents.create = origCreate
  }, 'company-eval-preset-bridge.restore')
}
