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
import type { SessionHistoryRecord, SessionPage } from '@deepseek-ai/dsh-api-session-controller/types'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { CompanySessionPulseSnapshot } from '../../packages/company-pack/src/lib/company/session-pulse.ts'
import { asSessionId } from './dsh-contract-fixtures.ts'

/** Upstream `SessionSummary['projectionValues']` extended with company-pack's custom pulse projection. */
export type CompanySessionProjectionValues = NonNullable<SessionSummary['projectionValues']> & {
  readonly companySessionPulse?: CompanySessionPulseSnapshot
}

/**
 * Strongly-typed upstream `SessionSummary` builder (`@deepseek-ai/dsh-api-session-controller/client`).
 * Enforces real upstream `parentId` (compile-time error if someone tries to pass `parentSessionId`, `BUG-473`).
 */
export function makeSessionSummary(
  input: { readonly id: string; readonly projectionValues?: CompanySessionProjectionValues } & Partial<Omit<SessionSummary, 'id' | 'projectionValues'>>,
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
  projectionsBySession: Readonly<Record<string, NonNullable<SessionSummary['projectionValues']>>> = {},
  phase: SessionListState['phase'] = 'ready',
): SessionListState {
  const ids: SessionId[] = []
  const byId: Record<SessionId, SessionSummary> = {}
  for (const row of rows) {
    ids.push(row.id)
    byId[row.id] = row
  }
  const projections: Record<SessionId, SessionListState['projectionsBySession'][SessionId]> = {}
  for (const [sid, values] of Object.entries(projectionsBySession)) {
    projections[asSessionId(sid)] = { values, state: 'ready', error: null }
  }
  return {
    ids,
    byId,
    phase,
    projectionsBySession: projections,
  }
}

/**
 * Strongly-typed `useSessions` selector hook backed by a real upstream {@link SessionListState}.
 * Matches `UseSessions` (`SnapshotSelectorHook<SessionListState>`) without casts or `Record<string, unknown>`.
 */
export function makeSessionsHook(
  rows: readonly SessionSummary[],
  projectionsBySession: Readonly<Record<string, NonNullable<SessionSummary['projectionValues']>>> = {},
  phase: SessionListState['phase'] = 'ready',
): <S>(selector: (state: SessionListState) => S) => S {
  const state = makeSessionListState(rows, projectionsBySession, phase)
  return selector => selector(state)
}

/** Strongly-typed upstream `SessionHistoryRecord` builder for `remote.session.page` test doubles. */
export function makeSessionHistoryRecord(event: {
  readonly type: string
  readonly seq: number
  readonly time: number
  readonly data: SessionHistoryRecord['event']['data']
}): SessionHistoryRecord {
  return { type: 'event', event }
}

/** Strongly-typed `remote.session.page` success payload builder. */
export function makeSessionPageOk(
  records: readonly SessionHistoryRecord[],
  hasMore = false,
): { readonly ok: true; readonly value: SessionPage } {
  return { ok: true, value: { records, hasMore } }
}
