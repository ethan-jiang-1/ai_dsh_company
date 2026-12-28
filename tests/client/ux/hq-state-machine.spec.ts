// 负例留证 2026-12-23：若 `charterForScope` 返回旧工作区底牌，或规则/协作桶状态机允许
// `revoking` 与 `verifying` / `correcting` 与 `rejecting` 等互斥态并存，本测试立即红。
// 负例留证 2026-12-27：若 `beginHistoryScan` 在 `idsKey` 变化时仍保留旧 `lastKnown` 或 `isHistoryScanInFlight` 忽略 `ready` 态，BUG-1212 用例立即红。
/** Unit tests for the discriminated-union state machines in `hq-state.ts`. */
import { describe, expect, it } from 'vitest'
import {
  activeBucketBusyKey,
  beginBucketBusy,
  beginCorrectConsult,
  beginHistoryScan,
  beginScopeEpoch,
  beginRejectSuggestion,
  beginRequestSignoff,
  beginRevokeRule,
  beginVerifyRule,
  charterForScope,
  clearCompletedBucketAction,
  disableHistoryScan,
  EMPTY_HISTORY_STATE,
  failHistoryScan,
  finishHistoryScan,
  historyDataOf,
  initialHistoryScanState,
  isCurrentScopeEpoch,
  isHistoryScanInFlight,
  isRulesActionBusy,
  resetActionState,
  setBucketActionBusy,
  setVerifyBusy,
  updateBucketDraft,
  updateSignoffDraft,
  updateVerifyEvidence,
  type CharterLoadState,
} from '../../../packages/company-pack/src/client/ux/hq-state.ts'

describe('HQ discriminated-union state machines', () => {
  it('charterForScope rejects stale workspace data and loading state', () => {
    const loading: CharterLoadState = { kind: 'loading', scopeKey: 's1::/ws1' }
    expect(charterForScope(loading, 's1::/ws1')).toEqual({
      loaded: false,
      charter: null,
      policyLines: [],
      policyFileTruncated: false,
      policyItemsTruncated: false,
      charterTruncated: false,
    })

    const ready: CharterLoadState = {
      kind: 'ready',
      scopeKey: 's1::/ws1',
      charter: {
        company: 'Acme',
        productName: 'Widget',
        productType: 'business-software',
        timeZone: 'UTC',
        isSample: false,
      },
      policyLines: [{ label: 'Budget', detail: '10k' }],
      policyFileTruncated: true,
      policyItemsTruncated: false,
      charterTruncated: true,
    }
    expect(charterForScope(ready, 's1::/ws1')).toMatchObject({
      loaded: true,
      policyFileTruncated: true,
      policyItemsTruncated: false,
      charterTruncated: true,
    })
    expect(charterForScope(ready, 's2::/ws2')).toEqual({
      loaded: false,
      charter: null,
      policyLines: [],
      policyFileTruncated: false,
      policyItemsTruncated: false,
      charterTruncated: false,
    })
  })

  it('RulesActionState enforces mutual exclusion across idle, revoking, and verifying', () => {
    const state = resetActionState()
    expect(state).toEqual({ kind: 'idle' })
    expect(isRulesActionBusy(state)).toBe(false)

    const revoking = beginRevokeRule('ceo:rule-1')
    expect(revoking).toEqual({ kind: 'revoking', slug: 'ceo:rule-1' })
    expect(isRulesActionBusy(revoking)).toBe(true)
    expect(updateVerifyEvidence(revoking, 'ignored')).toEqual(revoking)
    expect(setVerifyBusy(revoking, true)).toEqual(revoking)

    let verifying = beginVerifyRule('rec-1')
    expect(verifying).toEqual({ kind: 'verifying', recordId: 'rec-1', evidence: '', busy: false })
    expect(isRulesActionBusy(verifying)).toBe(false)
    verifying = updateVerifyEvidence(verifying, 'passed smoke')
    verifying = setVerifyBusy(verifying, true)
    expect(verifying).toEqual({ kind: 'verifying', recordId: 'rec-1', evidence: 'passed smoke', busy: true })
    expect(isRulesActionBusy(verifying)).toBe(true)
    expect(resetActionState()).toEqual({ kind: 'idle' })
  })

  it('CollaborationBucketActionState enforces mutual exclusion across correcting, rejecting, signoff, and busy', () => {
    let state = beginCorrectConsult('c-1', 'old')
    expect(activeBucketBusyKey(state)).toBeNull()
    state = updateBucketDraft(state, 'new correction')
    state = setBucketActionBusy(state, 'correct:c-1', true)
    expect(activeBucketBusyKey(state)).toBe('correct:c-1')
    expect(state).toEqual({ kind: 'correcting', consultId: 'c-1', draft: 'new correction', busy: true })
    state = setBucketActionBusy(state, 'correct:c-1', false)
    expect(activeBucketBusyKey(state)).toBeNull()

    state = beginRejectSuggestion('s-1')
    state = updateBucketDraft(state, 'not needed')
    expect(state).toEqual({ kind: 'rejecting', suggestionId: 's-1', draft: 'not needed', busy: false })
    expect(updateSignoffDraft(state, { slug: 'ignored' })).toEqual(state)

    state = beginRequestSignoff('cfo')
    state = updateSignoffDraft(state, { slug: 'deal-1', line: 'budget', summary: 'approve' })
    expect(state).toEqual({
      kind: 'requesting-signoff',
      role: 'cfo',
      slug: 'deal-1',
      line: 'budget',
      summary: 'approve',
      busy: false,
    })
    state = setBucketActionBusy(state, 'signoff:cfo', true)
    expect(activeBucketBusyKey(state)).toBe('signoff:cfo')

    const busy = beginBucketBusy('pulse-toggle')
    expect(activeBucketBusyKey(busy)).toBe('pulse-toggle')
    expect(setBucketActionBusy(busy, 'pulse-toggle', false)).toEqual({ kind: 'idle' })

    // Unrelated busy action must preserve open drafts across correcting/rejecting/requesting-signoff
    let draftState = updateBucketDraft(beginCorrectConsult('c-9'), 'keep my draft')
    draftState = setBucketActionBusy(draftState, 'adopt:x', true)
    expect(activeBucketBusyKey(draftState)).toBe('adopt:x')
    expect(draftState).toMatchObject({ kind: 'correcting', consultId: 'c-9', draft: 'keep my draft', busy: false, unrelatedBusyKey: 'adopt:x' })
    draftState = setBucketActionBusy(draftState, 'adopt:x', false)
    expect(activeBucketBusyKey(draftState)).toBeNull()
    expect(draftState).toEqual({ kind: 'correcting', consultId: 'c-9', draft: 'keep my draft', busy: false, unrelatedBusyKey: undefined })

    // clearCompletedBucketAction only resets the matching completed action and preserves newer unrelated drafts
    expect(clearCompletedBucketAction(beginCorrectConsult('c-1', 'old'), { kind: 'correcting', consultId: 'c-1' })).toEqual({ kind: 'idle' })
    const newer = beginRequestSignoff('cfo')
    expect(clearCompletedBucketAction(newer, { kind: 'correcting', consultId: 'c-1' })).toEqual(newer)
    expect(clearCompletedBucketAction(beginRejectSuggestion('s-1', 'no'), { kind: 'rejecting', suggestionId: 's-1' })).toEqual({ kind: 'idle' })
    expect(clearCompletedBucketAction(newer, { kind: 'rejecting', suggestionId: 's-1' })).toEqual(newer)
    expect(clearCompletedBucketAction(newer, { kind: 'requesting-signoff', role: 'cfo' })).toEqual({ kind: 'idle' })
    expect(clearCompletedBucketAction(newer, { kind: 'requesting-signoff', role: 'ceo' })).toEqual(newer)
  })

  it('HqHistoryScanState unifies disabled, loading(lastKnown), and ready states without overlapping booleans (BUG-1212)', () => {
    expect(initialHistoryScanState(false)).toEqual({ kind: 'disabled' })
    expect(isHistoryScanInFlight(disableHistoryScan(), false, true)).toBe(false)
    expect(historyDataOf(disableHistoryScan())).toEqual(EMPTY_HISTORY_STATE)

    const init = initialHistoryScanState(true)
    expect(init).toEqual({ kind: 'loading', idsKey: '', lastKnown: EMPTY_HISTORY_STATE })
    expect(isHistoryScanInFlight(init, false, true)).toBe(true)
    expect(isHistoryScanInFlight(init, true, true)).toBe(false)
    expect(isHistoryScanInFlight(init, false, false)).toBe(false)

    const scannedData = { items: [], asksCapped: 1, scanned: 2, failed: 0, window: 'some' as const }
    const ready = finishHistoryScan('s1', scannedData)
    expect(historyDataOf(ready)).toEqual(scannedData)
    expect(isHistoryScanInFlight(ready, false, true)).toBe(false)
    expect(isHistoryScanInFlight(finishHistoryScan('s1', EMPTY_HISTORY_STATE), false, true)).toBe(true)

    // Same idsKey preserves lastKnown during pulse refresh; changed idsKey clears stale data
    const refreshing = beginHistoryScan(ready, 's1')
    expect(refreshing).toEqual({ kind: 'loading', idsKey: 's1', lastKnown: scannedData })
    expect(historyDataOf(refreshing)).toEqual(scannedData)
    expect(beginHistoryScan(refreshing, 's1')).toEqual({ kind: 'loading', idsKey: 's1', lastKnown: scannedData })
    expect(beginHistoryScan(ready, 's2')).toEqual({ kind: 'loading', idsKey: 's2', lastKnown: EMPTY_HISTORY_STATE })
    expect(beginHistoryScan(disableHistoryScan(), 's3')).toEqual({ kind: 'loading', idsKey: 's3', lastKnown: EMPTY_HISTORY_STATE })

    const failed = failHistoryScan('s2', 3)
    expect(failed).toEqual({
      kind: 'ready',
      idsKey: 's2',
      data: { items: [], asksCapped: 0, scanned: 0, failed: 3, window: 'none' },
    })
    expect(isHistoryScanInFlight(failed, false, true)).toBe(false)
  })
})

describe('scope epoch (W4 ABA)', () => {
  it('A→B→A 回切后旧代际不再 current（单调递增）', () => {
    let e = beginScopeEpoch({ key: 'A', epoch: 0 }, 'A')
    expect(e.epoch).toBe(0)
    const a0 = e
    e = beginScopeEpoch(e, 'B')
    expect(e.epoch).toBe(1)
    e = beginScopeEpoch(e, 'A')
    expect(e.epoch).toBe(2)
    expect(isCurrentScopeEpoch(e, a0)).toBe(false)
    expect(isCurrentScopeEpoch(e, e)).toBe(true)
  })
})
