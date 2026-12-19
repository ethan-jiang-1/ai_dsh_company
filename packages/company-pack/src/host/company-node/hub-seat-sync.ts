/**
 * S2 seat snapshot sync: fetch the Hub's authoritative /seats list and replace
 * this node's local `collaboration.json` remote seats. Called at node boot before
 * companySeats is registered; a Hub outage keeps the previous local snapshot.
 */
import { join } from 'node:path'
import { readFileInsideState } from '../fs/safe-file.ts'
import { writeCompanyAtomic } from '../run-bundle/company-root.ts'
import {
  collaborationWithHubSeats,
  parseCollaborationSeats,
  type HubSeatSnapshot,
} from '../../lib/company/collaboration-seats.ts'
import type { CompanyHubFetch } from './provider.ts'

export interface HubSeatSyncOptions {
  readonly workspace: string
  readonly token: string
  readonly fetchImpl?: CompanyHubFetch
  readonly timeoutMs?: number
}

interface HubSeatsPayload {
  readonly seats?: unknown
}

interface HubSeatRow {
  readonly seat?: unknown
  readonly nodeId?: unknown
  readonly endpoint?: unknown
}

function asHubSeatsPayload(value: unknown): HubSeatsPayload | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return value
}

function asHubSeatRow(value: unknown): HubSeatRow | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return value
}

/** Returns whether the local snapshot changed. No hub / no token / no file = no-op. */
export async function syncHubSeatSnapshot(options: HubSeatSyncOptions): Promise<{ readonly changed: boolean }> {
  if (options.workspace === '' || options.token === '') return { changed: false }
  const root = join(options.workspace, '.dsh-company')
  const file = join(root, 'collaboration.json')
  const read = readFileInsideState(root, file)
  if (read.kind !== 'text') return { changed: false }
  const parsed = parseCollaborationSeats(read.text)
  if (!parsed.ok) throw new Error(`seat snapshot sync: ${parsed.error}`)
  if (!parsed.value.enabled || parsed.value.hub === undefined) return { changed: false }
  const fetchImpl: CompanyHubFetch = options.fetchImpl ?? ((url, init) => fetch(url, {
    method: init.method,
    headers: init.headers,
    ...(init.body === undefined ? {} : { body: init.body }),
    signal: init.signal,
  }))
  const response = await fetchImpl(`${parsed.value.hub.url.replace(/\/+$/u, '')}/seats`, {
    method: 'GET',
    headers: { authorization: `Bearer ${options.token}` },
    signal: AbortSignal.timeout(options.timeoutMs ?? 3000),
  })
  if (!response.ok) throw new Error(`seat snapshot sync: Hub /seats HTTP ${String(response.status)}`)
  const payload: unknown = await response.json()
  const rows = asHubSeatsPayload(payload)?.seats
  if (!Array.isArray(rows)) throw new Error('seat snapshot sync: Hub /seats response has no seats array')
  const seats: HubSeatSnapshot[] = []
  for (const row of rows) {
    const parsedRow = asHubSeatRow(row)
    if (parsedRow === undefined) continue
    if (typeof parsedRow.seat !== 'string' || typeof parsedRow.nodeId !== 'string' || typeof parsedRow.endpoint !== 'string') continue
    seats.push({ seat: parsedRow.seat, nodeId: parsedRow.nodeId, endpoint: parsedRow.endpoint })
  }
  const next = collaborationWithHubSeats(read.text, seats)
  if (!next.ok) throw new Error(`seat snapshot sync: ${next.error}`)
  if (next.text === read.text) return { changed: false }
  writeCompanyAtomic(options.workspace, '.dsh-company/collaboration.json', next.text)
  return { changed: true }
}
