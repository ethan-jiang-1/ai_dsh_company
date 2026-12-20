/**
 * Node-wide owner-answer relay. A duty session can outlive the consult wait and
 * even survive a Host restart; when the owner later answers a continued
 * ask_user_question, the new turn still needs to notify the original requester.
 * This listener is independent of the in-memory consult watcher.
 */
import {
  DutyConsultTracker,
  type DutyConsultEvent,
  type DutyConsultOutcome,
} from '../../lib/company/duty-consult.ts'
import {
  ownerAnswerOrigin,
  ownerTextFallbackOrigin,
  type DutyOwnerAnswerEventLike,
  type DutyOwnerAnswerOrigin,
} from '../../lib/company/duty-owner-answer.ts'
import { isRecord } from '../../lib/shared/guards.ts'
import { encodeHubNoticePayload, upsertDutyAnsweredEntry } from '../../lib/company/collaboration-inbox.ts'
import { updateCollaborationInbox } from './collaboration-inbox-store.ts'
import { postHubNoticeDurably } from './hub-duty.ts'
import type { CompanyHubFetch } from './provider.ts'

export interface OwnerAnswerRelaySession {
  readonly id: string
  snapshotEvents(): readonly DutyOwnerAnswerEventLike[]
}

export interface OwnerAnswerRelayEvent {
  readonly type: string
  readonly data: unknown
  readonly seq?: number
}

export type OwnerAnswerRelayListener = (session: OwnerAnswerRelaySession, event: OwnerAnswerRelayEvent) => void

export interface OwnerAnswerRelayOptions {
  readonly subscribe: (listener: OwnerAnswerRelayListener) => () => void
  readonly seat: string
  readonly hubUrl: string
  readonly token: string
  readonly fetchImpl?: CompanyHubFetch
  readonly onError?: (error: unknown) => void
  readonly workspace?: string
}

interface ActiveRelayTracker {
  readonly tracker: DutyConsultTracker
  readonly origin: DutyOwnerAnswerOrigin
  readonly questionCallId: string
}

interface RelayState {
  turn?: number
  readonly active: Map<string, ActiveRelayTracker>
}

/** Watch all live duty sessions for late owner-answer turns and post a Hub notice. */
export function startOwnerAnswerRelay(options: OwnerAnswerRelayOptions): () => void {
  const sessions = new Map<string, RelayState>()
  const stop = options.subscribe((session, event) => {
    const id = session.id
    if (!id.startsWith('duty-')) return
    let state = sessions.get(id)
    if (state === undefined) {
      state = { active: new Map<string, ActiveRelayTracker>() }
      sessions.set(id, state)
    }
    const mapped = mapRelayEvent(event)
    if (mapped === undefined) return
    if (mapped.type === 'turn/start') {
      state.turn = mapped.turn
      return
    }
    if (mapped.type === 'user/message') {
      let origin: DutyOwnerAnswerOrigin | undefined
      let answerKey: string | undefined
      if (mapped.questionReplyCallId !== undefined) {
        origin = ownerAnswerOrigin(session.snapshotEvents(), mapped.questionReplyCallId)
        answerKey = mapped.questionReplyCallId
      } else if (userMessageSourceKind(event) === 'user') {
        const snapshot = session.snapshotEvents()
        const answerSeq = event.seq
        const beforeAnswer = answerSeq === undefined
          ? snapshot
          : snapshot.filter(item => item.seq !== undefined && item.seq < answerSeq)
        origin = ownerTextFallbackOrigin(beforeAnswer)
        answerKey = mapped.id
      }
      if (origin !== undefined && answerKey !== undefined && state.turn !== undefined) {
        const tracker = new DutyConsultTracker(mapped.id)
        tracker.observe({ type: 'turn/start', turn: state.turn })
        tracker.observe(mapped)
        state.active.set(answerKey, { tracker, origin, questionCallId: answerKey })
      }
      return
    }
    if (state.active.size === 0) return
    const finished: ActiveRelayTracker[] = []
    for (const [key, item] of state.active) {
      const outcome = item.tracker.observe(mapped)
      if (outcome !== undefined) {
        state.active.delete(key)
        finished.push({ ...item })
        const body = ownerAnswerBody(options.seat, outcome)
        if (options.workspace !== undefined && options.workspace.trim() !== '') {
          try {
            updateCollaborationInbox(options.workspace, (current) => {
              const prev = current.dutyAnswered.find(row => row.consultId === item.origin.consultId)
              return upsertDutyAnsweredEntry(current, {
                consultId: item.origin.consultId,
                dutySessionId: id,
                fromSeat: item.origin.from,
                threadKey: item.origin.threadKey,
                promptSummary: prev?.promptSummary ?? '',
                replySummary: body.replace(/\s+/g, ' ').trim().slice(0, 240),
                status: 'owner-answered',
                updatedAt: new Date().toISOString(),
              })
            })
          } catch (error) {
            options.onError?.(error)
          }
        }
        // BUG-807：owner-answer 必须使用 dsh-notice:v1: 信封编码并携带 consultId 与 dutySessionId。
        void postHubNoticeDurably({
          workspace: options.workspace ?? '',
          hubUrl: options.hubUrl,
          token: options.token,
          to: item.origin.from,
          threadKey: item.origin.threadKey,
          body: encodeHubNoticePayload({
            kind: 'owner-answer',
            text: body,
            consultId: item.origin.consultId,
            dutySessionId: id,
          }),
          parentId: item.origin.consultId,
          dedupKey: `owner-answer:${item.origin.consultId}:${item.questionCallId}`,
          ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
        }).catch((error: unknown) => { options.onError?.(error) })
      }
    }
    void finished
  })
  return () => {
    stop()
    sessions.clear()
  }
}

function ownerAnswerBody(seat: string, outcome: DutyConsultOutcome): string {
  if (outcome.kind === 'completed') return `[${seat} duty follow-up - owner answered]\n${outcome.text}`
  return `[${seat} duty follow-up - owner answered]\nowner answer continued, but the duty follow-up ended ${outcome.kind}`
}

function userMessageSourceKind(event: OwnerAnswerRelayEvent): string | undefined {
  if (event.type !== 'user/message') return undefined
  const data = event.data
  if (!isRecord(data)) return undefined
  const source = isRecord(data.source) ? data.source : undefined
  return typeof source?.kind === 'string' ? source.kind : undefined
}

function mapRelayEvent(event: OwnerAnswerRelayEvent): DutyConsultEvent | undefined {
  const data = isRecord(event.data) ? event.data : undefined
  if (event.type === 'turn/start') {
    return typeof data?.turn === 'number' ? { type: 'turn/start', turn: data.turn } : undefined
  }
  if (event.type === 'turn/end') {
    const reason = data !== undefined && isRecord(data.reason) ? data.reason : undefined
    return typeof data?.turn === 'number' && typeof reason?.kind === 'string'
      ? { type: 'turn/end', turn: data.turn, reason: reason.kind }
      : undefined
  }
  if (event.type === 'user/message') {
    if (data === undefined) return undefined
    if (typeof data.id !== 'string') return undefined
    const source = isRecord(data.source) ? data.source : undefined
    const replyCallId = source?.kind === 'user-question-reply' && typeof source.callId === 'string'
      ? source.callId
      : undefined
    return {
      type: 'user/message',
      id: data.id,
      ...(replyCallId === undefined ? {} : { questionReplyCallId: replyCallId }),
    }
  }
  if (event.type === 'assistant/message') {
    const message = data !== undefined && isRecord(data.message) ? data.message : undefined
    const content = message?.content
    if (typeof data?.turn !== 'number' || !Array.isArray(content)) return undefined
    return {
      type: 'assistant/message',
      turn: data.turn,
      content: content.filter(isRecord).map((block) => {
        const type = typeof block.type === 'string' ? block.type : ''
        return type === 'text' && typeof block.text === 'string'
          ? { type, text: block.text }
          : { type }
      }),
    }
  }
  return undefined
}
