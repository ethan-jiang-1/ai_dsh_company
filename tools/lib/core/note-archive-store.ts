// 归档封存的**盘面读取**：走查归档件、读 HEAD 基线清单。
//
// 为什么单列一个模块：`tools/repo/notes-seal.ts`（operate 面）与 `checks/gates/notes-archive-seal.ts`
// （judge 面）都要走查归档件，而 operate 不得依赖 judge（tests/repo/structure/face-boundaries 硬守）。
// 本仓 tools/lib 必须保持 keyless 纯逻辑（tests/repo/structure/layering 硬守）⇒ **git 基线读取住 tools/drivers/note-archive-git.ts**：
// operate 与 judge 共用驱动层按需 spawn git，tools/lib 只持盘面遍历。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { walkAgentNoteTree } from './agent-note-tree.ts'
import { ARCHIVE_MANIFEST_REL } from './note-archive.ts'

/**
 * 盘上归档件（相对 `notes/archived/`）：class/file.md → 全文。含 `.json` 伴生件。
 */
export function collectArchiveArtifacts(root: string): Map<string, string> {
  const { notes, companions } = walkAgentNoteTree(root)
  const artifacts = new Map<string, string>()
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
export function hasArchiveManifest(root: string): boolean {
  return existsSync(join(root, ARCHIVE_MANIFEST_REL))
}
