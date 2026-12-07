/**
 * 开发态进程判活、`lsof` 持锁扫描、同 Home 幽灵清理与实时黑匣子探测驱动（tools/drivers/）。
 *
 * 为什么在 tools/drivers/：本模块执行 `ps` / `lsof` / `kill` 与本地 HTTP `fetch`，按分层纪律
 * （tests/repo/structure/layering.spec.ts）严禁进入 tools/lib/；纯解析/判据与格式化全部复用
 * tools/lib/core/dev-instance.mjs。
 */
import { execFileSync } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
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
} from '../lib/core/dev-instance.mjs'
import { devHomeStatus } from '../lib/core/runtime-home.mjs'
import { pickSessionLog } from '../lib/session/session-log-generation.mjs'
import { zstdText } from './zstd.mjs'

function runCmdSafe(bin, args, extraEnv) {
  try {
    return {
      ok: true,
      stdout: execFileSync(bin, args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        ...(extraEnv ? { env: { ...process.env, ...extraEnv } } : {}),
      }),
      stderr: '',
      eperm: false,
      error: undefined,
    }
  } catch (error) {
    const err = /** @type {{ stdout?: unknown, stderr?: unknown, message?: unknown }} */ (error)
    const stderr = String(err?.stderr ?? '').trim()
    return {
      ok: false,
      stdout: String(err?.stdout ?? ''),
      stderr,
      eperm: isPermissionError(error),
      error: (stderr || String(err?.message || 'command failed')).trim(),
    }
  }
}

/** `lsof` 找不到任何符合条件句柄时会以退出码 1 返回空 stdout+stderr；只有权限拒绝/缺失/报错才算不可用。 */
function isLsofUnavailable(res) {
  return !res.ok && res.stdout === '' && (
    res.eperm || res.stderr !== '' || /command not found|ENOENT/i.test(String(res.error ?? ''))
  )
}

function queryListeningPorts() {
  const res = runCmdSafe('lsof', ['-iTCP', '-sTCP:LISTEN', '-P', '-n', '-Fn'])
  if (!res.ok) return new Map()
  return parseListeningPortsByPid(res.stdout)
}

function processStartMatches(pid, startedAt, maxDiffMs = COMPANY_LEASE_STALE_MS) {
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

function pidMatchesLiveLedgerForHome(pid, absHome) {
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
 *
 * @param {unknown} pid
 * @param {{ home?: string, url?: string, startedAt?: string | number, knownOpenNames?: readonly string[] }} [context]
 * @returns {boolean}
 */
export function verifyPidIsDshInstance(pid, context = {}) {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
  } catch (error) {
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
  return evaluateDshOpenNames(openNames, listeningPorts, context)
}

/**
 * 扫描持有指定隔离 `home` 下文件句柄或 `session.lock` / `company-pack.lock` 的活进程。
 * 若 `lsof` 不可用或报权限拒绝，显式返回 `available: false` 以便调用方降级告警而不谎报无锁冲突。
 *
 * @param {string} home
 */
export function findLiveHomeHolders(home) {
  let absHome = resolve(home)
  try { absHome = realpathSync(absHome) } catch { /* not created yet */ }
  if (!existsSync(absHome)) {
    return { available: true, error: undefined, holders: [] }
  }
  const res = runCmdSafe('lsof', ['-Fn', '+D', absHome])
  if (isLsofUnavailable(res)) {
    // any EPERM, missing binary, or non-empty stderr must report `available: false` (never lie "no locks").
    return { available: false, error: res.error || 'lsof unavailable', holders: [] }
  }
  const filesByPid = res.stdout === '' ? new Map() : parseLsofFieldNames(res.stdout)
  const portsByPid = queryListeningPorts()
  const holders = []
  for (const [pid, nameSet] of filesByPid) {
    const rawNames = [...nameSet]
    const openFiles = rawNames.map((name) => {
      let abs = resolve(name)
      try { abs = realpathSync(abs) } catch { /* non-file socket/pipe */ }
      return abs.startsWith(`${absHome}/`) ? relative(absHome, abs) : name
    }).sort()
    const lockedSessions = []
    let hasCompanyLease = false
    for (const rel of openFiles) {
      const match = /^sessions\/[^/]+\/([^/]+)\/session\.lock$/u.exec(rel)
      if (match) lockedSessions.push({ sessionId: match[1], lockPath: rel })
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
    const existing = holders.find(h => h.pid === lease.pid)
    if (existing) {
      existing.hasCompanyLease = true
      existing.leaseState = lease.state
      if (lease.isDsh === true) existing.isDsh = true
    } else {
      holders.push({
        pid: lease.pid,
        ports: portsByPid.get(lease.pid) ?? [],
        isDsh: lease.isDsh === true,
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
export function terminatePid(pid, signal = 'SIGTERM') {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return
  try {
    process.kill(pid, signal)
  } catch { /* 已退出 */ }
}

/**
 * 停止指定隔离 `home` 下所有已确认属于 DSH 的持锁/残留进程（严禁触碰 `~/.dsh`；默认排除自身及父进程）。
 * @param {{ home: string, excludePids?: readonly number[] }} options
 */
export async function stopHomeDshHolders({ home, excludePids = [] }) {
  const status = devHomeStatus(home)
  if (status.kind !== 'ok') {
    throw new Error(`stop-home-holders: ${status.warning ?? '需要隔离的 DSH_HOME'}`)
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
  const targets = scan.holders.filter(h => h.isDsh && !excluded.has(h.pid))
  if (targets.length === 0) {
    return { available: true, error: undefined, stoppedPids: [] }
  }
  for (const h of targets) {
    console.error(`dev-instance: 收掉同 home 残留 dsh 实例（pid ${String(h.pid)}, ports=[${h.ports.join(',') || 'none'}], locks=${String(h.lockedSessions.length)}）`)
    terminatePid(h.pid, 'SIGTERM')
  }
  const deadline = Date.now() + 5_000
  while (Date.now() < deadline) {
    const alive = targets.filter((h) => {
      try { process.kill(h.pid, 0); return true } catch { return false }
    })
    if (alive.length === 0) break
    await new Promise(resolveSleep => setTimeout(resolveSleep, 200))
  }
  const lease = readCompanyLeaseFile(absHome)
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

/** 通过 `?token=` 交换一次 DSH Web 会话 cookie 串。 */
async function exchangeLiveCookie(url, signal) {
  const parsedUrl = new URL(url)
  const boot = await fetch(url, { redirect: 'manual', signal })
  const cookie = boot.headers.getSetCookie().map(entry => entry.split(';')[0]).join('; ')
  return { origin: parsedUrl.origin, cookie }
}

/** 换取 token cookie 并拉取运行中实例的 `/api/dev-diag/snapshot`。 */
export async function fetchLiveBlackbox(url, timeoutMs = 1500, preAuth) {
  if (typeof url !== 'string' || url === '') return { ok: false, reason: 'no instance URL recorded' }
  try {
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeoutMs)
    try {
      const auth = preAuth ?? await exchangeLiveCookie(url, ac.signal)
      const target = `${auth.origin}/api/dev-diag/snapshot`
      const headers = auth.cookie.length > 0 ? { cookie: auth.cookie } : {}
      const res = await fetch(target, { headers, signal: ac.signal })
      if (res.status === 404) return { ok: false, status: 404, reason: 'dev-tab-diag overlay not mounted in this instance' }
      if (!res.ok) return { ok: false, status: res.status, reason: `HTTP ${String(res.status)}` }
      const snapshot = await res.json()
      return { ok: true, snapshot }
    } finally {
      clearTimeout(timer)
    }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

/** 调用运行时 `/api/pluginInventory/list` 汇总 Loader fiber 与 preset 健康度。 */
export async function fetchLivePluginInventory(url, timeoutMs = 1500, preAuth) {
  if (typeof url !== 'string' || url === '') return { ok: false, reason: 'no instance URL recorded' }
  try {
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeoutMs)
    try {
      const auth = preAuth ?? await exchangeLiveCookie(url, ac.signal)
      const headers = {
        'content-type': 'application/json',
        ...(auth.cookie.length > 0 ? { cookie: auth.cookie } : {}),
      }
      const res = await fetch(`${auth.origin}/api/pluginInventory/list`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ type: 'client-request', rpcId: 'diag-inv-1', method: 'pluginInventory/list', payload: { args: {} } }),
        signal: ac.signal,
      })
      if (res.status === 404) return { ok: false, status: 404, reason: 'pluginInventory/list endpoint unavailable (404)' }
      if (!res.ok) return { ok: false, status: res.status, reason: `HTTP ${String(res.status)}` }
      const body = await res.json()
      if (body?.result?.ok !== true) {
        return { ok: false, reason: redactDiagText(String(body?.result?.error?.message ?? 'RPC error')) }
      }
      const value = body.result.value ?? {}
      const entries = Array.isArray(value.entries) ? value.entries : []
      const presets = Array.isArray(value.agentPresets) ? value.agentPresets : []
      const activeEntries = entries.filter(e => e?.fiberPhase === 'active').length
      const pendingEntries = entries.filter(e => e?.fiberPhase === 'pending' || e?.fiberPhase === 'loading')
      const failedEntries = entries.filter(e => e?.fiberPhase === 'failed')
      const metaErrors = entries.filter(e => e?.meta?.error !== undefined)
      const brokenPresets = presets.filter(p => p?.broken !== undefined)
      return {
        ok: true,
        totalEntries: entries.length,
        activeEntries,
        pendingCount: pendingEntries.length,
        failedCount: failedEntries.length,
        metaErrorCount: metaErrors.length,
        presetCount: presets.length,
        brokenPresetCount: brokenPresets.length,
        issues: [
          ...failedEntries.map(e => ({ entryId: e.entryId, moduleName: e.moduleName, phase: 'failed', diagnostic: e.diagnostic ?? null })),
          ...pendingEntries.slice(0, 10).map(e => ({ entryId: e.entryId, moduleName: e.moduleName, phase: e.fiberPhase })),
          ...metaErrors.map(e => ({ entryId: e.entryId, moduleName: e.moduleName, phase: 'meta-error', diagnostic: String(e.meta.error) })),
          ...brokenPresets.map(p => ({ preset: p.id, phase: 'broken-preset', diagnostic: String(p.broken) })),
        ].slice(0, 20),
      }
    } finally {
      clearTimeout(timer)
    }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

function readRawLines(path) {
  if (!existsSync(path)) return []
  try {
    return readFileSync(path, 'utf8').split(/\r?\n/u).filter(Boolean)
  } catch {
    return []
  }
}

function readJsonlTail(filePath, limit = 20) {
  const capped = Math.max(1, limit)
  let lines = readRawLines(filePath)
  if (lines.length < capped) {
    const rotated = readRawLines(`${filePath}.1`)
    if (rotated.length > 0) lines = [...rotated, ...lines]
  }
  if (lines.length === 0) return []
  const out = []
  for (const line of lines.slice(-capped)) {
    try {
      out.push(JSON.parse(line))
    } catch {
      out.push({ raw: redactDiagText(line).slice(0, 300) })
    }
  }
  return out
}

function readPlainHeadAndTail(logPath, totalBytes) {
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

function readLatestWebLogTail(repoRoot, limit = 15) {
  const webLogsDir = join(resolve(repoRoot), 'runtime', 'web-logs')
  if (!existsSync(webLogsDir)) return []
  try {
    const files = readdirSync(webLogsDir)
      .filter(name => name.endsWith('.log'))
      .map(name => ({ name, mtimeMs: statSync(join(webLogsDir, name)).mtimeMs }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
    if (files.length === 0) return []
    const text = readFileSync(join(webLogsDir, files[0].name), 'utf8')
    return text.split(/\r?\n/u).filter(Boolean).slice(-Math.max(1, limit)).map(redactDiagText)
  } catch {
    return []
  }
}

/** 只判活，不判身份：沙箱 EPERM 仍视为活；用于观察/停止前的低权限预检。 */
export function isPidAlive(pid) {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'EPERM'
  }
}

function readCompanyLeaseFile(absHome) {
  const path = join(absHome, 'company-pack.lock')
  if (!existsSync(path)) return { state: 'unlocked', path }
  try {
    const st = statSync(path)
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    if (parsed && typeof parsed.pid === 'number') {
      const ageMs = Math.max(0, Date.now() - st.mtimeMs)
      if (ageMs > COMPANY_LEASE_STALE_MS) {
        return { state: 'stale', reason: 'heartbeat-expired', pid: parsed.pid, startedAt: parsed.startedAt, path }
      }
      // 观察面与授权面分开：`--help`/诊断必须能报告「锁文件存在且 pid 活着」，
      // 即使沙箱 `ps` EPERM、命令面无法证明它是 DSH。只有验证为真才给 isDsh=true，
      // `stopHomeDshHolders` 仍只杀 isDsh 的进程，不会误杀 PID 复用者。
      if (verifyPidIsDshInstance(parsed.pid, { home: absHome, startedAt: parsed.startedAt })) {
        return { state: 'held', isDsh: true, pid: parsed.pid, startedAt: parsed.startedAt, path }
      }
      if (isPidAlive(parsed.pid)) {
        return {
          state: 'held-unverified',
          isDsh: false,
          reason: 'pid-alive-unverified',
          pid: parsed.pid,
          startedAt: parsed.startedAt,
          path,
        }
      }
      return { state: 'stale', isDsh: false, reason: 'pid-not-alive', pid: parsed.pid, startedAt: parsed.startedAt, path }
    }
  } catch { /* ignore */ }
  return { state: 'unreadable', path }
}

function readSessionSummary(sessionDirPath, projCacheDir) {
  const sessionId = basename(sessionDirPath)
  const lockPath = join(sessionDirPath, 'session.lock')
  let mtimeMs = 0
  let lockMtimeMs = 0
  let logBytes = 0
  try { mtimeMs = statSync(sessionDirPath).mtimeMs } catch { /* ignore */ }
  try { lockMtimeMs = statSync(lockPath).mtimeMs; mtimeMs = Math.max(mtimeMs, lockMtimeMs) } catch { /* ignore */ }

  let title = null
  let preset = null
  let turns = 0
  let lastHumanText = null
  let lastErrorText = null

  const projFile = join(projCacheDir, `${sessionId}.json`)
  if (existsSync(projFile)) {
    try {
      const proj = JSON.parse(readFileSync(projFile, 'utf8'))
      const rows = proj?.record?.rows
      if (typeof rows?.title?.val === 'string') title = rows.title.val
      if (typeof rows?.agentPreset?.val === 'string') preset = rows.agentPreset.val
      if (typeof rows?.sessionStats?.val?.turns === 'number') turns = rows.sessionStats.val.turns
      const firstInput = rows?.titleInput?.val?.first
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
            const ev = JSON.parse(line)
            if (ev.type === 'session' && typeof ev.preset === 'string') preset = ev.preset
            if (ev.type === 'session/title' && typeof ev.data?.title === 'string') title = ev.data.title
            if (ev.type === 'turn/start') seenTurns += 1
            if (ev.type === 'user/message' || ev.type === 'agent/inbox/spliced') {
              const inserted = Array.isArray(ev.data?.inserted) ? ev.data.inserted : (ev.data?.message ? [ev.data.message] : [])
              for (const item of inserted) {
                const parts = Array.isArray(item?.content) ? item.content : []
                const txt = parts.filter(p => p?.type === 'text' && typeof p.text === 'string').map(p => p.text).join(' ').trim()
                if (txt && item?.source?.kind === 'user') lastHumanText = redactDiagText(txt).slice(0, 140)
              }
            }
            if (ev.type === 'turn/end' && typeof ev.data?.reason?.kind === 'string' && ev.data.reason.kind !== 'completed') {
              lastErrorText = ev.data.reason.kind
            }
          } catch { /* partial line */ }
        }
        turns = Math.max(turns, seenTurns)
      }
    } catch { /* ignore unreadable log */ }
  }

  return { sessionId, title, preset, turns, logBytes, mtimeMs, lockMtimeMs, lastHumanText, lastErrorText }
}

/**
 * 对指定隔离 `home` 执行完整运行态现场与锁冲突扫描（`diagnose --live` 核心）。
 * @param {{ repoRoot: string, home: string, profile?: string, limit?: number, fetchLive?: boolean }} options
 */
/** 读取 `<DSH_HOME>/logs/startup-*.log` 最新一条启动诊断日志尾行（DSH 0.2.2 CLI 启动失败自动落盘）。 */
function readLatestStartupLogTail(homeDir, maxLines = 15) {
  const logsDir = join(homeDir, 'logs')
  if (!existsSync(logsDir)) return null
  try {
    const candidates = readdirSync(logsDir, { withFileTypes: true })
      .filter(e => e.isFile() && /^startup-.*\.log$/.test(e.name))
      .map(e => {
        const filePath = join(logsDir, e.name)
        let mtimeMs = 0
        try { mtimeMs = statSync(filePath).mtimeMs } catch { mtimeMs = 0 }
        return { name: e.name, path: filePath, mtimeMs }
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
    if (candidates.length === 0) return null
    const latest = candidates[0]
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

export async function scanLiveDevState({
  repoRoot,
  home,
  profile = 'company',
  limit = 12,
  fetchLive = true,
}) {
  const absRoot = resolve(repoRoot)
  const absHome = resolve(home)
  const ledgers = readHomeInstanceLedgers(absHome)
  const matchingLedgers = ledgers.filter(entry => !profile || entry.profile === profile || entry.profile === undefined)
  const sortedLedgers = [...matchingLedgers].sort((a, b) => {
    const aMs = typeof a.startedAt === 'number' ? a.startedAt : Date.parse(String(a.startedAt ?? '')) || 0
    const bMs = typeof b.startedAt === 'number' ? b.startedAt : Date.parse(String(b.startedAt ?? '')) || 0
    return bMs - aMs
  })
  let currentLedger = sortedLedgers[0] ?? null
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
  const currentPids = new Set()
  if (currentLedgerAlive && currentLedger) {
    if (typeof currentLedger.pid === 'number') currentPids.add(currentLedger.pid)
    if (typeof currentLedger.dshPid === 'number') currentPids.add(currentLedger.dshPid)
    // Also recognize any sibling live ledger (e.g. tmp/dev-instances/) pointing at the same URL
    for (const candidate of sortedLedgers) {
      if (candidate.url === currentLedger.url && typeof candidate.pid === 'number' && verifyPidIsDshInstance(candidate.pid, { home: absHome, url: String(candidate.url ?? '') })) {
        currentPids.add(candidate.pid)
      }
    }
  }
  const annotatedHolders = holderScan.holders.map(h => ({
    ...h,
    role: currentPids.has(h.pid) ? 'current' : (h.isDsh ? 'orphan-dsh' : 'other'),
  }))

  const lockOwnerBySession = new Map()
  for (const h of annotatedHolders) {
    for (const ls of h.lockedSessions) {
      const list = lockOwnerBySession.get(ls.sessionId) ?? []
      list.push({ pid: h.pid, role: h.role, ports: h.ports })
      lockOwnerBySession.set(ls.sessionId, list)
    }
  }

  const sessionsRoot = join(absHome, 'sessions')
  const projCacheDir = join(absHome, 'storages', 'session_projcache', 'sessions')
  const sessions = []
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

  let liveBlackbox = { ok: false, reason: currentLedgerAlive ? 'skipped' : 'no live recorded instance' }
  let liveInventory = { ok: false, reason: currentLedgerAlive ? 'skipped' : 'no live recorded instance' }
  if (fetchLive && currentLedgerAlive && typeof currentLedger?.url === 'string') {
    try {
      const preAuth = await exchangeLiveCookie(currentLedger.url, AbortSignal.timeout(1500))
      ;[liveBlackbox, liveInventory] = await Promise.all([
        fetchLiveBlackbox(currentLedger.url, 1500, preAuth),
        fetchLivePluginInventory(currentLedger.url, 1500, preAuth),
      ])
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      liveBlackbox = { ok: false, reason }
      liveInventory = { ok: false, reason }
    }
  }

  const blackboxLogTail = readJsonlTail(join(absHome, 'logs', 'dev-blackbox.jsonl'), limit)
  const companyHostLogTail = readJsonlTail(join(absHome, 'logs', 'company-host.log'), 10)
  const companyClientErrorsTail = readJsonlTail(join(absHome, 'logs', 'company-client-errors.log'), 10)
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
    ...(holderScan.error ? { lsofError: holderScan.error } : {}),
    ledger: currentLedger
      ? {
          source: currentLedger.source,
          pid: currentLedger.pid,
          ...(typeof currentLedger.dshPid === 'number' ? { dshPid: currentLedger.dshPid } : {}),
          alive: currentLedgerAlive,
          url: redactDiagText(String(currentLedger.url ?? '')),
          startedAt: currentLedger.startedAt,
          pluginName: currentLedger.pluginName ?? null,
        }
      : null,
    liveHolders: annotatedHolders,
    orphanDshHolders: annotatedHolders.filter(h => h.role === 'orphan-dsh'),
    lockedSessions: sessions.filter(s => s.lockHolders.length > 0),
    recentSessions: sessions.slice(0, limit),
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
