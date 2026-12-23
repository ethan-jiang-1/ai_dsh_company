/**
 * Pure path/environment/seat-table/gate helpers for `pnpm dev:team` (S1).
 * The launcher owns filesystem seeding and spawning; these helpers stay testable.
 */
import { randomBytes } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readlinkSync, symlinkSync, unlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** Mirrors packages/company-pack duty-session; locked equal by tests/tools/team.spec.ts. */
export const TEAM_DUTY_WORKSPACE_DIRNAME = 'duty-workspace'

/** Mirrors package ROLE_IDS; locked equal by tests/tools/team.spec.ts. */
export const TEAM_COMPANY_ROLE_IDS = ['ceo', 'vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo'] as const

/** S2 default: a 3-seat team; explicit --roles may still choose two seats. */
export const TEAM_DEFAULT_ROLES = ['ceo', 'cfo', 'cmo'] as const

/** Parse `--roles` (undefined = default three); reject <2, duplicates, and unknown roles. */
export function parseTeamRoles(value: string | undefined): string[] {
  const roles = value === undefined
    ? [...TEAM_DEFAULT_ROLES]
    : value.split(',').map(role => role.trim()).filter(role => role !== '')
  if (roles.length < 2) throw new Error('dev:team needs at least two roles')
  if (new Set(roles).size !== roles.length) throw new Error('dev:team role list contains duplicates')
  for (const role of roles) {
    if (!(TEAM_COMPANY_ROLE_IDS as readonly string[]).includes(role)) throw new Error(`unknown company role: ${role}`)
  }
  return roles
}

/** True when a process command line is the dev:team launcher (never a window/other tsx script). */
export function teamLauncherCommandMatches(commandLine: string): boolean {
  // BUG-877：真实 argv 里 `tools/dev/team.ts` 前面是空格（相对路径），分隔符集要含 \s。
  return /(?:^|[\\/\s])tools[\\/]dev[\\/]team\.ts(?:\s|$)/u.test(commandLine)
}


/** BUG-865: a ps-matched team launcher must also own the same --base, not merely run team.ts. */
export function teamLauncherCommandBaseMatches(
  commandLine: string,
  base: string,
  defaultBase?: string,
): boolean {
  if (!teamLauncherCommandMatches(commandLine)) return false
  const match = /(?:^|\s)--base(?:\s+|=)(?:"([^"]*)"|'([^']*)'|(\S+))/u.exec(commandLine)
  const raw = match?.[1] ?? match?.[2] ?? match?.[3]
  if (raw === undefined) return defaultBase !== undefined && resolve(defaultBase) === resolve(base)
  return resolve(raw) === resolve(base)
}

export type PreviousTeamAction =
  | { readonly action: 'skip'; readonly reason: 'self' | 'not-running'; readonly pid: number }
  | { readonly action: 'stop'; readonly pid: number }
  | { readonly action: 'reject'; readonly pid: number }

/**
 * Decide whether --restart should stop, skip, or reject a previous team.json launcher PID (BUG-830).
 * Checks liveness BEFORE ownership so stale manifests never fail on exited PIDs.
 */
export function decidePreviousTeamAction(
  manifestText: string,
  deps: {
    readonly isAlive: (pid: number) => boolean
    readonly ownsBase: (pid: number) => boolean
    readonly selfPid: number
  },
): PreviousTeamAction {
  let manifest: { readonly teamPid?: unknown }
  try {
    const parsed: unknown = JSON.parse(manifestText)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('not an object')
    }
    manifest = parsed
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`--restart: malformed team.json (${detail}); remove or inspect it and retry`)
  }
  const pid = manifest.teamPid
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0) {
    throw new Error('--restart: team.json has no valid teamPid (old manifest); stop the old dev:team manually and retry')
  }
  if (pid === deps.selfPid) return { action: 'skip', reason: 'self', pid }
  if (!deps.isAlive(pid)) return { action: 'skip', reason: 'not-running', pid }
  if (!deps.ownsBase(pid)) return { action: 'reject', pid }
  return { action: 'stop', pid }
}

function readCompanyIdFromHubDb(hubDbPath: string): string | undefined {
  if (!existsSync(hubDbPath)) return undefined
  const db = new DatabaseSync(hubDbPath, { readOnly: true, timeout: 5000 })
  try {
    const queries = [
      'SELECT company_id FROM seats ORDER BY updated_at DESC LIMIT 1',
      'SELECT company_id FROM messages ORDER BY seq DESC LIMIT 1',
      'SELECT company_id FROM docs ORDER BY updated_at DESC LIMIT 1',
    ]
    for (const sql of queries) {
      try {
        const row = db.prepare(sql).get() as { readonly company_id?: unknown } | undefined
        if (typeof row?.company_id === 'string' && row.company_id.trim() !== '') return row.company_id
      } catch {
        // intentional-fallback: table may not exist yet in a freshly created or partial Hub DB
      }
    }
    return undefined
  } finally {
    db.close()
  }
}

/**
 * Reuse the persisted Hub companyId across restarts so existing SQLite rows stay reachable (BUG-830).
 * Priority: existing hub.sqlite rows (seats/messages/docs) -> team.json hub.companyId -> generator.
 */
export function resolveHubCompanyId(
  base: string,
  hubDbPath: string,
  generateId: () => string = () => `dev-team-${randomBytes(4).toString('hex')}`,
): string {
  const fromDb = readCompanyIdFromHubDb(hubDbPath)
  if (fromDb !== undefined) return fromDb
  const manifestPath = join(base, 'team.json')
  if (existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        readonly hub?: { readonly companyId?: unknown }
      }
      const companyId = parsed.hub?.companyId
      if (typeof companyId === 'string' && companyId.trim() !== '') return companyId
    } catch {
      // intentional-fallback: malformed team.json falls through to a fresh companyId
    }
  }
  return generateId()
}

export interface TeamNodeLayout {
  readonly base: string
  readonly role: string
  readonly port: number
  readonly home: string
  readonly workspace: string
  readonly dutyWorkspace: string
  readonly logDir: string
  readonly logFile: string
}

export interface TeamCollaborationSeat {
  readonly mode: 'remote'
  readonly node: string
  readonly url: string
}

export interface TeamCollaboration {
  readonly enabled: true
  readonly self: string
  readonly seats: { readonly [seat: string]: TeamCollaborationSeat }
  readonly hub?: TeamHubConfig
  readonly tier1Scope?: TeamTier1Scope
}

export interface TeamHubConfig {
  readonly url: string
  readonly companyId: string
}

export type TeamTier1Scope = 'consult-only' | 'draft'

export function teamNodeLayout(base: string, role: string, port: number): TeamNodeLayout {
  const nodeBase = join(base, role)
  const home = join(nodeBase, 'home')
  return {
    base,
    role,
    port,
    home,
    workspace: join(nodeBase, 'company-workspace'),
    dutyWorkspace: join(home, TEAM_DUTY_WORKSPACE_DIRNAME),
    logDir: join(nodeBase, 'logs'),
    logFile: join(nodeBase, 'logs', 'node.log'),
  }
}

/** Child environment: isolated homes, browser off, and no token inherited from the launcher. */
export function teamChildEnvironment(parent: NodeJS.ProcessEnv, node: TeamNodeLayout): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...parent,
    DSH_HOME: node.home,
    DSH_COMPANY_HOME: node.workspace,
    DSH_COMPANY_BROWSER: 'off',
  }
  delete env.COMPANY_NODE_TOKEN
  delete env.COMPANY_HUB_TOKEN
  return env
}

/** Seat table for one node: every other team node is remote; self is not listed. */
export function teamCollaboration(
  self: string,
  nodes: readonly TeamNodeLayout[],
  hub?: TeamHubConfig,
  tier1Scope?: TeamTier1Scope,
): TeamCollaboration {
  const seats: { [seat: string]: TeamCollaborationSeat } = {}
  for (const node of nodes) {
    if (node.role === self) continue
    seats[node.role] = {
      mode: 'remote',
      node: node.role,
      url: `http://127.0.0.1:${String(node.port)}`,
    }
  }
  return {
    enabled: true,
    self,
    seats,
    ...(hub === undefined ? {} : { hub }),
    ...(tier1Scope === undefined ? {} : { tier1Scope }),
  }
}

/** Return roles not yet registered in Hub SQLite so restarts never overwrite rotated epochs/tokens (BUG-764). */
export function missingHubBootstrapRoles(
  existingSeats: readonly { readonly seat: string }[],
  roles: readonly string[],
): string[] {
  const existing = new Set(existingSeats.map(row => row.seat))
  return roles.filter(role => !existing.has(role))
}

/**
 * Return already-registered roles whose bootstrap env token no longer matches Hub SQLite.
 * Complements missingHubBootstrapRoles (BUG-764): never rolls back Hub epochs, only flags drift (BUG-806).
 */
export function mismatchedHubBootstrapRoles(
  existingSeats: readonly { readonly seat: string }[],
  roles: readonly string[],
  authenticateSeat: (token: string) => { readonly seat: string } | undefined,
  roleTokens: ReadonlyMap<string, string>,
): string[] {
  const existing = new Set(existingSeats.map(row => row.seat))
  const drifted: string[] = []
  for (const role of roles) {
    if (!existing.has(role)) continue
    const token = roleTokens.get(role)
    if (token === undefined || token === '' || authenticateSeat(token)?.seat !== role) {
      drifted.push(role)
    }
  }
  return drifted
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function parseRemoteSeats(value: unknown, self: string): { readonly [seat: string]: TeamCollaborationSeat } | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const out: { [seat: string]: TeamCollaborationSeat } = {}
  for (const [seat, entry] of Object.entries(value)) {
    if (seat === self) return undefined
    if (!(TEAM_COMPANY_ROLE_IDS as readonly string[]).includes(seat)) return undefined
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return undefined
    const row = entry as { readonly mode?: unknown; readonly node?: unknown; readonly url?: unknown }
    if (row.mode !== 'remote') return undefined
    if (typeof row.node !== 'string' || row.node.trim() === '') return undefined
    if (typeof row.url !== 'string' || !isHttpUrl(row.url)) return undefined
    out[seat] = { mode: 'remote', node: row.node, url: row.url }
  }
  return out
}

/** Seed collaboration.json on empty volumes; keep previously synced remote seats on restart (BUG-762). */
export function seedOrMergeNodeCollaboration(
  existingText: string | undefined,
  seed: TeamCollaboration,
): string {
  if (existingText !== undefined) {
    try {
      const parsed: unknown = JSON.parse(existingText)
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        const record = parsed as {
          readonly enabled?: unknown
          readonly self?: unknown
          readonly seats?: unknown
          readonly hub?: unknown
          readonly pulseOptIn?: unknown
        }
        const existingHub = typeof record.hub === 'object' && record.hub !== null && !Array.isArray(record.hub)
          ? record.hub as { readonly companyId?: unknown }
          : undefined
        const sameCompany = seed.hub === undefined || existingHub === undefined
          ? true
          : existingHub.companyId === seed.hub.companyId
        const preservedSeats = record.enabled === true && record.self === seed.self && sameCompany
          ? parseRemoteSeats(record.seats, seed.self)
          : undefined
        if (preservedSeats !== undefined) {
          return `${JSON.stringify({
            enabled: true,
            self: seed.self,
            seats: preservedSeats,
            ...(seed.hub === undefined ? {} : { hub: seed.hub }),
            ...(seed.tier1Scope === undefined ? {} : { tier1Scope: seed.tier1Scope }),
            ...(record.pulseOptIn === true ? { pulseOptIn: true } : record.pulseOptIn === false ? { pulseOptIn: false } : {}),
          }, null, 2)}\n`
        }
      }
    } catch {
      /* intentional-fallback: malformed existing file is replaced by the clean seed */
    }
  }
  return `${JSON.stringify(seed, null, 2)}\n`
}

/** Per-node home layer: only this seat's company-role preset stays enabled, default = self. */
export function teamNodePresetPatch(self: string): string {
  if (!(TEAM_COMPANY_ROLE_IDS as readonly string[]).includes(self)) {
    throw new Error(`unknown company role for node patch: ${self}`)
  }
  const lines = [
    '# generated by pnpm dev:team — one company-role preset per node (S1)',
    '- id: agent-preset-registry',
    '  config:',
    `    default: ${self}`,
  ]
  for (const role of TEAM_COMPANY_ROLE_IDS) {
    if (role === self) continue
    lines.push(`- id: preset-${role}`, '  disabled: true')
  }
  return `${lines.join('\n')}\n`
}


/** BUG-877：dev:team node 子进程的命令行匹配（真实 argv 是相对 `vendor/...`，前面是空格）。 */
export function teamNodeCommandMatches(commandLine: string, port: number): boolean {
  return /(?:^|[\\/\s])vendor[\\/]dsh[\\/]apps[\\/]cli[\\/]src[\\/]bin\.ts(?:\s|$)/u.test(commandLine)
    && new RegExp(`(?:^|\\s)--port\\s+${String(port)}(?:\\s|$)`, 'u').test(commandLine)
}

/** BUG-1128：lstatSync 识别悬空或错目标软链并安全重建（避免 existsSync 返回 false 后 symlinkSync 抛 EEXIST）。 */
export function ensureProfilesLink(home: string, profilesDir: string): void {
  if (!existsSync(profilesDir)) throw new Error(`dev home profiles missing: ${profilesDir}`)
  const link = join(home, 'profiles')
  try {
    const info = lstatSync(link)
    if (!info.isSymbolicLink()) return
    const current = readlinkSync(link)
    if (resolve(dirname(link), current) === resolve(profilesDir)) return
    unlinkSync(link)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  symlinkSync(profilesDir, link, 'dir')
}
