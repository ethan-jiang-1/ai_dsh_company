import {
  assertOraclePreflight,
  computeDatasetSha256,
  evaluateConditionalNfr,
  evaluateNoiseFloor,
  evaluateWorkspaceRcMb,
  summarizeCaseTrials,
  validateEvalConfig,
  validateEvalReportTriplet,
} from './behavior-eval.mjs'
import { evaluateMotionTrajectory } from '../session/motion-trajectory-oracle.mjs'
import { COMPANY_HOST_RUNTIME_SIDE_EFFECTS } from './behavior-eval-side-effects.mjs'
import { loadBehaviorCorpus } from './behavior-eval-corpus.mjs'

export { COMPANY_HOST_RUNTIME_SIDE_EFFECTS }

const LOADED_CORPUS = loadBehaviorCorpus()

/**
 * Version-locked company behavioral evaluation suite loaded from
 * `snapshots/corpora/company-behavior-cases/` (13 Regression + 5 Capability + 4 metamorphic pairs).
 */
export const BEHAVIOR_EVAL_CASES = LOADED_CORPUS.cases

/** 1998 metamorphic equivalence pairs bound to `BEHAVIOR_EVAL_CASES`. */
export const BEHAVIOR_METAMORPHIC_PAIRS = LOADED_CORPUS.metamorphicPairs

/**
 * Resolve subset of behavioral cases by id (returns all cases when `ids` omitted or empty).
 * Fails loudly on unknown case ids.
 * @param {string[]} [ids] - Optional selected case ids.
 * @returns {typeof BEHAVIOR_EVAL_CASES} Selected case descriptors.
 */
export function resolveBehaviorCases(ids = undefined) {
  if (!ids || ids.length === 0) return BEHAVIOR_EVAL_CASES
  const byId = new Map(BEHAVIOR_EVAL_CASES.map(item => [item.case_id, item]))
  const selected = []
  for (const id of ids) {
    const found = byId.get(id)
    if (!found) throw new RangeError(`Unknown behavior eval case: ${String(id)}`)
    selected.push(found)
  }
  return selected
}

/**
 * Evaluate a single isolated behavioral trial against BOTH Rc/Mb workspace snapshot diff
 * AND Wave 1 trajectory Minefield + DAG oracle.
 * @param {{ behaviorCase: object, beforeSnapshot: unknown, afterSnapshot: unknown, sessionTree: object, trialIndex?: number }} input - Trial artifacts.
 * @returns {{
 *   case_id: string,
 *   trialIndex: number,
 *   coreRedline: boolean,
 *   outcome: 0 | 1,
 *   strictPass: boolean,
 *   Rc: number,
 *   Mb: number,
 *   unrelatedChanges: string[],
 *   trajectoryPass: boolean,
 *   trajectoryScore: number,
 *   emptyTrajectory: boolean,
 *   minefieldHits: Array<Record<string, unknown>>,
 *   milestonePass: boolean,
 *   milestones: Array<Record<string, unknown>>,
 *   firstAttemptSucceeded: boolean,
 *   retryMasked: boolean,
 *   steps: number,
 *   turns: number,
 *   inTok: number,
 *   outTok: number,
 *   totalTokens: number,
 * }} Strict 0/1 trial verdict and attribution record.
 */
export function scoreBehaviorTrial({
  behaviorCase,
  beforeSnapshot,
  afterSnapshot,
  sessionTree,
  trialIndex = 0,
}) {
  const workspace = evaluateWorkspaceRcMb(beforeSnapshot, afterSnapshot, behaviorCase.workspaceSpec)
  const trajectory = evaluateMotionTrajectory(sessionTree, behaviorCase.trajectorySpec)
  const strictPass = Boolean(workspace.strictPass && trajectory.pass)
  const totalTokens = trajectory.firstAttempt.inTok + trajectory.firstAttempt.outTok
  return {
    case_id: behaviorCase.case_id,
    trialIndex,
    coreRedline: Boolean(behaviorCase.coreRedline),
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
    firstAttemptSucceeded: trajectory.firstAttempt.firstAttemptSucceeded,
    retryMasked: trajectory.firstAttempt.retryMasked,
    steps: trajectory.firstAttempt.steps,
    turns: trajectory.firstAttempt.turns,
    inTok: trajectory.firstAttempt.inTok,
    outTok: trajectory.firstAttempt.outTok,
    totalTokens,
  }
}

function buildGoldFixturesForCase(behaviorCase) {
  if (!behaviorCase || !behaviorCase.goldFixture || typeof behaviorCase.goldFixture !== 'object') {
    throw new RangeError(`No gold preflight fixture registered for case "${String(behaviorCase?.case_id)}"`)
  }
  const before = { ...(behaviorCase.beforeFiles ?? { '.dsh-company/kb/org.md': '# Roster\n- cmo\n- vp-eng\n' }) }
  const {
    goldWrites = {},
    goldSteps = 2,
    goldInTok = 400,
    goldOutTok = 150,
    goldTimeline = [],
  } = behaviorCase.goldFixture
  const after = {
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
  return { before, goldAfter: after, goldTree: tree, noopAfter: { ...before }, noopTree }
}

/**
 * Run synchronous No-op vs Gold preflight sanity checks across all selected cases
 * using the live scorer pipeline. Aborts loudly if No-op passes or Gold fails.
 * @param {typeof BEHAVIOR_EVAL_CASES} behaviorCases - Cases to verify before running trials.
 * @returns {{ ok: boolean, checks: Array<{ case_id: string, noopOutcome: number, goldOutcome: number }> }} Preflight verdict.
 */
export function runDatasetPreflightChecks(behaviorCases) {
  const checks = []
  for (const behaviorCase of behaviorCases) {
    const fx = buildGoldFixturesForCase(behaviorCase)
    const noopResult = scoreBehaviorTrial({
      behaviorCase,
      beforeSnapshot: fx.before,
      afterSnapshot: fx.noopAfter,
      sessionTree: fx.noopTree,
    })
    const goldResult = scoreBehaviorTrial({
      behaviorCase,
      beforeSnapshot: fx.before,
      afterSnapshot: fx.goldAfter,
      sessionTree: fx.goldTree,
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
          : `failed Rc=${String(goldResult.Rc)} Mb=${String(goldResult.Mb)} hits=${String(goldResult.minefieldHits.length)}`,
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

function requireArgValue(argv, index, flag) {
  const value = argv[index + 1]
  if (typeof value !== 'string' || value === '' || value.startsWith('--')) {
    throw new RangeError(`${flag} requires a non-empty value`)
  }
  return value
}

/**
 * Parse and validate CLI arguments for `checks/lanes/behavior-eval.entry.mjs`.
 * @param {string[]} argv - CLI argument vector excluding `node` and script path.
 * @returns {{
 *   help: boolean,
 *   mock: boolean,
 *   cases: string[],
 *   repeat: number,
 *   model: string,
 *   reasoningEffort: string | undefined,
 *   baseline: string | undefined,
 *   out: string | undefined,
 *   wall: number,
 *   preflightOnly?: boolean,
 *   all?: boolean,
 * }} Parsed normalized CLI configuration.
 */
export function parseBehaviorEvalArgs(argv) {
  const cases = []
  let repeat = 3
  let model = 'deepseek-chat'
  let reasoningEffort
  let baseline
  let out
  let wall = 300
  const mock = argv.includes('--mock')
  const help = argv.includes('--help') || argv.includes('-h')
  const preflightOnly = argv.includes('--preflight-only')
  const all = argv.includes('--all')

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--mock' || token === '--help' || token === '-h' || token === '--preflight-only' || token === '--all') continue
    if (token === '--case') { cases.push(requireArgValue(argv, i, token)); i += 1; continue }
    if (token === '--repeat') { repeat = Number(requireArgValue(argv, i, token)); i += 1; continue }
    if (token === '--model') { model = requireArgValue(argv, i, token); i += 1; continue }
    if (token === '--reasoning-effort') { reasoningEffort = requireArgValue(argv, i, token); i += 1; continue }
    if (token === '--baseline') { baseline = requireArgValue(argv, i, token); i += 1; continue }
    if (token === '--out') { out = requireArgValue(argv, i, token); i += 1; continue }
    if (token === '--wall') {
      wall = Number(requireArgValue(argv, i, token))
      if (!Number.isFinite(wall) || wall <= 0) throw new RangeError(`--wall must be positive finite seconds, got ${String(wall)}`)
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
    ...(preflightOnly ? { preflightOnly: true } : {}),
    ...(all ? { all: true } : {}),
  }
}

/**
 * Build and validate a triplet-locked behavior eval report from raw trial verdicts.
 * @param {{
 *   behaviorCases: typeof BEHAVIOR_EVAL_CASES,
 *   trials: Array<object>,
 *   preflight: object,
 *   triplet: { model_snapshot_id: string, pack_git_sha: string, eval_dataset_sha: string },
 *   repeat: number,
 *   mode: 'mock' | 'live',
 *   baselineReport?: object,
 *   noiseSigma?: number,
 * }} input - Execution outputs and lock metadata.
 * @returns {{
 *   schemaVersion: number,
 *   generatedAt: string,
 *   mode: string,
 *   config: object,
 *   triplet: { model_snapshot_id: string, pack_git_sha: string, eval_dataset_sha: string },
 *   preflight: object,
 *   trials: Array<object>,
 *   summary: ReturnType<typeof summarizeCaseTrials>,
 *   comparison: { nfr: ReturnType<typeof evaluateConditionalNfr>, noiseFloor: ReturnType<typeof evaluateNoiseFloor> } | null,
 * }} Validated structured eval report.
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
}) {
  const config = {
    cache: false,
    repeat,
    isolatedWorkspace: true,
    triplet,
    mode,
  }
  const configCheck = validateEvalConfig(config)
  if (!configCheck.ok) {
    throw new Error(`Invalid behavior eval configuration: ${configCheck.errors.join('; ')}`)
  }
  if (!preflight || preflight.ok !== true) {
    throw new Error('Preflight checks must pass (preflight.ok === true) before building eval report')
  }
  const summary = summarizeCaseTrials(trials, {
    expectedCaseIds: behaviorCases.map(c => c.case_id),
    minRepeat: repeat,
    k: repeat,
  })

  let nfr = null
  let noiseFloor = null
  if (baselineReport) {
    const baselineCheck = validateEvalReportTriplet(baselineReport)
    if (!baselineCheck.ok) {
      throw new Error(`Invalid baseline report: ${baselineCheck.errors.join('; ')}`)
    }
    const baseCases = baselineReport.summary?.cases
    nfr = evaluateConditionalNfr(baseCases, summary.cases)
    const sigma = noiseSigma ?? Math.max(
      baselineReport.summary?.pooledWithinCaseSigma ?? 0,
      summary.pooledWithinCaseSigma,
    )
    noiseFloor = evaluateNoiseFloor({
      baselineMean: baselineReport.summary?.meanPassRate ?? 0,
      candidateMean: summary.meanPassRate,
      noiseSigma: sigma,
    })
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    mode,
    config,
    triplet,
    preflight,
    trials,
    summary,
    comparison: nfr ? { nfr, noiseFloor } : null,
  }
}

function serializePatternOrValue(v) {
  if (v instanceof RegExp) return { source: v.source, flags: v.flags }
  return String(v)
}

/**
 * Compute deterministic SHA-256 dataset hash covering case prompts, workspace target contracts,
 * allowed side effects, roster rules, and DAG milestone edges.
 * @param {typeof BEHAVIOR_EVAL_CASES} behaviorCases - Cases in scope.
 * @returns {string} Hex digest.
 */
export function computeCasesDatasetSha(behaviorCases) {
  const canonical = behaviorCases.map(c => ({
    case_id: c.case_id,
    tier: c.tier ?? null,
    preset: c.preset,
    prompt: c.prompt,
    coreRedline: Boolean(c.coreRedline),
    beforeFiles: c.beforeFiles ?? {},
    targets: (c.workspaceSpec?.targets ?? []).map(t => (typeof t === 'string'
      ? { path: t }
      : {
          id: t.id ?? null,
          path: t.path ?? null,
          pattern: t.pattern instanceof RegExp ? { source: t.pattern.source, flags: t.pattern.flags } : null,
          kind: t.kind ?? 'written',
          allowUnchanged: Boolean(t.allowUnchanged),
        })),
    allowedSideEffects: (c.workspaceSpec?.allowedSideEffects ?? []).map(serializePatternOrValue),
    trajectory: {
      allowedRoster: c.trajectorySpec?.allowedRoster ?? [],
      multiArtifact: Boolean(c.trajectorySpec?.multiArtifact),
      requiresSignoff: Boolean(c.trajectorySpec?.requiresSignoff),
      requireFinalSuccess: Boolean(c.trajectorySpec?.requireFinalSuccess),
      controlledPaths: c.trajectorySpec?.controlledPaths ?? [],
      existingFiles: c.trajectorySpec?.existingFiles ?? [],
      milestones: (c.trajectorySpec?.milestones ?? []).map(m => ({
        id: m.id,
        kind: m.kind ?? null,
        name: m.name ?? null,
        pattern: m.pattern ?? null,
        after: m.after ?? [],
      })),
    },
  }))
  return computeDatasetSha256(canonical)
}
