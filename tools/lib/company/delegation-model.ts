/**
 * presets 委派面的可执行模型（RFC 2026-11-09）。
 *
 * 这是**期望的唯一源**：spec / dump smoke / 生成器都消费它，不得各自再写一份矩阵。
 * 运行期仍是自包含 YAML（DSH 无 patch 继承）；本文件只在构建/测试/观测面使用。
 *
 * 术语：
 * - capability：组合能做什么（spawn/fork/workflow/team/control/...）。
 * - channel：委派的传输方式；每条通道对 agentPreset/context/depth 的支持不同。
 * - composition：角色/archetype/capability/contract 的投影 → presets/<id>/agent.cordis.yml。
 * - contract：政策（公司教义）或引擎（DSH pin）规则；挂在 capability 上，不挂在角色散文里。
 *
 * 维护纪律：改模型 = 改期望；改 YAML 不同步 = 静态矩阵红。不要在这里写“实现细节的副本”；
 * 具体行仍以 YAML 为准，模型只声明“应该长什么样”。
 */

/** 当前随包发布的 preset（顺序 = 名册语义序；worker family / 质量环能力档是 support，不是公司角色）。 */
export const PRESET_IDS = [
  'ceo',
  'vp-eng',
  'vp-sales',
  'coo',
  'cfo',
  'cmo',
  'worker',
  'worker-researcher',
  'worker-orchestrator',
  'quality-loop-producer',
  'quality-loop-verifier',
]

/** 公司六角色（汇报线/在场板/培养面）；worker family 与质量环能力档都不在此列。 */
export const FULL_ROLE_IDS = ['ceo', 'vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo']

/** 非角色的委派子人格/执行手/能力档；进 support preset 门禁与 preset-smoke。 */
export const SUPPORT_PRESET_IDS = [
  'worker', 'worker-researcher', 'worker-orchestrator', 'quality-loop-producer', 'quality-loop-verifier',
]

/**
 * 四条通道的硬能力。`depth` 是语义标签，不是行上的数字：
 * - parent+1：spawn/fork 子代深度 = 父 + 1（vendor 语义）。
 * - parent+1 (branch activation)：workflow 分支本身也是 activation 子代；引擎无独立闸，行级 maxDepth 仍生效。
 * - parent+1 (member activation)：team 成员也是 activation 子代；继承 Lead 组合。
 */
export interface ChannelSpec {
  agentPreset: boolean
  inheritsParentContext: boolean | 'optional'
  context?: string
  depth: string
  nativeControl: string[]
  repoControl: string[]
}

export const CHANNELS = {
  spawn: {
    agentPreset: true,
    inheritsParentContext: false,
    depth: 'parent+1',
    // 0.2.2 统一原生具名控制面（delegation-control 已退役）。
    nativeControl: ['send_message', 'list_agents', 'wait_agent', 'interrupt_agent'],
    repoControl: [],
  },
  fork: {
    agentPreset: false,
    inheritsParentContext: true,
    depth: 'parent+1',
    nativeControl: ['send_message', 'list_agents', 'wait_agent', 'interrupt_agent'],
    repoControl: [],
  },
  workflow: {
    agentPreset: false,
    inheritsParentContext: false,
    // 分支本身是 startActivation(parent) 的子代：深度 = parent+1；workflow 引擎没有独立的闸。
    depth: 'parent+1 (branch activation)',
    // native 只有 run 返回值 / 后台 job；workflow_runs 是本仓补的 durable 视图。
    nativeControl: ['run return', 'job_output'],
    repoControl: ['workflow_runs'],
  },
  team: {
    agentPreset: false,
    // team 的上下文是可选的：fresh 默认；fork 才带 Lead 的已完成轮。别把它写成硬继承。
    inheritsParentContext: 'optional',
    context: 'fresh | fork (default fresh)',
    // teammate 也走 startActivation(root)：深度 = Lead+1；继承 Lead 组合。
    depth: 'parent+1 (member activation)',
    nativeControl: ['send_message', 'wait_agent', 'list_agents', 'interrupt_agent'],
    repoControl: [],
  },
} satisfies Record<string, ChannelSpec>

/**
 * worker family（不是“一个 worker”）。默认最窄 leaf；需要子层时显式升级。
 * `status`：implemented = 随包发布；当前没有 planned profile（worker-workflow no-go）。
 *
 * `fanOut` 是**声明策略**，不是硬闸（BUG-051）：worker/researcher 没有子代；
 * orchestrator 的件数由父代理 brief 决定，不承诺硬上限——preset 的 description/persona 不得写
 * “1–2 个 leaf”这类硬数字（spec 钉文案）；要硬上限得先有 vendor 的 per-tool child cap。
 */
export interface WorkerProfileSpec {
  label: string
  preset: string
  status: string
  channels: string[]
  depthBudget: number
  fanOut: { policy: string; hardMax?: number | null }
  capabilities: string[]
  contracts: string[]
  exposure: string
}

export const WORKER_PROFILES = {
  worker: {
    label: '执行手（内部）',
    preset: 'worker',
    status: 'implemented',
    channels: [],
    depthBudget: 0,
    fanOut: { policy: 'none' },
    capabilities: ['fs', 'bash', 'web', 'todo', 'compaction'],
    contracts: [],
    exposure: 'generic',
  },
  'worker-researcher': {
    label: '执行手（只读调研）',
    preset: 'worker-researcher',
    status: 'implemented',
    channels: [],
    depthBudget: 0,
    fanOut: { policy: 'none' },
    capabilities: ['fs-readonly', 'fs-search', 'web', 'todo'],
    contracts: [],
    exposure: 'named',
  },
  'worker-orchestrator': {
    label: '执行手（小工头）',
    preset: 'worker-orchestrator',
    status: 'implemented',
    channels: ['spawn'],
    depthBudget: 1,
    fanOut: { policy: 'parent-brief', hardMax: null },
    capabilities: ['fs', 'bash', 'web', 'todo', 'compaction', 'spawn'],
    contracts: ['engine.subagent'],
    exposure: 'generic',
  },
} satisfies Record<string, WorkerProfileSpec>

/**
 * 合同：两个 owner、两个生命周期。
 * - company：随公司委派教义变；共享 skill。
 * - dsh：随 vendor pin 变；capability-scoped prompt section。
 *
 * `status` 是**载体状态**，不是计划：
 * - `delivered`：载体已随包发布；`carrierPath` 必须指向真实文件（spec 查存在）。
 * - `merged`：没有独立载体，规则并入 `mergedInto` 指向的合同（避免第二份散文）。
 * - `planned`：载体未落；只允许在卡/RFC 里声明，随包里不应出现（spec 查红）。
 */
export interface ContractSpec {
  owner: string
  carrier: string
  carrierPath?: string
  section?: string
  scopeChannels: string[]
  status: string
  mergedInto?: string
}

export const CONTRACTS = {
  'policy.delegation': {
    owner: 'company',
    carrier: 'skill',
    carrierPath: 'packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md',
    scopeChannels: ['spawn', 'fork', 'workflow', 'team'],
    status: 'delivered',
  },
  'engine.workflow': {
    owner: 'dsh',
    carrier: 'section',
    carrierPath: 'packages/company-pack/content/contracts/workflow.md',
    section: 'company:workflow-contract',
    scopeChannels: ['workflow'],
    status: 'delivered',
  },
  'engine.subagent': {
    owner: 'dsh',
    carrier: 'inline',
    scopeChannels: ['spawn', 'fork'],
    // 没有独立 section：引擎规则住在自治 policy skill 与工具描述里（2026-11-09 收口，别另起散文）。
    status: 'merged',
    mergedInto: 'policy.delegation',
  },
} satisfies Record<string, ContractSpec>

/**
 * 每个 preset 的期望组合。
 *
 * 字段：
 * - archetype：lead / full / worker / support。
 *   `support` = 非角色的能力档（质量环的 producer / verifier）：有方法槽与流程 skill，
 *   但没有任何委派面（不是 worker family 的 leaf 执行手）。
 * - teamLeadWhenRoot：preset 级期望——这个 preset 作为根会话时是不是 Team Lead（full role 都是；leaf/worker/support 不是）。
 *   运行时任何 root 都是 Lead，注入侧必须用 membership/parentSession 判，不能只看这个字段。
 * - genericSpawn：是否有通用 `subagent` 行（toolName = subagent）。
 * - workerProfile：当前已钉的 worker profile；null = 无通用 spawn（如 CEO / support）。
 * - targetWorkerProfile：目标 profile（长期）；5 位非 CEO 高管已全部钉 worker。
 * - channels：组合能开的通道（team 由 teamLeadWhenRoot 推导，不在 YAML 行里）。
 * - namedDelegates：命名委托行的 toolName。
 * - depthRows：toolName → 行上 maxDepth（'default' = 省略，读 Host 默认 1）。
 * - control：是否有 subagent 控制行（CEO 没有：根/团队被 shadow，是死行）。
 * - workflow：是否有 workflow 两行（当前只有 vp-eng）。
 * - contracts：该组合需要的合同。
 */
export interface CompositionSpec {
  archetype: string
  teamLeadWhenRoot: boolean
  genericSpawn: boolean
  workerProfile: string | null
  targetWorkerProfile: string | null
  allowedWorkerProfiles?: string[]
  channels: string[]
  namedDelegates: string[]
  namedProfiles?: Record<string, string>
  depthRows: Record<string, number | string>
  control: boolean
  workflow: boolean
  contracts: string[]
}

const leafExecutiveCapabilities = (): CompositionSpec => ({
  archetype: 'full',
  teamLeadWhenRoot: true,
  genericSpawn: true,
  workerProfile: 'worker',
  targetWorkerProfile: 'worker',
  channels: ['spawn', 'fork', 'team'],
  namedDelegates: [],
  depthRows: { subagent: 2, subagent_fork: 2 },
  control: true,
  workflow: false,
  contracts: ['policy.delegation', 'engine.subagent'],
})

/** 按角色声明可组合委派能力真值表。 */
export const COMPOSITIONS = {
  ceo: {
    archetype: 'lead',
    teamLeadWhenRoot: true,
    genericSpawn: false,
    workerProfile: null,
    targetWorkerProfile: null,
    channels: ['spawn', 'team'],
    namedDelegates: ['subagent_research', 'vp_eng', 'vp_sales', 'vp_cmo', 'coo', 'cfo'],
    namedProfiles: {
      subagent_research: 'worker-researcher',
      vp_eng: 'vp-eng',
      vp_sales: 'vp-sales',
      vp_cmo: 'cmo',
      coo: 'coo',
      cfo: 'cfo',
    },
    depthRows: {
      subagent_research: 'default',
      vp_eng: 1,
      vp_sales: 1,
      vp_cmo: 1,
      coo: 1,
      cfo: 1,
    },
    control: true,
    workflow: false,
    contracts: ['policy.delegation', 'engine.subagent'],
  },
  'vp-eng': {
    archetype: 'full',
    teamLeadWhenRoot: true,
    genericSpawn: true,
    workerProfile: 'worker',
    targetWorkerProfile: 'worker',
    allowedWorkerProfiles: ['worker', 'worker-orchestrator'],
    channels: ['spawn', 'fork', 'workflow', 'team'],
    // 质量环两条命名行（produce / verify）：独立上下文 + 独立工具面才叫"验的人不是做的人"；
    // 深度 2 = 团队成员（depth 1）起的 child 落 2，CEO 命名 vp_eng child 时同样成立。
    namedDelegates: ['quality_loop_produce', 'quality_loop_verify', 'vp_cmo'],
    namedProfiles: {
      quality_loop_produce: 'quality-loop-producer',
      quality_loop_verify: 'quality-loop-verifier',
      vp_cmo: 'cmo',
    },
    depthRows: {
      subagent: 3,
      subagent_fork: 3,
      quality_loop_produce: 2,
      quality_loop_verify: 2,
      vp_cmo: 2,
    },
    control: true,
    workflow: true,
    contracts: ['policy.delegation', 'engine.workflow', 'engine.subagent'],
  },
  'vp-sales': leafExecutiveCapabilities(),
  coo: leafExecutiveCapabilities(),
  cfo: leafExecutiveCapabilities(),
  cmo: leafExecutiveCapabilities(),
  'worker-orchestrator': {
    archetype: 'worker',
    teamLeadWhenRoot: false,
    genericSpawn: true,
    workerProfile: 'worker',
    targetWorkerProfile: null,
    channels: ['spawn'],
    namedDelegates: [],
    depthRows: { subagent: 3 },
    control: false,
    workflow: false,
    // 小工头的 1–2 个 leaf / 不组队 / 不问用户由 persona 本地承载；不挂共享 delegation skill。
    contracts: ['engine.subagent'],
  },
  'worker-researcher': {
    archetype: 'worker',
    teamLeadWhenRoot: false,
    genericSpawn: false,
    workerProfile: null,
    targetWorkerProfile: null,
    channels: [],
    namedDelegates: [],
    depthRows: {},
    control: false,
    workflow: false,
    contracts: [],
  },
  worker: {
    archetype: 'worker',
    teamLeadWhenRoot: false,
    genericSpawn: false,
    workerProfile: null,
    targetWorkerProfile: null,
    channels: [],
    namedDelegates: [],
    depthRows: {},
    control: false,
    workflow: false,
    contracts: [],
  },
  // ── 质量环能力档（2026-11-10）：只由 VP-Eng 的 quality_loop_produce / quality_loop_verify 命名行点名，
  //    不暴露给通用 subagent。同一个 `quality-loop-` 前缀 = 一套东西，人按前缀就找齐。 ──
  'quality-loop-producer': {
    archetype: 'support',
    teamLeadWhenRoot: false,
    genericSpawn: false,
    workerProfile: null,
    targetWorkerProfile: null,
    channels: [],
    namedDelegates: [],
    depthRows: {},
    control: false,
    workflow: false,
    // 方法不在 preset 里（任务书点名 <pack>@<version>）；流程 = _shared/skills/quality-loop。
    contracts: [],
  },
  'quality-loop-verifier': {
    archetype: 'support',
    teamLeadWhenRoot: false,
    genericSpawn: false,
    workerProfile: null,
    targetWorkerProfile: null,
    channels: [],
    namedDelegates: [],
    depthRows: {},
    control: false,
    workflow: false,
    contracts: [],
  },
} satisfies Record<string, CompositionSpec>

/**
 * 重试合同：可见、有界、按幂等性判断；不做静默自动重试。
 *
 * - subagent 的 `SubagentResult.stopReason`：completed / aborted / error / max-tokens / refusal。
 * - durable terminal（重启/丢失）：interrupted / lost（来自 list_subagents / workflow_runs）。
 * - 只有 error / interrupted / lost 在幂等任务上重试；refusal / aborted / completed 不重试；
 *   max-tokens 不自动重试（要缩任务、提预算或换模型，交给人/父代理）。
 * - workflow 是“必须可重试/可聚合”的可靠通道；subagent 是 best-effort。
 */
export interface RetryPolicySpec {
  maxAttempts: number
  retryable: (string | null)[]
  noRetry: string[]
  idempotentOnly: boolean
  runtimeTool?: string
  childPreset?: string
  depth?: string
  depthDenial?: string
  visibility: string[]
  reliableAlternative: string | null
}

export const RETRY = {
  subagent: {
    maxAttempts: 2,
    retryable: ['error', 'interrupted', 'lost'],
    noRetry: ['completed', 'aborted', 'refusal', 'max-tokens'],
    idempotentOnly: true,
    runtimeTool: 'subagent_retry',
    // 注册面 = full role 且有通用 `subagent` 行；深度 = **同一行**的 maxDepth（不另立一份预算）。
    // 唯一投影函数 = retrySurface()；host 运行时表 SUBAGENT_RETRY_SURFACE 由 spec 钉同源。
    childPreset: 'worker',
    depth: 'caller-generic-subagent-row',
    // 调用前拒绝的 stopReason（不是 subagent 终态；不进 noRetry 分类）。
    depthDenial: 'depth-exceeded',
    visibility: ['attempt label', 'list_agents / subagentCatalog', 'graph terminal'],
    reliableAlternative: 'workflow',
  },
  workflow: {
    maxAttempts: 2,
    retryable: ['error', 'null', 'lost'],
    noRetry: ['completed', 'aborted', 'refusal'],
    idempotentOnly: true,
    visibility: ['attempt label', 'workflow_runs', 'graph terminal'],
    reliableAlternative: null,
  },
} satisfies Record<string, RetryPolicySpec>

const CHANNEL_MAP: Record<string, ChannelSpec> = CHANNELS
const PROFILE_MAP: Record<string, WorkerProfileSpec> = WORKER_PROFILES
const CONTRACT_MAP: Record<string, ContractSpec> = CONTRACTS
const COMPOSITION_MAP: Record<string, CompositionSpec> = COMPOSITIONS
const RETRY_MAP: Record<string, RetryPolicySpec> = RETRY

/**
 * `subagent_retry` 的注册面与逐 preset 深度预算（唯一期望源）。
 *
 * 注册面 = **full role 里有通用 `subagent` 行**的 preset（CEO 是 lead、worker family 是执行手，
 * 都不挂 retry）；深度就是那一行的 `maxDepth`。这样“普通 spawn 能到多深”和“retry 能到多深”
 * 永远是同一个数——不另立第二份预算。
 * @returns `{ childPreset, presets }`；`presets` 是 preset id → 允许的**子代绝对深度**。
 */
export function retrySurface(): { childPreset: string; presets: Record<string, number> } {
  const presets: Record<string, number> = {}
  for (const [id, spec] of Object.entries(COMPOSITION_MAP)) {
    const depth = spec.depthRows.subagent
    if (spec.archetype === 'full' && typeof depth === 'number') presets[id] = depth
  }
  return { childPreset: RETRY.subagent.childPreset, presets }
}

/**
 * 纯决策：这一次失败该不该重试。只回答“允许”，不启动任何东西。
 */
export function retryDecision(
  channel: string,
  terminal: string | null,
  attempt: number,
  idempotent: boolean,
): { retry: boolean; reason: string } {
  const policy = RETRY_MAP[channel]
  if (policy === undefined) return { retry: false, reason: `unknown channel ${channel}` }
  if (!idempotent) return { retry: false, reason: 'non-idempotent' }
  if (attempt >= policy.maxAttempts) return { retry: false, reason: 'exhausted' }
  if (policy.retryable.includes(terminal)) return { retry: true, reason: `retryable ${String(terminal)}` }
  return { retry: false, reason: `not retryable ${String(terminal)}` }
}

/**
 * 不注入公司手册的 preset（唯一期望源）。
 *
 * 边界按 **是否为公司角色** 派生，不按 ID 白名单：worker family 与质量环能力档都不是公司角色
 * （前者按 brief 执行，后者按任务书 + 外部方法产出/复核），角色/汇报线/编制手册对它们是 token 税与人格矛盾。
 * 新增非角色 preset 自动继承，不再需要人记得把它加进某个列表（BUG-047 的失败类；
 * 2026-11-10 加 producer/verifier 时正是靠这条派生没有漏）。
 * @returns 非公司角色的 preset id（顺序 = PRESET_IDS）。
 */
export function handbookSkipPresets(): string[] {
  return PRESET_IDS.filter(id => !FULL_ROLE_IDS.includes(id))
}

/** 一个 preset 的 YAML 相对路径（仓库根起）。 */
export function presetPath(id: string): string {
  return `packages/company-pack/presets/${id}/agent.cordis.yml`
}

/** 取一个组合；未知 id 直接抛，避免 spec 静默跳过。 */
export function composition(id: string): CompositionSpec {
  const found = COMPOSITION_MAP[id]
  if (found === undefined) throw new Error(`delegation-model: unknown preset ${id}`)
  return found
}

/** 是否 full role（汇报线六角色）。 */
export function isFullRole(id: string): boolean {
  return FULL_ROLE_IDS.includes(id)
}

/** 是否已实现的 worker profile。 */
export function implementedWorkerProfiles(): string[] {
  return Object.entries(PROFILE_MAP)
    .filter(([, profile]) => profile.status === 'implemented')
    .map(([id]) => id)
}

/** 模型的内部一致性检查；spec 与 smoke 都可调用（纯函数，无 I/O）。 */
export function modelProblems(): string[] {
  const problems: string[] = []
  for (const id of PRESET_IDS) {
    if (COMPOSITION_MAP[id] === undefined) problems.push(`PRESET_IDS 含 ${id}，但 COMPOSITIONS 没有`)
  }
  for (const id of Object.keys(COMPOSITION_MAP)) {
    if (!PRESET_IDS.includes(id)) problems.push(`COMPOSITIONS 含 ${id}，但 PRESET_IDS 没有`)
  }
  for (const [id, spec] of Object.entries(COMPOSITION_MAP)) {
    if (!['lead', 'full', 'worker', 'support'].includes(spec.archetype)) problems.push(`${id}: 未知 archetype ${spec.archetype}`)
    for (const [tool, preset] of Object.entries(spec.namedProfiles ?? {})) {
      if (!PRESET_IDS.includes(preset)) problems.push(`${id}: namedProfiles.${tool} 指向未知 preset ${preset}`)
    }
    for (const channel of spec.channels) {
      if (CHANNEL_MAP[channel] === undefined) problems.push(`${id}: 未知通道 ${channel}`)
    }
    for (const contract of spec.contracts) {
      if (CONTRACT_MAP[contract] === undefined) problems.push(`${id}: 未知合同 ${contract}`)
    }
    if (spec.workerProfile !== null && PROFILE_MAP[spec.workerProfile] === undefined) {
      problems.push(`${id}: 未知 worker profile ${spec.workerProfile}`)
    }
    if (spec.targetWorkerProfile !== null && PROFILE_MAP[spec.targetWorkerProfile] === undefined) {
      problems.push(`${id}: 未知 target worker profile ${spec.targetWorkerProfile}`)
    }
    if (spec.workerProfile !== null && spec.targetWorkerProfile !== null
      && spec.workerProfile !== spec.targetWorkerProfile) {
      problems.push(`${id}: 当前 worker profile 与目标不一致（${spec.workerProfile} vs ${spec.targetWorkerProfile}）`)
    }
  }
  for (const [id, profile] of Object.entries(PROFILE_MAP)) {
    for (const channel of profile.channels) {
      if (CHANNEL_MAP[channel] === undefined) problems.push(`worker profile ${id}: 未知通道 ${channel}`)
    }
    for (const contract of profile.contracts) {
      if (CONTRACT_MAP[contract] === undefined) problems.push(`worker profile ${id}: 未知合同 ${contract}`)
    }
    const fanOut = profile.fanOut
    if (!['none', 'parent-brief'].includes(fanOut.policy)) {
      problems.push(`worker profile ${id}: 未知 fanOut 策略 ${fanOut.policy}`)
    }
    if (fanOut.policy === 'parent-brief' && fanOut.hardMax !== null) {
      problems.push(`worker profile ${id}: parent-brief 必须 hardMax=null（没有硬闸就别声明数字）`)
    }
  }
  for (const [id, contract] of Object.entries(CONTRACT_MAP)) {
    for (const channel of contract.scopeChannels) {
      if (CHANNEL_MAP[channel] === undefined) problems.push(`合同 ${id}: 未知作用域通道 ${channel}`)
    }
    if (!['delivered', 'merged', 'planned'].includes(contract.status)) {
      problems.push(`合同 ${id}: 未知载体状态 ${contract.status}`)
    }
    if (contract.status === 'delivered' && typeof contract.carrierPath !== 'string') {
      problems.push(`合同 ${id}: delivered 缺 carrierPath`)
    }
    if (contract.status === 'merged'
      && (typeof contract.mergedInto !== 'string' || CONTRACT_MAP[contract.mergedInto] === undefined)) {
      problems.push(`合同 ${id}: merged 缺合法的 mergedInto`)
    }
  }
  const surface = retrySurface()
  if (PROFILE_MAP[surface.childPreset] === undefined) {
    problems.push(`retry childPreset 指向未知 worker profile ${surface.childPreset}`)
  }
  for (const [preset, depth] of Object.entries(surface.presets)) {
    if (COMPOSITION_MAP[preset]?.depthRows.subagent !== depth) {
      problems.push(`retry ${preset}: 深度 ${depth} 与通用 subagent 行不一致`)
    }
  }
  for (const [id, spec] of Object.entries(COMPOSITION_MAP)) {
    if (spec.archetype === 'full' && typeof spec.depthRows.subagent === 'number'
      && surface.presets[id] === undefined) {
      problems.push(`retry ${id}: full role 有通用 subagent 行却不在注册面`)
    }
  }
  return problems
}
