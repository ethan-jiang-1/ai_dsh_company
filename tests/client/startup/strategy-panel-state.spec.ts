// 负例留证 2026-12-27：若 `invalidateStrategySession` 不递增 epoch 则 A->B->A 切回后旧 epoch 1 仍会清除新保存，BUG-1211 用例红。
// 负例留证 2026-12-27：若 `completeStrategyCommit` 不校验 `activeSessionId` 或 `discardStrategyQueue` 不清空队列，跨会话延续或错误横幅被覆盖，BUG-1192/BUG-1234 用例红。
// 负例留证 2026-12-27：若 `feedbackForSession` 不比对 `ownerSessionId`，切到 `sB` 仍会显示 `sA` 的报错横幅，BUG-394 用例红。
/** Unit tests for the discriminated-union state machines in `strategy-panel-state.ts`. */
import { describe, expect, it } from 'vitest'
import {
  beginOrQueueStrategyCommit,
  completeStrategyCommit,
  discardStrategyQueue,
  feedbackForSession,
  initialStrategyFeedbackState,
  initialStrategyMutationState,
  invalidateStrategySession,
  isCurrentStrategyEpoch,
  isStrategyBusy,
  setStrategyErrorFeedback,
} from '../../../packages/company-pack/src/client/startup/strategy-panel-state.ts'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'

describe('StrategyPanel discriminated-union state machines', () => {
  it('enforces monotonic epoch guards across A->B->A session switches (BUG-1211)', () => {
    const sA = asSessionId('s-a')
    const sB = asSessionId('s-b')
    let state = initialStrategyMutationState<string>()
    expect(isStrategyBusy(state)).toBe(false)

    const startA1 = beginOrQueueStrategyCommit(state, sA, 'save-a1')
    state = startA1.state
    expect(startA1.startedEpoch).toBe(1)
    expect(isStrategyBusy(state)).toBe(true)
    expect(isCurrentStrategyEpoch(state, 1)).toBe(true)

    // Switch A -> B invalidates epoch 1
    state = invalidateStrategySession(state)
    expect(isStrategyBusy(state)).toBe(false)
    expect(isCurrentStrategyEpoch(state, 1)).toBe(false)
    expect(completeStrategyCommit(state, 1, sA)).toEqual({ state, nextCommit: null })

    // Switch B -> A starts new save with epoch 3; stale epoch 1 cannot clear it
    const startA2 = beginOrQueueStrategyCommit(state, sA, 'save-a2')
    state = startA2.state
    expect(startA2.startedEpoch).toBe(3)
    expect(isCurrentStrategyEpoch(state, 1)).toBe(false)
    expect(isCurrentStrategyEpoch(state, 3)).toBe(true)
    expect(completeStrategyCommit(state, 1, sA).state).toEqual(state)

    // Also guard discardStrategyQueue against stale epochs
    expect(discardStrategyQueue(state, 1)).toEqual(state)
    expect(discardStrategyQueue(initialStrategyMutationState<string>(), 1)).toEqual({ kind: 'idle', epoch: 0 })
    expect(sB).toBe('s-b')
  })

  it('queues concurrent edits FIFO, discards queue on failure, and skips queued items from other sessions (BUG-1192/1234)', () => {
    const sA = asSessionId('s-a')
    const sB = asSessionId('s-b')
    let state = beginOrQueueStrategyCommit(initialStrategyMutationState<string>(), sA, 'first').state
    const q1 = beginOrQueueStrategyCommit(state, sA, 'second')
    state = q1.state
    expect(q1.startedEpoch).toBeNull()
    const q2 = beginOrQueueStrategyCommit(state, sA, 'third')
    state = q2.state
    expect(state.kind === 'saving' ? state.queue.map(i => i.action) : []).toEqual(['second', 'third'])

    // Normal completion pops FIFO item 'second'
    const step1 = completeStrategyCommit(state, 1, sA)
    expect(step1.nextCommit?.action).toBe('second')
    expect(step1.state.kind === 'saving' ? step1.state.queue.map(i => i.action) : []).toEqual(['third'])

    // Completing when active session changed to sB drops continuation and returns idle
    const wrongSession = completeStrategyCommit(step1.state, 2, sB)
    expect(wrongSession.nextCommit).toBeNull()
    expect(wrongSession.state).toEqual({ kind: 'idle', epoch: 2 })

    // Failure discards queue so queued actions never erase the error banner
    const failing = beginOrQueueStrategyCommit(step1.state, sA, 'fail-me')
    expect(failing.startedEpoch).toBeNull()
    const cleared = discardStrategyQueue(step1.state, 2)
    expect(cleared.kind === 'saving' ? cleared.queue : null).toEqual([])
  })

  it('scopes feedback banner strictly to the owning sessionId (BUG-394)', () => {
    const sA = asSessionId('s-a')
    const sB = asSessionId('s-b')
    expect(feedbackForSession(initialStrategyFeedbackState(), sA)).toBeNull()
    const err = setStrategyErrorFeedback(sA, 'save failed')
    expect(feedbackForSession(err, sA)).toBe('save failed')
    expect(feedbackForSession(err, sB)).toBeNull()
  })
})
