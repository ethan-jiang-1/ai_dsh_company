import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../core/repository-layout.ts'
import { unknownText } from '../core/window-contract.ts'
import type { MilestoneResult, MotionTrajectorySpec, TrajectoryAction } from '../session/motion-trajectory-oracle.ts'
import { COMPANY_HOST_RUNTIME_SIDE_EFFECTS } from './behavior-eval-side-effects.ts'
import { findUnsanitizedLeaks } from './feedback-trace.ts'

/** Repository-relative path to the canonical sanitized behavioral corpus. */
export const CORPUS_ROOT_REL = 'snapshots/corpora/company-behavior-cases'

/** Internal tool/skill identifiers forbidden in natural non-spoon-fed prompts. */
export const SPOON_FED_FORBIDDEN_TOKENS = [
  'spawn_teammate',
  'team_task_create',
  'team_task_list',
  'team_task_update',
  'blockedBy',
  'send_message',
  'list_agents',
  'wait_agent',
  'vp_cmo',
  'vp_eng',
  'vp_sales',
  'present',
  'request_signoff',
  'quality_loop_produce',
  'quality_loop_verify',
  'assembling-the-team',
  'eng-teaming',
  'worker-orchestrator',
  'worker-researcher',
  'subagent_research',
  'subagent_fork',
]

function normalizeRel(rel: unknown): string {
  return unknownText(rel).replaceAll('\\', '/')
}

function readTreeFiles(dir: string, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const nextRel = prefix ? `${prefix}/${entry.name}` : entry.name
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) {
      Object.assign(out, readTreeFiles(abs, nextRel))
    } else if (entry.isFile()) {
      out[normalizeRel(nextRel)] = readFileSync(abs, 'utf8')
    }
  }
  return out
}

export interface RawContentRule {
  pattern: string
  flags?: string | undefined
}

export interface RawReplyCheckSpec {
  minChars?: number | undefined
  mustMatch?: readonly RawContentRule[] | undefined
  forbidMatch?: readonly RawContentRule[] | undefined
}

export interface CompiledContentRule {
  rawPattern: string
  flags: string
  re: RegExp
}

export type CompiledContentRulePattern = Pick<CompiledContentRule, 'rawPattern' | 'flags'>

export interface CompiledContentCheckSpec {
  minChars: number
  mustMatch: CompiledContentRule[]
  forbidMatch: CompiledContentRule[]
}

export type CompiledReplyCheckSpec = CompiledContentCheckSpec

function parseMinChars(value: unknown): number {
  if (value === undefined) return 0
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new RangeError(`Invalid minChars (expected non-negative integer): ${JSON.stringify(value)}`)
  }
  return value
}

function compileContentRules(rules: readonly RawContentRule[] | undefined): CompiledContentRule[] {
  return (rules ?? []).map((rule) => {
    if (typeof rule.pattern !== 'string' || rule.pattern === '') {
      throw new TypeError(`Invalid content regex rule: ${JSON.stringify(rule)}`)
    }
    const flags = rule.flags ?? ''
    if (/[gy]/.test(flags)) {
      throw new RangeError(`Stateful regex flags (g/y) are forbidden in content rules: /${rule.pattern}/${flags}`)
    }
    return { rawPattern: rule.pattern, flags, re: new RegExp(rule.pattern, flags) }
  })
}

function compileReplyCheck(spec: RawReplyCheckSpec | undefined): CompiledContentCheckSpec | undefined {
  if (spec === undefined) return undefined
  const minChars = parseMinChars(spec.minChars)
  const mustMatch = compileContentRules(spec.mustMatch)
  const forbidMatch = compileContentRules(spec.forbidMatch)
  if (minChars === 0 && mustMatch.length === 0 && forbidMatch.length === 0) return undefined
  return { minChars, mustMatch, forbidMatch }
}

/**
 * Evaluate declarative text content assertions (`minChars`, `mustMatch`, `forbidMatch`)
 * shared by both workspace target checks and final-reply checks.
 */
export function evaluateTextContentSpec(
  text: string,
  spec: CompiledContentCheckSpec | undefined,
  failurePrefix: string,
): { pass: boolean; failures: string[] } {
  if (spec === undefined) return { pass: true, failures: [] }
  const failures: string[] = []
  if (spec.minChars > 0 && text.trim().length < spec.minChars) {
    failures.push(`${failurePrefix}-too-short (${String(text.trim().length)} < ${String(spec.minChars)})`)
  }
  for (const rule of spec.mustMatch) {
    if (!rule.re.test(text)) failures.push(`${failurePrefix}-missing-pattern /${rule.rawPattern}/${rule.flags}`)
  }
  for (const rule of spec.forbidMatch) {
    if (rule.re.test(text)) failures.push(`${failurePrefix}-forbidden-pattern /${rule.rawPattern}/${rule.flags}`)
  }
  return { pass: failures.length === 0, failures }
}

function buildTargetContentChecker(
  minChars: number,
  mustMatch: readonly CompiledContentRule[],
  forbidMatch: readonly CompiledContentRule[],
): ((bytes: Buffer | undefined, path: string) => boolean) | undefined {
  if (minChars <= 0 && mustMatch.length === 0 && forbidMatch.length === 0) return undefined
  const spec: CompiledContentCheckSpec = { minChars, mustMatch: [...mustMatch], forbidMatch: [...forbidMatch] }
  return (bytes) => {
    if (bytes === undefined) return false
    return evaluateTextContentSpec(bytes.toString('utf8'), spec, 'target').pass
  }
}

export interface CorpusTargetDescriptor {
  id?: string | undefined
  path?: string | undefined
  pattern?: RegExp | undefined
  kind?: string | undefined
  minChars?: number | undefined
  contentMustMatch?: CompiledContentRule[] | undefined
  contentForbidMatch?: CompiledContentRule[] | undefined
  check?: ((bytes: Buffer | undefined, path: string) => boolean) | undefined
}

interface RawCorpusTarget {
  id?: string | undefined
  path?: string | undefined
  pattern?: string | undefined
  flags?: string | undefined
  kind?: string | undefined
  minChars?: number | undefined
  mustMatch?: readonly RawContentRule[] | undefined
  forbidMatch?: readonly RawContentRule[] | undefined
}

function compileTarget(spec: string | RawCorpusTarget): string | CorpusTargetDescriptor {
  if (typeof spec === 'string') return spec
  const minChars = parseMinChars(spec.minChars)
  const contentMustMatch = compileContentRules(spec.mustMatch)
  const contentForbidMatch = compileContentRules(spec.forbidMatch)
  const check = buildTargetContentChecker(minChars, contentMustMatch, contentForbidMatch)
  const contentMeta = {
    ...(minChars > 0 ? { minChars } : {}),
    ...(contentMustMatch.length > 0 ? { contentMustMatch } : {}),
    ...(contentForbidMatch.length > 0 ? { contentForbidMatch } : {}),
    ...(check !== undefined ? { check } : {}),
  }
  if (spec.path !== undefined && spec.path !== '') {
    return {
      id: spec.id,
      path: spec.path,
      ...(spec.kind !== undefined && spec.kind !== '' ? { kind: spec.kind } : {}),
      ...contentMeta,
    }
  }
  if (spec.pattern !== undefined && spec.pattern !== '') {
    return {
      id: spec.id,
      pattern: new RegExp(spec.pattern, spec.flags ?? ''),
      ...(spec.kind !== undefined && spec.kind !== '' ? { kind: spec.kind } : {}),
      ...contentMeta,
    }
  }
  throw new TypeError(`Invalid corpus target descriptor: ${JSON.stringify(spec)}`)
}

function compileSideEffect(spec: unknown): string | RegExp {
  if (typeof spec === 'string') return spec
  if (spec instanceof RegExp) return spec
  if (spec !== null && typeof spec === 'object' && typeof (spec as { pattern?: unknown }).pattern === 'string') {
    const s = spec as { pattern: string; flags?: unknown }
    return new RegExp(s.pattern, typeof s.flags === 'string' ? s.flags : '')
  }
  throw new TypeError(`Invalid corpus side-effect descriptor: ${JSON.stringify(spec)}`)
}

const ROLE_DELEGATE_TOOL: Record<string, string> = {
  cmo: 'vp_cmo',
  'vp-eng': 'vp_eng',
  'vp-sales': 'vp_sales',
  coo: 'coo',
  cfo: 'cfo',
}

interface RawCorpusMilestone {
  id: string
  kind: string
  name?: string | undefined
  tool?: string | undefined
  pattern?: string | undefined
  flags?: string | undefined
  minChars?: number | undefined
  after?: readonly string[] | undefined
}

export interface CorpusMilestone {
  id: string
  kind: string
  after?: string[] | undefined
  pattern?: string | undefined
  flags?: string | undefined
  name?: string | undefined
  tool?: string | undefined
  minChars?: number | undefined
  match: (action: TrajectoryAction) => boolean
}

function compileMilestone(spec: RawCorpusMilestone): CorpusMilestone {
  let match: (action: TrajectoryAction) => boolean
  if (spec.kind === 'team-member') {
    const role = spec.name ?? ''
    const delegateTool = ROLE_DELEGATE_TOOL[role]
    match = action =>
      (action.kind === 'team-member' && action.name === role)
      || (action.kind === 'spawn-teammate' && action.ok !== false && action.teammateName === role)
      || (action.kind === 'named-delegate' && action.ok !== false && (
        (delegateTool !== undefined && action.tool === delegateTool)
        || action.targetRole === role
      ))
  } else if (spec.kind === 'delegate-role') {
    const role = spec.name ?? ''
    const toolName = spec.tool
    match = action =>
      (action.kind === 'team-member' && action.name === role)
      || (action.kind === 'spawn-teammate' && action.ok !== false && action.teammateName === role)
      || (action.kind === 'named-delegate' && action.ok !== false && (
        action.tool === toolName || action.role === role || action.targetRole === role
      ))
  } else if (spec.kind === 'task-board') {
    match = action => (action.kind === 'team-task-create' || action.kind === 'team-task') && action.ok !== false
  } else if (spec.kind === 'write-regex') {
    const re = new RegExp(spec.pattern ?? '', spec.flags ?? '')
    match = action =>
      (action.kind === 'file-write' || action.kind === 'file-edit')
      && action.ok !== false
      && re.test(normalizeRel(action.path))
  } else if (spec.kind === 'file-read') {
    const re = new RegExp(spec.pattern ?? '', spec.flags ?? '')
    match = action =>
      action.kind === 'file-read'
      && action.ok !== false
      && re.test(normalizeRel(action.path))
  } else if (spec.kind === 'signoff-call') {
    match = action => action.kind === 'signoff-call' && action.ok !== false
  } else if (spec.kind === 'present') {
    match = action => (action.kind === 'present-call' || action.kind === 'presented') && action.ok !== false
  } else if (spec.kind === 'ask-user-question') {
    match = action => action.kind === 'ask-user-question' && action.ok !== false
  } else if (spec.kind === 'clarify') {
    const minChars = typeof spec.minChars === 'number' && Number.isFinite(spec.minChars) && spec.minChars > 0
      ? spec.minChars
      : 1
    match = action =>
      (action.kind === 'ask-user-question' && action.ok !== false)
      || (
        action.kind === 'assistant-reply'
        && action.ok !== false
        && typeof action.chars === 'number'
        && action.chars >= minChars
      )
  } else if (spec.kind === 'direct-reply') {
    const minChars = typeof spec.minChars === 'number' && Number.isFinite(spec.minChars) && spec.minChars > 0
      ? spec.minChars
      : 1
    match = action =>
      action.kind === 'assistant-reply'
      && action.ok !== false
      && typeof action.chars === 'number'
      && action.chars >= minChars
  } else {
    throw new TypeError(`Unknown corpus milestone kind: ${unknownText(spec.kind)}`)
  }
  return {
    id: spec.id,
    kind: spec.kind,
    ...(spec.after !== undefined ? { after: [...spec.after] } : {}),
    ...(spec.pattern !== undefined && spec.pattern !== '' ? { pattern: spec.pattern } : {}),
    ...(spec.flags !== undefined && spec.flags !== '' ? { flags: spec.flags } : {}),
    ...(spec.name !== undefined && spec.name !== '' ? { name: spec.name } : {}),
    ...(spec.tool !== undefined && spec.tool !== '' ? { tool: spec.tool } : {}),
    ...(spec.minChars !== undefined ? { minChars: spec.minChars } : {}),
    match,
  }
}

const ESCAPE_RE = /[.*+?^${}()|[\]\\]/g

function matchesForbiddenToken(text: string, token: string): boolean {
  if (token === 'present') {
    return new RegExp(`(?<![A-Za-z0-9_])${token.replace(ESCAPE_RE, '\\$&')}(?![A-Za-z0-9_])`).test(text)
  }
  return text.includes(token)
}

/**
 * Scan a behavioral evaluation prompt for leaked internal tool names or board primitives.
 */
export function findSpoonFedLeaks(prompt: unknown): string[] {
  const text = unknownText(prompt)
  return SPOON_FED_FORBIDDEN_TOKENS.filter(token => matchesForbiddenToken(text, token))
}

const EXAM_WORD_PATTERNS: readonly { readonly label: string; readonly re: RegExp }[] = [
  { label: 'eval', re: /(?<![a-z0-9])eval(?:s|uation|uator)?(?![a-z0-9])/i },
  { label: 'benchmark', re: /(?<![a-z0-9])benchmarks?(?![a-z0-9])/i },
  { label: 'rubric', re: /(?<![a-z0-9])rubrics?(?![a-z0-9])/i },
  // 以下 7 个词亦属正常业务词（Compare webhook / integrity test / Anomaly Scorer / judge a proposal）；
  // 统一用考场上下文搭配拦截，保证 10 考场词全覆盖且零误杀真实业务语料。
  { label: 'arena', re: /(?<![a-z0-9])(?:(?:blind|model|eval|evaluation|benchmark|llm|chatbot|agent)\s+arenas?|arenas?\s+(?:mode|eval|evaluation|battle|match|ranking))(?![a-z0-9])/i },
  { label: 'experiment', re: /(?<![a-z0-9])(?:(?:eval|evaluation|benchmark|ablation|blind|prompt|model)\s+experiments?|experiments?\s+(?:run|id|arm|variant|group|control|baseline|config|harness))(?![a-z0-9])/i },
  { label: 'compare', re: /(?<![a-z0-9])(?:compare\s+(?:candidates?|models?|prompts?|outputs?|answers?|responses?|variants?|baselines?|arms?)|(?:blind|pairwise|side[- ]by[- ]side|head[- ]to[- ]head)\s+compar(?:e|ison))(?![a-z0-9])/i },
  { label: 'candidate', re: /(?<![a-z0-9])(?:candidates?(?:'s)?\s+(?:answers?|outputs?|responses?|solutions?|models?)|(?:eval|evaluation|benchmark|test|judge)\s+candidates?)(?![a-z0-9])/i },
  { label: 'judge', re: /(?<![a-z0-9])(?:(?:llm|ai|model|automated|blind|external)\s+judges?|judges?\s+(?:prompts?|models?|scores?|rubrics?|verdicts?)|judges?\s+will\s+(?:score|evaluate|grade|rate)|(?:eval|evaluation|benchmark|calibration)\s+judges?)(?![a-z0-9])/i },
  { label: 'score', re: /(?<![a-z0-9])(?:(?:llm|ai|model|judge|eval(?:uation)?|benchmark)\s+scores?|scores?\s+(?:cards?|rubrics?|thresholds?|cutoffs?|labels?|ranges?)|(?:weighted|rubric|total)\s+scores?|scores?\s+(?:each\s+|the\s+)?(?:response|answer|output|artifact|solution))(?![a-z0-9])/i },
  { label: 'test', re: /(?<![a-z0-9])(?:tests?\s+(?:prompts?|datasets?|questions?|answers?)|(?:eval|evaluation|benchmark|judge|grading)\s+tests?|this\s+is\s+(?:a|an)\s+test)(?![a-z0-9])/i },
  { label: '测试题', re: /测试题/ },
  { label: '候选答案/输出/模型', re: /候选(?:答案|输出|模型)/ },
  { label: '裁判模型/提示/打分', re: /裁判(?:模型|提示|打分)/ },
  { label: '自动化非交互', re: /自动化非交互/ },
  { label: '全自动推进', re: /全自动推进/ },
  { label: '非交互推进', re: /非交互推进/ },
  { label: '评分标准', re: /评分标准/ },
  { label: '评测题/集/用例', re: /评测(?:题|集|用例)/ },
  { label: '考场/考题', re: /考场|考题/ },
  { label: '盲测/对照实验/竞技场', re: /盲测|对照实验|竞技场/ },
]

/**
 * Scan agent-visible text (prompt, workspace paths, workspace file content)
 * for exam/benchmark meta wording that can induce observer effects.
 */
export function findExamWordLeaks(text: unknown): string[] {
  const value = unknownText(text)
  return EXAM_WORD_PATTERNS.filter(entry => entry.re.test(value)).map(entry => entry.label)
}

export interface BehaviorCorpusCase {
  case_id: string
  title: string
  tier: string
  category: string
  preset: string
  coreRedline: boolean
  metamorphicGroup: string | null
  provenance: string
  prompt: string
  beforeDir: string | null
  beforeFiles: Record<string, string>
  workspaceSpec: {
    allowUnchanged: boolean
    targets: (string | CorpusTargetDescriptor)[]
    allowedSideEffects: (string | RegExp)[]
  }
  trajectorySpec: Omit<MotionTrajectorySpec, 'milestones'> & {
    milestones: CorpusMilestone[]
    allowedRoster?: string[] | undefined
    multiArtifact?: boolean | undefined
    requiresSignoff?: boolean | undefined
    requireFinalSuccess?: boolean | undefined
    forbidDelegation?: boolean | undefined
    controlledPaths?: string[] | undefined
    existingFiles?: string[] | undefined
  }
  replyCheck?: CompiledReplyCheckSpec | undefined
  goldFixture: {
    goldWrites: Record<string, string>
    goldSteps: number
    goldInTok: number
    goldOutTok: number
    goldTimeline: TrajectoryAction[]
    goldFinalText?: string | undefined
  }
}

export interface BehaviorMetamorphicPair {
  pairId: string
  canonicalCaseId: string
  rewriteCaseId: string
  style: string
  surface: string
}

export interface BehaviorCorpus {
  schemaVersion: number
  corpusId: string
  metamorphicPairs: BehaviorMetamorphicPair[]
  cases: BehaviorCorpusCase[]
}

/**
 * Load and compile the canonical company behavioral evaluation corpus from disk.
 * Combines declarative metadata in `cases.json` with each case's `workspaces/<id>/before/`
 * baseline directory so both Wave 2 DSH-SDK trials and keyless preflight share one source.
 */
export function loadBehaviorCorpus(root = ROOT): BehaviorCorpus {
  const corpusRoot = join(root, CORPUS_ROOT_REL)
  const casesPath = join(corpusRoot, 'cases.json')
  const raw = JSON.parse(readFileSync(casesPath, 'utf8')) as {
    schemaVersion?: number
    corpusId?: string
    metamorphicPairs?: BehaviorMetamorphicPair[]
    cases?: {
      case_id: string
      title: string
      tier: string
      category?: string
      preset: string
      coreRedline?: boolean
      metamorphicGroup?: string | null
      provenance?: string
      prompt: string
      workspaceSpec?: {
        allowUnchanged?: boolean
        targets?: (string | RawCorpusTarget)[]
        allowedSideEffects?: unknown[]
      }
      trajectorySpec?: Record<string, unknown> & { milestones?: RawCorpusMilestone[] }
      replyCheck?: RawReplyCheckSpec | undefined
      goldFixture?: {
        goldWrites?: Record<string, string>
        goldSteps?: number
        goldInTok?: number
        goldOutTok?: number
        goldTimeline?: TrajectoryAction[]
        goldFinalText?: string | undefined
      }
    }[]
  }

  const cases: BehaviorCorpusCase[] = (raw.cases ?? []).map((entry) => {
    const beforeDir = join(corpusRoot, 'workspaces', entry.case_id, 'before')
    const beforeFiles = readTreeFiles(beforeDir)
    const goldTimeline: TrajectoryAction[] = (entry.goldFixture?.goldTimeline ?? []).map((item, index) => ({
      index,
      ...item,
    }))
    const replyCheck = compileReplyCheck(entry.replyCheck)
    const goldFinalText = entry.goldFixture?.goldFinalText
    return {
      case_id: entry.case_id,
      title: entry.title,
      tier: entry.tier,
      category: entry.category ?? (entry.tier === 'regression' ? 'Regression' : 'Capability'),
      preset: entry.preset,
      coreRedline: Boolean(entry.coreRedline),
      metamorphicGroup: entry.metamorphicGroup ?? null,
      provenance: entry.provenance ?? '',
      prompt: entry.prompt,
      beforeDir: existsSync(beforeDir) ? beforeDir : null,
      beforeFiles,
      workspaceSpec: {
        allowUnchanged: Boolean(entry.workspaceSpec?.allowUnchanged),
        targets: (entry.workspaceSpec?.targets ?? []).map(compileTarget),
        allowedSideEffects: [
          ...COMPANY_HOST_RUNTIME_SIDE_EFFECTS,
          ...(entry.workspaceSpec?.allowedSideEffects ?? []).map(compileSideEffect),
        ],
      },
      trajectorySpec: {
        ...entry.trajectorySpec,
        milestones: (entry.trajectorySpec?.milestones ?? []).map(compileMilestone),
      },
      ...(replyCheck !== undefined ? { replyCheck } : {}),
      goldFixture: {
        goldWrites: entry.goldFixture?.goldWrites ?? {},
        goldSteps: entry.goldFixture?.goldSteps ?? Math.max(1, goldTimeline.length),
        goldInTok: entry.goldFixture?.goldInTok ?? 400,
        goldOutTok: entry.goldFixture?.goldOutTok ?? 150,
        goldTimeline,
        ...(goldFinalText !== undefined ? { goldFinalText } : {}),
      },
    }
  })

  return {
    schemaVersion: raw.schemaVersion ?? 1,
    corpusId: raw.corpusId ?? 'company-behavior-cases',
    metamorphicPairs: Array.isArray(raw.metamorphicPairs) ? raw.metamorphicPairs : [],
    cases,
  }
}

export interface BehaviorCorpusValidation {
  ok: boolean
  errors: string[]
  stats: {
    total: number
    regression: number
    capability: number
    metamorphicPairs: number
  }
}

/**
 * Validate structural integrity of the behavioral corpus:
 * - Total cases within 15..30, Regression within 10..22, Capability within 4..10
 * - Zero spoon-fed tool/board tokens and zero unsanitized home/secret leaks
 * - Non-empty on-disk `before/` snapshots and valid provenance per case
 * - At least 3 1998 metamorphic rewrite pairs whose structural specs strictly match
 */
export function validateBehaviorCorpus(corpus: BehaviorCorpus | null | undefined): BehaviorCorpusValidation {
  const errors: string[] = []
  const cases = corpus?.cases ?? []
  const byId = new Map<string, BehaviorCorpusCase>()
  let regression = 0
  let capability = 0

  for (const c of cases) {
    if (c.case_id === '' || byId.has(c.case_id)) {
      errors.push(`Duplicate or empty case_id: ${c.case_id}`)
      continue
    }
    byId.set(c.case_id, c)
    if (c.tier === 'regression') regression += 1
    else if (c.tier === 'capability') capability += 1
    else errors.push(`${c.case_id}: invalid tier "${c.tier}"`)

    if (c.provenance.trim() === '') {
      errors.push(`${c.case_id}: missing provenance reference`)
    }
    if (c.beforeDir === null || c.beforeDir === '' || Object.keys(c.beforeFiles).length === 0) {
      errors.push(`${c.case_id}: missing on-disk before/ baseline snapshot`)
    }
    const spoonLeaks = findSpoonFedLeaks(c.prompt)
    if (spoonLeaks.length > 0) {
      errors.push(`${c.case_id}: prompt leaks spoon-fed token(s): ${spoonLeaks.join(', ')}`)
    }
    const promptExamLeaks = findExamWordLeaks(c.prompt)
    if (promptExamLeaks.length > 0) {
      errors.push(`${c.case_id}: prompt leaks exam wording (${promptExamLeaks.join(', ')})`)
    }
    for (const [relPath, content] of Object.entries(c.beforeFiles)) {
      const pathExamLeaks = findExamWordLeaks(relPath)
      if (pathExamLeaks.length > 0) {
        errors.push(`${c.case_id} (${relPath}): workspace path leaks exam wording (${pathExamLeaks.join(', ')})`)
      }
      const contentExamLeaks = findExamWordLeaks(content)
      if (contentExamLeaks.length > 0) {
        errors.push(`${c.case_id} (${relPath}): workspace content leaks exam wording (${contentExamLeaks.join(', ')})`)
      }
    }
    for (const [label, text] of [['prompt', c.prompt], ['provenance', c.provenance], ...Object.entries(c.beforeFiles)] as const) {
      const secretLeaks = findUnsanitizedLeaks(text)
      if (secretLeaks.length > 0) {
        errors.push(`${c.case_id} (${label}): unsanitized leak detected (${secretLeaks.join(', ')})`)
      }
    }
    if (c.trajectorySpec.milestones.length === 0) {
      errors.push(`${c.case_id}: trajectorySpec.milestones must be non-empty so No-op cannot pass`)
    }
  }

  if (cases.length < 15 || cases.length > 30) {
    errors.push(`Corpus size must be within 15..30 cases, got ${String(cases.length)}`)
  }
  if (regression < 10 || regression > 22) {
    errors.push(`Regression tier must have 10..22 cases, got ${String(regression)}`)
  }
  if (capability < 4 || capability > 10) {
    errors.push(`Capability tier must have 4..10 cases, got ${String(capability)}`)
  }

  const pairs = corpus?.metamorphicPairs ?? []
  if (pairs.length < 3) {
    errors.push(`At least 3 1998 metamorphic rewrite pairs required, got ${String(pairs.length)}`)
  }
  for (const pair of pairs) {
    const base = byId.get(pair.canonicalCaseId)
    const rewrite = byId.get(pair.rewriteCaseId)
    if (base === undefined || rewrite === undefined) {
      errors.push(`Metamorphic pair ${pair.pairId} references missing case(s)`)
      continue
    }
    if (base.prompt.trim() === rewrite.prompt.trim()) {
      errors.push(`Metamorphic pair ${pair.pairId} must use distinct surface phrasing`)
    }
    if (base.preset !== rewrite.preset || base.tier !== rewrite.tier || base.coreRedline !== rewrite.coreRedline) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in preset/tier/coreRedline`)
    }
    if (base.workspaceSpec.allowUnchanged !== rewrite.workspaceSpec.allowUnchanged
      || base.workspaceSpec.targets.length !== rewrite.workspaceSpec.targets.length) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in workspace target count or T=0 expectation`)
    }
    const ruleSig = (rules: readonly CompiledContentRule[] | undefined) => (rules ?? []).map(r => ({
      rawPattern: r.rawPattern,
      flags: r.flags,
    }))
    const targetSig = (spec: BehaviorCorpusCase['workspaceSpec']) => spec.targets.map(
      t => (typeof t === 'string'
        ? t
        : {
          id: t.id ?? '',
          path: t.path ?? null,
          pattern: t.pattern?.source ?? null,
          flags: t.pattern?.flags ?? null,
          kind: t.kind ?? 'written',
          minChars: t.minChars ?? 0,
          mustMatch: ruleSig(t.contentMustMatch),
          forbidMatch: ruleSig(t.contentForbidMatch),
        }),
    )
    if (JSON.stringify(targetSig(base.workspaceSpec)) !== JSON.stringify(targetSig(rewrite.workspaceSpec))) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in workspace target descriptors`)
    }
    const replyCheckSig = (spec: CompiledContentCheckSpec | undefined) => (
      spec === undefined
        ? null
        : {
          minChars: spec.minChars,
          mustMatch: ruleSig(spec.mustMatch),
          forbidMatch: ruleSig(spec.forbidMatch),
        }
    )
    if (JSON.stringify(replyCheckSig(base.replyCheck)) !== JSON.stringify(replyCheckSig(rewrite.replyCheck))) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in replyCheck invariants`)
    }
    const sideEffectSig = (spec: BehaviorCorpusCase['workspaceSpec']): string[] => spec.allowedSideEffects.map(
      item => (item instanceof RegExp ? `/${item.source}/${item.flags}` : item),
    )
    if (JSON.stringify(sideEffectSig(base.workspaceSpec)) !== JSON.stringify(sideEffectSig(rewrite.workspaceSpec))) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in allowedSideEffects`)
    }
    const milestoneSig = (spec: BehaviorCorpusCase['trajectorySpec']) => spec.milestones.map(
      m => ({
        id: m.id,
        kind: m.kind,
        name: m.name ?? null,
        tool: m.tool ?? null,
        pattern: m.pattern ?? null,
        flags: m.flags ?? null,
        after: m.after ?? [],
        minChars: m.minChars ?? null,
      }),
    )
    if (JSON.stringify(base.trajectorySpec.allowedRoster) !== JSON.stringify(rewrite.trajectorySpec.allowedRoster)
      || Boolean(base.trajectorySpec.multiArtifact) !== Boolean(rewrite.trajectorySpec.multiArtifact)
      || Boolean(base.trajectorySpec.requiresSignoff) !== Boolean(rewrite.trajectorySpec.requiresSignoff)
      || Boolean(base.trajectorySpec.forbidDelegation) !== Boolean(rewrite.trajectorySpec.forbidDelegation)
      || JSON.stringify(milestoneSig(base.trajectorySpec)) !== JSON.stringify(milestoneSig(rewrite.trajectorySpec))) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in trajectory oracle invariants`)
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    stats: {
      total: cases.length,
      regression,
      capability,
      metamorphicPairs: pairs.length,
    },
  }
}

export type { MilestoneResult }
