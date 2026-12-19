/**
 * 2B-4 pure company pulse snapshot model (`.dsh-company/collaboration-pulse.json`).
 * Client-safe, zero Node builtins, zero CJK literals, metadata counts only.
 */
export interface CollaborationPulseSeatCount {
  readonly seat: string
  readonly consults: number
  readonly pending: number
}

export interface CollaborationPulseSnapshot {
  readonly v: 1
  readonly enabled: boolean
  readonly updatedAt: string
  readonly finalDocs: number
  readonly seats: readonly CollaborationPulseSeatCount[]
}

export const EMPTY_COLLABORATION_PULSE: CollaborationPulseSnapshot = Object.freeze({
  v: 1,
  enabled: false,
  updatedAt: '',
  finalDocs: 0,
  seats: Object.freeze([]),
})

type JsonRecord = { readonly [key: string]: unknown }

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null
}

function asCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

export function parseCollaborationPulse(raw: string | null | undefined): CollaborationPulseSnapshot {
  if (typeof raw !== 'string' || raw.trim() === '') return EMPTY_COLLABORATION_PULSE
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return EMPTY_COLLABORATION_PULSE
  }
  const obj = asRecord(parsed)
  if (obj === null || obj.v !== 1 || typeof obj.enabled !== 'boolean') return EMPTY_COLLABORATION_PULSE
  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : ''
  const finalDocs = asCount(obj.finalDocs) ?? 0
  const seatsRaw = Array.isArray(obj.seats) ? obj.seats : []
  const seats: CollaborationPulseSeatCount[] = []
  for (const item of seatsRaw) {
    const row = asRecord(item)
    if (row === null) continue
    const seat = typeof row.seat === 'string' && row.seat.trim() !== '' ? row.seat.trim() : undefined
    const consults = asCount(row.consults)
    const pending = asCount(row.pending)
    if (!seat) continue
    if (consults === undefined) continue
    if (pending === undefined) continue
    seats.push({ seat, consults, pending })
  }
  return {
    v: 1,
    enabled: obj.enabled,
    updatedAt,
    finalDocs,
    seats,
  }
}
