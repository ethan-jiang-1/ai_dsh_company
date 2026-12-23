/**
 * Single shared adapter for reading a session's parent session ID across DSH surfaces.
 *
 * Host `SessionSummary` uses `parentSessionId`, while the client `sessions.list` store `byId`
 * uses `parentId`. `SessionAddress.parentSessionId` is a live canonical API field and is
 * separate from this session-row lookup adapter.
 */
export interface SessionLineageEntry {
  readonly parentId?: unknown
  readonly parentSessionId?: unknown
}

/**
 * Resolve the parent session ID from a session row (`parentId` preferred, then `parentSessionId`).
 * Returns `undefined` when absent, non-string, or empty.
 */
export function parentSessionIdOf(entry: SessionLineageEntry | undefined): string | undefined {
  if (entry === undefined) return undefined
  if (typeof entry.parentId === 'string' && entry.parentId !== '') return entry.parentId
  if (typeof entry.parentSessionId === 'string' && entry.parentSessionId !== '') return entry.parentSessionId
  return undefined
}
