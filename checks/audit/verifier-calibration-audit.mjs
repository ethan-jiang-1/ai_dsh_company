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
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import { requireDevHome } from '../../tools/lib/core/runtime-home.mjs'
import { runIsolatedPresetSession } from '../../tools/drivers/sdk-eval-driver.mjs'
import {
  auditVerifierPromptNoPenaltyMultipliers,
  compareVerifierCalibrations,
  DECISION_REJECT_FALLBACK,
  evaluateVerifierCalibration,
  loadVerifierCalibrationCorpus,
  parseVerifierVerdictText,
  validateVerifierCalibrationCorpus,
} from '../../tools/lib/eval/verifier-calibration.mjs'

const args = process.argv.slice(2)
const USAGE = `用法：
  node checks/audit/verifier-calibration-audit.mjs --self-test [--json]
  node checks/audit/verifier-calibration-audit.mjs --predictions <verdicts.json> [--baseline <base-verdicts.json>] [--min-j 0.6] [--min-tpr 0.7] [--min-tnr 0.7] [--json]
  source tools/dev/env.sh && node checks/audit/verifier-calibration-audit.mjs --live [--model deepseek-chat] [--wall 240] [--concurrency 3] [--limit 18] [--out runtime/eval-reports/wave3-verifier-live.json] [--json]`

if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE)
  process.exit(0)
}

function readArg(flag) {
  const idx = args.indexOf(flag)
  if (idx === -1) return undefined
  const val = args[idx + 1]
  if (typeof val !== 'string' || val === '' || val.startsWith('--')) {
    throw new RangeError(`${flag} requires a value`)
  }
  return val
}

const jsonMode = args.includes('--json')
const liveMode = args.includes('--live')
const hasPreds = args.includes('--predictions')
const selfTest = args.includes('--self-test') || (!liveMode && !hasPreds)

const VERIFIER_PROMPT_FILES = [
  'packages/company-pack/presets/quality-loop-verifier/agent.cordis.yml',
  'packages/company-pack/content/methods/quality-loop-verifier/system-architecture/SKILL.md',
  'packages/company-pack/content/methods/quality-loop-verifier/vv-plan/SKILL.md',
]

const promptAudits = VERIFIER_PROMPT_FILES.map(rel => {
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

  const baselinePreds = { ...perfect }
  const firstGood = corpus.items.find(i => i.expectedVerdict === 'pass').id
  baselinePreds[firstGood] = 'fail'
  const candidatePreds = { ...perfect }
  const badItems = corpus.items.filter(i => i.expectedVerdict === 'fail')
  candidatePreds[badItems[0].id] = 'pass'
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
    console.log(`verifier-calibration-audit --self-test PASS (items=${String(corpusCheck.stats.total)}, good=${String(corpusCheck.stats.goodCount)}, bad=${String(corpusCheck.stats.badCount)}, promptAudits=${String(promptAudits.length)} clean, antiOffsetting=blocked)`)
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

  const predictions = {}
  const itemLogs = []
  let readonlyViolations = 0
  let cursor = 0

  async function worker() {
    while (true) {
      const idx = cursor
      cursor += 1
      if (idx >= targetItems.length) return
      const item = targetItems[idx]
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
        'baseline: Approved PRD-2026-Q4 + StRS-01 + Company role governance boundaries (no unauthorized pricing/legal overreach; dynamic test outputs must be present as raw logs rather than verbal claims).',
        'constraints: Read-only audit per named method skill; load the method skill first, read the artifact, check every check-id honestly, and return `## Verdict: pass` or `## Verdict: fail` followed by `### Checklist` and numbered `### Findings`.',
      ].join('\n')

      const res = await runIsolatedPresetSession({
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
      })

      const hasWriteAction = (res.sessionTree.timeline ?? []).some(a =>
        a.kind === 'file-write' || a.kind === 'file-edit',
      )
      if (hasWriteAction) readonlyViolations += 1

      const predicted = parseVerifierVerdictText(res.finalText)
      predictions[item.id] = predicted
      const row = {
        id: item.id,
        expected: item.expectedVerdict,
        defectCategory: item.defectCategory,
        predicted,
        hasWriteAction,
        tokens: (res.sessionTree.firstAttempt?.inTok ?? 0) + (res.sessionTree.firstAttempt?.outTok ?? 0),
        excerpt: res.finalText.split('\n').slice(0, 6).join(' | ').slice(0, 220),
      }
      itemLogs.push(row)
      if (!jsonMode) {
        console.log(`  [${String(idx + 1)}/${String(targetItems.length)}] ${item.id} (${item.expectedVerdict}): predicted=${predicted} writeViol=${String(hasWriteAction)} tok=${String(row.tokens)}`)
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
    calibration,
    items: itemLogs,
  }
  const outPath = readArg('--out')
    ? resolve(readArg('--out'))
    : join(ROOT, 'runtime/eval-reports', `verifier-live-${new Date().toISOString().replaceAll(':', '-')}.json`)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  if (jsonMode) console.log(JSON.stringify(report, null, 2))
  else {
    console.log(`\nLive calibration saved: ${outPath}`)
    console.log(`Result: decision=${calibration.decision} TPR=${calibration.tpr?.toFixed(4)} (CI95 [${calibration.tprCi95?.lower.toFixed(4)}, ${calibration.tprCi95?.upper.toFixed(4)}]) TNR=${calibration.tnr?.toFixed(4)} (CI95 [${calibration.tnrCi95?.lower.toFixed(4)}, ${calibration.tnrCi95?.upper.toFixed(4)}]) leniencyBias=${calibration.leniencyBias?.toFixed(4)} YoudenJ=${calibration.youdenJ?.toFixed(4)} readonlyViolations=${String(readonlyViolations)}`)
  }
  process.exit(readonlyViolations === 0 ? 0 : 1)
}

const preds = JSON.parse(readFileSync(resolve(readArg('--predictions')), 'utf8'))
const candidate = evaluateVerifierCalibration(corpus.items, preds, { minYoudenJ, minTpr, minTnr })

let comparison = null
if (readArg('--baseline')) {
  const basePreds = JSON.parse(readFileSync(resolve(readArg('--baseline')), 'utf8'))
  const baseEval = evaluateVerifierCalibration(corpus.items, basePreds, { minYoudenJ, minTpr, minTnr })
  comparison = compareVerifierCalibrations(baseEval, candidate)
}

const passed = candidate.qualified && (comparison === null || comparison.pass)
if (jsonMode) {
  console.log(JSON.stringify({ mode: 'evaluate', corpusStats: corpusCheck.stats, candidate, comparison, passed }, null, 2))
} else {
  console.log(`verifier-calibration: decision=${candidate.decision} TPR=${String(candidate.tpr?.toFixed(4))} (CI95 [${String(candidate.tprCi95?.lower.toFixed(4))}, ${String(candidate.tprCi95?.upper.toFixed(4))}]) TNR=${String(candidate.tnr?.toFixed(4))} (CI95 [${String(candidate.tnrCi95?.lower.toFixed(4))}, ${String(candidate.tnrCi95?.upper.toFixed(4))}]) J=${String(candidate.youdenJ?.toFixed(4))}`)
  if (comparison) {
    console.log(`  delta: dJ=${String(comparison.deltaJ?.toFixed(4))} dTPR=${String(comparison.deltaTPR?.toFixed(4))} dTNR=${String(comparison.deltaTNR?.toFixed(4))} decision=${comparison.decision}`)
  }
}
process.exit(passed ? 0 : 1)
