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
  /** Only a verified same-Hub legacy watermark may skip seq≤watermark as already handled. */
  readonly legacyNoticeContinuity?: boolean
}

export function routeIncomingHubNotice(input: RouteHubNoticeInput): boolean {
  const hasWorkspace = input.workspace.trim() !== ''
  if (hasWorkspace) {
    const state = readCollaborationInboxState(input.workspace)
    if (state.kind === 'invalid' || state.kind === 'unsafe') {
      input.onInboxProblem?.(state.reason)
      return false
    }
    if (state.kind === 'ok' && noticeAlreadySeen(state.snapshot, input.message.id)) return true
    if (state.kind === 'ok' && !state.snapshot.seenNoticeIdsSeeded && input.legacyNoticeContinuity === true
      && input.message.seq > 0 && input.message.seq <= state.snapshot.lastNoticeSeq) {
      // One-time migration from a pre-seenNoticeIds inbox: the old watermark is
      // the only proof those messages were already processed. Record their IDs
      // so later seq resets (with new IDs) can still be delivered.
      updateCollaborationInbox(input.workspace, (current) => {
        const advanced = advanceNoticeSeq(current, input.message.seq, input.message.id)
        return advanced === current ? current : { ...advanced, seenNoticeIdsSeeded: current.seenNoticeIdsSeeded }
      })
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
    const delivered = input.deliverOwnerAnswer(message, payload.text) !== false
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
            ...(payload.consultId === undefined ? {} : { consultId: payload.consultId }),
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
        chairmanPinned: payload.chairmanPinned === true,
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
      applySuggestionReceipt(current, payload),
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


/** Retry persisted owner-answer notices once the requester session is live again. */
export function deliverPendingOwnerAnswers(input: {
  readonly workspace: string
  readonly deliverOwnerAnswer: (message: HubMessageView, text: string) => void | boolean
}): number {
  if (input.workspace.trim() === '') return 0
  const state = readCollaborationInboxState(input.workspace)
  if (state.kind !== 'ok') return 0
  const delivered = new Set<string>()
  for (const entry of state.snapshot.pendingOwnerAnswers) {
    const message: HubMessageView = {
      id: entry.hubMessageId,
      seq: entry.seq,
      fromSeat: entry.fromSeat,
      toSeat: '',
      threadKey: entry.threadKey,
      kind: 'notice',
      state: 'sent',
      body: entry.text,
      createdAt: 0,
      updatedAt: 0,
    }
    if (input.deliverOwnerAnswer(message, entry.text) !== false) delivered.add(entry.hubMessageId)
  }
  if (delivered.size > 0) {
    updateCollaborationInbox(input.workspace, current => dropPendingOwnerAnswers(current, delivered))
  }
  return delivered.size
}
