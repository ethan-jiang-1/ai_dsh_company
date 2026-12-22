import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { pinTransaction } from '../../../tools/lib/release/pin-transaction.ts'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    chmodSync(dir, 0o755)
    rmSync(dir, { recursive: true, force: true })
  }
})

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'pin-transaction-cov-'))
  dirs.push(dir)
  const metadata = join(dir, 'package.json')
  const lock = join(dir, 'lock.yaml')
  const unrelated = join(dir, 'user.txt')
  writeFileSync(metadata, 'old metadata\n')
  writeFileSync(lock, 'old lock\n')
  writeFileSync(unrelated, 'user work\n')
  return { dir, metadata, lock, unrelated }
}

// 覆盖率补测 2026-12-22：observe 未登记路径、发布临时件失败清理、回滚时已回退的 continue 分支。
describe('pin transaction 补测：异常路径与回滚边界', () => {
  it('observe 未登记路径 fail-loud，元数据不动且仍走 rollback', async () => {
    const paths = fixture()
    let rolled = false
    await expect(pinTransaction({
      updates: [{ path: paths.metadata, content: 'candidate metadata\n' }],
      observedPaths: [paths.lock],
      validate: async ({ observe }) => { observe(paths.unrelated) },
      verify: async () => {},
      rollback: async () => { rolled = true },
    })).rejects.toThrow('unowned observed path')
    expect(readFileSync(paths.metadata, 'utf8')).toBe('old metadata\n')
    expect(readFileSync(paths.lock, 'utf8')).toBe('old lock\n')
    expect(rolled).toBe(true)
  })

  it('发布临时件写入失败时清理临时件、保留旧字节并走 rollback', async () => {
    const paths = fixture()
    let rolled = false
    try {
      await expect(pinTransaction({
        updates: [{ path: paths.metadata, content: 'candidate metadata\n' }],
        observedPaths: [],
        validate: async () => { chmodSync(paths.dir, 0o555) },
        verify: async () => {},
        rollback: async () => { rolled = true },
      })).rejects.toThrow()
      expect(readFileSync(paths.metadata, 'utf8')).toBe('old metadata\n')
      expect(readdirSync(paths.dir).filter(name => name.includes('.pin-tmp-'))).toEqual([])
      expect(rolled).toBe(true)
    } finally {
      chmodSync(paths.dir, 0o755)
    }
  })

  it('verify 前已被外部还原到 before 时回滚直接跳过恢复，不误报并发冲突', async () => {
    const paths = fixture()
    let rolled = false
    await expect(pinTransaction({
      updates: [{ path: paths.metadata, content: 'candidate metadata\n' }],
      observedPaths: [paths.lock],
      validate: async ({ observe }) => {
        writeFileSync(paths.lock, 'candidate lock\n')
        observe(paths.lock)
      },
      verify: async () => {
        writeFileSync(paths.metadata, 'old metadata\n')
        writeFileSync(paths.lock, 'old lock\n')
        throw new Error('verify failed after external revert')
      },
      rollback: async () => { rolled = true },
    })).rejects.toThrow('verify failed after external revert')
    expect(readFileSync(paths.metadata, 'utf8')).toBe('old metadata\n')
    expect(readFileSync(paths.lock, 'utf8')).toBe('old lock\n')
    expect(rolled).toBe(true)
  })
})
