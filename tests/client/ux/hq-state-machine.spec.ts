// 负例留证 2026-12-23：若 `charterForScope` 返回旧工作区底牌，或规则/协作桶状态机允许
// `revoking` 与 `verifying` / `correcting` 与 `rejecting` 等互斥态并存，本测试立即红。
/** Unit tests for the discriminated-union state machines in `hq-state.ts`. */
import { describe, expect, it } from 'vitest'
import {
  activeBucketBusyKey,
  beginBucketBusy,
  beginCorrectConsult,
  beginRejectSuggestion,
  beginRequestSignoff,
  beginRevokeRule,
  beginVerifyRule,
  charterForScope,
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
    }
    expect(charterForScope(ready, 's1::/ws1')).toMatchObject({
      loaded: true,
      policyFileTruncated: true,
      policyItemsTruncated: false,
    })
    expect(charterForScope(ready, 's2::/ws2')).toEqual({
      loaded: false,
      charter: null,
      policyLines: [],
      policyFileTruncated: false,
      policyItemsTruncated: false,
    })
  })

  it('RulesActionState enforces mutual exclusion across idle, revoking, and verifying', () => {
    const state = resetActionState()
    expect(state).toEqual({ kind: 'idle' })

    const revoking = beginRevokeRule('ceo:rule-1')
    expect(revoking).toEqual({ kind: 'revoking', slug: 'ceo:rule-1' })
    expect(updateVerifyEvidence(revoking, 'ignored')).toEqual(revoking)
    expect(setVerifyBusy(revoking, true)).toEqual(revoking)

    let verifying = beginVerifyRule('rec-1')
    expect(verifying).toEqual({ kind: 'verifying', recordId: 'rec-1', evidence: '', busy: false })
    verifying = updateVerifyEvidence(verifying, 'passed smoke')
    verifying = setVerifyBusy(verifying, true)
    expect(verifying).toEqual({ kind: 'verifying', recordId: 'rec-1', evidence: 'passed smoke', busy: true })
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
  })
})
