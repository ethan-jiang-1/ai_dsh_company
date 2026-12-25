#!/usr/bin/env node
// 状态：常驻
// 何时跑：排查疑似 flake、收敛等待面、或在 CI/棘轮后汇总慢文件与失败 JSON 报告（opt-in 只读诊断，不进 pre-push 热路径）。
// 成本：按 --repeat 与目标范围决定；默认单次仅额外输出 JSON 摘要并清理临时文件。
// 用法：
//   tsx checks/audit/flake-audit.ts --summarize <report.json> [--top N] [--summary-file <path>]
//   tsx checks/audit/flake-audit.ts [--config vitest|checks] [--vitest-config <path>] [--root <dir>]
//       [--repeat N] [--top N] [--json] [--report-dir <dir>] [targets...]
//   tsx checks/audit/flake-audit.ts --lane <name> [--repeat N] [--json]
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { exitOnHelp } from '../../tools/drivers/cli-args.ts'
import { runTsxAsset } from '../../tools/drivers/tsx-runner.ts'
import { assetByName, suffixOf } from '../../tools/lib/core/asset-lanes.ts'
import { lowerProcessPriority } from '../../tools/lib/core/cpu-budget.ts'
import { inlineExemptionValues } from '../../tools/lib/core/inline-exemption-registry.ts'
import {
  evaluateVitestJsonReport,
  formatRepeatSummary,
  formatSlowestSummary,
  slowestVitestFiles,
  summarizeLaneRepeat,
  summarizeRepeatReports,
  type LaneAttemptRecord,
} from '../lib/flake-report.ts'

const here = dirname(fileURLToPath(import.meta.url))
const defaultRoot = resolve(here, '../..')
const defaultVitestBin = join(defaultRoot, 'node_modules/vitest/vitest.mjs')
const ALLOWED_SKIP_FILES = new Set(inlineExemptionValues('flakeAllowedSkipFiles'))

const argv = process.argv.slice(2)
exitOnHelp(
  argv,
  [
    '用法：',
    '  tsx checks/audit/flake-audit.ts --summarize <report.json> [--top N] [--summary-file <path>] [--json]',
    '  tsx checks/audit/flake-audit.ts [--config vitest|checks] [--vitest-config <path>] [--root <dir>]',
    '      [--repeat N] [--top N] [--json] [--report-dir <dir>] [targets...]',
    '  tsx checks/audit/flake-audit.ts --lane <name> [--repeat N] [--json]',
  ].join('\n'),
)

interface ParsedArgs {
  summarizePath?: string
  summaryFile?: string
  configMode: 'vitest' | 'checks'
  vitestConfig?: string
  rootDir: string
  repeat: number
  top: number
  json: boolean
  reportDir?: string
  lane?: string
  targets: string[]
}

function parseCliArgs(args: readonly string[]): ParsedArgs {
  const out: ParsedArgs = {
    configMode: 'vitest',
    rootDir: defaultRoot,
    repeat: 1,
    top: 10,
    json: false,
    targets: [],
  }
  const readVal = (idx: number, flag: string): string => {
    const val = args[idx + 1]
    if (val === undefined || val === '' || val.startsWith('--')) {
      throw new Error(`${flag} 需要参数值`)
    }
    return val
  }
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i] ?? ''
    if (token === '--json') { out.json = true; continue }
    if (token === '--summarize') { out.summarizePath = resolve(readVal(i, token)); i += 1; continue }
    if (token === '--summary-file') { out.summaryFile = resolve(readVal(i, token)); i += 1; continue }
    if (token === '--config') {
      const val = readVal(i, token)
      if (val !== 'vitest' && val !== 'checks') throw new Error(`--config 仅接受 vitest|checks，收到 ${val}`)
      out.configMode = val
      i += 1
      continue
    }
    if (token === '--vitest-config') { out.vitestConfig = resolve(readVal(i, token)); i += 1; continue }
    if (token === '--root') { out.rootDir = resolve(readVal(i, token)); i += 1; continue }
    if (token === '--report-dir') { out.reportDir = resolve(readVal(i, token)); i += 1; continue }
    if (token === '--lane') { out.lane = readVal(i, token); i += 1; continue }
    if (token === '--repeat') {
      const num = Number(readVal(i, token))
      if (!Number.isInteger(num) || num < 1 || num > 20) throw new Error('--repeat 须为 1..20 的整数')
      out.repeat = num
      i += 1
      continue
    }
    if (token === '--top') {
      const num = Number(readVal(i, token))
      if (!Number.isInteger(num) || num < 1 || num > 50) throw new Error('--top 须为 1..50 的整数')
      out.top = num
      i += 1
      continue
    }
    if (token === '--') {
      out.targets.push(...args.slice(i + 1))
      break
    }
    if (token.startsWith('-')) throw new Error(`未知参数：${token}`)
    out.targets.push(token)
  }
  return out
}

function appendStepSummary(targetFile: string | undefined, lines: readonly string[]): void {
  if (targetFile === undefined || targetFile === '') return
  try {
    appendFileSync(targetFile, `${lines.join('\n')}\n`, 'utf8')
  } catch {
    /* summary file is best-effort reporting only */
  }
}

function cleanStaleReports(reportDir: string): void {
  if (!existsSync(reportDir)) return
  try {
    for (const name of readdirSync(reportDir)) {
      if (/^vitest-report-attempt-\d+\.json$/.test(name)) {
        rmSync(join(reportDir, name), { force: true })
      }
    }
  } catch {
    /* ignore race on clean */
  }
}

let parsed: ParsedArgs
try {
  parsed = parseCliArgs(argv)
} catch (error) {
  console.error(`flake-audit: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
}

const reportDir = parsed.reportDir ?? join(parsed.rootDir, 'runtime/reports/test')
const summaryFile = parsed.summaryFile ?? process.env.GITHUB_STEP_SUMMARY

if (parsed.summarizePath !== undefined) {
  if (!existsSync(parsed.summarizePath)) {
    console.error(`flake-audit: 找不到报告 ${parsed.summarizePath}`)
    process.exit(1)
  }
  let report: unknown = null
  try {
    report = JSON.parse(readFileSync(parsed.summarizePath, 'utf8'))
  } catch (error) {
    console.error(`flake-audit: 报告 JSON 解析失败：${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
  const audit = evaluateVitestJsonReport(report, parsed.rootDir, {
    allowedSkipFiles: parsed.rootDir === defaultRoot ? ALLOWED_SKIP_FILES : new Set<string>(),
    slowestLimit: parsed.top,
  })
  if (parsed.json) {
    console.log(JSON.stringify(audit, null, 2))
  } else {
    console.log(formatSlowestSummary(audit.slowest))
    if (!audit.ok) {
      for (const item of audit.failedTests.slice(0, 10)) {
        console.error(`flake-audit: FAIL ${item.file} > ${item.fullName}`)
      }
      for (const problem of audit.problems) console.error(`flake-audit: ${problem}`)
    }
    appendStepSummary(summaryFile, [
      `### Flake / Slowest Summary (${relative(parsed.rootDir, parsed.summarizePath).split(sep).join('/') || parsed.summarizePath})`,
      '',
      `- executed: ${String(audit.executed)} (${String(audit.passed)} passed, ${String(audit.failed)} failed, ${String(audit.skipped)} skipped)`,
      `- ${formatSlowestSummary(audit.slowest, 'slowest')}`,
      '',
    ])
  }
  if (!audit.ok) process.exit(1)
  process.exit(0)
}

lowerProcessPriority()

if (parsed.lane !== undefined) {
  const asset = assetByName(parsed.lane)
  if (asset === undefined) {
    console.error(`flake-audit: 未登记车道 ${parsed.lane}`)
    process.exit(2)
  }
  const file = join(defaultRoot, 'checks/lanes', `${asset.name}.${suffixOf(asset.name)}.ts`)
  if (!existsSync(file)) {
    console.error(`flake-audit: 车道脚本不存在 ${file}`)
    process.exit(2)
  }
  const attempts: LaneAttemptRecord[] = []
  for (let attempt = 1; attempt <= parsed.repeat; attempt += 1) {
    if (!parsed.json && parsed.repeat > 1) {
      console.log(`flake-audit: lane ${asset.name} attempt ${String(attempt)}/${String(parsed.repeat)}`)
    }
    const res = runTsxAsset(file, { nodeArgs: asset.nodeArgs, cwd: defaultRoot, timeoutMs: 300_000 })
    const durationMs = Math.round(Number(res.elapsedSec) * 1000)
    const ok = res.status === 0
    attempts.push({ ok, durationMs, exitCode: res.status })
    if (!parsed.json) {
      console.log(`flake-audit: lane ${asset.name} #${String(attempt)} ${ok ? 'PASS' : 'FAIL'} (${res.elapsedSec}s)`)
    }
  }
  const summary = summarizeLaneRepeat(attempts)
  if (parsed.json) {
    console.log(JSON.stringify({ lane: asset.name, summary, attempts }, null, 2))
  } else {
    console.log(
      `flake-audit: lane ${asset.name} repeat ${String(summary.attempts)}: `
      + `first-attempt ${summary.firstAttemptOk ? 'PASS' : 'FAIL'}; `
      + `pass^${String(summary.attempts)} ${summary.passAll ? 'PASS' : 'FAIL'} (${String(summary.passedCount)}/${String(summary.attempts)}); `
      + `flaky=${String(summary.flaky)}; always-failed=${String(summary.alwaysFailed)}; `
      + `median=${(summary.medianMs / 1000).toFixed(2)}s`,
    )
  }
  if (!summary.passAll) process.exit(1)
  process.exit(0)
}

const configPath = parsed.vitestConfig
  ?? join(parsed.rootDir, parsed.configMode === 'checks' ? 'vitest.checks.config.ts' : 'vitest.config.ts')
if (!existsSync(configPath)) {
  console.error(`flake-audit: 找不到 Vitest 配置 ${configPath}`)
  process.exit(2)
}

// Clear stale failure reports up front so a green run never leaves old failures behind.
cleanStaleReports(reportDir)

const reports: unknown[] = []
const attemptWalls: number[] = []
const attemptExitCodes: number[] = []
const savedReports: string[] = []
const allowedSkips = parsed.rootDir === defaultRoot && parsed.configMode === 'vitest'
  ? ALLOWED_SKIP_FILES
  : new Set<string>()

for (let attempt = 1; attempt <= parsed.repeat; attempt += 1) {
  if (!parsed.json && parsed.repeat > 1) {
    console.log(`\nflake-audit: attempt ${String(attempt)}/${String(parsed.repeat)}`)
  }
  const tmpDir = mkdtempSync(join(tmpdir(), 'dsh-flake-audit-'))
  const tmpReport = join(tmpDir, 'vitest-report.json')
  const vitestArgs = [
    defaultVitestBin,
    'run',
    '--root', parsed.rootDir,
    '--config', configPath,
    '--reporter=default',
    '--reporter=json',
    `--outputFile.json=${tmpReport}`,
    ...parsed.targets,
  ]
  const startedAt = Date.now()
  let exitCode = 1
  let report: unknown = null
  try {
    const res = spawnSync(process.execPath, vitestArgs, {
      cwd: parsed.rootDir,
      stdio: parsed.json ? ['ignore', 'ignore', 'ignore'] : 'inherit',
    })
    exitCode = res.status ?? 1
    if (existsSync(tmpReport)) {
      try {
        report = JSON.parse(readFileSync(tmpReport, 'utf8'))
      } catch {
        report = null
      }
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true })
  }

  const wallMs = Date.now() - startedAt
  attemptWalls.push(wallMs)
  const audit = evaluateVitestJsonReport(report, parsed.rootDir, {
    allowedSkipFiles: allowedSkips,
    slowestLimit: parsed.top,
  })
  reports.push(report)
  const passedAll = exitCode === 0 && audit.ok
  attemptExitCodes.push(passedAll ? 0 : (exitCode !== 0 ? exitCode : 1))

  if (!passedAll && report !== null) {
    mkdirSync(reportDir, { recursive: true })
    const saved = join(reportDir, `vitest-report-attempt-${String(attempt)}.json`)
    writeFileSync(saved, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
    savedReports.push(relative(parsed.rootDir, saved).split(sep).join('/') || saved)
  }

  if (!parsed.json) {
    console.log(
      `flake-audit: attempt ${String(attempt)} ${passedAll ? 'PASS' : 'FAIL'} `
      + `(${String(audit.passed)}/${String(audit.executed)} passed, ${(wallMs / 1000).toFixed(2)}s)`,
    )
    console.log(formatSlowestSummary(slowestVitestFiles(report, parsed.rootDir, parsed.top)))
    if (!audit.ok) {
      for (const problem of audit.problems) console.error(`flake-audit: ${problem}`)
    }
    if (savedReports.length > 0 && !passedAll) {
      console.log(`flake-audit: failure report saved: ${savedReports[savedReports.length - 1]}`)
    }
  }
}

const repeatSummary = summarizeRepeatReports(reports, parsed.rootDir)
const slowest = slowestVitestFiles(reports[reports.length - 1], parsed.rootDir, parsed.top)
const overallExit = attemptExitCodes.find(code => code !== 0) ?? 0

if (parsed.json) {
  console.log(JSON.stringify({
    ok: overallExit === 0,
    config: parsed.configMode,
    targets: parsed.targets,
    wallMs: attemptWalls,
    savedReports,
    slowest,
    repeatSummary,
  }, null, 2))
} else if (parsed.repeat > 1) {
  console.log(formatRepeatSummary(repeatSummary))
  for (const name of repeatSummary.flaky.slice(0, 10)) console.log(`  flaky: ${name}`)
  for (const name of repeatSummary.alwaysFailed.slice(0, 10)) console.log(`  always-failed: ${name}`)
}

if (overallExit !== 0) process.exit(overallExit)
