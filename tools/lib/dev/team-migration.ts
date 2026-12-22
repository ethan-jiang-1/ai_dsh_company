/**
 * S3 per-seat migration plan (single-host company workspace → dev:team nodes).
 * Pure planning; the CLI owns team.json parsing and apply.
 */
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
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

/** Return true if target exists (including dangling symlinks). */
function entryExistsLstat(target: string): boolean {
  try {
    lstatSync(target)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

/** Number of relative path segments beneath workspace/home for each migration action kind. */
function actionDepth(kind: TeamMigrationKind): number {
  return kind === 'method' ? 3 : 4
}

/** Reject symlinks at the action root, at each segment beneath its base dir (avoiding OS /var->/private/var aliases), or nested inside. */
function assertNoSymlinkInActionChain(path: string, kind: TeamMigrationKind, label: 'source' | 'destination'): void {
  const depth = actionDepth(kind)
  let current = resolve(path)
  for (let i = 0; i <= depth; i += 1) {
    try {
      if (lstatSync(current).isSymbolicLink()) {
        throw new Error(`team migration: refusing symlink ${label} ${current}`)
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
}

/** Check every segment downward from actionRoot through rel (inclusive) for symlinks (BUG-1061). */
function assertNoSymlinkUnderActionRoot(actionRoot: string, rel: string, label: 'source' | 'destination'): void {
  if (rel === '') return
  let current = resolve(actionRoot)
  for (const seg of rel.split('/')) {
    if (seg === '') continue
    current = join(current, seg)
    try {
      if (lstatSync(current).isSymbolicLink()) {
        throw new Error(`team migration: refusing symlink ${label} ${current}`)
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
}

/** Recursively list non-symlink regular source files and refuse any nested symlink or special file (BUG-1061). */
function sourceFilePaths(source: string): readonly string[] {
  let info
  try {
    info = lstatSync(source)
  } catch {
    return []
  }
  if (info.isSymbolicLink()) throw new Error(`team migration: refusing symlink source ${source}`)
  if (info.isFile()) return ['']
  if (!info.isDirectory()) return []
  const out: string[] = []
  const walk = (dir: string, prefix: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = join(dir, entry.name)
      const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
      const childInfo = lstatSync(child)
      if (childInfo.isSymbolicLink()) throw new Error(`team migration: refusing symlink source ${child}`)
      if (childInfo.isDirectory()) walk(child, rel)
      else if (childInfo.isFile()) out.push(rel)
    }
  }
  walk(source, '')
  return out
}

/**
 * Apply a plan; the source disk is never modified and existing destination files are kept unless force.
 * BUG-944：`copied` 数实际会写下去的文件数、`skipped` 数被已存在目标挡下来的文件数——不再恒等 plan.actions.length。
 * BUG-1061：检查动作链上全部父/根/嵌套（含目标内部中间目录）软链，并用 lstatSync 判定目标存在（拒绝悬空软链被计为 copied）。
 */
export function applyTeamMigration(plan: TeamMigrationPlan, options: { readonly force?: boolean } = {}): {
  readonly copied: number
  readonly skipped: number
} {
  let copied = 0
  let skipped = 0
  for (const action of plan.actions) {
    assertNoSymlinkInActionChain(action.from, action.kind, 'source')
    assertNoSymlinkInActionChain(action.to, action.kind, 'destination')
    const rels = sourceFilePaths(action.from)
    for (const rel of rels) {
      assertNoSymlinkUnderActionRoot(action.to, rel, 'destination')
      const target = rel === '' ? action.to : join(action.to, rel)
      if (options.force === true || !entryExistsLstat(target)) copied += 1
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
