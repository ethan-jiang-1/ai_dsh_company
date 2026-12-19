/**
 * 2B-2 Hub notice router: splits incoming `kind='notice'` envelopes by subtype.
 * ONLY `owner-answer` wakes a live requester session (`deliverOwnerAnswer`).
 * Every other subtype persists into `.dsh-company/collaboration-inbox.json`
 * (and `suggestion` writes a local `open` cultivation record) without waking any model.
 */
import { join } from 'node:path'
import {
  advanceNoticeSeq,
  appendDutyCorrection,
  applySuggestionReceipt,
  decodeHubNoticePayload,
  upsertIncomingSuggestion,
  upsertSignoffRequest,
} from '../../lib/company/collaboration-inbox.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { nodeCultivationStorage } from '../cultivation/cultivation-storage.ts'
import type { HubMessageView } from '../hub/hub-store.ts'
import { readCollaborationInbox, updateCollaborationInbox } from './collaboration-inbox-store.ts'

export interface RouteHubNoticeInput {
  readonly workspace: string
  readonly self: string
  readonly message: HubMessageView
  readonly deliverOwnerAnswer: (message: HubMessageView, text: string) => void
  readonly nowIso?: string
}

export function routeIncomingHubNotice(input: RouteHubNoticeInput): void {
  const { workspace, self, message } = input
  const nowIso = input.nowIso ?? new Date().toISOString()
  const payload = decodeHubNoticePayload(message.body)
  const hasWorkspace = workspace.trim() !== ''
  if (hasWorkspace && message.seq > 0 && message.seq <= readCollaborationInbox(workspace).lastNoticeSeq) {
    return
  }

  if (payload.kind === 'ignored-invalid') {
    if (hasWorkspace) {
      updateCollaborationInbox(workspace, current => advanceNoticeSeq(current, message.seq))
    }
    return
  }

  if (payload.kind === 'owner-answer') {
    input.deliverOwnerAnswer(message, payload.text)
    if (hasWorkspace) {
      updateCollaborationInbox(workspace, current => advanceNoticeSeq(current, message.seq))
    }
    return
  }

  if (!hasWorkspace) return

  if (payload.kind === 'suggestion') {
    const existing = readCollaborationInbox(workspace).suggestions.find(
      item => item.hubMessageId === message.id || item.suggestionId === payload.suggestionId,
    )
    if (existing !== undefined) {
      updateCollaborationInbox(workspace, current => advanceNoticeSeq(current, message.seq))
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
    ))
    return
  }

  if (payload.kind === 'suggestion-receipt') {
    updateCollaborationInbox(workspace, current => advanceNoticeSeq(
      applySuggestionReceipt(current, payload),
      message.seq,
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
    ))
    return
  }

  if (payload.kind === 'signoff-receipt') {
    updateCollaborationInbox(workspace, current => advanceNoticeSeq({
      ...current,
      signoffRequests: current.signoffRequests.map(item => (
        payload.requestId !== undefined && item.requestId === payload.requestId
          ? {
            ...item,
            status: 'decided' as const,
            decision: payload.decision,
            signoffPath: payload.path,
            decidedAt: payload.decidedAt,
          }
          : item
      )),
    }, message.seq))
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
  ))
}
