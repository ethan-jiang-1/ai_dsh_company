/** 协作收件箱的四桶视图派生与共享条目类型（W5 从 collaboration-inbox.ts 抽出）。 */
import { isRoleId, type RoleId } from '../shared/role-copy.ts'
import type { ViewerSeatsMode } from './viewer-seats.ts'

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
