/**
 * Pure helpers for `tools/sim/deploy/run.ts` (multi-container deployment simulation suite).
 * Lives in `tools/lib/` so `tests/tools/deploy-sim.spec.ts` can import it under the keyless
 * layering guard (`tests/repo/structure/layering.spec.ts`).
 * No child_process, network, or filesystem mutations live here.
 */
import {
  DEFAULT_DOCKER_ENV_REL,
  DOCKER_CORE_SEATS,
  parseSeatSelection,
  type DockerSeatRole,
} from './docker-stack.ts'

export interface DeploySimOptions {
  readonly seats: readonly DockerSeatRole[]
  readonly envFile: string
  readonly build: boolean
  readonly liveLlm: boolean
  readonly nonce?: string
  readonly manifestPath?: string
  readonly help: boolean
}

export interface DeploySimMountCoord {
  readonly name: string
  readonly destination: string
}

export interface DeploySimContainerCoord {
  readonly name: string
  readonly role: 'hub' | DockerSeatRole
  readonly containerId: string
  readonly ipAddress: string
  readonly mounts: readonly DeploySimMountCoord[]
}

export interface DeploySimLiveLlmCoord {
  readonly ceoContainer: string
  readonly ceoSessionId: string
  readonly ceoSessionPath: string
  readonly hubConsultId?: string
  readonly cfoContainer: string
  readonly cfoDutySessionPath?: string
  readonly cfoInboxPath: string
}

export interface DeploySimTraceManifestInput {
  readonly nonce: string
  readonly startedAt: string
  readonly finishedAt: string
  readonly gitHead: string
  readonly imageTag: string
  readonly imageId: string
  readonly seats: readonly DockerSeatRole[]
  readonly containers: readonly DeploySimContainerCoord[]
  readonly hub: {
    readonly container: string
    readonly dbPath: string
    readonly noticeTag: string
    readonly threadKey: string
    readonly simSlug: string
  }
  readonly liveLlm?: DeploySimLiveLlmCoord
}

export interface DeploySimTraceManifest extends DeploySimTraceManifestInput {
  readonly schemaVersion: 1
}

const SIM_NONCE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{3,63}$/u

export function validateSimNonce(raw: string): string {
  const trimmed = raw.trim()
  if (!SIM_NONCE_PATTERN.test(trimmed)) {
    throw new Error(
      `deploy_sim: invalid --nonce ${JSON.stringify(raw)} (expected 4-64 chars starting with [a-zA-Z0-9], body [a-zA-Z0-9_-])`,
    )
  }
  return trimmed
}

export function buildDeploySimTraceManifest(input: DeploySimTraceManifestInput): DeploySimTraceManifest {
  const nonce = validateSimNonce(input.nonce)
  const hub = {
    container: input.hub.container,
    dbPath: input.hub.dbPath,
    noticeTag: input.hub.noticeTag,
    threadKey: input.hub.threadKey,
    simSlug: input.hub.simSlug,
  }
  const liveLlm: DeploySimLiveLlmCoord | undefined = input.liveLlm === undefined
    ? undefined
    : {
      ceoContainer: input.liveLlm.ceoContainer,
      ceoSessionId: input.liveLlm.ceoSessionId,
      ceoSessionPath: input.liveLlm.ceoSessionPath,
      ...(input.liveLlm.hubConsultId === undefined ? {} : { hubConsultId: input.liveLlm.hubConsultId }),
      cfoContainer: input.liveLlm.cfoContainer,
      ...(input.liveLlm.cfoDutySessionPath === undefined ? {} : { cfoDutySessionPath: input.liveLlm.cfoDutySessionPath }),
      cfoInboxPath: input.liveLlm.cfoInboxPath,
    }
  return {
    schemaVersion: 1,
    nonce,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    gitHead: input.gitHead,
    imageTag: input.imageTag,
    imageId: input.imageId,
    seats: [...input.seats],
    containers: input.containers.map(container => ({
      name: container.name,
      role: container.role,
      containerId: container.containerId,
      ipAddress: container.ipAddress,
      mounts: container.mounts.map(mount => ({ name: mount.name, destination: mount.destination })),
    })),
    hub,
    ...(liveLlm === undefined ? {} : { liveLlm }),
  }
}

export interface SeatMountPair {
  readonly role: DockerSeatRole
  readonly homeSource: string
  readonly workspaceSource: string
}

export interface SimSuiteResult {
  readonly name: string
  readonly passed: boolean
  readonly elapsedSec: number
  readonly detail: string
}

function readNextValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1]
  if (value === undefined || value.trim() === '' || value.startsWith('--')) {
    throw new Error(`deploy_sim: ${flag} requires a non-empty value`)
  }
  return value.trim()
}

export function parseDeploySimArgs(argv: readonly string[]): DeploySimOptions {
  if (argv.includes('--help') || argv.includes('-h')) {
    return {
      seats: [...DOCKER_CORE_SEATS],
      envFile: DEFAULT_DOCKER_ENV_REL,
      build: false,
      liveLlm: false,
      help: true,
    }
  }
  let seats: readonly DockerSeatRole[] = [...DOCKER_CORE_SEATS]
  let envFile = DEFAULT_DOCKER_ENV_REL
  let build = false
  let liveLlm = false
  let nonce: string | undefined
  let manifestPath: string | undefined

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--seats') {
      seats = parseSeatSelection(readNextValue(argv, i, '--seats'))
      i += 1
    } else if (arg === '--env') {
      envFile = readNextValue(argv, i, '--env')
      i += 1
    } else if (arg === '--build') {
      build = true
    } else if (arg === '--live-llm') {
      liveLlm = true
    } else if (arg === '--nonce') {
      nonce = validateSimNonce(readNextValue(argv, i, '--nonce'))
      i += 1
    } else if (arg === '--manifest') {
      manifestPath = readNextValue(argv, i, '--manifest')
      i += 1
    } else {
      throw new Error(`deploy_sim: unknown argument ${JSON.stringify(arg)}`)
    }
  }

  if (!seats.includes('ceo') || !seats.includes('cfo')) {
    throw new Error('deploy_sim: --seats must include both "ceo" and "cfo" for cross-seat collaboration proof')
  }
  return {
    seats,
    envFile,
    build,
    liveLlm,
    ...(nonce === undefined ? {} : { nonce }),
    ...(manifestPath === undefined ? {} : { manifestPath }),
    help: false,
  }
}

export function assertDistinctSeatVolumes(mounts: readonly SeatMountPair[]): void {
  if (mounts.length < 2) {
    throw new Error('deploy_sim: need at least two seat containers to prove isolation')
  }
  const seen = new Map<string, string>()
  for (const row of mounts) {
    for (const [kind, source] of [['home', row.homeSource], ['workspace', row.workspaceSource]] as const) {
      const trimmed = source.trim()
      if (trimmed === '') {
        throw new Error(`deploy_sim: seat ${row.role} missing ${kind} volume mount`)
      }
      const existing = seen.get(trimmed)
      if (existing !== undefined) {
        throw new Error(`deploy_sim: volume collision on ${trimmed} between ${existing} and ${row.role}/${kind}`)
      }
      seen.set(trimmed, `${row.role}/${kind}`)
    }
  }
}

export function validateSeatCollaborationConfig(
  role: DockerSeatRole,
  rawJson: string,
  expectedCompanyId: string,
): void {
  const parsed = JSON.parse(rawJson) as {
    readonly enabled?: unknown
    readonly self?: unknown
    readonly hub?: { readonly companyId?: unknown; readonly url?: unknown }
    readonly seats?: Record<string, { readonly mode?: unknown }>
  }
  if (parsed.enabled !== true) {
    throw new Error(`deploy_sim: ${role} collaboration.json enabled !== true`)
  }
  if (parsed.self !== role) {
    throw new Error(`deploy_sim: ${role} collaboration.json self=${String(parsed.self)}`)
  }
  if (parsed.hub?.companyId !== expectedCompanyId) {
    throw new Error(`deploy_sim: ${role} companyId mismatch: ${String(parsed.hub?.companyId)} !== ${expectedCompanyId}`)
  }
  const seats = parsed.seats ?? {}
  if (Object.keys(seats).length === 0) {
    throw new Error(`deploy_sim: ${role} collaboration.json has empty peer seats`)
  }
  if (role in seats) {
    throw new Error(`deploy_sim: ${role} collaboration.json unexpectedly lists self in remote peers`)
  }
  for (const [peer, entry] of Object.entries(seats)) {
    const mode = (entry as { readonly mode?: unknown } | undefined)?.mode
    if (mode !== 'remote') {
      throw new Error(`deploy_sim: ${role} peer ${peer} mode=${String(mode)} (expected remote)`)
    }
  }
}

export function formatDeploySimSummary(results: readonly SimSuiteResult[]): string {
  const lines = ['STATUS  SUITE                                    TIME    DETAIL']
  for (const row of results) {
    const tag = row.passed ? 'PASS' : 'FAIL'
    lines.push(`${tag.padEnd(7)} ${row.name.padEnd(40)} ${`${row.elapsedSec.toFixed(1)}s`.padEnd(7)} ${row.detail}`)
  }
  const passedCount = results.filter(row => row.passed).length
  lines.push('')
  lines.push(`deploy_sim: ${String(passedCount)}/${String(results.length)} suites passed`)
  return `${lines.join('\n')}\n`
}
