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
import { lstatEntry, readFileInsideState } from '../fs/safe-file.ts'
import { dirname, isAbsolute, join, posix, resolve } from 'node:path'
import { errorMessage } from '../../lib/shared/error-message.ts'
import { scanDocumentDetailed, splitTableRow } from '../../lib/docs/markdown-shape.ts'
import { extractQualityLoopPromptPaths, runQualityLoopLayer1Precheck } from '../../lib/docs/quality-loop-precheck.ts'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { canonicalizeGuardToken, sanitizeHostPath } from '../../lib/shared/path-sanitize.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { companyLogger, recordCompanySessionTrace } from '../logging/host-observability.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { resolvePhysicalPath } from '../run-bundle/paths.ts'
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'
import { rawSessionHeaderCwd } from '../../lib/shared/session-header.ts'
import {
  collectDeliverableSegments,
  extractApplyPatchPaths,
  fencedPathsOf,
  isDeliverableFileSquat,
  isMutatingToolCall,
} from '../fs/workspace-fence-rules.ts'
import { attachAgentToolGuard } from '../shared/tool-guard-attach.ts'

const COMPANY_ROLE_SET = new Set(['ceo', 'cmo', 'vp-eng', 'vp-sales', 'coo', 'cfo'])

/** 通用子代理通道（`subagent` / `subagent_fork` / `subagent_research` 同 schema，BUG-700）。 */
const GENERIC_SPAWN_TOOLS: ReadonlySet<string> = new Set(['subagent', 'subagent_fork', 'subagent_research'])
const DEFAULT_DIRECT_REPORTS = ['cmo', 'vp-eng', 'vp-sales', 'coo', 'cfo'] as const

function isCompanyScopedPreset(preset: string | undefined): preset is string {
  return preset !== undefined && (COMPANY_ROLE_SET.has(preset) || isSupportPreset(preset))
}

const DRAFT_OWNER_BY_FILE: ReadonlyMap<string, string> = new Map([
  ['ceo.md', 'ceo'],
  ['cmo.md', 'cmo'],
  ['mrd.md', 'cmo'],
  ['strs.md', 'cmo'],
  ['prd.md', 'vp-eng'],
  ['vp-eng.md', 'vp-eng'],
  ['cfo.md', 'cfo'],
  ['coo.md', 'coo'],
  ['vp-sales.md', 'vp-sales'],
])

/**
 * 草稿文件的所有者：直接表 + `<role>-review.md` 模式（BUG-701）。
 * 未知文件返回 undefined（保持既有放行；meta.md 等收敛维护者例外）。
 */
function draftOwnerOf(file: string): string | undefined {
  const direct = DRAFT_OWNER_BY_FILE.get(file)
  if (direct !== undefined) return direct
  const review = /^(.+)-review\.md$/.exec(file)
  if (review === null) return undefined
  return canonicalRoleName(review[1])
}

const ROLE_ALIASES: ReadonlyMap<string, string> = new Map(Object.entries({
  'chief-executive-officer': 'ceo',
  \u9996\u5e2d\u6267\u884c\u5b98: 'ceo',
  \u8d22\u52a1\u603b\u76d1: 'cfo',
  \u9996\u5e2d\u8d22\u52a1\u5b98: 'cfo',
  \u5e02\u573a\u603b\u76d1: 'cmo',
  \u9996\u5e2d\u5e02\u573a\u5b98: 'cmo',
  \u8fd0\u8425\u603b\u76d1: 'coo',
  \u9996\u5e2d\u8fd0\u8425\u5b98: 'coo',
  \u6280\u672f\u526f\u603b\u88c1: 'vp-eng',
  \u7814\u53d1\u603b\u76d1: 'vp-eng',
  \u9500\u552e\u603b\u76d1: 'vp-sales',
  \u9500\u552e\u526f\u603b\u88c1: 'vp-sales',
  'chief-financial-officer': 'cfo',
  'chief-marketing-officer': 'cmo',
  'chief-operating-officer': 'coo',
  'vp-engineering': 'vp-eng',
  'vice-president-engineering': 'vp-eng',
  'vice-president-finance': 'cfo',
  'vp_eng': 'vp-eng',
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
}))

/** Structural minimum consumed from `@deepseek-ai/dsh-tools` `ToolExecution`. */
export interface ToolExecutionView {
  readonly name: string
  readonly arguments?: unknown
  readonly agent?: AgentLike
}

const CEO_NAMED_VP_TOOLS: ReadonlyMap<string, string> = new Map([
  ['vp_eng', 'vp-eng'],
  ['vp_sales', 'vp-sales'],
  ['vp_cmo', 'cmo'],
  ['coo', 'coo'],
  ['cfo', 'cfo'],
])

/** 非高管编制类具名派生工具（BUG-825：仍需禁冒名公司职能）。 */
const NAMED_SUPPORT_SPAWN_TOOLS: ReadonlySet<string> = new Set([
  'quality_loop_produce',
  'quality_loop_verify',
])

/** `wait_agent` 单次等待上限（180s）：防单次长等阻塞主控会话与超时盲区。 */
export const MAX_WAIT_AGENT_TIMEOUT_MS = 180_000

const QUALITY_LOOP_METHOD_DECL_RE = /\bmethod\s*[:=]\s*`?[\w.-]+@\d[\w.-]*`?/iu
const PROMPT_ARG_KEYS = ['prompt', 'task', 'message', 'instructions'] as const

function extractWaitTimeoutMs(args: unknown): number | undefined {
  if (args === null || typeof args !== 'object') return undefined
  const value: unknown = Reflect.get(args, 'timeout_ms')
  return typeof value === 'number' ? value : undefined
}

function extractQualityLoopPromptText(args: unknown): string {
  if (args === null || typeof args !== 'object') return ''
  const parts: string[] = []
  for (const key of PROMPT_ARG_KEYS) {
    const value: unknown = Reflect.get(args, key)
    if (typeof value === 'string' && value.trim() !== '') parts.push(value)
  }
  return parts.join('\n')
}

interface SubagentsNamesReader {
  namesOf?(agent: unknown): { readonly self?: string; readonly parent?: string }
  rootOf?(agent: unknown): { readonly session?: { readonly id?: string } } | undefined
}

function isRegularNonSymlinkFile(path: string): boolean {
  const info = lstatEntry(path)
  return info !== null && info.isFile() && !info.isSymbolicLink()
}

interface AgentLike {
  readonly ctx: Context
  readonly session?: {
    readonly id?: string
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
  /** 运行态方法层根（<DSH_HOME>/company/methods）：用于 quality_loop method 盘面（存在 + 版本）校验。 */
  readonly methodsDir?: string
  readonly agentName?: string
  readonly isChild?: boolean
  readonly cwd?: string
  /** 宿主启动盘根：盘外会话读编制时的最终回退（BUG-699）。 */
  readonly bootWorkspace?: string
  /** 可注入：当前会话树是否仍有活跃运行中的 `quality-loop-producer`（防并行发 verify 读半成品）。 */
  readonly hasActiveQualityLoopProducer?: () => boolean
}

function resolveLiveAgentCwd(agent: AgentLike | undefined, hostCtx?: Context): string | undefined {
  const session = agent?.session
  if (session !== undefined) {
    const readFrom = (targetCtx: Context | undefined): string | undefined => {
      if (targetCtx === undefined) return undefined
      try {
        const get = Reflect.get(targetCtx, 'get') as ((name: string) => unknown) | undefined
        const service = typeof get === 'function' ? get.call(targetCtx, 'workingDirectory') as WorkingDirectoryReader | undefined : undefined
        const live = service?.get?.(session)
        return typeof live === 'string' && live.trim() !== '' ? live : undefined
      } catch (error: unknown) {
        companyLogger(targetCtx, 'compliance-guard').warn(`company-pack: compliance-guard workingDirectory lookup failed (${sanitizeHostPath(errorMessage(error))})`)
        return undefined
      }
    }
    const live = readFrom(agent?.ctx) ?? readFrom(hostCtx)
    if (live !== undefined) return live
  }
  return rawSessionHeaderCwd(session)
}


function canonicalRoleName(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined
  // BUG-700 / BUG-1008：先过单源规范化，再将分隔符（./()[] 等）统一折叠到 '-'，防 vp-eng.lead/ceo/helper/cfo(1) 绕过。
  const key = canonicalizeGuardToken(raw).trim().toLowerCase()
  const keyNoDot = key.replace(/[.\u3002]/g, '')
  const directNoDot = ROLE_ALIASES.get(keyNoDot)
  if (directNoDot !== undefined) return directNoDot
  const compact = key.replace(/[\s_.\u3002/\\()[\]{},;#=!@%^&*+~'"<>?|]+/g, '-').replace(/^-+|-+$/g, '')
  const directCompact = ROLE_ALIASES.get(compact)
  if (directCompact !== undefined) return directCompact
  for (const [token, roleId] of ROLE_ALIASES) {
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
  readonly finalAsDir: boolean
  readonly draftFile: string | undefined
  readonly draftAsDir: boolean
  readonly absPath: string | undefined
}

function matchNormalizedDeliverables(normPath: string, absPath: string | undefined): readonly ParsedDeliverableTarget[] {
  // BUG-1009：复用围栏的段对齐全量扫描，既防祖先目录含 deliverables/ 遮蔽内层，也防末尾诱饵遮蔽外层。
  const matches: ParsedDeliverableTarget[] = []
  for (const parts of collectDeliverableSegments(normPath)) {
    if (parts.length < 2) continue
    const slug = parts[0] as string
    const leaf = (parts[1] ?? '').toLowerCase()
    // BUG-802：仅拒绝以 final.md 或 drafts/<file>.md 为父目录的占位写入（不误伤 drafts/sources/ 等合法子目录）。
    const squat = isDeliverableFileSquat(parts)
    const isFinal = parts.length >= 2 && leaf === 'final.md'
    const draftFile = leaf === 'drafts' && (parts.length === 3 || squat.draftAsDir)
      ? (parts[2] as string).toLowerCase()
      : undefined
    matches.push({ slug, isFinal, finalAsDir: squat.finalAsDir, draftFile, draftAsDir: squat.draftAsDir, absPath })
  }
  return matches
}

function parseDeliverableTargets(rawPath: string, cwd: string | undefined): readonly ParsedDeliverableTarget[] {
  let absPath: string | undefined
  if (isAbsolute(rawPath)) absPath = resolve(rawPath)
  else if (typeof cwd === 'string' && cwd.trim() !== '') absPath = resolve(cwd, rawPath)

  // BUG-536：fs-local 落盘会解引用软链；先按物理解引用路径匹配真实目标，再回退词法归一化路径（防 `drafts/cmo.md -> ../final.md` 或 `notes.md -> final.md` 绕过）。
  if (absPath !== undefined) {
    const physical = resolvePhysicalPath(rawPath, cwd ?? absPath)
    if (physical !== absPath) {
      const physMatches = matchNormalizedDeliverables(physical, physical)
      if (physMatches.length > 0) return physMatches
    }
    return matchNormalizedDeliverables(absPath, absPath)
  }

  // Lexical `.` / `..` normalization prevents traversal bypasses such as `drafts/../final.md` or `./final.md`
  return matchNormalizedDeliverables(posix.normalize(rawPath.replaceAll('\\', '/')), undefined)
}

const orgRoleTokenRe = (words: readonly string[]): RegExp =>
  new RegExp(`(?:^|[^a-z0-9-])(?:${words.join('|')})(?:[^a-z0-9-]|$)`, 'i')

const ORG_ROLE_TOKEN_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['cmo', orgRoleTokenRe(['vp[-_\\s]?cmo', 'cmo', 'chief\\s+marketing\\s+officer', '\\u9996\\u5e2d\\u5e02\\u573a\\u5b98', '\\u5e02\\u573a\\u603b\\u76d1'])],
  ['vp-eng', orgRoleTokenRe(['vp[-_\\s]?eng', 'vpeng', 'vp\\s+engineering', 'vice\\s+president\\s+(?:of\\s+)?engineering', '\\u7814\\u53d1\\u526f\\u603b\\u88c1', '\\u6280\\u672f\\u526f\\u603b\\u88c1', '\\u7814\\u53d1\\u603b\\u76d1'])],
  ['vp-sales', orgRoleTokenRe(['vp[-_\\s]?sales', 'vpsales', 'vp\\s+sales', 'vice\\s+president\\s+(?:of\\s+)?sales', '\\u9500\\u552e\\u526f\\u603b\\u88c1', '\\u9500\\u552e\\u603b\\u76d1'])],
  ['coo', orgRoleTokenRe(['coo', 'chief\\s+operating\\s+officer', '\\u9996\\u5e2d\\u8fd0\\u8425\\u5b98', '\\u8fd0\\u8425\\u603b\\u76d1'])],
  ['cfo', orgRoleTokenRe(['cfo', 'chief\\s+financial\\s+officer', '\\u9996\\u5e2d\\u8d22\\u52a1\\u5b98', '\\u8d22\\u52a1\\u603b\\u76d1'])],
]

const ORG_VACANCY_RE = new RegExp(
  [
    '\\b(?:vacant|removed|unfilled|eliminated|inactive|tbd|none|unassigned|open|unstaffed|hiring|open\\s+seats?)\\b',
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
    '\\b(?:headcount|count|seats?|staff)\\s*[:=\\uff1a]?\\s*0(?![\\d.])',
    '\\b0(?:\\.0+)?\\s*(?:fte|people|staff|seats?)\\b',
    '\\bzero\\b',
    '\\bnot\\s+on\\s+the\\s+roster\\b',
  ].join('|'),
  'i',
)
const ORG_STRIKE_RE = /~~([^~]+)~~/g
const ORG_TABLE_SEPARATOR_RE = /^\|?(?:\s*:?-{3,}:?\s*\|)+(?:\s*:?-{3,}:?\s*\|?)?$/
const ORG_BARE_ROLE_RE = /^\s*(?:vp[-_\s]?eng|vp[-_\s]?sales|vp[-_\s]?cmo|vpeng|vpsales|vpcmo|cmo|coo|cfo)\s*$/i
const ORG_KV_ROLE_RE = /^\s*(?:vp[-_\s]?eng|vp[-_\s]?sales|vp[-_\s]?cmo|vpeng|vpsales|vpcmo|cmo|coo|cfo)\s*[:\uff1a=]/i
const ORG_BOLD_INT_RE = /^\*{0,2}(\d+(?:\.\d+)?)\*{0,2}\s*(?:fte|people|staff|seats?)?$/i
const ORG_ZERO_WORD_RE = /^\*{0,2}zero\*{0,2}$/i

function parseNumericCell(cell: string): number | undefined {
  const value = cell.trim()
  if (ORG_ZERO_WORD_RE.test(value)) return 0
  const m = ORG_BOLD_INT_RE.exec(value)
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

/** 整段就是角色名才算「主语是角色」（`CFO` / `**CFO**` / `VP Eng` / `vp_cmo` / 全称）。 */
const ORG_LEAD_ROLE_WORDS = [
  'vp[-_\\s]?eng', 'vp[-_\\s]?sales', 'vp[-_\\s]?cmo', 'vpeng', 'vpsales', 'vpcmo', 'cmo', 'coo', 'cfo',
  'chief\\s+financial\\s+officer', 'chief\\s+marketing\\s+officer', 'chief\\s+operating\\s+officer',
  'vp\\s+engineering', 'vp\\s+sales', 'vice\\s+president\\s+(?:of\\s+)?engineering', 'vice\\s+president\\s+(?:of\\s+)?sales',
  '\\u9996\\u5e2d\\u8d22\\u52a1\\u5b98', '\\u9996\\u5e2d\\u5e02\\u573a\\u5b98',
  '\\u9996\\u5e2d\\u8fd0\\u8425\\u5b98', '\\u7814\\u53d1\\u526f\\u603b\\u88c1', '\\u9500\\u552e\\u526f\\u603b\\u88c1',
  '\\u8d22\\u52a1\\u603b\\u76d1', '\\u5e02\\u573a\\u603b\\u76d1', '\\u8fd0\\u8425\\u603b\\u76d1',
  '\\u6280\\u672f\\u526f\\u603b\\u88c1', '\\u7814\\u53d1\\u603b\\u76d1', '\\u9500\\u552e\\u603b\\u76d1',
]
const ORG_LEAD_ROLE_RE = new RegExp(`^(?:${ORG_LEAD_ROLE_WORDS.join('|')})$`, 'i')

/** 尾随括号注释（`(contractors: none)` / `（空）`）：状态另有专列，注释里的字不能判在编/空缺。 */
const ORG_PAREN_NOTE_RE = /\([^)]*\)|\uff08[^\uff09]*\uff09/g

/**
 * 括号里**只有**一个空缺/零编制标记（`(vacant)` / `（空缺）` / `(0)` / `(0人)`）才算状态；
 * `(contractors: none)` 这类职责补充说明不算——状态列另有专列（BUG-681）。
 */
const ORG_PAREN_VACANCY_WORDS = 'vacant|removed|unfilled|eliminated|inactive|tbd|unassigned|open|unstaffed|hiring|none|n\\/a'
const ORG_PAREN_VACANCY_COUNT = '0(?:\\.0+)?(?:\\s*(?:fte|people|staff|seats?|\\u4eba|\\u540d))?'
const ORG_PAREN_VACANCY_CJK = '\\u7a7a\\u7f3a|\\u672a\\u8bbe|\\u672a\\u914d\\u7f6e|\\u7f3a\\u7f16'
  + '|\\u88c1\\u64a4|\\u5df2\\u64a4|\\u6682\\u65e0|\\u5f85\\u62db'
const ORG_PAREN_VACANCY_RE = new RegExp(
  `^(?:\\(|\\uff08)\\s*\\*{0,2}(?:${ORG_PAREN_VACANCY_WORDS}|${ORG_PAREN_VACANCY_COUNT}|${ORG_PAREN_VACANCY_CJK})\\*{0,2}\\s*(?:\\)|\\uff09)$`,
  'i',
)

/** 空缺/撤销语境标题：其下的裸角色列表是「取消声明」，不是在编声明（BUG-681）。 */
const ORG_VACANCY_SECTION_RE = new RegExp(
  ['vacanc', 'unstaffed', 'removed\\s+seats?', 'open\\s+(?:roles|seats)', '\\u7a7a\\u7f3a', '\\u5f85\\u62db', '\\u5df2\\u64a4', '\\u88c1\\u64a4']
    .join('|'),
  'i',
)

/** BUG-937：无 Status 表头时，只有**整格就是一个空缺/零计数状态短语**才算状态格；
 * 不能把 24 字以内的职责短句（`Hiring and finance`）当状态格误杀在编席位。 */
function isExactVacancyStateText(text: string): boolean {
  const trimmed = text.trim().replace(/[*_`]/g, '').replace(/[.!。]+$/u, '').trim()
  if (trimmed === '') return false
  const candidates = new Set<string>([trimmed])
  const withoutParens = trimmed.replace(/\([^)]*\)|（[^）]*）/g, ' ').trim()
  if (withoutParens !== '' && withoutParens !== trimmed) candidates.add(withoutParens)
  const inner = /^[(（]([^)）]*)[)）]$/.exec(trimmed)?.[1]?.trim() ?? ''
  if (inner !== '') candidates.add(inner)
  for (const candidate of candidates) {
    if (/^0(?:\.0+)?$/.test(candidate)) return true
    const whole = (re: RegExp): boolean => {
      const m = re.exec(candidate)
      return m !== null && m.index === 0 && m[0].length === candidate.length
    }
    if (whole(ORG_VACANCY_RE) || whole(ORG_ZERO_COUNT_RE)) return true
  }
  return false
}

const ORG_STATUS_HEADER_RE = /^(?:status|state|seat\s*status|\u72b6\u6001)$/i
const ORG_COUNT_HEADER_RE = /^(?:count|headcount|seats?|fte|\u4eba\u6570|\u7f16\u5236)$/i
const ORG_IDENTITY_HEADER_RE = /^(?:position|role|function|title|\u804c\u4f4d|\u89d2\u8272)$/i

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
  // BUG-681：先看括号里的空缺/零编制标记，再清掉辅助括号——不能在判状态前无条件抹掉。
  const parenVacancy = (rest.match(ORG_PAREN_NOTE_RE) ?? []).some(segment => ORG_PAREN_VACANCY_RE.test(segment))
  const statusText = leadOnly ? rest.replace(ORG_PAREN_NOTE_RE, ' ') : rest
  // BUG-937：列表项看角色之后的状态段是否**整段**是空缺词；`CFO: owns hiring` 不是在编 → 不能因含 hiring 误杀。
  const leadCut = rest.search(ORG_LEAD_STOP_RE)
  const leadSuffix = leadCut === -1 ? '' : rest.slice(leadCut + 1).replace(ORG_PAREN_NOTE_RE, ' ')
  const vacancyState = leadOnly ? isExactVacancyStateText(leadSuffix) : ORG_VACANCY_RE.test(statusText)
  const zeroState = leadOnly ? isExactVacancyStateText(leadSuffix) : ORG_ZERO_COUNT_RE.test(statusText)
  const isInactive = forceInactive
    || parenVacancy
    || vacancyState
    || zeroState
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
  const active = new Set<string>()
  const inactive = new Set<string>()
  let sectionInactive = false
  let tableHeader: readonly string[] | undefined
  let pendingPipeRow: readonly string[] | undefined

  for (const entry of scanDocumentDetailed(orgText).lines) {
    if (!entry.structural) {
      tableHeader = undefined
      pendingPipeRow = undefined
      continue
    }
    const trimmed = entry.text.trim()
    if (trimmed === '' || trimmed.startsWith('>')) {
      if (trimmed === '') {
        tableHeader = undefined
        pendingPipeRow = undefined
      }
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (heading !== null) {
      // BUG-681：标题只在其主语就是角色时声明席位（`## CFO`），介绍性/规划性标题
      // （`## Planned Hiring: CMO` / `## Unstaffed Roles (CFO)`）不得激活角色。
      const headingText = heading[2] ?? ''
      sectionInactive = ORG_VACANCY_SECTION_RE.test(headingText)
      recordOrgLineRoles(headingText, sectionInactive, active, inactive, true)
      tableHeader = undefined
      pendingPipeRow = undefined
      continue
    }

    if (trimmed.startsWith('|')) {
      if (ORG_TABLE_SEPARATOR_RE.test(trimmed)) {
        tableHeader = pendingPipeRow
        pendingPipeRow = undefined
        continue
      }
      const cells = splitTableRow(trimmed)
      if (tableHeader === undefined) {
        // 没有表头分隔行的单行/首行表格：先记为疑似表头，同时按数据行处理（兼容既有夹具）。
        if (
          cells.length >= 2
          && ORG_IDENTITY_HEADER_RE.test(cells[0] ?? '')
          && cells.slice(1).some(cell => ORG_COUNT_HEADER_RE.test(cell) || ORG_STATUS_HEADER_RE.test(cell))
        ) {
          pendingPipeRow = cells
          continue
        }
      }
      const header = tableHeader
      const headerCountIdx = header === undefined
        ? -1
        : header.findIndex(cell => ORG_COUNT_HEADER_RE.test(cell))
      const headerStatusIdxs = header === undefined
        ? []
        : header.flatMap((cell, index) => (ORG_STATUS_HEADER_RE.test(cell) ? [index] : []))
      const firstMetaIdx = [headerCountIdx, ...headerStatusIdxs]
        .filter(idx => idx > 0)
        .reduce((min, idx) => Math.min(min, idx), Number.POSITIVE_INFINITY)
      // BUG-979：col 0 已能识别为角色时仅取 col 0 作为 identityText（防止无表头或备注列 "Reports to VP-Sales" 误杀健康席位）；
      // 仅当 col 0 为泛称（无角色命中）且 col 2 为数字时才合并 col 1（如 `| Exec | Chief Financial Officer | 0 |`）。
      const col0 = cells[0] ?? ''
      const col0HasRole = canonicalRoleName(col0) !== undefined
      const identityText = !col0HasRole && cells.length >= 3 && parseNumericCell(cells[2] ?? '') !== undefined && firstMetaIdx > 2
        ? `${col0} ${cells[1] ?? ''}`
        : col0
      const identityCols = identityText === (cells[0] ?? '') ? 1 : 2
      let count: number | undefined
      let countIdx = -1
      for (let i = Math.max(1, headerCountIdx === -1 ? 1 : headerCountIdx); i < cells.length; i += 1) {
        const parsed = parseNumericCell(cells[i] ?? '')
        if (parsed !== undefined) {
          count = parsed
          countIdx = i
          break
        }
      }
      const statusIdxs = headerStatusIdxs
      // 状态格 = 表头点名的 Status 列，或任何「短状态格」（排除 identity 列与计数列）。
      // 不再用 `cells.slice(1, countIdx)` 截断——职级/Band 数字列之后的 vacant/已撤/(0人) 会丢（BUG-681）。
      const statusCells = cells.filter((cell, index) => {
        if (index < identityCols || index === countIdx) return false
        if (statusIdxs.length > 0) return statusIdxs.includes(index)
        // BUG-937：无 Status 表头时只认「整格就是空缺状态词」（不是任意 ≤24 字短句）。
        return isExactVacancyStateText(cell)
      })
      const rowDetails = statusCells.join(' ')
      const rowInactive = count === 0
        || ORG_VACANCY_RE.test(identityText)
        || ORG_ZERO_COUNT_RE.test(identityText)
        || ORG_VACANCY_RE.test(rowDetails)
        || ORG_ZERO_COUNT_RE.test(rowDetails)
      recordOrgLineRoles(identityText, rowInactive, active, inactive)
      continue
    }

    const listMatch = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(trimmed)
    const cleanLine = trimmed.replace(/[*_`]/g, '').trim()
    if (
      listMatch !== null
      || ORG_KV_ROLE_RE.test(trimmed)
      || ORG_BARE_ROLE_RE.test(cleanLine)
      || ORG_LEAD_ROLE_RE.test(cleanLine)
    ) {
      const item = listMatch !== null ? (listMatch[1] ?? '') : trimmed
      const cleanItem = item.replace(/[*_`]/g, '').trim()
      // 空缺语境标题只把**裸角色列表**（含全称如 `Chief Financial Officer`/`财务总监`）当取消声明；`- VP-Eng: Alice` 这类明确声明照常判在编。
      const bare = ORG_BARE_ROLE_RE.test(cleanItem) || ORG_LEAD_ROLE_RE.test(cleanItem)
      recordOrgLineRoles(item, sectionInactive && bare, active, inactive, true)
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
/** quality_loop method 盘面校验（W2）：声明的 `method: <pack>@<version>` 必须对到 content 里同 side 的 SKILL.md frontmatter。 */
function qualityLoopMethodProblem(
  toolName: string,
  promptText: string,
  methodsDir: string | undefined,
): string | null {
  const declared = /method\s*[:=]\s*`?([\w.-]+)@([\w.+-]+)`?/iu.exec(promptText)
  if (declared === null || methodsDir === undefined) return null
  const pack = declared[1] ?? ''
  const version = declared[2] ?? ''
  const side = toolName === 'quality_loop_produce' ? 'producer' : 'verifier'
  const skillPath = resolve(methodsDir, `quality-loop-${side}`, pack, 'SKILL.md')
  const read = readFileInsideState(methodsDir, skillPath)
  if (read.kind !== 'text') {
    return `Blocked "${toolName}": method pack "${pack}@${version}" is not on disk for the ${side} side; use a registered quality-loop method.`
  }
  const field = (name: string): string => {
    const m = new RegExp(`^\\s*${name}:\\s*(\\S+)\\s*$`, 'm').exec(read.text)
    return m?.[1] ?? ''
  }
  if (field('method') !== pack || field('version') !== version || field('side') !== side) {
    return `Blocked "${toolName}": declared method ${pack}@${version} does not match the installed ${side} method pack (${field('method') || '?'}@${field('version') || '?'}, side ${field('side') || '?'}).`
  }
  return null
}

/** quality_loop_verify Layer-1 mechanical precheck (0 LLM tokens, fail-closed on declared missing/unreadable files). */
function qualityLoopLayer1Problem(
  promptText: string,
  exec: ToolExecutionView,
  cwd: string | undefined,
  deps: ComplianceGuardDeps,
): string | null {
  const declared = /method\s*[:=]\s*`?([\w.-]+@[\w.+-]+)`?/iu.exec(promptText)
  if (declared?.[1] === undefined) return null
  const methodPack = declared[1]
  let paths = extractQualityLoopPromptPaths(promptText)
  if (paths.artifactPath === undefined && paths.handoffPath === undefined) return null
  const headerCwd = rawSessionHeaderCwd(exec.agent?.session)
  const bootWorkspace = typeof deps.bootWorkspace === 'string' && deps.bootWorkspace.trim() !== ''
    ? deps.bootWorkspace
    : undefined
  const rawCwd = headerCwd ?? cwd ?? bootWorkspace
  if (rawCwd === undefined || rawCwd.trim() === '') return null
  const rootResolution = resolveCompanySessionRoot({
    cwd: rawCwd,
    ...(bootWorkspace === undefined ? {} : { bootWorkspace }),
  })
  const root = rootResolution.root ?? (rootResolution.dangerous ? undefined : resolve(rawCwd))
  if (root === undefined) return null
  const readInside = (relPath: string): { readonly kind: 'ok'; readonly text: string } | { readonly kind: 'unsafe' } | { readonly kind: 'missing' } => {
    const abs = resolve(root, relPath)
    const state = readFileInsideState(root, abs)
    if (state.kind === 'text') return { kind: 'ok', text: state.text }
    if (state.kind === 'unsafe') return { kind: 'unsafe' }
    const fallback = deps.readText?.(abs)
    return fallback === undefined ? { kind: 'missing' } : { kind: 'ok', text: fallback }
  }
  if (paths.artifactPath === undefined && paths.handoffPath !== undefined) {
    const handoffRead = readInside(paths.handoffPath)
    if (handoffRead.kind !== 'ok') {
      return `Blocked "quality_loop_verify" (Layer-1 mechanical precheck, 0 LLM tokens): [L1-HANDOFF-UNREADABLE] declared handoff pack is ${handoffRead.kind} inside the workspace. Fix the handoff path before calling the verifier.`
    }
    const fromHandoff = extractQualityLoopPromptPaths(handoffRead.text)
    paths = {
      ...(fromHandoff.artifactPath === undefined ? {} : { artifactPath: fromHandoff.artifactPath }),
      handoffPath: paths.handoffPath,
      baselinePaths: [...new Set([...paths.baselinePaths, ...fromHandoff.baselinePaths])],
    }
  }
  if (paths.artifactPath === undefined) {
    return 'Blocked "quality_loop_verify" (Layer-1 mechanical precheck, 0 LLM tokens): [L1-MISSING-ARTIFACT] handoff pack does not declare an artifact path (.md). Fix the handoff pack before calling the verifier.'
  }
  const artifactRead = readInside(paths.artifactPath)
  if (artifactRead.kind !== 'ok') {
    const safeHint = artifactRead.kind === 'unsafe' ? 'outside or unsafe inside the workspace' : 'missing or unreadable inside the workspace'
    return `Blocked "quality_loop_verify" (Layer-1 mechanical precheck, 0 LLM tokens): [L1-ARTIFACT-UNREADABLE] declared artifact is ${safeHint}. Fix the artifact path before calling the verifier.`
  }
  const baselineTexts: string[] = []
  for (const rel of paths.baselinePaths) {
    const baseRead = readInside(rel)
    if (baseRead.kind !== 'ok') {
      const safeHint = baseRead.kind === 'unsafe' ? 'outside or unsafe inside the workspace' : 'missing or unreadable inside the workspace'
      return `Blocked "quality_loop_verify" (Layer-1 mechanical precheck, 0 LLM tokens): [L1-BASELINE-UNREADABLE] declared baseline is ${safeHint}. Fix the baseline path before calling the verifier.`
    }
    baselineTexts.push(baseRead.text)
  }
  const findings = runQualityLoopLayer1Precheck({ methodPack, artifact: artifactRead.text, baseline: baselineTexts.join('\n') })
  if (findings.length === 0) return null
  const summary = findings.map(f => `[${f.checkId}] ${f.detail}`).join('; ')
  return `Blocked "quality_loop_verify" (Layer-1 mechanical precheck, 0 LLM tokens): ${summary}. Fix these mechanical issues before calling the verifier.`
}

export function evaluateCompanyComplianceGuard(
  preset: string | undefined,
  exec: ToolExecutionView,
  deps: ComplianceGuardDeps = {},
): string | undefined {
  // Non-company presets (e.g. `standard` or third-party) must never be blocked by company deliverable/roster guards.
  if (!isCompanyScopedPreset(preset)) return undefined
  const namedChildRole = deps.isChild === true && preset === 'ceo' ? canonicalRoleName(deps.agentName) : undefined
  // BUG-1010：ceo preset 的非角色名子会话不得回退为 'ceo' 获得 final.md / drafts/ceo.md 独占写权。
  const isUnnamedCeoChild = deps.isChild === true && preset === 'ceo' && namedChildRole === undefined
  const effectiveRole = namedChildRole ?? (isUnnamedCeoChild ? 'ceo-child' : preset)
  const cwd = deps.cwd ?? resolveLiveAgentCwd(exec.agent)
  const mrdExists = deps.fileExists ?? isRegularNonSymlinkFile

  if (isMutatingToolCall(exec.name, exec.arguments)) {
    const rawPaths = exec.name === 'write' || exec.name === 'edit' || exec.name === 'apply_patch'
      ? extractWritePaths(exec.name, exec.arguments)
      : fencedPathsOf(exec.name, exec.arguments)
    for (const rawPath of rawPaths) {
      for (const target of parseDeliverableTargets(rawPath, cwd)) {
        if (target.finalAsDir) {
          return `Blocked directory squatting under deliverable file "final.md" for "${target.slug}".`
        }
        if (target.draftAsDir && target.draftFile !== undefined) {
          return `Blocked directory squatting under deliverable file "drafts/${target.draftFile}" for "${target.slug}".`
        }

        if (target.isFinal && effectiveRole !== 'ceo') {
          return `Deliverable "final.md" belongs exclusively to CEO; preset "${effectiveRole}" must write under "drafts/" instead.`
        }

        if (target.draftFile !== undefined) {
          const owner = draftOwnerOf(target.draftFile)
          const knownActor = COMPANY_ROLE_SET.has(effectiveRole) || isSupportPreset(effectiveRole) || isUnnamedCeoChild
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
            if (!mrdExists(mrdPath)) {
              return `Blocked "drafts/prd.md" for "${target.slug}": upstream "drafts/mrd.md" does not exist yet. Route CMO to author MRD before writing PRD.`
            }
          }
        }
      }
    }
    return undefined
  }

  const namedVpTarget = CEO_NAMED_VP_TOOLS.get(exec.name)
  // BUG-825：不限 CEO，凡调用具名高管工具（如 vp-eng 调 vp_cmo）一律过 org.md 编制与冒名校验。
  if (namedVpTarget !== undefined) {
    // BUG-851：编制只认与围栏/根锚点同一事实源 resolveCompanySessionRoot；不再信任最近子目录的诱饵 org.md。
    // BUG-527：优先使用不可变 session.header.cwd 所属公司盘根，防止 `cd` 切出工作区后误改编制。
    const headerCwd = rawSessionHeaderCwd(exec.agent?.session)
    const bootWorkspace = typeof deps.bootWorkspace === 'string' && deps.bootWorkspace.trim() !== ''
      ? deps.bootWorkspace
      : undefined
    const resolveRosterRoot = (raw: string | undefined): string | undefined => {
      if (typeof raw !== 'string' || raw.trim() === '') return undefined
      const resolution = resolveCompanySessionRoot({
        cwd: raw,
        ...(bootWorkspace == null ? {} : { bootWorkspace }),
      })
      return resolution.root
    }
    const readOrgAt = (root: string): { readonly kind: 'text' | 'missing' | 'unsafe'; readonly text?: string } => {
      const orgPath = resolve(root, RUN_BUNDLE_PATHS.kb, 'org.md')
      if (deps.readText !== undefined) {
        const text = deps.readText(orgPath)
        return text === undefined ? { kind: 'missing' } : { kind: 'text', text }
      }
      const read = readFileInsideState(root, orgPath)
      if (read.kind === 'text') return { kind: 'text', text: read.text }
      if (read.kind === 'missing') return { kind: 'missing' }
      return { kind: 'unsafe' }
    }
    const orgRoot = resolveRosterRoot(headerCwd) ?? resolveRosterRoot(cwd) ?? bootWorkspace
    const failClosed = orgRoot == null
    const orgRead = orgRoot == null ? { kind: 'missing' as const } : readOrgAt(orgRoot)
    const orgText = orgRead.kind === 'text' ? orgRead.text : undefined
    // BUG-699 收口：cwd 里自造/残留的 `.dsh-company/kb` 没有 org.md 时，不得靠「默认五席」放行。
    // 只有 boot 盘（或无编制的合法盘）保留默认；其余解析到的盘缺 org.md 一律空名册；软链/非普通 org.md fail-closed。
    const failClosedNow = failClosed || orgRead.kind !== 'text'
    const allowedRoster = failClosedNow ? new Set<string>() : parseOrgRosterDirectReports(orgText)
    if (!allowedRoster.has(namedVpTarget)) {
      const listed = allowedRoster.size > 0 ? [...allowedRoster].sort().join(', ') : 'none'
      return `Out-of-roster delegation blocked: "${exec.name}" ("${namedVpTarget}") is not on .dsh-company/kb/org.md (rostered direct reports: ${listed}). Update org.md or report the seat gap to the user.`
    }
    // BUG-700：具名工具同样带开放 `name` 参数——点名另一个公司职能就是冒名，与通用通道同判据。
    const requestedName = extractSpawnName(exec.arguments)
    const requestedRole = canonicalRoleName(requestedName)
    if (requestedName !== undefined && requestedRole !== undefined && requestedRole !== namedVpTarget) {
      return `Named delegation "${exec.name}" must not spawn "${requestedName}" (a different company function). Name the worker after the tool's own role or a work name.`
    }
    return undefined
  }

  if (exec.name === 'wait_agent') {
    const timeoutMs = extractWaitTimeoutMs(exec.arguments)
    if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs > MAX_WAIT_AGENT_TIMEOUT_MS)) {
      return `Blocked "wait_agent": timeout_ms (${String(timeoutMs)}) exceeds the ${String(MAX_WAIT_AGENT_TIMEOUT_MS)}ms (180s) ceiling. Wait in bounded slices <= 180000ms instead.`
    }
    return undefined
  }

  // BUG-700 / BUG-825：通用委托通道与具名 support 通道（quality_loop_produce/verify）均禁冒名公司职能。
  const isSpawnChannel = GENERIC_SPAWN_TOOLS.has(exec.name) || NAMED_SUPPORT_SPAWN_TOOLS.has(exec.name)
  if ((isCompanyScopedPreset(effectiveRole) || isUnnamedCeoChild) && isSpawnChannel) {
    const rawName = extractSpawnName(exec.arguments)
    if (rawName !== undefined) {
      const exactKey = canonicalizeGuardToken(rawName).trim().toLowerCase().replace(/[\s_]+/g, '-')
      const matchedRole = canonicalRoleName(rawName)
      if (effectiveRole === 'vp-eng') {
        // BUG-978 / BUG-1008：vp-eng 委派子代理不得使用 vp-eng 自身别名/标点/lead（含 vp-eng.lead），
        // 仅豁免纯数字工程分叉命名（如 vp-eng-1）。
        const strippedKey = exactKey.replace(/[.\u3002]+$/gu, '')
        const isNumericWorkerFork = /^vp[\s_-]*eng[\s_-]*\d+$/i.test(strippedKey)
        const isVpEngLead = /^vp[\s_.-]*eng[\s_.-]+lead$/i.test(exactKey)
        if ((matchedRole !== undefined && !isNumericWorkerFork) || isVpEngLead) {
          return `VP-Eng subagents are engineering workers, not company functions ("${rawName}"). Use named delegation (e.g. "vp_cmo") for cross-function artifacts.`
        }
      } else if (matchedRole !== undefined) {
        const guidance = effectiveRole === 'ceo'
          ? 'Use named delegation tools (vp_eng, vp_sales, vp_cmo, coo, cfo) instead.'
          : 'Use the CEO orchestrator for cross-function delegation instead.'
        return `Generic subagents of "${effectiveRole}" must not impersonate company function "${matchedRole}" ("${rawName}"). ${guidance}`
      }
    }
    // 严格排在冒名公司职能校验之后：quality_loop_produce / quality_loop_verify 须显式声明 `method: <pack>@<version>`，
    // 且 verify 不得在同会话树 producer 仍运行中时并发启动（先产后验）。
    if (NAMED_SUPPORT_SPAWN_TOOLS.has(exec.name)) {
      const promptText = extractQualityLoopPromptText(exec.arguments)
      if (!QUALITY_LOOP_METHOD_DECL_RE.test(promptText)) {
        return `Blocked "${exec.name}": prompt must explicitly declare \`method: <pack>@<version>\` (e.g. \`method: requirements-trace@1.0.0\`).`
      }
      const methodProblem = qualityLoopMethodProblem(exec.name, promptText, deps.methodsDir)
      if (methodProblem !== null) return methodProblem
      if (exec.name === 'quality_loop_verify' && deps.hasActiveQualityLoopProducer?.() === true) {
        return 'Blocked "quality_loop_verify": an active quality-loop producer is still running in this session tree. Wait for the producer turn to finish before launching verification.'
      }
      if (exec.name === 'quality_loop_verify') {
        const layer1Problem = qualityLoopLayer1Problem(promptText, exec, cwd, deps)
        if (layer1Problem !== null) return layer1Problem
      }
    }
  }

  return undefined
}

function resolveSessionTreeKey(
  agent: AgentLike,
  hostCtx: Context,
  guardLog: ReturnType<typeof companyLogger>,
): string {
  try {
    const subagents = agent.ctx.get('subagents') as SubagentsNamesReader | undefined
    const rootId = subagents?.rootOf?.(agent)?.session?.id
    if (typeof rootId === 'string' && rootId !== '') return rootId
    const names = subagents?.namesOf?.(agent)
    const parent = names?.parent
    if (typeof parent === 'string' && parent !== '') return parent
  } catch (error) {
    guardLog.warn(
      `company-pack: compliance-guard session tree key lookup failed (${sanitizeHostPath(error instanceof Error ? error.message : String(error))})`,
    )
  }
  const selfId = agent.session?.id
  if (typeof selfId === 'string' && selfId !== '') return selfId
  return resolveLiveAgentCwd(agent, hostCtx) ?? 'root'
}

/**
 * Install per-agent deterministic compliance guards through `@deepseek-ai/dsh-tools` `tools.guard()`.
 * Registers via `scope.effect()` so agent/plugin disposal cleanly removes all guards.
 * @param ctx - Host plugin context.
 */
export function registerComplianceGuards(ctx: Context, options: { readonly workspace?: string; readonly methodsDir?: string } = {}): void {
  // 延迟求值 treeKey：agent/created 先于 SubagentRuntime.resident.set 触发，附着期只登记 Agent 引用，
  // 真正拦截 quality_loop_verify 时再对活跃 producer 惰性求 treeKey，避免提前 rootOf() 抛 UNAUTHORIZED。
  const busyProducers = new Set<AgentLike>()
  const sameStepProduceCallers = new Set<AgentLike>()
  const preExistingAgents = new Set<unknown>()
  try {
    const rawAgents: unknown = Reflect.get(ctx, 'get') instanceof Function ? ctx.get('agents') : undefined
    const listFn: unknown = rawAgents !== null && typeof rawAgents === 'object' ? Reflect.get(rawAgents, 'list') : undefined
    if (typeof listFn === 'function') {
      const existing: unknown = listFn.call(rawAgents)
      if (Array.isArray(existing)) {
        for (const item of existing) preExistingAgents.add(item)
      }
    }
  } catch (error) {
    companyLogger(ctx, 'compliance-guard').warn(
      `company-pack: compliance-guard pre-existing agent scan failed (${sanitizeHostPath(error instanceof Error ? error.message : String(error))})`,
    )
  }
  ctx.effect(() => () => {
    busyProducers.clear()
    sameStepProduceCallers.clear()
    preExistingAgents.clear()
  })

  attachAgentToolGuard(ctx, (scope, agent, preset) => {
    if (!isCompanyScopedPreset(preset)) return undefined
    const guardLog = companyLogger(ctx, 'compliance-guard')
    const isProducer = preset === 'quality-loop-producer'
    // 仅对新创建的 producer 预标运行态（热重载扫描到的既有驻留 idle producer 不预标，等 turn/start 再入集）。
    const wasPreExisting = preExistingAgents.delete(agent)
    if (isProducer && !wasPreExisting) busyProducers.add(agent)
    scope.effect(() => {
      const stop = typeof scope.on === 'function'
        ? scope.on('session/event', (session: unknown, event: unknown) => {
          if (agent.session !== undefined && session !== agent.session) return
          const kind: unknown = event !== null && typeof event === 'object' ? Reflect.get(event, 'type') : undefined
          if (isProducer) {
            if (kind === 'turn/start') busyProducers.add(agent)
            else if (kind === 'turn/end') busyProducers.delete(agent)
          } else if (kind === 'step/end' || kind === 'turn/end') {
            sameStepProduceCallers.delete(agent)
          }
        })
        : undefined
      return () => {
        stop?.()
        busyProducers.delete(agent)
        sameStepProduceCallers.delete(agent)
      }
    })

    return (rawExec) => {
      const exec = rawExec as ToolExecutionView
      try {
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
            `company-pack: compliance-guard subagent name read failed (${sanitizeHostPath(error instanceof Error ? error.message : String(error))})`,
          )
        }
        const liveCwd = resolveLiveAgentCwd(targetAgent, ctx)
        const bootWorkspace = options.workspace ?? ''
        const treeKey = resolveSessionTreeKey(targetAgent, ctx, guardLog)
        const denial = evaluateCompanyComplianceGuard(livePreset, { ...exec, agent: targetAgent }, {
          ...(agentName === undefined ? {} : { agentName }),
          ...(isChild ? { isChild } : {}),
          ...(liveCwd === undefined ? {} : { cwd: liveCwd }),
          ...(bootWorkspace === '' ? {} : { bootWorkspace }),
          ...(options.methodsDir === undefined ? {} : { methodsDir: options.methodsDir }),
          hasActiveQualityLoopProducer: () => {
            for (const caller of sameStepProduceCallers) {
              if (resolveSessionTreeKey(caller, ctx, guardLog) === treeKey) return true
            }
            for (const producer of busyProducers) {
              if (resolveSessionTreeKey(producer, ctx, guardLog) === treeKey) return true
            }
            return false
          },
        })
        if (denial === undefined && exec.name === 'quality_loop_produce') {
          sameStepProduceCallers.add(targetAgent)
        }
        if (denial !== undefined) {
          recordCompanySessionTrace(targetAgent.session, 'plugin:company/compliance-guard', {
            tool: exec.name,
            preset: livePreset,
            reason: sanitizeHostPath(denial).slice(0, 200),
          }, guardLog)
          guardLog.warn(`company-pack: compliance-guard denied tool="${exec.name}" preset="${livePreset}": ${sanitizeHostPath(denial)}`)
        }
        return denial
      } catch (error) {
        try {
          const detail = sanitizeHostPath(error instanceof Error ? error.message : String(error))
          guardLog.warn(`company-pack: compliance-guard blocked fail-closed (${detail})`)
        } catch (logError: unknown) {
          // intentional-fallback: 日志器抛错不得绕过 fail-closed 返回
          process.stderr.write(`company-pack: compliance-guard logger failed (${errorMessage(logError)})\n`)
        }
        return 'Compliance guard encountered an internal error and blocked this tool call (fail-closed); inspect host logs and retry.'
      }
    }
  })
}
