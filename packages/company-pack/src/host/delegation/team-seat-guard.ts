/**
 * support preset 的 team 座位守卫（BUG-072）。
 *
 * 引擎事实：vendor `agent-team` 把**任何没有 parentSession 的 root** 都当 Lead，`tool-agent-team`
 * 因此把九个团队工具装进它的工具面——与 preset 是不是公司角色无关。产品事实：worker family 与
 * 质量环能力档是 support 能力档，不是角色、不组队（persona / `teamLeadWhenRoot:false`）。
 *
 * 为什么不是删工具：团队工具由 vendor 按成员身份安装在 agent scope，host 没有按 preset 摘除的
 * seam；`tools.restrict` 只作用于 global 层，够不到 scope 注册。这里用 per-agent `tools.guard`
 * 留下工具、拒绝调用——**工具在 ≠ 这个座位有权**，与 header 的“本座位不可用”同一句话。
 *
 * 覆盖范围 = vendor 九件套（BUG-076）：只拦 `spawn_teammate` 会留下可用的任务板/消息面，
 * 模型能建 ghost task。guard 是执行面；vendor `team:policy`/`team:identity` 文本由
 * `company:delegation-seat` 纠正段处理（删不掉同层 section，改由注入侧说清）。
 *
 * guard 注册在 agent 自己的 tools layer（`scope.get('tools')` 是调用者 scope 的 facet）；重复的
 * `agent/created` 用 WeakSet 去重，service re-provide 的 callback 重跑由 fiber 负责（BUG-074）。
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
