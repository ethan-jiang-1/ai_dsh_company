/**
 * 有界追加日志（2026-11-15，src↔tests 目录对齐卡：host 例外清零）。
 *
 * 判据：超过上限先把当前文件轮转为 `.1`（只留一份备份），再追加新行；轮转失败不挡本次写入；
 * 上限可注入（默认 256 KiB）。因此日志最多占 2 倍上限，且最新一行永远在主文件末尾。
 * 为什么这条 spec 住 `tests/host/logging/`：`rotating-log.ts` 被 run-bundle 与 commands 两组消费，
 * 搬家会制造跨组反向边；同名测试目录才是「改 src/host/logging → 去 tests/host/logging」。
 * 测试用普通临时目录（不走 `.dsh-company` 分支，避免依赖 run bundle 写闸）。
 * 不证明：多进程并发追加的原子性（append 是 O_APPEND，但轮转与追加之间没有锁）。
 */
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendRotatingLine, DEFAULT_LOG_MAX_BYTES } from '../../../packages/company-pack/src/host/logging/rotating-log.ts'

let dir = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'rotating-log-')) })
afterEach(() =>{  rmSync(dir, { recursive: true, force: true }) })

describe('有界追加日志', () => {
  it('目录不存在时自动建，首行落盘', () => {
    const file = join(dir, 'nested', 'client-errors.log')
    appendRotatingLine(file, 'first\n')
    expect(readFileSync(file, 'utf8')).toBe('first\n')
  })

  it('超过上限先轮转 .1，再追加新行', () => {
    const file = join(dir, 'upgrade.log')
    writeFileSync(file, '0123456789\n')
    appendRotatingLine(file, 'new\n', 5)
    expect(readFileSync(`${file}.1`, 'utf8')).toBe('0123456789\n')
    expect(readFileSync(file, 'utf8')).toBe('new\n')
  })

  it('未超上限只追加，不产生 .1', () => {
    const file = join(dir, 'a.log')
    writeFileSync(file, 'abc\n')
    appendRotatingLine(file, 'def\n', 1024)
    expect(existsSync(`${file}.1`)).toBe(false)
    expect(readFileSync(file, 'utf8')).toBe('abc\ndef\n')
  })

  it('第二次轮转覆盖旧备份（只留一份）', () => {
    const file = join(dir, 'b.log')
    writeFileSync(file, 'one\n')
    appendRotatingLine(file, 'two\n', 1)
    appendRotatingLine(file, 'three\n', 1)
    expect(readFileSync(`${file}.1`, 'utf8')).toBe('two\n')
    expect(readFileSync(file, 'utf8')).toBe('three\n')
  })

  it('默认上限真的生效：写满 256 KiB 后追加会轮转', () => {
    const file = join(dir, 'big.log')
    writeFileSync(file, 'x'.repeat(DEFAULT_LOG_MAX_BYTES))
    appendRotatingLine(file, 'tail\n')
    expect(existsSync(`${file}.1`)).toBe(true)
    expect(readFileSync(file, 'utf8')).toBe('tail\n')
  })

  it('轮转失败不挡本次写入（.1 被目录占住）', () => {
    const file = join(dir, 'blocked.log')
    writeFileSync(file, 'old\n')
    mkdirSync(`${file}.1`)
    expect(() =>{  appendRotatingLine(file, 'new\n', 1) }).not.toThrow()
    expect(readFileSync(file, 'utf8')).toBe('old\nnew\n')
  })

  // 负例留证 2026-12-23：BUG-1077 —— appendRotatingLine 跟随软链向宿主机任意文件追加日志，且 indexOf 截错嵌套 .dsh-company 根（红）。
  it('BUG-1077：appendRotatingLine 拒绝跟随软链叶文件与非 .dsh-company 软链父目录写入外部目标', () => {
    const victim = join(dir, 'victim.txt')
    const link = join(dir, 'linked.log')
    writeFileSync(victim, 'CLEAN\n')
    symlinkSync(victim, link)
    expect(() => { appendRotatingLine(link, 'INJECTED\n', 1024) }).toThrow()
    expect(readFileSync(victim, 'utf8')).toBe('CLEAN\n')

    const outsideDir = join(dir, 'outside-dir')
    const linkedParent = join(dir, 'logs-link')
    mkdirSync(outsideDir, { recursive: true })
    symlinkSync(outsideDir, linkedParent)
    expect(() => { appendRotatingLine(join(linkedParent, 'company-host.log'), 'INJECTED\n', 1024) }).toThrow()
    expect(existsSync(join(outsideDir, 'company-host.log'))).toBe(false)
  })

  it('BUG-1077：appendRotatingLine 在祖先路径含软链 .dsh-company 时不截错工作区根', () => {
    const realOuter = join(dir, 'real-outer')
    const proj = join(realOuter, 'proj')
    mkdirSync(join(proj, '.dsh-company', 'logs'), { recursive: true })
    symlinkSync(realOuter, join(dir, '.dsh-company'))
    const logPath = join(dir, '.dsh-company', 'proj', '.dsh-company', 'logs', 'a.log')
    appendRotatingLine(logPath, 'ok\n', 1024)
    expect(readFileSync(logPath, 'utf8')).toBe('ok\n')
  })

  // 负例留证 2026-12-23：BUG-1077 TOCTOU 复检与非 ENOENT 错误分支必须在无 mock 下可验证（ops 注入）。
  it('覆盖 parentDir 非目录、ENOTDIR、TOCTOU 替换、叶文件非文件/EACCES、备份软链/EACCES 与 rename 失败', () => {
    const parentFile = join(dir, 'not-a-dir')
    writeFileSync(parentFile, 'x')
    expect(() => { appendRotatingLine(join(parentFile, 'a.log'), 'x\n', 1024) }).toThrow(/unsafe directory/)
    expect(() => { appendRotatingLine(join(parentFile, 'sub', 'a.log'), 'x\n', 1024) }).toThrow()

    const enoent = Object.assign(new Error('missing'), { code: 'ENOENT' })
    const eacces = Object.assign(new Error('denied'), { code: 'EACCES' })
    const fakeStat = (opts: { readonly sym: boolean; readonly dir: boolean; readonly file: boolean }) => ({
      isSymbolicLink: () => opts.sym,
      isDirectory: () => opts.dir,
      isFile: () => opts.file,
      size: 100,
    })

    // 1st lstat(parentDir) -> ENOENT, 2nd lstat(parentDir) after mkdir -> symlink
    let calls = 0
    const swapPath = join(dir, 'swap-sym', 'a.log')
    expect(() => {
      appendRotatingLine(swapPath, 'x\n', 1024, {
        lstatSync: () => {
          calls += 1
          if (calls === 1) throw enoent
          return fakeStat({ sym: true, dir: false, file: false })
        },
      })
    }).toThrow(/unsafe directory/)

    // 2nd lstat(parentDir) after mkdir -> regular file (not dir)
    calls = 0
    const swapFilePath = join(dir, 'swap-file', 'a.log')
    expect(() => {
      appendRotatingLine(swapFilePath, 'x\n', 1024, {
        lstatSync: () => {
          calls += 1
          if (calls === 1) throw enoent
          return fakeStat({ sym: false, dir: false, file: true })
        },
      })
    }).toThrow(/unsafe directory/)

    // target path is a directory -> refused; lstat(target) throws EACCES -> rethrown
    const dirTarget = join(dir, 'dir-as-log')
    mkdirSync(dirTarget)
    expect(() => { appendRotatingLine(dirTarget, 'x\n', 1024) }).toThrow(/unsafe target/)
    const eaccesTarget = join(dir, 'eacces.log')
    let targetCalls = 0
    expect(() => {
      appendRotatingLine(eaccesTarget, 'x\n', 1024, {
        lstatSync: (p: string) => {
          targetCalls += 1
          if (targetCalls <= 2) return fakeStat({ sym: false, dir: true, file: false })
          if (p === eaccesTarget) throw eacces
          return fakeStat({ sym: false, dir: false, file: true })
        },
      })
    }).toThrow(/denied/)

    // backup .1 is a symlink -> BUG-1161: unlink the link itself then rotate (no write-through, still bounded)
    const symBackupLog = join(dir, 'sym-backup.log')
    const victim = join(dir, 'victim-backup.txt')
    writeFileSync(symBackupLog, '0123456789\n')
    writeFileSync(victim, 'KEEP\n')
    symlinkSync(victim, `${symBackupLog}.1`)
    appendRotatingLine(symBackupLog, 'more\n', 1)
    expect(readFileSync(victim, 'utf8')).toBe('KEEP\n')
    expect(readFileSync(symBackupLog, 'utf8')).toBe('more\n')
    expect(readFileSync(`${symBackupLog}.1`, 'utf8')).toBe('0123456789\n')

    // backup .1 lstat throws EACCES -> rotation skipped, append still succeeds
    const eaccesBackupLog = join(dir, 'eacces-backup.log')
    writeFileSync(eaccesBackupLog, '0123456789\n')
    let bCalls = 0
    appendRotatingLine(eaccesBackupLog, 'tail\n', 1, {
      lstatSync: (p: string) => {
        bCalls += 1
        if (bCalls <= 2) return fakeStat({ sym: false, dir: true, file: false })
        if (p === eaccesBackupLog) return fakeStat({ sym: false, dir: false, file: true })
        throw eacces
      },
    })
    expect(readFileSync(eaccesBackupLog, 'utf8')).toBe('0123456789\ntail\n')

    // renameSync throws EIO -> rotation fails gracefully, append still succeeds
    const renameFailLog = join(dir, 'rename-fail.log')
    writeFileSync(renameFailLog, '0123456789\n')
    appendRotatingLine(renameFailLog, 'after\n', 1, {
      renameSync: () => { throw Object.assign(new Error('io'), { code: 'EIO' }) },
    })
    expect(readFileSync(renameFailLog, 'utf8')).toBe('0123456789\nafter\n')
  })
})


// 负例留证 2026-12-25：<log>.1 为软链时 backupSafe=false → 跳过轮转仍追加 → 日志无界增长（BUG-1161 修复前红，修复后绿）。
describe('R8-F10 BUG-1161 rotating-log symlink backup still rotates', () => {
  it('BUG-1161：.1 是软链时仍按 maxBytes 轮转，且不写穿软链目标', () => {
    const log = join(dir, 'host.log')
    const outside = join(dir, 'outside.txt')
    writeFileSync(log, '0123456789\n')
    writeFileSync(outside, 'ORIGINAL\n')
    symlinkSync(outside, `${log}.1`)
    appendRotatingLine(log, 'line 1 padding padding\n', 10)
    expect(readFileSync(outside, 'utf8')).toBe('ORIGINAL\n')
    expect(readFileSync(log, 'utf8')).toBe('line 1 padding padding\n')
    expect(lstatSync(`${log}.1`).isSymbolicLink()).toBe(false)
    expect(readFileSync(`${log}.1`, 'utf8')).toBe('0123456789\n')
  })
})


// 2026-12-25 覆盖率补齐：backup 软链 unlink 的 ENOENT / EACCES 分支。
describe('rotating-log backup symlink unlink 分支', () => {
  it('lstat 报软链但 unlink 时已消失（ENOENT）→ 仍按上限轮转', () => {
    const log = join(dir, 'enoent-backup.log')
    writeFileSync(log, '0123456789\n')
    appendRotatingLine(log, 'new\n', 1, {
      lstatSync: (p: string) => {
        if (p === `${log}.1`) return { isSymbolicLink: () => true, isDirectory: () => false, isFile: () => false, size: 0 }
        return lstatSync(p)
      },
    })
    expect(readFileSync(log, 'utf8')).toBe('new\n')
    expect(readFileSync(`${log}.1`, 'utf8')).toBe('0123456789\n')
  })

  it('backup 软链 unlink 失败（EACCES）→ 跳过轮转但本次追加成功', () => {
    const log = join(dir, 'eacces-unlink.log')
    const victim = join(dir, 'victim-eacces.txt')
    writeFileSync(log, '0123456789\n')
    writeFileSync(victim, 'KEEP\n')
    symlinkSync(victim, `${log}.1`)
    chmodSync(dir, 0o500)
    try {
      appendRotatingLine(log, 'new\n', 1)
      expect(readFileSync(log, 'utf8')).toBe('0123456789\nnew\n')
      expect(lstatSync(`${log}.1`).isSymbolicLink()).toBe(true)
      expect(readFileSync(victim, 'utf8')).toBe('KEEP\n')
    } finally {
      chmodSync(dir, 0o700)
    }
  })
})
