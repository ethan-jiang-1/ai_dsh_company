#!/usr/bin/env node
// 状态：常驻
// 只读统计合并后逃逸率、13 失败类漏放归因、窗口高频跨波次复发热点链（>=3 张卡/模块，目标=0）与
// `src/`/`tests/` 类型逃逸存量快照（分子 = 周期 `_backlog/_archive/fixed_bugs/` + `_backlog/bugs/`；
// 分母 = `git log` 同周期 commit 数，绝不无分母裸报个数）；keyless、只读。
// 何时跑：发版前复盘、季度/月度演化治理评审，或核对 `tests/failure-classes.md` 防线投入优先级时。
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  computeEscapeRateLedger,
  formatEscapeRateLedger,
  loadBugRecords,
  loadTypeEscapeInventory,
} from '../../tools/lib/repo/escape-ledger.ts'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log([
    '用法：',
    '  tsx checks/audit/escape-rate-audit.ts [--window-days 30] [--json]',
    '  tsx checks/audit/escape-rate-audit.ts --self-test [--json]',
  ].join('\n'))
  process.exit(0)
}

let windowDays = 30
let jsonFlag = false
let selfTest = false

for (let i = 0; i < args.length; i += 1) {
  const token = args[i]
  if (token === '--json') { jsonFlag = true; continue }
  if (token === '--self-test') { selfTest = true; continue }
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
    ],
    totalCommits: 50,
    windowDays: 14,
    sinceDate: '2026-11-20',
    recurrenceThreshold: 3,
    typeEscapeInventory: inventory,
  })
  const formatted = formatEscapeRateLedger(synthetic)
  const ok = synthetic.escapeRatePer100Commits === 6
    && synthetic.byFailureClass.length === 2
    && synthetic.recurrenceHotspots.length === 1
    && synthetic.recurrenceHotspots[0]?.count === 3
    && inventory !== null
    && formatted.includes('recurrence-hotspots')
    && formatted.includes('type-escape-inventory')
  if (!ok) {
    console.error('escape-rate-audit --self-test FAIL')
    process.exit(1)
  }
  console.log(jsonFlag
    ? JSON.stringify({ ok: true, selfTest: true, synthetic }, null, 2)
    : 'escape-rate-audit --self-test PASS (rate=6.00/100 commits, classes=2, hotspots=1, '
      + `tests.total=${String(inventory.totalTestEscapes)})`)
  process.exit(0)
}

const sinceDate = new Date(Date.now() - windowDays * 86_400_000).toISOString().slice(0, 10)
const commitLines = execFileSync(
  'git',
  ['log', `--since=${sinceDate}T00:00:00Z`, '--oneline'],
  { cwd: ROOT, encoding: 'utf8' },
).trim().split('\n').filter(Boolean)

const totalCommits = commitLines.length
const bugs = loadBugRecords({
  fixedDir: join(ROOT, '_backlog', '_archive', 'fixed_bugs'),
  openDir: join(ROOT, '_backlog', 'bugs'),
})
const typeEscapeInventory = loadTypeEscapeInventory(baselinesPath)

const ledger = computeEscapeRateLedger({
  bugs,
  totalCommits,
  windowDays,
  sinceDate,
  typeEscapeInventory,
})

if (jsonFlag) console.log(JSON.stringify(ledger, null, 2))
else process.stdout.write(formatEscapeRateLedger(ledger))
