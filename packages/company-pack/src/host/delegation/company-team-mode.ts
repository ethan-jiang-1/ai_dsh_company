/**
 * Host 精准 Agent Teams 启用挂钩（DSH 0.2.2 · Owner 决策 D2-Host）。
 *
 * 为什么不把 vendor `agent-team` 的 `defaultEnabled` 设为 `true`：
 * `defaultEnabled: true` 会把所有根会话（含 `standard`、独立 `worker*`、`quality-loop-*`）
 * 一并写入 `team/mode { enabled: true }`。
 * 本挂钩只在 **6 个公司高管根会话**（`source === 'startup'`、`origin !== 'subagent'`、
 * `isRoleId(preset)`）且当前会话尚未做过显式 `team/mode` 选择时，调用官方
 * `ctx.agentTeams.setEnabled(agent, true, signal)` 持久化开启共享任务板；
 * 整个子代理树通过 `ctx.subagents.rootOf(agent)` 自动继承 Team 模式，而 support 子代理
 * 则由 `tool-diet.ts`（`tools.restrict`）+ `team-seat-guard.ts`（`tools.guard`）双层封堵。
 */
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import { errorMessage } from '../../lib/shared/error-message.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { companyLogger } from '../logging/host-observability.ts'
import { composedPresetOf } from '../prompt/handbook.ts'

export const COMPANY_TEAM_MODE_SELECTION_KEY = 'companyTeamModeSelection'

interface TeamModeSelectionState {
  readonly inheritedEventCount: number
  readonly explicit: boolean
}

interface TeamModeEventLike {
  readonly seq?: number
  readonly type: string
}

const selectionStateSchema = z.object({
  inheritedEventCount: z.number().int().nonnegative(),
  explicit: z.boolean(),
}).strict()

/**
 * Host-only（无 `wire`）内部投影：判断会话在 `inheritedEventCount` 之后是否已有显式 `team/mode`
 * 或历史 `team/task` 决定，避免重复写事件或覆写用户显式关闭的 Team 模式。
 */
export const companyTeamModeSelectionDefinition = {
  key: COMPANY_TEAM_MODE_SELECTION_KEY,
  stateSchema: selectionStateSchema,
  init: (_header?: unknown, inheritedEventCount = 0): TeamModeSelectionState => ({
    inheritedEventCount: typeof inheritedEventCount === 'number' && inheritedEventCount > 0 ? inheritedEventCount : 0,
    explicit: false,
  }),
  apply: (state: TeamModeSelectionState, event: TeamModeEventLike): TeamModeSelectionState => {
    if (state.explicit) return state
    if (typeof event.seq === 'number' && event.seq < state.inheritedEventCount) return state
    if (event.type === 'team/mode' || event.type === 'team/task') {
      return { ...state, explicit: true }
    }
    return state
  },
  stateVersion: 1,
} as const

interface TeamModeProjectionHandle {
  stateOf(session: unknown): TeamModeSelectionState
}

interface AgentTeamsModeService {
  isEnabled(agent: unknown): boolean
  setEnabled(agent: unknown, enabled: boolean, signal?: AbortSignal): Promise<void>
}

interface AgentCreatedPayload {
  readonly agent?: {
    readonly ctx: Context
    readonly session?: {
      readonly header?: {
        readonly origin?: string
        readonly parentSession?: string
      }
    }
  }
  readonly source?: string
  readonly signal?: AbortSignal
}

/**
 * 为 6 个公司高管根会话在 `agent/created` 时精准开启 Agent Teams 模式；
 * 随 Cordis fiber 自动卸载，零残留。
 * @param ctx - Host 上下文。
 */
export function registerCompanyTeamMode(ctx: Context): void {
  if (typeof ctx.inject !== 'function') return
  ctx.inject(['agentTeams'], (scope) => {
    const teams = scope.get('agentTeams') as AgentTeamsModeService | undefined
    if (teams === undefined || typeof teams.setEnabled !== 'function') return

    const log = companyLogger(ctx, 'team-mode')
    let selectionHandlePromise: Promise<TeamModeProjectionHandle | undefined> | undefined
    if (typeof scope.inject === 'function') {
      scope.inject(['sessionProjections'], (projScope) => {
        const registry = projScope.get('sessionProjections') as {
          register(definition: unknown): Promise<TeamModeProjectionHandle> | TeamModeProjectionHandle
        } | undefined
        if (registry === undefined) return
        selectionHandlePromise = Promise.resolve(registry.register(companyTeamModeSelectionDefinition))
          .catch((error: unknown) => {
            // intentional-fallback: projection unavailable falls back to teams.isEnabled
            log.warn(`company-pack: team-mode projection registration failed (${errorMessage(error)})`)
            return undefined
          })
      })
    }

    const onFn = Reflect.get(scope, 'on') as ((event: string, listener: (payload: AgentCreatedPayload) => Promise<void> | void) => unknown) | undefined
    onFn?.call(
      scope,
      'agent/created',
      async (payload: AgentCreatedPayload | undefined) => {
        if (payload === undefined) return
        const agent = payload.agent
        if (agent === undefined) return
        // 对齐 vendor `agent-team/src/index.ts`：仅 startup 阶段且非 subagent 的根会话可自动开 Team。
        if (payload.source !== 'startup') return
        if (
          agent.session?.header?.origin === 'subagent'
          || agent.session?.header?.origin === 'side'
          || agent.session?.header?.parentSession !== undefined
        ) return
        const preset = composedPresetOf(agent.ctx)
        if (preset === undefined || !isRoleId(preset)) return

        try {
          if (typeof teams.isEnabled === 'function' && teams.isEnabled(agent)) return
          // BUG-1094：sessionProjections 尚未就绪（异步注入竞态）时不得 fail-open 覆写用户显式 disabled。
          if (selectionHandlePromise === undefined) return
          const handle = await selectionHandlePromise
          if (handle !== undefined && agent.session !== undefined && handle.stateOf(agent.session).explicit) return
          await teams.setEnabled(agent, true, payload.signal)
        } catch (error) {
          if (payload.signal?.aborted) return
          log.warn(
            `company-pack: team-mode auto-enable skipped for preset=${preset} (${error instanceof Error ? error.message : String(error)})`,
          )
        }
      },
    )
  })
}
