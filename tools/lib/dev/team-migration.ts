/**
 * S3 per-seat migration plan (single-host company workspace → dev:team nodes).
 * Pure planning; the CLI owns team.json parsing and apply.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parse } from 'yaml'
import { TEAM_COMPANY_ROLE_IDS } from './team.ts'

export type TeamMigrationKind = 'journal' | 'interface' | 'record' | 'method'

export interface TeamMigrationNode {
  readonly role: string
  readonly home: string
  readonly workspace: string
}

export interface TeamMigrationAction {
  readonly kind: TeamMigrationKind
  readonly role: string
  readonly from: string
  readonly to: string
}

export interface TeamMigrationPlan {
  readonly actions: readonly TeamMigrationAction[]
  readonly warnings: readonly string[]
}

function targetRoleOfRecord(text: string): string | undefined {
  if (!text.startsWith('---')) return undefined
  const end = text.indexOf('\n---', 3)
  if (end === -1) return undefined
  try {
    const parsed = parse(text.slice(3, end)) as { readonly targetRole?: unknown }
    return typeof parsed.targetRole === 'string' ? parsed.targetRole : undefined
  } catch {
    return undefined
  }
}

function isDirectory(path: string): boolean {
  try { return statSync(path).isDirectory() } catch { return false }
}

function isFile(path: string): boolean {
  try { return statSync(path).isFile() } catch { return false }
}

/** Plan the per-seat copy from a single-host company disk / DSH home into existing team nodes. */
export function planTeamMigration(input: {
  readonly sourceWorkspace: string
  readonly sourceDshHome: string
  readonly nodes: readonly TeamMigrationNode[]
}): TeamMigrationPlan {
  const actions: TeamMigrationAction[] = []
  const warnings: string[] = []
  const byRole = new Map(input.nodes.map(node => [node.role, node]))
  const companyRoles = new Set<string>(TEAM_COMPANY_ROLE_IDS)
  const companyHome = join(input.sourceWorkspace, '.dsh-company')

  for (const node of input.nodes) {
    const journal = join(companyHome, 'kb', node.role, 'journal')
    if (isDirectory(journal)) {
      actions.push({ kind: 'journal', role: node.role, from: journal, to: join(node.workspace, '.dsh-company', 'kb', node.role, 'journal') })
    }
    const interfaceFile = join(companyHome, 'kb', node.role, 'interface.md')
    if (isFile(interfaceFile)) {
      actions.push({ kind: 'interface', role: node.role, from: interfaceFile, to: join(node.workspace, '.dsh-company', 'kb', node.role, 'interface.md') })
    }
  }

  const recordsDir = join(companyHome, 'cultivation', 'records')
  if (existsSync(recordsDir)) {
    for (const name of readdirSync(recordsDir).sort()) {
      if (!name.endsWith('.md')) continue
      const from = join(recordsDir, name)
      if (!isFile(from)) continue
      const targetRole = targetRoleOfRecord(readFileSync(from, 'utf8'))
      if (targetRole === undefined) {
        warnings.push(`record without targetRole skipped: ${name}`)
        continue
      }
      const node = byRole.get(targetRole)
      if (node === undefined) continue
      actions.push({ kind: 'record', role: targetRole, from, to: join(node.workspace, '.dsh-company', 'cultivation', 'records', name) })
    }
  }

  const methodsDir = join(input.sourceDshHome, 'company', 'methods')
  if (existsSync(methodsDir)) {
    for (const name of readdirSync(methodsDir).sort()) {
      const from = join(methodsDir, name)
      if (!isDirectory(from)) continue
      if (companyRoles.has(name)) {
        const node = byRole.get(name)
        if (node !== undefined) actions.push({ kind: 'method', role: name, from, to: join(node.home, 'company', 'methods', name) })
      } else {
        for (const node of input.nodes) {
          actions.push({ kind: 'method', role: node.role, from, to: join(node.home, 'company', 'methods', name) })
        }
      }
    }
  }

  return { actions, warnings }
}

/** Apply a plan; the source disk is never modified and existing destination files are kept unless force. */
export function applyTeamMigration(plan: TeamMigrationPlan, options: { readonly force?: boolean } = {}): { readonly copied: number } {
  for (const action of plan.actions) {
    mkdirSync(dirname(action.to), { recursive: true })
    cpSync(action.from, action.to, {
      recursive: true,
      force: options.force === true,
      errorOnExist: false,
      dereference: false,
    })
  }
  return { copied: plan.actions.length }
}
