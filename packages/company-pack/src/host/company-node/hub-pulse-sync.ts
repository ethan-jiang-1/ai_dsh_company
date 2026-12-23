/**
 * 2B-4 host pulse opt-in writer & metadata-only snapshot bridge.
 * Updates `.dsh-company/collaboration.json` (`pulseOptIn`) and
 * `.dsh-company/collaboration-pulse.json` via `writeCompanyAtomic`.
 */
import { join } from 'node:path'
import { readFileInsideState } from '../fs/safe-file.ts'
import { writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { parseCollaborationSeats } from '../../lib/company/collaboration-seats.ts'
import { parseCollaborationPulse, type CollaborationPulseSeatCount } from '../../lib/company/collaboration-pulse.ts'
import { RUN_BUNDLE_DIR, RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { defaultCompanyHubFetch, type CompanyHubFetch } from './provider.ts'

export type PulseOptInResult =
  | { readonly ok: true; readonly enabled: boolean; readonly syncWarning?: string }
  | { readonly ok: false; readonly code: 'single-host' | 'corrupt' | 'hub-failed'; readonly message?: string }

/** Distinguish HTTP-status failures from transport errors for the refresh policy. */
export class CompanyPulseHttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${String(status)}`)
    this.name = 'CompanyPulseHttpError'
  }
}

function writePulseFile(
  workspace: string,
  enabled: boolean,
  finalDocs: number,
  seats: readonly CollaborationPulseSeatCount[],
): void {
  writeCompanyAtomic(
    workspace,
    RUN_BUNDLE_PATHS.collaborationPulse,
    `${JSON.stringify({
      v: 1,
      enabled,
      updatedAt: new Date().toISOString(),
      finalDocs,
      seats,
    }, null, 2)}\n`,
  )
}

function readCollaboration(workspace: string): {
  readonly parsed: ReturnType<typeof parseCollaborationSeats>
  readonly root: string
} {
  const root = join(workspace, RUN_BUNDLE_DIR)
  const read = readFileInsideState(workspace, join(root, 'collaboration.json'))
  if (read.kind === 'missing') return { parsed: { ok: false, error: 'missing' }, root }
  if (read.kind === 'unsafe') return { parsed: { ok: false, error: 'unsafe' }, root }
  return { parsed: parseCollaborationSeats(read.text), root }
}

const pulseOptInTails = new Map<string, Promise<void>>()

export async function setCompanyPulseOptIn(options: {
  readonly workspace: string
  readonly enabled: boolean
  readonly hubUrl?: string
  readonly hubToken?: string
  readonly fetchImpl?: CompanyHubFetch
}): Promise<PulseOptInResult> {
  const previous = pulseOptInTails.get(options.workspace) ?? Promise.resolve()
  const run = previous.then(() => setCompanyPulseOptInUnlocked(options))
  const tail = run.then(() => undefined, () => undefined)
  pulseOptInTails.set(options.workspace, tail)
  void tail.finally(() => {
    if (pulseOptInTails.get(options.workspace) === tail) pulseOptInTails.delete(options.workspace)
  })
  return run
}

async function setCompanyPulseOptInUnlocked(options: {
  readonly workspace: string
  readonly enabled: boolean
  readonly hubUrl?: string
  readonly hubToken?: string
  readonly fetchImpl?: CompanyHubFetch
}): Promise<PulseOptInResult> {
  let { parsed } = readCollaboration(options.workspace)
  if (!parsed.ok) {
    // Preserve the previous distinction: a missing file is the legacy single-host
    // case while an unreadable/malformed existing file is corruption.
    const read = readFileInsideState(options.workspace, join(options.workspace, RUN_BUNDLE_PATHS.collaboration))
    return { ok: false, code: read.kind === 'missing' ? 'single-host' : 'corrupt' }
  }
  if (!parsed.value.enabled) return { ok: false, code: 'single-host' }

  const fetchImpl = options.fetchImpl ?? defaultCompanyHubFetch
  const base = options.hubUrl === undefined ? '' : options.hubUrl.replace(/\/+$/u, '')

  if (!options.enabled) {
    // Withdraw consent on the Hub first: on failure the local and Hub state stay
    // both "enabled" (no false success) and the next attempt can retry.
    if (parsed.value.hub != null && (!options.hubUrl || !options.hubToken)) {
      return { ok: false, code: 'hub-failed', message: 'Hub token unavailable; consent was not withdrawn' }
    }
    if (options.hubUrl !== undefined && options.hubToken !== undefined) {
      try {
        const res = await fetchImpl(`${base}/pulse/opt-in`, {
          method: 'POST',
          headers: { authorization: `Bearer ${options.hubToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({ enabled: false }),
          signal: AbortSignal.timeout(5000),
        })
        if (!res.ok) return { ok: false, code: 'hub-failed', message: `HTTP ${String(res.status)}` }
      } catch (error) {
        return { ok: false, code: 'hub-failed', message: error instanceof Error ? error.message : String(error) }
      }
    }
    const latest = readCollaboration(options.workspace)
    if (!latest.parsed.ok) return { ok: false, code: latest.parsed.error === 'missing' ? 'single-host' : 'corrupt' }
    parsed = latest.parsed
    const nextConfig = { ...parsed.value, pulseOptIn: false }
    writeCompanyAtomic(options.workspace, RUN_BUNDLE_PATHS.collaboration, `${JSON.stringify(nextConfig, null, 2)}\n`)
    writePulseFile(options.workspace, false, 0, [])
    return { ok: true, enabled: false }
  }

  if (parsed.value.hub != null && (!options.hubUrl || !options.hubToken)) {
    return { ok: false, code: 'hub-failed', message: 'Hub token unavailable; pulse opt-in was not changed' }
  }
  if (!options.hubUrl || !options.hubToken) {
    const nextConfig = { ...parsed.value, pulseOptIn: true }
    writeCompanyAtomic(options.workspace, RUN_BUNDLE_PATHS.collaboration, `${JSON.stringify(nextConfig, null, 2)}\n`)
    writePulseFile(options.workspace, true, 0, [])
    return { ok: true, enabled: true, syncWarning: 'Hub not configured' }
  }

  let optRes: Response
  try {
    optRes = await fetchImpl(`${base}/pulse/opt-in`, {
      method: 'POST',
      headers: { authorization: `Bearer ${options.hubToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
      signal: AbortSignal.timeout(5000),
    })
  } catch (error) {
    return { ok: false, code: 'hub-failed', message: error instanceof Error ? error.message : String(error) }
  }
  if (!optRes.ok) {
    return { ok: false, code: 'hub-failed', message: `HTTP ${String(optRes.status)}` }
  }
  const latest = readCollaboration(options.workspace)
  if (!latest.parsed.ok) return { ok: false, code: latest.parsed.error === 'missing' ? 'single-host' : 'corrupt' }
  parsed = latest.parsed
  const nextConfig = { ...parsed.value, pulseOptIn: true }
  writeCompanyAtomic(options.workspace, RUN_BUNDLE_PATHS.collaboration, `${JSON.stringify(nextConfig, null, 2)}\n`)
  try {
    const pulse = await pullCompanyPulseSnapshot({ hubUrl: base, hubToken: options.hubToken, fetchImpl })
    writePulseFile(options.workspace, true, pulse.finalDocs, pulse.seats)
    return { ok: true, enabled: true }
  } catch (error) {
    // The Hub accepted the opt-in and the local config is now true; a failed
    // snapshot pull must not report the opposite enabled=false state. Keep the
    // local projection consistent (zero counts until the next refresh retry).
    try {
      writePulseFile(options.workspace, true, 0, [])
    } catch {
      // intentional-fallback: the command still reports the sync warning below
    }
    return { ok: true, enabled: true, syncWarning: error instanceof Error ? error.message : String(error) }
  }
}

export async function pullCompanyPulseSnapshot(options: {
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
  readonly signal?: AbortSignal
  readonly timeoutMs?: number
}): Promise<{ readonly finalDocs: number; readonly seats: readonly CollaborationPulseSeatCount[] }> {
  const fetchImpl = options.fetchImpl ?? defaultCompanyHubFetch
  const base = options.hubUrl.replace(/\/+$/u, '')
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 5000)
  const res = await fetchImpl(`${base}/pulse`, {
    method: 'GET',
    headers: { authorization: `Bearer ${options.hubToken}` },
    signal: options.signal === undefined ? timeout : AbortSignal.any([options.signal, timeout]),
  })
  if (!res.ok) throw new CompanyPulseHttpError(res.status)
  const raw: unknown = await res.json()
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Hub /pulse response is invalid')
  }
  const body = raw as { readonly ok?: unknown; readonly pulse?: unknown }
  if (body.ok !== true) {
    throw new Error('Hub /pulse response ok is not true')
  }
  if (body.pulse !== undefined && (typeof body.pulse !== 'object' || body.pulse === null || Array.isArray(body.pulse))) {
    throw new Error('Hub /pulse payload is invalid')
  }
  const pulse = (body.pulse ?? {}) as { readonly finalDocs?: unknown; readonly seats?: unknown }
  const normalized = parseCollaborationPulse(JSON.stringify({
    v: 1,
    enabled: true,
    updatedAt: new Date().toISOString(),
    finalDocs: pulse.finalDocs ?? 0,
    seats: pulse.seats ?? [],
  }))
  return { finalDocs: normalized.finalDocs, seats: normalized.seats }
}

const refreshingWorkspaces = new Set<string>()

/** Tick-level guard: serial refresh calls per workspace (no stacking on a slow Hub). */
export async function refreshCompanyPulseIfEnabled(options: {
  readonly workspace: string
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
  readonly signal?: AbortSignal
  readonly timeoutMs?: number
}): Promise<void> {
  if (options.workspace.trim() === '') return
  if (refreshingWorkspaces.has(options.workspace)) return
  refreshingWorkspaces.add(options.workspace)
  try {
    const first = readCollaboration(options.workspace)
    if (!first.parsed.ok || !first.parsed.value.enabled || first.parsed.value.pulseOptIn !== true) return
    let snapshot: { readonly finalDocs: number; readonly seats: readonly CollaborationPulseSeatCount[] }
    try {
      snapshot = await pullCompanyPulseSnapshot(options)
    } catch (error) {
      // A 401/403/404 means this seat is no longer allowed to read the pulse
      // (Hub reset, opt-in lost, token revoked): hide stale counts instead of
      // presenting them as live data. Keep polling while local optIn is true.
      if (error instanceof CompanyPulseHttpError && (error.status === 401 || error.status === 403 || error.status === 404)) {
        writePulseFile(options.workspace, false, 0, [])
      }
      throw error
    }
    // Re-read after the await: an in-flight refresh must never re-enable a
    // snapshot after the user opted out (or overwrite a newer state).
    const latest = readCollaboration(options.workspace)
    if (!latest.parsed.ok || !latest.parsed.value.enabled || latest.parsed.value.pulseOptIn !== true) return
    writePulseFile(options.workspace, true, snapshot.finalDocs, snapshot.seats)
  } finally {
    refreshingWorkspaces.delete(options.workspace)
  }
}
