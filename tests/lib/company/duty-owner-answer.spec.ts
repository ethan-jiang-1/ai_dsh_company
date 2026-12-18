import { describe, expect, it } from 'vitest'
import { ownerAnswerOrigin } from '../../../packages/company-pack/src/lib/company/duty-owner-answer.ts'

describe('ownerAnswerOrigin：把 owner 延迟回答关联回原 company-consult', () => {
  it('按 ask_user_question 的 callId 找其之前的 company-consult（即使之后又来新 consult）', () => {
    const events = [
      { seq: 1, type: 'user/message', data: { source: { kind: 'company-consult', from: 'ceo', threadKey: 'thread-1', consultId: 'c1' } } },
      { seq: 2, type: 'tool/call', data: { name: 'ask_user_question', callId: 'ask-1' } },
      { seq: 3, type: 'user/message', data: { source: { kind: 'company-consult', from: 'ceo', threadKey: 'thread-2', consultId: 'c2' } } },
      { seq: 4, type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'ask-1' } } },
    ]
    expect(ownerAnswerOrigin(events, 'ask-1')).toEqual({ from: 'ceo', threadKey: 'thread-1', consultId: 'c1' })
  })

  it('缺 ask call 或缺 company-consult 时明确 undefined', () => {
    expect(ownerAnswerOrigin([{ seq: 1, type: 'tool/call', data: { name: 'read', callId: 'ask-1' } }], 'ask-1')).toBeUndefined()
    expect(ownerAnswerOrigin([{ seq: 1, type: 'tool/call', data: { name: 'ask_user_question', callId: 'ask-1' } }], 'ask-1')).toBeUndefined()
    expect(ownerAnswerOrigin([], 'ask-1')).toBeUndefined()
  })
})
