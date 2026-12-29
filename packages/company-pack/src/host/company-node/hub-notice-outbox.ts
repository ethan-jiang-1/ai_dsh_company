/**
 * Durable outbox for critical node-owned Hub notices (owner answers, sign-off
 * receipts, suggestions/receipts, duty corrections). It is node-local state in
 * `.dsh-company/collaboration-notice-outbox.json`; the duty-host tick flushes
 * entries after transient Hub failures. Entries are keyed by dedupKey so a
 * retry after a partially successful request is idempotent on the Hub.
 */
import { join } from 'node:path'
import { z } from 'zod'
import { readFileInsideState } from '../fs/safe-file.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { isRecord, type UnknownRecord } from '../../lib/shared/guards.ts'
import { writeCompanyAtomic } from '../run-bundle/company-root.ts'

export interface HubNoticeOutboxEntry {
  readonly dedupKey: string
  readonly hubUrl: string
  readonly to: string
  readonly threadKey: string
  readonly body: string
  readonly parentId?: string
  readonly createdAt: string
  readonly attempts: number
  readonly nextRetryAt?: number
  readonly lastError?: string
}

export type HubNoticeOutboxRead =
  | { readonly kind: 'ok'; readonly entries: readonly HubNoticeOutboxEntry[] }
  | { readonly kind: 'missing' }
  | { readonly kind: 'invalid'; readonly reason: string }
  | { readonly kind: 'unsafe'; readonly reason: string }

const OUTBOX_FILE = RUN_BUNDLE_PATHS.collaborationNoticeOutbox
const OUTBOX_LIMIT = 100
export const OUTBOX_MAX_ATTEMPTS = 20
export const OUTBOX_TTL_MS = 7 * 24 * 60 * 60 * 1000
const OUTBOX_BASE_BACKOFF_MS = 5_000
const OUTBOX_MAX_BACKOFF_MS = 10 * 60 * 1000

function stringField(value: Readonly<UnknownRecord>, key: string): string | undefined {
  const field = value[key]
  return typeof field === 'string' && field !== '' ? field : undefined
}

function parseEntry(value: unknown): HubNoticeOutboxEntry | undefined {
  if (!isRecord(value)) return undefined
  const dedupKey = stringField(value, 'dedupKey')
  const hubUrl = stringField(value, 'hubUrl')
  const to = stringField(value, 'to')
  const threadKey = stringField(value, 'threadKey')
  const body = stringField(value, 'body')
  const createdAt = stringField(value, 'createdAt')
  if (dedupKey === undefined) return undefined
  if (hubUrl === undefined) return undefined
  if (to === undefined) return undefined
  if (threadKey === undefined) return undefined
  if (body === undefined) return undefined
  if (createdAt === undefined) return undefined
  const parentId = stringField(value, 'parentId')
  const lastError = typeof value.lastError === 'string' ? value.lastError : undefined
  // BUG-970：attempts 仅接收非负安全整数，防止负值造成 0ms 退避与绕过重试上限。
  const attempts = typeof value.attempts === 'number' && Number.isSafeInteger(value.attempts) && value.attempts >= 0
    ? value.attempts
    : 0
  const nextRetryAt = typeof value.nextRetryAt === 'number' && Number.isFinite(value.nextRetryAt) ? value.nextRetryAt : undefined
  return {
    dedupKey, hubUrl, to, threadKey, body, createdAt, attempts,
    ...(parentId === undefined ? {} : { parentId }),
    ...(nextRetryAt === undefined ? {} : { nextRetryAt }),
    ...(lastError === undefined ? {} : { lastError }),
  }
}

const hubNoticeOutboxEnvelopeSchema = z.object({
  v: z.literal(1),
  entries: z.array(z.unknown()),
})

export function readHubNoticeOutboxState(workspace: string): HubNoticeOutboxRead {
  if (workspace.trim() === '') return { kind: 'missing' }
  const read = readFileInsideState(workspace, join(workspace, RUN_BUNDLE_PATHS.collaborationNoticeOutbox))
  if (read.kind === 'missing') return { kind: 'missing' }
  if (read.kind === 'unsafe') return { kind: 'unsafe', reason: read.reasonEn }
  let parsed: unknown
  try {
    parsed = JSON.parse(read.text)
  } catch {
    return { kind: 'invalid', reason: 'malformed-json' }
  }
  const validated = hubNoticeOutboxEnvelopeSchema.safeParse(parsed)
  if (!validated.success) {
    return { kind: 'invalid', reason: 'bad-shape-or-version' }
  }
  const out: HubNoticeOutboxEntry[] = []
  for (const raw of validated.data.entries) {
    const entry = parseEntry(raw)
    if (entry !== undefined) out.push(entry)
  }
  return { kind: 'ok', entries: out }
}

export function readHubNoticeOutbox(workspace: string): readonly HubNoticeOutboxEntry[] {
  const state = readHubNoticeOutboxState(workspace)
  return state.kind === 'ok' ? state.entries : []
}

function writeEntries(workspace: string, entries: readonly HubNoticeOutboxEntry[]): void {
  writeCompanyAtomic(workspace, OUTBOX_FILE, `${JSON.stringify({ v: 1, entries }, null, 2)}\n`)
}

/** BUG-821：损坏/软链 outbox 拒绝覆写（fail-closed），返回是否成功入队。 */
export function enqueueHubNotice(workspace: string, entry: HubNoticeOutboxEntry): boolean {
  if (workspace.trim() === '') return false
  const state = readHubNoticeOutboxState(workspace)
  if (state.kind === 'invalid' || state.kind === 'unsafe') return false
  const current = state.kind === 'ok' ? state.entries : []
  // BUG-908：dedupKey 只在同一 Hub 内幂等——换 hubUrl 后同 key 的条目必须重新入队（旧条目指向旧 URL）。
  if (current.some(item => item.dedupKey === entry.dedupKey && item.hubUrl === entry.hubUrl)) return true
  // BUG-970：队列满额时拒绝静默驱逐最旧未投递关键通知，改为返回 false 显式报错。
  if (current.length >= OUTBOX_LIMIT) return false
  writeEntries(workspace, [...current, entry])
  return true
}

export function removeHubNotice(workspace: string, dedupKey: string, hubUrl?: string): void {
  const state = readHubNoticeOutboxState(workspace)
  if (state.kind !== 'ok') return
  // BUG-932：enqueue 的幂等键是 (dedupKey, hubUrl)；删除也必须同键才删，否则 B 的投递成功会连坐删掉 A。
  const next = state.entries.filter(item =>
    item.dedupKey !== dedupKey || (hubUrl !== undefined && item.hubUrl !== hubUrl))
  if (next.length !== state.entries.length) writeEntries(workspace, next)
}

export function recordHubNoticeAttempt(
  workspace: string,
  dedupKey: string,
  error: string,
  nowMs = Date.now(),
  hubUrl?: string,
): void {
  const state = readHubNoticeOutboxState(workspace)
  if (state.kind !== 'ok') return
  const next: HubNoticeOutboxEntry[] = []
  for (const item of state.entries) {
    if (item.dedupKey !== dedupKey || (hubUrl !== undefined && item.hubUrl !== hubUrl)) {
      next.push(item)
      continue
    }
    const baseAttempts = Number.isSafeInteger(item.attempts) && item.attempts >= 0 ? item.attempts : 0
    const attempts = baseAttempts + 1
    const createdMs = Date.parse(item.createdAt)
    const expired = Number.isFinite(createdMs) && nowMs - createdMs > OUTBOX_TTL_MS
    if (attempts >= OUTBOX_MAX_ATTEMPTS || expired) continue
    // BUG-970：退避指数夹紧在 [0, 10]，绝不出现负指数或 0ms 退避风暴。
    const backoff = Math.min(OUTBOX_MAX_BACKOFF_MS, OUTBOX_BASE_BACKOFF_MS * (2 ** Math.max(0, Math.min(attempts - 1, 10))))
    next.push({ ...item, attempts, nextRetryAt: nowMs + backoff, lastError: error })
  }
  writeEntries(workspace, next)
}
