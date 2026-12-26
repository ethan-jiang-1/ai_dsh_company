#!/usr/bin/env node
// 状态：常驻（S4-local 多席位 Docker 栈启停、状态与席位 URL 汇总入口）
// 何时跑：本地按需启停全部或子集席位（如 `--seats ceo,cfo` / `--seats core`）、查栈状态或汇总各席位 Web URL 时按需跑；不进 pnpm test 与 pre-push。
/**
 * Thin operator CLI for the S4-local multi-seat Docker stack.
 * Supports starting a subset of seats (`--seats ceo,cfo` or `--seats core`) or all 6 seats,
 * checking status, stopping without touching persistent volumes, and printing the latest
 * per-seat Web UI URLs (token-redacted by default; pass `--show-token` to display live URLs).
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { buildDockerSubprocessEnv } from '../lib/dev/docker-verify.ts'
import {
  DEFAULT_DOCKER_COMPOSE_REL,
  buildComposeCommandArgs,
  computeLogsSinceTimestamp,
  extractLatestSeatWebUrl,
  formatSeatUrlReport,
  isContainerNotFoundStderr,
  parseContainerInspectState,
  parseDockerStackArgs,
  seatContainerName,
  type SeatUrlRow,
} from '../lib/dev/docker-stack.ts'

const USAGE = [
  '用法：pnpm exec tsx tools/deploy/stack.ts <up|down|status|urls> [选项]',
  '',
  '子命令：',
  '  up      [--seats all|core|ceo,cfo,...] [--build] [--env <file>] [--dry-run]',
  '          启动 Hub + 选定席位容器（core = ceo,cfo,cmo；默认 all = 六席）',
  '  urls    [--seats all|core|ceo,cfo,...] [--show-token]',
  '          汇总运行中席位最新的 dsh web URL（默认脱敏 token；--show-token 打印可点击链接）',
  '  status  [--env <file>]        查看 compose 栈容器与端口状态',
  '  down    [--env <file>] [--dry-run] 停止并移除容器（保留全部 13 个命名数据卷）',
].join('\n')

interface DockerPipeResult {
  readonly status: number
  readonly stdout: string
  readonly stderr: string
}

function runDockerPipe(args: readonly string[], env: NodeJS.ProcessEnv): DockerPipeResult {
  const result = spawnSync('docker', args, {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    timeout: 30_000,
    maxBuffer: 32 * 1024 * 1024,
  })
  if (result.error !== undefined) {
    throw new Error(`stack: failed to run docker: ${result.error.message}`)
  }
  return {
    status: result.status ?? 1,
    stdout: typeof result.stdout === 'string' ? result.stdout : '',
    stderr: typeof result.stderr === 'string' ? result.stderr : '',
  }
}

function runDockerInherit(args: readonly string[], env: NodeJS.ProcessEnv): void {
  const result = spawnSync('docker', args, { cwd: ROOT, env, stdio: 'inherit' })
  if (result.error !== undefined) {
    throw new Error(`stack: failed to run docker: ${result.error.message}`)
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

function main(): void {
  const options = parseDockerStackArgs(process.argv.slice(2))
  if (options.help) {
    console.log(USAGE)
    return
  }
  const env = buildDockerSubprocessEnv(process.env)

  if (options.action === 'urls') {
    const rows: SeatUrlRow[] = options.seats.map((role) => {
      const containerName = seatContainerName(role)
      const inspect = runDockerPipe(['inspect', '-f', '{{.State.Status}}\n{{.State.StartedAt}}', containerName], env)
      if (inspect.status !== 0) {
        if (isContainerNotFoundStderr(inspect.stderr)) {
          return { role, containerName, state: 'absent' }
        }
        const detail = inspect.stderr.trim() || `exit ${String(inspect.status)}`
        throw new Error(`stack: docker inspect failed for ${containerName}: ${detail}`)
      }
      const { state, startedAt } = parseContainerInspectState(inspect.stdout)
      if (state !== 'running') {
        return { role, containerName, state }
      }
      const since = computeLogsSinceTimestamp(startedAt)
      const logArgs = since === undefined ? ['logs', containerName] : ['logs', '--since', since, containerName]
      const logs = runDockerPipe(logArgs, env)
      if (logs.status !== 0) {
        const detail = logs.stderr.trim() || `exit ${String(logs.status)}`
        throw new Error(`stack: docker logs failed for ${containerName}: ${detail}`)
      }
      // `dsh web:` is written to stdout on process startup; only read stdout so stderr never hijacks ordering.
      const url = extractLatestSeatWebUrl(logs.stdout)
      return { role, containerName, state, url }
    })
    process.stdout.write(formatSeatUrlReport(rows, { showToken: options.showToken }))
    return
  }

  const envPath = resolve(ROOT, options.envFile)
  if (!existsSync(envPath)) {
    throw new Error(
      `stack: missing env file: ${options.envFile}\n`
      + 'Run `pnpm exec tsx tools/deploy/prepare-env.ts` first to generate it.',
    )
  }

  const composeArgs = buildComposeCommandArgs(
    { ...options, envFile: envPath },
    resolve(ROOT, DEFAULT_DOCKER_COMPOSE_REL),
  )
  if (options.dryRun) {
    console.log(`dry-run: docker ${composeArgs.join(' ')}`)
    return
  }
  runDockerInherit(composeArgs, env)
}

try {
  main()
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
