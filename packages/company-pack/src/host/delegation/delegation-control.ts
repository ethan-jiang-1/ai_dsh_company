/**
 * `list_subagents` / `send_to_subagent`：根会话（Team Lead）够到自己 subagent child 的控制面。
 *
 * 为什么存在（BUG-037/041 的真修，2026-11-08）：`tool-agent-team` 会按成员身份把
 * `send_message` / `list_agents` **按同名 shadow 成团队版**，而任何没有 parentSession 的
 * 根会话必是 Lead ⇒ 根门拿不到全局控制名，够不到自己起的 subagent child（R3/M2/R14 实测）。
 * 团队版问题在 vendor；本仓能做的是**换一个不被 shadow 的名字**，把官方
 * `ctx.subagents.sendMessage()` 与父会话自己的 durable catalog 暴露给模型（不是平行实现）。
 *
 * 数据来源（层契约，BUG-042）：父会话 `session.ownEvents()` 里的 `subagent/catalog`（父拥有的
 * durable 事件，宿主重启后随会话重放）；**终态**用 root 可用的 `sessionPersistence.open(id,'read')`
 * 读 child durable 日志的最后一个 `turn/end`——**不用** `sessionQuery`（它在本 package 的
 * `isolate: { sessionQuery: true }` 组内，host 工具拿不到；2026-11-08 实测）。状态只读 live
 * Agent registry：`running` / `inactive`；**身份**用 `agentTeams.tryMembership/listMembers`（teammate vs
 * subagent + 寻址：team 名 / session id）。**引擎身份**（preset / 委派深度）来自同一次
 * `sessionPersistence.open()` 的 durable header（BUG-046）：`agentPreset` / `delegationDepth`
 * 读不到时输出 `unavailable`（可见降级，不默认 worker/0）。承诺字段不静默省略：读不到时输出
 * `lastTurnEnd: 'unavailable'`。工具是 **per-agent 安装**的：support（worker family/质量环）不装，
 * teammate 只在有通用 child 通道时装，root Lead/命名 child/未知 preset 保留（BUG-052/078）。
 * 已知边界：只给 reason.kind（如 `interrupted`），
 * 不给错过的通知内容。
 *
 * 退役条件：上游让根会话拿到全局控制名（team shadow 修复）后，本工具删除；
 * 检测锚点 = `tests/host/delegation/delegation-control.spec.ts` 与台账 `[CT-LIFE]`。
 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'
import { delegationSeatOf } from './seat.ts'
import { companyLogger, recordCompanySessionTrace } from '../logging/host-observability.ts'

/** 父会话 durable catalog 里的 `subagent/catalog` 事件（只取本模块用到的字段）。 */
interface CatalogEvent {
  type: 'subagent/catalog'
  data: {
    childId: string
    childCreatedAt?: number
    label?: string
    mode?: string
  }
}

/** 本模块真正用到的服务面；类型不引 vendor 子包，避免把 pack 的 peer 依赖面扩大。 */
interface AgentsLike {
  get(id: string): { status?: string } | undefined
}

interface SubagentsLike {
  sendMessage(
    sender: unknown,
    targetId: string,
    content: Array<{ type: 'text'; text: string }>,
    options: { signal?: AbortSignal },
  ): Promise<string>
}

interface SessionLike {
  id: string
  ownEvents(): readonly { type: string; data: unknown }[]
  header?: { readonly parentSession?: string; readonly delegationDepth?: number }
}

interface AgentLike {
  readonly ctx: Context
  session: SessionLike
}

/** 受控 scope 的 tools 面（per-agent 安装；与 `subagent-retry` 同模式）。 */
interface ToolsLike {
  register(tool: unknown): () => void
}

interface ToolScopeLike {
  readonly tools?: ToolsLike
  effect(callback: () => () => void): void
}

interface TeamMemberLike {
  id: string
  name: string
  role: string
}

interface AgentTeamsLike {
  tryMembership(agent: unknown): unknown
  listMembers(agent: unknown): TeamMemberLike[]
}

/** 一条 child 的身份：teammate 按 team 名寻址，subagent 按 session id 寻址。 */
export interface ChildIdentity {
  role: 'teammate' | 'subagent'
  address: string
}

/** 一条模型可见 child 行。 */
export interface SubagentRow {
  id: string
  label: string
  mode: string
  status: 'running' | 'inactive'
  /** teammate（team 名册成员）或普通 subagent child。 */
  role: 'teammate' | 'subagent'
  /** 寻址：teammate 用 team 名，subagent 用 session id。 */
  address: string
  /** 子会话 durable 日志里最后一个 `turn/end` 的 reason.kind；读不到时为 `unavailable`（可见降级）。 */
  lastTurnEnd: string
  /** `unavailable` 时的短原因（错误 code 或截断 message），供模型/日志判断下一步。 */
  lastTurnEndDetail?: string
  /**
   * 子会话 durable header 的 `agentPreset`（引擎实际生效的组合，不是 child 自述）。
   * 读不到时为 `unavailable`——不默认成 `worker`（BUG-046）。
   */
  agentPreset: string
  /**
   * 子会话 durable header 的 `delegationDepth`（十进制字符串，例 `"3"`）。
   * 读不到时为 `unavailable`——不默认成 0（BUG-046）。
   */
  delegationDepth: string
  /** 身份字段读不到时的短原因（与 `lastTurnEndDetail` 同一次 durable 读失败）。 */
  identityDetail?: string
}

/** `sessionPersistence` 的只读一面（root 服务；base 挂 JSONL，agent-loop/team 同款用法）。 */
interface PersistedHandleLike {
  /** durable header：引擎在 child 创建时写入的 preset 与委派深度。 */
  readonly header?: {
    readonly agentPreset?: string
    readonly delegationDepth?: number
  }
  read(from: number, to?: number, options?: { signal?: AbortSignal }): Promise<{ events: readonly { type: string; data: unknown }[] }>
  close(): Promise<void>
}

interface SessionPersistenceLike {
  open(id: string, access: 'read', options?: { signal?: AbortSignal }): Promise<PersistedHandleLike>
}

/** Durable turn shape: a recorded terminal, an open turn, or no turn at all. */
export interface ChildTurnState {
  terminal?: string
  openTurn: boolean
  sawTurn: boolean
  /** durable header 的 preset id；header 缺字段时省略（调用方降级为 unavailable）。 */
  agentPreset?: string
  /** durable header 的委派深度；header 缺字段时省略。 */
  delegationDepth?: number
}

/**
 * Classify a child's durable log by its last turn boundary.
 * An open turn (turn/start without a later turn/end) on an inactive child is the
 * durable signature of a host kill: the engine never got to write a terminal.
 * @param events - the child session's raw event log.
 * @returns the last terminal kind, or the open/no-turn shape.
 */
export function childTurnState(events: readonly { type: string; data: unknown; seq?: number }[]): ChildTurnState {
  let lastStart = -1
  let lastEnd: { seq: number; kind?: string } | undefined
  let sawTurn = false
  for (const [index, event] of events.entries()) {
    const seq = typeof event.seq === 'number' ? event.seq : index
    if (event.type === 'turn/start') {
      sawTurn = true
      lastStart = seq
    } else if (event.type === 'turn/end') {
      sawTurn = true
      const reason = (event.data as { reason?: { kind?: unknown } } | undefined)?.reason
      lastEnd = { seq, ...typeof reason?.kind === 'string' ? { kind: reason.kind } : {} }
    }
  }
  if (!sawTurn) return { openTurn: false, sawTurn: false }
  if (lastEnd !== undefined && lastEnd.seq > lastStart) {
    return { openTurn: false, sawTurn: true, ...lastEnd.kind === undefined ? {} : { terminal: lastEnd.kind } }
  }
  return { openTurn: true, sawTurn: true }
}

/**
 * Last `turn/end` reason kind from a child's durable event log.
 * Pure: the spec pins the exact value the model sees after a host restart.
 * @param events - the child session's raw event log.
 * @returns `data.reason.kind` of the last turn/end, or undefined when absent/malformed.
 */
export function terminalOf(events: readonly { type: string; data: unknown }[]): string | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type !== 'turn/end') continue
    const reason = (event.data as { reason?: { kind?: unknown } } | undefined)?.reason
    return typeof reason?.kind === 'string' ? reason.kind : undefined
  }
  return undefined
}

/** Short, model-readable reason for a degraded durable read. */
function readErrorDetail(error: unknown): string {
  const code = (error as { code?: unknown } | undefined)?.code
  if (typeof code === 'string' && code !== '') return code
  const message = error instanceof Error ? error.message : String(error)
  return message.slice(0, 120)
}

/**
 * Read one child's last `turn/end` reason through the root-available durable persistence.
 * Throws when the session cannot be opened/read; the caller maps that to a visible `unavailable`.
 * @param persistence - the session persistence service (root; not the isolated sessionQuery).
 * @param id - the child session id from the parent catalog.
 * @param signal - optional cancellation for open/read.
 * @returns the last turn/end reason kind, or undefined when the log has no turn/end.
 */
export async function readChildTurnState(
  persistence: SessionPersistenceLike,
  id: string,
  signal?: AbortSignal,
): Promise<ChildTurnState> {
  const handle = await persistence.open(id, 'read', signal === undefined ? undefined : { signal })
  try {
    const { events } = await handle.read(0, undefined, signal === undefined ? undefined : { signal })
    const state = childTurnState(events)
    // 同一次 open 顺带读 durable header：preset/depth 是引擎写入的事实，不需要第二次 IO。
    const preset = handle.header?.agentPreset
    const depth = handle.header?.delegationDepth
    return {
      ...state,
      ...(typeof preset === 'string' && preset !== '' ? { agentPreset: preset } : {}),
      ...(typeof depth === 'number' && Number.isSafeInteger(depth) && depth >= 0 ? { delegationDepth: depth } : {}),
    }
  } finally {
    await handle.close()
  }
}

/**
 * Fold the parent's own `subagent/catalog` events into child rows, last-wins per child.
 * Pure so the spec can pin exactly what the model sees without a live runtime.
 * @param events - the calling session's own durable events.
 * @param statusOf - live-agent status lookup; absent means inactive.
 * @returns one row per cataloged child, in first-catalog order.
 */
export function subagentRows(
  events: readonly { type: string; data: unknown }[],
  statusOf: (id: string) => 'running' | 'inactive',
  roleOf: (id: string) => ChildIdentity = id => ({ role: 'subagent', address: id }),
): SubagentRow[] {
  const rows = new Map<string, SubagentRow>()
  for (const event of events) {
    if (event.type !== 'subagent/catalog') continue
    const data = (event as CatalogEvent).data
    if (typeof data?.childId !== 'string') continue
    const identity = roleOf(data.childId)
    rows.set(data.childId, {
      id: data.childId,
      label: typeof data.label === 'string' ? data.label : '',
      mode: typeof data.mode === 'string' ? data.mode : 'unknown',
      status: statusOf(data.childId),
      role: identity.role,
      address: identity.address,
      lastTurnEnd: 'unavailable',
      // 身份字段的默认形态：显式 unavailable，等 durable header 到了再填（不默认 worker/0）。
      agentPreset: 'unavailable',
      delegationDepth: 'unavailable',
    })
  }
  return [...rows.values()]
}

/**
 * 注册两个控制工具；**per-agent 安装**，判据是运行时座位而不是 preset（BUG-052/078）：
 * worker family 与 support 不装；teammate 只有在真有通用 child 通道（`subagent`/`subagent_fork`）
 * 时才装——CEO teammate 没有 child，工具是死的；vp-eng teammate 能起 child，控制面仍可用。
 * root Lead、命名 child、未知 preset 保留。服务缺席时 execute 报明确错误，而不是静默无操作。
 */
export function registerDelegationControl(ctx: Context): void {
  const statusOf = (id: string): 'running' | 'inactive' => {
    const agents = ctx.get('agents') as AgentsLike | undefined
    return agents?.get(id)?.status === 'running' ? 'running' : 'inactive'
  }

  injectEachAgent<AgentLike>(
    ctx,
    ['tools'],
    (scope) => {
      const scoped = scope as unknown as ToolScopeLike
      const tools = scoped.tools
      if (tools === undefined) return
      scoped.effect(() => {
        const unregisterList = tools.register(defineTool({
          name: 'list_subagents',
          description: 'List the children THIS session started, from the session\'s durable catalog (the list '
            + 'survives a host restart). Every row carries `role` and `address`: `teammate` rows are Team roster '
            + 'members — address them with the team `send_message` by `address` (their team name); `subagent` rows '
            + 'are plain/named subagent children — address them with `send_to_subagent` by `address` (their session '
            + 'id). Use it when the team-scoped `list_agents` only returns roster members and you need the non-roster '
            + 'children too. `running` means the child is working; `inactive` means it is '
            + 'not currently working. `lastTurnEnd` is the reason its durable log recorded for the last turn '
            + '(e.g. `interrupted` after a host restart, `completed`); it is `unavailable` when the log cannot be '
            + 'read (visible degradation, never silently omitted); `lastTurnEndDetail` names the short reason then. '
            + 'An inactive child whose durable log has an open turn (started, never ended — e.g. the host was killed) '
            + 'is reported as `interrupted` with `lastTurnEndDetail: inferred-open-turn`; `none` means no open turn. '
            + 'An `interrupted` child never sends a completion notice: continue it with `send_to_subagent` or report the gap. '
            + 'Every row also carries the engine-applied identity from the child durable header: `agentPreset` and '
            + '`delegationDepth` (a decimal string such as "3"). Use them to verify the preset/depth the engine actually '
            + 'applied instead of trusting the child\'s self-report. Both are `unavailable` when the durable log cannot be '
            + 'read — they are never guessed as `worker` or 0; `identityDetail` names the short reason then.',
          parameters: {},
          output: {
            schema: {
              type: 'object',
              additionalProperties: false,
              properties: {
                subagents: {
                  type: 'array',
                  required: true,
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      id: { type: 'string', required: true },
                      label: { type: 'string' },
                      mode: { type: 'string' },
                      status: { type: 'string', required: true },
                      role: { type: 'string', required: true },
                      address: { type: 'string', required: true },
                      lastTurnEnd: { type: 'string', required: true },
                      lastTurnEndDetail: { type: 'string' },
                      agentPreset: { type: 'string', required: true },
                      delegationDepth: { type: 'string', required: true },
                      identityDetail: { type: 'string' },
                    },
                  },
                },
              },
            },
            render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
          },
          async execute(_args, exec) {
            const agent = exec.agent as AgentLike | undefined
            if (agent === undefined) throw new Error('list_subagents requires a calling agent')
            // 身份：team 成员标 role/address；没有 team 服务或非 Lead 时全部按 subagent（不隐藏任何 child）。
            const teammateByName = new Map<string, string>()
            try {
              const teams = ctx.get('agentTeams') as AgentTeamsLike | undefined
              if (teams?.tryMembership(agent) !== undefined) {
                for (const member of teams.listMembers(agent)) {
                  if (member.role === 'teammate') teammateByName.set(String(member.id), member.name)
                }
              }
            } catch { /* intentional-fallback: no team context; every child is a plain subagent */ }
            const roleOf = (id: string): ChildIdentity => teammateByName.has(id)
              ? { role: 'teammate', address: teammateByName.get(id) as string }
              : { role: 'subagent', address: id }
            const rows = subagentRows(agent.session.ownEvents(), statusOf, roleOf)
            // 终态读 root 的 sessionPersistence（不用 isolate 组里的 sessionQuery）；读不到就**可见降级**。
            const persistence = ctx.get('sessionPersistence') as SessionPersistenceLike | undefined
            await Promise.all(rows.map(async row => {
              if (persistence === undefined) {
                row.lastTurnEnd = 'unavailable'
                return
              }
              // 宿主刚重启时 durable 根可能还在 settle（首次读偶发失败，C2 实测）；有界重试，
              // 仍失败则**可见降级**并留一条 warn 供诊断——不静默、不无限重试。
              let lastError: unknown
              for (let attempt = 0; attempt < 3; attempt += 1) {
                try {
                  const state = await readChildTurnState(persistence, row.id, exec.signal)
                  // 同一次 durable 读也带回 header 身份：preset/depth 是引擎写入的事实。
                  if (state.agentPreset !== undefined) row.agentPreset = state.agentPreset
                  if (state.delegationDepth !== undefined) row.delegationDepth = String(state.delegationDepth)
                  if (state.terminal !== undefined) {
                    row.lastTurnEnd = state.terminal
                  } else if (state.openTurn && row.status === 'inactive') {
                    // durable signature of a host kill: turn started, never ended, child not running
                    row.lastTurnEnd = 'interrupted'
                    row.lastTurnEndDetail = 'inferred-open-turn'
                  } else if (state.openTurn) {
                    row.lastTurnEnd = 'none'
                    row.lastTurnEndDetail = 'turn-in-progress'
                  } else {
                    row.lastTurnEnd = 'none'
                    row.lastTurnEndDetail = 'no-turn-recorded'
                  }
                  return
                } catch (error) {
                  lastError = error
                  if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)))
                }
              }
              row.lastTurnEnd = 'unavailable'
              row.lastTurnEndDetail = readErrorDetail(lastError)
              row.identityDetail = readErrorDetail(lastError)
              const delegLog = companyLogger(ctx, 'delegation')
              delegLog.warn(
                `list_subagents: cannot read durable log for ${row.id}: ${String(lastError)}`,
              )
            }))
            const degradedCount = rows.filter(row => row.lastTurnEnd === 'unavailable').length
            recordCompanySessionTrace(agent.session, 'plugin:company/delegation-control', {
              action: 'list_subagents',
              outcome: degradedCount > 0 ? 'degraded' : 'ok',
              count: rows.length,
              ...(degradedCount > 0 ? { degradedCount } : {}),
            }, companyLogger(ctx, 'delegation'))
            return { subagents: rows }
          },
        }))


        const unregisterSend = tools.register(defineTool({
          name: 'send_to_subagent',
          description: 'Send a message to a subagent child THIS session started, or continue its conversation '
            + '(an idle child starts a new turn). Use it when the team-scoped `send_message` reports '
            + '"active teammate not found": named and generic subagent children are not team roster members, so '
            + 'the team-scoped name cannot reach them. For a `role: teammate` row from list_subagents use the team '
            + '`send_message` by team name instead. Returns delivery confirmation, not the child\'s answer. '
            + 'One-shot children reject continuation.',
          parameters: {
            subagent_id: {
              type: 'string',
              required: true,
              description: 'The child session id, as returned by list_subagents or by the start receipt.',
            },
            message: {
              type: 'string',
              required: true,
              description: 'The message to deliver to the child.',
            },
          },
          output: {
            schema: {
              type: 'object',
              additionalProperties: false,
              properties: { messageId: { type: 'string', required: true } },
            },
            render: (args, _value) => [{
              type: 'text',
              text: `message delivered to subagent ${args.subagent_id}`,
            }],
          },
          async execute(args, exec) {
            const agent = exec.agent as AgentLike | undefined
            if (agent === undefined) throw new Error('send_to_subagent requires a calling agent')
            const subagents = ctx.get('subagents') as SubagentsLike | undefined
            if (subagents === undefined) throw new Error('send_to_subagent requires the subagents service')
            const delegLog = companyLogger(ctx, 'delegation')
            try {
              const messageId = await subagents.sendMessage(
                agent,
                args.subagent_id,
                [{ type: 'text', text: args.message }],
                { signal: exec.signal },
              )
              recordCompanySessionTrace(agent.session, 'plugin:company/delegation-control', {
                action: 'send_to_subagent',
                outcome: 'ok',
                childId: args.subagent_id,
              }, delegLog)
              return { messageId: String(messageId) }
            } catch (error) {
              const detail = error instanceof Error ? error.message : String(error)
              recordCompanySessionTrace(agent.session, 'plugin:company/delegation-control', {
                action: 'send_to_subagent',
                outcome: 'error',
                childId: args.subagent_id,
                detail: detail.slice(0, 200),
              }, delegLog)
              delegLog.warn(`send_to_subagent: failed for ${args.subagent_id}: ${detail}`)
              throw error
            }
          },
        }))

        return () => { unregisterList(); unregisterSend() }
      })
    },
    {
      // 座位优先：support 与没有 child 预算的座位（CEO teammate）不装；vp-eng teammate 保留。
      filter: agent => delegationSeatOf(agent).controlsChildren,
    },
  )
}
