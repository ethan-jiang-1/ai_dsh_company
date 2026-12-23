/**
 * Host 精准 Agent Teams 启用挂钩（`registerCompanyTeamMode`）真 Cordis 行为与 HMR 生命周期测试。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  companyTeamModeSelectionDefinition,
  registerCompanyTeamMode,
} from '../../../packages/company-pack/src/host/delegation/company-team-mode.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

function makeAgent(
  host: Context,
  presetByCtx: WeakMap<Context, string>,
  options: {
    readonly id: string
    readonly preset?: string
    readonly origin?: string
    readonly parentSession?: string
  },
) {
  const agentCtx = host.extend()
  if (options.preset !== undefined) {
    presetByCtx.set(agentCtx, options.preset)
  }
  const session = {
    id: options.id,
    header: {
      id: options.id,
      ...(options.origin === undefined ? {} : { origin: options.origin }),
      ...(options.parentSession === undefined ? {} : { parentSession: options.parentSession }),
    },
  }
  return { id: options.id, ctx: agentCtx, session }
}

function provideUntyped(ctx: Context, name: string, value: unknown): void {
  ;(Reflect.get(ctx, 'provide') as (k: string, v: unknown) => void).call(ctx, name, value)
}

describe('registerCompanyTeamMode (D2-Host)', () => {
  it('只为 6 个公司高管根会话在 startup 自动开启 Team，排除 support / standard / subagent / sidechat / 非 startup，且尊重已显式关闭的选择', async () => {
    const host = new Context()
    disposers.push(() => host.fiber.dispose())

    const presetByCtx = new WeakMap<Context, string>()
    provideUntyped(host, 'agentPresets', {
      composedPreset: (ctx: Context) => presetByCtx.get(ctx),
    })

    const enabledBySession = new Map<string, boolean>()
    const explicitBySession = new Map<string, boolean>()
    const setCalls: Array<{ id: string; enabled: boolean }> = []

    provideUntyped(host, 'agentTeams', {
      isEnabled: (agent: { session: { id: string } }) => enabledBySession.get(agent.session.id) === true,
      setEnabled: async (agent: { session: { id: string } }, enabled: boolean) => {
        setCalls.push({ id: agent.session.id, enabled })
        enabledBySession.set(agent.session.id, enabled)
        explicitBySession.set(agent.session.id, true)
      },
    })

    provideUntyped(host, 'sessionProjections', {
      register: async () => ({
        stateOf: (session: { id: string }) => ({
          inheritedEventCount: 0,
          explicit: explicitBySession.get(session.id) === true,
        }),
        dispose: async () => {},
      }),
    })

    const pluginFiber = await host.plugin(registerCompanyTeamMode)
    const serialFn = Reflect.get(host, 'serial') as (event: string, payload: unknown) => Promise<void>
    const emit = async (agent: unknown, source: string) => {
      await serialFn.call(host, 'agent/created', {
        agent,
        source,
      })
    }

    // 1) 6 个公司高管根会话均自动开启 Team
    for (const role of ['ceo', 'cmo', 'vp-eng', 'vp-sales', 'coo', 'cfo']) {
      const a = makeAgent(host, presetByCtx, { id: `root-${role}`, preset: role, origin: 'interactive' })
      await emit(a, 'startup')
    }
    expect(setCalls).toEqual([
      { id: 'root-ceo', enabled: true },
      { id: 'root-cmo', enabled: true },
      { id: 'root-vp-eng', enabled: true },
      { id: 'root-vp-sales', enabled: true },
      { id: 'root-coo', enabled: true },
      { id: 'root-cfo', enabled: true },
    ])

    // 2) support / standard / subagent / 非 startup 一律不触发
    const ignored = [
      { agent: makeAgent(host, presetByCtx, { id: 'root-std', preset: 'standard', origin: 'interactive' }), source: 'startup' },
      { agent: makeAgent(host, presetByCtx, { id: 'root-worker', preset: 'worker', origin: 'interactive' }), source: 'startup' },
      { agent: makeAgent(host, presetByCtx, { id: 'root-researcher', preset: 'worker-researcher', origin: 'interactive' }), source: 'startup' },
      { agent: makeAgent(host, presetByCtx, { id: 'root-qlv', preset: 'quality-loop-verifier', origin: 'interactive' }), source: 'startup' },
      { agent: makeAgent(host, presetByCtx, { id: 'child-eng', preset: 'vp-eng', origin: 'subagent', parentSession: 'root-ceo' }), source: 'startup' },
      { agent: makeAgent(host, presetByCtx, { id: 'side-ceo', preset: 'ceo', origin: 'side', parentSession: 'root-ceo' }), source: 'startup' },
      { agent: makeAgent(host, presetByCtx, { id: 'live-ceo', preset: 'ceo', origin: 'interactive' }), source: 'manual' },
    ]
    for (const item of ignored) await emit(item.agent, item.source)
    expect(setCalls).toHaveLength(6)

    // 3) 已被用户显式关闭（team/mode { enabled: false }）的 CEO 会话重连时不得被覆写回 true
    explicitBySession.set('root-ceo-off', true)
    enabledBySession.set('root-ceo-off', false)
    await emit(makeAgent(host, presetByCtx, { id: 'root-ceo-off', preset: 'ceo', origin: 'interactive' }), 'startup')
    expect(setCalls).toHaveLength(6)
    expect(enabledBySession.get('root-ceo-off')).toBe(false)

    // 4) HMR 安全：卸载 plugin fiber 后新高管根会话不再被自动写入
    await pluginFiber.dispose()
    await emit(makeAgent(host, presetByCtx, { id: 'root-ceo-after-dispose', preset: 'ceo', origin: 'interactive' }), 'startup')
    expect(setCalls).toHaveLength(6)
  })

  it('companyTeamModeSelectionDefinition 跳过 fork 继承前缀并识别 team/mode 与 team/task', () => {
    expect(companyTeamModeSelectionDefinition.init({}, 0)).toEqual({ inheritedEventCount: 0, explicit: false })
    let state = companyTeamModeSelectionDefinition.init({}, 3)
    expect(state).toEqual({ inheritedEventCount: 3, explicit: false })
    state = companyTeamModeSelectionDefinition.apply(state, { seq: 2, type: 'team/mode' })
    expect(state.explicit).toBe(false)
    state = companyTeamModeSelectionDefinition.apply(state, { seq: 3, type: 'turn/start' })
    expect(state.explicit).toBe(false)
    state = companyTeamModeSelectionDefinition.apply(state, { seq: 4, type: 'team/task' })
    expect(state.explicit).toBe(true)
    expect(companyTeamModeSelectionDefinition.apply(state, { seq: 5, type: 'turn/start' })).toBe(state)
    expect(() => companyTeamModeSelectionDefinition.stateSchema.parse(state)).not.toThrow()
  })

  it('已启用会话直接跳过；投影注册失败与 setEnabled 异常/中止均 fail-safe 不抛崩', async () => {
    const host = new Context()
    disposers.push(() => host.fiber.dispose())

    const presetByCtx = new WeakMap<Context, string>()
    provideUntyped(host, 'agentPresets', {
      composedPreset: (ctx: Context) => presetByCtx.get(ctx),
    })

    let setAttempts = 0
    provideUntyped(host, 'agentTeams', {
      isEnabled: (agent: { session: { id: string } }) => agent.session.id === 'already-on',
      setEnabled: async () => {
        setAttempts += 1
        throw new Error('simulated team-mode write failure')
      },
    })
    provideUntyped(host, 'sessionProjections', {
      register: async () => { throw new Error('projection unavailable') },
    })

    await host.plugin(registerCompanyTeamMode)
    const serialFn = Reflect.get(host, 'serial') as (event: string, payload: unknown) => Promise<void>

    await serialFn.call(host, 'agent/created', {
      agent: makeAgent(host, presetByCtx, { id: 'already-on', preset: 'ceo', origin: 'interactive' }),
      source: 'startup',
    })
    expect(setAttempts).toBe(0)

    const ac = new AbortController()
    ac.abort()
    await serialFn.call(host, 'agent/created', {
      agent: makeAgent(host, presetByCtx, { id: 'aborted-ceo', preset: 'ceo', origin: 'interactive' }),
      source: 'startup',
      signal: ac.signal,
    })
    await serialFn.call(host, 'agent/created', {
      agent: makeAgent(host, presetByCtx, { id: 'errored-ceo', preset: 'ceo', origin: 'interactive' }),
      source: 'startup',
    })
    expect(setAttempts).toBe(2)
  })

  it('缺少 inject/agentTeams.setEnabled/sessionProjections 或空负载时安全跳过不崩溃', async () => {
    registerCompanyTeamMode({} as Context)

    const partialHost = new Context()
    disposers.push(() => partialHost.fiber.dispose())
    provideUntyped(partialHost, 'agentTeams', {})
    await partialHost.plugin(registerCompanyTeamMode)

    const noProjHost = new Context()
    disposers.push(() => noProjHost.fiber.dispose())
    const noProjCalls: string[] = []
    provideUntyped(noProjHost, 'agentPresets', { composedPreset: () => 'ceo' })
    provideUntyped(noProjHost, 'agentTeams', {
      setEnabled: async (a: { session: { id: string } }) => { noProjCalls.push(a.session.id) },
    })
    await noProjHost.plugin(registerCompanyTeamMode)
    const serialFn = Reflect.get(noProjHost, 'serial') as (event: string, payload: unknown) => Promise<void>
    await serialFn.call(noProjHost, 'agent/created', undefined)
    await serialFn.call(noProjHost, 'agent/created', { agent: undefined, source: 'startup' })
    expect(noProjCalls).toEqual([])
  })

  // 负例留证 2026-12-23：BUG-1094 —— sessionProjections 晚于 agentTeams 注入时 handle 未就绪，强开 team 覆写用户显式 disabled（红）。
  it('BUG-1094：sessionProjections 尚未挂载时 agent/created 不强开 team 覆写显式 false', async () => {
    const delayedHost = new Context()
    const calls: string[] = []
    provideUntyped(delayedHost, 'agentPresets', { composedPreset: () => 'ceo' })
    provideUntyped(delayedHost, 'agentTeams', {
      isEnabled: () => false,
      setEnabled: async (a: { session: { id: string } }) => { calls.push(a.session.id) },
    })
    await delayedHost.plugin(registerCompanyTeamMode)
    const serialFn = Reflect.get(delayedHost, 'serial') as (event: string, payload: unknown) => Promise<void>
    await serialFn.call(delayedHost, 'agent/created', {
      source: 'startup',
      agent: { ctx: delayedHost, session: { id: 's-explicit-off', header: {} } },
    })
    expect(calls).toEqual([])
  })
})
