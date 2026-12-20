// 负例留证 2026-12-20：BUG-788 —— owner-answer relay 只发 Hub 通知，不更新本地 needs-owner inbox。
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DutyOwnerAnswerEventLike } from '../../../packages/company-pack/src/lib/company/duty-owner-answer.ts'
import { HubStore } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer, type HubServerHandle } from '../../../packages/company-pack/src/host/hub/hub-server.ts'
import { readCollaborationInbox, writeCollaborationInbox } from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { EMPTY_COLLABORATION_INBOX } from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import {
  startOwnerAnswerRelay,
  type OwnerAnswerRelayEvent,
  type OwnerAnswerRelayListener,
  type OwnerAnswerRelaySession,
} from '../../../packages/company-pack/src/host/company-node/owner-answer-relay.ts'

let store: HubStore
let server: HubServerHandle
const roots: string[] = []
afterEach(() => { while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true }) })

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

function harness(historyEvents: readonly DutyOwnerAnswerEventLike[], workspace?: string) {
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
    ...(workspace === undefined ? {} : { workspace }),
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
  it('BUG-788: late owner-answer relay also clears the local needs-owner inbox row', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'relay-inbox-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      dutyAnswered: [{
        consultId: 'consult-1', dutySessionId: 'duty-abc-g1', fromSeat: 'ceo', threadKey: 'thread-1',
        promptSummary: 'Should we sign?', replySummary: 'needs owner', status: 'needs-owner', updatedAt: 't',
      }],
    })
    const { emit, stop } = harness(history, workspace)
    try {
      emit({ type: 'turn/start', data: { turn: 2 } })
      emit({
        type: 'user/message', data: {
          id: 'answer-msg', content: [{ type: 'text', text: 'APPROVED' }],
          source: { kind: 'user-question-reply', callId: 'ask-1', outcome: 'answered' },
        },
      })
      emit({ type: 'assistant/message', data: { turn: 2, message: { content: [{ type: 'text', text: 'FINAL-AFTER-ANSWER' }] } } })
      emit({ type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
      await waitFor(() => readCollaborationInbox(workspace).dutyAnswered[0]?.status === 'owner-answered')
    } finally {
      stop()
    }
  })

  // 负例留证 2026-12-20：BUG-823 —— `owner-answer-relay` 每会话单槽覆写导致同轮连续 steer 两个答复丢答；
  //   BUG-807 —— `owner-answer-relay` 需以 `dsh-notice:v1:` 信封编码（红）。
  it('BUG-823 / BUG-807：同轮连续 steer 两个答复均以标准信封各自回投', async () => {
    const twoHistory: DutyOwnerAnswerEventLike[] = [
      { seq: 1, type: 'user/message', data: { id: 'c1-msg', content: [], source: { kind: 'company-consult', from: 'ceo', threadKey: 't-1', consultId: 'c-1' } } },
      { seq: 2, type: 'tool/call', data: { name: 'ask_user_question', callId: 'ask-1' } },
      { seq: 3, type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
      { seq: 4, type: 'user/message', data: { id: 'c2-msg', content: [], source: { kind: 'company-consult', from: 'ceo', threadKey: 't-2', consultId: 'c-2' } } },
      { seq: 5, type: 'tool/call', data: { name: 'ask_user_question', callId: 'ask-2' } },
    ]
    const { emit, stop } = harness(twoHistory)
    try {
      emit({ type: 'turn/start', data: { turn: 3 } })
      emit({ type: 'user/message', data: { id: 'r1', content: [{ type: 'text', text: 'A1' }], source: { kind: 'user-question-reply', callId: 'ask-1', outcome: 'answered' } } })
      emit({ type: 'user/message', data: { id: 'r2', content: [{ type: 'text', text: 'A2' }], source: { kind: 'user-question-reply', callId: 'ask-2', outcome: 'answered' } } })
      emit({ type: 'assistant/message', data: { turn: 3, message: { content: [{ type: 'text', text: 'BOTH-ANSWERED' }] } } })
      emit({ type: 'turn/end', data: { turn: 3, reason: { kind: 'completed' } } })
      await waitFor(() => store.listMessages({ seat: 'ceo', since: 0 }).filter(m => m.kind === 'notice').length === 2)
      const notices = store.listMessages({ seat: 'ceo', since: 0 }).filter(m => m.kind === 'notice')
      expect(notices.map(n => n.parentId).sort()).toEqual(['c-1', 'c-2'])
      for (const n of notices) expect(n.body.startsWith('dsh-notice:v1:')).toBe(true)
    } finally {
      stop()
    }
  })
})
