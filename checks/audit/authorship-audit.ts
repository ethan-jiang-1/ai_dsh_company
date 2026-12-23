#!/usr/bin/env node
// 状态：常驻
// 署名/版本核对（2026-09-26 立；keyless，秒级；多人协作实验阶段的仪器之一）
// 何时跑：改过共享盘稿件之后（尤其多人模式）；或验证一份稿"到底是谁写的"时
//
// 为什么需要它：`journal-audit` 查**在场**（文件存在）**不查署名**（谁写的）——2026-09-26 真盘实测，
// `sea-reconcile-2026` 的 CFO 稿与 journal 首版由 **`ceo` preset 会话代笔**（开第二扇门时 preset 没改），
// `journal-audit` 照样判 ✅。这个盲区正是独立评审点名的：**路径不是作者证明**。
//
// 判据（档位定义与实现单一来源 = checks/lib/authorship.ts，keyless 单测见 tests/tools/authorship.spec.ts）：
//   ✓ **一致**   —— 稿首署名行的角色 == 实际写入该文件的会话的 agentPreset；
//   ◐ **已收回** —— 署名 ≠ 写入者，但稿里有"复核并署名"更正行 ⇒ 观察（sea-reconcile 真实案例）；
//   ✗ **署名不实** —— 稿里**真的写了** `出稿：<角色>`，且 ≠ 写入者，且无更正行 ⇒ 判红；
//   ？ **观察**   —— 无署名行（约定 2026-09-26 才立，历史稿不追改）或写入者不可考（历史日志已不在）。
//   ⚠ **文件名推的归属不判红**（首跑修正）：`vp-sales.md` 的文件名只是名义归属，不是作者声明——
//   早期单操作者动议里 CEO 会话起草、成员审改是正常运作，拿文件名判红 = 误报（首跑曾报 12 条假 FAIL）。
//   ⚠ **写入路径归一**：同一份日志里绝对/相对路径并存，**相对路径必须按该会话自己的 cwd 补全**
//   （首版按脚本进程 cwd 归一 ⇒ 全部稿误判"写入者未知"）。
//   ✓ **写入者归属 = 团队成员名优先、preset 兜底**（2026-10-04 q4 动议实测修）：被 spawn 的队友会话
//     **继承 Lead 组合 ⇒ agentPreset=ceo**（组合继承，手册机制事实）——按 preset 归属会把真队友写的
//     成员稿误判「署名不实」。修法 = 从各会话日志的 `team/member` 事件建 sessionId→成员名映射，
//     队友写入按成员名归属；depth=0 的根会话（人开第二扇门 preset 没改的真代笔）不受影响。
//   ✓ **版本一致**（R0-3，2026-10-03 加）—— final 依据所引稿版号 == 稿面署名行当前版号；
//   ✗ **版本过期** —— 引用 vN ≠ 稿面当前 vM（quote-z-2026 失败模式仪器化：双签锚 v2、盘面已 v3）。
// 用法：source tools/dev/env.sh && tsx checks/audit/authorship-audit.ts
//       [--workspace <dir>] [--sessions <dir|id1,id2>] [--only <slug|YYYY-MM-DD-slug>]
// 退出码：0 = 无"署名不实"且命中作用域；1 = 有署名不实 / 版本过期 / --only 0 命中；2 = 参数或环境错误。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { pickSessionLog } from '../../tools/lib/session/session-log-generation.ts'
import { sessionStoreKey } from '../../tools/lib/session/session-store-key.ts'
import { ACTIVE_ROOT, ARCHIVE_ROOT, deliverableId, normalizeRel } from '../../tools/lib/company/deliverables.ts'
import { zstdText } from '../../tools/drivers/zstd.ts'
import { requireDevHome } from '../../tools/lib/core/runtime-home.ts'
import {
  bashWriteSuspectsOf,
  classifyAuthorship,
  crossCheckVersions,
  currentVersionOf,
  type AuthorshipClassification,
  type BashWriteSuspect,
  type VersionCrossCheckRow,
} from '../lib/authorship.ts'
import { errorMessage, asRecord, parseJsonRecord } from '../../tools/lib/core/window-contract.ts'
import { normalizeOnlySlug, parseAuditCliArgs, resolveRunRoots, RUN_BUNDLE_DIRNAME } from '../lib/deliverables-audit.ts'

interface SessionSource {
  readonly sessionId: string
  readonly file: string
  readonly zstd: boolean
}

interface WriterEntry {
  readonly preset: string | null
  readonly seq: number
  readonly session: string
}

type AuthorshipLevel = AuthorshipClassification['level']

const CLI = parseAuditCliArgs(process.argv.slice(2), {
  valueFlags: ['--workspace', '--sessions', '--only'],
})
if (CLI.help) {
  console.log(
    '用法：source tools/dev/env.sh && tsx checks/audit/authorship-audit.ts '
    + '[--workspace <dir>] [--sessions <dir|id1,id2>] [--only <slug|YYYY-MM-DD-slug>]',
  )
  process.exit(0)
}
if (!CLI.ok) {
  console.error(`authorship-audit: 未知或缺少参数值的参数：${CLI.unknown.join(' ')}（--help 看用法）`)
  process.exit(2)
}

const WS_RAW = CLI.values.get('--workspace') ?? 'company-workspace'
const WS = resolve(ROOT, WS_RAW)
const SESSIONS_OPT = CLI.values.get('--sessions')
const RAW_ONLY = CLI.values.get('--only')
const ONLY_SLUG = normalizeOnlySlug(RAW_ONLY)

// v3 双根 解析：支持 `<ws>/.dsh-company/deliverables*` 与旧平铺 `<ws>/deliverables*`（BUG-422）。
const roots = resolveRunRoots({
  workspace: WS,
  bundleDeliverables: [ACTIVE_ROOT, ARCHIVE_ROOT].some(dir => existsSync(join(WS, RUN_BUNDLE_DIRNAME, dir))),
  flatDeliverables: [ACTIVE_ROOT, ARCHIVE_ROOT].some(dir => existsSync(join(WS, dir))),
})
const { workspaceRoot, companyRoot } = roots

/** 收集待扫会话文件 [{ sessionId, file, zstd }]；优先读 --sessions 目录，否则仅扫目标 workspace bucket。 */
function collectSessionSources(): SessionSource[] {
  if (SESSIONS_OPT !== undefined) {
    const dir = resolve(ROOT, SESSIONS_OPT)
    if (existsSync(dir) && statSync(dir).isDirectory()) {
      const files: SessionSource[] = []
      for (const candidateDir of [dir, join(dir, 'sessions')]) {
        if (!existsSync(candidateDir)) continue
        for (const name of readdirSync(candidateDir)) {
          if (name.endsWith('.jsonl')) {
            files.push({ sessionId: basename(name, '.jsonl'), file: join(candidateDir, name), zstd: false })
          }
        }
      }
      return files
    }
  }
  const HOME = (() => {
    try {
      return requireDevHome('authorship-audit')
    } catch (error: unknown) {
      console.error(errorMessage(error))
      process.exit(2)
    }
  })()
  const bucketDir = join(HOME, 'sessions', sessionStoreKey(workspaceRoot))
  if (!existsSync(bucketDir)) return []
  const prefixFilter = SESSIONS_OPT === undefined
    ? null
    : SESSIONS_OPT.split(',').map(s => s.trim()).filter(Boolean)
  // 仅按目标 bucket 扫最近 90 天，不再解压全盘 3,000+ 会话（BUG-422）
  const cutoff = Date.now() - 90 * 24 * 3600 * 1000
  const out: SessionSource[] = []
  for (const id of readdirSync(bucketDir)) {
    const matchesPrefix = prefixFilter === null || prefixFilter.some(prefix =>
      id === prefix || id.startsWith(`session-${prefix}`) || id.replace(/^session-/, '').startsWith(prefix))
    if (!matchesPrefix) continue
    const sdir = join(bucketDir, id)
    if (!statSync(sdir).isDirectory()) continue
    const newest = pickSessionLog(sdir)
    if (newest === undefined) continue
    const file = join(sdir, newest.name)
    if (prefixFilter === null && statSync(file).mtimeMs < cutoff) continue
    out.push({ sessionId: id, file, zstd: newest.zstd })
  }
  return out
}

const readErrors: string[] = []

/** 读单份会话日志（兼容明文 .jsonl 与多帧 zstd）；读取/解压失败记录到 readErrors（BUG-1122 fail-closed）。 */
function readLog(file: string, compressed: boolean): string | null {
  try {
    return compressed ? zstdText(file, { maxBuffer: 64 * 1024 * 1024 }) : readFileSync(file, 'utf8')
  } catch (error) {
    readErrors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`)
    return null
  }
}

/** 一份日志里所有 write/edit 的目标文件（按该会话 cwd 归一成绝对路径）+ 会话 preset。 */
function writesOf(logText: string): { preset: string | null; files: Map<string, number> } {
  let preset: string | null = null
  let cwd: string | null = null
  const files = new Map<string, number>()
  let seq = 0
  for (const line of logText.split('\n')) {
    if (line === '') continue
    const record = parseJsonRecord(line)
    if (record === null) continue
    if (record.type === 'session') {
      preset = typeof record.agentPreset === 'string' ? record.agentPreset : ''
      cwd = typeof record.cwd === 'string' ? record.cwd : null
    }
    if (record.type !== 'tool/call') continue
    const data = asRecord(record.data)
    if (data === null || (data.name !== 'write' && data.name !== 'edit')) continue
    seq += 1
    let callArgs = data.arguments
    if (typeof callArgs === 'string') {
      try {
        const parsedArgs: unknown = JSON.parse(callArgs)
        callArgs = parsedArgs
      } catch {
        continue
      }
    }
    const argsObj = asRecord(callArgs)
    if (argsObj === null) continue
    const raw = typeof argsObj.file_path === 'string'
      ? argsObj.file_path
      : typeof argsObj.path === 'string'
        ? argsObj.path
        : ''
    if (raw === '') continue
    const abs = raw.startsWith('/') ? raw : (cwd === null ? null : `${cwd}/${raw}`)
    if (abs === null) continue
    files.set(abs, seq)
  }
  return { preset, files }
}

// 索引：写入目标 → 写它的会话（取该目标上写入序最大的那个）。
// 键 = **交付物身份**（deliverableId，C1 跟随扩根）：迁移改名后（deliverables/ → 归档日期前缀），
// 日志里的老路径与盘上的新路径解析到同一身份，写入者匹配不断链；判据射程外的路径退回裸路径键。
const writers = new Map<string, WriterEntry>()
const memberBySession = new Map<string, string>()
const bashSuspects: BashWriteSuspect[] = []
const sources = collectSessionSources()
let scanned = 0
for (const source of sources) {
  scanned += 1
  const logText = readLog(source.file, source.zstd)
  if (logText === null) continue
  let sessionId = source.sessionId
  for (const line of logText.split('\n')) {
    if (line === '') continue
    if (line.includes('"type":"session"') || line.includes('"type": "session"')) {
      const rec = parseJsonRecord(line)
      if (rec !== null && rec.type === 'session' && typeof rec.id === 'string' && rec.id !== '') {
        sessionId = rec.id
      }
    }
    if (!line.includes('"team/member"')) continue
    const rec = parseJsonRecord(line)
    const member = asRecord(asRecord(rec?.data)?.member)
    if (member !== null && typeof member.id === 'string' && typeof member.name === 'string') {
      memberBySession.set(member.id, member.name)
    }
  }
  const { preset, files } = writesOf(logText)
  for (const suspect of bashWriteSuspectsOf(logText, sessionId)) bashSuspects.push(suspect)
  for (const [abs, seq] of files) {
    const absResolved = resolve(abs)
    const relUnderCompany = normalizeRel(relative(companyRoot, absResolved))
    const relUnderWs = normalizeRel(relative(workspaceRoot, absResolved))
    const rel = !relUnderCompany.startsWith('..')
      ? relUnderCompany
      : (relUnderWs.startsWith(`${RUN_BUNDLE_DIRNAME}/`) ? relUnderWs.slice(RUN_BUNDLE_DIRNAME.length + 1) : relUnderWs)
    const did = rel.startsWith('deliverables') ? deliverableId(rel) : undefined
    const key = did !== undefined
      ? `id:${JSON.stringify([did.slug, did.kind, 'role' in did ? did.role : ''])}`
      : absResolved
    const prev = writers.get(key)
    if (prev === undefined || seq > prev.seq) writers.set(key, { preset, seq, session: sessionId })
  }
}

const matchesScope = (rawSlug: string): boolean => {
  if (ONLY_SLUG === undefined) return true
  return normalizeOnlySlug(rawSlug) === ONLY_SLUG
}

// 共享盘（v3 `.dsh-company/` 或平铺；活跃根 + 归档根）：每份稿 判档（判据 = lib/authorship.ts）
const rows: Array<AuthorshipClassification & { readonly slug: string; readonly file: string }> = []
for (const root of [ACTIVE_ROOT, ARCHIVE_ROOT]) {
  const rootDir = join(companyRoot, root)
  if (!existsSync(rootDir)) continue
  for (const slug of readdirSync(rootDir)) {
    if (!matchesScope(slug)) continue
    const drafts = join(rootDir, slug, 'drafts')
    if (!existsSync(drafts)) continue
    for (const name of readdirSync(drafts)) {
      if (!name.endsWith('.md')) continue
      const path = join(drafts, name)
      const rel = normalizeRel(relative(companyRoot, path))
      const writerId = deliverableId(rel)
      const key = writerId !== undefined
        ? `id:${JSON.stringify([writerId.slug, writerId.kind, 'role' in writerId ? writerId.role : ''])}`
        : resolve(path)
      const writerEntry = writers.get(key) ?? null
      const writer = writerEntry === null ? null : (memberBySession.get(writerEntry.session) ?? writerEntry.preset)
      rows.push({ slug, file: name, ...classifyAuthorship(readFileSync(path, 'utf8'), name, writer) })
    }
  }
}

// 版本一致交叉核对（R0-3，2026-10-03；quote-z-2026 失败模式仪器化——final 依据所引版号 ≠ 稿面当前版号）：
//   ✓ 引用版号 == 当前版号；✗ 不等（依据无法按所引版号在盘上复核）；？稿面无版号行（历史稿，观察）。
const versionRows: Array<VersionCrossCheckRow & { readonly slug: string }> = []
for (const root of [ACTIVE_ROOT, ARCHIVE_ROOT]) {
  const rootDir = join(companyRoot, root)
  if (!existsSync(rootDir)) continue
  for (const slug of readdirSync(rootDir)) {
    if (!matchesScope(slug)) continue
    const slugDir = join(rootDir, slug)
    const finalPath = join(slugDir, 'final.md')
    if (!existsSync(finalPath)) continue
    const currentByDraft = new Map<string, number | undefined>()
    const draftsDir = join(slugDir, 'drafts')
    if (existsSync(draftsDir)) {
      for (const name of readdirSync(draftsDir)) {
        if (name.endsWith('.md')) currentByDraft.set(`drafts/${name}`, currentVersionOf(readFileSync(join(draftsDir, name), 'utf8')))
      }
    }
    for (const r of crossCheckVersions(readFileSync(finalPath, 'utf8'), currentByDraft)) versionRows.push({ slug, ...r })
  }
}
const staleRefs = versionRows.filter(r => r.stale)
const unversionedRefs = versionRows.filter(r => !r.stale && r.current === undefined)
const scopedBashSuspects = ONLY_SLUG === undefined
  ? bashSuspects
  : bashSuspects.filter(item => item.slug === undefined || item.slug === ONLY_SLUG)

if (ONLY_SLUG !== undefined && rows.length === 0 && versionRows.length === 0) {
  console.error(
    `authorship-audit: --only ${String(RAW_ONLY)}（归一 slug=${ONLY_SLUG}）在 ${companyRoot} `
    + '命中 0 份稿与 0 份 final（拒绝 0 命中假绿）',
  )
  process.exit(1)
}

const COUNT: Record<AuthorshipLevel, number> = {
  match: 0,
  reclaimed: 0,
  fail: 0,
  unsigned: 0,
  'unsigned-mismatch': 0,
  unknown: 0,
}
const MARK: Record<AuthorshipLevel, string> = {
  match: '✓',
  reclaimed: '◐',
  fail: '✗',
  'unsigned-mismatch': '？',
  unsigned: '？',
  unknown: '？',
}
console.log(
  `authorship-audit: 扫 ${String(scanned)} 个会话 / ${String(rows.length)} 份稿 / `
  + `${String(versionRows.length)} 处 final 版本引用 / ${String(scopedBashSuspects.length)} 处 bash 疑似写盘`
  + `（companyRoot=${companyRoot}）`,
)
if (scopedBashSuspects.length > 0) {
  console.log(`  ⚠ bash 疑似写盘 ${String(scopedBashSuspects.length)} 条（write/edit 之外的旁路写入嫌疑）：`)
  for (const item of scopedBashSuspects.slice(0, 10)) {
    console.log(`    · ${item.sessionId || '?'}：${item.excerpt}`)
  }
}
for (const r of versionRows) {
  if (r.current === undefined) console.log(`  ？ ${r.slug}/final.md 引用 ${r.draft} v${String(r.cited)}｜稿面无版号行（观察）`)
  else if (r.stale) {
    console.log(
      `  ✗ ${r.slug}/final.md 引用 ${r.draft} v${String(r.cited)} ≠ 稿面当前 v${String(r.current)}`
      + '（依据无法按所引版号复核——quote-z 失败模式）',
    )
  }
}
for (const r of rows) {
  COUNT[r.level] += 1
  // 写入者显示：基础角色 + 实例后缀（同角色多实例时看得出是哪个成员写的；BUG-018 起 writer 已规范化）
  const w = r.writer === null
    ? null
    : r.writerRaw !== null && r.writerRaw !== r.writer
      ? `${r.writer}(${r.writerRaw})`
      : r.writer
  const desc = r.level === 'match'
    ? `署名=${r.claimed}｜写入=${w}`
    : r.level === 'reclaimed'
      ? `署名=${r.claimed}｜写入=${w}｜**已收回署名**（有更正行）`
      : r.level === 'fail'
        ? `署名=${r.claimed}｜**实际写入=${w}**（无更正行——声明了作者却对不上）`
        : r.level === 'unknown'
          ? `署名=${r.claimed}｜写入者不可考（历史稿）`
          : r.level === 'unsigned-mismatch'
            ? `无署名行｜名义(${r.byName})≠写入(${w})——早期单操作者运作或代笔，**文件名不构成作者声明**`
            : `无署名行｜实际写入=${w ?? '?'}`
  console.log(`  ${MARK[r.level]} ${r.slug}/${r.file}｜${desc}`)
}
console.log(
  `\nauthorship-audit: 一致 ${String(COUNT.match)}｜已收回 ${String(COUNT.reclaimed)}｜`
  + `无署名(观察) ${String(COUNT.unsigned + COUNT['unsigned-mismatch'])}｜写入者不可考(观察) ${String(COUNT.unknown)}｜`
  + `**署名不实 ${String(COUNT.fail)}**｜版本引用 ${String(versionRows.length)}`
  + `（✗过期 ${String(staleRefs.length)}｜？无版号 ${String(unversionedRefs.length)}）`,
)
if (readErrors.length > 0) {
  console.error(`\nauthorship-audit: ${String(readErrors.length)} 份会话日志读取/解压失败（fail-closed）：`)
  for (const err of readErrors.slice(0, 10)) console.error(`  - ${err}`)
}
const ok = COUNT.fail === 0 && staleRefs.length === 0 && readErrors.length === 0
console.log(ok
  ? 'ALL PASS（无「声明了作者却对不上且无更正行」的稿；final 版本引用全部对得上盘面）'
  : `FAIL（署名不实 ${String(COUNT.fail)}｜版本引用过期 ${String(staleRefs.length)}｜日志损坏 ${String(readErrors.length)}）`)
process.exit(ok ? 0 : 1)
