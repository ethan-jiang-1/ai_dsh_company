/**
 * 2B-2 pure Hub notice envelope protocol, node-local durable collaboration inbox
 * (`.dsh-company/collaboration-inbox.json`), and four-bucket view derivation.
 * Pure, client-safe, zero Node builtins, zero CJK literals.
 */
import { z } from 'zod'
import { asRecord, type UnknownRecord } from '../shared/guards.ts'
import type {
  DutyAnsweredEntry,
  IncomingSuggestionEntry,
  OutboundSuggestionEntry,
  SignoffRequestEntry,
  OutboundSignoffEntry,
  DutyCorrectionEntry,
  PendingOwnerAnswerEntry,
  OutboundConsultEntry,
  CollaborationInboxSnapshot,
} from './collaboration-inbox-view.ts'
export { deriveFourBuckets } from './collaboration-inbox-view.ts'
export type {
  DutyAnsweredEntry,
  IncomingSuggestionEntry,
  OutboundSuggestionEntry,
  SignoffRequestEntry,
  OutboundSignoffEntry,
  DutyCorrectionEntry,
  PendingOwnerAnswerEntry,
  OutboundConsultEntry,
  CollaborationInboxSnapshot,
  PendingAttentionTarget,
  PendingAttentionSummary,
  PendingQuestionBucketItem,
  FourBucketsView,
} from './collaboration-inbox-view.ts'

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

type JsonRecord = Readonly<UnknownRecord>

function asObj(value: unknown): JsonRecord | null {
  return asRecord(value) ?? null
}

const nonEmptyStr = z.string().refine(v => v.trim() !== '')
const safeNonNegInt = z.number().int().nonnegative().refine(Number.isSafeInteger)

const hubNoticePayloadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('owner-answer'),
    text: nonEmptyStr,
    consultId: z.string().optional(),
    dutySessionId: z.string().optional(),
  }),
  z.object({
    kind: z.literal('suggestion'),
    suggestionId: nonEmptyStr,
    expectation: nonEmptyStr,
    body: z.string(),
    work: z.string().optional(),
    chairmanPinned: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('suggestion-receipt'),
    suggestionId: nonEmptyStr,
    localRecordId: z.string().optional(),
    outcome: z.enum(['adopted', 'rejected']),
    methodSlug: z.string().optional(),
    reason: z.string().optional(),
    decidedAt: nonEmptyStr,
  }),
  z.object({
    kind: z.literal('signoff-request'),
    requestId: nonEmptyStr,
    line: nonEmptyStr,
    summary: nonEmptyStr,
    detail: z.string().optional(),
    deliverableSlug: z.string().optional(),
    requesterSessionId: z.string().optional(),
  }),
  z.object({
    kind: z.literal('signoff-receipt'),
    requestId: z.string().optional(),
    deliverableSlug: z.string().optional(),
    role: nonEmptyStr,
    decision: nonEmptyStr,
    path: nonEmptyStr,
    decidedAt: nonEmptyStr,
  }),
  z.object({
    kind: z.literal('duty-correction'),
    consultId: z.string().optional(),
    dutySessionId: nonEmptyStr,
    text: nonEmptyStr,
  }),
])

const dutyAnsweredEntrySchema = z.object({
  consultId: nonEmptyStr,
  dutySessionId: nonEmptyStr,
  fromSeat: nonEmptyStr,
  threadKey: nonEmptyStr,
  promptSummary: z.string(),
  replySummary: z.string(),
  status: z.enum(['tier1-answered', 'needs-owner', 'owner-answered', 'corrected', 'failed']),
  updatedAt: nonEmptyStr,
  correctionText: z.string().optional(),
})

const incomingSuggestionEntrySchema = z.object({
  hubMessageId: nonEmptyStr,
  suggestionId: nonEmptyStr,
  fromSeat: nonEmptyStr,
  expectation: nonEmptyStr,
  body: z.string(),
  chairmanPinned: z.boolean().optional(),
  localRecordId: nonEmptyStr,
  status: z.enum(['open', 'adopted', 'rejected']),
  createdAt: nonEmptyStr,
  work: z.string().optional(),
  methodSlug: z.string().optional(),
  reason: z.string().optional(),
  decidedAt: z.string().optional(),
})

const outboundSuggestionEntrySchema = z.object({
  suggestionId: nonEmptyStr,
  toSeat: nonEmptyStr,
  localRecordId: nonEmptyStr,
  expectation: nonEmptyStr,
  chairmanPinned: z.boolean().optional(),
  status: z.enum(['sent', 'adopted', 'rejected']),
  createdAt: nonEmptyStr,
  methodSlug: z.string().optional(),
  reason: z.string().optional(),
  decidedAt: z.string().optional(),
})

const signoffRequestEntrySchema = z.object({
  hubMessageId: nonEmptyStr,
  requestId: nonEmptyStr,
  fromSeat: nonEmptyStr,
  line: nonEmptyStr,
  summary: nonEmptyStr,
  status: z.enum(['open', 'decided']),
  createdAt: nonEmptyStr,
  detail: z.string().optional(),
  deliverableSlug: z.string().optional(),
  requesterSessionId: z.string().optional(),
  decision: z.string().optional(),
  signoffPath: z.string().optional(),
  decidedAt: z.string().optional(),
})

const outboundSignoffEntrySchema = z.object({
  requestId: nonEmptyStr,
  toSeat: nonEmptyStr,
  line: nonEmptyStr,
  summary: nonEmptyStr,
  status: z.enum(['sent', 'decided']),
  createdAt: nonEmptyStr,
  deliverableSlug: z.string().optional(),
  decision: z.string().optional(),
  signoffPath: z.string().optional(),
  decidedAt: z.string().optional(),
})

const dutyCorrectionEntrySchema = z.object({
  hubMessageId: nonEmptyStr,
  fromSeat: nonEmptyStr,
  dutySessionId: nonEmptyStr,
  text: nonEmptyStr,
  receivedAt: nonEmptyStr,
  consultId: z.string().optional(),
})

const pendingOwnerAnswerEntrySchema = z.object({
  hubMessageId: nonEmptyStr,
  seq: safeNonNegInt,
  fromSeat: nonEmptyStr,
  threadKey: nonEmptyStr,
  text: nonEmptyStr,
  receivedAt: nonEmptyStr,
  consultId: z.string().optional(),
  dutySessionId: z.string().optional(),
})

const outboundConsultEntrySchema = z.object({
  consultId: nonEmptyStr,
  toSeat: nonEmptyStr,
  threadKey: nonEmptyStr,
  createdAt: nonEmptyStr,
})

const inboxEnvelopeSchema = z.object({
  v: z.literal(1),
  lastNoticeSeq: safeNonNegInt.optional(),
  dutyAnswered: z.unknown().optional(),
  suggestions: z.unknown().optional(),
  outboundSuggestions: z.unknown().optional(),
  signoffRequests: z.unknown().optional(),
  outboundSignoffs: z.unknown().optional(),
  corrections: z.unknown().optional(),
  pendingOwnerAnswers: z.unknown().optional(),
  seenNoticeIds: z.unknown().optional(),
  outboundConsults: z.unknown().optional(),
  hubInstanceId: z.string().optional(),
})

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
  if (asObj(parsed) === null) return { kind: 'ignored-invalid', reason: 'non-object' }
  const obj = parsed as JsonRecord
  if (obj.kind === 'owner-answer' && !(typeof obj.text === 'string' && obj.text.trim() !== '')) {
    return { kind: 'ignored-invalid', reason: 'missing-owner-answer-text' }
  }
  const validated = hubNoticePayloadSchema.safeParse(parsed)
  if (!validated.success) {
    return { kind: 'ignored-invalid', reason: 'unknown-or-invalid-envelope' }
  }
  const data = validated.data
  if (data.kind === 'owner-answer') {
    return {
      kind: 'owner-answer',
      text: data.text,
      ...(data.consultId !== undefined ? { consultId: data.consultId } : {}),
      ...(data.dutySessionId !== undefined ? { dutySessionId: data.dutySessionId } : {}),
    }
  }
  if (data.kind === 'suggestion') {
    return {
      kind: 'suggestion',
      suggestionId: data.suggestionId,
      expectation: data.expectation,
      body: data.body,
      chairmanPinned: data.chairmanPinned === true,
      ...(data.work !== undefined ? { work: data.work } : {}),
    }
  }
  if (data.kind === 'suggestion-receipt') {
    return {
      kind: 'suggestion-receipt',
      suggestionId: data.suggestionId,
      outcome: data.outcome,
      decidedAt: data.decidedAt,
      ...(data.localRecordId !== undefined ? { localRecordId: data.localRecordId } : {}),
      ...(data.methodSlug !== undefined ? { methodSlug: data.methodSlug } : {}),
      ...(data.reason !== undefined ? { reason: data.reason } : {}),
    }
  }
  if (data.kind === 'signoff-request') {
    return {
      kind: 'signoff-request',
      requestId: data.requestId,
      line: data.line,
      summary: data.summary,
      ...(data.detail !== undefined ? { detail: data.detail } : {}),
      ...(data.deliverableSlug !== undefined ? { deliverableSlug: data.deliverableSlug } : {}),
      ...(data.requesterSessionId !== undefined ? { requesterSessionId: data.requesterSessionId } : {}),
    }
  }
  if (data.kind === 'signoff-receipt') {
    return {
      kind: 'signoff-receipt',
      role: data.role,
      decision: data.decision,
      path: data.path,
      decidedAt: data.decidedAt,
      ...(data.requestId !== undefined ? { requestId: data.requestId } : {}),
      ...(data.deliverableSlug !== undefined ? { deliverableSlug: data.deliverableSlug } : {}),
    }
  }
  return {
    kind: 'duty-correction',
    dutySessionId: data.dutySessionId,
    text: data.text,
    ...(data.consultId !== undefined ? { consultId: data.consultId } : {}),
  }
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
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clipInboxStrings(item)]))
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
  const envelope = inboxEnvelopeSchema.safeParse(parsed)
  if (!envelope.success) return { ok: false, reason: 'bad-shape' }
  const data = envelope.data
  const lastNoticeSeq = data.lastNoticeSeq ?? 0
  const dutyAnswered = parseDutyAnsweredList(data.dutyAnswered)
  const suggestions = parseSuggestionsList(data.suggestions)
  const outboundSuggestions = parseOutboundList(data.outboundSuggestions)
  const signoffRequests = parseSignoffList(data.signoffRequests)
  const outboundSignoffs = parseOutboundSignoffList(data.outboundSignoffs)
  const corrections = parseCorrectionsList(data.corrections)
  const pendingOwnerAnswers = parsePendingOwnerAnswersList(data.pendingOwnerAnswers)
  const seenNoticeIds = parseSeenNoticeIds(data.seenNoticeIds)
  const outboundConsults = parseOutboundConsultsList(data.outboundConsults)
  const hubInstanceId = typeof data.hubInstanceId === 'string' && data.hubInstanceId !== '' ? data.hubInstanceId : undefined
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

function parseWithItemSchema<T>(raw: unknown, schema: z.ZodType<T>): T[] {
  if (!Array.isArray(raw)) return []
  const out: T[] = []
  for (const item of raw) {
    const parsed = schema.safeParse(item)
    if (parsed.success) out.push(parsed.data)
  }
  return out
}

function parseOutboundConsultsList(raw: unknown): readonly OutboundConsultEntry[] {
  return parseWithItemSchema(raw, outboundConsultEntrySchema)
}

export function parseCollaborationInbox(raw: string | null | undefined): CollaborationInboxSnapshot {
  const parsed = parseCollaborationInboxResult(raw)
  return parsed.ok ? parsed.snapshot : EMPTY_COLLABORATION_INBOX
}

function parseDutyAnsweredList(raw: unknown): readonly DutyAnsweredEntry[] {
  return capRecent(parseWithItemSchema(raw, dutyAnsweredEntrySchema).map(d => ({
    consultId: d.consultId,
    dutySessionId: d.dutySessionId,
    fromSeat: d.fromSeat,
    threadKey: d.threadKey,
    promptSummary: d.promptSummary,
    replySummary: d.replySummary,
    status: d.status,
    updatedAt: d.updatedAt,
    ...(d.correctionText !== undefined ? { correctionText: d.correctionText } : {}),
  })))
}

function pickSuggestionOutcome(d: {
  readonly methodSlug?: string | undefined
  readonly reason?: string | undefined
  readonly decidedAt?: string | undefined
}) {
  return {
    ...(d.methodSlug !== undefined ? { methodSlug: d.methodSlug } : {}),
    ...(d.reason !== undefined ? { reason: d.reason } : {}),
    ...(d.decidedAt !== undefined ? { decidedAt: d.decidedAt } : {}),
  }
}

function pickSignoffOutcome(d: {
  readonly deliverableSlug?: string | undefined
  readonly decision?: string | undefined
  readonly signoffPath?: string | undefined
  readonly decidedAt?: string | undefined
}) {
  return {
    ...(d.deliverableSlug !== undefined ? { deliverableSlug: d.deliverableSlug } : {}),
    ...(d.decision !== undefined ? { decision: d.decision } : {}),
    ...(d.signoffPath !== undefined ? { signoffPath: d.signoffPath } : {}),
    ...(d.decidedAt !== undefined ? { decidedAt: d.decidedAt } : {}),
  }
}

function parseSuggestionsList(raw: unknown): readonly IncomingSuggestionEntry[] {
  return capRecent(parseWithItemSchema(raw, incomingSuggestionEntrySchema).map(d => ({
    hubMessageId: d.hubMessageId,
    suggestionId: d.suggestionId,
    fromSeat: d.fromSeat,
    expectation: d.expectation,
    body: d.body,
    chairmanPinned: d.chairmanPinned === true,
    localRecordId: d.localRecordId,
    status: d.status,
    createdAt: d.createdAt,
    ...(d.work !== undefined ? { work: d.work } : {}),
    ...pickSuggestionOutcome(d),
  })))
}

function parseOutboundList(raw: unknown): readonly OutboundSuggestionEntry[] {
  return capRecent(parseWithItemSchema(raw, outboundSuggestionEntrySchema).map(d => ({
    suggestionId: d.suggestionId,
    toSeat: d.toSeat,
    localRecordId: d.localRecordId,
    expectation: d.expectation,
    chairmanPinned: d.chairmanPinned === true,
    status: d.status,
    createdAt: d.createdAt,
    ...pickSuggestionOutcome(d),
  })))
}

function parseSignoffList(raw: unknown): readonly SignoffRequestEntry[] {
  // BUG-872：与写路径 capSignoffRequests 同口径（按 fromSeat 分桶），不能退回全局 capRecent(50)。
  return capSignoffRequests(parseWithItemSchema(raw, signoffRequestEntrySchema).map(d => ({
    hubMessageId: d.hubMessageId,
    requestId: d.requestId,
    fromSeat: d.fromSeat,
    line: d.line,
    summary: d.summary,
    status: d.status,
    createdAt: d.createdAt,
    ...(d.detail !== undefined ? { detail: d.detail } : {}),
    ...(d.requesterSessionId !== undefined ? { requesterSessionId: d.requesterSessionId } : {}),
    ...pickSignoffOutcome(d),
  })))
}

function parseOutboundSignoffList(raw: unknown): readonly OutboundSignoffEntry[] {
  return capRecent(parseWithItemSchema(raw, outboundSignoffEntrySchema).map(d => ({
    requestId: d.requestId,
    toSeat: d.toSeat,
    line: d.line,
    summary: d.summary,
    status: d.status,
    createdAt: d.createdAt,
    ...pickSignoffOutcome(d),
  })))
}

function parseCorrectionsList(raw: unknown): readonly DutyCorrectionEntry[] {
  return capRecent(parseWithItemSchema(raw, dutyCorrectionEntrySchema).map(d => ({
    hubMessageId: d.hubMessageId,
    fromSeat: d.fromSeat,
    dutySessionId: d.dutySessionId,
    text: d.text,
    receivedAt: d.receivedAt,
    ...(d.consultId !== undefined ? { consultId: d.consultId } : {}),
  })))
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
  // BUG-975：读路径与写路径同口径，不得把已落盘的 >50 条未投递 owner-answer 在解析时静默裁掉。
  return parseWithItemSchema(raw, pendingOwnerAnswerEntrySchema).map(d => ({
    hubMessageId: d.hubMessageId,
    seq: d.seq,
    fromSeat: d.fromSeat,
    threadKey: d.threadKey,
    text: d.text,
    receivedAt: d.receivedAt,
    ...(d.consultId !== undefined ? { consultId: d.consultId } : {}),
    ...(d.dutySessionId !== undefined ? { dutySessionId: d.dutySessionId } : {}),
  }))
}





