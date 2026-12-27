/**
 * 有界追加日志（2026-10-28 数据设计硬化二轮）：client-errors 与 upgrade log 共用。
 * 超过上限把当前文件轮转为 `.1`（只留一份备份），再追加；轮转失败不挡本次写入。
 */
import { ensureCompanyDir } from '../run-bundle/company-root.ts'
import { RUN_BUNDLE_DIR } from '../../lib/shared/run-bundle-paths.ts'
import { warnUnlessMissingFile } from '../../lib/shared/error-message.ts'
import { closeSync, constants, lstatSync, mkdirSync, openSync, renameSync, unlinkSync, writeSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'

/** 默认单文件上限 256 KiB。 */
export const DEFAULT_LOG_MAX_BYTES = 256 * 1024

/** `appendRotatingLine` 可注入的最小 `lstatSync` 返回面。 */
export interface RotatingLogStat {
  isSymbolicLink(): boolean
  isDirectory(): boolean
  isFile(): boolean
  readonly size: number
}

/**
 * 追加一行；超过上限先轮转 `.1`。
 * 拒写软链叶文件（BUG-1077，用 O_NOFOLLOW 原子防 TOCTOU），并发轮转 ENOENT 不抛未捕获异常。
 * @param path - 日志绝对路径。
 * @param line - 一行文本（调用方自己带换行）。
 * @param maxBytes - 上限（测试可注入）。
 */
export function appendRotatingLine(
  path: string,
  line: string,
  maxBytes: number = DEFAULT_LOG_MAX_BYTES,
  ops?: {
    readonly lstatSync?: (target: string) => RotatingLogStat
    readonly renameSync?: (from: string, to: string) => void
  },
): void {
  const stat = ops?.lstatSync ?? lstatSync
  const rename = ops?.renameSync ?? renameSync
  const marker = `${sep}${RUN_BUNDLE_DIR}${sep}`
  const index = path.lastIndexOf(marker)
  if (index >= 0) {
    const workspace = path.slice(0, index)
    ensureCompanyDir(workspace, relative(join(workspace, RUN_BUNDLE_DIR), dirname(path)), { create: true })
  } else {
    // BUG-1077：非 .dsh-company 路径（如 <DSH_HOME>/logs/*.log）同样拒写软链父目录（不误伤 /var -> /private/var 系统别名）。
    const parentDir = dirname(path)
    try {
      const parentInfo = stat(parentDir)
      if (parentInfo.isSymbolicLink() || !parentInfo.isDirectory()) {
        throw new Error(`refusing to append rotating log inside unsafe directory: ${parentDir}`)
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    mkdirSync(parentDir, { recursive: true })
    const createdInfo = stat(parentDir)
    if (createdInfo.isSymbolicLink() || !createdInfo.isDirectory()) {
      throw new Error(`refusing to append rotating log inside unsafe directory: ${parentDir}`)
    }
  }
  let size = 0
  try {
    const info = stat(path)
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new Error(`refusing to append rotating log to unsafe target: ${path}`)
    }
    size = info.size
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  if (size >= maxBytes) {
    let canRotate = true
    let backupIsSymlink = false
    try {
      const backupInfo = stat(`${path}.1`)
      if (backupInfo.isSymbolicLink()) backupIsSymlink = true
      else if (!backupInfo.isFile()) canRotate = false
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') canRotate = false
    }
    if (canRotate && backupIsSymlink) {
      // BUG-1161：`.1` 是软链 → 先 unlink 链接本身（不跟随目标），再 rename，仍按 maxBytes 轮转且不写穿目标。
      try {
        unlinkSync(`${path}.1`)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') canRotate = false
      }
    }
    if (canRotate) {
      try {
        rename(path, `${path}.1`)
      } catch (error: unknown) {
        // intentional-fallback: 轮转失败（含并发 ENOENT）不挡本次写入；下一轮再试。
        warnUnlessMissingFile('company-pack:log rotation', error, (msg) => { process.stderr.write(`${msg}\n`) })
      }
    }
  }
  const fd = openSync(path, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW, 0o600)
  try {
    writeSync(fd, line, undefined, 'utf8')
  } finally {
    closeSync(fd)
  }
}
