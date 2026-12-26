/**
 * Keyless helpers for tiered S4 Docker verification (`tools/deploy/verify-docker.ts`)
 * and non-blocking pre-push surface reminders (`checks/pre-push-surfaces.ts`).
 * Pure logic only: no child_process, network, or filesystem mutations live here.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { matchesAny } from '../core/asset-lanes.ts'

export const DEFAULT_DOCKER_IMAGE_TAG = 'dsh-company-s4:verify-check'
export const DEFAULT_CADDY_IMAGE = 'caddy:2.10'
export const DEFAULT_QUICK_TIMEOUT_SEC = 60
export const DEFAULT_FULL_TIMEOUT_SEC = 900
export const MAX_VERIFY_TIMEOUT_SEC = 1800

const SEAT_ENV_KEYS = ['CEO', 'CFO', 'CMO', 'VP_ENG', 'VP_SALES', 'COO'] as const

export const DOCKER_QUICK_SURFACE_GLOBS = [
  'tools/deploy/compose.yaml',
  'tools/deploy/cloud/compose.tls.yaml',
  'tools/deploy/cloud/Caddyfile',
] as const

export const DOCKER_FULL_SURFACE_GLOBS = [
  'tools/deploy/Dockerfile',
  '.dockerignore',
  'tools/deploy/hub-entry.ts',
  'tools/deploy/node-entry.ts',
  'tools/deploy/node-launch.sh',
  'tools/deploy/backup-local.sh',
  'tools/deploy/restore-local.sh',
  'tools/deploy/rotate-seat-tokens.ts',
  'tools/deploy/verify-docker.ts',
  'tools/deploy/verify-sandbox.ts',
  'tools/dev/hooks-install.mjs',
  'tools/dev/setup.ts',
  'tools/lib/core/client-bundle.ts',
  'tools/lib/core/cpu-budget.ts',
  'tools/lib/core/pin.ts',
  // BUG-911：容器入口的直接依赖（hub-entry/node-entry/verify-docker import）。
  'tools/lib/core/repository-layout.ts',
  'tools/lib/dev/team.ts',
  'tools/lib/dev/docker-verify.ts',
  'tools/lib/dev/materialize-deploy-runtime.ts',
  'tools/lib/release/vendor-artifacts.ts',
  'packages/company-pack/package.json',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig*.json',
  'vendor/**',
] as const

export type DockerImpactTier = 'none' | 'quick' | 'full'

export interface DockerImpact {
  readonly tier: DockerImpactTier
  readonly matched: readonly string[]
  readonly recommendedCommand: string | undefined
}

export function classifyDockerImpact(paths: readonly string[]): DockerImpact {
  const fullHits = paths.filter(path => matchesAny(DOCKER_FULL_SURFACE_GLOBS, path))
  if (fullHits.length > 0) {
    return {
      tier: 'full',
      matched: fullHits,
      recommendedCommand: 'pnpm exec tsx tools/deploy/verify-docker.ts',
    }
  }
  const quickHits = paths.filter(path => matchesAny(DOCKER_QUICK_SURFACE_GLOBS, path))
  if (quickHits.length > 0) {
    return {
      tier: 'quick',
      matched: quickHits,
      recommendedCommand: 'pnpm exec tsx tools/deploy/verify-docker.ts --quick',
    }
  }
  return {
    tier: 'none',
    matched: [],
    recommendedCommand: undefined,
  }
}

export type DockerVerifyMode = 'quick' | 'full'

export interface DockerVerifyOptions {
  readonly mode: DockerVerifyMode
  readonly noCache: boolean
  readonly keepImage: boolean
  readonly tag: string
  readonly caddyImage: string
  readonly timeoutSec: number
  readonly help: boolean
}

function readNextValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1]
  if (value === undefined || value.trim() === '' || value.startsWith('--')) {
    throw new Error(`verify-docker: ${flag} requires a non-empty value`)
  }
  return value.trim()
}

export function parseDockerVerifyArgs(argv: readonly string[]): DockerVerifyOptions {
  let mode: DockerVerifyMode = 'full'
  let modeExplicit: DockerVerifyMode | undefined
  let noCache = false
  let keepImage = false
  let tag = DEFAULT_DOCKER_IMAGE_TAG
  let caddyImage = DEFAULT_CADDY_IMAGE
  let timeoutSec: number | undefined
  let help = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--help' || arg === '-h') {
      help = true
    } else if (arg === '--quick') {
      if (modeExplicit === 'full') throw new Error('verify-docker: --quick and --full are mutually exclusive')
      mode = 'quick'
      modeExplicit = 'quick'
    } else if (arg === '--full') {
      if (modeExplicit === 'quick') throw new Error('verify-docker: --quick and --full are mutually exclusive')
      mode = 'full'
      modeExplicit = 'full'
    } else if (arg === '--no-cache') {
      noCache = true
    } else if (arg === '--keep-image') {
      keepImage = true
    } else if (arg === '--tag') {
      tag = readNextValue(argv, i, '--tag')
      i += 1
    } else if (arg === '--caddy-image') {
      caddyImage = readNextValue(argv, i, '--caddy-image')
      i += 1
    } else if (arg === '--timeout-sec') {
      const raw = readNextValue(argv, i, '--timeout-sec')
      const parsed = Number(raw)
      if (!Number.isInteger(parsed) || parsed < 10 || parsed > MAX_VERIFY_TIMEOUT_SEC) {
        throw new Error(`verify-docker: --timeout-sec must be an integer in [10, ${String(MAX_VERIFY_TIMEOUT_SEC)}]`)
      }
      timeoutSec = parsed
      i += 1
    } else {
      throw new Error(`verify-docker: unknown argument ${JSON.stringify(arg)}`)
    }
  }

  if (mode === 'quick' && noCache) {
    throw new Error('verify-docker: --no-cache cannot be combined with --quick')
  }
  const resolvedTimeout = timeoutSec ?? (mode === 'quick' ? DEFAULT_QUICK_TIMEOUT_SEC : DEFAULT_FULL_TIMEOUT_SEC)
  return {
    mode,
    noCache,
    keepImage,
    tag,
    caddyImage,
    timeoutSec: resolvedTimeout,
    help,
  }
}

export function caddyValidateEnvPairs(): readonly (readonly [string, string])[] {
  const pairs: Array<readonly [string, string]> = [['DSH_ACME_EMAIL', 'ops@example.com']]
  for (const key of SEAT_ENV_KEYS) {
    const sub = key.toLowerCase().replaceAll('_', '-')
    pairs.push([`DSH_${key}_DOMAIN`, `${sub}.example.com`])
  }
  return pairs
}

/** Deterministic non-secret placeholder env for `docker compose config --quiet`. */
export function dummyComposeEnvText(): string {
  const lines = [
    'DSH_HUB_COMPANY_ID=co-verify-placeholder',
    'DSH_HUB_ADMIN_TOKEN=placeholder-admin',
  ]
  for (const key of SEAT_ENV_KEYS) {
    const lower = key.toLowerCase().replaceAll('_', '-')
    lines.push(`DSH_HUB_TOKEN_${key}=placeholder-hub-${lower}`)
    lines.push(`DSH_NODE_TOKEN_${key}=placeholder-node-${lower}`)
  }
  for (const [name, value] of caddyValidateEnvPairs()) {
    lines.push(`${name}=${value}`)
  }
  return `${lines.join('\n')}\n`
}

/** Extract `/?token=...` from `node-entry.ts` startup logs without logging the secret value. */
export function parseWebTokenPath(logs: string): string | undefined {
  const match = /https?:\/\/127\.0\.0\.1(?::\d+)?\/(\?token=[^\s]+)/u.exec(logs)
  return match === null ? undefined : `/${match[1] ?? ''}`
}

export function buildDockerSubprocessEnv(
  baseEnv: NodeJS.ProcessEnv,
  fallbackConfigDir?: string,
  options?: { readonly platform?: NodeJS.Platform; readonly hasSocket?: (socketPath: string) => boolean },
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...baseEnv }
  if (fallbackConfigDir !== undefined && fallbackConfigDir.trim() !== '' && (env.DOCKER_CONFIG ?? '').trim() === '') {
    env.DOCKER_CONFIG = fallbackConfigDir
  }
  const platform = options?.platform ?? process.platform
  const hasSocket = options?.hasSocket ?? existsSync
  const home = env.HOME
  if (platform === 'darwin' && (env.DOCKER_HOST ?? '').trim() === '' && home !== undefined && home !== '') {
    const desktopSock = join(home, '.docker', 'run', 'docker.sock')
    if (hasSocket(desktopSock)) env.DOCKER_HOST = `unix://${desktopSock}`
  }
  return env
}

/**
 * BUG-880：容器产物断言脚本（verify-docker 的 artifactCheck）。`||` 必须包在分组 `( ... )` 里，
 * 否则 POSIX sh 的 `&&`/`||` 同优先级左结合会把前面所有 `test -s` 短路掉（bwrap 恒存在 → 假 PASS）。
 */
export const CONTAINER_ARTIFACT_CHECK_SCRIPT = [
  'set -e',
  'test -s /app/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js',
  'test -n "$(find /app/dsh -path "*/dsh-web-frontend/dist/index.html" -size +0c)"',
  'test -s /app/packages/company-pack/lib/index.js',
  'test -s /app/packages/company-pack/lib/client.js',
  'test -n "$(find /app/dsh -name system.node)"',
  '( test -n "$(find /app/dsh -name landlock-run -type f -perm -u+x)" || command -v bwrap >/dev/null )',
  'test ! -e /app/node_modules/tsx',
  'test ! -e /app/node_modules/esbuild',
  'node tools/deploy/verify-sandbox.ts',
].join(' && ')
