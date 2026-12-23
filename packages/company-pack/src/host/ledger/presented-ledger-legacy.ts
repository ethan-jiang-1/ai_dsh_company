/**
 * Isolated boundary adapter for pre-`dirSlugs` presented-ledger compatibility (0.3.10 / BUG-996).
 *
 * Keeps legacy catalog migration, `legacySlugs` capture during first `dirSlugs` upgrade, and
 * archive-only `legacySlugs` lookup out of the core ledger logic so callers cannot accidentally
 * copy legacy fallback branches into live deliverable logic.
 */
import { normalizeRel, slugFromDirName, type DeliverablesCatalog } from '../../lib/deliverables/deliverables-catalog.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'

export interface LegacyPresentedLedgerView {
  readonly paths: Readonly<Record<string, boolean>>
  readonly slugs: Readonly<Record<string, boolean>>
  readonly dirSlugs?: Readonly<Record<string, boolean>>
  readonly legacySlugs?: Readonly<Record<string, boolean>>
}

export interface LegacyPresentedDictOps {
  cloneOwnBoolMap(base: Readonly<Record<string, boolean>> | undefined): Record<string, boolean>
  defineOwnBool(target: Record<string, boolean>, key: string, value: boolean): void
  ownBool(map: Readonly<Record<string, boolean>> | undefined, key: string): boolean | undefined
}

/** Migrate `presented` flags from a pre-0.3.10 catalog file where `false` lived inside the index. */
export function presentedFromLegacyCatalogAdapter(
  catalog: DeliverablesCatalog | null,
  ops: Pick<LegacyPresentedDictOps, 'defineOwnBool'>,
  now: Date = new Date(),
): {
  readonly schema: 1
  readonly updatedAt: string
  readonly paths: Readonly<Record<string, boolean>>
  readonly slugs: Readonly<Record<string, boolean>>
} {
  const paths = Object.create(null) as Record<string, boolean>
  const slugs = Object.create(null) as Record<string, boolean>
  for (const entry of catalog?.entries ?? []) {
    if (entry.presented !== true && entry.presented !== false) continue
    ops.defineOwnBool(paths, normalizeRel(entry.path), entry.presented)
    if (entry.presented) ops.defineOwnBool(slugs, entry.slug, true)
  }
  return { schema: 1, updatedAt: now.toISOString(), paths, slugs }
}

/**
 * Snapshot existing `slugs` into `legacySlugs` the first time a pre-`dirSlugs` ledger upgrades
 * so historical archived deliverables keep `presented: true` without lighting live drafts.
 */
export function preserveLegacySlugsOnUpgrade(
  baseSlugs: Readonly<Record<string, boolean>>,
  currentDirSlugs: Readonly<Record<string, boolean>> | undefined,
  currentLegacySlugs: Readonly<Record<string, boolean>> | undefined,
  cloneOwnBoolMap: LegacyPresentedDictOps['cloneOwnBoolMap'],
): Record<string, boolean> | undefined {
  if (currentLegacySlugs !== undefined) return cloneOwnBoolMap(currentLegacySlugs)
  if (currentDirSlugs === undefined && Object.keys(baseSlugs).length > 0) {
    return cloneOwnBoolMap(baseSlugs)
  }
  return undefined
}

/**
 * Archive-only legacy `presented` fallback for ledgers upgraded from pre-`dirSlugs` format.
 * Never returns `true` for live deliverables under `deliverables/` (`BUG-801` / `BUG-996`).
 */
export function legacyArchivePresentedOf(
  ledger: LegacyPresentedLedgerView,
  normPath: string,
  dirKey: string,
  ownBool: LegacyPresentedDictOps['ownBool'],
): boolean | null {
  if (ledger.dirSlugs === undefined) {
    const dirSlug = slugFromDirName(dirKey)
    return dirSlug !== '' && ownBool(ledger.slugs, dirSlug) === true ? true : null
  }
  if (ledger.legacySlugs !== undefined && normPath.startsWith(`${RUN_BUNDLE_PATHS.archive}/`)) {
    const dirSlug = slugFromDirName(dirKey)
    if (dirSlug !== '' && ownBool(ledger.legacySlugs, dirSlug) === true) return true
  }
  return null
}
