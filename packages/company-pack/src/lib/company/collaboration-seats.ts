/**
 * Company seat routing (S1): pure parsing/provider selection for
 * `.dsh-company/collaboration.json`. File reading and fail-closed service
 * wrapping live in the host layer, not here.
 */
import { isRoleId } from '../shared/role-copy.ts'
import { errorMessage } from '../shared/error-message.ts'

export type SeatProvider = 'spawn' | 'company-node'

export interface CollaborationSeatEntry {
  readonly mode: 'local' | 'remote'
  readonly node?: string
  readonly url?: string
}

export interface RemoteSeatEndpoint {
  readonly node: string
  readonly url: string
}

/** Seat id -> entry; validated role ids only. */
export interface CollaborationSeatMap {
  readonly [seat: string]: CollaborationSeatEntry
}

export interface CollaborationHubConfig {
  readonly url: string
  readonly companyId: string
}

export type Tier1Scope = 'consult-only' | 'draft'

export interface CollaborationSeatsConfig {
  readonly schemaVersion?: 1
  readonly enabled: boolean
  readonly self?: string
  readonly seats: CollaborationSeatMap
  readonly hub?: CollaborationHubConfig
  readonly tier1Scope?: Tier1Scope
  readonly pulseOptIn?: boolean
}

/** Minimal Hub /seats row used to refresh the local routing snapshot. */
export interface HubSeatSnapshot {
  readonly seat: string
  readonly nodeId: string
  readonly endpoint: string
}

/** Synchronous read surface consumed by preset expressions. */
export interface CompanySeatsService {
  readonly self: string | undefined
  readonly hub?: CollaborationHubConfig
  readonly tier1Scope?: Tier1Scope
  readonly pulseOptIn?: boolean
  providerFor(seat: string): SeatProvider
  remoteSeat(seat: string): RemoteSeatEndpoint | undefined
}

export type CollaborationSeatsParseResult =
  | { readonly ok: true; readonly value: CollaborationSeatsConfig }
  | { readonly ok: false; readonly error: string }

/** Legacy single-machine mode when no collaboration table is present. */
export const LEGACY_COLLABORATION_SEATS: CollaborationSeatsConfig = Object.freeze({
  enabled: false,
  seats: Object.freeze({}),
})

interface ParsedCollaborationRecord {
  readonly schemaVersion?: unknown
  readonly enabled?: unknown
  readonly self?: unknown
  readonly seats?: unknown
  readonly hub?: unknown
  readonly tier1Scope?: unknown
  readonly pulseOptIn?: unknown
}

interface ParsedSeatEntry {
  readonly mode?: unknown
  readonly node?: unknown
  readonly url?: unknown
}

/** Parse `.dsh-company/collaboration.json` text; bad JSON/shape returns an error. */
export function parseCollaborationSeats(raw: string): CollaborationSeatsParseResult {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch (error) {
    return { ok: false, error: `collaboration.json JSON parse failed: ${errorMessage(error)}` }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, error: 'collaboration.json top level must be an object' }
  }
  const record = value as ParsedCollaborationRecord
  let schemaVersion: 1 | undefined
  if (record.schemaVersion !== undefined) {
    if (record.schemaVersion !== 1) {
      return { ok: false, error: `collaboration.json.schemaVersion unsupported (${JSON.stringify(record.schemaVersion)})` }
    }
    schemaVersion = 1
  }
  if (typeof record.enabled !== 'boolean') {
    return { ok: false, error: 'collaboration.json.enabled must be boolean' }
  }
  if (!record.enabled) {
    return { ok: true, value: { ...(schemaVersion === undefined ? {} : { schemaVersion }), enabled: false, seats: {} } }
  }
  if (typeof record.self !== 'string' || !isRoleId(record.self)) {
    return { ok: false, error: 'collaboration.json.self must be a company role id' }
  }
  const seats = record.seats
  if (typeof seats !== 'object' || seats === null || Array.isArray(seats)) {
    return { ok: false, error: 'collaboration.json.seats must be an object' }
  }
  const normalized: { [seat: string]: CollaborationSeatEntry } = {}
  const remoteWithoutUrl: string[] = []
  for (const [seat, entry] of Object.entries(seats)) {
    if (!isRoleId(seat)) return { ok: false, error: `collaboration.json.seats contains unknown seat: ${seat}` }
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return { ok: false, error: `collaboration.json.seats.${seat} must be an object` }
    }
    const item = entry as ParsedSeatEntry
    if (item.mode !== 'local' && item.mode !== 'remote') {
      return { ok: false, error: `collaboration.json.seats.${seat}.mode must be local or remote` }
    }
    if (item.mode === 'remote') {
      if (typeof item.node !== 'string' || item.node.trim() === '') {
        return { ok: false, error: `collaboration.json.seats.${seat}.node must be a non-empty string` }
      }
      if (item.url !== undefined && typeof item.url !== 'string') {
        return { ok: false, error: `collaboration.json.seats.${seat}.url must be an http(s) URL` }
      }
      const url = typeof item.url === 'string' && item.url.trim() !== '' ? item.url.trim() : undefined
      if (url !== undefined && !isHttpUrl(url)) {
        return { ok: false, error: `collaboration.json.seats.${seat}.url must be an http(s) URL` }
      }
      normalized[seat] = { mode: 'remote', node: item.node, ...(url == null ? {} : { url }) }
      if (url == null) remoteWithoutUrl.push(seat)
    } else {
      normalized[seat] = { mode: 'local' }
    }
  }
  let hub: CollaborationHubConfig | undefined
  if (record.hub !== undefined) {
    if (typeof record.hub !== 'object' || record.hub === null || Array.isArray(record.hub)) {
      return { ok: false, error: 'collaboration.json.hub must be an object' }
    }
    const item = record.hub as { readonly url?: unknown; readonly companyId?: unknown }
    if (typeof item.url !== 'string' || !isHttpUrl(item.url)) {
      return { ok: false, error: 'collaboration.json.hub.url must be an http(s) URL' }
    }
    if (typeof item.companyId !== 'string' || item.companyId.trim() === '') {
      return { ok: false, error: 'collaboration.json.hub.companyId must be a non-empty string' }
    }
    hub = { url: item.url, companyId: item.companyId }
  }
  if (hub == null && remoteWithoutUrl.length > 0) {
    return { ok: false, error: `collaboration.json.seats.${remoteWithoutUrl.join(', ')}.url must be an http(s) URL` }
  }
  let tier1Scope: Tier1Scope | undefined
  if (record.tier1Scope !== undefined) {
    if (record.tier1Scope !== 'consult-only' && record.tier1Scope !== 'draft') {
      return { ok: false, error: 'collaboration.json.tier1Scope must be consult-only or draft' }
    }
    tier1Scope = record.tier1Scope
  }
  let pulseOptIn: boolean | undefined
  if (record.pulseOptIn !== undefined) {
    if (typeof record.pulseOptIn !== 'boolean') {
      return { ok: false, error: 'collaboration.json.pulseOptIn must be boolean' }
    }
    pulseOptIn = record.pulseOptIn
  }
  return {
    ok: true,
    value: {
      ...(schemaVersion === undefined ? {} : { schemaVersion }),
      enabled: true,
      self: record.self,
      seats: normalized,
      ...(hub === undefined ? {} : { hub }),
      ...(tier1Scope === undefined ? {} : { tier1Scope }),
      ...(pulseOptIn === undefined ? {} : { pulseOptIn }),
    },
  }
}

/** Resolve one seat; only an explicit remote entry leaves local spawn. */
export function seatProviderFor(config: CollaborationSeatsConfig, seat: string): SeatProvider {
  if (!isRoleId(seat)) throw new Error(`companySeats: unknown seat ${seat}`)
  if (!config.enabled) return 'spawn'
  return config.seats[seat]?.mode === 'remote' ? 'company-node' : 'spawn'
}

/** Remote endpoint for one seat; local/legacy/missing seats have none. */
export function remoteSeatFor(config: CollaborationSeatsConfig, seat: string): RemoteSeatEndpoint | undefined {
  if (!isRoleId(seat)) throw new Error(`companySeats: unknown seat ${seat}`)
  if (!config.enabled) return undefined
  const entry = config.seats[seat]
  if (entry === undefined) return undefined
  if (entry.mode !== 'remote') return undefined
  if (typeof entry.node !== 'string' || typeof entry.url !== 'string') return undefined
  return { node: entry.node, url: entry.url }
}

/**
 * Replace the local remote-seat snapshot with the Hub's authoritative seat list.
 * Self is omitted; explicit local seats and unknown/malformed rows are dropped.
 * Returns the new JSON text (caller writes it atomically), or an error without
 * pretending the snapshot is valid.
 */
export function collaborationWithHubSeats(
  raw: string,
  hubSeats: readonly HubSeatSnapshot[],
): { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: string } {
  const parsed = parseCollaborationSeats(raw)
  if (!parsed.ok) return parsed
  if (!parsed.value.enabled || parsed.value.self === undefined) {
    return { ok: false, error: 'collaboration snapshot is disabled or has no self' }
  }
  if (parsed.value.hub === undefined) return { ok: false, error: 'collaboration snapshot has no hub' }
  const seats: { [seat: string]: CollaborationSeatEntry } = {}
  for (const row of hubSeats) {
    if (row.seat === parsed.value.self || !isRoleId(row.seat)) continue
    const hasEndpoint = row.endpoint.trim() !== ''
    if (hasEndpoint && !isHttpUrl(row.endpoint)) return { ok: false, error: `hub seat ${row.seat} has a non-http endpoint` }
    seats[row.seat] = {
      mode: 'remote',
      node: row.nodeId.trim() === '' ? row.seat : row.nodeId,
      ...(hasEndpoint ? { url: row.endpoint } : {}),
    }
  }
  const next: CollaborationSeatsConfig = { ...parsed.value, seats }
  return { ok: true, text: `${JSON.stringify(next, null, 2)}\n` }
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch (error: unknown) {
    if (!(error instanceof TypeError)) throw error
    return false
  }
}
