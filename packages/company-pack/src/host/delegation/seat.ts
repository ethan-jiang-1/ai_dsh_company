/**
 * 运行时委派座位（DSH 0.2.2 统一具名 subagent + 根会话精准 Team 模式）。
 *
 * 为什么单开一个模块：座位不是 preset 的函数。同一个 preset 作为 root 还是命名 child 时，
 * 能做的事不同；`teamLead` 也不等于“能协作”或“能拥有 child”。这里把座位一次算清，
 * prompt 注入与守卫共用同一口径。
 *
 * 三个独立能力：
 * - `teamLead`：公司角色根会话且已开启 Team 模式；
 * - `teamCollaborate`：公司角色且所属 subagent 树已开启 Team 模式（可用共享任务板 `team_task_*`）；
 * - `controlsChildren`：这个座位还能继续派发 child（非 support 且未触顶 `childDepth`）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { delegationCapabilitiesOf } from '../../lib/delegation/delegation-capabilities.ts'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { errorMessage } from '../../lib/shared/error-message.ts'
import { composedPresetOf } from '../prompt/handbook.ts'

/** 共享 Team 树里的位置；undefined = 未开启 Team 或独立续跑孤儿。 */
export type TeamRole = 'lead' | 'teammate'

/**
 * vendor `@deepseek-ai/dsh-tool-agent-team`（DSH 0.2.2）在全局层注册的四件任务板工具。
 * 名单来源 = vendor 包里的四个 `defineTool` name；新增 vendor 工具时同 diff 补这里。
 */
export const TEAM_SURFACE_TOOLS: ReadonlySet<string> = new Set([
  'team_task_create',
  'team_task_list',
  'team_task_get',
  'team_task_update',
])

interface AgentTeamsLike {
  isEnabled?(agent: unknown): unknown
}

interface SubagentsRootLike {
  rootOf?(agent: unknown): unknown
}

interface AgentLike {
  readonly ctx: Context
  /** 只读 `header.parentSession` / `header.delegationDepth`；各组 AgentLike 的 session 形状各异。 */
  readonly session?: unknown
  /** runtime 注入的委派深度（与 durable header 二选一，取较大值）。 */
  readonly options?: { readonly subagentDepth?: number | string }
}

/** 一次算清的运行时座位。 */
export interface DelegationSeat {
  /** 当前组合的 preset id；未知/无 preset 服务时 undefined。 */
  readonly preset: string | undefined
  /** 团队名册角色（lead / teammate）；不在名册时 undefined。 */
  readonly teamRole: TeamRole | undefined
  /** 非角色 support preset（worker family / 质量环能力档）。 */
  readonly support: boolean
  /** 公司角色 Lead：能 spawn 队友。 */
  readonly teamLead: boolean
  /** 名册成员（Lead 或 teammate）：能用团队协作面。 */
  readonly teamCollaborate: boolean
  /** durable/runtime 的委派深度；root = 0。 */
  readonly depth: number
  /** 该 preset 的 spawn/fork 行允许的最大 child depth；无 child 行 = 0。 */
  readonly childDepth: number
  /** 当前 depth 下还能起 child（childDepth > depth）。 */
  readonly canStartChild: boolean
  /** 这个座位能拥有 child 会话并装 control 面（support 之外，且还有 child 预算）。 */
  readonly controlsChildren: boolean
}

/**
 * 读运行时团队位置。
 * 优先走官方 `agentTeams.isEnabled(agent)` + `subagents.rootOf(agent)`（DSH 0.2.2）：
 * - Team 未开启或独立续跑抛出 `UNAUTHORIZED` → `undefined`；
 * - Team 已开启：`rootOf(agent) === agent`（缺 `subagents` 时回退 `header.parentSession === undefined`）→ `'lead'`，否则 `'teammate'`；
 * - 无 `agentTeams` 服务的最小单元测试桩：按 `header.parentSession === undefined ? 'lead' : undefined` 兜底。
 * @param agent - 正在评估的 Agent。
 * @returns `lead` / `teammate` / undefined。
 */
export function teamRoleOf(agent: AgentLike): TeamRole | undefined {
  const teams = agent.ctx.get('agentTeams') as AgentTeamsLike | undefined
  const header = (agent.session as { readonly header?: { readonly parentSession?: string; readonly origin?: string } } | undefined)?.header
  // BUG-984：无 parentSession 的 side/subagent 会话绝不是公司 teamLead；
  // 真实 DSH 会给所有子代理（含活跃 teammate）设 origin='subagent'，故仅拦截无 parentSession 的孤立 subagent。
  if (header?.origin === 'side' || (header?.origin === 'subagent' && header.parentSession === undefined)) return undefined
  if (typeof teams?.isEnabled === 'function') {
    let enabled = false
    try {
      enabled = teams.isEnabled(agent) === true
    } catch (error: unknown) {
      // 独立续跑子会话无活跃 root 时 `isEnabled` 抛 UNAUTHORIZED → 视作未入队。
      const code: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'code') : undefined
      if (code !== 'UNAUTHORIZED') {
        console.warn(`[company-pack] teams.isEnabled lookup failed: ${errorMessage(error)}`)
      }
      return undefined
    }
    if (!enabled) return undefined
    const subagents = agent.ctx.get('subagents') as SubagentsRootLike | undefined
    if (typeof subagents?.rootOf === 'function') {
      try {
        const root = subagents.rootOf(agent)
        if (root === undefined) return undefined
        return root === agent ? 'lead' : 'teammate'
        return root === agent ? 'lead' : 'teammate'
      } catch (error: unknown) {
        // intentional-fallback: fall through to header.parentSession
        console.warn(`[company-pack] subagents.rootOf lookup failed: ${errorMessage(error)}`)
      }
    }
    return header?.parentSession === undefined ? 'lead' : 'teammate'
  }
  return header?.parentSession === undefined ? 'lead' : undefined
}

/**
 * 读当前 Agent 的委派深度：durable header 优先，runtime options 兜底，取较大值。
 * @param agent - 正在创建的 Agent。
 * @returns 非负整数深度；缺失/非法 = 0。
 */
export function delegationDepthOf(agent: AgentLike): number {
  const header = (agent.session as { readonly header?: { readonly delegationDepth?: number | string } } | undefined)?.header
  const candidates = [header?.delegationDepth, agent.options?.subagentDepth]
  let depth = 0
  for (const candidate of candidates) {
    const value = typeof candidate === 'string' ? Number(candidate) : candidate
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) depth = Math.max(depth, value)
  }
  return depth
}

/**
 * 算出一个 Agent 的委派座位；纯读服务，不注册任何东西。
 * @param agent - 正在创建的 Agent。
 * @param preset - 已解析的 preset（调用方已有 scope 时传入，避免两次读）；省略时从 agent.ctx 读。
 * @returns 座位矩阵。
 */
export function delegationSeatOf(
  agent: AgentLike,
  preset: string | undefined = composedPresetOf(agent.ctx),
): DelegationSeat {
  const teamRole = teamRoleOf(agent)
  const support = isSupportPreset(preset)
  // BUG-470：standard 等显式非公司 preset 不进入公司委派座位（undefined 仅保留未知测试兼容）。
  const companySeat = preset === undefined ? true : isRoleId(preset)
  const depth = delegationDepthOf(agent)
  const childDepth = delegationCapabilitiesOf(preset)?.childDepth ?? 0
  const canStartChild = childDepth > depth
  return {
    preset,
    teamRole,
    support,
    teamLead: teamRole === 'lead' && companySeat && !support,
    teamCollaborate: teamRole !== undefined && companySeat && !support,
    depth,
    childDepth,
    canStartChild,
    // 未知 preset 没有能力表：保持旧行为（root/命名 child 装 control，teammate 不装），不猜 childDepth。
    controlsChildren: !support && (preset === undefined ? teamRole !== 'teammate' : canStartChild),
  }
}
