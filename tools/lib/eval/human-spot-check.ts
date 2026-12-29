/**
 * Layer-2 human spot-check utilities (R4 Wave 3).
 *
 * Deterministic stratified sampling (seeded mulberry32 PRNG; zero `Math.random`),
 * blind label-free Markdown checklist generation, and human-vs-judge agreement / Cohen's Kappa.
 */

export type BinaryVerdict = 'pass' | 'fail'

export interface SpotCheckCandidate {
  readonly id: string
  readonly stratum: string
  readonly artifactPath: string
  readonly summary: string
  /** Stripped by `formatBlindSpotCheckChecklist`; never exposed to human reviewers. */
  readonly expectedVerdict?: BinaryVerdict
  /** Stripped by `formatBlindSpotCheckChecklist`; never exposed to human reviewers. */
  readonly judgeVerdict?: BinaryVerdict
}

export interface SpotCheckSampleOptions {
  readonly count: number
  readonly seed: number
}

export interface BlindSpotCheckItem {
  readonly id: string
  readonly stratum: string
  readonly artifactPath: string
  readonly summary: string
}

export interface AgreementPair {
  readonly id: string
  readonly human: BinaryVerdict
  readonly judge: BinaryVerdict
}

export interface AgreementStats {
  readonly total: number
  readonly observedAgreement: number | null
  readonly expectedChanceAgreement: number | null
  readonly cohenKappa: number | null
  readonly matrix: {
    readonly passPass: number
    readonly passFail: number
    readonly failPass: number
    readonly failFail: number
  }
  readonly disagreementIds: readonly string[]
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const left = out[i]
    const right = out[j]
    if (left !== undefined && right !== undefined) {
      out[i] = right
      out[j] = left
    }
  }
  return out
}

/**
 * Deterministically draw a stratified blind spot-check sample balanced across `stratum` groups.
 */
export function selectHumanSpotCheckSample(
  candidates: readonly SpotCheckCandidate[],
  options: SpotCheckSampleOptions,
): readonly BlindSpotCheckItem[] {
  if (!Number.isInteger(options.count) || options.count <= 0 || candidates.length === 0) return []
  const rng = mulberry32(options.seed)
  const buckets = new Map<string, SpotCheckCandidate[]>()
  for (const item of [...candidates].sort((a, b) => a.id.localeCompare(b.id))) {
    const list = buckets.get(item.stratum) ?? []
    list.push(item)
    buckets.set(item.stratum, list)
  }
  const shuffledBuckets = [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, items]) => shuffleWithRng(items, rng))
  const picked: BlindSpotCheckItem[] = []
  let round = 0
  while (picked.length < options.count) {
    let addedInRound = false
    for (const bucket of shuffledBuckets) {
      if (picked.length >= options.count) break
      const next = bucket[round]
      if (next !== undefined) {
        picked.push({
          id: next.id,
          stratum: next.stratum,
          artifactPath: next.artifactPath,
          summary: next.summary,
        })
        addedInRound = true
      }
    }
    if (!addedInRound) break
    round += 1
  }
  return picked
}

/**
 * Format a label-free Markdown checklist for blind human spot-checking.
 */
export function formatBlindSpotCheckChecklist(samples: readonly BlindSpotCheckItem[]): string {
  const lines = [
    '# Blind Human Spot-Check Checklist',
    '',
    'Review each artifact independently and mark `pass` or `fail` with a one-line rationale.',
    '',
    '| # | Sample ID | Artifact Path | Summary | Human Verdict (`pass`/`fail`) | Note |',
    '|---|---|---|---|---|---|',
  ]
  for (const [idx, item] of samples.entries()) {
    const safeSummary = item.summary.replace(/[\r\n]+/gu, ' ').replaceAll('|', '\\|').trim()
    lines.push(`| ${String(idx + 1)} | \`${item.id}\` | \`${item.artifactPath}\` | ${safeSummary} | [ ] | |`)
  }
  lines.push('')
  return lines.join('\n')
}

/**
 * Compute observed agreement, expected chance agreement, Cohen's Kappa, confusion matrix,
 * and disagreement IDs between human spot-check labels and judge verdicts.
 */
export function computeHumanJudgeAgreement(pairs: readonly AgreementPair[]): AgreementStats {
  let passPass = 0
  let passFail = 0
  let failPass = 0
  let failFail = 0
  const disagreementIds: string[] = []
  for (const pair of pairs) {
    if (pair.human === 'pass' && pair.judge === 'pass') passPass += 1
    else if (pair.human === 'pass' && pair.judge === 'fail') {
      passFail += 1
      disagreementIds.push(pair.id)
    } else if (pair.human === 'fail' && pair.judge === 'pass') {
      failPass += 1
      disagreementIds.push(pair.id)
    } else {
      failFail += 1
    }
  }
  const total = pairs.length
  if (total === 0) {
    return {
      total: 0,
      observedAgreement: null,
      expectedChanceAgreement: null,
      cohenKappa: null,
      matrix: { passPass, passFail, failPass, failFail },
      disagreementIds,
    }
  }
  const po = (passPass + failFail) / total
  const humanPass = (passPass + passFail) / total
  const judgePass = (passPass + failPass) / total
  const humanFail = (failPass + failFail) / total
  const judgeFail = (passFail + failFail) / total
  const pe = humanPass * judgePass + humanFail * judgeFail
  const denom = 1 - pe
  const cohenKappa = denom === 0 ? null : (po - pe) / denom
  return {
    total,
    observedAgreement: po,
    expectedChanceAgreement: pe,
    cohenKappa,
    matrix: { passPass, passFail, failPass, failFail },
    disagreementIds,
  }
}
