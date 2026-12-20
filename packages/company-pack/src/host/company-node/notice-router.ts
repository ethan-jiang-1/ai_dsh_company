/**
 * 2B-2 Hub notice router: splits incoming `kind='notice'` envelopes by subtype.
 * ONLY `owner-answer` wakes a live requester session (`deliverOwnerAnswer`).
 * Every other subtype persists into `.dsh-company/collaboration-inbox.json`
 * (and `suggestion` writes a local `open` cultivation record) without waking any model.
 */
import { join } from 'node:path'
import {
  advanceNoticeSeq,
  applySignoffReceipt,
  appendDutyCorrection,
  applySuggestionReceipt,
  decodeHubNoticePayload,
  dropPendingOwnerAnswers,
  noticeAlreadySeen,
  queuePendingOwnerAnswer,
  upsertIncomingSuggestion,
  upsertSignoffRequest,
} from '../../lib/company/collaboration-inbox.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { nodeCultivationStorage } from '../cultivation/cultivation-storage.ts'
import type { HubMessageView } from '../hub/hub-store.ts'
import { readCollaborationInbox, readCollaborationInboxState, updateCollaborationInbox } from './collaboration-inbox-store.ts'

export interface RouteHubNoticeInput {
  readonly workspace: string
  readonly self: string
  readonly message: HubMessageView
  readonly deliverOwnerAnswer: (message: HubMessageView, text: string) => void | boolean
  readonly nowIso?: string
  readonly onInboxProblem?: (reason: string) => void
}

export function routeIncomingHubNotice(input: RouteHubNoticeInput): boolean {
  const hasWorkspace = input.workspace.trim() !== ''
  if (hasWorkspace) {
    const state = readCollaborationInboxState(input.workspace)
    if (state.kind === 'invalid' || state.kind === 'unsafe') {
      input.onInboxProblem?.(state.reason)
      return false
    }
    const epoch = input.message.hubInstanceId
    const epochChanged = epoch !== undefined && (
      state.kind === 'missing' || state.snapshot.hubInstanceId !== epoch
    )
    if (epochChanged) {
      // First notice in a brand-new workspace, or a replaced/reset Hub (or a
      // pre-epoch snapshot whose old instance is unknowable): persist the new
      // instance and treat low seqs as new, never as old history.
      updateCollaborationInbox(input.workspace, current => current.hubInstanceId === epoch
        ? current
        : { ...current, hubInstanceId: epoch, seenNoticeIds: [], lastNoticeSeq: 0 })
    } else if (
      state.kind === 'ok'
      && (
        // BUG-810：同 hubInstanceId 下用单调 lastNoticeSeq 防 >2000 窗口滑出后雪崩重放，并保留 seenNoticeIds 双保险。
        (epoch !== undefined
          && state.snapshot.hubInstanceId === epoch
          && Number.isSafeInteger(input.message.seq)
          && input.message.seq <= state.snapshot.lastNoticeSeq)
        || noticeAlreadySeen(state.snapshot, input.message.id)
      )
    ) {
      return true
    }
  }
  routeIncomingHubNoticeInner(input, hasWorkspace)
  return true
}

function routeIncomingHubNoticeInner(input: RouteHubNoticeInput, hasWorkspace: boolean): void {
  const { workspace, self, message } = input
  const nowIso = input.nowIso ?? new Date().toISOString()
  const payload = decodeHubNoticePayload(message.body)

  if (payload.kind === 'ignored-invalid') {
    if (hasWorkspace) {
      updateCollaborationInbox(workspace, current => advanceNoticeSeq(current, message.seq, message.id))
    }
    return
  }

  if (payload.kind === 'owner-answer') {
    const consultId = (payload.consultId ?? message.parentId)?.trim() ?? ''
    // BUG-807：禁止唤醒 duty-* 目标或缺少 consultId 关联的 owner-answer 通知。
    if (isDutySessionId(message.threadKey) || consultId === '') {
      if (hasWorkspace) {
        updateCollaborationInbox(workspace, current => advanceNoticeSeq(current, message.seq, message.id))
      }
      return
    }
    const correlatedMsg: HubMessageView = message.parentId === undefined ? { ...message, parentId: consultId } : message
    const delivered = input.deliverOwnerAnswer(correlatedMsg, payload.text) !== false
    if (hasWorkspace) {
      updateCollaborationInbox(workspace, (current) => {
        const next = delivered
          ? dropPendingOwnerAnswers(current, new Set([message.id]))
          : queuePendingOwnerAnswer(current, {
            hubMessageId: message.id,
            seq: message.seq,
            fromSeat: message.fromSeat,
            threadKey: message.threadKey,
            text: payload.text,
            consultId,
            ...(payload.dutySessionId === undefined ? {} : { dutySessionId: payload.dutySessionId }),
            receivedAt: nowIso,
          })
        return advanceNoticeSeq(next, message.seq, message.id)
      })
    }
    return
  }

  if (!hasWorkspace) return

  if (payload.kind === 'suggestion') {
    const existing = readCollaborationInbox(workspace).suggestions.find(
      item => item.hubMessageId === message.id || item.suggestionId === payload.suggestionId,
    )
    if (existing !== undefined) {
      updateCollaborationInbox(workspace, current => advanceNoticeSeq(current, message.seq, message.id))
      return
    }
    const recordsDir = join(workspace, RUN_BUNDLE_PATHS.records)
    const localRecordId = nodeCultivationStorage.writeRecord(recordsDir, {
      kind: 'suggestion',
      targetRole: self,
      proposerRole: message.fromSeat,
      proposerKind: 'human',
      source: `hub-notice:${message.id}`,
      ...(payload.work !== undefined ? { work: payload.work } : {}),
      expectation: payload.expectation,
      body: payload.body,
    })
    updateCollaborationInbox(workspace, current => advanceNoticeSeq(
      upsertIncomingSuggestion(current, {
        hubMessageId: message.id,
        suggestionId: payload.suggestionId,
        fromSeat: message.fromSeat,
        expectation: payload.expectation,
        body: payload.body,
        ...(payload.work !== undefined ? { work: payload.work } : {}),
        // BUG-807：仅 CEO 席位可置顶董事长建议，其余席位一律强制 false。
        chairmanPinned: message.fromSeat === 'ceo' && payload.chairmanPinned === true,
        localRecordId,
        status: 'open',
        createdAt: nowIso,
      }),
      message.seq,
      message.id,
    ))
    return
  }

  if (payload.kind === 'suggestion-receipt') {
    updateCollaborationInbox(workspace, current => advanceNoticeSeq(
      applySuggestionReceipt(current, payload, message.fromSeat),
      message.seq,
      message.id,
    ))
    return
  }

  if (payload.kind === 'signoff-request') {
    updateCollaborationInbox(workspace, current => advanceNoticeSeq(
      upsertSignoffRequest(current, {
        hubMessageId: message.id,
        requestId: payload.requestId,
        fromSeat: message.fromSeat,
        line: payload.line,
        summary: payload.summary,
        ...(payload.detail !== undefined ? { detail: payload.detail } : {}),
        ...(payload.deliverableSlug !== undefined ? { deliverableSlug: payload.deliverableSlug } : {}),
        ...(payload.requesterSessionId !== undefined ? { requesterSessionId: payload.requesterSessionId } : {}),
        status: 'open',
        createdAt: nowIso,
      }),
      message.seq,
      message.id,
    ))
    return
  }

  if (payload.kind === 'signoff-receipt') {
    updateCollaborationInbox(workspace, current => advanceNoticeSeq(
      applySignoffReceipt(current, {
        ...(payload.requestId === undefined ? {} : { requestId: payload.requestId }),
        decision: payload.decision,
        signoffPath: payload.path,
        decidedAt: payload.decidedAt,
        fromSeat: message.fromSeat,
        role: payload.role,
      }),
      message.seq,
      message.id,
    ))
    return
  }

  updateCollaborationInbox(workspace, current => advanceNoticeSeq(
    appendDutyCorrection(current, {
      hubMessageId: message.id,
      fromSeat: message.fromSeat,
      dutySessionId: payload.dutySessionId,
      text: payload.text,
      receivedAt: nowIso,
      ...(payload.consultId !== undefined ? { consultId: payload.consultId } : {}),
    }),
    message.seq,
    message.id,
  ))
}


const PENDING_OWNER_ANSWER_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** Retry persisted owner-answer notices once the requester session is live again. */
export function deliverPendingOwnerAnswers(input: {
  readonly workspace: string
  readonly deliverOwnerAnswer: (message: HubMessageView, text: string) => void | boolean
  readonly nowMs?: number
}): number {
  if (input.workspace.trim() === '') return 0
  const state = readCollaborationInboxState(input.workspace)
  if (state.kind !== 'ok') return 0
  const nowMs = input.nowMs ?? Date.now()
  let deliveredCount = 0
  for (const entry of state.snapshot.pendingOwnerAnswers) {
    const receivedMs = Date.parse(entry.receivedAt)
    if (Number.isFinite(receivedMs) && nowMs - receivedMs > PENDING_OWNER_ANSWER_TTL_MS) {
      updateCollaborationInbox(input.workspace, current => dropPendingOwnerAnswers(current, new Set([entry.hubMessageId])))
      continue
    }
    const message: HubMessageView = {
      id: entry.hubMessageId,
      seq: entry.seq,
      fromSeat: entry.fromSeat,
      toSeat: '',
      threadKey: entry.threadKey,
      kind: 'notice',
      state: 'sent',
      body: entry.text,
      ...(entry.consultId === undefined ? {} : { parentId: entry.consultId }),
      createdAt: 0,
      updatedAt: 0,
    }
    // BUG-822：逐条隔离异常并立刻落盘剔除已投递项，避免后续条目报错导致前序会话每 3s 重复唤醒。
    let ok = false
    try {
      ok = input.deliverOwnerAnswer(message, entry.text) !== false
    } catch {
      ok = false
    }
    if (ok) {
      updateCollaborationInbox(input.workspace, current => dropPendingOwnerAnswers(current, new Set([entry.hubMessageId])))
      deliveredCount += 1
    }
  }
  return deliveredCount
}
