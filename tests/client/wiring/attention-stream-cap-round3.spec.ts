// 负例留证 2026-12-27：streamAttention 每类 slice(-5) 无 capped → 第 6 条静默消失且 hasBoundary=false，BUG-1217 用例红；带 capped 后绿。BUG-1217
/** Round 3 · B1-b streamAttention 每类上限的边界值（BUG-1217）。 */
import { describe, expect, it } from 'vitest'
import {
  hasBoundary,
  streamAttention,
  streamAttentionBounded,
  type AttentionBoundaries,
  type AttentionEventLike,
} from '../../../packages/company-pack/src/lib/presence/attention.ts'

const escalationEvent = (i: number): AttentionEventLike => ({
  type: 'team/message/queued',
  time: 1_000 + i,
  seq: 10 + i,
  data: {
    message: {
      senderName: 'vp-eng',
      content: [{ type: 'text', text: `[NEEDS-CLARIFICATION] question ${i}` }],
    },
  },
})

describe('B1-b · streamAttention 每类上限带 capped 边界（BUG-1217）', () => {
  it('BUG-1217：6 条 escalation → 5 条 + capped=1；hasBoundary 认 streamCapped', () => {
    const events = Array.from({ length: 6 }, (_, i) => escalationEvent(i))
    const bounded = streamAttentionBounded(events, 'lead-a', 'CEO')
    expect(bounded.items).toHaveLength(5)
    expect(bounded.capped).toBe(1)
    expect(streamAttention(events, 'lead-a', 'CEO')).toHaveLength(5)

    const boundaries: AttentionBoundaries = {
      eventsTruncated: false,
      candidates: { total: 1, capped: 0 },
      asksCapped: 0,
      window: 'none',
      failed: 0,
      streamCapped: bounded.capped,
    }
    expect(hasBoundary(boundaries)).toBe(true)
  })
})
