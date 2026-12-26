import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, realpathSync, renameSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { ARCHIVE_MANIFEST_REL, parseArchiveManifest, type ArchiveManifest } from '../lib/core/note-archive.ts'

/**
 * 从当前仓库 HEAD 读取已提交的归档封存清单，供写入端与门禁端校验 append-only 约定。
 * @param root - 仓库根目录
 * @param rejectAction - 读不出 HEAD 清单时的 fail-closed 报错动作描述
 * @returns 解析后的 HEAD 清单；非对应仓库根目录时返回 null
 */
export function readGitArchiveBaseline(root: string, rejectAction: string): ArchiveManifest | null {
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
  // 清单在 HEAD 里不存在 = 首次封存（只有这一种「空基线」合法）。
  if (listed.stdout.trim() === '') return { version: 1, files: {} }
  const show = spawnSync('git', ['show', `HEAD:${ARCHIVE_MANIFEST_REL}`], { cwd: root, encoding: 'utf8' })
  if (show.error !== undefined) throw show.error
  if (show.status !== 0) throw new Error(`HEAD 里有清单但读不出内容——append-only 无法确认，${rejectAction}`)
  return parseArchiveManifest(show.stdout)
}

/** Move a file or directory via `git mv` when inside a git repo, falling back to `renameSync`. */
export function moveGitOrRename(root: string, fromAbs: string, toAbs: string): void {
  const absRoot = resolve(root)
  const absFrom = resolve(fromAbs)
  const absTo = resolve(toAbs)
  mkdirSync(dirname(absTo), { recursive: true })
  if (existsSync(join(absRoot, '.git'))) {
    const res = spawnSync('git', ['-C', absRoot, 'mv', absFrom, absTo], { encoding: 'utf8' })
    if (res.status === 0) return
  }
  renameSync(absFrom, absTo)
}
