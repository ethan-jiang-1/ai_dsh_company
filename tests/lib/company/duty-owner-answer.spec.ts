import { describe, expect, it } from 'vitest'
import { dutyNeedsOwnerText, ownerAnswerOrigin, ownerTextFallbackOrigin } from '../../../packages/company-pack/src/lib/company/duty-owner-answer.ts'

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

  // 负例留证 2026-12-20：BUG-823 —— `ownerTextFallbackOrigin` 在普通用户轮次不清 origin 且误匹配过去时，
  //   `ownerAnswerOrigin` 逆向扫描越过 `turn/end` 与普通用户消息绑回旧 consult（红）。
  it('BUG-823：普通用户轮次终止 origin 回溯且过去时确认不触发 text fallback', async () => {
    const { dutyNeedsOwnerText, ownerTextFallbackOrigin } = await import('../../../packages/company-pack/src/lib/company/duty-owner-answer.ts')
    const src = { kind: 'company-consult', from: 'ceo', threadKey: 'ceo-s1', consultId: 'c1' }
    const events = [
      { type: 'user/message', data: { source: src, content: [{ type: 'text', text: 'check margin' }] } },
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '需要 CFO 本人批准。' }] } } },
      { type: 'turn/end', data: { reason: { kind: 'completed' } } },
      { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'approved 15%' }] } },
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '已记录 CFO 本人批准 15% 折扣的决定。' }] } } },
      { type: 'turn/end', data: { reason: { kind: 'completed' } } },
    ]
    expect(ownerTextFallbackOrigin(events)).toBeUndefined()
    expect(dutyNeedsOwnerText('已记录 CFO 本人批准 15% 折扣的决定。')).toBe(false)
    expect(dutyNeedsOwnerText('已收到请求，需要 CFO 本人批准。')).toBe(true)
    expect(dutyNeedsOwnerText('已记录你的问题，还需要 CFO 本人签核。')).toBe(true)
    expect(dutyNeedsOwnerText('已记录 CFO 的建议，待 CFO 本人批准。')).toBe(true)
    expect(dutyNeedsOwnerText('已记录 CFO 本人批准的 10% 方案，当前 15% 折扣由 CFO 本人决定。')).toBe(true)
    expect(ownerAnswerOrigin([...events, { type: 'tool/call', data: { name: 'ask_user_question', callId: 'q2' } }], 'q2')).toBeUndefined()
  })
})


// 负例留证 2026-12-21：BUG-838 —— 真 DSH 在 consult 后注入 time-context/runtime-context user/message，
//   BUG-823 的非 consult 清空逻辑把所有 owner 回答回传判成 undefined（红）；忽略合成来源后绿。
describe('BUG-838：真实 DSH 合成上下文消息不打断 owner 回答关联', () => {
  it('BUG-838：time-context / runtime-context 插在 consult 与 ask 之间仍正确归属和扫出文本回退', () => {
    const consult = { kind: 'company-consult', from: 'ceo', threadKey: 't838', consultId: 'c838' }
    const events = [
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'user/message', data: { source: consult, content: [{ type: 'text', text: 'check margin' }] } },
      { type: 'user/message', data: { source: { kind: 'time-context', form: 'snapshot' }, content: [{ type: 'text', text: 'now=...' }] } },
      { type: 'user/message', data: { source: { kind: 'runtime-context' }, content: [{ type: 'text', text: 'cwd=...' }] } },
      { type: 'tool/call', data: { name: 'ask_user_question', callId: 'q838' } },
      { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: '需要 CFO 本人批准。' }] } } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ]
    expect(ownerAnswerOrigin(events, 'q838')).toEqual({ from: 'ceo', threadKey: 't838', consultId: 'c838' })
    expect(ownerTextFallbackOrigin(events)).toEqual({ from: 'ceo', threadKey: 't838', consultId: 'c838' })
    // A real human follow-up still clears origination (BUG-823 privacy boundary).
    const withHuman = [...events, { type: 'user/message', data: { source: { kind: 'user' } } }]
    expect(ownerAnswerOrigin(withHuman, 'q838')).toEqual({ from: 'ceo', threadKey: 't838', consultId: 'c838' })
    expect(ownerTextFallbackOrigin(withHuman)).toBeUndefined()
  })
})

// 负例留证 2026-12-22：BUG-972 —— 切换新 company-consult 未清空旧 lastText 致本人答复错路由。
describe('BUG-972：新 company-consult 重置 lastText', () => {
  it('BUG-972：c1 需要本人批准后新来 c2 无文本结束回合时不得错路由到 c2', () => {
    const events = [
      { type: 'user/message', data: { source: { kind: 'company-consult', from: 'cfo', threadKey: 't1', consultId: 'c1' } } },
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '需要本人批准。' }] } } },
      { type: 'turn/end', data: { reason: { kind: 'completed' } } },
      { type: 'user/message', data: { source: { kind: 'company-consult', from: 'coo', threadKey: 't2', consultId: 'c2' } } },
      { type: 'turn/end', data: { reason: { kind: 'completed' } } },
    ]
    expect(ownerTextFallbackOrigin(events)).toBeUndefined()
  })
})

// 负例留证 2026-12-23：BUG-1043 —— subagentRetryDecision 放行 NaN/-1；dutyNeedsOwnerText 全局否定吞掉后句待签条款。
describe('BUG-1043：retry attempt 守卫与 dutyNeedsOwnerText 分句判断', () => {
  it('BUG-1043：NaN/-1 返回 retry:false；前句无需本人不吞后句需要本人批准', async () => {
    const { subagentRetryDecision } = await import('../../../packages/company-pack/src/lib/delegation/retry-policy.ts')
    expect(subagentRetryDecision('error', Number.NaN, true).retry).toBe(false)
    expect(subagentRetryDecision('error', -1, true).retry).toBe(false)
    expect(dutyNeedsOwnerText('A 项无需本人签核。B 项需要本人批准。')).toBe(true)
    expect(dutyNeedsOwnerText('无需本人签核，已完成。')).toBe(false)
  })
})

// 负例留证 2026-12-23：BUG-1069 —— dutyNeedsOwnerText 漏切逗号分隔子句，将「无需本人签核，但需要本人批准」判成 false。
describe('BUG-1069：dutyNeedsOwnerText 逗号转折子句切分', () => {
  it('BUG-1069：同句逗号分隔的否定 + 需要本人批准返回 true，纯否定仍返回 false', () => {
    expect(dutyNeedsOwnerText('无需本人签核，但需要本人批准')).toBe(true)
    expect(dutyNeedsOwnerText('无需本人签核但需要本人批准')).toBe(true)
    expect(dutyNeedsOwnerText('不用owner确认, 不过需要owner批准')).toBe(true)
    expect(dutyNeedsOwnerText('无需本人签核，已完成')).toBe(false)
    expect(dutyNeedsOwnerText('需要本人先了解背景，再签核')).toBe(true)
    expect(dutyNeedsOwnerText('请本人查阅附件，并批准')).toBe(true)
  })
})
