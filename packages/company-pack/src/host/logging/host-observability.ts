/**
 * Host 运行态原生留痕层（2026-11-28）：
 * 1. 会话决策层：经 `@deepseek-ai/dsh-session` 原生 `appendPluginRecord` 写入 `plugin:company/*`
 *    （`ignorable: true`，纯 log-only，零模型可见，随 `/export` 与 Session Inspector 自动流转）；
 * 2. 进程状态层：注册唯一一个常驻 Cordis `ctx.logger.exporter({ levels: { default: 2 } })`——
 *    `app-boot` 启动 exporter 在 boot 结束后即 dispose，本常驻 exporter 覆盖 ERROR(0)/WARN(1)/INFO(2)，
 *    将 `company:*` 宿主日志同时写入有界内存环（供 `/company-diagnostics` 直读）
 *    与 `<DSH_HOME>/logs/company-host.log`（256 KiB 轮转，token/密钥脱敏）。
 *
 * 硬边界：
 * - `recordCompanySessionTrace` 绝不抛出异常反咬主流程；缺真实 `Session` 时自动跳过；
 *   严禁在 `session/event` 监听器内同步调用（防重入）；
 * - `ignorable: true` 仅承载可丢失的诊断/审计留痕，严禁存放业务权威状态。
 */
import { Logger, type Context, type Exporter, type Message } from '@deepseek-ai/cordis'
import type { PluginRecordMap, SessionSeq } from '@deepseek-ai/dsh-session'
import { Session, appendPluginRecord } from '@deepseek-ai/dsh-session-store'
import { join } from 'node:path'
import { appendRotatingLine, DEFAULT_LOG_MAX_BYTES } from './rotating-log.ts'

/** 宿主运行日志落点（相对 DSH_HOME；与 `logs/company-client-errors.log` 对称）。 */
export const HOST_LOG_REL = 'logs/company-host.log'

/** 宿主运行日志单文件上限（默认 256 KiB）。 */
export const HOST_LOG_MAX_BYTES = DEFAULT_LOG_MAX_BYTES

/** 进程内存环形缓冲上限（供 `/company-diagnostics` 秒级读取）。 */
export const HOST_LOG_RING_LIMIT = 200

/** `present` 交付前闸门留痕。 */
export interface PresentGateTrace {
  readonly outcome: 'allow' | 'deny' | 'skip' | 'error'
  readonly reason?: string
  readonly slug?: string
  readonly errorsCount?: number
  readonly durationMs: number
}

/** support preset 团队座位守卫拒绝留痕。 */
export interface SeatGuardTrace {
  readonly tool: string
  readonly preset: string
  readonly reason: string
}

/** `subagent_retry` 尝试/重试/拒绝留痕。 */
export interface DelegationRetryTrace {
  readonly preset: string
  readonly attempts: number
  readonly maxAttempts: number
  readonly stopReason: string
  readonly exhausted: boolean
  readonly idempotent: boolean
  readonly childIds: readonly string[]
  readonly diagnostic?: string
}

/** `tool-diet` 按 preset 静态裁剪全局工具面留痕。 */
export interface ToolDietTrace {
  readonly preset: string
  readonly denied: readonly string[]
}

/** `compliance-guard` deterministic 红线拒绝留痕。 */
export interface ComplianceGuardTrace {
  readonly tool: string
  readonly preset: string
  readonly reason: string
}

/** `no-progress-gate` 连续失败/无进展重调介入留痕。 */
export interface NoProgressTrace {
  readonly preset: string
  readonly kind: 'consecutive-failures' | 'identical-noop-mutation'
  readonly tool: string
  readonly streak: number
  readonly action?: 'notice' | 'reject-step'
}

declare module '@deepseek-ai/dsh-session/types' {
  interface PluginRecordMap {
    'plugin:company/present-gate': PresentGateTrace
    'plugin:company/seat-guard': SeatGuardTrace
    'plugin:company/delegation-retry': DelegationRetryTrace
    'plugin:company/tool-diet': ToolDietTrace
    'plugin:company/compliance-guard': ComplianceGuardTrace
    'plugin:company/no-progress': NoProgressTrace
  }
}

export type CompanyPluginRecordType =
  | 'plugin:company/present-gate'
  | 'plugin:company/seat-guard'
  | 'plugin:company/delegation-retry'
  | 'plugin:company/tool-diet'
  | 'plugin:company/compliance-guard'
  | 'plugin:company/no-progress'

/** 进程级结构化日志条目（内存环与 `company-host.log` 同构）。 */
export interface HostLogEntry {
  readonly ts: string
  readonly level: Message['type']
  readonly name: string
  readonly message: string
  readonly workspace?: string
}

/** 常驻 Cordis exporter 句柄。 */
export interface CompanyHostLogger {
  recent(limit?: number): readonly HostLogEntry[]
  count(): number
  setWorkspace(workspace: string): void
  dispose(): void
}

export interface CompanyHostLoggerOptions {
  readonly workspace?: string
  readonly maxBytes?: number
  readonly ringLimit?: number
}

const URL_USERINFO = /([a-z][a-z0-9+.-]*:\/\/)[^\s/?#"'<>]+@/gi
const TOKEN_QUERY = /((?:[?&]|\b)token=)[^\s&"'<>]+/gi
const BEARER_SECRET = /(Bearer\s+)[^\s"'<>]+/gi
const BASIC_SECRET = /(Basic\s+)[a-z0-9+/=_-]{4,}/gi
const SK_SECRET = /\bsk-[A-Za-z0-9_-]{8,}\b/g
const CRED_DOUBLE_QUOTED_RE = /((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password))["']?\s*[=:]\s*)"(?:\\.|[^"\\\r\n])*?"/gi
const CRED_SINGLE_QUOTED_RE = /((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password))["']?\s*[=:]\s*)'(?:\\.|[^'\\\r\n])*?'/gi
const CRED_UNQUOTED_RE = /((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password))\s*[=:]\s*)[^\s&"',;}\]]+/gi

/** Redact URL userinfo/tokens, Bearer/Basic creds, sk- keys, and JSON/env secret keys (BUG-1083). */
export function redactLogText(text: string): string {
  return text
    .replace(URL_USERINFO, '$1<redacted>@')
    .replace(TOKEN_QUERY, '$1<redacted>')
    .replace(BEARER_SECRET, '$1<redacted>')
    .replace(BASIC_SECRET, '$1<redacted>')
    .replace(SK_SECRET, 'sk-<redacted>')
    .replace(CRED_DOUBLE_QUOTED_RE, '$1"<redacted>"')
    .replace(CRED_SINGLE_QUOTED_RE, "$1'<redacted>'")
    .replace(CRED_UNQUOTED_RE, '$1<redacted>')
}

/** 判断一条 Cordis logger 消息是否归属 company-pack（避免复制无关 DSH 核心噪音）。 */
function isCompanyLoggerMessage(message: Message): boolean {
  const name = message.name
  if (
    name === 'dsh-company-pack'
    || name === 'company-pack'
    || name.startsWith('company:')
    || name.startsWith('company-')
  ) {
    return true
  }
  const argsView = (message as { readonly args: readonly unknown[] }).args
  const first = argsView[0]
  if (typeof first === 'string') {
    return first.startsWith('company-pack')
      || first.startsWith('prd-gate:')
  }
  return false
}

/**
 * 在真实 `Session` 上写入一条 `ignorable: true` 的公司域诊断留痕。
 * 无真实 `Session`（如单测桩或直接 `ctx.tools.execute`）时静默跳过；异常只记 warn 不反咬主流程。
 */
export function recordCompanySessionTrace<K extends CompanyPluginRecordType>(
  session: unknown,
  type: K,
  data: PluginRecordMap[K],
  logger?: { readonly warn?: (message: string, ...args: unknown[]) => void },
): SessionSeq | undefined {
  if (!(session instanceof Session)) return undefined
  try {
    return appendPluginRecord(session, type, data)
  } catch (error) {
    logger?.warn?.(`company-pack: failed to append plugin record ${type}`, error)
    return undefined
  }
}

/** 安全取命名 logger（兼容单测里只挂了 `.warn/.info` 的最小 ctx 桩）。 */
export function companyLogger(
  ctx: Context,
  subsystem: string,
): {
  readonly info: (msg: string, ...args: unknown[]) => void
  readonly warn: (msg: string, ...args: unknown[]) => void
  readonly error: (msg: string, ...args: unknown[]) => void
} {
  const raw = ctx.logger as unknown
  if (typeof raw === 'function') {
    const named = (
      raw as (name: string) => {
        info: (...args: unknown[]) => void
        warn: (...args: unknown[]) => void
        error: (...args: unknown[]) => void
      }
    )(`company:${subsystem}`)
    return {
      info: (msg, ...args) => { named.info(msg, ...args) },
      warn: (msg, ...args) => { named.warn(msg, ...args) },
      error: (msg, ...args) => { named.error(msg, ...args) },
    }
  }
  const fallback = raw as {
    info?: (...args: unknown[]) => void
    warn?: (...args: unknown[]) => void
    error?: (...args: unknown[]) => void
  } | undefined
  return {
    info: (msg, ...args) => fallback?.info?.(msg, ...args),
    warn: (msg, ...args) => fallback?.warn?.(msg, ...args),
    error: (msg, ...args) => fallback?.error?.(msg, ...args),
  }
}

/** 安全序列化日志参数：保留 Error.name/message 而不被 JSON.stringify 吞成 `{}`，且对循环引用/BigInt 零抛错。 */
function safeFormatArg(value: unknown): string {
  if (value instanceof Error) {
    const label = value.name !== '' && value.name !== 'Error' ? `${value.name}: ` : ''
    return `${label}${value.message}`
  }
  if (typeof value === 'string') return value
  if (typeof value === 'bigint') return `${String(value)}n`
  if (value === null || typeof value !== 'object') return String(value)
  const seen = new WeakSet<object>()
  try {
    return JSON.stringify(value, (_key, item: unknown) => {
      if (item instanceof Error) return { name: item.name, message: item.message }
      if (typeof item === 'bigint') return `${String(item)}n`
      if (item !== null && typeof item === 'object') {
        if (seen.has(item)) return '[Circular]'
        seen.add(item)
      }
      return item
    })
  } catch {
    return '[Unserializable]'
  }
}

/**
 * 安装公司包唯一的常驻 Cordis logger exporter（`levels: { default: 2 }` 防止吞掉 `warn`）。
 * 生命周期由 `ctx.logger.exporter()` 自动绑定当前 fiber，卸载时清理无泄漏。
 */
export function installCompanyHostLogger(
  ctx: Context,
  dshHome: string,
  options: CompanyHostLoggerOptions = {},
): CompanyHostLogger {
  const ringLimit = Math.max(1, options.ringLimit ?? HOST_LOG_RING_LIMIT)
  const maxBytes = options.maxBytes ?? HOST_LOG_MAX_BYTES
  const logPath = join(dshHome, HOST_LOG_REL)
  const ring: HostLogEntry[] = []
  let totalCount = 0
  let currentWorkspace = options.workspace ?? ''
  let disposed = false

  const exporter: Exporter = {
    colors: false,
    // Cordis LoggerLevel: ERROR=0, INFO=1, WARN=2, DEBUG=3；必须显式 >= 2 才接收 warn。
    levels: { default: 2 },
    formatters: {
      o: (value: unknown) => safeFormatArg(value),
      O: (value: unknown) => safeFormatArg(value),
    },
    export(message: Message): void {
      if (disposed) return
      try {
        if (!isCompanyLoggerMessage(message)) return
        const formatted = redactLogText(Logger.format(this, message)).replace(/\s+/g, ' ').trim().slice(0, 1_000)
        if (formatted === '') return
        const entry: HostLogEntry = {
          ts: new Date(message.ts).toISOString(),
          level: message.type,
          name: message.name,
          message: formatted,
          ...(currentWorkspace !== '' ? { workspace: currentWorkspace } : {}),
        }
        totalCount += 1
        ring.push(entry)
        if (ring.length > ringLimit) ring.shift()
        appendRotatingLine(logPath, `${JSON.stringify(entry)}\n`, maxBytes)
      } catch (error: unknown) {
        // intentional-fallback: 格式化/落盘任意异常绝不反咬主流程
        process.stderr.write(`company-pack: host-observability write failed (${String(error)})\n`)
      }
    },
  }

  let unregister: (() => void) | undefined
  const loggerSvc = ctx.logger as unknown as { exporter?: (target: Exporter) => () => void } | undefined
  if (typeof loggerSvc?.exporter === 'function') {
    unregister = loggerSvc.exporter(exporter)
  }

  return {
    recent: (limit = 5) => {
      // BUG-1083: NaN / <= 0 / < 1 must return [] instead of dumping the whole ring or 1 entry.
      if (!Number.isFinite(limit)) return []
      const count = Math.floor(limit)
      return count <= 0 ? [] : ring.slice(-count)
    },
    count: () => totalCount,
    setWorkspace: (workspace: string) => { currentWorkspace = workspace },
    dispose: () => {
      if (disposed) return
      disposed = true
      unregister?.()
    },
  }
}
