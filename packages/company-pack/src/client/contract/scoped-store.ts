/**
 * Shared client scoped-store seam (`Wave 3 Slice 3B`, prevents `BUG-451`/`BUG-452`/`BUG-454`).
 *
 * Every client-side mutable store that caches workspace or session state (startup settings,
 * deployment identity, transient panel filters) must bucket by `(workspaceRoot, sessionId)`
 * instead of a flat single slot so switching between workspaces or sessions never bleeds stale
 * state across boundaries.
 */

/** Canonical scope address for client-side state bucketing. */
export interface ClientScopeKeyInput {
  readonly workspaceRoot?: string | undefined
  readonly sessionId?: string | undefined
}

/** Normalized opaque bucket key derived from `(workspaceRoot, sessionId)`. */
export type ClientScopeKey = string

const DEFAULT_SCOPE_KEY = '::default::'

function normalizeSegment(raw: string | undefined): string {
  if (raw === undefined) return ''
  return raw.trim().replaceAll('\\', '/').replace(/\/+$/, '')
}

/**
 * Compute a deterministic bucket key from `(workspaceRoot, sessionId)`.
 * Accepts either a plain session id string (backwards-compatible shorthand) or a structured pair.
 */
export function scopeKeyOf(scope?: string | ClientScopeKeyInput): ClientScopeKey {
  if (scope === undefined) return DEFAULT_SCOPE_KEY
  if (typeof scope === 'string') {
    const sid = normalizeSegment(scope)
    return sid === '' ? DEFAULT_SCOPE_KEY : `s:${sid}`
  }
  const ws = normalizeSegment(scope.workspaceRoot)
  const sid = normalizeSegment(scope.sessionId)
  if (ws === '' && sid === '') return DEFAULT_SCOPE_KEY
  return `w:${ws}|s:${sid}`
}

/** Scoped subscription store partitioned by `(workspaceRoot, sessionId)`. */
export interface ScopedStore<T> {
  /** Read state for the requested scope; unseen scopes return the clean initial snapshot. */
  get(scope?: string | ClientScopeKeyInput): T
  /** Write state into the requested scope and notify subscribers. */
  set(next: T, scope?: string | ClientScopeKeyInput): void
  /** Reset one scope back to the initial snapshot (deletes its bucket) and notify subscribers. */
  reset(scope?: string | ClientScopeKeyInput): void
  /** Clear all buckets back to the initial snapshot and notify subscribers. */
  clear(): void
  /** Snapshot of active non-default scope keys (for diagnostics/tests). */
  keys(): readonly ClientScopeKey[]
  /** Subscribe to any store change; returns an idempotent unsubscribe callback. */
  subscribe(listener: () => void): () => void
}

/**
 * Create a scoped subscription store isolated per `(workspaceRoot, sessionId)`.
 *
 * Unseen scopes always return `initial`, preventing cross-workspace/cross-session state bleed.
 * Passing `undefined` reads/writes the fallback default bucket (`lastValue` on read if desired
 * can be composed by callers; here `undefined` addresses the explicit default bucket).
 */
export function createScopedStore<T>(initial: T): ScopedStore<T> {
  const buckets = new Map<ClientScopeKey, T>()
  const listeners = new Set<() => void>()

  const notify = (): void => {
    for (const listener of Array.from(listeners)) listener()
  }

  return {
    get(scope) {
      const key = scopeKeyOf(scope)
      return buckets.has(key) ? (buckets.get(key) as T) : initial
    },
    set(next, scope) {
      const key = scopeKeyOf(scope)
      buckets.set(key, next)
      notify()
    },
    reset(scope) {
      const key = scopeKeyOf(scope)
      if (!buckets.has(key)) return
      buckets.delete(key)
      notify()
    },
    clear() {
      if (buckets.size === 0) return
      buckets.clear()
      notify()
    },
    keys() {
      return [...buckets.keys()]
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
