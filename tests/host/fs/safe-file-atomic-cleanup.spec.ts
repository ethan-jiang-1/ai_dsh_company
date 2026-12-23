import { afterEach, describe, expect, it, vi } from 'vitest'

const mockState = vi.hoisted(() => ({
  renameError: null as Error | null,
  unlinkError: null as Error | null,
}))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    renameSync: (...args: Parameters<typeof actual.renameSync>) => {
      if (mockState.renameError !== null) throw mockState.renameError
      actual.renameSync(...args)
    },
    unlinkSync: (...args: Parameters<typeof actual.unlinkSync>) => {
      if (mockState.unlinkError !== null) throw mockState.unlinkError
      actual.unlinkSync(...args)
    },
  }
})

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeHostAtomic } from '../../../packages/company-pack/src/host/fs/safe-file.ts'

const dirs: string[] = []
afterEach(() => {
  mockState.renameError = null
  mockState.unlinkError = null
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

describe('writeHostAtomic non-ENOENT cleanup reporting', () => {
  it('surfaces non-ENOENT temp unlink failures via onCleanupError and error.cleanupError without masking primary error', () => {
    const root = mkdtempSync(join(tmpdir(), 'safe-atomic-'))
    dirs.push(root)
    const primary = Object.assign(new Error('disk full'), { code: 'ENOSPC' })
    const cleanup = Object.assign(new Error('permission denied'), { code: 'EACCES' })
    mockState.renameError = primary
    mockState.unlinkError = cleanup
    const seen: { error: unknown; tempPath: string }[] = []

    let caught: unknown
    try {
      writeHostAtomic(join(root, 'target.json'), '{"ok":true}\n', {
        onCleanupError: (error, tempPath) => { seen.push({ error, tempPath }) },
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBe(primary)
    expect((caught as { readonly code?: string; readonly cleanupError?: unknown }).code).toBe('ENOSPC')
    expect((caught as { readonly cleanupError?: unknown }).cleanupError).toBe(cleanup)
    expect(seen).toHaveLength(1)
    expect(seen[0]?.error).toBe(cleanup)
    expect(seen[0]?.tempPath).toContain('.tmp')
  })

  it('ignores ENOENT during temp cleanup after a primary rename failure', () => {
    const root = mkdtempSync(join(tmpdir(), 'safe-atomic-'))
    dirs.push(root)
    const primary = Object.assign(new Error('rename failed'), { code: 'EIO' })
    const missing = Object.assign(new Error('missing'), { code: 'ENOENT' })
    mockState.renameError = primary
    mockState.unlinkError = missing
    const seen: unknown[] = []

    let caught: unknown
    try {
      writeHostAtomic(join(root, 'target.json'), '{"ok":true}\n', {
        onCleanupError: (error) => { seen.push(error) },
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBe(primary)
    expect((caught as { readonly cleanupError?: unknown }).cleanupError).toBeUndefined()
    expect(seen).toHaveLength(0)
  })
})
