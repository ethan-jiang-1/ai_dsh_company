/**
 * 开发态单实例账本、沙箱判活纯判据与 live 现场诊断格式化（keyless 纯逻辑，零副作用）。
 *
 * 为什么单独收进 tools/lib/core/：`tests/` 的分层守卫（layering.spec.ts）禁止 Vitest spec
 * 引入 child_process 或驱动模块；把 lsof/ps 解析、PID 复用防误杀判据、实例复用判定、脱敏与
 * 报告格式化收在这里，即可在秒级 keyless 单测里钉死全部边界，由 tools/drivers/dev-process.ts
 * 与 tools/dev/{window,company}.ts、probes/analyze/diagnose-probe.ts 统一消费。
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { unknownText } from './window-contract.ts'

function physicalOrResolve(p: string): string {
  try {
    return realpathSync(p)
  } catch {
    return resolve(p)
  }
}

const TOKEN_QUERY_RE = /((?:[?&]|\b)token=)[^\s&"'<>]+/gi
const BEARER_RE = /(Bearer\s+)[a-z0-9._~+/=-]{8,}/gi
const SK_RE = /\bsk-[A-Za-z0-9_-]{8,}\b/g
const API_KEY_DQ_RE = /((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password))["']?\s*[=:]\s*)"(?:\\.|[^"\\\r\n])*?"/gi
const API_KEY_SQ_RE = /((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password))["']?\s*[=:]\s*)'(?:\\.|[^'\\\r\n])*?'/gi
const API_KEY_RE = /((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password))\s*[=:]\s*)[^\s&"',;}\]]+/gi

/** 与 packages/company-pack/src/host/run-bundle/lease.ts 保持一致：超过此心跳年龄视同 stale。 */
export const COMPANY_LEASE_STALE_MS = 120_000

/** 识别 `ps -o command=` 输出是否为 DSH CLI / Web / company.ts 进程。 */
export const DSH_COMMAND_RE =
  /(?:^|[/\s])(?:dsh(?:\.mjs)?|apps\/cli\/(?:lib|src)\/bin\.[jt]s|tools\/dev\/company\.(?:mjs|ts))(?:\s|$)|\bdsh\s+web\b/u

/** 脱敏 URL token、Bearer、sk- 密钥与常见凭据键值（含 JSON 引号形式），防止日志/诊断输出泄密。 */
export function redactDiagText(text: unknown): string {
  if (typeof text !== 'string') return ''
  return text
    .replace(TOKEN_QUERY_RE, '$1<redacted>')
    .replace(BEARER_RE, '$1<redacted>')
    .replace(SK_RE, 'sk-<redacted>')
    .replace(API_KEY_DQ_RE, '$1"<redacted>"')
    .replace(API_KEY_SQ_RE, "$1'<redacted>'")
    .replace(API_KEY_RE, '$1<redacted>')
}

/** 将路径物理归一化（macOS `/var` ↔ `/private/var`），不存在时退化为 `resolve`。 */
export function resolvePhysicalPath(p: string): string {
  return physicalOrResolve(p)
}

/** 判断打开路径集合中是否存在落在指定隔离 `home` 目录下的文件/锁。 */
export function openNamesTouchHome(openNames: unknown, home: unknown): boolean {
  if (!Array.isArray(openNames) || typeof home !== 'string' || home === '') return false
  const absHome = physicalOrResolve(home)
  return openNames.some((name) => {
    if (typeof name !== 'string' || !name.startsWith('/')) return false
    const resolved = physicalOrResolve(name)
    return resolved === absHome || resolved.startsWith(`${absHome}/`)
  })
}

/** pack 的 writer lease 文件名（`<DSH_HOME>/company-pack.lock`；写者 = 本仓 pack 的 `host/run-bundle/lease.ts`）。 */
export const COMPANY_PACK_LEASE_FILE = 'company-pack.lock'
/** 与 `lease.ts` 同口径：持有者每 30s 心跳，mtime 超过 120s 视为 PID 复用留下的旧锁。 */
const WRITER_LEASE_STALE_MS = 120_000

/** 另一个活着的 writer：`pid` 与锁心跳距今毫秒。 */
export interface ForeignWriterLease {
  readonly pid: number
  readonly ageMs: number
}

/** PID 是否存活（EPERM = 活着但属他人）。 */
function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * 读出该 `home` 上「另一个活着的 writer」（要求独占 home 的车道用它做前置判断，BUG-667）。
 *
 * 判据与 pack 的 `lease.ts` 一致：`schema === 1`、pid 为正整数且存活、锁文件 mtime 未过期；
 * 本进程自己的 pid 不算。读不到 / 畸形 / 过期一律返回 `null`——这里只回答「有没有真 writer」，
 * 不替 pack 做接管或清理（那是 lease 自己的事）。
 */
export function readForeignWriterLease(home: string, nowMs: number = Date.now()): ForeignWriterLease | null {
  if (home.trim() === '') return null
  const path = join(resolve(home), COMPANY_PACK_LEASE_FILE)
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return null
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null) return null
  const schema: unknown = Reflect.get(raw, 'schema')
  const rawPid: unknown = Reflect.get(raw, 'pid')
  if (schema !== 1) return null
  if (typeof rawPid !== 'number' || !Number.isSafeInteger(rawPid) || rawPid <= 0) return null
  if (rawPid === process.pid) return null
  if (!pidAlive(rawPid)) return null
  // 读得到正文却 stat 不到只可能是并发删除：按「刚写过」算，交给下面的过期判断。
  const ageMs = Math.max(0, nowMs - (statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? nowMs))
  if (ageMs > WRITER_LEASE_STALE_MS) return null
  return { pid: rawPid, ageMs }
}

/** 判断打开路径集合中是否持有着其它 `DSH_HOME` 的 `session.lock` 或 `company-pack.lock`。 */
export function openNamesTouchForeignDshLock(openNames: unknown, targetHome: unknown): boolean {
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
export function classifyHomeArgInCommand(commandLine: unknown, targetHome: unknown): 'match' | 'mismatch' | 'none' {
  if (typeof commandLine !== 'string' || typeof targetHome !== 'string' || targetHome === '') return 'none'
  const absTarget = physicalOrResolve(targetHome)
  const matches = [...commandLine.matchAll(/(?:^|\s)--home(?:=|\s+)([^\s]+)/gu)]
  const last = matches[matches.length - 1]
  if (last === undefined) return 'none'
  const resolved = physicalOrResolve(String(last[1]))
  return resolved === absTarget ? 'match' : 'mismatch'
}

/** 判断子进程异常是否源于沙箱/OS 权限拒绝（如受限 Seatbelt 禁 `/bin/ps` 报 EPERM）。 */
export function isPermissionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; status?: unknown; stderr?: unknown; message?: unknown }
  if (record.code === 'EPERM' || record.code === 'EACCES') return true
  const stderr = typeof record.stderr === 'string' ? record.stderr : ''
  const msg = typeof record.message === 'string' ? record.message : ''
  const combined = `${stderr}\n${msg}`
  if (/Operation not permitted|Permission denied|EPERM/i.test(combined)) return true
  return record.status === 1 && /\/bin\/ps|\bps\b/.test(msg) && combined.includes('Operation not permitted')
}

/** 从 `ps -p <pid> -o command=` 输出判断是否确为 DSH 相关进程。 */
export function matchesDshCommandLine(stdout: unknown): boolean {
  return typeof stdout === 'string' && DSH_COMMAND_RE.test(stdout)
}

/**
 * 解析 `lsof -Fn` 输出为 `Map<pid, Set<string>>`（每个 PID 打开的文件/套接字名）。
 */
export function parseLsofFieldNames(raw: unknown): Map<number, Set<string>> {
  const byPid = new Map<number, Set<string>>()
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
 */
export function parseListeningPortsByPid(raw: unknown): Map<number, number[]> {
  const portsByPid = new Map<number, number[]>()
  for (const [pid, names] of parseLsofFieldNames(raw)) {
    const ports = new Set<number>()
    for (const name of names) {
      const match = /:(\d+)$/u.exec(name)
      if (match?.[1] !== undefined) {
        const port = Number.parseInt(match[1], 10)
        if (Number.isInteger(port) && port > 0) ports.add(port)
      }
    }
    if (ports.size > 0) portsByPid.set(pid, [...ports].sort((a, b) => a - b))
  }
  return portsByPid
}

/** 从实例 URL 提取端口号；无效或无端口返回 undefined。 */
export function extractExpectedPort(url: unknown): number | undefined {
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
 */
export function evaluateDshOpenNames(
  openNames: unknown,
  listeningPorts: readonly number[] = [],
  context: { home?: string; url?: string } = {},
): boolean {
  if (!Array.isArray(openNames) || openNames.length === 0) return false
  const names: unknown[] = openNames
  const expectedPort = extractExpectedPort(context.url)
  if (expectedPort !== undefined && !listeningPorts.includes(expectedPort)) {
    return false
  }
  if (openNamesTouchHome(names, context.home)) return true
  const hasDshArtifact = names.some(name =>
    typeof name === 'string'
    && (name.includes('/vendor/dsh/') || name.includes('/dsh-native-') || /\/dsh(?:\.mjs)?$|\/apps\/cli\/lib\/bin\.js$/u.test(name)),
  )
  return hasDshArtifact && listeningPorts.length > 0
}

/** `window.ts` 状态文件（兼容既有路径 `<DSH_HOME>/tmp/window/last.json`）。 */
export function windowStatePath(home: string): string {
  return join(resolve(home), 'tmp', 'window', 'last.json')
}

/** 按 `(profile, home)` 分槽的 dev 实例账本落点（住 `<DSH_HOME>/tmp/dev-instances/`，遵守封闭七槽）。 */
export function devInstanceLedgerPath(home: string, profile = 'company'): string {
  const absHome = resolve(home)
  const tag = createHash('sha256').update(`${profile}:${absHome}`).digest('hex').slice(0, 10)
  return join(absHome, 'tmp', 'dev-instances', `instance-${profile}-${tag}.json`)
}

export type DevLaunchMode = 'tarball' | 'link'

export interface InstanceLaunchConfig {
  readonly mode: DevLaunchMode
  readonly debug: boolean
  readonly diag: boolean
  readonly overlays: readonly string[]
  readonly workspace: string
  readonly explicitPort?: number
}

/** 从参数数组中读取 `--flag value` / `--flag=value`（后者覆盖前者；跳过紧随其后的 `--*` 旗标）。 */
export function parseFlagValue(argv: readonly string[], flag: string): string | undefined {
  let found: string | undefined
  const prefix = `${flag}=`
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === flag) {
      const next = argv[i + 1]
      if (next !== undefined && next !== '' && !next.startsWith('--')) {
        found = next
        i += 1
      }
    } else if (typeof token === 'string' && token.startsWith(prefix)) {
      const val = token.slice(prefix.length)
      if (val !== '') found = val
    }
  }
  return found
}

/** 解析显式正整数 `--port`（省略或 `--port 0` 返回 `undefined`：调用方决定缺省；window/company 缺省 3089，`--port 0` = 交系统分配）。 */
export function parseExplicitPort(argv: readonly string[]): number | undefined {
  const raw = parseFlagValue(argv, '--port')
  if (raw === undefined) return undefined
  const trimmed = raw.trim()
  if (!/^\d+$/u.test(trimmed)) return undefined
  const port = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(port) && port > 0 ? port : undefined
}

/** 解析 `--workspace`（缺省回退 `defaultWorkspace`），并规范化为物理路径。 */
export function resolveWorkspaceArg(argv: readonly string[], defaultWorkspace: string, cwd = process.cwd()): string {
  const raw = parseFlagValue(argv, '--workspace')
  return physicalOrResolve(raw === undefined ? defaultWorkspace : resolve(cwd, raw))
}

/** 从 launcher 参数中提取全部 `--patch` overlay 路径（保持原顺序，供后续规范化）。 */
export function extractLauncherPatchPaths(launcherArgs: readonly string[]): string[] {
  const paths: string[] = []
  for (let i = 0; i < launcherArgs.length; i += 1) {
    const token = launcherArgs[i]
    if (token === '--patch') {
      const next = launcherArgs[i + 1]
      if (typeof next === 'string' && next !== '') {
        paths.push(next)
        i += 1
      }
    } else if (typeof token === 'string' && token.startsWith('--patch=')) {
      const val = token.slice('--patch='.length)
      if (val !== '') paths.push(val)
    }
  }
  return paths
}

/** 将启动配置规范化为可比对签名（物理路径 + 去重排序 overlays + 剥离未显式指定的端口）。 */
export function normalizeLaunchConfig(input: InstanceLaunchConfig): InstanceLaunchConfig {
  const overlays = [...new Set(
    input.overlays
      .filter(item => item.trim() !== '')
      .map(item => physicalOrResolve(item)),
  )].sort()
  const port = typeof input.explicitPort === 'number' && Number.isSafeInteger(input.explicitPort) && input.explicitPort > 0
    ? input.explicitPort
    : undefined
  return {
    mode: input.mode === 'link' ? 'link' : 'tarball',
    debug: input.debug,
    diag: input.diag,
    overlays,
    workspace: physicalOrResolve(input.workspace),
    ...(port === undefined ? {} : { explicitPort: port }),
  }
}

/** 从 `window.ts` / `company.ts` 解析后的启动参数构造规范化 `InstanceLaunchConfig`。 */
export function buildInstanceLaunchConfig({
  mode,
  launcherArgs,
  workspace,
  passthroughArgs = [],
  debug = false,
  diag = false,
}: {
  mode: DevLaunchMode
  launcherArgs: readonly string[]
  workspace: string
  passthroughArgs?: readonly string[]
  debug?: boolean
  diag?: boolean
}): InstanceLaunchConfig {
  const overlays = extractLauncherPatchPaths(launcherArgs).map(item => physicalOrResolve(item))
  const explicitPort = parseExplicitPort(passthroughArgs)
  return normalizeLaunchConfig({
    mode,
    debug: debug || overlays.some(p => basename(p) === 'debug.overlay.yml'),
    diag: diag || overlays.some(p => basename(p) === 'dev-diag.overlay.yml'),
    overlays,
    workspace,
    ...(explicitPort === undefined ? {} : { explicitPort }),
  })
}

function parseRecordedLaunchConfig(raw: unknown): InstanceLaunchConfig | undefined {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const rec = raw as Record<string, unknown>
  if (rec.mode !== 'tarball' && rec.mode !== 'link') return undefined
  if (typeof rec.debug !== 'boolean' || typeof rec.diag !== 'boolean') return undefined
  if (typeof rec.workspace !== 'string' || rec.workspace.trim() === '') return undefined
  if (!Array.isArray(rec.overlays) || !rec.overlays.every((item): item is string => typeof item === 'string')) {
    return undefined
  }
  const rawPort = rec.explicitPort
  if (rawPort !== undefined && (typeof rawPort !== 'number' || !Number.isSafeInteger(rawPort) || rawPort <= 0)) {
    return undefined
  }
  return normalizeLaunchConfig({
    mode: rec.mode,
    debug: rec.debug,
    diag: rec.diag,
    overlays: rec.overlays,
    workspace: rec.workspace,
    ...(rawPort === undefined ? {} : { explicitPort: rawPort }),
  })
}

export interface InstanceRecordInput {
  repoRoot: string
  pluginName?: string
  profile?: string
  home: string
  url: string
  pid: number
  startedAt?: string
  launchConfig?: InstanceLaunchConfig
}

export type InstanceRecord = {
  schema: 1
  repoRoot: string
  pluginName: string
  profile: string
  home: string
  port?: number
  url: string
  pid: number
  startedAt: string
  launchConfig?: InstanceLaunchConfig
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
  launchConfig,
}: InstanceRecordInput): InstanceRecord {
  const port = extractExpectedPort(url)
  return {
    schema: 1,
    repoRoot: resolve(repoRoot),
    pluginName,
    profile,
    home: resolve(home),
    ...(port === undefined ? {} : { port }),
    url,
    pid,
    startedAt,
    ...(launchConfig === undefined ? {} : { launchConfig: normalizeLaunchConfig(launchConfig) }),
  }
}

export type HomeInstanceLedgerEntry = Record<string, unknown> & { source: string }

/**
 * 读取指定 `DSH_HOME` 下全部实例账本（`<DSH_HOME>/tmp/window/last.json` + `tmp/dev-instances/*.json`）。
 */
export function readHomeInstanceLedgers(home: string): HomeInstanceLedgerEntry[] {
  const absHome = resolve(home)
  const entries: HomeInstanceLedgerEntry[] = []
  const winFile = windowStatePath(absHome)
  if (existsSync(winFile)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(winFile, 'utf8'))
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        entries.push({ source: 'tmp/window/last.json', home: absHome, profile: 'company', ...(parsed as Record<string, unknown>) })
      }
    } catch { /* 坏 JSON 忽略，不阻断诊断 */ }
  }
  const instDir = join(absHome, 'tmp', 'dev-instances')
  if (existsSync(instDir)) {
    for (const name of readdirSync(instDir).sort()) {
      if (!name.startsWith('instance-') || !name.endsWith('.json')) continue
      try {
        const parsed: unknown = JSON.parse(readFileSync(join(instDir, name), 'utf8'))
        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
          entries.push({ source: `tmp/dev-instances/${name}`, ...(parsed as Record<string, unknown>) })
        }
      } catch { /* 坏 JSON 忽略 */ }
    }
  }
  return entries
}

export interface InstanceReusableInput {
  profile?: string
  home: string
  entry: Record<string, unknown> | null | undefined
  pidAliveFn: (pid: unknown) => boolean
  newestArtifactMtimeMs?: number
  expectedLaunchConfig?: InstanceLaunchConfig
  overlayMtimeFn?: (overlayPath: string) => number | undefined
}

const defaultOverlayMtime = (overlayPath: string): number | undefined =>
  statSync(overlayPath, { throwIfNoEntry: false })?.mtimeMs

/**
 * 判断账本记录的实例是否仍可安全复用（纯逻辑；`pidAliveFn` 由调用方注入）。
 */
export function instanceReusable({
  profile = 'company',
  home,
  entry,
  pidAliveFn,
  newestArtifactMtimeMs = 0,
  expectedLaunchConfig,
  overlayMtimeFn = defaultOverlayMtime,
}: InstanceReusableInput): { reusable: boolean; reasons: string[] } {
  if (!entry || typeof entry !== 'object') return { reusable: false, reasons: ['no instance recorded'] }
  const reasons: string[] = []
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
  if (expectedLaunchConfig !== undefined) {
    const expected = normalizeLaunchConfig(expectedLaunchConfig)
    const hasRecordedField = entry.launchConfig !== undefined
    const recorded = parseRecordedLaunchConfig(entry.launchConfig)
    if (hasRecordedField && recorded === undefined) {
      reasons.push('recorded launchConfig is malformed')
    } else if (recorded === undefined) {
      const hasCustomOverlay = expected.overlays.some(p => basename(p) !== 'dev-diag.overlay.yml')
      const nonDefaultWorkspace = typeof entry.repoRoot === 'string' && entry.repoRoot !== ''
        && expected.workspace !== physicalOrResolve(join(entry.repoRoot, 'company-workspace'))
      if (expected.mode !== 'tarball' || expected.debug || !expected.diag || expected.explicitPort !== undefined || hasCustomOverlay || nonDefaultWorkspace) {
        reasons.push('recorded instance lacks launchConfig, refusing reuse for non-default launch options')
      }
    } else {
      if (recorded.mode !== expected.mode) {
        reasons.push(`launch mode mismatch (recorded=${recorded.mode}, expected=${expected.mode})`)
      }
      if (recorded.debug !== expected.debug) {
        reasons.push(`launch debug mismatch (recorded=${String(recorded.debug)}, expected=${String(expected.debug)})`)
      }
      if (recorded.diag !== expected.diag) {
        reasons.push(`launch diag mismatch (recorded=${String(recorded.diag)}, expected=${String(expected.diag)})`)
      }
      if (recorded.workspace !== expected.workspace) {
        reasons.push(`launch workspace mismatch (recorded=${recorded.workspace}, expected=${expected.workspace})`)
      }
      if (recorded.explicitPort !== expected.explicitPort) {
        reasons.push(`launch port mismatch (recorded=${String(recorded.explicitPort ?? 'auto')}, expected=${String(expected.explicitPort ?? 'auto')})`)
      }
      const overlaysMatch = recorded.overlays.length === expected.overlays.length
        && recorded.overlays.every((val, idx) => val === expected.overlays[idx])
      if (!overlaysMatch) {
        reasons.push(`launch overlays mismatch (recorded=[${recorded.overlays.join(', ')}], expected=[${expected.overlays.join(', ')}])`)
      }
    }
    for (const overlayPath of expected.overlays) {
      const mtimeMs = overlayMtimeFn(overlayPath)
      if (mtimeMs === undefined) {
        reasons.push(`overlay missing: ${overlayPath}`)
      } else if (Number.isFinite(startedMs) && Math.floor(mtimeMs) > startedMs) {
        reasons.push(`overlay changed after instance started: ${overlayPath}`)
      }
    }
  }
  return { reusable: reasons.length === 0, reasons }
}

function fmtIso(ms: unknown): string {
  return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : '-'
}

export interface LiveProbeReport {
  profile?: string
  home?: string
  ledger?: {
    pid?: unknown
    dshPid?: unknown
    alive?: boolean
    url?: string
    source?: string
    startedAt?: unknown
    pluginName?: unknown
  } | null
  lease?: { state?: string; pid?: unknown } | null
  lsofAvailable?: boolean
  lsofError?: string
  orphanDshHolders?: {
    pid?: unknown
    ports?: (number | string)[]
    lockedSessions?: { sessionId?: string }[]
  }[]
  liveHolders?: {
    role?: string
    pid?: unknown
    ports?: (number | string)[]
    lockedSessions?: unknown[]
  }[]
  lockedSessions?: {
    sessionId?: string
    preset?: string | null
    contentionRisk?: boolean
    title?: string | null
    turns?: number
    lockHolders?: { pid?: unknown; role?: string }[]
  }[]
  recentSessions?: {
    sessionId?: string
    preset?: string | null
    mtimeMs?: number
    turns?: number
    logBytes?: number
    title?: string | null
    lastHumanText?: string | null
  }[]
  liveBlackbox?: {
    ok?: boolean
    reason?: string
    snapshot?: {
      pid?: unknown
      clientEvents?: { kind?: string; ts?: string; sessionId?: string; message?: unknown }[]
      hostLogs?: { level?: string; ts?: string; name?: string; message?: unknown }[]
      loaderSummary?: {
        active?: number
        total?: number
        failed?: number
        pending?: number
        issues?: { phase?: string; entryId?: string; moduleName?: string; missing?: string[] }[]
      }
    }
  } | null
  blackboxLogTail?: { source?: string; kind?: string; level?: string; ts?: string; message?: unknown; raw?: unknown }[]
  liveInventory?: {
    ok?: boolean
    reason?: string
    activeEntries?: number
    totalEntries?: number
    failedCount?: number
    pendingCount?: number
    presetCount?: number
    brokenPresetCount?: number
    issues?: { phase?: string; entryId?: string; preset?: string; diagnostic?: unknown; moduleName?: string }[]
  } | null
  companyHostLogTail?: { level?: string; ts?: string; name?: string; message?: unknown }[]
  companyClientErrorsTail?: { at?: string; entry?: { kind?: string; message?: unknown } }[]
  webLogTail?: string[]
  startupLogTail?: { file?: string; mtimeMs?: number; lines?: string[] } | null
  scopeVisibilityHints?: string[]
}

/** 将 `scanLiveDevState` 返回的结构化报告格式化为简洁可读的终端文本。 */
export function formatLiveProbeText(report: LiveProbeReport): string {
  const lines: string[] = []
  lines.push(`=== Live Dev Tab Probe (${report.profile ?? 'company'}) ===`)
  lines.push(`Home: ${String(report.home)}`)
  if (report.ledger) {
    const l = report.ledger
    const dshPid = unknownText(l.dshPid)
    const dshSuffix = l.dshPid && l.dshPid !== l.pid ? ` dshPid=${dshPid}` : ''
    lines.push(
      `Ledger: pid=${unknownText(l.pid, 'undefined')}${dshSuffix} (${l.alive ? 'ALIVE' : 'DEAD'}) url=${l.url || '-'} (${String(l.source)})`,
    )
  } else {
    lines.push('Ledger: (none recorded for this home)')
  }

  if (report.lease) {
    lines.push(`Company Lease: ${String(report.lease.state)}${report.lease.pid ? ` (pid ${unknownText(report.lease.pid)})` : ''}`)
  }

  if (report.lsofAvailable === false) {
    lines.push('')
    lines.push(`!! lsof DEGRADED (${report.lsofError ?? 'unavailable'}) — 无法确认 session.lock 持锁归属，勿假定无锁冲突 !!`)
  }

  const orphanDshHolders = report.orphanDshHolders ?? []
  if (orphanDshHolders.length > 0) {
    lines.push('')
    lines.push('!! ORPHAN DSH PROCESSES DETECTED (lock contention risk) !!')
    for (const h of orphanDshHolders) {
      const locks = (h.lockedSessions ?? []).length > 0
        ? (h.lockedSessions ?? []).map(ls => ls.sessionId ?? '').join(', ')
        : 'none'
      lines.push(`  - orphan pid=${unknownText(h.pid)} ports=[${(h.ports ?? []).join(',') || 'none'}] locks=[${locks}]`)
    }
  }

  const liveHolders = report.liveHolders ?? []
  lines.push('')
  lines.push(`Live Home Holders (${liveHolders.length}):`)
  if (liveHolders.length === 0) {
    lines.push(report.lsofAvailable === false ? '  (degraded: lsof unavailable)' : '  (none)')
  } else {
    for (const h of liveHolders) {
      lines.push(
        `  - [${String(h.role)}] pid=${unknownText(h.pid)} ports=[${(h.ports ?? []).join(',') || 'none'}] locks=${(h.lockedSessions ?? []).length}`,
      )
    }
  }

  const lockedSessions = report.lockedSessions ?? []
  lines.push('')
  lines.push(`Locked Sessions (${lockedSessions.length}):`)
  if (lockedSessions.length === 0) {
    lines.push(report.lsofAvailable === false ? '  (unknown: lsof unavailable)' : '  (none)')
  } else {
    for (const s of lockedSessions) {
      const holdersStr = (s.lockHolders ?? []).map(lh => `${unknownText(lh.pid)}(${String(lh.role)})`).join(', ')
      const flag = s.contentionRisk ? ' [LOCK CONTENTION]' : ''
      const label = s.preset ? ` [${s.preset}]` : ''
      lines.push(
        `  - ${String(s.sessionId)}${label}${flag} title=${JSON.stringify(s.title ?? null)} turns=${s.turns ?? 0} holders=[${holdersStr}]`,
      )
    }
  }

  const recentSessions = report.recentSessions ?? []
  lines.push('')
  lines.push(`Recent Sessions (top ${recentSessions.length}):`)
  for (const s of recentSessions.slice(0, 6)) {
    const label = s.preset ? ` [${s.preset}]` : ''
    const preview = s.lastHumanText ? ` lastUser=${JSON.stringify(s.lastHumanText)}` : ''
    lines.push(
      `  - ${String(s.sessionId)}${label} mtime=${fmtIso(s.mtimeMs)} turns=${s.turns ?? 0}`
      + ` bytes=${s.logBytes ?? 0} title=${JSON.stringify(s.title ?? null)}${preview}`,
    )
  }

  lines.push('')
  if (report.liveBlackbox?.ok) {
    const snap = report.liveBlackbox.snapshot ?? {}
    const clientEvs = snap.clientEvents ?? []
    const hostLogs = snap.hostLogs ?? []
    const ls = snap.loaderSummary
    const loaderTag = ls && typeof ls === 'object'
      ? `, loader=${ls.active ?? 0}/${ls.total ?? 0} active (${ls.failed ?? 0} failed, ${ls.pending ?? 0} pending)`
      : ''
    const pidTag = snap.pid ? `pid=${unknownText(snap.pid)}` : 'connected'
    lines.push(`Live Blackbox (${pidTag}): clientEvents=${clientEvs.length}, hostLogs=${hostLogs.length}${loaderTag}`)
    if (ls?.issues && ls.issues.length > 0) {
      for (const item of ls.issues.slice(0, 6)) {
        const miss = item.missing && item.missing.length > 0 ? ` missing=[${item.missing.join(',')}]` : ''
        lines.push(`  [loader:${String(item.phase)}] ${String(item.entryId)}(${String(item.moduleName)})${miss}`)
      }
    }
    for (const ev of clientEvs.slice(-8)) {
      lines.push(`  [client:${String(ev.kind)}] ${String(ev.ts)} sid=${ev.sessionId || '-'} ${redactDiagText(ev.message)}`)
    }
    for (const log of hostLogs.slice(-8)) {
      lines.push(`  [host:${String(log.level)}] ${String(log.ts)} ${String(log.name)}: ${redactDiagText(log.message)}`)
    }
  } else {
    lines.push(`Live Blackbox: unavailable (${report.liveBlackbox?.reason ?? 'unknown'})`)
    const blackboxTail = report.blackboxLogTail ?? []
    if (blackboxTail.length > 0) {
      lines.push(`Disk dev-blackbox.jsonl tail (${blackboxTail.length}):`)
      for (const ev of blackboxTail.slice(-8)) {
        const msg = redactDiagText(ev.message ?? ev.raw)
        lines.push(`  [${ev.source ?? 'log'}:${ev.kind ?? ev.level ?? 'info'}] ${ev.ts ?? '-'} ${msg}`)
      }
    }
  }

  if (report.liveInventory?.ok) {
    const inv = report.liveInventory
    lines.push(
      `Plugin Inventory: entries=${inv.activeEntries ?? 0}/${inv.totalEntries ?? 0} active,`
      + ` failed=${inv.failedCount ?? 0}, pending=${inv.pendingCount ?? 0},`
      + ` presets=${inv.presetCount ?? 0} (broken=${inv.brokenPresetCount ?? 0})`,
    )
    for (const item of (inv.issues ?? []).slice(0, 8)) {
      lines.push(`  [inventory:${String(item.phase)}] ${item.entryId ?? item.preset ?? ''} ${redactDiagText(item.diagnostic ?? item.moduleName)}`)
    }
  } else if (report.liveInventory) {
    lines.push(`Plugin Inventory: unavailable (${report.liveInventory.reason ?? 'unknown'})`)
  }

  const hostTail = report.companyHostLogTail ?? []
  const clientErrTail = report.companyClientErrorsTail ?? []
  if (hostTail.length > 0 || clientErrTail.length > 0) {
    lines.push('')
    lines.push(`Company Logs: host=${hostTail.length} clientErrors=${clientErrTail.length}`)
    for (const row of hostTail.slice(-5)) {
      lines.push(`  [company-host:${row.level ?? 'info'}] ${row.ts ?? '-'} ${row.name ?? ''}: ${redactDiagText(row.message)}`)
    }
    for (const row of clientErrTail.slice(-5)) {
      lines.push(`  [company-client:${row.entry?.kind ?? 'error'}] ${row.at ?? '-'} ${redactDiagText(row.entry?.message)}`)
    }
  }

  const webLogTail = report.webLogTail ?? []
  if (webLogTail.length > 0) {
    lines.push('')
    lines.push(`Latest web-log tail (${webLogTail.length}):`)
    for (const line of webLogTail.slice(-5)) lines.push(`  ${redactDiagText(line)}`)
  }

  const startupLog = report.startupLogTail
  if (startupLog?.lines && startupLog.lines.length > 0) {
    lines.push('')
    lines.push(`Latest CLI startup diagnostic (${String(startupLog.file)} @ ${fmtIso(startupLog.mtimeMs)}):`)
    for (const line of startupLog.lines.slice(-6)) lines.push(`  ${redactDiagText(line)}`)
  }
  const scopeHints = report.scopeVisibilityHints ?? []
  if (scopeHints.length > 0) {
    lines.push('')
    lines.push(`Service Scope Visibility Hints (${scopeHints.length}):`)
    for (const hint of scopeHints.slice(0, 6)) lines.push(`  ${redactDiagText(hint)}`)
  }
  return lines.join('\n')
}
