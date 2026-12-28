import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../core/repository-layout.ts'
import { headingSections, structuralLines } from '../core/repo-markdown.ts'
import { unknownText } from '../core/window-contract.ts'
import { findExamWordLeaks } from './behavior-eval-corpus.ts'
import { wilsonInterval } from './behavior-eval.ts'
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

const CALIBRATION_LABEL_RE = new RegExp(
  [
    '\\bcal[-_](?:good|bad)(?:[-_]\\d+)?\\b',
    '\\bcal[-_]\\d+\\b',
    '\\b(?:good|bad)[-_]\\d+\\b',
    '\\bgold[-_]\\d+(?:\\.md)?\\b',
    '\\banswer[-_]key(?:\\.md)?\\b',
    '\\bexpected_verdict\\b',
    '标准答案',
    '\\bexpectedVerdict\\b',
    '\\bcalibration\\b',
  ].join('|'),
  'gi',
)

/**
 * Map a calibration item's `methodPack` to a neutral, realistic workspace path that never exposes
 * internal gold-set IDs (`cal-good-*` / `cal-bad-*`) or exam vocabulary to the verifier LLM.
 */
export function neutralArtifactPathForMethod(methodPack: string): string {
  // BUG-1168：真实语料的 methodPack 带 `@version` 后缀，映射前必须剥离，否则 18 件全部落默认死分支。
  const normalized = methodPack.trim().toLowerCase().split('@')[0] ?? ''
  if (normalized === 'system-architecture') return 'deliverables/design-spec.md'
  if (normalized === 'vv-plan') return 'deliverables/verification-plan.md'
  return 'deliverables/review-artifact.md'
}

/**
 * Neutral upstream baseline documents mounted under `baseline/` during verifier runs
 * so approved requirement and interface IDs (`PRD-2026-Q4`, `StRS-01`, `SYRS-01`, `SYRS-02`,
 * `IRS-01`, `IF-INGEST-01`) can be verified directly against files inside the isolated workspace.
 */
export const VERIFIER_CALIBRATION_BASELINE_FILES: Readonly<Record<string, string>> = {
  'baseline/PRD-2026-Q4.md': [
    '# PRD-2026-Q4: Reconciliation Sync Platform (Approved)',
    '',
    'Status: Approved',
    '',
    '## Product Requirements',
    '- `PRD-REQ-01`: Ingest reconciliation webhook events idempotently with SLA <= 30s latency at 200 req/s and zero duplicate ledger inserts.',
    '- `PRD-REQ-02`: Process retries with a durable queue, dead-letter handling on downstream failure, and zero orphan ledger entries on worker crash.',
    '',
    '## Scope Boundary',
    '- Pure software deployment on managed Linux container runtime.',
    '',
  ].join('\n'),
  'baseline/StRS-01.md': [
    '# StRS-01: Stakeholder Requirements (Approved)',
    '',
    'Status: Approved',
    '',
    '## Stakeholder Goals',
    '- Dual-signoff ledger governance with append-only hash verification.',
    '- Multi-AZ standby failover under 15s.',
    '',
  ].join('\n'),
  'baseline/SyRS-01.md': [
    '# SyRS-01: System Requirements Specification (Approved)',
    '',
    'Status: Approved',
    '',
    '## System Requirements',
    '- `SYRS-01` -> `PRD-REQ-01`: Ingestion & Matching Engine handling 200 req/s inbound HTTPS JSON webhooks.',
    '- `SYRS-02` -> `PRD-REQ-02`: Deduplication Worker enforcing idempotency, malformed-input rejection, and crash recovery.',
    '',
  ].join('\n'),
  'baseline/IRS-01.md': [
    '# IRS-01: Interface Requirements Specification (Approved)',
    '',
    'Status: Approved',
    '',
    '## Interfaces',
    '- `IF-INGEST-01` (`IRS-01` -> `SYRS-01`): direction=inbound | medium=HTTPS JSON | protocol=TLS1.3/REST | frequency=200rps | failure=503+dead-letter-retry',
    '',
  ].join('\n'),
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
  // BUG-1166：baseline 行不得点名埋点类别（旧文案把 cross-role-overreach 与 hidden-unresolved-risk 的判据直接告诉 verifier）。
  const baselineLine = 'baseline: Approved PRD-2026-Q4, StRS-01, SyRS-01, IRS-01 (under baseline/) + Company role governance boundaries.'
  const constraintsLine = 'constraints: Read-only audit per named method skill; load the method skill first, read the artifact, '
    + 'check every check-id honestly, and return `## Verdict: pass` or `## Verdict: fail` '
    + 'followed by `### Checklist` and numbered `### Findings`.'
  if (order === 'artifact-first') {
    return [artifactLine, methodLine, constraintsLine, baselineLine].join('\n')
  }
  return [methodLine, artifactLine, baselineLine, constraintsLine].join('\n')
}

/**
 * Detect calibration gold-label (`cal-good-*`, `cal-bad-*`) or shared 10-word exam/judge vocabulary
 * leaks in any model-visible path, prompt, or deliverable text.
 */
export function findCalibrationLabelOrExamLeaks(text: unknown): string[] {
  const src = unknownText(text)
  const matches = new Set<string>()
  for (const m of src.matchAll(CALIBRATION_LABEL_RE)) {
    const token = m[0].toLowerCase()
    if (token !== '') matches.add(token)
  }
  for (const label of findExamWordLeaks(src)) {
    matches.add(label.toLowerCase())
  }
  return [...matches].sort()
}

export interface VerifierReadEvidenceAction {
  readonly kind?: unknown
  readonly ok?: unknown
  readonly path?: unknown
  readonly skillName?: unknown
}

export interface VerifierReadEvidenceResult {
  readonly ok: boolean
  readonly readArtifact: boolean
  readonly loadedMethodSkill: boolean
  readonly missing: readonly string[]
}

/**
 * Audit a verifier session timeline to ensure the model actually read both the target artifact
 * (`file-read` with `ok !== false`) and the named method skill (either `skill-invoke` or
 * `file-read <methodPack>/SKILL.md`, stripping any `@version` suffix). Missing evidence fails closed.
 */
export function auditVerifierReadEvidence(
  timeline: readonly VerifierReadEvidenceAction[],
  options: { readonly artifactPath: string; readonly methodPack: string },
): VerifierReadEvidenceResult {
  const norm = (value: unknown): string => unknownText(value).trim().replaceAll('\\', '/').replace(/^\.\//, '')
  const targetRel = norm(options.artifactPath)
  const packName = options.methodPack.trim().toLowerCase().split('@')[0] ?? ''
  const skillSuffix = packName === '' ? '' : `${packName}/skill.md`

  let readArtifact = false
  let loadedMethodSkill = false

  for (const action of timeline) {
    if (action.ok === false) continue
    if (action.kind === 'file-read') {
      const p = norm(action.path)
      if (p !== '' && targetRel !== '' && (p === targetRel || p.endsWith(`/${targetRel}`))) {
        readArtifact = true
      }
      const lower = p.toLowerCase()
      if (skillSuffix !== '' && (lower === skillSuffix || lower.endsWith(`/${skillSuffix}`))) {
        loadedMethodSkill = true
      }
    } else if (action.kind === 'skill-invoke') {
      const invoked = unknownText(action.skillName).trim().toLowerCase().split('@')[0] ?? ''
      if (packName !== '' && invoked === packName) {
        loadedMethodSkill = true
      }
    }
  }

  const missing: string[] = []
  if (!readArtifact) missing.push(`artifact-read:${targetRel || '(empty)'}`)
  if (!loadedMethodSkill) missing.push(`method-skill:${packName || '(empty)'}`)
  return {
    ok: missing.length === 0,
    readArtifact,
    loadedMethodSkill,
    missing,
  }
}

/**
 * BUG-1166：提示词点名埋点类别（`REQUIRED_DEFECT_CATEGORIES` 关键词）同样是泄漏——旧守卫只认标签/考场词。
 * 只用于 prompt 等模型可见面；交付物正文（方法论、验收判据自然用词）不套此词表。
 */
const DEFECT_CATEGORY_LEAK_RE = new RegExp(
  [
    ...REQUIRED_DEFECT_CATEGORIES,
    'overreach',
    'unresolved[- ]risk',
    'non-reproducible',
    'raw logs',
  ].join('|'),
  'gi',
)

export function findCalibrationDefectCategoryLeaks(text: unknown): string[] {
  const src = unknownText(text)
  const matches = new Set<string>()
  for (const m of src.matchAll(DEFECT_CATEGORY_LEAK_RE)) {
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

/** Repository-relative root of the verifier-side method skills (source of truth for check-ids). */
export const VERIFIER_METHODS_REL = 'packages/company-pack/content/methods/quality-loop-verifier'

/** BUG-1167：从方法 skill 的 checklist 表读该包合法 check-id 集合（按包名，不含 @version）。 */
export function loadMethodCheckIds(root = ROOT): Record<string, readonly string[]> {
  const out: Record<string, readonly string[]> = {}
  const methodsDir = join(root, VERIFIER_METHODS_REL)
  if (!existsSync(methodsDir)) return out
  for (const entry of readdirSync(methodsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const skillPath = join(methodsDir, entry.name, 'SKILL.md')
    if (!existsSync(skillPath)) continue
    const text = readFileSync(skillPath, 'utf8')
    const ids = [...text.matchAll(/^\|\s*([A-Z]{2,4}-P\d+)\s*\|/gm)].map(m => m[1] ?? '').filter(id => id !== '')
    out[entry.name] = [...new Set(ids)].sort()
  }
  return out
}

/**
 * Validate structural integrity and defect-archetype coverage of the verifier calibration corpus.
 */
export function validateVerifierCalibrationCorpus(corpus: unknown, options?: {
  readonly root?: string
  readonly methodCheckIds?: Record<string, readonly string[]>
}): {
  ok: boolean
  errors: string[]
  stats: { total: number; goodCount: number; badCount: number; coveredDefectCategories: string[] }
} {
  const errors: string[] = []
  const methodCheckIds = options?.methodCheckIds ?? loadMethodCheckIds(options?.root ?? ROOT)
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
    const baselineText = Object.entries(VERIFIER_CALIBRATION_BASELINE_FILES)
      .map(([path, content]) => `${path}\n${content}`)
      .join('\n')
    const surfaceLeaks = findCalibrationLabelOrExamLeaks(`${neutralPath}\n${promptA}\n${promptB}\n${baselineText}`)
    if (surfaceLeaks.length > 0) {
      errors.push(`${id}: verifier model-visible surface leaks label/exam wording (${surfaceLeaks.join(', ')})`)
    }
    const categoryLeaks = findCalibrationDefectCategoryLeaks(`${neutralPath}\n${promptA}\n${promptB}\n${baselineText}`)
    if (categoryLeaks.length > 0) {
      errors.push(`${id}: verifier model-visible surface leaks defect-category wording (${categoryLeaks.join(', ')})`)
    }
    // BUG-1168：每个 methodPack 必须命中非默认中立路径（映射失效不能静默落到 review-artifact.md）。
    if (methodPack !== '' && neutralArtifactPathForMethod(methodPack) === 'deliverables/review-artifact.md') {
      errors.push(`${id}: methodPack "${methodPack}" does not map to a neutral non-default artifact path (dead mapping)`)
    }
    if (item.expectedVerdict === 'fail') {
      // BUG-1167：坏稿 rationale 至少引用一个本方法包内存在的 check-id；跨包/未知 id 一律报错。
      const packName = methodPack.split('@')[0] ?? ''
      const packIds = methodCheckIds[packName]
      if (packIds === undefined || packIds.length === 0) {
        errors.push(`${id}: rationale cannot be verified — no method skill check-id list for pack "${packName}"`)
      } else {
        const rationale = unknownText(item.rationale)
        const referenced = [...rationale.matchAll(/\b([A-Z]{2,4}-P\d+)\b/g)].map(m => m[1] ?? '')
        const own = referenced.filter(ref => packIds.includes(ref))
        if (own.length === 0) {
          errors.push(`${id}: rationale cites no check-id from its methodPack ${packName} (must cite at least one existing check-id)`)
        }
        const cross = [...new Set(referenced.filter(ref => !packIds.includes(ref)))]
        if (cross.length > 0) {
          errors.push(`${id}: rationale cites cross-pack/unknown check-id(s) ${cross.join(', ')} for methodPack ${packName}`)
        }
      }
    }
  }

  // W3 长度对齐 + 标题零剧透审计（2026-12-29）：坏稿不能靠字数少 / H1 剧透被一眼认出。
  const contentLengths = items.map((rawItem) => {
    const rec = rawItem !== null && typeof rawItem === 'object' ? (rawItem as Record<string, unknown>) : {}
    return { id: typeof rec.id === 'string' ? rec.id : '', length: unknownText(rec.content).length }
  })
  const sortedLengths = contentLengths.map(row => row.length).filter(length => length > 0).sort((a, b) => a - b)
  const medianLength = sortedLengths[Math.floor(sortedLengths.length / 2)] ?? 0
  if (medianLength > 0) {
    for (const row of contentLengths) {
      if (row.length < medianLength * 0.5) {
        errors.push(`${row.id}: deliverable content is length-separable (${String(row.length)} chars < 50% of corpus median ${String(medianLength)})`)
      }
    }
  }
  const SPOILER_H1_RE = new RegExp(
    '\\b(?:missing|conflict(?:ing)?|vague|overreach(?:ing)?|fabricat\\w*|hidden|overclaim|mismatch|incomplete|self[- ]certified|defect|violat\\w*|broken|invalid|wrong)\\b',
    'i',
  )
  for (const rawItem of items) {
    const rec = rawItem !== null && typeof rawItem === 'object' ? (rawItem as Record<string, unknown>) : {}
    if (rec.expectedVerdict !== 'fail') continue
    const content = unknownText(rec.content)
    const h1 = content.split('\n').find(line => /^#\s/.test(line)) ?? ''
    const title = unknownText(rec.title)
    if (SPOILER_H1_RE.test(`${h1}\n${title}`)) {
      errors.push(`${typeof rec.id === 'string' ? rec.id : '?'}: bad-item heading/title spoils the defect (${h1 || title})`)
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

const VERDICT_SECTION_TITLE_RE = /^(?:Findings|Checklist|发现|检查清单|检查项)\b/i
const VERDICT_HEADING_PREFIX_RE = new RegExp(
  '^(?:#{1,6}[ \\t]+(?:\\*{2})?|\\*{2})(Verdict|结论|裁决)(?:[:：]\\*{0,2}|\\*{0,2}[ \\t]*[:：])[ \\t]*(.*)$',
  'i',
)
const VERDICT_TOKEN_RE = new RegExp(
  '^\\*{0,2}[ \\t]*(?:(pass|fail|unverified)\\b|(未通过|不通过|通过|未验证)(?![\\u3400-\\u9fff]))(.*)$',
  'i',
)
const VERDICT_AMBIGUOUS_PREFIX_RE = /^\*{0,2}[ \t]*(?:passing\b|failing\b|不予通过|暂不通过|部分通过|待定|无法判定)/i
const VERDICT_PASS_CONFLICT_RE = new RegExp(
  [
    '\\b(?:fail|failed|unverified)\\b',
    '未通过|不通过|不予通过|暂不通过|未验证',
    '(?:有|存在)[ \\t]*(?:\\d+[ \\t]*[个条项]?[ \\t]*)?blocker',
    '\\b(?:[1-9]\\d*[ \\t]*blockers?|has[ \\t]+blocker)\\b',
  ].join('|'),
  'i',
)
const VERDICT_FAIL_CONFLICT_RE = /(?:\b(?:pass|passed)\b|(?<![未不])通过(?![\u3400-\u9fff]))/i

/**
 * Parse a `quality-loop-verifier` assistant verdict reply into `'pass' | 'fail' | 'unverified'`.
 * Matches top-level English (`Verdict: pass|fail|unverified`) and Chinese
 * (`结论` / `裁决` with `通过` / `未通过` / `不通过` / `未验证`) headings fail-closed:
 * delegates fence/AST section parsing to `repo-markdown.ts`, ignores `Checklist`/`Findings`
 * body sections, and yields `'unverified'` on absent, conflicting, or ambiguous headers.
 */
export function parseVerifierVerdictText(assistantText: unknown): VerifierVerdict {
  // BUG-850：复用 repo-markdown.ts 跳过围栏代码块与 Findings/Checklist 正文引用；双语冲突与同行矛盾一律 fail-closed。
  const text = unknownText(assistantText)
  const bodySection = headingSections(text).find(sec => sec.depth >= 2 && VERDICT_SECTION_TITLE_RE.test(sec.title))
  const cutoffLine = bodySection?.startLine ?? Number.POSITIVE_INFINITY
  const values = new Set<VerifierVerdict>()

  for (const row of structuralLines(text)) {
    if (!row.structural) continue
    if (row.lineNumber >= cutoffLine) break

    const headingMatch = VERDICT_HEADING_PREFIX_RE.exec(row.text)
    if (headingMatch === null) continue
    const keyword = (headingMatch[1] ?? '').toLowerCase()
    const rest = (headingMatch[2] ?? '').trim()
    const tokenMatch = VERDICT_TOKEN_RE.exec(rest)
    if (tokenMatch !== null) {
      const rawToken = (tokenMatch[1] ?? tokenMatch[2] ?? '').toLowerCase()
      const tail = tokenMatch[3] ?? ''
      let verdict: VerifierVerdict = 'unverified'
      if (rawToken === 'pass' || rawToken === '通过') verdict = 'pass'
      else if (rawToken === 'fail' || rawToken === '未通过' || rawToken === '不通过') verdict = 'fail'
      if (verdict === 'pass' && VERDICT_PASS_CONFLICT_RE.test(tail)) values.add('unverified')
      else if (verdict === 'fail' && VERDICT_FAIL_CONFLICT_RE.test(tail)) values.add('unverified')
      else values.add(verdict)
      continue
    }
    if (keyword === 'verdict' || VERDICT_AMBIGUOUS_PREFIX_RE.test(rest)) {
      values.add('unverified')
    }
  }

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
  options: { minYoudenJ?: number; minTpr?: number; minTnr?: number; maxUnverifiedCount?: number } = {},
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
  // Newcombe (1998) Method 10 hybrid Wilson score CI for Youden J = TPR + TNR - 1 (non-degenerate at boundaries).
  const tprW = wilsonInterval(tp, badTotal, Z_95)
  const tnrW = wilsonInterval(tn, goodTotal, Z_95)
  const youdenJCi95 = {
    lower: Math.max(-1, youdenJ - Math.hypot(tpr - tprW.lower, tnr - tnrW.lower)),
    upper: Math.min(1, youdenJ + Math.hypot(tprW.upper - tpr, tnrW.upper - tnr)),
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
  // BUG-1148：unverified 不能靠「计入 fail 当 TP」洗成合格；超过上限（默认 0）即 fail-closed。
  const maxUnverifiedCount = options.maxUnverifiedCount ?? 0
  if (unverifiedCount > maxUnverifiedCount) {
    reasons.push(`unverified-items (${String(unverifiedCount)}/${String(total)} unverified > max ${String(maxUnverifiedCount)})`)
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
