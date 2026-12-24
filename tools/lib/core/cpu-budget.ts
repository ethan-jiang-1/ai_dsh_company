import { availableParallelism, constants as osConstants, getPriority, loadavg, setPriority } from 'node:os'

/** POSIX/Node scheduling priority for background verification work (macOS/Linux `nice 10`). */
export const BACKGROUND_PRIORITY = osConstants.priority.PRIORITY_BELOW_NORMAL

/** 1-minute load-to-core ratio above which local auto-budgets gently back off for sibling repos. */
export const LOAD_THROTTLE_RATIO = 1.5

/** Hard default worker ceilings per runner class (shared SSOT across configs, gates, and audits). */
export const WORKER_CEILINGS = {
  vitestSpec: 4,
  vitestChecks: 2,
  typecheck: 2,
  oxlint: 4,
  gatePool: 3,
} as const

export interface WorkerBudgetOptions {
  readonly max: number
  readonly env?: NodeJS.ProcessEnv | undefined
  readonly envVars?: readonly string[] | undefined
  readonly explicit?: number | string | undefined
  readonly parallelism?: number | undefined
  readonly load1?: number | undefined
}

export interface BudgetPresetOptions {
  readonly env?: NodeJS.ProcessEnv | undefined
  readonly explicit?: number | string | undefined
  readonly parallelism?: number | undefined
  readonly load1?: number | undefined
}

export interface WorkerBudgetDecision {
  readonly workers: number
  readonly cap: number
  readonly parallelism: number
  readonly load1: number | undefined
  readonly throttledByLoad: boolean
  readonly source: 'explicit' | 'env' | 'ci' | 'local' | 'local-loaded'
  readonly envVar: string | undefined
}

export interface PriorityDeps {
  readonly getPriority?: ((pid?: number) => number) | undefined
  readonly setPriority?: ((pid: number, priority: number) => void) | undefined
}

export interface PriorityResult {
  readonly applied: boolean
  readonly priority: number | undefined
  readonly reason: 'applied' | 'already-lower' | 'ci' | 'disabled' | 'unsupported'
}

const POSITIVE_INT_RE = /^[1-9]\d*$/

function parsePositiveInt(raw: number | string | undefined): number | undefined {
  if (raw === undefined) return undefined
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw >= 1 ? raw : undefined
  }
  const trimmed = raw.trim()
  if (!POSITIVE_INT_RE.test(trimmed)) return undefined
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : undefined
}

/**
 * Resolve a bounded worker count with explicit override, env override, CI mode,
 * and local multi-repo load back-pressure (`load1 >= cores * 1.5`).
 */
export function resolveWorkerBudgetDetail(options: WorkerBudgetOptions): WorkerBudgetDecision {
  const env = options.env ?? process.env
  const cap = Number.isFinite(options.max) && options.max >= 1 ? Math.floor(options.max) : 1
  const rawParallelism = options.parallelism ?? availableParallelism()
  const parallelism = Number.isFinite(rawParallelism) && rawParallelism >= 1 ? Math.floor(rawParallelism) : 1

  const explicitVal = parsePositiveInt(options.explicit)
  if (explicitVal !== undefined) {
    return { workers: explicitVal, cap, parallelism, load1: undefined, throttledByLoad: false, source: 'explicit', envVar: undefined }
  }

  for (const name of options.envVars ?? []) {
    const envVal = parsePositiveInt(env[name])
    if (envVal !== undefined) {
      return { workers: envVal, cap, parallelism, load1: undefined, throttledByLoad: false, source: 'env', envVar: name }
    }
  }

  if (env.CI === 'true') {
    const workers = Math.max(1, Math.min(cap, parallelism - 1))
    return { workers, cap, parallelism, load1: undefined, throttledByLoad: false, source: 'ci', envVar: undefined }
  }

  const base = Math.max(1, Math.min(cap, Math.floor(parallelism / 2)))
  const rawLoad = options.load1 ?? (loadavg()[0] ?? 0)
  const load1 = Number.isFinite(rawLoad) && rawLoad > 0 ? rawLoad : 0
  const throttledByLoad = base > 1 && load1 >= parallelism * LOAD_THROTTLE_RATIO
  const workers = throttledByLoad ? Math.max(1, Math.ceil(base / 2)) : base
  return {
    workers,
    cap,
    parallelism,
    load1,
    throttledByLoad,
    source: throttledByLoad ? 'local-loaded' : 'local',
    envVar: undefined,
  }
}

export function resolveWorkerBudget(options: WorkerBudgetOptions): number {
  return resolveWorkerBudgetDetail(options).workers
}

const preset = (max: number, envVars: readonly string[], options: BudgetPresetOptions): number =>
  resolveWorkerBudget({ max, envVars, ...options })

export function vitestWorkerBudget(options: BudgetPresetOptions = {}): number {
  return preset(WORKER_CEILINGS.vitestSpec, ['VITEST_MAX_WORKERS', 'DSH_TEST_WORKERS'], options)
}

export function vitestChecksWorkerBudget(options: BudgetPresetOptions = {}): number {
  return preset(WORKER_CEILINGS.vitestChecks, ['DSH_CHECKS_WORKERS', 'VITEST_MAX_WORKERS', 'DSH_TEST_WORKERS'], options)
}

export function typecheckWorkerBudget(options: BudgetPresetOptions = {}): number {
  return preset(WORKER_CEILINGS.typecheck, ['DSH_TYPECHECK_WORKERS'], options)
}

export function oxlintWorkerBudget(options: BudgetPresetOptions = {}): number {
  return preset(WORKER_CEILINGS.oxlint, ['DSH_OXLINT_THREADS'], options)
}

export function gatePoolWorkerBudget(options: BudgetPresetOptions = {}): number {
  return preset(WORKER_CEILINGS.gatePool, ['DSH_GATE_CONCURRENCY'], options)
}

/**
 * Lower the current process scheduling priority so spawned forks/children yield to
 * foreground apps (DSH web GUI, editor, browser). Never raises priority and skips CI/opt-out.
 */
export function lowerProcessPriority(options: {
  readonly env?: NodeJS.ProcessEnv | undefined
  readonly target?: number | undefined
  readonly deps?: PriorityDeps | undefined
} = {}): PriorityResult {
  const env = options.env ?? process.env
  if (env.CI === 'true') {
    return { applied: false, priority: undefined, reason: 'ci' }
  }
  if (env.DSH_NO_NICE === '1' || env.DSH_NO_NICE === 'true') {
    return { applied: false, priority: undefined, reason: 'disabled' }
  }
  const target = options.target ?? BACKGROUND_PRIORITY
  const readPriority = options.deps?.getPriority ?? getPriority
  const writePriority = options.deps?.setPriority ?? setPriority
  try {
    const current = readPriority(0)
    if (current >= target) {
      return { applied: false, priority: current, reason: 'already-lower' }
    }
    writePriority(0, target)
    return { applied: true, priority: target, reason: 'applied' }
  } catch {
    return { applied: false, priority: undefined, reason: 'unsupported' }
  }
}

/** Format a compact single-line worker-budget and priority summary for CLI runner banners. */
export function formatWorkerBudget(decision: WorkerBudgetDecision, priority?: PriorityResult): string {
  const parts: string[] = []
  if (decision.source === 'explicit') {
    parts.push('explicit')
  } else if (decision.source === 'env') {
    parts.push(`env ${decision.envVar ?? ''}`)
  } else {
    parts.push(`availableParallelism=${String(decision.parallelism)}`)
    if (decision.source === 'ci') parts.push('CI')
    if (decision.source === 'local-loaded') parts.push(`load1=${(decision.load1 ?? 0).toFixed(1)}→throttled`)
  }
  if (priority !== undefined) {
    if (priority.reason === 'applied' || priority.reason === 'already-lower') {
      parts.push(`nice=${String(priority.priority)}`)
    } else if (priority.reason === 'disabled') {
      parts.push('nice=off')
    } else {
      parts.push(`nice=${priority.reason}`)
    }
  }
  return `maxWorkers=${String(decision.workers)} (${parts.join(', ')})`
}

/**
 * Run async tasks with a bounded concurrency limit while preserving input index ordering.
 */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return []
  const limit = Math.max(1, Math.min(Number.isFinite(concurrency) && concurrency >= 1 ? Math.floor(concurrency) : 1, items.length))
  const results: R[] = []
  let next = 0
  const workers = Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const index = next++
      const item = items[index]
      if (item !== undefined) results[index] = await worker(item, index)
    }
  })
  await Promise.all(workers)
  return results
}
