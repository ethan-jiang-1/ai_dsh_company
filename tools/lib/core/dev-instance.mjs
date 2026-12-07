/**
 * 开发态单实例账本、沙箱判活纯判据与 live 现场诊断格式化（keyless 纯逻辑，零副作用）。
 *
 * 为什么单独收进 tools/lib/core/：`tests/` 的分层守卫（layering.spec.ts）禁止 Vitest spec
 * 引入 child_process 或驱动模块；把 lsof/ps 解析、PID 复用防误杀判据、实例复用判定、脱敏与
 * 报告格式化收在这里，即可在秒级 keyless 单测里钉死全部边界，由 tools/drivers/dev-process.mjs
 * 与 tools/dev/{window,company}.mjs、probes/analyze/diagnose-probe.mjs 统一消费。
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'

function physicalOrResolve(p) {
  try {
    return realpathSync(p)
  } catch {
    return resolve(p)
  }
}

const TOKEN_QUERY_RE = /((?:[?&]|\b)token=)[^\s&"'<>]+/gi
const BEARER_RE = /(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi
const SK_RE = /\bsk-[A-Za-z0-9_-]{8,}\b/g
const API_KEY_QUOTED_RE = /((?:[a-z0-9_-]*(?:api[_-]?key|secret|password))["']?\s*[=:]\s*)(["'])(?:\\.|[^"'\r\n])*?\2/gi
const API_KEY_RE = /((?:[a-z0-9_-]*(?:api[_-]?key|secret|password))\s*[=:]\s*)[^\s&"',;}\]]+/gi

/** 与 packages/company-pack/src/host/run-bundle/lease.ts 保持一致：超过此心跳年龄视同 stale。 */
export const COMPANY_LEASE_STALE_MS = 120_000

/** 识别 `ps -o command=` 输出是否为 DSH CLI / Web / company.mjs 进程。 */
export const DSH_COMMAND_RE = /(?:^|[/\s])(?:dsh(?:\.mjs)?|apps\/cli\/(?:lib|src)\/bin\.[jt]s|tools\/dev\/company\.mjs)(?:\s|$)|\bdsh\s+web\b/u

/** 脱敏 URL token、Bearer、sk- 密钥与常见凭据键值（含 JSON 引号形式），防止日志/诊断输出泄密。 @param {unknown} text */
export function redactDiagText(text) {
  if (typeof text !== 'string') return ''
  return text
    .replace(TOKEN_QUERY_RE, '$1<redacted>')
    .replace(BEARER_RE, '$1<redacted>')
    .replace(SK_RE, 'sk-<redacted>')
    .replace(API_KEY_QUOTED_RE, '$1$2<redacted>$2')
    .replace(API_KEY_RE, '$1<redacted>')
}

/** 将路径物理归一化（macOS `/var` ↔ `/private/var`），不存在时退化为 `resolve`。 */
export function resolvePhysicalPath(p) {
  return physicalOrResolve(p)
}

/** 判断打开路径集合中是否存在落在指定隔离 `home` 目录下的文件/锁。 */
export function openNamesTouchHome(openNames, home) {
  if (!Array.isArray(openNames) || typeof home !== 'string' || home === '') return false
  const absHome = physicalOrResolve(home)
  return openNames.some((name) => {
    if (typeof name !== 'string' || !name.startsWith('/')) return false
    const resolved = physicalOrResolve(name)
    return resolved === absHome || resolved.startsWith(`${absHome}/`)
  })
}

/** 判断打开路径集合中是否持有着其它 `DSH_HOME` 的 `session.lock` 或 `company-pack.lock`。 */
export function openNamesTouchForeignDshLock(openNames, targetHome) {
  if (!Array.isArray(openNames) || typeof targetHome !== 'string' || targetHome === '') return false
  const absHome = physicalOrResolve(targetHome)
  return openNames.some((name) => {
    if (typeof name !== 'string' || !name.startsWith('/')) return false
    const resolved = physicalOrResolve(name)
    if (resolved === absHome || resolved.startsWith(`${absHome}/`)) return false
    return /(?:^|\/)(?:company-pack\.lock|sessions\/[^/]+\/[^/]+\/session\.lock)$/u.test(resolved)
  })
}

/** 核对命令行是否显式携带了 `--home`，返回 `'match' | 'mismatch' | 'none'`。 */
export function classifyHomeArgInCommand(commandLine, targetHome) {
  if (typeof commandLine !== 'string' || typeof targetHome !== 'string' || targetHome === '') return 'none'
  const absTarget = physicalOrResolve(targetHome)
  const matches = [...commandLine.matchAll(/(?:^|\s)--home(?:=|\s+)([^\s]+)/gu)]
  if (matches.length === 0) return 'none'
  const resolved = physicalOrResolve(matches[matches.length - 1][1])
  return resolved === absTarget ? 'match' : 'mismatch'
}

/** 判断子进程异常是否源于沙箱/OS 权限拒绝（如受限 Seatbelt 禁 `/bin/ps` 报 EPERM）。 */
export function isPermissionError(error) {
  if (!error || typeof error !== 'object') return false
  const record = /** @type {{ code?: unknown, status?: unknown, stderr?: unknown, message?: unknown }} */ (error)
  if (record.code === 'EPERM' || record.code === 'EACCES') return true
  const stderr = String(record.stderr ?? '')
  const msg = String(record.message ?? '')
  const combined = `${stderr}\n${msg}`
  if (/Operation not permitted|Permission denied|EPERM/i.test(combined)) return true
  return record.status === 1 && /\/bin\/ps|\bps\b/.test(msg) && combined.includes('Operation not permitted')
}

/** 从 `ps -p <pid> -o command=` 输出判断是否确为 DSH 相关进程。 @param {unknown} stdout */
export function matchesDshCommandLine(stdout) {
  return typeof stdout === 'string' && DSH_COMMAND_RE.test(stdout)
}

/**
 * 解析 `lsof -Fn` 输出为 `Map<pid, Set<string>>`（每个 PID 打开的文件/套接字名）。
 * @param {unknown} raw
 * @returns {Map<number, Set<string>>}
 */
export function parseLsofFieldNames(raw) {
  /** @type {Map<number, Set<string>>} */
  const byPid = new Map()
  if (typeof raw !== 'string') return byPid
  let currentPid = -1
  for (const line of raw.split(/\r?\n/u)) {
    if (line.startsWith('p')) {
      const pid = Number.parseInt(line.slice(1), 10)
      currentPid = Number.isInteger(pid) && pid > 0 ? pid : -1
      if (currentPid > 0 && !byPid.has(currentPid)) byPid.set(currentPid, new Set())
    } else if (line.startsWith('n') && currentPid > 0) {
      byPid.get(currentPid)?.add(line.slice(1))
    }
  }
  return byPid
}

/**
 * 解析 `lsof -iTCP -sTCP:LISTEN -P -n -Fn` 输出为 `Map<pid, number[]>`。
 * @param {unknown} raw
 * @returns {Map<number, number[]>}
 */
export function parseListeningPortsByPid(raw) {
  /** @type {Map<number, number[]>} */
  const portsByPid = new Map()
  for (const [pid, names] of parseLsofFieldNames(raw)) {
    /** @type {Set<number>} */
    const ports = new Set()
    for (const name of names) {
      const match = /:(\d+)$/u.exec(name)
      if (match) {
        const port = Number.parseInt(match[1], 10)
        if (Number.isInteger(port) && port > 0) ports.add(port)
      }
    }
    if (ports.size > 0) portsByPid.set(pid, [...ports].sort((a, b) => a - b))
  }
  return portsByPid
}

/** 从实例 URL 提取端口号；无效或无端口返回 undefined。 @param {unknown} url */
export function extractExpectedPort(url) {
  if (typeof url !== 'string' || url === '') return undefined
  try {
    const parsed = new URL(url)
    const port = Number.parseInt(parsed.port, 10)
    return Number.isInteger(port) && port > 0 ? port : undefined
  } catch {
    return undefined
  }
}

/**
 * 沙箱回退判活（纯判据）：当 `/bin/ps` 因 EPERM 不可用时，基于 `lsof` 打开句柄与监听端口
 * 判断该 PID 是否确为目标 `home` / DSH 实例，防止 PID 复用误杀无关进程。
 *
 * @param {readonly string[]} openNames
 * @param {readonly number[]} listeningPorts
 * @param {{ home?: string, url?: string }} [context]
 * @returns {boolean}
 */
export function evaluateDshOpenNames(openNames, listeningPorts = [], context = {}) {
  if (!Array.isArray(openNames) || openNames.length === 0) return false
  const expectedPort = extractExpectedPort(context.url)
  if (expectedPort !== undefined && !listeningPorts.includes(expectedPort)) {
    return false
  }
  if (openNamesTouchHome(openNames, context.home)) return true
  const hasDshArtifact = openNames.some(name =>
    name.includes('/vendor/dsh/') || name.includes('/dsh-native-') || /\/dsh(?:\.mjs)?$|\/apps\/cli\/lib\/bin\.js$/u.test(name),
  )
  return hasDshArtifact && listeningPorts.length > 0
}

/** `window.mjs` 状态文件（兼容既有路径 `<DSH_HOME>/tmp/window/last.json`）。 */
export function windowStatePath(home) {
  return join(resolve(home), 'tmp', 'window', 'last.json')
}

/** 按 `(profile, home)` 分槽的 dev 实例账本落点（住 `<DSH_HOME>/tmp/dev-instances/`，遵守封闭七槽）。 */
export function devInstanceLedgerPath(home, profile = 'company') {
  const absHome = resolve(home)
  const tag = createHash('sha256').update(`${profile}:${absHome}`).digest('hex').slice(0, 10)
  return join(absHome, 'tmp', 'dev-instances', `instance-${profile}-${tag}.json`)
}

/** 构造统一字段的实例账本载荷（兼容 `window/last.json` 与 `dev-instances/`）。 */
export function buildInstanceRecord({
  repoRoot,
  pluginName = 'dsh-company-pack',
  profile = 'company',
  home,
  url,
  pid,
  startedAt = new Date().toISOString(),
}) {
  const port = extractExpectedPort(url)
  return {
    schema: 1,
    repoRoot: resolve(repoRoot),
    pluginName,
    profile,
    home: resolve(home),
    ...(port === undefined ? {} : { port }),
    url,
    pid: Number(pid),
    startedAt,
  }
}

/**
 * 读取指定 `DSH_HOME` 下全部实例账本（`<DSH_HOME>/tmp/window/last.json` + `tmp/dev-instances/*.json`）。
 * @param {string} home
 * @returns {Array<Record<string, unknown> & { source: string }>}
 */
export function readHomeInstanceLedgers(home) {
  const absHome = resolve(home)
  const entries = []
  const winFile = windowStatePath(absHome)
  if (existsSync(winFile)) {
    try {
      const parsed = JSON.parse(readFileSync(winFile, 'utf8'))
      if (parsed && typeof parsed === 'object') {
        entries.push({ source: 'tmp/window/last.json', home: absHome, profile: 'company', ...parsed })
      }
    } catch { /* 坏 JSON 忽略，不阻断诊断 */ }
  }
  const instDir = join(absHome, 'tmp', 'dev-instances')
  if (existsSync(instDir)) {
    for (const name of readdirSync(instDir).sort()) {
      if (!name.startsWith('instance-') || !name.endsWith('.json')) continue
      try {
        const parsed = JSON.parse(readFileSync(join(instDir, name), 'utf8'))
        if (parsed && typeof parsed === 'object') {
          entries.push({ source: `tmp/dev-instances/${name}`, ...parsed })
        }
      } catch { /* 坏 JSON 忽略 */ }
    }
  }
  return entries
}

/**
 * 判断账本记录的实例是否仍可安全复用（纯逻辑；`pidAliveFn` 由调用方注入）。
 * @param {{
 *   profile?: string,
 *   home: string,
 *   entry: Record<string, unknown> | null | undefined,
 *   pidAliveFn: (pid: unknown) => boolean,
 *   newestArtifactMtimeMs?: number,
 * }} input
 */
export function instanceReusable({ profile = 'company', home, entry, pidAliveFn, newestArtifactMtimeMs = 0 }) {
  if (!entry || typeof entry !== 'object') return { reusable: false, reasons: ['no instance recorded'] }
  const reasons = []
  const absHome = resolve(home)
  if (typeof entry.profile === 'string' && entry.profile !== profile) {
    reasons.push(`recorded profile is ${entry.profile}, expected ${profile}`)
  }
  if (typeof entry.home === 'string' && resolve(entry.home) !== absHome) {
    reasons.push(`recorded home is ${entry.home}, expected ${absHome}`)
  }
  if (typeof entry.url !== 'string' || !/^http:\/\/127\.0\.0\.1:\d+\/\?token=/.test(entry.url)) {
    reasons.push('recorded url is not a tokenised 127.0.0.1 URL')
  }
  if (!pidAliveFn(entry.pid)) {
    reasons.push(`pid ${String(entry.pid)} is not alive or not a DSH instance`)
  }
  const startedMs = typeof entry.startedAt === 'number'
    ? entry.startedAt
    : (typeof entry.startedAt === 'string' ? Date.parse(entry.startedAt) : Number.NaN)
  if (!Number.isFinite(startedMs)) {
    reasons.push('recorded startedAt is not a valid timestamp')
  } else if (newestArtifactMtimeMs > startedMs) {
    reasons.push('artifacts changed after the instance started')
  }
  return { reusable: reasons.length === 0, reasons }
}

function fmtIso(ms) {
  return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : '-'
}

/** 将 `scanLiveDevState` 返回的结构化报告格式化为简洁可读的终端文本。 */
export function formatLiveProbeText(report) {
  const lines = []
  lines.push(`=== Live Dev Tab Probe (${String(report.profile ?? 'company')}) ===`)
  lines.push(`Home: ${String(report.home)}`)
  if (report.ledger) {
    const l = report.ledger
    const dshSuffix = l.dshPid && l.dshPid !== l.pid ? ` dshPid=${String(l.dshPid)}` : ''
    lines.push(
      `Ledger: pid=${String(l.pid)}${dshSuffix} (${l.alive ? 'ALIVE' : 'DEAD'}) url=${String(l.url || '-')} (${String(l.source)})`,
    )
  } else {
    lines.push('Ledger: (none recorded for this home)')
  }

  if (report.lease) {
    lines.push(`Company Lease: ${String(report.lease.state)}${report.lease.pid ? ` (pid ${String(report.lease.pid)})` : ''}`)
  }

  if (report.lsofAvailable === false) {
    lines.push('')
    lines.push(`!! lsof DEGRADED (${String(report.lsofError ?? 'unavailable')}) — 无法确认 session.lock 持锁归属，勿假定无锁冲突 !!`)
  }

  if (Array.isArray(report.orphanDshHolders) && report.orphanDshHolders.length > 0) {
    lines.push('')
    lines.push('!! ORPHAN DSH PROCESSES DETECTED (lock contention risk) !!')
    for (const h of report.orphanDshHolders) {
      const locks = Array.isArray(h.lockedSessions) && h.lockedSessions.length > 0
        ? h.lockedSessions.map(ls => ls.sessionId).join(', ')
        : 'none'
      lines.push(`  - orphan pid=${String(h.pid)} ports=[${(h.ports ?? []).join(',') || 'none'}] locks=[${locks}]`)
    }
  }

  const liveHolders = Array.isArray(report.liveHolders) ? report.liveHolders : []
  lines.push('')
  lines.push(`Live Home Holders (${String(liveHolders.length)}):`)
  if (liveHolders.length === 0) {
    lines.push(report.lsofAvailable === false ? '  (degraded: lsof unavailable)' : '  (none)')
  } else {
    for (const h of liveHolders) {
      lines.push(
        `  - [${String(h.role)}] pid=${String(h.pid)} ports=[${(h.ports ?? []).join(',') || 'none'}] locks=${String((h.lockedSessions ?? []).length)}`,
      )
    }
  }

  const lockedSessions = Array.isArray(report.lockedSessions) ? report.lockedSessions : []
  lines.push('')
  lines.push(`Locked Sessions (${String(lockedSessions.length)}):`)
  if (lockedSessions.length === 0) {
    lines.push(report.lsofAvailable === false ? '  (unknown: lsof unavailable)' : '  (none)')
  } else {
    for (const s of lockedSessions) {
      const holdersStr = (s.lockHolders ?? []).map(lh => `${String(lh.pid)}(${String(lh.role)})`).join(', ')
      const flag = s.contentionRisk ? ' [LOCK CONTENTION]' : ''
      const label = s.preset ? ` [${String(s.preset)}]` : ''
      lines.push(
        `  - ${String(s.sessionId)}${label}${flag} title=${JSON.stringify(s.title ?? null)} turns=${String(s.turns ?? 0)} holders=[${holdersStr}]`,
      )
    }
  }

  const recentSessions = Array.isArray(report.recentSessions) ? report.recentSessions : []
  lines.push('')
  lines.push(`Recent Sessions (top ${String(recentSessions.length)}):`)
  for (const s of recentSessions.slice(0, 6)) {
    const label = s.preset ? ` [${String(s.preset)}]` : ''
    const preview = s.lastHumanText ? ` lastUser=${JSON.stringify(s.lastHumanText)}` : ''
    lines.push(
      `  - ${String(s.sessionId)}${label} mtime=${fmtIso(s.mtimeMs)} turns=${String(s.turns ?? 0)} bytes=${String(s.logBytes ?? 0)} title=${JSON.stringify(s.title ?? null)}${preview}`,
    )
  }

  lines.push('')
  if (report.liveBlackbox?.ok) {
    const snap = report.liveBlackbox.snapshot ?? {}
    const clientEvs = Array.isArray(snap.clientEvents) ? snap.clientEvents : []
    const hostLogs = Array.isArray(snap.hostLogs) ? snap.hostLogs : []
    const ls = snap.loaderSummary
    const loaderTag = ls && typeof ls === 'object'
      ? `, loader=${String(ls.active ?? 0)}/${String(ls.total ?? 0)} active (${String(ls.failed ?? 0)} failed, ${String(ls.pending ?? 0)} pending)`
      : ''
    lines.push(`Live Blackbox (${snap.pid ? `pid=${String(snap.pid)}` : 'connected'}): clientEvents=${String(clientEvs.length)}, hostLogs=${String(hostLogs.length)}${loaderTag}`)
    if (Array.isArray(ls?.issues) && ls.issues.length > 0) {
      for (const item of ls.issues.slice(0, 6)) {
        const miss = Array.isArray(item.missing) && item.missing.length > 0 ? ` missing=[${item.missing.join(',')}]` : ''
        lines.push(`  [loader:${String(item.phase)}] ${String(item.entryId)}(${String(item.moduleName)})${miss}`)
      }
    }
    for (const ev of clientEvs.slice(-8)) {
      lines.push(`  [client:${String(ev.kind)}] ${String(ev.ts)} sid=${String(ev.sessionId || '-')} ${redactDiagText(String(ev.message ?? ''))}`)
    }
    for (const log of hostLogs.slice(-8)) {
      lines.push(`  [host:${String(log.level)}] ${String(log.ts)} ${String(log.name)}: ${redactDiagText(String(log.message ?? ''))}`)
    }
  } else {
    lines.push(`Live Blackbox: unavailable (${String(report.liveBlackbox?.reason ?? 'unknown')})`)
    const blackboxTail = Array.isArray(report.blackboxLogTail) ? report.blackboxLogTail : []
    if (blackboxTail.length > 0) {
      lines.push(`Disk dev-blackbox.jsonl tail (${String(blackboxTail.length)}):`)
      for (const ev of blackboxTail.slice(-8)) {
        lines.push(`  [${String(ev.source ?? 'log')}:${String(ev.kind ?? ev.level ?? 'info')}] ${String(ev.ts ?? '-')} ${redactDiagText(String(ev.message ?? ev.raw ?? ''))}`)
      }
    }
  }

  if (report.liveInventory?.ok) {
    const inv = report.liveInventory
    lines.push(
      `Plugin Inventory: entries=${String(inv.activeEntries ?? 0)}/${String(inv.totalEntries ?? 0)} active, failed=${String(inv.failedCount ?? 0)}, pending=${String(inv.pendingCount ?? 0)}, presets=${String(inv.presetCount ?? 0)} (broken=${String(inv.brokenPresetCount ?? 0)})`,
    )
    for (const item of (inv.issues ?? []).slice(0, 8)) {
      lines.push(`  [inventory:${String(item.phase)}] ${String(item.entryId ?? item.preset ?? '')} ${redactDiagText(String(item.diagnostic ?? item.moduleName ?? ''))}`)
    }
  } else if (report.liveInventory) {
    lines.push(`Plugin Inventory: unavailable (${String(report.liveInventory.reason ?? 'unknown')})`)
  }

  const hostTail = Array.isArray(report.companyHostLogTail) ? report.companyHostLogTail : []
  const clientErrTail = Array.isArray(report.companyClientErrorsTail) ? report.companyClientErrorsTail : []
  if (hostTail.length > 0 || clientErrTail.length > 0) {
    lines.push('')
    lines.push(`Company Logs: host=${String(hostTail.length)} clientErrors=${String(clientErrTail.length)}`)
    for (const row of hostTail.slice(-5)) {
      lines.push(`  [company-host:${String(row.level ?? 'info')}] ${String(row.ts ?? '-')} ${String(row.name ?? '')}: ${redactDiagText(String(row.message ?? ''))}`)
    }
    for (const row of clientErrTail.slice(-5)) {
      lines.push(`  [company-client:${String(row.entry?.kind ?? 'error')}] ${String(row.at ?? '-')} ${redactDiagText(String(row.entry?.message ?? ''))}`)
    }
  }

  const webLogTail = Array.isArray(report.webLogTail) ? report.webLogTail : []
  if (webLogTail.length > 0) {
    lines.push('')
    lines.push(`Latest web-log tail (${String(webLogTail.length)}):`)
    for (const line of webLogTail.slice(-5)) lines.push(`  ${redactDiagText(String(line))}`)
  }

  const startupLog = report.startupLogTail
  if (startupLog && Array.isArray(startupLog.lines) && startupLog.lines.length > 0) {
    lines.push('')
    lines.push(`Latest CLI startup diagnostic (${String(startupLog.file)} @ ${fmtIso(startupLog.mtimeMs)}):`)
    for (const line of startupLog.lines.slice(-6)) lines.push(`  ${redactDiagText(String(line))}`)
  }
  const scopeHints = Array.isArray(report.scopeVisibilityHints) ? report.scopeVisibilityHints : []
  if (scopeHints.length > 0) {
    lines.push('')
    lines.push(`Service Scope Visibility Hints (${String(scopeHints.length)}):`)
    for (const hint of scopeHints.slice(0, 6)) lines.push(`  ${redactDiagText(String(hint))}`)
  }
  return lines.join('\n')
}
