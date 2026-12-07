/**
 * 官方团队工具名（`vendor/dsh/packages/experimental/tool-agent-team/src/index.ts`）——
 * `tool.call.toolview` 的 keyed key，必须与 wire 工具名逐字一致。
 */
export const TEAM_TOOL_KEYS = [
  'spawn_teammate',
  'send_message',
  'list_agents',
  'wait_agent',
  'interrupt_agent',
  'team_task_create',
  'team_task_list',
  'team_task_get',
  'team_task_update',
] as const

/** 底层轮询/读取类团队工具：采用 24px 原生 DisclosureRow 轻行，不以厚卡片淹没高管决策流。 */
export const QUIET_TEAM_TOOL_KEYS: ReadonlySet<string> = new Set([
  'list_agents',
  'wait_agent',
  'team_task_list',
  'team_task_get',
])
