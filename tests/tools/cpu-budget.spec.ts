import { readFileSync } from 'node:fs'
import { getPriority } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  BACKGROUND_PRIORITY,
  WORKER_CEILINGS,
  formatWorkerBudget,
  gatePoolWorkerBudget,
  lowerProcessPriority,
  oxlintWorkerBudget,
  resolveWorkerBudget,
  resolveWorkerBudgetDetail,
  runWithConcurrency,
  typecheckWorkerBudget,
  vitestChecksWorkerBudget,
  vitestWorkerBudget,
} from '../../tools/lib/core/cpu-budget.ts'

describe('cpu-budget worker ceilings, load back-pressure, and overrides', () => {
  it('caps idle local worker counts at half the cores and each runner ceiling', () => {
    const cases: readonly {
      readonly cores: number
      readonly spec: number
      readonly checks: number
      readonly tc: number
      readonly ox: number
      readonly gate: number
    }[] = [
      { cores: 1, spec: 1, checks: 1, tc: 1, ox: 1, gate: 1 },
      { cores: 2, spec: 1, checks: 1, tc: 1, ox: 1, gate: 1 },
      { cores: 4, spec: 2, checks: 2, tc: 2, ox: 2, gate: 2 },
      { cores: 6, spec: 3, checks: 2, tc: 2, ox: 3, gate: 3 },
      { cores: 10, spec: 4, checks: 2, tc: 2, ox: 4, gate: 3 },
      { cores: 64, spec: 4, checks: 2, tc: 2, ox: 4, gate: 3 },
    ]
    for (const c of cases) {
      const opts = { env: {}, parallelism: c.cores, load1: 1 }
      expect(vitestWorkerBudget(opts)).toBe(c.spec)
      expect(vitestChecksWorkerBudget(opts)).toBe(c.checks)
      expect(typecheckWorkerBudget(opts)).toBe(c.tc)
      expect(oxlintWorkerBudget(opts)).toBe(c.ox)
      expect(gatePoolWorkerBudget(opts)).toBe(c.gate)
    }
    expect(resolveWorkerBudget({ max: Number.NaN, parallelism: 0, env: {}, load1: Number.NaN })).toBe(1)
  })

  it('backs off local auto-budgets when 1-minute load reaches 1.5x cores', () => {
    const loaded15 = { env: {}, parallelism: 10, load1: 15 }
    expect(vitestWorkerBudget(loaded15)).toBe(2)
    expect(gatePoolWorkerBudget(loaded15)).toBe(2)
    expect(vitestChecksWorkerBudget(loaded15)).toBe(1)
    expect(typecheckWorkerBudget(loaded15)).toBe(1)
    expect(oxlintWorkerBudget(loaded15)).toBe(2)

    const loaded30 = { env: {}, parallelism: 10, load1: 30 }
    const detail = resolveWorkerBudgetDetail({ max: WORKER_CEILINGS.vitestSpec, ...loaded30 })
    expect(detail).toMatchObject({ workers: 2, throttledByLoad: true, source: 'local-loaded', load1: 30 })

    const below = resolveWorkerBudgetDetail({ max: WORKER_CEILINGS.vitestSpec, env: {}, parallelism: 10, load1: 14.9 })
    expect(below).toMatchObject({ workers: 4, throttledByLoad: false, source: 'local' })

    const tiny = resolveWorkerBudgetDetail({ max: WORKER_CEILINGS.vitestSpec, env: {}, parallelism: 2, load1: 20 })
    expect(tiny).toMatchObject({ workers: 1, throttledByLoad: false, source: 'local' })
  })

  it('uses deterministic cores-minus-one capped budgets under CI=true and ignores loadavg', () => {
    const ci3 = resolveWorkerBudgetDetail({ max: WORKER_CEILINGS.vitestSpec, env: { CI: 'true' }, parallelism: 3, load1: 99 })
    expect(ci3).toMatchObject({ workers: 2, throttledByLoad: false, source: 'ci', load1: undefined })

    const ci1 = resolveWorkerBudgetDetail({ max: WORKER_CEILINGS.vitestSpec, env: { CI: 'true' }, parallelism: 1, load1: 99 })
    expect(ci1.workers).toBe(1)

    const ci10 = resolveWorkerBudgetDetail({ max: WORKER_CEILINGS.gatePool, env: { CI: 'true' }, parallelism: 10, load1: 99 })
    expect(ci10.workers).toBe(WORKER_CEILINGS.gatePool)
  })

  it('prioritizes explicit values over env vars, respects fallback order, and ignores junk values', () => {
    const explicit = resolveWorkerBudgetDetail({
      max: WORKER_CEILINGS.vitestSpec,
      explicit: 6,
      env: { VITEST_MAX_WORKERS: '3', CI: 'true' },
      parallelism: 10,
      load1: 50,
    })
    expect(explicit).toMatchObject({ workers: 6, source: 'explicit', envVar: undefined })

    expect(vitestWorkerBudget({ env: { VITEST_MAX_WORKERS: '5', DSH_TEST_WORKERS: '3' }, parallelism: 10, load1: 50 })).toBe(5)
    expect(vitestWorkerBudget({ env: { DSH_TEST_WORKERS: '3' }, parallelism: 10, load1: 50 })).toBe(3)
    expect(vitestChecksWorkerBudget({ env: { DSH_CHECKS_WORKERS: '4', VITEST_MAX_WORKERS: '7' }, parallelism: 10 })).toBe(4)
    expect(vitestChecksWorkerBudget({ env: { VITEST_MAX_WORKERS: '3' }, parallelism: 10 })).toBe(3)
    expect(typecheckWorkerBudget({ env: { DSH_TYPECHECK_WORKERS: ' 5 ' }, parallelism: 10 })).toBe(5)
    expect(oxlintWorkerBudget({ env: { DSH_OXLINT_THREADS: '6' }, parallelism: 10 })).toBe(6)
    expect(gatePoolWorkerBudget({ env: { DSH_GATE_CONCURRENCY: '2' }, parallelism: 10 })).toBe(2)

    for (const raw of ['', '   ', '0', '-1', '1.5', 'lots', '2px']) {
      expect(vitestWorkerBudget({ env: { VITEST_MAX_WORKERS: raw }, explicit: raw, parallelism: 10, load1: 1 }), `ignored ${JSON.stringify(raw)}`).toBe(4)
    }
    expect(resolveWorkerBudget({ max: 4, explicit: 0, parallelism: 10, env: {}, load1: 1 })).toBe(4)
    expect(resolveWorkerBudget({ max: 4, explicit: 1.5, parallelism: 10, env: {}, load1: 1 })).toBe(4)
  })
})

describe('cpu-budget priority lowering, banner formatting, and bounded pool', () => {
  it('handles applied, already-lower, ci, disabled, and unsupported priority outcomes without raising priority', () => {
    const writes: Array<readonly [number, number]> = []
    const applied = lowerProcessPriority({
      env: {},
      deps: {
        getPriority: () => 0,
        setPriority: (pid, prio) => { writes.push([pid, prio]) },
      },
    })
    expect(applied).toEqual({ applied: true, priority: BACKGROUND_PRIORITY, reason: 'applied' })
    expect(writes).toEqual([[0, BACKGROUND_PRIORITY]])

    const alreadyLower = lowerProcessPriority({
      env: {},
      deps: {
        getPriority: () => 15,
        setPriority: () => { throw new Error('must not raise priority') },
      },
    })
    expect(alreadyLower).toEqual({ applied: false, priority: 15, reason: 'already-lower' })

    expect(lowerProcessPriority({ env: { CI: 'true' } })).toEqual({ applied: false, priority: undefined, reason: 'ci' })
    expect(lowerProcessPriority({ env: { DSH_NO_NICE: '1' } })).toEqual({ applied: false, priority: undefined, reason: 'disabled' })
    expect(lowerProcessPriority({ env: { DSH_NO_NICE: 'true' } })).toEqual({ applied: false, priority: undefined, reason: 'disabled' })

    const unsupported = lowerProcessPriority({
      env: {},
      deps: {
        getPriority: () => 0,
        setPriority: () => { throw new Error('EPERM') },
      },
    })
    expect(unsupported).toEqual({ applied: false, priority: undefined, reason: 'unsupported' })
  })

  it('formats concise single-line summaries for every decision source and priority reason', () => {
    const loaded = resolveWorkerBudgetDetail({ max: 4, env: {}, parallelism: 10, load1: 27.4 })
    expect(formatWorkerBudget(loaded, { applied: true, priority: 10, reason: 'applied' })).toBe(
      'maxWorkers=2 (availableParallelism=10, load1=27.4→throttled, nice=10)',
    )
    const idle = resolveWorkerBudgetDetail({ max: 4, env: {}, parallelism: 10, load1: 1 })
    expect(formatWorkerBudget(idle, { applied: false, priority: 12, reason: 'already-lower' })).toBe(
      'maxWorkers=4 (availableParallelism=10, nice=12)',
    )
    expect(formatWorkerBudget(idle)).toBe('maxWorkers=4 (availableParallelism=10)')
    const ci = resolveWorkerBudgetDetail({ max: 4, env: { CI: 'true' }, parallelism: 3 })
    expect(formatWorkerBudget(ci, { applied: false, priority: undefined, reason: 'ci' })).toBe(
      'maxWorkers=2 (availableParallelism=3, CI, nice=ci)',
    )
    const env = resolveWorkerBudgetDetail({ max: 4, env: { VITEST_MAX_WORKERS: '3' }, envVars: ['VITEST_MAX_WORKERS'], parallelism: 10 })
    expect(formatWorkerBudget(env, { applied: false, priority: undefined, reason: 'disabled' })).toBe(
      'maxWorkers=3 (env VITEST_MAX_WORKERS, nice=off)',
    )
    const explicit = resolveWorkerBudgetDetail({ max: 4, explicit: 5, parallelism: 10 })
    expect(formatWorkerBudget(explicit, { applied: false, priority: undefined, reason: 'unsupported' })).toBe(
      'maxWorkers=5 (explicit, nice=unsupported)',
    )
  })

  it('bounds async concurrency, preserves output order, handles empty lists, and clamps invalid limits', async () => {
    expect(await runWithConcurrency([], 3, async (item: number) => item * 2)).toEqual([])

    let active = 0
    let peak = 0
    const delays = [40, 5, 25, 1, 15]
    const output = await runWithConcurrency(delays, 2, async (ms, index) => {
      active += 1
      peak = Math.max(peak, active)
      await new Promise((resolve) => { setTimeout(resolve, ms) })
      active -= 1
      return `item-${String(index)}-${String(ms)}`
    })
    expect(peak).toBeLessThanOrEqual(2)
    expect(output).toEqual(['item-0-40', 'item-1-5', 'item-2-25', 'item-3-1', 'item-4-15'])

    let serialActive = 0
    let serialPeak = 0
    const clamped = await runWithConcurrency([1, 2, 3], 0, async (n) => {
      serialActive += 1
      serialPeak = Math.max(serialPeak, serialActive)
      await Promise.resolve()
      serialActive -= 1
      return n + 10
    })
    expect(serialPeak).toBe(1)
    expect(clamped).toEqual([11, 12, 13])
  })

  it('lowers the live Vitest fork worker priority outside CI and DSH_NO_NICE opt-out', () => {
    if (process.env.CI === 'true' || process.env.DSH_NO_NICE === '1' || process.env.DSH_NO_NICE === 'true') {
      expect(typeof getPriority(0)).toBe('number')
      return
    }
    expect(getPriority(0)).toBeGreaterThanOrEqual(BACKGROUND_PRIORITY)
  })

  it('wires cpu-budget priority and ceilings into Vitest configs, gates, audits, lanes, and dev runners', () => {
    const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8')
    const mainCfg = read('vitest.config.ts')
    expect(mainCfg).toContain('lowerProcessPriority()')
    expect(mainCfg).toContain('vitestWorkerBudget()')

    const checksCfg = read('vitest.checks.config.ts')
    expect(checksCfg).toContain('lowerProcessPriority()')
    expect(checksCfg).toContain('vitestChecksWorkerBudget()')

    const loweredRunners = [
      'checks/run-gates.ts',
      'checks/pre-push-surfaces.ts',
      'checks/audit/coverage-ratchet.ts',
      'checks/audit/oxlint-check.ts',
      'checks/audit/flake-audit.ts',
      'checks/lanes/fast-lane.ts',
      'checks/lanes/keyless-lane.ts',
      'checks/lanes/generative.e2e.ts',
      'tools/dev/typecheck.ts',
      'tools/dev/setup.ts',
    ]
    for (const rel of loweredRunners) {
      expect(read(rel), `${rel} must call lowerProcessPriority()`).toContain('lowerProcessPriority()')
    }

    const secGate = read('checks/gates/security-scan.ts')
    expect(secGate).toContain('gatePoolWorkerBudget()')
    expect(secGate).not.toContain('SELF_TEST_CONCURRENCY = 6')
  })
})
