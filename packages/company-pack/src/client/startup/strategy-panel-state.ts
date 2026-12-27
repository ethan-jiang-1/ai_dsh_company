/**
 * Pure discriminated-union state machines for StrategyPanel mutations & feedback.
 *
 * Kept free of JSX, React hooks, type escapes, and CJK string literals so
 * A->B->A epoch guards, FIFO queuing, and session-scoped error banners are
 * unrepresentable in illegal combinations and directly unit-testable.
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'

export interface StrategyQueuedCommit<TAction> {
  readonly sessionId: SessionId
  readonly action: TAction
}

/** Closed mutation state machine: `idle` or `saving` with monotonic epoch & FIFO queue. */
export type StrategyMutationState<TAction> =
  | { readonly kind: 'idle'; readonly epoch: number }
  | {
    readonly kind: 'saving'
    readonly epoch: number
    readonly sessionId: SessionId
    readonly queue: readonly StrategyQueuedCommit<TAction>[]
  }

/** Closed feedback banner state scoped to the session that produced the error. */
export type StrategyFeedbackState =
  | { readonly kind: 'none' }
  | { readonly kind: 'error'; readonly sessionId: SessionId; readonly message: string }

export function initialStrategyMutationState<TAction>(): StrategyMutationState<TAction> {
  return { kind: 'idle', epoch: 0 }
}

export function initialStrategyFeedbackState(): StrategyFeedbackState {
  return { kind: 'none' }
}

export function isStrategyBusy<TAction>(state: StrategyMutationState<TAction>): boolean {
  return state.kind === 'saving'
}

export function feedbackForSession(state: StrategyFeedbackState, sessionId: SessionId): string | null {
  return state.kind === 'error' && state.sessionId === sessionId ? state.message : null
}

export function beginOrQueueStrategyCommit<TAction>(
  state: StrategyMutationState<TAction>,
  sessionId: SessionId,
  action: TAction,
): {
  readonly state: StrategyMutationState<TAction>
  readonly startedEpoch: number | null
} {
  if (state.kind === 'saving') {
    return {
      state: {
        ...state,
        queue: [...state.queue, { sessionId, action }],
      },
      startedEpoch: null,
    }
  }
  const nextEpoch = state.epoch + 1
  return {
    state: {
      kind: 'saving',
      epoch: nextEpoch,
      sessionId,
      queue: [],
    },
    startedEpoch: nextEpoch,
  }
}

export function isCurrentStrategyEpoch<TAction>(
  state: StrategyMutationState<TAction>,
  epoch: number,
): boolean {
  return state.kind === 'saving' && state.epoch === epoch
}

export function discardStrategyQueue<TAction>(
  state: StrategyMutationState<TAction>,
  epoch: number,
): StrategyMutationState<TAction> {
  if (state.kind !== 'saving' || state.epoch !== epoch) return state
  return { ...state, queue: [] }
}

export function completeStrategyCommit<TAction>(
  state: StrategyMutationState<TAction>,
  epoch: number,
  activeSessionId: SessionId,
): {
  readonly state: StrategyMutationState<TAction>
  readonly nextCommit: StrategyQueuedCommit<TAction> | null
} {
  if (state.kind !== 'saving' || state.epoch !== epoch) {
    return { state, nextCommit: null }
  }
  const [next, ...rest] = state.queue
  if (next !== undefined && next.sessionId === activeSessionId) {
    const nextEpoch = state.epoch + 1
    return {
      state: {
        kind: 'saving',
        epoch: nextEpoch,
        sessionId: next.sessionId,
        queue: rest,
      },
      nextCommit: next,
    }
  }
  return {
    state: { kind: 'idle', epoch: state.epoch },
    nextCommit: null,
  }
}

export function invalidateStrategySession<TAction>(
  state: StrategyMutationState<TAction>,
): StrategyMutationState<TAction> {
  return { kind: 'idle', epoch: state.epoch + 1 }
}

export function setStrategyErrorFeedback(sessionId: SessionId, message: string): StrategyFeedbackState {
  return { kind: 'error', sessionId, message }
}
