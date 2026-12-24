#!/usr/bin/env node
// 状态：常驻
// 何时跑：改 TS/TSX 源码、测试、维护脚本或 tsconfig*.json 后（`pnpm typecheck` 调用：先编包声明再并发验各独立工程）。
// 用法：pnpm exec tsx tools/dev/typecheck.ts [-b <build-project>]... [-p <noEmit-tsconfig>]... [--concurrency <n>] [--serial]
import { spawn } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lowerProcessPriority, runWithConcurrency, typecheckWorkerBudget } from '../lib/core/cpu-budget.ts'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'

export interface TypecheckArgs {
  readonly help: boolean
  readonly serial: boolean
  readonly concurrency: number | undefined
  readonly builds: readonly string[]
  readonly projects: readonly string[]
}

const USAGE = '用法：pnpm exec tsx tools/dev/typecheck.ts [-b <dir>]... [-p <tsconfig.json>]... [--concurrency <n>] [--serial]'
const POSITIVE_INT_RE = /^[1-9]\d*$/

function parseConcurrency(raw: string | undefined): number {
  const trimmed = raw?.trim() ?? ''
  if (!POSITIVE_INT_RE.test(trimmed)) {
    throw new Error(`--concurrency 需要正整数，收到 ${JSON.stringify(raw)}。${USAGE}`)
  }
  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`--concurrency 需要正整数，收到 ${JSON.stringify(raw)}。${USAGE}`)
  }
  return parsed
}

export function parseTypecheckArgs(argv: readonly string[]): TypecheckArgs {
  let help = false
  let serial = false
  let concurrency: number | undefined
  const builds: string[] = []
  const projects: string[] = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--help' || arg === '-h') {
      help = true
      continue
    }
    if (arg === '--serial') {
      serial = true
      continue
    }
    if (arg === '--concurrency') {
      concurrency = parseConcurrency(argv[i + 1])
      i += 1
      continue
    }
    if (arg.startsWith('--concurrency=')) {
      concurrency = parseConcurrency(arg.slice('--concurrency='.length))
      continue
    }
    if (arg === '-b' || arg === '--build') {
      const value = argv[i + 1]
      if (value === undefined || value.trim() === '' || value.startsWith('-')) {
        throw new Error(`${arg} 需要目录参数。${USAGE}`)
      }
      builds.push(value)
      i += 1
      continue
    }
    if (arg === '-p' || arg === '--project') {
      const value = argv[i + 1]
      if (value === undefined || value.trim() === '' || value.startsWith('-')) {
        throw new Error(`${arg} 需要 tsconfig 路径参数。${USAGE}`)
      }
      projects.push(value)
      i += 1
      continue
    }
    throw new Error(`未知参数 ${arg}。${USAGE}`)
  }
  return { help, serial, concurrency, builds, projects }
}

interface TscOutcome {
  readonly label: string
  readonly status: number
  readonly output: string
}

function runTscAsync(tscBin: string, label: string, args: readonly string[], cwd: string): Promise<TscOutcome> {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [tscBin, ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const chunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => chunks.push(chunk))
    child.on('error', (error: Error) => {
      resolvePromise({ label, status: 1, output: `${error.message}\n` })
    })
    child.on('close', (code: number | null) => {
      resolvePromise({ label, status: code ?? 1, output: Buffer.concat(chunks).toString('utf8') })
    })
  })
}

async function main(): Promise<void> {
  let args: TypecheckArgs
  try {
    args = parseTypecheckArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`typecheck: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
    return
  }
  if (args.help) {
    console.log(USAGE)
    process.exit(0)
    return
  }
  if (args.builds.length === 0 && args.projects.length === 0) {
    console.error(`typecheck: 未指定任何 -b 或 -p 工程。${USAGE}`)
    process.exit(2)
    return
  }

  const tscBin = join(ROOT, 'node_modules/typescript/bin/tsc')
  if (!existsSync(tscBin)) {
    console.error(`typecheck: 找不到 TypeScript 编译器 ${tscBin}——先跑 pnpm install`)
    process.exit(1)
    return
  }

  lowerProcessPriority()

  // 先编受依赖包（如 packages/company-pack 的 .d.ts 声明），再并发检查各独立 --noEmit 工程。
  for (const dir of args.builds) {
    const res = await runTscAsync(tscBin, `-b ${dir}`, ['-b', dir], ROOT)
    if (res.output) process.stdout.write(res.output)
    if (res.status !== 0) {
      process.exit(res.status)
      return
    }
  }

  if (args.projects.length === 0) return

  const concurrency = args.serial
    ? 1
    : typecheckWorkerBudget({ explicit: args.concurrency })
  const outcomes = await runWithConcurrency(
    args.projects,
    concurrency,
    cfg => runTscAsync(tscBin, cfg, ['-p', cfg], ROOT),
  )

  let failedCode = 0
  for (const outcome of outcomes) {
    if (outcome.output) process.stdout.write(outcome.output)
    if (outcome.status !== 0 && failedCode === 0) failedCode = outcome.status
  }
  if (failedCode !== 0) process.exit(failedCode)
}

const entryArg = process.argv[1]
if (entryArg !== undefined && realpathSync(entryArg) === realpathSync(fileURLToPath(import.meta.url))) {
  await main()
}
