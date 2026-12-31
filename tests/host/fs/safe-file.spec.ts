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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  isInside,
  isPlainFileInside,
  listPlainTextFilesInside,
  plainDirectoryProblem,
  plainFileProblem,
  readTextInside,
  removeTextInside,
  writeHostLocalText,
  writeTextInside,
} from '../../../packages/company-pack/src/host/fs/safe-file.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'

const made: string[] = []
const temp = (prefix = 'safe-file-edges-'): string => {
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

// ── 以下为原 safe-file-edges.spec.ts 合并（W5 补丁测试并入主 spec）────────────────────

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

// 负例留证 2026-12-23：BUG-1023 & BUG-1024 —— 别名/大小写下 resolveMutableTargetInside 静默失败；
//   listPlainTextFilesInside 放行指向盘内其他目录的 symlink dir。
describe('BUG-1023/1024：别名/大小写写删对齐与 symlink 目录拒枚举', () => {
  it('BUG-1023：root 与 target 经祖先 symlink 别名（如 macOS /var → /private/var）或大小写不同时，writeTextInside/removeTextInside 与 displayPath 均正确处理', () => {
    const base = temp('safe-file-alias-')
    const realBase = join(base, 'Real')
    const aliasBase = join(base, 'alias')
    mkdirSync(join(realBase, 'ws'), { recursive: true })
    symlinkSync(realBase, aliasBase)
    const rootViaAlias = join(aliasBase, 'ws')
    const rootReal = join(realBase, 'ws')
    const target = join(rootReal, 'out.txt')
    expect(writeTextInside(rootViaAlias, target, 'hi')).toBe(true)
    expect(readFileSync(target, 'utf8')).toBe('hi')
    expect(removeTextInside(rootViaAlias, target)).toBe(true)
    expect(existsSync(target)).toBe(false)
    if (process.platform === 'darwin' || process.platform === 'win32') {
      const upperTarget = join(base, 'REAL', 'ws', 'case.txt')
      expect(writeTextInside(rootReal, upperTarget, 'ok')).toBe(true)
      expect(readFileSync(join(rootReal, 'case.txt'), 'utf8')).toBe('ok')
      const link = join(base, 'REAL', 'ws', 'link.md')
      symlinkSync(join(rootReal, 'case.txt'), link)
      const unsafe = readFileInsideState(rootReal, link)
      expect(unsafe.kind).toBe('unsafe')
      if (unsafe.kind === 'unsafe') {
        expect(unsafe.reasonZh).toContain('.dsh-company/link.md')
        expect(unsafe.reasonZh).not.toContain(realBase)
      }
      expect(removeTextInside(rootReal, upperTarget)).toBe(true)
    }
  })

  it('BUG-1024：dir 自身是指向盘内其他目录的 symlink 时 listPlainTextFilesInside 返回 []', () => {
    const root = temp('safe-file-symdir-')
    const other = join(root, 'other')
    mkdirSync(other)
    writeFileSync(join(other, 'secret.md'), 'hi')
    const linkDir = join(root, '.dsh-company')
    symlinkSync(other, linkDir)
    expect(listPlainTextFilesInside(root, linkDir)).toEqual([])
  })

  it('双别名路径仍拦截中间 symlink 目录（B3 盲审加固）', () => {
    const base = temp('safe-file-dual-alias-')
    const realBase = join(base, 'real')
    const alias1 = join(base, 'alias1')
    const alias2 = join(base, 'alias2')
    mkdirSync(join(realBase, 'ws', 'sub'), { recursive: true })
    symlinkSync(realBase, alias1)
    symlinkSync(realBase, alias2)
    symlinkSync(join(realBase, 'ws', 'sub'), join(realBase, 'ws', 'link_dir'))
    expect(writeTextInside(join(alias1, 'ws'), join(alias2, 'ws', 'link_dir', 'file.txt'), 'nope')).toBe(false)
    expect(existsSync(join(realBase, 'ws', 'sub', 'file.txt'))).toBe(false)

    // 相对 target 走 cwd 归一（Linux 上 /tmp 无别名时也覆盖 dual-alias 的 resolve(target) 分支）
    const previousCwd = process.cwd()
    try {
      process.chdir(join(alias2, 'ws'))
      expect(writeTextInside(join(alias1, 'ws'), 'link_dir/file.txt', 'nope')).toBe(false)
    } finally {
      process.chdir(previousCwd)
    }
  })
})

describe('safe-file 其余原语与异常路径边界', () => {
  it('覆盖 resolveRealPathResult 环链/>40跳、. / .. 段、lstat/readlink/realpath/chmod/noClobber/publish/touch/removeEmptyDir', async () => {
    const sf = await import('../../../packages/company-pack/src/host/fs/safe-file.ts')
    const base = temp('safe-file-prim-')
    const root = join(base, 'ws')
    mkdirSync(join(root, 'sub', 'deep'), { recursive: true })
    writeFileSync(join(root, 'sub', 'a.txt'), 'alpha')
    writeFileSync(join(root, 'outside.txt'), 'out')

    // 1. resolveRealPathResult: '.' / '..' / non-existent tail / cyclic symlink / >40-hop symlink chain
    const dotRes = sf.resolveRealPathResult(`${root}/./sub/../sub/missing.txt`)
    expect(dotRes.ok).toBe(true)
    const loopA = join(base, 'loopA')
    const loopB = join(base, 'loopB')
    symlinkSync(loopB, loopA)
    symlinkSync(loopA, loopB)
    const loopRes = sf.resolveRealPathResult(loopA)
    expect(loopRes.ok).toBe(false)
    expect(sf.isInside(root, loopA)).toBe(false)

    // Chain hitting hops >= 40 in userspace: target uses a missing segment so realpathSync.native throws ENOENT
    const selfLoop = join(base, 'userspace-loop')
    symlinkSync(`${selfLoop}/../missing-leaf`, selfLoop)
    const hopRes = sf.resolveRealPathResult(selfLoop)
    expect(hopRes.ok).toBe(false)
    if (!hopRes.ok) expect(hopRes.code).toBe('ELOOP')

    // 2. readFileInsideState unreadable regular file (chmod 0o000) & root-equal displayPath & outside-root displayPath
    const unreadable = join(root, 'secret.txt')
    writeFileSync(unreadable, 'nope')
    chmodSync(unreadable, 0o000)
    try {
      const readRes = sf.readFileInsideState(root, unreadable)
      expect(readRes.kind).toBe('unsafe')
      if (readRes.kind === 'unsafe') expect(readRes.problem).toBe('not-file')
    } finally {
      chmodSync(unreadable, 0o644)
    }
    const rootLink = join(base, 'ws-link')
    symlinkSync(root, rootLink)
    expect(sf.plainFileProblem(rootLink, join(root, 'sub', 'a.txt'))).toBe('symlink')
    const outsideFile = join(base, 'ext.txt')
    writeFileSync(outsideFile, 'ext')
    const outsideLink = join(root, 'ext-link.txt')
    symlinkSync(outsideFile, outsideLink)
    expect(sf.plainDirectoryProblem(root, outsideFile)).toBe('not-directory')
    expect(sf.plainDirectoryProblem(root, root)).toBeNull()
    expect(sf.readFileInsideState(root, root).kind).toBe('unsafe')
    const outUnsafe = sf.readFileInsideState(root, join(root, 'ext-link.txt'))
    expect(outUnsafe.kind).toBe('unsafe')

    // 3. hasSymlinkBetween non-ENOENT error (regular file as intermediate segment) & missing root
    expect(sf.plainFileProblem(join(base, 'nonexistent-root'), join(root, 'sub', 'a.txt'))).toBe('outside')
    expect(sf.plainFileProblem(root, join(root, 'sub', 'a.txt', 'child.txt'))).toBe('symlink')

    // 4. listPlainTextFilesInside skips symlinked child & recurses into subdir
    symlinkSync(join(root, 'sub', 'a.txt'), join(root, 'sub', 'sym.txt'))
    const listed = sf.listPlainTextFilesInside(root, root)
    expect(listed.map(f => f.path)).toContain('sub/a.txt')
    expect(listed.map(f => f.path)).not.toContain('sub/sym.txt')

    // 5. writeTextInside refuses root itself / existing directory / removeTextInside missing -> true
    expect(sf.writeTextInside(root, root, 'bad')).toBe(false)
    expect(sf.writeTextInside(root, join(root, 'sub'), 'bad')).toBe(false)
    expect(sf.removeTextInside(root, join(root, 'does-not-exist.txt'))).toBe(true)

    // 6. lstatEntry propagateErrors, statFollowingEntry, realpathStrict/NativeOrUndefined, readBundledFileIfRegular
    expect(sf.lstatEntry(join(base, 'no-such'), { propagateErrors: true })).toBeNull()
    expect(() => sf.lstatEntry(join(root, 'sub', 'a.txt', 'bad'), { propagateErrors: true })).toThrow()
    expect(sf.statFollowingEntry(join(root, 'sub', 'a.txt'))?.isFile()).toBe(true)
    expect(sf.statFollowingEntry(join(base, 'no-such'))).toBeNull()
    expect(sf.realpathStrict(join(root, 'sub', 'a.txt'))).toContain('a.txt')
    expect(sf.realpathNativeOrUndefined(join(base, 'no-such'))).toBeUndefined()
    expect(sf.readBundledFileIfRegular(join(root, 'sub'))).toBeUndefined()
    expect(sf.readBundledFileIfRegular(join(base, 'no-such'))).toBeUndefined()

    // 7. readBoundedRegularFileNoFollow: dir -> not-file, large -> too-large, ok -> text
    expect(sf.readBoundedRegularFileNoFollow(join(root, 'sub'), 100)).toEqual({ ok: false, reason: 'not-file' })
    expect(sf.readBoundedRegularFileNoFollow(join(root, 'sub', 'a.txt'), 2)).toEqual({ ok: false, reason: 'too-large' })
    expect(sf.readBoundedRegularFileNoFollow(join(root, 'sub', 'a.txt'), 100)).toEqual({ ok: true, text: 'alpha' })

    // 8. ensureHostDir (non-recursive), copyHostFile (noClobber & overwrite), publishFileExclusive, touchHostPath, removeEmptyDir
    const createdDir = join(base, 'new-dir')
    sf.ensureHostDir(createdDir)
    const dest = join(createdDir, 'copy.txt')
    sf.copyHostFile(join(root, 'sub', 'a.txt'), dest)
    expect(() => { sf.copyHostFile(join(root, 'sub', 'a.txt'), dest, { noClobber: true }) }).toThrow()
    const pub = join(createdDir, 'pub.txt')
    sf.publishFileExclusive(dest, pub)
    const stamp = new Date('2026-01-01T00:00:00Z')
    sf.touchHostPath(pub, stamp, stamp)
    sf.unlinkHostPath(dest)
    sf.unlinkHostPath(pub)
    sf.removeEmptyDir(createdDir)
    expect(existsSync(createdDir)).toBe(false)

    // 9. relative paths, '.'/'..', platform case helpers, dual-alias '..', non-Error writeHostAtomic, ro dir
    expect(sf.resolveRealPathResult('relative/path/here').ok).toBe(true)
    // Dangling relative & absolute symlinks with '.' and '..' exercise queue walking in resolveRealPathResult
    const danglingRel = join(base, 'dangling-rel')
    symlinkSync('./missing-a/../missing-b', danglingRel)
    const danglingRelRes = sf.resolveRealPathResult(danglingRel)
    expect(danglingRelRes.ok).toBe(true)
    const danglingAbs = join(base, 'dangling-abs')
    symlinkSync(`${base}/./no-dir/../no-leaf`, danglingAbs)
    const danglingAbsRes = sf.resolveRealPathResult(danglingAbs)
    expect(danglingAbsRes.ok).toBe(true)
    expect(sf.resolveRealPathResult(join(danglingRel, 'child')).ok).toBe(true)
    expect(sf.pathComparisonKey(root, 'linux')).toBe(sf.canonicalRealPath(root))
    expect(sf.pathComparisonKey(root, 'darwin')).toBe(sf.canonicalRealPath(root).toLowerCase())
    expect(sf.isCaseInsensitivePlatform('linux')).toBe(false)
    expect(sf.isCaseInsensitivePlatform('darwin')).toBe(true)
    expect(sf.plainFileProblem(root, 'not-inside-relative.txt')).toBe('missing')
    expect(sf.plainFileProblem(root, `${root}/./sub/./a.txt`)).toBeNull()
    expect(sf.plainDirectoryProblem(root, join(root, 'sub', 'a.txt', 'child'))).toBe('symlink')
    const realRoot2 = join(base, 'r2')
    const aliasA = join(base, 'aa')
    const aliasB = join(base, 'ab')
    mkdirSync(join(realRoot2, 'ws', 'nested'), { recursive: true })
    symlinkSync(realRoot2, aliasA)
    symlinkSync(realRoot2, aliasB)
    expect(sf.plainFileProblem(join(aliasA, 'ws'), `${aliasB}/ws/nested/.././x.txt`)).toBe('missing')
    expect(sf.plainFileProblem(join(aliasA, 'ws'), `${base}/nonexistent-prefix/../unrelated/file.txt`)).toBe('missing')
    expect(sf.plainFileProblem(join(aliasA, 'ws'), join(base, 'unrelated', 'file.txt'))).toBe('missing')
    expect(sf.plainFileProblem(root, `${root}/sub/missing-mid/./../leaf.txt`)).toBe('missing')
    // Non-ENOENT intermediate inside writeTextInside (file used as directory) and missing dir in listPlainTextFilesInside
    expect(sf.writeTextInside(root, join(root, 'sub', 'a.txt', 'leaf.txt'), 'x')).toBe(false)
    expect(sf.listPlainTextFilesInside(root, join(root, 'no-such-dir'))).toEqual([])
    expect(sf.plainFileProblem(root, root)).toBe('not-file')

    // Non-regular FIFO entry is skipped by listPlainTextFilesInside (line 342)
    const { spawnSync } = await import('node:child_process')
    const fifoDir = join(root, 'fifo-dir')
    mkdirSync(fifoDir)
    const fifoPath = join(fifoDir, 'pipe.fifo')
    if (spawnSync('mkfifo', [fifoPath]).status === 0) {
      expect(sf.listPlainTextFilesInside(root, fifoDir)).toEqual([])
    }

    // Own non-writable cleanupError property on primary error (lines 556-557)
    const ownReadOnlyPrimary = new Error('own ro primary')
    Object.defineProperty(ownReadOnlyPrimary, 'cleanupError', {
      value: 'fixed',
      writable: false,
      configurable: false,
    })
    expect(() => {
      sf.writeHostAtomic(join(root, 'own-ro.txt'), 'x', {
        ops: {
          renameSync: () => { throw ownReadOnlyPrimary },
          unlinkSync: () => { throw Object.assign(new Error('unlink eacces'), { code: 'EACCES' }) },
        },
      })
    }).toThrow('own ro primary')

    if (process.getuid?.() !== 0) {
      const roDir = join(root, 'ro')
      mkdirSync(roDir)
      chmodSync(roDir, 0o555)
      try {
        expect(sf.writeTextInside(root, join(roDir, 'fail.txt'), 'x')).toBe(false)
        expect(sf.listPlainTextFilesInside(root, roDir)).toEqual([])
      } finally {
        chmodSync(roDir, 0o755)
      }
      const roSub = join(root, 'ro-parent')
      mkdirSync(join(roSub, 'child'), { recursive: true })
      chmodSync(roSub, 0o000)
      try {
        expect(sf.plainDirectoryProblem(roSub, join(roSub, 'child'))).toBe('not-directory')
        expect(sf.resolveRealPathResult(join(roSub, 'child', 'x.txt')).ok).toBe(false)
      } finally {
        chmodSync(roSub, 0o755)
      }
    }
    expect(() => {
      sf.writeHostAtomic(join(root, 'non-err.txt'), 'x', {
        ops: { writeFileSync: () => { throw 'raw-string-error' } },
      })
    }).toThrow('raw-string-error')

    // Case-sensitive (linux) branch coverage for isInside, hasSymlinkBetween dual-alias, and displayPath
    const sym = join(root, 'linux-link.md')
    symlinkSync(join(root, 'sub', 'a.txt'), sym)
    const platSpy = vi.spyOn(process, 'platform', 'get').mockReturnValue('linux')
    try {
      expect(sf.isInside(root, join(root, 'sub', 'a.txt'))).toBe(true)
      expect(sf.plainFileProblem(join(aliasA, 'ws'), `${aliasB}/ws/nested/x.txt`)).toBe('missing')
      expect(sf.readFileInsideState(root, sym).kind).toBe('unsafe')
    } finally {
      platSpy.mockRestore()
    }

    // Symmetric case-insensitive (darwin) and physicalAlias coverage when running on Linux
    expect(sf.plainFileProblem(join(aliasA, 'ws'), join(realRoot2, 'ws', 'nested', 'x.txt'))).toBe('missing')
    const darwinSpy = vi.spyOn(process, 'platform', 'get').mockReturnValue('darwin')
    try {
      expect(sf.isInside(root, join(root, 'sub', 'a.txt'))).toBe(true)
      expect(sf.plainFileProblem(join(aliasA, 'ws'), `${aliasB}/ws/nested/x.txt`)).toBe('missing')
      expect(sf.plainFileProblem(join(aliasA, 'ws'), join(realRoot2, 'ws', 'nested', 'x.txt'))).toBe('missing')
      expect(sf.readFileInsideState(root, sym).kind).toBe('unsafe')
    } finally {
      darwinSpy.mockRestore()
    }
  })
})
