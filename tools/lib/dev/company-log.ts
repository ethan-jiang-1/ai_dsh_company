import { createWriteStream, mkdirSync, type WriteStream } from 'node:fs'
import { join } from 'node:path'

/**
 * BUG-876：打开 dev company 的启动日志流。`createWriteStream` 是异步 open（下一 tick 才建文件），
 * 不能在返回后立刻 `chmodSync(path)`（新建文件必 ENOENT）。`mode: 0o600` 落盘即可。
 */
export function openCompanyLogStream(
  logDir: string,
  stamp: string,
): { readonly logPath: string; readonly logStream: WriteStream } {
  mkdirSync(logDir, { recursive: true })
  const logPath = join(logDir, `company-${stamp}.log`)
  const logStream = createWriteStream(logPath, { flags: 'a', mode: 0o600 })
  return { logPath, logStream }
}
