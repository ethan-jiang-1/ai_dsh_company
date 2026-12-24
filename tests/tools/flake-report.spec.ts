import { describe, expect, it } from 'vitest'
import {
  evaluateVitestJsonReport,
  formatRepeatSummary,
  formatSlowestSummary,
  slowestVitestFiles,
  summarizeLaneRepeat,
  summarizeRepeatReports,
} from '../../checks/lib/flake-report.ts'

const ROOT = '/repo'

describe('flake-report pure helpers', () => {
  it('ranks slowest files descending and respects limit', () => {
    const report = {
      testResults: [
        { name: `${ROOT}/tests/a.spec.ts`, startTime: 0, endTime: 250, assertionResults: [{ status: 'passed' }] },
        { name: `${ROOT}/tests/b.spec.ts`, startTime: 100, endTime: 2600, assertionResults: [{ status: 'failed' }] },
        { name: `${ROOT}/tests/c.spec.ts`, startTime: 0, endTime: 1000, assertionResults: [] },
        { name: '', startTime: 0, endTime: 9999 },
        { name: `${ROOT}/tests/bad-time.spec.ts`, startTime: Number.NaN, endTime: 10 },
      ],
    }
    const top2 = slowestVitestFiles(report, ROOT, 2)
    expect(top2).toEqual([
      { file: 'tests/b.spec.ts', durationMs: 2500, tests: 1, failed: 1 },
      { file: 'tests/c.spec.ts', durationMs: 1000, tests: 0, failed: 0 },
    ])
    expect(slowestVitestFiles(null, ROOT, 5)).toEqual([])
    expect(slowestVitestFiles(report, ROOT, 0)).toEqual([])
    expect(formatSlowestSummary(top2)).toContain('tests/b.spec.ts 2.50s · tests/c.spec.ts 1.00s')
    expect(formatSlowestSummary([])).toBe('flake-audit: slowest files: (none)')
  })

  it('fails closed on invalid reports, zero executed cases, and disallowed pending/todo tests', () => {
    expect(evaluateVitestJsonReport(null, ROOT).ok).toBe(false)
    expect(evaluateVitestJsonReport({ success: true, numPassedTests: 0, numFailedTests: 0 }, ROOT).problems[0])
      .toContain('0 test cases executed')

    const withDisallowed = evaluateVitestJsonReport({
      success: true,
      numPassedTests: 1,
      numFailedTests: 0,
      numPendingTests: 1,
      numTodoTests: 1,
      testResults: [
        {
          name: `${ROOT}/tests/bad.spec.ts`,
          startTime: 0,
          endTime: 10,
          assertionResults: [
            { fullName: 'ok', status: 'passed' },
            { fullName: 'bypassed', status: 'pending' },
            { fullName: 'later', status: 'todo' },
          ],
        },
      ],
    }, ROOT)
    expect(withDisallowed.ok).toBe(false)
    expect(withDisallowed.problems.some(p => p.includes('tests/bad.spec.ts'))).toBe(true)

    const withAllowed = evaluateVitestJsonReport({
      success: true,
      numPassedTests: 1,
      numFailedTests: 0,
      numPendingTests: 1,
      numTodoTests: 0,
      testResults: [
        {
          name: `${ROOT}/tests/lib/accounting/ledger.spec.ts`,
          startTime: 0,
          endTime: 20,
          assertionResults: [
            { fullName: 'pure', status: 'passed' },
            { fullName: 'live-1', status: 'pending' },
          ],
        },
      ],
    }, ROOT, { allowedSkipFiles: new Set(['tests/lib/accounting/ledger.spec.ts']) })
    expect(withAllowed.ok).toBe(true)

    const withAllowedTodo = evaluateVitestJsonReport({
      success: true,
      numPassedTests: 1,
      numFailedTests: 0,
      numPendingTests: 0,
      numTodoTests: 1,
      testResults: [
        {
          name: `${ROOT}/tests/lib/accounting/ledger.spec.ts`,
          startTime: 0,
          endTime: 20,
          assertionResults: [
            { fullName: 'pure', status: 'passed' },
            { fullName: 'later-1', status: 'todo' },
          ],
        },
      ],
    }, ROOT, { allowedSkipFiles: new Set(['tests/lib/accounting/ledger.spec.ts']) })
    expect(withAllowedTodo.ok).toBe(true)

    const truncatedPending = evaluateVitestJsonReport({
      success: true,
      numPassedTests: 1,
      numFailedTests: 0,
      numPendingTests: 2,
      numTodoTests: 1,
      testResults: [],
    }, ROOT, { allowedSkipFiles: new Set(['tests/lib/accounting/ledger.spec.ts']) })
    expect(truncatedPending.ok).toBe(false)
    expect(truncatedPending.problems[0]).toContain('skipped=2, todo=1')

    const unsuccessfulNoFailureList = evaluateVitestJsonReport({
      success: false,
      numPassedTests: 1,
      numFailedTests: 0,
      numPendingTests: 0,
      numTodoTests: 0,
      testResults: [],
    }, ROOT)
    expect(unsuccessfulNoFailureList.ok).toBe(false)
    expect(unsuccessfulNoFailureList.problems).toContain('Vitest exited without success=true')

    const failedCase = evaluateVitestJsonReport({
      success: false,
      numPassedTests: 0,
      numFailedTests: 1,
      numPendingTests: 0,
      numTodoTests: 0,
      testResults: [
        {
          name: `${ROOT}/tests/fail.spec.ts`,
          startTime: 0,
          endTime: 50,
          assertionResults: [
            { title: 'boom', status: 'failed', failureMessages: ['AssertionError'] },
          ],
        },
      ],
    }, ROOT)
    expect(failedCase.ok).toBe(false)
    expect(failedCase.failedTests).toEqual([
      { file: 'tests/fail.spec.ts', fullName: 'boom', messages: ['AssertionError'] },
    ])
  })

  it('aggregates repeat outcomes into first-attempt, pass^k, flaky, and always-failed', () => {
    const attempt1 = {
      testResults: [
        {
          name: `${ROOT}/tests/x.spec.ts`,
          assertionResults: [
            { fullName: 'stable', status: 'passed' },
            { fullName: 'dup', status: 'passed' },
            { fullName: 'dup', status: 'passed' },
            { fullName: 'flaky-one', status: 'failed' },
            { fullName: 'broken', status: 'failed' },
          ],
        },
      ],
    }
    const attempt2 = {
      testResults: [
        {
          name: `${ROOT}/tests/x.spec.ts`,
          assertionResults: [
            { fullName: 'stable', status: 'passed' },
            { fullName: 'dup', status: 'passed' },
            { fullName: 'dup', status: 'failed' },
            { fullName: 'flaky-one', status: 'passed' },
            { fullName: 'broken', status: 'failed' },
          ],
        },
      ],
    }
    const summary = summarizeRepeatReports([attempt1, attempt2], ROOT)
    expect(summary).toEqual({
      attempts: 2,
      testCount: 5,
      firstAttemptPassed: 3,
      passAll: 2,
      flaky: ['tests/x.spec.ts > dup', 'tests/x.spec.ts > flaky-one'],
      alwaysFailed: ['tests/x.spec.ts > broken'],
    })
    expect(formatRepeatSummary(summary)).toBe(
      'flake-audit: repeat 2 attempt(s): first-attempt 3/5 passed; pass^2 2/5; flaky 2; always-failed 1',
    )
  })

  it('summarizes lane repeat attempts with odd/even medians and empty guard', () => {
    expect(summarizeLaneRepeat([])).toMatchObject({ attempts: 0, passAll: false, medianMs: 0 })
    expect(summarizeLaneRepeat([
      { ok: true, durationMs: 300, exitCode: 0 },
      { ok: true, durationMs: 100, exitCode: 0 },
      { ok: true, durationMs: 200, exitCode: 0 },
    ])).toMatchObject({
      attempts: 3,
      firstAttemptOk: true,
      passAll: true,
      passedCount: 3,
      failedCount: 0,
      flaky: false,
      alwaysFailed: false,
      medianMs: 200,
    })
    expect(summarizeLaneRepeat([
      { ok: false, durationMs: 100, exitCode: 1 },
      { ok: true, durationMs: 200, exitCode: 0 },
    ])).toMatchObject({
      attempts: 2,
      firstAttemptOk: false,
      passAll: false,
      passedCount: 1,
      failedCount: 1,
      flaky: true,
      alwaysFailed: false,
      medianMs: 150,
    })
  })
})
