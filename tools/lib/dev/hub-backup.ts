/**
 * Online single-file snapshot of the dev/S4 Hub's node:sqlite database.
 * Uses read-only WAL backup() with busy timeout, pre-created 0600 temp file,
 * and atomic rename so live writes never fail with SQLITE_BUSY or leak 0644/partial files (BUG-830).
 */
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'

export async function backupHubDatabase(sourcePath: string, destinationPath: string): Promise<void> {
  if (!existsSync(sourcePath)) throw new Error(`hub backup: source database not found: ${sourcePath}`)
  const dir = dirname(destinationPath)
  mkdirSync(dir, { recursive: true })
  const tmpPath = join(dir, `.${basename(destinationPath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`)
  const source = new DatabaseSync(sourcePath, { readOnly: true, timeout: 5000 })
  try {
    writeFileSync(tmpPath, '', { flag: 'wx', mode: 0o600 })
    chmodSync(tmpPath, 0o600)
    await backup(source, tmpPath)
    chmodSync(tmpPath, 0o600)
    renameSync(tmpPath, destinationPath)
    chmodSync(destinationPath, 0o600)
  } catch (error) {
    rmSync(tmpPath, { force: true })
    rmSync(`${tmpPath}-wal`, { force: true })
    rmSync(`${tmpPath}-shm`, { force: true })
    rmSync(`${tmpPath}-journal`, { force: true })
    throw error
  } finally {
    source.close()
  }
}
