/**
 * S3 per-seat migration plan (single-host company workspace → dev:team nodes).
 * Pure planning; the CLI owns team.json parsing and apply.
 */
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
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

function targetRoleOfRecord(name: string, text: string): string | undefined {
  // BUG-866: flat frontmatter line parse (same key/value contract as cultivation-record.ts; no YAML interpretation).
  if (!text.startsWith('---')) return undefined
  const end = text.indexOf('\n---', 3)
  if (end === -1) return undefined
  for (const line of text.slice(3, end).split('\n')) {
    const match = /^targetRole:\s*(.*?)\s*$/u.exec(line)
    if (match?.[1] !== undefined && match[1] !== '') {
      const value = match[1].replace(/^['"]|['"]$/gu, '')
      if (/^[a-z][a-z0-9-]*$/u.test(value)) return value
    }
  }
  return undefined
}

function isDirectory(path: string): boolean {
  try { const stat = lstatSync(path); return stat.isDirectory() && !stat.isSymbolicLink() } catch { return false }
}

function isFile(path: string): boolean {
  try { const stat = lstatSync(path); return stat.isFile() && !stat.isSymbolicLink() } catch { return false }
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
      const targetRole = targetRoleOfRecord(name, readFileSync(from, 'utf8'))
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

/** BUG-944：列出源（文件或目录）里将被复制的文件（相对源根的路径；文件自身用 ''）。 */
function sourceFilePaths(source: string): readonly string[] {
  try {
    const info = lstatSync(source)
    if (info.isFile()) return ['']
    if (!info.isDirectory() || info.isSymbolicLink()) return []
  } catch {
    return []
  }
  const out: string[] = []
  const walk = (dir: string, prefix: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
      if (entry.isDirectory()) walk(join(dir, entry.name), rel)
      else out.push(rel)
    }
  }
  walk(source, '')
  return out
}

/**
 * Apply a plan; the source disk is never modified and existing destination files are kept unless force.
 * BUG-944：`copied` 数实际会写下去的文件数、`skipped` 数被已存在目标挡下来的文件数——不再恒等 plan.actions.length。
 */
export function applyTeamMigration(plan: TeamMigrationPlan, options: { readonly force?: boolean } = {}): {
  readonly copied: number
  readonly skipped: number
} {
  let copied = 0
  let skipped = 0
  for (const action of plan.actions) {
    try { if (lstatSync(action.from).isSymbolicLink()) throw new Error(`team migration: refusing symlink source ${action.from}`) } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    try { if (lstatSync(action.to).isSymbolicLink()) throw new Error(`team migration: refusing symlink destination ${action.to}`) } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    for (const rel of sourceFilePaths(action.from)) {
      const target = rel === '' ? action.to : join(action.to, rel)
      if (options.force === true || !existsSync(target)) copied += 1
      else skipped += 1
    }
    mkdirSync(dirname(action.to), { recursive: true })
    cpSync(action.from, action.to, {
      recursive: true,
      force: options.force === true,
      errorOnExist: false,
      dereference: false,
    })
  }
  return { copied, skipped }
}
