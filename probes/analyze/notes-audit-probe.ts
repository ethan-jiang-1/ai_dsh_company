// 状态：常驻
// notes/ 一致性审计（2026-10-30 立；2026-11-30 加三边/点查/漂移；2026-12-04 纳入 rejected/proposed 与 notes:for 活跃优先排序）——只读工作表，不是门禁。
//
// 何时跑：notes 分诊轮；机制改口后；发布前（release runbook §0）想看一眼记忆层有没有新漂移；
//   改一个交付面之前想知道「这个面被哪几篇活跃 Note 与 rejected 护栏约束」。
// 为什么：硬矛盾（旧文与现行合同相反）靠语义审；但死路径、取代缺回链、收据特征、零入链、
//   零活 docs 入链 rejected、三边缺口、owner 面晚于 Note 最后编辑这些**可机械判**的部分不该每次靠人记得。
// 成本：完整审计 <1s；`--drift` 走 git，约 3–8s。
//
// 边界：输出是**候选**，不是判决。收据候选可能是有否决价值的短记录；零入链不等于该删；
//   drift 只说明 owner 面变过，不说明 Note 错了。语义分诊 = `.agents/skills/notes-consistency-audit/SKILL.md`。
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { edgeValue, parseNoteEdges } from '../../tools/lib/core/agent-note-edges.ts'
import { parseMarkdownAst } from '../../tools/lib/core/markdown-links.ts'
import { structuralLines } from '../../tools/lib/core/repo-markdown.ts'
import { auditNotes, collectCurrentDocs, lifecycleOf, noteLinks, noteStatus, noteTitle, type NoteDocument } from '../../tools/lib/session/notes-audit.ts'

const USAGE = '用法：pnpm exec tsx probes/analyze/notes-audit-probe.ts [--root <仓库根>] [--json] [--strict] [--for <path>] [--for-diff] [--base <git-ref>] [--archived] [--drift] [--max-drift-days <N>]'
const argv = process.argv.slice(2)
if (argv.includes('--help') || argv.includes('-h')) {
  console.log(USAGE)
  process.exit(0)
}
const KNOWN = new Set(['--json', '--strict', '--root', '--for', '--for-diff', '--base', '--archived', '--drift', '--max-drift-days', '--help'])
const VALUE_FLAGS = new Set(['--root', '--for', '--base', '--max-drift-days'])
const parsedValues = new Map<string, string>()
for (let i = 0; i < argv.length; i++) {
  const token = argv[i]
  if (token === undefined || token === '--' || !token.startsWith('--')) continue
  const eqAt = token.indexOf('=')
  if (eqAt > 0) {
    const flagName = token.slice(0, eqAt)
    const inlineVal = token.slice(eqAt + 1)
    if (!VALUE_FLAGS.has(flagName)) {
      console.error(`未知旗标 ${token}——认识：--root <仓库根> / --json / --strict / --for <path> / --for-diff / --base <ref> / --archived / --drift / --max-drift-days <N>`)
      process.exit(2)
    }
    if (inlineVal === '') {
      console.error(USAGE)
      process.exit(2)
    }
    parsedValues.set(flagName, inlineVal)
    continue
  }
  if (!KNOWN.has(token)) {
    console.error(`未知旗标 ${token}——认识：--root <仓库根> / --json / --strict / --for <path> / --for-diff / --base <ref> / --archived / --drift / --max-drift-days <N>`)
    process.exit(2)
  }
  if (VALUE_FLAGS.has(token)) {
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) {
      console.error(USAGE)
      process.exit(2)
    }
    parsedValues.set(token, next)
    i++
  }
}
const root = parsedValues.get('--root') ?? process.cwd()
const asJson = argv.includes('--json')
const strict = argv.includes('--strict')
const forPath = parsedValues.get('--for')
const forDiff = argv.includes('--for-diff')
const diffBase = parsedValues.get('--base')
const includeArchived = argv.includes('--archived')
const drift = argv.includes('--drift')
const maxDriftRaw = parsedValues.get('--max-drift-days')
const maxDriftDays = maxDriftRaw === undefined ? undefined : Number(maxDriftRaw)
if (maxDriftDays !== undefined && (!Number.isInteger(maxDriftDays) || maxDriftDays < 0)) {
  console.error(`notes-audit: --max-drift-days 需要非负整数，收到 ${String(maxDriftRaw)}`)
  process.exit(2)
}

/** 递归收集某 lifecycle 下的 Note（class 目录深度 = 2）。 */
function readNotes(dir: string, { required = false }: { readonly required?: boolean } = {}): NoteDocument[] {
  const full = join(root, dir)
  if (!existsSync(full)) {
    if (required) throw new Error(`${dir} 不存在（用 --root 指到仓库根）`)
    return []
  }
  const out: NoteDocument[] = []
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const abs = join(full, entry.name)
    if (entry.isDirectory()) out.push(...readNotes(`${dir}/${entry.name}`))
    else if (entry.isFile() && entry.name.endsWith('.md') && entry.name !== 'README.md' && entry.name !== 'AGENTS.md') {
      out.push({ file: `${dir}/${entry.name}`, text: readFileSync(abs, 'utf8') })
    }
  }
  return out.sort((left, right) => left.file.localeCompare(right.file))
}

/** 收据已移出 notes（2026-11-30）⇒ 计数改读证据区，只做路标。 */
function readReceipts(): number {
  const full = join(root, 'snapshots/receipts')
  if (!existsSync(full)) return 0
  return readdirSync(full).filter(file => file.endsWith('.md') && file !== 'README.md').length
}

/** 某路径最后一次提交的 Unix 秒；git 不可用/无历史 = undefined。 */
function gitCommitTime(path: string): number | undefined {
  try {
    const out = execFileSync('git', ['-C', root, 'log', '-1', '--format=%ct', '--', path], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return out === '' ? undefined : Number(out)
  } catch {
    return undefined
  }
}

/** 解析一篇 Note 的三边（只取展示需要的值）。 */
function edgesOf(
  text: string,
): { readonly owns: string | undefined; readonly pin: string | undefined; readonly supersedes: string | undefined } {
  const { edges } = parseNoteEdges(text)
  return {
    owns: edges.Owns === undefined ? undefined : edgeValue(edges.Owns),
    pin: edges.Pin === undefined ? undefined : edgeValue(edges.Pin),
    supersedes: edges.Supersedes === undefined ? undefined : edgeValue(edges.Supersedes),
  }
}

let receipts: number
let activeNotes: NoteDocument[]
let archivedNotes: NoteDocument[]
let notes: NoteDocument[]
try {
  receipts = readReceipts()
  const implemented = readNotes('notes/implemented', { required: true })
  if (implemented.length === 0) throw new Error('notes/implemented 无 Note（检查 --root）')
  const rejected = readNotes('notes/rejected')
  const proposed = readNotes('notes/proposed')
  archivedNotes = readNotes('notes/archived')
  activeNotes = [...implemented, ...rejected, ...proposed]
  notes = [...activeNotes, ...archivedNotes]
} catch (error: unknown) {
  console.error(`notes-audit: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
}

/** 仓库相对 POSIX 路径归一：去前导 `./`、统一 `/`、剥尾随 `/`（防目录尾斜杠破坏前缀匹配）。 */
function normalizeRepoPath(p: string): string {
  return normalize(p.replace(/^\.\//, '')).replaceAll('\\', '/').replace(/\/+$/, '')
}

interface AstNodeLike {
  readonly type?: unknown
  readonly url?: unknown
  readonly children?: readonly AstNodeLike[]
}

function visitAst(node: AstNodeLike, fn: (current: AstNodeLike) => void): void {
  fn(node)
  for (const child of node.children ?? []) visitAst(child, fn)
}

/** 正文引用的仓库路径：经 `mdast` 解析全部相对链接（含非 `.md` 文件、带 title 与引用式定义，自动跳过围栏/注释/行内反引号）。 */
function refsOf(note: NoteDocument): Set<string> {
  const refs = new Set<string>()
  const baseDir = dirname(normalizeRepoPath(note.file))
  const tree = parseMarkdownAst(note.text) as AstNodeLike
  visitAst(tree, (node) => {
    if (node.type !== 'link' && node.type !== 'definition') return
    const href = typeof node.url === 'string' ? node.url : ''
    if (!href || href.startsWith('/') || href.startsWith('#') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) return
    let rawPath: string
    try {
      const withoutHash = href.split('#')[0] ?? ''
      const withoutQuery = withoutHash.split('?')[0] ?? ''
      rawPath = decodeURIComponent(withoutQuery)
    } catch {
      return
    }
    if (!rawPath) return
    refs.add(normalizeRepoPath(join(baseDir, rawPath)))
  })
  return refs
}

/** 递归收集目录下所有活 `.md` 文档出链指向的 Note（用于 `notes:for <dir>` 合同反查对称；不反查 `notes/` 内部防把 Note→Note 标为 `contract-link`，不跟随目录 symlink，防 EACCES 崩溃）。 */
function collectContractLinkedNotes(rootDir: string, relTarget: string): Set<string> {
  if (relTarget === 'notes' || relTarget.startsWith('notes/')) return new Set()
  const abs = join(rootDir, relTarget)
  let stat
  try {
    stat = lstatSync(abs)
  } catch {
    return new Set()
  }
  if (stat.isSymbolicLink()) return new Set()
  if (stat.isFile()) {
    if (!relTarget.endsWith('.md')) return new Set()
    try {
      return new Set(noteLinks(relTarget, readFileSync(abs, 'utf8')).map(normalizeRepoPath))
    } catch {
      return new Set()
    }
  }
  if (!stat.isDirectory()) return new Set()
  const linked = new Set<string>()
  const walk = (dirRel: string): void => {
    let entries
    try {
      entries = readdirSync(join(rootDir, dirRel), { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '_archive' || entry.name === 'archived') continue
      const childRel = `${dirRel}/${entry.name}`
      if (entry.isDirectory()) walk(childRel)
      else if (entry.isFile() && entry.name.endsWith('.md')) {
        try {
          for (const target of noteLinks(childRel, readFileSync(join(rootDir, childRel), 'utf8'))) {
            linked.add(normalizeRepoPath(target))
          }
        } catch { /* unreadable file skipped */ }
      }
    }
  }
  walk(relTarget)
  return linked
}

/** 代码 span 里的路径（跳过围栏代码块与块级注释）：精确匹配或查询目录向下匹配，剥 `#anchor` 与 `:行号`，不做广域目录反推单文件。 */
function codeSpanHit(text: string, wanted: string): boolean {
  const structuralText = structuralLines(text)
    .filter(item => item.structural)
    .map(item => item.text)
    .join('\n')
  for (const m of structuralText.matchAll(/`([^`\n]+)`/g)) {
    const matchedPath = m[1]
    if (matchedPath === undefined) continue
    const raw = matchedPath.replace(/#.*$/, '').replace(/:\d+(?:-\d+)?$/, '').replace(/[),.;]+$/, '').trim()
    if (raw === '' || raw === '.' || raw.startsWith('/')) continue
    const span = normalizeRepoPath(raw)
    if (span === '' || span === '.' || span.startsWith('..')) continue
    if (span === wanted || span.startsWith(`${wanted}/`)) return true
  }
  return false
}

/** mtime 秒；文件不在 = undefined。 */
function mtimeSeconds(path: string): number | undefined {
  try { return Math.floor(statSync(path).mtimeMs / 1000) } catch { return undefined }
}

function queryNotesForPath(rawTarget: string) {
  const rawFor = (rawTarget.split('#')[0] ?? '').trim()
  const wanted = rawFor.startsWith('/') ? '' : normalizeRepoPath(rawFor)
  const invalidTarget = wanted === '' || wanted === '.' || wanted === '..' || wanted.startsWith('../')
  const contractLinked = invalidTarget ? new Set<string>() : collectContractLinkedNotes(root, wanted)

  const classify = (note: NoteDocument) => {
    if (invalidTarget) return null
    const file = normalizeRepoPath(note.file)
    if (file === wanted) return null
    const edges = edgesOf(note.text)
    const ownsPath = edges.owns === undefined ? '' : normalizeRepoPath(edges.owns.split('#')[0] ?? '')
    const ownsExact = ownsPath !== '' && ownsPath === wanted
    const ownsPrefix = !ownsExact && ownsPath !== '' && (wanted.startsWith(`${ownsPath}/`) || ownsPath.startsWith(`${wanted}/`))
    const viaContract = contractLinked.has(file)
    const refs = refsOf(note)
    const viaRef = [...refs].some(ref => ref === wanted || ref.startsWith(`${wanted}/`)) || codeSpanHit(note.text, wanted)
    if (!ownsExact && !ownsPrefix && !viaContract && !viaRef) return null
    const status = noteStatus(note.text)
    const lifecycle = lifecycleOf(file, status)
    const tier = lifecycle === 'archived'
      ? 5
      : ownsExact
        ? 0
        : ownsPrefix
          ? 1
          : lifecycle === 'rejected'
            ? 2
            : viaContract
              ? 3
              : 4
    const match = ownsExact ? 'owns-exact' : ownsPrefix ? 'owns-prefix' : viaContract ? 'contract-link' : 'ref'
    return { note, file, lifecycle, status, edges, tier, match }
  }

  const scope = includeArchived ? notes : activeNotes
  const commitTimeCache = new Map<string, number | undefined>()
  const commitTimeOf = (file: string): number => {
    if (!commitTimeCache.has(file)) commitTimeCache.set(file, gitCommitTime(file))
    return commitTimeCache.get(file) ?? -1
  }
  const hits = scope
    .map(classify)
    .filter((item): item is NonNullable<ReturnType<typeof classify>> => item !== null)
    .sort((left, right) => {
      if (left.tier !== right.tier) return left.tier - right.tier
      const timeDelta = commitTimeOf(right.file) - commitTimeOf(left.file)
      return timeDelta !== 0 ? timeDelta : left.file.localeCompare(right.file)
    })
  const hiddenArchivedCount = (includeArchived || asJson)
    ? 0
    : archivedNotes.map(classify).filter(item => item !== null).length
  return { wanted, invalidTarget, hits, hiddenArchivedCount }
}

function readGitDiffPaths(baseRef: string | undefined): string[] {
  const run = (gitArgs: readonly string[]): string[] => {
    try {
      const out = execFileSync('git', ['-C', root, '-c', 'core.quotepath=false', ...gitArgs], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      return out.split('\0').map(line => line.trim()).filter(Boolean)
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error)
      console.error(`notes-audit: --for-diff 执行 git ${gitArgs.join(' ')} 失败（请检查 --root 是否为 git 仓库、--base ref 是否存在）：${detail}`)
      process.exit(2)
    }
  }
  const files = baseRef === undefined
    ? [...run(['diff', '--name-only', '-z']), ...run(['diff', '--cached', '--name-only', '-z'])]
    : run(['diff', '--name-only', '-z', `${baseRef}...HEAD`])
  return [...new Set(files.map(normalizeRepoPath))].sort()
}

if (forDiff) {
  const changedFiles = readGitDiffPaths(diffBase)
  const merged = new Map<string, {
    file: string
    lifecycle: string
    match: string
    tier: number
    title: string | null
    status: string | null
    owns: string | undefined
    pin: string | undefined
    supersedes: string | undefined
    matchedPaths: Set<string>
  }>()
  for (const changed of changedFiles) {
    const { hits } = queryNotesForPath(changed)
    for (const hit of hits) {
      const existing = merged.get(hit.file)
      if (existing === undefined) {
        merged.set(hit.file, {
          file: hit.file,
          lifecycle: hit.lifecycle,
          match: hit.match,
          tier: hit.tier,
          title: noteTitle(hit.note.text),
          status: hit.status,
          ...hit.edges,
          matchedPaths: new Set([changed]),
        })
      } else {
        existing.matchedPaths.add(changed)
        if (hit.tier < existing.tier) {
          existing.tier = hit.tier
          existing.match = hit.match
        }
      }
    }
  }
  const ordered = [...merged.values()]
    .sort((a, b) => a.tier - b.tier || a.file.localeCompare(b.file))
    .map(item => ({ ...item, matchedPaths: [...item.matchedPaths].sort() }))
  if (asJson) {
    process.stdout.write(`${JSON.stringify({ changedFiles, hits: ordered }, null, 2)}\n`)
  } else {
    process.stdout.write(
      `notes:for-diff (${diffBase ?? 'working-tree+staged'}) — ${String(changedFiles.length)} 变更文件 → ${String(ordered.length)} 篇关联 Note\n`,
    )
    for (const item of ordered.slice(0, 20)) {
      process.stdout.write(`  · [${item.lifecycle}/${item.match}] ${item.file} ← ${item.matchedPaths.join(', ')}\n`)
      process.stdout.write(`      ${item.title ?? '（无标题）'}\n`)
    }
    if (ordered.length > 20) process.stdout.write(`  … 另有 ${String(ordered.length - 20)} 条\n`)
  }
  process.exit(0)
}

// 点查：改这个面之前该看哪几篇。默认仅查活跃树（implemented/rejected/proposed；历史考古加 --archived），
// 按 Owns 精确/前缀 → rejected 护栏 → 合同出链反查 → 活跃引用 →（仅 --archived）冻结归档分层排序，
// 当 <path> 为盘上 .md 合同/文档或目录时自动反查其出链指向的活跃 Note。
if (forPath !== undefined) {
  const { wanted, invalidTarget, hits, hiddenArchivedCount } = queryNotesForPath(forPath)

  if (asJson) {
    process.stdout.write(`${JSON.stringify(hits.map(({ note, lifecycle, status, match, edges }) => ({
      file: note.file,
      lifecycle,
      match,
      title: noteTitle(note.text),
      status,
      ...edges,
    })), null, 2)}\n`)
  } else {
    process.stdout.write(
      `notes:for ${invalidTarget ? forPath : wanted} — ${String(hits.length)} 篇`
      + `（${includeArchived ? '含 notes/archived/' : '仅活跃树；历史考古加 --archived'}）\n`,
    )
    for (const { note, lifecycle, status, match, edges } of hits.slice(0, 12)) {
      process.stdout.write(`  · [${lifecycle}/${match}] ${note.file}\n      ${noteTitle(note.text) ?? '（无标题）'}\n`)
      if (lifecycle === 'rejected') {
        process.stdout.write(`      ${status ?? 'Status: rejected'}\n`)
      } else {
        process.stdout.write(`      Owns: ${edges.owns ?? '—'} · Pin: ${edges.pin ?? '—'}\n`)
      }
    }
    if (hits.length > 12) process.stdout.write(`  … 另有 ${String(hits.length - 12)} 条\n`)
    if (!includeArchived && hiddenArchivedCount > 0) {
      process.stdout.write(`  （另有 ${String(hiddenArchivedCount)} 篇冻结 notes/archived/ 历史记录已默认屏蔽；需历史考古请加 --archived）\n`)
    }
  }
  process.exit(0)
}

/** 一次 git log 扫描构建「仓库相对路径 / 目录前缀 → 最新提交 Unix 秒」索引（R4-W1，较逐文件 git log 快 ~40×）。 */
function loadGitCommitTimeMap(): Map<string, number> {
  const map = new Map<string, number>()
  try {
    const out = execFileSync(
      'git',
      ['-C', root, '-c', 'core.quotepath=false', 'log', '--no-renames', '--format=__COMMIT__%ct', '--name-only'],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] },
    )
    let currentTs = -1
    for (const line of out.split('\n')) {
      if (line === '') continue
      if (line.startsWith('__COMMIT__')) {
        currentTs = Number(line.slice('__COMMIT__'.length))
        continue
      }
      if (!Number.isFinite(currentTs) || currentTs <= 0) continue
      const norm = normalizeRepoPath(line)
      if (!map.has(norm)) map.set(norm, currentTs)
      let dir = dirname(norm)
      while (dir !== '.' && dir !== '/' && dir !== '') {
        if (!map.has(dir)) map.set(dir, currentTs)
        const parent = dirname(dir)
        if (parent === dir) break
        dir = parent
      }
    }
  } catch {
    return map
  }
  return map
}

// 漂移：owner 面在 Note 最后一次编辑之后又变过 —— 待读队列，不是判决。
// 放在 auditNotes() 之前，避免 --drift 走全树 mdast 解析（R4-W1）。
if (drift) {
  const commitTimeMap = loadGitCommitTimeMap()
  const rows: { readonly file: string; readonly owns: string; readonly days: number; readonly source: string }[] = []
  let skipped = 0
  for (const note of notes) {
    if (!note.file.includes('/implemented/')) continue
    const { owns } = edgesOf(note.text)
    if (owns === undefined) continue
    const ownsPath = normalizeRepoPath(owns.split('#')[0] ?? '')
    if (ownsPath === '') continue
    const noteGit = commitTimeMap.get(normalizeRepoPath(note.file))
    const ownsGit = commitTimeMap.get(ownsPath)
    const noteTime = noteGit ?? mtimeSeconds(join(root, note.file))
    const ownsTime = ownsGit ?? mtimeSeconds(join(root, ownsPath))
    if (noteTime === undefined || ownsTime === undefined) { skipped += 1; continue }
    if (ownsTime > noteTime) {
      rows.push({ file: note.file, owns, days: Math.max(1, Math.round((ownsTime - noteTime) / 86_400)), source: ownsGit === undefined ? 'mtime' : 'git' })
    }
  }
  rows.sort((left, right) => right.days - left.days)
  const withOwns = notes.filter(note => note.file.includes('/implemented/') && edgesOf(note.text).owns !== undefined).length
  const overLimit = maxDriftDays === undefined ? [] : rows.filter(row => row.days > maxDriftDays)
  if (asJson) {
    process.stdout.write(`${JSON.stringify({ withOwns, skipped, rows, ...(maxDriftDays === undefined ? {} : { maxDriftDays, overLimit }) }, null, 2)}\n`)
  } else {
    process.stdout.write(
      `notes:drift — ${String(rows.length)} 篇 owner 面晚于 Note 最后编辑`
      + `（有 Owns 的 ${String(withOwns)} 篇；跳过 ${String(skipped)} 篇时间不可得；按天数排序）\n`,
    )
    if (withOwns === 0) process.stdout.write('  先回填三边；没有 Owns 就没有漂移可算。\n')
    for (const row of rows.slice(0, 30)) {
      process.stdout.write(`  · ${String(row.days)}d ${row.source === 'mtime' ? '[mtime] ' : ''}${row.file}\n      → ${row.owns}\n`)
    }
    if (rows.length > 30) process.stdout.write(`  … 另有 ${String(rows.length - 30)} 条\n`)
    if (overLimit.length > 0) {
      process.stderr.write(
        `notes:drift FAIL — ${String(overLimit.length)} 篇活跃 Note 漂移超过 ${String(maxDriftDays)} 天`
        + '（同步事实落点或封存归档：`pnpm notes:seal --write`）\n',
      )
    }
  }
  process.exit(overLimit.length > 0 ? 1 : 0)
}

const result = auditNotes(notes, { root, externalDocs: collectCurrentDocs(root) })
const summaryWithReceipts = { ...result.summary, receiptsArchived: receipts }

interface ReportDetailRow {
  readonly file: string
  readonly paths?: readonly string[]
  readonly links?: readonly { readonly line: number; readonly target: string }[]
}

if (asJson) {
  process.stdout.write(`${JSON.stringify({ ...result, summary: summaryWithReceipts }, null, 2)}\n`)
} else {
  const summary = summaryWithReceipts
  const list = (label: string, rows: readonly (string | ReportDetailRow)[], detail = false): void => {
    process.stdout.write(`${label} ${String(rows.length)}\n`)
    for (const row of rows.slice(0, 20)) {
      process.stdout.write(`  · ${typeof row === 'string' ? row : row.file}\n`)
      if (detail && typeof row !== 'string') {
        for (const item of row.paths ?? row.links ?? []) {
          process.stdout.write(`      ${typeof item === 'string' ? item : JSON.stringify(item)}\n`)
        }
      }
    }
    if (rows.length > 20) process.stdout.write(`  … 另有 ${String(rows.length - 20)} 条\n`)
  }
  const total = summary.implemented
  process.stdout.write(
    `notes-audit · implemented ${String(total)} / rejected ${String(summary.rejected)} `
    + `/ proposed ${String(summary.proposed)} / archived ${String(summary.archived)} `
    + `/ receipts ${String(summary.receiptsArchived)}（只读工作表）\n`,
  )
  process.stdout.write(
    `三边 · Owns ${String(total - summary.unowned.length)}/${String(total)} `
    + `· Pin ${String(total - summary.unpinned.length)}/${String(total)} `
    + `· Supersedes ${String(total - summary.noSupersedes.length)}/${String(total)}（全部 implemented 强制，不按日期；缺边由 notes-format 直接红）\n`,
  )
  if (summary.duplicateOwns.length > 0) {
    process.stdout.write(`重复 owner ${String(summary.duplicateOwns.length)} 组（全活跃树；门禁同判）\n`)
    for (const group of summary.duplicateOwns.slice(0, 5)) {
      process.stdout.write(`  · ${group.owns}\n      ${group.files.join('\n      ')}\n`)
    }
  }
  list('收据候选', summary.receipts)
  list('无决定节', summary.noDecision)
  list('死路径', summary.deadPaths, true)
  list('`## 验证` 收据候选（全部 implemented 强制禁收据）', summary.verifyReceipts.map(row => ({
    file: row.file,
    paths: row.signals.map(sig => `${String(row.lines)}× ${sig}`),
  })), true)
  list('取代缺回链', summary.missingBacklinks, true)
  list('零 Note 入链（仅 note→note）', summary.orphans)
  list('零任何当前文档入链（notes + docs + _backlog 活区）', summary.orphansAnyDoc)
  list('零活 docs/ 入链 rejected（门禁同判）', summary.rejectedOrphansDocs)
  list('状态行不符', summary.statusMismatch)
  process.stdout.write('提示：机械面只出候选；语义分诊 = .agents/skills/notes-consistency-audit/SKILL.md\n')
}

if (strict && (
  result.summary.missingBacklinks.length > 0
  || result.summary.statusMismatch.length > 0
  || result.summary.rejectedOrphansDocs.length > 0
)) {
  process.exitCode = 1
}
