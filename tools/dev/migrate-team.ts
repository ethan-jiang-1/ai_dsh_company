#!/usr/bin/env node
// 状态：常驻（S3 单机盘 → dev:team 按席位迁移）
// 何时跑：已有 dev:team team.json 后，把单机公司盘的 journal/records/methods 按角色导入各节点；默认 dry-run。
// 用法：pnpm exec tsx tools/dev/migrate-team.ts [--team <team.json>] [--from <company-workspace>] [--dsh-home <dir>] [--apply] [--force]
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { applyTeamMigration, planTeamMigration, type TeamMigrationNode } from '../lib/dev/team-migration.ts'
import { exitOnHelp } from '../drivers/cli-args.ts'

exitOnHelp(
  process.argv,
  '用法：pnpm exec tsx tools/dev/migrate-team.ts [--team <team.json>] [--from <company-workspace>] [--dsh-home <dir>] [--apply] [--force]',
)

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

function readNodes(teamPath: string): TeamMigrationNode[] {
  if (!existsSync(teamPath)) throw new Error(`migrate-team: team.json not found: ${teamPath} (start dev:team first)`)
  const parsed = JSON.parse(readFileSync(teamPath, 'utf8')) as { readonly nodes?: unknown }
  if (!Array.isArray(parsed.nodes)) throw new Error('migrate-team: team.json has no nodes array')
  const nodes: TeamMigrationNode[] = []
  for (const value of parsed.nodes) {
    if (typeof value !== 'object' || value === null) continue
    const row = value as { readonly role?: unknown; readonly home?: unknown; readonly workspace?: unknown }
    if (typeof row.role !== 'string' || typeof row.home !== 'string' || typeof row.workspace !== 'string') continue
    nodes.push({ role: row.role, home: row.home, workspace: row.workspace })
  }
  if (nodes.length === 0) throw new Error('migrate-team: team.json has no usable nodes')
  return nodes
}

const teamPath = resolve(argValue('team') ?? join(ROOT, 'runtime/e2e/team-sim/team.json'))
const sourceWorkspace = resolve(argValue('from') ?? join(ROOT, 'company-workspace'))
const sourceDshHome = resolve(argValue('dsh-home') ?? join(ROOT, 'runtime/harness-home'))
const apply = process.argv.includes('--apply')
const force = process.argv.includes('--force')

const nodes = readNodes(teamPath)
const plan = planTeamMigration({ sourceWorkspace, sourceDshHome, nodes })
const counts = new Map<string, number>()
for (const action of plan.actions) counts.set(action.kind, (counts.get(action.kind) ?? 0) + 1)
console.log(`migrate-team: ${String(plan.actions.length)} actions (${[...counts].map(([kind, count]) => `${kind}=${String(count)}`).join(', ') || 'none'})`)
for (const warning of plan.warnings) console.warn(`migrate-team: warning: ${warning}`)
for (const action of plan.actions) console.log(`${action.kind}\t${action.role}\t${action.from} -> ${action.to}`)
if (!apply) {
  console.log('migrate-team: dry-run only; add --apply to copy (source stays untouched)')
} else {
  const result = applyTeamMigration(plan, { force })
  console.log(`migrate-team: applied ${String(result.copied)} files${result.skipped > 0 ? `; skipped ${String(result.skipped)} existing` : ''}; source ${sourceWorkspace} left in place`)
}
