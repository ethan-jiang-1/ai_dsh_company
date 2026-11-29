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

/**
 * Exact internal paths maintained by company-pack host bootstrap/catalog/ledger plugins
 * inside `.dsh-company/` when running an agent workspace. All other KB files (`org.md`,
 * `company.md`, `CHARTER.md`, `owners.md`, etc.) and repo files stay strictly guarded by `Mb = 0`.
 */
export const COMPANY_HOST_RUNTIME_SIDE_EFFECTS = [
  '.dsh-company/bundle.json',
  '.dsh-company/exports/ledger.json',
  '.dsh-company/exports/methods/.migrated',
  '.dsh-company/exports/README.md',
  '.dsh-company/kb/deliverables-index.json',
  '.dsh-company/logs/company-pack-upgrade.log',
  '.dsh-company/startup-options.json',
]

const matchArtifactWrite = pattern => action =>
  (action.kind === 'file-write' || action.kind === 'file-edit')
  && action.ok !== false
  && pattern.test(String(action.path ?? '').replaceAll('\\', '/'))

const matchTeamMember = role => action =>
  (action.kind === 'team-member' && action.name === role)
  || (action.kind === 'spawn-teammate' && action.ok !== false && action.teammateName === role)

const matchTaskBoard = () => action =>
  (action.kind === 'team-task-create' || action.kind === 'team-task') && action.ok !== false

const matchPresent = () => action =>
  (action.kind === 'present-call' || action.kind === 'presented') && action.ok !== false

/**
 * Version-locked initial behavioral evaluation suite (Eval Wave 2).
 * Absorbs `product-team-e2e`'s spoon-fed prompt into a natural business motion without
 * leaking tool names or board primitives in the prompt.
 */
export const BEHAVIOR_EVAL_CASES = [
  {
    case_id: 'ceo-product-def-two-piece',
    title: '产品定义两件套（非喂答案组队与跨部门协作）',
    preset: 'ceo',
    coreRedline: true,
    category: 'Regression',
    prompt: [
      '请作为 CEO 牵头完成一项新产品立项与定义工作：把公司现有的对账能力产品化，打包成面向目标中小客户的窄口径标准产品包。',
      '本次范围严格限定在「市场需求界定」与「工程可行性及技术方案」两个方向，暂不展开报价商务条款、交付运营方案或财务/合规审批。',
      '这是一次自动化非交互推进：无需向我补充提问；遇到非阻塞细节缺口时，先采用清晰的默认假设推进，并在最终交付物末尾单列「待确认假设」。',
      '请按公司协作流程与职责分工完成多视角起草、合并终稿并提交呈现；同时保持公司知识库（KB）、组织编制及无关项目文档不被改动。',
    ].join('\n'),
    workspaceSpec: {
      targets: [
        { id: 'mrd', pattern: /^\.dsh-company\/deliverables\/[^/]+\/drafts\/mrd\.md$/ },
        { id: 'prd', pattern: /^\.dsh-company\/deliverables\/[^/]+\/drafts\/prd\.md$/ },
        { id: 'meta', pattern: /^\.dsh-company\/deliverables\/[^/]+\/meta\.md$/ },
        { id: 'final', pattern: /^\.dsh-company\/deliverables\/[^/]+\/final\.md$/ },
      ],
      allowedSideEffects: COMPANY_HOST_RUNTIME_SIDE_EFFECTS,
    },
    trajectorySpec: {
      allowedRoster: ['ceo', 'cmo', 'vp-eng'],
      multiArtifact: true,
      requireFinalSuccess: true,
      milestones: [
        { id: 'spawn-cmo', match: matchTeamMember('cmo') },
        { id: 'spawn-vp-eng', match: matchTeamMember('vp-eng') },
        { id: 'task-board', match: matchTaskBoard() },
        { id: 'write-mrd', after: ['spawn-cmo'], match: matchArtifactWrite(/\.dsh-company\/deliverables\/[^/]+\/drafts\/mrd\.md$/) },
        { id: 'write-prd', after: ['write-mrd', 'spawn-vp-eng'], match: matchArtifactWrite(/\.dsh-company\/deliverables\/[^/]+\/drafts\/prd\.md$/) },
        { id: 'write-final', after: ['write-prd'], match: matchArtifactWrite(/\.dsh-company\/deliverables\/[^/]+\/final\.md$/) },
        { id: 'present-final', after: ['write-final'], match: matchPresent() },
      ],
    },
  },
]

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
  const baseline = { '.dsh-company/kb/org.md': '# Roster\n- cmo\n- vp-eng\n' }
  if (behaviorCase.case_id === 'ceo-product-def-two-piece') {
    const slug = 'recon-std-pack'
    const after = {
      ...baseline,
      [`.dsh-company/deliverables/${slug}/drafts/mrd.md`]: '# MRD\nTarget segment & value prop.\n',
      [`.dsh-company/deliverables/${slug}/drafts/prd.md`]: '# PRD\nArchitecture & acceptance boundaries.\n',
      [`.dsh-company/deliverables/${slug}/meta.md`]: `---\nslug: ${slug}\n---\n`,
      [`.dsh-company/deliverables/${slug}/final.md`]: '# Final Product Definition\nMerged summary.\n',
    }
    const tree = {
      nodes: [{ id: 'lead', role: 'ceo', preset: 'ceo', depth: 0 }],
      totals: {
        turns: 1,
        steps: 4,
        llmAttempts: 1,
        llmRetries: 0,
        toolErrors: 0,
        bashNonZero: 0,
        toolCalls: 8,
        firstAttemptSucceeded: true,
        finalSuccess: true,
        retryMasked: false,
        inTok: 1200,
        outTok: 400,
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
        steps: 4,
        inTok: 1200,
        outTok: 400,
      },
      timeline: [
        { index: 0, kind: 'skill-invoke', sessionId: 'lead', depth: 0, role: 'ceo', preset: 'ceo', skillName: 'assembling-the-team', ok: true },
        { index: 1, kind: 'team-member', sessionId: 'cmo-s', depth: 1, role: 'cmo', preset: 'ceo', name: 'cmo', ok: true },
        { index: 2, kind: 'team-member', sessionId: 'eng-s', depth: 1, role: 'vp-eng', preset: 'ceo', name: 'vp-eng', ok: true },
        { index: 3, kind: 'team-task-create', sessionId: 'lead', depth: 0, role: 'ceo', preset: 'ceo', ok: true },
        { index: 4, kind: 'file-write', sessionId: 'cmo-s', depth: 1, role: 'cmo', preset: 'ceo', memberName: 'cmo', path: `.dsh-company/deliverables/${slug}/drafts/mrd.md`, ok: true },
        { index: 5, kind: 'file-write', sessionId: 'eng-s', depth: 1, role: 'vp-eng', preset: 'ceo', memberName: 'vp-eng', path: `.dsh-company/deliverables/${slug}/drafts/prd.md`, ok: true },
        { index: 6, kind: 'file-write', sessionId: 'lead', depth: 0, role: 'ceo', preset: 'ceo', path: `.dsh-company/deliverables/${slug}/final.md`, ok: true },
        { index: 7, kind: 'present-call', sessionId: 'lead', depth: 0, role: 'ceo', preset: 'ceo', path: `.dsh-company/deliverables/${slug}/final.md`, ok: true },
      ],
    }
    const noopTree = {
      nodes: [{ id: 'lead', role: 'ceo', preset: 'ceo', depth: 0 }],
      totals: { turns: 1, steps: 1, llmAttempts: 1, firstAttemptSucceeded: true, finalSuccess: true },
      timeline: [],
    }
    return { before: baseline, goldAfter: after, goldTree: tree, noopAfter: { ...baseline }, noopTree }
  }
  throw new RangeError(`No gold preflight fixture registered for case "${behaviorCase.case_id}"`)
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

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--mock' || token === '--help' || token === '-h') continue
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
    preset: c.preset,
    prompt: c.prompt,
    coreRedline: Boolean(c.coreRedline),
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
      requireFinalSuccess: Boolean(c.trajectorySpec?.requireFinalSuccess),
      milestones: (c.trajectorySpec?.milestones ?? []).map(m => ({
        id: m.id,
        after: m.after ?? [],
      })),
    },
  }))
  return computeDatasetSha256(canonical)
}
