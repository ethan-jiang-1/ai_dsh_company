/** Host `companySessionPulse` projection: read-only session pulse aligned to real DSH SessionEventMap (W4/W5). */
import { Context } from '@deepseek-ai/cordis'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.mjs'
import {
  COMPANY_SESSION_PULSE_KEY,
  COMPANY_SESSION_PULSE_EVENTS,
  companySessionPulseDefinition,
  registerCompanySessionPulse,
} from '../../../packages/company-pack/src/host/delegation/company-session-pulse.ts'
import { DELEGATION_TOOL_KEYS } from '../../../packages/company-pack/src/client/wiring/delegation-keys.ts'

function readVendorKnownSessionEvents(): ReadonlySet<string> {
  const source = readFileSync(
    join(ROOT, 'vendor/dsh/packages/core/session/src/known-event-types.ts'),
    'utf8',
  )
  const block = /KNOWN_SESSION_EVENT_TYPES[\s\S]*?new Set\(\[([\s\S]*?)\]\)/.exec(source)?.[1] ?? ''
  return new Set([...block.matchAll(/'([^']+)'/g)].map(m => m[1]!))
}

describe('companySessionPulse projection (W4)', () => {
  it('only listens to real DSH SessionEventMap event types (zero shadow event names)', () => {
    const known = readVendorKnownSessionEvents()
    expect(known.size).toBeGreaterThan(20)
    for (const eventType of COMPANY_SESSION_PULSE_EVENTS) {
      expect(known.has(eventType), `shadow event type: ${eventType}`).toBe(true)
    }
  })

  it('folds real request_signoff approval/asked -> approval/decided without double-counting or leaking', () => {
    let state = companySessionPulseDefinition.init()
    expect(companySessionPulseDefinition.wire.view(state)).toEqual({
      revision: 0,
      pendingSignoffs: 0,
      activeDelegations: 0,
      delegationCount: 0,
      presentedCount: 0,
    })

    // Unrelated events do not bump revision
    state = companySessionPulseDefinition.apply(state, { type: 'assistant/attempt' })
    expect(companySessionPulseDefinition.wire.view(state).revision).toBe(0)

    // Real DSH request_signoff lifecycle: tool/call -> approval/asked -> approval/decided -> tool/result
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'c-sign-1', name: 'request_signoff' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'approval/asked',
      data: { id: 'apr-1', toolName: 'request_signoff', callId: 'c-sign-1' },
    })
    // Must be 1 (NOT double-counted as 2!)
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)
    const revOnAsked = companySessionPulseDefinition.wire.view(state).revision

    // Real DSH decision event is 'approval/decided' (NOT 'approval/answered')
    state = companySessionPulseDefinition.apply(state, {
      type: 'approval/decided',
      data: { id: 'apr-1', outcome: 'allowed-once' },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).revision).toBeGreaterThan(revOnAsked)

    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'c-sign-1', isError: false } },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(0)
  })

  it('tracks real ask_user_question tool calls settled by user-question-reply or tool/result', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'q-1', name: 'ask_user_question' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'q-2', name: 'ask_user_question' },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(2)

    // Settled via user/message with source.kind === 'user-question-reply'
    state = companySessionPulseDefinition.apply(state, {
      type: 'user/message',
      data: { source: { kind: 'user-question-reply', callId: 'q-1', outcome: 'answered' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)

    // Settled via tool/result
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'q-2', isError: false } },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(0)
  })

  it('tracks all named executive delegation tools (DELEGATION_TOOL_KEYS), spawn_teammate, presented, and turn/end', () => {
    let state = companySessionPulseDefinition.init()
    for (const [idx, toolName] of DELEGATION_TOOL_KEYS.entries()) {
      state = companySessionPulseDefinition.apply(state, {
        type: 'tool/call',
        data: { callId: `c-role-${String(idx)}`, name: toolName },
      })
    }
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'c-team-1', name: 'spawn_teammate' },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(DELEGATION_TOOL_KEYS.length + 1)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(DELEGATION_TOOL_KEYS.length + 1)

    for (let idx = 0; idx < DELEGATION_TOOL_KEYS.length; idx++) {
      state = companySessionPulseDefinition.apply(state, {
        type: 'tool/result',
        data: { message: { toolCallId: `c-role-${String(idx)}`, isError: false } },
      })
    }
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'c-team-1', isError: false } },
    })
    // Subtasks finished: activeDelegations drops to 0, while monotonic delegationCount stays > 0
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(DELEGATION_TOOL_KEYS.length + 1)
    state = companySessionPulseDefinition.apply(state, { type: 'deliverables/presented', data: {} })
    state = companySessionPulseDefinition.apply(state, { type: 'turn/end', data: { reason: { kind: 'completed' } } })

    const view = companySessionPulseDefinition.wire.view(state)
    expect(view).toEqual({
      revision: (DELEGATION_TOOL_KEYS.length + 1) * 2 + 2,
      pendingSignoffs: 0,
      activeDelegations: 0,
      delegationCount: DELEGATION_TOOL_KEYS.length + 1,
      presentedCount: 1,
      lastTurnEnd: 'completed',
    })
    expect(companySessionPulseDefinition.stateVersion).toBe(2)
    expect(() => companySessionPulseDefinition.stateSchema.parse(state)).not.toThrow()
    expect(() => companySessionPulseDefinition.wire.viewSchema.parse(view)).not.toThrow()
  })

  it('registers through optional sessionProjections seam and safely no-ops when absent', async () => {
    const ctx = new Context()
    let registered: unknown
    ctx.provide('sessionProjections', {
      register: (definition: unknown) => {
        registered = definition
        return () => { registered = undefined }
      },
    } as never)
    registerCompanySessionPulse(ctx)
    await Promise.resolve()
    expect((registered as { key?: string }).key).toBe(COMPANY_SESSION_PULSE_KEY)
    await ctx.fiber.dispose()

    const emptyCtx = new Context()
    expect(() => { registerCompanySessionPulse(emptyCtx) }).not.toThrow()
    expect(() => { registerCompanySessionPulse({} as never) }).not.toThrow()
    await emptyCtx.fiber.dispose()
  })

  it('deduplicates repeated pending ids and in-flight delegation callIds, and ignores empty or unknown settlement events', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'q-dup', name: 'ask_user_question' } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'q-dup', name: 'ask_user_question' } })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)

    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'd-dup', name: 'spawn_teammate' } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'd-dup', name: 'spawn_teammate' } })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)

    expect(companySessionPulseDefinition.apply(state, { type: 'tool/result', data: {} })).toBe(state)
    expect(companySessionPulseDefinition.apply(state, { type: 'user/message', data: { source: { kind: 'other' } } })).toBe(state)
    expect(companySessionPulseDefinition.apply(state, { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'q-missing' } } })).toBe(state)
  })
})
