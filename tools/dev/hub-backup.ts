#!/usr/bin/env node
// 状态：常驻（Hub 单文件在线备份）
// 何时跑：给 dev:team 或 S4 Hub 的 node:sqlite 做一致性快照时；不停止 Hub、不手抄 WAL 文件。
// 用法：pnpm exec tsx tools/dev/hub-backup.ts [--team <team.json>] [--db <hub.sqlite>] [--out <file>]
import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { backupHubDatabase } from '../lib/dev/hub-backup.ts'

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: pnpm exec tsx tools/dev/hub-backup.ts [--team <team.json>] [--db <hub.sqlite>] [--out <file>]')
  process.exit(0)
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

function readTeamDb(teamPath: string): string {
  if (!existsSync(teamPath)) throw new Error(`hub backup: team.json not found: ${teamPath}`)
  const parsed = JSON.parse(readFileSync(teamPath, 'utf8')) as { readonly hub?: { readonly dbPath?: unknown } }
  const dbPath = parsed.hub?.dbPath
  if (typeof dbPath !== 'string' || dbPath === '') throw new Error(`hub backup: ${teamPath} has no hub.dbPath (start dev:team with --with-hub)`)
  return dbPath
}

const teamPath = resolve(argValue('team') ?? join(ROOT, 'runtime/e2e/team-sim/team.json'))
const source = argValue('db') ?? readTeamDb(teamPath)
const stamp = new Date().toISOString().replace(/[-:]/gu, '').replace(/\..*$/u, '')
const out = resolve(argValue('out') ?? join(ROOT, 'runtime/deploy/backups', `hub-${stamp}.sqlite`))
if (existsSync(out)) throw new Error(`hub backup: destination already exists: ${out}`)
mkdirSync(dirname(out), { recursive: true })
await backupHubDatabase(source, out)
chmodSync(out, 0o600)
console.log(`hub backup: ${out}`)
