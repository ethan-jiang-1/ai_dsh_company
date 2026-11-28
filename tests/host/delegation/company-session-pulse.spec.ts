/** Host `companySessionPulse` projection: read-only session pulse for eliminating blind client polling (W4). */
import { describe, expect, it } from 'vitest'
import {
  COMPANY_SESSION_PULSE_KEY,
  companySessionPulseDefinition,
  registerCompanySessionPulse,
} from '../../../packages/company-pack/src/host/delegation/company-session-pulse.ts'

describe('companySessionPulse projection (W4)', () => {
  it('folds signoff calls, delegations, presented deliverables, and turn/end into revisioned wire view', () => {
    let state = companySessionPulseDefinition.init()
    expect(companySessionPulseDefinition.wire.view(state)).toEqual({
      revision: 0,
      pendingSignoffs: 0,
      activeDelegations: 0,
      presentedCount: 0,
    })

    // Unrelated events do not bump revision
    state = companySessionPulseDefinition.apply(state, { type: 'assistant/delta' })
    expect(companySessionPulseDefinition.wire.view(state).revision).toBe(0)

    // request_signoff call & spawn_teammate call
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'c-sign-1', name: 'request_signoff' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'c-del-1', name: 'spawn_teammate' },
    })
    expect(companySessionPulseDefinition.wire.view(state)).toEqual({
      revision: 2,
      pendingSignoffs: 1,
      activeDelegations: 1,
      presentedCount: 0,
    })

    // Matching tool/result resolves pending signoff & delegation
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'c-sign-1', isError: false } },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'c-del-1', isError: false } },
    })
    expect(companySessionPulseDefinition.wire.view(state)).toEqual({
      revision: 4,
      pendingSignoffs: 0,
      activeDelegations: 0,
      presentedCount: 0,
    })

    // approval/asked & approval/answered + deliverables/presented + turn/end
    state = companySessionPulseDefinition.apply(state, {
      type: 'approval/asked',
      data: { id: 'apr-1', toolName: 'request_signoff' },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)
    state = companySessionPulseDefinition.apply(state, {
      type: 'approval/answered',
      data: { id: 'apr-1' },
    })
    state = companySessionPulseDefinition.apply(state, { type: 'deliverables/presented', data: {} })
    state = companySessionPulseDefinition.apply(state, { type: 'turn/end', data: { reason: { kind: 'completed' } } })

    const view = companySessionPulseDefinition.wire.view(state)
    expect(view).toEqual({
      revision: 8,
      pendingSignoffs: 0,
      activeDelegations: 0,
      presentedCount: 1,
      lastTurnEnd: 'completed',
    })
    expect(() => companySessionPulseDefinition.stateSchema.parse(state)).not.toThrow()
    expect(() => companySessionPulseDefinition.wire.viewSchema.parse(view)).not.toThrow()
  })

  it('registers through optional sessionProjections seam and safely no-ops when absent', () => {
    let registered: unknown
    const ctx = {
      inject: (_deps: readonly string[], callback: (scope: unknown) => void) => {
        callback({ sessionProjections: { register: (definition: unknown) => { registered = definition; return () => {} } } })
        return { dispose: async () => {} }
      },
    }
    registerCompanySessionPulse(ctx as never)
    expect((registered as { key?: string }).key).toBe(COMPANY_SESSION_PULSE_KEY)

    // No inject method → no throw
    expect(() => { registerCompanySessionPulse({} as never) }).not.toThrow()
  })
})
