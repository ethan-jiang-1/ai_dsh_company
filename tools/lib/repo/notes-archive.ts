/**
 * Pure keyless Agent Note archive planner (`tools/lib/repo/`).
 *
 * Automates the deterministic archive steps defined in `.agents/skills/agent-note-definition/SKILL.md`:
 * 1. Validate source `notes/implemented/<class>/<file>.md` has `Status: implemented` at line 3.
 * 2. Insert `Archived: YYYY-MM-DD` at line 4 (exact line required by `notes-seal.ts`) without
 *    touching any outbound link in the archived note itself.
 * 3. Rewrite live inbound links & repo-relative `> Supersedes:` / backticked references pointing to the
 *    archived Note across all `md-links` source trees (`sourceMarkdownFiles`), `tests/`, and
 *    `_backlog/_archive/settled_issues/` (enforced by `backlog-liveness` `去向=note`) — NEVER modifying
 *    sealed `notes/archived/` files.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, posix, relative } from 'node:path'
import { isCalendarDate } from '../core/calendar-date.ts'
import { sourceMarkdownFiles } from '../core/markdown-links.ts'
import { rewriteInboundLinks } from './backlog-close.ts'

export interface NotesArchiveOptions {
  /** Repo-relative POSIX path to the live Note (`notes/implemented/<class>/<file>.md`). */
  readonly noteRel: string
  /** Archive date `YYYY-MM-DD`. */
  readonly date: string
}

export interface NotesArchivePlan {
  readonly fromRel: string
  readonly toRel: string
  readonly archivedText: string
  readonly inboundWrites: readonly { readonly rel: string; readonly content: string }[]
}

const IMPLEMENTED_NOTE_RE = /^notes\/implemented\/([a-z-]+)\/([^/]+\.md)$/u

function normalizePosix(p: string): string {
  return posix.normalize(p.replaceAll('\\', '/').replace(/^\.\//u, ''))
}

function collectLiveMarkdownFiles(root: string, relDir: string, skipDirs: ReadonlySet<string>): string[] {
  const absDir = join(root, relDir)
  if (!existsSync(absDir)) return []
  const out: string[] = []
  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name) || entry.name === '.git' || entry.name === 'node_modules') continue
    const childRel = relDir === '' ? entry.name : `${relDir}/${entry.name}`
    if (entry.isDirectory()) out.push(...collectLiveMarkdownFiles(root, childRel, skipDirs))
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(childRel)
  }
  return out
}

/** Insert `Archived: YYYY-MM-DD` at line 4 (0-indexed line 3) of an implemented Note. */
export function stampArchivedHeader(text: string, date: string): string {
  if (!isCalendarDate(date)) {
    throw new Error(`notes-archive: invalid calendar date "${date}" (expected valid YYYY-MM-DD)`)
  }
  const lines = text.split('\n')
  if (lines[2] !== 'Status: implemented') {
    throw new Error(`notes-archive: line 3 must be exact "Status: implemented", got: ${JSON.stringify(lines[2] ?? '')}`)
  }
  if (/^Archived:\s*\d{4}-\d{2}-\d{2}$/u.test(lines[3] ?? '')) {
    throw new Error(`notes-archive: note already contains Archived header on line 4 (${String(lines[3])})`)
  }
  const next = [...lines.slice(0, 3), `Archived: ${date}`, ...lines.slice(3)]
  return next.join('\n')
}

function rewriteRepoPathReferencesOutsideFences(
  text: string,
  fromRel: string,
  toRel: string,
): string {
  const escaped = fromRel.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const supersRe = new RegExp(`(^>\\s*Supersedes:[^\\n]*?)${escaped}`, 'u')
  const backtickRe = new RegExp(`(\`${escaped}(?:#[^\`\\s]*)?\`)`, 'gu')
  const lines = text.split('\n')
  let inFence = false
  const out = lines.map((line) => {
    if (/^\s*(?:`{3,}|~{3,})/u.test(line)) {
      inFence = !inFence
      return line
    }
    if (inFence) return line
    let next = line
    if (supersRe.test(next)) {
      next = next.replace(supersRe, (_m, prefix: string) => `${prefix}${toRel}`)
    }
    if (next.includes(`\`${fromRel}`)) {
      next = next.replace(backtickRe, (span: string) => span.replace(fromRel, () => toRel))
    }
    return next
  })
  return out.join('\n')
}

/** Build a deterministic archive plan for a live implemented Note without mutating any sealed archive file. */
export function planNotesArchive(root: string, options: NotesArchiveOptions): NotesArchivePlan {
  const fromRel = normalizePosix(options.noteRel)
  const match = IMPLEMENTED_NOTE_RE.exec(fromRel)
  if (match === null) {
    throw new Error(`notes-archive: note must match notes/implemented/<class>/<file>.md, got: ${fromRel}`)
  }
  const noteClass = match[1] ?? ''
  const fileName = match[2] ?? ''
  if (fileName === 'README.md' || fileName === 'AGENTS.md') {
    throw new Error(`notes-archive: refusing to archive index file: ${fromRel}`)
  }
  const absSource = join(root, fromRel)
  if (!existsSync(absSource)) throw new Error(`notes-archive: source note not found: ${fromRel}`)

  const toRel = `notes/archived/${noteClass}/${fileName}`
  if (existsSync(join(root, toRel))) {
    throw new Error(`notes-archive: archived target already exists: ${toRel}`)
  }

  const rawText = readFileSync(absSource, 'utf8')
  const archivedText = stampArchivedHeader(rawText, options.date)
  const pathMap = new Map<string, string>([[fromRel, toRel]])

  // Cover every live Markdown surface checked by `md-links` (`sourceMarkdownFiles`), plus `tests/`
  // and `_backlog/_archive/settled_issues/` (enforced by `backlog-liveness` `去向=note`), while NEVER
  // touching sealed `notes/archived/` files.
  const liveCandidates: string[] = [
    ...sourceMarkdownFiles(root).map(abs => normalizePosix(relative(root, abs))),
    ...collectLiveMarkdownFiles(root, 'tests', new Set()),
    ...collectLiveMarkdownFiles(root, '_backlog/_archive/settled_issues', new Set()),
  ]

  const inboundWrites: Array<{ readonly rel: string; readonly content: string }> = []
  for (const rel of [...new Set(liveCandidates)].sort()) {
    if (rel === fromRel || rel.startsWith('notes/archived/') || basename(rel) === '.DS_Store') continue
    const abs = join(root, rel)
    if (!existsSync(abs)) continue
    const current = readFileSync(abs, 'utf8')
    const linksRewritten = rewriteInboundLinks(current, rel, pathMap)
    const rewritten = rewriteRepoPathReferencesOutsideFences(linksRewritten, fromRel, toRel)
    if (rewritten !== current) inboundWrites.push({ rel, content: rewritten })
  }

  return { fromRel, toRel, archivedText, inboundWrites }
}

/** Apply a `NotesArchivePlan` to disk (no-op when `dryRun` is true). */
export function applyNotesArchivePlan(
  root: string,
  plan: NotesArchivePlan,
  options: {
    readonly dryRun?: boolean | undefined
    readonly moveFn?: (fromAbs: string, toAbs: string) => void
  } = {},
): void {
  if (options.dryRun === true) return
  const fromAbs = join(root, plan.fromRel)
  const toAbs = join(root, plan.toRel)
  const move = options.moveFn ?? ((src: string, dst: string) => {
    mkdirSync(dirname(dst), { recursive: true })
    renameSync(src, dst)
  })
  move(fromAbs, toAbs)
  writeFileSync(toAbs, plan.archivedText, 'utf8')
  for (const wr of plan.inboundWrites) {
    writeFileSync(join(root, wr.rel), wr.content, 'utf8')
  }
}
