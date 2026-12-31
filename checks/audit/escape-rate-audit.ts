#!/usr/bin/env node
// 状态：常驻
// 只读统计合并后逃逸率、13 失败类漏放归因、窗口高频跨波次复发热点链（>=3 张卡/模块，目标=0）与
// `src/`/`tests/` 类型逃逸存量快照（分子 = 周期 `_backlog/_archive/fixed_bugs/` + `_backlog/bugs/`；
// 分母 = `git log` 同周期 commit 数，绝不无分母裸报个数）；keyless、只读。
// 何时跑：发版前复盘、季度/月度演化治理评审，或核对 `tests/failure-classes.md` 防线投入优先级时。
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  computeEscapeRateLedger,
  computeInclusiveSinceDate,
  formatEscapeRateLedger,
  loadBugRecords,
  loadTypeEscapeInventory,
  recurrenceBaselineProblems,
  validateRecurrenceBaseline,
  type RecurrenceBaseline,
} from '../../tools/lib/repo/escape-ledger.ts'
import { bugGuards, validateGraduation } from '../../tools/lib/repo/bug-coverage.ts'
import { parseFrontmatter } from '../../tools/lib/core/repo-markdown.ts'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log([
    '用法：',
    '  tsx checks/audit/escape-rate-audit.ts [--window-days 30] [--as-of YYYY-MM-DD] [--max-circuit-breakers <N>（默认 226，只降不升）] [--recurrence-baseline <path>] [--json]',
    '  tsx checks/audit/escape-rate-audit.ts --self-test [--json]',
  ].join('\n'))
  process.exit(0)
}

let windowDays = 30
// BUG-1176（2026-12-24）：默认熔断阈值取 30d 未截断实测基线；2026-12-27 S3 收紧到 216，2026-12-28 收紧到 213；
// 2026-12-29 R4-W1：回填 574 张冷卡 priorBugRefsByBug 并修复 Class 12 误劫持与 .mjs→.ts 归一后，诚实基线显性为 234。
// 2026-12-30：冷卡 stats 的旧 .mjs moduleCounts 也在加载时归一；随后把失活的旧路径按唯一 basename 收敛到现值，234→232→227。
// 2026-12-31：30 天实测 226，收紧到 226；同时加 per-module baseline（唯一模块数 cap 只能拦新模块，拦不住已有热点增长）。
const DEFAULT_MAX_CIRCUIT_BREAKERS = 226
let maxCircuitBreakers: number = DEFAULT_MAX_CIRCUIT_BREAKERS
let jsonFlag = false
let selfTest = false
let asOfMs: number | undefined
let recurrenceBaselinePath = join(ROOT, 'checks', 'lib', 'escape-recurrence-baselines.json')

function parseAsOf(value: string | undefined): number {
  if (value === undefined || value.trim() === '') {
    console.error('escape-rate-audit: --as-of requires YYYY-MM-DD or an ISO timestamp')
    process.exit(2)
  }
  const parsed = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value)
  if (!Number.isFinite(parsed)) {
    console.error(`escape-rate-audit: invalid --as-of value ${JSON.stringify(value)}`)
    process.exit(2)
  }
  return parsed
}

for (let i = 0; i < args.length; i += 1) {
  const token = args[i]
  if (token === '--json') { jsonFlag = true; continue }
  if (token === '--self-test') { selfTest = true; continue }
  if (token === '--as-of') {
    asOfMs = parseAsOf(args[i + 1])
    i += 1
    continue
  }
  if (token === '--recurrence-baseline') {
    const value = args[i + 1]
    if (value === undefined || value.trim() === '') {
      console.error('escape-rate-audit: --recurrence-baseline requires a path')
      process.exit(2)
    }
    recurrenceBaselinePath = resolve(value)
    i += 1
    continue
  }
  if (token === '--window-days') {
    const val = Number(args[i + 1])
    if (!Number.isInteger(val) || val <= 0) {
      console.error('escape-rate-audit: --window-days requires a positive integer')
      process.exit(2)
    }
    windowDays = val
    i += 1
    continue
  }
  if (token === '--max-circuit-breakers') {
    const val = Number(args[i + 1])
    if (!Number.isInteger(val) || val < 0) {
      console.error('escape-rate-audit: --max-circuit-breakers requires a non-negative integer')
      process.exit(2)
    }
    maxCircuitBreakers = val
    i += 1
    continue
  }
  console.error(`escape-rate-audit: unknown flag ${token}`)
  process.exit(2)
}

const baselinesPath = join(ROOT, 'checks', 'lib', 'static-audit-baselines.json')

if (selfTest) {
  const inventory = loadTypeEscapeInventory(baselinesPath)
  const synthetic = computeEscapeRateLedger({
    bugs: [
      {
        bugId: 'BUG-901', pool: 'fixed', date: '2026-11-28',
        classId: 9, classLabel: 'Client UI / 浏览器 / 布局',
        modules: ['packages/company-pack/src/client/ux/company-hq.tsx'],
      },
      {
        bugId: 'BUG-902', pool: 'open', date: '2026-11-29',
        classId: 13, classLabel: 'Agent 行为决策与 Judge 校准',
        modules: ['packages/company-pack/src/client/ux/company-hq.tsx'],
      },
      {
        bugId: 'BUG-903', pool: 'fixed', date: '2026-11-30',
        classId: 9, classLabel: 'Client UI / 浏览器 / 布局',
        modules: ['packages/company-pack/src/client/ux/company-hq.tsx'],
      },
      // Same-day batch (3 bugs on 1 day): raw hotspot, must NOT enter multi-wave structuralDebtTop.
      {
        bugId: 'BUG-904', pool: 'fixed', date: '2026-11-30',
        classId: 9, classLabel: 'Client UI / 浏览器 / 布局',
        modules: ['packages/company-pack/src/client/ui/styles.ts'],
      },
      {
        bugId: 'BUG-905', pool: 'fixed', date: '2026-11-30',
        classId: 9, classLabel: 'Client UI / 浏览器 / 布局',
        modules: ['packages/company-pack/src/client/ui/styles.ts'],
      },
      {
        bugId: 'BUG-906', pool: 'fixed', date: '2026-11-30',
        classId: 9, classLabel: 'Client UI / 浏览器 / 布局',
        modules: ['packages/company-pack/src/client/ui/styles.ts'],
      },
    ],
    totalCommits: 50,
    windowDays: 14,
    sinceDate: '2026-11-20',
    recurrenceThreshold: 3,
    typeEscapeInventory: inventory,
  })
  const formatted = formatEscapeRateLedger(synthetic)
  const firstDebt = synthetic.structuralDebtTop[0]
  const ok = synthetic.escapeRatePer100Commits === 12
    && synthetic.byFailureClass.length === 2
    && synthetic.trackBreakdown.deterministic === 5
    && synthetic.trackBreakdown.probabilistic === 1
    && synthetic.circuitBreakers.length === 1
    && synthetic.recurrenceHotspots.length === 2
    && synthetic.recurrenceHotspots[0]?.count === 3
    && synthetic.multiWaveHotspotCount === 1
    && synthetic.structuralDebtTop.length === 1
    && firstDebt !== undefined
    && firstDebt.key === 'packages/company-pack/src/client/ux/company-hq.tsx'
    && firstDebt.distinctDates === 3
    && inventory !== null
    && formatted.includes('track-split:')
    && formatted.includes('CIRCUIT_BREAKER')
    && formatted.includes('recurrence-hotspots')
    && formatted.includes('structural-debt-top')
    && formatted.includes('type-escape-inventory')
  if (!ok) {
    console.error('escape-rate-audit --self-test FAIL')
    process.exit(1)
  }
  console.log(jsonFlag
    ? JSON.stringify({ ok: true, selfTest: true, synthetic }, null, 2)
    : 'escape-rate-audit --self-test PASS (rate=12.00/100 commits, classes=2, hotspots=2, multiWave=1, '
      + `tests.total=${String(inventory.totalTestEscapes)})`)
  process.exit(0)
}

const sinceDate = computeInclusiveSinceDate(asOfMs ?? Date.now(), windowDays)
const asOfDate = asOfMs === undefined ? null : new Date(asOfMs).toISOString().slice(0, 10)
const commitLines = execFileSync(
  'git',
  [
    'log', '--no-merges', `--since=${sinceDate}T00:00:00Z`,
    ...(asOfDate === null ? [] : [`--until=${asOfDate}T23:59:59Z`]),
    '--format=%h %s',
  ],
  { cwd: ROOT, encoding: 'utf8' },
).trim().split('\n').filter(Boolean)

const totalCommits = commitLines.length
const uncardedFixCommits = commitLines.filter(line => /^[0-9a-f]+\s+fix(?:\([^)]*\))?:/i.test(line) && !/\bBUG-\d+\b/i.test(line)).length
const fixedDir = join(ROOT, '_backlog', '_archive', 'fixed_bugs')
const bugs = loadBugRecords({
  fixedDir,
  openDir: join(ROOT, '_backlog', 'bugs'),
}).filter((bug) => {
  // `fixed_bugs/` 也住「撤回/非缺陷」的 `status: 已结` 卡；它们不是已修，分母与"已修"标签都不能含它们。
  if (bug.pool !== 'fixed') return true
  if (bug.fromLedger === true) return true
  const fm = parseFrontmatter(readFileSync(join(fixedDir, bug.file), 'utf8'))
  return fm.data?.status === '已修'
})
const typeEscapeInventory = loadTypeEscapeInventory(baselinesPath)

const ledger = computeEscapeRateLedger({
  bugs,
  totalCommits,
  windowDays,
  sinceDate,
  untilDate: asOfDate,
  typeEscapeInventory,
})

// 具名守卫率（2026-12-09 A4，FAQ 32 借鉴）：窗口内新修的缺陷里，有多少张有可机械解析的具名守卫。
// 口径 = `it/test/describe` 标题里的 `BUG-nnn` 或通过 validateGraduation 的 graduation 记录（保守下界；无具名守卫是候选缺口，不等于零测试）。
// 这一行只做账、不判红：它给「防线投入是否跟上事故」一个带分母的读数，替代"零拦截资产"这种
// 无法归因的指标（资产—事故不是一一对应，强算会造出假结论）。
const guards = bugGuards(ROOT)
const graduationByBug = new Map<string, string[]>()
for (const entry of validateGraduation(ROOT).valid) {
  const id = String(Number(entry.bug.replace(/^BUG-/, ''))).padStart(3, '0')
  const list = graduationByBug.get(id) ?? []
  list.push(entry.test)
  graduationByBug.set(id, list)
}
const guardSites = (bugId: string): string[] => {
  const id = bugId.replace(/^BUG-/, '')
  return [...(guards.get(id) ?? []), ...(graduationByBug.get(id) ?? [])]
}
// 只算真已修卡（上面的 filter 已排除撤回卡）；窗口口径 = 开卡日期（`opened`）。
const windowFixed = bugs.filter(bug => bug.pool === 'fixed' && typeof bug.date === 'string' && bug.date >= sinceDate
  && (asOfDate === null || bug.date <= asOfDate))
const windowGuarded = windowFixed.filter(bug => guardSites(bug.bugId).length > 0)
const guardAssets = new Set(windowFixed.flatMap(bug => guardSites(bug.bugId).map(site => site.replace(/:\d+$/, ''))))
const guardCoverage = {
  windowFixed: windowFixed.length,
  windowGuarded: windowGuarded.length,
  rate: windowFixed.length === 0 ? null : Number((windowGuarded.length / windowFixed.length).toFixed(4)),
  guardAssets: guardAssets.size,
}
if (jsonFlag) console.log(JSON.stringify({ ...ledger, guardCoverage, uncardedFixCommits }, null, 2))
else {
  process.stdout.write(formatEscapeRateLedger(ledger))
  console.log(
    `uncarded-fix-commits: 窗口 ${String(windowDays)} 天内非 merge fix(...) 提交中未引用 BUG-nnn 的共 ${String(uncardedFixCommits)}/${String(totalCommits)} 次`,
  )
  console.log(
    `guard-coverage: 窗口 ${String(windowDays)} 天内按开卡日期计的真已修 ${String(windowFixed.length)} 张，具名守卫 ${String(windowGuarded.length)} 张`
    + `（${windowFixed.length === 0 ? '—' : (guardCoverage.rate ?? 0).toFixed(2)}）；承接窗口事故的守卫资产 ${String(guardAssets.size)} 个`
    + '——口径 = it/test/describe 标题里的 BUG-nnn 或 graduation 记录（保守下界）',
  )
  console.log(
    'audit-semantics: numerator counts cards by opened date (discovery rate, mixing newly introduced defects and hunted latent backlog); '
    + `denominator excludes merges (--no-merges) over inclusive window [${sinceDate}..${asOfDate ?? 'today'}]; `
    + 'use structural-debt-top (multi-wave distinct dates) to prioritize architectural deepening',
  )
}
const breakerTotal = ledger.circuitBreakerCount ?? ledger.circuitBreakers.length
if (breakerTotal > maxCircuitBreakers) {
  const top = ledger.circuitBreakers.slice(0, 5).map(row => `${row.key}(waves=${String(row.distinctDates)},bugs=${String(row.count)})`).join(', ')
  console.error(
    `escape-rate-audit: CIRCUIT_BREAKER count ${String(breakerTotal)} exceeds --max-circuit-breakers ${String(maxCircuitBreakers)}`
    + ` — stop adding local patches and land an L1 premise-attack refactor Note for: ${top}`,
  )
  process.exit(1)
}

if (windowDays === 30) {
  let rawBaseline: unknown
  try {
    rawBaseline = JSON.parse(readFileSync(recurrenceBaselinePath, 'utf8'))
  } catch (error: unknown) {
    console.error(`escape-rate-audit: cannot read recurrence baseline ${recurrenceBaselinePath}: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
  const problems = validateRecurrenceBaseline(rawBaseline)
  if (problems.length > 0) {
    console.error(`escape-rate-audit: invalid recurrence baseline ${recurrenceBaselinePath}: ${problems.join('; ')}`)
    process.exit(1)
  }
  const baseline = rawBaseline as RecurrenceBaseline
  if (windowDays !== baseline.windowDays) {
    console.error(`escape-rate-audit: recurrence baseline ${baseline.windowDays}d does not match --window-days ${String(windowDays)}`)
    process.exit(1)
  }
  const ratchet = recurrenceBaselineProblems(ledger.recurrenceHotspots, baseline)
  if (ratchet.length > 0) {
    const shown = ratchet.slice(0, 12).join('; ')
    console.error(
      `escape-rate-audit: per-module recurrence ratchet violated (${String(ratchet.length)} module(s); baseline ${baseline.asOf}): ${shown}`
      + `${ratchet.length > 12 ? `; … +${String(ratchet.length - 12)} more` : ''}`
      + ' — land an L1 premise-attack refactor before adding another bug to an existing hotspot; never raise the baseline.',
    )
    process.exit(1)
  }
}
