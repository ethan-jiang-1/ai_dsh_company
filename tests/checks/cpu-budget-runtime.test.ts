// 状态：常驻
// 何时跑：改动 tools/lib/core/cpu-budget.ts、vitest.checks.config.ts、tools/dev/typecheck.ts 或 checks/audit/oxlint-check.ts 后（pnpm test:checks）。
// 证明什么：vitest.checks.config.ts 的 fork 继承后台优先级；真实 OS setPriority 对子/孙进程生效且 DSH_NO_NICE/CI 跳过；
//   typecheck --concurrency 参数校验 fail-closed；oxlint 线程预算复用 cpu-budget 并保留严格环境变量校验。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { getPriority } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'
import { resolveOxlintThreads } from '../../checks/audit/oxlint-check.ts'
import { BACKGROUND_PRIORITY } from '../../tools/lib/core/cpu-budget.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { parseTypecheckArgs } from '../../tools/dev/typecheck.ts'

test('vitest.checks.config.ts fork worker inherits background priority outside CI and DSH_NO_NICE', () => {
  if (process.env.CI === 'true' || process.env.DSH_NO_NICE === '1' || process.env.DSH_NO_NICE === 'true') {
    assert.equal(typeof getPriority(0), 'number')
    return
  }
  assert.ok(getPriority(0) >= BACKGROUND_PRIORITY, `expected priority >= ${String(BACKGROUND_PRIORITY)}, got ${String(getPriority(0))}`)
})

test('lowerProcessPriority lowers real OS priority for child and grandchild processes and honors opt-outs', () => {
  const probeScript = [
    "import { spawnSync } from 'node:child_process'",
    "import { getPriority } from 'node:os'",
    "import { lowerProcessPriority } from './tools/lib/core/cpu-budget.ts'",
    'const before = getPriority(0)',
    'const target = Math.min(19, before + 2)',
    'const result = lowerProcessPriority({ target })',
    'const after = getPriority(0)',
    "const grand = spawnSync(process.execPath, ['-e', 'console.log(require(\"node:os\").getPriority(0))'], { encoding: 'utf8' })",
    'console.log(JSON.stringify({ before, target, result, after, grand: Number(grand.stdout.trim()) }))',
  ].join('\n')

  const cleanEnv = { ...process.env }
  delete cleanEnv.CI
  delete cleanEnv.DSH_NO_NICE

  const runProbe = (envExtra: Record<string, string>) => {
    const res = spawnSync(process.execPath, ['--import', 'tsx/esm', '--input-type=module', '-e', probeScript], {
      cwd: ROOT,
      env: { ...cleanEnv, ...envExtra },
      encoding: 'utf8',
      timeout: 15_000,
    })
    assert.equal(res.status, 0, res.stderr)
    return JSON.parse(res.stdout.trim()) as {
      before: number
      target: number
      result: { applied: boolean; priority?: number; reason: string }
      after: number
      grand: number
    }
  }

  const lowered = runProbe({})
  if (lowered.before < 19) {
    assert.equal(lowered.result.applied, true)
    assert.equal(lowered.result.reason, 'applied')
    assert.equal(lowered.after, lowered.target)
    assert.equal(lowered.grand, lowered.target)
  } else {
    assert.equal(lowered.result.reason, 'already-lower')
    assert.equal(lowered.grand, 19)
  }

  const disabled = runProbe({ DSH_NO_NICE: '1' })
  assert.equal(disabled.result.reason, 'disabled')
  assert.equal(disabled.after, disabled.before)
  assert.equal(disabled.grand, disabled.before)

  const ci = runProbe({ CI: 'true' })
  assert.equal(ci.result.reason, 'ci')
  assert.equal(ci.after, ci.before)
  assert.equal(ci.grand, ci.before)
})

test('tools/dev/typecheck.ts parses --concurrency and fails closed on invalid values', () => {
  assert.equal(parseTypecheckArgs(['-p', 'tsconfig.scripts.json', '--concurrency', '2']).concurrency, 2)
  assert.equal(parseTypecheckArgs(['-p', 'tsconfig.scripts.json', '--concurrency=3']).concurrency, 3)

  const script = join(ROOT, 'tools/dev/typecheck.ts')
  const help = spawnSync(process.execPath, ['--import', 'tsx/esm', script, '--help'], { cwd: ROOT, encoding: 'utf8', timeout: 10_000 })
  assert.equal(help.status, 0, help.stderr)
  assert.match(help.stdout, /--concurrency/)

  for (const args of [['--concurrency', '0'], ['--concurrency', 'abc'], ['--concurrency']]) {
    const res = spawnSync(process.execPath, ['--import', 'tsx/esm', script, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 10_000 })
    assert.equal(res.status, 2, `expected exit 2 for ${args.join(' ')}, got ${String(res.status)}`)
    assert.match(res.stderr, /--concurrency/)
  }
})

test('resolveOxlintThreads reuses cpu-budget defaults and preserves strict DSH_OXLINT_THREADS validation', () => {
  assert.equal(resolveOxlintThreads({ DSH_OXLINT_THREADS: '3' }, 10, 40), 3)
  assert.throws(() => resolveOxlintThreads({ DSH_OXLINT_THREADS: '0' }, 10), /DSH_OXLINT_THREADS/)
  assert.throws(() => resolveOxlintThreads({ DSH_OXLINT_THREADS: '2px' }, 10), /DSH_OXLINT_THREADS/)
  assert.equal(resolveOxlintThreads({}, 10, 1), 4)
  assert.equal(resolveOxlintThreads({}, 10, 20), 2)
  assert.equal(resolveOxlintThreads({ CI: 'true' }, 3, 20), 2)
})
