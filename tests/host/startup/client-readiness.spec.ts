/**
 * Client 模块图健康预检（2026-12-16）：声明依赖缺失点名、图行缺失、服务缺席三种状态，
 * 以及 host 启动告警与 dispose 清理。证明的是「host 能把 client 半场 PENDING 的那条 inject 边
 * 变成可见状态」；不证明浏览器 Cordis 服务级 fiber 已激活（归 DSH client 自己的诊断）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  CLIENT_READINESS_GRACE_MS,
  clientReadinessWarning,
  createClientReadiness,
  readClientReadiness,
} from '../../../packages/company-pack/src/host/startup/client-readiness.ts'

type Graph = NonNullable<Parameters<typeof readClientReadiness>[0]>
type Report = ReturnType<typeof readClientReadiness>

const SELF = 'dsh-company-pack'
const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  vi.restoreAllMocks()
  while (disposers.length > 0) await disposers.pop()!()
})

function graphOf(rows: ReadonlyArray<{ readonly id: string; readonly inject?: readonly string[] }>): Graph {
  return {
    rev: 'test',
    entries: rows.map(row => ({
      id: row.id,
      url: `/${row.id}.js`,
      rev: 'r',
      ...(row.inject === undefined ? {} : { inject: [...row.inject] }),
    })),
    batches: [],
  }
}

function report(input: { state: Report['state']; expected?: readonly string[]; present?: readonly string[]; missing?: readonly string[] }): Report {
  return {
    state: input.state,
    packageName: SELF,
    expected: input.expected ?? [],
    present: input.present ?? [],
    missing: input.missing ?? [],
  }
}

function provideClientModules(
  ctx: Context,
  initial: Graph,
): { readonly set: (graph: Graph) => void; readonly listeners: () => number } {
  let current = initial
  const listeners = new Set<() => void>()
  const serviceName: string = 'clientModules'
  ctx.provide(serviceName, {
    graph: () => current,
    onGraphChanged: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  })
  return {
    set: (graph) => {
      current = graph
      for (const listener of listeners) listener()
    },
    listeners: () => listeners.size,
  }
}

describe('client module readiness', () => {
  it('图不可用 / 本包行缺失 / 依赖缺失 / 就绪 四态纯判据', () => {
    expect(readClientReadiness(undefined, SELF).state).toBe('unavailable')
    expect(readClientReadiness(graphOf([{ id: '@fixture/other' }]), SELF).state).toBe('company-row-missing')
    const missing = readClientReadiness(graphOf([
      { id: SELF, inject: ['@fixture/present', '@fixture/missing'] },
      { id: '@fixture/present' },
    ]), SELF)
    expect(missing).toMatchObject({
      state: 'missing-dependencies',
      expected: ['@fixture/present', '@fixture/missing'],
      present: ['@fixture/present'],
      missing: ['@fixture/missing'],
    })
    expect(readClientReadiness(graphOf([
      { id: SELF, inject: ['@fixture/present'] },
      { id: '@fixture/present' },
    ]), SELF)).toMatchObject({ state: 'ready', expected: ['@fixture/present'], present: ['@fixture/present'], missing: [] })
  })

  it('告警文案点名缺失包与本包行，ready/unavailable 不制造噪声', () => {
    const missing = report({
      state: 'missing-dependencies',
      expected: ['@fixture/a', '@fixture/b'],
      present: ['@fixture/a'],
      missing: ['@fixture/b'],
    })
    expect(clientReadinessWarning(missing)).toContain('@fixture/b')
    expect(clientReadinessWarning(missing)).toContain('may stay PENDING')
    expect(clientReadinessWarning(report({ state: 'company-row-missing' }))).toContain(SELF)
    expect(clientReadinessWarning(report({ state: 'ready' }))).toBeUndefined()
    expect(clientReadinessWarning(report({ state: 'unavailable' }))).toBeUndefined()
  })

  it('report 现读服务与图：服务缺席不抛错，图更新立即反映', () => {
    const emptyCtx = new Context()
    disposers.push(() => emptyCtx.fiber.dispose())
    const empty = createClientReadiness(emptyCtx, SELF)
    expect(empty.report().state).toBe('unavailable')

    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    const service = provideClientModules(ctx, graphOf([
      { id: SELF, inject: ['@fixture/client'] },
    ]))
    const ready = createClientReadiness(ctx, SELF)
    expect(ready.report()).toMatchObject({ state: 'missing-dependencies', missing: ['@fixture/client'] })
    service.set(graphOf([
      { id: SELF, inject: ['@fixture/client'] },
      { id: '@fixture/client' },
    ]))
    expect(ready.report().state).toBe('ready')
  })

  it('start 把缺失的 client 依赖写进 stderr', async () => {
    vi.useFakeTimers()
    const stderr: string[] = []
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(String(chunk))
      return true
    })
    try {
      const ctx = new Context()
      disposers.push(() => ctx.fiber.dispose())
      const service = provideClientModules(ctx, graphOf([
        { id: SELF, inject: ['@fixture/client'] },
      ]))
      createClientReadiness(ctx, SELF).start()
      await vi.advanceTimersByTimeAsync(1)
      expect(stderr.join('')).toContain('@fixture/client')
      expect(stderr.join('')).toContain('may stay PENDING')
      expect(service.listeners()).toBe(1)
      await ctx.fiber.dispose()
      expect(service.listeners()).toBe(0)
    } finally {
      spy.mockRestore()
      vi.useRealTimers()
    }
  })

  it('start 订阅图变化：新出现的缺失依赖会被再次点名', async () => {
    const stderr: string[] = []
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(String(chunk))
      return true
    })
    try {
      const ctx = new Context()
      disposers.push(() => ctx.fiber.dispose())
      const service = provideClientModules(ctx, graphOf([
        { id: SELF, inject: ['@fixture/client'] },
        { id: '@fixture/client' },
      ]))
      createClientReadiness(ctx, SELF).start()
      await new Promise((resolve) => { setTimeout(resolve, 10) })
      expect(service.listeners()).toBe(1)
      service.set(graphOf([{ id: SELF, inject: ['@fixture/client'] }]))
      expect(stderr.join('')).toContain('@fixture/client')
      expect(stderr.join('')).toContain('may stay PENDING')
    } finally {
      spy.mockRestore()
    }
  })

  it('图读取抛错时 report 报 unavailable，start 不反咬启动', async () => {
    const warnings: string[] = []
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    ctx.logger.exporter({
      levels: { default: 2 },
      export(message) {
        if (message.type === 'warn') warnings.push(message.args.map(String).join(' '))
      },
    })
    const serviceName: string = 'clientModules'
    ctx.provide(serviceName, {
      graph: () => { throw new Error('graph unavailable') },
      onGraphChanged: () => () => {},
    })
    const readiness = createClientReadiness(ctx, SELF)
    expect(readiness.report().state).toBe('unavailable')
    expect(() => { readiness.start() }).not.toThrow()
    await new Promise((resolve) => { setTimeout(resolve, 10) })
    expect(readiness.report().state).toBe('unavailable')
    expect(warnings.some(msg => msg.includes('clientModules.graph() failed') && msg.includes('graph unavailable'))).toBe(true)
    expect(warnings.some(msg => msg.includes('client-readiness audit failed') && msg.includes('graph unavailable'))).toBe(true)
  })

  it('宽限期内本包行未出现不告警，超过宽限期才点名', async () => {
    vi.useFakeTimers()
    const stderr: string[] = []
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(String(chunk))
      return true
    })
    try {
      const ctx = new Context()
      disposers.push(() => ctx.fiber.dispose())
      provideClientModules(ctx, graphOf([{ id: '@fixture/other' }]))
      createClientReadiness(ctx, SELF).start()
      await vi.advanceTimersByTimeAsync(CLIENT_READINESS_GRACE_MS - 1)
      expect(stderr.join('')).not.toContain('has no row')
      await vi.advanceTimersByTimeAsync(1)
      expect(stderr.join('')).toContain('has no row')
    } finally {
      spy.mockRestore()
      vi.useRealTimers()
    }
  })

  it('宽限期内 dispose 会一并清掉图监听与计时器，不再迟到告警', async () => {
    vi.useFakeTimers()
    const stderr: string[] = []
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(String(chunk))
      return true
    })
    try {
      const ctx = new Context()
      disposers.push(() => ctx.fiber.dispose())
      const service = provideClientModules(ctx, graphOf([{ id: '@fixture/other' }]))
      createClientReadiness(ctx, SELF).start()
      await vi.advanceTimersByTimeAsync(1)
      expect(service.listeners()).toBe(1)
      await ctx.fiber.dispose()
      expect(service.listeners()).toBe(0)
      await vi.advanceTimersByTimeAsync(CLIENT_READINESS_GRACE_MS + 1)
      expect(stderr.join('')).not.toContain('has no row')
    } finally {
      spy.mockRestore()
      vi.useRealTimers()
    }
  })
})
