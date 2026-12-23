/**
 * Duty agent port (S1) over DSH services:
 * 证明：新会话创建走独立 duty workspace + 角色 preset + meta.cwd/preset；
 *       持久化会话 resume；已有 live agent 不重开；approval=never/title；
 *       setup 的真实 Cordis pre-execute 白名单（write 拒绝、read 放行）；事件映射。
 * 不证明：真实 host 的 DSH plugin 组合与两节点 HTTP（dev:team keyless 车道另证）。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { ToolCallId, type UserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId, SessionSeq } from '@deepseek-ai/dsh-session'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import {
  createDutyAgentPort,
  mapDutySessionEvent,
  type DutyAgentRuntime,
  type DutyAgentServices,
  type DutyAgentsService,
  type DutyAgentPresetsService,
  type DutyApprovalService,
  type DutyAgentDefaultModelService,
  type DutyCreateAgentOptions,
  type DutyResumeAgentOptions,
  type DutySessionPersistenceService,
  type DutySessionTitleService,
  type DutyWorkspaceRegistryService,
} from '../../../packages/company-pack/src/host/company-node/duty-agent.ts'
import { v4UserQuestionReplyEvent } from '../../support/dsh-contract-fixtures.ts'

const identity = { self: 'cfo', from: 'ceo', threadKey: 'session-1' }
const title = '值班 · CFO · CEO · session-1'

class FakeAgent implements DutyAgentRuntime {
  readonly ctx = new Context()
  readonly session = {}
  readonly followups: UserMessage[] = []

  constructor(readonly id: SessionId) {}

  followup(message: UserMessage): void {
    this.followups.push(message)
  }
}

class FakeAgents implements DutyAgentsService {
  readonly live = new Map<string, FakeAgent>()
  readonly created: DutyCreateAgentOptions[] = []
  readonly resumed: DutyResumeAgentOptions[] = []
  readonly createdAgents: FakeAgent[] = []
  readonly resumedAgents: FakeAgent[] = []
  withoutInitiatorCalls = 0

  get(id: SessionId): DutyAgentRuntime | undefined {
    return this.live.get(String(id))
  }

  async create(options: DutyCreateAgentOptions): Promise<{ agent: FakeAgent }> {
    this.created.push(options)
    const agent = new FakeAgent(options.sessionId)
    await options.setup?.(agent.ctx)
    this.live.set(String(agent.id), agent)
    this.createdAgents.push(agent)
    return { agent }
  }

  async resume(options: DutyResumeAgentOptions): Promise<{ agent: FakeAgent }> {
    this.resumed.push(options)
    const agent = new FakeAgent(options.resumeSessionId)
    await options.setup?.(agent.ctx)
    this.live.set(String(agent.id), agent)
    this.resumedAgents.push(agent)
    return { agent }
  }

  withoutInitiator<T>(operation: () => T): T {
    this.withoutInitiatorCalls += 1
    return operation()
  }
}

class FakePresets implements DutyAgentPresetsService {
  readonly mounted: Array<{ readonly preset: string; readonly ctx: Context }> = []
  readonly defaultId = 'cfo'

  async mount(agentCtx: Context, preset: string): Promise<void> {
    this.mounted.push({ preset, ctx: agentCtx })
  }

  async list(): Promise<readonly { readonly id?: unknown }[]> {
    return [{ id: 'cfo' }]
  }
}

class FakeApproval implements DutyApprovalService {
  readonly policies: Array<{ readonly agent: DutyAgentRuntime; readonly policy: 'never' }> = []

  setPolicy(agent: DutyAgentRuntime, policy: 'never'): void {
    this.policies.push({ agent, policy })
  }
}

class FakeDefaultModel implements DutyAgentDefaultModelService {
  currentSelection(): object {
    return { provider: 'mock', model: 'mock' }
  }
}

class FakePersistence implements DutySessionPersistenceService {
  statResult: unknown = undefined

  async stat(_id: SessionId): Promise<unknown> {
    return this.statResult
  }
}

class FakeWorkspaces implements DutyWorkspaceRegistryService {
  readonly created: Array<{ readonly path: string; readonly title?: string }> = []
  readonly attached: SessionId[] = []
  readonly archivedSessionIds: SessionId[] = []

  async create(path: string, title?: string): Promise<{ readonly path: string; attachSession: (id: SessionId) => Promise<void> }> {
    this.created.push({ path, ...(title === undefined ? {} : { title }) })
    return {
      path,
      attachSession: async (id: SessionId) => { this.attached.push(id) },
    }
  }
}

class FakeTitles implements DutySessionTitleService {
  readonly renamed: Array<{ readonly title: string; readonly session: object }> = []

  rename(session: object, titleValue: string): void {
    this.renamed.push({ session, title: titleValue })
  }
}

const contexts: Context[] = []
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()!.fiber.dispose()
})

function fixture(options: { readonly tier1Scope?: 'consult-only' | 'draft' } = {}) {
  const agents = new FakeAgents()
  const agentPresets = new FakePresets()
  const sessionPersistence = new FakePersistence()
  const workspaceRegistry = new FakeWorkspaces()
  const approval = new FakeApproval()
  const agentDefaultModel = new FakeDefaultModel()
  const sessionTitle = new FakeTitles()
  const services: DutyAgentServices = {
    agents,
    agentPresets,
    sessionPersistence,
    workspaceRegistry,
    approval,
    agentDefaultModel,
    sessionTitle,
  }
  const port = createDutyAgentPort(services, { dutyWorkspace: '/tmp/duty-workspace', ...options })
  return { port, agents, agentPresets, sessionPersistence, workspaceRegistry, approval, sessionTitle }
}

describe('Scenario: duty agent port 的真实 DSH 接线', () => {
  it('Given 新 duty 会话，When ensure，Then 建独立盘、挂 role preset、approval=never、标题与白名单', async () => {
    const f = fixture()
    const session = await f.port.ensure({ id: SessionId('duty-new'), identity, title })
    expect(session.id).toBe('duty-new')
    expect(f.agents.created).toHaveLength(1)
    expect(f.agents.created[0]!.meta).toEqual({ cwd: '/tmp/duty-workspace', agentPreset: 'cfo' })
    expect(f.agents.created[0]!.agentOptions).toEqual({ provider: 'mock', model: 'mock' })
    expect(f.agents.withoutInitiatorCalls).toBe(1)
    expect(f.workspaceRegistry.created).toEqual([{ path: '/tmp/duty-workspace', title: '值班 · CFO' }])
    expect(f.workspaceRegistry.attached).toEqual([SessionId('duty-new')])
    expect(f.agentPresets.mounted).toHaveLength(1)
    expect(f.agentPresets.mounted[0]!.preset).toBe('cfo')
    expect(f.approval.policies).toHaveLength(1)
    expect(f.approval.policies[0]!.policy).toBe('never')
    expect(f.sessionTitle.renamed).toHaveLength(1)
    expect(f.sessionTitle.renamed[0]!.title).toBe(title)

    const agent = f.agents.createdAgents[0]!
    const deny = await agent.ctx.waterfall(
      'tools/pre-execute',
      { name: 'write' } as ToolExecution,
      async () => ({ kind: 'allow' }),
    )
    expect(deny).toMatchObject({ kind: 'deny' })
    const allow = await agent.ctx.waterfall(
      'tools/pre-execute',
      { name: 'read' } as ToolExecution,
      async () => ({ kind: 'allow' }),
    )
    expect(allow).toEqual({ kind: 'allow' })
    const askTooLong = await agent.ctx.waterfall(
      'tools/pre-execute',
      { name: 'ask_user_question', arguments: { timeout: 120 } } as ToolExecution,
      async () => ({ kind: 'allow' }),
    )
    expect(askTooLong).toMatchObject({ kind: 'deny' })
    const askWithinBudget = await agent.ctx.waterfall(
      'tools/pre-execute',
      { name: 'ask_user_question', arguments: { timeout: 60 } } as ToolExecution,
      async () => ({ kind: 'allow' }),
    )
    expect(askWithinBudget).toEqual({ kind: 'allow' })
    contexts.push(agent.ctx)
  })

  it('Given 已持久化 duty 会话，When ensure，Then resume 并重新挂 preset/白名单，不新建 workspace', async () => {
    const f = fixture()
    f.sessionPersistence.statResult = { id: 'duty-old' }
    await f.port.ensure({ id: SessionId('duty-old'), identity, title })
    expect(f.agents.created).toHaveLength(0)
    expect(f.agents.resumed).toHaveLength(1)
    expect(f.agents.resumed[0]!.resumeSessionId).toBe('duty-old')
    expect(f.workspaceRegistry.created).toHaveLength(0)
    expect(f.agentPresets.mounted).toHaveLength(1)
    expect(f.approval.policies).toHaveLength(1)
    expect(f.sessionTitle.renamed).toHaveLength(1)
    contexts.push(f.agents.resumedAgents[0]!.ctx)
  })

  it('Given tier1Scope=draft，When 合法自席 draft write/edit，Then 放行；越界写仍拒', async () => {
    const f = fixture({ tier1Scope: 'draft' })
    await f.port.ensure({ id: SessionId('duty-draft'), identity, title })
    const agent = f.agents.createdAgents[0]!
    const draftPath = '.dsh-company/deliverables/acme/drafts/cfo.md'
    const write = await agent.ctx.waterfall(
      'tools/pre-execute',
      { name: 'write', arguments: { file_path: draftPath } } as ToolExecution,
      async () => ({ kind: 'allow' }),
    )
    expect(write).toEqual({ kind: 'allow' })
    const edit = await agent.ctx.waterfall(
      'tools/pre-execute',
      { name: 'edit', arguments: { file_path: draftPath, old_string: 'a', new_string: 'b' } } as ToolExecution,
      async () => ({ kind: 'allow' }),
    )
    expect(edit).toEqual({ kind: 'allow' })
    const outside = await agent.ctx.waterfall(
      'tools/pre-execute',
      { name: 'write', arguments: { file_path: '.dsh-company/deliverables/acme/final.md' } } as ToolExecution,
      async () => ({ kind: 'allow' }),
    )
    expect(outside).toMatchObject({ kind: 'deny' })
    contexts.push(agent.ctx)
  })

  it('Given 已有 live duty agent，When ensure，Then 不 create/resume，只保持 never 与标题', async () => {
    const f = fixture()
    const existing = new FakeAgent(SessionId('duty-live'))
    f.agents.live.set('duty-live', existing)
    const session = await f.port.ensure({ id: SessionId('duty-live'), identity, title })
    expect(session.id).toBe('duty-live')
    expect(f.agents.created).toHaveLength(0)
    expect(f.agents.resumed).toHaveLength(0)
    expect(f.agentPresets.mounted).toHaveLength(0)
    expect(f.approval.policies).toEqual([{ agent: existing, policy: 'never' }])
    expect(f.sessionTitle.renamed[0]!.session).toBe(existing.session)
    contexts.push(existing.ctx)
  })
})

describe('Scenario: duty session event mapping', () => {
  it('Given DSH turn/user/assistant/end 事件，Then 映射为归属 reducer 词汇', () => {
    expect(mapDutySessionEvent({ type: 'turn/start', data: { turn: 3 } })).toEqual({ type: 'turn/start', turn: 3 })
    expect(mapDutySessionEvent({ type: 'user/message', data: { id: 'm1' } })).toEqual({ type: 'user/message', id: 'm1' })
    expect(mapDutySessionEvent({
      type: 'assistant/message',
      data: { turn: 3, message: { content: [{ type: 'text', text: 'hello' }, { type: 'tool-call' }] } },
    })).toEqual({ type: 'assistant/message', turn: 3, content: [{ type: 'text', text: 'hello' }, { type: 'tool-call' }] })
    expect(mapDutySessionEvent({ type: 'turn/end', data: { turn: 3, reason: { kind: 'blocked' } } }))
      .toEqual({ type: 'turn/end', turn: 3, reason: 'blocked' })
    expect(mapDutySessionEvent(v4UserQuestionReplyEvent({ seq: 3, callId: 'ask-1' })))
      .toEqual({ type: 'user/message', id: 'msg-user-reply-3', questionReplyCallId: 'ask-1' })
    expect(mapDutySessionEvent({
      type: 'tool/result',
      data: {
        message: { toolCallId: 'ask-1', content: [{ type: 'text', text: JSON.stringify({ pending: true }) }] },
      },
    })).toEqual({ type: 'tool/result', callId: 'ask-1', pending: true })
    expect(mapDutySessionEvent({
      type: 'tool/result',
      data: { message: { toolCallId: 'ask-1', content: [{ type: 'text', text: '{}' }] } },
    })).toBeUndefined()
  })
})


// 负例留证 2026-12-21：BUG-856 —— 真实 DSH tool/result 无 toolName，duty-agent 读幻影字段致 read 挂起也进 pendingOwnerQuestions。
describe('BUG-856：tool/call 映射真实工具名并过滤非 ask_user_question', () => {
  it('BUG-856：read 的 TOOL_OUTCOME_UNKNOWN 不再形成 pendingOwnerQuestions，真正 ask 仍可形成', async () => {
    const { DutyConsultTracker } = await import('../../../packages/company-pack/src/lib/company/duty-consult.ts')
    const toolNames = new Map<string, string>()
    mapDutySessionEvent({ type: 'tool/call', seq: SessionSeq(1), time: 1, data: { callId: ToolCallId('read-856'), name: 'read', turn: 1, step: 1, arguments: '{}' } }, toolNames)
    const readResult = mapDutySessionEvent({
      type: 'tool/result',
      data: { turn: 1, message: { toolCallId: 'read-856', content: [{ type: 'text', text: '{"pending":true}' }] } },
    }, toolNames)
    expect(readResult).toMatchObject({ callId: 'read-856', pending: true, toolName: 'read' })
    const tracker = new DutyConsultTracker('consult-856')
    tracker.observe({ type: 'turn/start', turn: 1 })
    tracker.observe({ type: 'user/message', id: 'consult-856' })
    if (readResult !== undefined) tracker.observe(readResult)
    expect(tracker.pendingOwnerQuestions).toEqual([])

    mapDutySessionEvent({ type: 'tool/call', seq: SessionSeq(2), time: 2, data: { callId: ToolCallId('ask-856'), name: 'ask_user_question', turn: 1, step: 1, arguments: '{}' } }, toolNames)
    const askResult = mapDutySessionEvent({
      type: 'tool/result',
      data: { turn: 1, message: { toolCallId: 'ask-856', content: [{ type: 'text', text: '{"pending":true}' }] } },
    }, toolNames)
    if (askResult !== undefined) tracker.observe(askResult)
    expect(tracker.pendingOwnerQuestions).toEqual(['ask-856'])
    // 负例留证 2026-12-23：BUG-1082 —— toolNames 在 tool/result 后必须回收且容量不超过 256。
    expect(toolNames.size).toBe(0)
    for (let i = 0; i < 300; i += 1) {
      mapDutySessionEvent({ type: 'tool/call', seq: SessionSeq(10 + i), time: 10 + i, data: { callId: ToolCallId(`c-${String(i)}`), name: 'read', turn: 1, step: 1, arguments: '{}' } }, toolNames)
    }
    expect(toolNames.size).toBeLessThanOrEqual(256)
  })
})
