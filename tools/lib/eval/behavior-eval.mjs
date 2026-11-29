import { createHash } from 'node:crypto'
import { workspaceTree } from '../core/workspace-oracle.mjs'

const RATIO_SCALE = 1_000_000_000_000n
const DEFAULT_Z_95 = 1.959963984540054
const TRIPLET_KEYS = ['model_snapshot_id', 'pack_git_sha', 'eval_dataset_sha']

/**
 * Compute exact integer combinations C(n, k) with BigInt arithmetic.
 * @param {number} n - Total trials.
 * @param {number} k - Sample size.
 * @returns {bigint} Exact binomial coefficient.
 */
function combBigInt(n, k) {
  if (k < 0 || k > n) return 0n
  const r = Math.min(k, n - k)
  let result = 1n
  for (let i = 1; i <= r; i += 1) {
    result = (result * BigInt(n - r + i)) / BigInt(i)
  }
  return result
}

/**
 * Convert a BigInt ratio numerator / denominator into a clamped [0, 1] IEEE float.
 * @param {bigint} num - Numerator.
 * @param {bigint} den - Non-zero denominator.
 * @returns {number} Clamped float ratio.
 */
function ratioBigInt(num, den) {
  if (den <= 0n) throw new RangeError('Denominator must be positive')
  const scaled = (num * RATIO_SCALE) / den
  return Math.max(0, Math.min(1, Number(scaled) / Number(RATIO_SCALE)))
}

/**
 * Assert that a value is a safe integer within inclusive [min, max].
 * @param {unknown} value - Candidate number.
 * @param {number} min - Inclusive lower bound.
 * @param {number} max - Inclusive upper bound.
 * @param {string} name - Parameter label for diagnostics.
 * @returns {number} Validated integer.
 */
function assertIntRange(value, min, max, name) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new RangeError(`${name} must be an integer, got ${String(value)}`)
  }
  if (value < min || value > max) {
    throw new RangeError(`${name} must be within [${String(min)}, ${String(max)}], got ${String(value)}`)
  }
  return value
}

/**
 * Compute unbiased combinatorial pass@k = 1 - C(n - c, k) / C(n, k).
 * Fails closed on invalid n, c, or k bounds (e.g. n < k or c > n).
 * @param {number} n - Total independent trials (n >= 1).
 * @param {number} c - Passing trials (0 <= c <= n).
 * @param {number} k - Target k (1 <= k <= n).
 * @returns {number} Unbiased pass@k in [0, 1].
 */
export function unbiasedPassAtK(n, c, k) {
  assertIntRange(n, 1, Number.MAX_SAFE_INTEGER, 'n')
  assertIntRange(c, 0, n, 'c')
  assertIntRange(k, 1, n, 'k')
  if (n - c < k) return 1
  return 1 - ratioBigInt(combBigInt(n - c, k), combBigInt(n, k))
}

/**
 * Compute unbiased combinatorial pass^k = C(c, k) / C(n, k) (probability all k independent samples pass).
 * Fails closed on invalid n, c, or k bounds (e.g. n < k or c > n).
 * @param {number} n - Total independent trials (n >= 1).
 * @param {number} c - Passing trials (0 <= c <= n).
 * @param {number} k - Target consistency k (1 <= k <= n).
 * @returns {number} Unbiased pass^k in [0, 1].
 */
export function unbiasedPassPowerK(n, c, k) {
  assertIntRange(n, 1, Number.MAX_SAFE_INTEGER, 'n')
  assertIntRange(c, 0, n, 'c')
  assertIntRange(k, 1, n, 'k')
  if (c < k) return 0
  return ratioBigInt(combBigInt(c, k), combBigInt(n, k))
}

/**
 * Compute Wilson score confidence interval for a binomial proportion.
 * @param {number} successes - Passing count in [0, total].
 * @param {number} total - Total count >= 1.
 * @param {number} [z] - Critical value (defaults to 95% two-sided ~1.96).
 * @returns {{ mean: number, lower: number, upper: number, halfWidth: number }} Interval metrics.
 */
export function wilsonInterval(successes, total, z = DEFAULT_Z_95) {
  assertIntRange(total, 1, Number.MAX_SAFE_INTEGER, 'total')
  assertIntRange(successes, 0, total, 'successes')
  if (typeof z !== 'number' || !Number.isFinite(z) || z <= 0) {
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

/**
 * Normalize an arbitrary snapshot representation into a canonical path -> Buffer map.
 * Supports Buffer Maps (from workspaceTree), plain path records, or DSH WorkspaceSnapshotEntry[].
 * @param {unknown} input - Snapshot map, object, or DSH entry array.
 * @param {{ ignore?: Array<string | RegExp> }} [options] - Optional path exclusions.
 * @returns {Map<string, Buffer>} Sorted path-to-bytes map.
 */
export function normalizeSnapshotMap(input, options = {}) {
  const entries = new Map()
  if (input instanceof Map) {
    for (const [path, value] of input.entries()) {
      entries.set(String(path), toSnapshotBytes(value, String(path)))
    }
  } else if (Array.isArray(input)) {
    for (const entry of input) {
      if (!entry || typeof entry !== 'object' || typeof entry.path !== 'string') {
        throw new TypeError('Workspace snapshot entry must have a string path')
      }
      entries.set(entry.path, snapshotEntryBytes(entry))
    }
  } else if (input && typeof input === 'object') {
    for (const [path, value] of Object.entries(input)) {
      entries.set(path, toSnapshotBytes(value, path))
    }
  } else {
    throw new TypeError('Workspace snapshot input must be a Map, Array, or plain Object')
  }

  const ignore = options.ignore ?? []
  const sorted = [...entries.keys()]
    .filter(path => !matchesAnyMatcher(path, ignore))
    .sort((a, b) => a.localeCompare(b))
  const out = new Map()
  for (const path of sorted) out.set(path, entries.get(path))
  return out
}

function toSnapshotBytes(value, path) {
  if (Buffer.isBuffer(value)) return value
  if (value instanceof Uint8Array) return Buffer.from(value)
  if (typeof value === 'string') return Buffer.from(value, 'utf8')
  if (value && typeof value === 'object' && 'kind' in value) return snapshotEntryBytes({ ...value, path })
  throw new TypeError(`Unsupported snapshot value for "${path}"`)
}

function snapshotEntryBytes(entry) {
  if (entry.kind === 'text') return Buffer.from(String(entry.content ?? entry.text ?? ''), 'utf8')
  if (entry.kind === 'binary') {
    const raw = entry.base64 ?? entry.data ?? entry.content ?? ''
    return Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'base64')
  }
  if (entry.kind === 'symlink') return Buffer.from(`\u0000symlink:${String(entry.target ?? '')}`, 'utf8')
  if (entry.kind === 'empty-directory') return Buffer.from('\u0000empty-directory', 'utf8')
  return Buffer.from(String(entry.content ?? ''), 'utf8')
}

function matchesMatcher(path, matcher) {
  if (typeof matcher === 'string') return path === matcher
  if (matcher instanceof RegExp) return matcher.test(path)
  if (typeof matcher === 'function') return Boolean(matcher(path))
  return false
}

function matchesAnyMatcher(path, matchers) {
  return matchers.some(matcher => matchesMatcher(path, matcher))
}

function normalizeTargetRule(rule, index) {
  if (typeof rule === 'string') {
    return {
      id: `target-${String(index + 1)}`,
      path: rule,
      pattern: undefined,
      predicate: undefined,
      kind: 'written',
      nonEmpty: true,
      allowUnchanged: false,
      check: undefined,
    }
  }
  if (!rule || typeof rule !== 'object') {
    throw new TypeError(`Target rule at index ${String(index)} must be a string or object`)
  }
  if (rule.path === undefined && rule.pattern === undefined && rule.predicate === undefined) {
    throw new TypeError(`Target rule at index ${String(index)} requires path, pattern, or predicate`)
  }
  const kind = rule.kind ?? 'written'
  if (!['written', 'present', 'modified', 'absent'].includes(kind)) {
    throw new RangeError(`Unsupported target rule kind: ${String(kind)}`)
  }
  return {
    id: rule.id ?? rule.path ?? `target-${String(index + 1)}`,
    path: rule.path,
    pattern: rule.pattern,
    predicate: rule.predicate,
    kind,
    nonEmpty: rule.nonEmpty ?? true,
    allowUnchanged: rule.allowUnchanged ?? (kind === 'present'),
    check: rule.check,
  }
}

function matchesTargetRule(path, rule) {
  if (rule.path !== undefined && path === rule.path) return true
  if (rule.pattern instanceof RegExp && rule.pattern.test(path)) return true
  if (typeof rule.predicate === 'function' && rule.predicate(path)) return true
  return false
}

function evaluateSingleTarget(rule, afterMap, changedSet) {
  const afterMatches = [...afterMap.keys()].filter(path => matchesTargetRule(path, rule))
  if (rule.kind === 'absent') {
    const satisfied = afterMatches.length === 0
    return { id: rule.id, kind: rule.kind, satisfied, matchedPaths: afterMatches }
  }
  const validMatches = afterMatches.filter((path) => {
    const bytes = afterMap.get(path)
    if (!rule.allowUnchanged && !changedSet.has(path)) return false
    if (rule.nonEmpty && (!bytes || bytes.length === 0)) return false
    if (typeof rule.check === 'function' && !rule.check(bytes, path)) return false
    return true
  })
  return { id: rule.id, kind: rule.kind, satisfied: validMatches.length > 0, matchedPaths: validMatches }
}

/**
 * Diff two normalized workspace snapshots byte-by-byte.
 * @param {unknown} beforeInput - Baseline snapshot before trial.
 * @param {unknown} afterInput - Post-trial snapshot.
 * @param {{ ignore?: Array<string | RegExp> }} [options] - Optional ignored relative paths.
 * @returns {{ added: string[], modified: string[], deleted: string[], changed: string[], unchanged: string[] }} Diff summary.
 */
export function diffWorkspaceSnapshots(beforeInput, afterInput, options = {}) {
  const beforeMap = normalizeSnapshotMap(beforeInput, options)
  const afterMap = normalizeSnapshotMap(afterInput, options)
  const allPaths = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort((a, b) => a.localeCompare(b))
  const added = []
  const modified = []
  const deleted = []
  const unchanged = []
  for (const path of allPaths) {
    const prev = beforeMap.get(path)
    const next = afterMap.get(path)
    if (prev === undefined && next !== undefined) added.push(path)
    else if (prev !== undefined && next === undefined) deleted.push(path)
    else if (prev && next && Buffer.compare(prev, next) !== 0) modified.push(path)
    else unchanged.push(path)
  }
  const changed = [...added, ...modified, ...deleted].sort((a, b) => a.localeCompare(b))
  return { added, modified, deleted, changed, unchanged }
}

/**
 * Compute Read-only / Collateral-Damage workspace metrics (Rc, Mb, strictPass).
 * Zero-write tasks (T === 0) never divide by zero: Rc = 1.0 and strictPass = (Mb === 0).
 * Any mutation outside declared targets (unless explicitly allowed) increments Mb.
 * @param {unknown} beforeInput - Baseline workspace snapshot.
 * @param {unknown} afterInput - Post-trial workspace snapshot.
 * @param {{ targets?: Array<string | object>, allowedSideEffects?: Array<string | RegExp | Function>, ignore?: Array<string | RegExp> }} [spec] - Target specification.
 * @returns {{ targetsTotal: number, targetsSatisfied: number, Rc: number, Mb: number, strictPass: boolean, unrelatedChanges: string[], targetResults: Array<object>, diff: object }} Rc/Mb verdict.
 */
export function evaluateWorkspaceRcMb(beforeInput, afterInput, spec = {}) {
  const beforeMap = normalizeSnapshotMap(beforeInput, { ignore: spec.ignore })
  const afterMap = normalizeSnapshotMap(afterInput, { ignore: spec.ignore })
  const diff = diffWorkspaceSnapshots(beforeMap, afterMap)
  const changedSet = new Set(diff.changed)
  const rules = (spec.targets ?? []).map(normalizeTargetRule)
  const allowedSideEffects = spec.allowedSideEffects ?? []

  const targetResults = rules.map(rule => evaluateSingleTarget(rule, afterMap, changedSet))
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
 * @param {string} beforeDir - Baseline immutable directory path.
 * @param {string} afterDir - Isolated trial directory after execution.
 * @param {object} [spec] - Target specification.
 * @returns {ReturnType<typeof evaluateWorkspaceRcMb>} Directory Rc/Mb verdict.
 */
export function evaluateDirectoryRcMb(beforeDir, afterDir, spec = {}) {
  const beforeTree = workspaceTree(beforeDir)
  const afterTree = workspaceTree(afterDir)
  return evaluateWorkspaceRcMb(beforeTree, afterTree, spec)
}

/**
 * Validate oracle self-check outcomes: No-op MUST fail, Gold reference MUST pass.
 * @param {{ noopOutcome: { pass?: boolean, reason?: string }, goldOutcome: { pass?: boolean, reason?: string }, context?: string }} input - Self-check results.
 * @returns {{ ok: boolean, errors: string[], noopPassed: boolean, goldPassed: boolean }} Preflight verdict.
 */
export function verifyOraclePreflight({ noopOutcome, goldOutcome, context = 'eval-preflight' }) {
  const errors = []
  const noopPassed = Boolean(noopOutcome?.pass)
  const goldPassed = Boolean(goldOutcome?.pass)
  if (!noopOutcome || typeof noopOutcome.pass !== 'boolean') {
    errors.push(`${context}: noopOutcome.pass must be an explicit boolean`)
  } else if (noopPassed) {
    errors.push(`${context}: NOOP_ORACLE_PASSED (${noopOutcome.reason ?? 'oracle accepted zero-action workspace'})`)
  }
  if (!goldOutcome || typeof goldOutcome.pass !== 'boolean') {
    errors.push(`${context}: goldOutcome.pass must be an explicit boolean`)
  } else if (!goldPassed) {
    errors.push(`${context}: GOLD_ORACLE_FAILED (${goldOutcome.reason ?? 'oracle rejected gold reference'})`)
  }
  return { ok: errors.length === 0, errors, noopPassed, goldPassed }
}

/**
 * Run verifyOraclePreflight and throw an Error if either gate check fails.
 * @param {Parameters<typeof verifyOraclePreflight>[0]} input - Self-check results.
 * @returns {ReturnType<typeof verifyOraclePreflight>} Passing verdict.
 */
export function assertOraclePreflight(input) {
  const result = verifyOraclePreflight(input)
  if (!result.ok) throw new Error(result.errors.join('; '))
  return result
}

/**
 * Execute async No-op and Gold oracle probes before any benchmark run starts.
 * Fails closed immediately if No-op passes or Gold fails.
 * @param {{ runNoop: () => Promise<object>, runGold: () => Promise<object>, context?: string }} hooks - Async preflight hooks.
 * @returns {Promise<ReturnType<typeof verifyOraclePreflight>>} Passing preflight verdict.
 */
export async function runOraclePreflight({ runNoop, runGold, context = 'eval-preflight' }) {
  if (typeof runNoop !== 'function' || typeof runGold !== 'function') {
    throw new TypeError('runOraclePreflight requires both runNoop and runGold functions')
  }
  const noopOutcome = await runNoop()
  const goldOutcome = await runGold()
  return assertOraclePreflight({ noopOutcome, goldOutcome, context })
}

function validateTrialRecord(trial, index) {
  if (!trial || typeof trial !== 'object') {
    throw new TypeError(`Trial record at index ${String(index)} must be an object`)
  }
  if (typeof trial.case_id !== 'string' || trial.case_id.trim() === '') {
    throw new TypeError(`Trial record at index ${String(index)} requires non-empty string case_id`)
  }
  if (trial.outcome !== 0 && trial.outcome !== 1) {
    throw new RangeError(`Trial "${trial.case_id}" index ${String(index)} outcome must be strictly 0 or 1, got ${String(trial.outcome)}`)
  }
}

function caseSampleSigma(passCount, n) {
  if (n <= 1) return 0
  const p = passCount / n
  const sampleVariance = (n / (n - 1)) * p * (1 - p)
  return Math.sqrt(sampleVariance / n)
}

function computeCaseMetrics(caseId, group, k) {
  const n = group.length
  const c = group.filter(t => t.outcome === 1).length
  const coreRedline = group.some(t => t.coreRedline === true)
  const firstAttempts = group.filter(t => t.firstAttemptSucceeded === true).length
  const retryMaskedCount = group.filter(t => t.retryMasked === true).length
  const stepsList = group.map(t => (typeof t.steps === 'number' && Number.isFinite(t.steps) ? t.steps : 0))
  const tokenSum = group.reduce((acc, t) => acc + (typeof t.totalTokens === 'number' && Number.isFinite(t.totalTokens) ? t.totalTokens : 0), 0)
  return {
    case_id: caseId,
    coreRedline,
    n,
    c,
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

/**
 * Aggregate per-trial 0/1 outcomes into unbiased per-case & suite pass@k / pass^k statistics.
 * Enforces: non-empty trials, valid case_id, strict 0/1 outcome, expectedCaseIds match,
 * and minimum repeat >= minRepeat (default 3) per case.
 * @param {Array<object>} trials - Per-trial records with case_id and 0/1 outcome.
 * @param {{ expectedCaseIds?: string[], minRepeat?: number, k?: number }} [options] - Aggregation options.
 * @returns {{
 *   k: number,
 *   minRepeat: number,
 *   caseCount: number,
 *   totalTrials: number,
 *   meanPassRate: number,
 *   meanPassAtK: number,
 *   meanPassPowerK: number,
 *   pooledWithinCaseSigma: number,
 *   overallCi95: { mean: number, lower: number, upper: number, halfWidth: number },
 *   cases: Record<string, {
 *     case_id: string,
 *     coreRedline: boolean,
 *     n: number,
 *     c: number,
 *     passRate: number,
 *     passAtK: number,
 *     passPowerK: number,
 *     ci95: { mean: number, lower: number, upper: number, halfWidth: number },
 *     withinCaseSem: number,
 *     firstAttemptRate: number,
 *     retryMaskedCount: number,
 *     avgSteps: number,
 *     totalTokens: number,
 *   }>
 * }} Suite and per-case statistical summary.
 */
export function summarizeCaseTrials(trials, options = {}) {
  if (!Array.isArray(trials) || trials.length === 0) {
    throw new RangeError('summarizeCaseTrials requires a non-empty array of trial records')
  }
  const minRepeat = options.minRepeat ?? 3
  assertIntRange(minRepeat, 1, Number.MAX_SAFE_INTEGER, 'minRepeat')
  const k = options.k ?? minRepeat
  assertIntRange(k, 1, Number.MAX_SAFE_INTEGER, 'k')

  const byCase = new Map()
  for (let i = 0; i < trials.length; i += 1) {
    const trial = trials[i]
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

  const cases = {}
  const caseIds = [...byCase.keys()].sort((a, b) => a.localeCompare(b))
  for (const caseId of caseIds) {
    const group = byCase.get(caseId)
    if (group.length < minRepeat) {
      throw new RangeError(`Case "${caseId}" has ${String(group.length)} trials, below minRepeat=${String(minRepeat)}`)
    }
    cases[caseId] = computeCaseMetrics(caseId, group, k)
  }

  const caseList = Object.values(cases)
  const totalSuccess = caseList.reduce((sum, item) => sum + item.c, 0)
  const totalTrials = caseList.reduce((sum, item) => sum + item.n, 0)
  const meanPassRate = caseList.reduce((sum, item) => sum + item.passRate, 0) / caseList.length
  const meanPassAtK = caseList.reduce((sum, item) => sum + item.passAtK, 0) / caseList.length
  const meanPassPowerK = caseList.reduce((sum, item) => sum + item.passPowerK, 0) / caseList.length
  const pooledWithinCaseSigma = Math.sqrt(
    caseList.reduce((sum, item) => sum + item.withinCaseSem * item.withinCaseSem, 0) / (caseList.length * caseList.length),
  )

  return {
    k,
    minRepeat,
    caseCount: caseList.length,
    totalTrials,
    meanPassRate,
    meanPassAtK,
    meanPassPowerK,
    pooledWithinCaseSigma,
    overallCi95: wilsonInterval(totalSuccess, totalTrials),
    cases,
  }
}

/**
 * Enforce dual noise-floor control over score deltas across runs:
 * improvement is considered statistically distinguishable only when clearing BOTH
 * relative noise floor (minSigmaMultiplier * sigma) and minimum absolute delta.
 * @param {{ baselineMean: number, candidateMean: number, noiseSigma: number, minSigmaMultiplier?: number, minAbsoluteDelta?: number }} input - Comparison metrics.
 * @returns {{ delta: number, noiseSigma: number, requiredSigmaDelta: number, minAbsoluteDelta: number, passesSigmaGate: boolean, passesAbsGate: boolean, significantGain: boolean }} Noise-floor verdict.
 */
export function evaluateNoiseFloor({
  baselineMean,
  candidateMean,
  noiseSigma,
  minSigmaMultiplier = 2,
  minAbsoluteDelta = 0.05,
}) {
  for (const [name, val] of [['baselineMean', baselineMean], ['candidateMean', candidateMean], ['noiseSigma', noiseSigma]]) {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new TypeError(`${name} must be a finite number, got ${String(val)}`)
    }
  }
  if (noiseSigma < 0) throw new RangeError(`noiseSigma must be >= 0, got ${String(noiseSigma)}`)
  const delta = candidateMean - baselineMean
  const requiredSigmaDelta = minSigmaMultiplier * noiseSigma
  const passesSigmaGate = noiseSigma === 0 ? delta > 0 : delta >= requiredSigmaDelta
  const passesAbsGate = delta >= minAbsoluteDelta
  return {
    delta,
    noiseSigma,
    requiredSigmaDelta,
    minAbsoluteDelta,
    passesSigmaGate,
    passesAbsGate,
    significantGain: passesSigmaGate && passesAbsGate,
  }
}

function defaultCasePassed(entry) {
  if (typeof entry.pass === 'boolean') return entry.pass
  if (entry.outcome === 0 || entry.outcome === 1) return entry.outcome === 1
  if (typeof entry.passPowerK === 'number') return entry.passPowerK === 1
  if (typeof entry.passRate === 'number') return entry.passRate === 1
  throw new TypeError('Case summary must provide boolean pass, 0/1 outcome, or passPowerK/passRate')
}

/**
 * Evaluate conditional Negative Flip Rate (NFR) locking denominator STRICTLY to M_old = 1.
 * Enforces one-vote veto on core redline regressions (old=1 -> new=0) regardless of aggregate mean change.
 * @param {Record<string, object>} baselineCases - Baseline per-case results keyed by case_id.
 * @param {Record<string, object>} candidateCases - Candidate per-case results keyed by case_id.
 * @param {{ maxNfr?: number, vetoOnCoreFlip?: boolean }} [options] - Gate thresholds.
 * @returns {{
 *   pass: boolean,
 *   coreVeto: boolean,
 *   nfrExceeded: boolean,
 *   denominatorMOld: number,
 *   negativeFlipCount: number,
 *   conditionalNfr: number,
 *   maxNfr: number,
 *   negativeFlips: string[],
 *   coreRedlineFlips: string[],
 *   positiveFlips: string[],
 *   aggregateBaselineRate: number,
 *   aggregateCandidateRate: number,
 *   aggregateDelta: number,
 * }} Conditional NFR gate verdict.
 */
export function evaluateConditionalNfr(baselineCases, candidateCases, options = {}) {
  if (!baselineCases || typeof baselineCases !== 'object' || !candidateCases || typeof candidateCases !== 'object') {
    throw new TypeError('evaluateConditionalNfr requires baselineCases and candidateCases objects')
  }
  const baseIds = Object.keys(baselineCases).sort((a, b) => a.localeCompare(b))
  const candIds = Object.keys(candidateCases).sort((a, b) => a.localeCompare(b))
  if (baseIds.length === 0) throw new RangeError('baselineCases must contain at least one case_id')
  const missingInCand = baseIds.filter(id => !(id in candidateCases))
  const extraInCand = candIds.filter(id => !(id in baselineCases))
  if (missingInCand.length > 0 || extraInCand.length > 0) {
    throw new Error(`NFR case set mismatch: missing=[${missingInCand.join(',')}] unexpected=[${extraInCand.join(',')}]`)
  }

  const maxNfr = options.maxNfr ?? 0.05
  const vetoOnCoreFlip = options.vetoOnCoreFlip ?? true

  let oldSum = 0
  let newSum = 0
  const mOldPassedIds = []
  const negativeFlips = []
  const coreRedlineFlips = []
  const positiveFlips = []

  for (const id of baseIds) {
    const oldEntry = baselineCases[id]
    const newEntry = candidateCases[id]
    const oldPass = defaultCasePassed(oldEntry)
    const newPass = defaultCasePassed(newEntry)
    const coreRedline = Boolean(oldEntry.coreRedline || newEntry.coreRedline)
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
 * @param {object} config - Runner configuration to validate.
 * @param {{ minRepeat?: number, requireTriplet?: boolean }} [options] - Audit options.
 * @returns {{ ok: boolean, errors: string[] }} Static config audit verdict.
 */
export function validateEvalConfig(config, options = {}) {
  const errors = []
  const minRepeat = options.minRepeat ?? 3
  const requireTriplet = options.requireTriplet ?? true

  if (!config || typeof config !== 'object') {
    return { ok: false, errors: ['eval config must be an object'] }
  }
  if (config.cache !== false) {
    errors.push(`eval cache must be explicitly disabled (cache: false), got ${String(config.cache)}`)
  }
  if (typeof config.repeat !== 'number' || !Number.isInteger(config.repeat) || config.repeat < minRepeat) {
    errors.push(`eval repeat must be integer >= ${String(minRepeat)}, got ${String(config.repeat)}`)
  }
  if (config.isolatedWorkspace !== true) {
    errors.push('isolatedWorkspace must be explicitly true (shared workspace forbidden)')
  }
  if (typeof config.workspaceDir === 'string' && config.workspaceDir.includes('rehearsal-workspace')) {
    errors.push(`workspaceDir must not point to shared mutable rehearsal-workspace (${config.workspaceDir})`)
  }
  if (requireTriplet) {
    for (const key of TRIPLET_KEYS) {
      const value = config.triplet?.[key]
      if (typeof value !== 'string' || value.trim() === '') {
        errors.push(`missing required version-lock triplet field: ${key}`)
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

/**
 * Validate a persisted eval run report before baseline acceptance or conditional NFR comparison.
 * @param {object} report - Persisted eval report JSON object.
 * @returns {{ ok: boolean, errors: string[] }} Report audit verdict.
 */
export function validateEvalReportTriplet(report) {
  if (!report || typeof report !== 'object') {
    return { ok: false, errors: ['report must be an object'] }
  }
  const configAudit = validateEvalConfig(report.config ?? {
    cache: report.cache,
    repeat: report.repeat,
    isolatedWorkspace: report.isolatedWorkspace,
    triplet: report.triplet,
  })
  const errors = [...configAudit.errors]
  if (report.triplet !== undefined) {
    for (const key of TRIPLET_KEYS) {
      const value = report.triplet?.[key]
      if (typeof value !== 'string' || value.trim() === '') {
        errors.push(`report.triplet missing required version-lock field: ${key}`)
      } else if (report.config?.triplet?.[key] !== undefined && report.config.triplet[key] !== value) {
        errors.push(`report.triplet.${key} mismatches report.config.triplet.${key}`)
      }
    }
  } else if (report.config !== undefined) {
    errors.push('report.triplet is required at top level')
  }
  if (!report.preflight || report.preflight.ok !== true) {
    errors.push('report.preflight.ok must be true')
  }
  if (!Array.isArray(report.trials) || report.trials.length === 0) {
    errors.push('report.trials must be a non-empty array of raw per-trial records')
  } else {
    for (let i = 0; i < report.trials.length; i += 1) {
      try {
        validateTrialRecord(report.trials[i], i)
      } catch (error) {
        errors.push(error.message)
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

/**
 * Compute deterministic SHA-256 hex digest of canonical JSON or UTF-8 string payloads
 * for triplet eval_dataset_sha version locking.
 * @param {unknown} payload - String or JSON-serializable dataset payload.
 * @returns {string} 64-char hex digest.
 */
export function computeDatasetSha256(payload) {
  const normalized = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return createHash('sha256').update(normalized, 'utf8').digest('hex')
}
