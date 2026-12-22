/**
 * safe-file 的边角判据（覆盖率补测）。
 *
 * 前一轮只钉了「普通文件/缺失/目录/symlink/越界」的主路径；这里补齐
 * 原始路径里的 `..` 段（必须逐段 lstat 后再按内核语义回退）、目录中间段 symlink、
 * 不可写 host-local 文件、不可读文件在 list 中的跳过、损坏 manifest 的停写，
 * 以及 removeTextInside 对目录/无权限删除的拒绝。全部是「输入 → 可观察状态」的行为断言。
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  listPlainTextFilesInside,
  plainDirectoryProblem,
  plainFileProblem,
  readFileInsideState,
  removeTextInside,
  writeHostLocalText,
  writeTextInside,
} from '../../../packages/company-pack/src/host/fs/safe-file.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'

const made: string[] = []
function temp(prefix = 'safe-file-edges-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  made.push(dir)
  return dir
}
afterEach(() => {
  while (made.length > 0) rmSync(made.pop()!, { recursive: true, force: true })
})

describe('safe-file 的原始路径逐段判据', () => {
  it('含 `..` 的原始路径按内核语义回退，不误判为逃逸', () => {
    const root = temp()
    mkdirSync(join(root, 'sub'))
    writeFileSync(join(root, 'final.md'), '# final\n')
    expect(plainFileProblem(root, `${root}/sub/../final.md`)).toBeNull()
    expect(readFileInsideState(root, `${root}/sub/../final.md`)).toEqual({ kind: 'text', text: '# final\n' })
  })

  it('目录路径的中间段是 symlink → plainDirectoryProblem 报 symlink', () => {
    const root = temp()
    const outside = temp('safe-file-edges-out-')
    mkdirSync(join(outside, 'nested'))
    symlinkSync(outside, join(root, 'linked'))
    expect(plainDirectoryProblem(root, join(root, 'linked', 'nested'))).toBe('symlink')
  })

  it('root 带尾分隔符时，unsafe 回执仍给相对位置（不含主机前缀）', () => {
    const root = temp()
    const real = join(root, 'real.md')
    writeFileSync(real, 'x')
    const link = join(root, 'link.md')
    symlinkSync(real, link)
    const unsafe = readFileInsideState(`${root}/`, link)
    expect(unsafe.kind).toBe('unsafe')
    if (unsafe.kind !== 'unsafe') return
    expect(unsafe.reasonZh).toContain('.dsh-company/link.md')
    expect(unsafe.reasonZh).not.toContain(root)
  })
})

describe('safe-file 的 host-local 读写与列表边界', () => {
  it('writeHostLocalText：父目录不存在返回 false；可写路径写入并返回 true', () => {
    const root = temp()
    expect(writeHostLocalText(join(root, 'missing', 'note.txt'), 'x')).toBe(false)
    const ok = join(root, 'note.txt')
    expect(writeHostLocalText(ok, 'hello')).toBe(true)
    expect(readFileSync(ok, 'utf8')).toBe('hello')
  })

  it('listPlainTextFilesInside 跳过读不了的普通文件，仍列出可读文件', () => {
    const root = temp()
    const locked = join(root, 'locked.md')
    writeFileSync(locked, 'secret')
    writeFileSync(join(root, 'open.md'), 'ok')
    chmodSync(locked, 0o000)
    try {
      expect(listPlainTextFilesInside(root, root).map(file => file.path)).toEqual(['open.md'])
    } finally {
      chmodSync(locked, 0o644)
    }
  })
})

describe('safe-file 的写闸与删除边界', () => {
  it('损坏的 bundle manifest 停写：writeTextInside 拒绝且不落盘', () => {
    const root = temp()
    mkdirSync(join(root, '.dsh-company'), { recursive: true })
    writeFileSync(join(root, RUN_BUNDLE_PATHS.manifest), '{ not json')
    expect(writeTextInside(root, join(root, 'x.md'), 'x')).toBe(false)
    expect(existsSync(join(root, 'x.md'))).toBe(false)
  })

  it('removeTextInside：目录目标不是普通文件 → false，目录保持原位', () => {
    const root = temp()
    mkdirSync(join(root, 'dir'))
    expect(removeTextInside(root, join(root, 'dir'))).toBe(false)
    expect(existsSync(join(root, 'dir'))).toBe(true)
  })

  it('removeTextInside：目录无写权限导致 unlink 失败 → false，文件保持原位', () => {
    const root = temp()
    const dir = join(root, 'locked')
    mkdirSync(dir)
    const file = join(dir, 'note.md')
    writeFileSync(file, 'x')
    chmodSync(dir, 0o555)
    try {
      expect(removeTextInside(root, file)).toBe(false)
      expect(existsSync(file)).toBe(true)
    } finally {
      chmodSync(dir, 0o755)
    }
  })
})
