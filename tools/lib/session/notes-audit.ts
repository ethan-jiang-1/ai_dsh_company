// notes/ 一致性审计的**纯逻辑**（2026-10-30 立）。
//
// 为什么：notes/ 的噪声不是一次性的——每次机制改口都会新增一层旧文；没有机械面，
// 只能靠人记得回扫。这里只做**可机械判**的部分：死路径、取代缺回链、收据特征、
// 无活引用。它输出**工作表**，不判语义、不判该删该留——语义分诊住
// `.agents/skills/notes-consistency-audit/SKILL.md`。
//
// 边界：只读；不跑 git、不读会话；不把 `notes/` 当第二本账（不生成索引文件）。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, normalize } from 'node:path'
import { edgeValue, parseNoteEdges } from '../core/agent-note-edges.ts'
import { AGENT_NOTE_STATUS_GRAMMAR } from '../core/agent-note-tree.ts'
import { parseMarkdownAst } from '../core/markdown-links.ts'
import { headingSections, noteStatusLines, structuralLines } from '../core/repo-markdown.ts'
import { unknownText } from '../core/window-contract.ts'

const NOTE_DATE = /^(\d{4}-\d{2}-\d{2})-/
const CODE_PATH = /`([^`\s]+?\.(?:mjs|js|ts|tsx|md|json|ya?ml|sh))`/g
const REPO_ROOTS = new Set([
  'packages', 'docs', 'checks', 'tools', 'tests', 'probes', '_backlog',
  'notes', 'snapshots', 'runtime', 'company-workspace', '.agents', '.github', '_dist',
])

// 收据特征只查「标题 / 状态行 / 前 4 行 / 性质行」——正文里的“基线”“批次”多半是证据，不是体裁。
// 状态行常带证据词（“收据 = 八个 commit”），所以只认自述句与标题体裁，不认状态行里的泛词。
const RECEIPT_SIGNALS: readonly [RegExp, string][] = [
  [/不是新决定/, '自述「不是新决定」'],
  [/只记(测量|结果)/, '自述「只记测量/结果」'],
  [/不是产品合同/, '自述「不是产品合同」'],
  [/一次真环境模拟/, '自述「一次真环境模拟」'],
  [/收尾回执/, '标题/性质是收尾回执'],
  [/批次收尾/, '标题是批次收尾'],
]

// 标题体裁只认 H1 文本（`noteTitle` 经 repo-markdown 结构视图取得，不再手写 `^#` 行匹配）。
const TITLE_SIGNALS: readonly [RegExp, string][] = [
  [/^第[一二三四五六七八九十\d]+场/, '标题是演练场次'],
  [/^批[ A-Z0-9]/, '标题是批次进度'],
  [/(基线|走查|模拟)/, '标题是基线/走查/模拟'],
]

/** 文件名日期（`YYYY-MM-DD-<slug>.md`）；不合命名 = null。 */
export function noteDate(file: string): string | null {
  const m = basename(file).match(NOTE_DATE)
  return m?.[1] ?? null
}

/** 首个结构态 H1（排除围栏代码块与 HTML 注释里的 `# `）；没有 = null。 */
export function noteTitle(text: unknown): string | null {
  const first = headingSections(unknownText(text), { depth: 1 })[0]?.rawTitle
  return first !== undefined && first !== '' ? first : null
}

/** 首部（前 12 行）结构态状态行：优先标准 `Status:`，缺席时回落旧式 `状态：`；围栏/注释里的示例不算；没有 = null。 */
export function noteStatus(text: unknown): string | null {
  const source = unknownText(text)
  const head = structuralLines(source)
    .filter(item => item.lineNumber <= 12 && item.structural)
    .map(item => item.text.trim())
  const standard = head.find(row => /^Status:/.test(row))
  if (standard !== undefined) return standard
  const legacy = noteStatusLines(source).find(item => item.lineNumber <= 12)?.text.trim()
  if (legacy !== undefined) return legacy
  return head.find(row => /^状态[:：]/.test(row)) ?? null
}

/** POSIX 路径归一（跨平台统一 `/` 分隔符，防 Windows 反斜杠破坏前缀/目录判定）。 */
const posixPath = (p: string): string => normalize(p).replaceAll('\\', '/')

export type NoteLifecycle = 'archived' | 'implemented' | 'rejected' | 'proposed' | 'other'

/** 生命周期词：目录优先（archived/implemented/rejected/proposed），其余看状态行。 */
export function lifecycleOf(file: string, status: string | null): NoteLifecycle {
  const norm = posixPath(file)
  if (norm.includes('/archived/')) return 'archived'
  if (norm.includes('/implemented/')) return 'implemented'
  if (norm.includes('/rejected/')) return 'rejected'
  if (norm.includes('/proposed/')) return 'proposed'
  return statusKind(status) === 'implemented' ? 'implemented' : 'other'
}

/** 状态行正文是否是生命周期词（去掉「状态：」与可能的加粗）。 */
function statusKind(status: string | null): 'implemented' | 'other' {
  const body = (status ?? '')
    .replace(/^(?:状态[:：]|Status:)\s*/, '')
    .replace(/^\*\*/, '')
  return /^(implemented|已交付|已消化)/i.test(body) ? 'implemented' : 'other'
}

interface MarkdownAstNode {
  type: string
  url?: string | undefined
  identifier?: string | undefined
  children?: readonly MarkdownAstNode[] | undefined
  position?: { start?: { line?: number | undefined } | undefined } | undefined
}

function visitAst(node: MarkdownAstNode, fn: (node: MarkdownAstNode) => void): void {
  fn(node)
  for (const child of node.children ?? []) visitAst(child, fn)
}

function localMarkdownLinkPath(url: string | undefined): string | null {
  if (url === undefined || url === '' || url.startsWith('/') || url.startsWith('#') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) {
    return null
  }
  let rawPath: string
  try {
    rawPath = decodeURIComponent(String(String(url.split('#')[0]).split('?')[0]))
  } catch {
    return null
  }
  return rawPath === '' || !rawPath.toLowerCase().endsWith('.md') ? null : rawPath
}

/** Markdown 里指向 `.md` 的相对链接，经 `mdast` 解析为相对仓库根的 POSIX 路径（自动忽略围栏、HTML 注释与行内反引号伪链接，兼容带 title 与引用式定义）。 */
export function noteLinks(file: string, text: unknown): string[] {
  const out = new Set<string>()
  const baseDir = dirname(posixPath(file))
  const tree = parseMarkdownAst(unknownText(text)) as MarkdownAstNode
  visitAst(tree, (node) => {
    if (node.type !== 'link' && node.type !== 'definition') return
    const rawPath = localMarkdownLinkPath(node.url)
    if (rawPath !== null) out.add(posixPath(join(baseDir, rawPath)))
  })
  return [...out]
}

/** 反引号里的仓库路径；去掉示例/负例/占位，去重。 */
export function repoPaths(text: unknown): string[] {
  const out = new Set<string>()
  for (const m of unknownText(text).matchAll(CODE_PATH)) {
    const p = String(m[1]).replace(/[),.;]+$/, '').replace(/#.*$/, '').replace(/:\d+$/, '')
    if (p === '' || /[:<>*?{}…]/.test(p)) continue
    if (/^(https?|mailto):/.test(p)) continue
    if (!REPO_ROOTS.has(String(p.split('/')[0]))) continue
    if (/(^|\/)(zz-|zzz-|2099-)/.test(p)) continue
    out.add(p)
  }
  return [...out]
}

/**
 * 路径是否存在。`vendor/dsh` 是钉住的只读源码树，notes 里大量引用它的内部路径
 * （`packages/...`、`docs/config-catalog.md`），裸根找不到时回落到 vendor。
 */
export function pathExists(root: string, p: string, exists: (p: string) => boolean = existsSync): boolean {
  if (exists(join(root, p))) return true
  // 只有 docs/ 与 packages/ 在 notes 里常被当作 vendor 内部路径引用；其余仓库目录不回落，
  // 否则“根上已死、vendor 同路径还在”会被误判为活（2026-10-30 复核）。
  if (!p.startsWith('docs/') && !p.startsWith('packages/')) return false
  return exists(join(root, 'vendor', 'dsh', p))
}

/** 该死路径（按给定 root 判定）；返回去重后的路径。 */
export function deadPaths(root: string, text: unknown, exists: (p: string) => boolean = existsSync): string[] {
  return repoPaths(text).filter(p => !pathExists(root, p, exists))
}

/** 收据/状态快照特征；返回命中的理由（空数组 = 不像收据）。 */
export function receiptReasons(text: unknown): string[] {
  if (hasDecisionSection(text)) return []
  const source = unknownText(text)
  const structural = structuralLines(source).filter(item => item.structural)
  const head = structural.filter(item => item.lineNumber <= 4).map(item => item.text).join('\n')
  const nature = structural.map(item => item.text).find(row => /^\s*性质[:：]/.test(row)) ?? ''
  const title = noteTitle(source) ?? ''
  const scope = `${title}\n${noteStatus(source) ?? ''}\n${head}\n${nature}`
  const reasons = RECEIPT_SIGNALS.filter(([re]) => re.test(scope)).map(([, why]) => why)
  // 两表 why 不相交（标题体裁已整体搬出 RECEIPT_SIGNALS），命中即记，无需去重。
  for (const [re, why] of TITLE_SIGNALS) if (re.test(title)) reasons.push(why)
  return reasons
}

// `## 验证` 里的「收据」= 会腐烂的事实（2026-11-30 用户裁决：`## 验证` 是指针节，不是证据居所）。
//   指针永真（「`pnpm verify` 的 `notes-format` 会红」），收据会过期（「314 passed」「fix-evidence ×24」）。
//   边界是**机械可判**的，而且只此一处定义：`notes-format` 对新写 Note 判红，`notes:audit` 对存量出候选。
//   四类信号都锚在「数字 + 验证词」的结构上，不锚裸数字——「6 支假 slots」「11 处 hooks」是在说事实，不是在报成绩。
const RECEIPT_IN_VERIFY: readonly [RegExp, string][] = [
  [/\b[0-9a-f]{7,40}\b/, 'commit SHA'],
  [/\b\d+\s*(?:passed|failed|skipped|tests?|files?)\b/i, '`N passed/tests/files`'],
  [/\b\d+\s*\/\s*\d+\b/, '`N/M` 比值'],
  [/×\s*\d+/i, '`×N` 计数'],
  [/\bALL PASS\b|\b\d+ PASS\b/, '`ALL PASS`/`N PASS`'],
]

// 2026-12-29（R3 Wave 1）：对新写 Note（≥ 2026-12-29）额外拦中文测试计数与覆盖率百分比收据；
// 收窄边界避免误伤体积/耗时描述（如 `74.5KB → 40.8KB`、`0.109s`）。
const STRICT_RECEIPT_IN_VERIFY: readonly [RegExp, string][] = [
  [/(?:^|[^\d.])\d+\s*(?:条|个)?(?:全绿|绿|全红|红|通过)(?![a-zA-Z])/, '`N 绿/红/通过`'],
  [/(?:全绿|全通过)\s*[（(]\s*\d+/, '`全绿（N）`'],
  [/\b(?:statements?|branches?|lines?|functions?)\s+\d+(?:\.\d+)?%/i, '覆盖率百分比收据'],
]

export interface VerifyReceiptLine {
  line: number
  signal: string
  text: string
}

/**
 * `## 验证` 节里的收据行（行号 + 命中信号）；空数组 = 指针节干净。只看该节正文，不看示例围栏。
 */
export function verifyReceiptLines(
  text: unknown,
  options: { readonly includeStrictCounts?: boolean } = {},
): VerifyReceiptLine[] {
  const source = unknownText(text)
  const sections = headingSections(source, { depth: 2 })
  const verify = sections.find(sec => sec.rawTitle === '验证')
  if (verify === undefined) return []
  const patterns = options.includeStrictCounts === true
    ? [...RECEIPT_IN_VERIFY, ...STRICT_RECEIPT_IN_VERIFY]
    : RECEIPT_IN_VERIFY
  const lines = structuralLines(source)
  const out: VerifyReceiptLine[] = []
  for (const item of lines) {
    // endLine = 末行正文本身（repo-markdown：nextStartLine - 1），所以是 `>` 不是 `>=`——盲审 B2 抓的 off-by-one。
    if (!item.structural || item.lineNumber <= verify.startLine || item.lineNumber > verify.endLine) continue
    for (const [re, signal] of patterns) {
      if (re.test(item.text)) { out.push({ line: item.lineNumber, signal, text: item.text.trim().slice(0, 120) }); break }
    }
  }
  return out
}

/** 是否有「## 决定 / ## 决策」节（容许 `## ② 决定（机制栈）` 这类编号前缀；经 `repo-markdown` GFM AST 排除围栏示例）。 */
export function hasDecisionSection(text: unknown): boolean {
  return headingSections(unknownText(text), { depth: 2 }).some(sec => /(决定|决策)/.test(sec.rawTitle))
}

/** 把围栏代码块与块级注释替换成空行（保留行号）；门禁不把示例/代码里的“取代”当指针。 */
function maskFences(text: unknown): string {
  return structuralLines(unknownText(text)).map(item => (item.structural ? item.text : '')).join('\n')
}

/** 目标文里是否真的提到了源文件名（整词；`new` 不能命中 `newer`）。 */
function mentionsBasename(text: unknown, basenameText: string): boolean {
  const escaped = basenameText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`).test(maskFences(text))
}

export interface NoteDocument {
  file: string
  text: string
}

export interface SupersessionBacklinkMissing {
  file: string
  line: number
  target: string
}

/**
 * 取代回链：implemented Note 说“取代”并链接另一篇 implemented Note 时，目标文必须出现源文件名。
 * archived 目标豁免（冻结层不回写，由新 Note 单侧承载）。
 * 判据是**启发式**：经 `mdast` 提取 `link`/`linkReference`（兼容带 title、尖括号、query 与引用式定义，屏蔽围栏/行内代码）；
 * 只认所在结构行显式含「取代」且非否定/被动；整词匹配；同目标去重。返回 `{file, line, target}`。
 */
export function supersessionBacklinks(notes: readonly NoteDocument[]): SupersessionBacklinkMissing[] {
  const byFile = new Map(notes.map(n => [posixPath(n.file), n]))
  const seen = new Set<string>()
  const out: SupersessionBacklinkMissing[] = []
  for (const note of notes) {
    const file = posixPath(note.file)
    if (!file.includes('/implemented/')) continue
    const sourceName = basename(file, '.md')
    const baseDir = dirname(file)
    const maskedLines = maskFences(note.text).split('\n')
    const tree = parseMarkdownAst(unknownText(note.text)) as MarkdownAstNode
    const defs = new Map<string, string>()
    visitAst(tree, (node) => {
      if (node.type === 'definition' && typeof node.identifier === 'string' && typeof node.url === 'string') {
        defs.set(node.identifier.toLowerCase(), node.url)
      }
    })
    visitAst(tree, (node) => {
      let url: string | undefined
      if (node.type === 'link') url = node.url
      else if (node.type === 'linkReference' && typeof node.identifier === 'string') url = defs.get(node.identifier.toLowerCase())
      const rawPath = localMarkdownLinkPath(url)
      if (rawPath === null) return
      const lineNo = node.position?.start?.line
      if (lineNo === undefined || lineNo === 0) return
      const line = maskedLines[lineNo - 1] ?? ''
      if (!/取代/.test(line)) return
      const plainLine = line.replace(/\]\([^)]*\)/g, ']')
      if (/(不|未|无|没有|无需|不必|不会)[^，。；\n]{0,8}取代/.test(plainLine)) return
      if (/被[^，。；\n]{0,60}取代/.test(plainLine)) return
      const target = posixPath(join(baseDir, rawPath))
      const targetNote = byFile.get(target)
      if (target === file || targetNote === undefined) return
      if (!target.includes('/implemented/')) return
      if (mentionsBasename(targetNote.text, sourceName)) return
      const key = `${file}:${lineNo}:${target}`
      if (seen.has(key)) return
      seen.add(key)
      out.push({ file, line: lineNo, target })
    })
  }
  return out
}

export interface NoteAuditRow {
  file: string
  date: string | null
  title: string | null
  status: string | null
  lifecycle: NoteLifecycle
  lines: number
  inbound: number
  inboundAny: number
  inboundDocs: number
  outbound: number
  receipt: string[]
  hasDecision: boolean
  deadPaths: string[]
  verifyReceipts: VerifyReceiptLine[]
  missingBacklinks: { line: number; target: string }[]
  statusMismatch: boolean
  owns: string | undefined
  pin: string | undefined
  supersedes: string | undefined
}

export interface NotesAuditResult {
  rows: NoteAuditRow[]
  summary: {
    implemented: number
    rejected: number
    proposed: number
    archived: number
    receipts: string[]
    noDecision: string[]
    deadPaths: { file: string; paths: string[] }[]
    missingBacklinks: { file: string; links: { line: number; target: string }[] }[]
    orphans: string[]
    orphansAnyDoc: string[]
    rejectedOrphansDocs: string[]
    statusMismatch: string[]
    verifyReceipts: { file: string; lines: number; signals: string[] }[]
    unowned: string[]
    unpinned: string[]
    noSupersedes: string[]
    duplicateOwns: { owns: string; files: string[] }[]
  }
}

/**
 * 审计一组 Note。
 */
export function auditNotes(
  notes: readonly NoteDocument[],
  options: {
    root?: string
    exists?: (p: string) => boolean
    externalDocs?: readonly NoteDocument[]
  } = {},
): NotesAuditResult {
  const root = options.root ?? process.cwd()
  const exists = options.exists ?? existsSync
  const byFile = new Map(notes.map(n => [posixPath(n.file), n]))
  const inbound = new Map(notes.map(n => [posixPath(n.file), 0]))
  const inboundMissing = supersessionBacklinks(notes)

  for (const note of notes) {
    const src = posixPath(note.file)
    // 只有活跃 implemented Note 计入 note→note 活入链（archived / rejected / proposed 均不替 implemented 续命）。
    if (!src.includes('/implemented/')) continue
    for (const target of noteLinks(src, note.text)) {
      if (target === src) continue
      if (byFile.has(target)) inbound.set(target, (inbound.get(target) ?? 0) + 1)
    }
  }
  // 2026-11-03（第六轮 D4-6）：`orphans` 只数 note→note 链接，会被读成"N 篇孤立"。同一批 Note 从
  // docs/_backlog/README 被点到时其实有人读。第二个口径 = 任何**当前**文档（不含归档）的入链。
  // 2026-12-04：第三口径 `inboundDocs` 专计活 `docs/**/*.md` 入链，用于守卫活跃 `notes/rejected/`
  // 必须挂回所属活合同/文档（仅自身/其它 Note/_backlog 均不算）。
  const inboundAny = new Map(notes.map(n => [posixPath(n.file), inbound.get(posixPath(n.file)) ?? 0]))
  const inboundDocs = new Map(notes.map(n => [posixPath(n.file), 0]))
  for (const doc of options.externalDocs ?? []) {
    const docFile = posixPath(doc.file)
    const isLiveDocs = docFile.startsWith('docs/')
    for (const target of noteLinks(docFile, doc.text)) {
      if (!byFile.has(target)) continue
      inboundAny.set(target, (inboundAny.get(target) ?? 0) + 1)
      if (isLiveDocs) inboundDocs.set(target, (inboundDocs.get(target) ?? 0) + 1)
    }
  }

  const rows: NoteAuditRow[] = notes.map((note) => {
    const file = posixPath(note.file)
    const status = noteStatus(note.text)
    const lifecycle = lifecycleOf(file, status)
    const receipt = receiptReasons(note.text)
    const links = noteLinks(file, note.text).filter(p => byFile.has(p) && p !== file)
    const missingBacklinks = inboundMissing
      .filter(item => item.file === file)
      .map(item => ({ line: item.line, target: item.target }))
    const edges = parseNoteEdges(note.text).edges
    return {
      file,
      date: noteDate(file),
      title: noteTitle(note.text),
      status,
      lifecycle,
      lines: note.text.split('\n').length,
      inbound: inbound.get(file) ?? 0,
      inboundAny: inboundAny.get(file) ?? 0,
      inboundDocs: inboundDocs.get(file) ?? 0,
      outbound: links.length,
      receipt,
      hasDecision: hasDecisionSection(note.text),
      deadPaths: deadPaths(root, note.text, exists),
      verifyReceipts: verifyReceiptLines(note.text),
      missingBacklinks,
      statusMismatch: (file.includes('/implemented/') && !AGENT_NOTE_STATUS_GRAMMAR.implemented.test(status ?? ''))
        || (file.includes('/rejected/') && !AGENT_NOTE_STATUS_GRAMMAR.rejected.test(status ?? ''))
        || (file.includes('/proposed/') && !AGENT_NOTE_STATUS_GRAMMAR.proposed.test(status ?? '')),
      owns: edges.Owns === undefined ? undefined : edgeValue(edges.Owns),
      pin: edges.Pin === undefined ? undefined : edgeValue(edges.Pin),
      supersedes: edges.Supersedes === undefined ? undefined : edgeValue(edges.Supersedes),
    }
  })

  const pick = (predicate: (row: NoteAuditRow) => boolean): string[] => rows.filter(predicate).map(row => row.file)
  const ownsCount = new Map<string, string[]>()
  for (const row of rows) {
    if (row.lifecycle !== 'implemented' || row.owns === undefined) continue
    const list = ownsCount.get(row.owns) ?? []
    list.push(row.file)
    ownsCount.set(row.owns, list)
  }
  const duplicateOwns = [...ownsCount.entries()]
    .filter(([, files]) => files.length > 1)
    .map(([owns, files]) => ({ owns, files }))
  return {
    rows,
    summary: {
      implemented: rows.filter(row => row.lifecycle === 'implemented').length,
      rejected: rows.filter(row => row.lifecycle === 'rejected').length,
      proposed: rows.filter(row => row.lifecycle === 'proposed').length,
      archived: rows.filter(row => row.lifecycle === 'archived').length,
      receipts: pick(row => row.lifecycle === 'implemented' && row.receipt.length > 0),
      noDecision: pick(row => row.lifecycle === 'implemented' && row.receipt.length === 0 && !row.hasDecision),
      deadPaths: rows
        .filter(row => row.lifecycle === 'implemented' && row.deadPaths.length > 0)
        .map(row => ({ file: row.file, paths: row.deadPaths })),
      missingBacklinks: rows
        .filter(row => row.missingBacklinks.length > 0)
        .map(row => ({ file: row.file, links: row.missingBacklinks })),
      orphans: pick(row => row.lifecycle === 'implemented' && row.inbound === 0),
      orphansAnyDoc: pick(row => row.lifecycle === 'implemented' && row.inboundAny === 0),
      rejectedOrphansDocs: pick(row => row.lifecycle === 'rejected' && row.inboundDocs === 0),
      statusMismatch: pick(row => row.statusMismatch),
      // `## 验证` 收据候选（存量工作表；新写由 notes-format 判红）
      verifyReceipts: rows
        .filter(row => row.lifecycle === 'implemented' && row.verifyReceipts.length > 0)
        .map(row => ({
          file: row.file,
          lines: row.verifyReceipts.length,
          signals: [...new Set(row.verifyReceipts.map(r => r.signal))],
        })),
      unowned: pick(row => row.lifecycle === 'implemented' && row.owns === undefined),
      unpinned: pick(row => row.lifecycle === 'implemented' && row.pin === undefined),
      noSupersedes: pick(row => row.lifecycle === 'implemented' && row.supersedes === undefined),
      duplicateOwns,
    },
  }
}

/** 当前活跃阅读文档（根/notes/测试/检查/包入口 + docs/** + _backlog 活区，不含 _archive 冻结区）。 */
export function collectCurrentDocs(root: string): NoteDocument[] {
  const out: NoteDocument[] = [
    'AGENTS.md',
    'README.md',
    'notes/README.md',
    'tests/README.md',
    'checks/README.md',
    'packages/company-pack/README.md',
  ]
    .filter(file => existsSync(join(root, file)))
    .map(file => ({ file, text: readFileSync(join(root, file), 'utf8') }))
  for (const dir of ['docs', '_backlog']) {
    const full = join(root, dir)
    if (!existsSync(full)) continue
    const walk = (abs: string, rel: string): void => {
      for (const entry of readdirSync(abs, { withFileTypes: true })) {
        if (entry.name === 'node_modules') continue
        if (dir === '_backlog' && entry.name === '_archive' && entry.isDirectory()) continue
        const child = `${rel}/${entry.name}`
        if (entry.isDirectory()) walk(join(abs, entry.name), child)
        else if (entry.name.endsWith('.md')) out.push({ file: child, text: readFileSync(join(abs, entry.name), 'utf8') })
      }
    }
    walk(full, dir)
  }
  return out
}
