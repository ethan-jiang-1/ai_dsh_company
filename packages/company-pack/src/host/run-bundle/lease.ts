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
import { randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { blockCompanyWrites, unblockCompanyWrites } from './write-gate.ts'
import { writeFailureClause } from '../fs/write-failure.ts'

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

function defaultProcStartToken(targetPid: number): string | undefined {
  if (!Number.isSafeInteger(targetPid) || targetPid <= 0) return undefined
  try {
    const ticks = parseLinuxProcStartTicks(readFileSync(`/proc/${String(targetPid)}/stat`, 'utf8'))
    if (ticks === undefined) return undefined
    let bootId = 'noboot'
    try {
      const rawBootId = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()
      if (rawBootId !== '') bootId = rawBootId
    } catch {
      /* intentional-fallback: boot_id may be unreadable in restricted sandboxes */
    }
    let pid1Ticks = '0'
    try {
      pid1Ticks = parseLinuxProcStartTicks(readFileSync('/proc/1/stat', 'utf8')) ?? '0'
    } catch {
      /* intentional-fallback: /proc/1/stat may be restricted; still distinguish by boot_id + hostname + pid ticks */
    }
    return `${bootId}:${hostname()}:${pid1Ticks}:${ticks}`
  } catch {
    /* intentional-fallback: non-Linux hosts or exited processes have no /proc/<pid>/stat */
    return undefined
  }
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

const held = new Map<string, HeldLease>()

/** lease 文件路径（`<DSH_HOME>/company-pack.lock`）。 */
export const leasePath = (dshHome: string): string => join(dshHome, LEASE_FILENAME)

function isAlive(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** 锁文件 mtime 距今毫秒；读不到返回 Infinity（按 stale）。 */
function leaseAgeMs(path: string, now: Date): number {
  try { return Math.max(0, now.getTime() - statSync(path).mtimeMs) } catch { return Number.POSITIVE_INFINITY }
}

/** 心跳：只在 token 仍属于自己时 touch mtime，不覆盖别人的锁。 */
export function touchLease(path: string, token: string): boolean {
  try {
    const current = parseHolder(readFileSync(path, 'utf8'))
    if (current?.token !== token) return false
    const now = new Date()
    utimesSync(path, now, now)
    return true
  } catch {
    // 锁被删/替换：旧 writer 必须停止写，不能静默继续。
    return false
  }
}

function parseHolder(text: string): LeaseHolder | null {
  try {
    const raw = JSON.parse(text) as Partial<LeaseHolder>
    if (raw.schema !== 1 || typeof raw.pid !== 'number' || typeof raw.token !== 'string' || typeof raw.startedAt !== 'string') return null
    if (raw.procStartToken !== undefined && typeof raw.procStartToken !== 'string') return null
    return raw as LeaseHolder
  } catch {
    return null
  }
}

function releaseLease(path: string): void {
  const entry = held.get(path)
  if (entry === undefined) return
  if (entry.refs > 1) { entry.refs -= 1; return }
  if (entry.timer !== undefined) clearInterval(entry.timer)
  try {
    const current = parseHolder(readFileSync(path, 'utf8'))
    if (current?.token === entry.holder.token) unlinkSync(path)
  } catch { /* intentional-fallback: 文件已被删/替换，不删别人的锁 */ }
  held.delete(path)
}

function makeRelease(path: string): () => void {
  let released = false
  return () => {
    if (released) return
    released = true
    releaseLease(path)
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
  const local = held.get(path)
  let onDisk: LeaseHolder | null = null
  try {
    onDisk = parseHolder(readFileSync(path, 'utf8'))
  } catch {
    // intentional-fallback: 锁文件不存在或不可读按无盘上锁处理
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
): LeaseResult {
  const path = leasePath(dshHome)
  const existing = held.get(path)
  if (existing !== undefined) {
    existing.refs += 1
    return {
      acquired: true,
      path,
      release: makeRelease(path),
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
  let takeover: { readonly holder: LeaseHolder; readonly reason: 'fingerprint' | 'mtime' } | null = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      writeFileSync(path, text, { flag: 'wx' })
      unblockCompanyWrites()
      const timer = setInterval(() => {
        if (!touchLease(path, holder.token)) {
          clearInterval(timer)
          if (held.get(path)?.holder.token === holder.token) held.delete(path)
          const reason = 'writer lease 已被接管（盘上 token 已变化），本 host 停止写公司数据'
          blockCompanyWrites(reason, 'Writer lease was taken over (on-disk token changed); this host paused company data writes.')
          onLost?.(reason)
        }
      }, LEASE_HEARTBEAT_MS)
      ;(timer as unknown as { unref?: () => void }).unref?.()
      held.set(path, { holder, refs: 1, timer })
      const takeoverReason = takeover?.reason === 'fingerprint' ? 'fingerprint mismatch' : 'mtime expired'
      const takeoverWarning = takeover === null
        ? undefined
        : `接管了 stale writer lease（pid ${String(takeover.holder.pid)}，PID 存活但锁已失效；可能是 PID 复用） [${takeoverReason}]`
      return {
        acquired: true,
        path,
        ...(takeoverWarning === undefined ? {} : { warning: takeoverWarning }),
        release: makeRelease(path),
      }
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
    try { lockInfo = lstatSync(path) } catch { lockInfo = null }
    if (lockInfo !== null) {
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
    }
    let current: LeaseHolder | null = null
    try {
      current = parseHolder(readFileSync(path, 'utf8'))
    } catch (error) {
      // 不可读 ≠ stale：EACCES/EPERM 的活锁不能删除后抢占（BUG-254）；ENOENT 可重试。
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      return {
        acquired: false,
        path,
        reason: `writer lease 不可读，拒绝接管：${(error as Error).message}`,
        reasonEn: `Writer lease is unreadable, refusing takeover: ${(error as Error).message}`,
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
    // 同 pid 但没有进程内登记 = 上次异常残留；stale/坏文件都清掉后重试一次。
    try { unlinkSync(path) } catch { /* intentional-fallback: another writer may have already removed the stale lock */ }
  }
  return {
    acquired: false,
    path,
    reason: 'writer lease 竞争失败（另一个进程抢先）',
    reasonEn: 'Writer lease contention failed (another process acquired it first)',
  }
}
