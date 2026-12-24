// 状态：常驻
// 何时跑：改动 checks/audit/flake-audit.ts 或 checks/lib/flake-report.ts 后（pnpm test:checks）。
// 证明什么：flake-audit 在真实 Vitest 子进程上准确区分 pass / always-failed / flaky，
//   任一轮失败绝不洗绿、失败落盘 JSON、成功清理旧失败报告，并支持 --summarize 与 --help / 非法参数 fail-closed。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const SCRIPT = join(ROOT, 'checks/audit/flake-audit.ts')

function runAudit(args: readonly string[], cwd = ROOT) {
  return spawnSync(process.execPath, ['--import', 'tsx/esm', SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 60_000,
  })
}

function makeTempSuite(specCode: string): { dir: string; cfg: string; spec: string; reportDir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'flake-audit-test-'))
  const cfg = join(dir, 'vitest.config.mjs')
  const spec = join(dir, 'sample.spec.mjs')
  const reportDir = join(dir, 'reports')
  writeFileSync(cfg, "export default { test: { include: ['*.spec.mjs'], retry: 0 } }\n", 'utf8')
  writeFileSync(spec, specCode, 'utf8')
  return { dir, cfg, spec, reportDir }
}

test('flake-audit --help 退出 0 且未知参数退出 2', () => {
  const help = runAudit(['--help'])
  assert.equal(help.status, 0)
  assert.match(help.stdout, /--repeat/)
  const bad = runAudit(['--nope'])
  assert.equal(bad.status, 2)
  const badRepeat = runAudit(['--repeat', '0'])
  assert.equal(badRepeat.status, 2)
})

test('flake-audit --repeat 3 准确区分 pass / always-failed / flaky，且绝不洗绿', () => {
  // 1. Always-pass fixture also clears stale failure report JSON.
  const passSuite = makeTempSuite("import { expect, it } from 'vitest'; it('ok', () => { expect(1).toBe(1) })\n")
  try {
    mkdirSync(passSuite.reportDir, { recursive: true })
    const stale = join(passSuite.reportDir, 'vitest-report-attempt-1.json')
    const unrelated = join(passSuite.reportDir, 'coverage-ratchet-vitest.json')
    writeFileSync(stale, '{"stale":true}\n', 'utf8')
    writeFileSync(unrelated, '{"keep":true}\n', 'utf8')
    const res = runAudit([
      '--root', passSuite.dir,
      '--vitest-config', passSuite.cfg,
      '--report-dir', passSuite.reportDir,
      '--repeat', '3',
      '--json',
    ])
    assert.equal(res.status, 0, res.stderr)
    const data = JSON.parse(res.stdout) as {
      ok: boolean
      repeatSummary: { firstAttemptPassed: number; passAll: number; flaky: string[]; alwaysFailed: string[] }
    }
    assert.equal(data.ok, true)
    assert.equal(data.repeatSummary.firstAttemptPassed, 1)
    assert.equal(data.repeatSummary.passAll, 1)
    assert.deepEqual(data.repeatSummary.flaky, [])
    assert.deepEqual(data.repeatSummary.alwaysFailed, [])
    assert.equal(existsSync(stale), false, 'green run must delete stale failure report')
    assert.equal(existsSync(unrelated), true, 'flake-audit must not wipe unrelated reports')
  } finally {
    rmSync(passSuite.dir, { recursive: true, force: true })
  }

  // 2. Always-fail fixture saves attempt JSONs and exits 1.
  const failSuite = makeTempSuite("import { expect, it } from 'vitest'; it('broken', () => { expect(1).toBe(2) })\n")
  try {
    const res = runAudit([
      '--root', failSuite.dir,
      '--vitest-config', failSuite.cfg,
      '--report-dir', failSuite.reportDir,
      '--repeat', '3',
      '--json',
    ])
    assert.equal(res.status, 1)
    const data = JSON.parse(res.stdout) as {
      ok: boolean
      savedReports: string[]
      repeatSummary: { firstAttemptPassed: number; passAll: number; alwaysFailed: string[] }
    }
    assert.equal(data.ok, false)
    assert.equal(data.repeatSummary.firstAttemptPassed, 0)
    assert.equal(data.repeatSummary.passAll, 0)
    assert.equal(data.repeatSummary.alwaysFailed.length, 1)
    assert.equal(data.savedReports.length, 3)
    const firstReport = JSON.parse(readFileSync(join(failSuite.reportDir, 'vitest-report-attempt-1.json'), 'utf8')) as { numFailedTests: number }
    assert.equal(firstReport.numFailedTests, 1)
  } finally {
    rmSync(failSuite.dir, { recursive: true, force: true })
  }

  // 3. Flaky fixture fails attempt 1, passes attempts 2-3 → overall MUST still exit 1!
  const flakySuite = makeTempSuite([
    "import { existsSync, writeFileSync } from 'node:fs'",
    "import { join } from 'node:path'",
    "import { expect, it } from 'vitest'",
    "const marker = join(import.meta.dirname, '.ran-once')",
    "it('intermittent', () => {",
    "  if (!existsSync(marker)) { writeFileSync(marker, '1'); expect('first').toBe('second') }",
    '  expect(1).toBe(1)',
    '})',
    '',
  ].join('\n'))
  try {
    const res = runAudit([
      '--root', flakySuite.dir,
      '--vitest-config', flakySuite.cfg,
      '--report-dir', flakySuite.reportDir,
      '--repeat', '3',
      '--json',
    ])
    assert.equal(res.status, 1, 'flaky attempt must NEVER be washed green')
    const data = JSON.parse(res.stdout) as {
      ok: boolean
      savedReports: string[]
      repeatSummary: { firstAttemptPassed: number; passAll: number; flaky: string[]; alwaysFailed: string[] }
    }
    assert.equal(data.ok, false)
    assert.equal(data.repeatSummary.firstAttemptPassed, 0)
    assert.equal(data.repeatSummary.passAll, 0)
    assert.equal(data.repeatSummary.flaky.length, 1)
    assert.deepEqual(data.repeatSummary.alwaysFailed, [])
    assert.deepEqual(data.savedReports, ['reports/vitest-report-attempt-1.json'])

    // --summarize reports the saved failure JSON accurately and exits 1.
    const sum = runAudit(['--root', flakySuite.dir, '--summarize', join(flakySuite.reportDir, 'vitest-report-attempt-1.json'), '--top', '3'])
    assert.equal(sum.status, 1)
    assert.match(sum.stderr, /intermittent/)
  } finally {
    rmSync(flakySuite.dir, { recursive: true, force: true })
  }
})
