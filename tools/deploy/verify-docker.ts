#!/usr/bin/env node
// 状态：常驻（S4 Docker 分档验收：--quick 配置校验 / 默认增量构建+冒烟 / --no-cache 冷建认证）
// 何时跑：改动命中 Dockerfile/.dockerignore/compose/Caddyfile/容器入口/setup/锁文件/vendor pin 或发版收口时按需跑；不进 pnpm test 与 pre-push。
/**
 * Tiered S4 Docker verifier (single entry, strict wall-clock budget, isolated cleanup).
 * - `--quick` (Tier 1, ~2s): base + cloud `docker compose config --quiet` and Caddy `validate` + `adapt`.
 * - Default (Tier 2 incremental, ~20s on cache hit): Tier 1 + cached `docker build` + artifact check + ephemeral Hub/CEO smoke.
 * - `--no-cache` (Tier 2 cold): forces a clean uncached Linux build (used by weekly CI / Dockerfile / pin upgrades).
 */
import { spawnSync, type SpawnSyncOptions } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import {
  buildDockerSubprocessEnv,
  caddyValidateEnvPairs,
  dummyComposeEnvText,
  parseDockerVerifyArgs,
  parseWebTokenPath,
  type DockerVerifyOptions,
} from '../lib/dev/docker-verify.ts'

const USAGE = [
  '用法：pnpm exec tsx tools/deploy/verify-docker.ts [--quick|--full] [--no-cache] [--keep-image]',
  '      [--tag <name>] [--caddy-image <name>] [--timeout-sec <10..1800>]',
  '默认 --full：先跑 Tier 1（compose config + Caddyfile 校验），再跑分层镜像构建、setup --check 与临时 Hub/CEO Web UI 冒烟。',
].join('\n')

function formatElapsed(startMs: number): string {
  return `${((Date.now() - startMs) / 1000).toFixed(1)}s`
}

function makeDeadline(timeoutSec: number): () => number {
  const deadlineMs = Date.now() + timeoutSec * 1000
  return () => {
    const left = deadlineMs - Date.now()
    if (left <= 0) {
      throw new Error(`verify-docker: wall-clock budget exceeded (${String(timeoutSec)}s)`)
    }
    return left
  }
}

function runDocker(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  remainingMs: () => number,
  options: { readonly inherit?: boolean; readonly label: string; readonly stepTimeoutMs?: number },
): string {
  const timeout = Math.min(remainingMs(), options.stepTimeoutMs ?? remainingMs())
  const spawnOptions: SpawnSyncOptions = {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    timeout,
    stdio: options.inherit === true ? 'inherit' : 'pipe',
  }
  const result = spawnSync('docker', args, spawnOptions)
  if (result.error !== undefined) {
    throw new Error(`verify-docker: ${options.label} failed to run docker: ${result.error.message}`)
  }
  if (result.status !== 0) {
    const stderr = typeof result.stderr === 'string' ? result.stderr.trim() : ''
    const suffix = stderr === '' ? '' : `\n${stderr}`
    throw new Error(`verify-docker: ${options.label} exited ${String(result.status)}${suffix}`)
  }
  return typeof result.stdout === 'string' ? result.stdout : ''
}

function runTier1Quick(
  options: DockerVerifyOptions,
  env: NodeJS.ProcessEnv,
  tmpDir: string,
  remainingMs: () => number,
): void {
  const envFile = join(tmpDir, 'compose.verify.env')
  writeFileSync(envFile, dummyComposeEnvText(), { mode: 0o600 })

  const tBase = Date.now()
  runDocker(
    ['compose', '--env-file', envFile, '-f', 'tools/deploy/compose.yaml', 'config', '--quiet'],
    env,
    remainingMs,
    { label: 'base compose config' },
  )
  console.log(`verify-docker: PASS base compose config (${formatElapsed(tBase)})`)

  const tCloud = Date.now()
  runDocker(
    [
      'compose', '--env-file', envFile,
      '-f', 'tools/deploy/compose.yaml',
      '-f', 'tools/deploy/cloud/compose.tls.yaml',
      'config', '--quiet',
    ],
    env,
    remainingMs,
    { label: 'cloud compose config' },
  )
  console.log(`verify-docker: PASS cloud compose config (${formatElapsed(tCloud)})`)

  const tCaddy = Date.now()
  const caddyEnvArgs = caddyValidateEnvPairs().flatMap(([name, value]) => ['-e', `${name}=${value}`])
  const caddyOut = runDocker(
    [
      'run', '--rm',
      ...caddyEnvArgs,
      '-v', `${join(ROOT, 'tools/deploy/cloud/Caddyfile')}:/etc/caddy/Caddyfile:ro`,
      options.caddyImage,
      'sh', '-c', 'caddy validate --config /etc/caddy/Caddyfile && caddy adapt --config /etc/caddy/Caddyfile',
    ],
    env,
    remainingMs,
    { label: 'caddy validate/adapt' },
  )
  if (!caddyOut.includes('Valid configuration')) {
    throw new Error('verify-docker: caddy validate output missing "Valid configuration"')
  }
  if (!caddyOut.includes('Strict-Transport-Security') || !caddyOut.includes('Set-Cookie') || !caddyOut.includes('; Secure')) {
    throw new Error('verify-docker: caddy adapt output missing HSTS or Set-Cookie ; Secure rewrite handlers')
  }
  console.log(`verify-docker: PASS caddy validate + adapt (${formatElapsed(tCaddy)})`)
}

function waitForHubHealth(
  hubName: string,
  env: NodeJS.ProcessEnv,
  remainingMs: () => number,
): void {
  const probeCode = [
    'const attempt = async (left) => {',
    '  try {',
    '    const r = await fetch("http://127.0.0.1:3000/health");',
    '    if (r.status === 200) process.exit(0);',
    '  } catch {}',
    '  if (left <= 1) process.exit(1);',
    '  setTimeout(() => { void attempt(left - 1); }, 500);',
    '};',
    'void attempt(60);',
  ].join('\n')
  runDocker(['exec', hubName, 'node', '-e', probeCode], env, remainingMs, {
    label: 'hub /health probe',
    stepTimeoutMs: 45_000,
  })
}

async function waitForCeoTokenPath(
  ceoName: string,
  env: NodeJS.ProcessEnv,
  remainingMs: () => number,
): Promise<string> {
  const deadline = Date.now() + Math.min(remainingMs(), 90_000)
  while (Date.now() < deadline) {
    const logTimeout = Math.min(remainingMs(), 10_000)
    const res = spawnSync('docker', ['logs', ceoName], { cwd: ROOT, env, encoding: 'utf8', timeout: logTimeout })
    const combined = `${typeof res.stdout === 'string' ? res.stdout : ''}\n${typeof res.stderr === 'string' ? res.stderr : ''}`
    const tokenPath = parseWebTokenPath(combined)
    if (tokenPath !== undefined) return tokenPath
    if (res.status !== 0) {
      throw new Error(`verify-docker: CEO container ${ceoName} stopped before becoming ready (docker logs exit ${String(res.status)})`)
    }
    const inspect = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', ceoName], {
      cwd: ROOT,
      env,
      encoding: 'utf8',
      timeout: Math.min(remainingMs(), 5_000),
    })
    if (inspect.status !== 0 || inspect.stdout.trim() !== 'true') {
      throw new Error(`verify-docker: CEO container ${ceoName} exited before printing web URL`)
    }
    await new Promise<void>((resolveWait) => { setTimeout(resolveWait, 500) })
  }
  throw new Error(`verify-docker: timed out waiting for CEO web URL in ${ceoName} logs`)
}

async function verifyCeoWebUi(mappedPort: string, tokenPath: string, remainingMs: () => number): Promise<void> {
  const baseUrl = `http://127.0.0.1:${mappedPort}`
  const fetchSignal = (): AbortSignal => AbortSignal.timeout(Math.min(remainingMs(), 15_000))

  const unauth = await fetch(`${baseUrl}/`, { signal: fetchSignal() })
  if (unauth.status !== 401) {
    throw new Error(`verify-docker: expected unauthenticated / to return 401, got ${String(unauth.status)}`)
  }

  const auth = await fetch(`${baseUrl}${tokenPath}`, { redirect: 'manual', signal: fetchSignal() })
  const cookies = auth.headers.getSetCookie()
  const cookieHeader = cookies.map(cookie => cookie.split(';')[0] ?? '').filter(Boolean).join('; ')
  if (auth.status !== 303 || cookieHeader === '') {
    throw new Error(
      `verify-docker: expected token exchange 303 with Set-Cookie, got ${String(auth.status)} (cookies=${String(cookies.length)})`,
    )
  }

  const root = await fetch(`${baseUrl}/`, { headers: { Cookie: cookieHeader }, signal: fetchSignal() })
  const contentType = root.headers.get('content-type') ?? ''
  const html = await root.text()
  if (root.status !== 200 || !contentType.includes('text/html')) {
    throw new Error(`verify-docker: expected authenticated / 200 text/html, got ${String(root.status)} ${contentType}`)
  }
  if (!html.includes('<title>DSH 梦之队</title>') || !html.includes('id="root"') || !html.includes('<script')) {
    throw new Error('verify-docker: authenticated / HTML missing expected Web UI markers')
  }
}

function bestEffortCleanup(args: readonly string[], env: NodeJS.ProcessEnv): void {
  spawnSync('docker', args, { cwd: ROOT, env, stdio: 'ignore', timeout: 30_000 })
}

async function runTier2Full(
  options: DockerVerifyOptions,
  env: NodeJS.ProcessEnv,
  remainingMs: () => number,
): Promise<void> {
  const id = randomBytes(4).toString('hex')
  const netName = `dsh-verify-${id}-net`
  const hubName = `dsh-verify-${id}-hub`
  const ceoName = `dsh-verify-${id}-ceo`
  const adminToken = randomBytes(16).toString('hex')
  const hubToken = randomBytes(16).toString('hex')
  const nodeToken = randomBytes(16).toString('hex')
  let imageBuilt = false

  try {
    const tBuild = Date.now()
    const buildArgs = [
      'build', '--progress=plain',
      ...(options.noCache ? ['--no-cache'] : []),
      '-f', 'tools/deploy/Dockerfile',
      '-t', options.tag,
      '.',
    ]
    runDocker(buildArgs, env, remainingMs, { label: 'docker build', inherit: true })
    imageBuilt = true
    console.log(`verify-docker: PASS docker build ${options.tag} (${formatElapsed(tBuild)})`)

    const tArtifacts = Date.now()
    const artifactCheck = [
      'set -e',
      'test -s /app/vendor/dsh/apps/web/dist/index.html',
      'test -s /app/vendor/dsh/apps/cli/lib/bin.js',
      'test -s /app/packages/company-pack/lib/index.js',
      'test -s /app/packages/company-pack/lib/client.js',
      'test -n "$(find /app/vendor/dsh/native/system/packages -name system.node)"',
      'test -n "$(find /app/vendor/dsh/native/system/packages -name landlock-run -type f -perm -u+x)" || command -v bwrap >/dev/null',
      'node --import tsx/esm tools/deploy/verify-sandbox.mjs',
      'pnpm exec tsx tools/dev/setup.ts --check',
    ].join(' && ')
    runDocker(['run', '--rm', '--entrypoint', 'sh', options.tag, '-c', artifactCheck], env, remainingMs, {
      label: 'container artifact check',
    })
    console.log(`verify-docker: PASS container artifacts & setup --check (${formatElapsed(tArtifacts)})`)

    const tSmoke = Date.now()
    runDocker(['network', 'create', netName], env, remainingMs, { label: 'create smoke network' })
    runDocker(
      [
        'run', '-d', '--rm',
        '--network', netName,
        '--name', hubName,
        '-e', 'DSH_HUB_COMPANY_ID=co-verify',
        '-e', `DSH_HUB_ADMIN_TOKEN=${adminToken}`,
        '-e', 'DSH_HUB_SEAT_ROLES=ceo',
        '-e', `DSH_HUB_TOKEN_CEO=${hubToken}`,
        '-e', 'DSH_HUB_HOST=0.0.0.0',
        '-e', 'DSH_HUB_PORT=3000',
        '-e', 'DSH_HUB_DB=/tmp/hub.sqlite',
        options.tag,
        'node', '--import', 'tsx/esm', 'tools/deploy/hub-entry.ts',
      ],
      env,
      remainingMs,
      { label: 'start smoke hub' },
    )
    runDocker(
      [
        'run', '-d', '--rm',
        '--network', netName,
        '--name', ceoName,
        '-p', '127.0.0.1::3000',
        '-e', 'DSH_NODE_ROLE=ceo',
        '-e', 'DSH_HOME=/tmp/home',
        '-e', 'DSH_COMPANY_HOME=/tmp/workspace',
        '-e', `DSH_NODE_HUB_URL=http://${hubName}:3000`,
        '-e', 'DSH_NODE_HUB_COMPANY_ID=co-verify',
        '-e', `DSH_NODE_HUB_TOKEN=${hubToken}`,
        '-e', `DSH_NODE_TOKEN=${nodeToken}`,
        '-e', `DSH_NODE_SEATS={"ceo":{"url":"http://${ceoName}:3000"}}`,
        '-e', 'DSH_NODE_PORT=3000',
        '-e', 'DSH_NODE_PUBLIC_URL=http://127.0.0.1:3000',
        '-e', `DSH_NODE_TRUSTED_HOSTS=127.0.0.1:3000,localhost:3000,${ceoName}:3000`,
        options.tag,
      ],
      env,
      remainingMs,
      { label: 'start smoke ceo' },
    )

    waitForHubHealth(hubName, env, remainingMs)
    const tokenPath = await waitForCeoTokenPath(ceoName, env, remainingMs)
    const mapped = runDocker(['port', ceoName, '3000/tcp'], env, remainingMs, { label: 'read ceo mapped port' }).trim()
    const portMatch = /:(\d+)$/u.exec(mapped.split('\n')[0] ?? '')
    const mappedPort = portMatch?.[1]
    if (mappedPort === undefined) throw new Error(`verify-docker: could not parse mapped port from ${JSON.stringify(mapped)}`)
    await verifyCeoWebUi(mappedPort, tokenPath, remainingMs)
    console.log(`verify-docker: PASS hub /health + ceo Web UI 200 smoke (${formatElapsed(tSmoke)})`)
  } finally {
    bestEffortCleanup(['rm', '-f', ceoName, hubName], env)
    bestEffortCleanup(['network', 'rm', netName], env)
    if (imageBuilt && !options.keepImage) {
      bestEffortCleanup(['rmi', options.tag], env)
    }
  }
}

async function main(): Promise<void> {
  const options = parseDockerVerifyArgs(process.argv.slice(2))
  if (options.help) {
    console.log(USAGE)
    return
  }
  const started = Date.now()
  const remainingMs = makeDeadline(options.timeoutSec)
  const tmpDir = mkdtempSync(join(tmpdir(), 'dsh-docker-verify-'))
  const env = buildDockerSubprocessEnv(process.env)
  try {
    const info = runDocker(
      ['info', '--format', '{{.ServerVersion}} {{.OSType}}/{{.Architecture}}'],
      env,
      remainingMs,
      { label: 'docker info (is Docker daemon running?)', stepTimeoutMs: 15_000 },
    ).trim()
    console.log(`verify-docker: daemon ${info} mode=${options.mode}${options.noCache ? ' no-cache' : ''} budget=${String(options.timeoutSec)}s`)
    runTier1Quick(options, env, tmpDir, remainingMs)
    if (options.mode === 'full') {
      await runTier2Full(options, env, remainingMs)
    }
    console.log(`verify-docker: ALL PASS (${options.mode}, ${formatElapsed(started)})`)
  } finally {
    rmSync(tmpDir, { recursive: true, force: true })
  }
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
