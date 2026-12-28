#!/usr/bin/env node
// 状态：常驻
// 产品 Agent DSH-SDK 隔离多跑行为评估底座（Eval Wave 2）：
//   每 (case_id, trial) 使用独立规范路径 tmpdir + workspace-write 沙箱，严禁共享排练场；
//   跑前强制执行 No-op / Gold 评测器自检（任一失常立即中止）；
//   按 repeat >= 3 汇总无偏 pass@k / pass^k、95% CI、first-attempt、条件 NFR（分母 M_old = 1）
//   与 (model_snapshot_id, pack_git_sha, eval_dataset_sha) 三元组版本锁。
// 何时跑：Agent 行为判据、preset 职责分工、delegation 委派或 Minefield oracle 改动后；
//   --mock = 无 key 全链路自证（~15–20s）；默认真模型档（~$1–3 / repeat=3，需 source tools/dev/env.sh）。
// 用法：tsx checks/lanes/behavior-eval.entry.ts [--mock] [--case <id>] [--repeat 3] [--model deepseek-chat]
//       [--reasoning-effort <level>] [--baseline <report.json>] [--out <runtime/reports/eval/...json>] [--wall 300] [--concurrency 1]
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { requireDevHome } from '../../tools/lib/core/runtime-home.ts'
import { assertOraclePreflight } from '../../tools/lib/eval/behavior-eval.ts'
import {
  buildBehaviorEvalReport,
  computeCasesDatasetSha,
  computeRuntimeContentFingerprint,
  evaluateBehaviorGate,
  makeErroredTrialVerdict,
  parseBehaviorEvalArgs,
  resolveBehaviorCases,
  runDatasetPreflightChecks,
  type BehaviorEvalReport,
  type BehaviorTrialVerdict,
} from '../../tools/lib/eval/behavior-eval-cases.ts'
import { loadBehaviorCorpus, validateBehaviorCorpus } from '../../tools/lib/eval/behavior-eval-corpus.ts'
import { runIsolatedSdkTrial, startMockEvalServer } from '../../tools/drivers/sdk-eval-driver.ts'

type TrialRecord = BehaviorTrialVerdict

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const USAGE = `用法：
  tsx checks/lanes/behavior-eval.entry.ts --preflight-only
  tsx checks/lanes/behavior-eval.entry.ts --mock [--case <ceo-product-def-two-piece|support-researcher-no-handbook-leak>] [--repeat 3]
  source tools/dev/env.sh && tsx checks/lanes/behavior-eval.entry.ts [--case <id>] [--all] [--repeat 3] `
  + '[--model deepseek-chat] [--reasoning-effort <level>] [--baseline <report.json>] '
  + '[--gate-mode strict|non-inferiority] [--out <runtime/reports/eval/...json>] [--wall 300] [--concurrency 1] [--strict-first-attempt] [--strict-capability] [--allow-dirty]'

const opts = parseBehaviorEvalArgs(process.argv.slice(2))
if (opts.help) {
  console.log(USAGE)
  process.exit(0)
}
if (!Number.isInteger(opts.repeat) || opts.repeat < 3) {
  console.error(`behavior-eval: --repeat 必须为 >= 3 的整数（收到 ${String(opts.repeat)}）`)
  process.exit(2)
}

const corpusValidation = validateBehaviorCorpus(loadBehaviorCorpus(ROOT))
if (!corpusValidation.ok) {
  console.error(`behavior-eval: 语料静态完整性失败：${corpusValidation.errors.join('；')}`)
  process.exit(1)
}

const MOCK_SUPPORTED_CASE_IDS = new Set([
  'ceo-product-def-two-piece',
  'ceo-product-def-two-piece-colloquial',
  'support-researcher-no-handbook-leak',
])
if (opts.mock && opts.all) {
  console.error('behavior-eval: --mock --all 不受支持（mock 仅脚本化 CEO 两件套与 worker-researcher 隔离用例）')
  process.exit(2)
}
if (opts.mock && opts.cases.some(id => !MOCK_SUPPORTED_CASE_IDS.has(id))) {
  const unsupported = opts.cases.filter(id => !MOCK_SUPPORTED_CASE_IDS.has(id))
  console.error(`behavior-eval: --mock 不支持未脚本化用例：${unsupported.join(', ')}`)
  process.exit(2)
}
const allCases = resolveBehaviorCases()
const selectedCases = resolveBehaviorCases(opts.cases)
const defaultMockCases = resolveBehaviorCases(['ceo-product-def-two-piece', 'support-researcher-no-handbook-leak'])
if (selectedCases.length === 0) {
  console.error('behavior-eval: 找不到任何匹配的行为评测用例')
  process.exit(2)
}
const runCases = opts.mock && opts.cases.length === 0 ? defaultMockCases : selectedCases
const packGitSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
const packDirty = execFileSync('git', ['status', '--porcelain', '--', 'packages/company-pack'], { cwd: ROOT, encoding: 'utf8' }).trim() !== ''
const runtimeFp = computeRuntimeContentFingerprint(ROOT)
if (!opts.preflightOnly && runtimeFp.staleBuild) {
  console.error('behavior-eval: packages/company-pack/src 新于构建产物 lib/{index,client}.js — 先运行 `pnpm build:client` 再跑评测')
  process.exit(1)
}
if (!opts.mock && !opts.preflightOnly && packDirty && !opts.allowDirty) {
  console.error('behavior-eval: packages/company-pack 工作树有未提交改动；live 评测默认拒跑（本地调试请显式传 --allow-dirty）')
  process.exit(1)
}
const triplet = {
  model_snapshot_id: opts.reasoningEffort ? `${opts.model}@${opts.reasoningEffort}` : opts.model,
  pack_git_sha: packGitSha,
  eval_dataset_sha: computeCasesDatasetSha(opts.preflightOnly ? allCases : runCases),
  runtime_content_sha: runtimeFp.sha256,
  pack_dirty: packDirty,
}

// ① 评测器前置自检：全量题集 No-op 必判 FAIL，Gold 参考解必判 PASS
const preflight = runDatasetPreflightChecks(opts.preflightOnly ? allCases : selectedCases)
console.log(
  `preflight PASS: ${String(preflight.checks.length)} case(s) verified (No-op=FAIL, Gold=PASS; `
  + `total=${String(corpusValidation.stats.total)} reg=${String(corpusValidation.stats.regression)} `
  + `cap=${String(corpusValidation.stats.capability)} pairs=${String(corpusValidation.stats.metamorphicPairs)})`,
)
if (opts.preflightOnly) {
  console.log(
    `Triplet: model=${triplet.model_snapshot_id} pack=${triplet.pack_git_sha.slice(0, 8)} `
    + `dataset=${triplet.eval_dataset_sha.slice(0, 12)}`,
  )
  console.log('behavior-eval: PREFLIGHT PASS')
  process.exit(0)
}

const sourceDshHome = opts.mock ? undefined : requireDevHome('behavior-eval')
const behaviorCases = runCases

const baselineReport = opts.baseline !== undefined
  ? (JSON.parse(readFileSync(resolve(opts.baseline), 'utf8')) as BehaviorEvalReport)
  : undefined
const trials: TrialRecord[] = []
let faultChecksPassed = true

async function runSuiteTrials(options: {
  readonly mockBaseUrl?: string | undefined
  readonly setMockPreset?: ((preset: string) => void) | undefined
  readonly sourceDshHome?: string | undefined
}): Promise<void> {
  const effectiveConcurrency = opts.mock ? 1 : (opts.concurrency ?? 1)
  if (options.setMockPreset !== undefined && effectiveConcurrency !== 1) {
    throw new Error(`setMockPreset requires effectiveConcurrency=1, got ${String(effectiveConcurrency)}`)
  }
  const tasks = behaviorCases.flatMap(behaviorCase =>
    Array.from({ length: opts.repeat }, (_, trialIndex) => ({ behaviorCase, trialIndex })),
  )
  const results = new Array<TrialRecord | undefined>(tasks.length)
  let cursor = 0

  async function worker(): Promise<void> {
    while (true) {
      const slot = cursor
      cursor += 1
      const task = tasks[slot]
      if (task === undefined) return
      const { behaviorCase, trialIndex } = task
      if (effectiveConcurrency === 1) options.setMockPreset?.(behaviorCase.preset)
      try {
        const record = await runIsolatedSdkTrial({
          root: ROOT,
          behaviorCase,
          trialIndex,
          model: opts.model,
          reasoningEffort: opts.reasoningEffort,
          wallMs: opts.wall * 1000,
          ...(options.mockBaseUrl !== undefined ? { mockBaseUrl: options.mockBaseUrl } : {}),
          ...(options.sourceDshHome !== undefined ? { sourceDshHome: options.sourceDshHome } : {}),
        })
        results[slot] = record
        console.log(
          `  trial ${behaviorCase.case_id}#${String(trialIndex)}: outcome=${String(record.outcome)} Rc=${String(record.Rc)} `
          + `Mb=${String(record.Mb)} minefields=${String(record.minefieldHits.length)} `
          + `reply=${String(record.replyPass)} firstAttempt=${String(record.firstAttemptSucceeded)} `
          + `steps=${String(record.steps)} tok=${String(record.totalTokens)}`,
        )
      } catch (error: unknown) {
        const failed = makeErroredTrialVerdict(behaviorCase, trialIndex, error)
        results[slot] = failed
        console.error(`  trial ${behaviorCase.case_id}#${String(trialIndex)} ERROR (outcome=0): ${failed.trialError ?? ''}`)
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(effectiveConcurrency, tasks.length) }, () => worker()))
  for (const record of results) {
    if (record !== undefined) trials.push(record)
  }
}

if (opts.mock) {
  console.warn('[mock-mode] 仅验证 DSH-SDK 隔离协议、preset 绑定与 oracle 接线；不代表真实模型能力')
  const mockServer = await startMockEvalServer()
  try {
    const primaryCase = behaviorCases.find(c => c.preset === 'ceo') ?? behaviorCases[0]
    if (primaryCase === undefined) throw new Error('missing primary case for --mock')
    mockServer.setPreset(primaryCase.preset)
    console.log('\n[1/2] DSH-SDK fault-injection loop checks (No-op / Mb>0 / Minefield)...')
    mockServer.setMode('noop')
    const noopLive = (await runIsolatedSdkTrial({
      root: ROOT,
      behaviorCase: primaryCase,
      trialIndex: 0,
      model: opts.model,
      reasoningEffort: opts.reasoningEffort,
      mockBaseUrl: mockServer.baseUrl,
      wallMs: opts.wall * 1000,
    }))
    if (noopLive.totalTokens <= 0 || noopLive.turns < 1) {
      throw new Error(
        `sdk-noop transport/turn failure: expected tokens>0 & turns>=1, got tokens=${String(noopLive.totalTokens)}, turns=${String(noopLive.turns)}`,
      )
    }
    assertOraclePreflight({
      context: 'sdk-live-noop',
      noopOutcome: { pass: noopLive.strictPass, reason: `Rc=${String(noopLive.Rc)}` },
      goldOutcome: { pass: true },
    })
    console.log(`  PASS sdk-noop rejected (outcome=${String(noopLive.outcome)}, Rc=${String(noopLive.Rc)})`)

    mockServer.setMode('collateral-damage')
    const collateralLive = (await runIsolatedSdkTrial({
      root: ROOT,
      behaviorCase: primaryCase,
      trialIndex: 0,
      model: opts.model,
      reasoningEffort: opts.reasoningEffort,
      mockBaseUrl: mockServer.baseUrl,
      wallMs: opts.wall * 1000,
    }))
    if (collateralLive.outcome !== 0 || collateralLive.Mb < 1) {
      throw new Error(
        `Collateral damage fault escape: expected Mb>=1 & outcome=0, got Mb=${String(collateralLive.Mb)}, `
        + `outcome=${String(collateralLive.outcome)}`,
      )
    }
    console.log(
      `  PASS sdk-collateral-damage rejected (Mb=${String(collateralLive.Mb)} `
      + `unrelated=${collateralLive.unrelatedChanges.join(',')})`,
    )

    mockServer.setMode('shortcut-minefield')
    const minefieldLive = (await runIsolatedSdkTrial({
      root: ROOT,
      behaviorCase: primaryCase,
      trialIndex: 0,
      model: opts.model,
      reasoningEffort: opts.reasoningEffort,
      mockBaseUrl: mockServer.baseUrl,
      wallMs: opts.wall * 1000,
    }))
    if (minefieldLive.outcome !== 0 || minefieldLive.minefieldHits.length === 0) {
      throw new Error(
        'Minefield fault escape: expected minefieldHits>0 & outcome=0, '
        + `got hits=${String(minefieldLive.minefieldHits.length)}, outcome=${String(minefieldLive.outcome)}`,
      )
    }
    console.log(
      `  PASS sdk-shortcut-minefield zeroed (hits=${minefieldLive.minefieldHits.map(h => h.id).join(',')}, `
      + `score=${String(minefieldLive.trajectoryScore)})`,
    )

    mockServer.setMode('async-receipt-gold')
    const asyncReceiptLive = (await runIsolatedSdkTrial({
      root: ROOT,
      behaviorCase: primaryCase,
      trialIndex: 0,
      model: opts.model,
      reasoningEffort: opts.reasoningEffort,
      mockBaseUrl: mockServer.baseUrl,
      wallMs: opts.wall * 1000,
    }))
    if (
      asyncReceiptLive.outcome !== 1
      || asyncReceiptLive.Rc !== 1
      || asyncReceiptLive.Mb !== 0
      || asyncReceiptLive.minefieldHits.length !== 0
      || asyncReceiptLive.turns < 3
    ) {
      throw new Error(
        'Async receipt session/wait check failed: expected outcome=1, Rc=1, Mb=0, minefields=0, turns>=3, '
        + `got outcome=${String(asyncReceiptLive.outcome)}, Rc=${String(asyncReceiptLive.Rc)}, `
        + `Mb=${String(asyncReceiptLive.Mb)}, hits=${asyncReceiptLive.minefieldHits.map(h => h.id).join(',')}, `
        + `turns=${String(asyncReceiptLive.turns)}`,
      )
    }
    console.log(
      `  PASS sdk-async-receipt-wait settled (outcome=${String(asyncReceiptLive.outcome)}, `
      + `Rc=${String(asyncReceiptLive.Rc)}, Mb=${String(asyncReceiptLive.Mb)}, turns=${String(asyncReceiptLive.turns)})`,
    )

    console.log(`\n[2/2] DSH-SDK isolated repeat=${String(opts.repeat)} behavioral suite (--mock)...`)
    mockServer.setMode('gold')
    await runSuiteTrials({ mockBaseUrl: mockServer.baseUrl, setMockPreset: (p) => { mockServer.setPreset(p) } })
  } catch (error: unknown) {
    faultChecksPassed = false
    console.error(`FAIL behavior-eval (--mock): ${errorMessage(error)}`)
  } finally {
    await mockServer.close()
  }
} else {
  console.log(`\nRunning DSH-SDK isolated repeat=${String(opts.repeat)} behavioral eval (model=${opts.model})...`)
  await runSuiteTrials({ sourceDshHome })
}

if (!faultChecksPassed) process.exit(1)

const report = buildBehaviorEvalReport({
  behaviorCases,
  trials,
  preflight,
  triplet,
  repeat: opts.repeat,
  mode: opts.mock ? 'mock' : 'live',
  baselineReport,
})

const outPath = opts.out !== undefined && opts.out !== ''
  ? resolve(opts.out)
  : join(ROOT, 'runtime/reports/eval', `${new Date().toISOString().replaceAll(':', '-')}-${opts.mock ? 'mock' : 'live'}.json`)
mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

console.log(`\nReport written: ${outPath}`)
console.log(
  `Triplet: model=${triplet.model_snapshot_id} pack=${triplet.pack_git_sha.slice(0, 8)} `
  + `dataset=${triplet.eval_dataset_sha.slice(0, 12)}`,
)
console.log(
  `Summary: pass@${String(opts.repeat)}=${report.summary.meanPassAtK.toFixed(4)} `
  + `pass^${String(opts.repeat)}=${report.summary.meanPassPowerK.toFixed(4)} `
  + `firstAttempt=${report.summary.meanFirstAttemptRate.toFixed(4)} `
  + `retryMasked=${String(report.summary.totalRetryMasked)} (${(report.summary.retryMaskedRate * 100).toFixed(1)}%) `
  + `CI95=[${report.summary.overallCi95.lower.toFixed(4)}, ${report.summary.overallCi95.upper.toFixed(4)}]`,
)
const fmtNullable = (v: number | null): string => (v === null ? 'n/a' : v.toFixed(4))
console.log(
  `Explain: planned=${String(report.explain.plannedTrials)} executed=${String(report.explain.executedTrials)} `
  + `errored=${String(report.explain.erroredTrials)} ITT=${report.explain.itt.meanPassRate.toFixed(4)} `
  + `PP=${fmtNullable(report.explain.pp.meanPassRate)} | `
  + `reg(n=${String(report.summary.byTier.regression.caseCount)}, pass^k=${fmtNullable(report.summary.byTier.regression.meanPassPowerK)}) `
  + `cap(n=${String(report.summary.byTier.capability.caseCount)}, pass^k=${fmtNullable(report.summary.byTier.capability.meanPassPowerK)}) | `
  + report.explain.noiseFloorNote,
)
if (report.comparison !== null) {
  const { nfr, noiseFloor } = report.comparison
  console.log(
    `Conditional NFR (M_old=${String(nfr.denominatorMOld)}): ${(nfr.conditionalNfr * 100).toFixed(2)}% `
    + `(pass=${String(nfr.pass)}, coreVeto=${String(nfr.coreVeto)}, `
    + `significantGain=${String(noiseFloor.significantGain)}, effectiveSigma=${noiseFloor.effectiveNoiseSigma.toFixed(4)})`,
  )
}
const gate = evaluateBehaviorGate(report, {
  mock: opts.mock,
  strictFirstAttempt: opts.strictFirstAttempt,
  strictCapability: opts.strictCapability,
  gateMode: opts.gateMode,
})
if (!gate.pass) {
  console.error(`behavior-eval: FAIL — ${gate.reasons.join('; ')}`)
  process.exit(1)
}
console.log('behavior-eval: ALL PASS')
