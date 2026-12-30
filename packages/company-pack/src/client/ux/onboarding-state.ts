/**
 * Pure Day-0 onboarding graduation state and local-storage persistence.
 *
 * Separates user-level product onboarding ("do I understand how Dream Team works?")
 * from workspace-level sample charter state (`company.md` `sample: true`), with zero
 * writes into `<workspace>/.dsh-company/`, zero module-level mutable collections,
 * and safe fallbacks when browser storage is unavailable.
 */
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import type { CompanyKey } from '../locales.ts'
import { isEmbeddedWorkshopSession } from '../contract/workshop-sessions.ts'
import { deriveCompanySessionStage, type ProjectionBag } from '../contract/workspace-text.ts'

export const ONBOARDING_GRADUATED_KEY = 'dsh.company.onboarding.graduated'
export const ONBOARDING_DESK_SEEN_KEY = 'dsh.company.onboarding.deskSeen'
export const ONBOARDING_SESSION_GRADUATE_THRESHOLD = 3
const ONBOARDING_CHANGE_EVENT = 'dsh-company:onboarding-change'

export interface OnboardingStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface OnboardingSessionRowLike {
  readonly id?: string
  readonly blank?: boolean
  readonly origin?: string | undefined
  readonly projectionValues?: ProjectionBag
}

export interface OnboardingSessionsSnapshotLike {
  readonly byId?: Readonly<Record<string, OnboardingSessionRowLike | undefined>> | undefined
  readonly projectionsBySession?: Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>> | undefined
}

export interface Day0ChipSpec {
  readonly id: 'warmup' | 'signoff' | 'charter'
  readonly labelKey: CompanyKey
  readonly promptKey: CompanyKey
}

export const DAY0_CHIP_SPECS: readonly Day0ChipSpec[] = [
  { id: 'warmup', labelKey: 'day0.chip.warmup.label', promptKey: 'day0.chip.warmup.prompt' },
  { id: 'signoff', labelKey: 'day0.chip.signoff.label', promptKey: 'day0.chip.signoff.prompt' },
  { id: 'charter', labelKey: 'day0.chip.charter.label', promptKey: 'day0.chip.charter.prompt' },
]

export const INPUT_PLACEHOLDER_KEY_BY_ROLE: Record<RoleId, CompanyKey> = {
  ceo: 'inputPlaceholder.ceo',
  cmo: 'inputPlaceholder.cmo',
  'vp-eng': 'inputPlaceholder.vp-eng',
  'vp-sales': 'inputPlaceholder.vp-sales',
  coo: 'inputPlaceholder.coo',
  cfo: 'inputPlaceholder.cfo',
}

function emitOnboardingChange(): void {
  if (typeof window === 'undefined' || typeof Event === 'undefined') return
  window.dispatchEvent(new Event(ONBOARDING_CHANGE_EVENT))
}

export function subscribeOnboardingState(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const onChange = (): void => { listener() }
  const onStorage = (event: StorageEvent): void => {
    if (event.key === ONBOARDING_GRADUATED_KEY || event.key === ONBOARDING_DESK_SEEN_KEY || event.key === null) {
      listener()
    }
  }
  window.addEventListener(ONBOARDING_CHANGE_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(ONBOARDING_CHANGE_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

function defaultStorage(): OnboardingStorageLike | null {
  try {
    if (typeof window === 'undefined') return null
    return window.localStorage
  } catch (error: unknown) {
    // intentional-fallback: private browsing or sandboxed iframes may throw on localStorage getter.
    console.warn(`[company] onboarding localStorage unavailable: ${String(error)}`)
    return null
  }
}

function safeGet(storage: OnboardingStorageLike | null, key: string): string | null {
  if (storage === null) return null
  try {
    return storage.getItem(key)
  } catch (error: unknown) {
    // intentional-fallback: treat unreadable storage as unset so onboarding never crashes UI.
    console.warn(`[company] onboarding storage read failed (${key}): ${String(error)}`)
    return null
  }
}

function safeSet(storage: OnboardingStorageLike | null, key: string, value: string): void {
  if (storage === null) return
  try {
    storage.setItem(key, value)
  } catch (error: unknown) {
    // intentional-fallback: quota or disabled storage must never break chat or HQ rendering.
    console.warn(`[company] onboarding storage write failed (${key}): ${String(error)}`)
  }
}

/**
 * Pure read: whether the user has graduated past Day-0 starter capsules.
 *
 * Returns `true` when any of the following holds:
 * 1. The user explicitly dismissed or previously graduated in browser storage;
 * 2. Any non-archived, non-workshop company session has entered formal collaboration (`stage !== 'normal'`);
 * 3. There are at least 3 non-blank, non-subagent, non-archived, non-workshop company sessions.
 */
export function deriveUserOnboardingGraduated(
  sessionsSnap: OnboardingSessionsSnapshotLike | undefined,
  archivedIds: ReadonlySet<string> = new Set(),
  storage: OnboardingStorageLike | null = defaultStorage(),
): boolean {
  if (safeGet(storage, ONBOARDING_GRADUATED_KEY) === '1') return true
  const byId = sessionsSnap?.byId
  if (byId === undefined) return false
  const projections = sessionsSnap?.projectionsBySession
  let startedCompanySessions = 0
  for (const [id, entry] of Object.entries(byId)) {
    if (entry === undefined) continue
    if (archivedIds.has(id)) continue
    if (isEmbeddedWorkshopSession(id as Parameters<typeof isEmbeddedWorkshopSession>[0])) continue
    const liveValues = projections?.[id]?.values
    const summaryValues = entry.projectionValues
    const merged: ProjectionBag = liveValues === undefined && summaryValues === undefined
      ? {}
      : { ...summaryValues, ...liveValues }
    const preset = merged.agentPreset
    if (typeof preset !== 'string' || !isRoleId(preset)) continue
    if (deriveCompanySessionStage(merged) !== 'normal') return true
    if (entry.blank !== true && entry.origin !== 'subagent') {
      startedCompanySessions += 1
      if (startedCompanySessions >= ONBOARDING_SESSION_GRADUATE_THRESHOLD) return true
    }
  }
  return false
}

/** Persist user-level onboarding graduation and notify live subscribers. */
export function persistUserOnboardingGraduated(storage: OnboardingStorageLike | null = defaultStorage()): void {
  if (safeGet(storage, ONBOARDING_GRADUATED_KEY) === '1') return
  safeSet(storage, ONBOARDING_GRADUATED_KEY, '1')
  emitOnboardingChange()
}

/** Alias used by explicit dismiss actions on Day-0 starter UI. */
export function dismissUserOnboarding(storage: OnboardingStorageLike | null = defaultStorage()): void {
  persistUserOnboardingGraduated(storage)
}

/** Whether the user has already opened the right-side Live Desk at least once. */
export function isLiveDeskSeen(storage: OnboardingStorageLike | null = defaultStorage()): boolean {
  return safeGet(storage, ONBOARDING_DESK_SEEN_KEY) === '1'
}

/** Mark the right-side Live Desk as seen so `HuddleRibbon` returns to compact copy. */
export function markLiveDeskSeen(storage: OnboardingStorageLike | null = defaultStorage()): void {
  if (safeGet(storage, ONBOARDING_DESK_SEEN_KEY) === '1') return
  safeSet(storage, ONBOARDING_DESK_SEEN_KEY, '1')
  emitOnboardingChange()
}
