/**
 * `/company-diagnostics`：会话内运行态健康自检（`status`/无参）+ 浏览器错误环诊断落盘（`client-error`）。
 *
 * 为什么：
 * 1. `status`（或无参）：把 `workspace`、数据闸门（`dataBlocked` + 原因）、`presetHealth.report()`
 *    （点名 broken preset）、客户端模块图依赖健康（点名 PENDING 的缺失 inject 包）、
 *    `<DSH_HOME>/cache/company` 派生索引体积与最近客户端错误环摘要合并成
 *    一条只读双语命令，运维/用户在会话里敲一下即可自检，不必切终端跑探针。
 * 2. `client-error <uri-encoded JSON>`：client 没有往 session 追加事件的合法通道，经
 *    `remote.commands.execute` 调本命令追加一行到 `logs/company-client-errors.log`（字段白名单、
 *    长度有界、token URL 脱敏）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { listDirectoryEntries, pathExists, readHostTextStrict, statFollowingEntry } from '../fs/safe-file.ts'
import { basename, join } from 'node:path'
import { registerLocalizedCommand } from './localized-command.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import type { PresetHealth } from '../startup/preset-health.ts'
import type { ClientReadiness } from '../startup/client-readiness.ts'
import { appendRotatingLine } from '../logging/rotating-log.ts'
import { HOST_LOG_REL, redactLogText, type CompanyHostLogger, type HostLogEntry } from '../logging/host-observability.ts'
import { sanitizeHostPath } from '../../lib/shared/path-sanitize.ts'
import { CLIENT_ERROR_PAYLOAD_MAX_CHARS, decodeClientErrorPayload } from '../../lib/commands/client-error-codec.ts'
import { isRecord } from '../../lib/shared/guards.ts'
import type { CompanyLeaseStatus } from '../run-bundle/lease.ts'
import { companyWriteBlockReason, companyWriteBlockReasonEn } from '../run-bundle/write-gate.ts'
import { errorMessage, isMissingFileError } from '../../lib/shared/error-message.ts'

/** 诊断日志落点（相对 DSH_HOME；宿主日志，不是公司数据）。 */
export const CLIENT_ERRORS_REL = 'logs/company-client-errors.log'

/** 派生检索缓存目录（相对 DSH_HOME）。 */
export const CACHE_COMPANY_REL = 'cache/company'

/** 单文件上限；超过则把当前文件轮转为 `.1`（只留一份备份）。 */
export const CLIENT_ERRORS_MAX_BYTES = 256 * 1024


export interface ClientDiagnosticsOptions {
  readonly language?: CompanyLanguageState
  readonly presetHealth?: Pick<PresetHealth, 'report'>
  readonly workspace?: string
  readonly dataBlocked?: boolean
  readonly blockedReason?: string
  readonly blockedReasonEn?: string
  readonly hostLog?: Pick<CompanyHostLogger, 'recent' | 'count'>
  readonly leaseStatus?: () => CompanyLeaseStatus
  readonly clientReadiness?: Pick<ClientReadiness, 'report'>
}

const redact = redactLogText

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
}

function readCacheSummary(dshHome: string): { readonly files: number; readonly bytes: number } {
  const dir = join(dshHome, CACHE_COMPANY_REL)
  if (!pathExists(dir)) return { files: 0, bytes: 0 }
  try {
    let files = 0
    let bytes = 0
    for (const entry of listDirectoryEntries(dir)) {
      if (!entry.isFile()) continue
      files += 1
      bytes += statFollowingEntry(join(dir, entry.name))?.size ?? 0
    }
    return { files, bytes }
  } catch (error: unknown) {
    // intentional-fallback: 诊断自检在目录权限异常时不崩，按 0 报
    if (!isMissingFileError(error)) console.warn(`[company-pack] diagnostics dir scan failed: ${errorMessage(error)}`)
    return { files: 0, bytes: 0 }
  }
}

function readRecentErrorSummary(dshHome: string): { readonly count: number; readonly latest: string | null } {
  const logPath = join(dshHome, CLIENT_ERRORS_REL)
  if (!pathExists(logPath)) return { count: 0, latest: null }
  try {
    const lines = readHostTextStrict(logPath).split('\n').filter(line => line.trim() !== '')
    if (lines.length === 0) return { count: 0, latest: null }
    const lastRaw = lines[lines.length - 1] ?? ''
    const parsed: unknown = JSON.parse(lastRaw)
    if (!isRecord(parsed)) return { count: lines.length, latest: null }
    const at = typeof parsed.at === 'string' ? parsed.at : '?'
    const entry = isRecord(parsed.entry) ? parsed.entry : undefined
    const kind = typeof entry?.kind === 'string' ? entry.kind : 'error'
    const msg = typeof entry?.message === 'string'
      ? sanitizeHostPath(redact(entry.message)).slice(0, 120)
      : ''
    return { count: lines.length, latest: `[${at}] ${kind}: ${msg}` }
  } catch (error: unknown) {
    // intentional-fallback: 日志损坏时不阻断状态输出
    if (!isMissingFileError(error) && !(error instanceof SyntaxError)) {
      console.warn(`[company-pack] diagnostics client log read failed: ${errorMessage(error)}`)
    }
    return { count: 0, latest: null }
  }
}

const HOST_LOG_LEVELS = new Set<string>(['success', 'error', 'info', 'warn', 'debug'])

function isHostLogLevel(value: unknown): value is HostLogEntry['level'] {
  return typeof value === 'string' && HOST_LOG_LEVELS.has(value)
}

function readHostLogSummary(
  dshHome: string,
  hostLog?: Pick<CompanyHostLogger, 'recent' | 'count'>,
): { readonly count: number; readonly recent: readonly HostLogEntry[] } {
  if (hostLog !== undefined && hostLog.count() > 0) {
    return { count: hostLog.count(), recent: hostLog.recent(3) }
  }
  const logPath = join(dshHome, HOST_LOG_REL)
  if (!pathExists(logPath)) return { count: 0, recent: [] }
  try {
    const lines = readHostTextStrict(logPath).split('\n').filter(line => line.trim() !== '')
    const parsed: HostLogEntry[] = []
    for (const line of lines.slice(-3)) {
      const row: unknown = JSON.parse(line)
      if (isRecord(row) && typeof row.ts === 'string' && isHostLogLevel(row.level) && typeof row.name === 'string' && typeof row.message === 'string') {
        parsed.push({ ts: row.ts, level: row.level, name: row.name, message: row.message })
      }
    }
    return { count: lines.length, recent: parsed }
  } catch (error: unknown) {
    // intentional-fallback: 宿主日志损坏时不阻断自检输出
    if (!isMissingFileError(error) && !(error instanceof SyntaxError)) {
      console.warn(`[company-pack] diagnostics host log read failed: ${errorMessage(error)}`)
    }
    return { count: 0, recent: [] }
  }
}

function formatHostEventTime(iso: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(iso)
  return match === null ? iso : `${match[1]} ${match[2]} UTC`
}

function formatHostEventLine(entry: HostLogEntry): string {
  return `[${formatHostEventTime(entry.ts)}] ${entry.level.toUpperCase()} ${entry.name}: ${sanitizeHostPath(redact(entry.message)).slice(0, 120)}`
}

/** 注册 `/company-diagnostics [status | client-error <encoded>]`（命令面随语言；BUG-367 / dim10）。 */
export function registerClientDiagnostics(
  ctx: Context,
  dshHome: string,
  options: ClientDiagnosticsOptions = {},
): void {
  const text = (zh: string, en: string): string => options.language?.text(zh, en) ?? zh
  const usage = (): string => text(
    '用法：/company-diagnostics [status] | /company-diagnostics client-error <URI-encoded JSON>',
    'Usage: /company-diagnostics [status] | /company-diagnostics client-error <URI-encoded JSON>',
  )
  const renderStatus = async (): Promise<string> => {
    const wsPath = options.workspace !== undefined && options.workspace !== '' ? options.workspace : null
    const ws = wsPath === null ? null : (basename(wsPath) || '<workspace>')
    const health = options.presetHealth !== undefined
      ? await options.presetHealth.report()
      : { ready: false, broken: [] as readonly string[] }
    const client = options.clientReadiness?.report()
    const cache = readCacheSummary(dshHome)
    const errors = readRecentErrorSummary(dshHome)
    const hostEvents = readHostLogSummary(dshHome, options.hostLog)
    const lease = options.leaseStatus?.()
    const leaseLine = lease === undefined
      ? 'not checked'
      : lease.state === 'held-self'
        ? `held by this host (pid ${String(lease.pid ?? '?')})`
        : lease.state === 'held-other'
          ? `held by another writer (pid ${String(lease.pid ?? '?')})`
          : 'unlocked'
    const hostEventLines = hostEvents.count === 0
      ? [`- host events: 0 entries (${HOST_LOG_REL})`]
      : [
        `- host events: ${String(hostEvents.count)} entry/entries (${HOST_LOG_REL})`,
        ...hostEvents.recent.map(entry => `  - ${formatHostEventLine(entry)}`),
      ]
    const liveBlockReason = companyWriteBlockReason()
    const liveBlockReasonEn = companyWriteBlockReasonEn()
    const effectiveBlocked = options.dataBlocked === true || liveBlockReason !== null
    const effectiveReason = liveBlockReason ?? options.blockedReason ?? '未知原因'
    const effectiveReasonEn = liveBlockReasonEn ?? options.blockedReasonEn ?? options.blockedReason ?? 'unknown reason'
    const lang = options.language?.current() ?? 'zh'
    if (lang === 'en') {
      const gateLine = effectiveBlocked
        ? `blocked (${effectiveReasonEn})`
        : 'writable'
      const presetLine = !health.ready
        ? 'not ready (no agentPresets service in current composition)'
        : health.broken.length === 0
          ? 'healthy (0 broken)'
          : `BROKEN (${String(health.broken.length)}): ${health.broken.join('; ')}`
      const clientLine = client === undefined
        ? 'not checked'
        : client.state === 'ready'
          ? `ready (${String(client.present.length)}/${String(client.expected.length)} declared dependencies present)`
          : client.state === 'missing-dependencies'
            ? `PENDING (missing ${client.missing.join(', ')})`
            : client.state === 'company-row-missing'
              ? `company row absent (${client.packageName})`
              : 'unavailable (no clientModules service)'
      const cacheLine = `${formatBytes(cache.bytes)} (${String(cache.files)} file(s) in ${CACHE_COMPANY_REL})`
      const errorLine = errors.count === 0
        ? `0 entries (${CLIENT_ERRORS_REL})`
        : `${String(errors.count)} entry/entries; latest ${errors.latest ?? '-'}`
      return sanitizeHostPath([
        'Company runtime diagnostics:',
        `- workspace: ${ws ?? '(unset)'}`,
        `- data gate: ${gateLine}`,
        `- writer lease: ${leaseLine}`,
        `- presets: ${presetLine}`,
        `- client modules: ${clientLine}`,
        `- search cache: ${cacheLine}`,
        `- client errors: ${errorLine}`,
        ...hostEventLines,
      ].join('\n'))
    }
    const gateZh = effectiveBlocked
      ? `停写（${effectiveReason}）`
      : '正常可写'
    const presetZh = !health.ready
      ? '未就绪（当前组合无 agentPresets 服务）'
      : health.broken.length === 0
        ? '全部正常（0 broken）'
        : `挂载失败（${String(health.broken.length)}）：${health.broken.join('；')}`
    const clientZh = client === undefined
      ? '未检查'
      : client.state === 'ready'
        ? `就绪（${String(client.present.length)}/${String(client.expected.length)} 条声明依赖在场）`
        : client.state === 'missing-dependencies'
          ? `PENDING（缺 ${client.missing.join(', ')}）`
          : client.state === 'company-row-missing'
            ? `公司客户端行缺失（${client.packageName}）`
            : '不可用（无 clientModules 服务）'
    const cacheZh = `${formatBytes(cache.bytes)}（${CACHE_COMPANY_REL} 共 ${String(cache.files)} 个文件）`
    const errorZh = errors.count === 0
      ? `0 条（${CLIENT_ERRORS_REL}）`
      : `共 ${String(errors.count)} 条；最近 ${errors.latest ?? '-'}`
    return sanitizeHostPath([
      `公司运行态自检：\n- workspace：${ws ?? '(unset)'}\n- 数据闸门：${gateZh}\n- writer lease: ${leaseLine}\n- 预设挂载：${presetZh}\n- 客户端模块：${clientZh}\n- 派生索引：${cacheZh}\n- 客户端错误环：${errorZh}`,
      ...hostEventLines,
    ].join('\n'))
  }
  const definition = () => ({
    name: 'company-diagnostics',
    description: text(
      '查看公司运行态自检摘要（status/无参），或写入一条浏览器错误环诊断（client-error）',
      'Inspect company runtime diagnostics (status / no args) or record one browser error-ring entry (client-error)',
    ),
    input: { hint: '[status] | client-error <URI-encoded JSON>' },
    handler: async ({ rawInput }: { readonly rawInput: string }) => {
      // 诊断日志住 DSH_HOME（不是公司数据）：公司盘 dataBlocked 时，“用户那一页”的错误仍必须留痕。
      // vendor `parseCommand` 的 rawInput 保留命令名后的分隔空白（commands/src/index.ts:125）。
      const input = rawInput.trim()
      if (input === '' || input === 'status') {
        return { kind: 'success' as const, text: await renderStatus() }
      }
      if (!input.startsWith('client-error ') && input !== 'client-error') {
        return { kind: 'error' as const, text: usage() }
      }
      const decoded = decodeClientErrorPayload(input)
      const missingMessageText = (): string => text('诊断载荷缺 message。', 'The diagnostic payload has no message.')
      if (!decoded.ok) {
        const decodeErrorText = (code: typeof decoded.code): string => {
          switch (code) {
            case 'empty':
            case 'too-long':
              return text(`诊断载荷为空或超过 ${String(CLIENT_ERROR_PAYLOAD_MAX_CHARS)} 字符。`, `The diagnostic payload is empty or longer than ${String(CLIENT_ERROR_PAYLOAD_MAX_CHARS)} characters.`)
            case 'malformed':
              return text('诊断载荷不是合法的 URI-encoded JSON。', 'The diagnostic payload is not valid URI-encoded JSON.')
            case 'not-object':
              return text('诊断载荷必须是对象。', 'The diagnostic payload must be an object.')
            case 'missing-message':
              return missingMessageText()
          }
        }
        return { kind: 'error' as const, text: decodeErrorText(decoded.code) }
      }
      const payload = decoded.payload
      const message = redact(payload.message).slice(0, 1_000)
      if (message === '') return { kind: 'error' as const, text: missingMessageText() }
      const entry = {
        kind: payload.kind,
        message,
        ...(payload.stack !== undefined ? { stack: redact(payload.stack).slice(0, 2_000) } : {}),
        at: payload.at ?? Date.now(),
        ...(payload.href !== undefined ? { href: redact(payload.href).slice(0, 500) } : {}),
      }
      const path = join(dshHome, CLIENT_ERRORS_REL)
      try {
        appendRotatingLine(path, `${JSON.stringify({ at: new Date().toISOString(), entry })}\n`, CLIENT_ERRORS_MAX_BYTES)
      } catch (error) {
        const detail = sanitizeHostPath(errorMessage(error))
        return { kind: 'error' as const, text: text(`诊断写入失败：${detail}`, `Writing the diagnostic failed: ${detail}`) }
      }
      return { kind: 'success' as const, text: text(`已记录客户端错误（${CLIENT_ERRORS_REL}）。`, `Client error recorded (${CLIENT_ERRORS_REL}).`) }
    },
  })
  registerLocalizedCommand(ctx, definition, options.language)
}
