/** Host `companyDelegationTerminal` projection: pure fold/view. */
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { delegationTerminalDefinition, registerDelegationTerminal, registerOptionalSessionProjection } from '../../../packages/company-pack/src/host/delegation/delegation-terminal.ts'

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
    state = delegationTerminalDefinition.apply(state, {
      type: 'turn/end',
      data: { reason: { kind: 'error', error: { code: 'CONTENT_REFUSED' } } },
    })
    expect(delegationTerminalDefinition.wire.view(state)).toEqual({ lastTurnEnd: 'refusal' })
    expect(delegationTerminalDefinition.apply(state, { type: 'turn/end', data: {} })).toBe(state)
  })

  // 负例留证 2026-12-05：BUG-526 —— delegationTerminal 未跳过 seq < inheritedEventCount 时，fork 子会话继承父会话 lastTurnEnd ⇒ 本用例红；跳过继承前缀后绿。BUG-526
  it('BUG-526：fork 子会话跳过 inheritedEventCount 前缀，不继承父会话历史 turn/end', () => {
    let state = delegationTerminalDefinition.init({}, 2)
    state = delegationTerminalDefinition.apply(state, { seq: 1, type: 'turn/end', data: { reason: { kind: 'completed' } } })
    expect(delegationTerminalDefinition.wire.view(state)).toEqual({})
    state = delegationTerminalDefinition.apply(state, { seq: 2, type: 'turn/end', data: { reason: { kind: 'aborted' } } })
    expect(delegationTerminalDefinition.wire.view(state)).toEqual({ lastTurnEnd: 'aborted' })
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

    // Malformed or partial sessionProjections service is ignored safely without throwing.
    const callbacks: Array<(scope: unknown) => Promise<void> | void> = []
    const stubCtx = { inject: (_deps: readonly string[], cb: (scope: unknown) => Promise<void> | void) => { callbacks.push(cb) } }
    registerOptionalSessionProjection(stubCtx, delegationTerminalDefinition)
    expect(callbacks).toHaveLength(1)
    await expect(callbacks[0]?.(null)).resolves.toBeUndefined()
    await expect(callbacks[0]?.({ sessionProjections: null })).resolves.toBeUndefined()
    await expect(callbacks[0]?.({ sessionProjections: {} })).resolves.toBeUndefined()
  })
})
