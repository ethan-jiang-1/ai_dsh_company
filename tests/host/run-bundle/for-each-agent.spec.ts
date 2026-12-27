/**
 * Unit tests for `injectEachAgent` (`packages/company-pack/src/host/run-bundle/for-each-agent.ts`).
 *
 * Covers:
 * - Dual-owner teardown (`agent/disposed` AND plugin `ctx` disposal, idempotent in either order);
 * - Pre-existing live agents via `ctx.get('agents')?.list()` AND late-provided `agents` service;
 * - Duplicate `agent/created` deduplication (`fibers.has`);
 * - `options.filter` predicate skipping non-matching agents;
 * - Graceful recovery when `agent.ctx.inject` throws (closed scope) or `fiber.dispose()` throws/rejects.
 */
import { describe, expect, it, vi } from 'vitest'
import { injectEachAgent } from '../../../packages/company-pack/src/host/run-bundle/for-each-agent.ts'
import {
  Context,
  createRealAgentHarness,
  emitAgentCreated,
  emitAgentDisposed,
  type RealAgentHarness,
} from '../../support/cordis-agent-harness.ts'
import { emitTypedHostEvent, provideTypedService } from '../../support/typed-host-fixtures.ts'

const wait = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve) })

describe('injectEachAgent · 双 owner 生命周期与边界分支', () => {
  it('(HMR safety) agent/disposed 与 plugin dispose 任一先触发均幂等摘除注册，且邻居 built-in 贡献仍在', async () => {
    const host = new Context()
    const a1 = createRealAgentHarness({ id: 'a1', preset: 'ceo' })
    const a2 = createRealAgentHarness({ id: 'a2', preset: 'vp-eng' })

    const pluginFiber = host.plugin({
      apply(scoped: Context) {
        injectEachAgent<RealAgentHarness['agent']>(scoped, ['systemPrompt'], (scope, agent) => {
          scope.systemPrompt.section({
            name: `test:${agent.id}`,
            order: 1,
            text: 'hello',
          })
        })
      },
    })
    await pluginFiber

    emitAgentCreated(host, a1.agent)
    emitAgentCreated(host, a1.agent) // duplicate created ignored
    emitAgentCreated(host, a2.agent)
    await wait()

    expect(a1.sections.has('test:a1')).toBe(true)
    expect(a2.sections.has('test:a2')).toBe(true)

    // Neighbor built-in: a separately mounted fiber's section must survive every disposal below.
    const neighborFiber = a1.agent.ctx.plugin(Object.assign((scoped: Context) => {
      scoped.systemPrompt.section({ name: 'builtin:a1', order: 2, text: 'builtin' })
    }, { inject: ['systemPrompt'] }))
    await neighborFiber
    expect(a1.sections.has('builtin:a1')).toBe(true)

    // First: agent/disposed tears down a1 while plugin stays mounted
    emitAgentDisposed(host, a1.agent)
    emitAgentDisposed(host, a1.agent) // idempotent repeat
    await wait()
    expect(a1.sections.has('test:a1')).toBe(false)
    expect(a2.sections.has('test:a2')).toBe(true)
    // Two-half rule: the neighbor contribution is untouched by the disposed plugin's teardown.
    expect(a1.sections.has('builtin:a1')).toBe(true)

    // Second: plugin fiber dispose tears down remaining live agent a2
    await pluginFiber.dispose()
    await wait()
    expect(a2.sections.has('test:a2')).toBe(false)

    // Subsequent agent/created after plugin dispose is ignored
    const a3 = createRealAgentHarness({ id: 'a3', preset: 'coo' })
    emitAgentCreated(host, a3.agent)
    await wait()
    expect(a3.sections.size).toBe(0)

    await neighborFiber.dispose()
    await a1.disposeAgent()
    await a2.disposeAgent()
    await a3.disposeAgent()
    await host.fiber.dispose()
  })

  it('迟到 provide agents 服务时自动补挂在场会话，且 filter=false 会话被跳过', async () => {
    const host = new Context()
    const allowed = createRealAgentHarness({ id: 'allowed', preset: 'ceo' })
    const skipped = createRealAgentHarness({ id: 'skipped', preset: 'worker' })

    const stop = injectEachAgent<RealAgentHarness['agent']>(
      host,
      ['systemPrompt'],
      (scope, agent) => {
        scope.systemPrompt.section({ name: `late:${agent.id}`, order: 1, text: 'ok' })
      },
      { filter: agent => agent.id === 'allowed' },
    )

    provideTypedService(host, 'agents', { list: () => [allowed.agent, skipped.agent] })
    await wait()

    expect(allowed.sections.has('late:allowed')).toBe(true)
    expect(skipped.sections.has('late:skipped')).toBe(false)

    stop()
    stop() // idempotent
    await wait()
    expect(allowed.sections.size).toBe(0)

    await allowed.disposeAgent()
    await skipped.disposeAgent()
    await host.fiber.dispose()
  })

  it('agent.ctx.inject 抛异常、fiber.dispose 同步抛错或异步 reject 均被安全隔离', async () => {
    const stubCtx = new Context()
    provideTypedService(stubCtx, 'agents', {
      list: () => [
        {
          ctx: {
            inject: () => { throw new Error('scope closed') },
          },
        },
      ],
    })

    const stop = injectEachAgent(stubCtx, ['tools'], () => {})
    const syncThrowAgent = {
      ctx: {
        inject: (_deps: readonly string[], cb: (s: unknown) => void) => {
          cb({})
          return { dispose: () => { throw new Error('sync boom') } }
        },
      },
    }
    const asyncRejectAgent = {
      ctx: {
        inject: (_deps: readonly string[], cb: (s: unknown) => void) => {
          cb({})
          return { dispose: () => Promise.reject(new Error('async boom')) }
        },
      },
    }

    emitTypedHostEvent(stubCtx, 'agent/created', { agent: syncThrowAgent })
    emitTypedHostEvent(stubCtx, 'agent/created', { agent: asyncRejectAgent })
    emitTypedHostEvent(stubCtx, 'agent/disposed', { agent: syncThrowAgent })
    expect(() => { stop() }).not.toThrow()
    await wait()
    await stubCtx.fiber.dispose()
  })

  // 负例留证 2026-12-05：BUG-523 —— 去掉 tools/change 监听后，agentPresets.recompose 切换 preset 不重跑 filter 与 fiber ⇒ role section 冻结在旧预设，本用例红；
  // 监听 tools/change 按 preset 变更重建 fiber 后绿。BUG-523
  it('BUG-523：tools/change 变更 agent preset 时自动重算 filter 并重建 fiber（含过滤态↔挂载态切换）', async () => {
    const host = new Context()
    let currentPreset = 'ceo'
    const harness = createRealAgentHarness({ id: 'a-recompose' })
    provideTypedService(harness.agent.ctx, 'agentPresets', { composedPreset: () => currentPreset })

    const stop = injectEachAgent<RealAgentHarness['agent']>(
      host,
      ['systemPrompt'],
      (scope, a) => {
        const preset = (scope.get('agentPresets') as { composedPreset(c: Context): string }).composedPreset(a.ctx)
        scope.systemPrompt.section({ name: `role:${preset}`, order: 1, text: preset })
      },
      {
        filter: a => (a.ctx.get('agentPresets') as { composedPreset(c: Context): string }).composedPreset(a.ctx) !== 'worker',
      },
    )

    emitAgentCreated(host, harness.agent)
    await wait()
    expect([...harness.sections.keys()]).toEqual(['role:ceo'])

    // ceo -> worker: filter becomes false, old fiber torn down
    currentPreset = 'worker'
    emitTypedHostEvent(host, 'tools/change', undefined)
    await wait()
    expect([...harness.sections.keys()]).toEqual([])

    // worker -> vp-eng: filter becomes true, new fiber mounted
    currentPreset = 'vp-eng'
    emitTypedHostEvent(host, 'tools/change', undefined)
    await wait()
    expect([...harness.sections.keys()]).toEqual(['role:vp-eng'])

    stop()
    await wait()
    expect([...harness.sections.keys()]).toEqual([])
    await harness.disposeAgent()
    await host.fiber.dispose()
  })

  // 负例留证 2026-12-23：BUG-1095 —— readAgentPreset 瞬时抛错返回 undefined 被误判为 preset 变更并卸载活跃守卫（红）。
  it('BUG-1095：composedPreset 瞬时抛错时不卸载活跃 agent 的 fiber', async () => {
    const host = new Context()
    const emit = Reflect.get(host, 'emit') as (ev: string, payload?: unknown) => void
    const sections = new Map<string, string>()
    let shouldThrow = false
    const preset = 'worker'
    const agent = {
      ctx: Object.assign(host.extend(), {
        get: (name: string) => name === 'agentPresets'
          ? { composedPreset: () => { if (shouldThrow) throw new Error('transient'); return preset } }
          : undefined,
      }),
    }
    const stop = injectEachAgent(host, [], (scope) => {
      sections.set('guard', 'on')
      scope.effect(() => () => { sections.delete('guard') })
    })
    emit.call(host, 'agent/created', { agent })
    await wait()
    expect(sections.get('guard')).toBe('on')

    shouldThrow = true
    emit.call(host, 'tools/change')
    await wait()
    expect(sections.get('guard')).toBe('on')

    shouldThrow = false
    emit.call(host, 'agent/created', undefined)
    stop()
    await host.fiber.dispose()
  })

  it('BUG-1095：attach 回调内重入 agent/disposed 与 tools/change 不泄漏旧 fiber', async () => {
    const host = new Context()
    const emit = Reflect.get(host, 'emit') as (ev: string, payload?: unknown) => void
    let preset = 'ceo'
    const disposedLog: string[] = []
    let first = true
    const agent = {
      ctx: Object.assign(host.extend(), {
        get: (name: string) => name === 'agentPresets' ? { composedPreset: () => preset } : undefined,
      }),
    }
    const stop = injectEachAgent(host, [], (scope) => {
      const captured = preset
      scope.effect(() => () => { disposedLog.push(captured) })
      if (first) {
        first = false
        preset = 'cfo'
        emit.call(host, 'tools/change')
      }
    })
    emit.call(host, 'agent/created', { agent })
    await wait()
    expect(disposedLog).toEqual(['ceo'])
    stop()
    await host.fiber.dispose()
    expect(disposedLog).toEqual(['ceo', 'cfo'])
  })

  it('覆盖 sync inject 内重入 tools/change (pendingReconcile)、重入 agent/disposed 与 readAgentPreset 缺失 get', async () => {
    let preset = 'ceo'
    let disposedCount = 0
    let step = 0
    const stubHost = new Context()
    vi.spyOn(stubHost, 'get').mockImplementation((n: string) => (
      n === 'agents' ? { list: () => [] } : undefined
    ))
    const emitSync = (ev: string, payload?: unknown) => {
      const fn: unknown = Reflect.get(stubHost, 'emit')
      if (typeof fn === 'function') Reflect.apply(fn, stubHost, [ev, payload])
    }
    const agent = {
      ctx: {
        get: (n: string) => n === 'agentPresets' ? { composedPreset: () => preset } : undefined,
        inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
          step += 1
          cb({})
          if (step === 1) {
            preset = 'vp-eng'
            emitSync('tools/change')
          } else if (step === 3) {
            emitSync('agent/disposed', { agent })
          }
          return { dispose: () => { disposedCount += 1 } }
        },
      },
    }
    const stop = injectEachAgent(stubHost, [], () => {})
    emitSync('agent/created', { agent })
    expect(step).toBe(2)
    expect(disposedCount).toBe(1)
    // Trigger step 3 where agent/disposed fires synchronously inside inject
    preset = 'cfo'
    emitSync('tools/change')
    expect(step).toBe(3)
    expect(disposedCount).toBe(3)
    // Agent whose ctx has no get() helper -> readAgentPreset returns { ok: true, preset: undefined }
    const minimalAgent = {
      ctx: {
        inject: (_deps: readonly string[], cb: (scope: unknown) => void) => { cb({}); return undefined },
      },
    }
    emitSync('agent/created', { agent: minimalAgent })
    emitSync('agent/disposed', undefined)
    stop()
    // After dispose, tools/change is a no-op
    emitSync('tools/change')
    // Inject callback disposing plugin mid-attach skips subsequent work
    const host2 = new Context()
    const stop2 = injectEachAgent(host2, [], () => {})
    const cbAgent = {
      ctx: {
        inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
          stop2()
          cb({})
          return { dispose: () => {} }
        },
      },
    }
    const emit2: unknown = Reflect.get(host2, 'emit')
    if (typeof emit2 === 'function') Reflect.apply(emit2, host2, ['agent/created', { agent: cbAgent }])
    await stubHost.fiber.dispose()
    await host2.fiber.dispose()
  })
})

// 负例留证 2026-12-25：reconcile 进行中到达的 tools/change 因 reconciling 先短路不入 pendingReconcile → 纤维停在中间 preset。
//   BUG-1160 修复前红，修复后绿。
describe('R8-F9 BUG-1160 pendingReconcile during reconcile', () => {
  it('BUG-1160：reconcile 期间到达的 tools/change 在本轮结束后自动再跑一轮并停在最新 preset', () => {
    const host = new Context()
    const emit = Reflect.get(host, 'emit') as (ev: string, payload?: unknown) => void
    let preset = 'ceo'
    const calls: string[] = []
    let n = 0
    const agent = {
      ctx: {
        get: (name: string) => name === 'agentPresets' ? { composedPreset: () => preset } : undefined,
        inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
          n += 1
          calls.push(preset)
          cb({})
          if (n === 2) {
            // 第二轮 attach 发生在第一轮 reconcile 内：此时再改 preset 并同步触发 tools/change
            preset = 'vp-eng'
            emit.call(host, 'tools/change')
          }
          return { dispose: () => {} }
        },
      },
    }
    const stop = injectEachAgent(host, [], () => {})
    emit.call(host, 'agent/created', { agent })
    expect(calls).toEqual(['ceo'])
    preset = 'cfo'
    emit.call(host, 'tools/change')
    expect(calls).toEqual(['ceo', 'cfo', 'vp-eng'])
    stop()
    return host.fiber.dispose()
  })

  it('无 get/inject 的最小上下文仍可读取直挂 agents 并忽略 stop 后的晚到回调', async () => {
    const listeners = new Map<string, ((payload?: unknown) => void)[]>()
    let attached = 0
    const minimalCtx = {
      agents: {
        list: () => [{
          ctx: {
            inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
              attached += 1
              cb({})
              return { dispose: () => {} }
            },
          },
        }],
      },
      on: (name: string, fn: (payload?: unknown) => void) => {
        listeners.set(name, [...(listeners.get(name) ?? []), fn])
        return () => {}
      },
    }
    const stop = Reflect.apply(injectEachAgent, undefined, [minimalCtx, [], () => {}]) as () => void
    expect(attached).toBe(1)

    const lateCtx = new Context()
    let injectedLate = false
    const stopLate = Reflect.apply(injectEachAgent, undefined, [{
      on: (name: string, fn: (payload?: unknown) => void) => {
        listeners.set(name, [...(listeners.get(name) ?? []), fn])
        return () => {}
      },
      inject: (_deps: readonly string[], cb: (scope: Context) => void) => {
        injectedLate = true
        setTimeout(() => { cb(lateCtx) }, 0)
        return { dispose: () => {} }
      },
      effect: (fn: () => () => void) => fn(),
    }, [], () => {}]) as () => void
    expect(injectedLate).toBe(true)

    stop()
    stopLate()
    for (const fn of listeners.get('tools/change') ?? []) fn()
    await new Promise((resolve) => { setTimeout(resolve, 10) })
    await lateCtx.fiber.dispose()
  })
})
