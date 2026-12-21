#!/usr/bin/env node
// 状态：常驻（S4 席位 token 轮换与旧设备浏览器会话吊销）
// 何时跑：轮换 S4-local / S4-cloud 席位 Hub/Node token 或吊销旧设备 30 天浏览器会话 Cookie 时；默认 dry-run，显式 --apply 才落盘。
/**
 * Safe seat token rotation & browser-session revocation CLI (BUG-806).
 * Never prints any token or credential secret value.
 * Usage:
 *   pnpm exec tsx tools/deploy/rotate-seat-tokens.ts [--env runtime/deploy/s4-local.env]
 *     [--roles ceo,cfo | --all] [--hub-url http://127.0.0.1:3180]
 *     [--revoke-browser] [--node-home <dir|role=dir>]... [--apply]
 *   Container-side browser-session revocation:
 *     node --import tsx/esm tools/deploy/rotate-seat-tokens.ts --revoke-browser-only --node-home /data/home --apply
 */
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { TEAM_COMPANY_ROLE_IDS } from '../lib/dev/team.ts'
import {
  hubTokenEnvKey,
  nodeTokenEnvKey,
  parseEnvFile,
  revokeBrowserSessionSecret,
  assertEnvFileWritable,
  rotateHubSeatToken,
  updateEnvFileTokens,
} from '../lib/dev/rotate-seats.ts'

interface CliOptions {
  readonly help: boolean
  readonly envPath: string
  readonly roles: readonly string[]
  readonly hubUrl: string | undefined
  readonly revokeBrowser: boolean
  readonly revokeBrowserOnly: boolean
  readonly nodeHomes: readonly string[]
  readonly apply: boolean
}

function parseArgs(argv: readonly string[]): CliOptions {
  let help = false
  let envPath = join(ROOT, 'runtime/deploy/s4-local.env')
  let rolesRaw: string | undefined
  let allRoles = false
  let hubUrl: string | undefined
  let revokeBrowser = false
  let revokeBrowserOnly = false
  const nodeHomes: string[] = []
  let apply = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      help = true
    } else if (arg === '--env') {
      const value = argv[i + 1]
      if (value === undefined) throw new Error('--env requires a file path')
      envPath = resolve(value)
      i += 1
    } else if (arg === '--roles') {
      const value = argv[i + 1]
      if (value === undefined) throw new Error('--roles requires a comma-separated role list')
      rolesRaw = value
      i += 1
    } else if (arg === '--all') {
      allRoles = true
    } else if (arg === '--hub-url') {
      const value = argv[i + 1]
      if (value === undefined) throw new Error('--hub-url requires a URL')
      hubUrl = value
      i += 1
    } else if (arg === '--revoke-browser') {
      revokeBrowser = true
    } else if (arg === '--revoke-browser-only') {
      revokeBrowserOnly = true
    } else if (arg === '--node-home') {
      const value = argv[i + 1]
      if (value === undefined) throw new Error('--node-home requires <dir> or <role=dir>')
      nodeHomes.push(value)
      i += 1
    } else if (arg === '--apply') {
      apply = true
    } else {
      throw new Error(`unknown argument: ${arg}`)
    }
  }

  let roles: string[] = []
  if (allRoles && rolesRaw !== undefined) throw new Error('use either --all or --roles, not both')
  if (allRoles) {
    roles = [...TEAM_COMPANY_ROLE_IDS]
  } else if (rolesRaw !== undefined) {
    roles = rolesRaw.split(',').map(item => item.trim()).filter(item => item !== '')
    if (roles.length === 0) throw new Error('--roles must name at least one role')
    if (new Set(roles).size !== roles.length) throw new Error('--roles contains duplicates')
    for (const role of roles) {
      if (!(TEAM_COMPANY_ROLE_IDS as readonly string[]).includes(role)) {
        throw new Error(`unknown company role: ${role}`)
      }
    }
  }

  return { help, envPath, roles, hubUrl, revokeBrowser, revokeBrowserOnly, nodeHomes, apply }
}

function printHelp(): void {
  console.log('Usage:')
  console.log('  pnpm exec tsx tools/deploy/rotate-seat-tokens.ts [--env <file>] (--roles ceo,cfo | --all)')
  console.log('    [--hub-url <url>] [--revoke-browser] [--node-home <dir|role=dir>]... [--apply]')
  console.log('  node --import tsx/esm tools/deploy/rotate-seat-tokens.ts --revoke-browser-only --node-home <dir> [--apply]')
  console.log('Defaults to dry-run; pass --apply to call POST /seats and update files at mode 0600.')
}

function parseNodeHomeMap(
  entries: readonly string[],
  roles: readonly string[],
): Map<string, string> {
  const map = new Map<string, string>()
  for (const entry of entries) {
    const eq = entry.indexOf('=')
    if (eq > 0) {
      const role = entry.slice(0, eq).trim()
      const dir = resolve(entry.slice(eq + 1))
      if (!(TEAM_COMPANY_ROLE_IDS as readonly string[]).includes(role)) {
        throw new Error(`unknown role in --node-home: ${role}`)
      }
      map.set(role, dir)
    } else if (roles.length === 1 && roles[0] !== undefined) {
      map.set(roles[0], resolve(entry))
    } else {
      throw new Error('use --node-home <role=dir> when rotating multiple roles')
    }
  }
  return map
}

function generateToken(): string {
  return randomBytes(32).toString('hex')
}

function runRevokeBrowserOnly(options: CliOptions): void {
  if (options.nodeHomes.length === 0) {
    throw new Error('--revoke-browser-only requires at least one --node-home <dir>')
  }
  for (const entry of options.nodeHomes) {
    const eq = entry.indexOf('=')
    const homeDir = resolve(eq > 0 ? entry.slice(eq + 1) : entry)
    const credsPath = join(homeDir, '.credentials.yaml')
    if (!options.apply) {
      console.log(`rotate-seats: [dry-run] would revoke client-connection/browser-session in ${credsPath}`)
      continue
    }
    const result = revokeBrowserSessionSecret(credsPath)
    console.log(`rotate-seats: browser-session ${result.status} (${credsPath})`)
  }
  console.log('rotate-seats: restart the affected containers to clear in-memory browser-session secrets')
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    printHelp()
    return
  }
  if (options.revokeBrowserOnly) {
    runRevokeBrowserOnly(options)
    return
  }
  if (options.roles.length === 0) {
    throw new Error('specify --roles <csv> or --all (or pass --revoke-browser-only --node-home <dir>)')
  }
  if (!existsSync(options.envPath)) {
    throw new Error(`env file not found: ${options.envPath}`)
  }
  const envMap = parseEnvFile(readFileSync(options.envPath, 'utf8'))
  const hubUrl = options.hubUrl ?? `http://127.0.0.1:${envMap.get('DSH_HUB_HOST_PORT')?.trim() || '3180'}`
  const nodeHomeMap = parseNodeHomeMap(options.nodeHomes, options.roles)

  if (!options.apply) {
    console.log(`rotate-seats: [dry-run] env=${options.envPath} hub=${hubUrl} roles=${options.roles.join(',')}`)
    for (const role of options.roles) {
      console.log(`  - would rotate ${hubTokenEnvKey(role)} (POST /seats, omit seatEpoch) and ${nodeTokenEnvKey(role)}`)
      if (options.revokeBrowser) {
        const homeDir = nodeHomeMap.get(role)
        console.log(
          homeDir !== undefined
            ? `  - would revoke browser-session in ${join(homeDir, '.credentials.yaml')}`
            : `  - would print container browser-session revoke command for ${role}`,
        )
      }
    }
    console.log('rotate-seats: pass --apply to execute rotation (no tokens were read or modified).')
    return
  }

  const adminToken = envMap.get('DSH_HUB_ADMIN_TOKEN')
  if (adminToken === undefined || adminToken.trim() === '') {
    throw new Error(`missing DSH_HUB_ADMIN_TOKEN in ${options.envPath}`)
  }
  // BUG-865: verify .env is writable before the first Hub mutation so plaintext never gets lost.
  assertEnvFileWritable(options.envPath)

  const updates = new Map<string, string>()
  const succeeded: Array<{ readonly role: string; readonly seatEpoch: number }> = []
  let failure: { readonly role: string; readonly message: string } | undefined

  for (const role of options.roles) {
    const newHubToken = generateToken()
    const newNodeToken = generateToken()
    try {
      const result = await rotateHubSeatToken({
        hubUrl,
        adminToken,
        role,
        newToken: newHubToken,
        requestJson: (url, init) => fetch(url, init),
      })
      updates.set(hubTokenEnvKey(role), newHubToken)
      updates.set(nodeTokenEnvKey(role), newNodeToken)
      succeeded.push({ role: result.seat, seatEpoch: result.seatEpoch })
      // BUG-865: persist immediately after each Hub mutation, not only after the whole loop.
      updateEnvFileTokens(options.envPath, updates)
    } catch (error) {
      failure = { role, message: error instanceof Error ? error.message : String(error) }
      break
    }
  }

  for (const row of succeeded) {
    console.log(`rotate-seats: rotated ${row.role} (seatEpoch=${String(row.seatEpoch)})`)
  }
  if (options.revokeBrowser) {
    for (const row of succeeded) {
      const homeDir = nodeHomeMap.get(row.role)
      if (homeDir !== undefined) {
        const result = revokeBrowserSessionSecret(join(homeDir, '.credentials.yaml'))
        console.log(`rotate-seats: browser-session ${result.status} for ${row.role}`)
      } else {
        console.log(
          `rotate-seats: revoke ${row.role} browser cookie inside container:\n`
          + `  docker compose --env-file ${options.envPath} -f tools/deploy/compose.yaml exec ${row.role} `
          + 'node --import tsx/esm tools/deploy/rotate-seat-tokens.ts --revoke-browser-only --node-home /data/home --apply\n'
          + '  (S4-cloud: also pass -f tools/deploy/cloud/compose.tls.yaml)',
        )
      }
    }
  }
  if (succeeded.length > 0) {
    if (options.revokeBrowser) console.log('rotate-seats: restart the affected containers to clear in-memory browser-session secrets')
    const roleArgs = succeeded.map(row => row.role).join(' ')
    console.log(
      'rotate-seats: next recreate rotated seat container(s):\n'
      + `  docker compose --env-file ${options.envPath} -f tools/deploy/compose.yaml up -d --force-recreate ${roleArgs}\n`
      + '  (S4-cloud: also pass -f tools/deploy/cloud/compose.tls.yaml)',
    )
  }
  if (failure !== undefined) {
    console.error(`rotate-seats: failed on ${failure.role}: ${failure.message}`)
    if (succeeded.length > 0) {
      console.error(`rotate-seats: persisted ${succeeded.map(row => row.role).join(',')} to ${options.envPath}; retry remaining role(s).`)
    }
    process.exit(1)
  }
}

await main().catch((error: unknown) => {
  console.error(`rotate-seats: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
