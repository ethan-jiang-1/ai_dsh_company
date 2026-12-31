// 纯逻辑：基于 `_backlog/_archive/fixed_bugs/`、活跃 `_backlog/bugs/` 与周期 commit 分母计算合并后逃逸率、
// 13 失败类归因、14 天高频跨波次复发热点链（>=3 张卡/模块或主题，目标=0）与源码/测试类型逃逸存量快照。
// 只读、零子进程、零网络；commit 计数由 CLI 注入，核心计算 100% keyless 可测。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { parseFrontmatter, sectionBody } from '../core/repo-markdown.ts'
import { buildPrunedColdBugsForStats, compareBugIds, readBacklogEscapeStatsFile } from './backlog-ledger.ts'

/** Canonical 13 failure classes aligned with `tests/failure-classes.md`. */
export const CANONICAL_FAILURE_CLASSES = [
  { id: 1, label: '纯逻辑 / 数据变换' },
  { id: 2, label: '服务 / 注册表 / 生命周期' },
  { id: 3, label: '导出形态 / 包入口' },
  { id: 4, label: '工具定义 (schema/args)' },
  { id: 5, label: '模型可见文本 / 回放' },
  { id: 6, label: '会话 / 持久化 / 迁移' },
  { id: 7, label: 'provider / adapter / 模型路由' },
  { id: 8, label: '子进程 / 沙箱 / 并发' },
  { id: 9, label: 'Client UI / 浏览器 / 布局' },
  { id: 10, label: '配置 / profile / 组合' },
  { id: 11, label: '性能敏感路径' },
  { id: 12, label: '文档 / 生成物 / 指针' },
  { id: 13, label: 'Agent 行为决策与 Judge 校准' },
]

const CLASS_LABEL_BY_ID = new Map(CANONICAL_FAILURE_CLASSES.map(c => [c.id, c.label]))

export function classLabelForId(classId: number): string {
  return CLASS_LABEL_BY_ID.get(classId) ?? '纯逻辑 / 数据变换'
}

function compileWordBoundary(keyword: string): RegExp {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i')
}

/** Two-track split aligned with pstack FAQ 04: deterministic code vs probabilistic model behavior. */
export type EscapeTrack = 'deterministic' | 'probabilistic'

export function trackForClassId(classId: number): EscapeTrack {
  return classId === 5 || classId === 13 ? 'probabilistic' : 'deterministic'
}

const FAILURE_CLASS_RULES = [
  {
    // 2026-12-23：仅保留真正涉及模型行为/评测/Judge/越权代笔/提示词路由的词，
    //   避免将确定性 TS 守卫、文档解析器与审计 CLI 缺陷桶入类 13。
    id: 13,
    keywords: [
      'behavior-eval', 'minefield', 'verifier', 'ghostwrite', 'authorship',
      'judge', 'persona', 'prompt-routing',
    ],
  },
  {
    id: 9,
    keywords: [
      'panel', 'hovercard', 'modal', 'css', 'overflow', 'focus', 'dag', 'hq',
      'tab', 'aria', 'viewport', 'scroll', 'tooltip', 'cultivation-board', 'locale',
      'composer', 'rightbar', 'float', 'badge', 'ui', 'client',
    ],
  },
  {
    id: 6,
    keywords: ['session-diagnose', 'session-store', 'zstd', 'persistence', 'load-records', 'rollover', 'ledger', 'presented', 'pnpm-v11', 'store-dir'],
  },
  {
    id: 4,
    keywords: ['signoff-tool', 'request_signoff', 'tool-diet', 'schema', 'workspace-doors', 'question-stop', 'delegation', 'team-seat', 'compliance-guards'],
  },
  { id: 5, keywords: ['system-prompt', 'replay', 'handbook', 'blocked-text', 'command-scope', 'english', 'locale-in-prompt'] },
  { id: 8, keywords: ['subagent', 'prepush', 'pre-push', 'process', 'concurrent', 'timeout', 'sandbox', 'ci'] },
  { id: 2, keywords: ['lease', 'heartbeat', 'dispose', 'hmr', 'inject', 'registry', 'interval', 'lifecycle', 'instance-guard'] },
  { id: 10, keywords: ['preset', 'overlay', 'cordis', 'profile', 'bootstrap', 'cold-boot'] },
  { id: 3, keywords: ['pack-exports', 'pack-shape', 'shipped-shape', 'dist-freshness', 'tarball', 'export-dist'] },
  { id: 7, keywords: ['provider', 'adapter'] },
  { id: 11, keywords: ['benchmark', 'perf', 'latency', 'oom'] },
  {
    // R4-W1: Class 12 sits after product/runtime classes and drops generic `readme`/`backlog`
    // tokens so product UI/host bugs citing `_backlog/bugs` or README in prose are not hijacked.
    id: 12,
    keywords: [
      'md-links', 'doc-budget', 'audit-scripts', 'retired-word', 'nav-count-claims',
      'authorship-audit', 'quality-loop-audit', 'verifier-calibration-audit', 'replay-scene-liveness',
      'repo-gates', 'penalty-regex', 'corrupt-zstd', 'bare-path', 'notes-format', 'notes-supersession',
      'backlog-liveness', 'doc-taxonomy', 'retired-path',
    ],
  },
  {
    id: 1,
    keywords: [
      'prd-gate', 'req-check', 'delivery-check', 'req check', 'delivery check', 'requirements-check',
      'parse', 'scalar', 'yaml', 'slug', 'format', 'meta-shape', 'markdown', 'deliverables-catalog',
      'sort', 'truncate', 'trim',
    ],
  },
].map(rule => ({
  id: rule.id,
  label: CLASS_LABEL_BY_ID.get(rule.id) ?? '纯逻辑 / 数据变换',
  matchers: rule.keywords.map(compileWordBoundary),
}))

const MODULE_PATH_RE = new RegExp(
  '(?:^|[^A-Za-z0-9_./-])((?:packages\\/company-pack\\/(?:src|presets|content)'
  + '|checks|probes|tools|\\.github\\/workflows|\\.githooks)'
  + '\\/[A-Za-z0-9_./-]+\\.(?:tsx?|mjs|cjs|js|css|ya?ml|json|sh))\\b',
  'g',
)

function normalizeModulePath(raw: string): string {
  let path = raw.replaceAll('\\', '/').replace(/^\.\//, '')
  if (/^(?:checks|probes|tools)\//.test(path) && path.endsWith('.mjs')) {
    path = `${path.slice(0, -4)}.ts`
  }
  return path
}

const moduleAliasCache = new Map<string, ReadonlyMap<string, string>>()

/** Map a retired module path to its current file when the basename is unique in the package. */
function uniqueBasenameAliases(repoRoot: string): ReadonlyMap<string, string> {
  const cached = moduleAliasCache.get(repoRoot)
  if (cached !== undefined) return cached
  const byBasename = new Map<string, string[]>()
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      const rel = relative(repoRoot, full).replaceAll('\\', '/')
      const bucket = byBasename.get(entry.name) ?? []
      bucket.push(rel)
      byBasename.set(entry.name, bucket)
    }
  }
  for (const root of [
    join(repoRoot, 'packages', 'company-pack', 'src'),
    join(repoRoot, 'packages', 'company-pack', 'presets'),
  ]) {
    if (existsSync(root)) walk(root)
  }
  const aliases = new Map<string, string>()
  for (const [name, paths] of byBasename) {
    const only = paths.length === 1 ? paths[0] : undefined
    if (only !== undefined) aliases.set(name, only)
  }
  moduleAliasCache.set(repoRoot, aliases)
  return aliases
}

function canonicalizeModules(modules: readonly string[], repoRoot: string): string[] {
  const aliases = uniqueBasenameAliases(repoRoot)
  return [...new Set(modules.map((raw) => {
    const normalized = normalizeModulePath(raw)
    if (!normalized.startsWith('packages/company-pack/')) return normalized
    if (existsSync(resolve(repoRoot, normalized))) return normalized
    return aliases.get(basename(normalized)) ?? normalized
  }))]
}

function collectModuleMatches(text: string, out: Set<string>): void {
  const re = new RegExp(MODULE_PATH_RE.source, 'g')
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    if (match[1] !== undefined) out.add(normalizeModulePath(match[1]))
  }
}

/**
 * Compute inclusive YYYY-MM-DD start date (`nowMs - (days - 1) * 86400s`, clamped to >= 1 day).
 */
export function computeInclusiveSinceDate(nowMs: number, windowDays: number): string {
  const days = Math.max(1, Math.floor(windowDays))
  return new Date(nowMs - (days - 1) * 86_400_000).toISOString().slice(0, 10)
}

/**
 * Extract touched repo module paths from a bug card.
 * Prefers `- 改动面：` lines inside `## 修复证据` so `- 红：`/`- 绿：` command scripts do not pollute module attribution.
 */
export function extractBugModules(filename: string, text: string): string[] {
  const found = new Set<string>()
  const evidence = sectionBody(text, '修复证据')
  if (evidence !== undefined && evidence.length > 0) {
    const surfaceLines = evidence
      .split(/\r?\n/)
      .filter(line => /^\s*-\s*改动面\s*[：:]/.test(line))
      .join('\n')
    if (surfaceLines.length > 0) {
      collectModuleMatches(surfaceLines, found)
    }
    if (found.size === 0) {
      collectModuleMatches(evidence, found)
    }
  }
  if (found.size === 0) {
    collectModuleMatches(text, found)
  }
  if (found.size === 0) {
    // Fallback to slug theme prefix when card omits explicit file paths
    const slug = filename.replace(/^BUG-\d+-/i, '').replace(/\.md$/i, '')
    const parts = slug.split('-').filter(Boolean)
    if (parts.length >= 2) found.add(`theme:${parts.slice(0, 2).join('-')}`)
    else if (parts.length === 1 && parts[0] !== undefined) found.add(`theme:${parts[0]}`)
  }
  return [...found].sort()
}

export function parseFrontmatterDate(text: string, filename: string): string | null {
  const { data } = parseFrontmatter(text)
  if (data !== null) {
    for (const key of ['opened', 'found', 'date', 'fixed', 'closed']) {
      const raw = data[key]
      const match = typeof raw === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim()) : null
      if (match?.[1] !== undefined) return match[1]
    }
  }
  return /(\d{4}-\d{2}-\d{2})/.exec(text)?.[1]
    ?? /(\d{4}-\d{2}-\d{2})/.exec(filename)?.[1]
    ?? null
}

/** Strip frontmatter, metadata quote lines, and markdown link targets so prose noise cannot skew class attribution. */
function stripClassificationNoise(text: string): string {
  const withoutFrontmatter = parseFrontmatter(text).body
  return withoutFrontmatter
    .split('\n')
    .filter(line => !/^\s*>\s*(?:立卡|状态|审查|结论\/去向|去向|Owns|Pin|Supersedes|来源)\s*[:：]/.test(line))
    .map(line => line.replace(/\]\([^)\n]*\)/g, ']'))
    .map(line => line.replace(/_backlog\/(?:bugs|_archive\/fixed_bugs)\S*/g, ''))
    .join('\n')
}

/**
 * Attribute a BUG record to one of the canonical failure classes from `tests/failure-classes.md`.
 */
export function classifyBugFailureClass(filename: string, text: string): { classId: number; label: string } {
  const cleaned = stripClassificationNoise(text)
  const titleLine = /^#\s+.*$/m.exec(cleaned)?.[0] ?? ''
  const summaryLine = /^>\s+.*$/m.exec(cleaned)?.[0] ?? ''
  const headerHaystack = `${filename}\n${titleLine}\n${summaryLine}`
  for (const rule of FAILURE_CLASS_RULES) {
    if (rule.matchers.some(re => re.test(headerHaystack))) {
      return { classId: rule.id, label: rule.label }
    }
  }
  const bodyHaystack = cleaned.slice(0, 1200)
  for (const rule of FAILURE_CLASS_RULES) {
    if (rule.matchers.some(re => re.test(bodyHaystack))) {
      return { classId: rule.id, label: rule.label }
    }
  }
  return { classId: 1, label: '纯逻辑 / 数据变换' }
}

/** Extract distinct prior `BUG-<n>` references strictly older than `bugId` (detects fix-bite / recurrence chains). */
export function extractPriorBugRefs(bugId: string, text: string): string[] {
  const ownMatch = /^BUG-(\d+)$/i.exec(bugId)
  const ownNum = ownMatch?.[1] !== undefined ? Number(ownMatch[1]) : Number.POSITIVE_INFINITY
  const found = new Set<string>()
  for (const match of text.matchAll(/\bBUG-(\d+)\b/gi)) {
    const num = Number(match[1])
    if (Number.isInteger(num) && num > 0 && num < ownNum) {
      found.add(`BUG-${String(num)}`)
    }
  }
  return [...found].sort(compareBugIds)
}

export interface BugRecord {
  bugId: string
  file: string
  pool: 'fixed' | 'open'
  date: string | null
  classId: number
  classLabel: string
  modules: string[]
  priorBugRefs?: readonly string[]
  fromLedger?: boolean
}

/**
 * Load structured BUG records from fixed and active backlog directories, plus L1 cold escape stats when present.
 */
export function loadBugRecords({
  fixedDir,
  openDir,
  includeLedger = true,
}: {
  fixedDir?: string
  openDir?: string
  includeLedger?: boolean
} = {}): BugRecord[] {
  const records: BugRecord[] = []
  const archiveDir = fixedDir === undefined ? undefined : resolve(fixedDir, '..')
  const repoRoot = archiveDir !== undefined && basename(archiveDir) === '_archive'
    ? resolve(archiveDir, '../..')
    : undefined
  const scan = (dir: string | undefined, pool: 'fixed' | 'open'): void => {
    if (!dir || !existsSync(dir)) return
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (
      compareBugIds(a.name.replace(/-.*$/, ''), b.name.replace(/-.*$/, '')) || a.name.localeCompare(b.name)
    ))
    for (const entry of entries) {
      if (!entry.isFile() || !/^BUG-\d+.*\.md$/.test(entry.name)) continue
      const bugId = String(/^(BUG-\d+)/.exec(entry.name)?.[1])
      const text = readFileSync(join(dir, entry.name), 'utf8')
      const { classId, label } = classifyBugFailureClass(entry.name, text)
      records.push({
        bugId,
        file: entry.name,
        pool,
        date: parseFrontmatterDate(text, entry.name),
        classId,
        classLabel: label,
        modules: extractBugModules(entry.name, text),
        priorBugRefs: extractPriorBugRefs(bugId, text),
      })
    }
  }
  scan(fixedDir, 'fixed')
  scan(openDir, 'open')
  if (includeLedger && fixedDir && repoRoot !== undefined) {
    const statsResult = readBacklogEscapeStatsFile(repoRoot)
    if (statsResult.exists && statsResult.problems.length > 0) {
      throw new Error(`escape-stats.json 无效，无法聚合逃逸统计：${statsResult.problems.join('; ')}`)
    }
    if (statsResult.stats !== null) {
      const existingBugIds = new Set(records.map(r => r.bugId))
      const cold = buildPrunedColdBugsForStats(
        statsResult.stats,
        classLabelForId,
        existingBugIds,
      )
      // Cold stats only retain module counts, not per-card paths. Normalize the legacy
      // `.mjs` aliases at load so they do not split one module into two recurrence keys.
      records.push(...cold.map(bug => ({
        ...bug,
        modules: [...new Set(bug.modules.map(normalizeModulePath))],
      })))
    }
  }
  if (repoRoot !== undefined) {
    for (let i = 0; i < records.length; i += 1) {
      const record = records[i]
      if (record === undefined) continue
      records[i] = { ...record, modules: canonicalizeModules(record.modules, repoRoot) }
    }
  }
  return records.sort((a, b) => compareBugIds(b.bugId, a.bugId))
}

function sumValues(mapObj: unknown): number {
  if (!mapObj || typeof mapObj !== 'object') return 0
  let total = 0
  for (const val of Object.values(mapObj)) {
    if (typeof val === 'number' && Number.isFinite(val)) total += val
  }
  return total
}

export interface TypeEscapeInventorySnapshot {
  srcAsUnknownAs: number
  srcRecordUnknown: number
  testAsNever: number
  testAsUnknownAs: number
  totalTestEscapes: number
  hostDirectFsFiles: number
  frozenHeaderReadFiles: number
  source: string
}

/**
 * Load current `src/` and `tests/` type-escape inventory snapshot from `checks/lib/static-audit-baselines.json`.
 * Tracks non-increasing debt across `as unknown as`, `as never`, `Record<string, unknown>`, and R5 allowlists.
 */
export function loadTypeEscapeInventory(baselinesPath: string): TypeEscapeInventorySnapshot | null {
  if (!baselinesPath || !existsSync(baselinesPath)) return null
  const raw = JSON.parse(readFileSync(baselinesPath, 'utf8')) as {
    testAsNever?: unknown
    testAsUnknownAs?: unknown
    srcAsUnknownAs?: unknown
    srcRecordUnknown?: unknown
    hostDirectFsAllowlist?: unknown
    frozenHeaderReadAllowlist?: unknown
  }
  const testAsNever = sumValues(raw.testAsNever)
  const testAsUnknownAs = sumValues(raw.testAsUnknownAs)
  return {
    srcAsUnknownAs: sumValues(raw.srcAsUnknownAs),
    srcRecordUnknown: sumValues(raw.srcRecordUnknown),
    testAsNever,
    testAsUnknownAs,
    totalTestEscapes: testAsNever + testAsUnknownAs,
    hostDirectFsFiles: Array.isArray(raw.hostDirectFsAllowlist) ? raw.hostDirectFsAllowlist.length : 0,
    frozenHeaderReadFiles: raw.frozenHeaderReadAllowlist !== null && typeof raw.frozenHeaderReadAllowlist === 'object'
      ? Object.keys(raw.frozenHeaderReadAllowlist).length
      : 0,
    source: 'checks/lib/static-audit-baselines.json',
  }
}

export interface EscapeLedgerBugInput {
  bugId: string
  pool: 'fixed' | 'open'
  date: string | null
  classId: number
  classLabel: string
  modules?: readonly string[]
  priorBugRefs?: readonly string[]
}

export interface CircuitBreakerModule {
  key: string
  count: number
  distinctDates: number
  fixBiteCount: number
  latestDate: string | null
  bugIds: string[]
}

export interface TrackBreakdown {
  readonly deterministic: number
  readonly probabilistic: number
}

export interface FailureClassStat {
  classId: number
  label: string
  count: number
  sharePct: number
}

export interface RecurrenceHotspot {
  key: string
  count: number
  bugIds: string[]
}

/** Actionable multi-wave structural debt module ranked by distinct recurrence days, then bug count. */
export interface StructuralDebtModule {
  key: string
  count: number
  distinctDates: number
  latestDate: string | null
  bugIds: string[]
}

export interface EscapeRateLedger {
  windowDays: number
  sinceDate: string | null
  totalCommits: number
  inWindowBugs: number
  fixedInWindow: number
  openInWindow: number
  undatedBugs: number
  totalPoolBugs: number
  escapeRatePer100Commits: number
  escapeRatePct: number
  byFailureClass: FailureClassStat[]
  trackBreakdown: TrackBreakdown
  circuitBreakers: CircuitBreakerModule[]
  /** Untruncated count of circuit-breaker modules (circuitBreakers list is sliced to Top-N for display). */
  circuitBreakerCount?: number
  recurrenceThreshold: number
  recurrenceHotspots: RecurrenceHotspot[]
  /** Count of modules recurring across >= 2 distinct dates in the window (filters single-day batch noise). */
  multiWaveHotspotCount: number
  /** Ranked Top-N actionable multi-wave structural debt modules (`distinctDates >= 2`, default limit 10). */
  structuralDebtTop: StructuralDebtModule[]
  typeEscapeInventory: TypeEscapeInventorySnapshot | null
}

export interface RecurrenceBaseline {
  version: 1
  asOf: string
  windowDays: number
  recurrenceThreshold: number
  modules: Readonly<Record<string, number>>
}

/** Validate the monotonic baseline file. An invalid baseline is fail-closed at the CLI boundary. */
export function validateRecurrenceBaseline(value: unknown): string[] {
  const problems: string[] = []
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return ['recurrence baseline must be a JSON object']
  const record = value as Record<string, unknown>
  if (record.version !== 1) problems.push(`version must be 1 (got ${JSON.stringify(record.version)})`)
  if (typeof record.asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(record.asOf)) problems.push('asOf must be YYYY-MM-DD')
  if (!Number.isInteger(record.windowDays) || (record.windowDays as number) <= 0) problems.push('windowDays must be a positive integer')
  if (record.recurrenceThreshold !== 3) problems.push('recurrenceThreshold must be 3')
  const modules = record.modules
  if (modules === null || typeof modules !== 'object' || Array.isArray(modules)) {
    problems.push('modules must be an object')
  } else {
    for (const [key, count] of Object.entries(modules as Record<string, unknown>)) {
      if (key.trim() === '') problems.push('module key must not be empty')
      if (!Number.isInteger(count) || (count as number) < 3) problems.push(`${key}: count must be an integer >= 3`)
    }
  }
  return problems
}

/** Per-module version of the recurrence ratchet: never add a hotspot and never let one grow. */
export function recurrenceBaselineProblems(
  hotspots: readonly RecurrenceHotspot[],
  baseline: RecurrenceBaseline,
): string[] {
  const problems: string[] = []
  for (const hotspot of hotspots) {
    const baselineCount = baseline.modules[hotspot.key]
    if (baselineCount === undefined) {
      problems.push(`new hotspot ${hotspot.key} has ${String(hotspot.count)} cards; baseline has no entry (expected 0)`)
      continue
    }
    if (hotspot.count > baselineCount) {
      problems.push(`${hotspot.key} has ${String(hotspot.count)} cards; baseline is ${String(baselineCount)}`)
    }
  }
  return problems
}

/**
 * Compute post-merge escape-rate metrics, per-failure-class attribution, multi-wave recurrence
 * hotspot chains (`>= recurrenceThreshold` bugs hitting the same module/theme in window; target = 0),
 * and optional `src/`/`tests/` type-escape inventory snapshot.
 * Throws if `totalCommits` denominator is missing or non-positive so escape rates never fake 0/0.
 */
export function computeEscapeRateLedger({
  bugs,
  totalCommits,
  windowDays = 30,
  sinceDate = null,
  untilDate = null,
  recurrenceThreshold = 3,
  structuralDebtLimit = 10,
  typeEscapeInventory = null,
}: {
  bugs: readonly EscapeLedgerBugInput[]
  totalCommits: number
  windowDays?: number
  sinceDate?: string | null
  untilDate?: string | null
  recurrenceThreshold?: number
  structuralDebtLimit?: number
  typeEscapeInventory?: TypeEscapeInventorySnapshot | null
}): EscapeRateLedger {
  if (typeof totalCommits !== 'number' || !Number.isInteger(totalCommits) || totalCommits <= 0) {
    throw new RangeError(`totalCommits denominator must be a positive integer, got ${String(totalCommits)}`)
  }
  let inWindowBugs = 0
  let fixedInWindow = 0
  let openInWindow = 0
  let undatedBugs = 0
  let deterministic = 0
  let probabilistic = 0
  const byClass = new Map<number, { classId: number; label: string; count: number }>()
  const byModule = new Map<string, Map<string, { date: string | null; isFixBite: boolean }>>()

  for (const bug of bugs) {
    if (bug.date === null) undatedBugs += 1
    const inWindow = (sinceDate === null || bug.date === null || bug.date >= sinceDate)
      && (untilDate === null || bug.date === null || bug.date <= untilDate)
    if (!inWindow) continue
    inWindowBugs += 1
    if (bug.pool === 'fixed') fixedInWindow += 1
    else openInWindow += 1
    if (trackForClassId(bug.classId) === 'probabilistic') probabilistic += 1
    else deterministic += 1
    const prev = byClass.get(bug.classId) ?? { classId: bug.classId, label: bug.classLabel, count: 0 }
    prev.count += 1
    byClass.set(bug.classId, prev)

    const isFixBite = (bug.priorBugRefs?.length ?? 0) > 0
    const seenForBug = new Set<string>()
    for (const mod of bug.modules ?? []) {
      if (typeof mod !== 'string' || mod === '' || seenForBug.has(mod)) continue
      seenForBug.add(mod)
      const bugDates = byModule.get(mod) ?? new Map<string, { date: string | null; isFixBite: boolean }>()
      const existing = bugDates.get(bug.bugId)
      if (existing === undefined) {
        bugDates.set(bug.bugId, { date: bug.date, isFixBite })
      } else {
        bugDates.set(bug.bugId, {
          date: existing.date ?? bug.date,
          isFixBite: existing.isFixBite || isFixBite,
        })
      }
      byModule.set(mod, bugDates)
    }
  }

  const escapeRatePer100Commits = Number(((inWindowBugs / totalCommits) * 100).toFixed(2))
  const escapeRatePct = Number(((inWindowBugs / totalCommits) * 100).toFixed(2))
  const byFailureClass = [...byClass.values()]
    .sort((a, b) => b.count - a.count || a.classId - b.classId)
    .map(row => ({
      ...row,
      sharePct: inWindowBugs === 0 ? 0 : Number(((row.count / inWindowBugs) * 100).toFixed(1)),
    }))

  const recurrenceHotspots = [...byModule.entries()]
    .map(([key, bugDates]) => {
      const uniqueIds = [...bugDates.keys()].sort(compareBugIds)
      return { key, count: uniqueIds.length, bugIds: uniqueIds }
    })
    .filter(row => row.count >= recurrenceThreshold)
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))

  const circuitBreakersAll: CircuitBreakerModule[] = [...byModule.entries()]
    .map(([key, bugMeta]) => {
      const uniqueIds = [...bugMeta.keys()].sort(compareBugIds)
      const dates = new Set<string>()
      let fixBiteCount = 0
      let latestDate: string | null = null
      for (const meta of bugMeta.values()) {
        if (meta.isFixBite) fixBiteCount += 1
        if (meta.date === null) continue
        dates.add(meta.date)
        if (latestDate === null || meta.date > latestDate) latestDate = meta.date
      }
      return {
        key,
        count: uniqueIds.length,
        distinctDates: dates.size,
        fixBiteCount,
        latestDate,
        bugIds: uniqueIds,
      }
    })
    .filter(row => (row.distinctDates >= 2 && row.count >= 2) || (row.fixBiteCount >= 1 && row.count >= 2))
    .sort((a, b) => (
      b.distinctDates - a.distinctDates
      || b.fixBiteCount - a.fixBiteCount
      || b.count - a.count
      || a.key.localeCompare(b.key)
    ))
  const circuitBreakers = circuitBreakersAll.slice(
    0,
    Number.isFinite(structuralDebtLimit) ? Math.max(0, Math.floor(structuralDebtLimit)) : 10,
  )

  const multiWaveAll: StructuralDebtModule[] = [...byModule.entries()]
    .map(([key, bugMeta]) => {
      const uniqueIds = [...bugMeta.keys()].sort(compareBugIds)
      const dates = new Set<string>()
      let latestDate: string | null = null
      for (const meta of bugMeta.values()) {
        if (meta.date === null) continue
        dates.add(meta.date)
        if (latestDate === null || meta.date > latestDate) latestDate = meta.date
      }
      return {
        key,
        count: uniqueIds.length,
        distinctDates: dates.size,
        latestDate,
        bugIds: uniqueIds,
      }
    })
    .filter(row => row.count >= recurrenceThreshold && row.distinctDates >= 2)
    .sort((a, b) => b.distinctDates - a.distinctDates || b.count - a.count || a.key.localeCompare(b.key))

  const limit = Number.isFinite(structuralDebtLimit) ? Math.max(0, Math.floor(structuralDebtLimit)) : 10
  const structuralDebtTop = multiWaveAll.slice(0, limit)

  return {
    windowDays,
    sinceDate,
    totalCommits,
    inWindowBugs,
    fixedInWindow,
    openInWindow,
    undatedBugs,
    totalPoolBugs: bugs.length,
    escapeRatePer100Commits,
    escapeRatePct,
    byFailureClass,
    trackBreakdown: { deterministic, probabilistic },
    circuitBreakers,
    circuitBreakerCount: circuitBreakersAll.length,
    recurrenceThreshold,
    recurrenceHotspots,
    multiWaveHotspotCount: multiWaveAll.length,
    structuralDebtTop,
    typeEscapeInventory,
  }
}

/**
 * Format escape-rate ledger with explicit numerator / denominator, failure-class attribution,
 * multi-wave recurrence hotspots, and `src/`/`tests/` type-escape inventory snapshot.
 */
export function formatEscapeRateLedger(ledger: EscapeRateLedger): string {
  const countsTag = `fixed=${ledger.fixedInWindow}, open=${ledger.openInWindow}`
  const detPct = ledger.inWindowBugs === 0 ? 0 : (ledger.trackBreakdown.deterministic / ledger.inWindowBugs) * 100
  const probPct = ledger.inWindowBugs === 0 ? 0 : (ledger.trackBreakdown.probabilistic / ledger.inWindowBugs) * 100
  const lines = [
    `escape-rate: window=${ledger.windowDays}d since=${ledger.sinceDate ?? 'all'} numerator=${ledger.inWindowBugs} (${countsTag}) `
    + `denominator=${ledger.totalCommits} commits => ${ledger.escapeRatePer100Commits.toFixed(2)} bugs/100 commits `
    + `(totalPool=${ledger.totalPoolBugs})`,
    `track-split: deterministic=${ledger.trackBreakdown.deterministic} (${detPct.toFixed(1)}%) `
    + `probabilistic=${ledger.trackBreakdown.probabilistic} (${probPct.toFixed(1)}%)`,
    '| Class # | Failure Class | Bugs | Share |',
    '|---:|---|---:|---:|',
  ]
  for (const row of ledger.byFailureClass) {
    lines.push(`| ${row.classId} | ${row.label} | ${row.count} | ${row.sharePct.toFixed(1)}% |`)
  }
  lines.push('')
  if (ledger.circuitBreakers.length > 0) {
    lines.push(
      'CIRCUIT_BREAKER (2-strike premise-attack required; override bug-fix §3.8 minimal-patch bias): '
      + `${ledger.circuitBreakers.length}`,
    )
    lines.push('| Module / Theme | Waves(days) | FixBites | Bugs | Latest |')
    lines.push('|---|---:|---:|---:|---|')
    for (const cb of ledger.circuitBreakers) {
      lines.push(`| ${cb.key} | ${cb.distinctDates} | ${cb.fixBiteCount} | ${cb.count} | ${cb.latestDate ?? '—'} |`)
    }
    lines.push('')
  }
  const hotspots = ledger.recurrenceHotspots
  const threshold = ledger.recurrenceThreshold
  lines.push(`recurrence-hotspots (>=${threshold} bugs/module in ${ledger.windowDays}d; target=0): ${hotspots.length}`)
  if (hotspots.length > 0) {
    lines.push('| Module / Theme | Bugs | Cards |')
    lines.push('|---|---:|---|')
    for (const h of hotspots.slice(0, 15)) {
      lines.push(`| ${h.key} | ${h.count} | ${h.bugIds.join(', ')} |`)
    }
  }
  lines.push('')
  lines.push(
    `structural-debt-top (multi-wave >=2 distinct dates & >=${threshold} bugs in ${ledger.windowDays}d): `
    + `showing ${ledger.structuralDebtTop.length}/${ledger.multiWaveHotspotCount} (of ${hotspots.length} raw hotspots)`,
  )
  if (ledger.structuralDebtTop.length > 0) {
    lines.push('| Module / Theme | Waves(days) | Bugs | Latest |')
    lines.push('|---|---:|---:|---|')
    for (const row of ledger.structuralDebtTop) {
      lines.push(`| ${row.key} | ${row.distinctDates} | ${row.count} | ${row.latestDate ?? '—'} |`)
    }
  }
  if (ledger.typeEscapeInventory) {
    const inv = ledger.typeEscapeInventory
    lines.push('')
    lines.push(
      `type-escape-inventory (non-increasing ratchet; ${inv.source}): `
      + `src.asUnknownAs=${inv.srcAsUnknownAs} src.recordUnknown=${inv.srcRecordUnknown} `
      + `tests.asNever=${inv.testAsNever} tests.asUnknownAs=${inv.testAsUnknownAs} `
      + `(tests.total=${inv.totalTestEscapes}) `
      + `hostDirectFsFiles=${inv.hostDirectFsFiles} frozenHeaderReadFiles=${inv.frozenHeaderReadFiles}`,
    )
  }
  return `${lines.join('\n')}\n`
}
