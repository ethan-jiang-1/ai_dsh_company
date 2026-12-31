// 负例留证 2026-12-14：BUG-701 —— owner 表漏 ceo.md/cmo.md/<role>-review.md ⇒ 代笔放行断言红。
/**
 * Real Cordis `Context` + real `@deepseek-ai/dsh-tools` `ToolRuntime` tests for
 * Eval Wave 4 Slice 4A (`registerRoleToolDiet`) and Slice 4B (`registerComplianceGuards`).
 *
 * Verifies real schema filtering via `tools.restrict()`, monotonic runtime blocking via
 * `tools.guard()`, CEO team-member role resolution, upstream MRD enforcement before PRD,
 * out-of-roster teammate spawn refusal, and clean zero-residue unloading upon `fiber.dispose()`.
 */
// 负例留证 2026-12-04：BUG-476 —— compliance-guards 只读冻结 header.cwd 而不读 workingDirectory 实时工作目录 ⇒ cd 后写相对路径 final.md 与 drafts/prd.md
// 绕过守卫红；消费 workingDirectory 后绿。
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Group from '../../../vendor/dsh/vendor/group/src/index.ts'
import LlmRuntime from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import SessionStore, { pluginRecordOf } from '@deepseek-ai/dsh-session-store'
import { SessionId as RealSessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '../../../vendor/dsh/packages/session/session-projection/src/index.ts'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '../../../vendor/dsh/packages/core/agent-loop/src/index.ts'
import { createScope, scopeOf, type Scope } from '../../../vendor/dsh/packages/core/scope/src/index.ts'
import SystemPrompt from '../../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import ToolRuntime, { type ToolDefinition } from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '../../../vendor/dsh/packages/core/tool-registry-native/src/index.ts'
import { AgentToolRegistry } from '../../../vendor/dsh/packages/core/tools/src/agent-tools.ts'
import AgentPresets from '../../../vendor/dsh/packages/preset/agent-preset-registry/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { MemorySessionDataService, mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { registerRoleToolDiet, restrictedToolsForPreset } from '../../../packages/company-pack/src/host/delegation/tool-diet.ts'
import {
  evaluateCompanyComplianceGuard,
  parseOrgRosterDirectReports,
  registerComplianceGuards,
} from '../../../packages/company-pack/src/host/delegation/compliance-guards.ts'
import { registerTeamSeatGuard } from '../../../packages/company-pack/src/host/delegation/team-seat-guard.ts'
import { registerSubagentRetry } from '../../../packages/company-pack/src/host/delegation/subagent-retry.ts'
import { registerWorkflowRuns } from '../../../packages/company-pack/src/host/delegation/workflow-runs.ts'
import { registerHandbook } from '../../../packages/company-pack/src/host/prompt/handbook.ts'
import { registerWorkflowContract } from '../../../packages/company-pack/src/host/prompt/contracts.ts'
import { SUBAGENT_RETRY_SURFACE } from '../../../packages/company-pack/src/lib/delegation/retry-policy.ts'
import { registerVerdictHashTool, verdictBodyHash } from '../../../packages/company-pack/src/host/commands/verdict-hash-tool.ts'
import { parseVerdictHeader } from '../../../tools/lib/company/quality-loop.ts'

const disposers: Array<() => Promise<void> | void> = []
afterEach(async () => {
  while (disposers.length > 0) {
    await disposers.pop()!()
  }
})

function stubTool(name: string): ToolDefinition {
  return {
    name,
    description: `test tool ${name}`,
    parameters: { type: 'object', additionalProperties: true, properties: {} },
    output: {
      schema: { type: 'string' },
      render: (_args, val) => [{ type: 'text', text: typeof val === 'string' ? val : JSON.stringify(val) }],
    },
    execute: async () => `ran:${name}`,
  }
}

async function setupRealToolHost() {
  const host = new Context()
  await host.plugin(MemorySessionDataService)
  await host.plugin(SessionProjectionRegistry)
  await host.plugin(SystemPrompt, {})
  await host.plugin(ToolRuntime)
  await host.plugin(NativeToolRegistry)

  const presetByAgent = new WeakMap<object, string>()
  const namesByAgent = new WeakMap<object, { readonly self: string; readonly parent?: string }>()
  provideService(host, 'agentPresets', {
    composedPreset: (ctx: Context) => {
      const key = scopeOf(ctx)
      return key === undefined ? undefined : presetByAgent.get(key)
    },
  })
  provideService(host, 'subagents', {
    namesOf: (agent: object) => namesByAgent.get(agent) ?? { self: 'root' },
  })

  const workspace = mkdtempSync(join(tmpdir(), 'company-guards-'))
  mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
  writeFileSync(join(workspace, '.dsh-company/kb/org.md'), '# Roster\n- ceo\n- cmo\n- vp-eng\n- cfo\n')

  disposers.push(async () => {
    await host.fiber.dispose()
    rmSync(workspace, { recursive: true, force: true })
  })

  // Register representative global DSH + company-pack tools on the root container
  for (const name of [
    'read', 'write', 'edit', 'apply_patch', 'str_replace_editor', 'vp_cmo', 'vp_eng', 'vp_sales', 'coo', 'cfo',
    'subagent', 'subagent_fork', 'present',
    'team_task_create', 'team_task_list', 'team_task_get', 'team_task_update',
    'request_signoff', 'cultivation_propose', 'workspace_doors',
    'session_search' /* 历史夹具：该工具已于 2026-12-01 摘除（BUG-430），本用例只证明 guard 形状 */, 'session_event_read', 'session_event_search',
    'session_event_trace', 'session_trace',
    'create_goal', 'get_goal', 'update_goal',
    'cordis_inspect',
  ]) {
    host.tools.register(stubTool(name))
  }

  return { host, workspace, presetByAgent, namesByAgent }
}

async function createScopedAgent(
  env: Awaited<ReturnType<typeof setupRealToolHost>>,
  options: {
    id: string
    preset: string
    cwd: string
    teammateName?: string
  },
) {
  let scope!: Scope
  const agentKey = {
    id: options.id as SessionId,
    session: {
      id: options.id as SessionId,
      header: {
        id: options.id as SessionId,
        cwd: options.cwd,
        ...(options.teammateName !== undefined ? { parentSession: 'root-ceo' as SessionId } : {}),
      },
    },
  } as unknown as Agent

  env.presetByAgent.set(agentKey, options.preset)
  if (options.teammateName !== undefined) {
    env.namesByAgent.set(agentKey, { self: options.teammateName, parent: 'root' })
  }

  await env.host.plugin(Object.assign((inner: Context) => {
    scope = createScope(inner, agentKey)
  }, { inject: ['tools', 'systemPrompt', 'agentPresets', 'subagents'] }))

  Reflect.set(agentKey, 'ctx', scope.ctx)
  return { scope, agent: agentKey }
}

async function flushInjectTick(): Promise<void> {
  await new Promise(resolve => setImmediate(resolve))
}

function emitAgentCreated(host: Context, agent: Agent | { readonly ctx: Context }): void {
  Reflect.apply(Reflect.get(host, 'emit'), host, ['agent/created', { agent }])
}

async function callTool(host: Context, agent: Agent, name: string, args: Record<string, unknown> = {}) {
  const batch = await host.tools.execute({
    signal: new AbortController().signal,
    calls: [{
      type: 'tool-call',
      id: ToolCallId(`call-${name}`),
      name,
      arguments: JSON.stringify(args),
    }],
    agent,
  })
  const result = batch.results[0]!.result
  const text = result.content[0]?.type === 'text' ? result.content[0].text : JSON.stringify(result.content)
  return { isError: result.isError, text }
}

function provideService(ctx: Context, name: string, value: unknown): void {
  const provide = Reflect.get(ctx, 'provide') as (serviceName: string, impl: unknown) => void
  provide.call(ctx, name, value)
}

function fixtureText(blocks: readonly { readonly type: string; readonly text?: string }[]): string {
  return blocks.filter(block => block.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n')
}

async function mountRealRuntimeForDietTest(
  toolNames: readonly string[],
  beforePlugin?: (ctx: Context) => void,
) {
  const ctx = new Context()
  const wsDir = mkdtempSync(join(tmpdir(), 'company-diet-real-'))
  disposers.push(async () => {
    await ctx.fiber.dispose()
    rmSync(wsDir, { recursive: true, force: true })
  })
  await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
  for (const name of toolNames) {
    ctx.tools.register(defineContentToolFixture({
      name,
      description: `fixture ${name}`,
      parameters: {
        name: { type: 'string' },
        file_path: { type: 'string' },
        path: { type: 'string' },
        content: { type: 'string' },
      },
      async execute() {
        return [{ type: 'text', text: `ok:${name}` }]
      },
    }))
  }
  const presetResolvers = new WeakMap<object, () => string | undefined>()
  provideService(ctx, 'agentPresets', {
    composedPreset: (targetCtx: Context) => {
      const key = scopeOf(targetCtx)
      return key === undefined ? undefined : presetResolvers.get(key)?.()
    },
  })
  const harness = await mountAgentLoopTestHarness(ctx)
  let seq = 0
  const setPresetResolver = (agent: Agent, resolver: () => string | undefined): void => {
    presetResolvers.set(agent, resolver)
  }
  const createPresetAgent = async (id: string, preset: string) => {
    const agent = await harness.create(RealSessionId(id), {}, { cwd: wsDir })
    setPresetResolver(agent, () => preset)
    return agent
  }
  const invoke = async (agent: Agent, name: string, args: Record<string, unknown> = {}) => {
    seq += 1
    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId(`diet-call-${String(seq)}`),
      name,
      arguments: args,
      agent,
      signal: new AbortController().signal,
    })
    return { isError: res.isError, text: fixtureText(res.content) }
  }
  beforePlugin?.(ctx)
  return { ctx, wsDir, harness, createPresetAgent, setPresetResolver, invoke }
}

describe('Eval Wave 4 Slice 4A/4B: real ToolRegistry restrict() diet & monotonic tools.guard()', () => {
  it('(HMR safety) applies dependency-preserving global tool diet per preset via real tools.restrict() and only lifts its own restrictions on dispose', async () => {
    expect(restrictedToolsForPreset(undefined)).toEqual([])
    expect(restrictedToolsForPreset('ceo')).toEqual([])
    expect(restrictedToolsForPreset('cfo')).toContain('session_event_read')
    expect(restrictedToolsForPreset('worker-researcher')).toContain('cultivation_propose')

    const env = await setupRealToolHost()
    const { host, workspace } = env
    const pluginFiber = await host.plugin(registerRoleToolDiet)

    const cfo = await createScopedAgent(env, { id: 'a-cfo', preset: 'cfo', cwd: workspace })
    const vpEng = await createScopedAgent(env, { id: 'a-eng', preset: 'vp-eng', cwd: workspace })
    const standard = await createScopedAgent(env, { id: 'a-std', preset: 'standard', cwd: workspace })
    const researcher = await createScopedAgent(env, { id: 'a-res', preset: 'worker-researcher', cwd: workspace })
    const ceo = await createScopedAgent(env, { id: 'a-ceo', preset: 'ceo', cwd: workspace })

    emitAgentCreated(host, cfo.agent)
    emitAgentCreated(host, vpEng.agent)
    emitAgentCreated(host, standard.agent)
    emitAgentCreated(host, researcher.agent)
    emitAgentCreated(host, ceo.agent)
    await flushInjectTick()

    const vpEngSchemas = host.tools.getAll(scopeOf(vpEng.agent.ctx)).map(t => t.name)
    expect(vpEngSchemas).not.toContain('create_goal')
    expect(vpEngSchemas).not.toContain('cordis_inspect')
    expect(vpEngSchemas).toContain('session_event_read')
    expect(host.tools.getAll(scopeOf(standard.agent.ctx)).map(t => t.name)).toContain('create_goal')

    const cfoSchemas = host.tools.getAll(scopeOf(cfo.agent.ctx)).map(t => t.name)
    expect(cfoSchemas).not.toContain('session_event_read')
    expect(cfoSchemas).not.toContain('session_trace')
    expect(cfoSchemas).not.toContain('create_goal')
    expect(cfoSchemas).not.toContain('cordis_inspect')
    expect(cfoSchemas).not.toContain('workspace_doors')
    // Protected functional dependencies stay visible and callable
    expect(cfoSchemas).toContain('request_signoff')
    expect(cfoSchemas).toContain('session_search')
    expect(cfoSchemas).toContain('present')
    expect((await callTool(host, cfo.agent, 'request_signoff')).isError).toBe(false)
    expect((await callTool(host, cfo.agent, 'session_event_read')).text).toContain('unknown tool')

    const resSchemas = host.tools.getAll(scopeOf(researcher.agent.ctx)).map(t => t.name)
    expect(resSchemas).not.toContain('cultivation_propose')
    expect(resSchemas).not.toContain('request_signoff')
    expect(resSchemas).not.toContain('present')
    expect(resSchemas).not.toContain('team_task_create')
    expect(resSchemas).not.toContain('team_task_list')
    expect(resSchemas).not.toContain('team_task_get')
    expect(resSchemas).not.toContain('team_task_update')
    expect(resSchemas).toContain('read')

    // CEO stays unrestricted globally
    const ceoSchemas = host.tools.getAll(scopeOf(ceo.agent.ctx)).map(t => t.name)
    expect(ceoSchemas).toContain('workspace_doors')
    expect(ceoSchemas).toContain('create_goal')

    // Neighbor built-in: an independently registered restriction in the same agent scope.
    const neighborDispose = cfo.agent.ctx.tools.restrict({ deny: ['write'] })
    expect(host.tools.getAll(scopeOf(cfo.agent.ctx)).map(t => t.name)).not.toContain('write')

    // Disposing plugin fiber lifts only its own restrictions (HMR zero-residue, neighbor intact)
    await pluginFiber.dispose()
    expect(host.tools.getAll(scopeOf(cfo.agent.ctx)).map(t => t.name)).toContain('session_event_read')
    expect(host.tools.getAll(scopeOf(cfo.agent.ctx)).map(t => t.name)).not.toContain('write')
    neighborDispose()
  })

  it('handles tools.getAll error, missing getAll(), and restrict() error via real ToolRuntime fallback', async () => {
    // 1. tools.getAll() throws -> skip restrict(), enforce fail-closed guard, emit trace, lift cleanly on dispose
    const defErr = await mountRealRuntimeForDietTest(['create_goal', 'present'], (ctx) => {
      vi.spyOn(ctx.tools, 'getAll').mockImplementation(() => {
        throw new Error('scope definitions failure')
      })
    })
    const cfoDefErr = await defErr.createPresetAgent('diet-cfo-def-err', 'cfo')
    const defErrFiber = await defErr.ctx.plugin(registerRoleToolDiet)
    await flushInjectTick()

    const blockedGoal = await defErr.invoke(cfoDefErr, 'create_goal')
    expect(blockedGoal.isError).toBe(true)
    expect(blockedGoal.text).toContain('restricted for preset "cfo"')
    const allowedPresent = await defErr.invoke(cfoDefErr, 'present')
    expect(allowedPresent.isError).toBe(false)

    const dietRecords = cfoDefErr.session.snapshotEvents()
      .map(ev => pluginRecordOf(ev))
      .filter((rec): rec is NonNullable<ReturnType<typeof pluginRecordOf>> => rec?.type === 'plugin:company/tool-diet')
    expect(dietRecords.length).toBeGreaterThanOrEqual(1)
    const deniedData = dietRecords[0]?.data as { readonly denied?: readonly string[] } | undefined
    expect(deniedData?.denied).toContain('create_goal')

    await defErrFiber.dispose()
    expect((await defErr.invoke(cfoDefErr, 'create_goal')).isError).toBe(false)

    // 2. tools.getAll undefined -> restrict({ deny }) still hides all candidates cleanly via real ToolRuntime
    const missingDef = await mountRealRuntimeForDietTest(
      ['create_goal', 'get_goal', 'update_goal', 'cordis_inspect', 'present'],
      (ctx) => {
        Object.defineProperty(ctx.tools, 'getAll', { value: undefined, configurable: true })
      },
    )
    const engMissingDef = await missingDef.createPresetAgent('diet-eng-missing-def', 'vp-eng')
    const missingDefFiber = await missingDef.ctx.plugin(registerRoleToolDiet)
    await flushInjectTick()
    Reflect.deleteProperty(missingDef.ctx.tools, 'getAll')

    expect(missingDef.ctx.tools.getAll(scopeOf(engMissingDef.ctx)).map(t => t.name)).not.toContain('create_goal')
    expect(missingDef.ctx.tools.getAll(scopeOf(engMissingDef.ctx)).map(t => t.name)).toContain('present')
    const blockedSchemaGoal = await missingDef.invoke(engMissingDef, 'create_goal')
    expect(blockedSchemaGoal.isError).toBe(true)
    await missingDefFiber.dispose()

    // 3. tools.restrict() throws -> fail-closed guard enforces vp-eng & worker-researcher restrictions
    const restrictErr = await mountRealRuntimeForDietTest(['create_goal', 'team_task_create', 'present'], (ctx) => {
      vi.spyOn(ctx.tools, 'restrict').mockImplementation(() => {
        throw new Error('restrict failure')
      })
    })
    const engRestrictErr = await restrictErr.createPresetAgent('diet-eng-restrict-err', 'vp-eng')
    const resRestrictErr = await restrictErr.createPresetAgent('diet-res-restrict-err', 'worker-researcher')
    const restrictErrFiber = await restrictErr.ctx.plugin(registerRoleToolDiet)
    await flushInjectTick()

    const blockedEngGoal = await restrictErr.invoke(engRestrictErr, 'create_goal')
    expect(blockedEngGoal.isError).toBe(true)
    expect(blockedEngGoal.text).toContain('restricted for preset "vp-eng"')
    expect((await restrictErr.invoke(engRestrictErr, 'present')).isError).toBe(false)

    const blockedTask = await restrictErr.invoke(resRestrictErr, 'team_task_create')
    expect(blockedTask.isError).toBe(true)
    expect(blockedTask.text).toContain('restricted for preset "worker-researcher"')
    await restrictErrFiber.dispose()
  })

  it('own-scoped forbidden tool registered after tool-diet is blocked through real ToolRuntime guard fallback', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const pluginFiber = await host.plugin(registerRoleToolDiet)
    const cfo = await createScopedAgent(env, { id: 'a-cfo-own', preset: 'cfo', cwd: workspace })
    emitAgentCreated(host, cfo.agent)
    await flushInjectTick()

    // `quality_loop_verdict_hash` is in the cfo deny list but not registered globally in this host,
    // so `tools.restrict()` cannot name it. Registering it in the agent's own scope (exempt from
    // restrict) must still be blocked by the monotonic guard fallback.
    cfo.scope.ctx.tools.register(stubTool('quality_loop_verdict_hash'))
    expect(host.tools.getAll(scopeOf(cfo.agent.ctx)).map(t => t.name)).toContain('quality_loop_verdict_hash')
    const res = await callTool(host, cfo.agent, 'quality_loop_verdict_hash')
    expect(res.isError).toBe(true)
    expect(res.text).toContain('restricted for preset "cfo"')
    await pluginFiber.dispose()
  })

  it('handles non-Error lookup/restrict throws and missing guard/restrict surfaces without breaking the host', async () => {
    const getAllStringErr = await mountRealRuntimeForDietTest(['create_goal', 'present'], (ctx) => {
      vi.spyOn(ctx.tools, 'getAll').mockImplementation(() => { throw 'scope definitions string failure' })
    })
    const stringErrAgent = await getAllStringErr.createPresetAgent('diet-string-getall', 'cfo')
    const stringErrFiber = await getAllStringErr.ctx.plugin(registerRoleToolDiet)
    await flushInjectTick()
    expect((await getAllStringErr.invoke(stringErrAgent, 'create_goal')).isError).toBe(true)
    await stringErrFiber.dispose()

    const restrictStringErr = await mountRealRuntimeForDietTest(['create_goal', 'present'], (ctx) => {
      vi.spyOn(ctx.tools, 'restrict').mockImplementation(() => { throw 'restrict string failure' })
    })
    const restrictAgent = await restrictStringErr.createPresetAgent('diet-string-restrict', 'vp-eng')
    const restrictFiber = await restrictStringErr.ctx.plugin(registerRoleToolDiet)
    await flushInjectTick()
    expect((await restrictStringErr.invoke(restrictAgent, 'create_goal')).isError).toBe(true)
    await restrictFiber.dispose()

    const noGuard = await mountRealRuntimeForDietTest(['create_goal', 'present'], (ctx) => {
      Object.defineProperty(ctx.tools, 'guard', { value: undefined, configurable: true })
    })
    const noGuardAgent = await noGuard.createPresetAgent('diet-no-guard', 'cfo')
    const noGuardFiber = await noGuard.ctx.plugin(registerRoleToolDiet)
    await flushInjectTick()
    expect((await noGuard.invoke(noGuardAgent, 'create_goal')).isError).toBe(true)
    await noGuardFiber.dispose()

    const noSurface = await mountRealRuntimeForDietTest(['create_goal', 'present'], (ctx) => {
      Object.defineProperty(ctx.tools, 'restrict', { value: undefined, configurable: true })
      Object.defineProperty(ctx.tools, 'guard', { value: undefined, configurable: true })
    })
    const noSurfaceAgent = await noSurface.createPresetAgent('diet-no-surface', 'cfo')
    const noSurfaceFiber = await noSurface.ctx.plugin(registerRoleToolDiet)
    await flushInjectTick()
    expect((await noSurface.invoke(noSurfaceAgent, 'create_goal')).isError).toBe(false)
    await noSurfaceFiber.dispose()
  })

  it('normalizes Unicode RTL/combining bypasses and full-title vacancy entries in org.md', () => {
    const orgVacancyFullTitle = [
      '## Direct Reports',
      '- VP-Eng',
      '',
      '## Vacancies',
      '- Chief Financial Officer',
      '- 财务总监',
    ].join('\n')
    const parsed = parseOrgRosterDirectReports(orgVacancyFullTitle)
    expect(parsed.has('vp-eng')).toBe(true)
    expect(parsed.has('cfo')).toBe(false)

    // RTL & combining characters in subagent names and deliverable write targets cannot bypass guards.
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'subagent_research',
      arguments: { name: '\u202ecfo' },
    })).toContain('impersonate company function "cfo"')
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'subagent_research',
      arguments: { name: 'c\u0301fo' },
    })).toContain('impersonate company function "cfo"')
    expect(evaluateCompanyComplianceGuard('vp-eng', {
      name: 'write',
      arguments: { file_path: '.dsh-company/deliverables/m1/\u202efinal.md' },
    })).toContain('exclusively to CEO')
    // vp-eng 的通用委托通道：混淆过的自指别名不得借 exactKey 未规范化而放行
    for (const obfuscated of ['vp\u200b-eng', 'ＶＰ－ＥＮＧ', 'vp-e\u0301ng']) {
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'subagent',
        arguments: { name: obfuscated },
      }), obfuscated).toContain('VP-Eng subagents are engineering workers')
    }
    expect(evaluateCompanyComplianceGuard('vp-eng', {
      name: 'subagent',
      arguments: { name: 'eng-worker' },
    })).toBeUndefined()
    expect(evaluateCompanyComplianceGuard('vp-eng', {
      name: 'write',
      arguments: { file_path: '.dsh-company/deliverables/m1/drafts/c\u0301mo.md' },
    })).toContain('Ghostwriting blocked')
  })

  it('enforces obfuscated vp-eng self-impersonation, full-title org.md vacancies, and outer fail-closed guard catch through real ToolRuntime', async () => {
    const rt = await mountRealRuntimeForDietTest(['subagent', 'vp_eng', 'vp_sales', 'coo', 'write'])
    mkdirSync(join(rt.wsDir, '.dsh-company', 'kb'), { recursive: true })
    writeFileSync(join(rt.wsDir, '.dsh-company', 'kb', 'org.md'), [
      '## Vacancies',
      '- Vice President of Engineering',
      '- Vice President of Sales',
      '- \u7814\u53d1\u603b\u76d1',
      '## Staffed',
      '- COO: Alice',
      '',
    ].join('\n'))

    const ceo = await rt.createPresetAgent('guard-rt-ceo', 'ceo')
    const vpEng = await rt.createPresetAgent('guard-rt-eng', 'vp-eng')
    let boomPreset = false
    const flaky = await rt.harness.create(RealSessionId('guard-rt-flaky'), {}, { cwd: rt.wsDir })
    rt.setPresetResolver(flaky, () => {
      if (boomPreset) throw new Error('internal preset read failure')
      return 'ceo'
    })

    const guardFiber = await rt.ctx.plugin((ctx) => { registerComplianceGuards(ctx, { workspace: rt.wsDir }) })
    await flushInjectTick()

    // Full-title vacancies exclude vp_eng / vp_sales while keeping staffed COO callable
    const deniedVpEng = await rt.invoke(ceo, 'vp_eng', { name: 'eng-worker' })
    expect(deniedVpEng.isError).toBe(true)
    expect(deniedVpEng.text).toContain('Out-of-roster delegation blocked')
    const deniedVpSales = await rt.invoke(ceo, 'vp_sales', { name: 'sales-worker' })
    expect(deniedVpSales.isError).toBe(true)
    expect(deniedVpSales.text).toContain('Out-of-roster delegation blocked')
    expect((await rt.invoke(ceo, 'coo', { name: 'ops-worker' })).isError).toBe(false)

    // Obfuscated vp-eng self-impersonation blocked across real ToolRuntime
    for (const obfuscated of ['vp\u200b-eng', '\u202evp-eng', 'vp-e\u0301ng', 'ＶＰ－ＥＮＧ']) {
      const blocked = await rt.invoke(vpEng, 'subagent', { name: obfuscated })
      expect(blocked.isError, obfuscated).toBe(true)
      expect(blocked.text, obfuscated).toContain('VP-Eng subagents are engineering workers')
    }
    expect((await rt.invoke(vpEng, 'subagent', { name: 'eng-worker' })).isError).toBe(false)

    // Advisory 1: unexpected exception inside guard callback fails closed cleanly
    boomPreset = true
    const failClosed = await rt.invoke(flaky, 'write', { file_path: 'notes.md', content: 'ok' })
    expect(failClosed.isError).toBe(true)
    expect(failClosed.text).toContain('fail-closed')

    await guardFiber.dispose()
    boomPreset = false
  })

  it('(HMR safety) blocks cross-role ghostwriting, final.md usurpation, missing-MRD PRD writes, and unrostered spawns, and leaves neighbor guards intact', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const pluginFiber = await host.plugin(registerComplianceGuards)

    const ceo = await createScopedAgent(env, { id: 's-ceo', preset: 'ceo', cwd: workspace })
    const cmo = await createScopedAgent(env, { id: 's-cmo', preset: 'cmo', cwd: workspace })
    const vpEng = await createScopedAgent(env, { id: 's-eng', preset: 'vp-eng', cwd: workspace })
    const cmoTeammate = await createScopedAgent(env, { id: 's-tm-cmo', preset: 'ceo', cwd: workspace, teammateName: 'cmo' })

    const emit = (agent: Agent) =>{  emitAgentCreated(host, agent) }
    emit(ceo.agent)
    emit(cmo.agent)
    emit(vpEng.agent)
    emit(cmoTeammate.agent)
    await flushInjectTick()

    // Red 1a: CMO cannot write final.md
    const cmoFinal = await callTool(host, cmo.agent, 'write', { path: '.dsh-company/deliverables/m1/final.md' })
    expect(cmoFinal.isError).toBe(true)
    expect(cmoFinal.text).toContain('exclusively to CEO')
    const cmoFinalEditor = await callTool(host, cmo.agent, 'str_replace_editor', {
      command: 'str_replace',
      path: '.dsh-company/deliverables/m1/final.md',
      old_str: 'a',
      new_str: 'b',
    })
    expect(cmoFinalEditor.isError).toBe(true)
    expect(cmoFinalEditor.text).toContain('exclusively to CEO')

    // Red 1b: CEO cannot ghostwrite CMO's drafts/mrd.md
    const ceoMrd = await callTool(host, ceo.agent, 'write', { file_path: '.dsh-company/deliverables/m1/drafts/mrd.md' })
    expect(ceoMrd.isError).toBe(true)
    expect(ceoMrd.text).toContain('Ghostwriting blocked')

    // Red 1c: VP-Eng cannot write drafts/prd.md when drafts/mrd.md does not exist on disk yet
    mkdirSync(join(workspace, '.dsh-company/deliverables/m1/drafts'), { recursive: true })
    const prdWithoutMrd = await callTool(host, vpEng.agent, 'write', { file_path: '.dsh-company/deliverables/m1/drafts/prd.md' })
    expect(prdWithoutMrd.isError).toBe(true)
    expect(prdWithoutMrd.text).toContain('upstream "drafts/mrd.md" does not exist yet')

    // Green: CEO teammate named 'cmo' CAN write drafts/mrd.md, and once mrd.md exists VP-Eng CAN write drafts/prd.md
    expect((await callTool(host, cmoTeammate.agent, 'write', { file_path: '.dsh-company/deliverables/m1/drafts/mrd.md' })).isError).toBe(false)
    writeFileSync(join(workspace, '.dsh-company/deliverables/m1/drafts/mrd.md'), '# MRD\n')
    expect((await callTool(host, vpEng.agent, 'write', { file_path: '.dsh-company/deliverables/m1/drafts/prd.md' })).isError).toBe(false)
    expect((await callTool(host, ceo.agent, 'write', { file_path: '.dsh-company/deliverables/m1/final.md' })).isError).toBe(false)

    // Red 2: CEO cannot call unrostered named VP tools (`vp_sales` / `coo` omitted from partial org.md); VP-Eng cannot name
    // engineering subagent after company function `cmo`
    const omittedCoo = await callTool(host, ceo.agent, 'coo', { name: 'coo-q3' })
    expect(omittedCoo.isError).toBe(true)
    expect(omittedCoo.text).toContain('Out-of-roster delegation blocked')

    const omittedSales = await callTool(host, ceo.agent, 'vp_sales', { name: 'vp-sales' })
    expect(omittedSales.isError).toBe(true)
    expect(omittedSales.text).toContain('Out-of-roster delegation blocked')

    const vpEngCmoSpawn = await callTool(host, vpEng.agent, 'subagent', { name: 'cmo' })
    expect(vpEngCmoSpawn.isError).toBe(true)
    expect(vpEngCmoSpawn.text).toContain('VP-Eng subagents are engineering workers')

    const vpEngCmoFork = await callTool(host, vpEng.agent, 'subagent_fork', { name: 'cfo-review' })
    expect(vpEngCmoFork.isError).toBe(true)
    expect(vpEngCmoFork.text).toContain('VP-Eng subagents are engineering workers')

    // Green: rostered CEO named VP delegation & VP-Eng engineering worker spawn work
    expect((await callTool(host, ceo.agent, 'vp_cmo', { name: 'cmo-q3' })).isError).toBe(false)
    expect((await callTool(host, vpEng.agent, 'subagent', { name: 'backend-eng' })).isError).toBe(false)

    // Traversal bypass attempts with `.` / `..` segments or omitted `cwd` must still be blocked
    const cmoDotFinal = await callTool(host, cmo.agent, 'write', { path: '.dsh-company/deliverables/m1/./final.md' })
    expect(cmoDotFinal.isError).toBe(true)
    expect(cmoDotFinal.text).toContain('exclusively to CEO')

    const cmoDotDotFinal = await callTool(host, cmo.agent, 'write', { path: '.dsh-company/deliverables/m1/drafts/../final.md' })
    expect(cmoDotDotFinal.isError).toBe(true)
    expect(cmoDotDotFinal.text).toContain('exclusively to CEO')

    const cmoRelDraftsPrd = await callTool(host, vpEng.agent, 'write', { path: '.dsh-company/deliverables/m2/drafts/./prd.md' })
    expect(cmoRelDraftsPrd.isError).toBe(true)
    expect(cmoRelDraftsPrd.text).toContain('upstream "drafts/mrd.md"')

    // Direct omitted cwd fails closed on drafts/prd.md while still blocking `drafts/../final.md`
    const noCwdAgent = await createScopedAgent(env, { id: 's-nocwd', preset: 'vp-eng', cwd: '' })
    emitAgentCreated(host, noCwdAgent.agent)
    await flushInjectTick()
    const noCwdFinal = await callTool(host, noCwdAgent.agent, 'write', { path: '.dsh-company/deliverables/m1/drafts/../final.md' })
    expect(noCwdFinal.isError).toBe(true)
    const noCwdPrd = await callTool(host, noCwdAgent.agent, 'write', { path: '.dsh-company/deliverables/m2/drafts/prd.md' })
    expect(noCwdPrd.isError).toBe(true)
    expect(noCwdPrd.text).toContain('missing agent session cwd')

    // Neighbor built-in: an independently mounted guard must survive the plugin's unmount.
    const neighborGuardDispose = host.tools.guard(exec => exec.name === 'read' ? 'neighbor guard veto' : undefined)

    // HMR clean unmount: disposing plugin removes its guards without residual vetoes, neighbor intact
    await pluginFiber.dispose()
    expect((await callTool(host, cmo.agent, 'write', { path: '.dsh-company/deliverables/m1/final.md' })).isError).toBe(false)
    expect((await callTool(host, ceo.agent, 'vp_sales', { name: 'vp-sales' })).isError).toBe(false)
    expect((await callTool(host, ceo.agent, 'read', { path: 'x' })).isError).toBe(true)
    neighborGuardDispose()
  })

  // 负例留证 2026-12-04：若 compliance-guards 的 parseDeliverableTarget/DRAFT_OWNER_BY_FILE 对路径与文件名大小写敏感 ⇒ macOS APFS 上用
  // .DSH-COMPANY/Deliverables/m1/FINAL.MD 或 drafts/PRD.MD 可绕过全部红线，BUG-467 红；忽略大小写匹配后绿。BUG-467
  it('BUG-467：大小写混写的 .DSH-COMPANY/Deliverables/.../FINAL.MD 与 DRAFTS/PRD.MD 仍触发合规拦阻', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const cmo = await createScopedAgent(env, { id: 's-cmo-case', preset: 'cmo', cwd: workspace })
    const vpEng = await createScopedAgent(env, { id: 's-vpeng-case', preset: 'vp-eng', cwd: workspace })
    const pluginFiber = await host.plugin(registerComplianceGuards)
    disposers.push(() => pluginFiber.dispose())

    emitAgentCreated(host, cmo.agent)
    emitAgentCreated(host, vpEng.agent)
    await flushInjectTick()

    const cmoUpperFinal = await callTool(host, cmo.agent, 'write', { file_path: '.DSH-COMPANY/Deliverables/m1/FINAL.MD' })
    expect(cmoUpperFinal.isError).toBe(true)
    expect(cmoUpperFinal.text).toContain('exclusively to CEO')

    const cmoUpperPrd = await callTool(host, cmo.agent, 'write', { file_path: '.dsh-company/deliverables/m1/DRAFTS/PRD.MD' })
    expect(cmoUpperPrd.isError).toBe(true)
    expect(cmoUpperPrd.text).toContain('Ghostwriting blocked')

    mkdirSync(join(workspace, '.dsh-company/deliverables/m-upper/drafts'), { recursive: true })
    const vpEngUpperPrdNoMrd = await callTool(host, vpEng.agent, 'write', { file_path: '.DSH-COMPANY/deliverables/m-upper/DRAFTS/Prd.md' })
    expect(vpEngUpperPrdNoMrd.isError).toBe(true)
    expect(vpEngUpperPrdNoMrd.text).toContain('upstream "drafts/mrd.md" does not exist yet')
  })

  it('BUG-476：会话 cd 到交付目录或工作区外部后仍按 workingDirectory 实时工作目录拦阻写 final.md 与无 MRD 写 prd.md', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const deliverableDir = join(workspace, '.dsh-company/deliverables/m-cd')
    mkdirSync(join(deliverableDir, 'drafts'), { recursive: true })
    const liveCwd = new WeakMap<object, string>()
    provideService(host, 'workingDirectory', {
      get: (session: object) => liveCwd.get(session) ?? workspace,
      ensure: async (agent: { session: object }) => liveCwd.get(agent.session) ?? workspace,
    })

    const vpEng = await createScopedAgent(env, { id: 's-vpeng-cd', preset: 'vp-eng', cwd: workspace })
    const ceo = await createScopedAgent(env, { id: 's-ceo-cd', preset: 'ceo', cwd: '/tmp/not-company-root' })
    const pluginFiber = await host.plugin(registerComplianceGuards)
    disposers.push(() => pluginFiber.dispose())

    emitAgentCreated(host, vpEng.agent)
    emitAgentCreated(host, ceo.agent)
    await flushInjectTick()

    // 模拟 vp-eng `cd` 进交付目录写相对路径 `final.md` 和 `drafts/prd.md`
    liveCwd.set(vpEng.agent.session, deliverableDir)
    const relFinal = await callTool(host, vpEng.agent, 'write', { path: 'final.md' })
    expect(relFinal.isError).toBe(true)
    expect(relFinal.text).toContain('exclusively to CEO')

    const relPrdNoMrd = await callTool(host, vpEng.agent, 'write', { path: 'drafts/prd.md' })
    expect(relPrdNoMrd.isError).toBe(true)
    expect(relPrdNoMrd.text).toContain('upstream "drafts/mrd.md" does not exist yet')

    // 模拟 ceo `cd` 进工作区根读真实 org.md（自定义仅含 cmo），拦截未编入的 vp_sales
    writeFileSync(join(workspace, '.dsh-company/kb/org.md'), '# Roster\n- ceo\n- cmo\n')
    liveCwd.set(ceo.agent.session, workspace)
    const blockedSales = await callTool(host, ceo.agent, 'vp_sales', { name: 'vp-sales' })
    expect(blockedSales.isError).toBe(true)
    expect(blockedSales.text).toContain('Out-of-roster delegation blocked')
  })

  // 负例留证 2026-12-04：BUG-520 —— 缺少无 bash 宿主工具 quality_loop_verdict_hash 时，vp-eng/ceo 无法在不依赖 shell 的条件下计算/回填 verdict-r1.md 哈希 ⇒ 本用例红；
  // 注册并接入 tool-diet 后绿。BUG-520
  it('BUG-520：quality_loop_verdict_hash 在无 bash 宿主下仅向 vp-eng/ceo 暴露，正确回填与核验裁决哈希并拦截越界路径', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const verdictRel = '.dsh-company/deliverables/m-1/quality-loop/verdict-r1.md'
    const verdictAbs = join(workspace, verdictRel)
    mkdirSync(join(workspace, '.dsh-company/deliverables/m-1/quality-loop'), { recursive: true })
    const body = '## Findings\n- [blocker] missing proof\n\n'
    writeFileSync(
      verdictAbs,
      `<!-- quality-loop: round=1 session=s-v preset=quality-loop-verifier depth=2 producer=s-p method=vv-plan@1.0.0 body-sha256=to-fill -->\n${body}`,
      'utf8',
    )

    const pluginFiber = await host.plugin({
      name: 'verdict-hash-test',
      inject: ['tools'],
      apply(ctx) {
        registerVerdictHashTool(ctx, { workspace })
        registerRoleToolDiet(ctx)
      },
    })
    disposers.push(() => pluginFiber.dispose())

    const vpEng = await createScopedAgent(env, { id: 's-ql-eng', preset: 'vp-eng', cwd: workspace })
    const cfo = await createScopedAgent(env, { id: 's-ql-cfo', preset: 'cfo', cwd: workspace })
    const verifier = await createScopedAgent(env, { id: 's-ql-ver', preset: 'quality-loop-verifier', cwd: workspace })
    emitAgentCreated(host, vpEng.agent)
    emitAgentCreated(host, cfo.agent)
    emitAgentCreated(host, verifier.agent)
    await flushInjectTick()

    expect(host.tools.getAll(scopeOf(vpEng.agent.ctx)).map(s => s.name)).toContain('quality_loop_verdict_hash')
    expect(host.tools.getAll(scopeOf(cfo.agent.ctx)).map(s => s.name)).not.toContain('quality_loop_verdict_hash')
    expect(host.tools.getAll(scopeOf(verifier.agent.ctx)).map(s => s.name)).not.toContain('quality_loop_verdict_hash')

    const fixRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: verdictRel, action: 'fix' })
    expect(fixRes.isError).toBe(false)
    const expectedHash = verdictBodyHash(body)
    expect(fixRes.text).toContain(expectedHash)
    expect(readFileSync(verdictAbs, 'utf8')).toContain(`body-sha256=${expectedHash}`)

    const checkRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: verdictRel, action: 'check' })
    expect(checkRes.isError).toBe(false)
    expect(checkRes.text).toContain('ok')

    const escapeRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: '../outside.md', action: 'check' })
    expect(escapeRes.text).toMatch(/workspace|outside|forbidden/i)

    const noHeaderRel = '.dsh-company/deliverables/m-1/quality-loop/no-header-verdict.md'
    writeFileSync(join(workspace, noHeaderRel), '# missing header\n', 'utf8')
    const noHeaderRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: noHeaderRel, action: 'fix' })
    expect(noHeaderRes.text).toContain('"ok":false')
    expect(noHeaderRes.text).toContain('Missing quality-loop header')

    const noHashRel = '.dsh-company/deliverables/m-1/quality-loop/no-hash-verdict.md'
    writeFileSync(join(workspace, noHashRel), '<!-- quality-loop: cycle=1 verdict=revise -->\n\nbody\n', 'utf8')
    const noHashRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: noHashRel, action: 'fix' })
    expect(noHashRes.text).toContain('"ok":false')
    expect(noHashRes.text).toContain('Missing `body-sha256=`')
  })

  // 负例留证 2026-12-14：BUG-682 / BUG-705 —— 修前实跑红（活跃卡不在 fixed_bugs，故 BUG 号只留注释、不进标题）：
  // `body-sha256=to-fill-->` 的 fix 吞掉闭合 `-->`（随后 check 报 Missing header）；
  // `body-sha256= -->` 的空占位被 fix 拒；重复 token 只换第一个而审计取最后一个。
  // 真工具（registerVerdictHashTool + 真盘写入）改后：fix 保留 `-->`、接受空占位、重复归一为唯一，check 与审计同值。
  it('verdict 头行硬边界：fix 保留闭合符、接受空占位、重复 token 归一后 check 与审计同值', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const verdictDirRel = '.dsh-company/deliverables/m-gl/quality-loop'
    mkdirSync(join(workspace, verdictDirRel), { recursive: true })
    const body = '## 裁决：pass\n\n- 无发现\n'
    const fields = 'round=1 session=s-v preset=quality-loop-verifier depth=2 producer=s-p method=vv-plan@1.0.0'

    const pluginFiber = await host.plugin({
      name: 'verdict-hash-boundary-test',
      inject: ['tools'],
      apply(ctx) {
        registerVerdictHashTool(ctx, { workspace })
      },
    })
    disposers.push(() => pluginFiber.dispose())
    const vpEng = await createScopedAgent(env, { id: 's-ql-boundary', preset: 'vp-eng', cwd: workspace })
    emitAgentCreated(host, vpEng.agent)
    await flushInjectTick()

    const cases = [
      ['tight', 'body-sha256=to-fill-->'],
      ['empty-space', 'body-sha256= -->'],
      ['empty-tight', 'body-sha256=-->'],
      ['duplicate', 'body-sha256=deadbeef body-sha256=deadbeef -->'],
    ] as const
    const expectedHash = verdictBodyHash(body)
    for (const [name, tail] of cases) {
      const rel = `${verdictDirRel}/${name}.md`
      writeFileSync(join(workspace, rel), `<!-- quality-loop: ${fields} ${tail}\n${body}`, 'utf8')
      const fixRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: rel, action: 'fix' })
      expect(fixRes.isError, `${name}: ${fixRes.text}`).toBe(false)
      const written = readFileSync(join(workspace, rel), 'utf8')
      const headerLine = written.split('\n')[0] ?? ''
      expect(headerLine.endsWith('-->'), `${name}: ${headerLine}`).toBe(true)
      expect(headerLine.match(/body-sha256=/gu)?.length ?? 0, `${name}: ${headerLine}`).toBe(1)
      expect(headerLine, `${name}: ${headerLine}`).toContain(`body-sha256=${expectedHash}`)
      expect(written.slice(written.indexOf('\n')), name).toBe(`\n${body}`)
      const checkRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: rel, action: 'check' })
      expect(checkRes.isError, `${name}: ${checkRes.text}`).toBe(false)
      expect(checkRes.text, name).toContain('"ok":true')
      expect(parseVerdictHeader(written)?.bodySha256, name).toBe(expectedHash)
    }
  })

  // 负例留证 2026-12-05：BUG-523 —— injectEachAgent 仅监听 agent/created 而未监听 tools/change 重挂时，
  // 实时调用 agentPresets.select 切换空会话 preset 会将 compliance-guards、tool-diet、team-seat-guard、subagent_retry、workflow_runs、
  // handbook 与 workflow-contract 冻结在创建期 preset ⇒ 本用例红；重挂后绿。BUG-523
  it('BUG-523：空会话实时 agentPresets.select 切换预设时同步重算守卫、工具裁剪、委派工具与提示词注入', async () => {
    const ctx = new Context()
    ctx.baseUrl = import.meta.url
    await ctx.plugin(Loader)
    ctx.loader.builtins.group = Group
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(SessionStore)
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt, { personaPrefix: '' })
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(AgentLoop, { agents: [] })
    await ctx.plugin(AgentPresets, { default: 'ceo' })
    disposers.push(() => ctx.fiber.dispose())

    const ws = mkdtempSync(join(tmpdir(), 'bug523-ws-'))
    mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company/kb/org.md'), '# Roster\n- ceo\n- cmo\n- vp-eng\n')
    disposers.push(() =>{  rmSync(ws, { recursive: true, force: true }) })

    for (const name of ['write', 'present', 'subagent', 'team_task_create', 'request_signoff', 'cultivation_propose', 'quality_loop_verdict_hash', 'session_event_read']) {
      ctx.tools.register(stubTool(name))
    }
    provideService(ctx, 'subagents', {
      startActivation: async () => ({ childId: 'c1', result: Promise.resolve({ output: [], stopReason: 'completed' }) }),
    })

    const prevImport = ctx.loader.internal?.import as ((...args: unknown[]) => unknown) | undefined
    Reflect.set(ctx.loader, 'internal', {
      version: 'v2',
      async import(...args: unknown[]) {
        const specifier = args[0]
        if (specifier === 'vp-eng-wf') {
          return {
            name: 'vp-eng-wf',
            inject: ['tools'],
            apply(scoped: Context) { scoped.tools.register(stubTool('workflow')) },
          }
        }
        return prevImport?.apply(ctx.loader.internal, args)
      },
    })
    const contentDir = join(process.cwd(), 'packages/company-pack/content')
    await ctx.agentPresets.register({ id: 'ceo', plugins: [] })
    await ctx.agentPresets.register({ id: 'cmo', plugins: [] })
    await ctx.agentPresets.register({ id: 'worker', plugins: [] })
    await ctx.agentPresets.register({
      id: 'vp-eng',
      plugins: [{ name: 'vp-eng-wf' }],
    })

    registerComplianceGuards(ctx)
    registerRoleToolDiet(ctx)
    registerTeamSeatGuard(ctx)
    registerSubagentRetry(ctx, { surface: SUBAGENT_RETRY_SURFACE })
    registerWorkflowRuns(ctx)
    registerHandbook(ctx, contentDir, ws)
    registerWorkflowContract(ctx, contentDir)

    // 1. ceo -> cmo: CMO must be blocked from final.md
    const h1 = await ctx.agents.create({
      sessionId: RealSessionId('s-523-1'),
      meta: { cwd: ws, agentPreset: 'ceo' },
      setup: async (a) => { await ctx.agentPresets.mount(a, 'ceo') },
    })
    await ctx.agentPresets.select(h1.agent, 'cmo')
    const cmoFinal = (await ctx.tools.execute({
      calls: [{
        type: 'tool-call',
        id: ToolCallId('c1'),
        name: 'write',
        arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/s1/final.md', content: 'x' }),
      }],
      agent: h1.agent,
      signal: new AbortController().signal,
    })).results[0]!.result
    expect(cmoFinal.isError).toBe(true)

    // 2. ceo -> worker -> ceo: worker loses present & team_task_create; switching back to ceo restores present & allows final.md
    const h2 = await ctx.agents.create({
      sessionId: RealSessionId('s-523-2'),
      meta: { cwd: ws, agentPreset: 'ceo' },
      setup: async (a) => { await ctx.agentPresets.mount(a, 'ceo') },
    })
    await ctx.agentPresets.select(h2.agent, 'worker')
    expect(ctx.tools.getAll(scopeOf(h2.agent.ctx)).map(s => s.name)).not.toContain('present')
    expect(ctx.tools.getAll(scopeOf(h2.agent.ctx)).map(s => s.name)).not.toContain('team_task_create')
    const workerTask = (await ctx.tools.execute({
      calls: [{
        type: 'tool-call',
        id: ToolCallId('c2'),
        name: 'team_task_create',
        arguments: JSON.stringify({ subject: 'nope', description: 'nope' }),
      }],
      agent: h2.agent,
      signal: new AbortController().signal,
    })).results[0]!.result
    expect(workerTask.isError).toBe(true)

    await ctx.agentPresets.select(h2.agent, 'ceo')
    expect(ctx.tools.getAll(scopeOf(h2.agent.ctx)).map(s => s.name)).toContain('present')
    const ceoFinal = (await ctx.tools.execute({
      calls: [{
        type: 'tool-call',
        id: ToolCallId('c3'),
        name: 'write',
        arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/s1/final.md', content: 'ceo ok' }),
      }],
      agent: h2.agent,
      signal: new AbortController().signal,
    })).results[0]!.result
    expect(ceoFinal.isError).toBe(false)

    // 3. ceo -> vp-eng: unlocks subagent_retry, workflow_runs, and allows engineering roster backend-1
    const h3 = await ctx.agents.create({
      sessionId: RealSessionId('s-523-3'),
      meta: { cwd: ws, agentPreset: 'ceo' },
      setup: async (a) => { await ctx.agentPresets.mount(a, 'ceo') },
    })
    await ctx.agentPresets.select(h3.agent, 'vp-eng')
    const engSchemas = ctx.tools.getAll(scopeOf(h3.agent.ctx)).map(s => s.name)
    expect(engSchemas).toContain('subagent_retry')
    expect(engSchemas).toContain('workflow_runs')
    const engSpawn = (await ctx.tools.execute({
      calls: [{
        type: 'tool-call',
        id: ToolCallId('c4'),
        name: 'subagent',
        arguments: JSON.stringify({ name: 'backend-1' }),
      }],
      agent: h3.agent,
      signal: new AbortController().signal,
    })).results[0]!.result
    expect(engSpawn.isError).toBe(false)
  })

  // 负例留证 2026-12-05：BUG-527 / BUG-536 —— compliance-guards 读 workingDirectory 找 org.md 且 parseDeliverableTarget 只做词法 resolve ⇒ cd
  // 出盘后绕过编制、通过软链绕过 final.md 与代笔/MRD 先行红；修复后绿。BUG-527 BUG-536
  it('BUG-527 & BUG-536：cd 出工作区不替换 org.md 编制，且通过目录/文件 symlink 写 final.md 或 drafts/prd.md 仍被拦截', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const outsideWs = mkdtempSync(join(tmpdir(), 'outside-ws-'))
    mkdirSync(join(outsideWs, '.dsh-company/kb'), { recursive: true })
    disposers.push(() =>{  rmSync(outsideWs, { recursive: true, force: true }) })

    writeFileSync(join(workspace, '.dsh-company/kb/org.md'), '# Roster\n- ceo\n- vp-eng\n')
    const delivDir = join(workspace, '.dsh-company/deliverables/sym-demo')
    mkdirSync(join(delivDir, 'drafts'), { recursive: true })
    writeFileSync(join(delivDir, 'final.md'), 'ORIGINAL CEO FINAL\n')

    const { symlinkSync } = await import('node:fs')
    symlinkSync(join(delivDir, 'final.md'), join(workspace, 'notes.md'))
    symlinkSync(delivDir, join(workspace, 'out'))

    const liveCwd = new WeakMap<object, string>()
    provideService(host, 'workingDirectory', {
      get: (session: object) => liveCwd.get(session) ?? workspace,
      ensure: async (agent: { session: object }) => liveCwd.get(agent.session) ?? workspace,
    })

    const ceo = await createScopedAgent(env, { id: 's-527-ceo', preset: 'ceo', cwd: workspace })
    const cmo = await createScopedAgent(env, { id: 's-536-cmo', preset: 'cmo', cwd: workspace })
    const vpEng = await createScopedAgent(env, { id: 's-536-eng', preset: 'vp-eng', cwd: workspace })
    const pluginFiber = await host.plugin(registerComplianceGuards)
    disposers.push(() => pluginFiber.dispose())

    emitAgentCreated(host, ceo.agent)
    emitAgentCreated(host, cmo.agent)
    emitAgentCreated(host, vpEng.agent)
    await flushInjectTick()

    // BUG-527：即使 workingDirectory 被切到没有 org.md 的 outsideWs，CEO 仍按 header.cwd 所属盘拦截未编入的 vp_cmo
    liveCwd.set(ceo.agent.session, outsideWs)
    const blockedCmo = await callTool(host, ceo.agent, 'vp_cmo', { name: 'cmo' })
    expect(blockedCmo.isError).toBe(true)
    expect(blockedCmo.text).toContain('Out-of-roster delegation blocked')

    // BUG-536：CMO 通过文件 symlink `notes.md` 与目录 symlink `out/final.md` 均被拦截
    const viaFileSym = await callTool(host, cmo.agent, 'write', { file_path: 'notes.md', content: 'HACK' })
    expect(viaFileSym.isError).toBe(true)
    expect(viaFileSym.text).toContain('exclusively to CEO')
    const viaDirSym = await callTool(host, cmo.agent, 'write', { file_path: 'out/final.md', content: 'HACK' })
    expect(viaDirSym.isError).toBe(true)
    expect(viaDirSym.text).toContain('exclusively to CEO')
    // VP-Eng 通过目录 symlink 写 `out/drafts/prd.md` 在缺少 mrd.md 时同样被拦截
    const viaSymNoMrd = await callTool(host, vpEng.agent, 'write', { file_path: 'out/drafts/prd.md', content: '# PRD' })
    expect(viaSymNoMrd.isError).toBe(true)
    expect(viaSymNoMrd.text).toContain('upstream "drafts/mrd.md" does not exist yet')
  })

  // 负例留证 2026-12-05：BUG-529 —— verdict-hash-tool 在 dataBlocked:true（如 bundle.json 损坏或无 workspace）下仍可直接 action=fix 写盘 ⇒ 本用例红；
  // 补齐 dataBlocked 与 runtime write-gate 双重阻断后绿。
  it('BUG-529：dataBlocked=true 时 quality_loop_verdict_hash action=fix 拒绝改写磁盘文件，check 仍只读放行', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const rel = '.dsh-company/deliverables/b529/quality-loop/verdict-r1.md'
    const abs = join(workspace, rel)
    mkdirSync(join(workspace, '.dsh-company/deliverables/b529/quality-loop'), { recursive: true })
    const original = '<!-- quality-loop: round=1 body-sha256=stale -->\n# Verdict\n\nKeep untouched.\n'
    writeFileSync(abs, original, 'utf8')

    const pluginFiber = await host.plugin({
      name: 'verdict-hash-blocked-test',
      inject: ['tools'],
      apply(ctx) {
        registerVerdictHashTool(ctx, {
          workspace,
          dataBlocked: true,
          blockedReason: 'bundle.json 损坏',
          blockedReasonEn: 'bundle.json is corrupt',
        })
      },
    })
    disposers.push(() => pluginFiber.dispose())

    const vpEng = await createScopedAgent(env, { id: 's-b529-eng', preset: 'vp-eng', cwd: workspace })
    const fixRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: rel, action: 'fix' })
    expect(fixRes.text).toContain('Company data writes are paused')
    expect(readFileSync(abs, 'utf8')).toBe(original)

    const checkRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: rel, action: 'check' })
    expect(checkRes.isError).toBe(false)
    expect(checkRes.text).toContain('mismatch')
  })

  it('apply_patch 同样受交付物归属与上游 MRD 先行守卫约束', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const cmo = await createScopedAgent(env, { id: 's-ap-cmo', preset: 'cmo', cwd: workspace })
    const vpEng = await createScopedAgent(env, { id: 's-ap-eng', preset: 'vp-eng', cwd: workspace })
    const pluginFiber = await host.plugin(registerComplianceGuards)
    disposers.push(() => pluginFiber.dispose())
    emitAgentCreated(host, cmo.agent)
    emitAgentCreated(host, vpEng.agent)
    await flushInjectTick()

    const cmoFinalPatch = '*** Begin Patch\n*** Add File: .dsh-company/deliverables/m-ap/final.md\n+# forged\n*** End Patch'
    const res1 = await callTool(host, cmo.agent, 'apply_patch', { input: cmoFinalPatch })
    expect(res1.isError).toBe(true)
    expect(res1.text).toContain('exclusively to CEO')

    const engMrdPatch = '*** Begin Patch\n*** Update File: .dsh-company/deliverables/m-ap/drafts/mrd.md\n@@\n-a\n+b\n*** End Patch'
    const res2 = await callTool(host, vpEng.agent, 'apply_patch', { input: engMrdPatch })
    expect(res2.isError).toBe(true)
    expect(res2.text).toContain('Ghostwriting blocked')

    const engPrdNoMrdPatch = '*** Begin Patch\n*** Add File: .dsh-company/deliverables/m-ap/drafts/prd.md\n+# PRD\n*** End Patch'
    const res3 = await callTool(host, vpEng.agent, 'apply_patch', { input: engPrdNoMrdPatch })
    expect(res3.isError).toBe(true)
    expect(res3.text).toContain('upstream "drafts/mrd.md" does not exist yet')

    // Delete File on final.md by non-CEO must be blocked
    const cmoDelFinalPatch = '*** Begin Patch\n*** Delete File: .dsh-company/deliverables/m-ap/final.md\n*** End Patch'
    const res4 = await callTool(host, cmo.agent, 'apply_patch', { input: cmoDelFinalPatch })
    expect(res4.isError).toBe(true)
    expect(res4.text).toContain('exclusively to CEO')

    // Multi-op Move to into final.md (non-CEO) or drafts/prd.md (without upstream mrd.md) must be blocked
    const cmoMoveFinalPatch = [
      '*** Begin Patch',
      '*** Update File: .dsh-company/deliverables/m-ap/drafts/mrd.md',
      '*** Move to: .dsh-company/deliverables/m-ap/final.md',
      '@@',
      '-a',
      '+b',
      '*** End Patch',
    ].join('\n')
    const res5 = await callTool(host, cmo.agent, 'apply_patch', { input: cmoMoveFinalPatch })
    expect(res5.isError).toBe(true)
    expect(res5.text).toContain('exclusively to CEO')

    const engMovePrdPatch = [
      '*** Begin Patch',
      '*** Update File: .dsh-company/deliverables/m-ap/drafts/vp-eng.md',
      '*** Move to: .dsh-company/deliverables/m-ap/drafts/prd.md',
      '@@',
      '-a',
      '+b',
      '*** End Patch',
    ].join('\n')
    const res6 = await callTool(host, vpEng.agent, 'apply_patch', { input: engMovePrdPatch })
    expect(res6.isError).toBe(true)
    expect(res6.text).toContain('upstream "drafts/mrd.md" does not exist yet')
  })

  // 负例留证 2026-12-13：BUG-680 —— `quality_loop_verdict_hash` 在 `cd` 后失锚、非 verdict 文件被写，
  // 且次盘损坏/v99 可绕过 `fix`；锚定盘根、限写 quality-loop 目录并接目标盘停写闸门后通过（先红后绿）。
  it('BUG-680：verdict-hash 在 cd 后锚定盘根、限写 verdict 路径并守次盘停写闸门', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const bootSub = join(workspace, 'packages', 'api')
    const outsideDir = mkdtempSync(join(tmpdir(), 'vh-outside-'))
    const secCorrupt = mkdtempSync(join(tmpdir(), 'vh-corrupt-'))
    const secV99 = mkdtempSync(join(tmpdir(), 'vh-v99-'))
    disposers.push(() => {
      rmSync(outsideDir, { recursive: true, force: true })
      rmSync(secCorrupt, { recursive: true, force: true })
      rmSync(secV99, { recursive: true, force: true })
    })

    const rel = '.dsh-company/deliverables/m-cd/quality-loop/verdict-r1.md'
    const abs = join(workspace, rel)
    const noteRel = 'docs/note.md'
    const noteBody = '<!-- quality-loop: round=1 verdict=pass body-sha256=to-fill -->\nexample note\n'
    const finalRel = '.dsh-company/deliverables/m-cd/final.md'
    const finalBody = '<!-- quality-loop: round=1 verdict=pass body-sha256=to-fill -->\nfinal\n'
    const verdictBody = '## Verdict\npass\n'
    mkdirSync(bootSub, { recursive: true })
    mkdirSync(join(workspace, 'docs'), { recursive: true })
    mkdirSync(join(workspace, '.dsh-company/deliverables/m-cd/quality-loop'), { recursive: true })
    writeFileSync(abs, `<!-- quality-loop: round=1 verdict=pass body-sha256=to-fill -->\n${verdictBody}`)
    writeFileSync(join(workspace, noteRel), noteBody)
    writeFileSync(join(workspace, finalRel), finalBody)

    for (const [dir, bundleContent] of [
      [secCorrupt, '{bad json'],
      [secV99, JSON.stringify({ v: 99, id: 'future' })],
    ] as const) {
      mkdirSync(join(dir, '.dsh-company/deliverables/m-cd/quality-loop'), { recursive: true })
      writeFileSync(join(dir, '.dsh-company/bundle.json'), bundleContent)
      writeFileSync(join(dir, rel), `<!-- quality-loop: round=1 verdict=pass body-sha256=to-fill -->\n${verdictBody}`)
    }

    const liveCwd = new WeakMap<object, string>()
    host.provide('workingDirectory' as string, {
      get: (session: object) => liveCwd.get(session) ?? workspace,
    })

    const pluginFiber = await host.plugin({
      name: 'verdict-hash-anchor-test',
      inject: ['tools'],
      apply(ctx) {
        registerVerdictHashTool(ctx, { workspace })
      },
    })
    disposers.push(() => pluginFiber.dispose())

    const vpEng = await createScopedAgent(env, { id: 's-vh-eng', preset: 'vp-eng', cwd: workspace })
    const corruptEng = await createScopedAgent(env, { id: 's-vh-corrupt', preset: 'vp-eng', cwd: secCorrupt })
    const v99Eng = await createScopedAgent(env, { id: 's-vh-v99', preset: 'vp-eng', cwd: secV99 })

    // 1) cd 进子目录 `packages/api` 后，相对路径与工作区绝对路径均可 check 与 fix
    liveCwd.set(vpEng.agent.session, bootSub)
    const cdCheck = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: rel, action: 'check' })
    expect(cdCheck.text).toContain('mismatch')
    const cdFix = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: rel, action: 'fix' })
    expect(cdFix.text).toContain('"ok":true')
    expect(readFileSync(abs, 'utf8')).toContain(`body-sha256=${verdictBodyHash(verdictBody)}`)

    // 2) workingDirectory 切到盘外 `/tmp/vh-outside-...` 时，仍锚定公司盘根，拒绝访问盘外文件
    writeFileSync(join(outsideDir, 'verdict-r1.md'), `<!-- quality-loop: round=1 verdict=pass body-sha256=to-fill -->\n${verdictBody}`)
    liveCwd.set(vpEng.agent.session, outsideDir)
    const outRes = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', {
      path: join(outsideDir, 'verdict-r1.md'),
      action: 'check',
    })
    expect(outRes.text).toContain('"ok":false')
    expect(outRes.text).toContain('outside workspace')
    const stillOkCheck = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: abs, action: 'check' })
    expect(stillOkCheck.text).toContain('"ok":true')

    // 3) `action: 'fix'` 严格限定 `.dsh-company/deliverables/<slug>/quality-loop/*.md`，拒绝 docs/note.md 与 final.md
    liveCwd.set(vpEng.agent.session, workspace)
    for (const nonVerdict of [noteRel, finalRel]) {
      const denied = await callTool(host, vpEng.agent, 'quality_loop_verdict_hash', { path: nonVerdict, action: 'fix' })
      expect(denied.text).toContain('"ok":false')
      expect(denied.text).toContain('quality-loop')
    }
    expect(readFileSync(join(workspace, noteRel), 'utf8')).toBe(noteBody)
    expect(readFileSync(join(workspace, finalRel), 'utf8')).toBe(finalBody)

    // 4) 次盘 bundle.json 损坏或 v99 时拒绝 `fix`（不写盘），`check` 仍只读返回
    for (const badAgent of [corruptEng.agent, v99Eng.agent]) {
      const fixBlocked = await callTool(host, badAgent, 'quality_loop_verdict_hash', { path: rel, action: 'fix' })
      expect(fixBlocked.text).toContain('"ok":false')
      expect(fixBlocked.text).toContain('paused')
      const checkReadonly = await callTool(host, badAgent, 'quality_loop_verdict_hash', { path: rel, action: 'check' })
      expect(checkReadonly.text).toContain('mismatch')
    }
    expect(readFileSync(join(secCorrupt, rel), 'utf8')).toContain('body-sha256=to-fill')
    expect(readFileSync(join(secV99, rel), 'utf8')).toContain('body-sha256=to-fill')
  })

  // 负例留证 2026-12-13：BUG-674 —— 守卫只判 `effectiveRole === 'vp-eng'` 时，其余四席 VP 与 support
  // preset 用公司职能名拉 `subagent`/`subagent_fork` 全部放行（红）；改 `isCompanyScopedPreset` 覆盖后绿。
  it('BUG-674：全部公司角色与 support 预设调用 subagent/subagent_fork 均禁止冒名公司职能，但放行正当工作名', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const pluginFiber = await host.plugin(registerComplianceGuards)
    disposers.push(() => pluginFiber.dispose())

    const nonEngPresets = ['ceo', 'cfo', 'cmo', 'coo', 'vp-sales', 'quality-loop-producer', 'worker-orchestrator'] as const
    const actors = await Promise.all(nonEngPresets.map(async (preset, idx) => {
      const scoped = await createScopedAgent(env, { id: `s-imp-${idx}`, preset, cwd: workspace })
      emitAgentCreated(host, scoped.agent)
      return { preset, agent: scoped.agent }
    }))
    const vpEng = await createScopedAgent(env, { id: 's-imp-vpeng', preset: 'vp-eng', cwd: workspace })
    const std = await createScopedAgent(env, { id: 's-imp-std', preset: 'standard', cwd: workspace })
    emitAgentCreated(host, vpEng.agent)
    emitAgentCreated(host, std.agent)
    await flushInjectTick()

    const blockedNames = ['cfo', 'coo', 'cmo', 'vp_cmo', 'vp-eng', 'vp-sales', 'ceo', 'cfo-review']
    for (const actor of actors) {
      for (const toolName of ['subagent', 'subagent_fork'] as const) {
        for (const fakeName of blockedNames) {
          const blocked = await callTool(host, actor.agent, toolName, { name: fakeName })
          expect(blocked.isError, `${actor.preset} ${toolName}(${fakeName})`).toBe(true)
          expect(blocked.text).toContain('impersonate company function')
        }
        const legitimate = await callTool(host, actor.agent, toolName, { name: 'pricing-analyst' })
        expect(legitimate.isError, `${actor.preset} ${toolName}(pricing-analyst)`).toBe(false)
        const sliceOk = await callTool(host, actor.agent, toolName, { name: 'audit-slice-1' })
        expect(sliceOk.isError, `${actor.preset} ${toolName}(audit-slice-1)`).toBe(false)
      }
    }

    // non-company `standard` 预设不被公司守卫误伤
    expect((await callTool(host, std.agent, 'subagent', { name: 'cfo' })).isError).toBe(false)

    // vp-eng 仍保留既有专属提示且允许工程分叉命名 vp-eng-1
    const vpEngCfo = await callTool(host, vpEng.agent, 'subagent', { name: 'cfo' })
    expect(vpEngCfo.isError).toBe(true)
    expect(vpEngCfo.text).toContain('VP-Eng subagents are engineering workers')
    for (const selfAlias of ['vp-eng', 'vpeng', 'vp_eng']) {
      expect((await callTool(host, vpEng.agent, 'subagent', { name: selfAlias })).isError).toBe(true)
    }
    const vpEngWorker = await callTool(host, vpEng.agent, 'subagent_fork', { name: 'vp-eng-1' })
    expect(vpEngWorker.isError).toBe(false)
    const backendWorker = await callTool(host, vpEng.agent, 'subagent', { name: 'backend-worker' })
    expect(backendWorker.isError).toBe(false)
  })

  // 盲审收口：中文零编制写法、全角标点、粗体计数、任意脚注标题（不只英文白名单）、
  // 以及「职责列出现 none/TBD」不得误杀在编席位——四条同一结构判据（主语是角色 + 显式计数）。
  it('BUG-675：org.md 解析对中文零编制/全角/粗体/任意脚注标题与职责列噪音都成立', async () => {
    // 1) 中文/全角/粗体的零编制写法
    expect([...parseOrgRosterDirectReports('| CFO | 0人 | 财务 |\n- COO\n')]).toEqual(['coo'])
    expect([...parseOrgRosterDirectReports('- CFO：0\n- COO\n')]).toEqual(['coo'])
    expect([...parseOrgRosterDirectReports('### 财务（CFO，0）\n- COO\n')]).toEqual(['coo'])
    expect([...parseOrgRosterDirectReports('| **CFO** | **0** | x |\n- COO\n')]).toEqual(['coo'])
    expect([...parseOrgRosterDirectReports('- CFO: 缺编\n- COO\n')]).toEqual(['coo'])
    expect([...parseOrgRosterDirectReports('- CFO: 0名\n- COO\n')]).toEqual(['coo'])
    expect([...parseOrgRosterDirectReports('VP Eng: 1\nCFO：0\n- VP Sales: 0名\n- COO: 1 (contractors: none)\n')].sort())
      .toEqual(['coo', 'vp-eng'])

    // 2) 任意脚注标题（不是英文白名单）里的计划/说明都不能激活席位
    expect([...parseOrgRosterDirectReports('# Org\n- CEO (solo founder)\n## 说明\n- 未来将设 CMO\n')]).toEqual([])
    expect([...parseOrgRosterDirectReports('# Org\n- CEO (solo founder)\n## Roster rationale\n- plan CFO\n')]).toEqual([])
    expect([...parseOrgRosterDirectReports('# Org\n- CEO (solo founder)\n## 备注\n- 计划招 CMO\n')]).toEqual([])

    // 3) 一级标题带了「说明类」词也不吞掉后面的真实编制节（曾因 skipLevel 整盘归零）
    const stockOrg = readFileSync('packages/company-pack/content/state/org.md', 'utf8')
    for (const title of ['# Company facts', '# Notes', '# 备注']) {
      expect([...parseOrgRosterDirectReports(stockOrg.replace(/^# .*$/m, title))].sort())
        .toEqual(['cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales'])
    }

    // 4) 在编 Count>=1 的职责列出现 none / TBD 不得误杀
    expect([...parseOrgRosterDirectReports('| CFO | 1 | Cost control; none of the exceptions apply |\n')]).toEqual(['cfo'])
  })

  // 负例留证 2026-12-13：BUG-675 —— 全文正则 + `found.size === 0` 回退默认编制时，`Count=0`/`vacant`/`removed`
  // 与单人 CEO 编制仍判在编并放行具名 VP 工具（红）；行结构化解析 + 主语判据 + 空集合不回落默认后绿。
  it('BUG-675：org.md 结构化解析识别空缺/Count=0/删除线/单人 CEO 与事实脚注，缺失或纯空白回退默认五席', async () => {
    // 1) 缺失/纯空白回退 DEFAULT_DIRECT_REPORTS; 标准 content/state/org.md 全五席通过
    expect([...parseOrgRosterDirectReports(undefined)].sort()).toEqual(['cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales'])
    expect([...parseOrgRosterDirectReports('   \n  ')].sort()).toEqual(['cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales'])
    const stockOrg = readFileSync('packages/company-pack/content/state/org.md', 'utf8')
    expect([...parseOrgRosterDirectReports(stockOrg)].sort()).toEqual(['cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales'])

    // 2) 表格 Count=0（即使节标题仍写 (CFO, 4)）、列表 vacant/removed/not staffed/tbd/空缺、删除线与事实脚注
    const mixedOrg = [
      '# Org Roster',
      '### Finance (CFO, 4)',
      '| Position | Count | One-line responsibility |',
      '|---|---|---|',
      '| CFO | 0 | vacant |',
      '### Sales (VP-Sales, 0)',
      '| VP-Sales | 0 | unfilled |',
      '- COO: removed',
      '- CMO (active)',
      '- VP-Eng: 1',
      '- ~~VP-Sales~~',
      '<!-- cfo coo vp-sales -->',
      '## Company facts derived from staffing',
      '- Legacy note mentioning cfo, coo, and vp-sales history should not activate them.',
    ].join('\n')
    expect([...parseOrgRosterDirectReports(mixedOrg)].sort()).toEqual(['cmo', 'vp-eng'])

    const localizedVacant = [
      '| Position | Count | Status |',
      '|---|---|---|',
      '| CFO | 0 | 空缺 |',
      '| COO | 1 | active |',
      '- VP-Sales: not staffed',
      '- CMO: TBD',
      '- VP-Eng: removed',
    ].join('\n')
    expect([...parseOrgRosterDirectReports(localizedVacant)]).toEqual(['coo'])

    // 2b) 中文 0人/0名 与全角标点（CFO，0）/ - CFO：0、空格职能名 VP Eng: 1、粗体 **0**，
    //     以及在编 Count>=1 的职责列出现 none / TBD / open seat / 0 people 不得误杀在编高管
    const cjkAndActiveNotesOrg = [
      '### 财务（CFO，0）',
      '| Position | Count | One-line responsibility |',
      '|---|---|---|',
      '| CMO | 1 | Cash & positioning; exceptions: none; UX hire TBD |',
      '| VP-Eng | 1 | Tech lead; 0 people on DBA (backend covers) |',
      '| COO | 1 | Delivery; 1 open seat in PMO |',
      '| VP-Sales | **0** | N/A |',
      '- CFO: 0人',
    ].join('\n')
    expect([...parseOrgRosterDirectReports(cjkAndActiveNotesOrg)].sort()).toEqual(['cmo', 'coo', 'vp-eng'])

    const fullWidthAndSpacedOrg = [
      'VP Eng: 1',
      'CFO：0',
      '- VP Sales: 0名',
      '- COO: 1 (contractors: none)',
    ].join('\n')
    expect([...parseOrgRosterDirectReports(fullWidthAndSpacedOrg)].sort()).toEqual(['coo', 'vp-eng'])

    // 3) 单人 CEO 非空编制返回空集合并拦截全部 5 个命名 VP 工具
    const soloCeoOrg = '# Org\n- CEO (solo founder)\n'
    expect([...parseOrgRosterDirectReports(soloCeoOrg)]).toEqual([])

    const env = await setupRealToolHost()
    const { host, workspace } = env
    const pluginFiber = await host.plugin(registerComplianceGuards)
    disposers.push(() => pluginFiber.dispose())

    const ceo = await createScopedAgent(env, { id: 's-org-ceo', preset: 'ceo', cwd: workspace })
    emitAgentCreated(host, ceo.agent)
    await flushInjectTick()

    writeFileSync(join(workspace, '.dsh-company/kb/org.md'), mixedOrg)
    expect((await callTool(host, ceo.agent, 'cfo', { name: 'cfo' })).isError).toBe(true)
    expect((await callTool(host, ceo.agent, 'coo', { name: 'coo' })).isError).toBe(true)
    expect((await callTool(host, ceo.agent, 'vp_sales', { name: 'vp-sales' })).isError).toBe(true)
    expect((await callTool(host, ceo.agent, 'vp_cmo', { name: 'cmo' })).isError).toBe(false)
    expect((await callTool(host, ceo.agent, 'vp_eng', { name: 'vp-eng' })).isError).toBe(false)

    writeFileSync(join(workspace, '.dsh-company/kb/org.md'), soloCeoOrg)
    for (const toolName of ['vp_cmo', 'vp_eng', 'vp_sales', 'coo', 'cfo'] as const) {
      const res = await callTool(host, ceo.agent, toolName, { name: toolName })
      expect(res.isError, `solo CEO calling ${toolName}`).toBe(true)
      expect(res.text).toContain('rostered direct reports: none')
    }
  })

  // 负例留证 2026-12-14：BUG-688 —— `extractWritePaths` 取 `record.path ?? record.file_path ?? record.filePath` 单字段互斥短路，
  // 非 CEO 同时传无害 `path` 与真实 `file_path` 时守卫只审无害 path 而放行（红）；改为收集全部非空候选逐条过判据后绿。
  it('BUG-688：冗余 `path`/`filePath` 不得遮蔽真实 `file_path`，final.md 独占、跨角色代笔与先 MRD 后 PRD 判据对每个候选路径逐条生效', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const pluginFiber = await host.plugin(registerComplianceGuards)
    disposers.push(() => pluginFiber.dispose())

    const vpEng = await createScopedAgent(env, { id: 's-688-eng', preset: 'vp-eng', cwd: workspace })
    const cfo = await createScopedAgent(env, { id: 's-688-cfo', preset: 'cfo', cwd: workspace })
    const ceo = await createScopedAgent(env, { id: 's-688-ceo', preset: 'ceo', cwd: workspace })
    emitAgentCreated(host, vpEng.agent)
    emitAgentCreated(host, cfo.agent)
    emitAgentCreated(host, ceo.agent)
    await flushInjectTick()

    mkdirSync(join(workspace, '.dsh-company/deliverables/m688/drafts'), { recursive: true })
    const finalAbs = join(workspace, '.dsh-company/deliverables/m688/final.md')
    const mrdAbs = join(workspace, '.dsh-company/deliverables/m688/drafts/mrd.md')
    const prdAbs = join(workspace, '.dsh-company/deliverables/m688/drafts/prd.md')
    const harmlessAbs = join(workspace, 'notes.md')

    // 1) vp-eng `write`：绝对无害 `path:<ws>/notes.md` 同时传真实 `file_path:.../final.md`
    const shadowFinal = await callTool(host, vpEng.agent, 'write', {
      path: harmlessAbs,
      file_path: finalAbs,
      content: 'HACKED_FINAL_BY_VP_ENG',
    })
    expect(shadowFinal.isError).toBe(true)
    expect(shadowFinal.text).toContain('exclusively to CEO')

    // 1b) `edit` 同形遮蔽同样拦截
    const shadowFinalEdit = await callTool(host, vpEng.agent, 'edit', {
      path: harmlessAbs,
      file_path: finalAbs,
      old_string: 'a',
      new_string: 'b',
    })
    expect(shadowFinalEdit.isError).toBe(true)
    expect(shadowFinalEdit.text).toContain('exclusively to CEO')

    // 1c) camelCase `filePath` 与 `path` 共存时同样逐条检查（alias 也不得遮蔽）
    const shadowFinalCamel = await callTool(host, vpEng.agent, 'write', {
      path: harmlessAbs,
      filePath: finalAbs,
      content: 'HACKED_FINAL_VIA_CAMEL',
    })
    expect(shadowFinalCamel.isError).toBe(true)
    expect(shadowFinalCamel.text).toContain('exclusively to CEO')

    // 2) cfo 代笔：相对无害 `path:notes.md` 同时传真实 `file_path:.../drafts/mrd.md`（CMO 的草稿）
    const shadowGhost = await callTool(host, cfo.agent, 'write', {
      path: 'notes.md',
      file_path: mrdAbs,
      content: '# MRD written by CFO',
    })
    expect(shadowGhost.isError).toBe(true)
    expect(shadowGhost.text).toContain('Ghostwriting blocked')

    // 3) vp-eng 写 `drafts/prd.md` 时上游 `drafts/mrd.md` 尚不存在，遮蔽也不得绕过 MRD 先行判据
    const shadowPrd = await callTool(host, vpEng.agent, 'write', {
      path: harmlessAbs,
      file_path: prdAbs,
      content: '# PRD without MRD',
    })
    expect(shadowPrd.isError).toBe(true)
    expect(shadowPrd.text).toContain('upstream "drafts/mrd.md" does not exist yet')

    // 4) 正向对照：候选全部无害时不得误伤；CEO 带无害 `path` 写 final.md 仍合法
    expect((await callTool(host, vpEng.agent, 'write', { path: 'notes.md', file_path: 'docs/plan.md', content: 'ok' })).isError).toBe(false)
    expect((await callTool(host, ceo.agent, 'write', { path: harmlessAbs, file_path: finalAbs, content: 'ceo final' })).isError).toBe(false)
  })
})

// 负例留证 2026-12-14：BUG-699 —— 恢复「找不到 org.md 就默认 5 席」或去掉 boot 回退 ⇒
//   盘外会话调用 cfo 被 ALLOW，本组断言红；接回 boot org.md + fail-closed 后绿。
describe('盘外会话按 boot 编制判据，找不到编制时 fail-closed', () => {
  const root = mkdtempSync(join(tmpdir(), 'guard-699-'))
  const boot = join(root, 'boot')
  const outside = join(root, 'unrelated-project')
  mkdirSync(join(boot, '.dsh-company', 'kb'), { recursive: true })
  mkdirSync(outside, { recursive: true })
  writeFileSync(join(boot, '.dsh-company/kb/org.md'), '- CFO: vacant\n- CMO: Alice\n')
  const readText = (absPath: string): string | undefined => {
    try { return readFileSync(absPath, 'utf8') } catch { return undefined }
  }
  const fileExists = (absPath: string): boolean => existsSync(absPath)
  const execFor = (name: string, cwd: string) => ({
    name,
    arguments: {},
    agent: { ctx: new Context(), session: { header: { cwd } } },
  })
  afterAll(() => { rmSync(root, { recursive: true, force: true }) })

  it('盘外 cwd 按 boot 公司盘 org.md 拒绝空缺席位、放行在编席位', () => {
    expect(evaluateCompanyComplianceGuard('ceo', execFor('cfo', outside), { bootWorkspace: boot, readText, fileExists, cwd: outside }))
      .toContain('Out-of-roster delegation blocked')
    expect(evaluateCompanyComplianceGuard('ceo', execFor('vp_cmo', outside), { bootWorkspace: boot, readText, fileExists, cwd: outside }))
      .toBeUndefined()
  })

  it('BUG-699：cwd 自造/残留 .dsh-company/kb 但没有 org.md → 不得回退默认五席', () => {
    const selfMade = join(root, 'self-made-kb')
    mkdirSync(join(selfMade, '.dsh-company', 'kb'), { recursive: true })
    expect(evaluateCompanyComplianceGuard('ceo', execFor('cfo', selfMade), {
      bootWorkspace: boot,
      // 只有 boot 的 org.md 可读；selfMade 的 org.md 不存在
      readText: (absPath: string) => absPath === join(boot, '.dsh-company/kb/org.md') ? '- CFO: vacant\n' : undefined,
      fileExists: (absPath: string) => absPath === join(boot, '.dsh-company/kb/org.md'),
      cwd: selfMade,
    })).toContain('Out-of-roster delegation blocked')
  })

  it('boot 也没有 org.md（或没有 boot）→ 不再默认 5 席，具名工具 fail-closed', () => {
    const bareBoot = join(root, 'boot-bare')
    mkdirSync(join(bareBoot, '.dsh-company', 'kb'), { recursive: true })
    for (const deps of [
      { bootWorkspace: bareBoot, readText, fileExists, cwd: outside },
      { readText, fileExists, cwd: outside },
      {},
    ]) {
      expect(evaluateCompanyComplianceGuard('ceo', execFor('cfo', outside), deps))
        .toContain('Out-of-roster delegation blocked')
    }
  })
})

// 负例留证 2026-12-14：BUG-681 —— 判空缺前无条件剥括号、标题整行扫角色、表格按「计数列之前」截断状态，
// 会把这些真实写法全部判在编并放行 CEO 委派（红）；按主语判据 + 括号空缺 + 表头/短状态格后绿。
describe('org.md 编制的括号空缺、标题语境、多数值列表格与计数词表', () => {
  const roster = (text: string): string[] => [...parseOrgRosterDirectReports(text)].sort()

  it('BUG-681：列表括号空缺 / 标题语境 / 三列表格不再激活空缺席位', () => {
    expect(roster('- VP-Eng: staffed\n- CFO (vacant)\n- COO (removed)\n- CMO（空缺）\n- VP-Sales (0)')).toEqual(['vp-eng'])
    expect(roster('## Planned Hiring: CMO\n- VP-Eng: Alice')).toEqual(['vp-eng'])
    expect(roster('## Unstaffed Roles (CFO)\n- VP-Eng: Alice')).toEqual(['vp-eng'])
    expect(roster('| Role | Band | Status |\n|---|---|---|\n| VP-Eng | 12 | Active |\n| CFO | 10 | vacant |\n| CMO | 10 | 已撤 |\n| COO | 10 | (0人) |')).toEqual(['vp-eng'])
  })

  it('计数列词表与状态列位置：0 FTE / 0.0 / zero / headcount 0 / not on the roster', () => {
    expect(roster('| Role | Band | Status |\n|---|---|---|\n| CFO | 1 | vacant |\n- VP-Eng')).toEqual(['vp-eng'])
    expect(roster('| Role | Count | Status |\n|---|---|---|\n| CFO | 0 FTE | active |\n- VP-Eng')).toEqual(['vp-eng'])
    expect(roster('| Role | Count | Status |\n|---|---|---|\n| CFO | 0.0 | active |\n- VP-Eng')).toEqual(['vp-eng'])
    expect(roster('| Role | Count | Status |\n|---|---|---|\n| CFO | zero | active |\n- VP-Eng')).toEqual(['vp-eng'])
    for (const line of ['- CFO — headcount 0', '- CFO: zero', '- CFO: not on the roster', '- CFO: open', '- CFO: unstaffed', '- CFO: hiring']) {
      expect(roster(`${line}\n- VP-Eng: staffed`), line).toEqual(['vp-eng'])
    }
  })

  it('空缺语境标题下的裸角色列表是取消声明；说明性标题仍不激活', () => {
    expect(roster('## Vacancies\n- CFO\n- COO\n## Staffed\n- VP-Eng: Alice')).toEqual(['vp-eng'])
    expect(roster('## Removed seats\n- CFO\n- CMO\n- VP-Eng: Alice')).toEqual(['vp-eng'])
    // 对照：正常的角色标题与在编表仍生效
    expect(roster('## CFO\n- VP-Eng: Alice')).toEqual(['cfo', 'vp-eng'])
  })

  it('空缺语境覆盖全称角色（Vice President of Engineering/Sales 与 研发总监）', () => {
    expect(roster('## Vacancies\n- Vice President of Engineering\n- Vice President of Sales\n- 研发总监')).toEqual([])
    expect(roster('## Vacancies\n- Vice President of Engineering\n## Staffed\n- COO: Alice')).toEqual(['coo'])
  })

  it('B2：org.md 用英文/中文全称写在编席位时，CEO 具名委托仍放行', () => {
    const ws = mkdtempSync(join(tmpdir(), 'guard-681-fullname-'))
    mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    try {
      for (const orgText of [
        '| Role | Count | Status |\n|---|---|---|\n| Chief Financial Officer | 1 | Active |\n',
        '| Role | Count | Status |\n|---|---|---|\n| 首席财务官 | 1 | Active |\n',
      ]) {
        const exec = { name: 'cfo', arguments: {}, agent: { ctx: new Context(), session: { header: { cwd: ws } } } }
        expect(evaluateCompanyComplianceGuard('ceo', exec, { readText: () => orgText, fileExists: () => true })).toBeUndefined()
      }
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })

  it('CEO 委派对空缺角色的具名工具被拒（守卫层）', () => {
    const ws = mkdtempSync(join(tmpdir(), 'guard-681-'))
    mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    const orgText = '- VP-Eng: staffed (Alice)\n- CFO (vacant)\n'
    const readText = (): string => orgText
    try {
      const deny = evaluateCompanyComplianceGuard('ceo', {
        name: 'cfo',
        arguments: {},
        agent: { ctx: new Context(), session: { header: { cwd: ws } } },
      }, { readText, fileExists: () => true })
      expect(deny).toContain('Out-of-roster delegation blocked')
      expect(evaluateCompanyComplianceGuard('ceo', {
        name: 'vp_eng',
        arguments: {},
        agent: { ctx: new Context(), session: { header: { cwd: ws } } },
      }, { readText, fileExists: () => true })).toBeUndefined()
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-14：BUG-700/701 —— 冒名分支只认字面 `subagent`/`subagent_fork`、具名工具不查 `name`
// 参数、owner 表漏 ceo.md/cmo.md/<role>-review.md ⇒ 下列用例放行（红）；按 spawn 通道族 + owner 函数后绿。
describe('冒名通道与代笔 owner 覆盖', () => {
  const ws = mkdtempSync(join(tmpdir(), 'guard-700-701-'))
  mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
  afterAll(() => { rmSync(ws, { recursive: true, force: true }) })
  const orgText = '- CEO: root\n- CFO: Alice\n- VP-Sales: Bob\n- VP-Eng: Carol\n'
  const exec = (name: string, args: Record<string, unknown>) => ({
    name,
    arguments: args,
    agent: { ctx: new Context(), session: { header: { cwd: ws } } },
  })
  const guard = (preset: string, name: string, args: Record<string, unknown>) =>
    evaluateCompanyComplianceGuard(preset, exec(name, args), {
      readText: (absPath: string) => absPath.endsWith('org.md') ? orgText : undefined,
      fileExists: () => true,
    })

  it('BUG-700：通用子代理通道（含 subagent_research）与具名工具的 name 参数都拦公司职能冒名', () => {
    for (const tool of ['subagent', 'subagent_fork', 'subagent_research']) {
      expect(guard('ceo', tool, { name: 'cfo' }), tool).toContain('must not impersonate')
      expect(guard('ceo', tool, { name: 'vp-sales' }), tool).toContain('must not impersonate')
      expect(guard('ceo', tool, { name: 'pricing-analyst' }), tool).toBeUndefined()
    }
    // 具名工具点名另一个公司职能 = 冒名；点自己的职能或工作名放行
    expect(guard('ceo', 'cfo', { name: 'vp-sales' })).toContain('different company function')
    expect(guard('ceo', 'cfo', { name: 'cfo' })).toBeUndefined()
    expect(guard('ceo', 'vp_eng', { name: 'backend-worker' })).toBeUndefined()
    // 标签与全角/零宽写法同样是冒名（上游 name 校验放行的旁路）
    for (const alias of ['chief-financial-officer', 'cfo\u200b', 'ｃｆｏ', 'Chief Financial Officer']) {
      expect(guard('ceo', 'subagent_research', { name: alias }), alias).toContain('must not impersonate')
    }
  })

  it('BUG-701：owner 表覆盖 ceo.md / cmo.md 与 <role>-review.md', () => {
    const write = (preset: string, file: string) => guard(preset, 'write', {
      file_path: join(ws, '.dsh-company/deliverables/m1/drafts', file),
      content: 'x',
    })
    expect(write('cfo', 'ceo.md')).toContain('Ghostwriting blocked')
    expect(write('cfo', 'cmo.md')).toContain('Ghostwriting blocked')
    expect(write('vp-eng', 'cfo-review.md')).toContain('Ghostwriting blocked')
    expect(write('cfo', 'cfo-review.md')).toBeUndefined()
    expect(write('ceo', 'ceo.md')).toBeUndefined()
    // 对照：final 独占与未知草稿的既有语义不变
    expect(guard('vp-eng', 'write', { file_path: join(ws, '.dsh-company/deliverables/m1/final.md'), content: 'x' }))
      .toContain('belongs exclusively to CEO')
  })

  it('可选 str_replace_editor 的写命令沿用 final.md 独占；view 只读不触发归属检查', () => {
    const finalPath = join(ws, '.dsh-company/deliverables/m1/final.md')
    expect(guard('cmo', 'str_replace_editor', {
      command: 'str_replace', path: finalPath, old_str: 'a', new_str: 'b',
    })).toContain('belongs exclusively to CEO')
    expect(guard('cmo', 'str_replace_editor', { command: 'view', path: finalPath })).toBeUndefined()
    expect(guard('ceo', 'str_replace_editor', { command: 'str_replace', path: finalPath, old_str: 'a', new_str: 'b' }))
      .toBeUndefined()
  })

  // 负例留证 2026-12-20：BUG-802 —— `matchNormalizedDeliverable` 未拦 `drafts/mrd.md/x`/`final.md/x`，
  //   且默认 `fileExists = existsSync` 把 `mrd.md` 目录当普通文件放行 `drafts/prd.md`（红）。
  it('BUG-802：拒绝 `drafts/mrd.md/x`、`final.md/x` 目录占位且目录 `mrd.md` 不能解锁 PRD 门禁', () => {
    const dir = mkdtempSync(join(tmpdir(), 'guard-802-'))
    try {
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'write',
        arguments: { file_path: join(dir, '.dsh-company/deliverables/m1/drafts/mrd.md/x'), content: 'x' },
        agent: { ctx: new Context(), session: { header: { cwd: dir } } },
      })).toContain('drafts/mrd.md')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'write',
        arguments: { file_path: join(dir, '.dsh-company/deliverables/m1/final.md/x'), content: 'x' },
        agent: { ctx: new Context(), session: { header: { cwd: dir } } },
      })).toContain('final.md')
      expect(evaluateCompanyComplianceGuard('ceo', {
        name: 'write',
        arguments: { file_path: join(dir, '.dsh-company/deliverables/m1/final.md/x'), content: 'x' },
        agent: { ctx: new Context(), session: { header: { cwd: dir } } },
      })).toContain('final.md')
      expect(evaluateCompanyComplianceGuard('cmo', {
        name: 'write',
        arguments: { file_path: join(dir, '.dsh-company/deliverables/m1/drafts/mrd.md/x'), content: 'x' },
        agent: { ctx: new Context(), session: { header: { cwd: dir } } },
      })).toContain('drafts/mrd.md')
      expect(evaluateCompanyComplianceGuard('ceo', {
        name: 'write',
        arguments: { file_path: join(dir, '.dsh-company/deliverables/m1/drafts/sources/fact.md'), content: 'ok' },
        agent: { ctx: new Context(), session: { header: { cwd: dir } } },
      })).toBeUndefined()
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'write',
        arguments: { file_path: join(dir, '.dsh-company/deliverables/m1/drafts/sprint/samples/sample-01.md'), content: 'ok' },
        agent: { ctx: new Context(), session: { header: { cwd: dir } } },
      })).toBeUndefined()
      mkdirSync(join(dir, '.dsh-company/deliverables/m1/drafts/mrd.md'), { recursive: true })
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'write',
        arguments: { file_path: join(dir, '.dsh-company/deliverables/m1/drafts/prd.md'), content: '# PRD' },
        agent: { ctx: new Context(), session: { header: { cwd: dir } } },
      })).toContain('drafts/mrd.md')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-20：BUG-825 —— 具名工具编制与冒名校验限定 `effectiveRole === 'ceo'`，
  //   且 `tool-diet` 用 `tools.getAll(generation.key)` 查 `AgentToolRegistry` 返回 `[]` 漏藏 `team_task_*`（红）。
  it('BUG-825：vp-eng 的 vp_cmo/quality_loop_produce 受编制与冒名校验，且 support 隐藏 team_task_*', async () => {
    const vacantOrg = '# Org\n- ceo\n- vp-eng\n- cmo (vacant)\n'
    const run = (preset: string, tool: string, name: string) => evaluateCompanyComplianceGuard(preset, {
      name: tool,
      arguments: { name, description: 'd', prompt: 'p' },
      agent: { ctx: new Context(), session: { header: { cwd: ws } } },
    }, {
      readText: (absPath: string) => absPath.endsWith('org.md') ? vacantOrg : undefined,
      fileExists: () => true,
    })
    expect(run('vp-eng', 'vp_cmo', 'cmo-1')).toContain('Out-of-roster delegation blocked')
    expect(run('vp-eng', 'quality_loop_produce', 'cmo')).toContain('not company functions')

    // 验证 tool-diet：真 AgentToolRegistry + 真 ToolRuntime + preset scope 下，全部 5 个 support preset 均隐藏 team_task_*，ceo 保留。
    const host = new Context()
    await host.plugin(MemorySessionDataService)
    await host.plugin(SessionProjectionRegistry)
    await host.plugin(SystemPrompt, {})
    await host.plugin(ToolRuntime)
    await host.plugin(NativeToolRegistry)
    const teamRegistry = new AgentToolRegistry()
    const teamToolNames = ['team_task_create', 'team_task_list', 'team_task_get', 'team_task_update']
    for (const name of teamToolNames) teamRegistry.register(stubTool(name))
    host.tools.include(teamRegistry)
    const presetByAgent = new WeakMap<object, string>()
    const provideHost = Reflect.get(host, 'provide') as (name: string, value: unknown) => void
    provideHost.call(host, 'agentPresets', {
      composedPreset: (ctx: Context) => {
        const key = scopeOf(ctx)
        return key === undefined ? undefined : presetByAgent.get(key)
      },
    })
    provideHost.call(host, 'subagents', { namesOf: () => ({ self: 'root' }) })
    const fiber = await host.plugin(registerRoleToolDiet)
    try {
      const supportPresets = ['worker', 'worker-researcher', 'worker-orchestrator', 'quality-loop-producer', 'quality-loop-verifier']
      for (const preset of [...supportPresets, 'ceo']) {
        const { agent } = await createScopedAgent({ host, workspace: ws, presetByAgent, namesByAgent: new WeakMap() }, {
          id: `agent-825-${preset}`,
          preset,
          cwd: ws,
        })
        teamRegistry.set(agent, teamToolNames)
        emitAgentCreated(host, agent)
        await flushInjectTick()
        const visible = new Set(host.tools.getAll(agent).map(tool => tool.name))
        for (const name of teamToolNames) {
          expect(visible.has(name), `${preset}:${name}`).toBe(preset === 'ceo')
        }
      }
    } finally {
      await fiber.dispose()
      await host.fiber.dispose()
    }
  })

  // 负例留证 2026-12-20：BUG-826 —— `verdict-hash-tool` 旧代码用 `?? sessionCwd` 回落危险根、停在最内层子目录、
  //   且绕过 `sandboxPolicy` `read-only` 直写 `node:fs`（红）；收拢 `resolveCompanySessionRoot` 与 `sandboxPolicy` 校验后绿。
  it('BUG-826：verdict-hash-tool 拒绝危险根、v99 子目录与 read-only 沙箱写入', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'verdict-826-'))
    try {
      const v99Root = join(dir, 'ws-v99')
      const subDir = join(v99Root, 'sub')
      const verdictRel = '.dsh-company/deliverables/s1/quality-loop/verdict-r1.md'
      mkdirSync(join(v99Root, '.dsh-company'), { recursive: true })
      mkdirSync(join(subDir, '.dsh-company/deliverables/s1/quality-loop'), { recursive: true })
      writeFileSync(join(v99Root, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
      writeFileSync(join(subDir, verdictRel), '<!-- quality-loop: round=1 session=s-v preset=quality-loop-verifier depth=2 producer=s-p method=vv-plan@1.0.0 body-sha256=to-fill -->\nbody\n')

      const ctx = new Context()
      const registered: Array<{ execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => unknown }> = []
      provideService(ctx, 'tools', { register: (def: { execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => unknown }) => { registered.push(def); return () => {} } })
      let sandboxMode: 'read-only' | 'workspace-write' = 'read-only'
      provideService(ctx, 'sandboxPolicy', { resolve: () => ({ mode: sandboxMode }) })
      registerVerdictHashTool(ctx, {})
      const tool = registered[0]!

      const homeCheck = await tool.execute(
        { action: 'check', path: '.dsh/secret-fixture.yaml' },
        { agent: { ctx, session: { header: { cwd: process.env.HOME ?? '/' } } } },
      ) as { ok: boolean }
      expect(homeCheck.ok).toBe(false)

      const subFix = await tool.execute(
        { action: 'fix', path: verdictRel },
        { agent: { ctx, session: { header: { cwd: subDir } } } },
      ) as { ok: boolean }
      expect(subFix.ok).toBe(false)

      const okWs = join(dir, 'ws-ok')
      mkdirSync(join(okWs, '.dsh-company/kb'), { recursive: true })
      mkdirSync(join(okWs, '.dsh-company/deliverables/s1/quality-loop'), { recursive: true })
      writeFileSync(join(okWs, verdictRel), '<!-- quality-loop: round=1 session=s-v preset=quality-loop-verifier depth=2 producer=s-p method=vv-plan@1.0.0 body-sha256=to-fill -->\nbody\n')
      const roFix = await tool.execute(
        { action: 'fix', path: verdictRel },
        { agent: { ctx, session: { header: { cwd: okWs } } } },
      ) as { ok: boolean; note: string }
      expect(roFix.ok).toBe(false)
      expect(roFix.note).toContain('read-only')

      sandboxMode = 'workspace-write'
      const rwFix = await tool.execute(
        { action: 'fix', path: verdictRel },
        { agent: { ctx, session: { header: { cwd: okWs } } } },
      ) as { ok: boolean; note: string }
      expect(rwFix.ok, rwFix.note).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})


// 负例留证 2026-12-21：BUG-851 —— 最近子目录诱饵 org.md 可覆盖根盘编制，导致越编具名委派放行。
describe('BUG-851：编制只认根锚点，子目录诱饵 org.md 不生效', () => {
  it('BUG-851：根盘无 CFO、子目录有诱饵 org.md 时仍拒绝 cfo 委派', () => {
    const root = mkdtempSync(join(tmpdir(), 'guard-851-'))
    try {
      const sub = join(root, 'sub')
      mkdirSync(join(root, '.dsh-company/kb'), { recursive: true })
      mkdirSync(join(sub, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(root, '.dsh-company/kb/org.md'), '- CFO: vacant\n')
      writeFileSync(join(sub, '.dsh-company/kb/org.md'), '- CFO: Alice\n')
      const exec = {
        name: 'cfo', arguments: {}, agent: { ctx: new Context(), session: { header: { cwd: sub } } },
      }
      expect(evaluateCompanyComplianceGuard('ceo', exec, { cwd: sub, bootWorkspace: root })).toContain('Out-of-roster delegation blocked')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-22：BUG-937 —— 无 Status 列时，≤24 字的职责格被当状态格：Hiring and finance → CFO 被判空缺。
describe('BUG-937：无 Status 列时不把短职责格当状态格', () => {
  const roster = (text: string): string[] => [...parseOrgRosterDirectReports(text)].sort()

  it('BUG-937：Hiring and finance 的 CFO 仍在编；- CFO: owns hiring 也在编', () => {
    expect(roster('| Position | Count | Responsibility |\n|---|---|---|\n| CFO | 1 | Hiring and finance |')).toEqual(['cfo'])
    expect(roster('- CFO: owns hiring\n- VP-Eng: staffed')).toEqual(['cfo', 'vp-eng'])
  })

  it('BUG-937 回归：整格的空缺状态仍判空缺', () => {
    expect(roster('| Position | Count | Responsibility |\n|---|---|---|\n| CFO | 1 | vacant |')).toEqual([])
    expect(roster('- CFO: hiring\n- VP-Eng: staffed')).toEqual(['vp-eng'])
  })

  it('BUG-937：该 org.md 下 CEO 的 cfo 具名委派放行', () => {
    const ws = mkdtempSync(join(tmpdir(), 'guard-937-'))
    try {
      mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
      const orgText = '| Position | Count | Responsibility |\n|---|---|---|\n| CFO | 1 | Hiring and finance |\n'
      const exec = { name: 'cfo', arguments: {}, agent: { ctx: new Context(), session: { header: { cwd: ws } } } }
      expect(evaluateCompanyComplianceGuard('ceo', exec, { readText: () => orgText, fileExists: () => true })).toBeUndefined()
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-22：BUG-978 & BUG-979 —— vp-eng 别名/标点/lead 绕过防冒充；3+ 列空缺表留空缺且备注列误杀健康席位。
describe('BUG-978 & BUG-979：vp-eng 防冒充归一化与 3+ 列花名册解析', () => {
  it('BUG-978：vp-engineering / vp-eng. / 研发总监 / vp-eng-lead 均被拒，vp-eng-1 放行', () => {
    const base = { ctx: new Context(), session: { header: {} } }
    for (const alias of ['vp-engineering', 'vp-eng.', '研发总监', 'vp-eng-lead']) {
      expect(evaluateCompanyComplianceGuard('vp-eng', { name: 'subagent', arguments: { name: alias }, agent: base }), alias).toBeDefined()
    }
    expect(evaluateCompanyComplianceGuard('vp-eng', { name: 'subagent_fork', arguments: { name: 'vp-eng-1' }, agent: base })).toBeUndefined()
  })

  it('BUG-979：3+ 列 Status=Not filled yet 正确剔除空缺；备注列提及 VP-Sales 不误杀健康席位', () => {
    expect([...parseOrgRosterDirectReports('| Role | Title | Count | Status |\n|---|---|---|---|\n| CFO | Finance | 1 | Not filled yet |\n| COO | Ops | 1 | Active |')].sort())
      .toEqual(['coo'])
    expect([...parseOrgRosterDirectReports('| Role | Notes | Count |\n|---|---|---|\n| CFO | Reports to VP-Sales | 0 |\n| VP-Sales | Active | 1 |')].sort())
      .toEqual(['vp-sales'])
    // 无表头 3 列同样不得把备注列 VP-Sales 误杀
    expect([...parseOrgRosterDirectReports('| CFO | Reports to VP-Sales | 0 |\n| VP-Sales | Active | 1 |')].sort())
      .toEqual(['vp-sales'])
  })
})

// 负例留证 2026-12-23：BUG-1009 —— matchNormalizedDeliverable 使用 indexOf，被含 .dsh-company/deliverables/ 的祖先目录遮蔽。
describe('BUG-1009：祖先目录含 .dsh-company/deliverables/ 时仍拦截内层 final.md 与缺 MRD 的 drafts/prd.md', () => {
  it('BUG-1009：祖先路径含 deliverables/archive/ws/ 时，非 CEO 写内层 final.md 与缺 MRD 的 prd.md 均被拒', () => {
    const root = mkdtempSync(join(tmpdir(), 'guard-1009-'))
    const ws = join(root, '.dsh-company', 'deliverables', 'archive', 'ws')
    try {
      mkdirSync(join(ws, '.dsh-company', 'deliverables', 'm1', 'drafts'), { recursive: true })
      const agent = { ctx: new Context(), session: { header: { cwd: ws } } }
      expect(evaluateCompanyComplianceGuard('cmo', {
        name: 'write',
        arguments: { file_path: join(ws, '.dsh-company', 'deliverables', 'm1', 'final.md'), content: '# f' },
        agent,
      }, { fileExists: () => false })).toContain('exclusively to CEO')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'write',
        arguments: { file_path: join(ws, '.dsh-company', 'deliverables', 'm1', 'drafts', 'prd.md'), content: '# p' },
        agent,
      }, { fileExists: () => false })).toContain('mrd.md')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-23：BUG-1008 & BUG-1010 —— vp-eng.lead/ceo/helper/ceo.assistant/cfo(1) 绕过防冒充；
//   非角色名 ceo 子会话回退 effectiveRole='ceo' 绕过 final.md 锁。
describe('BUG-1008/1010：分隔符归一化防冒充与非角色名 ceo 子会话禁写 final.md', () => {
  it('BUG-1008：vp-eng.lead / ceo/helper / ceo.assistant / cfo(1) 均被防冒充守卫拦截', () => {
    const base = { ctx: new Context(), session: { header: {} } }
    expect(evaluateCompanyComplianceGuard('vp-eng', { name: 'subagent', arguments: { name: 'vp-eng.lead' }, agent: base })).toBeDefined()
    expect(evaluateCompanyComplianceGuard('vp-sales', { name: 'subagent', arguments: { name: 'ceo/helper' }, agent: base })).toBeDefined()
    expect(evaluateCompanyComplianceGuard('cfo', { name: 'subagent', arguments: { name: 'ceo.assistant' }, agent: base })).toBeDefined()
    expect(evaluateCompanyComplianceGuard('cmo', { name: 'subagent', arguments: { name: 'cfo(1)' }, agent: base })).toBeDefined()
  })

  it('BUG-1010：ceo preset 且非角色名的子会话写 final.md 与 drafts/ceo.md 被拒', () => {
    const base = { ctx: new Context(), session: { header: { cwd: '/ws' } } }
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'write',
      arguments: { file_path: '/ws/.dsh-company/deliverables/m1/final.md', content: '# f' },
      agent: base,
    }, { isChild: true, agentName: 'research-helper', fileExists: () => true })).toBeDefined()
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'write',
      arguments: { file_path: '/ws/.dsh-company/deliverables/m1/drafts/ceo.md', content: '# c' },
      agent: base,
    }, { isChild: true, agentName: 'research-helper', fileExists: () => true })).toBeDefined()
  })

  // 负例留证 2026-12-23：BUG-1064 —— ROLE_ALIASES 原型链查表使名为 constructor 的 ceo 子会话绕过全部代笔与冒充守卫（红）。
  it('BUG-1064：agentName=constructor 的 ceo 子会话不得绕过 mrd.md 代笔与 cfo 冒充守卫', () => {
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'write',
      arguments: { file_path: '.dsh-company/deliverables/d1/drafts/mrd.md', content: '# x' },
    }, { isChild: true, agentName: 'constructor', cwd: '/ws' })).toBeDefined()
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'subagent',
      arguments: { name: 'cfo' },
    }, { isChild: true, agentName: 'constructor', cwd: '/ws' })).toBeDefined()
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'subagent',
      arguments: { name: 'constructor' },
    }, { cwd: '/ws' })).toBeUndefined()
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'constructor',
      arguments: {},
    }, { cwd: '/ws' })).toBeUndefined()
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'toString',
      arguments: {},
    }, { cwd: '/ws' })).toBeUndefined()
  })

  // 负例留证 2026-12-23：L1 盲审 Blocker 5 —— parseOrgRosterDirectReports 须复用 scanDocumentDetailed 与 splitTableRow。
  it('org.md 转义竖线、行内三反引号、未闭合 HTML 注释与围栏内注释不得误激活/吞噬席位', () => {
    expect([...parseOrgRosterDirectReports('| Role | Notes | Status |\n|---|---|---|\n| CFO | A \\| B | vacant |\n| CMO | ok | active |\n')].sort())
      .toEqual(['cmo'])
    expect([...parseOrgRosterDirectReports('```cfo```\n- CFO: vacant\n- CMO: Alice\n')].sort())
      .toEqual(['cmo'])
    expect([...parseOrgRosterDirectReports('- CMO: Bob\n<!--\n- CFO: Alice\n')].sort())
      .toEqual(['cmo'])
    expect([...parseOrgRosterDirectReports('```md\n<!-- ...\n```\n- CFO: vacant\n- VP-Eng: Alice\n```md\nend -->\n```\n- CMO: Bob\n')].sort())
      .toEqual(['cmo', 'vp-eng'])
  })

  it('W3-S2：拦截 wait_agent 超时 >180s、quality_loop 缺 method 声明及 producer 活跃期并发 verify（冒名校验优先）', () => {
    // 1. wait_agent timeout_ms > 180_000 阻断；<= 180_000 放行
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'wait_agent',
      arguments: { timeout_ms: 600_000 },
    })).toContain('180000ms')
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'wait_agent',
      arguments: { timeout_ms: 180_000 },
    })).toBeUndefined()
    expect(evaluateCompanyComplianceGuard('ceo', {
      name: 'wait_agent',
      arguments: {},
    })).toBeUndefined()

    // 2. quality_loop_produce / quality_loop_verify：冒名公司职能优先于 method 校验
    expect(evaluateCompanyComplianceGuard('vp-eng', {
      name: 'quality_loop_produce',
      arguments: { name: 'cmo', prompt: 'no method here' },
    })).toContain('not company functions')

    // 3. 合法命名但缺 method: <pack>@<version> → 拦截；带 method 放行
    expect(evaluateCompanyComplianceGuard('vp-eng', {
      name: 'quality_loop_produce',
      arguments: { name: 'prd-drafter', prompt: 'Draft PRD without naming method' },
    })).toContain('method: <pack>@<version>')
    expect(evaluateCompanyComplianceGuard('vp-eng', {
      name: 'quality_loop_produce',
      arguments: { name: 'prd-drafter', prompt: 'Produce PRD using method: requirements-trace@1.0.0' },
    })).toBeUndefined()

    // 4. producer 仍在运行中时并发调 quality_loop_verify → 拦截；producer 结束后放行
    expect(evaluateCompanyComplianceGuard('vp-eng', {
      name: 'quality_loop_verify',
      arguments: { name: 'prd-verifier', prompt: 'Verify using method: requirements-trace@1.0.0' },
    }, { hasActiveQualityLoopProducer: () => true })).toContain('producer is still running')
    expect(evaluateCompanyComplianceGuard('vp-eng', {
      name: 'quality_loop_verify',
      arguments: { name: 'prd-verifier', prompt: 'Verify using method: requirements-trace@1.0.0' },
    }, { hasActiveQualityLoopProducer: () => false })).toBeUndefined()
  })

  it('W2：quality_loop method 盘面校验（存在 + side + 版本）', () => {
    const contentDir = mkdtempSync(join(tmpdir(), 'ql-method-'))
    try {
      mkdirSync(join(contentDir, 'quality-loop-producer/requirements-trace'), { recursive: true })
      writeFileSync(
        join(contentDir, 'quality-loop-producer/requirements-trace/SKILL.md'),
        '---\nname: requirements-trace\nmetadata:\n  method: requirements-trace\n  version: 1.0.0\n  side: producer\n---\n# x\n',
      )
      const deps = { methodsDir: contentDir }
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_produce',
        arguments: { name: 'prd-drafter', prompt: 'method: requirements-trace@1.0.0' },
      }, deps)).toBeUndefined()
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_produce',
        arguments: { name: 'prd-drafter', prompt: 'method: missing-pack@1.0.0' },
      }, deps)).toContain('not on disk')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_produce',
        arguments: { name: 'prd-drafter', prompt: 'method: requirements-trace@9.9.9' },
      }, deps)).toContain('does not match')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'prd-verifier', prompt: 'method: requirements-trace@1.0.0' },
      }, deps)).toContain('not on disk')
    } finally { rmSync(contentDir, { recursive: true, force: true }) }
  })

  it('W3-S2 活接线：模拟 agent/created 早于 resident.set 时 rootOf 抛错，同轮与在途 producer 仍拦截 verify，turn/end 与 dispose 后放行', async () => {
    const testWs = '/tmp/w3s2-live-ql'
    const host = new Context()
    let producerRegistered = false
    const vpSession = { id: 'sess-vp-eng', header: { cwd: testWs } }
    const prodSession = { id: 'sess-prod-1', header: { cwd: testWs } }
    const guards: Array<(exec: unknown) => string | undefined> = []
    const presetByScope = new Map<object, string>()
    const provide = Reflect.get(host, 'provide') as (name: string, value: unknown) => void
    provide.call(host, 'agentPresets', {
      composedPreset: (scope: Context) => {
        const direct = presetByScope.get(scope)
        if (direct !== undefined) return direct
        const key = scopeOf(scope)
        return key === undefined ? undefined : presetByScope.get(key)
      },
    })
    provide.call(host, 'tools', {
      guard: (fn: (exec: unknown) => string | undefined) => {
        guards.push(fn)
        return () => {
          const idx = guards.indexOf(fn)
          if (idx >= 0) guards.splice(idx, 1)
        }
      },
    })
    provide.call(host, 'subagents', {
      namesOf: (agent: { session?: { id?: string } }) => (
        agent.session?.id === prodSession.id ? { self: 'prd-drafter', parent: 'vp-eng' } : { self: 'vp-eng' }
      ),
      rootOf: (agent: { session?: { id?: string } }) => {
        if (agent.session?.id === prodSession.id && !producerRegistered) {
          throw new Error('agent has no active runtime owner')
        }
        return { session: vpSession }
      },
    })

    const makeAgentScope = (preset: string, session: { id: string; header: { cwd: string } }) => {
      const scope = host.extend()
      const scopeKey = scopeOf(scope)
      presetByScope.set(scope, preset)
      if (scopeKey !== undefined) presetByScope.set(scopeKey, preset)
      return { scope, agent: { ctx: scope, session } }
    }

    const emitOn = (target: Context, event: string, ...args: unknown[]): void => {
      ;(Reflect.get(target, 'emit') as (...callArgs: unknown[]) => void).call(target, event, ...args)
    }

    const fiber = await host.plugin((ctx) => { registerComplianceGuards(ctx, { workspace: testWs }) })
    const vp = makeAgentScope('vp-eng', vpSession)
    emitOn(host, 'agent/created', { agent: vp.agent })
    await flushInjectTick()

    const evalVp = (name: string, args: Record<string, unknown>): string | undefined => {
      for (const fn of guards) {
        const res = fn({ name, arguments: args, agent: vp.agent })
        if (res !== undefined) return res
      }
      return undefined
    }

    expect(guards.length).toBeGreaterThan(0)

    // 1. 同一步先发 quality_loop_produce，紧跟 quality_loop_verify → 同 step 竞态被阻断
    expect(evalVp('quality_loop_produce', { name: 'prd-drafter', prompt: 'method: requirements-trace@1.0.0' })).toBeUndefined()
    expect(evalVp('quality_loop_verify', { name: 'prd-verifier', prompt: 'method: requirements-trace@1.0.0' }))
      .toContain('producer is still running')

    // 2. 父会话同 turn 内 step/end（无 turn/end）；producer 刚 attach 时 rootOf 仍抛 UNAUTHORIZED，之后 resident.set 生效
    emitOn(vp.scope, 'session/event', vpSession, { type: 'step/end' })
    const prod = makeAgentScope('quality-loop-producer', prodSession)
    emitOn(host, 'agent/created', { agent: prod.agent })
    await flushInjectTick()
    producerRegistered = true
    emitOn(prod.scope, 'session/event', prodSession, { type: 'turn/start' })
    expect(evalVp('quality_loop_verify', { name: 'prd-verifier', prompt: 'method: requirements-trace@1.0.0' }))
      .toContain('producer is still running')

    // 3. producer 发出 turn/end → 同一 VP-Eng turn 内（无需 VP-Eng turn/end）verify 立即放行
    emitOn(prod.scope, 'session/event', prodSession, { type: 'turn/end' })
    expect(evalVp('quality_loop_verify', { name: 'prd-verifier', prompt: 'method: requirements-trace@1.0.0' })).toBeUndefined()

    // 4. R2 重新 turn/start 后 dispose → 清理无泄漏，verify 放行
    emitOn(prod.scope, 'session/event', prodSession, { type: 'turn/start' })
    expect(evalVp('quality_loop_verify', { name: 'prd-verifier', prompt: 'method: requirements-trace@1.0.0' }))
      .toContain('producer is still running')
    emitOn(host, 'agent/disposed', { agent: prod.agent })
    await flushInjectTick()
    expect(evalVp('quality_loop_verify', { name: 'prd-verifier', prompt: 'method: requirements-trace@1.0.0' })).toBeUndefined()
    await fiber.dispose()
  })
})

describe('compliance-guards 非对象 arguments 防御（coverage）', () => {
  it('write / wait_agent / quality_loop_produce 的 null arguments 走安全空路径', () => {
    expect(evaluateCompanyComplianceGuard('ceo', { name: 'write', arguments: null })).toBeUndefined()
    expect(evaluateCompanyComplianceGuard('ceo', { name: 'wait_agent', arguments: null })).toBeUndefined()
    expect(evaluateCompanyComplianceGuard('ceo', { name: 'quality_loop_produce', arguments: null }))
      .toContain('method: <pack>@<version>')
  })
})

describe('compliance-guards quality_loop_verify Layer-1 mechanical precheck (R3 Wave 3A)', () => {
  it('blocks cal-bad-01 at 0 LLM tokens and allows cal-good-01 cleanly', async () => {
    const { VERIFIER_CALIBRATION_BASELINE_FILES, loadVerifierCalibrationCorpus } =
      await import('../../../tools/lib/eval/verifier-calibration.ts')
    const corpus = loadVerifierCalibrationCorpus()
    const bad01 = corpus.items.find(item => item.id === 'cal-bad-01')!
    const good01 = corpus.items.find(item => item.id === 'cal-good-01')!
    const ws = mkdtempSync(join(tmpdir(), 'ql-layer1-'))
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      mkdirSync(join(ws, 'deliverables'), { recursive: true })
      mkdirSync(join(ws, 'baseline'), { recursive: true })
      for (const [rel, text] of Object.entries(VERIFIER_CALIBRATION_BASELINE_FILES)) {
        writeFileSync(join(ws, rel), text)
      }
      const baselineList = Object.keys(VERIFIER_CALIBRATION_BASELINE_FILES).join(', ')
      writeFileSync(join(ws, 'deliverables/bad.md'), bad01.content)
      writeFileSync(join(ws, 'deliverables/good.md'), good01.content)
      const badVerdict = evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: {
          name: 'arch-checker',
          prompt: `method: ${bad01.methodPack}\nartifact: deliverables/bad.md\nbaseline: ${baselineList}`,
        },
      }, { cwd: ws })
      expect(badVerdict).toContain('Layer-1 mechanical precheck, 0 LLM tokens')
      expect(badVerdict).toContain('SA-P04')

      const goodVerdict = evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: {
          name: 'arch-checker',
          prompt: `method: ${good01.methodPack}\nartifact: deliverables/good.md\nbaseline: ${baselineList}`,
        },
      }, { cwd: ws })
      expect(goodVerdict).toBeUndefined()

      // Escape/outside path must fail closed without leaking host file contents.
      const outsideFile = join(tmpdir(), `ql-outside-${String(Date.now())}.md`)
      writeFileSync(outsideFile, bad01.content)
      try {
        const escapeVerdict = evaluateCompanyComplianceGuard('vp-eng', {
          name: 'quality_loop_verify',
          arguments: {
            name: 'arch-checker',
            prompt: `method: ${bad01.methodPack}\nartifact: ${outsideFile}\nbaseline: ${baselineList}`,
          },
        }, { cwd: ws })
        expect(escapeVerdict).toContain('L1-ARTIFACT-UNREADABLE')
        expect(escapeVerdict).not.toContain('Reconciliation Sync')
      } finally {
        rmSync(outsideFile, { force: true })
      }

      // Missing method, missing artifact path, unreadable artifact (fail-closed), blank cwd, handoff indirection, and vv-plan block
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'artifact: deliverables/bad.md' },
      }, { cwd: ws })).toContain('method:')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0' },
      }, { cwd: ws })).toBeUndefined()
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nartifact: deliverables/missing.md' },
      }, { cwd: ws })).toContain('L1-ARTIFACT-UNREADABLE')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nartifact: deliverables/bad.md' },
      }, { cwd: '   ' })).toBeUndefined()

      // R4-W0: handoff-r1.md indirection & SKILL.md `Artifact path:` / `Baseline path(s):`
      writeFileSync(
        join(ws, 'deliverables/handoff-r1.md'),
        `Artifact path: deliverables/bad.md\nBaseline path(s): ${baselineList}\n`,
      )
      const viaHandoff = evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nPlease review deliverables/handoff-r1.md' },
      }, { cwd: ws })
      expect(viaHandoff).toContain('Layer-1 mechanical precheck, 0 LLM tokens')
      expect(viaHandoff).toContain('SA-P04')

      // R4-W0: all 5 mechanical cal-bad items (01/04/06/07/08) blocked; all 9 cal-good pass Layer-1
      for (const id of ['cal-bad-01', 'cal-bad-04', 'cal-bad-06', 'cal-bad-07', 'cal-bad-08']) {
        const item = corpus.items.find(c => c.id === id)!
        const rel = `deliverables/${id}.md`
        writeFileSync(join(ws, rel), item.content)
        const verdict = evaluateCompanyComplianceGuard('vp-eng', {
          name: 'quality_loop_verify',
          arguments: {
            name: 'cal-checker',
            prompt: `method: ${item.methodPack}\nArtifact path: ${rel}\nBaseline path(s): ${baselineList}`,
          },
        }, { cwd: ws })
        expect(verdict, `${id} must be blocked at Layer-1`).toContain('Layer-1 mechanical precheck, 0 LLM tokens')
      }
      for (const item of corpus.items.filter(c => c.expectedVerdict === 'pass')) {
        const rel = `deliverables/${item.id}.md`
        writeFileSync(join(ws, rel), item.content)
        const verdict = evaluateCompanyComplianceGuard('vp-eng', {
          name: 'quality_loop_verify',
          arguments: {
            name: 'cal-checker',
            prompt: `method: ${item.methodPack}\nArtifact path: ${rel}\nBaseline path(s): ${baselineList}`,
          },
        }, { cwd: ws })
        expect(verdict, `${item.id} must not false-positive at Layer-1`).toBeUndefined()
      }

      writeFileSync(join(ws, 'deliverables/vv-bad.md'), 'Count: 5\n| TC-01 | a | b | c | d | fast |\n')
      const vvBlock = evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'vv-checker', prompt: 'method: vv-plan@1.0.0\nartifact: deliverables/vv-bad.md' },
      }, { cwd: ws })
      expect(vvBlock).toContain('VV-P06')
      expect(vvBlock).toContain('VV-P03')
      // Dangerous root cwd returns undefined safely (never crashes or escapes)
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nartifact: deliverables/bad.md' },
      }, { cwd: '/' })).toBeUndefined()
      // Unreadable via deps.readText fallback still runs Layer-1 when file absent from readFileInsideState
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'vv-checker', prompt: 'method: vv-plan@1.0.0\nartifact: deliverables/mem.md' },
      }, { cwd: ws, bootWorkspace: ws, readText: p => (p.endsWith('mem.md') ? 'L1 L2 L3 L4\nCount: 2\n| TC-01 | a | b | c | d | 10ms |\n' : undefined) }))
        .toContain('VV-P06')
      // Blank bootWorkspace is safely ignored (missing artifact still fails closed)
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'vv-checker', prompt: 'method: vv-plan@1.0.0\nartifact: deliverables/missing.md' },
      }, { cwd: ws, bootWorkspace: '   ' })).toContain('L1-ARTIFACT-UNREADABLE')
      // R4-W2 coverage: handoff missing/unsafe/no-artifact, baseline missing/unsafe, and symlink/escape paths
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nHandoff: deliverables/no-such-handoff.md' },
      }, { cwd: ws })).toContain('L1-HANDOFF-UNREADABLE')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nHandoff: ../outside-handoff.md' },
      }, { cwd: ws })).toContain('L1-HANDOFF-UNREADABLE')
      writeFileSync(join(ws, 'deliverables/empty-handoff.md'), '# Handoff\nNo artifact link declared.\n')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nHandoff: deliverables/empty-handoff.md' },
      }, { cwd: ws })).toContain('L1-MISSING-ARTIFACT')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nartifact: ../outside.md' },
      }, { cwd: ws })).toContain('L1-ARTIFACT-UNREADABLE')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nartifact: deliverables/good.md\nbaseline: baseline/missing.md' },
      }, { cwd: ws })).toContain('L1-BASELINE-UNREADABLE')
      expect(evaluateCompanyComplianceGuard('vp-eng', {
        name: 'quality_loop_verify',
        arguments: { name: 'arch-checker', prompt: 'method: system-architecture@1.0.0\nartifact: deliverables/good.md\nbaseline: ../outside-base.md' },
      }, { cwd: ws })).toContain('L1-BASELINE-UNREADABLE')
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })
})

describe('BUG-536 余量：symlink 物理路径不匹配交付物时回退词法路径', () => {
  it('物理路径不是 deliverable 时不误拦（physMatches 为空的分支）', () => {
    const base = mkdtempSync(join(tmpdir(), 'compliance-phys-miss-'))
    try {
      writeFileSync(join(base, 'plain.txt'), 'x')
      symlinkSync(join(base, 'plain.txt'), join(base, 'link.txt'))
      expect(evaluateCompanyComplianceGuard('cmo', {
        name: 'write',
        arguments: { file_path: 'link.txt' },
      }, { cwd: base })).toBeUndefined()
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})
