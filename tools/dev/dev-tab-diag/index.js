/**
 * dev-only Host 侧黑匣子侧挂插件（`@dsh-dev/tab-diag`，不进生产包）。
 *
 * - 通过 `ctx.connection.fetch` 注册 `/api/dev-diag/event` 与 `/api/dev-diag/snapshot`（受 DSH 原生 token/cookie 鉴权边界保护）；
 * - 注册全子系统 Cordis logger exporter（`levels: { default: 2 }`），捕获 WARN/ERROR；
 * - 将脱敏事件写入内存环形缓冲并轮转落盘至 `<DSH_HOME>/logs/dev-blackbox.jsonl`（256 KiB 上限，`.1` 备份）。
 */
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { redactDiagText } from '../../lib/core/dev-instance.mjs'

export const name = 'dev-tab-diag'
export const inject = ['connection']

const MAX_RING = 120
const MAX_LOG_BYTES = 256 * 1024

function safeFormatArg(value) {
  if (value instanceof Error) return `${value.name !== 'Error' ? `${value.name}: ` : ''}${value.message}`
  if (typeof value === 'string') return value
  if (typeof value === 'bigint') return `${String(value)}n`
  if (value === null || typeof value !== 'object') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return '[Unserializable]'
  }
}

function formatCordisArgs(args) {
  if (!Array.isArray(args) || args.length === 0) return ''
  const [first, ...rest] = args
  if (typeof first !== 'string') return args.map(safeFormatArg).join(' ')
  let idx = 0
  const formatted = first.replace(/%[sdioO]/g, (token) => {
    if (idx >= rest.length) return token
    const val = rest[idx++]
    return safeFormatArg(val)
  })
  const tail = rest.slice(idx).map(safeFormatArg).filter(Boolean)
  return tail.length > 0 ? `${formatted} ${tail.join(' ')}` : formatted
}

function appendRotatingJsonl(logPath, record) {
  mkdirSync(dirname(logPath), { recursive: true })
  if (existsSync(logPath) && statSync(logPath).size >= MAX_LOG_BYTES) {
    try {
      renameSync(logPath, `${logPath}.1`)
    } catch { /* ignore rotation races */ }
  }
  appendFileSync(logPath, `${JSON.stringify(record)}\n`, 'utf8')
}

function resolveIsolatedHome(ctx, config) {
  if (typeof config?.dshHome === 'string' && config.dshHome.trim() !== '') {
    return resolve(config.dshHome)
  }
  const explicit = process.env.DSH_HOME
  if (typeof explicit === 'string' && explicit.trim() !== '') {
    return resolve(explicit)
  }
  let baseDir
  try {
    baseDir = typeof ctx?.get === 'function' ? ctx.get('baseDir') : undefined
  } catch { /* ignore */ }
  if (typeof baseDir === 'string' && baseDir !== '' && basename(dirname(baseDir)) === 'profiles') {
    return resolve(dirname(dirname(baseDir)))
  }
  return resolve(join(fileURLToPath(new URL('../../..', import.meta.url)), 'runtime', 'harness-home'))
}

const FIBER_PHASE_NAMES = {
  0: 'pending',
  1: 'loading',
  2: 'active',
  3: 'failed',
  4: 'disposed',
  5: 'unloading',
}

function summarizeLoaderEntries(ctx) {
  if (typeof ctx?.loader?.entries !== 'function') return null
  try {
    const rows = [...ctx.loader.entries()].filter(entry => !entry?.options?.group)
    let active = 0
    let pending = 0
    let failed = 0
    let disabled = 0
    const issues = []
    for (const entry of rows) {
      if (entry?.disabled) {
        disabled += 1
        continue
      }
      const fiber = entry?.fiber
      const phase = fiber === undefined ? 'failed' : (FIBER_PHASE_NAMES[fiber.state] ?? 'unknown')
      if (phase === 'active') {
        active += 1
        continue
      }
      if (phase === 'failed') failed += 1
      else pending += 1
      const missing = phase === 'pending' && fiber?.inject && typeof fiber?.ctx?.get === 'function'
        ? Object.keys(fiber.inject).filter(dep => fiber.ctx.get(dep) === undefined)
        : []
      issues.push({
        entryId: String(entry?.id ?? ''),
        moduleName: String(entry?.options?.name ?? ''),
        phase,
        ...(missing.length > 0 ? { missing } : {}),
      })
    }
    return {
      total: rows.length,
      active,
      pending,
      failed,
      disabled,
      issues: issues.slice(0, 20),
    }
  } catch {
    return null
  }
}

export function apply(ctx, config = {}) {
  const startedAt = Date.now()
  const homeDir = resolveIsolatedHome(ctx, config)
  const logPath = join(homeDir, 'logs', 'dev-blackbox.jsonl')
  const pluginLabel = typeof config?.label === 'string' && config.label.trim() !== '' ? config.label.trim() : 'company'

  /** @type {Array<Record<string, unknown>>} */
  const clientEvents = []
  /** @type {Array<Record<string, unknown>>} */
  const hostLogs = []

  const pushRecord = (ring, entry) => {
    ring.push(entry)
    if (ring.length > MAX_RING) ring.shift()
    try {
      appendRotatingJsonl(logPath, entry)
    } catch { /* never break host */ }
  }

  const exporter = {
    colors: false,
    levels: { default: 2 },
    export(message) {
      if (!message || (message.type !== 'warn' && message.type !== 'error')) return
      const text = redactDiagText(formatCordisArgs(message.args)).replace(/\s+/g, ' ').trim().slice(0, 1000)
      if (text === '') return
      pushRecord(hostLogs, {
        source: 'host',
        ts: new Date(message.ts ?? Date.now()).toISOString(),
        level: message.type,
        name: String(message.name ?? 'dsh'),
        message: text,
      })
    },
  }

  ctx.effect(() => {
    let unregisterExporter
    if (typeof ctx.logger?.exporter === 'function') {
      unregisterExporter = ctx.logger.exporter(exporter)
    }

    const fetchReg = ctx.connection?.fetch
    const disposers = []
    if (fetchReg && typeof fetchReg.register === 'function') {
      disposers.push(fetchReg.register({
        path: '/api/dev-diag/event',
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: async (request) => {
          try {
            const raw = await request.json()
            if (!raw || typeof raw !== 'object') {
              return Response.json({ ok: false, error: 'invalid json' }, { status: 400 })
            }
            const entry = {
              source: 'client',
              ts: typeof raw.ts === 'string' ? raw.ts : new Date().toISOString(),
              kind: redactDiagText(String(raw.kind ?? 'event')).slice(0, 48),
              message: redactDiagText(String(raw.message ?? '')).slice(0, 800),
              ...(typeof raw.sessionId === 'string' && raw.sessionId !== '' ? { sessionId: redactDiagText(raw.sessionId).slice(0, 128) } : {}),
              ...(typeof raw.path === 'string' && raw.path !== '' ? { path: redactDiagText(raw.path).slice(0, 240) } : {}),
              ...(typeof raw.detail === 'string' && raw.detail !== '' ? { detail: redactDiagText(raw.detail).slice(0, 400) } : {}),
            }
            pushRecord(clientEvents, entry)
            return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } })
          } catch {
            return Response.json({ ok: false, error: 'bad request' }, { status: 400 })
          }
        },
      }))

      disposers.push(fetchReg.register({
        path: '/api/dev-diag/snapshot',
        methods: ['GET'],
        requestBody: 'buffered',
        fetch: async () => Response.json({
          ok: true,
          pid: process.pid,
          startedAt,
          uptimeMs: Date.now() - startedAt,
          homeDir,
          pluginLabel,
          logPath,
          loaderSummary: summarizeLoaderEntries(ctx),
          clientEvents,
          hostLogs,
        }, { headers: { 'cache-control': 'no-store' } }),
      }))
    }

    return () => {
      unregisterExporter?.()
      for (const dispose of disposers) {
        try { void dispose() } catch { /* ignore */ }
      }
    }
  }, 'dev-tab-diag.lifecycle')
}
