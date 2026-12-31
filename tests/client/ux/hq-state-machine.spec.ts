// 负例留证 2026-12-23：若 `charterForScope` 返回旧工作区底牌，或规则/协作桶状态机允许
// `revoking` 与 `verifying` / `correcting` 与 `rejecting` 等互斥态并存，本测试立即红。
// 负例留证 2026-12-27：若 `beginHistoryScan` 在 `idsKey` 变化时仍保留旧 `lastKnown` 或 `isHistoryScanInFlight` 忽略 `ready` 态，BUG-1212 用例立即红。
/** Unit tests for the discriminated-union state machines in `hq-state.ts`. */
import { describe, expect, it, vi } from 'vitest'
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
      companyRawText: null,
      policyRawText: null,
      complexPolicyLabels: [],
      policyRawLines: {},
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
      companyRawText: null,
      policyRawText: null,
      complexPolicyLabels: [],
      policyRawLines: {},
    })
    expect(charterForScope(ready, 's2::/ws2')).toEqual({
      loaded: false,
      charter: null,
      policyLines: [],
      policyFileTruncated: false,
      policyItemsTruncated: false,
      charterTruncated: false,
      companyRawText: null,
      policyRawText: null,
      complexPolicyLabels: [],
      policyRawLines: {},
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

describe('hq-state bucket drafts, busy transitions, storage guards and page reducer', () => {
  it('safeStorage and known-id scan tolerate an absent localStorage', async () => {
    const hq = await import('../../../packages/company-pack/src/client/ux/hq-state.ts')
    vi.stubGlobal('localStorage', undefined)
    try {
      expect(hq.safeStorageGet('k')).toBeNull()
      expect(() => { hq.safeStorageSet('k', 'v') }).not.toThrow()
      expect(() => { hq.safeStorageRemove('k') }).not.toThrow()
      expect(hq.readKnownCultivationIds(new Set(['m1'])).has('m1')).toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('updates drafts, toggles busy flags, and handles safeStorage + hqPageReducer transitions', async () => {
    const hq = await import('../../../packages/company-pack/src/client/ux/hq-state.ts')
    expect(hq.updateBucketDraft({ kind: 'idle' }, 'x')).toEqual({ kind: 'idle' })
    expect(hq.updateBucketDraft({ kind: 'correcting', consultId: 'c1', draft: '', busy: false }, 'fix')).toMatchObject({ draft: 'fix' })
    expect(hq.updateBucketDraft({ kind: 'rejecting', suggestionId: 's1', draft: '', busy: false }, 'no')).toMatchObject({ draft: 'no' })
    expect(hq.updateSignoffDraft({ kind: 'idle' }, { slug: 'a' })).toEqual({ kind: 'idle' })
    expect(hq.updateSignoffDraft(
      { kind: 'requesting-signoff', role: 'cfo', slug: '', line: '', summary: '', busy: false },
      { slug: 's1', line: 'l1', summary: 'sum1' },
    )).toMatchObject({ slug: 's1', line: 'l1', summary: 'sum1' })

    // setBucketActionBusy across correcting / rejecting / requesting-signoff / idle
    const cBusy = hq.setBucketActionBusy({ kind: 'correcting', consultId: 'c1', draft: '', busy: false }, 'correct:c1', true)
    expect(cBusy).toMatchObject({ kind: 'correcting', busy: true })
    expect(hq.setBucketActionBusy(cBusy, 'other', true)).toMatchObject({ unrelatedBusyKey: 'other' })
    expect(hq.setBucketActionBusy(cBusy, 'correct:c1', false)).toMatchObject({ busy: false })
    const rBusy = hq.setBucketActionBusy({ kind: 'rejecting', suggestionId: 's1', draft: '', busy: false }, 'reject:s1', true)
    expect(hq.setBucketActionBusy(rBusy, 'reject:s1', false)).toMatchObject({ busy: false })
    const sBusy = hq.setBucketActionBusy({ kind: 'requesting-signoff', role: 'cfo', slug: '', line: '', summary: '', busy: false }, 'signoff:cfo', true)
    expect(hq.setBucketActionBusy(sBusy, 'signoff:cfo', false)).toMatchObject({ busy: false })
    const iBusy = hq.setBucketActionBusy({ kind: 'idle' }, 'k1', true)
    expect(hq.setBucketActionBusy(iBusy, 'k1', false)).toEqual({ kind: 'idle' })

    // Storage guards when localStorage throws or contains undefined byId entries
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('localStorage', {
      length: 1,
      key: () => { throw new Error('scan-boom') },
      getItem: () => { throw new Error('get-boom') },
      setItem: () => { throw new Error('set-boom') },
      removeItem: () => { throw new Error('rm-boom') },
    })
    try {
      expect(hq.safeStorageGet('k')).toBeNull()
      hq.safeStorageSet('k', 'v')
      hq.safeStorageRemove('k')
      const { zh } = await import('../../../packages/company-pack/src/client/locales.ts')
      const known = hq.readKnownCultivationIds(new Set(['m1']), { skip: undefined, w1: { title: `${zh['hq.cultivationSessionPrefix']}CEO` } })
      expect(known.has('m1')).toBe(true)
      expect(known.has('w1')).toBe(true)
      expect(warnSpy).toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
      warnSpy.mockRestore()
    }

    // unrelatedBusyKey branches on rejecting / requesting-signoff
    expect(hq.setBucketActionBusy(rBusy, 'other-r', true)).toMatchObject({ unrelatedBusyKey: 'other-r' })
    expect(hq.setBucketActionBusy(sBusy, 'other-s', true)).toMatchObject({ unrelatedBusyKey: 'other-s' })
    expect(hq.setBucketActionBusy(hq.setBucketActionBusy(rBusy, 'other-r', true), 'other-r', false)).toMatchObject({ unrelatedBusyKey: undefined })
    expect(hq.setBucketActionBusy(hq.setBucketActionBusy(sBusy, 'other-s', true), 'other-s', false)).toMatchObject({ unrelatedBusyKey: undefined })

    // hqPageReducer transitions including updater functions and scope-changed reset
    let st = hq.INITIAL_HQ_PAGE_STATE
    st = hq.hqPageReducer(st, { type: 'set-rules-filter', next: 'cfo' })
    st = hq.hqPageReducer(st, { type: 'set-rules-feedback', next: prev => `${prev ?? ''}ok` })
    st = hq.hqPageReducer(st, { type: 'set-bucket-feedback', next: 'b-ok' })
    st = hq.hqPageReducer(st, { type: 'set-starter-conflict', conflict: { roleId: 'cfo', prompt: 'p' } })
    st = hq.hqPageReducer(st, { type: 'bump-interface-refresh' })
    st = hq.hqPageReducer(st, { type: 'bump-interface-refresh', next: n => n + 2 })
    st = hq.hqPageReducer(st, { type: 'bump-created-count' })
    st = hq.hqPageReducer(st, { type: 'bump-intent-tick' })
    expect(st).toMatchObject({ rulesFilterRole: 'cfo', rulesFeedback: 'ok', bucketFeedback: 'b-ok', interfaceRefreshTick: 3, createdCount: 1, intentTick: 1 })
    st = hq.hqPageReducer(st, { type: 'scope-changed' })
    expect(st).toMatchObject({ rulesFilterRole: 'all', rulesFeedback: null, bucketFeedback: null })
  })
})
