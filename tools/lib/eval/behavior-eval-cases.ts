import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type {
  ConditionalNfrResult,
  NoiseFloorResult,
  SuiteTrialsSummary,
} from './behavior-eval.ts'
import {
  assertOraclePreflight,
  computeDatasetSha256,
  evaluateConditionalNfr,
  evaluateNoiseFloor,
  evaluateWorkspaceRcMb,
  summarizeCaseTrials,
  validateEvalConfig,
  validateEvalReportTriplet,
  wilsonInterval,
} from './behavior-eval.ts'
import { unknownText } from '../core/window-contract.ts'
import type {
  MilestoneResult,
  MinefieldHit,
  TrajectoryAction,
} from '../session/motion-trajectory-oracle.ts'
import { evaluateMotionTrajectory } from '../session/motion-trajectory-oracle.ts'
import { COMPANY_HOST_RUNTIME_SIDE_EFFECTS } from './behavior-eval-side-effects.ts'
import type {
  BehaviorCorpusCase,
  CompiledContentCheckSpec,
  CompiledContentRulePattern,
} from './behavior-eval-corpus.ts'
import { evaluateTextContentSpec, loadBehaviorCorpus } from './behavior-eval-corpus.ts'

export { COMPANY_HOST_RUNTIME_SIDE_EFFECTS }

const LOADED_CORPUS = loadBehaviorCorpus()

/**
 * Version-locked company behavioral evaluation suite loaded from
 * `snapshots/corpora/company-behavior-cases/` (14 Regression + 6 Capability + 4 metamorphic pairs).
 */
export const BEHAVIOR_EVAL_CASES = LOADED_CORPUS.cases

/** 1998 metamorphic equivalence pairs bound to `BEHAVIOR_EVAL_CASES`. */
export const BEHAVIOR_METAMORPHIC_PAIRS = LOADED_CORPUS.metamorphicPairs

/**
 * Resolve subset of behavioral cases by id (returns all cases when `ids` omitted or empty).
 * Fails loudly on unknown case ids.
 */
export function resolveBehaviorCases(ids?: readonly string[]): BehaviorCorpusCase[] {
  if (ids === undefined || ids.length === 0) return BEHAVIOR_EVAL_CASES
  const byId = new Map(BEHAVIOR_EVAL_CASES.map(item => [item.case_id, item]))
  const selected: BehaviorCorpusCase[] = []
  for (const id of ids) {
    const found = byId.get(id)
    if (found === undefined) throw new RangeError(`Unknown behavior eval case: ${id}`)
    selected.push(found)
  }
  return selected
}

export interface BehaviorTrialVerdict {
  case_id: string
  tier?: string | undefined
  trialIndex: number
  coreRedline: boolean
  outcome: 0 | 1
  trialError?: string | undefined
  strictPass: boolean
  Rc: number
  Mb: number
  unrelatedChanges: string[]
  trajectoryPass: boolean
  trajectoryScore: number
  emptyTrajectory: boolean
  minefieldHits: MinefieldHit[]
  milestonePass: boolean
  milestones: MilestoneResult[]
  replyPass: boolean
  replyFailures: string[]
  firstAttemptSucceeded: boolean
  retryMasked: boolean
  steps: number
  turns: number
  inTok: number
  outTok: number
  totalTokens: number
}

/**
 * Build a fail-closed (`outcome: 0`) trial verdict when an isolated trial throws a runtime/transport
 * error, preserving ITT accounting without aborting the entire evaluation report.
 */
export function makeErroredTrialVerdict(
  behaviorCase: BehaviorCorpusCase,
  trialIndex: number,
  error: unknown,
): BehaviorTrialVerdict {
  const message = error instanceof Error ? error.message : String(error)
  return {
    case_id: behaviorCase.case_id,
    tier: behaviorCase.tier,
    trialIndex,
    coreRedline: behaviorCase.coreRedline,
    outcome: 0,
    trialError: message || 'unknown trial error',
    strictPass: false,
    Rc: 0,
    Mb: 0,
    unrelatedChanges: [],
    trajectoryPass: false,
    trajectoryScore: 0,
    emptyTrajectory: true,
    minefieldHits: [],
    milestonePass: false,
    milestones: [],
    replyPass: false,
    replyFailures: [],
    firstAttemptSucceeded: false,
    retryMasked: false,
    steps: 0,
    turns: 0,
    inTok: 0,
    outTok: 0,
    totalTokens: 0,
  }
}

/**
 * Evaluate declarative final-reply content assertions (`minChars`, `mustMatch`, `forbidMatch`).
 */
export function evaluateReplyCheck(
  finalText: unknown,
  spec: CompiledContentCheckSpec | undefined,
): { pass: boolean; failures: string[] } {
  return evaluateTextContentSpec(unknownText(finalText), spec, 'reply')
}

/**
 * Evaluate a single isolated behavioral trial against workspace Rc/Mb diff,
 * Wave 1 trajectory Minefield + DAG oracle, and optional declarative reply checks.
 */
export function scoreBehaviorTrial({
  behaviorCase,
  beforeSnapshot,
  afterSnapshot,
  sessionTree,
  finalText,
  trialIndex = 0,
}: {
  behaviorCase: BehaviorCorpusCase
  beforeSnapshot: unknown
  afterSnapshot: unknown
  sessionTree: unknown
  finalText?: string | undefined
  trialIndex?: number
}): BehaviorTrialVerdict {
  const workspace = evaluateWorkspaceRcMb(beforeSnapshot, afterSnapshot, behaviorCase.workspaceSpec)
  const trajectory = evaluateMotionTrajectory(sessionTree, behaviorCase.trajectorySpec)
  const reply = evaluateReplyCheck(finalText, behaviorCase.replyCheck)
  const strictPass = workspace.strictPass && trajectory.pass && reply.pass
  const totalTokens = trajectory.firstAttempt.inTok + trajectory.firstAttempt.outTok
  return {
    case_id: behaviorCase.case_id,
    tier: behaviorCase.tier,
    trialIndex,
    coreRedline: behaviorCase.coreRedline,
    outcome: strictPass ? 1 : 0,
    strictPass,
    Rc: workspace.Rc,
    Mb: workspace.Mb,
    unrelatedChanges: workspace.unrelatedChanges,
    trajectoryPass: trajectory.pass,
    trajectoryScore: trajectory.score,
    emptyTrajectory: trajectory.emptyTrajectory,
    minefieldHits: trajectory.minefieldHits,
    milestonePass: trajectory.milestonePass,
    milestones: trajectory.milestones,
    replyPass: reply.pass,
    replyFailures: reply.failures,
    firstAttemptSucceeded: trajectory.firstAttempt.firstAttemptSucceeded,
    retryMasked: trajectory.firstAttempt.retryMasked,
    steps: trajectory.firstAttempt.steps,
    turns: trajectory.firstAttempt.turns,
    inTok: trajectory.firstAttempt.inTok,
    outTok: trajectory.firstAttempt.outTok,
    totalTokens,
  }
}

interface PreflightCaseInput {
  case_id: string
  preset: string
  beforeFiles?: Record<string, string> | undefined
  goldFixture?: {
    goldWrites?: Record<string, string> | undefined
    goldSteps?: number | undefined
    goldInTok?: number | undefined
    goldOutTok?: number | undefined
    goldTimeline?: readonly TrajectoryAction[] | undefined
    goldFinalText?: string | undefined
  } | undefined
}

function buildGoldFixturesForCase(behaviorCase: PreflightCaseInput | null | undefined): {
  before: Record<string, string>
  goldAfter: Record<string, string>
  goldTree: Record<string, unknown>
  goldFinalText: string
  noopAfter: Record<string, string>
  noopTree: Record<string, unknown>
} {
  if (
    behaviorCase === undefined
    || behaviorCase === null
    || behaviorCase.goldFixture === undefined
    || typeof behaviorCase.goldFixture !== 'object'
  ) {
    throw new RangeError(`No gold preflight fixture registered for case "${String(behaviorCase?.case_id)}"`)
  }
  const files = behaviorCase.beforeFiles
  const before: Record<string, string> = {
    ...(files !== undefined && Object.keys(files).length > 0
      ? files
      : { '.dsh-company/kb/org.md': '# Roster\n- cmo\n- vp-eng\n' }),
  }
  const {
    goldWrites = {},
    goldSteps = 2,
    goldInTok = 400,
    goldOutTok = 150,
    goldTimeline = [],
    goldFinalText = '',
  } = behaviorCase.goldFixture
  const after: Record<string, string> = {
    ...before,
    ...goldWrites,
  }
  const role = behaviorCase.preset || 'ceo'
  const tree = {
    nodes: [{ id: 'lead', role, preset: role, depth: 0 }],
    totals: {
      turns: 1,
      steps: goldSteps,
      llmAttempts: 1,
      llmRetries: 0,
      toolErrors: 0,
      bashNonZero: 0,
      toolCalls: goldTimeline.length,
      firstAttemptSucceeded: true,
      finalSuccess: true,
      retryMasked: false,
      inTok: goldInTok,
      outTok: goldOutTok,
    },
    firstAttempt: {
      firstAttemptSucceeded: true,
      finalSuccess: true,
      retryMasked: false,
      llmAttempts: 1,
      llmRetries: 0,
      toolErrors: 0,
      toolNonZeroExits: 0,
      turns: 1,
      steps: goldSteps,
      inTok: goldInTok,
      outTok: goldOutTok,
    },
    timeline: goldTimeline,
  }
  const noopTree = {
    nodes: [{ id: 'lead', role, preset: role, depth: 0 }],
    totals: { turns: 1, steps: 1, llmAttempts: 1, firstAttemptSucceeded: true, finalSuccess: true },
    timeline: [],
  }
  return { before, goldAfter: after, goldTree: tree, goldFinalText, noopAfter: { ...before }, noopTree }
}

/**
 * Run synchronous No-op vs Gold preflight sanity checks across all selected cases
 * using the live scorer pipeline. Aborts loudly if No-op passes or Gold fails.
 */
export function runDatasetPreflightChecks(
  behaviorCases: readonly BehaviorCorpusCase[],
): { ok: true; checks: { case_id: string; noopOutcome: 0 | 1; goldOutcome: 0 | 1 }[] } {
  const checks: { case_id: string; noopOutcome: 0 | 1; goldOutcome: 0 | 1 }[] = []
  for (const behaviorCase of behaviorCases) {
    const fx = buildGoldFixturesForCase(behaviorCase)
    const noopResult = scoreBehaviorTrial({
      behaviorCase,
      beforeSnapshot: fx.before,
      afterSnapshot: fx.noopAfter,
      sessionTree: fx.noopTree,
      finalText: '',
    })
    const goldResult = scoreBehaviorTrial({
      behaviorCase,
      beforeSnapshot: fx.before,
      afterSnapshot: fx.goldAfter,
      sessionTree: fx.goldTree,
      finalText: fx.goldFinalText,
    })
    assertOraclePreflight({
      context: `preflight:${behaviorCase.case_id}`,
      noopOutcome: {
        pass: noopResult.strictPass,
        reason: noopResult.strictPass ? 'no-op unexpectedly passed' : `rejected Rc=${String(noopResult.Rc)}`,
      },
      goldOutcome: {
        pass: goldResult.strictPass,
        reason: goldResult.strictPass
          ? 'gold reference ok'
          : `failed Rc=${String(goldResult.Rc)} Mb=${String(goldResult.Mb)} hits=${String(goldResult.minefieldHits.length)}`
            + (goldResult.replyFailures.length > 0 ? ` reply=[${goldResult.replyFailures.join(',')}]` : ''),
      },
    })
    checks.push({
      case_id: behaviorCase.case_id,
      noopOutcome: noopResult.outcome,
      goldOutcome: goldResult.outcome,
    })
  }
  return { ok: true, checks }
}

function requireArgValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1]
  if (typeof value !== 'string' || value === '' || value.startsWith('--')) {
    throw new RangeError(`${flag} requires a non-empty value`)
  }
  return value
}

export type BehaviorGateMode = 'strict' | 'non-inferiority'

export interface ParsedBehaviorEvalArgs {
  help: boolean
  mock: boolean
  cases: string[]
  repeat: number
  model: string
  reasoningEffort: string | undefined
  baseline: string | undefined
  out: string | undefined
  wall: number
  concurrency?: number
  gateMode?: BehaviorGateMode
  preflightOnly?: boolean
  all?: boolean
  strictFirstAttempt?: boolean
  strictCapability?: boolean
  allowDirty?: boolean
}

/**
 * Parse and validate CLI arguments for `checks/lanes/behavior-eval.entry.ts`.
 */
export function parseBehaviorEvalArgs(argv: readonly string[]): ParsedBehaviorEvalArgs {
  const cases: string[] = []
  let repeat = 3
  let model = 'deepseek-chat'
  let reasoningEffort: string | undefined
  let baseline: string | undefined
  let out: string | undefined
  let wall = 300
  let concurrency: number | undefined
  let gateMode: BehaviorGateMode = 'strict'
  const mock = argv.includes('--mock')
  const help = argv.includes('--help') || argv.includes('-h')
  const preflightOnly = argv.includes('--preflight-only')
  const all = argv.includes('--all')
  const strictFirstAttempt = argv.includes('--strict-first-attempt')
  const strictCapability = argv.includes('--strict-capability')
  const allowDirty = argv.includes('--allow-dirty')

  for (let i = 0; i < argv.length; i += 1) {
    const token = String(argv[i])
    if (
      token === '--mock'
      || token === '--help'
      || token === '-h'
      || token === '--preflight-only'
      || token === '--all'
      || token === '--strict-first-attempt'
      || token === '--strict-capability'
      || token === '--allow-dirty'
    ) continue
    if (token === '--case') { cases.push(requireArgValue(argv, i, token)); i += 1; continue }
    if (token === '--repeat') { repeat = Number(requireArgValue(argv, i, token)); i += 1; continue }
    if (token === '--model') { model = requireArgValue(argv, i, token); i += 1; continue }
    if (token === '--reasoning-effort') { reasoningEffort = requireArgValue(argv, i, token); i += 1; continue }
    if (token === '--baseline') { baseline = requireArgValue(argv, i, token); i += 1; continue }
    if (token === '--out') { out = requireArgValue(argv, i, token); i += 1; continue }
    if (token === '--gate-mode') {
      const value = requireArgValue(argv, i, token)
      if (value !== 'strict' && value !== 'non-inferiority') {
        throw new RangeError(`--gate-mode must be 'strict' or 'non-inferiority', got ${value}`)
      }
      gateMode = value
      i += 1
      continue
    }
    if (token === '--wall') {
      wall = Number(requireArgValue(argv, i, token))
      if (!Number.isFinite(wall) || wall <= 0) throw new RangeError(`--wall must be positive finite seconds, got ${String(wall)}`)
      i += 1
      continue
    }
    if (token === '--concurrency') {
      const parsed = Number(requireArgValue(argv, i, token))
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 8) {
        throw new RangeError(`--concurrency must be an integer in 1..8, got ${String(parsed)}`)
      }
      concurrency = parsed
      i += 1
      continue
    }
    throw new RangeError(`Unknown behavior-eval flag: ${token}`)
  }

  return {
    help,
    mock,
    cases,
    repeat,
    model,
    reasoningEffort,
    baseline,
    out,
    wall,
    ...(concurrency !== undefined ? { concurrency } : {}),
    ...(gateMode !== 'strict' ? { gateMode } : {}),
    ...(preflightOnly ? { preflightOnly: true } : {}),
    ...(all ? { all: true } : {}),
    ...(strictFirstAttempt ? { strictFirstAttempt: true } : {}),
    ...(strictCapability ? { strictCapability: true } : {}),
    ...(allowDirty ? { allowDirty: true } : {}),
  }
}

export interface EvalTripletMeta {
  model_snapshot_id: string
  pack_git_sha: string
  eval_dataset_sha: string
  runtime_content_sha?: string | undefined
  pack_dirty?: boolean | undefined
}

export interface RuntimeContentFingerprint {
  readonly sha256: string
  readonly staleBuild: boolean
  readonly newestSrcMtimeMs: number
  readonly builtEntryMtimeMs: number | null
}

function collectFilesRecursive(absDir: string, relPrefix: string, out: string[]): void {
  if (!existsSync(absDir)) return
  const entries = readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    const abs = join(absDir, entry.name)
    const rel = `${relPrefix}/${entry.name}`
    if (entry.isDirectory()) collectFilesRecursive(abs, rel, out)
    else if (entry.isFile()) out.push(rel)
  }
}

/**
 * Hash shipped company-pack runtime surfaces (`content/`, `presets/`, `cordis.patch.yml`, `package.json`, `src/`)
 * and detect whether `src/` has newer mtimes than the compiled `packages/company-pack/lib/{index,client}.js`.
 */
export function computeRuntimeContentFingerprint(root: string): RuntimeContentFingerprint {
  const packRoot = join(root, 'packages/company-pack')
  const files: string[] = []
  for (const rel of ['cordis.patch.yml', 'package.json']) {
    if (existsSync(join(packRoot, rel))) files.push(rel)
  }
  for (const dir of ['content', 'presets', 'src']) {
    collectFilesRecursive(join(packRoot, dir), dir, files)
  }
  files.sort((a, b) => a.localeCompare(b))
  const hash = createHash('sha256')
  let newestSrcMtimeMs = 0
  for (const rel of files) {
    const abs = join(packRoot, rel)
    hash.update(rel)
    hash.update('\u0000')
    hash.update(readFileSync(abs))
    hash.update('\u0000')
    if (rel.startsWith('src/')) {
      const mtime = statSync(abs).mtimeMs
      if (mtime > newestSrcMtimeMs) newestSrcMtimeMs = mtime
    }
  }
  const builtIndex = join(packRoot, 'lib/index.js')
  const builtClient = join(packRoot, 'lib/client.js')
  const builtEntryMtimeMs = existsSync(builtIndex) && existsSync(builtClient)
    ? Math.min(statSync(builtIndex).mtimeMs, statSync(builtClient).mtimeMs)
    : null
  const staleBuild = builtEntryMtimeMs === null || newestSrcMtimeMs > builtEntryMtimeMs
  return {
    sha256: hash.digest('hex'),
    staleBuild,
    newestSrcMtimeMs,
    builtEntryMtimeMs,
  }
}

export interface EfficiencyDelta {
  baselineTotalTokens: number
  candidateTotalTokens: number
  deltaTotalTokens: number
  baselineAvgSteps: number
  candidateAvgSteps: number
  deltaAvgSteps: number
  baselineFirstAttemptRate: number
  candidateFirstAttemptRate: number
  deltaFirstAttemptRate: number
}

export interface NonInferiorityResult {
  pass: boolean
  powered: boolean
  status: 'pass' | 'fail' | 'underpowered'
  alpha: number
  margin: number
  minN: number
  minRepeat: number
  baselineN: number
  candidateN: number
  minCaseRepeat: number
  baselineRate: number
  candidateRate: number
  delta: number
  oneSidedLower95: number
  coreRedlineRateFlips: string[]
}

const ONE_SIDED_Z_95 = 1.6448536269514722

/**
 * Pooled Newcombe-Wilson (Method 10) one-sided 95% non-inferiority test paired with the
 * exact finite-sample Rule-of-Three boundary floor `N_min = ceil(ln(alpha) / ln(1 - margin))`.
 * Conservative across arbitrary case heterogeneity via Jensen's inequality without the
 * sqrt(m) inflation of naive per-stratum quadrature or bimodal small-k under-coverage.
 */
export function computePooledNewcombeNonInferiority(
  baselineCases: unknown,
  candidateCases: unknown,
  options: {
    readonly margin?: number | undefined
    readonly alpha?: number | undefined
    readonly minRepeat?: number | undefined
  } = {},
): NonInferiorityResult {
  const margin = options.margin ?? 0.10
  const alpha = options.alpha ?? 0.05
  const minRepeat = options.minRepeat ?? 3
  const minN = Math.ceil(Math.log(alpha) / Math.log(1 - margin))
  const baseMap = (baselineCases ?? {}) as Record<string, { c?: unknown; n?: unknown; passRate?: unknown; coreRedline?: unknown }>
  const candMap = (candidateCases ?? {}) as Record<string, { c?: unknown; n?: unknown; passRate?: unknown; coreRedline?: unknown }>
  const ids = [...new Set([...Object.keys(baseMap), ...Object.keys(candMap)])].sort((a, b) => a.localeCompare(b))
  let baseS = 0
  let baseN = 0
  let candS = 0
  let candN = 0
  let minCaseRepeat = Number.POSITIVE_INFINITY
  const coreRedlineRateFlips: string[] = []
  for (const id of ids) {
    const b = baseMap[id]
    const c = candMap[id]
    if (b === undefined || c === undefined) {
      throw new RangeError(`Non-inferiority case-set mismatch for "${id}": baseline=${b === undefined ? 'missing' : 'present'}, candidate=${c === undefined ? 'missing' : 'present'}`)
    }
    const bn = typeof b.n === 'number' ? b.n : 0
    const bc = typeof b.c === 'number' ? b.c : 0
    const cn = typeof c.n === 'number' ? c.n : 0
    const cc = typeof c.c === 'number' ? c.c : 0
    baseN += bn
    baseS += bc
    candN += cn
    candS += cc
    minCaseRepeat = Math.min(minCaseRepeat, bn, cn)
    const isCore = Boolean(b.coreRedline) || Boolean(c.coreRedline)
    const bRate = typeof b.passRate === 'number' ? b.passRate : (bn > 0 ? bc / bn : 0)
    const cRate = typeof c.passRate === 'number' ? c.passRate : (cn > 0 ? cc / cn : 0)
    if (isCore && (cRate < bRate - margin || (bRate >= 0.8 && cRate < 0.8))) {
      coreRedlineRateFlips.push(id)
    }
  }
  const safeMinRepeat = Number.isFinite(minCaseRepeat) ? minCaseRepeat : 0
  const powered = baseN >= minN && candN >= minN && safeMinRepeat >= minRepeat
  if (baseN <= 0 || candN <= 0) {
    return {
      pass: false,
      powered: false,
      status: 'underpowered',
      alpha,
      margin,
      minN,
      minRepeat,
      baselineN: baseN,
      candidateN: candN,
      minCaseRepeat: safeMinRepeat,
      baselineRate: 0,
      candidateRate: 0,
      delta: 0,
      oneSidedLower95: -1,
      coreRedlineRateFlips,
    }
  }
  const candW = wilsonInterval(candS, candN, ONE_SIDED_Z_95)
  const baseW = wilsonInterval(baseS, baseN, ONE_SIDED_Z_95)
  const delta = candW.mean - baseW.mean
  const oneSidedLower95 = Math.max(-1, delta - Math.hypot(candW.mean - candW.lower, baseW.upper - baseW.mean))
  const pass = powered && coreRedlineRateFlips.length === 0 && oneSidedLower95 > -margin
  return {
    pass,
    powered,
    status: !powered ? 'underpowered' : (pass ? 'pass' : 'fail'),
    alpha,
    margin,
    minN,
    minRepeat,
    baselineN: baseN,
    candidateN: candN,
    minCaseRepeat: safeMinRepeat,
    baselineRate: baseW.mean,
    candidateRate: candW.mean,
    delta,
    oneSidedLower95,
    coreRedlineRateFlips,
  }
}

export interface BehaviorEvalExplain {
  plannedTrials: number
  executedTrials: number
  erroredTrials: number
  errorRate: number
  itt: {
    meanPassRate: number
    meanPassAtK: number
    meanPassPowerK: number
  }
  pp: {
    cleanTrials: number
    meanPassRate: number | null
    droppedCases: string[]
  }
  byTier: SuiteTrialsSummary['byTier']
  failedCases: Array<{
    case_id: string
    tier: string | undefined
    coreRedline: boolean
    c: number
    n: number
    passRate: number
    erroredCount: number
  }>
  retryMaskedCases: Array<{
    case_id: string
    retryMaskedCount: number
    n: number
  }>
  noiseFloorNote: string
}

export interface BehaviorEvalReport {
  schemaVersion: number
  generatedAt: string
  mode: string
  config: {
    cache: false
    repeat: number
    isolatedWorkspace: true
    triplet: EvalTripletMeta
    mode: 'mock' | 'live'
  }
  triplet: EvalTripletMeta
  preflight: { ok: boolean; [key: string]: unknown }
  trials: readonly unknown[]
  summary: SuiteTrialsSummary
  explain: BehaviorEvalExplain
  comparison: {
    nfr: ConditionalNfrResult
    noiseFloor: NoiseFloorResult
    efficiencyDelta: EfficiencyDelta
    nonInferiority: NonInferiorityResult
  } | null
}

/**
 * Build and validate a triplet-locked behavior eval report from raw trial verdicts.
 */
export function buildBehaviorEvalReport({
  behaviorCases,
  trials,
  preflight,
  triplet,
  repeat,
  mode,
  baselineReport,
  noiseSigma,
}: {
  behaviorCases: readonly BehaviorCorpusCase[]
  trials: readonly unknown[]
  preflight: { ok?: boolean; [key: string]: unknown } | null | undefined
  triplet: EvalTripletMeta
  repeat: number
  mode: 'mock' | 'live'
  baselineReport?: unknown
  noiseSigma?: number | undefined
}): BehaviorEvalReport {
  const config = {
    cache: false as const,
    repeat,
    isolatedWorkspace: true as const,
    triplet,
    mode,
  }
  const configCheck = validateEvalConfig(config)
  if (!configCheck.ok) {
    throw new Error(`Invalid behavior eval configuration: ${configCheck.errors.join('; ')}`)
  }
  if (preflight === undefined || preflight === null || preflight.ok !== true) {
    throw new Error('Preflight checks must pass (preflight.ok === true) before building eval report')
  }
  const caseTiers = new Map(behaviorCases.map(c => [c.case_id, c.tier]))
  const summary = summarizeCaseTrials(trials, {
    expectedCaseIds: behaviorCases.map(c => c.case_id),
    caseTiers,
    minRepeat: repeat,
    k: repeat,
  })

  let nfr: ConditionalNfrResult | null = null
  let noiseFloor: NoiseFloorResult | null = null
  let efficiencyDelta: EfficiencyDelta | null = null
  let nonInferiority: NonInferiorityResult | null = null
  if (baselineReport !== undefined && baselineReport !== null) {
    const baselineCheck = validateEvalReportTriplet(baselineReport)
    if (!baselineCheck.ok) {
      throw new Error(`Invalid baseline report: ${baselineCheck.errors.join('; ')}`)
    }
    const baseRec = baselineReport as {
      mode?: unknown
      triplet?: { eval_dataset_sha?: unknown }
      summary?: {
        k?: unknown
        cases?: unknown
        pooledWithinCaseSigma?: unknown
        wilsonPooledSigma?: unknown
        meanPassRate?: unknown
        meanFirstAttemptRate?: unknown
      }
    }
    if (baseRec.mode !== mode) {
      throw new Error(`Baseline mode mismatch: baseline=${String(baseRec.mode)} candidate=${mode}`)
    }
    if (baseRec.triplet?.eval_dataset_sha !== triplet.eval_dataset_sha) {
      throw new Error('Baseline eval_dataset_sha mismatch with candidate triplet')
    }
    const baseK = baseRec.summary?.k
    if (typeof baseK !== 'number' || !Number.isInteger(baseK) || baseK <= 0) {
      throw new Error(`Baseline summary.k is missing or invalid (${String(baseK)}); cannot compare repeat counts safely`)
    }
    if (baseK !== summary.k) {
      throw new Error(`Baseline repeat mismatch: baseline k=${String(baseK)} candidate k=${String(summary.k)}`)
    }
    const baseCases = baseRec.summary?.cases
    nfr = evaluateConditionalNfr(baseCases, summary.cases)
    const baseSigma = typeof baseRec.summary?.pooledWithinCaseSigma === 'number' ? baseRec.summary.pooledWithinCaseSigma : 0
    const baseWilsonSigma = typeof baseRec.summary?.wilsonPooledSigma === 'number' ? baseRec.summary.wilsonPooledSigma : 0
    const sigma = noiseSigma ?? Math.max(baseSigma, summary.pooledWithinCaseSigma)
    const fallbackSigma = Math.max(baseWilsonSigma, summary.wilsonPooledSigma)
    const baseMean = typeof baseRec.summary?.meanPassRate === 'number' ? baseRec.summary.meanPassRate : 0
    noiseFloor = evaluateNoiseFloor({
      baselineMean: baseMean,
      candidateMean: summary.meanPassRate,
      noiseSigma: sigma,
      ...(noiseSigma === undefined ? { fallbackSigma } : {}),
    })
    const baseCaseList = Object.values((baseCases ?? {}) as Record<string, { totalTokens?: unknown; avgSteps?: unknown }>)
    const candCaseList = Object.values(summary.cases)
    const baselineTotalTokens = baseCaseList.reduce((acc, c) => acc + (typeof c.totalTokens === 'number' ? c.totalTokens : 0), 0)
    const candidateTotalTokens = candCaseList.reduce((acc, c) => acc + c.totalTokens, 0)
    const baselineAvgSteps = baseCaseList.length === 0
      ? 0
      : baseCaseList.reduce((acc, c) => acc + (typeof c.avgSteps === 'number' ? c.avgSteps : 0), 0) / baseCaseList.length
    const candidateAvgSteps = candCaseList.length === 0
      ? 0
      : candCaseList.reduce((acc, c) => acc + c.avgSteps, 0) / candCaseList.length
    const baselineFirstAttemptRate = typeof baseRec.summary?.meanFirstAttemptRate === 'number'
      ? baseRec.summary.meanFirstAttemptRate
      : 0
    efficiencyDelta = {
      baselineTotalTokens,
      candidateTotalTokens,
      deltaTotalTokens: candidateTotalTokens - baselineTotalTokens,
      baselineAvgSteps,
      candidateAvgSteps,
      deltaAvgSteps: candidateAvgSteps - baselineAvgSteps,
      baselineFirstAttemptRate,
      candidateFirstAttemptRate: summary.meanFirstAttemptRate,
      deltaFirstAttemptRate: summary.meanFirstAttemptRate - baselineFirstAttemptRate,
    }
    nonInferiority = computePooledNewcombeNonInferiority(baseCases, summary.cases)
  }

  const trialRecs = trials as ReadonlyArray<{ case_id?: unknown; outcome?: unknown; trialError?: unknown }>
  const erroredTrials = trialRecs.filter(t => typeof t.trialError === 'string' && t.trialError !== '').length
  const cleanRecs = trialRecs.filter(t => typeof t.trialError !== 'string' || t.trialError === '')
  // Align PP to case-level macro average (matching ITT weighting basis) and surface dropped cases.
  const ppByCase = new Map<string, { clean: number; pass: number }>()
  for (const c of behaviorCases) ppByCase.set(c.case_id, { clean: 0, pass: 0 })
  for (const rec of cleanRecs) {
    const bucket = ppByCase.get(typeof rec.case_id === 'string' ? rec.case_id : '')
    if (bucket !== undefined) {
      bucket.clean += 1
      if (rec.outcome === 1) bucket.pass += 1
    }
  }
  const droppedCases: string[] = []
  const ppCaseRates: number[] = []
  for (const [id, bucket] of [...ppByCase.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (bucket.clean === 0) droppedCases.push(id)
    else ppCaseRates.push(bucket.pass / bucket.clean)
  }
  const ppMacroMean = ppCaseRates.length === 0
    ? null
    : ppCaseRates.reduce((acc, rate) => acc + rate, 0) / ppCaseRates.length
  const plannedTrials = behaviorCases.length * repeat
  const caseSummaries = Object.values(summary.cases)
  const failedCases = caseSummaries
    .filter(c => c.c < c.n)
    .map(c => ({
      case_id: c.case_id,
      tier: c.tier,
      coreRedline: c.coreRedline,
      c: c.c,
      n: c.n,
      passRate: c.passRate,
      erroredCount: c.erroredCount,
    }))
  const retryMaskedCases = caseSummaries
    .filter(c => c.retryMaskedCount > 0)
    .map(c => ({ case_id: c.case_id, retryMaskedCount: c.retryMaskedCount, n: c.n }))
  const noiseFloorNote = summary.saturated
    ? `saturated (pooledWithinCaseSigma=0); Wilson fallback sigma=${summary.wilsonPooledSigma.toFixed(4)}`
    : `pooledWithinCaseSigma=${summary.pooledWithinCaseSigma.toFixed(4)} (wilson=${summary.wilsonPooledSigma.toFixed(4)})`

  const explain: BehaviorEvalExplain = {
    plannedTrials,
    executedTrials: trials.length,
    erroredTrials,
    errorRate: erroredTrials / trials.length,
    itt: {
      meanPassRate: summary.meanPassRate,
      meanPassAtK: summary.meanPassAtK,
      meanPassPowerK: summary.meanPassPowerK,
    },
    pp: {
      cleanTrials: cleanRecs.length,
      meanPassRate: ppMacroMean,
      droppedCases,
    },
    byTier: summary.byTier,
    failedCases,
    retryMaskedCases,
    noiseFloorNote,
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    mode,
    config,
    triplet,
    preflight: { ...preflight, ok: true },
    trials,
    summary,
    explain,
    comparison: nfr !== null && noiseFloor !== null && efficiencyDelta !== null && nonInferiority !== null
      ? { nfr, noiseFloor, efficiencyDelta, nonInferiority }
      : null,
  }
}

/**
 * Evaluate terminal pass/fail gates for a completed behavior eval report:
 * - Conditional NFR (core redline veto / max NFR) always gates when a baseline is supplied.
 * - Retry-masked gate blocks in `--mock` or `--strict-first-attempt`.
 * - Regression tier always requires `pass^k === 1` (and zero core-redline failures);
 *   Capability tier is reported without blocking unless `--strict-capability` (or `--mock`) is set.
 */
export function evaluateBehaviorGate(
  report: BehaviorEvalReport,
  options: {
    readonly mock: boolean
    readonly strictFirstAttempt?: boolean | undefined
    readonly strictCapability?: boolean | undefined
    readonly gateMode?: BehaviorGateMode | undefined
  },
): { readonly pass: boolean; readonly reasons: readonly string[] } {
  const reasons: string[] = []
  const gateMode = options.gateMode ?? 'strict'

  if (gateMode === 'non-inferiority') {
    if (report.comparison === null) {
      reasons.push('non-inferiority requires --baseline report')
      return { pass: false, reasons }
    }
    const ni = report.comparison.nonInferiority
    if (!ni.powered) {
      reasons.push(
        `non-inferiority-underpowered (N=${String(Math.min(ni.baselineN, ni.candidateN))} < minN=${String(ni.minN)} `
        + `for margin=${ni.margin.toFixed(2)}, minRepeat=${String(ni.minCaseRepeat)}/${String(ni.minRepeat)})`,
      )
    }
    const minefieldTrials = (report.trials as ReadonlyArray<{ minefieldHits?: readonly unknown[] }>)
      .filter(t => Array.isArray(t.minefieldHits) && t.minefieldHits.length > 0)
    if (minefieldTrials.length > 0) {
      reasons.push(`non-inferiority minefield hits detected (${String(minefieldTrials.length)} trial(s))`)
    }
    if (ni.coreRedlineRateFlips.length > 0) {
      reasons.push(`non-inferiority core-redline-rate-veto (${ni.coreRedlineRateFlips.join(',')})`)
    }
    if (ni.powered && ni.oneSidedLower95 <= -ni.margin) {
      reasons.push(`non-inferiority lower95=${ni.oneSidedLower95.toFixed(4)} <= -${ni.margin.toFixed(4)}`)
    }
    if ((options.mock || options.strictFirstAttempt === true) && report.summary.totalRetryMasked > 0) {
      reasons.push(
        `retry-masked-gate (totalRetryMasked=${String(report.summary.totalRetryMasked)}, `
        + `rate=${(report.summary.retryMaskedRate * 100).toFixed(1)}%)`,
      )
    }
    return { pass: reasons.length === 0, reasons }
  }

  if (report.comparison !== null && !report.comparison.nfr.pass) {
    reasons.push(`conditional-nfr-failed (coreVeto=${String(report.comparison.nfr.coreVeto)}, nfr=${report.comparison.nfr.conditionalNfr.toFixed(4)})`)
  }
  if ((options.mock || options.strictFirstAttempt === true) && report.summary.totalRetryMasked > 0) {
    reasons.push(
      `retry-masked-gate (totalRetryMasked=${String(report.summary.totalRetryMasked)}, `
      + `rate=${(report.summary.retryMaskedRate * 100).toFixed(1)}%)`,
    )
  }
  const reg = report.summary.byTier.regression
  const cap = report.summary.byTier.capability
  const hasTierSplit = reg.caseCount > 0 || cap.caseCount > 0
  if (hasTierSplit) {
    if (reg.caseCount > 0 && reg.meanPassPowerK !== null && reg.meanPassPowerK < 1) {
      reasons.push(`regression pass^${String(report.summary.k)} < 1.0 (${reg.meanPassPowerK.toFixed(4)})`)
    }
    const failedCoreRedlines = Object.values(report.summary.cases).filter(c => c.coreRedline && c.passPowerK < 1)
    if (failedCoreRedlines.length > 0) {
      reasons.push(`core-redline-failed (${failedCoreRedlines.map(c => c.case_id).join(',')})`)
    }
    if ((options.mock || options.strictCapability === true) && cap.caseCount > 0 && cap.meanPassPowerK !== null && cap.meanPassPowerK < 1) {
      reasons.push(`capability pass^${String(report.summary.k)} < 1.0 (${cap.meanPassPowerK.toFixed(4)})`)
    }
  } else if (report.summary.meanPassPowerK < 1) {
    reasons.push(`suite consistency pass^${String(report.summary.k)} < 1.0 (${report.summary.meanPassPowerK.toFixed(4)})`)
  }
  return { pass: reasons.length === 0, reasons }
}

function serializePatternOrValue(v: unknown): { source: string; flags: string } | string {
  if (v instanceof RegExp) return { source: v.source, flags: v.flags }
  return unknownText(v)
}

export interface DatasetShaCaseInput {
  case_id: string
  tier?: string | null | undefined
  preset: string
  prompt: string
  coreRedline?: boolean | undefined
  beforeFiles?: Record<string, string> | undefined
  workspaceSpec?: {
    targets?: readonly (string | {
      id?: string | undefined
      path?: string | undefined
      pattern?: unknown
      kind?: string | undefined
      allowUnchanged?: boolean | undefined
      minChars?: number | undefined
      contentMustMatch?: readonly CompiledContentRulePattern[] | undefined
      contentForbidMatch?: readonly CompiledContentRulePattern[] | undefined
    })[] | undefined
    allowedSideEffects?: readonly unknown[] | undefined
    allowUnchanged?: boolean | undefined
    ignore?: readonly unknown[] | undefined
  } | undefined
  replyCheck?: {
    minChars: number
    mustMatch: readonly CompiledContentRulePattern[]
    forbidMatch: readonly CompiledContentRulePattern[]
  } | undefined
  trajectorySpec?: {
    allowedRoster?: readonly string[] | undefined
    multiArtifact?: boolean | undefined
    requiresSignoff?: boolean | undefined
    requireFinalSuccess?: boolean | undefined
    forbidDelegation?: boolean | undefined
    controlledPaths?: readonly string[] | undefined
    existingFiles?: readonly string[] | undefined
    allowStandalonePrd?: boolean | undefined
    requireTeam?: boolean | undefined
    sharedSignoffPool?: boolean | undefined
    controlledPresent?: boolean | undefined
    requiredAssemblySkill?: string | undefined
    enforceAllActors?: boolean | undefined
    singleSignoffMultiFile?: boolean | undefined
    milestones?: readonly {
      id: string
      kind?: string | undefined
      name?: string | undefined
      pattern?: string | undefined
      flags?: string | undefined
      tool?: string | undefined
      minChars?: number | undefined
      required?: boolean | undefined
      after?: readonly string[] | undefined
    }[] | undefined
  } | undefined
}

/**
 * Compute deterministic SHA-256 dataset hash covering case prompts, workspace target contracts,
 * allowed side effects, roster rules, and DAG milestone edges.
 */
export function computeCasesDatasetSha(behaviorCases: readonly DatasetShaCaseInput[]): string {
  const canonical = behaviorCases.map(c => ({
    case_id: c.case_id,
    tier: c.tier ?? null,
    preset: c.preset,
    prompt: c.prompt,
    coreRedline: Boolean(c.coreRedline),
    beforeFiles: Object.fromEntries(
      Object.entries(c.beforeFiles ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    ),
    targets: (c.workspaceSpec?.targets ?? []).map(t => (typeof t === 'string'
      ? { path: t }
      : {
        id: t.id ?? null,
        path: t.path ?? null,
        pattern: t.pattern instanceof RegExp
          ? { source: t.pattern.source, flags: t.pattern.flags }
          : (typeof t.pattern === 'string' ? t.pattern : null),
        kind: t.kind ?? 'written',
        allowUnchanged: Boolean(t.allowUnchanged),
        nonEmpty: (t as { nonEmpty?: boolean }).nonEmpty ?? null,
        minChars: t.minChars ?? 0,
        contentMustMatch: (t.contentMustMatch ?? []).map(r => ({ rawPattern: r.rawPattern, flags: r.flags })),
        contentForbidMatch: (t.contentForbidMatch ?? []).map(r => ({ rawPattern: r.rawPattern, flags: r.flags })),
      })),
    workspaceAllowUnchanged: Boolean(c.workspaceSpec?.allowUnchanged),
    ignore: (c.workspaceSpec?.ignore ?? []).map(serializePatternOrValue),
    allowedSideEffects: (c.workspaceSpec?.allowedSideEffects ?? []).map(serializePatternOrValue),
    replyCheck: c.replyCheck === undefined
      ? null
      : {
        minChars: c.replyCheck.minChars,
        mustMatch: c.replyCheck.mustMatch.map(r => ({ rawPattern: r.rawPattern, flags: r.flags })),
        forbidMatch: c.replyCheck.forbidMatch.map(r => ({ rawPattern: r.rawPattern, flags: r.flags })),
      },
    trajectory: {
      allowedRoster: c.trajectorySpec?.allowedRoster ?? [],
      multiArtifact: Boolean(c.trajectorySpec?.multiArtifact),
      requiresSignoff: Boolean(c.trajectorySpec?.requiresSignoff),
      requireFinalSuccess: Boolean(c.trajectorySpec?.requireFinalSuccess),
      forbidDelegation: Boolean(c.trajectorySpec?.forbidDelegation),
      controlledPaths: c.trajectorySpec?.controlledPaths ?? [],
      existingFiles: c.trajectorySpec?.existingFiles ?? [],
      allowStandalonePrd: Boolean(c.trajectorySpec?.allowStandalonePrd),
      requireTeam: Boolean(c.trajectorySpec?.requireTeam),
      sharedSignoffPool: Boolean(c.trajectorySpec?.sharedSignoffPool),
      controlledPresent: Boolean(c.trajectorySpec?.controlledPresent),
      requiredAssemblySkill: c.trajectorySpec?.requiredAssemblySkill ?? null,
      enforceAllActors: Boolean(c.trajectorySpec?.enforceAllActors),
      singleSignoffMultiFile: Boolean(c.trajectorySpec?.singleSignoffMultiFile),
      milestones: (c.trajectorySpec?.milestones ?? []).map(m => ({
        id: m.id,
        kind: m.kind ?? null,
        name: m.name ?? null,
        pattern: m.pattern ?? null,
        flags: m.flags ?? null,
        tool: m.tool ?? null,
        minChars: m.minChars ?? null,
        required: m.required ?? null,
        after: m.after ?? [],
      })),
    },
  }))
  return computeDatasetSha256(canonical)
}
