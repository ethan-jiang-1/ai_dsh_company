/**
 * support preset 的 team 任务板纵深守卫（BUG-072 / DSH 0.2.2 D2-Host）。
 *
 * 引擎事实（0.2.2）：`@deepseek-ai/dsh-tool-agent-team` 在全局层条件暴露 4 个 `team_task_*` 工具，
 * 判据是 `agentTeams.isEnabled(rootOf(agent))`。因此 CEO 派出的 `worker-researcher` /
 * `quality-loop-*` / `worker` 会继承根会话的 Team 模式。
 * 主防线 = `tool-diet.ts` 用 `ctx.tools.restrict({ deny: ['team_task_*'] })` 从 support 工具表硬隐藏；
 * 本守卫保留 per-agent monotonic `tools.guard()` 作为纵深兜底（工具被任何路径放行时仍拒绝执行）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { companyLogger, recordCompanySessionTrace } from '../logging/host-observability.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'
import { TEAM_SURFACE_TOOLS } from './seat.ts'

/** 只取本模块用到的 tools.guard 面（不扩大 peer 依赖）。 */
interface GuardTools {
  guard(guard: (exec: { readonly name: string }) => string | undefined): () => void
}

interface AgentLike {
  readonly ctx: Context
  readonly session?: unknown
}

/** 模型可见的拒绝理由：点名工具/座位、给出替代路径、叫停重试；非 support 或非 team 工具返回 undefined。 */
export function supportTeamDenial(preset: string | undefined, tool: string): string | undefined {
  if (!isSupportPreset(preset) || !TEAM_SURFACE_TOOLS.has(tool)) return undefined
  return `"${tool}" is not available to this seat: preset "${String(preset)}" is a support capability seat, `
    + 'not a company role, so it does not use Agent Teams. Do the work in this session or return the result; do not retry.'
}

/**
 * 给非角色 support preset 装一条拒绝整套团队工具的 guard。
 * 六公司角色、命名 child、teammate 与未知 preset 都不受影响（未知 = 不猜，保持原行为）。
 * @param ctx - Host 上下文。
 */
export function registerTeamSeatGuard(ctx: Context): void {
  injectEachAgent<AgentLike>(ctx, ['tools'], (scope, agent) => {
    const preset = composedPresetOf(scope) ?? composedPresetOf(agent.ctx)
    if (!isSupportPreset(preset)) return
    const tools = scope.get('tools') as GuardTools | undefined
    if (tools?.guard === undefined) return
    const seatLog = companyLogger(ctx, 'seat-guard')
    scope.effect(() => tools.guard((exec) => {
      const livePreset = composedPresetOf(scope) ?? composedPresetOf(agent.ctx) ?? preset
      const denial = supportTeamDenial(livePreset, exec.name)
      if (denial !== undefined && livePreset !== undefined) {
        recordCompanySessionTrace(agent.session, 'plugin:company/seat-guard', {
          tool: exec.name,
          preset: livePreset,
          reason: 'support-seat-no-team',
        }, seatLog)
        seatLog.warn(`company-pack: seat-guard denied tool="${exec.name}" for support preset="${livePreset}"`)
      }
      return denial
    }))
  })
}
