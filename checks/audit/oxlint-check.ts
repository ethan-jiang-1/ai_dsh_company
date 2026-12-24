#!/usr/bin/env node
// 状态：常驻
// 何时跑：改 TS/TSX 源码、测试、维护脚本或 Lint 配置后（`pnpm lint` / `pnpm lint:fix` / pre-push 均调用）。
// 成本：keyless（oxlint + oxlint-tsgolint + sonarjs + @stylistic，覆盖 7 路 tsconfig；
//   加 `--with-static-audit` 时与 static-audit 并发）。
import { spawn, spawnSync } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { WORKER_CEILINGS, lowerProcessPriority, resolveWorkerBudget } from '../../tools/lib/core/cpu-budget.ts'

const OXLINT_BIN = join(ROOT, 'node_modules/oxlint/bin/oxlint')
const STATIC_AUDIT_SCRIPT = join(ROOT, 'checks/audit/company-static-audit.ts')
const MAX_CAPTURED_OUTPUT_BYTES = 64 * 1024 * 1024
const FIX_FLAGS = new Set(['--fix', '--fix-dangerously', '--fix-suggestions'])

/** 仓库全部真实 TypeScript 编译/检查面（已接入根 tsconfig.json references 供 tsgolint 联合解析）。 */
export const LINT_TSCONFIGS = [
  'packages/company-pack/tsconfig.host.json',
  'packages/company-pack/tsconfig.client.json',
  'tsconfig.test-client.json',
  'tsconfig.test-company.json',
  'tsconfig.test-harness.json',
  'tsconfig.test-vendor-bridge.json',
  'tsconfig.scripts.json',
]

/** 计算与上游 run-oxlint / cpu-budget 一致的并发线程上限（本地高负载自动退让）。 */
export function resolveOxlintThreads(
  env: NodeJS.ProcessEnv = process.env,
  cpus = availableParallelism(),
  load1?: number,
): number {
  const raw = env.DSH_OXLINT_THREADS
  if (raw !== undefined && raw !== '') {
    const parsed = Number.parseInt(raw, 10)
    if (!Number.isSafeInteger(parsed) || parsed < 1 || String(parsed) !== raw) {
      throw new Error(`oxlint-check: DSH_OXLINT_THREADS 必须是正整数，收到 ${JSON.stringify(raw)}`)
    }
    return parsed
  }
  return resolveWorkerBudget({ max: WORKER_CEILINGS.oxlint, env, parallelism: cpus, load1 })
}

interface RunOxlintOptions {
  readonly config: string
  readonly threads: number
  readonly fixMode: boolean
  readonly extraArgs: readonly string[]
  readonly root: string
}

function runOxlint({ config, threads, fixMode, extraArgs, root }: RunOxlintOptions): number {
  const baseArgs = [
    OXLINT_BIN,
    '--config', config,
    '--deny-warnings',
    `--threads=${String(threads)}`,
    ...extraArgs,
    '.',
  ]
  const env = { ...process.env, GOMAXPROCS: String(threads) }
  if (!fixMode) {
    const res = spawnSync(process.execPath, baseArgs, { cwd: root, env, stdio: 'inherit' })
    if (res.error !== undefined) throw res.error
    return res.status ?? 1
  }
  const first = spawnSync(process.execPath, baseArgs, {
    cwd: root,
    env,
    encoding: 'utf8',
    maxBuffer: MAX_CAPTURED_OUTPUT_BYTES,
  })
  if (first.error !== undefined) throw first.error
  if (first.status === 0) {
    if (first.stdout) process.stdout.write(first.stdout)
    if (first.stderr) process.stderr.write(first.stderr)
    return 0
  }
  // 叠加 @stylistic JS 插件规则的自动修复可能需要第二遍才能完全收敛。
  const second = spawnSync(process.execPath, baseArgs, { cwd: root, env, stdio: 'inherit' })
  if (second.error !== undefined) throw second.error
  return second.status ?? 1
}

interface BufferedChildOutcome {
  readonly status: number
  readonly stdout: string
  readonly stderr: string
}

function runBufferedAsync(
  command: string,
  argv: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<BufferedChildOutcome> {
  return new Promise((resolvePromise) => {
    const child = spawn(command, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    const outChunks: Buffer[] = []
    const errChunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => outChunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => errChunks.push(chunk))
    child.on('error', (error: Error) => {
      resolvePromise({
        status: 1,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: `${Buffer.concat(errChunks).toString('utf8')}${error.message}\n`,
      })
    })
    child.on('close', (code: number | null) => {
      resolvePromise({
        status: code ?? 1,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: Buffer.concat(errChunks).toString('utf8'),
      })
    })
  })
}

async function main(): Promise<void> {
  const rawArgs = process.argv.slice(2)
  const fixMode = rawArgs.some(arg => FIX_FLAGS.has(arg))
  const withStaticAudit = rawArgs.includes('--with-static-audit')
  const configIdx = rawArgs.indexOf('--config')
  const configCandidate = configIdx >= 0 ? rawArgs[configIdx + 1] : undefined
  const config = configCandidate !== undefined && configCandidate !== '' ? configCandidate : '.oxlintrc.json'
  const extraArgs = rawArgs.filter(
    (arg, idx) => arg !== '--with-static-audit' && (configIdx < 0 || (idx !== configIdx && idx !== configIdx + 1)),
  )
  const threads = resolveOxlintThreads()
  lowerProcessPriority()
  if (withStaticAudit && !fixMode) {
    const env = { ...process.env, GOMAXPROCS: String(threads) }
    const oxlintArgs = [
      OXLINT_BIN,
      '--config', config,
      '--deny-warnings',
      `--threads=${String(threads)}`,
      ...extraArgs,
      '.',
    ]
    const [oxlintRes, auditRes] = await Promise.all([
      runBufferedAsync(process.execPath, oxlintArgs, ROOT, env),
      runBufferedAsync(process.execPath, ['--import', 'tsx/esm', STATIC_AUDIT_SCRIPT, '--strict', '--strict-surplus'], ROOT, process.env),
    ])
    for (const res of [oxlintRes, auditRes]) {
      if (res.stdout) process.stdout.write(res.stdout)
      if (res.stderr) process.stderr.write(res.stderr)
    }
    if (oxlintRes.status !== 0) process.exit(oxlintRes.status)
    if (auditRes.status !== 0) process.exit(auditRes.status)
    return
  }

  const status = runOxlint({ config, threads, fixMode, extraArgs, root: ROOT })
  if (status !== 0) {
    process.exit(status)
    return
  }
  if (withStaticAudit) {
    const audit = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', STATIC_AUDIT_SCRIPT, '--strict', '--strict-surplus'],
      { cwd: ROOT, stdio: 'inherit' },
    )
    if (audit.error !== undefined) throw audit.error
    if (audit.status !== 0) process.exit(audit.status ?? 1)
  }
}

const entrypoint = process.argv[1]
if (entrypoint !== undefined && resolve(entrypoint) === fileURLToPath(import.meta.url)) {
  await main()
}
