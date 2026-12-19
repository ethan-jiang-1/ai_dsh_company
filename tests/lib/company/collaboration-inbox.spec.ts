// 负例留证 2026-12-19：若 deriveFourBuckets 在 single-host 泄露多节点条目、未按 chairmanPinned 置顶、
// 或 decodeHubNoticePayload 丢弃旧纯文本 owner-answer 兼容，下列断言即红。
/**
 * 证明什么：结构化 Hub notice 信封编解码（含 S3 旧纯文本 owner-answer 兼容）、持久化协作收件箱
 * 有界去重与解析、以及「找我的事」四桶纯派生契约（single-host 零噪音 / multi-node 四桶齐全）。
 * 不证明什么：node:fs 原子落盘与 Hub HTTP 分发（见 `tests/host/company-node/`）。
 */
import { describe, expect, it } from 'vitest'
import {
  decodeHubNoticePayload,
  deriveFourBuckets,
  EMPTY_COLLABORATION_INBOX,
  encodeHubNoticePayload,
  parseCollaborationInbox,
  upsertDutyAnsweredEntry,
  upsertIncomingSuggestion,
  upsertSignoffRequest,
} from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'

describe('collaboration-inbox (2B-2)', () => {
  it('round-trips every structured notice subtype and keeps plain-text S3 owner-answer compatibility', () => {
    const samples = [
      { kind: 'suggestion' as const, suggestionId: 'sug-1', expectation: 'List assumptions', body: 'Detail', work: 'Q4', chairmanPinned: true },
      { kind: 'suggestion-receipt' as const, suggestionId: 'sug-1', localRecordId: 'rec-1', outcome: 'adopted' as const, methodSlug: 'rule-1', decidedAt: '2026-12-19T00:00:00.000Z' },
      { kind: 'signoff-request' as const, requestId: 'sig-1', line: 'margin-floor', summary: '20% discount', detail: 'Compare A/B', deliverableSlug: 'motion-alpha', requesterSessionId: 'ceo-s1' },
      { kind: 'signoff-receipt' as const, requestId: 'sig-1', deliverableSlug: 'motion-alpha', role: 'cfo', decision: 'allowed-once', path: '.dsh-company/deliverables/motion-alpha/signoffs/cfo.md', decidedAt: '2026-12-19T01:00:00.000Z' },
      { kind: 'duty-correction' as const, consultId: 'c-1', dutySessionId: 'duty-abc-g1', text: 'Corrected floor note' },
    ]
    for (const sample of samples) {
      const encoded = encodeHubNoticePayload(sample)
      expect(decodeHubNoticePayload(encoded)).toEqual(sample)
    }
    const legacy = decodeHubNoticePayload('[cfo duty follow-up - owner answered]\nCFO-OWNER-CONFIRMED')
    expect(legacy).toEqual({
      kind: 'owner-answer',
      text: '[cfo duty follow-up - owner answered]\nCFO-OWNER-CONFIRMED',
    })
    expect(decodeHubNoticePayload('dsh-notice:v1:{broken').kind).toBe('ignored-invalid')
    expect(decodeHubNoticePayload('dsh-notice:v1:{"kind":"future-v9","text":"hi"}').kind).toBe('ignored-invalid')
  })

  it('keeps single-host quiet and produces all four buckets in multi-node mode', () => {
    let inbox = EMPTY_COLLABORATION_INBOX
    inbox = upsertDutyAnsweredEntry(inbox, {
      consultId: 'consult-1',
      dutySessionId: 'duty-1-g1',
      fromSeat: 'ceo',
      threadKey: 'ceo-s1',
      promptSummary: 'Check Q4 margin',
      replySummary: 'Draft margin is 28%',
      status: 'needs-owner',
      updatedAt: '2026-12-19T00:00:00.000Z',
    })
    inbox = upsertDutyAnsweredEntry(inbox, {
      consultId: 'consult-2',
      dutySessionId: 'duty-2-g1',
      fromSeat: 'cmo',
      threadKey: 'cmo-s1',
      promptSummary: 'Promo budget?',
      replySummary: 'Non-final reference',
      status: 'tier1-answered',
      updatedAt: '2026-12-19T00:05:00.000Z',
    })
    inbox = upsertIncomingSuggestion(inbox, {
      hubMessageId: 'msg-regular',
      suggestionId: 'sug-reg',
      fromSeat: 'cmo',
      expectation: 'Peer note',
      body: 'body',
      chairmanPinned: false,
      localRecordId: 'rec-reg',
      status: 'open',
      createdAt: '2026-12-19T00:10:00.000Z',
    })
    inbox = upsertIncomingSuggestion(inbox, {
      hubMessageId: 'msg-chair',
      suggestionId: 'sug-chair',
      fromSeat: 'ceo',
      expectation: 'Chairman note',
      body: 'body',
      chairmanPinned: true,
      localRecordId: 'rec-chair',
      status: 'open',
      createdAt: '2026-12-19T00:01:00.000Z',
    })
    inbox = upsertSignoffRequest(inbox, {
      hubMessageId: 'msg-sig',
      requestId: 'sig-1',
      fromSeat: 'ceo',
      line: 'margin-floor',
      summary: 'ACME 20% off',
      deliverableSlug: 'acme-deal',
      status: 'open',
      createdAt: '2026-12-19T00:12:00.000Z',
    })

    const single = deriveFourBuckets({
      mode: 'single-host',
      self: undefined,
      pendingAttention: [],
      inbox,
    })
    expect(single.multiNodeActive).toBe(false)
    expect(single.actionableCount).toBe(0)
    expect(single.pendingQuestions).toEqual([])
    expect(single.dutyAnswered).toEqual([])
    expect(single.colleagueSuggestions).toEqual([])
    expect(single.signoffRequests).toEqual([])

    const multi = deriveFourBuckets({
      mode: 'multi-node',
      self: 'cfo',
      pendingAttention: [
        {
          kind: 'question',
          jumpTo: 'duty-live-g1',
          detail: 'Need CFO approval',
          at: 1000,
        },
      ],
      inbox,
    })
    expect(multi.multiNodeActive).toBe(true)
    expect(multi.pendingQuestions.map(item => item.dutySessionId)).toEqual(['duty-live-g1', 'duty-1-g1'])
    expect(multi.dutyAnswered.map(item => item.dutySessionId)).toEqual(['duty-2-g1'])
    expect(multi.colleagueSuggestions.map(item => item.suggestionId)).toEqual(['sug-chair', 'sug-reg'])
    expect(multi.signoffRequests.map(item => item.deliverableSlug)).toEqual(['acme-deal'])
    expect(multi.actionableCount).toBe(5)

    const roundTrip = parseCollaborationInbox(JSON.stringify(inbox))
    expect(roundTrip).toEqual(inbox)
  })
})
