/**
 * Client-safe seat snapshot for S1 collaboration. The same pure derivation
 * feeds host routing (companySeats) and the client seat wall/selectors.
 */
import { isRoleId, ROLE_IDS, type RoleId } from '../shared/role-copy.ts'
import { parseCollaborationSeats } from './collaboration-seats.ts'

export type ViewerSeatsMode = 'single-host' | 'multi-node'
export type ViewerSeatPosition = 'self' | 'remote' | 'local' | 'unlisted'

export interface ViewerSeat {
  readonly role: RoleId
  readonly position: ViewerSeatPosition
  readonly node?: string
  readonly url?: string
}

export interface ViewerSeats {
  readonly mode: ViewerSeatsMode
  readonly self?: RoleId
  readonly primarySeat: RoleId
  readonly seats: readonly ViewerSeat[]
}

export type ViewerSeatsRead =
  | { readonly ok: true; readonly value: ViewerSeats }
  | { readonly ok: false; readonly error: string }

/** No collaboration file (or enabled:false) is the old single-host company. */
export const LEGACY_VIEWER_SEATS: ViewerSeats = Object.freeze({
  mode: 'single-host',
  primarySeat: 'ceo',
  seats: Object.freeze(ROLE_IDS.map(role => Object.freeze({ role, position: 'local' as const }))),
})

/** Derive the client seat snapshot from collaboration.json (undefined = missing file). */
export function viewerSeatsFromCollaboration(raw: string | undefined | null): ViewerSeatsRead {
  if (raw === undefined) return { ok: true, value: LEGACY_VIEWER_SEATS }
  if (raw === null) return { ok: true, value: LEGACY_VIEWER_SEATS }
  const parsed = parseCollaborationSeats(raw)
  if (!parsed.ok) return { ok: false, error: parsed.error }
  if (!parsed.value.enabled) return { ok: true, value: LEGACY_VIEWER_SEATS }
  const self = parsed.value.self
  if (self === undefined) return { ok: false, error: 'collaboration.json.self is required when enabled' }
  if (!isRoleId(self)) return { ok: false, error: 'collaboration.json.self must be a company role id' }
  const seats: ViewerSeat[] = ROLE_IDS.map((role) => {
    if (role === self) return { role, position: 'self' }
    const entry = parsed.value.seats[role]
    // BUG-889：Hub 席位可无 url（BUG-860 后合法）；按 mode 判 remote，url 可选。
    if (entry?.mode === 'remote' && entry.node !== undefined) {
      return { role, position: 'remote', node: entry.node, ...(entry.url === undefined ? {} : { url: entry.url }) }
    }
    if (entry === undefined) return { role, position: 'unlisted' }
    return { role, position: 'local' }
  })
  return { ok: true, value: { mode: 'multi-node', self, primarySeat: self, seats } }
}

/** One source for the deployment assertion: enabled company presets == the node's own seat. */
export function companyPresetIsolationProblem(
  self: string,
  roster: readonly { readonly id?: unknown; readonly broken?: unknown }[],
  defaultId: string | undefined,
): string | undefined {
  if (!isRoleId(self)) return 'current seat is not a company role'
  const enabled = new Map<string, { readonly broken?: unknown }>()
  for (const row of roster) {
    if (typeof row.id === 'string' && isRoleId(row.id)) enabled.set(row.id, row)
  }
  const others = ROLE_IDS.filter(role => role !== self && enabled.has(role))
  if (others.length > 0) return `other company role presets are enabled: ${others.join(', ')}`
  const own = enabled.get(self)
  if (own === undefined) return `company role preset ${self} is not enabled`
  if (own.broken !== undefined) return `company role preset ${self} is broken`
  if (defaultId !== self) return `default agent preset must be ${self} (got ${String(defaultId)})`
  return undefined
}
