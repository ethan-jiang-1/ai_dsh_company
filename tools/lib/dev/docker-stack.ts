/**
 * Keyless helpers for `tools/deploy/stack.ts` (S4-local multi-seat Docker stack CLI).
 * Pure logic only: no child_process, network, or filesystem mutations live here.
 */
import { TEAM_COMPANY_ROLE_IDS, TEAM_DEFAULT_ROLES } from './team.ts'

export type DockerSeatRole = (typeof TEAM_COMPANY_ROLE_IDS)[number]

/** Canonical display/start order matching `tools/deploy/compose.yaml` ports 3181..3186. */
export const DOCKER_SEAT_ORDER: readonly DockerSeatRole[] = [
  'ceo', 'cfo', 'cmo', 'vp-eng', 'vp-sales', 'coo',
] as const

export const DOCKER_CORE_SEATS: readonly DockerSeatRole[] = TEAM_DEFAULT_ROLES
export const DEFAULT_DOCKER_ENV_REL = 'runtime/deploy/s4-local.env'
export const DEFAULT_DOCKER_COMPOSE_REL = 'tools/deploy/compose.yaml'

export type DockerStackAction = 'up' | 'down' | 'status' | 'urls'

export interface DockerStackOptions {
  readonly action: DockerStackAction
  readonly seats: readonly DockerSeatRole[]
  readonly envFile: string
  readonly build: boolean
  readonly showToken: boolean
  readonly dryRun: boolean
  readonly help: boolean
}

export interface SeatUrlRow {
  readonly role: DockerSeatRole
  readonly containerName: string
  readonly state: string
  readonly url?: string | undefined
}

const VALID_ROLE_SET = new Set<string>(TEAM_COMPANY_ROLE_IDS)
const VALID_ACTIONS = new Set<string>(['up', 'down', 'status', 'urls'])

export function readCliFlagValue(argv: readonly string[], index: number, flag: string, prefix = 'stack'): string {
  const value = argv[index + 1]
  if (value === undefined || value.trim() === '' || value.startsWith('--')) {
    throw new Error(`${prefix}: ${flag} requires a non-empty value`)
  }
  return value.trim()
}

export function consumeCommonSeatEnvFlag(
  argv: readonly string[],
  index: number,
  prefix = 'stack',
): { readonly kind: 'seats'; readonly value: readonly DockerSeatRole[] } | { readonly kind: 'env'; readonly value: string } | undefined {
  const arg = argv[index] ?? ''
  if (arg === '--seats') {
    return { kind: 'seats', value: parseSeatSelection(readCliFlagValue(argv, index, '--seats', prefix)) }
  }
  if (arg === '--env') {
    return { kind: 'env', value: readCliFlagValue(argv, index, '--env', prefix) }
  }
  return undefined
}

export function parseSeatSelection(raw: string): readonly DockerSeatRole[] {
  const normalized = raw.trim().toLowerCase()
  if (normalized === '') throw new Error('stack: --seats cannot be empty')
  if (normalized === 'all') return [...DOCKER_SEAT_ORDER]
  if (normalized === 'core') return [...DOCKER_CORE_SEATS]
  const out: DockerSeatRole[] = []
  const seen = new Set<string>()
  for (const part of normalized.split(',')) {
    const role = part.trim()
    if (role === '') throw new Error(`stack: invalid empty seat in --seats=${JSON.stringify(raw)}`)
    if (!VALID_ROLE_SET.has(role)) {
      throw new Error(`stack: unknown seat ${JSON.stringify(role)} (valid: ${DOCKER_SEAT_ORDER.join(', ')}, core, all)`)
    }
    if (!seen.has(role)) {
      seen.add(role)
      out.push(role as DockerSeatRole)
    }
  }
  if (out.length === 0) throw new Error('stack: --seats must select at least one seat')
  return out
}

export function parseDockerStackArgs(argv: readonly string[]): DockerStackOptions {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    return {
      action: 'status',
      seats: [...DOCKER_SEAT_ORDER],
      envFile: DEFAULT_DOCKER_ENV_REL,
      build: false,
      showToken: false,
      dryRun: false,
      help: true,
    }
  }
  const first = argv[0] ?? ''
  if (!VALID_ACTIONS.has(first)) {
    throw new Error(`stack: unknown action ${JSON.stringify(first)} (expected: up | down | status | urls)`)
  }
  const action = first as DockerStackAction
  let seats: readonly DockerSeatRole[] = [...DOCKER_SEAT_ORDER]
  let seatsExplicit = false
  let envFile = DEFAULT_DOCKER_ENV_REL
  let envExplicit = false
  let build = false
  let showToken = false
  let dryRun = false

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    const common = consumeCommonSeatEnvFlag(argv, i, 'stack')
    if (common !== undefined) {
      if (common.kind === 'seats') {
        seats = common.value
        seatsExplicit = true
      } else {
        envFile = common.value
        envExplicit = true
      }
      i += 1
    } else if (arg === '--build') {
      build = true
    } else if (arg === '--show-token') {
      showToken = true
    } else if (arg === '--dry-run') {
      dryRun = true
    } else {
      throw new Error(`stack: unknown argument ${JSON.stringify(arg)}`)
    }
  }

  if (seatsExplicit && action !== 'up' && action !== 'urls') {
    throw new Error(`stack: --seats is only supported for "up" and "urls", not "${action}"`)
  }
  if (envExplicit && action === 'urls') {
    throw new Error('stack: --env is not supported for "urls"')
  }
  if (build && action !== 'up') {
    throw new Error(`stack: --build is only supported for "up", not "${action}"`)
  }
  if (showToken && action !== 'urls') {
    throw new Error(`stack: --show-token is only supported for "urls", not "${action}"`)
  }
  if (dryRun && action !== 'up' && action !== 'down') {
    throw new Error(`stack: --dry-run is only supported for "up" and "down", not "${action}"`)
  }

  return { action, seats, envFile, build, showToken, dryRun, help: false }
}

export function seatContainerName(role: DockerSeatRole): string {
  return `company-s4-${role}`
}

export function resolveComposeUpServices(seats: readonly DockerSeatRole[]): readonly string[] {
  return ['hub', ...seats]
}

export function buildComposeCommandArgs(
  options: Pick<DockerStackOptions, 'action' | 'seats' | 'envFile' | 'build'>,
  composeFile = DEFAULT_DOCKER_COMPOSE_REL,
): readonly string[] {
  const base = ['compose', '--env-file', options.envFile, '-f', composeFile]
  if (options.action === 'up') {
    return [...base, 'up', '-d', ...(options.build ? ['--build'] : []), ...resolveComposeUpServices(options.seats)]
  }
  if (options.action === 'down') {
    // Never pass `-v`: keep all 13 persistent seat/hub volumes intact.
    return [...base, 'down']
  }
  return [...base, 'ps']
}

/** Parse `docker inspect -f '{{.State.Status}}\n{{.State.StartedAt}}'` output. */
export function parseContainerInspectState(stdout: string): { readonly state: string; readonly startedAt?: string | undefined } {
  const lines = stdout.split(/\r?\n/u).map(line => line.trim())
  const state = lines[0] === undefined || lines[0] === '' ? 'unknown' : lines[0]
  const rawStarted = lines[1]
  const startedAt = rawStarted !== undefined && rawStarted !== '' && !rawStarted.startsWith('0001-01-01')
    ? rawStarted
    : undefined
  return { state, startedAt }
}

/**
 * Compute a safe `docker logs --since` timestamp for the current container boot.
 * Subtracts 1s to avoid sub-second truncation while excluding logs from earlier container restarts.
 */
export function computeLogsSinceTimestamp(startedAt: string | undefined): string | undefined {
  if (startedAt === undefined || startedAt.trim() === '') return undefined
  const ms = Date.parse(startedAt)
  if (!Number.isFinite(ms)) return undefined
  return new Date(Math.max(0, ms - 1000)).toISOString()
}

/** Distinguish a missing container from a Docker daemon / permission failure (fail-closed). */
export function isContainerNotFoundStderr(stderr: string): boolean {
  return /no such (?:object|container)/iu.test(stderr)
}

/**
 * Extract the latest anchored `dsh web:` URL from a seat container's stdout logs.
 * Anchored to line start so arbitrary runtime/model log lines cannot hijack the launch URL.
 */
export function extractLatestSeatWebUrl(logs: string): string | undefined {
  let latest: string | undefined
  for (const rawLine of logs.split(/\r?\n/u)) {
    const match = /^dsh web:\s+(https?:\/\/[^\s"'<>]+)\s*$/u.exec(rawLine)
    const candidate = match?.[1]
    if (candidate === undefined || /[\x00-\x1f\x7f]/u.test(candidate)) continue
    latest = candidate
  }
  return latest
}

export function redactWebUrlToken(url: string): string {
  return url.replace(/([?&]token=)[^&\s#]+/giu, '$1<redacted>')
}

export function formatSeatUrlReport(rows: readonly SeatUrlRow[], options: { readonly showToken: boolean }): string {
  const lines: string[] = ['SEAT      CONTAINER            STATE    URL']
  for (const row of rows) {
    const displayUrl = row.url === undefined
      ? '-'
      : (options.showToken ? row.url : redactWebUrlToken(row.url))
    lines.push(
      `${row.role.padEnd(9)} ${row.containerName.padEnd(20)} ${row.state.padEnd(8)} ${displayUrl}`,
    )
  }
  if (!options.showToken) {
    lines.push('')
    lines.push('提示：默认已脱敏 ?token=；传入 --show-token 打印可直接打开的登录链接（仅输出到终端，不落盘）。')
  }
  return `${lines.join('\n')}\n`
}
