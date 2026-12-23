// 负例留证 2026-12-23：writeHostAtomic 非 ENOENT 清理失败必须经 onCleanupError / cleanupError 暴露，
// 且回调抛错或主错误不可扩展时不得掩盖主写/重命名错误。
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { writeHostAtomic } from '../../../packages/company-pack/src/host/fs/safe-file.ts'

const dirs: string[] = []
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

describe('writeHostAtomic non-ENOENT cleanup reporting', () => {
  it('surfaces non-ENOENT temp unlink failures via onCleanupError and error.cleanupError without masking primary error', () => {
    const root = mkdtempSync(join(tmpdir(), 'safe-atomic-'))
    dirs.push(root)
    const primary = Object.assign(new Error('disk full'), { code: 'ENOSPC' })
    const cleanup = Object.assign(new Error('permission denied'), { code: 'EACCES' })
    const seen: { error: unknown; tempPath: string }[] = []

    let caught: unknown
    try {
      writeHostAtomic(join(root, 'target.json'), '{"ok":true}\n', {
        onCleanupError: (error, tempPath) => { seen.push({ error, tempPath }) },
        ops: {
          renameSync: () => { throw primary },
          unlinkSync: () => { throw cleanup },
        },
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
    const seen: unknown[] = []

    let caught: unknown
    try {
      writeHostAtomic(join(root, 'target.json'), '{"ok":true}\n', {
        onCleanupError: (error) => { seen.push(error) },
        ops: {
          renameSync: () => { throw primary },
          unlinkSync: () => { throw missing },
        },
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBe(primary)
    expect((caught as { readonly cleanupError?: unknown }).cleanupError).toBeUndefined()
    expect(seen).toHaveLength(0)
  })

  it('rethrows the primary error even if onCleanupError throws or primary error is frozen', () => {
    const root = mkdtempSync(join(tmpdir(), 'safe-atomic-'))
    dirs.push(root)
    const primary = Object.freeze(Object.assign(new Error('frozen primary'), { code: 'ENOSPC' }))
    const cleanup = Object.assign(new Error('unlink EACCES'), { code: 'EACCES' })

    let caught: unknown
    try {
      writeHostAtomic(join(root, 'target.json'), '{"ok":true}\n', {
        onCleanupError: () => { throw new Error('callback boom') },
        ops: {
          renameSync: () => { throw primary },
          unlinkSync: () => { throw cleanup },
        },
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBe(primary)
  })

  it('rethrows the primary error when cleanupError is read-only on the Error prototype', () => {
    const root = mkdtempSync(join(tmpdir(), 'safe-atomic-'))
    dirs.push(root)
    class ProtoReadOnlyError extends Error {}
    Object.defineProperty(ProtoReadOnlyError.prototype, 'cleanupError', {
      value: 'readonly',
      writable: false,
      configurable: false,
    })
    const primary = new ProtoReadOnlyError('proto primary')
    const cleanup = Object.assign(new Error('unlink EACCES'), { code: 'EACCES' })

    let caught: unknown
    try {
      writeHostAtomic(join(root, 'target.json'), '{"ok":true}\n', {
        ops: {
          renameSync: () => { throw primary },
          unlinkSync: () => { throw cleanup },
        },
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBe(primary)
  })
})
