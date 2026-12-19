/**
 * Online single-file snapshot of the dev/S4 Hub's node:sqlite database.
 * Uses node:sqlite's native backup() so WAL contents are included without
 * copying -wal/-shm by hand. Pure helper (no process/CLI).
 */
import { existsSync } from 'node:fs'
import { backup, DatabaseSync } from 'node:sqlite'

export async function backupHubDatabase(sourcePath: string, destinationPath: string): Promise<void> {
  if (!existsSync(sourcePath)) throw new Error(`hub backup: source database not found: ${sourcePath}`)
  const source = new DatabaseSync(sourcePath)
  try {
    await backup(source, destinationPath)
  } finally {
    source.close()
  }
}
