/**
 * Keyless helpers for S4 seat token rotation, Hub bootstrap drift detection,
 * atomic .env updates, and browser-session credential revocation (BUG-806).
 * Pure fs/yaml helpers only: no child_process, http, or fetch calls live here.
 */
import { createHash, randomBytes } from 'node:crypto'
import { accessSync, chmodSync, closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { isMap, parse, parseDocument, type YAMLError } from 'yaml'
import { mismatchedHubBootstrapRoles, TEAM_COMPANY_ROLE_IDS } from './team.ts'

export { mismatchedHubBootstrapRoles }

/** DSH browser-session HMAC signing key records inside $DSH_HOME/.credentials.yaml (BUG-846). */
export const BROWSER_SESSION_CREDENTIAL_KEYS = [
  'client-connection/browser-session',
  'client-remote-connection/browser-session',
] as const
export const BROWSER_SESSION_CREDENTIAL_KEY = BROWSER_SESSION_CREDENTIAL_KEYS[0]

/** Env var name holding one role's Hub Bearer token. */
export function hubTokenEnvKey(role: string): string {
  return `DSH_HUB_TOKEN_${role.toUpperCase().replace(/-/gu, '_')}`
}

/** Env var name holding one role's node Bearer token. */
export function nodeTokenEnvKey(role: string): string {
  return `DSH_NODE_TOKEN_${role.toUpperCase().replace(/-/gu, '_')}`
}

export interface ParsedEnvAssignmentLine {
  readonly key: string
  readonly hasExport: boolean
  readonly rawValue: string
}

/** Shared dotenv assignment line parser used by parseEnvFile, updateEnvFileTokens, team.ts, and node-entry.ts (BUG-1060/1129). */
export function parseEnvAssignmentLine(rawLine: string): ParsedEnvAssignmentLine | null {
  let line = rawLine.trim()
  if (line === '' || line.startsWith('#')) return null
  let hasExport = false
  const exportMatch = /^export[ \t]+/u.exec(line)
  if (exportMatch !== null) {
    hasExport = true
    line = line.slice(exportMatch[0].length).trimStart()
  }
  const eq = line.indexOf('=')
  if (eq <= 0) return null
  const key = line.slice(0, eq).trim()
  if (key === '') return null
  return { key, hasExport, rawValue: line.slice(eq + 1).trim() }
}

/** Parse simple dotenv text into a key/value map (ignores blanks and comments). */
export function parseEnvFile(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const rawLine of text.split(/\r?\n/u)) {
    const parsed = parseEnvAssignmentLine(rawLine)
    if (parsed === null) continue
    let value = parsed.rawValue
    if (value.startsWith('"') || value.startsWith("'")) {
      const quote = value[0]
      let end = 1
      while (end < value.length) {
        // BUG-998：POSIX 单引号内反斜杠是字面字符，仅双引号内才转义下一字符。
        if (quote === '"' && value[end] === '\\') { end += 2; continue }
        if (value[end] === quote) break
        end += 1
      }
      if (end < value.length) value = value.slice(1, end)
    } else {
      const comment = /\s+#/u.exec(value)
      if (comment !== null) value = value.slice(0, comment.index).trimEnd()
    }
    out.set(parsed.key, value)
  }
  return out
}

/** Fail before any Hub mutation when .env cannot be written (BUG-865). */
export function assertEnvFileWritable(envPath: string): void {
  accessSync(envPath, constants.W_OK)
  accessSync(dirname(envPath), constants.W_OK)
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function canonicalLockBase(filePath: string): string {
  const abs = resolve(filePath)
  try { return realpathSync(abs) } catch {
    try { return join(realpathSync(dirname(abs)), basename(abs)) } catch { return abs }
  }
}

/** Match credentials-local's `<file>.lock` writer lock (`<pid>\n` format for upstream compatibility; BUG-846/1060). */
function withCredentialsLockSync<T>(credentialsPath: string, operation: () => T): T {
  const lockPath = `${canonicalLockBase(credentialsPath)}.lock`
  const lockPayload = `${String(process.pid)}\n`
  let ownedIno = -1
  let ownedDev = -1
  // BUG-907：与 DSH credentials-local 的 DOCUMENT_LOCK_WAIT_MS 对齐（30s）；死 PID 的 stale lock 经 record-scoped 护栏复核后接管。
  const deadline = Date.now() + 30_000
  for (;;) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600)
      try {
        writeFileSync(fd, lockPayload)
        const st = fstatSync(fd)
        ownedIno = st.ino
        ownedDev = st.dev
      } finally { closeSync(fd) }
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      try {
        const info = lstatSync(lockPath)
        if (!info.isSymbolicLink() && info.isFile()) {
          const raw = readFileSync(lockPath, 'utf8')
          const pid = Number(raw.trim())
          if (/^\d+\n?$/u.test(raw) && Number.isSafeInteger(pid) && pid > 0) {
            let dead = false
            try { process.kill(pid, 0) } catch (probe) {
              dead = (probe as NodeJS.ErrnoException).code === 'ESRCH'
            }
            if (dead) {
              const suffix = createHash('sha256').update(`${String(info.dev)}:${String(info.ino)}:${raw}`).digest('hex').slice(0, 16)
              const guardPath = `${lockPath}.takeover-${suffix}`
              try {
                const gfd = openSync(guardPath, 'wx', 0o600)
                closeSync(gfd)
                try {
                  const recheck = lstatSync(lockPath)
                  if (
                    !recheck.isSymbolicLink()
                    && recheck.isFile()
                    && recheck.ino === info.ino
                    && recheck.dev === info.dev
                    && readFileSync(lockPath, 'utf8') === raw
                  ) {
                    rmSync(lockPath, { force: true })
                    continue
                  }
                } finally {
                  rmSync(guardPath, { force: true })
                }
              } catch { /* another waiter is already handling this dead lock record */ }
            }
          }
        }
      } catch { /* lock 读不到 → 继续等 */ }
      if (Date.now() >= deadline) throw new Error(`credentials file is locked: ${lockPath}`)
      sleepSync(25)
    }
  }
  try {
    return operation()
  } finally {
    try {
      const info = lstatSync(lockPath)
      if (
        !info.isSymbolicLink()
        && info.isFile()
        && info.ino === ownedIno
        && info.dev === ownedDev
        && readFileSync(lockPath, 'utf8') === lockPayload
      ) {
        rmSync(lockPath, { force: true })
      }
    } catch { /* lock already gone or replaced */ }
  }
}

function writeFileAtomic0600(targetPath: string, content: string): void {
  const dir = dirname(targetPath)
  mkdirSync(dir, { recursive: true })
  const tmpPath = join(dir, `.${basename(targetPath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`)
  try {
    writeFileSync(tmpPath, content, { flag: 'wx', mode: 0o600 })
    chmodSync(tmpPath, 0o600)
    renameSync(tmpPath, targetPath)
    chmodSync(targetPath, 0o600)
  } catch (error) {
    rmSync(tmpPath, { force: true })
    throw error
  }
}

/** Atomically update matching KEY=VALUE entries in an env file at mode 0600, preserving comments and order. */
export function updateEnvFileTokens(envPath: string, updates: ReadonlyMap<string, string>): void {
  if (updates.size === 0) return
  for (const [key, value] of updates.entries()) {
    if (/[\r\n\0]/u.test(key) || /[\r\n\0]/u.test(value)) {
      throw new Error(`updateEnvFileTokens: control character rejected for key "${key.replace(/[\r\n\0]/gu, '')}"`)
    }
  }
  const existing = existsSync(envPath) ? readFileSync(envPath, 'utf8') : ''
  const rawLines = existing === '' ? [] : existing.split(/\r?\n/u)
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') rawLines.pop()
  const applied = new Set<string>()
  const nextLines = rawLines.map((line) => {
    const parsed = parseEnvAssignmentLine(line)
    if (parsed === null) return line
    const nextValue = updates.get(parsed.key)
    if (nextValue === undefined) return line
    applied.add(parsed.key)
    return `${parsed.hasExport ? 'export ' : ''}${parsed.key}=${nextValue}`
  })
  for (const [key, value] of updates.entries()) {
    if (!applied.has(key)) nextLines.push(`${key}=${value}`)
  }
  writeFileAtomic0600(envPath, `${nextLines.join('\n')}\n`)
}

/** Injected HTTP transport callback (named requestJson to keep tools/lib strictly keyless). */
export type HubJsonRequester = (
  url: string,
  init: {
    readonly method: 'POST'
    readonly headers: Record<string, string>
    readonly body: string
  },
) => Promise<{
  readonly status: number
  readonly text: () => Promise<string>
}>

export interface RotateHubSeatTokenInput {
  readonly hubUrl: string
  readonly adminToken: string
  readonly role: string
  readonly nodeId?: string
  readonly newToken: string
  readonly endpoint?: string
  readonly requestJson: HubJsonRequester
}

function isHttpOrHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Rotate one seat's Hub Bearer token via POST /seats.
 * Omits seatEpoch so HubStore.registerSeat atomically increments seat_epoch + 1,
 * and omits endpoint unless explicitly supplied so existing endpoints are preserved.
 */
export async function rotateHubSeatToken(
  input: RotateHubSeatTokenInput,
): Promise<{ readonly seat: string; readonly seatEpoch: number }> {
  if (!(TEAM_COMPANY_ROLE_IDS as readonly string[]).includes(input.role)) {
    throw new Error(`rotate seat: unknown company role: ${input.role}`)
  }
  if (input.adminToken.trim() === '') {
    throw new Error('rotate seat: admin token is required')
  }
  if (input.newToken.trim() === '') {
    throw new Error('rotate seat: new token is required')
  }
  if (!isHttpOrHttpsUrl(input.hubUrl)) {
    throw new Error(`rotate seat: invalid hubUrl: ${input.hubUrl}`)
  }
  const base = input.hubUrl.replace(/\/+$/u, '')
  const body = JSON.stringify({
    seat: input.role,
    nodeId: input.nodeId ?? input.role,
    token: input.newToken,
    ...(input.endpoint === undefined ? {} : { endpoint: input.endpoint }),
  })
  let response: Awaited<ReturnType<HubJsonRequester>>
  try {
    response = await input.requestJson(`${base}/seats`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${input.adminToken}`,
        'content-type': 'application/json',
      },
      body,
    })
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error)
    const redacted = rawMsg.replaceAll(input.adminToken, '<redacted>').replaceAll(input.newToken, '<redacted>')
    throw new Error(`rotate seat ${input.role} request failed: ${redacted}`)
  }
  const rawBody = await response.text()
  if (response.status < 200 || response.status >= 300) {
    let reason = `HTTP ${String(response.status)}`
    try {
      const parsed = JSON.parse(rawBody) as { readonly error?: { readonly message?: unknown } }
      if (typeof parsed.error?.message === 'string' && parsed.error.message.trim() !== '') {
        reason = `${reason}: ${parsed.error.message.replaceAll(input.adminToken, '<redacted>').replaceAll(input.newToken, '<redacted>')}`
      }
    } catch {
      // intentional-fallback: keep status-only reason without echoing raw response body or secrets
    }
    throw new Error(`rotate seat ${input.role} failed (${reason})`)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawBody)
  } catch {
    throw new Error(`rotate seat ${input.role} failed: invalid JSON response from Hub`)
  }
  const seat = (parsed as { readonly seat?: { readonly seat?: unknown; readonly seatEpoch?: unknown } } | null)?.seat
  if (
    typeof seat?.seat !== 'string'
    || typeof seat.seatEpoch !== 'number'
    || !Number.isSafeInteger(seat.seatEpoch)
    || seat.seatEpoch < 1
  ) {
    throw new Error(`rotate seat ${input.role} failed: response missing valid seat.seatEpoch`)
  }
  return { seat: seat.seat, seatEpoch: seat.seatEpoch }
}

function describeYamlError(error: YAMLError): string {
  const at = error.linePos?.[0]
  const where = at === undefined ? '' : ` at line ${String(at.line)}, column ${String(at.col)}`
  return `${error.code}${where}`
}

/**
 * Remove only records['client-connection/browser-session'] from a DSH credentials YAML document
 * while preserving version, refs, comments, and every other record entry. Writes atomically at 0600.
 */
export function revokeBrowserSessionSecret(
  credentialsPath: string,
): { readonly status: 'revoked' | 'absent' | 'missing'; readonly changed: boolean } {
  if (!existsSync(credentialsPath)) return { status: 'missing', changed: false }
  return withCredentialsLockSync(credentialsPath, () => {
    const raw = readFileSync(credentialsPath, 'utf8')
    const doc = parseDocument(raw, { prettyErrors: true, uniqueKeys: true })
    if (doc.errors.length > 0) {
      throw new Error(
        `revoke browser-session: invalid YAML at ${credentialsPath}: ${doc.errors.map(describeYamlError).join('; ')}`,
      )
    }
    const records = doc.get('records', true)
    if (!isMap(records)) return { status: 'absent', changed: false }
    let changed = false
    for (const key of BROWSER_SESSION_CREDENTIAL_KEYS) {
      if (records.has(key)) { records.delete(key); changed = true }
    }
    if (!changed) return { status: 'absent', changed: false }
    if (records.items.length === 0) doc.delete('records')
    writeFileAtomic0600(credentialsPath, String(doc))
    return { status: 'revoked', changed: true }
  })
}

/**
 * BUG-881：从 DSH credentials YAML 文本里读 DEEPSEEK_API_KEY，解析失败时返回空串且**不把
 * YAMLParseError 的源行片段抛给 stderr**（那里会原样带出 `DEEPSEEK_API_KEY: sk-...`）。
 */
export function deepSeekApiKeyFromCredentialsText(text: string): string {
  try {
    const parsed = parse(text) as { readonly refs?: { readonly DEEPSEEK_API_KEY?: unknown } } | null
    if (parsed === null || typeof parsed !== 'object') return ''
    const value = parsed.refs?.DEEPSEEK_API_KEY
    return typeof value === 'string' ? value.trim() : ''
  } catch {
    return ''
  }
}

/**
 * Extract sorted credential key names under `refs:` from DSH `.credentials.yaml` text.
 * Values are never returned, and malformed YAML fails closed to `[]` without printing secret snippets.
 */
export function credentialKeyNamesFromCredentialsText(text: string): string[] {
  try {
    const parsed = parse(text) as { readonly refs?: unknown } | null
    if (
      parsed === null
      || typeof parsed !== 'object'
      || parsed.refs === null
      || typeof parsed.refs !== 'object'
      || Array.isArray(parsed.refs)
    ) {
      return []
    }
    return Object.keys(parsed.refs)
      .filter(key => /^[A-Z][A-Z0-9_]+$/.test(key))
      .sort()
  } catch {
    return []
  }
}
