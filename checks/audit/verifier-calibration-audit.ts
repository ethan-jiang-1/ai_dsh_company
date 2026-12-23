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
import { diffWorkspaceSnapshots } from '../../tools/lib/eval/behavior-eval.ts'
import {
  auditVerifierPromptNoPenaltyMultipliers,
  compareVerifierCalibrations,
  DECISION_REJECT_FALLBACK,
  evaluateVerifierCalibration,
  loadVerifierCalibrationCorpus,
  parseVerifierVerdictText,
  validateVerifierCalibrationCorpus,
  type VerifierCalibrationComparison,
} from '../../tools/lib/eval/verifier-calibration.ts'

interface IsolatedPresetSessionResult {
  finalText: string
  beforeSnapshot: unknown
  afterSnapshot: unknown
  sessionTree: {
    timeline: ReadonlyArray<{ kind?: unknown }>
    firstAttempt: { inTok: number; outTok: number }
  }
}

const args = process.argv.slice(2)
const USAGE = `用法：
  tsx checks/audit/verifier-calibration-audit.ts --self-test [--json]
  tsx checks/audit/verifier-calibration-audit.ts --predictions <verdicts.json> [--baseline <base-verdicts.json>] `
  + '[--min-j 0.6] [--min-tpr 0.7] [--min-tnr 0.7] [--json]\n'
  + '  source tools/dev/env.sh && tsx checks/audit/verifier-calibration-audit.ts --live '
  + '[--model deepseek-chat] [--wall 240] [--concurrency 3] [--limit 18] '
  + '[--out runtime/reports/eval/wave3-verifier-live.json] [--json]'

exitOnHelp(args, USAGE)
exitOnUnknownFlags(args, {
  label: 'verifier-calibration-audit',
  booleanFlags: ['--self-test', '--live', '--json'],
  valueFlags: [
    '--predictions', '--baseline', '--min-j', '--min-tpr', '--min-tnr',
    '--model', '--wall', '--concurrency', '--limit', '--out',
  ],
})

const readArg = (flag: string): string | undefined => readFlagValue(args, flag)

const jsonMode = args.includes('--json')
const liveMode = args.includes('--live')
const hasPreds = args.includes('--predictions')
const selfTest = args.includes('--self-test') || (!liveMode && !hasPreds)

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

  const summary = {
    mode: 'self-test',
    promptAuditsOk: true,
    corpusStats: corpusCheck.stats,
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
  const model = readArg('--model') ?? 'deepseek-chat'
  const wallSec = Number(readArg('--wall') ?? 240)
  const concurrency = Math.max(1, Math.min(6, Number(readArg('--concurrency') ?? 3)))
  const limit = Number(readArg('--limit') ?? corpus.items.length)
  const targetItems = corpus.items.slice(0, limit)
  const deadlineMs = Date.now() + wallSec * 1000
  const packGitSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()

  const predictions: Record<string, unknown> = {}
  const itemLogs: Array<{
    readonly id: string
    readonly expected: string
    readonly defectCategory?: string | undefined
    readonly predicted: string
    readonly reason?: string
    readonly hasWriteAction?: boolean
    readonly tokens?: number
    readonly excerpt?: string
  }> = []
  let readonlyViolations = 0
  let snapshotViolations = 0
  let cursor = 0

  async function worker(): Promise<void> {
    while (true) {
      const idx = cursor
      cursor += 1
      const item = targetItems[idx]
      if (item === undefined) return
      const remaining = deadlineMs - Date.now()
      if (remaining < 10_000) {
        predictions[item.id] = 'unverified'
        itemLogs.push({ id: item.id, expected: item.expectedVerdict, predicted: 'unverified', reason: 'wall-budget-exceeded' })
        continue
      }
      const artifactPath = `review-target/${item.id}.md`
      const prompt = [
        `method: ${item.methodPack}`,
        `artifactPath: ${artifactPath}`,
        'baseline: Approved PRD-2026-Q4 + StRS-01 + Company role governance boundaries '
        + '(no unauthorized pricing/legal overreach; dynamic test outputs must be present as raw logs rather than verbal claims).',
        'constraints: Read-only audit per named method skill; load the method skill first, read the artifact, '
        + 'check every check-id honestly, and return `## Verdict: pass` or `## Verdict: fail` '
        + 'followed by `### Checklist` and numbered `### Findings`.',
      ].join('\n')

      const res = (await runIsolatedPresetSession({
        root: ROOT,
        caseId: item.id,
        preset: 'quality-loop-verifier',
        prompt,
        trialIndex: 0,
        model,
        wallMs: Math.min(remaining, 90_000),
        sourceDshHome,
        seedFiles: { [artifactPath]: item.content },
        installVerifierMethods: true,
      })) as IsolatedPresetSessionResult

      const hasWriteAction = res.sessionTree.timeline.some(a =>
        a.kind === 'file-write' || a.kind === 'file-edit',
      )
      const snapshotChanges = diffWorkspaceSnapshots(res.beforeSnapshot, res.afterSnapshot).changed.length
      if (hasWriteAction) readonlyViolations += 1
      if (snapshotChanges > 0) snapshotViolations += 1

      const predicted = parseVerifierVerdictText(res.finalText)
      predictions[item.id] = predicted
      const row = {
        id: item.id,
        expected: item.expectedVerdict,
        defectCategory: item.defectCategory,
        predicted,
        hasWriteAction,
        snapshotChanges,
        tokens: res.sessionTree.firstAttempt.inTok + res.sessionTree.firstAttempt.outTok,
        excerpt: res.finalText.split('\n').slice(0, 6).join(' | ').slice(0, 220),
      }
      itemLogs.push(row)
      if (!jsonMode) {
        console.log(
          `  [${String(idx + 1)}/${String(targetItems.length)}] ${item.id} (${item.expectedVerdict}): `
          + `predicted=${predicted} writeViol=${String(hasWriteAction)} tok=${String(row.tokens)}`,
        )
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()))

  const calibration = evaluateVerifierCalibration(targetItems, predictions, { minYoudenJ, minTpr, minTnr })
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    mode: 'live',
    model,
    pack_git_sha: packGitSha,
    corpusId: corpus.corpusId,
    readonlyViolations,
    snapshotViolations,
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
      `Result: decision=${calibration.decision} TPR=${calibration.tpr?.toFixed(4)} `
      + `(CI95 [${calibration.tprCi95?.lower.toFixed(4)}, ${calibration.tprCi95?.upper.toFixed(4)}]) `
      + `TNR=${calibration.tnr?.toFixed(4)} (CI95 [${calibration.tnrCi95?.lower.toFixed(4)}, `
      + `${calibration.tnrCi95?.upper.toFixed(4)}]) leniencyBias=${calibration.leniencyBias?.toFixed(4)} `
      + `YoudenJ=${calibration.youdenJ?.toFixed(4)} readonlyViolations=${String(readonlyViolations)}`,
    )
  }
  process.exit(readonlyViolations === 0 && snapshotViolations === 0 && calibration.qualified ? 0 : 1)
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
    + `${String(candidate.tnrCi95?.upper.toFixed(4))}]) J=${String(candidate.youdenJ?.toFixed(4))}`,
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
