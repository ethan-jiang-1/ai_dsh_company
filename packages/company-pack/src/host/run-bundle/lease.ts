/**
 * 同 home writer lease（2026-10-27 R2）。
 *
 * DSH 不承诺多 Host 共享一个 home；本包也不假装支持。这里只做一件事：**同一时刻只让一个
 * writer 写公司数据**。第二个 writer 仍能起 DSH 会话（不 brick 应用），但公司数据命令/自举/
 * 成品目录停写，并在启动输出点名 holder。崩溃留下的 stale lock 靠 PID 存活判定接管。
 *
 * 边界：lease 不提供事务、不跨机器、不防同进程内两个 fiber 的并发（DSH 组合层负责 dispose）；
 * 它是“防静默互写”的护栏，不是高可用锁。
 */
import { createHash, randomUUID } from 'node:crypto'
import {
  canonicalRealPath,
  isCaseInsensitivePlatform,
  lstatEntry,
  readHostTextStrict,
  touchHostPath,
  unlinkHostPath,
  writeFileExclusive,
} from '../fs/safe-file.ts'
import { hostname } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { blockCompanyWrites, unblockCompanyWrites } from './write-gate.ts'
import { writeFailureClause } from '../fs/write-failure.ts'
import { isRecord } from '../../lib/shared/guards.ts'
import { errorMessage, warnUnlessLockContention, warnUnlessMissingFile, warnUnlessSyntaxError } from '../../lib/shared/error-message.ts'

export const LEASE_FILENAME = 'company-pack.lock'

export interface LeaseHolder {
  readonly schema: 1
  readonly pid: number
  readonly token: string
  readonly startedAt: string
  readonly procStartToken?: string
}

/** 从 Linux `/proc/<pid>/stat` 提取第 22 列 starttime ticks（从最后一个 `") "` 起第 20 字段）。 */
export function parseLinuxProcStartTicks(statText: string): string | undefined {
  const closeParen = statText.lastIndexOf(') ')
  if (closeParen === -1) return undefined
  const fields = statText.slice(closeParen + 2).trim().split(/\s+/u)
  const ticks = fields[19]
  return typeof ticks === 'string' && /^\d+$/u.test(ticks) ? ticks : undefined
}

/** 从 Linux `/proc` 构造进程启动指纹（可注入只读 `/proc` 读取器以供无 mock 单测覆盖）。 */
export function readProcStartToken(
  targetPid: number,
  readProcText: (path: string) => string = readHostTextStrict,
): string | undefined {
  if (!Number.isSafeInteger(targetPid) || targetPid <= 0) return undefined
  try {
    const ticks = parseLinuxProcStartTicks(readProcText(`/proc/${String(targetPid)}/stat`))
    if (ticks === undefined) return undefined
    let bootId = 'noboot'
    try {
      const rawBootId = readProcText('/proc/sys/kernel/random/boot_id').trim()
      if (rawBootId !== '') bootId = rawBootId
    } catch (error: unknown) {
      // intentional-fallback: boot_id may be unreadable in restricted sandboxes
      warnUnlessMissingFile('company-pack:lease boot_id', error)
    }
    let pid1Ticks = '0'
    try {
      pid1Ticks = parseLinuxProcStartTicks(readProcText('/proc/1/stat')) ?? '0'
    } catch (error: unknown) {
      // intentional-fallback: /proc/1/stat may be restricted; still distinguish by boot_id + hostname + pid ticks
      warnUnlessMissingFile('company-pack:lease pid1 stat', error)
    }
    return `${bootId}:${hostname()}:${pid1Ticks}:${ticks}`
  } catch (error: unknown) {
    // intentional-fallback: non-Linux hosts or exited processes have no /proc/<pid>/stat
    warnUnlessMissingFile('company-pack:lease proc stat', error)
    return undefined
  }
}

function defaultProcStartToken(targetPid: number): string | undefined {
  return readProcStartToken(targetPid)
}

export type LeaseResult =
  | { readonly acquired: true; readonly path: string; readonly release: () => void; readonly warning?: string }
  | { readonly acquired: false; readonly path: string; readonly reason: string; readonly reasonEn: string; readonly holder?: LeaseHolder }

interface HeldLease {
  readonly holder: LeaseHolder
  refs: number
  timer?: ReturnType<typeof setInterval>
}

/** 心跳间隔：持有者每 30s touch 一次锁文件 mtime。 */
export const LEASE_HEARTBEAT_MS = 30_000
/** 超过这个 mtime age 且 PID 存活 = 很可能是 PID 复用留下的旧锁（真 writer 会持续心跳）。 */
export const LEASE_STALE_MS = 120_000
/** 新建 0 字节锁（wx 与 write 之间的短暂窗口）的宽限期（BUG-1000）。 */
export const LEASE_EMPTY_GRACE_MS = 2_000

const held = new Map<string, HeldLease>()

/** lease 文件路径（`<DSH_HOME>/company-pack.lock`）。 */
export const leasePath = (dshHome: string): string => join(dshHome, LEASE_FILENAME)

/** 规范化后的内存持锁键：只规范化父目录（防止 symlink 别名 dshHome 绕过重入表），保留叶文件名（防止叶软链绕过拒绝检查）。 */
const heldKey = (path: string): string => {
  const joined = join(canonicalRealPath(dirname(path)), basename(path))
  return isCaseInsensitivePlatform() ? joined.toLowerCase() : joined
}

function isAlive(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** 锁文件 mtime 距今毫秒（不跟随 symlink）；读不到返回 Infinity（按 stale）。 */
function leaseAgeMs(path: string, now: Date): number {
  const info = lstatEntry(path)
  if (info === null) return Number.POSITIVE_INFINITY
  if (info.isSymbolicLink() || !info.isFile()) return 0
  return Math.max(0, now.getTime() - info.mtimeMs)
}

function readRegularLockText(path: string): string | null {
  const info = lstatEntry(path, { propagateErrors: true })
  if (info === null || info.isSymbolicLink() || !info.isFile()) return null
  return readHostTextStrict(path)
}

/** 心跳：只在非软链普通文件且 token 仍属于自己时 touch mtime，不覆盖别人的锁。 */
export function touchLease(path: string, token: string): boolean {
  try {
    const raw = readRegularLockText(path)
    if (raw === null) return false
    const current = parseHolder(raw)
    if (current?.token !== token) return false
    const now = new Date()
    touchHostPath(path, now, now)
    return true
  } catch (error: unknown) {
    // intentional-fallback: lock removed or replaced; old writer must pause writes
    warnUnlessMissingFile('company-pack:touchLease', error)
    return false
  }
}

function parseHolder(text: string): LeaseHolder | null {
  try {
    const raw: unknown = JSON.parse(text)
    if (!isRecord(raw)) return null
    if (raw.schema !== 1 || typeof raw.pid !== 'number' || typeof raw.token !== 'string' || typeof raw.startedAt !== 'string') return null
    if (raw.procStartToken !== undefined && typeof raw.procStartToken !== 'string') return null
    return {
      schema: 1,
      pid: raw.pid,
      token: raw.token,
      startedAt: raw.startedAt,
      ...(raw.procStartToken === undefined ? {} : { procStartToken: raw.procStartToken }),
    }
  } catch (error: unknown) {
    // intentional-fallback: corrupt lease JSON treated as unreadable holder
    warnUnlessSyntaxError('company-pack:parseHolder', error)
    return null
  }
}

function releaseLease(key: string, path: string): void {
  const entry = held.get(key)
  if (entry === undefined) return
  if (entry.refs > 1) { entry.refs -= 1; return }
  if (entry.timer !== undefined) clearInterval(entry.timer)
  try {
    const raw = readRegularLockText(path)
    const current = raw === null ? null : parseHolder(raw)
    if (current?.token === entry.holder.token) unlinkHostPath(path)
  } catch (error: unknown) {
    // intentional-fallback: file already removed/replaced; do not delete another holder's lock
    warnUnlessMissingFile('company-pack:releaseLease cleanup', error)
  }
  held.delete(key)
}

function makeRelease(key: string, path: string): () => void {
  let released = false
  return () => {
    if (released) return
    released = true
    releaseLease(key, path)
  }
}

/** 只读租约状态快照（供 `/company-diagnostics status` 展示，零写入）。 */
export interface CompanyLeaseStatus {
  readonly state: 'held-self' | 'held-other' | 'unlocked'
  readonly path: string
  readonly pid?: number
  readonly startedAt?: string
}

/** 只读检查当前 home 的 writer lease 状态（同时校验盘上 token，避免掉锁未到心跳前谎报 held-self）。 */
export function readCompanyLeaseStatus(dshHome: string): CompanyLeaseStatus {
  const path = leasePath(dshHome)
  const local = held.get(heldKey(path))
  let onDisk: LeaseHolder | null = null
  try {
    const raw = readRegularLockText(path)
    if (raw !== null) onDisk = parseHolder(raw)
  } catch (error: unknown) {
    // intentional-fallback: absent or unreadable lock file treated as unlocked on disk
    warnUnlessMissingFile('company-pack:readCompanyLeaseStatus', error)
  }
  if (local !== undefined) {
    if (onDisk?.token === local.holder.token) {
      return { state: 'held-self', path, pid: local.holder.pid, startedAt: local.holder.startedAt }
    }
    if (onDisk !== null) {
      return { state: 'held-other', path, pid: onDisk.pid, startedAt: onDisk.startedAt }
    }
    return { state: 'unlocked', path }
  }
  if (onDisk !== null) {
    return { state: 'held-other', path, pid: onDisk.pid, startedAt: onDisk.startedAt }
  }
  return { state: 'unlocked', path }
}

/**
 * Record-scoped exclusive takeover guard (matching DSH atomic-write):
 * `<lock>.takeover-<sha256(dev:ino:raw).slice(0,16)>` ensures a crashed claim for one dead record
 * never permanently deadlocks recovery of future records (BUG-1000).
 */
function withTakeoverGuard(path: string, recordFingerprint: string, operation: () => boolean): boolean {
  const suffix = createHash('sha256').update(recordFingerprint).digest('hex').slice(0, 16)
  const guardPath = `${path}.takeover-${suffix}`
  const token = randomUUID()
  try {
    writeFileExclusive(guardPath, `${String(process.pid)}:${token}\n`)
  } catch (error: unknown) {
    // intentional-fallback: contention on takeover guard returns false
    warnUnlessLockContention('company-pack:takeover guard write', error)
    return false
  }
  try {
    return operation()
  } finally {
    try {
      const raw = readRegularLockText(guardPath)
      if (raw !== null && raw.trim() === `${String(process.pid)}:${token}`) {
        unlinkHostPath(guardPath)
      }
    } catch (cleanupError: unknown) {
      // intentional-fallback: takeover guard already removed or replaced
      warnUnlessMissingFile('company-pack:takeover guard cleanup', cleanupError)
    }
  }
}

/**
 * 获取/共享同 home 的 writer lease。
 * @param dshHome - DSH home。
 * @param now - 时钟（测试注入）。
 * @param pid - 当前进程号（测试注入）。
 * @param onLost - 心跳检测到锁被外部接管时的只读通知回调。
 * @returns 已获取（含 release），或点名 holder 的拒绝。
 */
export function acquireCompanyLease(
  dshHome: string,
  now: Date = new Date(),
  pid: number = process.pid,
  onLost?: (reason: string) => void,
  procStartTokenOf: (targetPid: number) => string | undefined = defaultProcStartToken,
  owner?: symbol,
): LeaseResult {
  const effectiveOwner = owner ?? Symbol('company-writer-lease')
  const path = leasePath(dshHome)
  const key = heldKey(path)
  const existing = held.get(key)
  if (existing !== undefined) {
    existing.refs += 1
    return {
      acquired: true,
      path,
      release: makeRelease(key, path),
    }
  }
  const selfStartToken = procStartTokenOf(pid)
  const holder: LeaseHolder = {
    schema: 1,
    pid,
    token: `${String(pid)}-${String(now.getTime())}-${randomUUID()}`,
    startedAt: now.toISOString(),
    ...(selfStartToken === undefined ? {} : { procStartToken: selfStartToken }),
  }
  const text = `${JSON.stringify(holder, null, 2)}\n`
  const finishAcquired = (takeoverInfo: { readonly holder: LeaseHolder; readonly reason: 'fingerprint' | 'mtime' } | null): LeaseResult => {
    unblockCompanyWrites(effectiveOwner)
    const timer = setInterval(() => {
      if (!touchLease(path, holder.token)) {
        clearInterval(timer)
        if (held.get(key)?.holder.token === holder.token) held.delete(key)
        const reason = 'writer lease 已被接管（盘上 token 已变化），本 host 停止写公司数据'
        blockCompanyWrites(reason, 'Writer lease was taken over (on-disk token changed); this host paused company data writes.', effectiveOwner)
        onLost?.(reason)
      }
    }, LEASE_HEARTBEAT_MS)
    ;(timer as unknown as { unref?: () => void }).unref?.()
    held.set(key, { holder, refs: 1, timer })
    const takeoverReason = takeoverInfo?.reason === 'fingerprint' ? 'fingerprint mismatch' : 'mtime expired'
    const takeoverWarning = takeoverInfo === null
      ? undefined
      : `接管了 stale writer lease（pid ${String(takeoverInfo.holder.pid)}，PID 存活但锁已失效；可能是 PID 复用） [${takeoverReason}]`
    return {
      acquired: true,
      path,
      ...(takeoverWarning === undefined ? {} : { warning: takeoverWarning }),
      release: makeRelease(key, path),
    }
  }
  let takeover: { readonly holder: LeaseHolder; readonly reason: 'fingerprint' | 'mtime' } | null = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      writeFileExclusive(path, text)
      return finishAcquired(takeover)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
        // BUG-653：不回显主机绝对路径（锁文件名也在原文里）；只留 errno 码。
        return {
          acquired: false,
          path,
          reason: `无法写 writer lease：${writeFailureClause(error, zh => zh)}`,
          reasonEn: `Cannot write writer lease: ${writeFailureClause(error, (_zh, en) => en)}`,
        }
      }
    }
    // 锁路径可能是目录/symlink（BUG-124）：形状先 fail loud，不把「读不了」当竞争。
    let lockInfo
    try {
      lockInfo = lstatEntry(path, { propagateErrors: true })
      if (lockInfo === null) continue
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      return {
        acquired: false,
        path,
        reason: `Writer lease is unreadable, refusing takeover: ${writeFailureClause(error, (_zh, en) => en)}`,
        reasonEn: `Writer lease is unreadable, refusing takeover: ${writeFailureClause(error, (_zh, en) => en)}`,
      }
    }
    if (lockInfo.isSymbolicLink()) {
      return {
        acquired: false,
        path,
        reason: `writer lease 路径是 symlink，拒绝：${path}（请手工删除该链接后重试）`,
        reasonEn: `Writer lease path is a symlink, refusing: ${path} (remove the symlink manually and retry)`,
      }
    }
    if (!lockInfo.isFile()) {
      return {
        acquired: false,
        path,
        reason: `writer lease 路径不是普通文件（目录？）：${path}（删除后重试）`,
        reasonEn: `Writer lease path is not a regular file (directory?): ${path} (remove it and retry)`,
      }
    }
    let rawBefore = ''
    let current: LeaseHolder | null = null
    try {
      rawBefore = readHostTextStrict(path)
      current = parseHolder(rawBefore)
    } catch (error) {
      // 不可读 ≠ stale：EACCES/EPERM 的活锁不能删除后抢占（BUG-254）；ENOENT 可重试。
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      return {
        acquired: false,
        path,
        reason: `writer lease 不可读，拒绝接管：${errorMessage(error)}`,
        reasonEn: `Writer lease is unreadable, refusing takeover: ${errorMessage(error)}`,
      }
    }
    // 新建 0 字节文件可能正处于另一进程 wx → write 的短暂窗口内，给予宽限不误删（BUG-1000）。
    if (current === null && rawBefore.trim() === '' && leaseAgeMs(path, now) <= LEASE_EMPTY_GRACE_MS) {
      return {
        acquired: false,
        path,
        reason: 'Writer lease is being created (refusing takeover during grace window)',
        reasonEn: 'Writer lease is being created (refusing takeover during grace window)',
      }
    }
    if (current !== null && current.pid !== pid) {
      const age = leaseAgeMs(path, now)
      // PID 存活 + 进程启动指纹未冲突 + 心跳新鲜 = 真 writer；容器重建复用低 PID 或锁过期均按 stale 接管（BUG-106/760）。
      const alive = isAlive(current.pid)
      const liveHolderToken = alive ? procStartTokenOf(current.pid) : undefined
      const sameInstance = !(
        typeof current.procStartToken === 'string'
        && typeof liveHolderToken === 'string'
        && current.procStartToken !== liveHolderToken
      )
      if (alive && sameInstance && age <= LEASE_STALE_MS) {
        return {
          acquired: false,
          path,
          reason: `另一个 writer 正在使用这个 home（pid ${String(current.pid)}）`,
          reasonEn: `Another writer is using this home (pid ${String(current.pid)})`,
          holder: current,
        }
      }
      if (alive) takeover = { holder: current, reason: sameInstance ? 'mtime' : 'fingerprint' }
    }
    // 独占 record-scoped takeover 护栏 + inode/dev/内容复核后才删旧锁并写入新锁，防并发双写竞态（BUG-1000）。
    const fingerprint = `${String(lockInfo.dev)}:${String(lockInfo.ino)}:${rawBefore}`
    const replaced = withTakeoverGuard(path, fingerprint, () => {
      try {
        const infoNow = lstatEntry(path, { propagateErrors: true })
        if (infoNow === null) {
          writeFileExclusive(path, text)
          return true
        }
        if (infoNow.isSymbolicLink() || !infoNow.isFile()) return false
        if (infoNow.ino !== lockInfo.ino || infoNow.dev !== lockInfo.dev) return false
        const rawNow = readHostTextStrict(path)
        if (rawNow !== rawBefore) return false
        unlinkHostPath(path)
        writeFileExclusive(path, text)
        return true
      } catch (takeoverError: unknown) {
        // intentional-fallback: takeover race or IO error fails closed
        warnUnlessLockContention('company-pack:lease takeover', takeoverError)
        return false
      }
    })
    if (replaced) return finishAcquired(takeover)
    return {
      acquired: false,
      path,
      reason: 'Writer lease contention failed (another process is taking over)',
      reasonEn: 'Writer lease contention failed (another process is taking over)',
    }
  }
  return {
    acquired: false,
    path,
    reason: 'writer lease 竞争失败（另一个进程抢先）',
    reasonEn: 'Writer lease contention failed (another process acquired it first)',
  }
}
