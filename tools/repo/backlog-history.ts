#!/usr/bin/env node
// 状态：常驻
// 何时跑：按 BUG 号 / issue stem / research slug / 仓内路径只读回溯 L0 活池或 L1+L2 Git 历史对象，或 `--list` 列出剪枝 epoch 时跑。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { repositoryRoot as DEFAULT_ROOT } from '../lib/core/repository-layout.ts'
import { errorMessage } from '../lib/core/window-contract.ts'
import {
  type BacklogArchiveEpoch,
  countBugIntervals,
  findEpochForBugId,
  findEpochForResearch,
  findEpochForSettledIssue,
  formatBugId,
  readBacklogArchiveLedger,
} from '../lib/repo/backlog-ledger.ts'
import { runGit } from './backlog-gc.ts'

export interface NormalizedHistoryQuery {
  kind: 'bug' | 'path' | 'stem'
  raw: string
  normalized: string
  bugNumber?: number
}

export interface HistoryEpochSummary {
  id: string
  gcAt: string
  parentSha: string
  prunedCount: number
  prunedBytes: number
  bugCount: number
  settledIssueCount: number
  researchCount: number
}

export interface HistoryListResult {
  exists: boolean
  watermark: {
    maxPrunedBugId: number
    maxPrunedIssueDate: string
  }
  epochs: HistoryEpochSummary[]
}

export interface HistoryLookupResult {
  tier: 'L0' | 'L1+L2'
  pool: string
  relPath: string
  epochId?: string
  parentSha?: string
  content: string
  files?: string[]
}

export function normalizeHistoryQuery(rawQuery: string): NormalizedHistoryQuery {
  const trimmed = rawQuery.trim()
  if (trimmed === '') throw new Error('查询关键字不能为空')
  const norm = trimmed.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
  const segments = norm.split('/')
  if (norm === '' || norm.startsWith('/') || segments.some(s => s === '' || s === '.' || s === '..')) {
    throw new Error(`查询路径非法（禁止绝对路径或 . / .. 片段）：${rawQuery}`)
  }

  if (norm.startsWith('_backlog/')) {
    const bugMatch = /\/BUG-(\d{1,6})(?:-|\/|$)/i.exec(norm)
    const out: NormalizedHistoryQuery = { kind: 'path', raw: trimmed, normalized: norm }
    if (bugMatch?.[1] !== undefined) out.bugNumber = Number(bugMatch[1])
    return out
  }

  if (norm.includes('/')) {
    throw new Error(`查询关键字不能包含斜杠（仓内路径请以 _backlog/ 开头）：${rawQuery}`)
  }

  const pureBugMatch = /^(?:BUG-)?(\d{1,6})$/i.exec(norm)
  if (pureBugMatch?.[1] !== undefined) {
    const bugNumber = Number(pureBugMatch[1])
    return {
      kind: 'bug',
      raw: trimmed,
      normalized: formatBugId(bugNumber),
      bugNumber,
    }
  }

  const slugBugMatch = /^BUG-(\d{1,6})-(.+?)(?:\.md)?$/i.exec(norm)
  if (slugBugMatch?.[1] !== undefined) {
    const bugNumber = Number(slugBugMatch[1])
    return {
      kind: 'bug',
      raw: trimmed,
      normalized: norm.replace(/\.md$/i, ''),
      bugNumber,
    }
  }

  return {
    kind: 'stem',
    raw: trimmed,
    normalized: norm.replace(/\.md$/i, ''),
  }
}

export function listBacklogEpochs(root: string): HistoryListResult {
  const result = readBacklogArchiveLedger(root)
  if (result.exists && result.problems.length > 0) {
    throw new Error(`ledger.json 无效：${result.problems.join('; ')}`)
  }
  if (result.ledger === null) {
    return {
      exists: false,
      watermark: { maxPrunedBugId: 0, maxPrunedIssueDate: '' },
      epochs: [],
    }
  }
  const { ledger } = result
  const epochs: HistoryEpochSummary[] = ledger.epochs.map(epoch => ({
    id: epoch.id,
    gcAt: epoch.gcAt,
    parentSha: epoch.parentSha,
    prunedCount: epoch.prunedCount,
    prunedBytes: epoch.prunedBytes,
    bugCount: countBugIntervals(epoch.bugIntervals),
    settledIssueCount: epoch.settledIssues.length,
    researchCount: epoch.research.length,
  }))
  return {
    exists: true,
    watermark: ledger.watermark,
    epochs,
  }
}

function safeSubfile(subfile: string | undefined): string {
  if (subfile === undefined || subfile.trim() === '') return 'README.md'
  const clean = subfile.trim().replaceAll('\\', '/').replace(/^\.\//, '')
  if (clean.startsWith('/') || clean.split('/').includes('..')) {
    throw new Error(`--file 非法相对路径：${subfile}`)
  }
  return clean
}

function walkRelativeFiles(dir: string): string[] {
  const out: string[] = []
  const walk = (curr: string): void => {
    for (const entry of readdirSync(curr, { withFileTypes: true })) {
      const full = join(curr, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) out.push(relative(dir, full).replaceAll('\\', '/'))
    }
  }
  walk(dir)
  return out.sort()
}

function assertInsideBacklog(root: string, target: string): void {
  const backlogRoot = resolve(root, '_backlog')
  const resolvedTarget = resolve(target)
  if (resolvedTarget !== backlogRoot && !resolvedTarget.startsWith(`${backlogRoot}/`)) {
    throw new Error(`L0 查询越界，路径不在 _backlog/ 内：${target}`)
  }
}

function findInL0(root: string, query: NormalizedHistoryQuery, subfile?: string): HistoryLookupResult | null {
  if (query.kind === 'path') {
    const target = join(root, query.normalized)
    assertInsideBacklog(root, target)
    if (existsSync(target)) {
      if (statSync(target).isFile()) {
        const pool = query.normalized.split('/').slice(0, 3).join('/')
        return { tier: 'L0', pool, relPath: query.normalized, content: readFileSync(target, 'utf8') }
      }
      if (statSync(target).isDirectory()) {
        const chosen = safeSubfile(subfile)
        const docPath = join(target, chosen)
        assertInsideBacklog(root, docPath)
        if (!existsSync(docPath) || !statSync(docPath).isFile()) {
          throw new Error(`L0 目录 ${query.normalized} 中不存在文件 ${chosen}`)
        }
        return {
          tier: 'L0',
          pool: query.normalized,
          relPath: `${query.normalized}/${chosen}`,
          content: readFileSync(docPath, 'utf8'),
          files: walkRelativeFiles(target),
        }
      }
    }
    return null
  }

  if (query.kind === 'bug' && query.bugNumber !== undefined) {
    const prefix = `${formatBugId(query.bugNumber)}-`
    const bugPools = [
      '_backlog/bugs',
      '_backlog/_archive/fixed_bugs',
      '_backlog/_archive/suspended_bugs',
    ]
    for (const pool of bugPools) {
      const dir = join(root, pool)
      if (!existsSync(dir)) continue
      const match = readdirSync(dir, { withFileTypes: true })
        .filter(e => e.isFile() && e.name.startsWith(prefix) && e.name.endsWith('.md'))
        .map(e => e.name)
        .sort()[0]
      if (match !== undefined) {
        const relPath = `${pool}/${match}`
        return { tier: 'L0', pool, relPath, content: readFileSync(join(dir, match), 'utf8') }
      }
    }
    return null
  }

  const issuePools = [
    '_backlog/issues',
    '_backlog/_archive/settled_issues',
    '_backlog/_archive/suspended_issues',
    '_backlog/_archive/legacy',
  ]
  for (const pool of issuePools) {
    const candidate = join(root, pool, `${query.normalized}.md`)
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return {
        tier: 'L0',
        pool,
        relPath: `${pool}/${query.normalized}.md`,
        content: readFileSync(candidate, 'utf8'),
      }
    }
  }

  const researchPools = ['_backlog/research', '_backlog/_archive/research']
  for (const pool of researchPools) {
    const topicDir = join(root, pool, query.normalized)
    if (existsSync(topicDir) && statSync(topicDir).isDirectory()) {
      const chosen = safeSubfile(subfile)
      const docPath = join(topicDir, chosen)
      if (!existsSync(docPath) || !statSync(docPath).isFile()) {
        throw new Error(`L0 研究目录 ${pool}/${query.normalized} 中不存在文件 ${chosen}`)
      }
      return {
        tier: 'L0',
        pool,
        relPath: `${pool}/${query.normalized}/${chosen}`,
        content: readFileSync(docPath, 'utf8'),
        files: walkRelativeFiles(topicDir),
      }
    }
  }
  return null
}

function ensureCommitAvailable(root: string, epoch: BacklogArchiveEpoch): void {
  const probe = runGit(root, ['cat-file', '-e', `${epoch.parentSha}^{commit}`], true)
  if (probe.status !== 0) {
    throw new Error(
      `L1 记录于 ${epoch.id} (${epoch.parentSha})，但当前仓库为浅克隆或缺少该 Git commit 对象；`
      + '请执行 `git fetch --unshallow` 后重试。',
    )
  }
}

function resolveBugInEpoch(
  root: string,
  epoch: BacklogArchiveEpoch,
  bugNumber: number,
): HistoryLookupResult {
  ensureCommitAvailable(root, epoch)
  const prefix = `${formatBugId(bugNumber)}-`
  const listing = runGit(root, ['-c', 'core.quotepath=false', 'ls-tree', '--name-only', epoch.parentSha, '_backlog/_archive/fixed_bugs/'])
  const matched = listing.stdout
    .split('\n')
    .map(s => s.trim())
    .find(rel => basename(rel).startsWith(prefix) && rel.endsWith('.md'))
  if (matched === undefined) {
    throw new Error(`L1 指向 ${epoch.id} (${epoch.parentSha})，但 Git 树中未找到 ${prefix}*.md`)
  }
  const content = runGit(root, ['show', `${epoch.parentSha}:${matched}`]).stdout
  return {
    tier: 'L1+L2',
    pool: '_backlog/_archive/fixed_bugs',
    relPath: matched,
    epochId: epoch.id,
    parentSha: epoch.parentSha,
    content,
  }
}

function resolveResearchInEpoch(
  root: string,
  epoch: BacklogArchiveEpoch,
  slug: string,
  subfile?: string,
): HistoryLookupResult {
  ensureCommitAvailable(root, epoch)
  const topicPrefix = `_backlog/_archive/research/${slug}/`
  const listing = runGit(root, ['-c', 'core.quotepath=false', 'ls-tree', '-r', '--name-only', epoch.parentSha, topicPrefix])
  const allPaths = listing.stdout.split('\n').map(s => s.trim()).filter(Boolean).sort()
  if (allPaths.length === 0) {
    throw new Error(`L1 指向 ${epoch.id} (${epoch.parentSha})，但 Git 树中未找到 ${topicPrefix}`)
  }
  const files = allPaths.map(p => p.slice(topicPrefix.length))
  const chosen = safeSubfile(subfile)
  const targetRel = `${topicPrefix}${chosen}`
  if (!allPaths.includes(targetRel)) {
    throw new Error(`L2 研究目录 ${topicPrefix} (${epoch.id}) 中不存在文件 ${chosen}；可选：${files.join(', ')}`)
  }
  const content = runGit(root, ['show', `${epoch.parentSha}:${targetRel}`]).stdout
  return {
    tier: 'L1+L2',
    pool: '_backlog/_archive/research',
    relPath: targetRel,
    epochId: epoch.id,
    parentSha: epoch.parentSha,
    content,
    files,
  }
}

function findInL1AndL2(root: string, query: NormalizedHistoryQuery, subfile?: string): HistoryLookupResult | null {
  const result = readBacklogArchiveLedger(root)
  if (result.exists && result.problems.length > 0) {
    throw new Error(`ledger.json 无效：${result.problems.join('; ')}`)
  }
  if (result.ledger === null) {
    return null
  }
  const { ledger } = result

  if (query.kind === 'path') {
    const fixedMatch = /^_backlog\/_archive\/fixed_bugs\/(BUG-\d{3,}-[^/]+\.md)$/.exec(query.normalized)
    if (fixedMatch !== null && query.bugNumber !== undefined) {
      const epoch = findEpochForBugId(ledger, query.bugNumber)
      return epoch === undefined ? null : resolveBugInEpoch(root, epoch, query.bugNumber)
    }
    const issueMatch = /^_backlog\/_archive\/settled_issues\/([^/]+)\.md$/.exec(query.normalized)
    if (issueMatch?.[1] !== undefined) {
      const epoch = findEpochForSettledIssue(ledger, issueMatch[1])
      if (epoch === undefined) return null
      ensureCommitAvailable(root, epoch)
      const content = runGit(root, ['show', `${epoch.parentSha}:${query.normalized}`]).stdout
      return {
        tier: 'L1+L2',
        pool: '_backlog/_archive/settled_issues',
        relPath: query.normalized,
        epochId: epoch.id,
        parentSha: epoch.parentSha,
        content,
      }
    }
    const researchMatch = /^_backlog\/_archive\/research\/([^/]+)(?:\/(.+))?$/.exec(query.normalized)
    if (researchMatch?.[1] !== undefined) {
      const epoch = findEpochForResearch(ledger, researchMatch[1])
      return epoch === undefined
        ? null
        : resolveResearchInEpoch(root, epoch, researchMatch[1], researchMatch[2] ?? subfile)
    }
    return null
  }

  if (query.kind === 'bug' && query.bugNumber !== undefined) {
    const epoch = findEpochForBugId(ledger, query.bugNumber)
    return epoch === undefined ? null : resolveBugInEpoch(root, epoch, query.bugNumber)
  }

  const issueEpoch = findEpochForSettledIssue(ledger, query.normalized)
  if (issueEpoch !== undefined) {
    ensureCommitAvailable(root, issueEpoch)
    const relPath = `_backlog/_archive/settled_issues/${query.normalized}.md`
    const content = runGit(root, ['show', `${issueEpoch.parentSha}:${relPath}`]).stdout
    return {
      tier: 'L1+L2',
      pool: '_backlog/_archive/settled_issues',
      relPath,
      epochId: issueEpoch.id,
      parentSha: issueEpoch.parentSha,
      content,
    }
  }

  const researchEpoch = findEpochForResearch(ledger, query.normalized)
  if (researchEpoch !== undefined) {
    return resolveResearchInEpoch(root, researchEpoch, query.normalized, subfile)
  }

  return null
}

export function lookupBacklogHistory(
  root: string,
  rawQuery: string,
  options: { file?: string } = {},
): HistoryLookupResult {
  const query = normalizeHistoryQuery(rawQuery)
  const l0 = findInL0(root, query, options.file)
  if (l0 !== null) return l0
  const l2 = findInL1AndL2(root, query, options.file)
  if (l2 !== null) return l2
  throw new Error(`未在 L0 活池或 L1+L2 历史账本中找到：${rawQuery}`)
}

interface ParsedCli {
  help: boolean
  list: boolean
  pathOnly: boolean
  json: boolean
  file?: string
  query?: string
}

function parseCli(args: readonly string[]): ParsedCli {
  const out: ParsedCli = { help: false, list: false, pathOnly: false, json: false }
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i]
    if (token === undefined || token === '--') continue
    if (token === '--help' || token === '-h') { out.help = true; continue }
    if (token === '--list') { out.list = true; continue }
    if (token === '--path-only') { out.pathOnly = true; continue }
    if (token === '--json') { out.json = true; continue }
    if (token === '--file') {
      const next = args[i + 1]
      if (next === undefined || next.trim() === '') throw new Error('--file 需要相对子文件路径参数')
      out.file = next
      i += 1
      continue
    }
    if (token.startsWith('-')) throw new Error(`未知参数：${token}`)
    if (out.query !== undefined) throw new Error(`只接受单个查询关键字，多余参数：${token}`)
    out.query = token
  }
  return out
}

function printList(list: HistoryListResult, asJson: boolean): void {
  if (asJson) {
    console.log(JSON.stringify(list, null, 2))
    return
  }
  if (!list.exists || list.epochs.length === 0) {
    console.log('尚无 _backlog/_archive/ledger.json 剪枝记录（L1 冷账为空）。')
    return
  }
  console.log(
    `L1 账本共 ${String(list.epochs.length)} 个 epoch | watermark: `
    + `maxPrunedBugId=${String(list.watermark.maxPrunedBugId)}, `
    + `maxPrunedIssueDate=${list.watermark.maxPrunedIssueDate || '—'}`,
  )
  for (const epoch of list.epochs) {
    console.log(
      `- ${epoch.id} (${epoch.gcAt.slice(0, 10)}) parentSha=${epoch.parentSha.slice(0, 12)} `
      + `files=${String(epoch.prunedCount)} (${(epoch.prunedBytes / 1024).toFixed(1)} KB) `
      + `[bugs=${String(epoch.bugCount)}, issues=${String(epoch.settledIssueCount)}, research=${String(epoch.researchCount)}]`,
    )
  }
}

function main(): void {
  const cli = parseCli(process.argv.slice(2))
  if (cli.help || (!cli.list && cli.query === undefined)) {
    console.log([
      '用法：pnpm backlog:history -- [选项] <BUG-NNN | NNN | settled-issue-stem | research-slug | 仓内路径>',
      '  --list             列出所有 L1 剪枝 epoch 与 watermark',
      '  --file <rel>       查询 research 主题目录内指定材料（默认 README.md）',
      '  --path-only        仅输出定位结果头与路径（不打印原文）',
      '  --json             JSON 结构化输出',
    ].join('\n'))
    if (!cli.help && !cli.list && cli.query === undefined) process.exitCode = 1
    return
  }
  if (cli.list) {
    printList(listBacklogEpochs(DEFAULT_ROOT), cli.json)
    return
  }
  const lookupOpts: { file?: string } = {}
  if (cli.file !== undefined) lookupOpts.file = cli.file
  const res = lookupBacklogHistory(DEFAULT_ROOT, cli.query ?? '', lookupOpts)
  if (cli.json) {
    console.log(JSON.stringify(res, null, 2))
    return
  }
  const epochTag = res.epochId !== undefined
    ? ` epoch=${res.epochId} parentSha=${String(res.parentSha?.slice(0, 12))}`
    : ''
  console.log(`[${res.tier}] ${res.relPath}${epochTag}`)
  if (res.files !== undefined && res.files.length > 0) {
    console.log(`files (${String(res.files.length)}): ${res.files.join(', ')}`)
  }
  if (!cli.pathOnly) {
    process.stdout.write(res.content.endsWith('\n') ? res.content : `${res.content}\n`)
  }
}

const isEntrypoint = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntrypoint) {
  try {
    main()
  } catch (error) {
    console.error(`backlog:history 失败：${errorMessage(error)}`)
    process.exitCode = 1
  }
}
