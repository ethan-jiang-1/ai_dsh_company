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
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { defaultCompanyHubFetch, type CompanyHubFetch } from './provider.ts'

export type PulseOptInResult =
  | { readonly ok: true; readonly enabled: boolean; readonly syncWarning?: string }
  | { readonly ok: false; readonly code: 'single-host' | 'corrupt' }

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

export async function setCompanyPulseOptIn(options: {
  readonly workspace: string
  readonly enabled: boolean
  readonly hubUrl?: string
  readonly hubToken?: string
  readonly fetchImpl?: CompanyHubFetch
}): Promise<PulseOptInResult> {
  const root = join(options.workspace, '.dsh-company')
  const read = readFileInsideState(root, join(root, 'collaboration.json'))
  if (read.kind === 'missing') return { ok: false, code: 'single-host' }
  if (read.kind === 'unsafe') return { ok: false, code: 'corrupt' }
  const parsed = parseCollaborationSeats(read.text)
  if (!parsed.ok) return { ok: false, code: 'corrupt' }
  if (!parsed.value.enabled) return { ok: false, code: 'single-host' }

  if (!options.enabled) {
    const nextConfig = { ...parsed.value, pulseOptIn: false }
    writeCompanyAtomic(options.workspace, '.dsh-company/collaboration.json', `${JSON.stringify(nextConfig, null, 2)}\n`)
    writePulseFile(options.workspace, false, 0, [])
    if (options.hubUrl && options.hubToken) {
      const fetchImpl = options.fetchImpl ?? defaultCompanyHubFetch
      const base = options.hubUrl.replace(/\/+$/u, '')
      try {
        const res = await fetchImpl(`${base}/pulse/opt-in`, {
          method: 'POST',
          headers: { authorization: `Bearer ${options.hubToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({ enabled: false }),
          signal: AbortSignal.timeout(5000),
        })
        if (!res.ok) return { ok: true, enabled: false, syncWarning: `HTTP ${String(res.status)}` }
      } catch (error) {
        return { ok: true, enabled: false, syncWarning: error instanceof Error ? error.message : String(error) }
      }
    }
    return { ok: true, enabled: false }
  }

  if (!options.hubUrl || !options.hubToken) {
    const nextConfig = { ...parsed.value, pulseOptIn: true }
    writeCompanyAtomic(options.workspace, '.dsh-company/collaboration.json', `${JSON.stringify(nextConfig, null, 2)}\n`)
    writePulseFile(options.workspace, true, 0, [])
    return { ok: true, enabled: true, syncWarning: 'Hub not configured' }
  }

  const fetchImpl = options.fetchImpl ?? defaultCompanyHubFetch
  const base = options.hubUrl.replace(/\/+$/u, '')
  try {
    const optRes = await fetchImpl(`${base}/pulse/opt-in`, {
      method: 'POST',
      headers: { authorization: `Bearer ${options.hubToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
      signal: AbortSignal.timeout(5000),
    })
    if (!optRes.ok) {
      return { ok: true, enabled: false, syncWarning: `HTTP ${String(optRes.status)}` }
    }
    const nextConfig = { ...parsed.value, pulseOptIn: true }
    writeCompanyAtomic(options.workspace, '.dsh-company/collaboration.json', `${JSON.stringify(nextConfig, null, 2)}\n`)
    const pulse = await pullCompanyPulseSnapshot({ hubUrl: base, hubToken: options.hubToken, fetchImpl })
    writePulseFile(options.workspace, true, pulse.finalDocs, pulse.seats)
    return { ok: true, enabled: true }
  } catch (error) {
    return { ok: true, enabled: false, syncWarning: error instanceof Error ? error.message : String(error) }
  }
}

export async function pullCompanyPulseSnapshot(options: {
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
  readonly signal?: AbortSignal
}): Promise<{ readonly finalDocs: number; readonly seats: readonly CollaborationPulseSeatCount[] }> {
  const fetchImpl = options.fetchImpl ?? defaultCompanyHubFetch
  const base = options.hubUrl.replace(/\/+$/u, '')
  const res = await fetchImpl(`${base}/pulse`, {
    method: 'GET',
    headers: { authorization: `Bearer ${options.hubToken}` },
    signal: options.signal ?? AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`)
  const body = await res.json() as { readonly pulse?: { readonly finalDocs?: unknown; readonly seats?: unknown } }
  const normalized = parseCollaborationPulse(JSON.stringify({
    v: 1,
    enabled: true,
    updatedAt: new Date().toISOString(),
    finalDocs: body.pulse?.finalDocs ?? 0,
    seats: body.pulse?.seats ?? [],
  }))
  return { finalDocs: normalized.finalDocs, seats: normalized.seats }
}

export async function refreshCompanyPulseIfEnabled(options: {
  readonly workspace: string
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
  readonly signal?: AbortSignal
}): Promise<void> {
  if (options.workspace.trim() === '') return
  const root = join(options.workspace, '.dsh-company')
  const read = readFileInsideState(root, join(root, 'collaboration.json'))
  if (read.kind !== 'text') return
  const parsed = parseCollaborationSeats(read.text)
  if (!parsed.ok || !parsed.value.enabled || parsed.value.pulseOptIn !== true) return
  const snapshot = await pullCompanyPulseSnapshot(options)
  writePulseFile(options.workspace, true, snapshot.finalDocs, snapshot.seats)
}
