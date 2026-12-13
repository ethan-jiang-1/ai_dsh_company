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
  vpcmo: 'cmo',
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
  /** 宿主启动盘根：盘外会话读编制时的最终回退（BUG-699）。 */
  readonly bootWorkspace?: string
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

/** `write` / `edit` 参数里所有可能的路径键：`file_path` 是真实工具唯一消费的键，其余为兼容别名。 */
const WRITE_PATH_KEYS = ['file_path', 'path', 'filePath'] as const

/**
 * 收集 `write` / `edit` 的**全部**非空路径候选（去重，`file_path` 优先）。
 *
 * BUG-688：真实 `@deepseek-ai/dsh-tool-fs` 的 `write` / `edit` 只消费 `args.file_path`，而 DSH 工具参数
 * schema 是开放对象根（不设 `additionalProperties: false`），模型可以同时传一个无害 `path` 与真实
 * `file_path`。任何「单字段互斥短路」（旧写法 `record.path ?? record.file_path ?? record.filePath`）都会
 * 让前者遮蔽后者，守卫便对实际落盘路径完全失效。因此这里返回候选数组，由调用方逐条过交付物归属、
 * 代笔与 MRD 先行判据：任一条命中即 deny，绝不允许一个非空 `path` 遮住 `file_path`。
 * `apply_patch` 仍只从补丁正文提取路径（其参数契约只有 `input`）。
 */
function extractWritePaths(toolName: string, args: unknown): readonly string[] {
  if (args === null || typeof args !== 'object') return []
  const record = args as Record<string, unknown>
  if (toolName === 'apply_patch') {
    const input = record.input
    return typeof input === 'string' && input.trim() !== '' ? extractApplyPatchPaths(input) : []
  }
  const paths: string[] = []
  for (const key of WRITE_PATH_KEYS) {
    const value = record[key]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed !== '' && !paths.includes(trimmed)) paths.push(trimmed)
  }
  return paths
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
  ['cmo', /(?:^|[^a-z0-9-])(?:vp[-_\s]?cmo|cmo)(?:[^a-z0-9-]|$)/i],
  ['vp-eng', /(?:^|[^a-z0-9-])(?:vp[-_\s]?eng|vpeng)(?:[^a-z0-9-]|$)/i],
  ['vp-sales', /(?:^|[^a-z0-9-])(?:vp[-_\s]?sales|vpsales)(?:[^a-z0-9-]|$)/i],
  ['coo', /(?:^|[^a-z0-9-])coo(?:[^a-z0-9-]|$)/i],
  ['cfo', /(?:^|[^a-z0-9-])cfo(?:[^a-z0-9-]|$)/i],
]

const ORG_VACANCY_RE = new RegExp(
  [
    '\\b(?:vacant|removed|unfilled|eliminated|inactive|tbd|none|unassigned|open\\s+seats?)\\b',
    '\\bn\\/a\\b',
    '\\bnot\\s+(?:staffed|filled|hired|active|appointed)\\b',
    '(?:\\u7a7a\\u7f3a|\\u672a\\u8bbe|\\u672a\\u914d\\u7f6e|\\u7f3a\\u7f16|\\u88c1\\u64a4|\\u5df2\\u64a4|\\u6682\\u65e0|\\u5f85\\u62db)',
  ].join('|'),
  'i',
)

const ORG_ZERO_COUNT_RE = new RegExp(
  [
    '[:\\uff1a=(,\\uff0c]\\s*0(?![\\d.])',
    '[(\\uff08]\\s*(?:[^)\\uff09]*[,\\uff0c]\\s*)?0\\s*[)\\uff09]',
    '\\b0\\s*(?:(?:people|staff|seats?)\\b|\\u4eba|\\u540d)',
  ].join('|'),
  'i',
)
const ORG_STRIKE_RE = /~~([^~]+)~~/g
const ORG_TABLE_SEPARATOR_RE = /^\|?(?:\s*:?-{3,}:?\s*\|)+(?:\s*:?-{3,}:?\s*\|?)?$/
const ORG_BARE_ROLE_RE = /^\s*(?:vp[-_\s]?eng|vp[-_\s]?sales|vp[-_\s]?cmo|vpeng|vpsales|vpcmo|cmo|coo|cfo)\s*$/i
const ORG_KV_ROLE_RE = /^\s*(?:vp[-_\s]?eng|vp[-_\s]?sales|vp[-_\s]?cmo|vpeng|vpsales|vpcmo|cmo|coo|cfo)\s*[:\uff1a=]/i
const ORG_BOLD_INT_RE = /^\*{0,2}(\d+)\*{0,2}$/

function parseNumericCell(cell: string): number | undefined {
  const m = ORG_BOLD_INT_RE.exec(cell.trim())
  return m === null ? undefined : Number(m[1])
}

function rolesMentionedInText(text: string): string[] {
  const matched: string[] = []
  for (const [role, re] of ORG_ROLE_TOKEN_PATTERNS) {
    if (re.test(text)) matched.push(role)
  }
  return matched
}

/** 分隔符：角色主语在这里结束（`CFO: removed` / `CFO (vacant)` / `CFO — cash` / `CFO | 0`）。 */
const ORG_LEAD_STOP_RE = /[:\uff1a=\uff1d(\uff08[\uff3b\u3010\u2014\u2013|]/

/** 整段就是角色名才算「主语是角色」（`CFO` / `**CFO**` / `VP Eng` / `vp_cmo`）。 */
const ORG_LEAD_ROLE_RE = /^(?:vp[-_\s]?eng|vp[-_\s]?sales|vp[-_\s]?cmo|vpeng|vpsales|vpcmo|cmo|coo|cfo)$/i

/** 尾随括号注释（`(contractors: none)` / `（空）`）：状态另有专列，注释里的字不能判在编/空缺。 */
const ORG_PAREN_NOTE_RE = /\([^)]*\)|\uff08[^\uff09]*\uff09/g

/**
 * 条目主语角色：只有「第一个分隔符之前整段就是角色名」才算编制声明。
 *
 * 用「主语是角色」而不是「整行提到过角色」判定（BUG-675）：`## 说明 / - 未来将设 CMO`
 * 这类派生说明不能再把没设的席位激活，而这套结构判据既不需要标题白名单，也不依赖语言。
 * @param text - 条目正文（列表项去掉 `- ` 之后）。
 * @returns 该条声明/取消的角色 id（空 = 这条不是编制声明）。
 */
function orgLeadRoles(text: string): string[] {
  const cut = text.search(ORG_LEAD_STOP_RE)
  const head = (cut === -1 ? text : text.slice(0, cut)).replace(/[*_`]/g, '').trim()
  return ORG_LEAD_ROLE_RE.test(head) ? rolesMentionedInText(head) : []
}

function recordOrgLineRoles(
  text: string,
  forceInactive: boolean,
  active: Set<string>,
  inactive: Set<string>,
  leadOnly = false,
): void {
  for (const strike of text.matchAll(ORG_STRIKE_RE)) {
    for (const role of rolesMentionedInText(strike[1] ?? '')) inactive.add(role)
  }
  const rest = text.replace(ORG_STRIKE_RE, ' ')
  const roles = leadOnly ? orgLeadRoles(rest) : rolesMentionedInText(rest)
  if (roles.length === 0) return
  const statusText = leadOnly ? rest.replace(ORG_PAREN_NOTE_RE, ' ') : rest
  const isInactive = forceInactive
    || ORG_VACANCY_RE.test(statusText)
    || ORG_ZERO_COUNT_RE.test(statusText)
  const target = isInactive ? inactive : active
  for (const role of roles) target.add(role)
}

/**
 * Extract rostered company direct-report role IDs from `.dsh-company/kb/org.md`.
 * Parses headings, roster tables (treating numeric `Count = 0`, bold counts, full-width
 * punctuation, and vacancy/removal markers as inactive) and bullet/key-value entries. A bullet
 * only declares a seat when the role **is the entry's subject** (`- CMO`, `- CFO: vacant`), so
 * derived prose such as `## Notes / - we plan to hire a CMO` cannot re-activate a seat — no
 * language-specific heading whitelist involved. HTML comments and fenced blocks are ignored.
 * Non-empty files with zero staffed direct reports (e.g. solo CEO) return an empty set; only
 * missing or whitespace-only files fall back to `DEFAULT_DIRECT_REPORTS`.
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

  for (const rawLine of cleanText.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (/^```|^~~~/.test(trimmed)) {
      inCodeFence = !inCodeFence
      continue
    }
    if (inCodeFence || trimmed === '' || trimmed.startsWith('>')) continue

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (heading !== null) {
      recordOrgLineRoles(heading[2] ?? '', false, active, inactive)
      continue
    }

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
      const identityText = cells.length >= 3 && parseNumericCell(cells[2] ?? '') !== undefined
        ? `${cells[0] ?? ''} ${cells[1] ?? ''}`
        : (cells[0] ?? '')
      let count: number | undefined
      let countIdx = -1
      for (let i = 1; i < cells.length; i += 1) {
        const parsed = parseNumericCell(cells[i] ?? '')
        if (parsed !== undefined) {
          count = parsed
          countIdx = i
          break
        }
      }
      // With explicit Count > 0, ignore trailing responsibility notes (e.g. "none", "0 people").
      const statusSlice = count === undefined ? cells.slice(1) : cells.slice(1, countIdx)
      const rowDetails = statusSlice.join(' ')
      const rowInactive = count === 0
        || ORG_VACANCY_RE.test(identityText)
        || ORG_ZERO_COUNT_RE.test(identityText)
        || ORG_VACANCY_RE.test(rowDetails)
        || ORG_ZERO_COUNT_RE.test(rowDetails)
      recordOrgLineRoles(identityText, rowInactive, active, inactive)
      continue
    }

    const listMatch = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(trimmed)
    if (listMatch !== null || ORG_KV_ROLE_RE.test(trimmed) || ORG_BARE_ROLE_RE.test(trimmed)) {
      recordOrgLineRoles(listMatch !== null ? (listMatch[1] ?? '') : trimmed, false, active, inactive, true)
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
      ? (findCompanyWorkspaceRoot(cwd, true)
        ?? (fileExists(resolve(cwd, RUN_BUNDLE_PATHS.kb, 'org.md')) ? cwd : undefined))
      : undefined
    // BUG-699：会话开在公司盘外时，header/fallback 都找不到 org.md，旧逻辑把「找不到」当
    // 「未初始化 → 默认 5 席」而放行全部具名工具。盘外会话必须回退 boot 公司盘的编制；
    // boot 也没有 org.md（或根本没有 boot）时 fail-closed（空名册 = 全拒），不再默认 5 席。
    let orgRoot = headerOrgRoot ?? fallbackRoot
    let failClosed = false
    if (orgRoot === undefined) {
      const boot = typeof deps.bootWorkspace === 'string' && deps.bootWorkspace.trim() !== ''
        ? deps.bootWorkspace
        : undefined
      const bootOrg = boot === undefined ? undefined : readText(resolve(boot, RUN_BUNDLE_PATHS.kb, 'org.md'))
      if (bootOrg !== undefined) orgRoot = boot
      else failClosed = true
    }
    const orgPath = orgRoot === undefined ? undefined : resolve(orgRoot, RUN_BUNDLE_PATHS.kb, 'org.md')
    const orgText = orgPath === undefined ? undefined : readText(orgPath)
    const allowedRoster = failClosed ? new Set<string>() : parseOrgRosterDirectReports(orgText)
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
export function registerComplianceGuards(ctx: Context, options: { readonly workspace?: string } = {}): void {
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
      const bootWorkspace = options.workspace ?? ''
      const denial = evaluateCompanyComplianceGuard(livePreset, { ...exec, agent: targetAgent }, {
        ...(agentName === undefined ? {} : { agentName }),
        ...(isChild ? { isChild } : {}),
        ...(liveCwd === undefined ? {} : { cwd: liveCwd }),
        ...(bootWorkspace === '' ? {} : { bootWorkspace }),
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
