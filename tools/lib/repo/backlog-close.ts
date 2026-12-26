/**
 * Pure keyless backlog close-out & archive planner (`tools/lib/repo/`).
 *
 * Automates the deterministic 6-step backlog closeout sequence:
 * 1. Flip frontmatter `status:` and status line (`状态` / `可关闭：是` / `审查` / `结论/去向`).
 * 2. Rewrite relative Markdown links inside the moved card for its new archive directory depth.
 * 3. Remove the card row from the active pool README and prepend it to the target archive README
 *    (keeping `共 N 张` counts aligned).
 * 4. Rewrite live inbound links pointing to moved cards/research across all `md-links` source trees
 *    (`sourceMarkdownFiles`), `tests/`, and `_backlog/_archive/` without ever touching sealed `notes/archived/`.
 * 5. Detect active `_backlog/research/<topic>/` directories whose consumers are all settled (for both
 *    issue and bug cards) and optionally plan archiving them into `_backlog/_archive/research/<topic>/`
 *    while preserving relative links to non-Markdown assets (`.html`, `.png`, subdirs).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, posix, relative } from 'node:path'
import { isCalendarDate } from '../core/calendar-date.ts'
import { sourceMarkdownFiles } from '../core/markdown-links.ts'
import { headingSections, parseFrontmatter } from '../core/repo-markdown.ts'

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

function resolveMovedTarget(
  resolvedOld: string,
  pathMap: ReadonlyMap<string, string>,
  dirPrefixMap: ReadonlyMap<string, string>,
): string | undefined {
  const exact = pathMap.get(resolvedOld)
  if (exact !== undefined) return exact
  for (const [oldDir, newDir] of dirPrefixMap) {
    if (resolvedOld === oldDir) return newDir
    if (resolvedOld.startsWith(`${oldDir}/`)) return `${newDir}${resolvedOld.slice(oldDir.length)}`
  }
  return undefined
}

/** Recompute all relative links inside a moved Markdown file given its old and new repo-relative paths. */
export function rebaseMovedFileLinks(
  text: string,
  fromRel: string,
  toRel: string,
  pathMap: ReadonlyMap<string, string> = new Map(),
  dirPrefixMap: ReadonlyMap<string, string> = new Map(),
): string {
  const fromDir = posix.dirname(fromRel)
  const toDir = posix.dirname(toRel)
  return rewriteMarkdownLinksOutsideFences(text, (href) => {
    if (isExternalHref(href)) return href
    const { pathPart, hashPart } = splitHref(href)
    if (pathPart === '') return href
    const resolvedOld = normalizePosix(posix.join(fromDir, pathPart))
    const resolvedNew = resolveMovedTarget(resolvedOld, pathMap, dirPrefixMap) ?? resolvedOld
    const nextRel = posix.relative(toDir, resolvedNew)
    const cleanRel = !nextRel.startsWith('.') && !nextRel.startsWith('/') ? `./${nextRel}` : nextRel
    return `${cleanRel}${hashPart}`
  })
}

/** Rewrite inbound Markdown links in `docRel` that point to any moved file or directory prefix. */
export function rewriteInboundLinks(
  text: string,
  docRel: string,
  pathMap: ReadonlyMap<string, string>,
  dirPrefixMap: ReadonlyMap<string, string> = new Map(),
): string {
  const docDir = posix.dirname(docRel)
  return rewriteMarkdownLinksOutsideFences(text, (href) => {
    if (isExternalHref(href)) return href
    const { pathPart, hashPart } = splitHref(href)
    if (pathPart === '') return href
    const resolved = normalizePosix(posix.join(docDir, pathPart))
    const mapped = resolveMovedTarget(resolved, pathMap, dirPrefixMap)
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

function splitCardHeaderAndBody(text: string): { readonly header: string; readonly body: string } {
  const firstH2 = headingSections(text, { depth: 2 })[0]
  if (firstH2 === undefined) return { header: text, body: '' }
  const lines = text.split('\n')
  const cut = Math.max(0, firstH2.startLine - 1)
  return {
    header: `${lines.slice(0, cut).join('\n')}\n`,
    body: lines.slice(cut).join('\n'),
  }
}

function replaceFrontmatterStatus(header: string, targetStatus: string): string {
  const fm = parseFrontmatter(header)
  if (!fm.present) return header
  const lines = header.split('\n')
  const fmEnd = Math.max(0, fm.bodyStartLine - 1)
  const fmLines = lines.slice(0, fmEnd).map(line => (
    /^(status:\s*)([^\n]+)$/u.test(line)
      ? line.replace(/^(status:\s*)([^\n]+)$/u, (_m, prefix: string) => `${prefix}${targetStatus}`)
      : line
  ))
  return [...fmLines, ...lines.slice(fmEnd)].join('\n')
}

function updateCardMetadata(
  text: string,
  outcome: CloseOutcome,
  review: string | undefined,
  destination: string | undefined,
): string {
  const targetStatus = outcome === 'settled' ? '已结' : outcome === 'suspended' ? '叫停' : '已修'
  const { header, body } = splitCardHeaderAndBody(text)
  const fmUpdated = replaceFrontmatterStatus(header, targetStatus)
  const trimmedReview = review?.trim() ?? ''
  const trimmedDest = destination?.trim() ?? ''

  let statusUpdated = false
  let reviewUpdated = false
  let destUpdated = false
  let statusLineIdx = -1
  const headerLines = fmUpdated.split('\n')

  for (let i = 0; i < headerLines.length; i += 1) {
    const rawLine = headerLines[i] ?? ''
    if (!rawLine.startsWith('>')) continue
    let line = rawLine
    if (!statusUpdated && /状态：/u.test(line)) {
      line = line.replace(/(状态：)([^｜|\n]*?)(?=\s*(?:[｜|]|$))/u, (_m, prefix: string) => `${prefix}${targetStatus}`)
      statusUpdated = true
      statusLineIdx = i
    }
    if (outcome !== 'suspended' && /可关闭：[否是]/u.test(line)) {
      line = line.replace(/可关闭：[否是]/u, () => '可关闭：是')
      if (statusLineIdx < 0) statusLineIdx = i
    }
    if (trimmedReview !== '' && !reviewUpdated && /审查：/u.test(line)) {
      line = line.replace(/(审查：)([^｜|\n]*?)(?=\s*(?:[｜|]|$))/u, (_m, prefix: string) => `${prefix}${trimmedReview}`)
      reviewUpdated = true
    }
    if (trimmedDest !== '' && !destUpdated && /^>\s*\*\*结论\/去向\*\*：/u.test(line)) {
      line = line.replace(/^(>\s*\*\*结论\/去向\*\*：)[^\n]*$/u, (_m, prefix: string) => `${prefix}${trimmedDest}`)
      destUpdated = true
    }
    headerLines[i] = line
  }

  if (trimmedReview !== '' && !reviewUpdated && statusLineIdx >= 0) {
    const currentLine = headerLines[statusLineIdx] ?? ''
    const sep = currentLine.includes('|') && !currentLine.includes('｜') ? ' | ' : ' ｜ '
    headerLines[statusLineIdx] = `${currentLine}${sep}审查：${trimmedReview}`
  }
  if (trimmedDest !== '' && !destUpdated && statusLineIdx >= 0) {
    headerLines.splice(statusLineIdx + 1, 0, '>', `> **结论/去向**：${trimmedDest}`)
  }

  return `${headerLines.join('\n')}${body}`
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

function consumerLinksOfTopic(root: string, topicRel: string): string[] {
  const bannerPath = join(root, topicRel, 'README.md')
  if (!existsSync(bannerPath)) return []
  const lines = readFileSync(bannerPath, 'utf8').split('\n')
  const startIdx = lines.findIndex(line => /^>\s*消费者[：:]/u.test(line))
  if (startIdx < 0) return []
  const collected: string[] = [lines[startIdx] ?? '']
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    if (!line.startsWith('>')) break
    if (/^>\s*(?:问题|产出的卡|结论|归档)[：:]/u.test(line)) break
    collected.push(line)
  }
  const consumerBlock = collected.join('\n')
  const targets: string[] = []
  for (const match of consumerBlock.matchAll(MD_LINK_RE)) {
    const href = match[2] ?? ''
    if (isExternalHref(href)) continue
    const { pathPart } = splitHref(href)
    if (pathPart === '') continue
    targets.push(normalizePosix(posix.join(topicRel, pathPart)))
  }
  return targets
}

function topicHasOtherActiveConsumer(
  root: string,
  topicRel: string,
  movingCardRel: string,
): boolean {
  for (const resolved of consumerLinksOfTopic(root, topicRel)) {
    if (resolved === movingCardRel) continue
    if (resolved.startsWith('_backlog/_archive/') || resolved.startsWith('notes/archived/')) continue
    return true
  }
  return false
}

function detectOrphanResearch(root: string, movingCardRel: string): string[] {
  const researchDir = join(root, '_backlog/research')
  if (!existsSync(researchDir)) return []
  const movingText = readFileSync(join(root, movingCardRel), 'utf8')
  const candidateTopics = new Set<string>()
  for (const match of movingText.matchAll(/research\/([a-z0-9._-]+)\//giu)) {
    if (match[1] !== undefined) candidateTopics.add(match[1])
  }
  // Also include active research topics whose `> 消费者：` line directly references the closing card
  // (e.g. bug-hunt topics consumed by `_backlog/bugs/BUG-*.md` even when the bug card has no back-link).
  for (const entry of readdirSync(researchDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const topicRel = `_backlog/research/${entry.name}`
    if (consumerLinksOfTopic(root, topicRel).includes(movingCardRel)) {
      candidateTopics.add(entry.name)
    }
  }
  if (candidateTopics.size === 0) return []

  const activeCardFiles = [
    ...walkMarkdownFiles(root, '_backlog/issues', new Set()),
    ...walkMarkdownFiles(root, '_backlog/bugs', new Set()),
  ].filter(rel => rel !== movingCardRel && basename(rel) !== 'README.md' && basename(rel) !== 'AGENTS.md')
  const activeCardContents = activeCardFiles.map(rel => readFileSync(join(root, rel), 'utf8'))

  const orphans: string[] = []
  for (const topic of [...candidateTopics].sort()) {
    const topicRel = `_backlog/research/${topic}`
    if (!existsSync(join(root, topicRel, 'README.md'))) continue
    const referencedByOtherCard = activeCardContents.some(text => text.includes(`research/${topic}/`))
    if (referencedByOtherCard || topicHasOtherActiveConsumer(root, topicRel, movingCardRel)) continue
    orphans.push(topicRel)
  }
  return orphans
}

/** Build a deterministic close-out plan for an active backlog issue or bug card. */
export function planBacklogClose(root: string, options: BacklogCloseOptions): BacklogClosePlan {
  if (!isCalendarDate(options.date)) {
    throw new Error(`backlog-close: invalid calendar date "${options.date}" (expected valid YYYY-MM-DD)`)
  }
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
  const dirPrefixMap = new Map<string, string>()
  const orphanResearch = detectOrphanResearch(root, fromRel)
  const warnings: string[] = []

  // Optional research archive planning when all consuming issues/bugs are now settled.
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
      dirPrefixMap.set(topicRel, destTopicRel)
      for (const f of topicFiles) {
        pathMap.set(f, f.replace(topicRel, destTopicRel))
      }
      researchMoves.push({ oldDir: topicRel, newDir: destTopicRel, files: topicFiles })
    }
  } else if (orphanResearch.length > 0) {
    warnings.push(
      `detected settled research topic(s) with zero remaining active consumers: ${orphanResearch.join(', ')} (re-run with --archive-research to archive together)`,
    )
  }

  const writes = new Map<string, string>()

  // 1. Rebase existing card links FIRST, then update metadata/destination (so target-relative --destination links stay intact).
  const rawCard = readFileSync(absCard, 'utf8')
  const rebasedRaw = rebaseMovedFileLinks(rawCard, fromRel, toRel, pathMap, dirPrefixMap)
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
      const rebased = rebaseMovedFileLinks(content, oldFile, newFile, pathMap, dirPrefixMap)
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

  // 5. Rewrite inbound links across all md-links source trees, tests/*.md, and _backlog/_archive/ (NEVER touch notes/archived/).
  const movedOldSet = new Set(pathMap.keys())
  const inboundCandidates = new Set<string>([
    ...sourceMarkdownFiles(root).map(abs => normalizePosix(relative(root, abs))),
    ...walkMarkdownFiles(root, 'tests', new Set()),
    ...walkMarkdownFiles(root, '_backlog/_archive', new Set()),
  ])
  for (const rel of [...inboundCandidates].sort()) {
    if (rel.startsWith('notes/archived/')) continue
    if (movedOldSet.has(rel)) continue
    const abs = join(root, rel)
    if (!existsSync(abs)) continue
    const current = writes.get(rel) ?? readFileSync(abs, 'utf8')
    const rewritten = rewriteInboundLinks(current, rel, pathMap, dirPrefixMap)
    if (rewritten !== current) writes.set(rel, rewritten)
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
