#!/usr/bin/env node
// 状态：常驻（repo dev-only）
// 何时跑：本机起 2–3 个 company 节点（S1 直连或 S2 Hub 协作）时；每节点独立 home/公司盘/duty 盘/日志。
// 用法：pnpm dev:team [--base <dir>] [--roles ceo,cfo,cmo] [--no-build] [--with-hub] [--restart]
// 端口：内部先探测空闲 127.0.0.1 端口再 spawn，默认无固定端口；结果写 <base>/team.json（0600）。
// 门禁：写入 owner/duty 盘后、spawn 前调用盘独立性门禁；多节点子环境固定 DSH_COMPANY_BROWSER=off。
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { chmodSync, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync, type WriteStream } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:net'
import { join, resolve } from 'node:path'
import { repositoryRoot } from '../lib/core/repository-layout.ts'
import {
  decidePreviousTeamAction,
  ensureProfilesLink,
  parseTeamRoles,
  resolveHubCompanyId,
  TEAM_DEFAULT_ROLES,
  teamChildEnvironment,
  teamCollaboration,
  teamLauncherCommandBaseMatches,
  teamNodeCommandMatches,
  teamNodeLayout,
  teamNodePresetPatch,
  type TeamHubConfig,
  type TeamNodeLayout,
  type TeamTier1Scope,
} from '../lib/dev/team.ts'
import { parseEnvAssignmentLine } from '../lib/dev/rotate-seats.ts'
import { redactTokenUrls } from '../lib/session/session-diagnose.ts'
import {
  applyBootstrap,
  planBootstrap,
} from '../../packages/company-pack/src/host/run-bundle/bootstrap.ts'
import {
  planBundleManifest,
  writeBundleManifest,
  type PackMetadata,
} from '../../packages/company-pack/src/host/run-bundle/bundle-manifest.ts'
import { COMPANY_HUB_TOKEN_ENV, COMPANY_NODE_TOKEN_ENV } from '../../packages/company-pack/src/host/company-node/provider.ts'
import { HubStore } from '../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer, type HubServerHandle } from '../../packages/company-pack/src/host/hub/hub-server.ts'
import { teamDiskProblems } from '../../packages/company-pack/src/host/company-node/team-disks.ts'

const ROOT = repositoryRoot
const DEFAULT_BASE = join(ROOT, 'runtime/e2e/team-sim')
const ANSI = /\u001b\[[0-9;]*m/gu

interface Options {
  readonly base: string
  readonly roles: readonly string[]
  readonly build: boolean
  readonly withHub: boolean
  readonly draftRoles: readonly string[]
  readonly restart: boolean
}

interface RunningNode {
  readonly node: TeamNodeLayout
  readonly child: ChildProcess
  readonly log: WriteStream
  readonly ready: Promise<string>
}

function parseOptions(argv: readonly string[]): Options {
  let base = DEFAULT_BASE
  let roles: string[] = [...TEAM_DEFAULT_ROLES]
  let build = true
  let withHub = false
  let draftRoles: string[] = []
  let restart = false
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--base') {
      const value = argv[index + 1]
      if (value === undefined) throw new Error('--base requires a directory')
      base = resolve(ROOT, value)
      index += 1
    } else if (arg === '--roles') {
      const value = argv[index + 1]
      if (value === undefined) throw new Error('--roles requires a comma-separated role list')
      roles = parseTeamRoles(value)
      index += 1
    } else if (arg === '--no-build') {
      build = false
    } else if (arg === '--with-hub') {
      withHub = true
    } else if (arg === '--restart') {
      restart = true
    } else if (arg === '--draft-roles') {
      const value = argv[index + 1]
      if (value === undefined) throw new Error('--draft-roles requires a comma-separated role list')
      draftRoles = value.split(',').map(role => role.trim()).filter(role => role !== '')
      index += 1
    } else if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    } else {
      throw new Error(`unknown argument: ${arg}`)
    }
  }
  for (const role of draftRoles) {
    if (!roles.includes(role)) throw new Error(`draft role ${role} is not a team node`)
  }
  return { base, roles, build, withHub, draftRoles, restart }
}

function printHelp(): void {
  console.log('Usage: pnpm dev:team [--base <dir>] [--roles ceo,cfo,cmo] [--no-build] [--with-hub] [--draft-roles cfo] [--restart]')
  console.log('Starts independent company nodes on free 127.0.0.1 ports, writes profiles/token and team.json.')
  console.log('--with-hub also starts the S2 Hub and registers per-node hub tokens.')
}

function buildPack(): void {
  const tsc = join(ROOT, 'node_modules/.bin/tsc')
  const tsdown = join(ROOT, 'node_modules/.bin/tsdown')
  const tscResult = spawnSync(tsc, ['-b', 'packages/company-pack'], { cwd: ROOT, stdio: 'inherit' })
  if (tscResult.status !== 0) throw new Error(`company-pack tsc build failed (${String(tscResult.status)})`)
  const tsdownResult = spawnSync(tsdown, [], { cwd: join(ROOT, 'packages/company-pack'), stdio: 'inherit' })
  if (tsdownResult.status !== 0) throw new Error(`company-pack tsdown build failed (${String(tsdownResult.status)})`)
}

function packMetadata(): PackMetadata {
  const file = join(ROOT, 'packages/company-pack/package.json')
  const pkg = JSON.parse(readFileSync(file, 'utf8')) as { name?: unknown; version?: unknown }
  if (typeof pkg.name !== 'string' || typeof pkg.version !== 'string') {
    throw new Error(`cannot read company-pack metadata from ${file}`)
  }
  return { name: pkg.name, version: pkg.version }
}

function seedDisk(base: TeamNodeLayout, workspace: string, contentDir: string, pack: PackMetadata): void {
  mkdirSync(workspace, { recursive: true })
  const bootstrap = planBootstrap(contentDir, workspace)
  if (bootstrap.error !== undefined) throw new Error(`${base.role}: bootstrap plan failed: ${bootstrap.error}`)
  const applied = applyBootstrap(bootstrap)
  for (const warning of applied.warnings) console.warn(`dev:team ${base.role}: bootstrap warning: ${warning}`)
  const manifest = planBundleManifest({ dshHome: base.home, workspace, pack })
  if (manifest.error !== undefined) throw new Error(`${base.role}: bundle manifest failed: ${manifest.error}`)
  const written = writeBundleManifest(manifest)
  if (written.fallback !== undefined) console.warn(`dev:team ${base.role}: manifest fallback: ${written.fallback}`)
}

function seedNode(
  node: TeamNodeLayout,
  nodes: readonly TeamNodeLayout[],
  contentDir: string,
  pack: PackMetadata,
  token: string,
  hub: TeamHubConfig | undefined,
  hubToken: string | undefined,
  tier1Scope: TeamTier1Scope | undefined,
): void {
  mkdirSync(node.home, { recursive: true })
  mkdirSync(node.logDir, { recursive: true, mode: 0o700 })
  mkdirSync(node.workspace, { recursive: true })
  chmodSync(node.home, 0o700)
  chmodSync(node.logDir, 0o700)
  seedDisk(node, node.workspace, contentDir, pack)
  seedDisk(node, node.dutyWorkspace, contentDir, pack)
  const collaborationPath = join(node.workspace, '.dsh-company', 'collaboration.json')
  const nextCollaboration = teamCollaboration(node.role, nodes, hub, tier1Scope)
  let preservedPulseOptIn: boolean | undefined
  if (existsSync(collaborationPath)) {
    try {
      const existing = JSON.parse(readFileSync(collaborationPath, 'utf8')) as { readonly pulseOptIn?: unknown }
      if (typeof existing.pulseOptIn === 'boolean') preservedPulseOptIn = existing.pulseOptIn
    } catch {
      // intentional-fallback: malformed collaboration.json is reseeded from the team topology
    }
  }
  writeFileSync(
    collaborationPath,
    `${JSON.stringify(
      preservedPulseOptIn === undefined ? nextCollaboration : { ...nextCollaboration, pulseOptIn: preservedPulseOptIn },
      null,
      2,
    )}\n`,
  )
  writeFileSync(join(node.home, 'cordis.patch.yml'), teamNodePresetPatch(node.role))
  writeTokenEnvFile(join(node.home, '.env'), token, hubToken)
  ensureProfilesLink(node.home, join(process.env.DSH_DEV_HOME ?? join(ROOT, 'runtime/harness-home'), 'profiles'))
}

function writeTokenEnvFile(path: string, token: string, hubToken: string | undefined): void {
  let lines: string[] = []
  if (existsSync(path)) lines = readFileSync(path, 'utf8').split(/\r?\n/u)
  // BUG-1129: reuse shared dotenv parser so export / export\t / indented stale token lines are replaced.
  const kept = lines.filter((line) => {
    const parsed = parseEnvAssignmentLine(line)
    if (parsed === null) return true
    return parsed.key !== COMPANY_NODE_TOKEN_ENV && parsed.key !== COMPANY_HUB_TOKEN_ENV
  })
  while (kept.length > 0 && kept[kept.length - 1] === '') kept.pop()
  kept.push(`${COMPANY_NODE_TOKEN_ENV}=${token}`)
  if (hubToken !== undefined) kept.push(`${COMPANY_HUB_TOKEN_ENV}=${hubToken}`)
  writeFileSync(path, `${kept.join('\n')}\n`, { mode: 0o600 })
  chmodSync(path, 0o600)
}

async function reservePorts(count: number): Promise<number[]> {
  const servers = await Promise.all(Array.from({ length: count }, () => new Promise<Server>((resolveServer, rejectServer) => {
    const server = createServer()
    server.once('error', rejectServer)
    server.listen(0, '127.0.0.1', () => { resolveServer(server) })
  })))
  const ports = servers.map((server) => {
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('cannot resolve a free port')
    return address.port
  })
  await Promise.all(servers.map(server => new Promise<void>((resolveClose, rejectClose) => {
    server.close((error) => { if (error !== undefined) rejectClose(error); else resolveClose() })
  })))
  return ports
}

function runningNode(node: TeamNodeLayout): RunningNode {
  if (!existsSync(node.logFile)) writeFileSync(node.logFile, '', { mode: 0o600 })
  chmodSync(node.logFile, 0o600)
  const log = createWriteStream(node.logFile, { flags: 'a', mode: 0o600 })
  const args = [
    '--import', 'tsx/esm',
    'vendor/dsh/apps/cli/src/bin.ts',
    '--profile', 'company',
    '--',
    '--port', String(node.port),
    '--no-open',
  ]
  const child = spawn(process.execPath, args, {
    cwd: ROOT,
    env: teamChildEnvironment(process.env, node),
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  let pendingStdout = ''
  let pendingStderr = ''
  let settled = false
  const flushLineBuffer = (stream: 'stdout' | 'stderr', text: string, flushRemainder: boolean): void => {
    const combined = (stream === 'stdout' ? pendingStdout : pendingStderr) + text
    const lastNewline = combined.lastIndexOf('\n')
    if (lastNewline >= 0) {
      log.write(redactTokenUrls(combined.slice(0, lastNewline + 1)))
      const rest = combined.slice(lastNewline + 1)
      if (stream === 'stdout') pendingStdout = rest
      else pendingStderr = rest
    } else if (stream === 'stdout') {
      pendingStdout = combined
    } else {
      pendingStderr = combined
    }
    if (flushRemainder) {
      const remainder = stream === 'stdout' ? pendingStdout : pendingStderr
      if (remainder !== '') log.write(redactTokenUrls(remainder))
      if (stream === 'stdout') pendingStdout = ''
      else pendingStderr = ''
    }
  }
  const ready = new Promise<string>((resolveReady, rejectReady) => {
    const pattern = new RegExp(`http://127\\.0\\.0\\.1:${String(node.port)}/\\?token=\\S+`, 'u')
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      rejectReady(new Error(`${node.role} boot timeout\n${redactTokenUrls(output.slice(-3000))}`))
    }, 180_000)
    const onData = (stream: 'stdout' | 'stderr', chunk: Buffer | string): void => {
      const text = chunk.toString()
      flushLineBuffer(stream, text, false)
      output = `${output}${text}`.replace(ANSI, '')
      if (output.length > 128_000) output = output.slice(-64_000)
      if (settled) return
      const match = pattern.exec(output)
      if (match !== null) {
        settled = true
        clearTimeout(timer)
        resolveReady(match[0])
      }
    }
    child.stdout.on('data', (chunk: Buffer | string) => { onData('stdout', chunk) })
    child.stderr.on('data', (chunk: Buffer | string) => { onData('stderr', chunk) })
    child.stdout.once('end', () => { flushLineBuffer('stdout', '', true) })
    child.stderr.once('end', () => { flushLineBuffer('stderr', '', true) })
    child.once('exit', (code, signal) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        rejectReady(new Error(`${node.role} exited before ready (${String(code ?? signal)})\n${redactTokenUrls(output.slice(-3000))}`))
      }
    })
  })
  return { node, child, log, ready }
}

function writeTeamManifest(
  base: string,
  running: readonly RunningNode[],
  urls: readonly string[],
  tokenEnvPath: string,
  hub: TeamHubConfig & { readonly dbPath: string } | undefined,
): string {
  const manifestPath = join(base, 'team.json')
  const manifest = {
    version: 1,
    teamPid: process.pid,
    base,
    ...(hub === undefined ? {} : { hub }),
    nodes: running.map((entry, index) => ({
      role: entry.node.role,
      pid: entry.child.pid ?? null,
      port: entry.node.port,
      url: urls[index],
      home: entry.node.home,
      workspace: entry.node.workspace,
      dutyWorkspace: entry.node.dutyWorkspace,
      logFile: entry.node.logFile,
      tokenEnv: tokenEnvPath.replace('{role}', entry.node.role),
    })),
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
  chmodSync(manifestPath, 0o600)
  return manifestPath
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException | undefined)?.code === 'EPERM'
  }
}

function launcherOwnsBase(pid: number, base: string): boolean {
  // BUG-1126: fail closed unless `ps` confirms both the dev:team launcher command and matching --base.
  const ps = spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' })
  return ps.status === 0 && teamLauncherCommandBaseMatches(ps.stdout, base, join(ROOT, 'runtime/e2e/team-sim'))
}

function teamNodeProcessMatches(pid: number, port: number): boolean {
  const ps = spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' })
  if (ps.status !== 0) return false
  return teamNodeCommandMatches(ps.stdout, port)
}

async function stopOrphanTeamNodes(manifestText: string): Promise<void> {
  let parsed: { readonly nodes?: readonly { readonly pid?: unknown; readonly port?: unknown }[] }
  try {
    parsed = JSON.parse(manifestText) as typeof parsed
  } catch {
    return
  }
  for (const node of parsed.nodes ?? []) {
    const pid = node.pid
    const port = node.port
    if (typeof pid !== 'number' || typeof port !== 'number' || !processAlive(pid)) continue
    if (!teamNodeProcessMatches(pid, port)) continue
    try { process.kill(pid, 'SIGTERM') } catch { /* intentional-fallback: already exited */ }
    const deadline = Date.now() + 2_000
    while (Date.now() < deadline && processAlive(pid)) await new Promise(resolveSleep => setTimeout(resolveSleep, 100))
    if (processAlive(pid)) { try { process.kill(pid, 'SIGKILL') } catch { /* intentional-fallback: already exited */ } }
  }
}

async function stopPreviousTeam(base: string): Promise<void> {
  const manifestPath = join(base, 'team.json')
  if (!existsSync(manifestPath)) return
  const manifestText = readFileSync(manifestPath, 'utf8')
  const decision = decidePreviousTeamAction(manifestText, {
    isAlive: processAlive,
    ownsBase: pid => launcherOwnsBase(pid, base),
    selfPid: process.pid,
  })
  if (decision.action === 'skip') {
    if (decision.reason === 'not-running') {
      console.log(`dev:team: stale team.json pid=${decision.pid} is not running; continuing`)
      await stopOrphanTeamNodes(manifestText)
    }
    return
  }
  if (decision.action === 'reject') {
    throw new Error(`--restart: pid ${decision.pid} is not a dev:team launcher; refusing to stop it`)
  }
  const { pid } = decision
  console.log(`dev:team: stopping previous launcher pid=${pid}`)
  process.kill(pid, 'SIGTERM')
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline && processAlive(pid)) {
    await new Promise(resolveSleep => setTimeout(resolveSleep, 200))
  }
  if (processAlive(pid)) {
    process.kill(pid, 'SIGKILL')
    await new Promise(resolveSleep => setTimeout(resolveSleep, 200))
  }
  if (processAlive(pid)) throw new Error(`--restart: previous launcher pid ${pid} did not exit`)
  await new Promise(resolveSleep => setTimeout(resolveSleep, 300))
  await stopOrphanTeamNodes(manifestText)
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2))
  if (options.restart) await stopPreviousTeam(options.base)
  mkdirSync(options.base, { recursive: true })
  if (options.build) buildPack()
  const profilesDir = join(process.env.DSH_DEV_HOME ?? join(ROOT, 'runtime/harness-home'), 'profiles')
  if (!existsSync(join(profilesDir, 'company'))) {
    throw new Error(`company profile missing under ${profilesDir}; source tools/dev/env.sh and install the company profile first`)
  }
  const contentDir = join(ROOT, 'packages/company-pack/content')
  const pack = packMetadata()
  const ports = await reservePorts(options.roles.length)
  const nodes = options.roles.map((role, index) => {
    const port = ports[index]
    if (port === undefined) throw new Error('free port allocation failed')
    return teamNodeLayout(options.base, role, port)
  })
  const token = randomBytes(32).toString('hex')
  let hubServer: HubServerHandle | undefined
  let hubStore: HubStore | undefined
  let hub: TeamHubConfig | undefined
  let hubDbPath: string | undefined
  const hubTokens = new Map<string, string>()
  if (options.withHub) {
    const hubDir = join(options.base, 'hub')
    mkdirSync(hubDir, { recursive: true })
    hubDbPath = join(hubDir, 'hub.sqlite')
    const companyId = resolveHubCompanyId(options.base, hubDbPath)
    hubStore = new HubStore({ dbPath: hubDbPath, companyId })
    const pulseSeats = (process.env.DSH_HUB_PULSE_SEATS ?? '')
      .split(',')
      .map(seat => seat.trim())
      .filter(seat => seat !== '')
    hubServer = await startHubServer({
      store: hubStore,
      adminToken: randomBytes(32).toString('hex'),
      port: 0,
      ...(pulseSeats.length === 0 ? {} : { pulseSeats }),
    })
    hub = { url: hubServer.url, companyId }
    for (const node of nodes) {
      const hubToken = randomBytes(32).toString('hex')
      hubTokens.set(node.role, hubToken)
      hubStore.registerSeat({
        seat: node.role,
        nodeId: node.role,
        endpoint: `http://127.0.0.1:${String(node.port)}`,
        token: hubToken,
      })
    }
  }
  const draftRoles = new Set(options.draftRoles)
  for (const node of nodes) {
    seedNode(node, nodes, contentDir, pack, token, hub, hubTokens.get(node.role),
      draftRoles.has(node.role) ? 'draft' : undefined)
  }
  const problems = teamDiskProblems(nodes)
  if (problems.length > 0) {
    for (const problem of problems) console.error(`dev:team gate: ${problem.role}/${problem.disk} ${problem.code}: ${problem.reason}`)
    throw new Error(`refusing to spawn: ${String(problems.length)} company disk independence problem(s)`)
  }
  const running = nodes.map(runningNode)
  let urls: string[]
  try {
    urls = await Promise.all(running.map(entry => entry.ready))
  } catch (error) {
    for (const entry of running) entry.child.kill('SIGTERM')
    for (const entry of running) entry.log.end()
    throw error
  }
  const tokenEnvPattern = join(options.base, '{role}', 'home', '.env')
  const manifestPath = writeTeamManifest(options.base, running, urls, tokenEnvPattern,
    hub === undefined || hubDbPath === undefined ? undefined : { ...hub, dbPath: hubDbPath })
  console.log(`team-sim base: ${options.base}`)
  running.forEach((entry, index) => {
    const url = urls[index]
    if (url === undefined) throw new Error(`missing url for ${entry.node.role}`)
    console.log(`READY ${entry.node.role} ${url} log=${entry.node.logFile}`)
  })
  console.log(`TEAM_READY ${manifestPath}`)
  let stopping = false
  const stop = async (code: number): Promise<void> => {
    if (stopping) return
    stopping = true
    // BUG-1127: attach close listeners BEFORE awaiting hubServer.close() and skip already-exited children.
    let remaining = 0
    let hubClosed = false
    const maybeExit = (): void => {
      if (hubClosed && remaining === 0) process.exit(code)
    }
    for (const entry of running) {
      if (entry.child.exitCode !== null || entry.child.signalCode !== null) {
        entry.log.end()
        continue
      }
      remaining += 1
      entry.child.once('close', () => {
        entry.log.end()
        remaining -= 1
        maybeExit()
      })
    }
    for (const entry of running) entry.child.kill('SIGTERM')
    const force = setTimeout(() => {
      for (const entry of running) entry.child.kill('SIGKILL')
      process.exit(code)
    }, 10_000)
    force.unref()
    try {
      if (hubServer !== undefined) await hubServer.close()
    } catch (error: unknown) {
      console.error(`dev:team: hub close failed: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      hubStore?.close()
      hubClosed = true
      maybeExit()
    }
  }
  process.on('SIGINT', () => { void stop(0) })
  process.on('SIGTERM', () => { void stop(0) })
  for (const entry of running) {
    entry.child.once('exit', (code, signal) => {
      if (!stopping) {
        console.error(`dev:team: ${entry.node.role} exited (${String(code ?? signal)}); see ${entry.node.logFile}`)
        void stop(1)
      }
    })
  }
  await new Promise<void>(() => {})
}

await main().catch((error: unknown) => {
  console.error(`dev:team: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
