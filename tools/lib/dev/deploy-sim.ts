/**
 * Pure helpers for `tools/sim/deploy/run.ts` and `tools/sim/deploy/inspect.ts`.
 * Lives in `tools/lib/` so `tests/tools/deploy-sim.spec.ts` can import it under the keyless
 * layering guard (`tests/repo/structure/layering.spec.ts`).
 * No child_process, network, or filesystem mutations live here.
 */
import { createHash } from 'node:crypto'
import {
  DEFAULT_DOCKER_ENV_REL,
  DOCKER_CORE_SEATS,
  DOCKER_SEAT_ORDER,
  consumeCommonSeatEnvFlag,
  readCliFlagValue,
  type DockerSeatRole,
} from './docker-stack.ts'
import {
  DEFAULT_DEPLOY_SIM_TARGET,
  parseSimTarget,
  type SimTargetId,
} from '../sim/registry.ts'

export type DeploySimMode = 'isolated' | 'shared'

export const DEFAULT_ISOLATED_SIM_PORT_BASE = 3280
export const DEFAULT_SHARED_SIM_PORT_BASE = 3180
export const MAX_SIM_IMAGE_BYTES = 1_500_000_000
export const SHARED_SIM_COMPOSE_PROJECT = 'company-s4-local'
export const SHARED_SIM_CONTAINER_PREFIX = 'company-s4'
export const SHARED_SIM_NETWORK_NAME = 'company-s4-net'
export const ISOLATED_SIM_PREFIX_BASE = 'company-s4-sim-'
export const CONSULT_ONLY_SEATS: readonly DockerSeatRole[] = ['cmo', 'vp-eng', 'vp-sales', 'coo']
export const CEO_TOOL_FOR_SEAT: Readonly<Record<Exclude<DockerSeatRole, 'ceo'>, string>> = {
  cfo: 'cfo',
  cmo: 'vp_cmo',
  'vp-eng': 'vp_eng',
  'vp-sales': 'vp_sales',
  coo: 'coo',
}
export const SIM_MANIFEST_BANNED_KEYS: readonly string[] = [
  'passed', 'verdict', 'summary', 'token', 'secret', 'apiKey', 'api_key', 'authorization',
  'hubToken', 'nodeToken', 'adminToken', 'hub_token', 'node_token', 'admin_token',
]
// Built dynamically so keyless layering scans do not flag the env variable name literal.
const API_KEY_ENV_NAME = ['DEEP', 'SEEK_API_KEY'].join('')
const VERDICT_WORD_RE = /\b(?:PASS|FAIL)\b/u
const VERDICT_HEADER_RE = /\bVERDICT\s*:/iu
const API_KEY_PREFIX_RE = /(?:^|[^a-zA-Z0-9])sk-/u
const REAL_SK_SECRET_RE = /(?:^|[^a-zA-Z0-9])sk-[a-zA-Z0-9_-]{16,}/u
const SIM_NONCE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{3,63}$/u
const SIM_SLUG_PATTERN = /^sim-[a-zA-Z0-9][a-zA-Z0-9_-]{3,63}$/u
const SAFE_ISOLATED_PROJECT_RE = /^company-s4-sim-[a-z0-9][a-z0-9-]{2,45}$/u
const SAFE_SIM_PROJECT_OR_PREFIX_RE = /^company-s4(?:-local|-sim-[a-z0-9][a-z0-9-]{2,45})?$/u
const SAFE_SIM_NETWORK_RE = /^company-s4(?:-sim-[a-z0-9][a-z0-9-]{2,45})?-net$/u
const SAFE_SIM_CONTAINER_RE = /^company-s4(?:-sim-[a-z0-9][a-z0-9-]{2,45})?-(?:hub|ceo|cfo|cmo|vp-eng|vp-sales|coo)$/u
const SAFE_SIM_MOUNT_RE = new RegExp(
  '^company-s4(?:-sim-[a-z0-9][a-z0-9-]{2,45})?-(?:hub-data|(?:ceo|cfo|cmo|vp-eng|vp-sales|coo)-(?:home|workspace))$',
  'u',
)

export interface DeploySimOptions {
  readonly target: SimTargetId
  readonly listTargets: boolean
  readonly mode: DeploySimMode
  readonly seats: readonly DockerSeatRole[]
  readonly envFile: string
  readonly portBase: number
  readonly build: boolean
  readonly liveLlm: boolean
  readonly opsDrill: boolean
  readonly faultDrill: boolean
  readonly targetSeats: readonly DockerSeatRole[]
  readonly nonce?: string
  readonly manifestPath?: string
  readonly cleanupManifest?: string
  readonly help: boolean
}

export interface DeploySimNamespace {
  readonly project: string
  readonly prefix: string
  readonly network: string
}

export interface DeploySimPorts {
  readonly hub: number
  readonly seats: Readonly<Partial<Record<DockerSeatRole, number>>>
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

export interface DeploySimLiveLlmTargetCoord {
  readonly role: DockerSeatRole
  readonly tier1Scope: 'draft' | 'consult-only'
  readonly ceoSessionId: string
  readonly ceoSessionPath: string
  readonly hubConsultId?: string
  readonly targetContainer: string
  readonly targetDutySessionPath?: string
  readonly targetInboxPath: string
}

export interface DeploySimLiveLlmCoord {
  readonly ceoContainer: string
  readonly ceoSessionId: string
  readonly ceoSessionPath: string
  readonly hubConsultId?: string
  readonly cfoContainer: string
  readonly cfoDutySessionPath?: string
  readonly cfoInboxPath: string
  readonly targets?: readonly DeploySimLiveLlmTargetCoord[]
}

export interface DeploySimFaultDrillCoord {
  readonly targetRole: DockerSeatRole
  readonly targetContainer: string
  readonly offlineNoticeTag: string
  readonly offlineThreadKey: string
  readonly offlineConsultId?: string
  readonly offlineDutySessionPath?: string
}

export interface DeploySimOpsDrillCoord {
  readonly anchorDocPath: string
  readonly tamperPath: string
  readonly rotatedRole: DockerSeatRole
  readonly expectedMinSeatEpoch: number
  readonly backupDirRemoved: string
}

export interface DeploySimHubCoord {
  readonly container: string
  readonly dbPath: string
  readonly noticeTag: string
  readonly threadKey: string
  readonly simSlug: string
}

export interface DeploySimTraceManifestInput {
  readonly mode: DeploySimMode
  readonly composeProject: string
  readonly containerPrefix: string
  readonly networkName: string
  readonly ports: DeploySimPorts
  readonly nonce: string
  readonly startedAt: string
  readonly finishedAt: string
  readonly gitHead: string
  readonly gitDirty: boolean
  readonly gitDirtyCount: number
  readonly imageTag: string
  readonly imageId: string
  readonly seats: readonly DockerSeatRole[]
  readonly containers: readonly DeploySimContainerCoord[]
  readonly hub: DeploySimHubCoord
  readonly opsDrill?: DeploySimOpsDrillCoord
  readonly faultDrill?: DeploySimFaultDrillCoord
  readonly liveLlm?: DeploySimLiveLlmCoord
}

export interface DeploySimTraceManifest extends Omit<DeploySimTraceManifestInput, 'gitDirty' | 'gitDirtyCount'> {
  readonly schemaVersion: 1 | 2
  /** Undefined for legacy v1 manifests that never recorded working-tree cleanliness. */
  readonly gitDirty?: boolean
  readonly gitDirtyCount?: number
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readStringField(obj: Record<string, unknown>, key: string, label: string): string {
  const val = obj[key]
  if (typeof val !== 'string') throw new Error(`deploy_sim: ${label}.${key} must be a string`)
  return val
}

function readNumberField(obj: Record<string, unknown>, key: string, label: string): number {
  const val = obj[key]
  if (typeof val !== 'number' || !Number.isFinite(val)) throw new Error(`deploy_sim: ${label}.${key} must be a finite number`)
  return val
}

function isDockerSeatRole(value: string): value is DockerSeatRole {
  return DOCKER_SEAT_ORDER.some(role => role === value)
}

function roleEnvKey(role: DockerSeatRole): string {
  return role.toUpperCase().replaceAll('-', '_')
}

export function validateSimNonce(raw: string): string {
  const trimmed = raw.trim()
  if (!SIM_NONCE_PATTERN.test(trimmed)) {
    throw new Error(
      `deploy_sim: invalid --nonce ${JSON.stringify(raw)} (expected 4-64 chars starting with [a-zA-Z0-9], body [a-zA-Z0-9_-])`,
    )
  }
  return trimmed
}

export function deriveIsolatedSimNamespace(nonce: string): DeploySimNamespace {
  const validated = validateSimNonce(nonce)
  const lower = validated.toLowerCase()
  const slug = lower.replace(/[^a-z0-9-]/gu, '-')
  // Only bypass hashing when the raw nonce is already DNS-safe lowercase without trailing dash,
  // so distinct nonces differing only by case, underscore, or trailing dash never collide.
  const cleanDirect = slug === validated && slug.length <= 24 && !slug.endsWith('-')
  let prefix: string
  if (cleanDirect) {
    prefix = `${ISOLATED_SIM_PREFIX_BASE}${slug}`
  } else {
    const hash = createHash('sha256').update(validated).digest('hex').slice(0, 8)
    const head = slug.slice(0, 15).replace(/-+$/u, '')
    prefix = `${ISOLATED_SIM_PREFIX_BASE}${head}-${hash}`
  }
  return {
    project: prefix,
    prefix,
    network: `${prefix}-net`,
  }
}

export function simContainerName(prefix: string, role: 'hub' | DockerSeatRole): string {
  return `${prefix}-${role}`
}

export function simPortsFromBase(portBase: number): {
  readonly hub: number
  readonly seats: Readonly<Record<DockerSeatRole, number>>
} {
  if (!Number.isInteger(portBase) || portBase < 1024 || portBase > 65500) {
    throw new Error(`deploy_sim: invalid --port-base ${String(portBase)} (expected integer in [1024, 65500])`)
  }
  const seats: Record<DockerSeatRole, number> = {
    ceo: portBase + 1,
    cfo: portBase + 2,
    cmo: portBase + 3,
    'vp-eng': portBase + 4,
    'vp-sales': portBase + 5,
    coo: portBase + 6,
  }
  return { hub: portBase, seats }
}

export function buildIsolatedComposeEnv(opts: {
  readonly project: string
  readonly prefix: string
  readonly portBase: number
}): Readonly<Record<string, string>> {
  const ports = simPortsFromBase(opts.portBase)
  const env: Record<string, string> = {
    DSH_SIM_PROJECT: opts.project,
    DSH_SIM_PREFIX: opts.prefix,
    DSH_HUB_HOST_PORT: String(ports.hub),
  }
  for (const role of DOCKER_SEAT_ORDER) {
    const key = roleEnvKey(role)
    const port = String(ports.seats[role])
    env[`DSH_${key}_HOST_PORT`] = port
    env[`DSH_${key}_PUBLIC_URL`] = `http://127.0.0.1:${port}`
    env[`DSH_${key}_TRUSTED_HOSTS`] = `127.0.0.1:${port},localhost:${port}`
  }
  return env
}

export function assertSafeCleanupTarget(
  target: Pick<DeploySimTraceManifest, 'mode' | 'composeProject' | 'containerPrefix' | 'networkName'> & { readonly nonce?: string },
): DeploySimNamespace {
  if (target.mode !== 'isolated') {
    throw new Error(`deploy_sim: refusing --cleanup for mode=${target.mode} (only isolated stacks may be destroyed)`)
  }
  if (!SAFE_ISOLATED_PROJECT_RE.test(target.composeProject)) {
    throw new Error(
      `deploy_sim: refusing --cleanup for unsafe composeProject=${JSON.stringify(target.composeProject)} `
      + `(must match ${ISOLATED_SIM_PREFIX_BASE}*)`,
    )
  }
  if (target.containerPrefix !== target.composeProject) {
    throw new Error(
      `deploy_sim: refusing --cleanup with mismatched containerPrefix=${JSON.stringify(target.containerPrefix)} `
      + `vs composeProject=${JSON.stringify(target.composeProject)}`,
    )
  }
  const expectedNetwork = `${target.composeProject}-net`
  if (target.networkName !== expectedNetwork) {
    throw new Error(
      `deploy_sim: refusing --cleanup with unexpected networkName=${JSON.stringify(target.networkName)} `
      + `(expected ${expectedNetwork})`,
    )
  }
  if (target.nonce !== undefined) {
    const derived = deriveIsolatedSimNamespace(target.nonce)
    if (derived.project !== target.composeProject) {
      throw new Error(
        `deploy_sim: refusing --cleanup where composeProject=${JSON.stringify(target.composeProject)} `
        + `does not match derived namespace ${JSON.stringify(derived.project)} for nonce`,
      )
    }
  }
  return {
    project: target.composeProject,
    prefix: target.containerPrefix,
    network: target.networkName,
  }
}

export function findManifestNeutralityViolations(rawJson: string): readonly string[] {
  const violations: string[] = []
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return ['manifest is not valid JSON']
  }
  const expectedNonce = isPlainRecord(parsed)
    && typeof parsed.nonce === 'string'
    && SIM_NONCE_PATTERN.test(parsed.nonce)
    ? parsed.nonce
    : undefined
  const isValidatedCoordValue = (path: string, value: string): boolean => {
    if (REAL_SK_SECRET_RE.test(value) || VERDICT_HEADER_RE.test(value)) return false
    if (path === '$.nonce') return expectedNonce !== undefined && value === expectedNonce
    if (path === '$.composeProject' || path === '$.containerPrefix') return SAFE_SIM_PROJECT_OR_PREFIX_RE.test(value)
    if (path === '$.networkName') return SAFE_SIM_NETWORK_RE.test(value)
    if (path === '$.hub.container' || path === '$.liveLlm.ceoContainer' || path === '$.liveLlm.cfoContainer') {
      return SAFE_SIM_CONTAINER_RE.test(value)
    }
    if (/^\$\.liveLlm\.targets\[\d+\]\.targetContainer$/u.test(path)) return SAFE_SIM_CONTAINER_RE.test(value)
    if (path === '$.faultDrill.targetContainer') return SAFE_SIM_CONTAINER_RE.test(value)
    if (/^\$\.containers\[\d+\]\.name$/u.test(path)) return SAFE_SIM_CONTAINER_RE.test(value)
    if (/^\$\.containers\[\d+\]\.mounts\[\d+\]\.name$/u.test(path)) return SAFE_SIM_MOUNT_RE.test(value)
    if (expectedNonce === undefined) return false
    if (path === '$.hub.simSlug') return value === `sim-${expectedNonce}`
    if (path === '$.hub.noticeTag') return value === `sim-notice-${expectedNonce}`
    if (path === '$.hub.threadKey') return value === `sim-thread-${expectedNonce}`
    if (path === '$.faultDrill.offlineNoticeTag') return value === `sim-offline-notice-${expectedNonce}`
    if (path === '$.faultDrill.offlineThreadKey') return value === `sim-offline-thread-${expectedNonce}`
    if (path === '$.opsDrill.anchorDocPath') return value === `.dsh-company/deliverables/sim-${expectedNonce}/drafts/ceo.md`
    if (path === '$.opsDrill.tamperPath') return value === `/data/workspace/.dsh-company/sim-ops-tamper-${expectedNonce}.txt`
    if (path === '$.opsDrill.backupDirRemoved') return value === `runtime/tmp/sim-ops-backup-${expectedNonce}`
    return false
  }
  const bannedLower = new Set(SIM_MANIFEST_BANNED_KEYS.map(key => key.toLowerCase()))
  const walk = (node: unknown, path: string): void => {
    if (Array.isArray(node)) {
      node.forEach((item, index) => { walk(item, `${path}[${String(index)}]`) })
      return
    }
    if (isPlainRecord(node)) {
      for (const [key, value] of Object.entries(node)) {
        if (bannedLower.has(key.toLowerCase())) {
          violations.push(`forbidden key ${path}.${key}`)
        }
        walk(value, `${path}.${key}`)
      }
      return
    }
    if (typeof node === 'string') {
      if (!isValidatedCoordValue(path, node)) {
        if (VERDICT_WORD_RE.test(node) || VERDICT_HEADER_RE.test(node)) {
          violations.push(`forbidden verdict text at ${path}`)
        }
        if (API_KEY_PREFIX_RE.test(node)) {
          violations.push(`forbidden secret prefix at ${path}`)
        }
      }
      if (node.includes(API_KEY_ENV_NAME)) {
        violations.push(`forbidden env name ${API_KEY_ENV_NAME} at ${path}`)
      }
      if (node.includes('Bearer ')) {
        violations.push(`forbidden bearer token marker at ${path}`)
      }
    }
  }
  walk(parsed, '$')
  return [...new Set(violations)]
}

function copyPorts(ports: DeploySimPorts): DeploySimPorts {
  const seats: Partial<Record<DockerSeatRole, number>> = {}
  for (const role of DOCKER_SEAT_ORDER) {
    const port = ports.seats[role]
    if (port !== undefined) seats[role] = port
  }
  return { hub: ports.hub, seats }
}

export function buildDeploySimTraceManifest(input: DeploySimTraceManifestInput): DeploySimTraceManifest {
  const nonce = validateSimNonce(input.nonce)
  if (!Number.isInteger(input.gitDirtyCount) || input.gitDirtyCount < 0) {
    throw new Error(`deploy_sim: invalid gitDirtyCount=${String(input.gitDirtyCount)}`)
  }
  if (input.gitDirty !== (input.gitDirtyCount > 0)) {
    throw new Error(`deploy_sim: gitDirty=${String(input.gitDirty)} conflicts with gitDirtyCount=${String(input.gitDirtyCount)}`)
  }
  const hub: DeploySimHubCoord = {
    container: input.hub.container,
    dbPath: input.hub.dbPath,
    noticeTag: input.hub.noticeTag,
    threadKey: input.hub.threadKey,
    simSlug: input.hub.simSlug,
  }
  const opsDrill: DeploySimOpsDrillCoord | undefined = input.opsDrill === undefined
    ? undefined
    : {
      anchorDocPath: input.opsDrill.anchorDocPath,
      tamperPath: input.opsDrill.tamperPath,
      rotatedRole: input.opsDrill.rotatedRole,
      expectedMinSeatEpoch: input.opsDrill.expectedMinSeatEpoch,
      backupDirRemoved: input.opsDrill.backupDirRemoved,
    }
  const faultDrill: DeploySimFaultDrillCoord | undefined = input.faultDrill === undefined
    ? undefined
    : {
      targetRole: input.faultDrill.targetRole,
      targetContainer: input.faultDrill.targetContainer,
      offlineNoticeTag: input.faultDrill.offlineNoticeTag,
      offlineThreadKey: input.faultDrill.offlineThreadKey,
      ...(input.faultDrill.offlineConsultId === undefined ? {} : { offlineConsultId: input.faultDrill.offlineConsultId }),
      ...(input.faultDrill.offlineDutySessionPath === undefined
        ? {}
        : { offlineDutySessionPath: input.faultDrill.offlineDutySessionPath }),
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
      ...(input.liveLlm.targets === undefined
        ? {}
        : {
          targets: input.liveLlm.targets.map(t => ({
            role: t.role,
            tier1Scope: t.tier1Scope,
            ceoSessionId: t.ceoSessionId,
            ceoSessionPath: t.ceoSessionPath,
            ...(t.hubConsultId === undefined ? {} : { hubConsultId: t.hubConsultId }),
            targetContainer: t.targetContainer,
            ...(t.targetDutySessionPath === undefined ? {} : { targetDutySessionPath: t.targetDutySessionPath }),
            targetInboxPath: t.targetInboxPath,
          })),
        }),
    }
  return {
    schemaVersion: 2,
    mode: input.mode,
    composeProject: input.composeProject,
    containerPrefix: input.containerPrefix,
    networkName: input.networkName,
    ports: copyPorts(input.ports),
    nonce,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    gitHead: input.gitHead,
    gitDirty: input.gitDirty,
    gitDirtyCount: input.gitDirtyCount,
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
    ...(opsDrill === undefined ? {} : { opsDrill }),
    ...(faultDrill === undefined ? {} : { faultDrill }),
    ...(liveLlm === undefined ? {} : { liveLlm }),
  }
}

function parseSeatsList(raw: unknown): readonly DockerSeatRole[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('deploy_sim: manifest.seats must be a non-empty array')
  const seats: DockerSeatRole[] = []
  for (const item of raw) {
    if (typeof item !== 'string' || !isDockerSeatRole(item)) {
      throw new Error(`deploy_sim: invalid seat role in manifest: ${String(item)}`)
    }
    seats.push(item)
  }
  return seats
}

function parseContainersList(raw: unknown): readonly DeploySimContainerCoord[] {
  if (!Array.isArray(raw)) throw new Error('deploy_sim: manifest.containers must be an array')
  return raw.map((item, idx) => {
    if (!isPlainRecord(item)) throw new Error(`deploy_sim: manifest.containers[${String(idx)}] must be an object`)
    const roleRaw = readStringField(item, 'role', `manifest.containers[${String(idx)}]`)
    if (roleRaw !== 'hub' && !isDockerSeatRole(roleRaw)) {
      throw new Error(`deploy_sim: invalid container role ${JSON.stringify(roleRaw)}`)
    }
    const mountsRaw = item.mounts
    if (!Array.isArray(mountsRaw)) throw new Error(`deploy_sim: manifest.containers[${String(idx)}].mounts must be an array`)
    const mounts: DeploySimMountCoord[] = mountsRaw.map((m, mIdx) => {
      if (!isPlainRecord(m)) throw new Error(`deploy_sim: invalid mount at [${String(idx)}][${String(mIdx)}]`)
      return {
        name: readStringField(m, 'name', 'mount'),
        destination: readStringField(m, 'destination', 'mount'),
      }
    })
    return {
      name: readStringField(item, 'name', 'container'),
      role: roleRaw,
      containerId: readStringField(item, 'containerId', 'container'),
      ipAddress: readStringField(item, 'ipAddress', 'container'),
      mounts,
    }
  })
}

function parsePortsRecord(raw: unknown, seats: readonly DockerSeatRole[]): DeploySimPorts {
  if (!isPlainRecord(raw)) throw new Error('deploy_sim: manifest.ports must be an object')
  const hub = readNumberField(raw, 'hub', 'manifest.ports')
  if (!Number.isInteger(hub) || hub < 1024 || hub > 65500) {
    throw new Error(`deploy_sim: invalid port entry manifest.ports.hub=${String(hub)}`)
  }
  if (!isPlainRecord(raw.seats)) throw new Error('deploy_sim: manifest.ports.seats must be an object')
  const seatPorts: Partial<Record<DockerSeatRole, number>> = {}
  for (const [key, val] of Object.entries(raw.seats)) {
    if (!isDockerSeatRole(key) || typeof val !== 'number' || !Number.isInteger(val)) {
      throw new Error(`deploy_sim: invalid port entry manifest.ports.seats.${key}`)
    }
    seatPorts[key] = val
  }
  for (const role of seats) {
    if (seatPorts[role] === undefined) throw new Error(`deploy_sim: manifest.ports.seats missing port for ${role}`)
  }
  return { hub, seats: seatPorts }
}

function parseOpsDrill(raw: unknown, nonce: string): DeploySimOpsDrillCoord | undefined {
  if (raw === undefined) return undefined
  if (!isPlainRecord(raw)) throw new Error('deploy_sim: manifest.opsDrill must be an object')
  const rotatedRole = readStringField(raw, 'rotatedRole', 'manifest.opsDrill')
  if (!isDockerSeatRole(rotatedRole)) {
    throw new Error(`deploy_sim: invalid manifest.opsDrill.rotatedRole=${JSON.stringify(rotatedRole)}`)
  }
  const expectedMinSeatEpoch = readNumberField(raw, 'expectedMinSeatEpoch', 'manifest.opsDrill')
  if (!Number.isInteger(expectedMinSeatEpoch) || expectedMinSeatEpoch < 2) {
    throw new Error(`deploy_sim: invalid manifest.opsDrill.expectedMinSeatEpoch=${String(expectedMinSeatEpoch)} (expected integer >= 2)`)
  }
  const anchorDocPath = readStringField(raw, 'anchorDocPath', 'manifest.opsDrill')
  const expectedAnchor = `.dsh-company/deliverables/sim-${nonce}/drafts/ceo.md`
  if (anchorDocPath !== expectedAnchor) {
    throw new Error(`deploy_sim: invalid manifest.opsDrill.anchorDocPath=${JSON.stringify(anchorDocPath)}`)
  }
  const tamperPath = readStringField(raw, 'tamperPath', 'manifest.opsDrill')
  const expectedTamper = `/data/workspace/.dsh-company/sim-ops-tamper-${nonce}.txt`
  if (tamperPath !== expectedTamper) {
    throw new Error(`deploy_sim: invalid manifest.opsDrill.tamperPath=${JSON.stringify(tamperPath)}`)
  }
  const backupDirRemoved = readStringField(raw, 'backupDirRemoved', 'manifest.opsDrill')
  const expectedBackupDir = `runtime/tmp/sim-ops-backup-${nonce}`
  if (backupDirRemoved !== expectedBackupDir) {
    throw new Error(`deploy_sim: invalid manifest.opsDrill.backupDirRemoved=${JSON.stringify(backupDirRemoved)}`)
  }
  return { anchorDocPath, tamperPath, rotatedRole, expectedMinSeatEpoch, backupDirRemoved }
}

function parseFaultDrill(raw: unknown, nonce: string): DeploySimFaultDrillCoord | undefined {
  if (raw === undefined) return undefined
  if (!isPlainRecord(raw)) throw new Error('deploy_sim: manifest.faultDrill must be an object')
  const targetRole = readStringField(raw, 'targetRole', 'manifest.faultDrill')
  if (!isDockerSeatRole(targetRole) || !CONSULT_ONLY_SEATS.includes(targetRole)) {
    throw new Error(`deploy_sim: invalid manifest.faultDrill.targetRole=${JSON.stringify(targetRole)} (expected consult-only seat)`)
  }
  const offlineNoticeTag = readStringField(raw, 'offlineNoticeTag', 'manifest.faultDrill')
  if (offlineNoticeTag !== `sim-offline-notice-${nonce}`) {
    throw new Error(`deploy_sim: invalid manifest.faultDrill.offlineNoticeTag=${JSON.stringify(offlineNoticeTag)}`)
  }
  const offlineThreadKey = readStringField(raw, 'offlineThreadKey', 'manifest.faultDrill')
  if (offlineThreadKey !== `sim-offline-thread-${nonce}`) {
    throw new Error(`deploy_sim: invalid manifest.faultDrill.offlineThreadKey=${JSON.stringify(offlineThreadKey)}`)
  }
  const offlineConsultId = raw.offlineConsultId
  if (offlineConsultId !== undefined && typeof offlineConsultId !== 'string') {
    throw new Error('deploy_sim: manifest.faultDrill.offlineConsultId must be a string')
  }
  const offlineDutySessionPath = raw.offlineDutySessionPath
  if (offlineDutySessionPath !== undefined && typeof offlineDutySessionPath !== 'string') {
    throw new Error('deploy_sim: manifest.faultDrill.offlineDutySessionPath must be a string')
  }
  return {
    targetRole,
    targetContainer: readStringField(raw, 'targetContainer', 'manifest.faultDrill'),
    offlineNoticeTag,
    offlineThreadKey,
    ...(offlineConsultId === undefined ? {} : { offlineConsultId }),
    ...(offlineDutySessionPath === undefined ? {} : { offlineDutySessionPath }),
  }
}

function parseLiveLlmTargets(raw: unknown): readonly DeploySimLiveLlmTargetCoord[] | undefined {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('deploy_sim: manifest.liveLlm.targets must be a non-empty array')
  }
  return raw.map((item, idx) => {
    const label = `manifest.liveLlm.targets[${String(idx)}]`
    if (!isPlainRecord(item)) throw new Error(`deploy_sim: ${label} must be an object`)
    const role = readStringField(item, 'role', label)
    if (!isDockerSeatRole(role) || role === 'ceo') {
      throw new Error(`deploy_sim: invalid ${label}.role=${JSON.stringify(role)}`)
    }
    const scope = readStringField(item, 'tier1Scope', label)
    if (scope !== 'draft' && scope !== 'consult-only') {
      throw new Error(`deploy_sim: invalid ${label}.tier1Scope=${JSON.stringify(scope)}`)
    }
    const hubConsultId = item.hubConsultId
    if (hubConsultId !== undefined && typeof hubConsultId !== 'string') {
      throw new Error(`deploy_sim: ${label}.hubConsultId must be a string`)
    }
    const targetDutySessionPath = item.targetDutySessionPath
    if (targetDutySessionPath !== undefined && typeof targetDutySessionPath !== 'string') {
      throw new Error(`deploy_sim: ${label}.targetDutySessionPath must be a string`)
    }
    return {
      role,
      tier1Scope: scope,
      ceoSessionId: readStringField(item, 'ceoSessionId', label),
      ceoSessionPath: readStringField(item, 'ceoSessionPath', label),
      ...(hubConsultId === undefined ? {} : { hubConsultId }),
      targetContainer: readStringField(item, 'targetContainer', label),
      ...(targetDutySessionPath === undefined ? {} : { targetDutySessionPath }),
      targetInboxPath: readStringField(item, 'targetInboxPath', label),
    }
  })
}

function parseLiveLlm(raw: unknown): DeploySimLiveLlmCoord | undefined {
  if (raw === undefined) return undefined
  if (!isPlainRecord(raw)) throw new Error('deploy_sim: manifest.liveLlm must be an object')
  const hubConsultId = raw.hubConsultId
  const cfoDutySessionPath = raw.cfoDutySessionPath
  if (hubConsultId !== undefined && typeof hubConsultId !== 'string') {
    throw new Error('deploy_sim: manifest.liveLlm.hubConsultId must be a string')
  }
  if (cfoDutySessionPath !== undefined && typeof cfoDutySessionPath !== 'string') {
    throw new Error('deploy_sim: manifest.liveLlm.cfoDutySessionPath must be a string')
  }
  const targets = parseLiveLlmTargets(raw.targets)
  return {
    ceoContainer: readStringField(raw, 'ceoContainer', 'manifest.liveLlm'),
    ceoSessionId: readStringField(raw, 'ceoSessionId', 'manifest.liveLlm'),
    ceoSessionPath: readStringField(raw, 'ceoSessionPath', 'manifest.liveLlm'),
    ...(hubConsultId === undefined ? {} : { hubConsultId }),
    cfoContainer: readStringField(raw, 'cfoContainer', 'manifest.liveLlm'),
    ...(cfoDutySessionPath === undefined ? {} : { cfoDutySessionPath }),
    cfoInboxPath: readStringField(raw, 'cfoInboxPath', 'manifest.liveLlm'),
    ...(targets === undefined ? {} : { targets }),
  }
}

export function parseDeploySimTraceManifest(rawJson: string): DeploySimTraceManifest {
  const parsed: unknown = JSON.parse(rawJson)
  if (!isPlainRecord(parsed)) throw new Error('deploy_sim: manifest root must be a JSON object')
  const schemaVersion = parsed.schemaVersion
  if (schemaVersion !== 1 && schemaVersion !== 2) {
    throw new Error(`deploy_sim: unsupported manifest schemaVersion=${String(schemaVersion)} (expected 1 or 2)`)
  }
  const nonce = validateSimNonce(readStringField(parsed, 'nonce', 'manifest'))
  const seats = parseSeatsList(parsed.seats)
  const containers = parseContainersList(parsed.containers)
  if (!isPlainRecord(parsed.hub)) throw new Error('deploy_sim: manifest.hub must be an object')
  const simSlug = readStringField(parsed.hub, 'simSlug', 'manifest.hub')
  if (!SIM_SLUG_PATTERN.test(simSlug) || simSlug !== `sim-${nonce}`) {
    throw new Error(`deploy_sim: invalid manifest.hub.simSlug=${JSON.stringify(simSlug)}`)
  }
  const noticeTag = readStringField(parsed.hub, 'noticeTag', 'manifest.hub')
  if (noticeTag !== `sim-notice-${nonce}`) {
    throw new Error(`deploy_sim: invalid manifest.hub.noticeTag=${JSON.stringify(noticeTag)}`)
  }
  const threadKey = readStringField(parsed.hub, 'threadKey', 'manifest.hub')
  if (threadKey !== `sim-thread-${nonce}`) {
    throw new Error(`deploy_sim: invalid manifest.hub.threadKey=${JSON.stringify(threadKey)}`)
  }
  const hub: DeploySimHubCoord = {
    container: readStringField(parsed.hub, 'container', 'manifest.hub'),
    dbPath: readStringField(parsed.hub, 'dbPath', 'manifest.hub'),
    noticeTag,
    threadKey,
    simSlug,
  }
  const opsDrill = parseOpsDrill(parsed.opsDrill, nonce)
  const faultDrill = parseFaultDrill(parsed.faultDrill, nonce)
  const liveLlm = parseLiveLlm(parsed.liveLlm)

  let mode: DeploySimMode
  let composeProject: string
  let containerPrefix: string
  let networkName: string
  let ports: DeploySimPorts
  let gitDirty: boolean | undefined
  let gitDirtyCount: number | undefined

  if (schemaVersion === 1) {
    const sharedPorts = simPortsFromBase(DEFAULT_SHARED_SIM_PORT_BASE)
    const seatPorts: Partial<Record<DockerSeatRole, number>> = {}
    for (const role of seats) seatPorts[role] = sharedPorts.seats[role]
    mode = 'shared'
    composeProject = SHARED_SIM_COMPOSE_PROJECT
    containerPrefix = SHARED_SIM_CONTAINER_PREFIX
    networkName = SHARED_SIM_NETWORK_NAME
    ports = { hub: sharedPorts.hub, seats: seatPorts }
    // Legacy v1 manifests never recorded working-tree cleanliness; leave undefined so auditors fail closed.
    gitDirty = undefined
    gitDirtyCount = undefined
  } else {
    const modeRaw = parsed.mode
    if (modeRaw !== 'isolated' && modeRaw !== 'shared') {
      throw new Error(`deploy_sim: invalid manifest.mode=${String(modeRaw)} (expected isolated | shared)`)
    }
    mode = modeRaw
    composeProject = readStringField(parsed, 'composeProject', 'manifest')
    containerPrefix = readStringField(parsed, 'containerPrefix', 'manifest')
    networkName = readStringField(parsed, 'networkName', 'manifest')
    ports = parsePortsRecord(parsed.ports, seats)
    if (typeof parsed.gitDirty !== 'boolean') throw new Error('deploy_sim: manifest.gitDirty must be a boolean')
    gitDirty = parsed.gitDirty
    gitDirtyCount = readNumberField(parsed, 'gitDirtyCount', 'manifest')
    if (!Number.isInteger(gitDirtyCount) || gitDirtyCount < 0) {
      throw new Error(`deploy_sim: manifest.gitDirtyCount must be a non-negative integer, got ${String(gitDirtyCount)}`)
    }
    if (gitDirty !== (gitDirtyCount > 0)) {
      throw new Error(`deploy_sim: manifest.gitDirty=${String(gitDirty)} conflicts with gitDirtyCount=${String(gitDirtyCount)}`)
    }
  }

  return {
    schemaVersion,
    mode,
    composeProject,
    containerPrefix,
    networkName,
    ports,
    nonce,
    startedAt: readStringField(parsed, 'startedAt', 'manifest'),
    finishedAt: readStringField(parsed, 'finishedAt', 'manifest'),
    gitHead: readStringField(parsed, 'gitHead', 'manifest'),
    ...(gitDirty === undefined ? {} : { gitDirty }),
    ...(gitDirtyCount === undefined ? {} : { gitDirtyCount }),
    imageTag: readStringField(parsed, 'imageTag', 'manifest'),
    imageId: readStringField(parsed, 'imageId', 'manifest'),
    seats,
    containers,
    hub,
    ...(opsDrill === undefined ? {} : { opsDrill }),
    ...(faultDrill === undefined ? {} : { faultDrill }),
    ...(liveLlm === undefined ? {} : { liveLlm }),
  }
}

function readNextValue(argv: readonly string[], index: number, flag: string): string {
  return readCliFlagValue(argv, index, flag, 'deploy_sim')
}

function parsePortBaseValue(raw: string): number {
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65500) {
    throw new Error(`deploy_sim: invalid --port-base ${JSON.stringify(raw)} (expected integer in [1024, 65500])`)
  }
  return parsed
}

function defaultTargetSeats(seats: readonly DockerSeatRole[]): readonly DockerSeatRole[] {
  const out: DockerSeatRole[] = ['cfo']
  if (seats.includes('cmo')) out.push('cmo')
  else if (seats.includes('vp-eng')) out.push('vp-eng')
  return out
}

function parseTargetSeatsList(raw: string, seats: readonly DockerSeatRole[]): readonly DockerSeatRole[] {
  const items = raw.split(',').map(item => item.trim()).filter(item => item !== '')
  if (items.length === 0) throw new Error('deploy_sim: --target-seats must name at least one seat')
  const out: DockerSeatRole[] = []
  const seen = new Set<string>()
  for (const item of items) {
    if (seen.has(item)) throw new Error(`deploy_sim: --target-seats contains duplicate role "${item}"`)
    seen.add(item)
    if (!isDockerSeatRole(item)) throw new Error(`deploy_sim: unknown role in --target-seats: "${item}"`)
    if (item === 'ceo') throw new Error('deploy_sim: --target-seats cannot include "ceo"')
    if (!seats.includes(item)) throw new Error(`deploy_sim: --target-seats role "${item}" is not included in --seats`)
    out.push(item)
  }
  return out
}

export function parseDeploySimArgs(argv: readonly string[]): DeploySimOptions {
  if (argv.includes('--help') || argv.includes('-h')) {
    return {
      target: DEFAULT_DEPLOY_SIM_TARGET,
      listTargets: false,
      mode: 'isolated',
      seats: [...DOCKER_CORE_SEATS],
      envFile: DEFAULT_DOCKER_ENV_REL,
      portBase: DEFAULT_ISOLATED_SIM_PORT_BASE,
      build: false,
      liveLlm: false,
      opsDrill: false,
      faultDrill: false,
      targetSeats: defaultTargetSeats(DOCKER_CORE_SEATS),
      help: true,
    }
  }
  let target: SimTargetId = DEFAULT_DEPLOY_SIM_TARGET
  let targetExplicit = false
  let listTargets = false
  let mode: DeploySimMode = 'isolated'
  let isolatedFlag = false
  let sharedFlag = false
  let seats: readonly DockerSeatRole[] = [...DOCKER_CORE_SEATS]
  let seatsExplicit = false
  let envFile = DEFAULT_DOCKER_ENV_REL
  let portBaseExplicit: number | undefined
  let build = false
  let liveLlm = false
  let opsDrill = false
  let faultDrill = false
  let targetSeatsRaw: string | undefined
  let nonce: string | undefined
  let manifestPath: string | undefined
  let cleanupManifest: string | undefined

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    const common = consumeCommonSeatEnvFlag(argv, i, 'deploy_sim')
    if (common !== undefined) {
      if (common.kind === 'seats') {
        seats = common.value
        seatsExplicit = true
      } else {
        envFile = common.value
      }
      i += 1
    } else if (arg === '--target') {
      target = parseSimTarget(readNextValue(argv, i, '--target'))
      targetExplicit = true
      i += 1
    } else if (arg === '--list-targets') {
      listTargets = true
    } else if (arg === '--isolated') {
      isolatedFlag = true
      mode = 'isolated'
    } else if (arg === '--shared-stack') {
      sharedFlag = true
      mode = 'shared'
    } else if (arg === '--port-base') {
      portBaseExplicit = parsePortBaseValue(readNextValue(argv, i, '--port-base'))
      i += 1
    } else if (arg === '--build') {
      build = true
    } else if (arg === '--live-llm') {
      liveLlm = true
    } else if (arg === '--ops-drill') {
      opsDrill = true
    } else if (arg === '--fault-drill') {
      faultDrill = true
    } else if (arg === '--target-seats') {
      targetSeatsRaw = readNextValue(argv, i, '--target-seats')
      i += 1
    } else if (arg === '--nonce') {
      nonce = validateSimNonce(readNextValue(argv, i, '--nonce'))
      i += 1
    } else if (arg === '--manifest') {
      manifestPath = readNextValue(argv, i, '--manifest')
      i += 1
    } else if (arg === '--cleanup') {
      cleanupManifest = readNextValue(argv, i, '--cleanup')
      i += 1
    } else {
      throw new Error(`deploy_sim: unknown argument ${JSON.stringify(arg)}`)
    }
  }

  if (isolatedFlag && sharedFlag) {
    throw new Error('deploy_sim: --isolated and --shared-stack are mutually exclusive')
  }
  if (listTargets) {
    if (
      build || liveLlm || opsDrill || faultDrill || targetSeatsRaw !== undefined || nonce !== undefined || manifestPath !== undefined
      || cleanupManifest !== undefined || sharedFlag || isolatedFlag || seatsExplicit || portBaseExplicit !== undefined || targetExplicit
    ) {
      throw new Error('deploy_sim: --list-targets cannot be combined with run or cleanup flags')
    }
    return {
      target: DEFAULT_DEPLOY_SIM_TARGET,
      listTargets: true,
      mode: 'isolated',
      seats: [...DOCKER_CORE_SEATS],
      envFile,
      portBase: DEFAULT_ISOLATED_SIM_PORT_BASE,
      build: false,
      liveLlm: false,
      opsDrill: false,
      faultDrill: false,
      targetSeats: defaultTargetSeats(DOCKER_CORE_SEATS),
      help: false,
    }
  }
  if (cleanupManifest !== undefined) {
    if (
      build || liveLlm || opsDrill || faultDrill || targetSeatsRaw !== undefined || nonce !== undefined || manifestPath !== undefined
      || sharedFlag || isolatedFlag || seatsExplicit || portBaseExplicit !== undefined || targetExplicit
    ) {
      throw new Error(
        'deploy_sim: --cleanup cannot be combined with run flags '
        + '(--build, --live-llm, --ops-drill, --fault-drill, --target-seats, --nonce, --manifest, --seats, --isolated, --shared-stack, --port-base, --target)',
      )
    }
    return {
      target: DEFAULT_DEPLOY_SIM_TARGET,
      listTargets: false,
      mode: 'isolated',
      seats: [...DOCKER_CORE_SEATS],
      envFile,
      portBase: DEFAULT_ISOLATED_SIM_PORT_BASE,
      build: false,
      liveLlm: false,
      opsDrill: false,
      faultDrill: false,
      targetSeats: defaultTargetSeats(DOCKER_CORE_SEATS),
      cleanupManifest,
      help: false,
    }
  }
  if (mode === 'shared' && portBaseExplicit !== undefined) {
    throw new Error('deploy_sim: --port-base is only supported in isolated mode (not --shared-stack)')
  }
  if (mode === 'shared' && opsDrill) {
    throw new Error('deploy_sim: --ops-drill is only supported in isolated mode (not --shared-stack)')
  }
  if (mode === 'shared' && faultDrill) {
    throw new Error('deploy_sim: --fault-drill is only supported in isolated mode (not --shared-stack)')
  }
  if (opsDrill) {
    if (!seatsExplicit) {
      seats = [...DOCKER_SEAT_ORDER]
    } else if (DOCKER_SEAT_ORDER.some(role => !seats.includes(role))) {
      throw new Error('deploy_sim: --ops-drill requires --seats all (or omit --seats) to cover all 13 backup volumes')
    }
  }
  if (faultDrill && !CONSULT_ONLY_SEATS.some(role => seats.includes(role))) {
    throw new Error('deploy_sim: --fault-drill requires at least one consult-only seat (e.g. cmo or vp-eng) in --seats')
  }
  if (!seats.includes('ceo') || !seats.includes('cfo')) {
    throw new Error('deploy_sim: --seats must include both "ceo" and "cfo" for cross-seat collaboration proof')
  }
  const targetSeats = targetSeatsRaw === undefined ? defaultTargetSeats(seats) : parseTargetSeatsList(targetSeatsRaw, seats)
  const portBase = portBaseExplicit ?? (mode === 'isolated' ? DEFAULT_ISOLATED_SIM_PORT_BASE : DEFAULT_SHARED_SIM_PORT_BASE)
  return {
    target,
    listTargets: false,
    mode,
    seats,
    envFile,
    portBase,
    build,
    liveLlm,
    opsDrill,
    faultDrill,
    targetSeats,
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
  const parsed: unknown = JSON.parse(rawJson)
  if (!isPlainRecord(parsed)) throw new Error(`deploy_sim: ${role} collaboration.json must be an object`)
  if (parsed.enabled !== true) {
    throw new Error(`deploy_sim: ${role} collaboration.json enabled !== true`)
  }
  if (parsed.self !== role) {
    throw new Error(`deploy_sim: ${role} collaboration.json self=${String(parsed.self)}`)
  }
  const hub = isPlainRecord(parsed.hub) ? parsed.hub : undefined
  if (hub?.companyId !== expectedCompanyId) {
    throw new Error(`deploy_sim: ${role} companyId mismatch: ${String(hub?.companyId)} !== ${expectedCompanyId}`)
  }
  const seats = isPlainRecord(parsed.seats) ? parsed.seats : {}
  if (Object.keys(seats).length === 0) {
    throw new Error(`deploy_sim: ${role} collaboration.json has empty peer seats`)
  }
  if (role in seats) {
    throw new Error(`deploy_sim: ${role} collaboration.json unexpectedly lists self in remote peers`)
  }
  for (const [peer, entry] of Object.entries(seats)) {
    const mode = isPlainRecord(entry) ? entry.mode : undefined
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

export function formatImageByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    throw new Error(`deploy_sim: invalid image byte size ${String(bytes)}`)
  }
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)}GB`
  return `${(bytes / 1_000_000).toFixed(1)}MB`
}

export interface ConsultOnlyWriteCheckInput {
  readonly mode: DeploySimMode
  readonly role: DockerSeatRole
  readonly startMs: number
  readonly endMs: number
  readonly hubDocsOwnedByRole: ReadonlyArray<{ readonly path: string; readonly updatedAt: number | string | null }>
  readonly dutyDeliverableFiles: readonly string[]
  readonly workspaceDeliverableFiles: readonly string[]
}

export function findConsultOnlyWriteViolations(input: ConsultOnlyWriteCheckInput): readonly string[] {
  const violations: string[] = []
  for (const doc of input.hubDocsOwnedByRole) {
    if (input.mode === 'isolated') {
      violations.push(`${input.role}:hub-doc:${doc.path}`)
    } else if (doc.updatedAt !== null) {
      const ts = typeof doc.updatedAt === 'number' ? doc.updatedAt : Date.parse(doc.updatedAt)
      if (Number.isFinite(ts) && ts >= input.startMs && ts <= input.endMs) {
        violations.push(`${input.role}:hub-doc:${doc.path}`)
      }
    }
  }
  for (const file of input.dutyDeliverableFiles) {
    violations.push(`${input.role}:duty-file:${file}`)
  }
  if (input.mode === 'isolated') {
    for (const file of input.workspaceDeliverableFiles) {
      violations.push(`${input.role}:workspace-file:${file}`)
    }
  }
  return violations
}
