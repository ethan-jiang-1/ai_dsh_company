/** Host `companyDelegationTerminal` projection: pure fold/view. */
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { delegationTerminalDefinition, registerDelegationTerminal } from '../../../packages/company-pack/src/host/delegation/delegation-terminal.ts'

describe('companyDelegationTerminal projection', () => {
  it('folds turn/end reason into view; ignores other events', () => {
    let state = delegationTerminalDefinition.init()
    expect(delegationTerminalDefinition.wire.view(state)).toEqual({})
    state = delegationTerminalDefinition.apply(state, { type: 'turn/start' })
    expect(delegationTerminalDefinition.wire.view(state)).toEqual({})
    state = delegationTerminalDefinition.apply(state, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    expect(delegationTerminalDefinition.wire.view(state)).toEqual({ lastTurnEnd: 'completed' })
    state = delegationTerminalDefinition.apply(state, { type: 'turn/end', data: { reason: { kind: 'interrupted' } } })
    expect(delegationTerminalDefinition.wire.view(state)).toEqual({ lastTurnEnd: 'interrupted' })
    expect(delegationTerminalDefinition.apply(state, { type: 'turn/end', data: {} })).toBe(state)
  })

  it('registers the projection through the optional sessionProjections seam', async () => {
    expect(() => { registerDelegationTerminal({} as never) }).not.toThrow()
    const ctx = new Context()
    let registered: unknown
    ctx.provide('sessionProjections', {
      register: (definition: unknown) => {
        registered = definition
        return () => { registered = undefined }
      },
    } as never)
    registerDelegationTerminal(ctx)
    await Promise.resolve()
    expect((registered as { key?: string }).key).toBe(delegationTerminalDefinition.key)
    await ctx.fiber.dispose()
  })
})
