/**
 * Strongly-typed Client DSH real-contract fixtures (`tests/support/dsh-client-contract-fixtures.ts`).
 *
 * Kept separate from `dsh-contract-fixtures.ts` so `@deepseek-ai/dsh-api-session-controller/client`'s
 * Cordis `Context.sessions: ISessions` augmentation never collides with Host `SessionStore` in
 * `tsconfig.test-vendor-bridge.json`.
 *
 * Enforces real upstream `SessionSummary.parentId` (compile-time rejection of nonexistent
 * `parentSessionId`, `BUG-473`) and real `SessionListState` shape. Zero `as never` / `as unknown as`.
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import { asSessionId } from './dsh-contract-fixtures.ts'

/**
 * Strongly-typed upstream `SessionSummary` builder (`@deepseek-ai/dsh-api-session-controller/client`).
 * Enforces real upstream `parentId` (compile-time error if someone tries to pass `parentSessionId`, `BUG-473`).
 */
export function makeSessionSummary(
  input: { readonly id: string } & Partial<Omit<SessionSummary, 'id'>>,
): SessionSummary {
  const id = asSessionId(input.id)
  return {
    id,
    displayTitle: input.displayTitle ?? input.title ?? input.id,
    running: input.running ?? false,
    retainedBy: input.retainedBy ?? {},
    blank: input.blank ?? false,
    updatedAt: input.updatedAt ?? Date.parse('2026-12-05T00:00:00Z'),
    ...(input.title === undefined ? {} : { title: input.title }),
    ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
    ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
    ...(input.origin === undefined ? {} : { origin: input.origin }),
    ...(input.formatStatus === undefined ? {} : { formatStatus: input.formatStatus }),
    ...(input.projectionValues === undefined ? {} : { projectionValues: input.projectionValues }),
  }
}

/** Strongly-typed upstream `SessionListState` builder. */
export function makeSessionListState(
  rows: readonly SessionSummary[],
  projectionsBySession: SessionListState['projectionsBySession'] = {},
  phase: SessionListState['phase'] = 'ready',
): SessionListState {
  const ids: SessionId[] = []
  const byId: Record<SessionId, SessionSummary> = {}
  for (const row of rows) {
    ids.push(row.id)
    byId[row.id] = row
  }
  return {
    ids,
    byId,
    phase,
    projectionsBySession,
  }
}
