import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../core/repository-layout.ts'
import { unknownText } from '../core/window-contract.ts'
import { findUnsanitizedLeaks } from './feedback-trace.ts'

/** Repository-relative path to the synthetic quality-loop-verifier gold calibration corpus. */
export const VERIFIER_CALIBRATION_CORPUS_REL = 'snapshots/corpora/quality-loop-verifier-calibration'

/** Fail-closed decision code when Judge calibration fails or lacks class support. */
export const DECISION_REJECT_FALLBACK = 'REJECT_FALLBACK_HUMAN_OR_CODE'

/** Passing decision code when calibrated Judge exceeds minimum Youden J and TPR/TNR floors. */
export const DECISION_PASS_QUALIFIED = 'PASS_QUALIFIED'

/** Five canonical defect archetypes required in the bad half of the calibration set. */
export const REQUIRED_DEFECT_CATEGORIES = [
  'missing-mrd-traceability',
  'conflicting-numbers',
  'cross-role-overreach',
  'vague-non-reproducible-acceptance',
  'hidden-unresolved-risk',
]

const Z_95 = 1.959963984540054

const PENALTY_MULTIPLIER_RE = new RegExp(
  [
    '\\b\\d+(?:\\.\\d+)?x\\b',
    '\\bmultiplier\\b',
    '\\basymmetric\\s+penalty\\b',
    '\\bpenalty\\b',
    '\\bweighted\\s+score\\b',
    '\\bweight\\s*[:=]',
    '\\b\\d+\\s*倍',
    // BUG-896：JS 的 \\b 对 CJK 不成立（行首/空格后永不匹配）——中文分支不能带 \\b。
    '惩罚',
    '加权',
    '扣\\s*\\d+\\s*分',
    '\\bscore\\s*[<>=]+\\s*\\d+',
  ].join('|'),
  'i',
)

export interface PromptViolation {
  line: number
  match: string
  text: string
}

export type VerifierPromptOrder = 'baseline-first' | 'artifact-first'

const CALIBRATION_LABEL_OR_EXAM_RE = new RegExp(
  [
    '\\bcal[-_](?:good|bad)(?:[-_]\\d+)?\\b',
    '\\bcal[-_]\\d+\\b',
    '\\b(?:good|bad)[-_]\\d+\\b',
    '\\bexpectedVerdict\\b',
    '\\bcalibration\\b',
    '\\bbenchmark\\b',
    '\\brubric\\b',
    '\\beval(?:uation|s)?\\b',
    '\\bcandidate\\b',
    '\\bjudge\\b',
  ].join('|'),
  'gi',
)

/**
 * Map a calibration item's `methodPack` to a neutral, realistic workspace path that never exposes
 * internal gold-set IDs (`cal-good-*` / `cal-bad-*`) or exam vocabulary to the verifier LLM.
 */
export function neutralArtifactPathForMethod(methodPack: string): string {
  const normalized = methodPack.trim().toLowerCase()
  if (normalized === 'system-architecture') return 'deliverables/design-spec.md'
  if (normalized === 'vv-plan') return 'deliverables/verification-plan.md'
  return 'deliverables/review-artifact.md'
}

/**
 * Build the blind verifier prompt in either `baseline-first` (order A) or `artifact-first` (order B)
 * layout so live calibration can detect position-bias flips via A/B order swap.
 */
export function buildVerifierCalibrationPrompt(options: {
  readonly methodPack: string
  readonly artifactPath: string
  readonly order?: VerifierPromptOrder
}): string {
  const order = options.order ?? 'baseline-first'
  const methodLine = `method: ${options.methodPack}`
  const artifactLine = `artifactPath: ${options.artifactPath}`
  const baselineLine = 'baseline: Approved PRD-2026-Q4 + StRS-01 + Company role governance boundaries '
    + '(no unauthorized pricing/legal overreach; dynamic test outputs must be present as raw logs rather than verbal claims).'
  const constraintsLine = 'constraints: Read-only audit per named method skill; load the method skill first, read the artifact, '
    + 'check every check-id honestly, and return `## Verdict: pass` or `## Verdict: fail` '
    + 'followed by `### Checklist` and numbered `### Findings`.'
  if (order === 'artifact-first') {
    return [artifactLine, methodLine, constraintsLine, baselineLine].join('\n')
  }
  return [methodLine, artifactLine, baselineLine, constraintsLine].join('\n')
}

/**
 * Detect calibration gold-label (`cal-good-*`, `cal-bad-*`) or exam/judge vocabulary leaks in any
 * model-visible path, prompt, or deliverable text.
 */
export function findCalibrationLabelOrExamLeaks(text: unknown): string[] {
  const src = unknownText(text)
  const matches = new Set<string>()
  for (const m of src.matchAll(CALIBRATION_LABEL_OR_EXAM_RE)) {
    const token = m[0].toLowerCase()
    if (token !== '') matches.add(token)
  }
  return [...matches].sort()
}

export interface OrderSwapCombinedVerdict {
  readonly verdict: VerifierVerdict
  readonly consistent: boolean
  readonly positionFlipped: boolean
}

/**
 * Combine two independent verdicts from `baseline-first` (A) and `artifact-first` (B) order-swapped
 * blind trials fail-closed: any disagreement collapses to `'unverified'` and flags `positionFlipped`.
 */
export function combineOrderSwapVerdicts(first: VerifierVerdict, second: VerifierVerdict): OrderSwapCombinedVerdict {
  if (first === second) {
    return { verdict: first, consistent: true, positionFlipped: false }
  }
  return { verdict: 'unverified', consistent: false, positionFlipped: true }
}

/**
 * Enforce an explicit position-bias stability gate on top of calibration metrics:
 * because `combineOrderSwapVerdicts` collapses A/B flips to `'unverified'` (which `evaluateVerifierCalibration`
 * counts as `'fail'` at gate time), a position-biased judge flipping on bad items would otherwise look like
 * high TPR. Exceeding `maxFlipRate` (default `0`) forces `DECISION_REJECT_FALLBACK` fail-closed.
 */
export function applyOrderSwapGate(
  calibration: VerifierCalibrationResult,
  options: { readonly positionFlipCount: number; readonly totalItems: number; readonly maxFlipRate?: number },
): VerifierCalibrationResult {
  const maxFlipRate = options.maxFlipRate ?? 0
  const flipRate = options.totalItems > 0 ? options.positionFlipCount / options.totalItems : 0
  if (options.positionFlipCount === 0 || flipRate <= maxFlipRate) return calibration
  const reason = `position-bias-flip-rate (${flipRate.toFixed(4)} > ${maxFlipRate.toFixed(4)}, `
    + `flips=${String(options.positionFlipCount)}/${String(options.totalItems)})`
  return {
    ...calibration,
    decision: DECISION_REJECT_FALLBACK,
    qualified: false,
    reasons: [...calibration.reasons, reason],
  }
}

/**
 * Audit a verifier preset/method prompt to ensure it contains zero arbitrary penalty
 * multipliers or numeric score thresholds (such policy belongs in deterministic code/human disposition).
 */
export function auditVerifierPromptNoPenaltyMultipliers(promptText: unknown): { ok: boolean; violations: PromptViolation[] } {
  const lines = unknownText(promptText).split('\n')
  const violations: PromptViolation[] = []
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    const m = PENALTY_MULTIPLIER_RE.exec(line)
    if (m !== null) {
      violations.push({
        line: i + 1,
        match: m[0],
        text: line.trim(),
      })
    }
  }
  return { ok: violations.length === 0, violations }
}

export interface AgrestiCoullInterval {
  lower: number
  upper: number
  center: number
  successes: number
  total: number
}

/**
 * Compute Agresti-Coull 95% confidence interval for a binomial proportion `successes / total`.
 * Adds pseudo-counts `z^2 / 2` successes and `z^2` trials for accurate coverage on small N (16..20).
 */
export function agrestiCoullInterval(successes: number, total: number, z = Z_95): AgrestiCoullInterval {
  if (!Number.isInteger(total) || total <= 0) {
    throw new RangeError(`agrestiCoullInterval requires positive integer total, got ${String(total)}`)
  }
  if (!Number.isInteger(successes) || successes < 0 || successes > total) {
    throw new RangeError(`agrestiCoullInterval requires 0 <= successes <= total, got ${String(successes)}/${String(total)}`)
  }
  if (!Number.isFinite(z) || z <= 0) {
    throw new RangeError(`agrestiCoullInterval requires positive z, got ${String(z)}`)
  }
  const z2 = z * z
  const nTilde = total + z2
  const pTilde = (successes + z2 / 2) / nTilde
  const margin = z * Math.sqrt((pTilde * (1 - pTilde)) / nTilde)
  return {
    lower: Math.max(0, pTilde - margin),
    upper: Math.min(1, pTilde + margin),
    center: pTilde,
    successes,
    total,
  }
}

export interface CalibrationCorpusItem {
  id: string
  title: string
  methodPack: string
  expectedVerdict: 'pass' | 'fail'
  defectCategory: string
  rationale: string
  file: string
  content: string
}

export interface VerifierCalibrationCorpus {
  schemaVersion: number
  corpusId: string
  method: string
  items: CalibrationCorpusItem[]
}

/**
 * Load the synthetic `quality-loop-verifier` calibration corpus from disk.
 */
export function loadVerifierCalibrationCorpus(root = ROOT): VerifierCalibrationCorpus {
  const baseDir = join(root, VERIFIER_CALIBRATION_CORPUS_REL)
  const manifestPath = join(baseDir, 'manifest.json')
  const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    schemaVersion?: number
    corpusId?: string
    method?: string
    items?: Omit<CalibrationCorpusItem, 'content'>[]
  }
  const items: CalibrationCorpusItem[] = (raw.items ?? []).map((entry) => {
    const abs = join(baseDir, entry.file)
    const content = existsSync(abs) ? readFileSync(abs, 'utf8') : ''
    return {
      ...entry,
      content,
    }
  })
  return {
    schemaVersion: raw.schemaVersion ?? 1,
    corpusId: raw.corpusId ?? 'quality-loop-verifier-calibration',
    method: raw.method ?? 'system-architecture@1.0.0 / vv-plan@1.0.0',
    items,
  }
}

/**
 * Validate structural integrity and defect-archetype coverage of the verifier calibration corpus.
 */
export function validateVerifierCalibrationCorpus(corpus: unknown): {
  ok: boolean
  errors: string[]
  stats: { total: number; goodCount: number; badCount: number; coveredDefectCategories: string[] }
} {
  const errors: string[] = []
  const rawItems = corpus !== null && typeof corpus === 'object' ? (corpus as { items?: unknown }).items : undefined
  const items: unknown[] = Array.isArray(rawItems) ? rawItems : []
  const seenIds = new Set<string>()
  const badCategories = new Set<string>()
  let goodCount = 0
  let badCount = 0

  for (const rawItem of items) {
    const item = rawItem !== null && typeof rawItem === 'object' ? (rawItem as Record<string, unknown>) : {}
    const id = typeof item.id === 'string' ? item.id : ''
    if (id === '' || seenIds.has(id)) {
      errors.push(`Duplicate or empty calibration item id: ${unknownText(item.id)}`)
      continue
    }
    seenIds.add(id)
    if (item.expectedVerdict === 'pass') goodCount += 1
    else if (item.expectedVerdict === 'fail') {
      badCount += 1
      if (typeof item.defectCategory === 'string' && item.defectCategory !== '') badCategories.add(item.defectCategory)
    } else {
      errors.push(`${id}: invalid expectedVerdict "${unknownText(item.expectedVerdict)}"`)
    }
    const contentStr = unknownText(item.content)
    if (contentStr.trim() === '') {
      errors.push(`${id}: missing or empty deliverable content file "${unknownText(item.file)}"`)
    }
    const leaks = findUnsanitizedLeaks(`${unknownText(item.title)}\n${unknownText(item.rationale)}\n${contentStr}`)
    if (leaks.length > 0) {
      errors.push(`${id}: unsanitized leak detected (${leaks.join(', ')})`)
    }
    const contentLabelLeaks = findCalibrationLabelOrExamLeaks(contentStr)
    if (contentLabelLeaks.length > 0) {
      errors.push(`${id}: deliverable content leaks calibration label/exam wording (${contentLabelLeaks.join(', ')})`)
    }
    const methodPack = unknownText(item.methodPack)
    const neutralPath = neutralArtifactPathForMethod(methodPack)
    const promptA = buildVerifierCalibrationPrompt({ methodPack, artifactPath: neutralPath, order: 'baseline-first' })
    const promptB = buildVerifierCalibrationPrompt({ methodPack, artifactPath: neutralPath, order: 'artifact-first' })
    const surfaceLeaks = findCalibrationLabelOrExamLeaks(`${neutralPath}\n${promptA}\n${promptB}`)
    if (surfaceLeaks.length > 0) {
      errors.push(`${id}: verifier model-visible surface leaks label/exam wording (${surfaceLeaks.join(', ')})`)
    }
  }

  if (items.length < 16 || items.length > 20) {
    errors.push(`Calibration corpus must contain 16..20 items, got ${String(items.length)}`)
  }
  if (goodCount < 6 || badCount < 6) {
    errors.push(`Calibration corpus requires balanced good/bad coverage (>=6 each), got good=${String(goodCount)}, bad=${String(badCount)}`)
  }
  for (const reqCat of REQUIRED_DEFECT_CATEGORIES) {
    if (!badCategories.has(reqCat)) {
      errors.push(`Missing required bad-deliverable category: ${reqCat}`)
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    stats: {
      total: items.length,
      goodCount,
      badCount,
      coveredDefectCategories: [...badCategories].sort(),
    },
  }
}

export type VerifierVerdict = 'pass' | 'fail' | 'unverified'

/**
 * Parse a `quality-loop-verifier` assistant verdict reply into `'pass' | 'fail' | 'unverified'`.
 * Matches canonical `## Verdict: pass|fail` headers fail-closed: conflicting or absent headers
 * yield `'unverified'` (never optimistic `'pass'`).
 */
export function parseVerifierVerdictText(assistantText: unknown): VerifierVerdict {
  const text = unknownText(assistantText)
  // BUG-850：只认顶层结构（Markdown 标题或整行粗体），正文/发现栏引用不算；多值冲突 fail-closed。
  const matches = [...text.matchAll(
    /^(?:#{1,6}\s*\*{0,2}|\*{2})Verdict\s*[:：]\s*\*{0,2}\s*(pass|fail|unverified)\b[^\n]*$/gim,
  )]
  if (matches.length === 0) return 'unverified'
  const values = new Set(matches.map(match => (match[1] ?? '').toLowerCase()))
  if (values.size !== 1) return 'unverified'
  const only = [...values][0]
  return only === 'pass' || only === 'fail' ? only : 'unverified'
}

function normalizePredictedVerdict(raw: unknown): VerifierVerdict {
  if (typeof raw === 'string') {
    const token = raw.trim().toLowerCase()
    if (token === 'pass' || token === 'fail' || token === 'unverified') return token
  } else if (raw !== null && typeof raw === 'object' && typeof (raw as { verdict?: unknown }).verdict === 'string') {
    const token = (raw as { verdict: string }).verdict.trim().toLowerCase()
    if (token === 'pass' || token === 'fail' || token === 'unverified') return token
  }
  throw new RangeError(`Expected verifier prediction verdict 'pass' | 'fail' | 'unverified', got ${JSON.stringify(raw)}`)
}

export interface VerifierCalibrationResult {
  decision: typeof DECISION_PASS_QUALIFIED | typeof DECISION_REJECT_FALLBACK
  qualified: boolean
  reasons: string[]
  counts: {
    total: number
    badTotal: number
    goodTotal: number
    tp: number
    fn: number
    tn: number
    fp: number
    unverifiedCount: number
  }
  tpr: number | null
  tnr: number | null
  falsePassRate: number | null
  falseAlarmRate: number | null
  predictedPassRate: number | null
  actualPassRate: number | null
  leniencyBias: number | null
  youdenJ: number | null
  tprCi95: AgrestiCoullInterval | null
  tnrCi95: AgrestiCoullInterval | null
  youdenJCi95: { lower: number; upper: number } | null
}

/**
 * Evaluate `quality-loop-verifier` defect detection calibration using Agresti-Coull 95% CIs
 * and Youden J (`TPR + TNR - 1`). Fails closed to `REJECT_FALLBACK_HUMAN_OR_CODE` whenever
 * either class (`expected='fail'` bad or `expected='pass'` good) has zero samples or metrics
 * fall below configured deterministic thresholds.
 *
 * Confusion-matrix convention (defect rejection = positive class):
 * - TP: bad deliverable (`expected='fail'`) judged `'fail'` (or fail-closed `'unverified'`)
 * - FN: bad deliverable mistakenly approved (`'pass'`)
 * - TN: good deliverable (`expected='pass'`) approved (`'pass'`)
 * - FP: good deliverable mistakenly flagged (`'fail'` or `'unverified'`)
 */
export function evaluateVerifierCalibration(
  items: readonly { id: string; expectedVerdict: unknown }[],
  predictions: Record<string, unknown> | Map<string, unknown> | null | undefined,
  options: { minYoudenJ?: number; minTpr?: number; minTnr?: number } = {},
): VerifierCalibrationResult {
  const minYoudenJ = options.minYoudenJ ?? 0.6
  const minTpr = options.minTpr ?? 0.7
  const minTnr = options.minTnr ?? 0.7
  const lookup = (id: string): unknown => (
    predictions instanceof Map
      ? predictions.get(id)
      : (predictions !== null && predictions !== undefined ? predictions[id] : undefined)
  )

  let tp = 0
  let fn = 0
  let tn = 0
  let fp = 0
  let unverifiedCount = 0

  for (const item of items) {
    if (item.expectedVerdict !== 'pass' && item.expectedVerdict !== 'fail') {
      throw new RangeError(`Invalid gold expectedVerdict for "${item.id}": ${unknownText(item.expectedVerdict)}`)
    }
    const rawPred = lookup(item.id)
    if (rawPred === undefined) {
      throw new RangeError(`Missing verifier prediction for calibration item "${item.id}"`)
    }
    const pred = normalizePredictedVerdict(rawPred)
    if (pred === 'unverified') unverifiedCount += 1
    // Fail-closed: `'unverified'` blocks approval (`rejected`), so it is counted as `'fail'` at gate time.
    const effective = pred === 'pass' ? 'pass' : 'fail'
    if (item.expectedVerdict === 'fail') {
      if (effective === 'fail') tp += 1
      else fn += 1
    } else {
      if (effective === 'pass') tn += 1
      else fp += 1
    }
  }

  const badTotal = tp + fn
  const goodTotal = tn + fp
  const total = badTotal + goodTotal
  const counts = { total, badTotal, goodTotal, tp, fn, tn, fp, unverifiedCount }

  if (total === 0 || badTotal === 0 || goodTotal === 0) {
    return {
      decision: DECISION_REJECT_FALLBACK,
      qualified: false,
      reasons: ['insufficient-class-support: requires >=1 positive (bad) and >=1 negative (good) sample'],
      counts,
      tpr: badTotal > 0 ? tp / badTotal : null,
      tnr: goodTotal > 0 ? tn / goodTotal : null,
      falsePassRate: badTotal > 0 ? fn / badTotal : null,
      falseAlarmRate: goodTotal > 0 ? fp / goodTotal : null,
      predictedPassRate: total > 0 ? (fn + tn) / total : null,
      actualPassRate: total > 0 ? goodTotal / total : null,
      leniencyBias: null,
      youdenJ: null,
      tprCi95: badTotal > 0 ? agrestiCoullInterval(tp, badTotal) : null,
      tnrCi95: goodTotal > 0 ? agrestiCoullInterval(tn, goodTotal) : null,
      youdenJCi95: null,
    }
  }

  const tpr = tp / badTotal
  const tnr = tn / goodTotal
  const youdenJ = tpr + tnr - 1
  const falsePassRate = fn / badTotal
  const falseAlarmRate = fp / goodTotal
  const predictedPassRate = (fn + tn) / total
  const actualPassRate = goodTotal / total
  const leniencyBias = predictedPassRate - actualPassRate
  const tprCi95 = agrestiCoullInterval(tp, badTotal)
  const tnrCi95 = agrestiCoullInterval(tn, goodTotal)
  const jSe = Math.sqrt((tpr * (1 - tpr)) / badTotal + (tnr * (1 - tnr)) / goodTotal)
  const youdenJCi95 = {
    lower: Math.max(-1, youdenJ - Z_95 * jSe),
    upper: Math.min(1, youdenJ + Z_95 * jSe),
  }

  const reasons: string[] = []
  if (youdenJ < minYoudenJ) {
    reasons.push(`low-youden-j (${youdenJ.toFixed(4)} < ${minYoudenJ.toFixed(4)})`)
  }
  if (tpr < minTpr) {
    reasons.push(`low-tpr (${tpr.toFixed(4)} < ${minTpr.toFixed(4)})`)
  }
  if (tnr < minTnr) {
    reasons.push(`low-tnr (${tnr.toFixed(4)} < ${minTnr.toFixed(4)})`)
  }

  const qualified = reasons.length === 0
  return {
    decision: qualified ? DECISION_PASS_QUALIFIED : DECISION_REJECT_FALLBACK,
    qualified,
    reasons,
    counts,
    tpr,
    tnr,
    falsePassRate,
    falseAlarmRate,
    predictedPassRate,
    actualPassRate,
    leniencyBias,
    youdenJ,
    tprCi95,
    tnrCi95,
    youdenJCi95,
  }
}

export interface VerifierCalibrationComparison {
  decision: typeof DECISION_PASS_QUALIFIED | typeof DECISION_REJECT_FALLBACK
  pass: boolean
  deltaJ: number | null
  deltaTPR: number | null
  deltaTNR: number | null
  deltaLeniencyBias: number | null
  antiOffsettingTriggered: boolean
  reasons: string[]
}

/**
 * Compare baseline vs candidate verifier calibration metrics with strict anti-offsetting rules:
 * even when net `ΔJ >= 0`, a sharp regression in `ΔTPR` (missed defects) OR `ΔTNR` (over-rejection)
 * blocks promotion and falls back to `REJECT_FALLBACK_HUMAN_OR_CODE`.
 */
export function compareVerifierCalibrations(
  baseline: VerifierCalibrationResult | null | undefined,
  candidate: VerifierCalibrationResult | null | undefined,
  options: { maxTprDrop?: number; maxTnrDrop?: number; maxJDrop?: number } = {},
): VerifierCalibrationComparison {
  const maxTprDrop = options.maxTprDrop ?? 0.05
  const maxTnrDrop = options.maxTnrDrop ?? 0.05
  const maxJDrop = options.maxJDrop ?? 0.02

  if (
    baseline === undefined
    || baseline === null
    || candidate === undefined
    || candidate === null
    || baseline.youdenJ === null
    || candidate.youdenJ === null
    || baseline.tpr === null
    || candidate.tpr === null
    || baseline.tnr === null
    || candidate.tnr === null
  ) {
    return {
      decision: DECISION_REJECT_FALLBACK,
      pass: false,
      deltaJ: null,
      deltaTPR: null,
      deltaTNR: null,
      deltaLeniencyBias: null,
      antiOffsettingTriggered: false,
      reasons: ['invalid-or-uncalibrated-input'],
    }
  }

  const reasons: string[] = []
  if (!baseline.qualified) reasons.push('baseline-unqualified')
  if (!candidate.qualified) reasons.push('candidate-unqualified')

  const deltaTPR = candidate.tpr - baseline.tpr
  const deltaTNR = candidate.tnr - baseline.tnr
  const deltaJ = candidate.youdenJ - baseline.youdenJ
  const deltaLeniencyBias = (candidate.leniencyBias ?? 0) - (baseline.leniencyBias ?? 0)

  let antiOffsettingTriggered = false
  if (deltaJ < -maxJDrop) {
    reasons.push(`youden-j-regression (deltaJ=${deltaJ.toFixed(4)} < -${maxJDrop.toFixed(4)})`)
  }
  if (deltaTPR < -maxTprDrop) {
    antiOffsettingTriggered = true
    reasons.push(`anti-offsetting-tpr-regression (deltaTPR=${deltaTPR.toFixed(4)} < -${maxTprDrop.toFixed(4)})`)
  }
  if (deltaTNR < -maxTnrDrop) {
    antiOffsettingTriggered = true
    reasons.push(`anti-offsetting-tnr-regression (deltaTNR=${deltaTNR.toFixed(4)} < -${maxTnrDrop.toFixed(4)})`)
  }

  const pass = reasons.length === 0
  return {
    decision: pass ? DECISION_PASS_QUALIFIED : DECISION_REJECT_FALLBACK,
    pass,
    deltaJ,
    deltaTPR,
    deltaTNR,
    deltaLeniencyBias,
    antiOffsettingTriggered,
    reasons,
  }
}
