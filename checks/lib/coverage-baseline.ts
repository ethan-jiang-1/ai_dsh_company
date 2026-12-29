/**
 * 覆盖率基线与棘轮判据（纯逻辑，唯一家）。
 *
 * 为什么：本仓覆盖率此前是「10 个手选模块的百分比阈值 + 手动跑」——低于阈值不挡任何提交，
 * 188 个插桩文件里 3 个 0%、30 个 <80%（2026-11-13 实测）。DSH 的 per-file 100% 是闸门，
 * 我们借的是**棘轮**：从今天的实测值起步，只许变好；新文件有下限；已知空洞必须显式声明。
 *
 * 判据五条（全部机械可判）：
 * 1. 回归 —— 任何文件低于基线 → 红。
 * 2. 新文件 —— 基线里没有的文件，statements < 80 或 branches < 70 → 红（除非在 exemptions 里）。
 * 3. 已知空洞 —— 任何文件 statements < 50，必须在 exemptions 里（写 reason + removeWhen）。
 * 4. 过期豁免 —— 豁免指向的文件不存在，或已到 50% → 红（要求删掉豁免）。
 * 5. 基线键消失 —— 不在本次统计、又不是显式改名/删除 → 红。2026-11-17 BUG-203：
 *    此前只发 note，一次 `git mv` 就能把 100/100 重置成「新文件」下限；现在改名必须给
 *    `--rename old=new`（地板随键迁移），确认删除必须给 `--drop old`，否则地板不会静默消失。
 *    `--drop` 对「当前统计里有同名新键」也判红（盲审 S1：否则 `git mv + --drop` 仍能把地板重置）。
 *
 * `--update` 只在没有红项时重写基线；基线只升不降（每个文件取 max(旧, 新)，改名键取旧地板）。
 */
import { WORKER_CEILINGS, resolveWorkerBudget } from '../../tools/lib/core/cpu-budget.ts'

export interface CoverageMetrics {
  statements: number
  branches: number
}

export interface CoverageExemption {
  path: string
  reason: string
  removeWhen: string
  expiresAt?: string
  approver?: string
  reviewBy?: string
}

export interface ExemptionGovernanceRecord {
  readonly reason?: unknown
  readonly expiresAt?: unknown
  readonly approver?: unknown
  readonly reviewBy?: unknown
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Return current date as `YYYY-MM-DD` in Asia/Shanghai (matching release/backlog convention). */
export function currentIsoDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function isValidCalendarIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false
  const y = Number(value.slice(0, 4))
  const m = Number(value.slice(5, 7))
  const d = Number(value.slice(8, 10))
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/**
 * Validate structured exemption governance metadata (`reason` + `expiresAt` + `approver`,
 * with `reviewBy` required when `expiresAt === 'permanent'`), failing closed on expired dates.
 */
export function validateExemptionRecord(
  label: string,
  record: ExemptionGovernanceRecord | null | undefined,
  today = currentIsoDate(),
): string[] {
  if (record === null || record === undefined || typeof record !== 'object') {
    return [`${label} 缺豁免元数据（必须填写 reason + expiresAt + approver）`]
  }
  const problems: string[] = []
  const reason = typeof record.reason === 'string' ? record.reason.trim() : ''
  if (reason.length < 4) {
    problems.push(`${label} 豁免缺少有效 reason（至少 4 字说明为何暂时无法消除）`)
  }
  const approver = typeof record.approver === 'string' ? record.approver.trim() : ''
  if (approver.length < 2) {
    problems.push(`${label} 豁免缺少 approver（须写审批人/责任角色，如 maintainer）`)
  }
  const expiresAt = typeof record.expiresAt === 'string' ? record.expiresAt.trim() : ''
  if (expiresAt === 'permanent') {
    const reviewBy = typeof record.reviewBy === 'string' ? record.reviewBy.trim() : ''
    if (!isValidCalendarIsoDate(reviewBy)) {
      problems.push(`${label} permanent 豁免缺少有效 reviewBy（YYYY-MM-DD）`)
    } else if (today > reviewBy) {
      problems.push(`${label} permanent 豁免已过复审日 reviewBy=${reviewBy}（当前 ${today}）——请消除豁免或重新审批续期`)
    }
  } else if (!isValidCalendarIsoDate(expiresAt)) {
    problems.push(`${label} 豁免缺少有效 expiresAt（YYYY-MM-DD 或 "permanent" + reviewBy）`)
  } else if (today > expiresAt) {
    problems.push(`${label} 豁免已过期 expiresAt=${expiresAt}（当前 ${today}）——请补测/清债或重新审批续期`)
  }
  return problems
}

export interface CoverageCounts {
  statements: { total: number; covered: number }
  branches: { total: number; covered: number }
}

export interface CoverageBaseline {
  version?: 2
  generatedAt?: string
  files?: Record<string, CoverageMetrics>
  domains?: Record<string, CoverageMetrics>
  pinnedFiles?: Record<string, CoverageMetrics>
  exemptions?: CoverageExemption[]
}

/**
 * Security/boundary-critical files pinned per-file alongside domain-weighted floors
 * so Simpson's paradox cannot hide a regression inside a larger domain (R3 Wave 1 / I2).
 */
export const SECURITY_PINNED_FILES: readonly string[] = [
  'packages/company-pack/src/host/delegation/compliance-guards.ts',
  'packages/company-pack/src/host/delegation/tool-diet.ts',
  'packages/company-pack/src/host/commands/prd-gate.ts',
  'packages/company-pack/src/host/commands/init-motion-tool.ts',
  'packages/company-pack/src/host/commands/validate-deliverable-tool.ts',
  'packages/company-pack/src/host/commands/verdict-hash-tool.ts',
  'packages/company-pack/src/host/commands/signoff-tool.ts',
  'packages/company-pack/src/host/shared/company-host-tool.ts',
  'packages/company-pack/src/host/fs/workspace-fence.ts',
  'packages/company-pack/src/host/fs/workspace-fence-rules.ts',
  'packages/company-pack/src/host/fs/safe-file.ts',
  'packages/company-pack/src/host/run-bundle/company-root.ts',
  'packages/company-pack/src/host/run-bundle/bundle-manifest.ts',
]

/** Map an instrumented source file path to its logical coverage domain. */
export function domainOf(relPath: string): string {
  const norm = relPath.replace(/\\/g, '/')
  const packMatch = /^packages\/company-pack\/src\/([^/]+)(?:\/([^/]+))?(?:\/|$)/.exec(norm)
  if (packMatch !== null) {
    const layer = packMatch[1] ?? ''
    const sub = packMatch[2]
    if (sub === undefined || /\.(?:ts|tsx)$/.test(layer)) return 'packages/company-pack/src'
    if (/\.(?:ts|tsx)$/.test(sub)) return `packages/company-pack/src/${layer}`
    return `packages/company-pack/src/${layer}/${sub}`
  }
  const toolsMatch = /^tools\/lib\/([^/]+)\//.exec(norm)
  if (toolsMatch !== null) return `tools/lib/${toolsMatch[1] ?? ''}`
  if (norm.startsWith('checks/lib/')) return 'checks/lib'
  if (norm.startsWith('probes/lib/')) return 'probes/lib'
  const slash = norm.lastIndexOf('/')
  return slash > 0 ? norm.slice(0, slash) : 'root'
}

export function isV2Baseline(baseline: CoverageBaseline | undefined): boolean {
  return baseline?.version === 2 || baseline?.domains !== undefined
}

function pctDown2(covered: number, total: number): number {
  if (total <= 0) return 100
  return Math.floor((covered / total) * 10000) / 100
}

/** Aggregate hit-weighted statement/branch percentages per domain. */
export function aggregateDomainCoverage(
  countsByFile: Readonly<Record<string, CoverageCounts>>,
): Record<string, CoverageMetrics> {
  const totals = new Map<string, { stCov: number; stTot: number; brCov: number; brTot: number }>()
  for (const [rel, counts] of Object.entries(countsByFile)) {
    const domain = domainOf(rel)
    const acc = totals.get(domain) ?? { stCov: 0, stTot: 0, brCov: 0, brTot: 0 }
    acc.stCov += counts.statements.covered
    acc.stTot += counts.statements.total
    acc.brCov += counts.branches.covered
    acc.brTot += counts.branches.total
    totals.set(domain, acc)
  }
  const out: Record<string, CoverageMetrics> = {}
  for (const domain of [...totals.keys()].sort()) {
    const acc = totals.get(domain)
    if (acc === undefined) continue
    out[domain] = {
      statements: pctDown2(acc.stCov, acc.stTot),
      branches: pctDown2(acc.brCov, acc.brTot),
    }
  }
  return out
}

export interface CoverageViolation {
  kind: string
  path: string
  detail: string
}

export interface CoverageRename {
  from: string
  to: string
}

export interface CoverageCacheMeta {
  headSha?: string
  dirty?: boolean
  summarySha256?: string
}

export interface UncoveredLocation {
  path: string
  line: number
  column: number
  kind: 'statement' | 'branch' | 'function'
}

interface RawSummaryMetric {
  pct?: number
  total?: number
  covered?: number
}

interface RawSummaryEntry {
  statements?: RawSummaryMetric
  branches?: RawSummaryMetric
}

interface RawLocPos {
  line?: number
  column?: number
}

interface RawFinalEntry {
  s?: Record<string, number>
  statementMap?: Record<string, { start?: RawLocPos }>
  b?: Record<string, number[]>
  branchMap?: Record<string, { loc?: { start?: RawLocPos }; locations?: Array<{ start?: RawLocPos }> }>
  f?: Record<string, number>
  fnMap?: Record<string, { decl?: { start?: RawLocPos }; loc?: { start?: RawLocPos } }>
}

export const NEW_FILE_FLOOR = { statements: 80, branches: 70 }
export const HOLE_FLOOR = 50

/** 与 `vitest.config.ts` `coverage.include` 对齐的插桩源码路径判定（排除 `.d.ts` 声明文件）。 */
export function isInstrumentedSource(relPath: unknown): boolean {
  if (typeof relPath !== 'string' || relPath === '' || relPath.endsWith('.d.ts')) return false
  if (/^packages\/company-pack\/src\/.+\.(?:ts|tsx)$/.test(relPath)) return true
  if (/^tools\/lib\/.+\.ts$/.test(relPath)) return true
  if (/^checks\/lib\/[^/]+\.ts$/.test(relPath)) return true
  if (/^probes\/lib\/[^/]+\.ts$/.test(relPath)) return true
  return false
}

/**
 * pre-push 增量覆盖率判据（只判本次改动/新增的插桩源码文件，复用基线与新文件下限单一真相源）：
 * - 新增文件（基线无记录且未豁免）：必须达到 `NEW_FILE_FLOOR`（80/70）；若未进本次统计按 0/0 判红（fail-closed）；
 * - 既有文件（基线有记录且未豁免）：不得低于基线 statements / branches；
 * - 显式豁免文件（`baseline.exemptions`）：放行（与全量棘轮同口径）。
 */
export function checkIncrementalCoverage(
  current: Readonly<Record<string, CoverageMetrics>>,
  baseline: CoverageBaseline = {},
  touchedFiles: readonly string[] = [],
): { checked: string[]; violations: CoverageViolation[] } {
  const baseFiles = baseline.files ?? {}
  const baseDomains = baseline.domains ?? {}
  const basePinned = baseline.pinnedFiles ?? {}
  const v2 = isV2Baseline(baseline)
  const exemptPaths = new Set((baseline.exemptions ?? []).map(entry => entry.path))
  const targets = [...new Set(touchedFiles.filter(isInstrumentedSource))]
  const checked: string[] = []
  const violations: CoverageViolation[] = []
  for (const path of targets) {
    if (exemptPaths.has(path)) continue
    checked.push(path)
    const measured = current[path] ?? { statements: 0, branches: 0 }
    if (v2) {
      const pinned = basePinned[path]
      if (pinned !== undefined) {
        if (measured.statements < pinned.statements) {
          violations.push({
            kind: 'regressed',
            path,
            detail: `安全关键文件增量覆盖回退：statements ${measured.statements}% < 单钉基线 ${pinned.statements}%`,
          })
        }
        if (measured.branches < pinned.branches) {
          violations.push({
            kind: 'regressed',
            path,
            detail: `安全关键文件增量覆盖回退：branches ${measured.branches}% < 单钉基线 ${pinned.branches}%`,
          })
        }
        continue
      }
      const dom = baseDomains[domainOf(path)]
      const stFloor = dom === undefined ? NEW_FILE_FLOOR.statements : Math.min(NEW_FILE_FLOOR.statements, dom.statements)
      const brFloor = dom === undefined ? NEW_FILE_FLOOR.branches : Math.min(NEW_FILE_FLOOR.branches, dom.branches)
      if (measured.statements < stFloor || measured.branches < brFloor) {
        violations.push({
          kind: dom === undefined ? 'new-below-floor' : 'below-domain-floor',
          path,
          detail: `statements ${measured.statements}% / branches ${measured.branches}%（下限 ${stFloor}/${brFloor}）`,
        })
      }
      continue
    }
    const base = baseFiles[path]
    if (base) {
      if (measured.statements < base.statements) {
        violations.push({
          kind: 'regressed',
          path,
          detail: `增量覆盖回退：statements ${measured.statements}% < 基线 ${base.statements}%`,
        })
      }
      if (measured.branches < base.branches) {
        violations.push({
          kind: 'regressed',
          path,
          detail: `增量覆盖回退：branches ${measured.branches}% < 基线 ${base.branches}%`,
        })
      }
      continue
    }
    if (measured.statements < NEW_FILE_FLOOR.statements || measured.branches < NEW_FILE_FLOOR.branches) {
      violations.push({
        kind: 'new-below-floor',
        path,
        detail: `新文件 statements ${measured.statements}% / branches ${measured.branches}%（下限 ${NEW_FILE_FLOOR.statements}/${NEW_FILE_FLOOR.branches}）`,
      })
    }
  }
  return { checked, violations }
}

/**
 * 计算 Vitest 覆盖率运行的安全并发上限（BUG-406；委托 `tools/lib/core/cpu-budget.ts`）：
 * - 显式传入合法正整数（命令行 `--maxWorkers` 或环境变量）时直接采用；
 * - 否则默认取 `clamp(floor(cpuCount / 2), 1, 4)`，并在本地高负载时按负载反压退让。
 */
export function resolveCoverageWorkers(
  cpuCount: number,
  explicit?: number | string,
  env: NodeJS.ProcessEnv = {},
  load1 = 0,
): number {
  return resolveWorkerBudget({
    max: WORKER_CEILINGS.vitestSpec,
    parallelism: cpuCount,
    explicit,
    env,
    load1,
  })
}

/**
 * 同 `HEAD` 干净工作树覆盖率缓存复用判据（BUG-406）：
 * 仅当未传 `--force`、摘要文件存在、当前工作树完全干净、`HEAD` 与缓存元数据的 `headSha` 精确一致、
 * 且盘上 `coverage-summary.json` 的 sha256 与元数据记录的 `summarySha256` 一致时允许复用。
 * 任何未提交改动（`dirty === true`）或摘要被脏树运行覆写后一律拒绝复用，杜绝缓存假绿。
 */
export function canReuseCoverageCache({ meta, headSha, dirty, summaryExists, summarySha256, force = false }: {
  meta?: CoverageCacheMeta | null
  headSha: string
  dirty: boolean
  summaryExists: boolean
  summarySha256?: string
  force?: boolean
}): boolean {
  if (force || !summaryExists || dirty || typeof headSha !== 'string' || headSha === '') return false
  if (meta?.dirty !== false || meta.headSha !== headSha) return false
  if (typeof meta.summarySha256 !== 'string' || meta.summarySha256 === '') return false
  return summarySha256 === meta.summarySha256
}

/** coverage-summary.json 的绝对路径键 → 仓库相对路径；跳过 total。 */
export function indexCoverage(summary: Readonly<Record<string, RawSummaryEntry>>, root: string): Record<string, CoverageMetrics> {
  const files: Record<string, CoverageMetrics> = {}
  for (const [key, value] of Object.entries(summary)) {
    if (key === 'total' || key.endsWith('/total')) continue
    const rel = key.replace(`${root}/`, '')
    files[rel] = {
      statements: value.statements?.pct ?? 0,
      branches: value.branches?.pct ?? 0,
    }
  }
  return files
}

/** Extract per-file percentages AND hit counts from Istanbul `coverage-summary.json` for domain weighting. */
export function indexCoverageWithCounts(
  summary: Readonly<Record<string, RawSummaryEntry>>,
  root: string,
): { files: Record<string, CoverageMetrics>; counts: Record<string, CoverageCounts> } {
  const files: Record<string, CoverageMetrics> = {}
  const counts: Record<string, CoverageCounts> = {}
  for (const [key, value] of Object.entries(summary)) {
    if (key === 'total' || key.endsWith('/total')) continue
    const rel = key.replace(`${root}/`, '')
    files[rel] = {
      statements: value.statements?.pct ?? 0,
      branches: value.branches?.pct ?? 0,
    }
    counts[rel] = {
      statements: { total: value.statements?.total ?? 0, covered: value.statements?.covered ?? 0 },
      branches: { total: value.branches?.total ?? 0, covered: value.branches?.covered ?? 0 },
    }
  }
  return { files, counts }
}

/**
 * Compare current coverage against a v2 domain-weighted + security-pinned baseline.
 * Refactoring/inlining/extracting private helpers inside a domain stays green when tests stay intact;
 * dropping domain coverage OR regressing any `SECURITY_PINNED_FILES` entry fails red.
 */
export function compareCoverageV2(
  currentFiles: Readonly<Record<string, CoverageMetrics>>,
  currentCounts: Readonly<Record<string, CoverageCounts>>,
  baseline: CoverageBaseline,
  options: { today?: string; drops?: readonly string[] } = {},
): { violations: CoverageViolation[]; notes: string[] } {
  const baseDomains = baseline.domains ?? {}
  const basePinned = baseline.pinnedFiles ?? {}
  const exemptions = baseline.exemptions ?? []
  const exemptPaths = new Set(exemptions.map(entry => entry.path))
  const drops = new Set(options.drops ?? [])
  const currentDomains = aggregateDomainCoverage(currentCounts)
  const violations: CoverageViolation[] = []
  const notes: string[] = []

  for (const [domain, floor] of Object.entries(baseDomains)) {
    const measured = currentDomains[domain]
    if (measured === undefined) {
      if (drops.has(domain)) continue
      violations.push({
        kind: 'missing-domain',
        path: domain,
        detail: `域地板 ${domain} 不在本次统计：确认整域移除请给 --drop ${domain}`,
      })
      continue
    }
    if (measured.statements < floor.statements) {
      violations.push({
        kind: 'domain-regressed',
        path: domain,
        detail: `域加权覆盖回退：statements ${measured.statements}% < 基线 ${floor.statements}%`,
      })
    }
    if (measured.branches < floor.branches) {
      violations.push({
        kind: 'domain-regressed',
        path: domain,
        detail: `域加权覆盖回退：branches ${measured.branches}% < 基线 ${floor.branches}%`,
      })
    }
    if (measured.statements > floor.statements || measured.branches > floor.branches) {
      notes.push(`域 ${domain} 变好：${floor.statements}/${floor.branches} → ${measured.statements}/${measured.branches}`)
    }
  }

  for (const [path, floor] of Object.entries(basePinned)) {
    const measured = currentFiles[path]
    if (measured === undefined) {
      if (drops.has(path)) continue
      violations.push({
        kind: 'missing-pinned',
        path,
        detail: `安全关键文件单钉 ${path} 不在本次统计：确认移除/改名请显式维护 SECURITY_PINNED_FILES 并传 --drop ${path}`,
      })
      continue
    }
    if (measured.statements < floor.statements) {
      violations.push({
        kind: 'regressed',
        path,
        detail: `安全关键文件回退：statements ${measured.statements}% < 单钉基线 ${floor.statements}%`,
      })
    }
    if (measured.branches < floor.branches) {
      violations.push({
        kind: 'regressed',
        path,
        detail: `安全关键文件回退：branches ${measured.branches}% < 单钉基线 ${floor.branches}%`,
      })
    }
    if (measured.statements > floor.statements || measured.branches > floor.branches) {
      notes.push(`安全单钉 ${path} 变好：${floor.statements}/${floor.branches} → ${measured.statements}/${measured.branches}`)
    }
  }

  for (const [path, value] of Object.entries(currentFiles)) {
    if (exemptPaths.has(path)) continue
    if (
      baseDomains[domainOf(path)] === undefined
      && (value.statements < NEW_FILE_FLOOR.statements || value.branches < NEW_FILE_FLOOR.branches)
    ) {
      violations.push({
        kind: 'new-below-floor',
        path,
        detail: `新域文件 statements ${value.statements}% / branches ${value.branches}%（下限 ${NEW_FILE_FLOOR.statements}/${NEW_FILE_FLOOR.branches}）`,
      })
    }
    if (value.statements < HOLE_FLOOR) {
      violations.push({
        kind: 'hole',
        path,
        detail: `statements ${value.statements}% < ${HOLE_FLOOR}%：已知空洞要显式豁免（写 reason + removeWhen），不许静默留着`,
      })
    }
  }

  for (const exemption of exemptions) {
    const value = currentFiles[exemption.path]
    if (!value) {
      violations.push({ kind: 'stale-exemption', path: exemption.path, detail: '豁免指向的文件已不存在——删掉这条豁免' })
      continue
    }
    if (value.statements >= HOLE_FLOOR) {
      violations.push({ kind: 'stale-exemption', path: exemption.path, detail: `已到 ${value.statements}%（≥${HOLE_FLOOR}%）——删掉这条豁免` })
    }
    if (!exemption.reason || !exemption.removeWhen) {
      violations.push({ kind: 'stale-exemption', path: exemption.path, detail: '豁免缺 reason 或 removeWhen' })
    }
    for (const metaProblem of validateExemptionRecord(exemption.path, exemption, options.today)) {
      violations.push({ kind: 'invalid-exemption-meta', path: exemption.path, detail: metaProblem })
    }
  }

  return { violations, notes }
}

/** Build the next monotonic v2 baseline (domain floors + security-pinned files + live exemptions). */
export function nextBaselineV2(
  currentFiles: Readonly<Record<string, CoverageMetrics>>,
  currentCounts: Readonly<Record<string, CoverageCounts>>,
  baseline: CoverageBaseline = {},
  today = new Date().toISOString().slice(0, 10),
  options: { drops?: readonly string[] } = {},
): {
  version: 2
  generatedAt: string
  domains: Record<string, CoverageMetrics>
  pinnedFiles: Record<string, CoverageMetrics>
  exemptions: CoverageExemption[]
} {
  const dropped = new Set(options.drops ?? [])
  const currentDomains = aggregateDomainCoverage(currentCounts)
  const domains: Record<string, CoverageMetrics> = {}
  const allDomains = new Set([...Object.keys(baseline.domains ?? {}), ...Object.keys(currentDomains)])
  for (const domain of [...allDomains].sort()) {
    const cur = currentDomains[domain]
    const prev = baseline.domains?.[domain]
    if (cur === undefined) {
      if (prev !== undefined && !dropped.has(domain)) domains[domain] = { ...prev }
      continue
    }
    domains[domain] = {
      statements: Math.max(prev?.statements ?? 0, cur.statements),
      branches: Math.max(prev?.branches ?? 0, cur.branches),
    }
  }
  const pinnedFiles: Record<string, CoverageMetrics> = {}
  const allPinned = new Set([...Object.keys(baseline.pinnedFiles ?? {}), ...SECURITY_PINNED_FILES])
  for (const path of [...allPinned].sort()) {
    const cur = currentFiles[path]
    const prev = baseline.pinnedFiles?.[path]
    if (cur === undefined) {
      if (prev !== undefined && !dropped.has(path)) pinnedFiles[path] = { ...prev }
      continue
    }
    pinnedFiles[path] = {
      statements: Math.max(prev?.statements ?? 0, cur.statements),
      branches: Math.max(prev?.branches ?? 0, cur.branches),
    }
  }
  const exemptions = (baseline.exemptions ?? []).filter((entry) => {
    const measured = currentFiles[entry.path]
    return measured !== undefined && measured.statements < HOLE_FLOOR
  })
  return { version: 2, generatedAt: today, domains, pinnedFiles, exemptions }
}

export function compareCoverage(
  current: Readonly<Record<string, CoverageMetrics>>,
  baseline: CoverageBaseline = {},
  options: { renames?: readonly CoverageRename[]; drops?: readonly string[]; today?: string } = {},
): { violations: CoverageViolation[]; notes: string[] } {
  const baseFiles = baseline.files ?? {}
  const exemptions = baseline.exemptions ?? []
  const exemptPaths = new Set(exemptions.map(entry => entry.path))
  const violations: CoverageViolation[] = []
  const notes: string[] = []
  const renames = options.renames ?? []
  const drops = new Set(options.drops ?? [])
  const renamedFrom = new Map<string, string>()
  const renamedTo = new Map<string, string>()

  for (const { from, to } of renames) {
    if (renamedFrom.has(from)) {
      violations.push({ kind: 'invalid-rename', path: from, detail: `--rename ${from}=… 重复：同一条基线键只能迁移一次` })
      continue
    }
    if (renamedTo.has(to)) {
      violations.push({ kind: 'invalid-rename', path: to, detail: `--rename …=${to} 重复：同一个新键只能接收一次地板` })
      continue
    }
    renamedFrom.set(from, to)
    renamedTo.set(to, from)
    if (!baseFiles[from]) violations.push({ kind: 'invalid-rename', path: from, detail: `--rename ${from}=${to}：基线里没有 ${from}` })
    if (!current[to]) violations.push({ kind: 'invalid-rename', path: to, detail: `--rename ${from}=${to}：当前统计里没有 ${to}` })
    if (current[from]) violations.push({ kind: 'invalid-rename', path: from, detail: `--rename ${from}=${to}：旧键仍在当前统计里（改名未完成？）——确认只是新增请删掉这条映射` })
  }
  for (const path of drops) {
    if (!baseFiles[path]) violations.push({ kind: 'invalid-drop', path, detail: `--drop ${path}：基线里没有这个键` })
    if (current[path]) violations.push({ kind: 'invalid-drop', path, detail: `--drop ${path}：文件仍在本次统计里——不能删除活文件的地板` })
    // 2026-11-17 盲审 S1：`git mv old new` + `--drop old` 会让新键按 80/70 重新起算。
    // 同名新键出现时，删除不再被接受——改名必须走 --rename（地板随键迁移）。
    const baseName = path.slice(path.lastIndexOf('/') + 1)
    const sameName = Object.keys(current).find(
      candidate => candidate !== path && !Object.hasOwn(baseFiles, candidate) && candidate.slice(candidate.lastIndexOf('/') + 1) === baseName,
    )
    if (sameName !== undefined) {
      violations.push({ kind: 'invalid-drop', path, detail: `--drop ${path}：当前统计里有同名新键 ${sameName}——疑似改名，请用 --rename ${path}=${sameName}（地板迁移，不许按新文件重新起算）` })
    }
  }

  for (const [path, value] of Object.entries(current)) {
    const renameFromPath = renamedTo.get(path)
    const base = renameFromPath === undefined ? baseFiles[path] : baseFiles[renameFromPath]
    if (base) {
      if (value.statements < base.statements) {
        violations.push({ kind: 'regressed', path, detail: `statements ${value.statements}% < 基线 ${base.statements}%${renameFromPath === undefined ? '' : `（继承自 ${renameFromPath}）`}` })
      }
      if (value.branches < base.branches) {
        violations.push({ kind: 'regressed', path, detail: `branches ${value.branches}% < 基线 ${base.branches}%${renameFromPath === undefined ? '' : `（继承自 ${renameFromPath}）`}` })
      }
      continue
    }
    if (renameFromPath !== undefined) continue // 已在上面报 invalid-rename（基线缺旧键）
    if (exemptPaths.has(path)) continue
    if (value.statements < NEW_FILE_FLOOR.statements || value.branches < NEW_FILE_FLOOR.branches) {
      violations.push({
        kind: 'new-below-floor',
        path,
        detail: `新文件 statements ${value.statements}% / branches ${value.branches}%（下限 ${NEW_FILE_FLOOR.statements}/${NEW_FILE_FLOOR.branches}）`,
      })
    }
  }

  for (const [path, value] of Object.entries(current)) {
    if (value.statements >= HOLE_FLOOR) continue
    if (exemptPaths.has(path)) continue
    violations.push({
      kind: 'hole',
      path,
      detail: `statements ${value.statements}% < ${HOLE_FLOOR}%：已知空洞要显式豁免（写 reason + removeWhen），不许静默留着`,
    })
  }

  for (const exemption of exemptions) {
    const value = current[exemption.path]
    if (!value) {
      violations.push({ kind: 'stale-exemption', path: exemption.path, detail: '豁免指向的文件已不存在——删掉这条豁免' })
      continue
    }
    if (value.statements >= HOLE_FLOOR) {
      violations.push({ kind: 'stale-exemption', path: exemption.path, detail: `已到 ${value.statements}%（≥${HOLE_FLOOR}%）——删掉这条豁免` })
    }
    if (!exemption.reason || !exemption.removeWhen) {
      violations.push({ kind: 'stale-exemption', path: exemption.path, detail: '豁免缺 reason 或 removeWhen' })
    }
    for (const metaProblem of validateExemptionRecord(exemption.path, exemption, options.today)) {
      violations.push({ kind: 'invalid-exemption-meta', path: exemption.path, detail: metaProblem })
    }
  }

  for (const [path, base] of Object.entries(baseFiles)) {
    const value = current[path]
    if (!value) {
      if (renamedFrom.has(path) || drops.has(path)) continue
      violations.push({
        kind: 'missing-baseline',
        path,
        detail: `基线里的 ${path} 不在本次统计：确认删除请给 --drop ${path}；改名请给 --rename ${path}=<新路径>（地板随键迁移，不许按新文件重新起算）`,
      })
      continue
    }
    if (value.statements > base.statements || value.branches > base.branches) notes.push(`${path} 变好：${base.statements}/${base.branches} → ${value.statements}/${value.branches}`)
  }
  for (const { from, to } of renames) {
    const base = baseFiles[from]
    const next = current[to]
    if (base && next) notes.push(`基线键 ${from} → ${to}（地板迁移 ${base.statements}/${base.branches}；实测 ${next.statements}/${next.branches}）`)
  }
  for (const path of drops) {
    if (baseFiles[path] && !current[path]) notes.push(`基线键 ${path} 已显式删除（--drop）`)
  }

  return { violations, notes }
}

/** 重写基线：只升不降；保留仍然有效的豁免（调用方保证没有 violations）。 */
export function nextBaseline(
  current: Readonly<Record<string, CoverageMetrics>>,
  baseline: CoverageBaseline = {},
  today = new Date().toISOString().slice(0, 10),
  options: { renames?: readonly CoverageRename[]; drops?: readonly string[] } = {},
): { generatedAt: string; files: Record<string, CoverageMetrics>; exemptions: CoverageExemption[] } {
  const merged: Record<string, CoverageMetrics> = {}
  const renamedTo = new Map((options.renames ?? []).map(({ from, to }) => [to, from]))
  const dropped = new Set(options.drops ?? [])
  const consumedBase = new Set<string>()
  for (const [path, value] of Object.entries(current)) {
    const from = renamedTo.get(path)
    if (from !== undefined) consumedBase.add(from)
    const previous = baseline.files?.[from ?? path]
    merged[path] = {
      statements: Math.max(previous?.statements ?? 0, value.statements),
      branches: Math.max(previous?.branches ?? 0, value.branches),
    }
  }
  // 未消费的基线键保留地板：删除/改名必须先显式 --drop / --rename，否则下一次仍是红，
  // 不许靠一次 --update 把旧地板静默抹掉（BUG-203）。
  for (const [path, value] of Object.entries(baseline.files ?? {})) {
    if (current[path] || consumedBase.has(path) || dropped.has(path)) continue
    merged[path] = { statements: value.statements, branches: value.branches }
  }
  const exemptions = (baseline.exemptions ?? []).filter((entry) => {
    const measured = current[entry.path]
    return measured !== undefined && measured.statements < HOLE_FLOOR
  })
  return { generatedAt: today, files: merged, exemptions }
}

/**
 * 零外部依赖从 Vitest 原生 Istanbul `coverage-final.json` 抽取目标文件的未覆盖坐标（`statement` / `branch` / `function`）。
 * 仅处理命中 `targetRelPaths` 的文件，按 `(line, column, kind)` 排序并去重，单文件最多保留 `maxPerFile` 条。
 */
export function extractUncoveredLocations(
  coverageFinal: Record<string, unknown> | null | undefined,
  root: string,
  targetRelPaths: readonly string[],
  { maxPerFile = 12 }: { maxPerFile?: number } = {},
): { byFile: Record<string, { locations: UncoveredLocation[]; omitted: number }> } {
  const byFile: Record<string, { locations: UncoveredLocation[]; omitted: number }> = {}
  if (!coverageFinal || typeof coverageFinal !== 'object' || !Array.isArray(targetRelPaths) || targetRelPaths.length === 0) {
    return { byFile }
  }
  const normRoot = root.replace(/\\/g, '/').replace(/\/+$/, '')
  const rootPrefix = `${normRoot}/`
  const targets = new Set(targetRelPaths.map(p => String(p).replace(/\\/g, '/')))
  const cap = Number.isInteger(maxPerFile) && maxPerFile > 0 ? maxPerFile : 12

  const pushLoc = (
    seen: Set<string>,
    list: UncoveredLocation[],
    rel: string,
    start: RawLocPos | undefined,
    kind: UncoveredLocation['kind'],
  ): void => {
    const line = start?.line
    if (typeof line !== 'number' || !Number.isInteger(line) || line <= 0) return
    const column = typeof start?.column === 'number' && Number.isInteger(start.column) && start.column >= 0 ? start.column : 0
    const dedupKey = `${String(line)}:${String(column)}:${kind}`
    if (seen.has(dedupKey)) return
    seen.add(dedupKey)
    list.push({ path: rel, line, column, kind })
  }

  for (const [rawKey, rawEntry] of Object.entries(coverageFinal)) {
    if (!rawEntry || typeof rawEntry !== 'object') continue
    const entry = rawEntry as RawFinalEntry
    const normKey = rawKey.replace(/\\/g, '/')
    const rel = normKey.startsWith(rootPrefix) ? normKey.slice(rootPrefix.length) : normKey
    if (!targets.has(rel)) continue

    const seen = new Set<string>()
    const list: UncoveredLocation[] = []
    for (const [id, hits] of Object.entries(entry.s ?? {})) {
      if (hits === 0) pushLoc(seen, list, rel, entry.statementMap?.[id]?.start, 'statement')
    }
    for (const [id, branchHits] of Object.entries(entry.b ?? {})) {
      if (!Array.isArray(branchHits)) continue
      const meta = entry.branchMap?.[id]
      branchHits.forEach((hits, index) => {
        if (hits === 0) pushLoc(seen, list, rel, meta?.locations?.[index]?.start ?? meta?.loc?.start, 'branch')
      })
    }
    for (const [id, hits] of Object.entries(entry.f ?? {})) {
      if (hits === 0) pushLoc(seen, list, rel, entry.fnMap?.[id]?.decl?.start ?? entry.fnMap?.[id]?.loc?.start, 'function')
    }

    list.sort((a, b) => a.line - b.line || a.column - b.column || a.kind.localeCompare(b.kind))
    const locations = list.slice(0, cap)
    byFile[rel] = { locations, omitted: Math.max(0, list.length - locations.length) }
  }

  return { byFile }
}
