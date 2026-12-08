#!/usr/bin/env node
// 状态：常驻
// 何时跑：改 TS/TSX 源码、测试、维护脚本或 Lint 配置后（`pnpm lint` / `pnpm lint:fix` / pre-push 均调用）。
// 成本：keyless（单进程 oxlint + oxlint-tsgolint + sonarjs + @stylistic，经根 tsconfig.json 解决方案 references 覆盖全仓 7 路配置）。
import { spawnSync } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const OXLINT_BIN = join(ROOT, 'node_modules/oxlint/bin/oxlint')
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

/** 计算与上游 run-oxlint / BUG-406 一致的并发线程上限。 */
export function resolveOxlintThreads(env: NodeJS.ProcessEnv = process.env, cpus = availableParallelism()): number {
  const raw = env.DSH_OXLINT_THREADS
  if (raw !== undefined && raw !== '') {
    const parsed = Number.parseInt(raw, 10)
    if (!Number.isSafeInteger(parsed) || parsed < 1 || String(parsed) !== raw) {
      throw new Error(`oxlint-check: DSH_OXLINT_THREADS 必须是正整数，收到 ${JSON.stringify(raw)}`)
    }
    return parsed
  }
  const safeCpus = Number.isFinite(cpus) && cpus > 0 ? Math.floor(cpus) : 4
  return Math.min(4, Math.max(2, Math.floor(safeCpus / 2)))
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

function main(): void {
  const rawArgs = process.argv.slice(2)
  const fixMode = rawArgs.some(arg => FIX_FLAGS.has(arg))
  const configIdx = rawArgs.indexOf('--config')
  const configCandidate = configIdx >= 0 ? rawArgs[configIdx + 1] : undefined
  const config = configCandidate !== undefined && configCandidate !== '' ? configCandidate : '.oxlintrc.json'
  const extraArgs = rawArgs.filter((_arg, idx) => configIdx < 0 || (idx !== configIdx && idx !== configIdx + 1))
  const threads = resolveOxlintThreads()
  const status = runOxlint({ config, threads, fixMode, extraArgs, root: ROOT })
  if (status !== 0) {
    process.exit(status)
  }
}

const entrypoint = process.argv[1]
if (entrypoint !== undefined && resolve(entrypoint) === fileURLToPath(import.meta.url)) {
  main()
}
