import { describe, expect, it, vi } from 'vitest'
import {
  attachAgentToolGuard,
  attachHostToolGuard,
} from '../../../packages/company-pack/src/host/shared/tool-guard-attach.ts'
import {
  Context,
  createRealAgentHarness,
  emitAgentCreated,
} from '../../support/cordis-agent-harness.ts'

describe('attachHostToolGuard', () => {
  it('installs tools.guard and disposes it via ctx.effect', async () => {
    const disposed = vi.fn()
    const installed: Array<(exec: unknown) => string | undefined> = []
    const root = new Context()
    root.provide('tools', {
      guard(fn: (exec: unknown) => string | undefined) {
        installed.push(fn)
        return disposed
      },
    })
    const fiber = root.plugin({
      name: 'host-guard-test',
      apply(scope: Context) {
        attachHostToolGuard(scope, (exec) => {
          const name: unknown = typeof exec === 'object' && exec !== null ? Reflect.get(exec, 'name') : undefined
          return name === 'blocked' ? 'denied by guard' : undefined
        })
      },
    })
    await fiber
    expect(installed).toHaveLength(1)
    expect(installed[0]?.({ name: 'blocked' })).toBe('denied by guard')
    expect(installed[0]?.({ name: 'ok' })).toBeUndefined()
    await fiber.dispose()
    expect(disposed).toHaveBeenCalledTimes(1)
    await root.fiber.dispose()
  })

  it('falls back to tools/pre-execute deny/allow and disposes listener via ctx.effect', async () => {
    type PreExecListener = (
      exec: unknown,
      next: () => Promise<{ kind: 'allow' }>,
    ) => Promise<{ kind: 'allow' } | { kind: 'deny'; reason: string }>
    let listener: PreExecListener | undefined
    const disposed = vi.fn()
    const cleanups: Array<() => void> = []
    const mockCtx = {
      get: () => undefined,
      on(event: string, fn: PreExecListener) {
        expect(event).toBe('tools/pre-execute')
        listener = fn
        return disposed
      },
      effect(cb: () => () => void) {
        cleanups.push(cb())
      },
    }
    attachHostToolGuard(mockCtx, (exec) => {
      const name: unknown = typeof exec === 'object' && exec !== null ? Reflect.get(exec, 'name') : undefined
      return name === 'blocked' ? 'blocked reason' : undefined
    })
    expect(listener).toBeDefined()
    const next = vi.fn(async () => ({ kind: 'allow' as const }))
    expect(await listener?.({ name: 'blocked' }, next)).toEqual({ kind: 'deny', reason: 'blocked reason' })
    expect(next).not.toHaveBeenCalled()
    expect(await listener?.({ name: 'allowed' }, next)).toEqual({ kind: 'allow' })
    expect(next).toHaveBeenCalledTimes(1)
    for (const cleanup of cleanups) cleanup()
    expect(disposed).toHaveBeenCalledTimes(1)
  })

  it('does not throw on minimal mock context without on/effect/get', () => {
    expect(() => { attachHostToolGuard({}, () => 'never') }).not.toThrow()
    expect(() => { attachHostToolGuard({ get: () => ({}) }, () => 'never') }).not.toThrow()
  })
})

describe('attachAgentToolGuard', () => {
  it('resolves composed preset, installs guard via scope.effect, and disposes on teardown', async () => {
    const host = new Context()
    const harness = createRealAgentHarness({ preset: 'worker' })
    const seenPresets: Array<string | undefined> = []
    const disposeAgents = attachAgentToolGuard(host, (_scope, _agent, preset) => {
      seenPresets.push(preset)
      return (exec) => {
        const name: unknown = typeof exec === 'object' && exec !== null ? Reflect.get(exec, 'name') : undefined
        return name === 'team_task_create' ? 'no team' : undefined
      }
    })
    emitAgentCreated(host, harness.agent)
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(seenPresets).toEqual(['worker'])
    const guards = [...harness.guards]
    expect(guards).toHaveLength(1)
    expect(guards[0]?.({ name: 'team_task_create' })).toBe('no team')
    expect(guards[0]?.({ name: 'read' })).toBeUndefined()
    disposeAgents()
    await harness.disposeAgent(host)
    await host.fiber.dispose()

    const disposed = vi.fn()
    const spyHost = new Context()
    const agentCtx = new Context()
    agentCtx.provide('agentPresets', { composedPreset: () => 'cfo' })
    agentCtx.provide('tools', { guard: () => disposed })
    const spyAgent = { ctx: agentCtx }
    spyHost.provide('agents', { list: () => [spyAgent] })
    const stop = attachAgentToolGuard(spyHost, (_scope, _agent, preset) => (
      preset === 'cfo' ? () => 'denied' : undefined
    ))
    await new Promise((resolve) => { setImmediate(resolve) })
    stop()
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(disposed).toHaveBeenCalledTimes(1)
    await agentCtx.fiber.dispose()
    await spyHost.fiber.dispose()
  })

  it('no-ops cleanly when onAgent returns undefined or tools.guard is missing', async () => {
    const host = new Context()
    const skippedHarness = createRealAgentHarness({ preset: 'ceo' })
    const onAgent = vi.fn(() => undefined)
    const dispose1 = attachAgentToolGuard(host, onAgent)
    emitAgentCreated(host, skippedHarness.agent)
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(onAgent).toHaveBeenCalledTimes(1)
    expect(skippedHarness.guards).toHaveLength(0)
    dispose1()
    await skippedHarness.disposeAgent(host)

    const noGuardHost = new Context()
    const noGuardAgentCtx = new Context()
    noGuardAgentCtx.provide('tools', {})
    const noGuardAgent = { ctx: noGuardAgentCtx }
    noGuardHost.provide('agents', { list: () => [noGuardAgent] })
    const onNoGuard = vi.fn(() => () => 'deny')
    const dispose2 = attachAgentToolGuard(noGuardHost, onNoGuard)
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(onNoGuard).toHaveBeenCalledTimes(1)
    dispose2()
    await noGuardAgentCtx.fiber.dispose()
    await noGuardHost.fiber.dispose()
    await host.fiber.dispose()
  })
})
