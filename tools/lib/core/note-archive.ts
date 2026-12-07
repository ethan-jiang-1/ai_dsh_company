// notes/archived 封存清单的纯逻辑（2026-11-30 对齐 vendor scripts/archived-agent-notes.ts）。
//
// 为什么：我们的「冻结」此前只是散文承诺。2026-11-30 实测：60 天内 `notes/archived/*.md` 被改了
//   44 次（多为追移动后的链接），而门禁 `notes-archived-links` 还逼着继续修。冻结层越硬，活跃区越敢删；
//   软冻结两边都吃亏。这里把封存做成**事实**：逐文件 sha256 + append-only 清单。
// 边界：纯逻辑（不读盘、不跑 git），盘面走查住 checks/gates/notes-archive-seal.mjs，写入住
//   tools/repo/notes-seal.mjs。清单一旦写下，只许追加，不许改值与删行。
import { createHash } from 'node:crypto'
import { errorMessage } from './window-contract.ts'

/** 清单 schema 版本。 */
export const ARCHIVE_MANIFEST_VERSION = 1
/** 清单相对仓库根的路径。 */
export const ARCHIVE_MANIFEST_REL = 'notes/archived/manifest.json'
const ENTRY = /^sha256:[0-9a-f]{64}$/

export interface ArchiveManifest {
  version: number
  files: Record<string, string>
}

/**
 * 文本的 sha256 封条。
 */
export function sha256Text(text: string): string {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`
}

/**
 * 解析清单；任何形状偏差都抛错（清单坏了就停下，不猜）。
 */
export function parseArchiveManifest(text: string): ArchiveManifest {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error: unknown) {
    throw new Error(`不是合法 JSON：${errorMessage(error)}`, { cause: error })
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('顶层必须是对象')
  const record = data as { version?: unknown; files?: unknown }
  if (record.version !== ARCHIVE_MANIFEST_VERSION) {
    throw new Error(`version 必须是 ${String(ARCHIVE_MANIFEST_VERSION)}（实际 ${JSON.stringify(record.version)}）`)
  }
  if (record.files === null || typeof record.files !== 'object' || Array.isArray(record.files)) {
    throw new Error('files 必须是对象')
  }
  const files: Record<string, string> = {}
  for (const [rel, value] of Object.entries(record.files as Record<string, unknown>)) {
    if (typeof value !== 'string' || !ENTRY.test(value)) {
      throw new Error(`${rel}: 封条必须是 sha256:<64 hex>`)
    }
    files[rel] = value
  }
  return { version: ARCHIVE_MANIFEST_VERSION, files }
}

/**
 * 渲染清单（键稳定排序 + 两空格缩进 + 末尾换行），保证同内容同字节。
 */
export function renderArchiveManifest(manifest: ArchiveManifest): string {
  const files: Record<string, string> = {}
  for (const [key, sealed] of Object.entries(manifest.files).sort((a, b) => Number(a[0] > b[0]) - Number(a[0] < b[0]))) {
    files[key] = sealed
  }
  return `${JSON.stringify({ version: ARCHIVE_MANIFEST_VERSION, files }, null, 2)}\n`
}

/**
 * 校验盘上归档件与清单一致：每件都有封条且哈希相等；清单里没有对不上的条目。
 */
export function validateArchiveArtifacts(artifacts: ReadonlyMap<string, string>, files: Record<string, string>): string[] {
  const problems: string[] = []
  for (const [rel, text] of artifacts) {
    const sealed = files[rel]
    if (sealed === undefined) {
      problems.push(`archived/${rel} — 未封存（加 Archived 行后跑 pnpm notes:seal --write）`)
      continue
    }
    if (sealed !== sha256Text(text)) {
      problems.push(`archived/${rel} — 内容与封条不一致（冻结层不许编辑；要改决定就新写一篇活跃 Note）`)
    }
  }
  for (const rel of Object.keys(files)) {
    if (!artifacts.has(rel)) problems.push(`archived/${rel} — 清单有条目但盘上文件已消失（封存是 append-only，删文件也要先问）`)
  }
  return problems
}

/**
 * append-only：新清单必须包含旧清单全部条目且值不变；只许新增键。
 */
export function validateArchiveExtension(
  baseline: { files: Record<string, string> },
  next: { files: Record<string, string> },
): string[] {
  const problems: string[] = []
  for (const [rel, sealed] of Object.entries(baseline.files)) {
    const current = next.files[rel]
    if (current === undefined) problems.push(`archived/${rel} — 封存条目被删除（append-only：只许追加）`)
    else if (current !== sealed) problems.push(`archived/${rel} — 封存条目被改写（append-only：只许追加）`)
  }
  return problems
}

/**
 * 从旧清单派生出追加结果：旧条目原样保留，新件补哈希。
 */
export function extendArchiveManifest(
  baseline: { files: Record<string, string> },
  artifacts: ReadonlyMap<string, string>,
): ArchiveManifest {
  const files: Record<string, string> = { ...baseline.files }
  for (const [rel, text] of artifacts) {
    if (files[rel] === undefined) files[rel] = sha256Text(text)
  }
  return { version: ARCHIVE_MANIFEST_VERSION, files }
}
