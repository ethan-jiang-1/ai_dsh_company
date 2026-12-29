#!/usr/bin/env node
// 状态：常驻
// 何时跑：发布前 `pnpm release --verify`、每周 CI（`fresh-clone.yml`）与阶段收口手动 `pnpm coverage:ratchet`；
//   不塞进 `.githooks/pre-push` 热路径（BUG-406：避免每次 push 重复全量 V8 插桩拖垮本机 CPU）。
//   支持 `--maxWorkers <n>`（委托 `tools/lib/core/cpu-budget.ts`：本地上限 clamp(cores/2, 1..4) + 负载反压 + nice 10，
//   也可经 `VITEST_MAX_WORKERS` / `DSH_TEST_WORKERS` 覆盖，或 `DSH_NO_NICE=1` 关优先级让路）。
//   2026-12-24（BUG-1169）：本地 `runtime/cache` 下的 cache-meta / summary 均可被 agent 伪造，任何「复用上次摘要跳过测试」
//   的路径都会让棘轮零测试假绿——已彻底移除复用旁路：每次运行都真实跑全量覆盖率；`--summary` / `--from-existing` 一律拒收（exit 2）。
//
// 为什么：覆盖率此前是「10 个手选模块的百分比阈值 + 手动跑」——低于阈值不挡提交，
// 188 个插桩文件里 3 个 0%、30 个 <80%。本脚本把上限变成**棘轮**：全量覆盖率
// 与 `checks/lib/coverage-baseline.json` 比：只升不降；新文件有下限；已知空洞必须显式声明
// （reason + removeWhen）；豁免一旦过期（文件没了或已到 50%）就红，逼人删掉。
// 改名/删除：`--rename old=new` 把旧地板迁到新键；`--drop old` 显式确认删除。两者都不给而基线键
// 消失 = 红（BUG-203：一次 git mv 不许把 100/100 重置成新文件下限）。
// 判据纯逻辑 = checks/lib/coverage-baseline.ts（有 spec），本文件只做跑/读/写。
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { exitOnHelp, exitOnUnknownFlags } from '../../tools/drivers/cli-args.ts'
import {
  WORKER_CEILINGS,
  formatWorkerBudget,
  lowerProcessPriority,
  resolveWorkerBudgetDetail,
} from '../../tools/lib/core/cpu-budget.ts'
import {
  compareCoverage,
  compareCoverageV2,
  extractUncoveredLocations,
  indexCoverageWithCounts,
  isV2Baseline,
  nextBaseline,
  nextBaselineV2,
  type CoverageBaseline,
  type CoverageRename,
} from '../lib/coverage-baseline.ts'
import { formatSlowestSummary, slowestVitestFiles } from '../lib/flake-report.ts'

type RawSummary = Record<string, {
  statements?: { pct?: number; total?: number; covered?: number }
  branches?: { pct?: number; total?: number; covered?: number }
}>

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const argv = process.argv.slice(2)
exitOnHelp(argv, '用法：tsx checks/audit/coverage-ratchet.ts [--force] [--bootstrap] [--update] '
  + '[--maxWorkers <n>] [--rename old=new] [--drop path]')
exitOnUnknownFlags(argv, {
  label: 'coverage-ratchet',
  booleanFlags: ['--force', '--from-existing', '--bootstrap', '--update'],
  valueFlags: ['--summary', '--maxWorkers', '--rename', '--drop'],
  allowEquals: true,
})
const has = (flag: string): boolean => argv.includes(flag)
const valueOf = (flag: string): string | undefined => {
  const eqPrefix = `${flag}=`
  const eqArg = argv.find(arg => arg.startsWith(eqPrefix))
  if (eqArg !== undefined) return eqArg.slice(eqPrefix.length)
  const index = argv.indexOf(flag)
  return index >= 0 ? argv[index + 1] : undefined
}
/** 可重复旗标（--rename old=new / --drop path，支持空格或 = 写法）；值不允许以 -- 开头（防吞下一个旗标）。 */
const valuesOf = (flag: string): string[] => {
  const eqPrefix = `${flag}=`
  const out: string[] = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? ''
    if (arg.startsWith(eqPrefix)) {
      const value = arg.slice(eqPrefix.length)
      if (value !== '' && !value.startsWith('--')) out.push(value)
      continue
    }
    const next = argv[index + 1]
    if (arg === flag && next !== undefined && !next.startsWith('--')) {
      out.push(next)
      index += 1
    }
  }
  return out
}
const renames: CoverageRename[] = []
for (const spec of valuesOf('--rename')) {
  const eq = spec.indexOf('=')
  if (eq <= 0 || eq === spec.length - 1) {
    console.error(`coverage-ratchet: --rename 要 old=new 形式，收到「${spec}」`)
    process.exit(2)
  }
  renames.push({ from: spec.slice(0, eq), to: spec.slice(eq + 1) })
}
const drops = valuesOf('--drop')

const reportsDir = join(root, 'runtime/cache/coverage-ratchet')
const defaultSummary = join(reportsDir, 'coverage-summary.json')
const baselinePath = join(root, 'checks/lib/coverage-baseline.json')
const baseline: CoverageBaseline = existsSync(baselinePath)
  ? (JSON.parse(readFileSync(baselinePath, 'utf8')) as CoverageBaseline)
  : { files: {}, exemptions: [] }

const summaryPath = defaultSummary

const budget = resolveWorkerBudgetDetail({
  max: WORKER_CEILINGS.vitestSpec,
  explicit: valueOf('--maxWorkers'),
  envVars: ['VITEST_MAX_WORKERS', 'DSH_TEST_WORKERS'],
})
const maxWorkers = budget.workers

// BUG-1170（2026-12-24）：`--bootstrap` 只允许首次建立空基线；已有非空基线时拒绝用它清空 violations 打 PASS。
const existingBaselineKeys = isV2Baseline(baseline)
  ? Object.keys(baseline.domains ?? {}).length + Object.keys(baseline.pinnedFiles ?? {}).length
  : Object.keys(baseline.files ?? {}).length
if (has('--bootstrap') && existingBaselineKeys > 0) {
  console.error(
    `coverage-ratchet: --bootstrap 仅限首次建立空基线；当前 coverage-baseline.json 已有 ${String(existingBaselineKeys)} 项基线，拒绝旁路回退判据`,
  )
  process.exit(1)
}
// BUG-1169（2026-12-24）：拒绝一切「读外部摘要 / 复用旧摘要跳过真实覆盖率运行」的入口（含 --summary= 等号写法）。
const summaryFlagPassed = argv.some(a => a === '--summary' || a.startsWith('--summary='))
if (summaryFlagPassed || argv.includes('--from-existing')) {
  console.error(
    'coverage-ratchet: --summary 与 --from-existing 已停用（本地缓存与外部摘要可伪造，曾致零测试假绿）——请不带这两个 flag 直接运行真实覆盖率',
  )
  process.exit(2)
}

const failureReportDir = join(root, 'runtime/reports/test')
const failureReportPath = join(failureReportDir, 'coverage-ratchet-vitest.json')
rmSync(failureReportPath, { force: true })
const jsonTmpDir = mkdtempSync(join(tmpdir(), 'dsh-coverage-report-'))
const jsonReportPath = join(jsonTmpDir, 'vitest-report.json')
const priority = lowerProcessPriority()
console.log(`coverage-ratchet: 运行全量覆盖率（${formatWorkerBudget(budget, priority)}；VITEST_MAX_WORKERS 覆盖）`)
/**
 * 跑一次全量覆盖率。
 * @param workers - 并发 worker 数。
 * @returns 子进程退出码（0 = 通过）。
 */
const runCoverage = (workers: number): number | null => spawnSync(
  'pnpm',
  [
    '-s', 'exec', 'vitest', 'run',
    `--maxWorkers=${String(workers)}`,
    // 覆盖率 instrumentation 会把重 client/PBT 用例放大数倍；默认 60s 在满载时误杀
    // （2026-12-25 实测 220-trial PBT 233s、bootstrap/world-matrix 60s timeout）。
    // 只在覆盖率档放宽，`pnpm test` 仍守 60s 的快速反馈。
    '--testTimeout=300000',
    '--hookTimeout=300000',
    '--reporter=default',
    '--reporter=json',
    `--outputFile.json=${jsonReportPath}`,
    '--coverage',
    '--coverage.reporter=json-summary',
    '--coverage.reporter=json',
    `--coverage.reportsDirectory=${reportsDir}`,
  ],
  { cwd: root, stdio: 'inherit' },
).status
const status = runCoverage(maxWorkers)
try {
  if (existsSync(jsonReportPath)) {
    try {
      const parsedReport: unknown = JSON.parse(readFileSync(jsonReportPath, 'utf8'))
      const slowestLine = formatSlowestSummary(
        slowestVitestFiles(parsedReport, root, 5),
        'coverage-ratchet: slowest files',
      )
      console.log(slowestLine)
      const stepSummary = process.env.GITHUB_STEP_SUMMARY
      if (stepSummary !== undefined && stepSummary !== '') {
        appendFileSync(stepSummary, `- ${slowestLine}\n`, 'utf8')
      }
      if (status !== 0) {
        mkdirSync(failureReportDir, { recursive: true })
        writeFileSync(failureReportPath, `${JSON.stringify(parsedReport, null, 2)}\n`, 'utf8')
        console.error('coverage-ratchet: failure report saved: runtime/reports/test/coverage-ratchet-vitest.json')
      }
    } catch {
      /* ignore corrupt json report; exit code still driven by status */
    }
  }
} finally {
  rmSync(jsonTmpDir, { recursive: true, force: true })
}
if (status !== 0) {
  console.error('coverage-ratchet: 覆盖率运行本身失败（测试红/构建问题）——先修测试，棘轮不判。')
  process.exit(1)
}

if (!existsSync(summaryPath)) {
  console.error(`coverage-ratchet: 找不到覆盖率摘要 ${summaryPath}——先跑一次带 json-summary 的覆盖率。`)
  process.exit(1)
}

const summary = JSON.parse(readFileSync(summaryPath, 'utf8')) as RawSummary
const { files: current, counts: currentCounts } = indexCoverageWithCounts(summary, root)
const fileCount = Object.keys(current).length
if (fileCount === 0) {
  console.error('coverage-ratchet: 覆盖率摘要索引文件数为 0（空摘要不得假绿）')
  process.exit(1)
}
const bootstrap = has('--bootstrap')
const useV2 = isV2Baseline(baseline)
const { violations, notes } = bootstrap
  ? { violations: [], notes: [] }
  : useV2
    ? compareCoverageV2(current, currentCounts, baseline, { drops })
    : compareCoverage(current, baseline, { renames, drops })

for (const violation of violations) {
  console.log(`coverage-ratchet FAIL [${violation.kind}] ${violation.path} — ${violation.detail}`)
}
if (violations.length > 0) {
  const finalCoveragePath = join(dirname(summaryPath), 'coverage-final.json')
  if (existsSync(finalCoveragePath)) {
    const coverageFinal = JSON.parse(readFileSync(finalCoveragePath, 'utf8')) as Record<string, unknown>
    const { byFile } = extractUncoveredLocations(coverageFinal, root, [...new Set(violations.map(v => v.path))])
    for (const rel of Object.keys(byFile).sort()) {
      const entry = byFile[rel]
      if (entry === undefined) continue
      for (const loc of entry.locations) {
        console.log(`  uncovered ${loc.path}:${String(loc.line)}:${String(loc.column)} (${loc.kind})`)
      }
      if (entry.omitted > 0) console.log(`  ... +${String(entry.omitted)} more in ${rel}`)
    }
  }
}
for (const note of notes.slice(0, 5)) console.log(`coverage-ratchet note ${note}`)

if (bootstrap) console.log('coverage-ratchet: --bootstrap（首轮建基线；新文件下限从下一次起生效）')
if (violations.length === 0) {
  console.log(
    `coverage-ratchet: PASS（${String(fileCount)} 文件；基线 ${baseline.generatedAt ?? '未生成'}；`
    + `豁免 ${String((baseline.exemptions ?? []).length)} 条）`,
  )
} else {
  console.error(
    `coverage-ratchet: ${String(violations.length)} FAILURE(S)`
    + '（基线与判据 = checks/lib/coverage-baseline.ts；修好或显式豁免后才许 --update；'
    + '改名给 --rename old=new，确认删除给 --drop path）',
  )
  process.exitCode = 1
}

if (has('--update')) {
  if (violations.length > 0) {
    console.error('coverage-ratchet: 有红项时拒绝重写基线（棘轮只升不降）。')
    process.exit(1)
  }
  if (useV2) {
    const next = nextBaselineV2(current, currentCounts, baseline, undefined, { drops })
    writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`)
    console.log(
      `coverage-ratchet: v2 baseline 已更新（${String(Object.keys(next.domains).length)} 域 + `
      + `${String(Object.keys(next.pinnedFiles).length)} 安全单钉；豁免 ${String(next.exemptions.length)} 条）→ checks/lib/coverage-baseline.json`,
    )
  } else {
    const next = nextBaseline(current, baseline, undefined, { renames, drops })
    writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`)
    console.log(
      `coverage-ratchet: baseline 已更新（${String(Object.keys(next.files).length)} 文件；`
      + `豁免 ${String(next.exemptions.length)} 条）→ checks/lib/coverage-baseline.json`,
    )
  }
}
