/**
 * 2B-2 pure Hub notice envelope protocol, node-local durable collaboration inbox
 * (`.dsh-company/collaboration-inbox.json`), and four-bucket view derivation.
 * Pure, client-safe, zero Node builtins, zero CJK literals.
 */
import { isRoleId, type RoleId } from '../shared/role-copy.ts'
import type { ViewerSeatsMode } from './viewer-seats.ts'

export const HUB_NOTICE_PREFIX = 'dsh-notice:v1:'
export const COLLABORATION_INBOX_MAX_ITEMS = 50

export type HubNoticePayload =
  | { readonly kind: 'owner-answer'; readonly text: string; readonly consultId?: string; readonly dutySessionId?: string }
  | { readonly kind: 'ignored-invalid'; readonly reason: string }
  | {
    readonly kind: 'suggestion'
    readonly suggestionId: string
    readonly expectation: string
    readonly body: string
    readonly work?: string
    readonly chairmanPinned?: boolean
  }
  | {
    readonly kind: 'suggestion-receipt'
    readonly suggestionId: string
    readonly localRecordId?: string
    readonly outcome: 'adopted' | 'rejected'
    readonly methodSlug?: string
    readonly reason?: string
    readonly decidedAt: string
  }
  | {
    readonly kind: 'signoff-request'
    readonly requestId: string
    readonly line: string
    readonly summary: string
    readonly detail?: string
    readonly deliverableSlug?: string
    readonly requesterSessionId?: string
  }
  | {
    readonly kind: 'signoff-receipt'
    readonly requestId?: string
    readonly deliverableSlug?: string
    readonly role: string
    readonly decision: string
    readonly path: string
    readonly decidedAt: string
  }
  | {
    readonly kind: 'duty-correction'
    readonly consultId?: string
    readonly dutySessionId: string
    readonly text: string
  }

export interface DutyAnsweredEntry {
  readonly consultId: string
  readonly dutySessionId: string
  readonly fromSeat: string
  readonly threadKey: string
  readonly promptSummary: string
  readonly replySummary: string
  readonly status: 'tier1-answered' | 'needs-owner' | 'owner-answered' | 'corrected' | 'failed'
  readonly updatedAt: string
  readonly correctionText?: string
}

export interface IncomingSuggestionEntry {
  readonly hubMessageId: string
  readonly suggestionId: string
  readonly fromSeat: string
  readonly expectation: string
  readonly body: string
  readonly work?: string
  readonly chairmanPinned: boolean
  readonly localRecordId: string
  readonly status: 'open' | 'adopted' | 'rejected'
  readonly methodSlug?: string
  readonly reason?: string
  readonly createdAt: string
  readonly decidedAt?: string
}

export interface OutboundSuggestionEntry {
  readonly suggestionId: string
  readonly toSeat: string
  readonly localRecordId: string
  readonly expectation: string
  readonly chairmanPinned: boolean
  readonly status: 'sent' | 'adopted' | 'rejected'
  readonly methodSlug?: string
  readonly reason?: string
  readonly createdAt: string
  readonly decidedAt?: string
}

export interface SignoffRequestEntry {
  readonly hubMessageId: string
  readonly requestId: string
  readonly fromSeat: string
  readonly line: string
  readonly summary: string
  readonly detail?: string
  readonly deliverableSlug?: string
  readonly requesterSessionId?: string
  readonly status: 'open' | 'decided'
  readonly decision?: string
  readonly signoffPath?: string
  readonly createdAt: string
  readonly decidedAt?: string
}

export interface OutboundSignoffEntry {
  readonly requestId: string
  readonly toSeat: string
  readonly line: string
  readonly summary: string
  readonly deliverableSlug?: string
  readonly status: 'sent' | 'decided'
  readonly decision?: string
  readonly signoffPath?: string
  readonly createdAt: string
  readonly decidedAt?: string
}

export interface DutyCorrectionEntry {
  readonly hubMessageId: string
  readonly fromSeat: string
  readonly consultId?: string
  readonly dutySessionId: string
  readonly text: string
  readonly receivedAt: string
}

export interface PendingOwnerAnswerEntry {
  readonly hubMessageId: string
  readonly seq: number
  readonly fromSeat: string
  readonly threadKey: string
  readonly text: string
  readonly consultId?: string
  readonly dutySessionId?: string
  readonly receivedAt: string
}

export interface OutboundConsultEntry {
  readonly consultId: string
  readonly toSeat: string
  readonly threadKey: string
  readonly createdAt: string
}

export interface CollaborationInboxSnapshot {
  readonly v: 1
  readonly lastNoticeSeq: number
  readonly dutyAnswered: readonly DutyAnsweredEntry[]
  readonly suggestions: readonly IncomingSuggestionEntry[]
  readonly outboundSuggestions: readonly OutboundSuggestionEntry[]
  readonly signoffRequests: readonly SignoffRequestEntry[]
  readonly outboundSignoffs: readonly OutboundSignoffEntry[]
  readonly corrections: readonly DutyCorrectionEntry[]
  readonly pendingOwnerAnswers: readonly PendingOwnerAnswerEntry[]
  readonly seenNoticeIds: readonly string[]
  /** Outbound Hub consults correlated to prevent unsolicited owner-answer wakes (BUG-807). */
  readonly outboundConsults?: readonly OutboundConsultEntry[]
  /** Last Hub instance this inbox observed (optional on legacy snapshots). */
  readonly hubInstanceId?: string
}

export const EMPTY_COLLABORATION_INBOX: CollaborationInboxSnapshot = Object.freeze({
  v: 1,
  lastNoticeSeq: 0,
  dutyAnswered: Object.freeze([]),
  suggestions: Object.freeze([]),
  outboundSuggestions: Object.freeze([]),
  signoffRequests: Object.freeze([]),
  outboundSignoffs: Object.freeze([]),
  corrections: Object.freeze([]),
  pendingOwnerAnswers: Object.freeze([]),
  seenNoticeIds: Object.freeze([]),
})

export function encodeHubNoticePayload(payload: HubNoticePayload): string {
  return `${HUB_NOTICE_PREFIX}${JSON.stringify(payload)}`
}

type JsonRecord = { readonly [key: string]: unknown }

function asObj(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null
}

function optStr(obj: JsonRecord, key: string): string | undefined {
  const val = obj[key]
  return typeof val === 'string' ? val : undefined
}

function reqStr(obj: JsonRecord, key: string): string | undefined {
  const val = obj[key]
  return typeof val === 'string' && val.trim() !== '' ? val : undefined
}

/** Decode structured Hub notice envelope; reject raw plain text without envelope prefix (BUG-807). */
export function decodeHubNoticePayload(raw: string): HubNoticePayload {
  if (!raw.startsWith(HUB_NOTICE_PREFIX)) {
    return { kind: 'ignored-invalid', reason: 'missing-envelope-prefix' }
  }
  const jsonText = raw.slice(HUB_NOTICE_PREFIX.length)
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    return { kind: 'ignored-invalid', reason: 'malformed-json' }
  }
  const obj = asObj(parsed)
  if (obj === null) return { kind: 'ignored-invalid', reason: 'non-object' }
  const kind = optStr(obj, 'kind')
  if (kind === 'owner-answer') {
    const text = reqStr(obj, 'text')
    if (text === undefined) return { kind: 'ignored-invalid', reason: 'missing-owner-answer-text' }
    const consultId = optStr(obj, 'consultId')
    const dutySessionId = optStr(obj, 'dutySessionId')
    return {
      kind: 'owner-answer',
      text,
      ...(consultId !== undefined ? { consultId } : {}),
      ...(dutySessionId !== undefined ? { dutySessionId } : {}),
    }
  }
  if (kind === 'suggestion') {
    const suggestionId = reqStr(obj, 'suggestionId')
    const expectation = reqStr(obj, 'expectation')
    const body = optStr(obj, 'body')
    if (suggestionId !== undefined && expectation !== undefined && body !== undefined) {
      const work = optStr(obj, 'work')
      return {
        kind: 'suggestion',
        suggestionId,
        expectation,
        body,
        ...(work !== undefined ? { work } : {}),
        ...(obj.chairmanPinned === true ? { chairmanPinned: true } : { chairmanPinned: false }),
      }
    }
  }
  if (kind === 'suggestion-receipt') {
    const suggestionId = reqStr(obj, 'suggestionId')
    const outcome = optStr(obj, 'outcome')
    const decidedAt = reqStr(obj, 'decidedAt')
    if (suggestionId !== undefined && (outcome === 'adopted' || outcome === 'rejected') && decidedAt !== undefined) {
      const localRecordId = optStr(obj, 'localRecordId')
      const methodSlug = optStr(obj, 'methodSlug')
      const reason = optStr(obj, 'reason')
      return {
        kind: 'suggestion-receipt',
        suggestionId,
        outcome,
        decidedAt,
        ...(localRecordId !== undefined ? { localRecordId } : {}),
        ...(methodSlug !== undefined ? { methodSlug } : {}),
        ...(reason !== undefined ? { reason } : {}),
      }
    }
  }
  if (kind === 'signoff-request') {
    const requestId = reqStr(obj, 'requestId')
    const line = reqStr(obj, 'line')
    const summary = reqStr(obj, 'summary')
    if (requestId !== undefined && line !== undefined && summary !== undefined) {
      const detail = optStr(obj, 'detail')
      const deliverableSlug = optStr(obj, 'deliverableSlug')
      const requesterSessionId = optStr(obj, 'requesterSessionId')
      return {
        kind: 'signoff-request',
        requestId,
        line,
        summary,
        ...(detail !== undefined ? { detail } : {}),
        ...(deliverableSlug !== undefined ? { deliverableSlug } : {}),
        ...(requesterSessionId !== undefined ? { requesterSessionId } : {}),
      }
    }
  }
  if (kind === 'signoff-receipt') {
    const role = reqStr(obj, 'role')
    const decision = reqStr(obj, 'decision')
    const path = reqStr(obj, 'path')
    const decidedAt = reqStr(obj, 'decidedAt')
    if (role !== undefined && decision !== undefined && path !== undefined && decidedAt !== undefined) {
      const requestId = optStr(obj, 'requestId')
      const deliverableSlug = optStr(obj, 'deliverableSlug')
      return {
        kind: 'signoff-receipt',
        role,
        decision,
        path,
        decidedAt,
        ...(requestId !== undefined ? { requestId } : {}),
        ...(deliverableSlug !== undefined ? { deliverableSlug } : {}),
      }
    }
  }
  if (kind === 'duty-correction') {
    const dutySessionId = reqStr(obj, 'dutySessionId')
    const text = reqStr(obj, 'text')
    if (dutySessionId !== undefined && text !== undefined) {
      const consultId = optStr(obj, 'consultId')
      return {
        kind: 'duty-correction',
        dutySessionId,
        text,
        ...(consultId !== undefined ? { consultId } : {}),
      }
    }
  }
  return { kind: 'ignored-invalid', reason: 'unknown-or-invalid-envelope' }
}

function capRecent<T>(items: readonly T[]): readonly T[] {
  return items.length <= COLLABORATION_INBOX_MAX_ITEMS
    ? items
    : items.slice(items.length - COLLABORATION_INBOX_MAX_ITEMS)
}

/** Per-string cap for inbox payloads; 2 MiB is the read-face hard limit, so stay well below it. */
export const COLLABORATION_INBOX_TEXT_LIMIT = 4000
/** Total serialized byte budget (before the vendor 2 MiB read cap); oldest rows are dropped to fit. */
export const COLLABORATION_INBOX_MAX_BYTES = 1_000_000

function clipInboxStrings(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.length <= COLLABORATION_INBOX_TEXT_LIMIT
      ? value
      : `${value.slice(0, COLLABORATION_INBOX_TEXT_LIMIT - 1)}…`
  }
  if (Array.isArray(value)) return value.map(clipInboxStrings)
  if (typeof value === 'object' && value !== null) {
    const out: { [key: string]: unknown } = {}
    for (const [key, item] of Object.entries(value)) out[key] = clipInboxStrings(item)
    return out
  }
  return value
}

function inboxByteLength(snapshot: CollaborationInboxSnapshot): number {
  return new TextEncoder().encode(JSON.stringify(snapshot)).byteLength
}

/** Eviction classification for every top-level field on `CollaborationInboxSnapshot`. */
export type CollaborationInboxFieldPolicy = 'meta' | 'evictable'

/**
 * Exhaustive eviction policy for every field on `CollaborationInboxSnapshot`.
 * Adding a new field to the snapshot without classifying it here fails `tsc`.
 */
export const INBOX_FIELD_EVICTION_POLICY = {
  v: 'meta',
  lastNoticeSeq: 'meta',
  hubInstanceId: 'meta',
  dutyAnswered: 'evictable',
  suggestions: 'evictable',
  outboundSuggestions: 'evictable',
  signoffRequests: 'evictable',
  outboundSignoffs: 'evictable',
  corrections: 'evictable',
  pendingOwnerAnswers: 'evictable',
  seenNoticeIds: 'evictable',
  outboundConsults: 'evictable',
} as const satisfies Readonly<Record<keyof CollaborationInboxSnapshot, CollaborationInboxFieldPolicy>>

export type CollaborationInboxBucketKey = {
  [K in keyof typeof INBOX_FIELD_EVICTION_POLICY]: (typeof INBOX_FIELD_EVICTION_POLICY)[K] extends 'evictable' ? K : never
}[keyof typeof INBOX_FIELD_EVICTION_POLICY]

const EVICTION_BUCKET_PRIORITY = {
  suggestions: 1,
  outboundSuggestions: 2,
  corrections: 3,
  dutyAnswered: 4,
  outboundSignoffs: 5,
  signoffRequests: 6,
  pendingOwnerAnswers: 7,
  seenNoticeIds: 8,
  outboundConsults: 9,
} as const satisfies Readonly<Record<CollaborationInboxBucketKey, number>>

/** Priority-ordered evictable bucket keys derived exhaustively from `INBOX_FIELD_EVICTION_POLICY`. */
export const COLLABORATION_INBOX_BUCKET_KEYS: readonly CollaborationInboxBucketKey[] = Object.keys(EVICTION_BUCKET_PRIORITY)
  .filter((key): key is CollaborationInboxBucketKey => Object.prototype.hasOwnProperty.call(EVICTION_BUCKET_PRIORITY, key))
  .sort((a, b) => EVICTION_BUCKET_PRIORITY[a] - EVICTION_BUCKET_PRIORITY[b])

function isSettledInboxEntry(bucket: CollaborationInboxBucketKey, item: unknown): boolean {
  if (typeof item !== 'object' || item === null) return false
  const status = 'status' in item ? item.status : undefined
  switch (bucket) {
    case 'suggestions':
    case 'outboundSuggestions':
      return status === 'adopted' || status === 'rejected'
    case 'signoffRequests':
    case 'outboundSignoffs':
      return status === 'decided'
    case 'dutyAnswered':
      // BUG-971：BUG-893 新增 failed 终态，驱逐须同步视其为已结，优先保活 needs-owner。
      return status === 'owner-answered' || status === 'corrected' || status === 'failed'
    case 'corrections':
      return true
    case 'pendingOwnerAnswers':
    case 'seenNoticeIds':
    case 'outboundConsults':
      return false
    default: {
      const exhaustive: never = bucket
      return exhaustive
    }
  }
}

/** Bound every inbox string and evict settled entries globally by priority before touching unsettled rows (BUG-822/1001). */
export function boundCollaborationInbox(snapshot: CollaborationInboxSnapshot): CollaborationInboxSnapshot {
  let next = clipInboxStrings(snapshot) as CollaborationInboxSnapshot
  while (inboxByteLength(next) > COLLABORATION_INBOX_MAX_BYTES) {
    // Phase 1: evict settled rows across all buckets in EVICTION_BUCKET_PRIORITY order first.
    let evicted = false
    for (const key of COLLABORATION_INBOX_BUCKET_KEYS) {
      const list = next[key] ?? []
      const settledIdx = list.findIndex(item => isSettledInboxEntry(key, item))
      if (settledIdx !== -1) {
        const trimmed = [...list.slice(0, settledIdx), ...list.slice(settledIdx + 1)]
        next = { ...next, [key]: trimmed }
        evicted = true
        break
      }
    }
    if (evicted) continue
    // Phase 2: no settled entries remain anywhere; evict largest non-pendingOwnerAnswers bucket first,
    // keeping undelivered owner answers as the absolute last resort (BUG-1001).
    let targetBucket: CollaborationInboxBucketKey | undefined
    let targetBytes = -1
    for (const key of COLLABORATION_INBOX_BUCKET_KEYS) {
      if (key === 'pendingOwnerAnswers') continue
      const items = next[key] ?? []
      if (items.length === 0) continue
      const bytes = new TextEncoder().encode(JSON.stringify(items)).byteLength
      if (bytes > targetBytes) {
        targetBytes = bytes
        targetBucket = key
      }
    }
    if (targetBucket === undefined && next.pendingOwnerAnswers.length > 0) {
      targetBucket = 'pendingOwnerAnswers'
    }
    if (targetBucket === undefined) break
    const list = next[targetBucket] ?? []
    next = { ...next, [targetBucket]: list.slice(1) }
  }
  return next
}

export const SEEN_NOTICE_ID_LIMIT = 2000

export function advanceNoticeSeq(inbox: CollaborationInboxSnapshot, seq: number, noticeId?: string): CollaborationInboxSnapshot {
  const nextSeq = Number.isSafeInteger(seq) && seq > inbox.lastNoticeSeq ? seq : inbox.lastNoticeSeq
  let seen = inbox.seenNoticeIds
  if (noticeId !== undefined && noticeId !== '' && !seen.includes(noticeId)) {
    seen = [...seen, noticeId].slice(-SEEN_NOTICE_ID_LIMIT)
  }
  if (nextSeq === inbox.lastNoticeSeq && seen === inbox.seenNoticeIds) return inbox
  return { ...inbox, lastNoticeSeq: nextSeq, seenNoticeIds: seen }
}

export function noticeAlreadySeen(inbox: CollaborationInboxSnapshot, noticeId: string): boolean {
  return noticeId !== '' && inbox.seenNoticeIds.includes(noticeId)
}

export function queuePendingOwnerAnswer(
  inbox: CollaborationInboxSnapshot,
  entry: PendingOwnerAnswerEntry,
): CollaborationInboxSnapshot {
  if (inbox.pendingOwnerAnswers.some(item => item.hubMessageId === entry.hubMessageId)) return inbox
  // BUG-975：未投递的 owner-answer 严禁被 capRecent(50) 静默驱逐，否则 lastNoticeSeq 推进后永久丢答复。
  return { ...inbox, pendingOwnerAnswers: [...inbox.pendingOwnerAnswers, entry] }
}

export function dropPendingOwnerAnswers(
  inbox: CollaborationInboxSnapshot,
  delivered: ReadonlySet<string>,
): CollaborationInboxSnapshot {
  if (delivered.size === 0) return inbox
  const pendingOwnerAnswers = inbox.pendingOwnerAnswers.filter(item => !delivered.has(item.hubMessageId))
  return pendingOwnerAnswers.length === inbox.pendingOwnerAnswers.length ? inbox : { ...inbox, pendingOwnerAnswers }
}

/**
 * BUG-893：duty 的失败回复（timeout / blocked / error / empty）不得写成 tier1-answered（否则 HQ 显示「分身代答」）。
 * 成功时仍按 needsOwner 分流 tier1-answered / needs-owner。
 */
export function dutyAnsweredStatus(reply: { readonly ok: boolean; readonly needsOwner?: boolean }): DutyAnsweredEntry['status'] {
  if (reply.needsOwner === true) return 'needs-owner'
  if (!reply.ok) return 'failed'
  return 'tier1-answered'
}

export function upsertDutyAnsweredEntry(
  inbox: CollaborationInboxSnapshot,
  entry: DutyAnsweredEntry,
): CollaborationInboxSnapshot {
  const rest = inbox.dutyAnswered.filter(item => item.consultId !== entry.consultId)
  return { ...inbox, dutyAnswered: capRecent([...rest, entry]) }
}

export function upsertIncomingSuggestion(
  inbox: CollaborationInboxSnapshot,
  entry: IncomingSuggestionEntry,
): CollaborationInboxSnapshot {
  const existing = inbox.suggestions.find(
    item => item.hubMessageId === entry.hubMessageId || item.suggestionId === entry.suggestionId,
  )
  const rest = inbox.suggestions.filter(
    item => item.hubMessageId !== entry.hubMessageId && item.suggestionId !== entry.suggestionId,
  )
  const merged = existing === undefined ? entry : { ...existing, ...entry }
  return { ...inbox, suggestions: capRecent([...rest, merged]) }
}

export function upsertOutboundSuggestion(
  inbox: CollaborationInboxSnapshot,
  entry: OutboundSuggestionEntry,
): CollaborationInboxSnapshot {
  const rest = inbox.outboundSuggestions.filter(item => item.suggestionId !== entry.suggestionId)
  return { ...inbox, outboundSuggestions: capRecent([...rest, entry]) }
}

export function applySuggestionReceipt(
  inbox: CollaborationInboxSnapshot,
  receipt: Extract<HubNoticePayload, { readonly kind: 'suggestion-receipt' }>,
  fromSeat?: string,
): CollaborationInboxSnapshot {
  // BUG-807：仅接受原建议目标席位（item.toSeat === fromSeat）回发的建议回执。
  const updated = inbox.outboundSuggestions.map(item => (
    item.suggestionId === receipt.suggestionId && (fromSeat !== undefined ? item.toSeat === fromSeat : true)
      ? {
        ...item,
        status: receipt.outcome,
        decidedAt: receipt.decidedAt,
        ...(receipt.methodSlug !== undefined ? { methodSlug: receipt.methodSlug } : {}),
        ...(receipt.reason !== undefined ? { reason: receipt.reason } : {}),
      }
      : item
  ))
  return { ...inbox, outboundSuggestions: updated }
}

function capSignoffRequests(items: readonly SignoffRequestEntry[]): readonly SignoffRequestEntry[] {
  // BUG-857：按发起席位分桶并优先保留 open，拒绝任一被控席位用 50 条垃圾驱逐他人的待签请求。
  const groups = new Map<string, SignoffRequestEntry[]>()
  for (const item of items) {
    const list = groups.get(item.fromSeat) ?? []
    list.push(item)
    groups.set(item.fromSeat, list)
  }
  const keep = new Set<SignoffRequestEntry>()
  for (const group of groups.values()) {
    const open = group.filter(item => item.status === 'open')
    const decided = group.filter(item => item.status !== 'open')
    const keptOpen = open.slice(-COLLABORATION_INBOX_MAX_ITEMS)
    const room = Math.max(0, COLLABORATION_INBOX_MAX_ITEMS - keptOpen.length)
    for (const item of keptOpen) keep.add(item)
    // BUG-888：room === 0 时 `decided.slice(-0)` === `decided.slice(0)` 会全量保留。
    for (const item of room === 0 ? [] : decided.slice(-room)) keep.add(item)
  }
  return items.filter(item => keep.has(item))
}

export function upsertSignoffRequest(
  inbox: CollaborationInboxSnapshot,
  entry: SignoffRequestEntry,
): CollaborationInboxSnapshot {
  const existing = inbox.signoffRequests.find(
    item => item.hubMessageId === entry.hubMessageId || item.requestId === entry.requestId,
  )
  if (existing !== undefined) {
    if (existing.status === 'decided') return inbox
    if (existing.fromSeat !== entry.fromSeat) return inbox
    if (existing.hubMessageId !== entry.hubMessageId) return inbox
  }
  const rest = inbox.signoffRequests.filter(
    item => item.hubMessageId !== entry.hubMessageId && item.requestId !== entry.requestId,
  )
  return { ...inbox, signoffRequests: capSignoffRequests([...rest, entry]) }
}

export function markSignoffRequestDecided(
  inbox: CollaborationInboxSnapshot,
  requestId: string,
  update: { readonly decision: string; readonly signoffPath: string; readonly decidedAt: string },
): CollaborationInboxSnapshot {
  const updated = inbox.signoffRequests.map(item => (
    item.requestId === requestId
      ? { ...item, status: 'decided' as const, ...update }
      : item
  ))
  return { ...inbox, signoffRequests: updated }
}

export function upsertOutboundSignoff(
  inbox: CollaborationInboxSnapshot,
  entry: OutboundSignoffEntry,
): CollaborationInboxSnapshot {
  const rest = inbox.outboundSignoffs.filter(item => item.requestId !== entry.requestId)
  return { ...inbox, outboundSignoffs: capRecent([...rest, entry]) }
}

/** BUG-882：与 index.ts 的 500 条内存 outbound 表对齐，避免重启后 50 条以外的 owner-answer 关联失配被丢。 */
export const OUTBOUND_CONSULT_MAX_ITEMS = 500

export function recordOutboundConsult(
  inbox: CollaborationInboxSnapshot,
  entry: OutboundConsultEntry,
): CollaborationInboxSnapshot {
  const existing = inbox.outboundConsults ?? []
  const rest = existing.filter(item => item.consultId !== entry.consultId)
  return { ...inbox, outboundConsults: [...rest, entry].slice(-OUTBOUND_CONSULT_MAX_ITEMS) }
}

/**
 * BUG-807：签核回执仅允许更新发起人的 outboundSignoffs，绝不远程篡改签核人的 signoffRequests，
 * 且必须来自目标签核席位（fromSeat === item.toSeat 且 role === fromSeat）。
 */
export function applySignoffReceipt(
  inbox: CollaborationInboxSnapshot,
  receipt: {
    readonly requestId?: string
    readonly decision: string
    readonly signoffPath: string
    readonly decidedAt: string
    readonly fromSeat?: string
    readonly role?: string
  },
): CollaborationInboxSnapshot {
  if (receipt.requestId === undefined) return inbox
  if (receipt.fromSeat !== undefined && receipt.role !== undefined && receipt.role !== receipt.fromSeat) {
    return inbox
  }
  const outboundSignoffs = inbox.outboundSignoffs.map(item => (
    item.requestId === receipt.requestId && (receipt.fromSeat !== undefined ? item.toSeat === receipt.fromSeat : true)
      ? { ...item, status: 'decided' as const, decision: receipt.decision, signoffPath: receipt.signoffPath, decidedAt: receipt.decidedAt }
      : item
  ))
  return { ...inbox, outboundSignoffs }
}

export function appendDutyCorrection(
  inbox: CollaborationInboxSnapshot,
  entry: DutyCorrectionEntry,
): CollaborationInboxSnapshot {
  if (inbox.corrections.some(item => item.hubMessageId === entry.hubMessageId)) return inbox
  return { ...inbox, corrections: capRecent([...inbox.corrections, entry]) }
}

export type CollaborationInboxParseResult =
  | { readonly ok: true; readonly snapshot: CollaborationInboxSnapshot }
  | { readonly ok: false; readonly reason: 'empty' | 'malformed-json' | 'bad-shape' | 'unsupported-version' | 'bad-last-notice-seq' }

/** Distinguish a valid empty snapshot from a corrupt/unsupported inbox before trusting its watermark. */
export function parseCollaborationInboxResult(raw: string | null | undefined): CollaborationInboxParseResult {
  if (typeof raw !== 'string' || raw.trim() === '') return { ok: false, reason: 'empty' }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'malformed-json' }
  }
  const obj = asObj(parsed)
  if (obj === null) return { ok: false, reason: 'bad-shape' }
  if (obj.v !== 1) return { ok: false, reason: 'unsupported-version' }
  // BUG-971：非法 lastNoticeSeq 须 fail-closed 拒解析，绝不静默折 0 破坏水位单调性。
  if (obj.lastNoticeSeq !== undefined && (typeof obj.lastNoticeSeq !== 'number' || !Number.isSafeInteger(obj.lastNoticeSeq) || obj.lastNoticeSeq < 0)) {
    return { ok: false, reason: 'bad-last-notice-seq' }
  }
  const lastNoticeSeq = obj.lastNoticeSeq ?? 0
  const dutyAnswered = parseDutyAnsweredList(obj.dutyAnswered)
  const suggestions = parseSuggestionsList(obj.suggestions)
  const outboundSuggestions = parseOutboundList(obj.outboundSuggestions)
  const signoffRequests = parseSignoffList(obj.signoffRequests)
  const outboundSignoffs = parseOutboundSignoffList(obj.outboundSignoffs)
  const corrections = parseCorrectionsList(obj.corrections)
  const pendingOwnerAnswers = parsePendingOwnerAnswersList(obj.pendingOwnerAnswers)
  const seenNoticeIds = parseSeenNoticeIds(obj.seenNoticeIds)
  const outboundConsults = parseOutboundConsultsList(obj.outboundConsults)
  const hubInstanceId = typeof obj.hubInstanceId === 'string' && obj.hubInstanceId !== '' ? obj.hubInstanceId : undefined
  return {
    ok: true,
    snapshot: boundCollaborationInbox({
      v: 1,
      lastNoticeSeq,
      dutyAnswered,
      suggestions,
      outboundSuggestions,
      signoffRequests,
      outboundSignoffs,
      corrections,
      pendingOwnerAnswers,
      seenNoticeIds,
      ...(outboundConsults.length === 0 ? {} : { outboundConsults }),
      ...(hubInstanceId === undefined ? {} : { hubInstanceId }),
    }),
  }
}

function parseOutboundConsultsList(raw: unknown): readonly OutboundConsultEntry[] {
  if (!Array.isArray(raw)) return []
  const out: OutboundConsultEntry[] = []
  for (const item of raw) {
    const obj = asObj(item)
    if (obj === null) continue
    const consultId = reqStr(obj, 'consultId')
    if (consultId === undefined) continue
    const toSeat = reqStr(obj, 'toSeat')
    if (toSeat === undefined) continue
    const threadKey = reqStr(obj, 'threadKey')
    if (threadKey === undefined) continue
    const createdAt = reqStr(obj, 'createdAt')
    if (createdAt === undefined) continue
    out.push({ consultId, toSeat, threadKey, createdAt })
  }
  return out
}

export function parseCollaborationInbox(raw: string | null | undefined): CollaborationInboxSnapshot {
  const parsed = parseCollaborationInboxResult(raw)
  return parsed.ok ? parsed.snapshot : EMPTY_COLLABORATION_INBOX
}

function parseDutyAnsweredList(raw: unknown): readonly DutyAnsweredEntry[] {
  if (!Array.isArray(raw)) return []
  const out: DutyAnsweredEntry[] = []
  for (const item of raw) {
    const obj = asObj(item)
    if (obj === null) continue
    const consultId = reqStr(obj, 'consultId')
    const dutySessionId = reqStr(obj, 'dutySessionId')
    const fromSeat = reqStr(obj, 'fromSeat')
    const threadKey = reqStr(obj, 'threadKey')
    const promptSummary = optStr(obj, 'promptSummary')
    const replySummary = optStr(obj, 'replySummary')
    const status = optStr(obj, 'status')
    const updatedAt = reqStr(obj, 'updatedAt')
    if (
      !consultId || !dutySessionId || !fromSeat || !threadKey || typeof promptSummary !== 'string'
      || typeof replySummary !== 'string' || !updatedAt
      || (status !== 'tier1-answered' && status !== 'needs-owner' && status !== 'owner-answered' && status !== 'corrected' && status !== 'failed')
    ) continue
    const correctionText = optStr(obj, 'correctionText')
    out.push({
      consultId,
      dutySessionId,
      fromSeat,
      threadKey,
      promptSummary,
      replySummary,
      status,
      updatedAt,
      ...(correctionText !== undefined ? { correctionText } : {}),
    })
  }
  return capRecent(out)
}

function parseSuggestionsList(raw: unknown): readonly IncomingSuggestionEntry[] {
  if (!Array.isArray(raw)) return []
  const out: IncomingSuggestionEntry[] = []
  for (const item of raw) {
    const obj = asObj(item)
    if (obj === null) continue
    const hubMessageId = reqStr(obj, 'hubMessageId')
    const suggestionId = reqStr(obj, 'suggestionId')
    const fromSeat = reqStr(obj, 'fromSeat')
    const expectation = reqStr(obj, 'expectation')
    const body = optStr(obj, 'body')
    const localRecordId = reqStr(obj, 'localRecordId')
    const status = optStr(obj, 'status')
    const createdAt = reqStr(obj, 'createdAt')
    if (
      !hubMessageId || !suggestionId || !fromSeat || !expectation || body === undefined
      || !localRecordId || !createdAt || (status !== 'open' && status !== 'adopted' && status !== 'rejected')
    ) continue
    const work = optStr(obj, 'work')
    const methodSlug = optStr(obj, 'methodSlug')
    const reason = optStr(obj, 'reason')
    const decidedAt = optStr(obj, 'decidedAt')
    out.push({
      hubMessageId,
      suggestionId,
      fromSeat,
      expectation,
      body,
      chairmanPinned: obj.chairmanPinned === true,
      localRecordId,
      status,
      createdAt,
      ...(work !== undefined ? { work } : {}),
      ...(methodSlug !== undefined ? { methodSlug } : {}),
      ...(reason !== undefined ? { reason } : {}),
      ...(decidedAt !== undefined ? { decidedAt } : {}),
    })
  }
  return capRecent(out)
}

function parseOutboundList(raw: unknown): readonly OutboundSuggestionEntry[] {
  if (!Array.isArray(raw)) return []
  const out: OutboundSuggestionEntry[] = []
  for (const item of raw) {
    const obj = asObj(item)
    if (obj === null) continue
    const suggestionId = reqStr(obj, 'suggestionId')
    const toSeat = reqStr(obj, 'toSeat')
    const localRecordId = reqStr(obj, 'localRecordId')
    const expectation = reqStr(obj, 'expectation')
    const status = optStr(obj, 'status')
    const createdAt = reqStr(obj, 'createdAt')
    if (
      !suggestionId || !toSeat || !localRecordId || !expectation || !createdAt
      || (status !== 'sent' && status !== 'adopted' && status !== 'rejected')
    ) continue
    const methodSlug = optStr(obj, 'methodSlug')
    const reason = optStr(obj, 'reason')
    const decidedAt = optStr(obj, 'decidedAt')
    out.push({
      suggestionId,
      toSeat,
      localRecordId,
      expectation,
      chairmanPinned: obj.chairmanPinned === true,
      status,
      createdAt,
      ...(methodSlug !== undefined ? { methodSlug } : {}),
      ...(reason !== undefined ? { reason } : {}),
      ...(decidedAt !== undefined ? { decidedAt } : {}),
    })
  }
  return capRecent(out)
}

function parseSignoffList(raw: unknown): readonly SignoffRequestEntry[] {
  if (!Array.isArray(raw)) return []
  const out: SignoffRequestEntry[] = []
  for (const item of raw) {
    const obj = asObj(item)
    if (obj === null) continue
    const hubMessageId = reqStr(obj, 'hubMessageId')
    const requestId = reqStr(obj, 'requestId')
    const fromSeat = reqStr(obj, 'fromSeat')
    const line = reqStr(obj, 'line')
    const summary = reqStr(obj, 'summary')
    const status = optStr(obj, 'status')
    const createdAt = reqStr(obj, 'createdAt')
    if (!hubMessageId || !requestId || !fromSeat || !line || !summary || !createdAt || (status !== 'open' && status !== 'decided')) {
      continue
    }
    const detail = optStr(obj, 'detail')
    const deliverableSlug = optStr(obj, 'deliverableSlug')
    const requesterSessionId = optStr(obj, 'requesterSessionId')
    const decision = optStr(obj, 'decision')
    const signoffPath = optStr(obj, 'signoffPath')
    const decidedAt = optStr(obj, 'decidedAt')
    out.push({
      hubMessageId,
      requestId,
      fromSeat,
      line,
      summary,
      status,
      createdAt,
      ...(detail !== undefined ? { detail } : {}),
      ...(deliverableSlug !== undefined ? { deliverableSlug } : {}),
      ...(requesterSessionId !== undefined ? { requesterSessionId } : {}),
      ...(decision !== undefined ? { decision } : {}),
      ...(signoffPath !== undefined ? { signoffPath } : {}),
      ...(decidedAt !== undefined ? { decidedAt } : {}),
    })
  }
  // BUG-872：与写路径 capSignoffRequests 同口径（按 fromSeat 分桶），不能退回全局 capRecent(50)。
  return capSignoffRequests(out)
}

function parseOutboundSignoffList(raw: unknown): readonly OutboundSignoffEntry[] {
  if (!Array.isArray(raw)) return []
  const out: OutboundSignoffEntry[] = []
  for (const item of raw) {
    const obj = asObj(item)
    if (obj === null) continue
    const requestId = reqStr(obj, 'requestId')
    const toSeat = reqStr(obj, 'toSeat')
    const line = reqStr(obj, 'line')
    const summary = reqStr(obj, 'summary')
    const status = optStr(obj, 'status')
    const createdAt = reqStr(obj, 'createdAt')
    if (!requestId || !toSeat || !line || !summary || !createdAt || (status !== 'sent' && status !== 'decided')) continue
    const deliverableSlug = optStr(obj, 'deliverableSlug')
    const decision = optStr(obj, 'decision')
    const signoffPath = optStr(obj, 'signoffPath')
    const decidedAt = optStr(obj, 'decidedAt')
    out.push({
      requestId,
      toSeat,
      line,
      summary,
      status,
      createdAt,
      ...(deliverableSlug !== undefined ? { deliverableSlug } : {}),
      ...(decision !== undefined ? { decision } : {}),
      ...(signoffPath !== undefined ? { signoffPath } : {}),
      ...(decidedAt !== undefined ? { decidedAt } : {}),
    })
  }
  return capRecent(out)
}

function parseCorrectionsList(raw: unknown): readonly DutyCorrectionEntry[] {
  if (!Array.isArray(raw)) return []
  const out: DutyCorrectionEntry[] = []
  for (const item of raw) {
    const obj = asObj(item)
    if (obj === null) continue
    const hubMessageId = reqStr(obj, 'hubMessageId')
    const fromSeat = reqStr(obj, 'fromSeat')
    const dutySessionId = reqStr(obj, 'dutySessionId')
    const text = reqStr(obj, 'text')
    const receivedAt = reqStr(obj, 'receivedAt')
    if (!hubMessageId || !fromSeat || !dutySessionId || !text || !receivedAt) continue
    const consultId = optStr(obj, 'consultId')
    out.push({
      hubMessageId,
      fromSeat,
      dutySessionId,
      text,
      receivedAt,
      ...(consultId !== undefined ? { consultId } : {}),
    })
  }
  return capRecent(out)
}

function parseSeenNoticeIds(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item !== '' && !out.includes(item)) out.push(item)
  }
  return out.slice(-SEEN_NOTICE_ID_LIMIT)
}

function parsePendingOwnerAnswersList(raw: unknown): readonly PendingOwnerAnswerEntry[] {
  if (!Array.isArray(raw)) return []
  const out: PendingOwnerAnswerEntry[] = []
  for (const item of raw) {
    const obj = asObj(item)
    if (obj === null) continue
    const hubMessageId = reqStr(obj, 'hubMessageId')
    const fromSeat = reqStr(obj, 'fromSeat')
    const threadKey = reqStr(obj, 'threadKey')
    const text = reqStr(obj, 'text')
    const receivedAt = reqStr(obj, 'receivedAt')
    const seq = typeof obj.seq === 'number' && Number.isSafeInteger(obj.seq) && obj.seq >= 0 ? obj.seq : undefined
    if (!hubMessageId || !fromSeat || !threadKey || !text || !receivedAt) continue
    if (seq === undefined) continue
    const consultId = optStr(obj, 'consultId')
    const dutySessionId = optStr(obj, 'dutySessionId')
    out.push({
      hubMessageId, seq, fromSeat, threadKey, text, receivedAt,
      ...(consultId !== undefined ? { consultId } : {}),
      ...(dutySessionId !== undefined ? { dutySessionId } : {}),
    })
  }
  // BUG-975：读路径与写路径同口径，不得把已落盘的 >50 条未投递 owner-answer 在解析时静默裁掉。
  return out
}

export interface PendingAttentionTarget {
  readonly parentSessionId: string
  readonly childSessionId: string
  readonly mode?: 'continuable' | 'one-shot' | 'unknown'
}

export interface PendingAttentionSummary {
  readonly kind: string
  readonly jumpTo: string
  readonly detail?: string
  readonly at?: number
  readonly id?: string
  readonly callId?: string
  readonly eventKey?: number
  readonly targetSession?: PendingAttentionTarget
}

export interface PendingQuestionBucketItem {
  readonly key: string
  readonly dutySessionId: string
  readonly consultId?: string
  readonly fromSeat?: string
  readonly summary: string
  readonly source: 'attention' | 'inbox'
  readonly targetSession?: PendingAttentionTarget
}

export interface FourBucketsView {
  readonly multiNodeActive: boolean
  readonly actionableCount: number
  readonly pendingQuestions: readonly PendingQuestionBucketItem[]
  readonly dutyAnswered: readonly DutyAnsweredEntry[]
  readonly colleagueSuggestions: readonly IncomingSuggestionEntry[]
  readonly signoffRequests: readonly SignoffRequestEntry[]
  readonly outboundSignoffs: readonly OutboundSignoffEntry[]
  readonly corrections: readonly DutyCorrectionEntry[]
  readonly outboundBySeat: Readonly<Partial<Record<RoleId, readonly OutboundSuggestionEntry[]>>>
}

/** Derive the unified "Things for me" four-bucket model; quiet in legacy single-host mode. */
export function deriveFourBuckets(input: {
  readonly mode: ViewerSeatsMode
  readonly self: RoleId | undefined
  readonly pendingAttention: readonly PendingAttentionSummary[]
  readonly inbox: CollaborationInboxSnapshot
}): FourBucketsView {
  if (input.mode !== 'multi-node' || !input.self) {
    return {
      multiNodeActive: false,
      actionableCount: 0,
      pendingQuestions: [],
      dutyAnswered: [],
      colleagueSuggestions: [],
      signoffRequests: [],
      outboundSignoffs: [],
      corrections: [],
      outboundBySeat: {},
    }
  }
  const pendingQuestions: PendingQuestionBucketItem[] = []
  const seenDuty = new Set<string>()
  for (const [index, item] of input.pendingAttention.entries()) {
    if (item.kind !== 'question' && item.kind !== 'approval' && item.kind !== 'escalation') continue
    if (item.jumpTo.trim() === '') continue
    // BUG-845：approval/escalation 不是同一条 question 的重复，不得压制 needs-owner。
    if (item.kind === 'question') seenDuty.add(item.jumpTo)
    const identity = item.id ?? item.callId ?? (item.eventKey !== undefined ? String(item.eventKey) : String(index))
    pendingQuestions.push({
      key: `attn:${identity}:${item.kind}:${item.jumpTo}:${item.detail ?? ''}`,
      dutySessionId: item.jumpTo,
      summary: item.detail?.trim() || item.jumpTo,
      source: 'attention',
      ...(item.targetSession === undefined ? {} : { targetSession: item.targetSession }),
    })
  }
  for (const row of input.inbox.dutyAnswered) {
    if (row.status !== 'needs-owner') continue
    // BUG-904：同一 duty 已有 live question 时，needs-owner 行全部折叠进那条 question（不管有几条 consult）。
    // 无 live question 时仍保留多条 needs-owner（BUG-779 的多 consult 可见性）。
    if (seenDuty.has(row.dutySessionId)) continue
    pendingQuestions.push({
      key: `inbox:${row.consultId}`,
      dutySessionId: row.dutySessionId,
      consultId: row.consultId,
      fromSeat: row.fromSeat,
      summary: row.promptSummary || row.replySummary,
      source: 'inbox',
    })
  }
  const dutyAnswered = input.inbox.dutyAnswered.filter(row => row.status !== 'needs-owner').slice().reverse()
  const colleagueSuggestions = input.inbox.suggestions.slice().sort((a, b) => {
    const aOpen = a.status === 'open'
    const bOpen = b.status === 'open'
    if (aOpen !== bOpen) return aOpen ? -1 : 1
    if (a.chairmanPinned !== b.chairmanPinned) return a.chairmanPinned ? -1 : 1
    return b.createdAt.localeCompare(a.createdAt)
  })
  const signoffRequests = input.inbox.signoffRequests.slice().sort((a, b) => {
    if (a.status !== b.status) return a.status === 'open' ? -1 : 1
    return b.createdAt.localeCompare(a.createdAt)
  })
  const outboundBySeat: Partial<Record<RoleId, OutboundSuggestionEntry[]>> = {}
  for (const entry of input.inbox.outboundSuggestions) {
    if (isRoleId(entry.toSeat)) {
      const list = outboundBySeat[entry.toSeat] ?? []
      outboundBySeat[entry.toSeat] = [...list, entry]
    }
  }
  const openSuggestions = colleagueSuggestions.filter(item => item.status === 'open').length
  const openSignoffs = signoffRequests.filter(item => item.status === 'open').length
  return {
    multiNodeActive: true,
    actionableCount: pendingQuestions.length + openSuggestions + openSignoffs,
    pendingQuestions,
    dutyAnswered,
    colleagueSuggestions,
    signoffRequests,
    outboundSignoffs: input.inbox.outboundSignoffs.slice().reverse(),
    corrections: input.inbox.corrections.slice().reverse(),
    outboundBySeat,
  }
}
