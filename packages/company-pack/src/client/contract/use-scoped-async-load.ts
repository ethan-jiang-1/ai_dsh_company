/**
 * Scope-guarded async loading hook with synchronous scope-switch reset,
 * monotonic request sequencing, abort cleanup, and optional stale-while-refresh.
 */
import { useEffect, useRef, useState } from 'react'
import { errorMessage, isAbortError } from '../../lib/shared/error-message.ts'

export type ScopedAsyncState<T> =
  | { readonly status: 'loading'; readonly scopeKey: string }
  | { readonly status: 'ready'; readonly scopeKey: string; readonly data: T }
  | { readonly status: 'error'; readonly scopeKey: string; readonly error: string }

export interface UseScopedAsyncLoadOptions<T> {
  readonly scopeKey: string
  readonly enabled: boolean
  readonly fallbackData: T
  readonly refreshKey?: string | number | undefined
  readonly keepDataOnRefresh?: boolean | undefined
  /** Memoized loader (must have stable identity across unrelated renders). */
  readonly load: (signal: AbortSignal) => Promise<T>
  readonly onError?: ((error: unknown) => void) | undefined
}

export function useScopedAsyncLoad<T>(options: UseScopedAsyncLoadOptions<T>): ScopedAsyncState<T> {
  const {
    scopeKey,
    enabled,
    fallbackData,
    refreshKey,
    keepDataOnRefresh = true,
    load,
    onError,
  } = options

  const [state, setState] = useState<ScopedAsyncState<T>>(() => (
    enabled
      ? { status: 'loading', scopeKey }
      : { status: 'ready', scopeKey, data: fallbackData }
  ))
  const seqRef = useRef(0)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError
  const fallbackRef = useRef(fallbackData)
  fallbackRef.current = fallbackData

  useEffect(() => {
    const seq = ++seqRef.current
    if (!enabled) {
      const nextFallback = fallbackRef.current
      setState(prev => (
        prev.status === 'ready' && prev.scopeKey === scopeKey && Object.is(prev.data, nextFallback)
          ? prev
          : { status: 'ready', scopeKey, data: nextFallback }
      ))
      return
    }
    const controller = new AbortController()
    setState(prev => (
      keepDataOnRefresh && prev.status === 'ready' && prev.scopeKey === scopeKey
        ? prev
        : { status: 'loading', scopeKey }
    ))
    void load(controller.signal).then(
      (data) => {
        if (controller.signal.aborted || seqRef.current !== seq) return
        setState({ status: 'ready', scopeKey, data })
      },
      (error: unknown) => {
        if (controller.signal.aborted || seqRef.current !== seq || isAbortError(error)) return
        onErrorRef.current?.(error)
        setState({ status: 'error', scopeKey, error: errorMessage(error) })
      },
    )
    return () => {
      controller.abort()
    }
  }, [enabled, scopeKey, refreshKey, keepDataOnRefresh, load])

  if (!enabled) return { status: 'ready', scopeKey, data: fallbackData }
  if (state.scopeKey !== scopeKey) return { status: 'loading', scopeKey }
  return state
}
