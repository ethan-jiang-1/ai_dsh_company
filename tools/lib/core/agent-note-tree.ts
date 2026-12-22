// Agent Note 树的**唯一结构真源**（2026-11-30 对齐 vendor/dsh scripts/agent-note-tree.ts）。
//
// 两条轴都编码在路径里：`{lifecycle}/{class}/yyyy-mm-dd-topic-title.md`。lifecycle 与 class 都是闭集：
// 未登记的目录不容纳 Note——否则文件对走查不可见（vendor 用三条 `structure:` 报错专门防这个）。
// 本模块只做发现与形状判定，不判内容；`notes-format` 管头部与骨架，`notes-archive-seal` 管封存。
import { existsSync, lstatSync, readdirSync, statSync, type Stats } from 'node:fs'
import { join, relative, sep } from 'node:path'

/** 活跃 lifecycle 闭集（archived 单独处理：它只收已交付件）。 */
export const AGENT_NOTE_LIFECYCLES = ['proposed', 'implemented', 'rejected']
/** 归档目录名。 */
export const AGENT_NOTE_ARCHIVE = 'archived'
/** class 闭集；新增类 = 同时改这里与 notes/README.md §二。 */
export const AGENT_NOTE_CLASSES = ['feature', 'bug-fix', 'simplification', 'architecture', 'process', 'testing']
/** notes/ 根允许的非 Note 文件。 */
export const AGENT_NOTE_ROOT_FILES = new Set(['README.md', 'AGENTS.md'])
/** 每个 lifecycle 根允许的非 Note 文件。 */
export const AGENT_NOTE_LIFECYCLE_FILES = new Set(['AGENTS.md'])
/** archived/ 根允许的非 Note 文件。 */
export const ARCHIVE_ROOT_FILES = new Set(['AGENTS.md', 'manifest.json'])
/** 活跃 Note `Status:` 行的唯一语法真源（供 `notes-format` 与 `notes-audit` 同源复用）。 */
export const AGENT_NOTE_STATUS_GRAMMAR = {
  proposed: /^Status: proposed$/,
  implemented: /^Status: implemented$/,
  rejected: /^Status: rejected — \S.*$/,
}
/** 文件名 = 全日期 + 小写 slug；点号留给版本号。 */
export const NOTE_FILE = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9._-]*\.md$/
/** class 目录里允许的机器证据伴生件（如升 pin 人审 JSON）；与 Note 同目录、同封存规则。 */
export const NOTE_COMPANION_FILE = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9._-]*\.json$/

const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

const lstatOrNull = (path: string): Stats | null => {
  try {
    return lstatSync(path)
  } catch {
    return null
  }
}

/**
 * `YYYY-MM-DD` 且是真实日历日期（与 `packages/company-pack/src/lib/docs/prd-check.ts` 同口径；tools/ 分层不反引 pack/src/lib）。
 */
export function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export interface AgentNote {
  lifecycle: string
  cls: string
  archived: boolean
  file: string
  rel: string
  date: string
}

/**
 * 走查 notes/ 树并返回合法 Note 与结构违规（一个违规一条错误串）。
 */
export function walkAgentNoteTree(root: string): { notes: AgentNote[]; companions: string[]; errors: string[] } {
  const notes: AgentNote[] = []
  const companions: string[] = []
  const errors: string[] = []
  const noteRoot = join(root, 'notes')
  if (!isDirectory(noteRoot)) {
    return { notes, companions, errors: ['structure: notes/ 不在盘上——目录树即清单，根不许消失'] }
  }
  const lifecycles = new Set([...AGENT_NOTE_LIFECYCLES, AGENT_NOTE_ARCHIVE])
  for (const entry of readdirSync(noteRoot, { withFileTypes: true })) {
    if (entry.name === 'INDEX.md') {
      errors.push('structure: INDEX.md — 禁止集中索引；浏览 lifecycle/class 树或全文检索')
      continue
    }
    if (entry.isFile()) {
      if (!AGENT_NOTE_ROOT_FILES.has(entry.name)) {
        errors.push(`structure: notes/${entry.name} — 根目录只允许 README.md / AGENTS.md`)
      }
      continue
    }
    if (!entry.isDirectory()) {
      errors.push(`structure: notes/${entry.name} — 只允许普通文件与 lifecycle 目录`)
      continue
    }
    if (!lifecycles.has(entry.name)) {
      errors.push(`structure: notes/${entry.name}/ — 未知 lifecycle 目录（允许：${AGENT_NOTE_LIFECYCLES.join('、')}、${AGENT_NOTE_ARCHIVE}）`)
    }
  }
  for (const lifecycle of [...AGENT_NOTE_LIFECYCLES, AGENT_NOTE_ARCHIVE]) {
    const lifecycleDir = join(noteRoot, lifecycle)
    if (!isDirectory(lifecycleDir)) continue
    const archived = lifecycle === AGENT_NOTE_ARCHIVE
    const rootFiles = archived ? ARCHIVE_ROOT_FILES : AGENT_NOTE_LIFECYCLE_FILES
    for (const entry of readdirSync(lifecycleDir, { withFileTypes: true })) {
      const relPath = `${lifecycle}/${entry.name}`
      if (entry.isFile()) {
        if (entry.name === 'INDEX.md') {
          errors.push(`structure: notes/${relPath} — 禁止集中索引`)
        } else if (!rootFiles.has(entry.name)) {
          errors.push(`structure: notes/${relPath} — ${lifecycle}/ 根只允许 ${[...rootFiles].join(' / ')}`)
        }
        continue
      }
      if (!entry.isDirectory()) {
        errors.push(`structure: notes/${relPath} — 只允许普通文件与 class 目录`)
        continue
      }
      if (!AGENT_NOTE_CLASSES.includes(entry.name)) {
        errors.push(`structure: notes/${relPath}/ — 未知 class 目录 "${entry.name}"（允许：${AGENT_NOTE_CLASSES.join('、')}）`)
        continue
      }
      for (const child of readdirSync(join(lifecycleDir, entry.name), { withFileTypes: true })) {
        const rel = `${relPath}/${child.name}`
        if (!child.isFile()) {
          errors.push(`structure: notes/${rel} — class 目录下只允许普通文件（不允许嵌套目录）`)
          continue
        }
        const isNote = child.name.endsWith('.md')
        const isCompanion = child.name.endsWith('.json')
        if ((!isNote && !isCompanion) || !(isNote ? NOTE_FILE : NOTE_COMPANION_FILE).test(child.name)) {
          errors.push(`structure: notes/${rel} — 文件名必须是 yyyy-mm-dd-topic.md（机器证据伴生件用同名 .json；全小写 slug）`)
          continue
        }
        const date = child.name.slice(0, 10)
        if (!isCalendarDate(date)) {
          errors.push(`structure: notes/${rel} — 文件名日期不是真实日历日期`)
          continue
        }
        if (isCompanion) {
          companions.push(`notes/${rel}`)
          continue
        }
        notes.push({
          lifecycle,
          cls: entry.name,
          archived,
          file: `notes/${rel}`,
          rel,
          date,
        })
      }
    }
  }
  return { notes, companions, errors }
}

/**
 * 同一棵树上任一层出现 `INDEX.md` 都由 walkAgentNoteTree 报红；这里只留一个稳定谓词给测试。
 * @param {string} root 仓库根。
 * @returns {boolean} 是否存在集中索引文件。
 */
export function hasIndexFile(root: string): boolean {
  const noteRoot = join(root, 'notes')
  if (!existsSync(noteRoot)) return false
  return lstatOrNull(join(noteRoot, 'INDEX.md')) !== null
}

/** 相对仓库根的 POSIX 路径（Windows 反斜杠归一）。 */
export function toPosixPath(root: string, abs: string): string {
  return relative(root, abs).split(sep).join('/')
}
