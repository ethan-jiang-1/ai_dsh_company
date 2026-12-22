import { readFileInsideState } from '../../../packages/company-pack/src/host/fs/safe-file.ts'
import { chmodSync } from 'node:fs'
/**
 * workspace 可写目录里「可读普通文件」的判据（2026-11-15，src↔tests 目录对齐卡：host 例外清零）。
 *
 * 判据五态：`missing` / `symlink` / `not-file` / `outside` / `null`（= 可读普通文件）；
 * `isInside` 走 realpath，root 自身算内；`readTextInside` 对任一坏形状返回 undefined。
 * 为什么这条 spec 住 `tests/host/fs/`：`safe-file.ts` 被 ledger / run-bundle / commands 三组消费，
 * 搬家会制造跨组反向边；给它一个同名测试目录，才是「改 src/host/fs → 去 tests/host/fs 找证据」。
 * 不证明：TOCTOU（判据与读之间文件被换走），窗口由调用方自己收。
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  isInside,
  isPlainFileInside,
  listPlainTextFilesInside,
  plainDirectoryProblem,
  plainFileProblem,
  readTextInside,
  removeTextInside,
  writeTextInside,
} from '../../../packages/company-pack/src/host/fs/safe-file.ts'

const made: string[] = []
const temp = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  made.push(dir)
  return dir
}
afterEach(() => {
  while (made.length > 0) rmSync(made.pop()!, { recursive: true, force: true })
})

describe('可读普通文件判据', () => {
  it('root 内的普通文件 = null，且可读', () => {
    const root = temp('safe-file-')
    const file = join(root, 'final.md')
    writeFileSync(file, '# ok')
    expect(plainFileProblem(root, file)).toBeNull()
    expect(isPlainFileInside(root, file)).toBe(true)
    expect(readTextInside(root, file)).toBe('# ok')
    expect(isInside(root, join(root, '..'))).toBe(false)
  })

  it('缺失标 missing（调用方当「没有」而不是坏形状）', () => {
    const root = temp('safe-file-')
    expect(plainFileProblem(root, join(root, 'nope.md'))).toBe('missing')
    expect(readTextInside(root, join(root, 'nope.md'))).toBeUndefined()
  })

  it('目录标 not-file', () => {
    const root = temp('safe-file-')
    mkdirSync(join(root, 'drafts'))
    expect(plainFileProblem(root, join(root, 'drafts'))).toBe('not-file')
  })

  it('symlink 一律标 symlink——即使它指向 root 内的真文件', () => {
    const root = temp('safe-file-')
    const real = join(root, 'real.md')
    writeFileSync(real, 'x')
    const inside = join(root, 'inside-link.md')
    symlinkSync(real, inside)
    const outsideLink = join(root, 'outside-link.md')
    symlinkSync(join(temp('safe-file-out-'), 'secret.md'), outsideLink)
    expect(plainFileProblem(root, inside)).toBe('symlink')
    expect(plainFileProblem(root, outsideLink)).toBe('symlink')
    expect(readTextInside(root, inside)).toBeUndefined()
  })

  it('root 外的普通文件标 outside', () => {
    const root = temp('safe-file-')
    const outside = join(temp('safe-file-out-'), 'outside.md')
    writeFileSync(outside, 'secret')
    expect(isInside(root, outside)).toBe(false)
    expect(plainFileProblem(root, outside)).toBe('outside')
    expect(readTextInside(root, outside)).toBeUndefined()
  })
})

describe('可读目录判据', () => {
  it('普通目录 = null；missing / not-directory / symlink / outside 四态可区分', () => {
    const root = temp('safe-dir-')
    const dir = join(root, 'dir')
    mkdirSync(dir)
    expect(plainDirectoryProblem(root, dir)).toBeNull()
    expect(plainDirectoryProblem(root, join(root, 'missing'))).toBe('missing')

    const file = join(root, 'file.txt')
    writeFileSync(file, 'x')
    expect(plainDirectoryProblem(root, file)).toBe('not-directory')

    const link = join(root, 'dir-link')
    symlinkSync(dir, link)
    expect(plainDirectoryProblem(root, link)).toBe('symlink')

    expect(plainDirectoryProblem(root, temp('safe-dir-out-'))).toBe('outside')
  })
})

describe('S2 safe plain-text list/write', () => {
  it('lists only regular non-symlink files and writes only inside non-symlink ancestors', () => {
    const root = temp('safe-sync-')
    mkdirSync(join(root, 'a'), { recursive: true })
    writeFileSync(join(root, 'a', 'file.md'), 'ok')
    writeFileSync(join(root, 'outside.md'), 'outside')
    symlinkSync(join(root, 'outside.md'), join(root, 'a', 'link.md'))
    expect(listPlainTextFilesInside(root, join(root, 'a')).map(file => file.path)).toEqual(['a/file.md'])
    expect(writeTextInside(root, join(root, 'a', 'new.md'), 'new')).toBe(true)
    expect(readFileSync(join(root, 'a', 'new.md'), 'utf8')).toBe('new')
    expect(writeTextInside(root, join(root, 'a', 'link.md'), 'bad')).toBe(false)
    const outside = temp('safe-sync-out-')
    expect(writeTextInside(root, join(outside, 'escape.md'), 'bad')).toBe(false)
    mkdirSync(join(outside, 'target'))
    symlinkSync(join(outside, 'target'), join(root, 'a', 'linked-dir'))
    expect(writeTextInside(root, join(root, 'a', 'linked-dir', 'x.md'), 'bad')).toBe(false)
  })
})

// 负例留证 2026-12-09：BUG-664。`readFileInsideState` 的 reasonZh/reasonEn 原来直接拼 `path` 与原始 errno 消息，
// 而 /req、/prd、/delivery 把这段文案原样当回执 ⇒ 用户可见主机绝对路径。收敛成相对位置 + errno 码后绿。
describe('BUG-664：safe-file 的不安全/不可读文案不含主机路径', () => {
  it('BUG-664：symlink/越界/不可读三类文案都不回显绝对路径', () => {
    const home = mkdtempSync(join(tmpdir(), 'safe-file-664-'))
    try {
      const root = join(home, '.dsh-company')
      mkdirSync(join(root, 'kb'), { recursive: true })
      const outside = join(home, 'outside.md')
      writeFileSync(outside, 'x')
      // symlink 指向 root 外
      const link = join(root, 'kb', 'link.md')
      symlinkSync(outside, link)
      const unsafe = readFileInsideState(root, link)
      expect(unsafe.kind).toBe('unsafe')
      if (unsafe.kind !== 'unsafe') return
      expect(unsafe.reasonZh).toContain('symlink')
      expect(unsafe.reasonZh).not.toContain(home)
      expect(unsafe.reasonEn).not.toContain(home)
      // 越界
      const beyond = readFileInsideState(root, outside)
      expect(beyond.kind).toBe('unsafe')
      if (beyond.kind === 'unsafe') expect(beyond.reasonZh).not.toContain(home)
      // 不可读：普通文件但权限 0
      const plain = join(root, 'kb', 'plain.md')
      writeFileSync(plain, 'x')
      chmodSync(plain, 0o000)
      try {
        const unreadable = readFileInsideState(root, plain)
        if (unreadable.kind === 'unsafe') {
          expect(unreadable.reasonZh).toContain('文件不可读')
          expect(unreadable.reasonZh).not.toContain(home)
          expect(unreadable.reasonZh).not.toContain('EACCES: permission denied')
        }
      } finally {
        chmodSync(plain, 0o644)
      }
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-09：BUG-666（覆盖回归）。`displayPath` 的两个分支（根带尾分隔符 / 目标是非普通文件的目录）
// 与 label 的 not-file 分支缺用例——它们正是 BUG-664 去路径改动的验收面。
describe('BUG-666：safe-file 的 not-file 与尾分隔符分支', () => {
  it('BUG-666：目录目标走 not-file 文案；root 带尾斜杠也能给出相对位置', () => {
    const home = mkdtempSync(join(tmpdir(), 'safe-file-666-'))
    try {
      const root = join(home, '.dsh-company')
      const sub = join(root, 'kb', 'dir-target')
      mkdirSync(sub, { recursive: true })
      const asDir = readFileInsideState(root, sub)
      expect(asDir.kind).toBe('unsafe')
      if (asDir.kind === 'unsafe') {
        expect(asDir.reasonZh).toContain('非普通文件')
        expect(asDir.reasonZh).not.toContain(home)
      }
      // root 带尾分隔符
      const file = join(root, 'kb', 'plain2.md')
      writeFileSync(file, 'x')
      const withTrailing = readFileInsideState(`${root}/`, file)
      expect(withTrailing.kind).toBe('text')
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })
})

describe('safe-file list/write 边界', () => {
  it('listPlainTextFilesInside returns [] when readdir fails (file path as dir)', () => {
    const root = temp('safe-file-list-')
    const file = join(root, 'not-a-dir.txt')
    writeFileSync(file, 'x')
    expect(listPlainTextFilesInside(root, file)).toEqual([])
  })

  it('writeTextInside returns false when writing throws', () => {
    const root = temp('safe-file-write-')
    expect(writeTextInside(root, join(root, 'bad\u0000name.txt'), 'x')).toBe(false)
    expect(writeTextInside(root, join(root, '..', 'escape.txt'), 'x')).toBe(false)
  })
})


// 负例留证 2026-12-21：BUG-836 —— `hasSymlinkBetween` 先词法 `resolve()` 并漏检 list 根软链
//   ⇒ `<root>/sub/../escaped.txt` 可写到 root 外、软链 root 仍被枚举；改为按原始路径逐段 lstat 后绿。
describe('BUG-836：软链后 .. 不逃出 root，软链 root 不枚举', () => {
  it('BUG-836：raw sub/../escaped.txt 被拒绝，且 symlink root 枚举为空', () => {
    const base = temp('safe-file-836-')
    const root = join(base, 'root')
    const outside = join(base, 'outside')
    const nested = join(outside, 'nested')
    mkdirSync(root)
    mkdirSync(nested, { recursive: true })
    symlinkSync(nested, join(root, 'sub'))
    expect(writeTextInside(root, `${root}/sub/../escaped.txt`, 'pwn')).toBe(false)
    expect(readFileInsideState(root, `${root}/sub/../escaped.txt`).kind).not.toBe('text')
    expect(() => readFileSync(join(outside, 'escaped.txt'))).toThrow()

    mkdirSync(join(outside, '.dsh-company', 'kb'), { recursive: true })
    writeFileSync(join(outside, '.dsh-company', 'kb', 'secret.md'), 'secret')
    const linkRoot = join(base, 'link-ws')
    symlinkSync(outside, linkRoot)
    expect(listPlainTextFilesInside(linkRoot, join(linkRoot, '.dsh-company'))).toEqual([])
  })
})

// 负例留证 2026-12-22：BUG-945 —— isInside 用 rel.startsWith('..')，界内 ..notes.md 被误判 outside。
describe('BUG-945：界内 .. 前缀名字不被误判越界', () => {
  it('BUG-945：..notes.md / ..data 在工作区内可读可写可删，../x 仍拒', () => {
    const root = temp('safe-file-945-')
    const odd = join(root, '..notes.md')
    writeFileSync(odd, 'x')
    expect(isInside(root, odd)).toBe(true)
    expect(readTextInside(root, odd)).toBe('x')
    expect(writeTextInside(root, odd, 'y')).toBe(true)
    expect(readTextInside(root, odd)).toBe('y')
    expect(removeTextInside(root, odd)).toBe(true)
    mkdirSync(join(root, '..data'), { recursive: true })
    expect(isInside(root, join(root, '..data'))).toBe(true)
    expect(isInside(root, join(root, '..', 'outside.md'))).toBe(false)
  })
})

// 负例留证 2026-12-22：BUG-964 —— 父目录 EACCES 时 lstatSync 抛错被折叠成 missing，导致 hub-docs 误推墓碑。
describe('BUG-964：非 ENOENT 的 lstatSync 错误不折叠为 missing', () => {
  it('BUG-964：父目录无检索权限（chmod 000）时 plainFileProblem 与 readFileInsideState 不返回 missing', () => {
    if (process.getuid?.() === 0) return
    const root = temp('safe-file-964-')
    const parent = join(root, 'locked')
    const file = join(parent, 'doc.md')
    mkdirSync(parent, { recursive: true })
    writeFileSync(file, 'keep')
    chmodSync(parent, 0o000)
    try {
      expect(plainFileProblem(root, file)).not.toBe('missing')
      expect(readFileInsideState(root, file).kind).toBe('unsafe')
    } finally {
      chmodSync(parent, 0o755)
    }
  })
})
