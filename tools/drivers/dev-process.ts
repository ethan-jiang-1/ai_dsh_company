/**
 * 开发态进程判活、`lsof` 持锁扫描、同 Home 幽灵清理与实时黑匣子探测驱动（tools/drivers/）。
 *
 * 为什么在 tools/drivers/：本模块执行 `ps` / `lsof` / `kill` 与本地 HTTP `fetch`，按分层纪律
 * （tests/repo/structure/layering.spec.ts）严禁进入 tools/lib/；纯解析/判据与格式化全部复用
 * tools/lib/core/dev-instance.ts。
 */
import { execFileSync } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { createServer } from 'node:net'
import {
  COMPANY_LEASE_STALE_MS,
  classifyHomeArgInCommand,
  evaluateDshOpenNames,
  extractExpectedPort,
  formatLiveProbeText,
  isPermissionError,
  matchesDshCommandLine,
  openNamesTouchForeignDshLock,
  openNamesTouchHome,
  parseListeningPortsByPid,
  parseLsofFieldNames,
  readHomeInstanceLedgers,
  redactDiagText,
  resolvePhysicalPath,
  type HomeInstanceLedgerEntry,
  type LiveProbeReport,
} from '../lib/core/dev-instance.ts'
import { devHomeStatus } from '../lib/core/runtime-home.ts'
import { unknownText } from '../lib/core/window-contract.ts'
import { pickSessionLog } from '../lib/session/session-log-generation.ts'
import { zstdText } from './zstd.ts'

/**
 * 缺省端口冲突预检：在目标 host（缺省 127.0.0.1，与 DSH Web 缺省一致）上短命试绑一次，
 * 起窗之前把「被占」从 boot 里的 EADDRINUSE 栈提前成一句可操作的报错。
 */
export async function isPortAvailable(port: number, host = '127.0.0.1'): Promise<boolean> {
  return await new Promise<boolean>((resolveAvailable, rejectAvailable) => {
    const server = createServer()
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolveAvailable(false)
      else rejectAvailable(error)
    })
    server.listen({ host, port, exclusive: true }, () => {
      server.close(() => { resolveAvailable(true) })
    })
  })
}

interface CmdSafeResult {
  readonly ok: boolean
  readonly stdout: string
  readonly stderr: string
  readonly eperm: boolean
  readonly error: string | undefined
}

export interface PidVerifyContext {
  readonly home?: string | undefined
  readonly url?: string | undefined
  readonly startedAt?: unknown
  readonly knownOpenNames?: readonly string[]
}

export interface LiveHolderRecord {
  pid: number
  ports: number[]
  isDsh: boolean
  openFiles: string[]
  lockedSessions: { sessionId: string; lockPath: string }[]
  hasCompanyLease: boolean
  leaseState?: string
}

export interface FindLiveHomeHoldersResult {
  readonly available: boolean
  readonly error: string | undefined
  readonly holders: LiveHolderRecord[]
}

export type LiveBlackboxResult = NonNullable<LiveProbeReport['liveBlackbox']>
export type LiveInventoryResult = NonNullable<LiveProbeReport['liveInventory']>

export interface LiveDevStateReport extends LiveProbeReport {
  readonly schemaVersion: 1
  readonly scannedAt: string
  readonly repoRoot: string
  readonly home: string
  readonly profile: string
}

function asRec(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function runCmdSafe(bin: string, args: readonly string[], extraEnv?: Record<string, string>): CmdSafeResult {
  try {
    return {
      ok: true,
      stdout: execFileSync(bin, args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        ...(extraEnv !== undefined ? { env: { ...process.env, ...extraEnv } } : {}),
      }),
      stderr: '',
      eperm: false,
      error: undefined,
    }
  } catch (error: unknown) {
    const err = error as { stdout?: unknown; stderr?: unknown; message?: unknown }
    const stderr = unknownText(err.stderr).trim()
    return {
      ok: false,
      stdout: unknownText(err.stdout),
      stderr,
      eperm: isPermissionError(error),
      error: (stderr || unknownText(err.message, 'command failed')).trim(),
    }
  }
}

/** `lsof` 找不到任何符合条件句柄时会以退出码 1 返回空 stdout+stderr；只有权限拒绝/缺失/报错才算不可用。 */
function isLsofUnavailable(res: CmdSafeResult): boolean {
  return !res.ok && res.stdout === '' && (
    res.eperm || res.stderr !== '' || /command not found|ENOENT/i.test(res.error ?? '')
  )
}

function queryListeningPorts(): Map<number, number[]> {
  const res = runCmdSafe('lsof', ['-iTCP', '-sTCP:LISTEN', '-P', '-n', '-Fn'])
  if (!res.ok) return new Map()
  return parseListeningPortsByPid(res.stdout)
}

function processStartMatches(pid: number, startedAt: unknown, maxDiffMs = COMPANY_LEASE_STALE_MS): boolean {
  const startedMs = typeof startedAt === 'number'
    ? startedAt
    : (typeof startedAt === 'string' ? Date.parse(startedAt) : Number.NaN)
  if (!Number.isFinite(startedMs)) return false
  const res = runCmdSafe('ps', ['-p', String(pid), '-o', 'lstart='], { LC_ALL: 'C' })
  if (!res.ok) return false
  const lstartMs = Date.parse(res.stdout.trim())
  if (!Number.isFinite(lstartMs)) return false
  return Math.abs(lstartMs - startedMs) <= maxDiffMs
}

function pidMatchesLiveLedgerForHome(pid: number, absHome: string): boolean {
  const ledgers = readHomeInstanceLedgers(absHome)
  for (const entry of ledgers) {
    if (entry.pid !== pid && entry.dshPid !== pid) continue
    const port = extractExpectedPort(entry.url)
    if (port === undefined) continue
    const listenRes = runCmdSafe('lsof', ['-p', String(pid), '-a', '-iTCP', '-sTCP:LISTEN', '-P', '-n', '-Fn'])
    if (listenRes.ok && (parseListeningPortsByPid(listenRes.stdout).get(pid) ?? []).includes(port)) {
      return true
    }
  }
  return false
}

/**
 * 校验 `pid` 是否为真实存活的 DSH / `company` 进程，严防 PID 复用误杀无关进程。
 * 正常环境通过 `ps -p <pid> -o command=` 核验；当 `/bin/ps` 因受限沙箱报 `EPERM` 时，
 * 回退至 `lsof` 打开句柄（目标 `DSH_HOME` / `vendor/dsh`）与监听端口校验。
 */
export function verifyPidIsDshInstance(pid: unknown, context: PidVerifyContext = {}): boolean {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
  } catch (error: unknown) {
    if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 'EPERM')) {
      return false
    }
  }

  const expectedPort = extractExpectedPort(context.url)
  const psRes = runCmdSafe('ps', ['-p', String(pid), '-o', 'command='])
  if (psRes.ok) {
    if (!matchesDshCommandLine(psRes.stdout)) return false
    if (expectedPort !== undefined) {
      const listenRes = runCmdSafe('lsof', ['-p', String(pid), '-a', '-iTCP', '-sTCP:LISTEN', '-P', '-n', '-Fn'])
      if (!isLsofUnavailable(listenRes)) {
        const listeningPorts = listenRes.ok ? (parseListeningPortsByPid(listenRes.stdout).get(pid) ?? []) : []
        if (!listeningPorts.includes(expectedPort)) return false
      }
      return true
    }

    if (typeof context.home === 'string' && context.home !== '') {
      const absHome = resolvePhysicalPath(context.home)
      const homeArgRelation = classifyHomeArgInCommand(psRes.stdout, absHome)
      if (homeArgRelation === 'mismatch') return false
      if (homeArgRelation === 'match') return true

      if (Array.isArray(context.knownOpenNames) && openNamesTouchHome(context.knownOpenNames, absHome)) {
        return true
      }

      const fdRes = runCmdSafe('lsof', ['-p', String(pid), '-Fn'])
      if (!isLsofUnavailable(fdRes)) {
        const openNames = fdRes.ok ? [...(parseLsofFieldNames(fdRes.stdout).get(pid) ?? [])] : []
        if (openNamesTouchHome(openNames, absHome)) return true
        if (openNamesTouchForeignDshLock(openNames, absHome)) return false
        if (pidMatchesLiveLedgerForHome(pid, absHome)) return true
        if (context.startedAt !== undefined) return processStartMatches(pid, context.startedAt)
        return false
      }
    }
    return true
  }
  if (!psRes.eperm) {
    return false
  }

  const fdRes = runCmdSafe('lsof', ['-p', String(pid), '-Fn'])
  if (!fdRes.ok) return false
  const openNames = [...(parseLsofFieldNames(fdRes.stdout).get(pid) ?? [])]
  const listenRes = runCmdSafe('lsof', ['-p', String(pid), '-a', '-iTCP', '-sTCP:LISTEN', '-P', '-n', '-Fn'])
  const listeningPorts = listenRes.ok ? (parseListeningPortsByPid(listenRes.stdout).get(pid) ?? []) : []
  const evalCtx = {
    ...(context.home === undefined ? {} : { home: context.home }),
    ...(context.url === undefined ? {} : { url: context.url }),
  }
  return evaluateDshOpenNames(openNames, listeningPorts, evalCtx)
}

/**
 * 扫描持有指定隔离 `home` 下文件句柄或 `session.lock` / `company-pack.lock` 的活进程。
 * 若 `lsof` 不可用或报权限拒绝，显式返回 `available: false` 以便调用方降级告警而不谎报无锁冲突。
 */
export function findLiveHomeHolders(home: string): FindLiveHomeHoldersResult {
  let absHome = resolve(home)
  try { absHome = realpathSync(absHome) } catch { /* not created yet */ }
  if (!existsSync(absHome)) {
    return { available: true, error: undefined, holders: [] }
  }
  const res = runCmdSafe('lsof', ['-Fn', '+D', absHome])
  if (isLsofUnavailable(res)) {
    // any EPERM, missing binary, or non-empty stderr must report `available: false` (never lie "no locks").
    return { available: false, error: res.error ?? 'lsof unavailable', holders: [] }
  }
  const filesByPid = res.stdout === '' ? new Map<number, Set<string>>() : parseLsofFieldNames(res.stdout)
  const portsByPid = queryListeningPorts()
  const holders: LiveHolderRecord[] = []
  for (const [pid, nameSet] of filesByPid) {
    const rawNames = [...nameSet]
    const openFiles = rawNames.map((name) => {
      let abs = resolve(name)
      try { abs = realpathSync(abs) } catch { /* non-file socket/pipe */ }
      return abs.startsWith(`${absHome}/`) ? relative(absHome, abs) : name
    }).sort()
    const lockedSessions: { sessionId: string; lockPath: string }[] = []
    let hasCompanyLease = false
    for (const rel of openFiles) {
      const match = /^sessions\/[^/]+\/([^/]+)\/session\.lock$/u.exec(rel)
      if (match?.[1] !== undefined) lockedSessions.push({ sessionId: match[1], lockPath: rel })
      if (rel === 'company-pack.lock') hasCompanyLease = true
    }
    const ports = portsByPid.get(pid) ?? []
    const isDsh = verifyPidIsDshInstance(pid, { home: absHome, knownOpenNames: rawNames })
    holders.push({ pid, ports, isDsh, openFiles, lockedSessions, hasCompanyLease })
  }

  // `lease.ts` 以 wx 写盘+关 fd+utimes 心跳方式持锁，无会话时 `lsof +D` 看不到 `company-pack.lock`，需补扫盘面 lease。
  const lease = readCompanyLeaseFile(absHome)
  const leaseHeld = lease.state === 'held' || lease.state === 'held-unverified'
  if (leaseHeld && typeof lease.pid === 'number') {
    // BUG-1139：holder 合成一律活体验真（不直接信任 lease.isDsh 的磁盘/快照值）；held-unverified 永不当已验真。
    const leaseIsDsh = lease.state === 'held' && verifyPidIsDshInstance(lease.pid, {
      home: absHome,
      ...(lease.startedAt === undefined ? {} : { startedAt: lease.startedAt }),
    })
    const existing = holders.find(h => h.pid === lease.pid)
    if (existing !== undefined) {
      existing.hasCompanyLease = true
      existing.leaseState = lease.state
      if (leaseIsDsh) existing.isDsh = true
    } else {
      holders.push({
        pid: lease.pid,
        ports: portsByPid.get(lease.pid) ?? [],
        isDsh: leaseIsDsh,
        openFiles: [],
        lockedSessions: [],
        hasCompanyLease: true,
        leaseState: lease.state,
      })
    }
  }

  holders.sort((a, b) => a.pid - b.pid)
  return { available: true, error: undefined, holders }
}

/** 发送信号优雅停止指定单个已验真 PID（不盲杀进程组，防波及同组兄弟进程）。 */
export function terminatePid(pid: unknown, signal: NodeJS.Signals = 'SIGTERM'): void {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return
  try {
    process.kill(pid, signal)
  } catch { /* 已退出 */ }
}

/**
 * 停止指定隔离 `home` 下所有已确认属于 DSH 的持锁/残留进程（严禁触碰 `~/.dsh`；默认排除自身及父进程）。
 */
export async function stopHomeDshHolders({
  home,
  excludePids = [],
}: {
  readonly home: string
  readonly excludePids?: readonly number[]
}): Promise<{ readonly available: boolean; readonly error: string | undefined; readonly stoppedPids: number[] }> {
  const status = devHomeStatus(home)
  if (status.kind !== 'ok') {
    throw new Error(`stop-home-holders: ${status.warning}`)
  }
  const absHome = status.home
  const excluded = new Set([
    process.pid,
    ...(process.ppid > 1 ? [process.ppid] : []),
    ...excludePids,
  ])
  const scan = findLiveHomeHolders(absHome)
  if (!scan.available) {
    return { available: false, error: scan.error, stoppedPids: [] }
  }
  const lease = readCompanyLeaseFile(absHome)
  // BUG-1139：SIGTERM 前与 SIGKILL 前同一活体验真判据（防扫描后 PID 被复用误杀）。
  const targets = scan.holders.filter(h => h.isDsh && !excluded.has(h.pid) && verifyPidIsDshInstance(h.pid, {
    home: absHome,
    ...(h.hasCompanyLease && lease.startedAt !== undefined ? { startedAt: lease.startedAt } : {}),
  }))
  if (targets.length === 0) {
    return { available: true, error: undefined, stoppedPids: [] }
  }
  for (const h of targets) {
    console.error(
      `dev-instance: 收掉同 home 残留 dsh 实例（pid ${String(h.pid)}, ports=[${h.ports.join(',') || 'none'}],`
      + ` locks=${String(h.lockedSessions.length)}）`,
    )
    terminatePid(h.pid, 'SIGTERM')
  }
  const deadline = Date.now() + 5_000
  while (Date.now() < deadline) {
    const alive = targets.filter((h) => {
      try { process.kill(h.pid, 0); return true } catch { return false }
    })
    if (alive.length === 0) break
    await new Promise<void>((resolveSleep) => { setTimeout(resolveSleep, 200) })
  }
  for (const h of targets) {
    if (verifyPidIsDshInstance(h.pid, {
      home: absHome,
      knownOpenNames: h.openFiles.map(rel => join(absHome, rel)),
      ...(h.hasCompanyLease && lease.startedAt !== undefined ? { startedAt: lease.startedAt } : {}),
    })) {
      terminatePid(h.pid, 'SIGKILL')
    }
  }
  return { available: true, error: undefined, stoppedPids: targets.map(h => h.pid) }
}

interface LiveSessionAuth {
  readonly origin: string
  readonly cookie: string
}

/** 通过 `?token=` 交换一次 DSH Web 会话 cookie 串。 */
async function exchangeLiveCookie(url: string, signal: AbortSignal): Promise<LiveSessionAuth> {
  const parsedUrl = new URL(url)
  const boot = await fetch(url, { redirect: 'manual', signal })
  const cookie = boot.headers.getSetCookie().map(entry => entry.split(';')[0] ?? '').join('; ')
  return { origin: parsedUrl.origin, cookie }
}

async function withLiveSessionFetch<T>(
  url: unknown,
  timeoutMs: number,
  preAuth: LiveSessionAuth | undefined,
  perform: (auth: LiveSessionAuth, signal: AbortSignal) => Promise<T>,
): Promise<T | { readonly ok: false; readonly reason: string }> {
  if (typeof url !== 'string' || url === '') return { ok: false, reason: 'no instance URL recorded' }
  try {
    const ac = new AbortController()
    const timer = setTimeout(() => { ac.abort() }, timeoutMs)
    try {
      const auth = preAuth ?? await exchangeLiveCookie(url, ac.signal)
      return await perform(auth, ac.signal)
    } finally {
      clearTimeout(timer)
    }
  } catch (error: unknown) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

/** 换取 token cookie 并拉取运行中实例的 `/api/dev-diag/snapshot`。 */
export async function fetchLiveBlackbox(
  url: unknown,
  timeoutMs = 1500,
  preAuth?: LiveSessionAuth,
): Promise<LiveBlackboxResult & { readonly status?: number }> {
  return withLiveSessionFetch(url, timeoutMs, preAuth, async (auth, signal) => {
    const target = `${auth.origin}/api/dev-diag/snapshot`
    const headers: Record<string, string> = auth.cookie.length > 0 ? { cookie: auth.cookie } : {}
    const res = await fetch(target, { headers, signal })
    if (res.status === 404) return { ok: false, status: 404, reason: 'dev-tab-diag overlay not mounted in this instance' }
    if (!res.ok) return { ok: false, status: res.status, reason: `HTTP ${String(res.status)}` }
    const snapshot = await res.json() as LiveBlackboxResult['snapshot']
    return { ok: true, ...(snapshot === undefined ? {} : { snapshot }) }
  })
}

/** 调用运行时 `/api/pluginInventory/list` 汇总 Loader fiber 与 preset 健康度。 */
export async function fetchLivePluginInventory(
  url: unknown,
  timeoutMs = 1500,
  preAuth?: LiveSessionAuth,
): Promise<LiveInventoryResult & { readonly status?: number; readonly metaErrorCount?: number }> {
  return withLiveSessionFetch(url, timeoutMs, preAuth, async (auth, signal) => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      ...(auth.cookie.length > 0 ? { cookie: auth.cookie } : {}),
    }
    const res = await fetch(`${auth.origin}/api/pluginInventory/list`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ type: 'client-request', rpcId: 'diag-inv-1', method: 'pluginInventory/list', payload: { args: {} } }),
      signal,
    })
    if (res.status === 404) return { ok: false, status: 404, reason: 'pluginInventory/list endpoint unavailable (404)' }
    if (!res.ok) return { ok: false, status: res.status, reason: `HTTP ${String(res.status)}` }
    const body = asRec(await res.json())
    const resultRec = asRec(body?.result)
    if (resultRec?.ok !== true) {
      const errRec = asRec(resultRec?.error)
      return { ok: false, reason: redactDiagText(unknownText(errRec?.message, 'RPC error')) }
    }
    const value = asRec(resultRec.value) ?? {}
    const entries = (Array.isArray(value.entries) ? value.entries : []) as Record<string, unknown>[]
    const presets = (Array.isArray(value.agentPresets) ? value.agentPresets : []) as Record<string, unknown>[]
    const activeEntries = entries.filter(e => e.fiberPhase === 'active').length
    const pendingEntries = entries.filter(e => e.fiberPhase === 'pending' || e.fiberPhase === 'loading')
    const failedEntries = entries.filter(e => e.fiberPhase === 'failed')
    const metaErrors = entries.filter(e => asRec(e.meta)?.error !== undefined)
    const brokenPresets = presets.filter(p => p.broken !== undefined)
    type InvIssue = { phase?: string; entryId?: string; preset?: string; diagnostic?: unknown; moduleName?: string }
    const issues: InvIssue[] = [
      ...failedEntries.map((e): InvIssue => ({
        entryId: unknownText(e.entryId),
        moduleName: unknownText(e.moduleName),
        phase: 'failed',
        diagnostic: e.diagnostic ?? null,
      })),
      ...pendingEntries.slice(0, 10).map((e): InvIssue => ({
        entryId: unknownText(e.entryId),
        moduleName: unknownText(e.moduleName),
        phase: unknownText(e.fiberPhase),
      })),
      ...metaErrors.map((e): InvIssue => ({
        entryId: unknownText(e.entryId),
        moduleName: unknownText(e.moduleName),
        phase: 'meta-error',
        diagnostic: unknownText(asRec(e.meta)?.error),
      })),
      ...brokenPresets.map((p): InvIssue => ({
        preset: unknownText(p.id),
        phase: 'broken-preset',
        diagnostic: unknownText(p.broken),
      })),
    ].slice(0, 20)
    return {
      ok: true,
      totalEntries: entries.length,
      activeEntries,
      pendingCount: pendingEntries.length,
      failedCount: failedEntries.length,
      metaErrorCount: metaErrors.length,
      presetCount: presets.length,
      brokenPresetCount: brokenPresets.length,
      issues,
    }
  })
}

function readRawLines(filePath: string): string[] {
  if (!existsSync(filePath)) return []
  try {
    return readFileSync(filePath, 'utf8').split(/\r?\n/u).filter(Boolean)
  } catch {
    return []
  }
}

function readJsonlTail(filePath: string, limit = 20): Record<string, unknown>[] {
  const capped = Math.max(1, limit)
  let lines = readRawLines(filePath)
  if (lines.length < capped) {
    const rotated = readRawLines(`${filePath}.1`)
    if (rotated.length > 0) lines = [...rotated, ...lines]
  }
  if (lines.length === 0) return []
  const out: Record<string, unknown>[] = []
  for (const line of lines.slice(-capped)) {
    try {
      const parsed: unknown = JSON.parse(line)
      const rec = asRec(parsed)
      out.push(rec ?? { raw: redactDiagText(line).slice(0, 300) })
    } catch {
      out.push({ raw: redactDiagText(line).slice(0, 300) })
    }
  }
  return out
}

function readPlainHeadAndTail(logPath: string, totalBytes: number): string {
  const HEAD_BYTES = 64 * 1024
  const TAIL_BYTES = 1024 * 1024
  const fd = openSync(logPath, 'r')
  try {
    const headLen = Math.min(HEAD_BYTES, totalBytes)
    const headBuf = Buffer.allocUnsafe(headLen)
    const headRead = readSync(fd, headBuf, 0, headLen, 0)
    const headText = headBuf.subarray(0, headRead).toString('utf8')

    if (totalBytes <= HEAD_BYTES) return headText
    const tailOffset = Math.max(headLen, totalBytes - TAIL_BYTES)
    const tailLen = totalBytes - tailOffset
    const tailBuf = Buffer.allocUnsafe(tailLen)
    const tailRead = readSync(fd, tailBuf, 0, tailLen, tailOffset)
    let tailText = tailBuf.subarray(0, tailRead).toString('utf8')
    if (tailOffset > headLen) {
      const firstNewline = tailText.indexOf('\n')
      tailText = firstNewline >= 0 ? tailText.slice(firstNewline + 1) : ''
    }
    return `${headText}\n${tailText}`
  } finally {
    closeSync(fd)
  }
}

function readLatestWebLogTail(repoRoot: string, limit = 15): string[] {
  const webLogsDir = join(resolve(repoRoot), 'runtime', 'web-logs')
  if (!existsSync(webLogsDir)) return []
  try {
    const files = readdirSync(webLogsDir)
      .filter(name => name.endsWith('.log'))
      .map(name => ({ name, mtimeMs: statSync(join(webLogsDir, name)).mtimeMs }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
    const latest = files[0]
    if (latest === undefined) return []
    const text = readFileSync(join(webLogsDir, latest.name), 'utf8')
    return text.split(/\r?\n/u).filter(Boolean).slice(-Math.max(1, limit)).map(redactDiagText)
  } catch {
    return []
  }
}

/** 只判活，不判身份：沙箱 EPERM 仍视为活；用于观察/停止前的低权限预检。 */
export function isPidAlive(pid: unknown): boolean {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error: unknown) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'EPERM'
  }
}

interface CompanyLeaseStatus {
  readonly state: string
  readonly path: string
  readonly pid?: number
  readonly startedAt?: unknown
  readonly isDsh?: boolean
  readonly reason?: string
}

function readCompanyLeaseFile(absHome: string): CompanyLeaseStatus {
  const leasePath = join(absHome, 'company-pack.lock')
  if (!existsSync(leasePath)) return { state: 'unlocked', path: leasePath }
  try {
    const st = statSync(leasePath)
    const parsed = asRec(JSON.parse(readFileSync(leasePath, 'utf8')))
    if (parsed !== undefined && typeof parsed.pid === 'number') {
      const ageMs = Math.max(0, Date.now() - st.mtimeMs)
      if (ageMs > COMPANY_LEASE_STALE_MS) {
        return { state: 'stale', reason: 'heartbeat-expired', pid: parsed.pid, startedAt: parsed.startedAt, path: leasePath }
      }
      // 观察面与授权面分开：`--help`/诊断必须能报告「锁文件存在且 pid 活着」，
      // 即使沙箱 `ps` EPERM、命令面无法证明它是 DSH。只有验证为真才给 isDsh=true，
      // `stopHomeDshHolders` 仍只杀 isDsh 的进程，不会误杀 PID 复用者。
      if (verifyPidIsDshInstance(parsed.pid, { home: absHome, startedAt: parsed.startedAt })) {
        return { state: 'held', isDsh: true, pid: parsed.pid, startedAt: parsed.startedAt, path: leasePath }
      }
      if (isPidAlive(parsed.pid)) {
        return {
          state: 'held-unverified',
          isDsh: false,
          reason: 'pid-alive-unverified',
          pid: parsed.pid,
          startedAt: parsed.startedAt,
          path: leasePath,
        }
      }
      return { state: 'stale', isDsh: false, reason: 'pid-not-alive', pid: parsed.pid, startedAt: parsed.startedAt, path: leasePath }
    }
  } catch { /* ignore */ }
  return { state: 'unreadable', path: leasePath }
}

function readSessionSummary(sessionDirPath: string, projCacheDir: string) {
  const sessionId = basename(sessionDirPath)
  const lockPath = join(sessionDirPath, 'session.lock')
  let mtimeMs = 0
  let lockMtimeMs = 0
  let logBytes = 0
  try { mtimeMs = statSync(sessionDirPath).mtimeMs } catch { /* ignore */ }
  try { lockMtimeMs = statSync(lockPath).mtimeMs; mtimeMs = Math.max(mtimeMs, lockMtimeMs) } catch { /* ignore */ }

  let title: string | null = null
  let preset: string | null = null
  let turns = 0
  let lastHumanText: string | null = null
  let lastErrorText: string | null = null

  const projFile = join(projCacheDir, `${sessionId}.json`)
  if (existsSync(projFile)) {
    try {
      const proj = asRec(JSON.parse(readFileSync(projFile, 'utf8')))
      const rows = asRec(asRec(proj?.record)?.rows)
      const titleRow = asRec(rows?.title)
      if (typeof titleRow?.val === 'string') title = titleRow.val
      const presetRow = asRec(rows?.agentPreset)
      if (typeof presetRow?.val === 'string') preset = presetRow.val
      const statsRow = asRec(rows?.sessionStats)
      const statsVal = asRec(statsRow?.val)
      if (typeof statsVal?.turns === 'number') turns = statsVal.turns
      const titleInputVal = asRec(asRec(rows?.titleInput)?.val)
      const firstInput = titleInputVal?.first
      if (typeof firstInput === 'string' && firstInput.trim() !== '') {
        lastHumanText = redactDiagText(firstInput.trim()).slice(0, 120)
      }
    } catch { /* ignore */ }
  }

  const picked = pickSessionLog(sessionDirPath)
  if (picked !== undefined) {
    const logPath = join(sessionDirPath, picked.name)
    try {
      const st = statSync(logPath)
      logBytes = st.size
      mtimeMs = Math.max(mtimeMs, st.mtimeMs)
      if (logBytes > 0) {
        const rawText = picked.zstd
          ? (logBytes <= 4 * 1024 * 1024 ? zstdText(logPath, { maxBuffer: 64 * 1024 * 1024 }) : '')
          : (logBytes <= 2 * 1024 * 1024 ? readFileSync(logPath, 'utf8') : readPlainHeadAndTail(logPath, logBytes))
        let seenTurns = 0
        for (const line of rawText.split(/\r?\n/u)) {
          if (!line.trim()) continue
          try {
            const ev = asRec(JSON.parse(line))
            if (ev === undefined) continue
            const data = asRec(ev.data)
            if (ev.type === 'session' && typeof ev.preset === 'string') preset = ev.preset
            if (ev.type === 'session/title' && typeof data?.title === 'string') title = data.title
            if (ev.type === 'turn/start') seenTurns += 1
            if (ev.type === 'user/message' || ev.type === 'agent/inbox/spliced') {
              const insertedRaw = Array.isArray(data?.inserted)
                ? data.inserted
                : (data?.message !== undefined ? [data.message] : [])
              for (const rawItem of insertedRaw) {
                const item = asRec(rawItem)
                const parts = Array.isArray(item?.content) ? item.content : []
                const txt = parts
                  .map(part => asRec(part))
                  .filter((p): p is Record<string, unknown> => p !== undefined && p.type === 'text' && typeof p.text === 'string')
                  .map(p => String(p.text))
                  .join(' ')
                  .trim()
                if (txt && asRec(item?.source)?.kind === 'user') lastHumanText = redactDiagText(txt).slice(0, 140)
              }
            }
            const reasonRec = asRec(data?.reason)
            if (ev.type === 'turn/end' && typeof reasonRec?.kind === 'string' && reasonRec.kind !== 'completed') {
              lastErrorText = reasonRec.kind
            }
          } catch { /* partial line */ }
        }
        turns = Math.max(turns, seenTurns)
      }
    } catch { /* ignore unreadable log */ }
  }

  return { sessionId, title, preset, turns, logBytes, mtimeMs, lockMtimeMs, lastHumanText, lastErrorText }
}

/** 读取 `<DSH_HOME>/logs/startup-*.log` 最新一条启动诊断日志尾行（DSH 0.2.2 CLI 启动失败自动落盘）。 */
function readLatestStartupLogTail(homeDir: string, maxLines = 15): { file: string; mtimeMs: number; lines: string[] } | null {
  const logsDir = join(homeDir, 'logs')
  if (!existsSync(logsDir)) return null
  try {
    const candidates = readdirSync(logsDir, { withFileTypes: true })
      .filter(e => e.isFile() && /^startup-.*\.log$/.test(e.name))
      .map((e) => {
        const filePath = join(logsDir, e.name)
        let mtimeMs = 0
        try { mtimeMs = statSync(filePath).mtimeMs } catch { mtimeMs = 0 }
        return { name: e.name, path: filePath, mtimeMs }
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
    const latest = candidates[0]
    if (latest === undefined) return null
    const lines = readFileSync(latest.path, 'utf8')
      .split(/\r?\n/)
      .filter(l => l.trim().length > 0)
      .slice(-maxLines)
      .map(l => redactDiagText(l))
    return { file: latest.name, mtimeMs: latest.mtimeMs, lines }
  } catch {
    return null
  }
}

/**
 * 对指定隔离 `home` 执行完整运行态现场与锁冲突扫描（`diagnose --live` 核心）。
 */
export async function scanLiveDevState({
  repoRoot,
  home,
  profile = 'company',
  limit = 12,
  fetchLive = true,
}: {
  readonly repoRoot: string
  readonly home: string
  readonly profile?: string
  readonly limit?: number
  readonly fetchLive?: boolean
}): Promise<LiveDevStateReport> {
  const absRoot = resolve(repoRoot)
  const absHome = resolve(home)
  const ledgers = readHomeInstanceLedgers(absHome)
  const matchingLedgers = ledgers.filter(entry => !profile || entry.profile === profile || entry.profile === undefined)
  const sortedLedgers = [...matchingLedgers].sort((a, b) => {
    const aMs = typeof a.startedAt === 'number' ? a.startedAt : Date.parse(unknownText(a.startedAt)) || 0
    const bMs = typeof b.startedAt === 'number' ? b.startedAt : Date.parse(unknownText(b.startedAt)) || 0
    return bMs - aMs
  })
  let currentLedger: HomeInstanceLedgerEntry | null = sortedLedgers[0] ?? null
  let currentLedgerAlive = false
  for (const candidate of sortedLedgers) {
    const url = typeof candidate.url === 'string' ? candidate.url : undefined
    const dshAlive = typeof candidate.dshPid === 'number' && verifyPidIsDshInstance(candidate.dshPid, { home: absHome, url })
    const pidAlive = verifyPidIsDshInstance(candidate.pid, { home: absHome, url })
    if (dshAlive || pidAlive) {
      currentLedger = candidate
      currentLedgerAlive = true
      break
    }
  }

  const holderScan = findLiveHomeHolders(absHome)
  const currentPids = new Set<number>()
  if (currentLedgerAlive && currentLedger !== null) {
    if (typeof currentLedger.pid === 'number') currentPids.add(currentLedger.pid)
    if (typeof currentLedger.dshPid === 'number') currentPids.add(currentLedger.dshPid)
    // Also recognize any sibling live ledger (e.g. tmp/dev-instances/) pointing at the same URL
    for (const candidate of sortedLedgers) {
      if (
        candidate.url === currentLedger.url
        && typeof candidate.pid === 'number'
        && verifyPidIsDshInstance(candidate.pid, { home: absHome, url: unknownText(candidate.url) })
      ) {
        currentPids.add(candidate.pid)
      }
    }
  }
  const annotatedHolders = holderScan.holders.map(h => ({
    ...h,
    role: currentPids.has(h.pid) ? 'current' : (h.isDsh ? 'orphan-dsh' : 'other'),
  }))

  const lockOwnerBySession = new Map<string, { pid: number; role: string; ports: number[] }[]>()
  for (const h of annotatedHolders) {
    for (const ls of h.lockedSessions) {
      const list = lockOwnerBySession.get(ls.sessionId) ?? []
      list.push({ pid: h.pid, role: h.role, ports: h.ports })
      lockOwnerBySession.set(ls.sessionId, list)
    }
  }

  const sessionsRoot = join(absHome, 'sessions')
  const projCacheDir = join(absHome, 'storages', 'session_projcache', 'sessions')
  const sessions: Array<ReturnType<typeof readSessionSummary> & {
    workspaceBucket: string
    lockHolders: { pid: number; role: string; ports: number[] }[]
    contentionRisk: boolean
  }> = []
  if (existsSync(sessionsRoot)) {
    for (const bucket of readdirSync(sessionsRoot, { withFileTypes: true })) {
      if (!bucket.isDirectory()) continue
      const bucketPath = join(sessionsRoot, bucket.name)
      for (const sess of readdirSync(bucketPath, { withFileTypes: true })) {
        if (!sess.isDirectory()) continue
        const summary = readSessionSummary(join(bucketPath, sess.name), projCacheDir)
        const lockHolders = lockOwnerBySession.get(summary.sessionId) ?? []
        const contentionRisk = lockHolders.some(lh => !currentPids.has(lh.pid))
          || lockHolders.length > 1
          || (currentPids.size === 0 && lockHolders.some(lh => lh.role === 'orphan-dsh'))
        sessions.push({
          ...summary,
          workspaceBucket: bucket.name,
          lockHolders,
          contentionRisk,
        })
      }
    }
  }
  sessions.sort((a, b) => b.mtimeMs - a.mtimeMs)

  let liveBlackbox: LiveBlackboxResult = { ok: false, reason: currentLedgerAlive ? 'skipped' : 'no live recorded instance' }
  let liveInventory: LiveInventoryResult = { ok: false, reason: currentLedgerAlive ? 'skipped' : 'no live recorded instance' }
  if (fetchLive && currentLedgerAlive && typeof currentLedger?.url === 'string') {
    try {
      const preAuth = await exchangeLiveCookie(currentLedger.url, AbortSignal.timeout(1500))
      ;[liveBlackbox, liveInventory] = await Promise.all([
        fetchLiveBlackbox(currentLedger.url, 1500, preAuth),
        fetchLivePluginInventory(currentLedger.url, 1500, preAuth),
      ])
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error)
      liveBlackbox = { ok: false, reason }
      liveInventory = { ok: false, reason }
    }
  }

  const blackboxLogTail = readJsonlTail(join(absHome, 'logs', 'dev-blackbox.jsonl'), limit) as
    NonNullable<LiveProbeReport['blackboxLogTail']>
  const companyHostLogTail = readJsonlTail(join(absHome, 'logs', 'company-host.log'), 10) as
    NonNullable<LiveProbeReport['companyHostLogTail']>
  const companyClientErrorsTail = readJsonlTail(join(absHome, 'logs', 'company-client-errors.log'), 10) as
    NonNullable<LiveProbeReport['companyClientErrorsTail']>
  const webLogTail = readLatestWebLogTail(absRoot, 15)
  const startupLogTail = readLatestStartupLogTail(absHome, 15)
  const scopeVisibilityHints = (startupLogTail?.lines ?? [])
    .filter(line => /\b(?:same-scope|other-scope)\b|隔离作用域|service\s+visibility/i.test(line))
  const lease = readCompanyLeaseFile(absHome)

  return {
    schemaVersion: 1,
    scannedAt: new Date().toISOString(),
    repoRoot: absRoot,
    home: absHome,
    profile,
    lease,
    lsofAvailable: holderScan.available,
    ...(holderScan.error !== undefined ? { lsofError: holderScan.error } : {}),
    ledger: currentLedger !== null
      ? {
        source: currentLedger.source,
        pid: currentLedger.pid,
        ...(typeof currentLedger.dshPid === 'number' ? { dshPid: currentLedger.dshPid } : {}),
        alive: currentLedgerAlive,
        url: redactDiagText(unknownText(currentLedger.url)),
        startedAt: currentLedger.startedAt,
        pluginName: currentLedger.pluginName ?? null,
      }
      : null,
    liveHolders: annotatedHolders,
    orphanDshHolders: annotatedHolders.filter(h => h.role === 'orphan-dsh'),
    lockedSessions: sessions.filter(s => s.lockHolders.length > 0),
    recentSessions: sessions.slice(0, limit).map(s => ({
      ...s,
      ...(s.lastHumanText === null ? {} : { lastHumanText: s.lastHumanText }),
    })),
    liveBlackbox,
    liveInventory,
    blackboxLogTail,
    companyHostLogTail,
    companyClientErrorsTail,
    webLogTail,
    startupLogTail,
    scopeVisibilityHints,
  }
}

export { formatLiveProbeText }
