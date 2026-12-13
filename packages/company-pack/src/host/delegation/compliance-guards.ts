/**
 * Deterministic compliance guards sunk from role persona crutches (`Eval Wave 4 Slice 4B`).
 *
 * Uses `@deepseek-ai/dsh-tools` monotonic `ctx.tools.guard()` (runs synchronously after every
 * `tools/pre-execute` listener; returning a reason string denies execution regardless of other
 * listener ordering) backed by `scope.effect()` so HMR/agent dispose leaves zero leaks:
 * 1. **Deliverable ownership & upstream MRD guard (`write` / `edit` / `apply_patch`)**: blocks non-CEO writes to
 *    `final.md`, blocks cross-role ghostwriting of named functional drafts (`drafts/mrd.md`,
 *    `strs.md`, `prd.md`, `vp-eng.md`, `cfo.md`, `coo.md`, `vp-sales.md`) using real composed
 *    functional presets (and optional `subagents.namesOf` fallback for forked seats), and blocks
 *    writing `drafts/prd.md` when upstream `drafts/mrd.md` does not yet exist in the deliverable dir.
 * 2. **Roster-bound delegation guard**: blocks CEO from calling named VP tools (`vp_eng`, `vp_sales`,
 *    `vp_cmo`, `coo`, `cfo`) for roles absent from `.dsh-company/kb/org.md`, and blocks all
 *    company-scoped presets (executive and support roles) from naming generic `subagent` /
 *    `subagent_fork` workers after other company functions (`ceo`/`cmo`/`vp-eng`/`vp-sales`/`coo`/`cfo`).
 */
import type { Context } from '@deepseek-ai/cordis'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, posix, resolve } from 'node:path'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { companyLogger, recordCompanySessionTrace } from '../logging/host-observability.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { findCompanyWorkspaceRoot, resolvePhysicalPath } from '../run-bundle/paths.ts'
import { extractApplyPatchPaths } from '../fs/workspace-fence-rules.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'

const COMPANY_ROLE_SET = new Set(['ceo', 'cmo', 'vp-eng', 'vp-sales', 'coo', 'cfo'])
const DEFAULT_DIRECT_REPORTS = ['cmo', 'vp-eng', 'vp-sales', 'coo', 'cfo'] as const

function isCompanyScopedPreset(preset: string | undefined): preset is string {
  return preset !== undefined && (COMPANY_ROLE_SET.has(preset) || isSupportPreset(preset))
}

const DRAFT_OWNER_BY_FILE: Readonly<Record<string, string>> = {
  'mrd.md': 'cmo',
  'strs.md': 'cmo',
  'prd.md': 'vp-eng',
  'vp-eng.md': 'vp-eng',
  'cfo.md': 'cfo',
  'coo.md': 'coo',
  'vp-sales.md': 'vp-sales',
}

const ROLE_ALIASES: Readonly<Record<string, string>> = {
  vp_eng: 'vp-eng',
  'vp-eng': 'vp-eng',
  vpeng: 'vp-eng',
  vp_cmo: 'cmo',
  'vp-cmo': 'cmo',
  cmo: 'cmo',
  vp_sales: 'vp-sales',
  'vp-sales': 'vp-sales',
  vpsales: 'vp-sales',
  coo: 'coo',
  cfo: 'cfo',
  ceo: 'ceo',
}

interface GuardTools {
  guard(guard: (exec: ToolExecutionView) => string | undefined): () => void
}

/** Structural minimum consumed from `@deepseek-ai/dsh-tools` `ToolExecution`. */
export interface ToolExecutionView {
  readonly name: string
  readonly arguments?: unknown
  readonly agent?: AgentLike
}

const CEO_NAMED_VP_TOOLS: Readonly<Record<string, string>> = {
  vp_eng: 'vp-eng',
  vp_sales: 'vp-sales',
  vp_cmo: 'cmo',
  coo: 'coo',
  cfo: 'cfo',
}

interface SubagentsNamesReader {
  namesOf?(agent: unknown): { readonly self?: string; readonly parent?: string }
}

interface AgentLike {
  readonly ctx: Context
  readonly session?: {
    readonly header?: {
      readonly cwd?: string
    }
  }
}

interface WorkingDirectoryReader {
  get?(session: unknown): string
}

export interface ComplianceGuardDeps {
  readonly readText?: (absPath: string) => string | undefined
  readonly fileExists?: (absPath: string) => boolean
  readonly agentName?: string
  readonly isChild?: boolean
  readonly cwd?: string
}

function resolveLiveAgentCwd(agent: AgentLike | undefined, hostCtx?: Context): string | undefined {
  const session = agent?.session
  if (session !== undefined) {
    const readFrom = (targetCtx: Context | undefined): string | undefined => {
      if (targetCtx === undefined) return undefined
      try {
        const get = (targetCtx as unknown as { get?: (name: string) => unknown }).get
        const service = typeof get === 'function' ? get.call(targetCtx, 'workingDirectory') as WorkingDirectoryReader | undefined : undefined
        const live = service?.get?.(session)
        return typeof live === 'string' && live.trim() !== '' ? live : undefined
      } catch {
        return undefined
      }
    }
    const live = readFrom(agent?.ctx) ?? readFrom(hostCtx)
    if (live !== undefined) return live
  }
  return session?.header?.cwd
}

function defaultReadText(absPath: string): string | undefined {
  if (!existsSync(absPath)) return undefined
  try {
    return readFileSync(absPath, 'utf8')
  } catch (error) {
    void error
    return undefined
  }
}

function canonicalRoleName(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined
  const key = raw.trim().toLowerCase()
  if (key in ROLE_ALIASES) return ROLE_ALIASES[key]
  const compact = key.replace(/[\s_]+/g, '-')
  if (compact in ROLE_ALIASES) return ROLE_ALIASES[compact]
  for (const [token, roleId] of Object.entries(ROLE_ALIASES)) {
    if (token.length >= 3 && (compact.startsWith(`${token}-`) || compact.startsWith(`${token}:`))) {
      return roleId
    }
  }
  return undefined
}

function extractWritePaths(toolName: string, args: unknown): readonly string[] {
  if (args === null || typeof args !== 'object') return []
  const record = args as Record<string, unknown>
  if (toolName === 'apply_patch') {
    const input = record.input
    return typeof input === 'string' && input.trim() !== '' ? extractApplyPatchPaths(input) : []
  }
  const candidate = record.path ?? record.file_path ?? record.filePath
  return typeof candidate === 'string' && candidate.trim() !== '' ? [candidate.trim()] : []
}

function extractSpawnName(args: unknown): string | undefined {
  if (args === null || typeof args !== 'object') return undefined
  const candidate = (args as Record<string, unknown>).name
  return typeof candidate === 'string' && candidate.trim() !== '' ? candidate.trim() : undefined
}

interface ParsedDeliverableTarget {
  readonly slug: string
  readonly isFinal: boolean
  readonly draftFile: string | undefined
  readonly absPath: string | undefined
}

function matchNormalizedDeliverable(normPath: string, absPath: string | undefined): ParsedDeliverableTarget | undefined {
  const norm = normPath.replaceAll('\\', '/').replace(/\/+/g, '/')
  const marker = `${RUN_BUNDLE_PATHS.deliverables.toLowerCase()}/`
  const idx = norm.toLowerCase().indexOf(marker)
  if (idx === -1) return undefined
  const rest = norm.slice(idx + marker.length)
  const parts = rest.split('/').filter(Boolean)
  if (parts.length < 2) return undefined
  const slug = parts[0] as string
  const leaf = (parts[1] ?? '').toLowerCase()
  const isFinal = parts.length === 2 && leaf === 'final.md'
  const draftFile = parts.length === 3 && leaf === 'drafts' ? (parts[2] as string).toLowerCase() : undefined
  return { slug, isFinal, draftFile, absPath }
}

function parseDeliverableTarget(rawPath: string, cwd: string | undefined): ParsedDeliverableTarget | undefined {
  let absPath: string | undefined
  if (isAbsolute(rawPath)) absPath = resolve(rawPath)
  else if (typeof cwd === 'string' && cwd.trim() !== '') absPath = resolve(cwd, rawPath)

  // BUG-536：fs-local 落盘会解引用软链；先按物理解引用路径匹配真实目标，再回退词法归一化路径（防 `drafts/cmo.md -> ../final.md` 或 `notes.md -> final.md` 绕过）。
  if (absPath !== undefined) {
    const physical = resolvePhysicalPath(rawPath, cwd ?? absPath)
    if (physical !== absPath) {
      const physMatch = matchNormalizedDeliverable(physical, physical)
      if (physMatch !== undefined) return physMatch
    }
    return matchNormalizedDeliverable(absPath, absPath)
  }

  // Lexical `.` / `..` normalization prevents traversal bypasses such as `drafts/../final.md` or `./final.md`
  return matchNormalizedDeliverable(posix.normalize(rawPath.replaceAll('\\', '/')), undefined)
}

const ORG_ROLE_TOKEN_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['cmo', /(?:^|[^a-z0-9-])(?:vp[-_]?cmo|cmo)(?:[^a-z0-9-]|$)/i],
  ['vp-eng', /(?:^|[^a-z0-9-])(?:vp[-_]?eng|vpeng)(?:[^a-z0-9-]|$)/i],
  ['vp-sales', /(?:^|[^a-z0-9-])(?:vp[-_]?sales|vpsales)(?:[^a-z0-9-]|$)/i],
  ['coo', /(?:^|[^a-z0-9-])coo(?:[^a-z0-9-]|$)/i],
  ['cfo', /(?:^|[^a-z0-9-])cfo(?:[^a-z0-9-]|$)/i],
]

const ORG_VACANCY_RE = new RegExp(
  [
    '\\b(?:vacant|removed|unfilled|eliminated|tbd|none|unassigned|open\\s+seat)\\b',
    '\\bnot\\s+(?:staffed|filled|hired|active|appointed)\\b',
    '(?:\\u7a7a\\u7f3a|\\u672a\\u8bbe|\\u88c1\\u64a4|\\u5df2\\u64a4|\\u6682\\u65e0|\\u5f85\\u62db)',
  ].join('|'),
  'i',
)

const ORG_ZERO_COUNT_RE = /(?:[:=(,]\s*0\b|\(\s*(?:[^)]*,\s*)?0\s*\)|\b0\s*(?:people|staff|seats?|\u4eba|\u540d)\b)/i
const ORG_SKIP_SECTION_RE = /^#{1,6}\s+(?:company\s+facts|notes|history|changelog|rules|derived|appendix)\b/i
const ORG_STRIKE_RE = /~~([^~]+)~~/g
const ORG_TABLE_SEPARATOR_RE = /^\|?(?:\s*:?-{3,}:?\s*\|)+(?:\s*:?-{3,}:?\s*\|?)?$/
const ORG_BARE_ROLE_RE = /^\s*(?:vp[-_\s]?eng|vp[-_\s]?sales|vp[-_\s]?cmo|vpeng|vpsales|cmo|coo|cfo)\s*$/i
const ORG_KV_ROLE_RE = /^\s*(?:vp[-_\s]?eng|vp[-_\s]?sales|vp[-_\s]?cmo|vpeng|vpsales|cmo|coo|cfo)\s*[:=]/i

function rolesMentionedInText(text: string): string[] {
  const matched: string[] = []
  for (const [role, re] of ORG_ROLE_TOKEN_PATTERNS) {
    if (re.test(text)) matched.push(role)
  }
  return matched
}

function recordOrgLineRoles(
  text: string,
  forceInactive: boolean,
  active: Set<string>,
  inactive: Set<string>,
): void {
  for (const strike of text.matchAll(ORG_STRIKE_RE)) {
    for (const role of rolesMentionedInText(strike[1] ?? '')) inactive.add(role)
  }
  const rest = text.replace(ORG_STRIKE_RE, ' ')
  const roles = rolesMentionedInText(rest)
  if (roles.length === 0) return
  const isInactive = forceInactive || ORG_VACANCY_RE.test(rest) || ORG_ZERO_COUNT_RE.test(rest)
  const target = isInactive ? inactive : active
  for (const role of roles) target.add(role)
}

/**
 * Extract rostered company direct-report role IDs from `.dsh-company/kb/org.md`.
 * Parses headings, roster tables (treating numeric `Count = 0` or vacancy/removal markers as
 * inactive), and bullet/key-value entries while ignoring HTML comments, fenced blocks, and
 * derived footer prose sections. Non-empty files with zero staffed direct reports (e.g. solo CEO)
 * return an empty set; only missing or whitespace-only files fall back to `DEFAULT_DIRECT_REPORTS`.
 * @param orgText - Contents of `.dsh-company/kb/org.md`, or undefined if absent.
 * @returns Allowed teammate role ids for CEO roster checks.
 */
export function parseOrgRosterDirectReports(orgText: string | undefined): ReadonlySet<string> {
  if (typeof orgText !== 'string' || orgText.trim() === '') {
    return new Set(DEFAULT_DIRECT_REPORTS)
  }
  const cleanText = orgText.replace(/<!--[\s\S]*?-->/g, ' ')
  const active = new Set<string>()
  const inactive = new Set<string>()
  let inCodeFence = false
  let skipLevel: number | undefined

  for (const rawLine of cleanText.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (/^```|^~~~/.test(trimmed)) {
      inCodeFence = !inCodeFence
      continue
    }
    if (inCodeFence || trimmed === '' || trimmed.startsWith('>')) continue

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (heading !== null) {
      const level = (heading[1] ?? '#').length
      if (skipLevel !== undefined && level <= skipLevel) skipLevel = undefined
      if (ORG_SKIP_SECTION_RE.test(trimmed)) {
        skipLevel = level
        continue
      }
      if (skipLevel !== undefined) continue
      recordOrgLineRoles(heading[2] ?? '', false, active, inactive)
      continue
    }

    if (skipLevel !== undefined) continue

    if (trimmed.startsWith('|')) {
      if (ORG_TABLE_SEPARATOR_RE.test(trimmed)) continue
      const cells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim())
      if (
        cells.length >= 2
        && /^(?:position|role|function|title|\u804c\u4f4d|\u89d2\u8272)$/i.test(cells[0] ?? '')
        && /^(?:count|headcount|status|seats?|\u4eba\u6570|\u72b6\u6001)$/i.test(cells[1] ?? '')
      ) {
        continue
      }
      const identityText = cells.length >= 3 && /^\d+$/.test(cells[2] ?? '')
        ? `${cells[0] ?? ''} ${cells[1] ?? ''}`
        : (cells[0] ?? '')
      const countCell = cells.slice(1).find(c => /^\d+$/.test(c))
      const count = countCell === undefined ? undefined : Number(countCell)
      const rowDetails = cells.slice(1).join(' ')
      const rowInactive = count === 0 || ORG_VACANCY_RE.test(rowDetails) || ORG_ZERO_COUNT_RE.test(rowDetails)
      recordOrgLineRoles(identityText, rowInactive, active, inactive)
      continue
    }

    const listMatch = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(trimmed)
    if (listMatch !== null || ORG_KV_ROLE_RE.test(trimmed) || ORG_BARE_ROLE_RE.test(trimmed)) {
      recordOrgLineRoles(listMatch !== null ? (listMatch[1] ?? '') : trimmed, false, active, inactive)
    }
  }

  for (const gone of inactive) active.delete(gone)
  return active
}

/**
 * Evaluate deterministic compliance rules against a pending tool execution.
 * Pure check suitable for direct keyless testing as well as production `tools.guard()`.
 * @param preset - Composed preset id of the calling agent.
 * @param exec - Tool call name, arguments, and calling agent context.
 * @param deps - Optional filesystem/membership overrides for deterministic unit testing.
 * @returns Denial reason string, or `undefined` when permitted.
 */
export function evaluateCompanyComplianceGuard(
  preset: string | undefined,
  exec: ToolExecutionView,
  deps: ComplianceGuardDeps = {},
): string | undefined {
  // Non-company presets (e.g. `standard` or third-party) must never be blocked by company deliverable/roster guards.
  if (!isCompanyScopedPreset(preset)) return undefined
  const namedChildRole = deps.isChild === true && preset === 'ceo' ? canonicalRoleName(deps.agentName) : undefined
  const effectiveRole = namedChildRole ?? preset
  const cwd = deps.cwd ?? resolveLiveAgentCwd(exec.agent)
  const readText = deps.readText ?? defaultReadText
  const fileExists = deps.fileExists ?? existsSync

  if (exec.name === 'write' || exec.name === 'edit' || exec.name === 'apply_patch') {
    const rawPaths = extractWritePaths(exec.name, exec.arguments)
    for (const rawPath of rawPaths) {
      const target = parseDeliverableTarget(rawPath, cwd)
      if (target === undefined) continue

      if (target.isFinal && effectiveRole !== 'ceo') {
        return `Deliverable "final.md" belongs exclusively to CEO; preset "${effectiveRole}" must write under "drafts/" instead.`
      }

      if (target.draftFile !== undefined) {
        const owner = DRAFT_OWNER_BY_FILE[target.draftFile]
        const knownActor = COMPANY_ROLE_SET.has(effectiveRole) || isSupportPreset(effectiveRole)
        if (owner !== undefined && knownActor) {
          const permittedProducer = target.draftFile === 'prd.md' && effectiveRole === 'quality-loop-producer'
          if (effectiveRole !== owner && !permittedProducer) {
            return `Ghostwriting blocked: "drafts/${target.draftFile}" belongs to "${owner}", not "${effectiveRole}". Delegate to "${owner}" instead.`
          }
        }
        if (target.draftFile === 'prd.md') {
          if (target.absPath === undefined) {
            return `Blocked "drafts/prd.md" for "${target.slug}": missing agent session cwd; cannot verify upstream "drafts/mrd.md".`
          }
          const mrdPath = join(dirname(target.absPath), 'mrd.md')
          if (!fileExists(mrdPath)) {
            return `Blocked "drafts/prd.md" for "${target.slug}": upstream "drafts/mrd.md" does not exist yet. Route CMO to author MRD before writing PRD.`
          }
        }
      }
    }
    return undefined
  }

  const namedVpTarget = CEO_NAMED_VP_TOOLS[exec.name]
  if (effectiveRole === 'ceo' && namedVpTarget !== undefined) {
    // BUG-527：优先锚定不可变 session.header.cwd 所属公司盘根，防止 `cd` 切出工作区后误读外部/回退编制。
    const headerCwd = exec.agent?.session?.header?.cwd
    const headerOrgRoot = typeof headerCwd === 'string' && headerCwd.trim() !== ''
      ? (findCompanyWorkspaceRoot(headerCwd, true)
        ?? (fileExists(resolve(headerCwd, RUN_BUNDLE_PATHS.kb, 'org.md')) ? headerCwd : undefined))
      : undefined
    const fallbackRoot = typeof cwd === 'string' && cwd.trim() !== ''
      ? (findCompanyWorkspaceRoot(cwd, true) ?? cwd)
      : undefined
    const orgRoot = headerOrgRoot ?? fallbackRoot
    const orgPath = orgRoot === undefined ? undefined : resolve(orgRoot, RUN_BUNDLE_PATHS.kb, 'org.md')
    const orgText = orgPath === undefined ? undefined : readText(orgPath)
    const allowedRoster = parseOrgRosterDirectReports(orgText)
    if (!allowedRoster.has(namedVpTarget)) {
      const listed = allowedRoster.size > 0 ? [...allowedRoster].sort().join(', ') : 'none'
      return `Out-of-roster delegation blocked: "${exec.name}" ("${namedVpTarget}") is not on .dsh-company/kb/org.md (rostered direct reports: ${listed}). Update org.md or report the seat gap to the user.`
    }
    return undefined
  }

  if (isCompanyScopedPreset(effectiveRole) && (exec.name === 'subagent' || exec.name === 'subagent_fork')) {
    const rawName = extractSpawnName(exec.arguments)
    if (rawName === undefined) return undefined
    const exactKey = rawName.trim().toLowerCase().replace(/[\s_]+/g, '-')
    const matchedRole = canonicalRoleName(rawName)
    if (effectiveRole === 'vp-eng') {
      if (matchedRole !== undefined && (matchedRole !== 'vp-eng' || exactKey === 'vp-eng' || exactKey === 'vpeng')) {
        return `VP-Eng subagents are engineering workers, not company functions ("${rawName}"). Use named delegation (e.g. "vp_cmo") for cross-function artifacts.`
      }
    } else if (matchedRole !== undefined) {
      const guidance = effectiveRole === 'ceo'
        ? 'Use named delegation tools (vp_eng, vp_sales, vp_cmo, coo, cfo) instead.'
        : 'Use the CEO orchestrator for cross-function delegation instead.'
      return `Generic subagents of "${effectiveRole}" must not impersonate company function "${matchedRole}" ("${rawName}"). ${guidance}`
    }
  }

  return undefined
}

/**
 * Install per-agent deterministic compliance guards through `@deepseek-ai/dsh-tools` `tools.guard()`.
 * Registers via `scope.effect()` so agent/plugin disposal cleanly removes all guards.
 * @param ctx - Host plugin context.
 */
export function registerComplianceGuards(ctx: Context): void {
  injectEachAgent<AgentLike>(ctx, ['tools'], (scope, agent) => {
    const preset = composedPresetOf(scope) ?? composedPresetOf(agent.ctx)
    if (!isCompanyScopedPreset(preset)) return
    const tools = (scope as unknown as { get?(name: string): unknown }).get?.('tools') as GuardTools | undefined
    if (tools?.guard === undefined) return
    const guardLog = companyLogger(ctx, 'compliance-guard')

    scope.effect(() => tools.guard((exec) => {
      const targetAgent = exec.agent ?? agent
      const livePreset = composedPresetOf(targetAgent.ctx) ?? composedPresetOf(scope) ?? preset
      let agentName: string | undefined
      let isChild = false
      try {
        const subagents = targetAgent.ctx.get('subagents') as SubagentsNamesReader | undefined
        const names = subagents?.namesOf?.(targetAgent)
        if (names !== undefined) {
          agentName = names.self
          isChild = names.parent !== undefined
        }
      } catch (error) {
        guardLog.warn(
          `company-pack: compliance-guard subagent name read failed (${error instanceof Error ? error.message : String(error)})`,
        )
      }
      const liveCwd = resolveLiveAgentCwd(targetAgent, ctx)
      const denial = evaluateCompanyComplianceGuard(livePreset, { ...exec, agent: targetAgent }, {
        ...(agentName === undefined ? {} : { agentName }),
        ...(isChild ? { isChild } : {}),
        ...(liveCwd === undefined ? {} : { cwd: liveCwd }),
      })
      if (denial !== undefined) {
        recordCompanySessionTrace(targetAgent.session, 'plugin:company/compliance-guard', {
          tool: exec.name,
          preset: livePreset,
          reason: denial.slice(0, 200),
        }, guardLog)
        guardLog.warn(`company-pack: compliance-guard denied tool="${exec.name}" preset="${livePreset}": ${denial}`)
      }
      return denial
    }))
  })
}
