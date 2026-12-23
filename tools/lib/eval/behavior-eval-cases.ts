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
} from './behavior-eval.ts'
import { unknownText } from '../core/window-contract.ts'
import type {
  MilestoneResult,
  MinefieldHit,
  TrajectoryAction,
} from '../session/motion-trajectory-oracle.ts'
import { evaluateMotionTrajectory } from '../session/motion-trajectory-oracle.ts'
import { COMPANY_HOST_RUNTIME_SIDE_EFFECTS } from './behavior-eval-side-effects.ts'
import type { BehaviorCorpusCase } from './behavior-eval-corpus.ts'
import { loadBehaviorCorpus } from './behavior-eval-corpus.ts'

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
  trialIndex: number
  coreRedline: boolean
  outcome: 0 | 1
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
  firstAttemptSucceeded: boolean
  retryMasked: boolean
  steps: number
  turns: number
  inTok: number
  outTok: number
  totalTokens: number
}

/**
 * Evaluate a single isolated behavioral trial against BOTH Rc/Mb workspace snapshot diff
 * AND Wave 1 trajectory Minefield + DAG oracle.
 */
export function scoreBehaviorTrial({
  behaviorCase,
  beforeSnapshot,
  afterSnapshot,
  sessionTree,
  trialIndex = 0,
}: {
  behaviorCase: BehaviorCorpusCase
  beforeSnapshot: unknown
  afterSnapshot: unknown
  sessionTree: unknown
  trialIndex?: number
}): BehaviorTrialVerdict {
  const workspace = evaluateWorkspaceRcMb(beforeSnapshot, afterSnapshot, behaviorCase.workspaceSpec)
  const trajectory = evaluateMotionTrajectory(sessionTree, behaviorCase.trajectorySpec)
  const strictPass = workspace.strictPass && trajectory.pass
  const totalTokens = trajectory.firstAttempt.inTok + trajectory.firstAttempt.outTok
  return {
    case_id: behaviorCase.case_id,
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
  } | undefined
}

function buildGoldFixturesForCase(behaviorCase: PreflightCaseInput | null | undefined): {
  before: Record<string, string>
  goldAfter: Record<string, string>
  goldTree: Record<string, unknown>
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
  return { before, goldAfter: after, goldTree: tree, noopAfter: { ...before }, noopTree }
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

function requireArgValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1]
  if (typeof value !== 'string' || value === '' || value.startsWith('--')) {
    throw new RangeError(`${flag} requires a non-empty value`)
  }
  return value
}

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
  preflightOnly?: boolean
  all?: boolean
  strictFirstAttempt?: boolean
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
  const mock = argv.includes('--mock')
  const help = argv.includes('--help') || argv.includes('-h')
  const preflightOnly = argv.includes('--preflight-only')
  const all = argv.includes('--all')
  const strictFirstAttempt = argv.includes('--strict-first-attempt')

  for (let i = 0; i < argv.length; i += 1) {
    const token = String(argv[i])
    if (
      token === '--mock'
      || token === '--help'
      || token === '-h'
      || token === '--preflight-only'
      || token === '--all'
      || token === '--strict-first-attempt'
    ) continue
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
    ...(strictFirstAttempt ? { strictFirstAttempt: true } : {}),
  }
}

export interface EvalTripletMeta {
  model_snapshot_id: string
  pack_git_sha: string
  eval_dataset_sha: string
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
  comparison: { nfr: ConditionalNfrResult; noiseFloor: NoiseFloorResult } | null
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
  const summary = summarizeCaseTrials(trials, {
    expectedCaseIds: behaviorCases.map(c => c.case_id),
    minRepeat: repeat,
    k: repeat,
  })

  let nfr: ConditionalNfrResult | null = null
  let noiseFloor: NoiseFloorResult | null = null
  if (baselineReport !== undefined && baselineReport !== null) {
    const baselineCheck = validateEvalReportTriplet(baselineReport)
    if (!baselineCheck.ok) {
      throw new Error(`Invalid baseline report: ${baselineCheck.errors.join('; ')}`)
    }
    const baseRec = baselineReport as {
      mode?: unknown
      triplet?: { eval_dataset_sha?: unknown }
      summary?: {
        cases?: unknown
        pooledWithinCaseSigma?: unknown
        meanPassRate?: unknown
      }
    }
    if (baseRec.mode !== mode) {
      throw new Error(`Baseline mode mismatch: baseline=${String(baseRec.mode)} candidate=${mode}`)
    }
    if (baseRec.triplet?.eval_dataset_sha !== triplet.eval_dataset_sha) {
      throw new Error('Baseline eval_dataset_sha mismatch with candidate triplet')
    }
    const baseCases = baseRec.summary?.cases
    nfr = evaluateConditionalNfr(baseCases, summary.cases)
    const baseSigma = typeof baseRec.summary?.pooledWithinCaseSigma === 'number' ? baseRec.summary.pooledWithinCaseSigma : 0
    const sigma = noiseSigma ?? Math.max(baseSigma, summary.pooledWithinCaseSigma)
    const baseMean = typeof baseRec.summary?.meanPassRate === 'number' ? baseRec.summary.meanPassRate : 0
    noiseFloor = evaluateNoiseFloor({
      baselineMean: baseMean,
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
    preflight: { ...preflight, ok: true },
    trials,
    summary,
    comparison: nfr !== null && noiseFloor !== null ? { nfr, noiseFloor } : null,
  }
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
    })[] | undefined
    allowedSideEffects?: readonly unknown[] | undefined
    allowUnchanged?: boolean | undefined
    ignore?: readonly unknown[] | undefined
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
    beforeFiles: c.beforeFiles ?? {},
    targets: (c.workspaceSpec?.targets ?? []).map(t => (typeof t === 'string'
      ? { path: t }
      : {
        id: t.id ?? null,
        path: t.path ?? null,
        pattern: t.pattern instanceof RegExp ? { source: t.pattern.source, flags: t.pattern.flags } : null,
        kind: t.kind ?? 'written',
        allowUnchanged: Boolean(t.allowUnchanged),
        nonEmpty: (t as { nonEmpty?: boolean }).nonEmpty ?? null,
      })),
    workspaceAllowUnchanged: Boolean(c.workspaceSpec?.allowUnchanged),
    ignore: (c.workspaceSpec?.ignore ?? []).map(serializePatternOrValue),
    allowedSideEffects: (c.workspaceSpec?.allowedSideEffects ?? []).map(serializePatternOrValue),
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
        after: m.after ?? [],
      })),
    },
  }))
  return computeDatasetSha256(canonical)
}
