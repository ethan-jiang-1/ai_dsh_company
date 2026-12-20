/**
 * Host `apply` 的生命周期判据（R4-05，2026-10-28 第四轮六维审计）。
 *
 * 为什么补：`host-composition` 只断注册面/dispose 摘工具；`ctx.inject` 的迟到服务与
 * `ctx.on(...)` 的卸载后事件仍没跑过。一个“apply 后 provide 服务不触发”或“dispose 后事件仍写”
 * 的回归，现有 959 例全绿。
 *
 * 不主张：真 profile 装配、真 workspace registry / sessionQuery（那归 preset-smoke / release-smoke）。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../../../packages/company-pack/src/index.ts'
import { writeStartupSettings } from '../../../packages/company-pack/src/host/startup/startup-store.ts'
import { EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import {
  createRealAgentHarness,
  createRealHostHarness,
  emitAgentCreated,
  type Context,
} from '../../support/cordis-agent-harness.ts'
import { createTempEnv, type TempEnv } from '../../support/temp-env.ts'

let env: TempEnv

beforeEach(() => {
  env = createTempEnv('apply-lifecycle-')
  env.set({
    DSH_HOME: env.home,
    DSH_COMPANY_HOME: env.company,
    DSH_COMPANY_BOOTSTRAP: 'off',
    DSH_COMPANY_REBIND: undefined,
  })
  mkdirSync(env.home, { recursive: true })
  mkdirSync(env.company, { recursive: true })
})

afterEach(() => { env.cleanup() })

const wait = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve) })

function mount(initialAgents: readonly ReturnType<typeof createRealAgentHarness>['agent'][] = []) {
  const host = createRealHostHarness(initialAgents)
  return {
    ctx: host.ctx,
    warns: host.warns,
    toolRegistrations: () => host.hostTools.size,
    provideSubagents: () => { host.provideSubagents() },
  }
}

async function start(ctx: Context): Promise<{ scoped: Context; pluginFiber: ReturnType<Context['plugin']> }> {
  let scoped: Context | undefined
  const pluginFiber = ctx.plugin({
    inject: ['tools', 'approval', 'commands'],
    apply: (child: Context) => { scoped = child; return apply(child, {}) },
  })
  await pluginFiber
  await wait()
  if (scoped === undefined) throw new Error('plugin apply did not run')
  return { scoped, pluginFiber }
}

describe('Host apply 生命周期：迟到 inject、双 owner 卸载与热挂载（R4-05 / 维3）', () => {
  it('apply 后才 provide workspaceRegistry：迟到 inject 回调真跑，并点名失效路径', async () => {
    const { ctx, warns, toolRegistrations } = mount()
    const { scoped } = await start(ctx)
    expect(toolRegistrations()).toBe(4)
    scoped.provide('workspaceRegistry', { list: () => [{ path: 123 }, { path: '/definitely-missing-r4-9f3a' }] } as never)
    await wait()
    expect(warns.some(message => message.includes('路径已不存在'))).toBe(true)
    await ctx.fiber.dispose()
  })

  it('apply 注册的 company:language policy 在真 Cordis agent/created 时注入', async () => {
    const { ctx } = mount()
    const { scoped } = await start(ctx)
    const ceo = createRealAgentHarness({ preset: 'ceo', cwd: env.company })
    emitAgentCreated(scoped, ceo.agent)
    await wait()
    expect(ceo.sections.has('company:language')).toBe(true)
    expect(ceo.readSectionText('company:language')).toContain('公司工作语言')
    await ceo.disposeAgent(scoped)
    await ctx.fiber.dispose()
  })

  it('dispose 后 api-session/added 不再触发告警（事件监听已摘）', async () => {
    const { ctx, warns, toolRegistrations } = mount()
    const { scoped } = await start(ctx)
    expect(toolRegistrations()).toBe(4)
    const emitFn: unknown = Reflect.get(scoped, 'emit')
    const emitAdded = (payload: Record<string, unknown>): void => {
      if (typeof emitFn === 'function') Reflect.apply(emitFn, scoped, ['api-session/added', payload])
    }
    emitAdded({ sessionId: 'session-sub', cwd: '/outside-r4', origin: 'subagent', running: true, projections: { values: {} } })
    emitAdded({ sessionId: 'session-nocwd', origin: 'human', running: true, projections: { values: {} } })
    emitAdded({ sessionId: 'session-x', cwd: '/outside-r4', origin: 'human', running: true, projections: { values: {} } })
    await wait()
    expect(warns.some(message => message.includes('不在 workspace'))).toBe(true)
    const before = warns.length
    await ctx.fiber.dispose()
    emitAdded({ sessionId: 'session-y', cwd: '/outside-r4-2', origin: 'human', running: true, projections: { values: {} } })
    await wait()
    expect(warns.length).toBe(before)
  })

  it('boot 无 workspace 仍注册 startup section，按会话 cwd 读策略', async () => {
    const project = mkdtempSync(join(tmpdir(), 'startup-apply-'))
    mkdirSync(join(project, '.dsh-company', 'kb'), { recursive: true })
    writeStartupSettings(project, {
      ...EMPTY_STARTUP_SETTINGS,
      productType: 'hardware-software',
      updatedAt: '2026-11-12T00:00:00.000Z',
    })
    env.set({
      DSH_COMPANY_HOME: join(env.dir, 'missing-company'),
      DSH_COMPANY_BOOTSTRAP: 'off',
      DSH_COMPANY_REBIND: undefined,
    })
    const { ctx } = mount()
    const { scoped } = await start(ctx)
    const ceo = createRealAgentHarness({ preset: 'ceo', cwd: project })
    try {
      emitAgentCreated(scoped, ceo.agent)
      await wait()
      expect(ceo.sections.has('company:startup-settings')).toBe(true)
      expect(ceo.readSectionText('company:startup-settings')).toContain('产品类型：hardware-software')
    } finally {
      await ceo.disposeAgent(scoped)
      await ctx.fiber.dispose()
      rmSync(project, { recursive: true, force: true })
    }
  })

  it('(HMR safety) 双 owner 卸载（维3）：plugin fiber dispose 摘净本公司 section / tool / guard，且邻居插件贡献仍在', async () => {
    const { ctx, provideSubagents } = mount()
    provideSubagents()
    const { scoped, pluginFiber } = await start(ctx)
    const vpEng = createRealAgentHarness({ id: 'session-vpeng', preset: 'vp-eng', cwd: env.company, teamRole: 'lead' })
    const worker = createRealAgentHarness({ id: 'session-worker', preset: 'worker', cwd: env.company })

    emitAgentCreated(scoped, vpEng.agent)
    emitAgentCreated(scoped, worker.agent)
    await wait()

    // 挂载期：per-agent 模块在对应角色与 support 会话上均真实生效（worker = seat-guard + compliance-guard + tool-diet；vp-eng = compliance-guard + tool-diet）
    expect([...vpEng.sections.keys()].filter(k => k === 'company:startup-settings' || vpEng.readSectionText(k) !== '').sort()).toEqual([
      'company:delegation-capabilities',
      'company:delegation-fork',
      'company:delegation-retry',
      'company:delegation-spawn',
      'company:delegation-team',
      'company:delegation-workflow',
      'company:handbook',
      'company:language',
      'company:startup-settings',
      'company:workflow-contract',
    ])
    expect([...vpEng.tools.keys()].sort()).toEqual(['subagent_retry', 'workflow_runs'])
    expect(vpEng.guards.size).toBe(2)
    expect(worker.guards.size).toBe(3)
    expect(worker.sections.has('company:language')).toBe(true)

    // 插件热卸载（会话仍存活，未发 agent/disposed）：全部 per-agent 注入项、工具与守卫必须归零
    // 邻居插件在同一 agent scope 注册的 section：插件 fiber 卸载后必须仍在（两半）。
    const neighborFiber = vpEng.agent.ctx.plugin(Object.assign((scopedCtx: Context) => {
      scopedCtx.systemPrompt.section({ name: 'neighbor:keep', order: 1, text: 'neighbor' })
    }, { inject: ['systemPrompt'] }))
    await neighborFiber
    expect(vpEng.sections.has('neighbor:keep')).toBe(true)

    await pluginFiber.dispose()
    await wait()

    expect([...vpEng.sections.keys()]).toEqual(['neighbor:keep'])
    expect([...vpEng.tools.keys()]).toEqual([])
    expect(vpEng.guards.size).toBe(0)
    expect([...worker.sections.keys()]).toEqual([])
    expect(worker.guards.size).toBe(0)
    // 两半：本公司贡献全摘，但邻居 section 仍在。
    expect(vpEng.sections.has('neighbor:keep')).toBe(true)


    await vpEng.disposeAgent()
    await worker.disposeAgent()
    await neighborFiber.dispose()
    await ctx.fiber.dispose()
  })

  it('(HMR safety) live 热启用（维3）：apply 前已在 agents 注册表存活的会话立即挂上，卸载后摘净且邻居贡献仍在', async () => {
    const existingCeo = createRealAgentHarness({ id: 'session-live-ceo', preset: 'ceo', cwd: env.company })
    const { ctx } = mount([existingCeo.agent])
    const { pluginFiber } = await start(ctx)
    const neighborFiber = existingCeo.agent.ctx.plugin(Object.assign((scopedCtx: Context) => {
      scopedCtx.systemPrompt.section({ name: 'neighbor:live', order: 2, text: 'neighbor' })
    }, { inject: ['systemPrompt'] }))
    await neighborFiber

    expect(existingCeo.sections.has('company:handbook')).toBe(true)
    expect(existingCeo.contexts.has('company:governance-invariants')).toBe(true)
    expect(existingCeo.readContextText('company:governance-invariants')).toContain('Company governance invariants')
    expect(existingCeo.sections.has('company:language')).toBe(true)
    expect(existingCeo.guards.size).toBeGreaterThan(0)

    await pluginFiber.dispose()
    await wait()
    expect(existingCeo.sections.has('company:handbook')).toBe(false)
    expect(existingCeo.contexts.has('company:governance-invariants')).toBe(false)
    expect(existingCeo.guards.size).toBe(0)
    // 两半：公司 section 全摘，邻居 section 仍在。
    expect(existingCeo.sections.has('neighbor:live')).toBe(true)
    await neighborFiber.dispose()

    await existingCeo.disposeAgent()
    await ctx.fiber.dispose()
  })

  // 覆盖补口 2026-12-14：执行 apply 接线的 subagent_retry（经 apply 传入的 language.text 适配器），
  // 缺 agent 上下文时诊断默认 zh；工具本体归 tests/host/index/host-loader-and-testkit.spec.ts。
  it('apply 注册的 subagent_retry 在缺 agent 上下文时返回语言化诊断（默认 zh）', async () => {
    const { ctx, provideSubagents } = mount()
    provideSubagents()
    const { scoped } = await start(ctx)
    const vpEng = createRealAgentHarness({ id: 'session-retry-lang', preset: 'vp-eng', cwd: env.company })
    try {
      emitAgentCreated(scoped, vpEng.agent)
      await wait()
      const retryTool = vpEng.tools.get('subagent_retry')
      expect(retryTool?.execute).toBeTypeOf('function')
      const out: unknown = await retryTool?.execute?.(
        { prompt: 'check', description: 'lang-probe', idempotent: true },
        { signal: new AbortController().signal },
      )
      expect(out).toHaveProperty('stopReason', 'unavailable')
      expect(JSON.stringify(out)).toContain('需要发起会话')
    } finally {
      await vpEng.disposeAgent(scoped)
      await ctx.fiber.dispose()
    }
  })

  it('COMPANY_HUB_TOKEN + 多席配置触发席位快照同步，Hub 不可达只告警不阻断 apply', async () => {
    mkdirSync(join(env.company, '.dsh-company'), { recursive: true })
    writeFileSync(join(env.company, '.dsh-company', 'collaboration.json'), JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:4101' } },
      hub: { url: 'http://127.0.0.1:1', companyId: 'co' },
    }))
    env.set({ COMPANY_HUB_TOKEN: 'hub-token' })
    const fetchSpy = vi.fn(async (...args: unknown[]) => {
      void args
      throw new TypeError('hub inaccessible')
    })
    vi.stubGlobal('fetch', fetchSpy)
    const { ctx } = mount()
    try {
      const { scoped } = await start(ctx)
      expect(scoped).toBeDefined()
      expect(fetchSpy).toHaveBeenCalled()
      expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('/seats')
    } finally {
      vi.unstubAllGlobals()
      await ctx.fiber.dispose()
    }
  })

  // 负例留证 2026-12-20：BUG-803 / BUG-809 —— `runtime.dataBlocked === true`（如更高版本 v99 bundle.json）时
  //   `apply()` 仍带 `COMPANY_HUB_TOKEN` 外呼 `/seats` 并启动 `registerDutyConsultHost`（发出 `/messages/recover` 等）（红）。
  it('BUG-803 / BUG-809：dataBlocked 时 apply() 不外呼 COMPANY_HUB_TOKEN 且不启动 duty worker/docs bridge', async () => {
    mkdirSync(join(env.company, '.dsh-company'), { recursive: true })
    writeFileSync(join(env.company, '.dsh-company', 'bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
    writeFileSync(join(env.company, '.dsh-company', 'collaboration.json'), JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:4101' } },
      hub: { url: 'http://127.0.0.1:1', companyId: 'co' },
    }))
    env.set({ COMPANY_HUB_TOKEN: 'secret-hub-token' })
    const fetchSpy = vi.fn(async (...args: unknown[]) => {
      void args
      return new Response(JSON.stringify({ ok: true, seats: [], messages: [], docs: [], recovered: 0 }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchSpy)
    const { ctx } = mount()
    const provideIfAbsent = (name: string, impl: unknown): void => {
      if (ctx.get(name as 'webServer') === undefined) {
        const provide = Reflect.get(ctx, 'provide') as (k: string, v: unknown) => void
        provide.call(ctx, name, impl)
      }
    }
    provideIfAbsent('webServer', { register: () => () => {} })
    provideIfAbsent('agents', { get: () => undefined, create: vi.fn(), resume: vi.fn() })
    provideIfAbsent('agentPresets', { list: async () => [{ id: 'ceo' }, { id: 'standard' }], defaultId: 'standard', mount: vi.fn() })
    provideIfAbsent('sessionPersistence', { stat: async () => undefined })
    provideIfAbsent('workspaceRegistry', { list: () => [], create: vi.fn(), archivedSessionIds: [] })
    provideIfAbsent('approval', { setPolicy: vi.fn(), request: vi.fn() })
    provideIfAbsent('agentDefaultModel', { currentSelection: () => ({}) })
    provideIfAbsent('sessionTitle', { rename: vi.fn() })
    try {
      const { scoped } = await start(ctx)
      await new Promise(resolve => setTimeout(resolve, 40))
      expect(scoped).toBeDefined()
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
      await ctx.fiber.dispose()
    }
  })
})
