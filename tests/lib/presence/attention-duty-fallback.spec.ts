/**
 * duty 文本兜底 (S1 accepted): 值班会话轮的已完成 assistant 文本点名 `本人 | owner` 时
 * 折叠成 question 待办；各种畸形事件与 turn/end 理由缺省都不能误报。
 */
import { describe, expect, it } from 'vitest'
import {
  buildApprovalCopy,
  mergeAttention,
  pendingQuestions,
  type AttentionEventLike,
} from '../../../packages/company-pack/src/lib/presence/attention.ts'

function assistant(time: number, text: string, extra: Record<string, unknown> = {}): AttentionEventLike {
  return {
    type: 'assistant/message',
    time,
    data: { message: { id: `m-${String(time)}`, content: [{ type: 'text', text }], ...extra } },
  }
}

describe('pendingQuestions · duty text fallback', () => {
  it('returns a text-fallback question for a completed duty turn that needs the owner', () => {
    const items = pendingQuestions([
      assistant(100, '这笔折扣需要 CFO 本人确认，请指示。'),
      { type: 'turn/end', time: 110, data: { reason: { kind: 'completed' } } },
    ], 'duty-cfo-1')
    expect(items).toHaveLength(1)
    expect(items[0]?.id).toBe('text-fallback:m-100')
    expect(items[0]?.kind).toBe('question')
    expect(items[0]?.jumpTo).toBe('duty-cfo-1')
  })

  it('drops text that does not ask the owner; user/message resets; incomplete turn resets', () => {
    expect(pendingQuestions([assistant(1, '普通说明已完成。')], 'duty-cfo-2')).toHaveLength(0)
    expect(pendingQuestions([
      assistant(1, '需要本人签核'),
      { type: 'user/message', time: 2, data: {} },
    ], 'duty-cfo-2')).toHaveLength(0)
    expect(pendingQuestions([
      assistant(1, '需要本人签核'),
      { type: 'turn/end', time: 2, data: { reason: { kind: 'interrupted' } } },
    ], 'duty-cfo-2')).toHaveLength(0)
    expect(pendingQuestions([
      assistant(1, '需要本人签核'),
      { type: 'turn/end', time: 2, data: 'not-a-record' },
    ], 'duty-cfo-2')).toHaveLength(0)
    expect(pendingQuestions([
      assistant(1, '需要本人签核'),
      { type: 'turn/end', time: 2, data: { reason: 'not-a-record' } },
    ], 'duty-cfo-2')).toHaveLength(0)
  })

  it('tolerates malformed assistant data/content and non-string message ids', () => {
    expect(pendingQuestions([
      { type: 'assistant/message', time: 1, data: null },
      { type: 'assistant/message', time: 2, data: { message: 'nope' } },
      { type: 'assistant/message', time: 3, data: { message: { content: 'not-array' } } },
      { type: 'assistant/message', time: 4, data: { message: { content: [{ type: 'text', text: '   ' }] } } },
    ], 'duty-cfo-3')).toHaveLength(0)

    const withSeq = pendingQuestions([
      { type: 'assistant/message', time: 5, seq: 9, data: { message: { id: 123, content: [{ type: 'text', text: '需要本人签核' }] } } },
    ], 'duty-cfo-3')
    expect(withSeq[0]?.id).toBe('text-fallback:text-fallback:9')
    expect(withSeq[0]?.time).toBe(5)

    const withoutSeq = pendingQuestions([
      { type: 'assistant/message', time: 5, data: { message: { id: 123, content: [{ type: 'text', text: '需要本人签核' }] } } },
    ], 'duty-cfo-3')
    expect(withoutSeq[0]?.id).toBe('text-fallback:text-fallback:5')
  })

  it('folds signoff approvals with only-line or blank displayReason cleanly without crashing', () => {
    const lineOnly = buildApprovalCopy('request_signoff', 'line only summaryless', { zh: '毛利线' })
    expect(lineOnly.what).toContain('request_signoff')
    const blankDisplay = buildApprovalCopy('request_signoff', '', { zh: '  ', en: '   ' })
    expect(blankDisplay.what).toBe('request_signoff')
  })

  it('deduplicates live and history id-less approvals by content key', () => {
    const live = [{
      kind: 'approval' as const,
      sessionId: 'sess-1',
      what: 'write: file.md',
      since: 100,
    }]
    const history = [{
      kind: 'approval' as const,
      who: 'ceo',
      what: 'write: file.md',
      jumpTo: 'sess-1',
      time: 99,
    }]
    expect(mergeAttention(live, history)).toHaveLength(1)
    const bothLineSummary = buildApprovalCopy('request_signoff', '[毛利线]\n毛利未达标', undefined)
    expect(bothLineSummary.what).toContain('request_signoff')
    expect(pendingQuestions([{ type: 'turn/end', time: 1, data: { reason: { kind: 'completed' } } }], 'duty-cfo-4')).toHaveLength(0)
  })
})
