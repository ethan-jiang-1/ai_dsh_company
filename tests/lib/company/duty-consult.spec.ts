/**
 * 值班 consult→turn 归属（S1）：
 * 证明：只按本次 consult 的 user message id 所在 turn 的 assistant 文本成答；
 *       其他轮/owner 后续轮/旧 assistant 不串答；blocked/aborted/无文本不回落旧答复。
 * 不证明：真实 AgentLoop 发布、事件顺序或 provider/HTTP 接线（另见值班外壳与真实车道）。
 */
import { describe, expect, it } from 'vitest'
import {
  DutyConsultTracker,
  type DutyConsultEvent,
} from '../../../packages/company-pack/src/lib/company/duty-consult.ts'

const start = (turn: number): DutyConsultEvent => ({ type: 'turn/start', turn })
const user = (id: string): DutyConsultEvent => ({ type: 'user/message', id })
const assistant = (turn: number, text: string): DutyConsultEvent => ({
  type: 'assistant/message',
  turn,
  content: [{ type: 'text', text }],
})
const end = (turn: number, reason: string): DutyConsultEvent => ({ type: 'turn/end', turn, reason })

describe('Scenario: 值班 consult 只从自己的 message id 所在 turn 取答案', () => {
  it('Given 旧轮已有旧 assistant，When 本次 consult 在 turn 7 完成，Then 返回 turn 7 文本', () => {
    const tracker = new DutyConsultTracker('consult-msg')
    expect(tracker.observe(start(6))).toBeUndefined()
    expect(tracker.observe(assistant(6, 'OLD-ANSWER'))).toBeUndefined()
    expect(tracker.observe(end(6, 'completed'))).toBeUndefined()
    tracker.observe(start(7))
    tracker.observe(user('some-other-message'))
    tracker.observe(user('consult-msg'))
    tracker.observe(assistant(7, 'NEW-ANSWER'))
    expect(tracker.observe(end(7, 'completed'))).toEqual({ kind: 'completed', text: 'NEW-ANSWER' })
    expect(tracker.turn).toBe(7)
  })

  it('Given 本次 turn 有多个 assistant，When 完成，Then 取最后一条非空文本', () => {
    const tracker = new DutyConsultTracker('consult-msg')
    tracker.observe(start(1))
    tracker.observe(user('consult-msg'))
    tracker.observe(assistant(1, 'first'))
    tracker.observe(assistant(1, '   '))
    tracker.observe(assistant(1, 'final'))
    expect(tracker.observe(end(1, 'completed'))).toEqual({ kind: 'completed', text: 'final' })
  })

  it('Given 本次 consult 完成后 owner followup 在自己的轮回答，When 后续事件到达，Then 不再改本次结果', () => {
    const tracker = new DutyConsultTracker('consult-msg')
    tracker.observe(start(2))
    tracker.observe(user('consult-msg'))
    tracker.observe(assistant(2, 'CONSULT-ANSWER'))
    expect(tracker.observe(end(2, 'completed'))).toEqual({ kind: 'completed', text: 'CONSULT-ANSWER' })
    tracker.observe(start(3))
    tracker.observe(user('owner-msg'))
    tracker.observe(assistant(3, 'OWNER-ANSWER'))
    expect(tracker.observe(end(3, 'completed'))).toEqual({ kind: 'completed', text: 'CONSULT-ANSWER' })
  })

  it('Given 本次 turn blocked/aborted/error，When 结束，Then 不返回旧 assistant 或任何文本', () => {
    for (const reason of ['blocked', 'aborted', 'error'] as const) {
      const tracker = new DutyConsultTracker('consult-msg')
      tracker.observe(start(4))
      tracker.observe(assistant(4, 'STALE-TURN-TEXT'))
      tracker.observe(user('consult-msg'))
      tracker.observe(assistant(4, 'PARTIAL-TEXT'))
      const outcome = tracker.observe(end(4, reason))
      expect(outcome, reason).toEqual({ kind: reason === 'blocked' ? 'blocked' : reason === 'aborted' ? 'aborted' : 'error' })
    }
  })

  it('Given completed 但本轮没有 assistant 文本，Then empty 而不是上一轮旧答复', () => {
    const tracker = new DutyConsultTracker('consult-msg')
    tracker.observe(start(1))
    tracker.observe(assistant(1, 'OLD'))
    tracker.observe(end(1, 'completed'))
    tracker.observe(start(5))
    tracker.observe(user('consult-msg'))
    expect(tracker.observe(end(5, 'completed'))).toEqual({ kind: 'empty' })
  })

  it('Given 其他轮 assistant 穿插，When 本轮完成，Then 只用本轮 turn 号的文本', () => {
    const tracker = new DutyConsultTracker('consult-msg')
    tracker.observe(start(8))
    tracker.observe(user('consult-msg'))
    tracker.observe(assistant(9, 'OTHER-TURN'))
    tracker.observe(assistant(8, 'MINE'))
    expect(tracker.observe(end(8, 'completed'))).toEqual({ kind: 'completed', text: 'MINE' })
  })

  // 负例留证 2026-12-20：BUG-823 —— `DutyConsultTracker` 吸收早于 `consultTurn` 或他轮的 `tool/result(pending)`（红）。
  it('BUG-823：忽略 consultTurn 之前或不同 turn 的 tool/result(pending)', () => {
    const tracker = new DutyConsultTracker('c2-msg')
    tracker.observe({ type: 'tool/result', callId: 'ask-from-turn-1', pending: true })
    tracker.observe(start(2))
    tracker.observe(user('c2-msg'))
    tracker.observe({ type: 'tool/result', callId: 'ask-wrong-turn', pending: true, turn: 1 })
    tracker.observe(assistant(2, 'Clean tier1 answer'))
    expect(tracker.observe(end(2, 'completed'))).toEqual({ kind: 'completed', text: 'Clean tier1 answer' })
    expect(tracker.pendingOwnerQuestions).toEqual([])
  })
})
