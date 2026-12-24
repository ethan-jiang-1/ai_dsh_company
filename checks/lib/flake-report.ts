/**
 * Pure report-evaluation, slowest-file, and repeat-outcome helpers for deterministic flake auditing.
 *
 * Keyless and side-effect free (`checks/lib/`): consumed by `checks/audit/flake-audit.ts`,
 * `checks/audit/coverage-ratchet.ts`, and `tests/tools/flake-report.spec.ts`.
 * Never retries or washes failures green: any failing attempt stays failing.
 */
import { relative, sep } from 'node:path'

export interface SlowFileEntry {
  readonly file: string
  readonly durationMs: number
  readonly tests: number
  readonly failed: number
}

export interface FailedCaseEntry {
  readonly file: string
  readonly fullName: string
  readonly messages: readonly string[]
}

export interface VitestReportAudit {
  readonly ok: boolean
  readonly executed: number
  readonly passed: number
  readonly failed: number
  readonly skipped: number
  readonly todo: number
  readonly problems: readonly string[]
  readonly failedTests: readonly FailedCaseEntry[]
  readonly slowest: readonly SlowFileEntry[]
}

export interface RepeatSummary {
  readonly attempts: number
  readonly testCount: number
  readonly firstAttemptPassed: number
  readonly passAll: number
  readonly flaky: readonly string[]
  readonly alwaysFailed: readonly string[]
}

export interface LaneAttemptRecord {
  readonly ok: boolean
  readonly durationMs: number
  readonly exitCode: number | null
}

export interface LaneRepeatSummary {
  readonly attempts: number
  readonly firstAttemptOk: boolean
  readonly passAll: boolean
  readonly passedCount: number
  readonly failedCount: number
  readonly flaky: boolean
  readonly alwaysFailed: boolean
  readonly medianMs: number
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function relPosix(workspaceRoot: string, rawPath: string): string {
  if (rawPath === '') return ''
  return relative(workspaceRoot, rawPath).split(sep).join('/') || rawPath
}

function caseLabel(item: Record<string, unknown>): string {
  if (typeof item.fullName === 'string' && item.fullName !== '') return item.fullName
  if (typeof item.title === 'string' && item.title !== '') return item.title
  return '(unnamed test)'
}

/**
 * Return the top-N slowest files in a Vitest JSON report by suite start/end timestamps.
 */
export function slowestVitestFiles(
  report: unknown,
  workspaceRoot: string,
  limit = 10,
): SlowFileEntry[] {
  if (!isRecord(report) || !Array.isArray(report.testResults) || limit <= 0) return []
  const files: SlowFileEntry[] = []
  for (const suite of report.testResults) {
    if (!isRecord(suite)) continue
    const rawName = typeof suite.name === 'string' ? suite.name : ''
    const start = typeof suite.startTime === 'number' ? suite.startTime : Number.NaN
    const end = typeof suite.endTime === 'number' ? suite.endTime : Number.NaN
    if (rawName === '' || !Number.isFinite(start) || !Number.isFinite(end)) continue
    const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : []
    const failed = assertions.filter(item => isRecord(item) && item.status === 'failed').length
    files.push({
      file: relPosix(workspaceRoot, rawName),
      durationMs: Math.round(Math.max(0, end - start)),
      tests: assertions.length,
      failed,
    })
  }
  return files.sort((left, right) => right.durationMs - left.durationMs).slice(0, limit)
}

/**
 * Validate a Vitest JSON report fail-closed against empty runs and disallowed skip/todo entries.
 */
export function evaluateVitestJsonReport(
  report: unknown,
  workspaceRoot: string,
  options: { readonly allowedSkipFiles?: ReadonlySet<string>; readonly slowestLimit?: number } = {},
): VitestReportAudit {
  const problems: string[] = []
  const failedTests: FailedCaseEntry[] = []

  if (!isRecord(report)) {
    return {
      ok: false,
      executed: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      todo: 0,
      problems: ['Vitest JSON report is missing or invalid'],
      failedTests,
      slowest: [],
    }
  }

  const passed = typeof report.numPassedTests === 'number' ? report.numPassedTests : 0
  const failed = typeof report.numFailedTests === 'number' ? report.numFailedTests : 0
  const skipped = typeof report.numPendingTests === 'number' ? report.numPendingTests : 0
  const todo = typeof report.numTodoTests === 'number' ? report.numTodoTests : 0
  const executed = passed + failed
  const allowedSkipFiles = options.allowedSkipFiles ?? new Set<string>()
  const results = Array.isArray(report.testResults) ? report.testResults : []
  let disallowedSkipped = 0
  let disallowedTodo = 0
  let allowedSkippedCount = 0
  let allowedTodoCount = 0
  const disallowedFiles: string[] = []

  for (const suite of results) {
    if (!isRecord(suite)) continue
    const rawName = typeof suite.name === 'string' ? suite.name : ''
    const rel = relPosix(workspaceRoot, rawName)
    const allowSkip = rel !== '' && allowedSkipFiles.has(rel)
    const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : []
    let flagged = false
    for (const item of assertions) {
      if (!isRecord(item)) continue
      if (item.status === 'failed') {
        failedTests.push({
          file: rel || rawName,
          fullName: caseLabel(item),
          messages: Array.isArray(item.failureMessages) ? item.failureMessages.map(String) : [],
        })
      } else if (item.status === 'pending' || item.status === 'skipped') {
        if (allowSkip) allowedSkippedCount += 1
        else {
          disallowedSkipped += 1
          flagged = true
        }
      } else if (item.status === 'todo') {
        if (allowSkip) allowedTodoCount += 1
        else {
          disallowedTodo += 1
          flagged = true
        }
      }
    }
    if (flagged && rel !== '') disallowedFiles.push(rel)
  }

  const unaccountedSkipped = Math.max(0, skipped - allowedSkippedCount)
  const unaccountedTodo = Math.max(0, todo - allowedTodoCount)
  if (executed <= 0) {
    problems.push(`0 test cases executed (skipped=${String(skipped)}, todo=${String(todo)}) — empty test run cannot pass`)
  }
  if (disallowedSkipped > 0 || disallowedTodo > 0 || unaccountedSkipped > 0 || unaccountedTodo > 0) {
    const shownSkip = Math.max(disallowedSkipped, unaccountedSkipped)
    const shownTodo = Math.max(disallowedTodo, unaccountedTodo)
    problems.push(`disallowed skipped/todo tests detected (skipped=${String(shownSkip)}, todo=${String(shownTodo)})`)
    for (const file of disallowedFiles) {
      problems.push(`${file}: contains disallowed skipped/todo test`)
    }
  }
  if (report.success !== true && failedTests.length === 0 && problems.length === 0) {
    problems.push('Vitest exited without success=true')
  }

  return {
    ok: problems.length === 0 && failedTests.length === 0 && report.success === true && executed > 0,
    executed,
    passed,
    failed,
    skipped,
    todo,
    problems,
    failedTests,
    slowest: slowestVitestFiles(report, workspaceRoot, options.slowestLimit ?? 10),
  }
}

function collectAttemptOutcomes(
  report: unknown,
  workspaceRoot: string,
): Map<string, { readonly label: string; readonly status: string }> {
  const outcomes = new Map<string, { readonly label: string; readonly status: string }>()
  if (!isRecord(report) || !Array.isArray(report.testResults)) return outcomes
  const seen = new Map<string, number>()
  for (const suite of report.testResults) {
    if (!isRecord(suite)) continue
    const rel = relPosix(workspaceRoot, typeof suite.name === 'string' ? suite.name : '')
    const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : []
    for (const item of assertions) {
      if (!isRecord(item)) continue
      const status = typeof item.status === 'string' ? item.status : ''
      if (status !== 'passed' && status !== 'failed') continue
      const name = caseLabel(item)
      const label = rel === '' ? name : `${rel} > ${name}`
      const count = seen.get(label) ?? 0
      seen.set(label, count + 1)
      outcomes.set(count === 0 ? label : `${label} #${String(count + 1)}`, { label, status })
    }
  }
  return outcomes
}

/**
 * Aggregate per-test outcomes across repeated Vitest runs into `first-attempt` and `pass^k`.
 * Tests that both passed and failed across attempts are reported as `flaky`.
 */
export function summarizeRepeatReports(
  reports: readonly unknown[],
  workspaceRoot: string,
): RepeatSummary {
  const attempts = reports.map(report => collectAttemptOutcomes(report, workspaceRoot))
  const keys = new Set<string>()
  const labels = new Map<string, string>()
  for (const map of attempts) {
    for (const [key, entry] of map) {
      keys.add(key)
      labels.set(key, entry.label)
    }
  }
  let firstAttemptPassed = 0
  let passAll = 0
  const flaky: string[] = []
  const alwaysFailed: string[] = []

  for (const key of keys) {
    const statuses = attempts.map(map => map.get(key)?.status ?? 'missing')
    if (statuses[0] === 'passed') firstAttemptPassed += 1
    if (statuses.length > 0 && statuses.every(status => status === 'passed')) passAll += 1
    else if (statuses.every(status => status === 'failed')) alwaysFailed.push(labels.get(key) ?? key)
    else if (statuses.includes('passed') && statuses.includes('failed')) flaky.push(labels.get(key) ?? key)
  }

  return {
    attempts: reports.length,
    testCount: keys.size,
    firstAttemptPassed,
    passAll,
    flaky: flaky.sort(),
    alwaysFailed: alwaysFailed.sort(),
  }
}

/**
 * Summarize repeated executions of a standalone `checks/lanes/*` script.
 */
export function summarizeLaneRepeat(attempts: readonly LaneAttemptRecord[]): LaneRepeatSummary {
  if (attempts.length === 0) {
    return {
      attempts: 0,
      firstAttemptOk: false,
      passAll: false,
      passedCount: 0,
      failedCount: 0,
      flaky: false,
      alwaysFailed: false,
      medianMs: 0,
    }
  }
  const passedCount = attempts.filter(entry => entry.ok).length
  const failedCount = attempts.length - passedCount
  const sorted = attempts.map(entry => Math.max(0, entry.durationMs)).sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const medianMs = sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2)
  return {
    attempts: attempts.length,
    firstAttemptOk: attempts[0]?.ok === true,
    passAll: failedCount === 0,
    passedCount,
    failedCount,
    flaky: passedCount > 0 && failedCount > 0,
    alwaysFailed: passedCount === 0,
    medianMs,
  }
}

/** Format top-N slowest files as one concise diagnostic line. */
export function formatSlowestSummary(slowest: readonly SlowFileEntry[], prefix = 'flake-audit: slowest files'): string {
  if (slowest.length === 0) return `${prefix}: (none)`
  const items = slowest.map(entry => `${entry.file} ${(entry.durationMs / 1000).toFixed(2)}s`)
  return `${prefix}: ${items.join(' · ')}`
}

/** Format repeat summary with L4-aligned `first-attempt` and `pass^k` labels. */
export function formatRepeatSummary(summary: RepeatSummary): string {
  const k = summary.attempts
  return `flake-audit: repeat ${String(k)} attempt(s): `
    + `first-attempt ${String(summary.firstAttemptPassed)}/${String(summary.testCount)} passed; `
    + `pass^${String(k)} ${String(summary.passAll)}/${String(summary.testCount)}; `
    + `flaky ${String(summary.flaky.length)}; `
    + `always-failed ${String(summary.alwaysFailed.length)}`
}
