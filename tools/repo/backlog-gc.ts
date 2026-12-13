#!/usr/bin/env node
// 状态：常驻
// 何时跑：归档池规模增长时 `pnpm backlog:gc` 预览、`pnpm backlog:gc -- --apply` 剪枝入 L1 `ledger.json` 并重写分池 README。
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { markdownLinkTargets } from '../lib/core/markdown-links.ts'
import { headingSections, parseFrontmatter, splitGfmTableCells, structuralLines } from '../lib/core/repo-markdown.ts'
import { repositoryRoot as DEFAULT_ROOT } from '../lib/core/repository-layout.ts'
import { errorMessage, unknownText } from '../lib/core/window-contract.ts'
import {
  BUG_COVERAGE_RATCHET_SINCE,
  ESCAPE_STATS_REL_PATH,
  LEDGER_REL_PATH,
  type BacklogArchiveEpoch,
  type BacklogArchiveLedger,
  type BacklogEscapeStatsFile,
  type BugInterval,
  type DerivedPrunedIndex,
  type PrunedFixedBugStatInput,
  type ResearchLedgerSummary,
  countBugIntervals,
  derivePrunedIds,
  emptyBacklogArchiveLedger,
  formatBugId,
  idsToBugIntervals,
  isPrunedArchiveRelPath,
  issueStemDate,
  maxBugIdInIntervals,
  maxSettledIssueDate,
  mergeBugIntervals,
  parseBacklogArchiveLedger,
  parseBacklogEscapeStatsFile,
  readBacklogArchiveLedger,
  readBacklogEscapeStatsFile,
  renderBacklogArchiveLedger,
  renderBacklogEscapeStatsFile,
  rollEscapeStats,
} from '../lib/repo/backlog-ledger.ts'
import { classifyBugFailureClass, extractBugModules, parseFrontmatterDate } from '../lib/repo/escape-ledger.ts'

export const DEFAULT_FIXED_BUGS_HOT = 60
export const DEFAULT_SETTLED_ISSUES_HOT = 60
export const DEFAULT_RESEARCH_HOT_DAYS = 30

const SKIP_DIR_NAMES = new Set([
  '.git',
  'node_modules',
  'vendor',
  'runtime',
  '_dist',
  'coverage',
  '.pnpm-store',
  'company-workspace',
])

const EXEMPT_ARCHIVE_READMES = new Set([
  '_backlog/_archive/suspended_bugs/README.md',
  '_backlog/_archive/suspended_issues/README.md',
  '_backlog/_archive/legacy/README.md',
])

export interface GitCommandResult {
  status: number
  stdout: string
  stderr: string
}

export function runGit(root: string, args: readonly string[], allowNonZero = false): GitCommandResult {
  const res = spawnSync('git', [...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  if (res.error !== undefined) throw res.error
  const status = res.status ?? 1
  const stdout = res.stdout
  const stderr = res.stderr
  if (!allowNonZero && status !== 0) {
    throw new Error(`git ${args.join(' ')} 失败 (exit=${String(status)}): ${stderr.trim() || stdout.trim()}`)
  }
  return { status, stdout, stderr }
}

function walkLiveMarkdownFiles(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIR_NAMES.has(entry.name)) continue
      const full = join(dir, entry.name)
      const rel = relative(root, full).replaceAll('\\', '/')
      if (rel === 'notes/archived' || rel === '_backlog/_archive' || rel === 'packages/company-pack/lib') continue
      if (entry.isDirectory()) {
        if (rel.startsWith('snapshots/')) continue
        walk(full)
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        out.push(full)
      }
    }
  }
  walk(root)
  for (const exemptRel of EXEMPT_ARCHIVE_READMES) {
    const full = join(root, exemptRel)
    if (existsSync(full)) out.push(full)
  }
  return out.sort()
}

function recordPinFromArchiveRel(relPath: string, pins: Set<string>): void {
  const clean = relPath.replace(/\\/g, '/').replace(/^\.\//, '')
  const fixedMatch = /^_backlog\/_archive\/fixed_bugs\/(BUG-\d{3,}-[^/]+\.md)$/.exec(clean)
  if (fixedMatch?.[1] !== undefined) {
    pins.add(`_backlog/_archive/fixed_bugs/${fixedMatch[1]}`)
    return
  }
  const issueMatch = /^_backlog\/_archive\/settled_issues\/([^/]+\.md)$/.exec(clean)
  if (issueMatch?.[1] !== undefined && issueMatch[1] !== 'README.md' && issueMatch[1] !== 'AGENTS.md') {
    pins.add(`_backlog/_archive/settled_issues/${issueMatch[1]}`)
    return
  }
  const researchMatch = /^_backlog\/_archive\/research\/([^/]+)(?:\/.*)?$/.exec(clean)
  if (researchMatch?.[1] !== undefined && researchMatch[1] !== 'README.md' && researchMatch[1] !== 'AGENTS.md') {
    pins.add(`_backlog/_archive/research/${researchMatch[1]}`)
  }
}

export function collectLiveArchivePins(root: string): Set<string> {
  const pins = new Set<string>()
  const backtickRe = /`([^`\n]+)`/g
  const bareArchiveRe = /_backlog\/_archive\/(?:fixed_bugs|settled_issues|research)\/[^\s`'")>\]。，、；：）」』】》]+/g

  for (const fullPath of walkLiveMarkdownFiles(root)) {
    const text = readFileSync(fullPath, 'utf8')
    for (const target of markdownLinkTargets(fullPath, text)) {
      const relTarget = relative(root, target).replaceAll('\\', '/')
      recordPinFromArchiveRel(relTarget, pins)
    }
    for (const m of text.matchAll(backtickRe)) {
      const raw = (m[1] ?? '').split('#')[0]?.replace(/:\d+(?:-\d+)?$/, '') ?? ''
      if (raw.includes('_backlog/_archive/')) recordPinFromArchiveRel(raw, pins)
    }
    for (const m of text.matchAll(bareArchiveRe)) {
      const clean = m[0].split('#')[0]?.replace(/:\d+(?:-\d+)?$/, '') ?? ''
      recordPinFromArchiveRel(clean, pins)
    }
  }
  return pins
}

interface BugCardMeta {
  file: string
  relPath: string
  bugNumber: number
  status: string
  opened: string
  dateForStats: string | null
  title: string
  bytes: number
  classId: number
  modules: string[]
}

interface IssueCardMeta {
  file: string
  stem: string
  relPath: string
  date: string
  status: string
  title: string
  bytes: number
}

interface ResearchTopicMeta {
  slug: string
  relDir: string
  archivedDate: string
  summary: string
  materialsText: string
  filePaths: string[]
  topicFileCount: number
  topicBytes: number
}

function escapeTableCell(text: string): string {
  return text.replaceAll('|', '\\|').replace(/\s+/g, ' ').trim()
}

function firstHeadingOrName(text: string, fallback: string): string {
  const h1 = headingSections(text, { depth: 1 })[0]?.rawTitle
  return h1 !== undefined && h1.trim() !== '' ? h1.trim() : fallback
}

function scanArchiveFixedBugs(root: string): BugCardMeta[] {
  const dir = join(root, '_backlog/_archive/fixed_bugs')
  if (!existsSync(dir)) return []
  const items: BugCardMeta[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue
    const m = /^BUG-(\d{3,})-(.+)\.md$/.exec(entry.name)
    if (m?.[1] === undefined) continue
    const fullPath = join(dir, entry.name)
    const text = readFileSync(fullPath, 'utf8')
    const fm = parseFrontmatter(text)
    const status = unknownText(fm.data?.status)
    const rawOpened = unknownText(fm.data?.opened)
    const opened = /^\d{4}-\d{2}-\d{2}$/.test(rawOpened) ? rawOpened : '—'
    const { classId } = classifyBugFailureClass(entry.name, text)
    items.push({
      file: entry.name,
      relPath: `_backlog/_archive/fixed_bugs/${entry.name}`,
      bugNumber: Number(m[1]),
      status,
      opened,
      dateForStats: parseFrontmatterDate(text, entry.name),
      title: firstHeadingOrName(text, entry.name),
      bytes: statSync(fullPath).size,
      classId,
      modules: extractBugModules(entry.name, text),
    })
  }
  return items.sort((a, b) => b.bugNumber - a.bugNumber || a.file.localeCompare(b.file))
}

function scanArchiveSettledIssues(root: string): IssueCardMeta[] {
  const dir = join(root, '_backlog/_archive/settled_issues')
  if (!existsSync(dir)) return []
  const items: IssueCardMeta[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.md') || entry.name === 'README.md' || entry.name === 'AGENTS.md') {
      continue
    }
    const fullPath = join(dir, entry.name)
    const stem = entry.name.slice(0, -3)
    const text = readFileSync(fullPath, 'utf8')
    const fm = parseFrontmatter(text)
    const date = issueStemDate(stem) ?? parseFrontmatterDate(text, entry.name) ?? ''
    items.push({
      file: entry.name,
      stem,
      relPath: `_backlog/_archive/settled_issues/${entry.name}`,
      date,
      status: unknownText(fm.data?.status, '已结'),
      title: firstHeadingOrName(text, stem),
      bytes: statSync(fullPath).size,
    })
  }
  return items.sort((a, b) => b.date.localeCompare(a.date) || b.stem.localeCompare(a.stem))
}

function walkTopicFiles(dir: string): { filePaths: string[]; bytes: number } {
  const filePaths: string[] = []
  let bytes = 0
  const walk = (curr: string): void => {
    for (const entry of readdirSync(curr, { withFileTypes: true })) {
      const full = join(curr, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) {
        filePaths.push(full)
        bytes += statSync(full).size
      }
    }
  }
  walk(dir)
  return { filePaths: filePaths.sort(), bytes }
}

function scanArchiveResearchTopics(root: string): ResearchTopicMeta[] {
  const dir = join(root, '_backlog/_archive/research')
  if (!existsSync(dir)) return []
  const items: ResearchTopicMeta[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const topicDir = join(dir, entry.name)
    const bannerPath = join(topicDir, 'README.md')
    let archivedDate = ''
    let summary = ''
    if (existsSync(bannerPath)) {
      const banner = readFileSync(bannerPath, 'utf8')
      const lines = structuralLines(banner).filter(l => l.structural).map(l => l.text)
      for (const line of lines) {
        const archMatch = /^>\s*归档[：:]\s*(\d{4}-\d{2}-\d{2})/.exec(line)
        if (archMatch?.[1] !== undefined) archivedDate = archMatch[1]
        const qMatch = /^>\s*问题[：:]\s*(.+)$/.exec(line)
        if (qMatch?.[1] !== undefined && summary === '') summary = qMatch[1].trim()
      }
      if (summary === '') summary = firstHeadingOrName(banner, entry.name)
    }
    const { filePaths, bytes } = walkTopicFiles(topicDir)
    const materialCount = filePaths.filter(p => basename(p) !== 'README.md').length
    items.push({
      slug: entry.name,
      relDir: `_backlog/_archive/research/${entry.name}`,
      archivedDate,
      summary: summary || entry.name,
      materialsText: `${String(materialCount)} 份`,
      filePaths,
      topicFileCount: filePaths.length,
      topicBytes: bytes,
    })
  }
  return items.sort((a, b) => b.archivedDate.localeCompare(a.archivedDate) || a.slug.localeCompare(b.slug))
}

function isoDateMinusDays(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`)
  return new Date(ms - days * 86_400_000).toISOString().slice(0, 10)
}

function partitionCandidates<T>(
  items: readonly T[],
  hotLimit: number,
  livePins: ReadonlySet<string>,
  relOf: (item: T) => string,
  pinnedOut: string[],
): { kept: T[]; pruned: T[] } {
  const kept: T[] = []
  const pruned: T[] = []
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    if (item === undefined) continue
    const rel = relOf(item)
    if (i < hotLimit) {
      kept.push(item)
    } else if (livePins.has(rel)) {
      kept.push(item)
      pinnedOut.push(rel)
    } else {
      pruned.push(item)
    }
  }
  return { kept, pruned }
}

export interface GcPlanOptions {
  fixedBugsHot?: number
  settledIssuesHot?: number
  researchHotDays?: number
  pruneResearch?: boolean
  now?: Date
  parentSha?: string
}

export interface GcPlanResult {
  gcDate: string
  gcAt: string
  epochId: string
  parentSha: string
  currentLedger: BacklogArchiveLedger
  nextLedger: BacklogArchiveLedger
  currentEscapeStats: BacklogEscapeStatsFile | null
  nextEscapeStats: BacklogEscapeStatsFile | null
  livePins: Set<string>
  keptBugs: BugCardMeta[]
  prunedBugs: BugCardMeta[]
  keptIssues: IssueCardMeta[]
  prunedIssues: IssueCardMeta[]
  keptResearch: ResearchTopicMeta[]
  prunedResearch: ResearchTopicMeta[]
  pinnedOut: string[]
  prunedCount: number
  prunedBytes: number
}

export function planBacklogGc(root: string, options: GcPlanOptions = {}): GcPlanResult {
  const fixedBugsHot = options.fixedBugsHot ?? DEFAULT_FIXED_BUGS_HOT
  const settledIssuesHot = options.settledIssuesHot ?? DEFAULT_SETTLED_ISSUES_HOT
  const researchHotDays = options.researchHotDays ?? DEFAULT_RESEARCH_HOT_DAYS
  const pruneResearch = options.pruneResearch === true
  const now = options.now ?? new Date()
  const gcAt = now.toISOString()
  const gcDate = gcAt.slice(0, 10)

  const ledgerRead = readBacklogArchiveLedger(root)
  if (ledgerRead.exists && ledgerRead.problems.length > 0) {
    throw new Error(`现行 ledger.json 无效，拒绝规划 GC：${ledgerRead.problems.join('; ')}`)
  }
  const statsRead = readBacklogEscapeStatsFile(root)
  if (statsRead.exists && statsRead.problems.length > 0) {
    throw new Error(`现行 escape-stats.json 无效，拒绝规划 GC：${statsRead.problems.join('; ')}`)
  }
  const currentLedger = ledgerRead.ledger ?? emptyBacklogArchiveLedger(gcAt)
  const currentEscapeStats = statsRead.stats
  const nextEpochNum = currentLedger.epochs.length + 1
  const epochId = `epoch-${String(nextEpochNum).padStart(3, '0')}`

  let parentSha = options.parentSha ?? ''
  if (parentSha === '') {
    const gitHead = runGit(root, ['rev-parse', 'HEAD'], true)
    parentSha = gitHead.status === 0 ? gitHead.stdout.trim() : '0'.repeat(40)
  }

  const livePins = collectLiveArchivePins(root)
  const pinnedOut: string[] = []

  const allBugs = scanArchiveFixedBugs(root)
  const bugPart = partitionCandidates(allBugs, fixedBugsHot, livePins, b => b.relPath, pinnedOut)

  const allIssues = scanArchiveSettledIssues(root)
  const issuePart = partitionCandidates(allIssues, settledIssuesHot, livePins, i => i.relPath, pinnedOut)

  const allResearch = scanArchiveResearchTopics(root)
  const keptResearch: ResearchTopicMeta[] = []
  const prunedResearch: ResearchTopicMeta[] = []
  const researchCutoff = isoDateMinusDays(gcDate, researchHotDays)
  for (const topic of allResearch) {
    if (!pruneResearch || topic.archivedDate === '' || topic.archivedDate >= researchCutoff) {
      keptResearch.push(topic)
    } else if (livePins.has(topic.relDir)) {
      keptResearch.push(topic)
      pinnedOut.push(topic.relDir)
    } else {
      prunedResearch.push(topic)
    }
  }

  const sortedPrunedBugs = [...bugPart.pruned].sort((a, b) => a.bugNumber - b.bugNumber)
  const sortedPrunedIssues = [...issuePart.pruned].sort((a, b) => a.date.localeCompare(b.date) || a.stem.localeCompare(b.stem))
  const sortedPinnedOut = [...new Set(pinnedOut)].sort()
  const bugIntervals = idsToBugIntervals(sortedPrunedBugs.map(b => b.bugNumber))
  const nonFixedBugIds = sortedPrunedBugs
    .filter(b => b.status !== '已修')
    .map(b => b.bugNumber)
  const postRatchetBugIntervals = idsToBugIntervals(
    sortedPrunedBugs
      .filter(b => b.status === '已修' && b.opened !== '—' && b.opened >= BUG_COVERAGE_RATCHET_SINCE)
      .map(b => b.bugNumber),
  )
  const finalSettledIssues = sortedPrunedIssues.map(i => i.stem).sort()

  const researchSummaries: ResearchLedgerSummary[] = prunedResearch
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map((topic): ResearchLedgerSummary => {
      const entry: ResearchLedgerSummary = {
        slug: topic.slug,
        topicFileCount: topic.topicFileCount,
        topicBytes: topic.topicBytes,
      }
      if (topic.archivedDate !== '') entry.lastStatusDate = topic.archivedDate
      return entry
    })

  const prunedFilesCount = bugPart.pruned.length
    + issuePart.pruned.length
    + prunedResearch.reduce((acc, r) => acc + r.topicFileCount, 0)
  const prunedBytes = bugPart.pruned.reduce((acc, b) => acc + b.bytes, 0)
    + issuePart.pruned.reduce((acc, i) => acc + i.bytes, 0)
    + prunedResearch.reduce((acc, r) => acc + r.topicBytes, 0)

  if (prunedFilesCount === 0) {
    return {
      gcDate,
      gcAt,
      epochId,
      parentSha,
      currentLedger,
      nextLedger: currentLedger,
      currentEscapeStats,
      nextEscapeStats: currentEscapeStats,
      livePins,
      keptBugs: bugPart.kept,
      prunedBugs: [],
      keptIssues: issuePart.kept,
      prunedIssues: [],
      keptResearch,
      prunedResearch: [],
      pinnedOut: sortedPinnedOut,
      prunedCount: 0,
      prunedBytes: 0,
    }
  }

  const epoch: BacklogArchiveEpoch = {
    id: epochId,
    gcAt,
    parentSha,
    settledIssues: finalSettledIssues,
    bugIntervals,
    nonFixedBugIds,
    postRatchetBugIntervals,
    research: researchSummaries,
    pinnedOut: sortedPinnedOut,
    prunedCount: prunedFilesCount,
    prunedBytes,
  }

  const nextEpochs = [...currentLedger.epochs, epoch]
  const allPrevIssues = currentLedger.epochs.flatMap(e => e.settledIssues)
  const maxPrunedBugId = Math.max(currentLedger.watermark.maxPrunedBugId, maxBugIdInIntervals(bugIntervals))
  const maxPrunedIssueDate = maxSettledIssueDate([...allPrevIssues, ...finalSettledIssues])

  const prunedFixedStats: PrunedFixedBugStatInput[] = sortedPrunedBugs
    .filter(b => b.status === '已修')
    .map(b => ({
      bugNumber: b.bugNumber,
      date: b.dateForStats,
      classId: b.classId,
      modules: b.modules,
    }))

  let nextEscapeStats: BacklogEscapeStatsFile | null = null
  if (prunedFixedStats.length > 0 || currentEscapeStats !== null) {
    const escapeSummary = rollEscapeStats({
      prev: currentEscapeStats ?? undefined,
      prunedFixed: prunedFixedStats,
      asOf: gcDate,
    })
    nextEscapeStats = {
      version: 1,
      updatedAt: gcAt,
      ...escapeSummary,
    }
  }

  const nextLedger: BacklogArchiveLedger = {
    version: 1,
    updatedAt: gcAt,
    watermark: { maxPrunedBugId, maxPrunedIssueDate },
    epochs: nextEpochs,
  }

  return {
    gcDate,
    gcAt,
    epochId,
    parentSha,
    currentLedger,
    nextLedger,
    currentEscapeStats,
    nextEscapeStats,
    livePins,
    keptBugs: bugPart.kept,
    prunedBugs: sortedPrunedBugs,
    keptIssues: issuePart.kept,
    prunedIssues: sortedPrunedIssues,
    keptResearch,
    prunedResearch,
    pinnedOut: sortedPinnedOut,
    prunedCount: prunedFilesCount,
    prunedBytes,
  }
}

function ledgerPointer(hasLedger: boolean, relFromPool = '../ledger.json'): string {
  return hasLedger ? `[${relFromPool}](${relFromPool})` : `\`${relFromPool}\``
}

function formatIntervalsCompact(intervals: readonly BugInterval[]): string {
  if (intervals.length === 0) return '无'
  return intervals
    .map(([lo, hi]) => (lo === hi ? formatBugId(lo) : `${formatBugId(lo)}..${formatBugId(hi)}`))
    .join('、')
}

function degradePrunedLinksInRow(
  rowLine: string,
  rowFileDir: string,
  root: string,
  derived: DerivedPrunedIndex | null,
): string {
  return rowLine.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (full, label: string, rawUrl: string) => {
    const cleanUrl = rawUrl.replace(/^<|>$/g, '')
    if (/^[a-z]+:/i.test(cleanUrl) || cleanUrl.startsWith('#')) return full
    const targetPath = resolve(rowFileDir, cleanUrl.split('#')[0] ?? '')
    if (existsSync(targetPath)) return full
    const relTarget = relative(root, targetPath).replaceAll('\\', '/')
    if (derived !== null && isPrunedArchiveRelPath(relTarget, derived)) {
      const researchMatch = /^_backlog\/_archive\/research\/([^/]+)(?:\/.*)?$/.exec(relTarget)
      const stem = basename(relTarget, '.md')
      const keyMatch = /^(BUG-\d{3,})-/.exec(stem)
      const queryKey = researchMatch?.[1] ?? keyMatch?.[1] ?? stem
      return `${label}（\`${queryKey}\`）`
    }
    return full
  })
}

function extractResearchSlugFromCell(cell: string): string | null {
  const m = /\(([^)\s]+)\/README\.md\)/.exec(cell)
  if (m?.[1] !== undefined) return m[1].replace(/\/$/, '')
  const linkDir = /\[([^\]/]+)\/?\]/.exec(cell)
  return linkDir?.[1] ?? null
}

function renderFixedBugsReadme(bugs: readonly BugCardMeta[], ledger: BacklogArchiveLedger | undefined, hasLedger: boolean): string {
  const lines: string[] = [
    '# fixed_bugs/ · 已修复缺陷卡（L0 热池）',
    '',
    `从 [\`../../bugs/\`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 ${String(bugs.length)} 张）；L1 冷账见 ${ledgerPointer(hasLedger)}，L2 原文回溯运行 \`pnpm backlog:history -- BUG-NNN\`。归档总枢见 [\`../README.md\`](../README.md)，制度见 [\`../../README.md\`](../../README.md)。`,
    '',
    '## L0 热池清单（按编号倒序）',
    '',
    '| BUG | 状态 | opened | 标题 |',
    '|---|---|---|---|',
  ]
  for (const bug of bugs) {
    lines.push(
      `| [${formatBugId(bug.bugNumber)}](${bug.file}) | ${escapeTableCell(bug.status || '历史')} | ${bug.opened} | ${escapeTableCell(bug.title)} |`,
    )
  }
  const coldIntervals = ledger !== undefined ? mergeBugIntervals(...ledger.epochs.map(e => e.bugIntervals)) : []
  if (coldIntervals.length > 0) {
    lines.push(
      '',
      '## L1 冷账摘要',
      '',
      `- 已剪枝 ${String(countBugIntervals(coldIntervals))} 张（区间：${formatIntervalsCompact(coldIntervals)}）；通过 ${ledgerPointer(hasLedger)} + \`pnpm backlog:history -- BUG-NNN\` 按需还原 L2 原文。`,
    )
  }
  return `${lines.join('\n')}\n`
}

function renderSettledIssuesReadme(issues: readonly IssueCardMeta[], ledger: BacklogArchiveLedger | undefined, hasLedger: boolean): string {
  const lines: string[] = [
    '# settled_issues/ · 已有结论的问题（L0 热池）',
    '',
    `从 [\`../../issues/\`](../../issues/README.md) 迁入；结论与下游去向写在卡片顶部的 \`> **结论/去向**\` 块。本页独占本目录 L0 活卡索引（共 ${String(issues.length)} 张）；L1 冷账见 ${ledgerPointer(hasLedger)}，L2 原文回溯运行 \`pnpm backlog:history -- <stem>\`。归档总枢见 [\`../README.md\`](../README.md)。`,
    '',
    '## L0 热池清单（按日期倒序）',
    '',
    '| 日期 | 结论卡 | 状态 | 标题 |',
    '|---|---|---|---|',
  ]
  for (const issue of issues) {
    lines.push(
      `| ${issue.date || '—'} | [${issue.stem}](${issue.file}) | ${escapeTableCell(issue.status)} | ${escapeTableCell(issue.title)} |`,
    )
  }
  const coldCount = ledger !== undefined ? ledger.epochs.reduce((acc, e) => acc + e.settledIssues.length, 0) : 0
  if (coldCount > 0) {
    lines.push(
      '',
      '## L1 冷账摘要',
      '',
      `- 已剪枝 ${String(coldCount)} 张 settled issue（watermark maxDate = ${ledger?.watermark.maxPrunedIssueDate || '—'}）；通过 ${ledgerPointer(hasLedger)} + \`pnpm backlog:history -- <stem>\` 还原 L2 原文。`,
    )
  }
  return `${lines.join('\n')}\n`
}

function renderResearchReadme(
  root: string,
  topics: readonly ResearchTopicMeta[],
  ledger: BacklogArchiveLedger | undefined,
  hasLedger: boolean,
): string {
  const researchDir = join(root, '_backlog/_archive/research')
  const readmePath = join(researchDir, 'README.md')
  const existingText = existsSync(readmePath) ? readFileSync(readmePath, 'utf8') : ''
  const derived = ledger !== undefined ? derivePrunedIds(ledger) : null

  const rowBySlug = new Map<string, string>()
  for (const line of existingText.split('\n')) {
    if (!line.trimStart().startsWith('|')) continue
    const cells = splitGfmTableCells(line)
    const firstCell = cells[0] ?? ''
    if (firstCell === '名头' || /^-+$/.test(firstCell)) continue
    const slug = extractResearchSlugFromCell(firstCell)
    if (slug !== null && !rowBySlug.has(slug)) {
      rowBySlug.set(slug, degradePrunedLinksInRow(line.trim(), researchDir, root, derived))
    }
  }

  const lines: string[] = [
    '# research/ · 归档研究题（L0 热池）',
    '',
    `从活跃区迁入的题目录：slug 与题名页原样保留；触发条件与模型见[活跃页](../../research/README.md)。本页独占本目录 L0 题名索引（共 ${String(topics.length)} 题）；L1 冷账见 ${ledgerPointer(hasLedger)}，L2 原文回溯运行 \`pnpm backlog:history -- <slug>\`。归档总枢见 [\`../README.md\`](../README.md)。`,
    '',
    '归档是冻结证据，**不是实施授权**；引用归档材料不使研究「复活」。跨卡、长期仍需使用的现行参考不住这里——登记在 [`docs/README.md`](../../../docs/README.md) 与其实际 owner。',
    '',
    '## 怎么读',
    '',
    '1. 先看题名行，找到与当前卡相关的研究题；',
    '2. 打开题名页，读「问题 / 消费者 / 产出的卡 / 材料」；',
    '3. 再按材料表进入具体正文（若已入 L1/L2，运行 `pnpm backlog:history -- <slug> [--file <材料>]`）。',
    '',
    '## 题名索引',
    '',
    '| 名头 | 材料 | 历史消费者 | 产出的卡 | 归档 |',
    '|---|---|---|---|---|',
  ]

  for (const topic of topics) {
    const preserved = rowBySlug.get(topic.slug)
    if (preserved !== undefined) {
      lines.push(preserved)
    } else {
      lines.push(
        `| [${topic.slug}/](${topic.slug}/README.md) · ${escapeTableCell(topic.summary)} | ${topic.materialsText} | — | — | ${topic.archivedDate || '—'} |`,
      )
    }
  }

  const coldTopics = ledger !== undefined ? ledger.epochs.flatMap(e => e.research) : []
  if (coldTopics.length > 0) {
    lines.push(
      '',
      '## L1 冷账摘要',
      '',
      `- 已剪枝 ${String(coldTopics.length)} 个研究题目录；通过 ${ledgerPointer(hasLedger)} + \`pnpm backlog:history -- <slug>\` 还原 L2 原文。`,
    )
  }

  lines.push(
    '',
    '## 归档规则',
    '',
    '- 迁入 = `git mv _backlog/research/<slug> _backlog/_archive/research/<slug>`；slug 不变，正文不重写，只修必要的相对链接；题名页补 `> 归档：YYYY-MM-DD`。',
    '- 本页一题一行：名头（链题名页）｜材料｜历史消费者｜产出的卡｜归档日。逐文件清单不铺在这里。',
    '- 材料必须住在题名目录内；题名页必须逐份点名 `.md` 材料。结构由 `pnpm verify` 的 `backlog-liveness` 对账；它只证形状，不证证据质量。',
  )
  return `${lines.join('\n')}\n`
}

export function renderArchivePoolReadme(
  root: string,
  pool: 'fixed_bugs' | 'settled_issues' | 'research',
  options: { ledger?: BacklogArchiveLedger; hasLedger?: boolean } = {},
): string {
  const hasLedger = options.hasLedger ?? existsSync(join(root, LEDGER_REL_PATH))
  const ledger = options.ledger ?? readBacklogArchiveLedger(root).ledger ?? undefined
  if (pool === 'fixed_bugs') return renderFixedBugsReadme(scanArchiveFixedBugs(root), ledger, hasLedger)
  if (pool === 'settled_issues') return renderSettledIssuesReadme(scanArchiveSettledIssues(root), ledger, hasLedger)
  return renderResearchReadme(root, scanArchiveResearchTopics(root), ledger, hasLedger)
}

export interface GcApplyOptions extends GcPlanOptions {
  dryRun?: boolean
  allowDirtyArchive?: boolean
  syncReadmes?: boolean
}

export interface GcApplyResult {
  applied: boolean
  plan: GcPlanResult
}

function writeAtomic(filePath: string, content: string): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmpPath = join(dirname(filePath), `.tmp-${basename(filePath)}-${String(process.pid)}`)
  writeFileSync(tmpPath, content, 'utf8')
  renameSync(tmpPath, filePath)
}

export function applyBacklogGc(root: string, options: GcApplyOptions = {}): GcApplyResult {
  const dryRun = options.dryRun === true
  let resolvedParentSha = options.parentSha
  if (!dryRun && (resolvedParentSha === undefined || resolvedParentSha === '')) {
    const head = runGit(root, ['rev-parse', 'HEAD'])
    resolvedParentSha = head.stdout.trim()
    if (options.allowDirtyArchive !== true) {
      const dirty = runGit(root, ['status', '--porcelain', '--', '_backlog/_archive'])
      if (dirty.stdout.trim() !== '') {
        throw new Error(
          `_backlog/_archive/ 存在未提交或未跟踪改动，拒绝执行 --apply：\n${dirty.stdout.trim()}\n`
          + '请先提交改动（Anchor commit）后再运行 pnpm backlog:gc -- --apply。',
        )
      }
    }
  }

  const planOptions: GcPlanOptions = { ...options }
  if (resolvedParentSha !== undefined) planOptions.parentSha = resolvedParentSha
  const plan = planBacklogGc(root, planOptions)

  if (dryRun) return { applied: false, plan }
  if (plan.prunedCount === 0) {
    if (options.syncReadmes === true) {
      const hasLedger = existsSync(join(root, LEDGER_REL_PATH))
      for (const pool of ['fixed_bugs', 'settled_issues', 'research'] as const) {
        writeAtomic(
          join(root, '_backlog/_archive', pool, 'README.md'),
          renderArchivePoolReadme(root, pool, { ledger: plan.nextLedger, hasLedger }),
        )
      }
    }
    return { applied: false, plan }
  }

  const ledgerText = renderBacklogArchiveLedger(plan.nextLedger)
  const parsed: unknown = JSON.parse(ledgerText)
  const validation = parseBacklogArchiveLedger(parsed)
  if (validation.ledger === null || validation.problems.length > 0) {
    throw new Error(`拟写入的 ledger.json 未通过闭式校验，已中止剪枝：${validation.problems.join('; ')}`)
  }

  let statsText: string | null = null
  if (plan.nextEscapeStats !== null) {
    statsText = renderBacklogEscapeStatsFile(plan.nextEscapeStats)
    const parsedStats: unknown = JSON.parse(statsText)
    const statsValidation = parseBacklogEscapeStatsFile(parsedStats)
    if (statsValidation.stats === null || statsValidation.problems.length > 0) {
      throw new Error(`拟写入的 escape-stats.json 未通过闭式校验，已中止剪枝：${statsValidation.problems.join('; ')}`)
    }
  }

  writeAtomic(join(root, LEDGER_REL_PATH), ledgerText)
  if (statsText !== null) {
    writeAtomic(join(root, ESCAPE_STATS_REL_PATH), statsText)
  }

  for (const bug of plan.prunedBugs) {
    unlinkSync(join(root, bug.relPath))
  }
  for (const issue of plan.prunedIssues) {
    unlinkSync(join(root, issue.relPath))
  }
  for (const topic of plan.prunedResearch) {
    rmSync(join(root, topic.relDir), { recursive: true, force: true })
  }

  for (const pool of ['fixed_bugs', 'settled_issues', 'research'] as const) {
    writeAtomic(
      join(root, '_backlog/_archive', pool, 'README.md'),
      renderArchivePoolReadme(root, pool, { ledger: plan.nextLedger, hasLedger: true }),
    )
  }

  return { applied: true, plan }
}

function parseIntArg(args: readonly string[], idx: number, flag: string): number {
  const raw = args[idx + 1]
  const n = Number(raw)
  if (raw === undefined || !Number.isInteger(n) || n < 0) {
    throw new Error(`${flag} 需要非负整数参数，收到 ${String(raw)}`)
  }
  return n
}

function parseCliArgs(args: readonly string[]): { apply: boolean; help: boolean; options: GcApplyOptions } {
  const options: GcApplyOptions = {}
  let apply = false
  let help = false
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i]
    if (token === undefined || token === '--') continue
    if (token === '--help' || token === '-h') { help = true; continue }
    if (token === '--apply') { apply = true; continue }
    if (token === '--allow-dirty-archive') { options.allowDirtyArchive = true; continue }
    if (token === '--sync-readmes') { options.syncReadmes = true; continue }
    if (token === '--prune-research') { options.pruneResearch = true; continue }
    if (token === '--fixed-bugs-hot') { options.fixedBugsHot = parseIntArg(args, i, token); i += 1; continue }
    if (token === '--settled-issues-hot') { options.settledIssuesHot = parseIntArg(args, i, token); i += 1; continue }
    if (token === '--research-hot-days') { options.researchHotDays = parseIntArg(args, i, token); i += 1; continue }
    throw new Error(`未知参数: ${token}`)
  }
  options.dryRun = !apply
  return { apply, help, options }
}

function formatBytesKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`
}

function main(): void {
  const { apply, help, options } = parseCliArgs(process.argv.slice(2))
  if (help) {
    console.log([
      '用法：pnpm backlog:gc [选项]',
      '  默认只读 dry-run 预览；加 --apply 真实剪枝并写 ledger.json + 重生分池 README',
      `  --fixed-bugs-hot <n>     保留最新 fixed_bugs 张数（默认 ${String(DEFAULT_FIXED_BUGS_HOT)}）`,
      `  --settled-issues-hot <n> 保留最新 settled_issues 张数（默认 ${String(DEFAULT_SETTLED_ISSUES_HOT)}）`,
      '  --prune-research         显式开启 research 题目录冷归档（默认关闭）',
      `  --research-hot-days <n>  开启 --prune-research 时的热窗天数（默认 ${String(DEFAULT_RESEARCH_HOT_DAYS)}）`,
      '  --sync-readmes           0 剪枝时也重生成分池 README',
      '  --allow-dirty-archive    跳过 _backlog/_archive 干净树保护（仅脚本测试用）',
    ].join('\n'))
    return
  }
  const result = applyBacklogGc(DEFAULT_ROOT, options)
  const { plan } = result
  const mode = apply ? (result.applied ? 'APPLIED' : 'NO-OP') : 'DRY-RUN'
  console.log(
    `backlog:gc [${mode}] epoch=${plan.epochId} parentSha=${plan.parentSha.slice(0, 12)} `
    + `prune=${String(plan.prunedCount)} files (${formatBytesKb(plan.prunedBytes)}) `
    + `[fixed_bugs: -${String(plan.prunedBugs.length)} keep=${String(plan.keptBugs.length)}, `
    + `settled_issues: -${String(plan.prunedIssues.length)} keep=${String(plan.keptIssues.length)}, `
    + `research: -${String(plan.prunedResearch.length)} keep=${String(plan.keptResearch.length)}, `
    + `pinnedOut=${String(plan.pinnedOut.length)}]`,
  )
  if (plan.prunedBugs.length > 0) {
    console.log(`  pruned bugIntervals: ${formatIntervalsCompact(plan.nextLedger.epochs[plan.nextLedger.epochs.length - 1]?.bugIntervals ?? [])}`)
  }
  if (!apply && plan.prunedCount > 0) {
    console.log('  预览未修改盘面；确认后运行: pnpm backlog:gc -- --apply')
  }
}

const isEntrypoint = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntrypoint) {
  try {
    main()
  } catch (error) {
    console.error(`backlog:gc 失败：${errorMessage(error)}`)
    process.exitCode = 1
  }
}
