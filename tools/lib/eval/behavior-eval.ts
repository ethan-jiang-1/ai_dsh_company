import { createHash } from 'node:crypto'
import { unknownText } from '../core/window-contract.ts'
import { workspaceTree } from '../core/workspace-oracle.ts'

const RATIO_SCALE = 1_000_000_000_000n
const DEFAULT_Z_95 = 1.959963984540054
const TRIPLET_KEYS = ['model_snapshot_id', 'pack_git_sha', 'eval_dataset_sha'] as const

function combBigInt(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n
  const r = Math.min(k, n - k)
  let result = 1n
  for (let i = 1; i <= r; i += 1) {
    result = (result * BigInt(n - r + i)) / BigInt(i)
  }
  return result
}

function ratioBigInt(num: bigint, den: bigint): number {
  if (den <= 0n) throw new RangeError('Denominator must be positive')
  const scaled = (num * RATIO_SCALE) / den
  return Math.max(0, Math.min(1, Number(scaled) / Number(RATIO_SCALE)))
}

function assertIntRange(value: unknown, min: number, max: number, name: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new RangeError(`${name} must be an integer, got ${unknownText(value)}`)
  }
  if (value < min || value > max) {
    throw new RangeError(`${name} must be within [${String(min)}, ${String(max)}], got ${String(value)}`)
  }
  return value
}

/**
 * Compute unbiased combinatorial pass@k = 1 - C(n - c, k) / C(n, k).
 * Fails closed on invalid n, c, or k bounds (e.g. n < k or c > n).
 */
export function unbiasedPassAtK(n: number, c: number, k: number): number {
  assertIntRange(n, 1, Number.MAX_SAFE_INTEGER, 'n')
  assertIntRange(c, 0, n, 'c')
  assertIntRange(k, 1, n, 'k')
  if (n - c < k) return 1
  return 1 - ratioBigInt(combBigInt(n - c, k), combBigInt(n, k))
}

/**
 * Compute unbiased combinatorial pass^k = C(c, k) / C(n, k) (probability all k independent samples pass).
 * Fails closed on invalid n, c, or k bounds (e.g. n < k or c > n).
 */
export function unbiasedPassPowerK(n: number, c: number, k: number): number {
  assertIntRange(n, 1, Number.MAX_SAFE_INTEGER, 'n')
  assertIntRange(c, 0, n, 'c')
  assertIntRange(k, 1, n, 'k')
  if (c < k) return 0
  return ratioBigInt(combBigInt(c, k), combBigInt(n, k))
}

export interface WilsonInterval {
  mean: number
  lower: number
  upper: number
  halfWidth: number
}

/**
 * Compute Wilson score confidence interval for a binomial proportion.
 */
export function wilsonInterval(successes: number, total: number, z = DEFAULT_Z_95): WilsonInterval {
  assertIntRange(total, 1, Number.MAX_SAFE_INTEGER, 'total')
  assertIntRange(successes, 0, total, 'successes')
  if (!Number.isFinite(z) || z <= 0) {
    throw new RangeError(`z must be a positive finite number, got ${String(z)}`)
  }
  const p = successes / total
  const z2 = z * z
  const denom = 1 + z2 / total
  const center = (p + z2 / (2 * total)) / denom
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom
  const lower = Math.max(0, center - margin)
  const upper = Math.min(1, center + margin)
  return { mean: p, lower, upper, halfWidth: (upper - lower) / 2 }
}

export type SnapshotPathMatcher = string | RegExp | ((path: string) => unknown)

/**
 * Normalize an arbitrary snapshot representation into a canonical path -> Buffer map.
 * Supports Buffer Maps (from workspaceTree), plain path records, or DSH WorkspaceSnapshotEntry[].
 */
export function normalizeSnapshotMap(
  input: unknown,
  options: { ignore?: readonly SnapshotPathMatcher[] | undefined } = {},
): Map<string, Buffer> {
  const entries = new Map<string, Buffer>()
  if (input instanceof Map) {
    for (const [path, value] of input.entries()) {
      const pathStr = unknownText(path)
      entries.set(pathStr, toSnapshotBytes(value, pathStr))
    }
  } else if (Array.isArray(input)) {
    const list: unknown[] = input
    for (const entry of list) {
      if (entry === null || typeof entry !== 'object' || typeof (entry as { path?: unknown }).path !== 'string') {
        throw new TypeError('Workspace snapshot entry must have a string path')
      }
      const typed = entry as { path: string } & Record<string, unknown>
      entries.set(typed.path, snapshotEntryBytes(typed))
    }
  } else if (input !== null && typeof input === 'object') {
    for (const [path, value] of Object.entries(input as Record<string, unknown>)) {
      entries.set(path, toSnapshotBytes(value, path))
    }
  } else {
    throw new TypeError('Workspace snapshot input must be a Map, Array, or plain Object')
  }

  const ignore = options.ignore ?? []
  const sorted = [...entries.keys()]
    .filter(path => !matchesAnyMatcher(path, ignore))
    .sort((a, b) => a.localeCompare(b))
  const out = new Map<string, Buffer>()
  for (const path of sorted) {
    const val = entries.get(path)
    if (val !== undefined) out.set(path, val)
  }
  return out
}

function toSnapshotBytes(value: unknown, path: string): Buffer {
  if (Buffer.isBuffer(value)) return value
  if (value instanceof Uint8Array) return Buffer.from(value)
  if (typeof value === 'string') return Buffer.from(value, 'utf8')
  if (value !== null && typeof value === 'object' && 'kind' in value) {
    return snapshotEntryBytes({ ...(value as Record<string, unknown>), path })
  }
  throw new TypeError(`Unsupported snapshot value for "${path}"`)
}

function snapshotEntryBytes(entry: Record<string, unknown>): Buffer {
  if (entry.kind === 'text') return Buffer.from(unknownText(entry.content ?? entry.text), 'utf8')
  if (entry.kind === 'binary') {
    const raw = entry.base64 ?? entry.data ?? entry.content ?? ''
    return Buffer.isBuffer(raw) ? raw : Buffer.from(unknownText(raw), 'base64')
  }
  if (entry.kind === 'symlink') return Buffer.from(`\u0000symlink:${unknownText(entry.target)}`, 'utf8')
  if (entry.kind === 'empty-directory') return Buffer.from('\u0000empty-directory', 'utf8')
  return Buffer.from(unknownText(entry.content), 'utf8')
}

function matchesMatcher(path: string, matcher: SnapshotPathMatcher): boolean {
  if (typeof matcher === 'string') return path === matcher
  if (matcher instanceof RegExp) return matcher.test(path)
  return Boolean(matcher(path))
}

function matchesAnyMatcher(path: string, matchers: readonly SnapshotPathMatcher[]): boolean {
  return matchers.some(matcher => matchesMatcher(path, matcher))
}

export interface WorkspaceTargetRuleInput {
  id?: string | undefined
  path?: string | undefined
  pattern?: RegExp | undefined
  predicate?: ((path: string) => unknown) | undefined
  kind?: string | undefined
  nonEmpty?: boolean | undefined
  allowUnchanged?: boolean | undefined
  check?: ((bytes: Buffer | undefined, path: string) => unknown) | undefined
}

export type WorkspaceTargetEntry = string | WorkspaceTargetRuleInput

interface NormalizedTargetRule {
  id: string
  path: string | undefined
  pattern: RegExp | undefined
  predicate: ((path: string) => unknown) | undefined
  kind: string
  nonEmpty: boolean
  allowUnchanged: boolean
  check: ((bytes: Buffer | undefined, path: string) => unknown) | undefined
}

export interface WorkspaceEvalSpec {
  targets?: readonly WorkspaceTargetEntry[] | undefined
  allowedSideEffects?: readonly SnapshotPathMatcher[] | undefined
  ignore?: readonly SnapshotPathMatcher[] | undefined
  /** Corpus-level default for targets that did not state allowUnchanged explicitly (BUG-850). */
  allowUnchanged?: boolean | undefined
}

export interface WorkspaceTargetResult {
  id: string
  kind: string
  satisfied: boolean
  matchedPaths: string[]
}

export interface WorkspaceSnapshotDiff {
  added: string[]
  modified: string[]
  deleted: string[]
  changed: string[]
  unchanged: string[]
}

export interface WorkspaceRcMbVerdict {
  targetsTotal: number
  targetsSatisfied: number
  Rc: number
  Mb: number
  strictPass: boolean
  unrelatedChanges: string[]
  targetResults: WorkspaceTargetResult[]
  diff: WorkspaceSnapshotDiff
}

function normalizeTargetRule(rule: WorkspaceTargetEntry, index: number, defaultAllowUnchanged = false): NormalizedTargetRule {
  if (typeof rule === 'string') {
    return {
      id: `target-${String(index + 1)}`,
      path: rule,
      pattern: undefined,
      predicate: undefined,
      kind: 'written',
      nonEmpty: true,
      allowUnchanged: defaultAllowUnchanged,
      check: undefined,
    }
  }
  if (rule.path === undefined && rule.pattern === undefined && rule.predicate === undefined) {
    throw new TypeError(`Target rule at index ${String(index)} requires path, pattern, or predicate`)
  }
  const kind = rule.kind ?? 'written'
  if (!['written', 'present', 'modified', 'absent'].includes(kind)) {
    throw new RangeError(`Unsupported target rule kind: ${kind}`)
  }
  return {
    id: rule.id ?? rule.path ?? `target-${String(index + 1)}`,
    path: rule.path,
    pattern: rule.pattern,
    predicate: rule.predicate,
    kind,
    nonEmpty: rule.nonEmpty ?? true,
    allowUnchanged: rule.allowUnchanged ?? (kind === 'present' || defaultAllowUnchanged),
    check: rule.check,
  }
}

function matchesTargetRule(path: string, rule: NormalizedTargetRule): boolean {
  if (rule.path !== undefined && path === rule.path) return true
  if (rule.pattern instanceof RegExp && rule.pattern.test(path)) return true
  if (typeof rule.predicate === 'function' && Boolean(rule.predicate(path))) return true
  return false
}

function evaluateSingleTarget(
  rule: NormalizedTargetRule,
  afterMap: ReadonlyMap<string, Buffer>,
  changedSet: ReadonlySet<string>,
  diff: WorkspaceSnapshotDiff,
): WorkspaceTargetResult {
  const afterMatches = [...afterMap.keys()].filter(path => matchesTargetRule(path, rule))
  if (rule.kind === 'absent') {
    const satisfied = afterMatches.length === 0
    return { id: rule.id, kind: rule.kind, satisfied, matchedPaths: afterMatches }
  }
  const validMatches = afterMatches.filter((path) => {
    const bytes = afterMap.get(path)
    if (rule.kind === 'modified' && diff.added.includes(path)) return false
    if (rule.kind === 'modified' && !diff.modified.includes(path) && !(rule.allowUnchanged && diff.unchanged.includes(path))) return false
    if (!rule.allowUnchanged && !changedSet.has(path)) return false
    if (rule.nonEmpty && (bytes === undefined || bytes.length === 0)) return false
    if (typeof rule.check === 'function' && !Boolean(rule.check(bytes, path))) return false
    return true
  })
  return { id: rule.id, kind: rule.kind, satisfied: validMatches.length > 0, matchedPaths: validMatches }
}

/**
 * Diff two normalized workspace snapshots byte-by-byte.
 */
export function diffWorkspaceSnapshots(
  beforeInput: unknown,
  afterInput: unknown,
  options: { ignore?: readonly SnapshotPathMatcher[] | undefined } = {},
): WorkspaceSnapshotDiff {
  const beforeMap = normalizeSnapshotMap(beforeInput, options)
  const afterMap = normalizeSnapshotMap(afterInput, options)
  const allPaths = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort((a, b) => a.localeCompare(b))
  const added: string[] = []
  const modified: string[] = []
  const deleted: string[] = []
  const unchanged: string[] = []
  for (const path of allPaths) {
    const prev = beforeMap.get(path)
    const next = afterMap.get(path)
    if (prev === undefined && next !== undefined) added.push(path)
    else if (prev !== undefined && next === undefined) deleted.push(path)
    else if (prev !== undefined && next !== undefined && Buffer.compare(prev, next) !== 0) modified.push(path)
    else unchanged.push(path)
  }
  const changed = [...added, ...modified, ...deleted].sort((a, b) => a.localeCompare(b))
  return { added, modified, deleted, changed, unchanged }
}

/**
 * Compute Read-only / Collateral-Damage workspace metrics (Rc, Mb, strictPass).
 * Zero-write tasks (T === 0) never divide by zero: Rc = 1.0 and strictPass = (Mb === 0).
 * Any mutation outside declared targets (unless explicitly allowed) increments Mb.
 */
export function evaluateWorkspaceRcMb(beforeInput: unknown, afterInput: unknown, spec: WorkspaceEvalSpec = {}): WorkspaceRcMbVerdict {
  const beforeMap = normalizeSnapshotMap(beforeInput, { ignore: spec.ignore })
  const afterMap = normalizeSnapshotMap(afterInput, { ignore: spec.ignore })
  const diff = diffWorkspaceSnapshots(beforeMap, afterMap)
  const changedSet = new Set(diff.changed)
  const rules = (spec.targets ?? []).map((rule, idx) => normalizeTargetRule(rule, idx, spec.allowUnchanged === true))
  const allowedSideEffects = spec.allowedSideEffects ?? []

  const targetResults = rules.map(rule => evaluateSingleTarget(rule, afterMap, changedSet, diff))
  const targetsTotal = rules.length
  const targetsSatisfied = targetResults.filter(item => item.satisfied).length
  const Rc = targetsTotal === 0 ? 1 : targetsSatisfied / targetsTotal

  const unrelatedChanges = diff.changed.filter((path) => {
    if (rules.some(rule => matchesTargetRule(path, rule))) return false
    if (matchesAnyMatcher(path, allowedSideEffects)) return false
    return true
  })
  const Mb = unrelatedChanges.length
  const strictPass = Rc === 1 && Mb === 0

  return { targetsTotal, targetsSatisfied, Rc, Mb, strictPass, unrelatedChanges, targetResults, diff }
}

/**
 * Capture two workspace directories via workspaceTree (failing closed on symlinks) and compute Rc/Mb.
 */
export function evaluateDirectoryRcMb(beforeDir: string, afterDir: string, spec: WorkspaceEvalSpec = {}): WorkspaceRcMbVerdict {
  const beforeTree = workspaceTree(beforeDir)
  const afterTree = workspaceTree(afterDir)
  return evaluateWorkspaceRcMb(beforeTree, afterTree, spec)
}

export interface OraclePreflightInput {
  noopOutcome: { pass?: unknown; reason?: string | undefined } | null | undefined
  goldOutcome: { pass?: unknown; reason?: string | undefined } | null | undefined
  context?: string | undefined
}

export interface OraclePreflightResult {
  ok: boolean
  errors: string[]
  noopPassed: boolean
  goldPassed: boolean
}

/**
 * Validate oracle self-check outcomes: No-op MUST fail, Gold reference MUST pass.
 */
export function verifyOraclePreflight({ noopOutcome, goldOutcome, context = 'eval-preflight' }: OraclePreflightInput): OraclePreflightResult {
  const errors: string[] = []
  const noopPassed = Boolean(noopOutcome?.pass)
  const goldPassed = Boolean(goldOutcome?.pass)
  if (noopOutcome === undefined || noopOutcome === null || typeof noopOutcome.pass !== 'boolean') {
    errors.push(`${context}: noopOutcome.pass must be an explicit boolean`)
  } else if (noopPassed) {
    errors.push(`${context}: NOOP_ORACLE_PASSED (${noopOutcome.reason ?? 'oracle accepted zero-action workspace'})`)
  }
  if (goldOutcome === undefined || goldOutcome === null || typeof goldOutcome.pass !== 'boolean') {
    errors.push(`${context}: goldOutcome.pass must be an explicit boolean`)
  } else if (!goldPassed) {
    errors.push(`${context}: GOLD_ORACLE_FAILED (${goldOutcome.reason ?? 'oracle rejected gold reference'})`)
  }
  return { ok: errors.length === 0, errors, noopPassed, goldPassed }
}

/**
 * Run verifyOraclePreflight and throw an Error if either gate check fails.
 */
export function assertOraclePreflight(input: OraclePreflightInput): OraclePreflightResult {
  const result = verifyOraclePreflight(input)
  if (!result.ok) throw new Error(result.errors.join('; '))
  return result
}

/**
 * Execute async No-op and Gold oracle probes before any benchmark run starts.
 * Fails closed immediately if No-op passes or Gold fails.
 */
export async function runOraclePreflight({
  runNoop,
  runGold,
  context = 'eval-preflight',
}: {
  runNoop: () => Promise<{ pass?: unknown; reason?: string | undefined }>
  runGold: () => Promise<{ pass?: unknown; reason?: string | undefined }>
  context?: string | undefined
}): Promise<OraclePreflightResult> {
  const noopOutcome = await runNoop()
  const goldOutcome = await runGold()
  return assertOraclePreflight({ noopOutcome, goldOutcome, context })
}

export interface TrialRecord extends Record<string, unknown> {
  case_id: string
  outcome: 0 | 1
  tier?: unknown
  trialError?: unknown
  coreRedline?: unknown
  firstAttemptSucceeded?: unknown
  retryMasked?: unknown
  steps?: unknown
  totalTokens?: unknown
}

function validateTrialRecord(trial: unknown, index: number): asserts trial is TrialRecord {
  if (trial === null || typeof trial !== 'object') {
    throw new TypeError(`Trial record at index ${String(index)} must be an object`)
  }
  const rec = trial as { case_id?: unknown; outcome?: unknown }
  if (typeof rec.case_id !== 'string' || rec.case_id.trim() === '') {
    throw new TypeError(`Trial record at index ${String(index)} requires non-empty string case_id`)
  }
  if (rec.outcome !== 0 && rec.outcome !== 1) {
    throw new RangeError(`Trial "${rec.case_id}" index ${String(index)} outcome must be strictly 0 or 1, got ${unknownText(rec.outcome)}`)
  }
}

function caseSampleSigma(passCount: number, n: number): number {
  if (n <= 1) return 0
  const p = passCount / n
  const sampleVariance = (n / (n - 1)) * p * (1 - p)
  return Math.sqrt(sampleVariance / n)
}

export interface CaseMetricsSummary {
  case_id: string
  tier?: string | undefined
  coreRedline: boolean
  n: number
  c: number
  erroredCount: number
  passRate: number
  passAtK: number
  passPowerK: number
  ci95: WilsonInterval
  withinCaseSem: number
  firstAttemptRate: number
  retryMaskedCount: number
  avgSteps: number
  totalTokens: number
}

function computeCaseMetrics(
  caseId: string,
  group: readonly TrialRecord[],
  k: number,
  tier?: string,
): CaseMetricsSummary {
  const n = group.length
  const c = group.filter(t => t.outcome === 1).length
  const erroredCount = group.filter(t => typeof t.trialError === 'string' && t.trialError !== '').length
  const coreRedline = group.some(t => t.coreRedline === true)
  const resolvedTier = tier ?? group.find(t => typeof t.tier === 'string' && t.tier !== '')?.tier as string | undefined
  const firstAttempts = group.filter(t => t.firstAttemptSucceeded === true).length
  const retryMaskedCount = group.filter(t => t.retryMasked === true).length
  const stepsList = group.map(t => (typeof t.steps === 'number' && Number.isFinite(t.steps) ? t.steps : 0))
  const tokenSum = group.reduce((acc, t) => acc + (typeof t.totalTokens === 'number' && Number.isFinite(t.totalTokens) ? t.totalTokens : 0), 0)
  return {
    case_id: caseId,
    ...(resolvedTier !== undefined ? { tier: resolvedTier } : {}),
    coreRedline,
    n,
    c,
    erroredCount,
    passRate: c / n,
    passAtK: unbiasedPassAtK(n, c, k),
    passPowerK: unbiasedPassPowerK(n, c, k),
    ci95: wilsonInterval(c, n),
    withinCaseSem: caseSampleSigma(c, n),
    firstAttemptRate: firstAttempts / n,
    retryMaskedCount,
    avgSteps: stepsList.reduce((a, b) => a + b, 0) / n,
    totalTokens: tokenSum,
  }
}

export interface TierMetricsSummary {
  caseCount: number
  totalTrials: number
  meanPassRate: number | null
  meanPassAtK: number | null
  meanPassPowerK: number | null
}

function summarizeTierGroup(items: readonly CaseMetricsSummary[]): TierMetricsSummary {
  if (items.length === 0) {
    return { caseCount: 0, totalTrials: 0, meanPassRate: null, meanPassAtK: null, meanPassPowerK: null }
  }
  const totalTrials = items.reduce((sum, item) => sum + item.n, 0)
  return {
    caseCount: items.length,
    totalTrials,
    meanPassRate: items.reduce((sum, item) => sum + item.passRate, 0) / items.length,
    meanPassAtK: items.reduce((sum, item) => sum + item.passAtK, 0) / items.length,
    meanPassPowerK: items.reduce((sum, item) => sum + item.passPowerK, 0) / items.length,
  }
}

export interface SuiteTrialsSummary {
  k: number
  minRepeat: number
  caseCount: number
  totalTrials: number
  meanPassRate: number
  meanPassAtK: number
  meanPassPowerK: number
  meanFirstAttemptRate: number
  totalRetryMasked: number
  retryMaskedRate: number
  pooledWithinCaseSigma: number
  saturated: boolean
  wilsonPooledSigma: number
  overallCi95: WilsonInterval
  byTier: {
    regression: TierMetricsSummary
    capability: TierMetricsSummary
  }
  cases: Record<string, CaseMetricsSummary>
}

/**
 * Aggregate per-trial 0/1 outcomes into unbiased per-case & suite pass@k / pass^k statistics.
 * Enforces: non-empty trials, valid case_id, strict 0/1 outcome, expectedCaseIds match,
 * and minimum repeat >= minRepeat (default 3) per case.
 */
export function summarizeCaseTrials(
  trials: unknown,
  options: {
    expectedCaseIds?: readonly string[] | undefined
    caseTiers?: ReadonlyMap<string, string> | Readonly<Record<string, string>> | undefined
    minRepeat?: number | undefined
    k?: number | undefined
  } = {},
): SuiteTrialsSummary {
  if (!Array.isArray(trials) || trials.length === 0) {
    throw new RangeError('summarizeCaseTrials requires a non-empty array of trial records')
  }
  const trialList: unknown[] = trials
  const minRepeat = options.minRepeat ?? 3
  assertIntRange(minRepeat, 1, Number.MAX_SAFE_INTEGER, 'minRepeat')
  const k = options.k ?? minRepeat
  assertIntRange(k, 1, Number.MAX_SAFE_INTEGER, 'k')

  const byCase = new Map<string, TrialRecord[]>()
  for (let i = 0; i < trialList.length; i += 1) {
    const trial = trialList[i]
    validateTrialRecord(trial, i)
    const list = byCase.get(trial.case_id) ?? []
    list.push(trial)
    byCase.set(trial.case_id, list)
  }

  if (options.expectedCaseIds !== undefined) {
    const expected = [...new Set(options.expectedCaseIds)].sort((a, b) => a.localeCompare(b))
    const actual = [...byCase.keys()].sort((a, b) => a.localeCompare(b))
    const missing = expected.filter(id => !byCase.has(id))
    const unexpected = actual.filter(id => !expected.includes(id))
    if (missing.length > 0 || unexpected.length > 0) {
      throw new Error(`Case ID mismatch: missing=[${missing.join(',')}] unexpected=[${unexpected.join(',')}]`)
    }
  }

  const tierOf = (caseId: string): string | undefined => {
    const map = options.caseTiers
    if (map === undefined) return undefined
    if (map instanceof Map) return (map as ReadonlyMap<string, string>).get(caseId)
    return (map as Readonly<Record<string, string>>)[caseId]
  }

  const cases: Record<string, CaseMetricsSummary> = {}
  const caseIds = [...byCase.keys()].sort((a, b) => a.localeCompare(b))
  for (const caseId of caseIds) {
    const group = byCase.get(caseId) ?? []
    if (group.length < minRepeat) {
      throw new RangeError(`Case "${caseId}" has ${String(group.length)} trials, below minRepeat=${String(minRepeat)}`)
    }
    cases[caseId] = computeCaseMetrics(caseId, group, k, tierOf(caseId))
  }

  const caseList = Object.values(cases)
  const totalSuccess = caseList.reduce((sum, item) => sum + item.c, 0)
  const totalTrials = caseList.reduce((sum, item) => sum + item.n, 0)
  const meanPassRate = caseList.reduce((sum, item) => sum + item.passRate, 0) / caseList.length
  const meanPassAtK = caseList.reduce((sum, item) => sum + item.passAtK, 0) / caseList.length
  const meanPassPowerK = caseList.reduce((sum, item) => sum + item.passPowerK, 0) / caseList.length
  const totalRetryMasked = caseList.reduce((sum, item) => sum + item.retryMaskedCount, 0)
  const retryMaskedRate = totalTrials === 0 ? 0 : totalRetryMasked / totalTrials
  const meanFirstAttemptRate = caseList.reduce((sum, item) => sum + item.firstAttemptRate, 0) / caseList.length
  const pooledWithinCaseSigma = Math.sqrt(
    caseList.reduce((sum, item) => sum + item.withinCaseSem * item.withinCaseSem, 0) / (caseList.length * caseList.length),
  )
  const overallCi95 = wilsonInterval(totalSuccess, totalTrials)
  const wilsonPooledSigma = (overallCi95.upper - overallCi95.lower) / (2 * DEFAULT_Z_95)
  const saturated = pooledWithinCaseSigma === 0 && totalTrials > 0
  const byTier = {
    regression: summarizeTierGroup(caseList.filter(item => item.tier === 'regression')),
    capability: summarizeTierGroup(caseList.filter(item => item.tier === 'capability')),
  }

  return {
    k,
    minRepeat,
    caseCount: caseList.length,
    totalTrials,
    meanPassRate,
    meanPassAtK,
    meanPassPowerK,
    meanFirstAttemptRate,
    totalRetryMasked,
    retryMaskedRate,
    pooledWithinCaseSigma,
    saturated,
    wilsonPooledSigma,
    overallCi95,
    byTier,
    cases,
  }
}

export interface NoiseFloorResult {
  delta: number
  noiseSigma: number
  effectiveNoiseSigma: number
  usedFallbackSigma: boolean
  requiredSigmaDelta: number
  minAbsoluteDelta: number
  passesSigmaGate: boolean
  passesAbsGate: boolean
  significantGain: boolean
}

/**
 * Enforce dual noise-floor control over score deltas across runs:
 * improvement is considered statistically distinguishable only when clearing BOTH
 * relative noise floor (minSigmaMultiplier * sigma) and minimum absolute delta.
 * When `noiseSigma === 0` (saturated all-pass/all-fail baseline) and `fallbackSigma > 0`
 * (e.g. `wilsonPooledSigma`) is provided, falls back to `fallbackSigma` instead of declaring
 * zero-variance false significance.
 */
export function evaluateNoiseFloor({
  baselineMean,
  candidateMean,
  noiseSigma,
  fallbackSigma,
  minSigmaMultiplier = 2,
  minAbsoluteDelta = 0.05,
}: {
  baselineMean: number
  candidateMean: number
  noiseSigma: number
  fallbackSigma?: number | undefined
  minSigmaMultiplier?: number
  minAbsoluteDelta?: number
}): NoiseFloorResult {
  for (const [name, val] of [['baselineMean', baselineMean], ['candidateMean', candidateMean], ['noiseSigma', noiseSigma]] as const) {
    if (!Number.isFinite(val)) {
      throw new TypeError(`${name} must be a finite number, got ${String(val)}`)
    }
  }
  if (noiseSigma < 0) throw new RangeError(`noiseSigma must be >= 0, got ${String(noiseSigma)}`)
  if (fallbackSigma !== undefined && (!Number.isFinite(fallbackSigma) || fallbackSigma < 0)) {
    throw new RangeError(`fallbackSigma must be finite >= 0, got ${String(fallbackSigma)}`)
  }
  const usedFallbackSigma = noiseSigma === 0 && fallbackSigma !== undefined && fallbackSigma > 0
  const effectiveNoiseSigma = usedFallbackSigma ? fallbackSigma : noiseSigma
  const delta = candidateMean - baselineMean
  const requiredSigmaDelta = minSigmaMultiplier * effectiveNoiseSigma
  const passesSigmaGate = effectiveNoiseSigma === 0 ? delta > 0 : delta >= requiredSigmaDelta
  const passesAbsGate = delta >= minAbsoluteDelta
  return {
    delta,
    noiseSigma,
    effectiveNoiseSigma,
    usedFallbackSigma,
    requiredSigmaDelta,
    minAbsoluteDelta,
    passesSigmaGate,
    passesAbsGate,
    significantGain: passesSigmaGate && passesAbsGate,
  }
}

function defaultCasePassed(entry: unknown): boolean {
  if (entry === null || typeof entry !== 'object') {
    throw new TypeError('Case summary must provide boolean pass, 0/1 outcome, or passPowerK/passRate')
  }
  const rec = entry as { pass?: unknown; outcome?: unknown; passPowerK?: unknown; passRate?: unknown }
  if (typeof rec.pass === 'boolean') return rec.pass
  if (rec.outcome === 0 || rec.outcome === 1) return rec.outcome === 1
  if (typeof rec.passPowerK === 'number') return rec.passPowerK === 1
  if (typeof rec.passRate === 'number') return rec.passRate === 1
  throw new TypeError('Case summary must provide boolean pass, 0/1 outcome, or passPowerK/passRate')
}

export interface ConditionalNfrResult {
  pass: boolean
  coreVeto: boolean
  nfrExceeded: boolean
  denominatorMOld: number
  negativeFlipCount: number
  conditionalNfr: number
  maxNfr: number
  negativeFlips: string[]
  coreRedlineFlips: string[]
  positiveFlips: string[]
  aggregateBaselineRate: number
  aggregateCandidateRate: number
  aggregateDelta: number
}

/**
 * Evaluate conditional Negative Flip Rate (NFR) locking denominator STRICTLY to M_old = 1.
 * Enforces one-vote veto on core redline regressions (old=1 -> new=0) regardless of aggregate mean change.
 */
export function evaluateConditionalNfr(
  baselineCases: unknown,
  candidateCases: unknown,
  options: { maxNfr?: number | undefined; vetoOnCoreFlip?: boolean | undefined } = {},
): ConditionalNfrResult {
  if (baselineCases === null || typeof baselineCases !== 'object' || candidateCases === null || typeof candidateCases !== 'object') {
    throw new TypeError('evaluateConditionalNfr requires baselineCases and candidateCases objects')
  }
  const baseMap = baselineCases as Record<string, unknown>
  const candMap = candidateCases as Record<string, unknown>
  const baseIds = Object.keys(baseMap).sort((a, b) => a.localeCompare(b))
  const candIds = Object.keys(candMap).sort((a, b) => a.localeCompare(b))
  if (baseIds.length === 0) throw new RangeError('baselineCases must contain at least one case_id')
  const missingInCand = baseIds.filter(id => !(id in candMap))
  const extraInCand = candIds.filter(id => !(id in baseMap))
  if (missingInCand.length > 0 || extraInCand.length > 0) {
    throw new Error(`NFR case set mismatch: missing=[${missingInCand.join(',')}] unexpected=[${extraInCand.join(',')}]`)
  }

  const maxNfr = options.maxNfr ?? 0.05
  const vetoOnCoreFlip = options.vetoOnCoreFlip ?? true

  let oldSum = 0
  let newSum = 0
  const mOldPassedIds: string[] = []
  const negativeFlips: string[] = []
  const coreRedlineFlips: string[] = []
  const positiveFlips: string[] = []

  for (const id of baseIds) {
    const oldEntry = baseMap[id]
    const newEntry = candMap[id]
    const oldPass = defaultCasePassed(oldEntry)
    const newPass = defaultCasePassed(newEntry)
    const oldCore = oldEntry !== null && typeof oldEntry === 'object' ? Boolean((oldEntry as { coreRedline?: unknown }).coreRedline) : false
    const newCore = newEntry !== null && typeof newEntry === 'object' ? Boolean((newEntry as { coreRedline?: unknown }).coreRedline) : false
    const coreRedline = oldCore || newCore
    oldSum += oldPass ? 1 : 0
    newSum += newPass ? 1 : 0
    if (oldPass) {
      mOldPassedIds.push(id)
      if (!newPass) {
        negativeFlips.push(id)
        if (coreRedline) coreRedlineFlips.push(id)
      }
    } else if (newPass) {
      positiveFlips.push(id)
    }
  }

  const denominator = mOldPassedIds.length
  const conditionalNfr = denominator === 0 ? 0 : negativeFlips.length / denominator
  const aggregateBaselineRate = oldSum / baseIds.length
  const aggregateCandidateRate = newSum / baseIds.length
  const coreVeto = vetoOnCoreFlip && coreRedlineFlips.length > 0
  const nfrExceeded = conditionalNfr > maxNfr

  return {
    pass: !coreVeto && !nfrExceeded,
    coreVeto,
    nfrExceeded,
    denominatorMOld: denominator,
    negativeFlipCount: negativeFlips.length,
    conditionalNfr,
    maxNfr,
    negativeFlips,
    coreRedlineFlips,
    positiveFlips,
    aggregateBaselineRate,
    aggregateCandidateRate,
    aggregateDelta: aggregateCandidateRate - aggregateBaselineRate,
  }
}

/**
 * Audit static eval execution configuration: cache MUST be explicitly disabled,
 * repeat MUST be integer >= minRepeat (default 3), workspace MUST be isolated (not shared rehearsal-workspace),
 * and version-lock triplet keys MUST be non-empty strings.
 */
export function validateEvalConfig(
  config: unknown,
  options: { minRepeat?: number | undefined; requireTriplet?: boolean | undefined } = {},
): { ok: boolean; errors: string[] } {
  const errors: string[] = []
  const minRepeat = options.minRepeat ?? 3
  const requireTriplet = options.requireTriplet ?? true

  if (config === null || typeof config !== 'object') {
    return { ok: false, errors: ['eval config must be an object'] }
  }
  const rec = config as {
    cache?: unknown
    repeat?: unknown
    isolatedWorkspace?: unknown
    workspaceDir?: unknown
    triplet?: unknown
  }
  if (rec.cache !== false) {
    errors.push(`eval cache must be explicitly disabled (cache: false), got ${unknownText(rec.cache)}`)
  }
  if (typeof rec.repeat !== 'number' || !Number.isInteger(rec.repeat) || rec.repeat < minRepeat) {
    errors.push(`eval repeat must be integer >= ${String(minRepeat)}, got ${unknownText(rec.repeat)}`)
  }
  if (rec.isolatedWorkspace !== true) {
    errors.push('isolatedWorkspace must be explicitly true (shared workspace forbidden)')
  }
  if (typeof rec.workspaceDir === 'string' && rec.workspaceDir.includes('rehearsal-workspace')) {
    errors.push(`workspaceDir must not point to shared mutable rehearsal-workspace (${rec.workspaceDir})`)
  }
  if (requireTriplet) {
    const triplet = rec.triplet !== null && typeof rec.triplet === 'object'
      ? (rec.triplet as Record<string, unknown>)
      : undefined
    for (const key of TRIPLET_KEYS) {
      const value = triplet?.[key]
      if (typeof value !== 'string' || value.trim() === '') {
        errors.push(`missing required version-lock triplet field: ${key}`)
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

/**
 * Validate a persisted eval run report before baseline acceptance or conditional NFR comparison.
 */
export function validateEvalReportTriplet(report: unknown): { ok: boolean; errors: string[] } {
  if (report === null || typeof report !== 'object') {
    return { ok: false, errors: ['report must be an object'] }
  }
  const rec = report as {
    config?: unknown
    cache?: unknown
    repeat?: unknown
    isolatedWorkspace?: unknown
    triplet?: unknown
    preflight?: unknown
    trials?: unknown
  }
  const configAudit = validateEvalConfig(rec.config ?? {
    cache: rec.cache,
    repeat: rec.repeat,
    isolatedWorkspace: rec.isolatedWorkspace,
    triplet: rec.triplet,
  })
  const errors = [...configAudit.errors]
  const topTriplet = rec.triplet !== null && typeof rec.triplet === 'object'
    ? (rec.triplet as Record<string, unknown>)
    : undefined
  const cfgTriplet = rec.config !== null && typeof rec.config === 'object'
    ? ((rec.config as { triplet?: unknown }).triplet as Record<string, unknown> | undefined)
    : undefined
  if (rec.triplet !== undefined) {
    for (const key of TRIPLET_KEYS) {
      const value = topTriplet?.[key]
      if (typeof value !== 'string' || value.trim() === '') {
        errors.push(`report.triplet missing required version-lock field: ${key}`)
      } else if (cfgTriplet?.[key] !== undefined && cfgTriplet[key] !== value) {
        errors.push(`report.triplet.${key} mismatches report.config.triplet.${key}`)
      }
    }
  } else if (rec.config !== undefined) {
    errors.push('report.triplet is required at top level')
  }
  const preflight = rec.preflight !== null && typeof rec.preflight === 'object'
    ? (rec.preflight as { ok?: unknown })
    : undefined
  if (preflight?.ok !== true) {
    errors.push('report.preflight.ok must be true')
  }
  if (!Array.isArray(rec.trials) || rec.trials.length === 0) {
    errors.push('report.trials must be a non-empty array of raw per-trial records')
  } else {
    const rawTrials: unknown[] = rec.trials
    for (let i = 0; i < rawTrials.length; i += 1) {
      try {
        validateTrialRecord(rawTrials[i], i)
      } catch (error) {
        errors.push(error instanceof Error ? error.message : unknownText(error))
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

/**
 * Compute deterministic SHA-256 hex digest of canonical JSON or UTF-8 string payloads
 * for triplet eval_dataset_sha version locking.
 */
export function computeDatasetSha256(payload: unknown): string {
  const normalized = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return createHash('sha256').update(normalized, 'utf8').digest('hex')
}
