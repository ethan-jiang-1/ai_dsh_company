#!/usr/bin/env node
// 状态：常驻
// Resolve a current or frozen evidence reference; print its canonical path without reading or writing evidence.
// Usage: tsx tools/repo/snapshot-path.ts snapshots/replay/foundation-workspace/replay/raw/lead.jsonl
import { existsSync } from 'node:fs'
import { repositoryRoot, snapshotReference } from '../lib/core/repository-layout.ts'

const reference = process.argv[2] ?? ''
try {
  if (process.argv.length !== 3) throw new Error('Usage: snapshot-path.ts <scene or snapshots/path>')
  const targetPath = snapshotReference(repositoryRoot, reference)
  if (!existsSync(targetPath)) throw new Error(`Evidence target not found: ${targetPath}`)
  console.log(targetPath)
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
