/**
 * companySeats host read surface (S1): read `.dsh-company/collaboration.json`
 * into a synchronous routing service. The service is always provided; a
 * missing file is legacy single-machine mode, while a bad/unsafe file leaves
 * providerFor throwing so preset mounting fails closed.
 */
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { readFileInsideState } from '../fs/safe-file.ts'
import { RUN_BUNDLE_DIR } from '../../lib/shared/run-bundle-paths.ts'
import {
  LEGACY_COLLABORATION_SEATS,
  parseCollaborationSeats,
  remoteSeatFor,
  seatProviderFor,
  type CompanySeatsService,
} from '../../lib/company/collaboration-seats.ts'

export const COMPANY_SEATS_SERVICE = 'companySeats'
export const COMPANY_SEATS_FILE = 'collaboration.json'

/** Read one workspace's seat routing; empty workspace or missing file = legacy. */
export function createCompanySeatsService(workspace: string): CompanySeatsService {
  if (workspace === '') return legacyService()
  const read = readFileInsideState(workspace, join(workspace, RUN_BUNDLE_DIR, COMPANY_SEATS_FILE))
  if (read.kind === 'missing') return legacyService()
  if (read.kind === 'unsafe') return invalidService(`collaboration.json unavailable: ${read.reasonZh}`)
  const parsed = parseCollaborationSeats(read.text)
  if (!parsed.ok) return invalidService(parsed.error)
  return Object.freeze({
    self: parsed.value.self,
    ...(parsed.value.hub === undefined ? {} : { hub: parsed.value.hub }),
    ...(parsed.value.tier1Scope === undefined ? {} : { tier1Scope: parsed.value.tier1Scope }),
    ...(parsed.value.pulseOptIn === undefined ? {} : { pulseOptIn: parsed.value.pulseOptIn }),
    providerFor: (seat: string) => seatProviderFor(parsed.value, seat),
    remoteSeat: (seat: string) => remoteSeatFor(parsed.value, seat),
  })
}

/** Register with the host; preset rows consume it via `inject: ['companySeats']`. */
export function registerCompanySeats(ctx: Context, workspace: string): CompanySeatsService {
  const service = createCompanySeatsService(workspace)
  ctx.provide(COMPANY_SEATS_SERVICE, service)
  return service
}

function legacyService(): CompanySeatsService {
  return Object.freeze({
    self: undefined,
    providerFor: (seat: string) => seatProviderFor(LEGACY_COLLABORATION_SEATS, seat),
    remoteSeat: (seat: string) => remoteSeatFor(LEGACY_COLLABORATION_SEATS, seat),
  })
}

function invalidService(reason: string): CompanySeatsService {
  return Object.freeze({
    self: undefined,
    remoteSeat: (_seat: string): never => {
      throw new Error(`companySeats unavailable: ${reason}`)
    },
    providerFor: (_seat: string): never => {
      throw new Error(`companySeats unavailable: ${reason}`)
    },
  })
}
