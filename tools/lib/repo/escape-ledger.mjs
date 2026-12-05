// 纯逻辑：基于 `_backlog/_archive/fixed_bugs/`、活跃 `_backlog/bugs/` 与周期 commit 分母计算合并后逃逸率、
// 13 失败类归因、14 天高频跨波次复发热点链（>=3 张卡/模块或主题，目标=0）与源码/测试类型逃逸存量快照。
// 只读、零子进程、零网络；commit 计数由 CLI 注入，核心计算 100% keyless 可测。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter } from '../core/repo-markdown.mjs'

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

function compileWordBoundary(keyword) {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i')
}

const FAILURE_CLASS_RULES = [
  { id: 13, keywords: ['prd-gate', 'req-check', 'delivery-check', 'req check', 'delivery check', 'authorship', 'ghostwrite', 'verifier', 'delegation', 'team-seat', 'behavior-eval', 'minefield'] },
  { id: 9, keywords: ['panel', 'hovercard', 'modal', 'css', 'overflow', 'focus', 'dag', 'hq', 'tab', 'aria', 'viewport', 'scroll', 'tooltip', 'cultivation-board', 'locale', 'composer', 'rightbar', 'float', 'badge', 'ui', 'client'] },
  { id: 6, keywords: ['session-diagnose', 'session-store', 'zstd', 'persistence', 'load-records', 'rollover', 'ledger', 'presented', 'pnpm-v11', 'store-dir'] },
  { id: 4, keywords: ['signoff-tool', 'request_signoff', 'tool-diet', 'schema', 'workspace-doors', 'question-stop'] },
  { id: 5, keywords: ['system-prompt', 'replay', 'handbook', 'blocked-text', 'command-scope', 'english', 'locale-in-prompt'] },
  { id: 8, keywords: ['subagent', 'prepush', 'pre-push', 'process', 'concurrent', 'timeout', 'sandbox', 'ci'] },
  { id: 2, keywords: ['lease', 'heartbeat', 'dispose', 'hmr', 'inject', 'registry', 'interval', 'lifecycle', 'instance-guard'] },
  { id: 10, keywords: ['preset', 'overlay', 'cordis', 'profile', 'bootstrap', 'cold-boot'] },
  { id: 3, keywords: ['pack-exports', 'pack-shape', 'shipped-shape', 'dist-freshness', 'tarball', 'export-dist'] },
  { id: 12, keywords: ['md-links', 'doc-budget', 'readme', 'backlog', 'audit-scripts', 'retired-word', 'nav'] },
  { id: 7, keywords: ['provider', 'adapter'] },
  { id: 11, keywords: ['benchmark', 'perf', 'latency', 'oom'] },
  { id: 1, keywords: ['parse', 'scalar', 'yaml', 'slug', 'format', 'meta-shape', 'markdown', 'deliverables-catalog', 'sort', 'truncate', 'trim'] },
].map(rule => ({
  id: rule.id,
  label: CLASS_LABEL_BY_ID.get(rule.id),
  matchers: rule.keywords.map(compileWordBoundary),
}))

/** Extract touched repo module paths (`packages/company-pack/src/...`, `checks/...`, `probes/...`, `tools/...`) from a bug card. */
export function extractBugModules(filename, text) {
  const found = new Set()
  const pathRe = /\b((?:packages\/company-pack\/src|checks|probes|tools)\/[A-Za-z0-9_./-]+\.(?:tsx?|mjs|cjs|js))\b/g
  let m
  while ((m = pathRe.exec(text)) !== null) {
    found.add(m[1])
  }
  if (found.size === 0) {
    // Fallback to slug theme prefix when card omits explicit file paths
    const slug = filename.replace(/^BUG-\d+-/i, '').replace(/\.md$/i, '')
    const parts = slug.split('-').filter(Boolean)
    if (parts.length >= 2) found.add(`theme:${parts.slice(0, 2).join('-')}`)
    else if (parts.length === 1) found.add(`theme:${parts[0]}`)
  }
  return [...found].sort()
}

function parseFrontmatterDate(text, filename) {
  const { data } = parseFrontmatter(text)
  if (data && typeof data === 'object') {
    for (const key of ['opened', 'found', 'date', 'fixed', 'closed']) {
      const raw = data[key]
      const match = typeof raw === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim()) : null
      if (match) return match[1]
    }
  }
  return /(\d{4}-\d{2}-\d{2})/.exec(text)?.[1]
    ?? /(\d{4}-\d{2}-\d{2})/.exec(filename)?.[1]
    ?? null
}

/**
 * Attribute a BUG record to one of the canonical failure classes from `tests/failure-classes.md`.
 * @param {string} filename - Bug markdown basename.
 * @param {string} text - Bug markdown contents.
 * @returns {{ classId: number, label: string }} Classified failure class id and label.
 */
export function classifyBugFailureClass(filename, text) {
  const titleLine = /^#\s+.*$/m.exec(text)?.[0] ?? ''
  const summaryLine = /^>\s+.*$/m.exec(text)?.[0] ?? ''
  const headerHaystack = `${filename}\n${titleLine}\n${summaryLine}`
  for (const rule of FAILURE_CLASS_RULES) {
    if (rule.matchers.some(re => re.test(headerHaystack))) {
      return { classId: rule.id, label: rule.label }
    }
  }
  const bodyHaystack = text.slice(0, 1200)
  for (const rule of FAILURE_CLASS_RULES) {
    if (rule.matchers.some(re => re.test(bodyHaystack))) {
      return { classId: rule.id, label: rule.label }
    }
  }
  return { classId: 1, label: '纯逻辑 / 数据变换' }
}

/**
 * Load structured BUG records from fixed and active backlog directories.
 * @param {{ fixedDir?: string, openDir?: string }} [dirs] - Backlog bug directory paths.
 * @returns {Array<{
 *   bugId: string,
 *   file: string,
 *   pool: 'fixed' | 'open',
 *   date: string | null,
 *   classId: number,
 *   classLabel: string,
 *   modules: string[],
 * }>} Parsed bug records sorted by bugId descending.
 */
export function loadBugRecords({ fixedDir, openDir } = {}) {
  const records = []
  const scan = (dir, pool) => {
    if (!dir || !existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isFile() || !/^BUG-\d+.*\.md$/.test(entry.name)) continue
      const bugId = /^(BUG-\d+)/.exec(entry.name)?.[1] ?? entry.name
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
      })
    }
  }
  scan(fixedDir, 'fixed')
  scan(openDir, 'open')
  return records.sort((a, b) => b.bugId.localeCompare(a.bugId))
}

function sumValues(mapObj) {
  if (!mapObj || typeof mapObj !== 'object') return 0
  let total = 0
  for (const val of Object.values(mapObj)) {
    if (typeof val === 'number' && Number.isFinite(val)) total += val
  }
  return total
}

/**
 * Load current `src/` and `tests/` type-escape inventory snapshot from `checks/lib/static-audit-baselines.json`.
 * Tracks non-increasing debt across `as unknown as`, `as never`, `Record<string, unknown>`, and R5 allowlists.
 * @param {string} baselinesPath - Absolute path to `static-audit-baselines.json`.
 * @returns {{
 *   srcAsUnknownAs: number,
 *   srcRecordUnknown: number,
 *   testAsNever: number,
 *   testAsUnknownAs: number,
 *   totalTestEscapes: number,
 *   hostDirectFsFiles: number,
 *   frozenHeaderReadFiles: number,
 *   source: string,
 * } | null} Snapshot summary, or null when file is absent.
 */
export function loadTypeEscapeInventory(baselinesPath) {
  if (!baselinesPath || !existsSync(baselinesPath)) return null
  const raw = JSON.parse(readFileSync(baselinesPath, 'utf8'))
  const testAsNever = sumValues(raw.testAsNever)
  const testAsUnknownAs = sumValues(raw.testAsUnknownAs)
  return {
    srcAsUnknownAs: sumValues(raw.srcAsUnknownAs),
    srcRecordUnknown: sumValues(raw.srcRecordUnknown),
    testAsNever,
    testAsUnknownAs,
    totalTestEscapes: testAsNever + testAsUnknownAs,
    hostDirectFsFiles: Array.isArray(raw.hostDirectFsAllowlist) ? raw.hostDirectFsAllowlist.length : 0,
    frozenHeaderReadFiles: raw.frozenHeaderReadAllowlist && typeof raw.frozenHeaderReadAllowlist === 'object'
      ? Object.keys(raw.frozenHeaderReadAllowlist).length
      : 0,
    source: 'checks/lib/static-audit-baselines.json',
  }
}

/**
 * Compute post-merge escape-rate metrics, per-failure-class attribution, multi-wave recurrence
 * hotspot chains (`>= recurrenceThreshold` bugs hitting the same module/theme in window; target = 0),
 * and optional `src/`/`tests/` type-escape inventory snapshot.
 * Throws if `totalCommits` denominator is missing or non-positive so escape rates never fake 0/0.
 * @param {{
 *   bugs: ReadonlyArray<{ bugId: string, pool: 'fixed' | 'open', date: string | null, classId: number, classLabel: string, modules?: readonly string[] }>,
 *   totalCommits: number,
 *   windowDays?: number,
 *   sinceDate?: string | null,
 *   recurrenceThreshold?: number,
 *   typeEscapeInventory?: ReturnType<typeof loadTypeEscapeInventory>,
 * }} input - Bug pool, commit denominator, and optional type-escape inventory.
 */
export function computeEscapeRateLedger({
  bugs,
  totalCommits,
  windowDays = 30,
  sinceDate = null,
  recurrenceThreshold = 3,
  typeEscapeInventory = null,
}) {
  if (typeof totalCommits !== 'number' || !Number.isInteger(totalCommits) || totalCommits <= 0) {
    throw new RangeError(`totalCommits denominator must be a positive integer, got ${String(totalCommits)}`)
  }
  let inWindowBugs = 0
  let fixedInWindow = 0
  let openInWindow = 0
  let undatedBugs = 0
  const byClass = new Map()
  const byModule = new Map()

  for (const bug of bugs) {
    if (bug.date === null) undatedBugs += 1
    const inWindow = sinceDate === null || bug.date === null || bug.date >= sinceDate
    if (!inWindow) continue
    inWindowBugs += 1
    if (bug.pool === 'fixed') fixedInWindow += 1
    else openInWindow += 1
    const prev = byClass.get(bug.classId) ?? { classId: bug.classId, label: bug.classLabel, count: 0 }
    prev.count += 1
    byClass.set(bug.classId, prev)

    if (Array.isArray(bug.modules)) {
      const seenForBug = new Set()
      for (const mod of bug.modules) {
        if (typeof mod !== 'string' || mod === '' || seenForBug.has(mod)) continue
        seenForBug.add(mod)
        const list = byModule.get(mod) ?? []
        list.push(bug.bugId)
        byModule.set(mod, list)
      }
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
    .map(([key, ids]) => {
      const uniqueIds = [...new Set(ids)].sort((a, b) => a.localeCompare(b))
      return { key, count: uniqueIds.length, bugIds: uniqueIds }
    })
    .filter(row => row.count >= recurrenceThreshold)
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))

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
    recurrenceThreshold,
    recurrenceHotspots,
    typeEscapeInventory,
  }
}

/**
 * Format escape-rate ledger with explicit numerator / denominator, failure-class attribution,
 * multi-wave recurrence hotspots, and `src/`/`tests/` type-escape inventory snapshot.
 * @param {ReturnType<typeof computeEscapeRateLedger>} ledger - Computed escape ledger.
 * @returns {string} Readable report string.
 */
export function formatEscapeRateLedger(ledger) {
  const lines = [
    `escape-rate: window=${String(ledger.windowDays)}d since=${ledger.sinceDate ?? 'all'} numerator=${String(ledger.inWindowBugs)} (fixed=${String(ledger.fixedInWindow)}, open=${String(ledger.openInWindow)}) denominator=${String(ledger.totalCommits)} commits => ${ledger.escapeRatePer100Commits.toFixed(2)} bugs/100 commits (totalPool=${String(ledger.totalPoolBugs)})`,
    '| Class # | Failure Class | Bugs | Share |',
    '|---:|---|---:|---:|',
  ]
  for (const row of ledger.byFailureClass) {
    lines.push(`| ${String(row.classId)} | ${row.label} | ${String(row.count)} | ${row.sharePct.toFixed(1)}% |`)
  }
  lines.push('')
  const hotspots = ledger.recurrenceHotspots ?? []
  const threshold = ledger.recurrenceThreshold ?? 3
  lines.push(`recurrence-hotspots (>=${String(threshold)} bugs/module in ${String(ledger.windowDays)}d; target=0): ${String(hotspots.length)}`)
  if (hotspots.length > 0) {
    lines.push('| Module / Theme | Bugs | Cards |')
    lines.push('|---|---:|---|')
    for (const h of hotspots.slice(0, 15)) {
      lines.push(`| ${h.key} | ${String(h.count)} | ${h.bugIds.join(', ')} |`)
    }
  }
  if (ledger.typeEscapeInventory) {
    const inv = ledger.typeEscapeInventory
    lines.push('')
    lines.push(
      `type-escape-inventory (non-increasing ratchet; ${inv.source}): `
      + `src.asUnknownAs=${String(inv.srcAsUnknownAs)} src.recordUnknown=${String(inv.srcRecordUnknown)} `
      + `tests.asNever=${String(inv.testAsNever)} tests.asUnknownAs=${String(inv.testAsUnknownAs)} `
      + `(tests.total=${String(inv.totalTestEscapes)}) hostDirectFsFiles=${String(inv.hostDirectFsFiles)} frozenHeaderReadFiles=${String(inv.frozenHeaderReadFiles)}`,
    )
  }
  return `${lines.join('\n')}\n`
}
