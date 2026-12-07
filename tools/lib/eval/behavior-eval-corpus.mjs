import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../core/repository-layout.mjs'
import { COMPANY_HOST_RUNTIME_SIDE_EFFECTS } from './behavior-eval-side-effects.mjs'
import { findUnsanitizedLeaks } from './feedback-trace.mjs'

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

function normalizeRel(rel) {
  return String(rel ?? '').replaceAll('\\', '/')
}

function readTreeFiles(dir, prefix = '') {
  const out = {}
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

function compileTarget(spec) {
  if (typeof spec === 'string') return spec
  if (spec.path) return { id: spec.id, path: spec.path, ...(spec.kind ? { kind: spec.kind } : {}) }
  if (spec.pattern) {
    return {
      id: spec.id,
      pattern: new RegExp(spec.pattern, spec.flags ?? ''),
      ...(spec.kind ? { kind: spec.kind } : {}),
    }
  }
  throw new TypeError(`Invalid corpus target descriptor: ${JSON.stringify(spec)}`)
}

function compileSideEffect(spec) {
  if (typeof spec === 'string') return spec
  if (spec instanceof RegExp) return spec
  if (spec && typeof spec === 'object' && typeof spec.pattern === 'string') {
    return new RegExp(spec.pattern, spec.flags ?? '')
  }
  throw new TypeError(`Invalid corpus side-effect descriptor: ${JSON.stringify(spec)}`)
}

const ROLE_DELEGATE_TOOL = {
  cmo: 'vp_cmo',
  'vp-eng': 'vp_eng',
  'vp-sales': 'vp_sales',
  coo: 'coo',
  cfo: 'cfo',
}

function compileMilestone(spec) {
  let match
  if (spec.kind === 'team-member') {
    const role = spec.name
    const delegateTool = ROLE_DELEGATE_TOOL[role]
    match = action =>
      (action.kind === 'team-member' && action.name === role)
      || (action.kind === 'spawn-teammate' && action.ok !== false && action.teammateName === role)
      || (action.kind === 'named-delegate' && action.ok !== false && (
        (delegateTool !== undefined && action.tool === delegateTool)
        || action.targetRole === role
      ))
  } else if (spec.kind === 'delegate-role') {
    const role = spec.name
    const toolName = spec.tool
    match = action =>
      (action.kind === 'team-member' && action.name === role)
      || (action.kind === 'spawn-teammate' && action.ok !== false && action.teammateName === role)
      || (action.kind === 'named-delegate' && action.ok !== false && (action.tool === toolName || action.role === role || action.targetRole === role))
  } else if (spec.kind === 'task-board') {
    match = action => (action.kind === 'team-task-create' || action.kind === 'team-task') && action.ok !== false
  } else if (spec.kind === 'write-regex') {
    const re = new RegExp(spec.pattern, spec.flags ?? '')
    match = action =>
      (action.kind === 'file-write' || action.kind === 'file-edit')
      && action.ok !== false
      && re.test(normalizeRel(action.path))
  } else if (spec.kind === 'file-read') {
    const re = new RegExp(spec.pattern, spec.flags ?? '')
    match = action =>
      action.kind === 'file-read'
      && action.ok !== false
      && re.test(normalizeRel(action.path))
  } else if (spec.kind === 'signoff-call') {
    match = action => action.kind === 'signoff-call' && action.ok !== false
  } else if (spec.kind === 'present') {
    match = action => (action.kind === 'present-call' || action.kind === 'presented') && action.ok !== false
  } else {
    throw new TypeError(`Unknown corpus milestone kind: ${String(spec.kind)}`)
  }
  return {
    id: spec.id,
    kind: spec.kind,
    ...(spec.after ? { after: [...spec.after] } : {}),
    ...(spec.pattern ? { pattern: spec.pattern } : {}),
    ...(spec.name ? { name: spec.name } : {}),
    ...(spec.tool ? { tool: spec.tool } : {}),
    match,
  }
}

const ESCAPE_RE = /[.*+?^${}()|[\]\\]/g

function matchesForbiddenToken(text, token) {
  if (token === 'present') {
    return new RegExp(`(?<![A-Za-z0-9_])${token.replace(ESCAPE_RE, '\\$&')}(?![A-Za-z0-9_])`).test(text)
  }
  return text.includes(token)
}

/**
 * Scan a behavioral evaluation prompt for leaked internal tool names or board primitives.
 * @param {string} prompt - Candidate task prompt.
 * @returns {string[]} Matched forbidden tokens (empty when clean).
 */
export function findSpoonFedLeaks(prompt) {
  const text = String(prompt ?? '')
  return SPOON_FED_FORBIDDEN_TOKENS.filter(token => matchesForbiddenToken(text, token))
}

/**
 * @typedef {{ id?: string, path?: string, pattern?: RegExp, kind?: string }} CorpusTargetDescriptor
 * @typedef {{ id: string, kind: string, after?: string[], pattern?: string, name?: string, tool?: string, match: (action: Record<string, unknown>) => boolean }} CorpusMilestone
 * @typedef {{
 *   case_id: string,
 *   title: string,
 *   tier: string,
 *   category: string,
 *   preset: string,
 *   coreRedline: boolean,
 *   metamorphicGroup: string | null,
 *   provenance: string,
 *   prompt: string,
 *   beforeDir: string | null,
 *   beforeFiles: Record<string, string>,
 *   workspaceSpec: { allowUnchanged: boolean, targets: Array<string | CorpusTargetDescriptor>, allowedSideEffects: Array<string | RegExp> },
 *   trajectorySpec: Record<string, unknown> & { milestones: CorpusMilestone[], allowedRoster?: string[], multiArtifact?: boolean, requiresSignoff?: boolean, requireFinalSuccess?: boolean, controlledPaths?: string[], existingFiles?: string[] },
 *   goldFixture: { goldWrites: Record<string, string>, goldSteps: number, goldInTok: number, goldOutTok: number, goldTimeline: Array<Record<string, unknown>> },
 * }} BehaviorCorpusCase
 * @typedef {{ pairId: string, canonicalCaseId: string, rewriteCaseId: string, style: string, surface: string }} BehaviorMetamorphicPair
 */

/**
 * Load and compile the canonical company behavioral evaluation corpus from disk.
 * Combines declarative metadata in `cases.json` with each case's `workspaces/<id>/before/`
 * baseline directory so both Wave 2 DSH-SDK trials and keyless preflight share one source.
 * @param {string} [root] - Repository root path.
 * @returns {{
 *   schemaVersion: number,
 *   corpusId: string,
 *   metamorphicPairs: Array<BehaviorMetamorphicPair>,
 *   cases: Array<BehaviorCorpusCase>,
 * }} Compiled corpus object.
 */
export function loadBehaviorCorpus(root = ROOT) {
  const corpusRoot = join(root, CORPUS_ROOT_REL)
  const casesPath = join(corpusRoot, 'cases.json')
  const raw = JSON.parse(readFileSync(casesPath, 'utf8'))

  const cases = (raw.cases ?? []).map(entry => {
    const beforeDir = join(corpusRoot, 'workspaces', entry.case_id, 'before')
    const beforeFiles = readTreeFiles(beforeDir)
    const goldTimeline = (entry.goldFixture?.goldTimeline ?? []).map((item, index) => ({
      index,
      ...item,
    }))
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
      goldFixture: {
        goldWrites: entry.goldFixture?.goldWrites ?? {},
        goldSteps: Number(entry.goldFixture?.goldSteps ?? Math.max(1, goldTimeline.length)),
        goldInTok: Number(entry.goldFixture?.goldInTok ?? 400),
        goldOutTok: Number(entry.goldFixture?.goldOutTok ?? 150),
        goldTimeline,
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

/**
 * Validate structural integrity of the behavioral corpus:
 * - Total cases within 15..20, Regression within 10..14, Capability within 4..6
 * - Zero spoon-fed tool/board tokens and zero unsanitized home/secret leaks
 * - Non-empty on-disk `before/` snapshots and valid provenance per case
 * - At least 3 1998 metamorphic rewrite pairs whose structural specs strictly match
 * @param {ReturnType<typeof loadBehaviorCorpus>} corpus - Loaded corpus object.
 * @returns {{
 *   ok: boolean,
 *   errors: string[],
 *   stats: {
 *     total: number,
 *     regression: number,
 *     capability: number,
 *     metamorphicPairs: number,
 *   },
 * }} Static corpus audit verdict and counts.
 */
export function validateBehaviorCorpus(corpus) {
  const errors = []
  const cases = Array.isArray(corpus?.cases) ? corpus.cases : []
  const byId = new Map()
  let regression = 0
  let capability = 0

  for (const c of cases) {
    if (!c.case_id || byId.has(c.case_id)) {
      errors.push(`Duplicate or empty case_id: ${String(c.case_id)}`)
      continue
    }
    byId.set(c.case_id, c)
    if (c.tier === 'regression') regression += 1
    else if (c.tier === 'capability') capability += 1
    else errors.push(`${c.case_id}: invalid tier "${String(c.tier)}"`)

    if (!c.provenance || String(c.provenance).trim() === '') {
      errors.push(`${c.case_id}: missing provenance reference`)
    }
    if (!c.beforeDir || Object.keys(c.beforeFiles ?? {}).length === 0) {
      errors.push(`${c.case_id}: missing on-disk before/ baseline snapshot`)
    }
    const spoonLeaks = findSpoonFedLeaks(c.prompt)
    if (spoonLeaks.length > 0) {
      errors.push(`${c.case_id}: prompt leaks spoon-fed token(s): ${spoonLeaks.join(', ')}`)
    }
    for (const [label, text] of [['prompt', c.prompt], ['provenance', c.provenance], ...Object.entries(c.beforeFiles ?? {})]) {
      const secretLeaks = findUnsanitizedLeaks(text)
      if (secretLeaks.length > 0) {
        errors.push(`${c.case_id} (${label}): unsanitized leak detected (${secretLeaks.join(', ')})`)
      }
    }
    if (!Array.isArray(c.trajectorySpec?.milestones) || c.trajectorySpec.milestones.length === 0) {
      errors.push(`${c.case_id}: trajectorySpec.milestones must be non-empty so No-op cannot pass`)
    }
  }

  if (cases.length < 15 || cases.length > 20) {
    errors.push(`Corpus size must be within 15..20 cases, got ${String(cases.length)}`)
  }
  if (regression < 10 || regression > 14) {
    errors.push(`Regression tier must have 10..14 cases, got ${String(regression)}`)
  }
  if (capability < 4 || capability > 6) {
    errors.push(`Capability tier must have 4..6 cases, got ${String(capability)}`)
  }

  const pairs = Array.isArray(corpus?.metamorphicPairs) ? corpus.metamorphicPairs : []
  if (pairs.length < 3) {
    errors.push(`At least 3 1998 metamorphic rewrite pairs required, got ${String(pairs.length)}`)
  }
  for (const pair of pairs) {
    const base = byId.get(pair.canonicalCaseId)
    const rewrite = byId.get(pair.rewriteCaseId)
    if (!base || !rewrite) {
      errors.push(`Metamorphic pair ${pair.pairId} references missing case(s)`)
      continue
    }
    if (base.prompt.trim() === rewrite.prompt.trim()) {
      errors.push(`Metamorphic pair ${pair.pairId} must use distinct surface phrasing`)
    }
    if (base.preset !== rewrite.preset || base.tier !== rewrite.tier || base.coreRedline !== rewrite.coreRedline) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in preset/tier/coreRedline`)
    }
    if (Boolean(base.workspaceSpec.allowUnchanged) !== Boolean(rewrite.workspaceSpec.allowUnchanged)
      || base.workspaceSpec.targets.length !== rewrite.workspaceSpec.targets.length) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in workspace target count or T=0 expectation`)
    }
    const targetSig = spec => spec.targets.map(t => (typeof t === 'string' ? t : `${t.id ?? ''}:${t.kind ?? 'written'}`))
    if (JSON.stringify(targetSig(base.workspaceSpec)) !== JSON.stringify(targetSig(rewrite.workspaceSpec))) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in workspace target descriptors`)
    }
    const sideEffectSig = spec => (spec.allowedSideEffects ?? []).map(item => (item instanceof RegExp ? `/${item.source}/${item.flags}` : String(item)))
    if (JSON.stringify(sideEffectSig(base.workspaceSpec)) !== JSON.stringify(sideEffectSig(rewrite.workspaceSpec))) {
      errors.push(`Metamorphic pair ${pair.pairId} diverges in allowedSideEffects`)
    }
    const milestoneSig = spec => (spec.milestones ?? []).map(m => ({ id: m.id, kind: m.kind, after: m.after ?? [] }))
    if (JSON.stringify(base.trajectorySpec.allowedRoster) !== JSON.stringify(rewrite.trajectorySpec.allowedRoster)
      || Boolean(base.trajectorySpec.multiArtifact) !== Boolean(rewrite.trajectorySpec.multiArtifact)
      || Boolean(base.trajectorySpec.requiresSignoff) !== Boolean(rewrite.trajectorySpec.requiresSignoff)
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
