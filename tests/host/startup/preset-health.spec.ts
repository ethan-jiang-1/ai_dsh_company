import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  brokenPresetLines,
  createPresetHealth,
  PRESET_HEALTH_GRACE_MS,
  presetHealthAbsentMessage,
  presetHealthMessage,
} from '../../../packages/company-pack/src/host/startup/preset-health.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

/** 真实 Cordis `Context` 夹具：provide agentPresets 并挂 logger spy。 */
function realCtx(registry: unknown): {
  ctx: Context
  warnings: string[]
} {
  const warnings: string[] = []
  const ctx = new Context()
  ctx.provide('agentPresets', registry as never)
  ;(ctx.logger as unknown as { warn: (...args: unknown[]) => void }).warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(' '))
  }
  disposers.push(() => ctx.fiber.dispose())
  return { ctx, warnings }
}

describe('preset health', () => {
  it('只把 broken 非空的行转成「id: 原因」', () => {
    expect(brokenPresetLines([
      { id: 'ceo' },
      { id: 'vp-eng', broken: 'missing required config' },
      { id: 'coo', broken: '' },
    ])).toEqual(['vp-eng: missing required config'])
  })

  it('registry 就绪时 report 返回 broken 清单', async () => {
    const { ctx } = realCtx({ list: async () => [{ id: 'ceo' }, { id: 'vp-eng', broken: 'row config invalid' }] })
    const health = createPresetHealth(ctx)
    health.start()
    await new Promise((resolve) => { setImmediate(resolve) })
    const report = await health.report()
    expect(report.ready).toBe(true)
    expect(report.broken).toEqual(['vp-eng: row config invalid'])
  })

  it('registry 缺席或 list 抛错时 ready=false（命令不许谎报“全好”）', async () => {
    expect(() => { createPresetHealth({} as never).start() }).not.toThrow()
    const emptyCtx = new Context()
    disposers.push(() => emptyCtx.fiber.dispose())
    const health = createPresetHealth(emptyCtx)
    health.start()
    health.start()
    expect(await health.report()).toEqual({ ready: false, broken: [] })

    const failing = realCtx({ list: async () => { throw new Error('boom') } })
    const failingHealth = createPresetHealth(failing.ctx)
    failingHealth.start()
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(await failingHealth.report()).toEqual({ ready: false, broken: [] })
  })

  it('启动自检把 broken 写进 logger 与 stderr 文案', async () => {
    const { ctx, warnings } = realCtx({ list: async () => [{ id: 'cfo', broken: 'unknown plugin name' }] })
    createPresetHealth(ctx).start()
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(warnings).toEqual([presetHealthMessage(['cfo: unknown plugin name'])])
    expect(warnings[0]).toContain('1 preset(s) failed to mount')
  })

  it('agentPresets 缺席超过宽限期时点名（logger 与 stderr 都写）', async () => {
    vi.useFakeTimers()
    const stderr: string[] = []
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(String(chunk))
      return true
    })
    try {
      const { ctx, warnings } = realCtx(undefined)
      createPresetHealth(ctx).start()
      await vi.advanceTimersByTimeAsync(PRESET_HEALTH_GRACE_MS - 1)
      expect(warnings).toEqual([])
      expect(stderr.join('')).not.toContain('agentPresets')
      await vi.advanceTimersByTimeAsync(1)
      expect(warnings).toEqual([presetHealthAbsentMessage()])
      expect(stderr.join('')).toContain(presetHealthAbsentMessage())
    } finally {
      spy.mockRestore()
      vi.useRealTimers()
    }
  })

  it('logger 没有 warn 时缺席仍写 stderr', async () => {
    vi.useFakeTimers()
    const stderr: string[] = []
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(String(chunk))
      return true
    })
    try {
      const ctx = new Context()
      disposers.push(() => ctx.fiber.dispose())
      ;(ctx.logger as unknown as { warn?: unknown }).warn = undefined
      createPresetHealth(ctx).start()
      await vi.advanceTimersByTimeAsync(PRESET_HEALTH_GRACE_MS)
      expect(stderr.join('')).toContain(presetHealthAbsentMessage())
    } finally {
      spy.mockRestore()
      vi.useRealTimers()
    }
  })

  it('宽限期内 registry 到场则不报缺席，且 dispose 后定时器不再触发', async () => {
    vi.useFakeTimers()
    try {
      const withRegistry = realCtx({ list: async () => [] })
      createPresetHealth(withRegistry.ctx).start()
      await vi.advanceTimersByTimeAsync(PRESET_HEALTH_GRACE_MS + 1)
      expect(withRegistry.warnings.filter(w => w.includes('absent'))).toEqual([])

      const { ctx, warnings } = realCtx(undefined)
      createPresetHealth(ctx).start()
      await ctx.fiber.dispose()
      await vi.advanceTimersByTimeAsync(PRESET_HEALTH_GRACE_MS + 1)
      expect(warnings.filter(w => w.includes('absent'))).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })
})
