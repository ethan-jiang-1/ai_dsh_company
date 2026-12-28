// @vitest-environment happy-dom
import { act, createElement, useCallback } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  useScopedAsyncLoad,
  type ScopedAsyncState,
} from '../../../packages/company-pack/src/client/contract/use-scoped-async-load.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

interface Deferred<T> {
  readonly promise: Promise<T>
  readonly resolve: (value: T) => void
  readonly reject: (reason: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => { root?.unmount() })
  host?.remove()
  root = null
  host = null
})

function mountProbe(
  initial: {
    readonly scopeKey: string
    readonly enabled: boolean
    readonly refreshKey?: number
    readonly keepDataOnRefresh?: boolean
    readonly load: (signal: AbortSignal) => Promise<string>
    readonly onError?: (error: unknown) => void
  },
): {
  readonly observed: ScopedAsyncState<string>[]
  readonly rerender: (next: typeof initial) => Promise<void>
} {
  const observed: ScopedAsyncState<string>[] = []
  function Probe(props: typeof initial) {
    const load = useCallback((signal: AbortSignal) => props.load(signal), [props.load])
    const state = useScopedAsyncLoad<string>({
      scopeKey: props.scopeKey,
      enabled: props.enabled,
      fallbackData: 'fallback',
      refreshKey: props.refreshKey,
      keepDataOnRefresh: props.keepDataOnRefresh,
      load,
      onError: props.onError,
    })
    observed.push(state)
    return createElement('div', { 'data-status': state.status }, state.status === 'ready' ? state.data : state.status)
  }
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => { root?.render(createElement(Probe, initial)) })
  return {
    observed,
    rerender: async (next) => {
      await act(async () => {
        root?.render(createElement(Probe, next))
        await Promise.resolve()
      })
    },
  }
}

describe('useScopedAsyncLoad', () => {
  it('transitions loading -> ready and synchronously resets to loading on scope change', async () => {
    const d1 = deferred<string>()
    const d2 = deferred<string>()
    const load = vi.fn((_sig: AbortSignal) => (load.mock.calls.length === 1 ? d1.promise : d2.promise))
    const probe = mountProbe({ scopeKey: 'scope-a', enabled: true, load })
    expect(probe.observed.at(-1)).toEqual({ status: 'loading', scopeKey: 'scope-a' })

    await act(async () => {
      d1.resolve('data-a')
      await d1.promise
    })
    expect(probe.observed.at(-1)).toEqual({ status: 'ready', scopeKey: 'scope-a', data: 'data-a' })

    const beforeSwitch = probe.observed.length
    await probe.rerender({ scopeKey: 'scope-b', enabled: true, load })
    expect(probe.observed[beforeSwitch]).toEqual({ status: 'loading', scopeKey: 'scope-b' })
    expect(host?.getAttribute('data-status')).toBeNull()
    expect(host?.textContent).toBe('loading')

    await act(async () => {
      d2.resolve('data-b')
      await d2.promise
    })
    expect(probe.observed.at(-1)).toEqual({ status: 'ready', scopeKey: 'scope-b', data: 'data-b' })
  })

  it('respects keepDataOnRefresh true vs false and ignores stale out-of-order responses', async () => {
    const d1 = deferred<string>()
    const d2 = deferred<string>()
    const d3 = deferred<string>()
    const signals: AbortSignal[] = []
    const queue = [d1, d2, d3]
    const load = vi.fn((sig: AbortSignal) => {
      signals.push(sig)
      return (queue.shift() ?? deferred<string>()).promise
    })
    const probe = mountProbe({ scopeKey: 's1', enabled: true, refreshKey: 0, keepDataOnRefresh: true, load })
    await act(async () => {
      d1.resolve('v1')
      await d1.promise
    })
    expect(probe.observed.at(-1)).toEqual({ status: 'ready', scopeKey: 's1', data: 'v1' })

    // keepDataOnRefresh: true keeps v1 during refresh
    await probe.rerender({ scopeKey: 's1', enabled: true, refreshKey: 1, keepDataOnRefresh: true, load })
    expect(signals[0]?.aborted).toBe(true)
    expect(probe.observed.at(-1)).toEqual({ status: 'ready', scopeKey: 's1', data: 'v1' })

    // keepDataOnRefresh: false flips back to loading and supersedes d2
    await probe.rerender({ scopeKey: 's1', enabled: true, refreshKey: 2, keepDataOnRefresh: false, load })
    expect(signals[1]?.aborted).toBe(true)
    expect(probe.observed.at(-1)).toEqual({ status: 'loading', scopeKey: 's1' })

    // Out-of-order resolve of d2 must be ignored
    await act(async () => {
      d2.resolve('stale-v2')
      await d2.promise
    })
    expect(probe.observed.at(-1)).toEqual({ status: 'loading', scopeKey: 's1' })

    await act(async () => {
      d3.resolve('fresh-v3')
      await d3.promise
    })
    expect(probe.observed.at(-1)).toEqual({ status: 'ready', scopeKey: 's1', data: 'fresh-v3' })
  })

  it('surfaces non-abort errors, ignores AbortError, and returns fallback when disabled', async () => {
    const onError = vi.fn()
    const dErr = deferred<string>()
    const dAbort = deferred<string>()
    const loadErr = vi.fn(() => dErr.promise)
    const probe = mountProbe({ scopeKey: 's-err', enabled: true, load: loadErr, onError })
    await act(async () => {
      dErr.reject(new Error('disk offline'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onError).toHaveBeenCalledTimes(1)
    expect(probe.observed.at(-1)).toEqual({ status: 'error', scopeKey: 's-err', error: 'disk offline' })

    const loadAbort = vi.fn(() => dAbort.promise)
    await probe.rerender({ scopeKey: 's-abort', enabled: true, load: loadAbort, onError })
    await act(async () => {
      dAbort.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onError).toHaveBeenCalledTimes(1)
    expect(probe.observed.at(-1)).toEqual({ status: 'loading', scopeKey: 's-abort' })

    await probe.rerender({ scopeKey: 's-off', enabled: false, load: loadAbort, onError })
    expect(probe.observed.at(-1)).toEqual({ status: 'ready', scopeKey: 's-off', data: 'fallback' })

    // Re-enabling on the same scopeKey with keepDataOnRefresh: true must transition to loading, not stay on fallback.
    const dReenable = deferred<string>()
    const loadReenable = vi.fn(() => dReenable.promise)
    await probe.rerender({ scopeKey: 's-off', enabled: true, keepDataOnRefresh: true, load: loadReenable, onError })
    expect(probe.observed.at(-1)).toEqual({ status: 'loading', scopeKey: 's-off' })
    await act(async () => {
      dReenable.resolve('fresh-after-enable')
      await dReenable.promise
    })
    expect(probe.observed.at(-1)).toEqual({ status: 'ready', scopeKey: 's-off', data: 'fresh-after-enable' })
  })
})
