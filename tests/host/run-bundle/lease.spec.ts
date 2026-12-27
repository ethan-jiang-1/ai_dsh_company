// 负例留证 2026-11-13：EEXIST 后直接 read/unlink ⇒ 目录锁报 generic 竞争（BUG-124）；lstat 分类即绿。
// 负例留证 2026-11-18：不可读 live lease 被当 stale 删除并抢占（BUG-254）；读失败 fail-closed 后绿。
// 负例留证 2026-11-23：重入分支 release 漏掉 clearInterval ⇒ BUG-345（first 先释放、second 后释放时心跳定时器永久泄漏）红；抽出共享 releaseLease 即绿。BUG-345
// 负例留证 2026-12-19：容器重建/重启在 120s 内复用低位 PID 时仅凭 isAlive+mtime 误判另一个 writer 锁死 dataBlocked（BUG-760）；校验 procStartToken 后异实例接管、同实例仍拒。
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { blockedCompanyText } from '../../../packages/company-pack/src/host/commands/blocked-text.ts'
import { acquireCompanyLease, LEASE_HEARTBEAT_MS, leasePath, parseLinuxProcStartTicks, readCompanyLeaseStatus, touchLease } from '../../../packages/company-pack/src/host/run-bundle/lease.ts'
import { unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'

describe('同 home writer lease（2026-10-27 R2）', () => {
  it('同进程可重入；全部 release 后锁文件消失', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-'))
    try {
      const first = acquireCompanyLease(home)
      expect(first.acquired).toBe(true)
      expect(existsSync(leasePath(home))).toBe(true)
      const second = acquireCompanyLease(home)
      expect(second.acquired).toBe(true)
      if (first.acquired) first.release()
      expect(existsSync(leasePath(home))).toBe(true)
      if (second.acquired) second.release()
      expect(existsSync(leasePath(home))).toBe(false)
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('stale pid 可接管；活着的其他 writer 被点名拒绝', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-'))
    try {
      writeFileSync(leasePath(home), JSON.stringify({ schema: 1, pid: 0, token: 'stale', startedAt: 'x' }))
      const stale = acquireCompanyLease(home)
      expect(stale.acquired).toBe(true)
      if (stale.acquired) stale.release()

      writeFileSync(leasePath(home), JSON.stringify({ schema: 1, pid: process.ppid, token: 'other', startedAt: 'x' }))
      const blocked = acquireCompanyLease(home)
      expect(blocked.acquired).toBe(false)
      if (!blocked.acquired) expect(blocked.reason).toContain('另一个 writer')
      expect((JSON.parse(readFileSync(leasePath(home), 'utf8')) as { readonly token?: unknown }).token).toBe('other')
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('PID 存活但锁 mtime 过期 → 视为 PID 复用可接管，并给 warning', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-'))
    try {
      const path = leasePath(home)
      writeFileSync(path, JSON.stringify({ schema: 1, pid: process.ppid, token: 'orphan', startedAt: '2020-01-01T00:00:00.000Z' }))
      const old = new Date(Date.now() - 10 * 60_000)
      utimesSync(path, old, old)
      const takeover = acquireCompanyLease(home)
      expect(takeover.acquired).toBe(true)
      if (takeover.acquired) {
        expect(takeover.warning).toContain('stale')
        takeover.release()
      }
    } finally { rmSync(home, { recursive: true, force: true }) }
  })

  it('坏 JSON/空文件按 stale 清理；ENOENT 竞争可重试（BUG-254 边界）', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-'))
    try {
      writeFileSync(leasePath(home), 'not json')
      const bad = acquireCompanyLease(home)
      expect(bad.acquired).toBe(true)
      if (bad.acquired) bad.release()
      writeFileSync(leasePath(home), '')
      const agedEmpty = new Date(Date.now() - 10_000)
      utimesSync(leasePath(home), agedEmpty, agedEmpty)
      const empty = acquireCompanyLease(home)
      expect(empty.acquired).toBe(true)
      if (empty.acquired) empty.release()
    } finally { rmSync(home, { recursive: true, force: true }) }
  })

  it('不可读 live lease → 拒绝接管且不删除（BUG-254）', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-'))
    try {
      const path = leasePath(home)
      writeFileSync(path, JSON.stringify({ schema: 1, pid: process.ppid, token: 'live', startedAt: 'x' }))
      chmodSync(path, 0o000)
      const blocked = acquireCompanyLease(home)
      expect(blocked.acquired).toBe(false)
      if (!blocked.acquired) expect(blocked.reason).toContain('不可读')
      expect(existsSync(path)).toBe(true)
    } finally {
      try { chmodSync(leasePath(home), 0o644) } catch { /* ignore */ }
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('touchLease 只更新自己 token 的锁', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-'))
    try {
      const path = leasePath(home)
      writeFileSync(path, JSON.stringify({ schema: 1, pid: process.ppid, token: 'mine', startedAt: 'x' }))
      const old = new Date(Date.now() - 60_000)
      utimesSync(path, old, old)
      touchLease(path, 'other')
      expect(Math.abs(statSync(path).mtimeMs - old.getTime())).toBeLessThan(2)
      touchLease(path, 'mine')
      expect(statSync(path).mtimeMs).toBeGreaterThan(old.getTime())
    } finally { rmSync(home, { recursive: true, force: true }) }
  })

  it('锁路径是目录/symlink → 可操作错误，不是 generic 竞争（BUG-124）', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-'))
    try {
      mkdirSync(leasePath(home), { recursive: true })
      const dir = acquireCompanyLease(home)
      expect(dir.acquired).toBe(false)
      if (!dir.acquired) expect(dir.reason).toContain('不是普通文件')
      rmSync(leasePath(home), { recursive: true, force: true })
      symlinkSync(join(home, 'missing-target'), leasePath(home))
      const link = acquireCompanyLease(home)
      expect(link.acquired).toBe(false)
      if (!link.acquired) {
        expect(link.reason).toContain('symlink')
        expect(link.reasonEn).not.toMatch(/[\u4e00-\u9fff]/)
      }
    } finally { rmSync(home, { recursive: true, force: true }) }
  })

  it('fencing：盘上 token 被换后 touchLease 返回 false（旧 writer 应停写）', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-'))
    try {
      const acquired = acquireCompanyLease(home)
      expect(acquired.acquired).toBe(true)
      if (!acquired.acquired) return
      const original = (JSON.parse(readFileSync(leasePath(home), 'utf8')) as { readonly token: string }).token
      writeFileSync(leasePath(home), JSON.stringify({ schema: 1, pid: process.ppid, token: 'new-owner', startedAt: 'x' }))
      expect(touchLease(leasePath(home), original)).toBe(false)
      acquired.release()
    } finally { rmSync(home, { recursive: true, force: true }) }
  })

  it('BUG-345：重入按 first→second 顺序释放时同样清理心跳定时器，不泄漏也不误停写', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-'))
    const clearSpy = vi.spyOn(globalThis, 'clearInterval')
    try {
      const first = acquireCompanyLease(home)
      const second = acquireCompanyLease(home)
      expect(first.acquired).toBe(true)
      expect(second.acquired).toBe(true)
      if (!first.acquired || !second.acquired) return
      first.release()
      expect(clearSpy).toHaveBeenCalledTimes(0)
      second.release()
      expect(clearSpy).toHaveBeenCalledTimes(1)
      expect(existsSync(leasePath(home))).toBe(false)
    } finally {
      clearSpy.mockRestore()
      rmSync(home, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-09：BUG-653。lease 写不进去时 `reason` 直接拼 `(error as Error).message`，
// 而 status/blocked 文案会把它渲染给用户：`无法写 writer lease：EACCES: permission denied, open '<home>/company-pack.lock'`
// ——主机绝对路径 + 锁文件名。改走共享 `writeFailureClause` 后只留 errno 码。
describe('BUG-653：lease 失败原因不含主机路径', () => {
  it('BUG-653：reason/reasonEn 只给 errno 码，且用户可见的 blocked 文案也被归一', () => {
    const home = mkdtempSync(join(tmpdir(), 'lease-653-'))
    const path = leasePath(home)
    mkdirSync(dirname(path), { recursive: true })
    chmodSync(dirname(path), 0o500)
    try {
      const out = acquireCompanyLease(home)
      expect(out.acquired).toBe(false)
      if (out.acquired) return
      expect(out.reason).toContain('无法写 writer lease')
      expect(out.reason).toContain('EACCES')
      expect(out.reason).not.toContain(home)
      expect(out.reason).not.toContain('company-pack.lock')
      expect(out.reasonEn).not.toContain(home)
      const blocked = blockedCompanyText(out.reason, '写账本')
      expect(blocked).toContain('EACCES')
      expect(blocked).not.toContain(home)
    } finally {
      chmodSync(dirname(path), 0o755)
      rmSync(home, { recursive: true, force: true })
    }
  })
})

describe('BUG-760：容器重建/重启低位 PID 复用锁接管', () => {
  it('BUG-760：parseLinuxProcStartTicks 正确提取含空格/括号 comm 后的 starttime 字段', () => {
    const statLine = '14 (node (esbuild)) S 1 1 1 0 -1 4194304 100 0 0 0 1 1 0 0 20 0 1 0 985600 12345 100'
    expect(parseLinuxProcStartTicks(statLine)).toBe('985600')
    expect(parseLinuxProcStartTicks('malformed')).toBeUndefined()
  })

  it('BUG-760：锁新鲜且 PID 存活但 procStartToken 不一致时立即接管；一致时仍拒绝', () => {
    const home = mkdtempSync(join(tmpdir(), 'lease-760-'))
    try {
      const path = leasePath(home)
      const procId = 'containerA:100:500'
      writeFileSync(path, JSON.stringify({
        schema: 1,
        pid: process.ppid,
        token: 'old-container',
        startedAt: new Date().toISOString(),
        procStartToken: procId,
      }))
      const blocked = acquireCompanyLease(
        home,
        new Date(),
        process.pid,
        undefined,
        targetPid => (targetPid === process.ppid ? 'containerA:100:500' : 'containerA:100:550'),
      )
      expect(blocked.acquired).toBe(false)
      if (!blocked.acquired) expect(blocked.reason).toContain('另一个 writer')

      const takeover = acquireCompanyLease(
        home,
        new Date(),
        process.pid,
        undefined,
        targetPid => (targetPid === process.ppid ? 'containerB:200:900' : 'self:200:950'),
      )
      expect(takeover.acquired).toBe(true)
      if (!takeover.acquired) return
      expect(takeover.warning).toContain('fingerprint mismatch')
      expect(takeover.warning).not.toContain('mtime expired')
      const onDisk = JSON.parse(readFileSync(path, 'utf8')) as { readonly procStartToken?: unknown }
      expect(onDisk.procStartToken).toBe('self:200:950')
      takeover.release()
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })
})


describe('lease 边界状态与异常分支', () => {
  it('readCompanyLeaseStatus: unlocked → held-self → on-disk missing → held-other / malformed', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-status-'))
    try {
      expect(readCompanyLeaseStatus(home)).toEqual({ state: 'unlocked', path: leasePath(home) })

      const held = acquireCompanyLease(home)
      expect(held.acquired).toBe(true)
      expect(readCompanyLeaseStatus(home).state).toBe('held-self')
      rmSync(leasePath(home), { force: true })
      expect(readCompanyLeaseStatus(home).state).toBe('unlocked')
      if (held.acquired) held.release()

      writeFileSync(leasePath(home), JSON.stringify({ schema: 1, pid: 99999, token: 'other', startedAt: 'x' }))
      expect(readCompanyLeaseStatus(home).state).toBe('held-other')

      writeFileSync(leasePath(home), JSON.stringify({ schema: 1, pid: 'not-a-number', token: 'other', startedAt: 'x' }))
      expect(readCompanyLeaseStatus(home).state).toBe('unlocked')
      writeFileSync(leasePath(home), JSON.stringify({ schema: 1, pid: 99999, token: 'other', startedAt: 'x', procStartToken: 123 }))
      expect(readCompanyLeaseStatus(home).state).toBe('unlocked')
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('touchLease on missing path returns false; release twice is a no-op; pid<=0 skips proc token; EPERM is alive', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-edge-'))
    try {
      expect(touchLease(leasePath(home), 'x')).toBe(false)

      const held = acquireCompanyLease(home, new Date(), 0)
      expect(held.acquired).toBe(true)
      if (held.acquired) {
        const stored = JSON.parse(readFileSync(leasePath(home), 'utf8')) as { readonly procStartToken?: unknown }
        expect(stored.procStartToken).toBeUndefined()
        held.release()
        held.release()
      }
      expect(existsSync(leasePath(home))).toBe(false)

      const kill = vi.spyOn(process, 'kill').mockImplementation(() => {
        throw Object.assign(new Error('EPERM'), { code: 'EPERM' })
      })
      try {
        writeFileSync(leasePath(home), JSON.stringify({ schema: 1, pid: 99999, token: 'other', startedAt: new Date().toISOString() }))
        const blocked = acquireCompanyLease(home)
        expect(blocked.acquired).toBe(false)
      } finally {
        kill.mockRestore()
      }
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-23：BUG-1000 —— 0 字节新建锁窗口被直接误删、symlink 别名 dshHome 未命中 held 自删活锁、
//   且 touchLease/leaseAgeMs 跟随 symlink。
describe('BUG-1000：writer lease 0 字节宽限、别名重入与 symlink 隔离', () => {
  it('BUG-1000：新鲜 0 字节锁不被抢删；symlink 别名 dshHome 命中同进程 held 不自删活锁；touchLease 拒 symlink', () => {
    const base = mkdtempSync(join(tmpdir(), 'company-lease-1000-'))
    const realHome = join(base, 'real')
    const aliasHome = join(base, 'alias')
    mkdirSync(realHome, { recursive: true })
    symlinkSync(realHome, aliasHome)
    try {
      const path = leasePath(realHome)
      writeFileSync(path, '')
      const freshEmpty = acquireCompanyLease(realHome, new Date())
      expect(freshEmpty.acquired).toBe(false)
      expect(existsSync(path)).toBe(true)

      const aged = new Date(Date.now() - 10_000)
      utimesSync(path, aged, aged)
      const staleEmpty = acquireCompanyLease(realHome, new Date())
      expect(staleEmpty.acquired).toBe(true)
      if (!staleEmpty.acquired) return

      const reentered = acquireCompanyLease(aliasHome, new Date())
      expect(reentered.acquired).toBe(true)
      const before = readFileSync(path, 'utf8')
      if (reentered.acquired) reentered.release()
      expect(readFileSync(path, 'utf8')).toBe(before)
      staleEmpty.release()
      expect(existsSync(path)).toBe(false)

      // touchLease 拒绝 symlink 目标
      const target = join(base, 'real.lock')
      writeFileSync(target, JSON.stringify({ schema: 1, pid: process.pid, token: 'mine', startedAt: 'x' }))
      const link = join(base, 'link.lock')
      symlinkSync(target, link)
      expect(touchLease(link, 'mine')).toBe(false)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('BUG-1000：并发接管 stale 锁时存在 record-scoped takeover 护栏时后到者不删活锁，且旧死记录护栏不阻塞新记录', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-1000-race-'))
    try {
      const path = leasePath(home)
      const deadText = JSON.stringify({ schema: 1, pid: 0, token: 'dead', startedAt: 'x' })
      writeFileSync(path, deadText)
      const st = lstatSync(path)
      const suffix = createHash('sha256').update(`${String(st.dev)}:${String(st.ino)}:${deadText}`).digest('hex').slice(0, 16)
      // 模拟另一进程正在接管这条完全相同的死锁记录
      writeFileSync(`${path}.takeover-${suffix}`, 'other-process')
      const contested = acquireCompanyLease(home, new Date())
      expect(contested.acquired).toBe(false)
      expect(existsSync(path)).toBe(true)

      // 换成另一条新死锁记录：遗留的旧 record-scoped 护栏不得永久死锁
      rmSync(path)
      writeFileSync(path, JSON.stringify({ schema: 1, pid: 0, token: 'dead-2', startedAt: 'y' }))
      const recovered = acquireCompanyLease(home, new Date())
      expect(recovered.acquired).toBe(true)
      if (recovered.acquired) recovered.release()
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('BUG-1000：叶文件名 symlink 指向已持有锁时仍按 symlink 拒绝而不误命中 held', () => {
    const base = mkdtempSync(join(tmpdir(), 'company-lease-1000-leaf-'))
    const realHome = join(base, 'real')
    const otherHome = join(base, 'other')
    mkdirSync(realHome, { recursive: true })
    mkdirSync(otherHome, { recursive: true })
    try {
      const held = acquireCompanyLease(realHome, new Date())
      expect(held.acquired).toBe(true)
      symlinkSync(leasePath(realHome), leasePath(otherHome))
      const viaLink = acquireCompanyLease(otherHome, new Date())
      expect(viaLink.acquired).toBe(false)
      if (!viaLink.acquired) expect(viaLink.reason).toContain('symlink')
      if (held.acquired) held.release()
      expect(existsSync(leasePath(realHome))).toBe(false)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('非对象 JSON 锁记录（数组）视作坏锁并允许过期后接管（W1-S1）', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-nonobj-'))
    try {
      const path = leasePath(home)
      writeFileSync(path, '[]')
      const aged = new Date(Date.now() - 10_000)
      utimesSync(path, aged, aged)
      const res = acquireCompanyLease(home, new Date())
      expect(res.acquired).toBe(true)
      if (res.acquired) res.release()
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('touchLease 与 readCompanyLeaseStatus 遇到非 ENOENT 错误时记录告警并 fail-closed', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-warn-'))
    const warnings: string[] = []
    const origWarn = console.warn
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    try {
      const held = acquireCompanyLease(home)
      expect(held.acquired).toBe(true)
      if (!held.acquired) return
      const blocker = join(home, 'not-a-dir')
      writeFileSync(blocker, 'x')
      expect(touchLease(join(blocker, 'company-pack.lock'), 'bad-token')).toBe(false)
      if (process.getuid?.() !== 0) {
        chmodSync(leasePath(home), 0o000)
        try {
          readCompanyLeaseStatus(home)
          expect(warnings.some(msg => msg.includes('readCompanyLeaseStatus'))).toBe(true)
          held.release()
          expect(warnings.some(msg => msg.includes('releaseLease cleanup'))).toBe(true)
        } finally {
          chmodSync(leasePath(home), 0o644)
        }
      } else {
        held.release()
      }

      // Also cover non-EEXIST takeover guard failure (lock dir read-only on dead path)
      const gHome = mkdtempSync(join(tmpdir(), 'company-lease-guard-'))
      try {
        const gPath = leasePath(gHome)
        writeFileSync(gPath, JSON.stringify({ schema: 1, pid: 0, token: 'dead-guard', startedAt: 'x' }))
        const aged = new Date(Date.now() - 10_000)
        utimesSync(gPath, aged, aged)
        const dir = dirname(gPath)
        if (process.getuid?.() !== 0) {
          chmodSync(dir, 0o555)
          try {
            expect(acquireCompanyLease(gHome, new Date()).acquired).toBe(false)
          } finally {
            chmodSync(dir, 0o755)
          }
        }
      } finally {
        rmSync(gHome, { recursive: true, force: true })
      }
    } finally {
      console.warn = origWarn
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('BUG-1000：新建 0 字节锁在宽限期内拒绝接管，防止打断 wx->write 窗口', () => {
    const home = mkdtempSync(join(tmpdir(), 'company-lease-empty-'))
    try {
      const now = new Date()
      writeFileSync(leasePath(home), '')
      const res = acquireCompanyLease(home, now)
      expect(res.acquired).toBe(false)
      if (!res.acquired) expect(res.reason).toContain('being created')
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('心跳检测到锁已被外部接管时触发 onLost 并停写公司数据', () => {
    vi.useFakeTimers()
    const home = mkdtempSync(join(tmpdir(), 'company-lease-heartbeat-loss-'))
    const owner = Symbol('test-heartbeat-loss')
    const lost: string[] = []
    try {
      const held = acquireCompanyLease(home, new Date(), process.pid, (reason) => { lost.push(reason) }, undefined, owner)
      expect(held.acquired).toBe(true)
      writeFileSync(leasePath(home), JSON.stringify({ schema: 1, pid: 99999, token: 'other-writer', startedAt: new Date().toISOString() }))
      expect(readCompanyLeaseStatus(home).state).toBe('held-other')
      vi.advanceTimersByTime(LEASE_HEARTBEAT_MS + 1)
      expect(lost).toHaveLength(1)
      expect(lost[0]).toContain('接管')
    } finally {
      unblockCompanyWrites(owner)
      vi.useRealTimers()
      rmSync(home, { recursive: true, force: true })
    }
  })
})
