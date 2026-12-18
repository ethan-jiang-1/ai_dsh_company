import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DutyOwnerAnswerEventLike } from '../../../packages/company-pack/src/lib/company/duty-owner-answer.ts'
import { HubStore } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer, type HubServerHandle } from '../../../packages/company-pack/src/host/hub/hub-server.ts'
import {
  startOwnerAnswerRelay,
  type OwnerAnswerRelayEvent,
  type OwnerAnswerRelayListener,
  type OwnerAnswerRelaySession,
} from '../../../packages/company-pack/src/host/company-node/owner-answer-relay.ts'

let store: HubStore
let server: HubServerHandle

const waitFor = async (predicate: () => boolean, timeoutMs = 2000): Promise<void> => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error('condition not met before timeout')
}

beforeEach(async () => {
  store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
  server = await startHubServer({ store, adminToken: 'admin', port: 0 })
  store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
  store.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
})
afterEach(async () => {
  await server.close()
  store.close()
})

const history: DutyOwnerAnswerEventLike[] = [
  {
    seq: 1,
    type: 'user/message',
    data: { id: 'consult-msg', content: [], source: { kind: 'company-consult', from: 'ceo', threadKey: 'thread-1', consultId: 'consult-1' } },
  },
  { seq: 2, type: 'tool/call', data: { name: 'ask_user_question', callId: 'ask-1' } },
]

const textFallbackHistory: DutyOwnerAnswerEventLike[] = [
  {
    seq: 1,
    type: 'user/message',
    data: { id: 'consult-msg', content: [], source: { kind: 'company-consult', from: 'ceo', threadKey: 'thread-1', consultId: 'consult-1' } },
  },
  {
    seq: 2,
    type: 'assistant/message',
    data: { turn: 1, message: { id: 'assistant-1', content: [{ type: 'text', text: '这笔折扣需要 CFO 本人签核。' }] } },
  },
  { seq: 3, type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
  { seq: 4, type: 'user/message', data: { id: 'owner-msg', content: [], source: { kind: 'user' } } },
]

function harness(historyEvents: readonly DutyOwnerAnswerEventLike[]) {
  const listeners: OwnerAnswerRelayListener[] = []
  const scope = {
    subscribe: (listener: OwnerAnswerRelayListener) => {
      listeners.push(listener)
      return () => { const i = listeners.indexOf(listener); if (i >= 0) listeners.splice(i, 1) }
    },
  }
  const stop = startOwnerAnswerRelay({
    subscribe: scope.subscribe,
    seat: 'cfo',
    hubUrl: server.url,
    token: 'cfo-token',
  })
  const session: OwnerAnswerRelaySession = { id: 'duty-abc-g1', snapshotEvents: () => historyEvents }
  const emit = (event: OwnerAnswerRelayEvent): void => { for (const listener of listeners) listener(session, event) }
  return { emit, stop }
}

describe('node-wide owner-answer relay', () => {
  it('late user-question-reply turn posts a Hub notice to the original requester, even without the in-memory watcher', async () => {
    const { emit, stop } = harness(history)
    try {
      emit({ type: 'turn/start', data: { turn: 2 } })
      emit({
        type: 'user/message', data: {
          id: 'answer-msg', content: [{ type: 'text', text: 'APPROVED' }],
          source: { kind: 'user-question-reply', callId: 'ask-1', outcome: 'answered' },
        },
      })
      emit({
        type: 'assistant/message', data: { turn: 2, message: { content: [{ type: 'text', text: 'FINAL-AFTER-ANSWER' }] } },
      })
      emit({ type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
      await waitFor(() => store.listMessages({ seat: 'ceo', since: 0 }).some(m => m.kind === 'notice'))
      const notice = store.listMessages({ seat: 'ceo', since: 0 }).find(m => m.kind === 'notice')
      expect(notice?.body).toContain('FINAL-AFTER-ANSWER')
      expect(notice).toMatchObject({ fromSeat: 'cfo', toSeat: 'ceo', threadKey: 'thread-1', parentId: 'consult-1' })
    } finally {
      stop()
    }
  })

  it('manual owner reply after a text-fallback duty answer also posts a notice', async () => {
    const { emit, stop } = harness(textFallbackHistory)
    try {
      emit({ type: 'turn/start', data: { turn: 2 } })
      emit({ type: 'user/message', seq: 4, data: { id: 'owner-msg', content: [], source: { kind: 'user' } } })
      emit({
        type: 'assistant/message', data: { turn: 2, message: { content: [{ type: 'text', text: 'FINAL-OWNER-ANSWER' }] } },
      })
      emit({ type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
      await waitFor(() => store.listMessages({ seat: 'ceo', since: 0 }).some(m => m.kind === 'notice'))
      const notice = store.listMessages({ seat: 'ceo', since: 0 }).find(m => m.kind === 'notice')
      expect(notice?.body).toContain('FINAL-OWNER-ANSWER')
      expect(notice).toMatchObject({ fromSeat: 'cfo', threadKey: 'thread-1', parentId: 'consult-1' })
    } finally {
      stop()
    }
  })
})
