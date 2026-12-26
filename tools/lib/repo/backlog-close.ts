/**
 * Pure keyless backlog close-out & archive planner (`tools/lib/repo/`).
 *
 * Automates the deterministic 6-step backlog closeout sequence:
 * 1. Flip frontmatter `status:` and status line (`状态` / `可关闭：是` / `审查` / `结论/去向`).
 * 2. Rewrite relative Markdown links inside the moved card for its new archive directory depth.
 * 3. Remove the card row from the active pool README and prepend it to the target archive README
 *    (keeping `共 N 张` counts aligned).
 * 4. Rewrite live inbound links pointing to the moved card across `_backlog/`, `docs/`, and active `notes/`
 *    without ever touching sealed `notes/archived/` files.
 * 5. Detect active `_backlog/research/<topic>/` directories whose consumers are all settled
 *    (and optionally plan archiving them into `_backlog/_archive/research/<topic>/`).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, posix } from 'node:path'

export type CloseOutcome = 'settled' | 'suspended' | 'fixed'

export interface BacklogCloseOptions {
  /** Repo-relative POSIX path to the active card (`_backlog/issues/...` or `_backlog/bugs/...`). */
  readonly cardRel: string
  /** Target outcome archive pool (defaults to `settled` for issues, `fixed` for bugs). */
  readonly outcome?: CloseOutcome | undefined
  /** Review note appended to status line (e.g. `agent — 独立只读盲审 BLOCKER=0`). */
  readonly review?: string | undefined
  /** Optional replacement for `> **结论/去向**：...` line. */
  readonly destination?: string | undefined
  /** Close date `YYYY-MM-DD` (used for research archive banner & README date fallback). */
  readonly date: string
  /** When true, also plan moving any orphaned active research topic whose consumers are all settled. */
  readonly archiveResearch?: boolean | undefined
}

export interface PlannedMove {
  readonly fromRel: string
  readonly toRel: string
}

export interface PlannedWrite {
  readonly rel: string
  readonly content: string
}

export interface BacklogClosePlan {
  readonly fromRel: string
  readonly toRel: string
  readonly outcome: CloseOutcome
  readonly moves: readonly PlannedMove[]
  readonly writes: readonly PlannedWrite[]
  readonly orphanResearch: readonly string[]
  readonly warnings: readonly string[]
}

const MD_LINK_RE = /(!?\[[^\]]*\]\()([^)\s]+)(\))/gu
const SKIP_SCAN_DIRS = new Set(['.git', 'node_modules', 'vendor', 'runtime', '_dist', 'coverage'])

function normalizePosix(p: string): string {
  return posix.normalize(p.replaceAll('\\', '/').replace(/^\.\//u, ''))
}

function isExternalHref(href: string): boolean {
  return href === '' || href.startsWith('#') || href.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(href)
}

/** Rewrite relative Markdown links in `text` while skipping fenced code blocks. */
export function rewriteMarkdownLinksOutsideFences(
  text: string,
  rewriteHref: (href: string) => string,
): string {
  const lines = text.split('\n')
  let inFence = false
  const out = lines.map((line) => {
    if (/^\s*(?:`{3,}|~{3,})/u.test(line)) {
      inFence = !inFence
      return line
    }
    if (inFence) return line
    return line.replace(MD_LINK_RE, (_full, prefix: string, href: string, suffix: string) => (
      `${prefix}${rewriteHref(href)}${suffix}`
    ))
  })
  return out.join('\n')
}

function splitHref(href: string): { readonly pathPart: string; readonly hashPart: string } {
  const hashIdx = href.indexOf('#')
  return hashIdx < 0
    ? { pathPart: href, hashPart: '' }
    : { pathPart: href.slice(0, hashIdx), hashPart: href.slice(hashIdx) }
}

function relativeHref(fromDirPosix: string, targetRelPosix: string): string {
  const rel = posix.relative(fromDirPosix, targetRelPosix)
  if (rel === '') return basename(targetRelPosix)
  if (!rel.startsWith('.') && !rel.startsWith('/')) return `./${rel}`
  return rel
}

/** Recompute all relative links inside a moved Markdown file given its old and new repo-relative paths. */
export function rebaseMovedFileLinks(
  text: string,
  fromRel: string,
  toRel: string,
  pathMap: ReadonlyMap<string, string> = new Map(),
): string {
  const fromDir = posix.dirname(fromRel)
  const toDir = posix.dirname(toRel)
  return rewriteMarkdownLinksOutsideFences(text, (href) => {
    if (isExternalHref(href)) return href
    const { pathPart, hashPart } = splitHref(href)
    if (pathPart === '') return href
    const resolvedOld = normalizePosix(posix.join(fromDir, pathPart))
    const resolvedNew = pathMap.get(resolvedOld) ?? resolvedOld
    const nextRel = posix.relative(toDir, resolvedNew)
    const cleanRel = !nextRel.startsWith('.') && !nextRel.startsWith('/') ? `./${nextRel}` : nextRel
    return `${cleanRel}${hashPart}`
  })
}

/** Rewrite inbound Markdown links in `docRel` that point to any moved file in `pathMap`. */
export function rewriteInboundLinks(
  text: string,
  docRel: string,
  pathMap: ReadonlyMap<string, string>,
): string {
  const docDir = posix.dirname(docRel)
  return rewriteMarkdownLinksOutsideFences(text, (href) => {
    if (isExternalHref(href)) return href
    const { pathPart, hashPart } = splitHref(href)
    if (pathPart === '') return href
    const resolved = normalizePosix(posix.join(docDir, pathPart))
    const mapped = pathMap.get(resolved)
    if (mapped === undefined) return href
    return `${relativeHref(docDir, mapped)}${hashPart}`
  })
}

function extractCardTitle(text: string): string {
  const match = /^#\s+(.+)$/mu.exec(text)
  return match?.[1]?.trim() ?? '（无标题）'
}

function extractOpenedDate(text: string, fallbackDate: string): string {
  const match = /^opened:\s*(\d{4}-\d{2}-\d{2})\s*$/mu.exec(text)
  return match?.[1] ?? fallbackDate
}

function updateCardMetadata(
  text: string,
  outcome: CloseOutcome,
  review: string | undefined,
  destination: string | undefined,
): string {
  const targetStatus = outcome === 'settled' ? '已结' : outcome === 'suspended' ? '叫停' : '已修'
  let next = text.replace(/^(status:\s*)([^\n]+)$/mu, `$1${targetStatus}`)
  next = next.replace(/状态：[^｜\n]+/u, `状态：${targetStatus}`)
  next = next.replace(/可关闭：[否是]/u, '可关闭：是')
  if (review !== undefined && review.trim() !== '') {
    if (/审查：/u.test(next)) {
      next = next.replace(/审查：[^\n]+/u, `审查：${review.trim()}`)
    } else if (/^>[^\n]*可关闭：是/mu.test(next)) {
      next = next.replace(/(^>[^\n]*可关闭：是[^\n]*)/mu, `$1 ｜ 审查：${review.trim()}`)
    } else {
      next = next.replace(/(^>[^\n]*状态：[^\n]*)/mu, `$1 ｜ 审查：${review.trim()}`)
    }
  }
  if (destination !== undefined && destination.trim() !== '') {
    next = next.replace(/^>\s*\*\*结论\/去向\*\*：[^\n]+$/mu, `> **结论/去向**：${destination.trim()}`)
  }
  return next
}

function removeTableRowForFile(readmeText: string, fileName: string): string {
  const stem = fileName.replace(/\.md$/u, '')
  const lines = readmeText.split('\n')
  const filtered = lines.filter((line) => {
    if (!line.trim().startsWith('|')) return true
    return !line.includes(`(${fileName})`) && !line.includes(`(${stem}.md)`) && !line.includes(`./${fileName}`)
  })
  return filtered.join('\n')
}

function prependArchiveReadmeRow(readmeText: string, row: string): string {
  const updatedCount = readmeText.replace(
    /（共\s*(\d+)\s*([张题])）/u,
    (_m, n: string, unit: string) => `（共 ${String(Number(n) + 1)} ${unit}）`,
  )
  const lines = updatedCount.split('\n')
  const sepIndex = lines.findIndex(line => /^\|\s*-+\s*\|/u.test(line.trim()))
  if (sepIndex < 0) return `${updatedCount.trimEnd()}\n${row}\n`
  lines.splice(sepIndex + 1, 0, row)
  return lines.join('\n')
}

function formatArchivePoolRow(
  outcome: CloseOutcome,
  fileName: string,
  opened: string,
  closeDate: string,
  title: string,
): string {
  const stem = fileName.replace(/\.md$/u, '')
  if (outcome === 'fixed') {
    const bugId = /^BUG-\d+/u.exec(stem)?.[0] ?? stem
    return `| [${bugId}](${fileName}) | 已修 | ${opened} | ${title} |`
  }
  if (outcome === 'suspended') {
    return `| [${fileName}](${fileName}) | ${closeDate} | ${title} |`
  }
  return `| ${opened} | [${stem}](${fileName}) | 已结 | ${title} |`
}

function stampResearchArchiveBanner(content: string, date: string): string {
  if (/^>\s*归档：/mu.test(content)) return content
  if (/^>\s*结论：[^\n]+$/mu.test(content)) {
    return content.replace(/^(>\s*结论：[^\n]+)$/mu, `$1\n> 归档：${date}`)
  }
  if (/^>\s*产出的卡：[^\n]+$/mu.test(content)) {
    return content.replace(/^(>\s*产出的卡：[^\n]+)$/mu, `$1\n> 归档：${date}`)
  }
  return content.replace(/^(#\s+[^\n]+\n\n?)/mu, `$1> 归档：${date}\n\n`)
}

function walkMarkdownFiles(root: string, relDir: string, skipDirs: ReadonlySet<string>): string[] {
  const absDir = join(root, relDir)
  if (!existsSync(absDir)) return []
  const out: string[] = []
  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    if (SKIP_SCAN_DIRS.has(entry.name) || skipDirs.has(entry.name)) continue
    const childRel = relDir === '' ? entry.name : `${relDir}/${entry.name}`
    if (entry.isDirectory()) out.push(...walkMarkdownFiles(root, childRel, skipDirs))
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(childRel)
  }
  return out
}

function detectOrphanResearch(root: string, movingCardRel: string): string[] {
  const researchDir = join(root, '_backlog/research')
  if (!existsSync(researchDir)) return []
  const movingText = readFileSync(join(root, movingCardRel), 'utf8')
  const referencedTopics = new Set<string>()
  for (const match of movingText.matchAll(/research\/([a-z0-9._-]+)\//giu)) {
    if (match[1] !== undefined) referencedTopics.add(match[1])
  }
  if (referencedTopics.size === 0) return []

  const activeIssueFiles = walkMarkdownFiles(root, '_backlog/issues', new Set())
    .filter(rel => rel !== movingCardRel && basename(rel) !== 'README.md' && basename(rel) !== 'AGENTS.md')
  const activeIssueContents = activeIssueFiles.map(rel => readFileSync(join(root, rel), 'utf8'))

  const orphans: string[] = []
  for (const topic of [...referencedTopics].sort()) {
    const topicRel = `_backlog/research/${topic}`
    if (!existsSync(join(root, topicRel, 'README.md'))) continue
    const stillUsed = activeIssueContents.some(text => text.includes(`research/${topic}/`))
    if (!stillUsed) orphans.push(topicRel)
  }
  return orphans
}

/** Build a deterministic close-out plan for an active backlog issue or bug card. */
export function planBacklogClose(root: string, options: BacklogCloseOptions): BacklogClosePlan {
  const fromRel = normalizePosix(options.cardRel)
  const isIssue = fromRel.startsWith('_backlog/issues/') && fromRel.endsWith('.md')
  const isBug = fromRel.startsWith('_backlog/bugs/') && fromRel.endsWith('.md')
  if (!isIssue && !isBug) {
    throw new Error(`backlog-close: card must live under _backlog/issues/ or _backlog/bugs/, got: ${fromRel}`)
  }
  const fileName = basename(fromRel)
  if (fileName === 'README.md' || fileName === 'AGENTS.md') {
    throw new Error(`backlog-close: refusing to archive index file: ${fromRel}`)
  }
  const absCard = join(root, fromRel)
  if (!existsSync(absCard)) throw new Error(`backlog-close: card not found: ${fromRel}`)

  const outcome: CloseOutcome = options.outcome ?? (isBug ? 'fixed' : 'settled')
  if (isBug && outcome !== 'fixed') {
    throw new Error(`backlog-close: bug cards can only close to "fixed", got: ${outcome}`)
  }
  if (isIssue && outcome === 'fixed') {
    throw new Error('backlog-close: issue cards must close to "settled" or "suspended", not "fixed"')
  }

  const targetPoolDir = outcome === 'fixed'
    ? '_backlog/_archive/fixed_bugs'
    : outcome === 'suspended'
      ? '_backlog/_archive/suspended_issues'
      : '_backlog/_archive/settled_issues'
  const toRel = `${targetPoolDir}/${fileName}`
  if (existsSync(join(root, toRel))) {
    throw new Error(`backlog-close: target archive file already exists: ${toRel}`)
  }

  const moves: PlannedMove[] = [{ fromRel, toRel }]
  const pathMap = new Map<string, string>([[fromRel, toRel]])
  const orphanResearch = isIssue ? detectOrphanResearch(root, fromRel) : []
  const warnings: string[] = []

  // Optional research archive planning when all consuming issues are now settled.
  const researchMoves: Array<{ readonly oldDir: string; readonly newDir: string; readonly files: readonly string[] }> = []
  if (options.archiveResearch === true) {
    for (const topicRel of orphanResearch) {
      const slug = basename(topicRel)
      const destTopicRel = `_backlog/_archive/research/${slug}`
      if (existsSync(join(root, destTopicRel))) {
        warnings.push(`research archive destination already exists: ${destTopicRel}`)
        continue
      }
      const topicFiles = walkMarkdownFiles(root, topicRel, new Set())
      moves.push({ fromRel: topicRel, toRel: destTopicRel })
      for (const f of topicFiles) {
        pathMap.set(f, f.replace(topicRel, destTopicRel))
      }
      researchMoves.push({ oldDir: topicRel, newDir: destTopicRel, files: topicFiles })
    }
  } else if (orphanResearch.length > 0) {
    warnings.push(
      `detected settled research topic(s) with zero remaining active issues: ${orphanResearch.join(', ')} (re-run with --archive-research to archive together)`,
    )
  }

  const writes = new Map<string, string>()

  // 1. Rebase existing card links FIRST, then update metadata/destination (so target-relative --destination links stay intact).
  const rawCard = readFileSync(absCard, 'utf8')
  const rebasedRaw = rebaseMovedFileLinks(rawCard, fromRel, toRel, pathMap)
  const updatedCard = updateCardMetadata(rebasedRaw, outcome, options.review, options.destination)
  writes.set(toRel, updatedCard)

  // 2. Update active pool README (remove row).
  const activeReadmeRel = isBug ? '_backlog/bugs/README.md' : '_backlog/issues/README.md'
  if (existsSync(join(root, activeReadmeRel))) {
    const activeReadme = readFileSync(join(root, activeReadmeRel), 'utf8')
    const trimmed = removeTableRowForFile(activeReadme, fileName)
    if (trimmed !== activeReadme) writes.set(activeReadmeRel, trimmed)
  }

  // 3. Update target archive pool README (prepend row + bump count).
  const archiveReadmeRel = `${targetPoolDir}/README.md`
  if (existsSync(join(root, archiveReadmeRel))) {
    const archiveReadme = readFileSync(join(root, archiveReadmeRel), 'utf8')
    const title = extractCardTitle(rawCard)
    const opened = extractOpenedDate(rawCard, options.date)
    const row = formatArchivePoolRow(outcome, fileName, opened, options.date, title)
    writes.set(archiveReadmeRel, prependArchiveReadmeRow(archiveReadme, row))
  }

  // 4. Rebase archived research files & update research READMEs.
  for (const rm of researchMoves) {
    const slug = basename(rm.oldDir)
    const materialCount = rm.files.filter(f => basename(f) !== 'README.md').length
    let archivedBannerText = ''
    for (const oldFile of rm.files) {
      const newFile = pathMap.get(oldFile) ?? oldFile
      let content = readFileSync(join(root, oldFile), 'utf8')
      if (basename(oldFile) === 'README.md') {
        content = stampResearchArchiveBanner(content, options.date)
      }
      const rebased = rebaseMovedFileLinks(content, oldFile, newFile, pathMap)
      if (basename(oldFile) === 'README.md') archivedBannerText = rebased
      writes.set(newFile, rebased)
    }
    const activeResReadmeRel = '_backlog/research/README.md'
    if (existsSync(join(root, activeResReadmeRel))) {
      const current = writes.get(activeResReadmeRel) ?? readFileSync(join(root, activeResReadmeRel), 'utf8')
      const lines = current.split('\n').filter(line => !line.includes(`(${slug}/README.md)`))
      writes.set(activeResReadmeRel, lines.join('\n'))
    }
    const archiveResReadmeRel = '_backlog/_archive/research/README.md'
    if (existsSync(join(root, archiveResReadmeRel))) {
      const current = writes.get(archiveResReadmeRel) ?? readFileSync(join(root, archiveResReadmeRel), 'utf8')
      const topicTitle = extractCardTitle(archivedBannerText || readFileSync(join(root, rm.oldDir, 'README.md'), 'utf8'))
      const consumerRaw = /^>\s*消费者：(.+)$/mu.exec(archivedBannerText)?.[1]?.trim() ?? '—'
      const cardsRaw = /^>\s*产出的卡：(.+)$/mu.exec(archivedBannerText)?.[1]?.trim() ?? '—'
      const bannerRel = `${rm.newDir}/README.md`
      const consumerRebased = rebaseMovedFileLinks(consumerRaw, bannerRel, archiveResReadmeRel)
      const cardsRebased = rebaseMovedFileLinks(cardsRaw, bannerRel, archiveResReadmeRel)
      const row = `| [${slug}/](${slug}/README.md) · ${topicTitle} | ${String(materialCount)} 份 | ${consumerRebased} | ${cardsRebased} | ${options.date} |`
      writes.set(archiveResReadmeRel, prependArchiveReadmeRow(current, row))
    }
  }

  // 5. Rewrite inbound links in live docs, active notes, and backlog (NEVER touch notes/archived/).
  const scanRoots: Array<{ readonly dir: string; readonly skip: ReadonlySet<string> }> = [
    { dir: '_backlog', skip: new Set() },
    { dir: 'docs', skip: new Set() },
    { dir: 'notes', skip: new Set(['archived']) },
  ]
  const movedOldSet = new Set(pathMap.keys())
  for (const { dir, skip } of scanRoots) {
    for (const rel of walkMarkdownFiles(root, dir, skip)) {
      if (movedOldSet.has(rel) || rel === activeReadmeRel || rel === archiveReadmeRel) continue
      const current = writes.get(rel) ?? readFileSync(join(root, rel), 'utf8')
      const rewritten = rewriteInboundLinks(current, rel, pathMap)
      if (rewritten !== current) writes.set(rel, rewritten)
    }
  }

  return {
    fromRel,
    toRel,
    outcome,
    moves,
    writes: [...writes.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([rel, content]) => ({ rel, content })),
    orphanResearch,
    warnings,
  }
}

/** Apply a `BacklogClosePlan` to disk (no-op when `dryRun` is true). */
export function applyBacklogClosePlan(
  root: string,
  plan: BacklogClosePlan,
  options: {
    readonly dryRun?: boolean | undefined
    readonly moveFn?: (fromAbs: string, toAbs: string) => void
  } = {},
): void {
  if (options.dryRun === true) return
  const move = options.moveFn ?? ((fromAbs: string, toAbs: string) => {
    mkdirSync(dirname(toAbs), { recursive: true })
    renameSync(fromAbs, toAbs)
  })
  for (const mv of plan.moves) {
    move(join(root, mv.fromRel), join(root, mv.toRel))
  }
  for (const wr of plan.writes) {
    const abs = join(root, wr.rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, wr.content, 'utf8')
  }
}
