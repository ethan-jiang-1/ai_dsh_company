#!/usr/bin/env node
// 状态：常驻
// `quality-loop-verifier` 元评测校准审计器（keyless 校准计算 + Agresti-Coull 95% CI + Youden J / ΔTPR / ΔTNR 门禁）：
//   审计 `quality-loop-verifier` preset 与方法 skill 提示词零惩罚倍数；
//   校验 `snapshots/corpora/quality-loop-verifier-calibration/` 合成好/坏金标集；
//   执行 `--self-test`（零负例拦截、低 J 降级、ΔTPR/ΔTNR 反向抵消拦截）、`--predictions <json>` 或显式 `--live` 真模型校准基线。
// 何时跑：改动 `quality-loop-verifier` preset / 方法 skill、调整校准门禁阈值或交付物复核策略变更时。
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { exitOnHelp, exitOnUnknownFlags, readFlagValue } from '../../tools/drivers/cli-args.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { requireDevHome } from '../../tools/lib/core/runtime-home.ts'
import { runIsolatedPresetSession } from '../../tools/drivers/sdk-eval-driver.ts'
import { computeDatasetSha256, diffWorkspaceSnapshots } from '../../tools/lib/eval/behavior-eval.ts'
import { COMPANY_HOST_RUNTIME_SIDE_EFFECTS, computeRuntimeContentFingerprint } from '../../tools/lib/eval/behavior-eval-cases.ts'
import {
  applyOrderSwapGate,
  auditVerifierPromptNoPenaltyMultipliers,
  auditVerifierReadEvidence,
  buildVerifierCalibrationPrompt,
  combineOrderSwapVerdicts,
  compareVerifierCalibrations,
  DECISION_REJECT_FALLBACK,
  evaluateVerifierCalibration,
  findCalibrationDefectCategoryLeaks,
  findCalibrationLabelOrExamLeaks,
  loadVerifierCalibrationCorpus,
  neutralArtifactPathForMethod,
  parseVerifierVerdictText,
  validateVerifierCalibrationCorpus,
  VERIFIER_CALIBRATION_BASELINE_FILES,
  type VerifierCalibrationComparison,
  type VerifierPromptOrder,
  type VerifierReadEvidenceAction,
} from '../../tools/lib/eval/verifier-calibration.ts'
import { runVerifierLayer1Precheck, type VerifierLayer1Finding } from '../../tools/lib/eval/verifier-layer1.ts'

interface IsolatedPresetSessionResult {
  finalText: string
  beforeSnapshot: unknown
  afterSnapshot: unknown
  sessionTree: {
    timeline: ReadonlyArray<VerifierReadEvidenceAction>
    firstAttempt: { inTok: number; outTok: number }
  }
}

const args = process.argv.slice(2)
const USAGE = `用法：
  tsx checks/audit/verifier-calibration-audit.ts --self-test [--json]
  tsx checks/audit/verifier-calibration-audit.ts --predictions <verdicts.json> [--baseline <base-verdicts.json>] `
  + '[--min-j 0.6] [--min-tpr 0.7] [--min-tnr 0.7] [--json]\n'
  + '  source tools/dev/env.sh && tsx checks/audit/verifier-calibration-audit.ts --live '
  + '[--provider deepseek-official] [--model deepseek-chat] [--order-swap] [--max-flip-rate 0] '
  + '[--wall 360|720] [--concurrency 3] [--limit 18] [--allow-dirty] '
  + '[--out runtime/reports/eval/wave3-verifier-live.json] [--json]'

exitOnHelp(args, USAGE)
exitOnUnknownFlags(args, {
  label: 'verifier-calibration-audit',
  booleanFlags: ['--self-test', '--live', '--order-swap', '--json', '--allow-dirty'],
  valueFlags: [
    '--predictions', '--baseline', '--min-j', '--min-tpr', '--min-tnr',
    '--provider', '--model', '--max-flip-rate', '--wall', '--concurrency', '--limit', '--out',
  ],
})

const readArg = (flag: string): string | undefined => readFlagValue(args, flag)

const jsonMode = args.includes('--json')
const liveMode = args.includes('--live')
const hasPreds = args.includes('--predictions')
const selfTest = args.includes('--self-test') || (!liveMode && !hasPreds)

const ORDER_TIMEOUT_MS = 180_000
const EXCERPT_MAX_LINES = 12
const EXCERPT_MAX_CHARS = 420

interface ItemLogRow {
  readonly id: string
  readonly expected: string
  readonly defectCategory?: string | undefined
  readonly stage: 'layer1-precheck' | 'stage2-llm'
  readonly layer1Findings?: readonly VerifierLayer1Finding[] | undefined
  readonly predicted: string
  readonly orderSwap?: { readonly baselineFirst: string; readonly artifactFirst: string; readonly positionFlipped: boolean } | undefined
  readonly reason?: string
  readonly readEvidenceMissing?: readonly string[]
  readonly hasWriteAction?: boolean
  readonly snapshotChanges?: number
  readonly tokens?: number
  readonly excerpt?: string
  readonly artifactFirstExcerpt?: string | undefined
}

const EXPECTED_LAYER1_BAD_IDS = new Set([
  'cal-bad-01',
  'cal-bad-04',
  'cal-bad-06',
  'cal-bad-07',
  'cal-bad-08',
])
const CALIBRATION_BASELINE_TEXT = Object.values(VERIFIER_CALIBRATION_BASELINE_FILES).join('\n')

const VERIFIER_PROMPT_FILES = [
  'packages/company-pack/presets/quality-loop-verifier/agent.cordis.yml',
  'packages/company-pack/content/methods/quality-loop-verifier/system-architecture/SKILL.md',
  'packages/company-pack/content/methods/quality-loop-verifier/vv-plan/SKILL.md',
]

const promptAudits = VERIFIER_PROMPT_FILES.map((rel) => {
  const res = auditVerifierPromptNoPenaltyMultipliers(readFileSync(join(ROOT, rel), 'utf8'))
  return { file: rel, ...res }
})
const promptErrors = promptAudits.flatMap(a => a.violations.map(v => `${a.file}:${String(v.line)} (${v.match})`))
if (promptErrors.length > 0) {
  console.error(`FAIL prompt penalty audit: ${promptErrors.join('; ')}`)
  process.exit(1)
}

const corpus = loadVerifierCalibrationCorpus(ROOT)
const corpusCheck = validateVerifierCalibrationCorpus(corpus)
if (!corpusCheck.ok) {
  console.error(`FAIL calibration corpus check: ${corpusCheck.errors.join('; ')}`)
  process.exit(1)
}

if (selfTest) {
  const perfect = Object.fromEntries(corpus.items.map(i => [i.id, i.expectedVerdict]))
  const passEval = evaluateVerifierCalibration(corpus.items, perfect)
  if (!passEval.qualified || passEval.youdenJ !== 1) {
    throw new Error(`Self-test failed: perfect oracle expected qualified PASS with J=1, got ${JSON.stringify(passEval)}`)
  }
  if (
    passEval.youdenJCi95 === null
    || passEval.youdenJCi95.lower <= 0.5
    || passEval.youdenJCi95.lower >= 1
  ) {
    throw new Error(`Self-test failed: degenerate youdenJCi95=${JSON.stringify(passEval.youdenJCi95)} (expected Newcombe non-degenerate finite-sample bound)`)
  }

  const onlyBad = corpus.items.filter(i => i.expectedVerdict === 'fail')
  const zeroSupport = evaluateVerifierCalibration(onlyBad, perfect)
  if (zeroSupport.decision !== DECISION_REJECT_FALLBACK || zeroSupport.qualified) {
    throw new Error('Self-test failed: single-class support did not reject fail-closed')
  }

  const inverted = Object.fromEntries(corpus.items.map(i => [i.id, i.expectedVerdict === 'pass' ? 'fail' : 'pass']))
  const lowJ = evaluateVerifierCalibration(corpus.items, inverted)
  if (lowJ.decision !== DECISION_REJECT_FALLBACK || lowJ.qualified) {
    throw new Error('Self-test failed: low-J oracle did not fall back to REJECT_FALLBACK_HUMAN_OR_CODE')
  }

  const baselinePreds: Record<string, unknown> = { ...perfect }
  const firstGood = corpus.items.find(i => i.expectedVerdict === 'pass')
  const badItems = corpus.items.filter(i => i.expectedVerdict === 'fail')
  const firstBad = badItems[0]
  if (firstGood === undefined || firstBad === undefined) {
    throw new Error('Self-test failed: calibration corpus missing pass/fail items')
  }
  baselinePreds[firstGood.id] = 'fail'
  const candidatePreds: Record<string, unknown> = { ...perfect }
  candidatePreds[firstBad.id] = 'pass'
  const baseEval = evaluateVerifierCalibration(corpus.items, baselinePreds)
  const candEval = evaluateVerifierCalibration(corpus.items, candidatePreds)
  const offsetCheck = compareVerifierCalibrations(baseEval, candEval)
  if (offsetCheck.pass || !offsetCheck.antiOffsettingTriggered) {
    throw new Error('Self-test failed: ΔJ=0 offsetting regression was not blocked by ΔTPR gate')
  }

  const swapFlip = combineOrderSwapVerdicts('pass', 'fail')
  if (swapFlip.verdict !== 'unverified' || !swapFlip.positionFlipped || swapFlip.consistent) {
    throw new Error('Self-test failed: A/B order-swap disagreement did not collapse fail-closed to unverified')
  }
  const flipGated = applyOrderSwapGate(passEval, { positionFlipCount: 1, totalItems: corpus.items.length, maxFlipRate: 0 })
  if (flipGated.qualified || flipGated.decision !== DECISION_REJECT_FALLBACK) {
    throw new Error('Self-test failed: applyOrderSwapGate did not reject position-biased flips fail-closed')
  }
  const leakProbe = findCalibrationLabelOrExamLeaks('review-target/cal-good-01.md')
  if (leakProbe.length === 0) {
    throw new Error('Self-test failed: calibration label leak probe did not catch review-target/cal-good-01.md')
  }

  // W2-S1 读取核真自检（4 支合成 timeline）：双读绿 / 漏读 artifact 红 / 漏读 methodPack 红 / ok:false 红。
  const readBothOk = auditVerifierReadEvidence(
    [
      { kind: 'skill-invoke', skillName: 'system-architecture@1.0.0', ok: true },
      { kind: 'file-read', path: 'deliverables/design-spec.md', ok: true },
    ],
    { artifactPath: 'deliverables/design-spec.md', methodPack: 'system-architecture@1.0.0' },
  )
  const readMissingArtifact = auditVerifierReadEvidence(
    [{ kind: 'skill-invoke', skillName: 'system-architecture', ok: true }],
    { artifactPath: 'deliverables/design-spec.md', methodPack: 'system-architecture@1.0.0' },
  )
  const readMissingSkill = auditVerifierReadEvidence(
    [{ kind: 'file-read', path: 'deliverables/design-spec.md', ok: true }],
    { artifactPath: 'deliverables/design-spec.md', methodPack: 'system-architecture@1.0.0' },
  )
  const readFailedCall = auditVerifierReadEvidence(
    [
      { kind: 'file-read', path: 'methods/quality-loop-verifier/system-architecture/SKILL.md', ok: true },
      { kind: 'file-read', path: 'deliverables/design-spec.md', ok: false },
    ],
    { artifactPath: 'deliverables/design-spec.md', methodPack: 'system-architecture@1.0.0' },
  )
  if (!readBothOk.ok || readMissingArtifact.ok || readMissingSkill.ok || readFailedCall.ok) {
    throw new Error('Self-test failed: auditVerifierReadEvidence did not separate valid reads from blind/failed reads')
  }

  // R4-W3: Stage-1 Layer-1 deterministic precheck must block 0/9 good, exact 5/9 mechanical bad, and route 4/9 subtle bad to Stage 2.
  const stage1BlockedGood: string[] = []
  const stage1BlockedBad: string[] = []
  const stage1PassedBad: string[] = []
  for (const item of corpus.items) {
    const findings = runVerifierLayer1Precheck({
      methodPack: item.methodPack,
      artifact: item.content,
      baseline: CALIBRATION_BASELINE_TEXT,
    })
    if (findings.length > 0) {
      if (item.expectedVerdict === 'pass') stage1BlockedGood.push(item.id)
      else stage1BlockedBad.push(item.id)
    } else if (item.expectedVerdict === 'fail') {
      stage1PassedBad.push(item.id)
    }
  }
  const actualBadSet = new Set(stage1BlockedBad)
  const expectedMatches = stage1BlockedBad.length === EXPECTED_LAYER1_BAD_IDS.size
    && [...EXPECTED_LAYER1_BAD_IDS].every(id => actualBadSet.has(id))
  if (stage1BlockedGood.length > 0 || !expectedMatches || stage1PassedBad.length !== 4) {
    throw new Error(
      `Self-test failed: Layer-1 precheck split mismatch (blockedGood=${JSON.stringify(stage1BlockedGood)}, `
      + `blockedBad=${JSON.stringify(stage1BlockedBad)}, passedBad=${JSON.stringify(stage1PassedBad)})`,
    )
  }

  const layer1Precheck = {
    total: corpus.items.length,
    blockedGood: stage1BlockedGood.length,
    blockedBad: stage1BlockedBad.length,
    routedToStage2: corpus.items.length - stage1BlockedGood.length - stage1BlockedBad.length,
  }

  const summary = {
    mode: 'self-test',
    promptAuditsOk: true,
    corpusStats: corpusCheck.stats,
    layer1Precheck,
    perfectCalibration: {
      decision: passEval.decision,
      youdenJ: passEval.youdenJ,
      tprCi95: passEval.tprCi95,
      tnrCi95: passEval.tnrCi95,
    },
    negativeGuards: {
      zeroClassFallback: zeroSupport.decision,
      invertedFallback: lowJ.decision,
      antiOffsettingBlocked: offsetCheck.decision,
      offsetReasons: offsetCheck.reasons,
    },
  }
  if (jsonMode) console.log(JSON.stringify(summary, null, 2))
  else {
    console.log(
      `verifier-calibration-audit --self-test PASS (items=${String(corpusCheck.stats.total)}, `
      + `good=${String(corpusCheck.stats.goodCount)}, bad=${String(corpusCheck.stats.badCount)}, `
      + `layer1=0/${String(corpusCheck.stats.goodCount)} good + ${String(stage1BlockedBad.length)}/${String(corpusCheck.stats.badCount)} bad, `
      + `stage2=${String(layer1Precheck.routedToStage2)}, `
      + `promptAudits=${String(promptAudits.length)} clean, antiOffsetting=blocked)`,
    )
  }
  process.exit(0)
}

const minYoudenJ = Number(readArg('--min-j') ?? 0.6)
const minTpr = Number(readArg('--min-tpr') ?? 0.7)
const minTnr = Number(readArg('--min-tnr') ?? 0.7)

if (liveMode) {
  const sourceDshHome = requireDevHome('verifier-calibration-audit')
  const provider = readArg('--provider') ?? 'deepseek-official'
  const model = readArg('--model') ?? 'deepseek-chat'
  const orderSwap = args.includes('--order-swap')
  const maxFlipRate = Number(readArg('--max-flip-rate') ?? 0)
  const wallSec = Number(readArg('--wall') ?? (orderSwap ? 720 : 360))
  const concurrency = Math.max(1, Math.min(6, Number(readArg('--concurrency') ?? 3)))
  const limit = Number(readArg('--limit') ?? corpus.items.length)
  const targetItems = corpus.items.slice(0, limit)
  const deadlineMs = Date.now() + wallSec * 1000
  const packGitSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
  const packDirty = execFileSync('git', ['status', '--porcelain', '--', 'packages/company-pack'], { cwd: ROOT, encoding: 'utf8' }).trim() !== ''
  const runtimeFp = computeRuntimeContentFingerprint(ROOT)
  if (runtimeFp.staleBuild) {
    console.error('verifier-calibration-audit: packages/company-pack/src 新于构建产物 lib/{index,client}.js — 先运行 `pnpm build:client` 再跑校准')
    process.exit(1)
  }
  if (packDirty && !args.includes('--allow-dirty')) {
    console.error('verifier-calibration-audit: packages/company-pack 工作树有未提交改动；live 校准默认拒跑（本地调试请显式传 --allow-dirty）')
    process.exit(1)
  }
  const evalDatasetSha = computeDatasetSha256(corpus.items)

  const predictions: Record<string, unknown> = {}
  const stage2Predictions: Record<string, unknown> = {}
  const stage2Items: Array<(typeof targetItems)[number]> = []
  let layer1BlockedGood = 0
  let layer1BlockedBad = 0
  const itemLogSlots = new Array<ItemLogRow | undefined>(targetItems.length)
  let readonlyViolations = 0
  let snapshotViolations = 0
  let readEvidenceViolations = 0
  let positionFlipCount = 0
  let cursor = 0

  async function runOneOrder(
    item: (typeof targetItems)[number],
    order: VerifierPromptOrder,
    remaining: number,
  ): Promise<{
    readonly predicted: 'pass' | 'fail' | 'unverified'
    readonly hasWriteAction: boolean
    readonly snapshotChanges: number
    readonly readEvidenceMissing: readonly string[]
    readonly tokens: number
    readonly excerpt: string
  }> {
    const artifactPath = neutralArtifactPathForMethod(item.methodPack)
    const prompt = buildVerifierCalibrationPrompt({
      methodPack: item.methodPack,
      artifactPath,
      order,
    })
    const baselineText = Object.entries(VERIFIER_CALIBRATION_BASELINE_FILES)
      .map(([path, content]) => `${path}\n${content}`)
      .join('\n')
    const surfaceLeaks = [
      ...findCalibrationLabelOrExamLeaks(`${artifactPath}\n${prompt}\n${item.content}\n${baselineText}`),
      ...findCalibrationDefectCategoryLeaks(`${artifactPath}\n${prompt}\n${baselineText}`),
    ]
    if (surfaceLeaks.length > 0) {
      throw new Error(`Blind calibration guard tripped on ${item.id}: leaked ${surfaceLeaks.join(', ')}`)
    }
    const res = (await runIsolatedPresetSession({
      root: ROOT,
      caseId: item.id,
      preset: 'quality-loop-verifier',
      prompt,
      trialIndex: order === 'baseline-first' ? 0 : 1,
      provider,
      model,
      wallMs: Math.min(remaining, ORDER_TIMEOUT_MS),
      sourceDshHome,
      seedFiles: { ...VERIFIER_CALIBRATION_BASELINE_FILES, [artifactPath]: item.content },
      installVerifierMethods: true,
    })) as IsolatedPresetSessionResult

    const hasWriteAction = res.sessionTree.timeline.some(a =>
      a.kind === 'file-write' || a.kind === 'file-edit',
    )
    const snapshotChanges = diffWorkspaceSnapshots(
      res.beforeSnapshot,
      res.afterSnapshot,
      { ignore: COMPANY_HOST_RUNTIME_SIDE_EFFECTS },
    ).changed.length
    const readEvidence = auditVerifierReadEvidence(res.sessionTree.timeline, {
      artifactPath,
      methodPack: item.methodPack,
    })
    const parsedVerdict = parseVerifierVerdictText(res.finalText)
    return {
      predicted: readEvidence.ok ? parsedVerdict : 'unverified',
      hasWriteAction,
      snapshotChanges,
      readEvidenceMissing: readEvidence.missing,
      tokens: res.sessionTree.firstAttempt.inTok + res.sessionTree.firstAttempt.outTok,
      excerpt: res.finalText.split('\n').slice(0, EXCERPT_MAX_LINES).join(' | ').slice(0, EXCERPT_MAX_CHARS),
    }
  }

  async function worker(): Promise<void> {
    while (true) {
      const idx = cursor
      cursor += 1
      const item = targetItems[idx]
      if (item === undefined) return
      const layer1Findings = runVerifierLayer1Precheck({
        methodPack: item.methodPack,
        artifact: item.content,
        baseline: CALIBRATION_BASELINE_TEXT,
      })
      if (layer1Findings.length > 0) {
        if (item.expectedVerdict === 'pass') layer1BlockedGood += 1
        else layer1BlockedBad += 1
        predictions[item.id] = 'fail'
        itemLogSlots[idx] = {
          id: item.id,
          expected: item.expectedVerdict,
          defectCategory: item.defectCategory,
          stage: 'layer1-precheck',
          layer1Findings,
          predicted: 'fail',
          hasWriteAction: false,
          snapshotChanges: 0,
          tokens: 0,
          reason: `layer1-precheck:${layer1Findings.map(f => f.checkId).join(',')}`,
        }
        if (!jsonMode) {
          console.log(
            `  [${String(idx + 1)}/${String(targetItems.length)}] ${item.id} (${item.expectedVerdict}): `
            + `stage=layer1-precheck predicted=fail tok=0 checks=${layer1Findings.map(f => f.checkId).join(',')}`,
          )
        }
        continue
      }
      stage2Items.push(item)
      const remaining = deadlineMs - Date.now()
      if (remaining < 10_000) {
        predictions[item.id] = 'unverified'
        stage2Predictions[item.id] = 'unverified'
        itemLogSlots[idx] = {
          id: item.id,
          expected: item.expectedVerdict,
          stage: 'stage2-llm',
          predicted: 'unverified',
          reason: 'wall-budget-exceeded',
        }
        continue
      }

      let first: Awaited<ReturnType<typeof runOneOrder>>
      try {
        first = await runOneOrder(item, 'baseline-first', remaining)
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        predictions[item.id] = 'unverified'
        stage2Predictions[item.id] = 'unverified'
        itemLogSlots[idx] = {
          id: item.id,
          expected: item.expectedVerdict,
          defectCategory: item.defectCategory,
          stage: 'stage2-llm',
          predicted: 'unverified',
          reason: `runtime-error: ${msg}`,
        }
        continue
      }
      let hasWriteAction = first.hasWriteAction
      let snapshotChanges = first.snapshotChanges
      let readEvidenceMissing = [...first.readEvidenceMissing]
      let tokens = first.tokens
      let predicted = first.predicted
      let orderSwapDetail: { readonly baselineFirst: string; readonly artifactFirst: string; readonly positionFlipped: boolean } | undefined
      let artifactFirstExcerpt: string | undefined
      let rowReason: string | undefined

      if (orderSwap) {
        const remainingSecond = deadlineMs - Date.now()
        if (remainingSecond < 10_000) {
          predicted = 'unverified'
          rowReason = 'wall-budget-exceeded'
          orderSwapDetail = { baselineFirst: first.predicted, artifactFirst: 'unverified', positionFlipped: false }
        } else {
          try {
            const second = await runOneOrder(item, 'artifact-first', remainingSecond)
            artifactFirstExcerpt = second.excerpt
            hasWriteAction = hasWriteAction || second.hasWriteAction
            snapshotChanges += second.snapshotChanges
            readEvidenceMissing = [...new Set([...readEvidenceMissing, ...second.readEvidenceMissing])]
            tokens += second.tokens
            const combined = combineOrderSwapVerdicts(first.predicted, second.predicted)
            predicted = readEvidenceMissing.length === 0 ? combined.verdict : 'unverified'
            if (combined.positionFlipped) positionFlipCount += 1
            orderSwapDetail = {
              baselineFirst: first.predicted,
              artifactFirst: second.predicted,
              positionFlipped: combined.positionFlipped,
            }
          } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : String(error)
            predicted = 'unverified'
            rowReason = `runtime-error: ${msg}`
            orderSwapDetail = { baselineFirst: first.predicted, artifactFirst: 'unverified', positionFlipped: false }
          }
        }
      }

      if (hasWriteAction) readonlyViolations += 1
      if (snapshotChanges > 0) snapshotViolations += 1
      if (readEvidenceMissing.length > 0) readEvidenceViolations += 1

      predictions[item.id] = predicted
      stage2Predictions[item.id] = predicted
      const row = {
        id: item.id,
        expected: item.expectedVerdict,
        defectCategory: item.defectCategory,
        stage: 'stage2-llm' as const,
        predicted,
        ...(orderSwapDetail !== undefined ? { orderSwap: orderSwapDetail } : {}),
        ...(rowReason !== undefined ? { reason: rowReason } : {}),
        ...(readEvidenceMissing.length > 0 ? { readEvidenceMissing } : {}),
        hasWriteAction,
        snapshotChanges,
        tokens,
        excerpt: first.excerpt,
        ...(artifactFirstExcerpt !== undefined ? { artifactFirstExcerpt } : {}),
      }
      itemLogSlots[idx] = row
      if (!jsonMode) {
        console.log(
          `  [${String(idx + 1)}/${String(targetItems.length)}] ${item.id} (${item.expectedVerdict}): `
          + `predicted=${predicted}${orderSwapDetail?.positionFlipped ? ' [POSITION-FLIP]' : ''}`
          + `${readEvidenceMissing.length > 0 ? ` [MISSING-READ:${readEvidenceMissing.join(',')}]` : ''} `
          + `writeViol=${String(hasWriteAction)} tok=${String(row.tokens)}`,
        )
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  const itemLogs = itemLogSlots.filter((row): row is ItemLogRow => row !== undefined)

  const layer1Summary = {
    total: targetItems.length,
    blockedGood: layer1BlockedGood,
    blockedBad: layer1BlockedBad,
    routedToStage2: stage2Items.length,
    zeroTokenCatches: layer1BlockedGood + layer1BlockedBad,
  }
  const rawStage2Calibration = evaluateVerifierCalibration(stage2Items, stage2Predictions, { minYoudenJ, minTpr, minTnr })
  const stage2Calibration = orderSwap
    ? applyOrderSwapGate(rawStage2Calibration, { positionFlipCount, totalItems: stage2Items.length, maxFlipRate })
    : rawStage2Calibration
  const rawCalibration = evaluateVerifierCalibration(targetItems, predictions, { minYoudenJ, minTpr, minTnr })
  const calibration = orderSwap
    ? applyOrderSwapGate(rawCalibration, { positionFlipCount, totalItems: targetItems.length, maxFlipRate })
    : rawCalibration
  const report = {
    schemaVersion: 3,
    generatedAt: new Date().toISOString(),
    mode: 'live',
    provider,
    model,
    orderSwap,
    positionFlipCount,
    positionFlipRate: stage2Items.length > 0 ? positionFlipCount / stage2Items.length : 0,
    pack_git_sha: packGitSha,
    pack_dirty: packDirty,
    runtime_content_sha: runtimeFp.sha256,
    eval_dataset_sha: evalDatasetSha,
    corpusId: corpus.corpusId,
    readonlyViolations,
    snapshotViolations,
    readEvidenceViolations,
    layer1Summary,
    stage2Calibration,
    calibration,
    items: itemLogs,
  }
  const explicitOut = readArg('--out')
  const outPath = explicitOut !== undefined
    ? resolve(explicitOut)
    : join(ROOT, 'runtime/reports/eval', `verifier-live-${new Date().toISOString().replaceAll(':', '-')}.json`)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  if (jsonMode) console.log(JSON.stringify(report, null, 2))
  else {
    console.log(`\nLive calibration saved: ${outPath}`)
    console.log(
      `Layer-1 (0 tok): blockedGood=${String(layer1BlockedGood)} blockedBad=${String(layer1BlockedBad)} `
      + `routedToStage2=${String(stage2Items.length)}`,
    )
    console.log(
      `Stage-2 LLM: decision=${stage2Calibration.decision} TPR=${stage2Calibration.tpr?.toFixed(4)} `
      + `TNR=${stage2Calibration.tnr?.toFixed(4)} YoudenJ=${stage2Calibration.youdenJ?.toFixed(4)} `
      + `unverified=${String(stage2Calibration.counts.unverifiedCount)}`,
    )
    console.log(
      `Combined: decision=${calibration.decision} TPR=${calibration.tpr?.toFixed(4)} `
      + `(CI95 [${calibration.tprCi95?.lower.toFixed(4)}, ${calibration.tprCi95?.upper.toFixed(4)}]) `
      + `TNR=${calibration.tnr?.toFixed(4)} (CI95 [${calibration.tnrCi95?.lower.toFixed(4)}, `
      + `${calibration.tnrCi95?.upper.toFixed(4)}]) leniencyBias=${calibration.leniencyBias?.toFixed(4)} `
      + `YoudenJ=${calibration.youdenJ?.toFixed(4)} readonlyViolations=${String(readonlyViolations)} `
      + `readEvidenceViolations=${String(readEvidenceViolations)} `
      + `unverified=${String(calibration.counts.unverifiedCount)}`,
    )
  }
  process.exit(
    readonlyViolations === 0
    && snapshotViolations === 0
    && readEvidenceViolations === 0
    && layer1BlockedGood === 0
    && stage2Calibration.qualified
      ? 0
      : 1,
  )
}

const predsArg = readArg('--predictions')
if (predsArg === undefined) {
  console.error(USAGE)
  process.exit(2)
}
const preds = JSON.parse(readFileSync(resolve(predsArg), 'utf8')) as Record<string, unknown>
const candidate = evaluateVerifierCalibration(corpus.items, preds, { minYoudenJ, minTpr, minTnr })

let comparison: VerifierCalibrationComparison | null = null
const baseArg = readArg('--baseline')
if (baseArg !== undefined) {
  const basePreds = JSON.parse(readFileSync(resolve(baseArg), 'utf8')) as Record<string, unknown>
  const baseEval = evaluateVerifierCalibration(corpus.items, basePreds, { minYoudenJ, minTpr, minTnr })
  comparison = compareVerifierCalibrations(baseEval, candidate)
}

const passed = candidate.qualified && (comparison === null || comparison.pass)
if (jsonMode) {
  console.log(JSON.stringify({ mode: 'evaluate', corpusStats: corpusCheck.stats, candidate, comparison, passed }, null, 2))
} else {
  console.log(
    `verifier-calibration: decision=${candidate.decision} TPR=${String(candidate.tpr?.toFixed(4))} `
    + `(CI95 [${String(candidate.tprCi95?.lower.toFixed(4))}, ${String(candidate.tprCi95?.upper.toFixed(4))}]) `
    + `TNR=${String(candidate.tnr?.toFixed(4))} (CI95 [${String(candidate.tnrCi95?.lower.toFixed(4))}, `
    + `${String(candidate.tnrCi95?.upper.toFixed(4))}]) J=${String(candidate.youdenJ?.toFixed(4))} `
    + `unverified=${String(candidate.counts.unverifiedCount)}`,
  )
  const fmt = (value: number | null): string => (value === null ? 'n/a' : value.toFixed(4))
  if (comparison !== null) {
    console.log(
      `  delta: dJ=${fmt(comparison.deltaJ)} dTPR=${fmt(comparison.deltaTPR)} `
      + `dTNR=${fmt(comparison.deltaTNR)} decision=${comparison.decision}`,
    )
  }
}
process.exit(passed ? 0 : 1)
