/**
 * Real Cordis `Context` + real `@deepseek-ai/dsh-tools` `ToolRuntime` tests for
 * Eval Wave 4 Slice 4A (`registerRoleToolDiet`) and Slice 4B (`registerComplianceGuards`).
 *
 * Verifies real schema filtering via `tools.restrict()`, monotonic runtime blocking via
 * `tools.guard()`, CEO team-member role resolution, upstream MRD enforcement before PRD,
 * out-of-roster teammate spawn refusal, and clean zero-residue unloading upon `fiber.dispose()`.
 */
// 负例留证 2026-12-04：BUG-476 —— compliance-guards 只读冻结 header.cwd 而不读 workingDirectory 实时工作目录 ⇒ cd 后写相对路径 final.md 与 drafts/prd.md 绕过守卫红；消费 workingDirectory 后绿。
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createScope, scopeOf, type Scope } from '../../../vendor/dsh/packages/core/scope/src/index.ts'
import SystemPrompt from '../../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import ToolRuntime, { type ToolDefinition } from '@deepseek-ai/dsh-tools'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { registerRoleToolDiet, restrictedToolsForPreset } from '../../../packages/company-pack/src/host/delegation/tool-diet.ts'
import { registerComplianceGuards } from '../../../packages/company-pack/src/host/delegation/compliance-guards.ts'
import { registerVerdictHashTool, verdictBodyHash } from '../../../packages/company-pack/src/host/commands/verdict-hash-tool.ts'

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
      render: (_args, val) => [{ type: 'text', text: String(val) }],
    },
    execute: async () => `ran:${name}`,
  }
}

async function setupRealToolHost() {
  const host = new Context()
  await host.plugin(SystemPrompt, {})
  await host.plugin(ToolRuntime)

  const presetByAgent = new WeakMap<object, string>()
  const membershipByAgent = new WeakMap<object, { readonly role: 'lead' | 'teammate'; readonly name: string }>()
  host.provide('agentPresets', {
    composedPreset: (ctx: Context) => {
      const key = scopeOf(ctx)
      return key === undefined ? undefined : presetByAgent.get(key)
    },
  } as never)
  host.provide('agentTeams', {
    tryMembership: (agent: object) => membershipByAgent.get(agent),
  } as never)

  const workspace = mkdtempSync(join(tmpdir(), 'company-guards-'))
  mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
  writeFileSync(join(workspace, '.dsh-company/kb/org.md'), '# Roster\n- ceo\n- cmo\n- vp-eng\n- cfo\n')

  disposers.push(async () => {
    await host.fiber.dispose()
    rmSync(workspace, { recursive: true, force: true })
  })

  // Register representative global DSH + company-pack tools on the root container
  for (const name of [
    'read', 'write', 'edit', 'spawn_teammate', 'present',
    'request_signoff', 'cultivation_propose', 'workspace_doors',
    'session_search' /* 历史夹具：该工具已于 2026-12-01 摘除（BUG-430），本用例只证明 guard 形状 */, 'session_event_read', 'session_event_search',
    'session_event_trace', 'session_trace',
    'create_goal', 'get_goal', 'update_goal',
    'cordis_inspect_list', 'cordis_inspect_query',
  ]) {
    host.tools.register(stubTool(name))
  }

  return { host, workspace, presetByAgent, membershipByAgent }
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
    env.membershipByAgent.set(agentKey, { role: 'teammate', name: options.teammateName })
  }

  await env.host.plugin(Object.assign((inner: Context) => {
    scope = createScope(inner, agentKey)
  }, { inject: ['tools', 'systemPrompt', 'agentPresets', 'agentTeams'] }))

  ;(agentKey as unknown as { ctx: Context }).ctx = scope.ctx
  return { scope, agent: agentKey }
}

async function flushInjectTick(): Promise<void> {
  await new Promise(resolve => setImmediate(resolve))
}

async function callTool(host: Context, agent: Agent, name: string, args: Record<string, unknown> = {}) {
  const result = await host.tools.execute({
    signal: new AbortController().signal,
    callId: ToolCallId(`call-${name}`),
    name,
    arguments: args,
    agent,
  })
  const text = result.content[0]?.type === 'text' ? result.content[0].text : JSON.stringify(result.content)
  return { isError: Boolean(result.isError), text }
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

    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: cfo.agent })
    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: vpEng.agent })
    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: standard.agent })
    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: researcher.agent })
    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: ceo.agent })
    await flushInjectTick()

    const vpEngSchemas = host.tools.schemas(vpEng.agent).map(t => t.name)
    expect(vpEngSchemas).not.toContain('create_goal')
    expect(vpEngSchemas).not.toContain('cordis_inspect_list')
    expect(vpEngSchemas).toContain('session_event_read')
    expect(host.tools.schemas(standard.agent).map(t => t.name)).toContain('create_goal')

    const cfoSchemas = host.tools.schemas(cfo.agent).map(t => t.name)
    expect(cfoSchemas).not.toContain('session_event_read')
    expect(cfoSchemas).not.toContain('session_trace')
    expect(cfoSchemas).not.toContain('create_goal')
    expect(cfoSchemas).not.toContain('cordis_inspect_list')
    expect(cfoSchemas).not.toContain('workspace_doors')
    // Protected functional dependencies stay visible and callable
    expect(cfoSchemas).toContain('request_signoff')
    expect(cfoSchemas).toContain('session_search')
    expect(cfoSchemas).toContain('present')
    expect((await callTool(host, cfo.agent, 'request_signoff')).isError).toBe(false)
    expect((await callTool(host, cfo.agent, 'session_event_read')).text).toContain('unknown tool')

    const resSchemas = host.tools.schemas(researcher.agent).map(t => t.name)
    expect(resSchemas).not.toContain('cultivation_propose')
    expect(resSchemas).not.toContain('request_signoff')
    expect(resSchemas).not.toContain('present')
    expect(resSchemas).toContain('read')

    // CEO stays unrestricted globally
    const ceoSchemas = host.tools.schemas(ceo.agent).map(t => t.name)
    expect(ceoSchemas).toContain('workspace_doors')
    expect(ceoSchemas).toContain('create_goal')

    // Neighbor built-in: an independently registered restriction in the same agent scope.
    const neighborDispose = cfo.agent.ctx.tools.restrict({ deny: ['write'] })
    expect(host.tools.schemas(cfo.agent).map(t => t.name)).not.toContain('write')

    // Disposing plugin fiber lifts only its own restrictions (HMR zero-residue, neighbor intact)
    await pluginFiber.dispose()
    expect(host.tools.schemas(cfo.agent).map(t => t.name)).toContain('session_event_read')
    expect(host.tools.schemas(cfo.agent).map(t => t.name)).not.toContain('write')
    neighborDispose()
  })

  it('handles tools.view error and missing view() fallback safely in registerRoleToolDiet', async () => {
    const restrictedCalls: Array<readonly string[]> = []

    const mountCase = async (preset: string, toolsService: Record<string, unknown>) => {
      const host = new Context()
      host.provide('agentPresets', { composedPreset: () => preset } as never)
      const agentCtx = host.extend()
      const pluginFiber = await host.plugin(registerRoleToolDiet)
      agentCtx.provide('tools', toolsService as never)
      ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', {
        agent: { ctx: agentCtx },
      })
      await flushInjectTick()
      await pluginFiber.dispose()
      await host.fiber.dispose()
    }

    await mountCase('cfo', {
      view: () => { throw new Error('scope view failure') },
      restrict: () => () => undefined,
    })
    await mountCase('vp-eng', {
      restrict: ({ deny }: { deny?: readonly string[] }) => {
        restrictedCalls.push(deny ?? [])
        return () => undefined
      },
    })

    expect(restrictedCalls).toHaveLength(1)
    expect(restrictedCalls[0]).toContain('create_goal')
  })

  it('(HMR safety) blocks cross-role ghostwriting, final.md usurpation, missing-MRD PRD writes, and unrostered spawns, and leaves neighbor guards intact', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const pluginFiber = await host.plugin(registerComplianceGuards)

    const ceo = await createScopedAgent(env, { id: 's-ceo', preset: 'ceo', cwd: workspace })
    const cmo = await createScopedAgent(env, { id: 's-cmo', preset: 'cmo', cwd: workspace })
    const vpEng = await createScopedAgent(env, { id: 's-eng', preset: 'vp-eng', cwd: workspace })
    const cmoTeammate = await createScopedAgent(env, { id: 's-tm-cmo', preset: 'ceo', cwd: workspace, teammateName: 'cmo' })

    const emit = (agent: Agent) =>
      (host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent })
    emit(ceo.agent)
    emit(cmo.agent)
    emit(vpEng.agent)
    emit(cmoTeammate.agent)
    await flushInjectTick()

    // Red 1a: CMO cannot write final.md
    const cmoFinal = await callTool(host, cmo.agent, 'write', { path: '.dsh-company/deliverables/m1/final.md' })
    expect(cmoFinal.isError).toBe(true)
    expect(cmoFinal.text).toContain('exclusively to CEO')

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

    // Red 2: CEO cannot spawn unrostered seats (`legal`, or `vp-sales` omitted from partial org.md); VP-Eng cannot spawn `cmo` as engineer
    const badLegalSpawn = await callTool(host, ceo.agent, 'spawn_teammate', { name: 'legal' })
    expect(badLegalSpawn.isError).toBe(true)
    expect(badLegalSpawn.text).toContain('Out-of-roster spawn blocked')

    const omittedSalesSpawn = await callTool(host, ceo.agent, 'spawn_teammate', { name: 'vp-sales' })
    expect(omittedSalesSpawn.isError).toBe(true)
    expect(omittedSalesSpawn.text).toContain('Out-of-roster spawn blocked')

    const vpEngCmoSpawn = await callTool(host, vpEng.agent, 'spawn_teammate', { name: 'cmo' })
    expect(vpEngCmoSpawn.isError).toBe(true)
    expect(vpEngCmoSpawn.text).toContain('VP-Eng teammates are engineering workers')

    // Green: rostered CEO spawn & VP-Eng engineer spawn work
    expect((await callTool(host, ceo.agent, 'spawn_teammate', { name: 'cmo' })).isError).toBe(false)
    expect((await callTool(host, vpEng.agent, 'spawn_teammate', { name: 'backend-eng' })).isError).toBe(false)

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
    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: noCwdAgent.agent })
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
    expect((await callTool(host, ceo.agent, 'spawn_teammate', { name: 'legal' })).isError).toBe(false)
    expect((await callTool(host, ceo.agent, 'read', { path: 'x' })).isError).toBe(true)
    neighborGuardDispose()
  })

  // 负例留证 2026-12-04：若 compliance-guards 的 parseDeliverableTarget/DRAFT_OWNER_BY_FILE 对路径与文件名大小写敏感 ⇒ macOS APFS 上用 .DSH-COMPANY/Deliverables/m1/FINAL.MD 或 drafts/PRD.MD 可绕过全部红线，BUG-467 红；忽略大小写匹配后绿。BUG-467
  it('BUG-467：大小写混写的 .DSH-COMPANY/Deliverables/.../FINAL.MD 与 DRAFTS/PRD.MD 仍触发合规拦阻', async () => {
    const env = await setupRealToolHost()
    const { host, workspace } = env
    const cmo = await createScopedAgent(env, { id: 's-cmo-case', preset: 'cmo', cwd: workspace })
    const vpEng = await createScopedAgent(env, { id: 's-vpeng-case', preset: 'vp-eng', cwd: workspace })
    const pluginFiber = await host.plugin(registerComplianceGuards)
    disposers.push(() => pluginFiber.dispose())

    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: cmo.agent })
    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: vpEng.agent })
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
    host.provide('workingDirectory', {
      get: (session: object) => liveCwd.get(session) ?? workspace,
      ensure: async (agent: { session: object }) => liveCwd.get(agent.session) ?? workspace,
    } as never)

    const vpEng = await createScopedAgent(env, { id: 's-vpeng-cd', preset: 'vp-eng', cwd: workspace })
    const ceo = await createScopedAgent(env, { id: 's-ceo-cd', preset: 'ceo', cwd: '/tmp/not-company-root' })
    const pluginFiber = await host.plugin(registerComplianceGuards)
    disposers.push(() => pluginFiber.dispose())

    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: vpEng.agent })
    ;(host as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', { agent: ceo.agent })
    await flushInjectTick()

    // 模拟 vp-eng `cd` 进交付目录写相对路径 `final.md` 和 `drafts/prd.md`
    liveCwd.set(vpEng.agent.session, deliverableDir)
    const relFinal = await callTool(host, vpEng.agent, 'write', { path: 'final.md' })
    expect(relFinal.isError).toBe(true)
    expect(relFinal.text).toContain('exclusively to CEO')

    const relPrdNoMrd = await callTool(host, vpEng.agent, 'write', { path: 'drafts/prd.md' })
    expect(relPrdNoMrd.isError).toBe(true)
    expect(relPrdNoMrd.text).toContain('upstream "drafts/mrd.md" does not exist yet')

    // 模拟 ceo `cd` 进工作区根读真实 org.md（自定义仅含 cmo），拦截未编入的 vp-sales
    writeFileSync(join(workspace, '.dsh-company/kb/org.md'), '# Roster\n- ceo\n- cmo\n')
    liveCwd.set(ceo.agent.session, workspace)
    const blockedSales = await callTool(host, ceo.agent, 'spawn_teammate', { name: 'vp-sales' })
    expect(blockedSales.isError).toBe(true)
    expect(blockedSales.text).toContain('Out-of-roster spawn blocked')
  })

  // 负例留证 2026-12-04：BUG-520 —— 缺少无 bash 宿主工具 quality_loop_verdict_hash 时，vp-eng/ceo 无法在不依赖 shell 的条件下计算/回填 verdict-r1.md 哈希 ⇒ 本用例红；注册并接入 tool-diet 后绿。BUG-520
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
    ;(host as unknown as { emit(ev: string, p: unknown): void }).emit('agent/created', { agent: vpEng.agent })
    ;(host as unknown as { emit(ev: string, p: unknown): void }).emit('agent/created', { agent: cfo.agent })
    ;(host as unknown as { emit(ev: string, p: unknown): void }).emit('agent/created', { agent: verifier.agent })
    await flushInjectTick()

    expect(host.tools.schemas(vpEng.agent).map(s => s.name)).toContain('quality_loop_verdict_hash')
    expect(host.tools.schemas(cfo.agent).map(s => s.name)).not.toContain('quality_loop_verdict_hash')
    expect(host.tools.schemas(verifier.agent).map(s => s.name)).not.toContain('quality_loop_verdict_hash')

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
  })
})
