/**
 * Durable outbox for critical node-owned Hub notices (owner answers, sign-off
 * receipts, suggestions/receipts, duty corrections). It is node-local state in
 * `.dsh-company/collaboration-notice-outbox.json`; the duty-host tick flushes
 * entries after transient Hub failures. Entries are keyed by dedupKey so a
 * retry after a partially successful request is idempotent on the Hub.
 */
import { join } from 'node:path'
import { readFileInsideState } from '../fs/safe-file.ts'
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
  readonly lastError?: string
}

const OUTBOX_FILE = '.dsh-company/collaboration-notice-outbox.json'
const OUTBOX_LIMIT = 100

function isRecord(value: unknown): value is { readonly [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringField(value: { readonly [key: string]: unknown }, key: string): string | undefined {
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
  const attempts = typeof value.attempts === 'number' && Number.isFinite(value.attempts) ? value.attempts : 0
  return {
    dedupKey, hubUrl, to, threadKey, body, createdAt, attempts,
    ...(parentId === undefined ? {} : { parentId }),
    ...(lastError === undefined ? {} : { lastError }),
  }
}

export function readHubNoticeOutbox(workspace: string): readonly HubNoticeOutboxEntry[] {
  if (workspace.trim() === '') return []
  const root = join(workspace, '.dsh-company')
  const read = readFileInsideState(root, join(root, 'collaboration-notice-outbox.json'))
  if (read.kind !== 'text') return []
  let parsed: unknown
  try {
    parsed = JSON.parse(read.text)
  } catch {
    return []
  }
  if (!isRecord(parsed) || parsed.v !== 1 || !Array.isArray(parsed.entries)) return []
  const out: HubNoticeOutboxEntry[] = []
  for (const raw of parsed.entries) {
    const entry = parseEntry(raw)
    if (entry !== undefined) out.push(entry)
  }
  return out
}

function writeEntries(workspace: string, entries: readonly HubNoticeOutboxEntry[]): void {
  writeCompanyAtomic(workspace, OUTBOX_FILE, `${JSON.stringify({ v: 1, entries }, null, 2)}\n`)
}

export function enqueueHubNotice(workspace: string, entry: HubNoticeOutboxEntry): void {
  if (workspace.trim() === '') return
  const current = readHubNoticeOutbox(workspace)
  if (current.some(item => item.dedupKey === entry.dedupKey)) return
  writeEntries(workspace, [...current, entry].slice(-OUTBOX_LIMIT))
}

export function removeHubNotice(workspace: string, dedupKey: string): void {
  const current = readHubNoticeOutbox(workspace)
  const next = current.filter(item => item.dedupKey !== dedupKey)
  if (next.length !== current.length) writeEntries(workspace, next)
}

export function recordHubNoticeAttempt(workspace: string, dedupKey: string, error: string): void {
  const current = readHubNoticeOutbox(workspace)
  const next = current.map(item => item.dedupKey === dedupKey
    ? { ...item, attempts: item.attempts + 1, lastError: error }
    : item)
  writeEntries(workspace, next)
}
