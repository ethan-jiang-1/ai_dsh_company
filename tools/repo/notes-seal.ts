// 状态：常驻
// 何时跑：归档一篇 Notes（implemented → archived）之后，`pnpm notes:seal --write`；平时由 verify 的门禁守。
// 干什么：校验 `notes/archived/` 的 sha256 封条并 append-only 追加新件（对齐 vendor verify-archived-agent-notes.ts）。
// 边界：只写 `notes/archived/manifest.json`；不改任何 Note 正文；拒绝改写已封存条目。
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { collectArchiveArtifacts } from '../lib/core/note-archive-store.ts'
import {
  ARCHIVE_MANIFEST_REL,
  extendArchiveManifest,
  parseArchiveManifest,
  renderArchiveManifest,
  sha256Text,
  type ArchiveManifest,
} from '../lib/core/note-archive.ts'

/** HEAD 里的清单（本面自己 spawn git：operate 不得反向依赖 judge，tools/lib 保持纯逻辑）。 */
function readBaselineManifest(root: string): ArchiveManifest | null {
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8' })
  if (top.error !== undefined || top.status !== 0) return null
  try {
    if (realpathSync(top.stdout.trim()) !== realpathSync(root)) return null
  } catch {
    return null
  }
  const listed = spawnSync('git', ['ls-tree', '--name-only', 'HEAD', '--', ARCHIVE_MANIFEST_REL], { cwd: root, encoding: 'utf8' })
  if (listed.error !== undefined) throw listed.error
  if (listed.status !== 0) throw new Error(`git ls-tree 读不出 HEAD（${listed.stderr.trim().slice(0, 120)}）`)
  if (listed.stdout.trim() === '') return { version: 1, files: {} }
  const show = spawnSync('git', ['show', `HEAD:${ARCHIVE_MANIFEST_REL}`], { cwd: root, encoding: 'utf8' })
  if (show.error !== undefined) throw show.error
  if (show.status !== 0) throw new Error('HEAD 里有清单但读不出内容——append-only 无法确认，拒绝写入')
  return parseArchiveManifest(show.stdout)
}

const root = process.cwd()
const args = process.argv.slice(2)
const writeMode = args.length === 1 && args[0] === '--write'
if (args.length > 0 && !writeMode) {
  console.error('用法：pnpm exec tsx tools/repo/notes-seal.ts [--write]')
  process.exit(1)
}

const manifestPath = join(root, ARCHIVE_MANIFEST_REL)
const artifacts = collectArchiveArtifacts(root)
if (artifacts.size === 0) {
  console.error('notes-seal: archived/ 下 0 篇——没有可封存对象，拒绝写成空清单')
  process.exit(1)
}

let manifest: ArchiveManifest = { version: 1, files: {} }
if (existsSync(manifestPath)) {
  try {
    manifest = parseArchiveManifest(readFileSync(manifestPath, 'utf8'))
  } catch (error: unknown) {
    console.error(`notes-seal: manifest 不可解析——${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}

const problems: string[] = []
for (const [rel, sealed] of Object.entries(manifest.files)) {
  const text = artifacts.get(rel)
  if (text === undefined) {
    problems.push(`archived/${rel} 已封存但盘上消失（append-only：删文件前先问用户）`)
  } else if (sha256Text(text) !== sealed) {
    problems.push(`archived/${rel} 已封存但内容被改（冻结层不许编辑）`)
  }
}
for (const [rel, text] of artifacts) {
  if (manifest.files[rel] !== undefined) continue
  // `.json` 伴生件只需封哈希（如升 pin 人审证据），不要求 Markdown 头。
  if (!rel.endsWith('.md')) continue
  const lines = text.split('\n')
  if (lines[2] !== 'Status: implemented' || !/^Archived: \d{4}-\d{2}-\d{2}$/.test(lines[3] ?? '')) {
    problems.push(`archived/${rel} 缺归档元数据（第 3 行 Status: implemented、第 4 行 Archived: YYYY-MM-DD）`)
  }
}
if (problems.length > 0) {
  console.error('notes-seal: 拒绝封存：')
  for (const problem of problems) console.error(`  · ${problem}`)
  process.exit(1)
}

const baseline = readBaselineManifest(root)
if (baseline !== null) {
  for (const [rel, sealed] of Object.entries(baseline.files)) {
    if (manifest.files[rel] === undefined) problems.push(`archived/${rel} 的封条在 HEAD 里存在、现在不见了`)
    else if (manifest.files[rel] !== sealed) problems.push(`archived/${rel} 的封条相对 HEAD 被改写`)
  }
}
if (problems.length > 0) {
  console.error('notes-seal: append-only 违规：')
  for (const problem of problems) console.error(`  · ${problem}`)
  process.exit(1)
}

const next = extendArchiveManifest(manifest, artifacts)
const added = Object.keys(next.files).length - Object.keys(manifest.files).length
if (!writeMode) {
  console.log(`notes-seal: ${String(artifacts.size)} 件，${String(added)} 件待封存（加 --write 才落盘）`)
  process.exit(added === 0 ? 0 : 1)
}
if (added === 0) {
  console.log(`notes-seal: ${String(artifacts.size)} 件全部已封存，无需写入`)
  process.exit(0)
}
writeFileSync(manifestPath, renderArchiveManifest(next), 'utf8')
console.log(`notes-seal: 新增封存 ${String(added)} 件，共 ${String(Object.keys(next.files).length)} 件 → ${ARCHIVE_MANIFEST_REL}`)
