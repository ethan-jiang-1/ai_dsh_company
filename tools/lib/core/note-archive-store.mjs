// 归档封存的**盘面读取**：走查归档件、读 HEAD 基线清单。
//
// 为什么单列一个模块：`tools/repo/notes-seal.mjs`（operate 面）与 `checks/gates/notes-archive-seal.mjs`
// （judge 面）都要走查归档件，而 operate 不得依赖 judge（tests/repo/structure/face-boundaries 硬守）。
// 本仓 tools/lib 必须保持 keyless 纯逻辑（tests/repo/structure/layering 硬守）⇒ **git 基线读取不进本模块**：
// 两个面各自实现那 12 行（各自允许 spawn git），共享的只有「盘上有哪些件」。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { walkAgentNoteTree } from './agent-note-tree.mjs'
import { ARCHIVE_MANIFEST_REL } from './note-archive.mjs'

/**
 * 盘上归档件（相对 `notes/archived/`）：class/file.md → 全文。含 `.json` 伴生件。
 * @param {string} root checkout 根。
 * @returns {Map<string, string>} 归档件全文。
 */
export function collectArchiveArtifacts(root) {
  const { notes, companions } = walkAgentNoteTree(root)
  const artifacts = new Map()
  const files = [
    ...notes.filter(note => note.archived).map(note => note.file),
    ...companions.filter(file => file.startsWith('notes/archived/')),
  ]
  for (const file of files) {
    artifacts.set(file.slice('notes/archived/'.length), readFileSync(join(root, file), 'utf8'))
  }
  return artifacts
}

/** 清单文件是否在盘上（CLI 用来区分「首次封存」与「manifest 丢失」）。 */
export function hasArchiveManifest(root) {
  return existsSync(join(root, ARCHIVE_MANIFEST_REL))
}
