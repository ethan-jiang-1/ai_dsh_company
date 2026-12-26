#!/usr/bin/env node
// 状态：常驻（S4-local 的单个席位容器入口）
// 何时跑：docker compose up 时由 tools/deploy/compose.yaml 的 node 服务调用；每角色一个独立容器。
/**
 * S4-local: one company seat in one container.
 *
 * Seeds its own independent DSH home / owner workspace / duty workspace on a
 * persistent volume, writes the collaboration seat table (Hub mode), and boots
 * the same company profile used by local dev. The browser-facing host port and
 * public URL are environment-driven; the listener binds the container NIC IP
 * because the DSH webserver refuses 0.0.0.0.
 */
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join, resolve } from 'node:path'
import { applyBootstrap, planBootstrap } from '../../packages/company-pack/src/host/run-bundle/bootstrap.ts'
import {
  planBundleManifest,
  writeBundleManifest,
  type PackMetadata,
} from '../../packages/company-pack/src/host/run-bundle/bundle-manifest.ts'
import { parseEnvAssignmentLine } from '../lib/dev/rotate-seats.ts'
import { seedOrMergeNodeCollaboration, teamNodePresetPatch, type TeamTier1Scope } from '../lib/dev/team.ts'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'

interface SeatRow {
  readonly url?: unknown
}

function env(name: string): string {
  const value = process.env[name]
  if (value === undefined || value.trim() === '') throw new Error(`s4-local: missing ${name}`)
  return value
}

function optionalEnv(name: string): string | undefined {
  const value = process.env[name]
  return value === undefined || value.trim() === '' ? undefined : value
}

function firstNonLoopbackIPv4(): string {
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) return entry.address
    }
  }
  throw new Error('s4-local: no non-loopback IPv4 interface; set DSH_NODE_HOST explicitly')
}

function readPack(): PackMetadata {
  const file = join(ROOT, 'packages/company-pack/package.json')
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { readonly name?: unknown; readonly version?: unknown }
  if (typeof parsed.name !== 'string' || typeof parsed.version !== 'string') {
    throw new Error(`s4-local: cannot read pack metadata from ${file}`)
  }
  return { name: parsed.name, version: parsed.version }
}

function assertNotSymlink(path: string, label: string): void {
  try {
    if (lstatSync(path).isSymbolicLink()) throw new Error(`s4-local: refusing symlink at ${label}: ${path}`)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
}

function ensureProfile(dshHome: string): void {
  const profile = join(dshHome, 'profiles', 'company')
  const packageFile = join(profile, 'package.json')
  if (!existsSync(packageFile)) {
    mkdirSync(join(profile, 'node_modules'), { recursive: true })
    writeFileSync(packageFile, `${JSON.stringify({
      name: 'dsh-profile-company',
      private: true,
      dependencies: { 'dsh-company-pack': `file:${join(ROOT, 'packages/company-pack')}` },
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-company-pack'] } },
    }, null, 2)}\n`)
    writeFileSync(join(profile, 'cordis.yml'), '[]\n')
    writeFileSync(join(profile, 'cordis.patch.yml'), '[]\n')
  }
  const link = join(profile, 'node_modules', 'dsh-company-pack')
  let linkStat: ReturnType<typeof lstatSync> | undefined
  try { linkStat = lstatSync(link) } catch { linkStat = undefined }
  if (linkStat === undefined) {
    symlinkSync(join(ROOT, 'packages/company-pack'), link, 'dir')
  } else if (linkStat.isSymbolicLink() && !existsSync(link)) {
    // BUG-865: existsSync() is false for a dangling symlink; lstat + unlink avoids the EEXIST loop.
    unlinkSync(link)
    symlinkSync(join(ROOT, 'packages/company-pack'), link, 'dir')
  }
}

function seedDisk(disk: string, dshHome: string, pack: PackMetadata): void {
  mkdirSync(disk, { recursive: true })
  const contentDir = join(ROOT, 'packages/company-pack/content')
  const bootstrap = planBootstrap(contentDir, disk)
  if (bootstrap.error !== undefined) throw new Error(`s4-local: bootstrap failed: ${bootstrap.error}`)
  const applied = applyBootstrap(bootstrap)
  for (const warning of applied.warnings) console.warn(`s4-local: bootstrap warning: ${warning}`)
  const manifest = planBundleManifest({ dshHome, workspace: disk, pack })
  if (manifest.error !== undefined) throw new Error(`s4-local: bundle manifest failed: ${manifest.error}`)
  writeBundleManifest(manifest)
}

function writeNodeEnv(dshHome: string, nodeToken: string, hubToken: string): void {
  const file = join(dshHome, '.env')
  assertNotSymlink(file, '.env')
  let existing = ''
  try { existing = readFileSync(file, 'utf8') } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  // BUG-1129: reuse shared dotenv parser so export / export\t / indented stale token lines are stripped.
  const kept = existing.split(/\r?\n/u).filter((line) => {
    const parsed = parseEnvAssignmentLine(line)
    if (parsed === null) return true
    return !/^COMPANY_.*_TOKEN$/u.test(parsed.key)
  })
  while (kept.length > 0 && kept[kept.length - 1] === '') kept.pop()
  kept.push(`COMPANY_NODE_TOKEN=${nodeToken}`, `COMPANY_HUB_TOKEN=${hubToken}`)
  writeFileSync(file, `${kept.join('\n')}\n`, { mode: 0o600 })
  chmodSync(file, 0o600)
}

function seatTable(role: string, raw: string): { readonly [seat: string]: { readonly mode: 'remote'; readonly node: string; readonly url: string } } {
  const parsed = JSON.parse(raw) as { readonly [seat: string]: SeatRow }
  const seats: { [seat: string]: { readonly mode: 'remote'; readonly node: string; readonly url: string } } = {}
  for (const [seat, row] of Object.entries(parsed)) {
    if (seat === role) continue
    if (typeof row.url !== 'string' || row.url.trim() === '') throw new Error(`s4-local: seat ${seat} needs a url`)
    seats[seat] = { mode: 'remote', node: seat, url: row.url }
  }
  return seats
}

interface NodeEntryOptions {
  readonly bootstrapOnly: boolean
  readonly launchFile: string | undefined
}

function parseNodeEntryArgs(argv: readonly string[]): NodeEntryOptions {
  let bootstrapOnly = false
  let launchFile: string | undefined
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--bootstrap-only') {
      bootstrapOnly = true
    } else if (arg === '--launch-file') {
      const value = argv[i + 1]
      if (value === undefined || value.trim() === '' || value.startsWith('--')) {
        throw new Error('s4-local: --launch-file requires a non-empty file path')
      }
      launchFile = resolve(value)
      i += 1
    } else {
      throw new Error(`s4-local: unknown argument ${JSON.stringify(arg)}`)
    }
  }
  if (launchFile !== undefined && !bootstrapOnly) {
    throw new Error('s4-local: --launch-file requires --bootstrap-only')
  }
  return { bootstrapOnly, launchFile }
}

function assertSingleLine(value: string, label: string): string {
  if (/[\r\n\0]/u.test(value)) {
    throw new Error(`s4-local: ${label} must not contain CR, LF, or NUL characters`)
  }
  return value
}

function writeLaunchFile(launchFile: string, dshHome: string, workspace: string, args: readonly string[]): void {
  assertNotSymlink(launchFile, 'launch file')
  const lines = [
    `DSH_HOME=${assertSingleLine(dshHome, 'DSH_HOME')}`,
    `DSH_COMPANY_HOME=${assertSingleLine(workspace, 'DSH_COMPANY_HOME')}`,
    ...args.map((item, idx) => `ARG=${assertSingleLine(item, `launch arg[${String(idx)}]`)}`),
  ]
  writeFileSync(launchFile, `${lines.join('\n')}\n`, { mode: 0o600 })
  chmodSync(launchFile, 0o600)
}

async function main(): Promise<void> {
  const options = parseNodeEntryArgs(process.argv.slice(2))
  const role = env('DSH_NODE_ROLE')
  const dshHome = resolve(optionalEnv('DSH_HOME') ?? '/data/home')
  const workspace = resolve(optionalEnv('DSH_COMPANY_HOME') ?? '/data/workspace')
  const hubUrl = env('DSH_NODE_HUB_URL')
  const companyId = env('DSH_NODE_HUB_COMPANY_ID')
  const hubToken = env('DSH_NODE_HUB_TOKEN')
  const nodeToken = env('DSH_NODE_TOKEN')
  const tier1Scope = optionalEnv('DSH_NODE_TIER1_SCOPE')
  const seats = seatTable(role, env('DSH_NODE_SEATS'))

  mkdirSync(dshHome, { recursive: true })
  mkdirSync(workspace, { recursive: true })
  ensureProfile(dshHome)
  const pack = readPack()
  seedDisk(workspace, dshHome, pack)
  seedDisk(join(dshHome, 'duty-workspace'), dshHome, pack)
  if (tier1Scope !== undefined && tier1Scope !== 'consult-only' && tier1Scope !== 'draft') {
    throw new Error(`s4-local: invalid DSH_NODE_TIER1_SCOPE: ${tier1Scope}`)
  }
  const resolvedTier1Scope: TeamTier1Scope | undefined = tier1Scope
  const collaborationFile = join(workspace, '.dsh-company', 'collaboration.json')
  assertNotSymlink(collaborationFile, 'collaboration.json')
  assertNotSymlink(join(dshHome, 'cordis.patch.yml'), 'cordis.patch.yml')
  const existingCollaboration = existsSync(collaborationFile) ? readFileSync(collaborationFile, 'utf8') : undefined
  const nextCollaboration = seedOrMergeNodeCollaboration(existingCollaboration, {
    enabled: true,
    self: role,
    seats,
    hub: { url: hubUrl, companyId },
    ...(resolvedTier1Scope === undefined ? {} : { tier1Scope: resolvedTier1Scope }),
  })
  if (existingCollaboration !== nextCollaboration) writeFileSync(collaborationFile, nextCollaboration)
  writeFileSync(join(dshHome, 'cordis.patch.yml'), teamNodePresetPatch(role))
  writeNodeEnv(dshHome, nodeToken, hubToken)

  const host = optionalEnv('DSH_NODE_HOST') ?? firstNonLoopbackIPv4()
  if (host === '0.0.0.0' || host === '::') throw new Error('s4-local: refusing wildcard listener host')
  const port = Number(optionalEnv('DSH_NODE_PORT') ?? '3000')
  const publicUrl = optionalEnv('DSH_NODE_PUBLIC_URL')
  const trustedHosts = (optionalEnv('DSH_NODE_TRUSTED_HOSTS') ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(value => value !== '')
  const deployedClosureBin = join(ROOT, 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  const deployedDirectBin = join(ROOT, 'dsh', 'lib', 'bin.js')
  const deployedDshBin = existsSync(deployedClosureBin) ? deployedClosureBin : deployedDirectBin
  const dshEntryArgs = existsSync(deployedDshBin)
    ? [deployedDshBin]
    : ['--import', 'tsx/esm', join(ROOT, 'vendor/dsh/apps/cli/src/bin.ts')]
  const args = [
    ...dshEntryArgs,
    '--profile', 'company',
    '--',
    '--host', host,
    '--port', String(port),
    '--no-open',
  ]
  if (publicUrl !== undefined) args.push('--public-url', publicUrl)
  if (trustedHosts.length > 0) args.push('--trusted-host', ...trustedHosts)

  console.log(`s4-local: role=${role} host=${host}:${String(port)} workspace=${workspace}`)
  if (options.bootstrapOnly) {
    if (options.launchFile !== undefined) {
      writeLaunchFile(options.launchFile, dshHome, workspace, args)
    }
    return
  }
  const childEnv: NodeJS.ProcessEnv = { ...process.env }
  for (const key of Object.keys(childEnv)) {
    if (/^COMPANY_.*_TOKEN$/u.test(key)) childEnv[key] = undefined
  }
  const child = spawn(process.execPath, args, {
    cwd: ROOT,
    env: {
      ...childEnv,
      COMPANY_NODE_TOKEN: nodeToken,
      COMPANY_HUB_TOKEN: hubToken,
      DSH_HOME: dshHome,
      DSH_COMPANY_HOME: workspace,
      DSH_COMPANY_BROWSER: 'off',
      HOME: dshHome,
    },
    stdio: 'inherit',
  })
  const stop = (signal: NodeJS.Signals): void => {
    if (!child.killed) child.kill(signal)
  }
  process.once('SIGTERM', () => { stop('SIGTERM') })
  process.once('SIGINT', () => { stop('SIGINT') })
  const code = await new Promise<number | null>((resolveExit) => {
    child.once('exit', (exitCode, exitSignal) => {
      if (exitSignal !== null) console.error(`s4-local: node exited by signal ${exitSignal}`)
      resolveExit(exitCode)
    })
  })
  process.exit(code ?? 1)
}

await main()
