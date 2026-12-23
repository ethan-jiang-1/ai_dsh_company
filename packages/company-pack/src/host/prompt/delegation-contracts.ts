/**
 * 能力域委派政策注入：capability header + 通道 section，只给这个 Agent 真有的通道（DSH 0.2.2）。
 *
 * 为什么用动态 `text: ({ agent, scope, toolSet }) => ...` 回调：
 * DSH 0.2.2 下 `tool-agent-team` 在全局层条件暴露，公司高管的 `team/mode` 由
 * `registerCompanyTeamMode` 在 `agent/created` 异步开启；静态在 `agent/created` 同步求值会受监听
 * 顺序竞态影响。动态回调在每次 prompt 装配时读取真实 `delegationSeatOf` 与 `toolSet`，
 * 与上游 `tool-agent-team` 写法完全一致。
 *
 * 通道集合：`spawn` / `fork` / `workflow` / `team` / `retry`（0.2.2 已取消 `spawn_teammate` 与
 * `team-spawn` 通道，命名 VP 工具 + 共享任务板合流）。
 *
 * 内容源 = `content/contracts/delegation/<channel>.md`；workflow 引擎事实仍住
 * `content/contracts/workflow.md`（由 registerWorkflowContract 单独注入）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { readHostTextStrict } from '../fs/safe-file.ts'
import { join } from 'node:path'
import { scopeOf } from '@deepseek-ai/dsh-scope'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { delegationCapabilitiesOf } from '../../lib/delegation/delegation-capabilities.ts'
import { delegationSeatOf } from '../delegation/seat.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'
import { composedPresetOf } from './handbook.ts'

export const DELEGATION_HEADER_SECTION = 'company:delegation-capabilities'
/** support 座位在 Team 树下的纠正段：vendor team:policy 不授予本座位任务板权限（BUG-076 / D2-Host）。 */
export const DELEGATION_SEAT_SECTION = 'company:delegation-seat'
export const DELEGATION_SECTION_PREFIX = 'company:delegation-'

const CHANNELS = ['spawn', 'fork', 'workflow', 'team', 'retry'] as const
type Channel = (typeof CHANNELS)[number]

const FILES: Readonly<Record<Channel, string>> = {
  spawn: 'spawn.md',
  fork: 'fork.md',
  workflow: 'workflow.md',
  team: 'team.md',
  retry: 'retry.md',
}

const LABELS: Readonly<Record<Channel, string>> = {
  spawn: 'spawn',
  fork: 'fork',
  workflow: 'workflow',
  team: 'team collaboration',
  retry: 'retry',
}

interface ToolsLike {
  get(name: string, scope?: object, toolSet?: unknown): unknown
}

interface AgentLike {
  readonly ctx: Context
  readonly session?: { readonly header?: { readonly parentSession?: string } }
}

interface PromptRenderArgs {
  readonly agent?: AgentLike
  readonly scope?: object
  readonly toolSet?: unknown
}

interface SectionTexts {
  readonly header: string
  readonly channels: Readonly<Partial<Record<Channel, string>>>
}

/** 工具是否在这个 scope 的真实工具面里；scope 不可用/服务缺席时 false。 */
function hasTool(scope: Context, name: string, renderScope?: object, toolSet?: unknown): boolean {
  const tools = scope.get('tools') as ToolsLike | undefined
  if (tools === undefined) return false
  try {
    return tools.get(name, renderScope ?? scopeOf(scope), toolSet) !== undefined
  } catch {
    return false
  }
}

/**
 * support 座位在 Team 树内的模型可见纠正：vendor 的 `team:policy` 不授予本座位任务板权限。
 * @param preset - 当前 support preset（只用于点名）。
 * @returns 一段纠正文本。
 */
export function supportSeatNote(preset: string | undefined): string {
  const named = preset === undefined ? '' : ` (preset "${preset}")`
  return 'Company delegation · seat note\n\n'
    + `This session is a support capability seat${named}, not a company role. `
    + 'The Agent Teams policy text installed by the runtime does not grant this seat shared task-board authority. '
    + 'team_task_create, team_task_list, team_task_get, and team_task_update are not available here: calls are refused. '
    + 'Do the work in this session or return the result; do not retry.'
}

/**
 * 生成 capability header；没有可用通道返回 undefined（不注入空 header）。
 * @param available - 本 Agent 实际可用的通道。
 * @returns 模型可见的一行能力头。
 */
export function buildCapabilityHeader(available: Readonly<Record<Channel, boolean>>): string | undefined {
  const names = CHANNELS.filter(channel => available[channel]).map(channel => LABELS[channel])
  if (names.length === 0) return undefined
  return 'Company delegation · this session\n\n'
    + `Available channels: ${names.join(', ')}.\n`
    + 'Channels not listed are not available to this seat: do not call them, and do not ask downstream to try. '
    + 'A tool can still appear in your tool list when it is installed for the session but not enabled for your seat; calling it is refused. '
    + 'Dispatched children report back by completion notice: do not poll with bash/sleep, and do not use wait_agent expecting task-board changes to wake it. End the turn and let the notice start a new turn. '
    + 'The policy section for each available channel follows.'
}

/**
 * 读全部通道内容；任何一段缺失都跳过整组注入（打包错误 fail-safe，不注入半套政策）。
 * @param contentDir - pack 的 `content/`。
 * @returns 通道文本；缺失时 undefined。
 */
export function readDelegationSections(contentDir: string): SectionTexts | undefined {
  const channels: Partial<Record<Channel, string>> = {}
  for (const channel of CHANNELS) {
    try {
      channels[channel] = readHostTextStrict(join(contentDir, 'contracts', 'delegation', FILES[channel]))
    } catch {
      return undefined
    }
  }
  return {
    header: '', // header 是生成的，不来自文件；保留字段让类型统一
    channels,
  }
}

function resolveAvailableChannels(
  scope: Context,
  agent: AgentLike,
  render?: PromptRenderArgs,
): {
  readonly preset: string | undefined
  readonly seat: ReturnType<typeof delegationSeatOf>
  readonly available: Record<Channel, boolean>
} {
  const liveAgent = render?.agent ?? agent
  const preset = composedPresetOf(scope) ?? composedPresetOf(liveAgent.ctx)
  const seat = delegationSeatOf(liveAgent, preset)
  const caps = delegationCapabilitiesOf(preset)
  const available: Record<Channel, boolean> = {
    spawn: caps?.spawn === true && seat.canStartChild,
    fork: caps?.fork === true && seat.canStartChild && hasTool(scope, 'subagent_fork', render?.scope, render?.toolSet),
    workflow: caps?.workflow === true && hasTool(scope, 'workflow', render?.scope, render?.toolSet),
    team: seat.teamCollaborate && hasTool(scope, 'team_task_list', render?.scope, render?.toolSet),
    retry: caps?.retry === true && seat.canStartChild,
  }
  return { preset, seat, available }
}

/**
 * 注册 per-agent 的动态 capability header + channel sections。
 * @param ctx - Host 上下文。
 * @param contentDir - pack 的 `content/`。
 */
function warnContracts(ctx: { readonly logger?: { readonly warn?: (msg: string) => void } }, message: string): void {
  ctx.logger?.warn?.(message)
}

export function registerDelegationContracts(ctx: Context, contentDir: string): void {
  const texts = readDelegationSections(contentDir)
  if (texts === undefined) {
    warnContracts(ctx, 'company-pack：delegation 政策段缺失，跳过注入（检查 content/contracts/delegation/ 五段）')
    return
  }
  injectEachAgent<AgentLike>(ctx, ['systemPrompt', 'tools'], (scope, agent) => {
    const initialPreset = composedPresetOf(scope) ?? composedPresetOf(agent.ctx)
    // BUG-470：显式非公司 preset（如 `standard`）完全不注册任何 `company:delegation-*` section。
    if (initialPreset !== undefined && !isRoleId(initialPreset) && !isSupportPreset(initialPreset)) return
    scope.systemPrompt.section({
      name: DELEGATION_SEAT_SECTION,
      order: scope.systemPrompt.getSectionOrder('TEAM_POLICY') + 1,
      text: (render) => {
        const { preset, seat } = resolveAvailableChannels(scope, agent, render)
        return seat.support && seat.teamRole !== undefined ? supportSeatNote(preset) : ''
      },
      interpolate: false,
    })
    const base = scope.systemPrompt.getSectionOrder('TOOL_SUBAGENT') - 10
    scope.systemPrompt.section({
      name: DELEGATION_HEADER_SECTION,
      order: base,
      text: (render) => {
        const { available } = resolveAvailableChannels(scope, agent, render)
        return buildCapabilityHeader(available) ?? ''
      },
      interpolate: false,
    })
    CHANNELS.forEach((channel, index) => {
      const channelText = texts.channels[channel]
      if (channelText === undefined) return
      scope.systemPrompt.section({
        name: `${DELEGATION_SECTION_PREFIX}${channel}`,
        order: base + index + 1,
        text: (render) => {
          const { available } = resolveAvailableChannels(scope, agent, render)
          return available[channel] ? channelText : ''
        },
        interpolate: false,
      })
    })
  })
}
