/**
 * Pure leaf validator for `.dsh-company/bundle.json` v3 manifests.
 * Extracted so `host/fs/safe-file.ts` can enforce per-target write blocking
 * without introducing a circular dependency on `bundle-manifest.ts`.
 */
import { isRecord } from '../../lib/shared/guards.ts'

/** Current supported manifest schema version. */
export const BUNDLE_MANIFEST_VERSION = 3

export interface BundlePackMetadata {
  readonly name: string
  readonly version: string
}

export interface BundleManifestValue {
  readonly v: typeof BUNDLE_MANIFEST_VERSION
  readonly id: string
  readonly createdAt: string
  readonly pack: BundlePackMetadata
  readonly runBundle: { readonly schema: 1 }
}

export interface BundleManifestValidation {
  readonly ok: boolean
  readonly manifest?: BundleManifestValue
  readonly error?: string
  readonly unsupportedVersion?: number
  readonly legacyVersion?: number
}

/** Valid single-segment bundle id safe for joining under `company/identity/`. */
export function isSafeBundleId(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 128
    && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)
}

/** Validate a parsed bundle manifest value (v2 flagged as legacy upgradeable). */
export function validateBundleManifestValue(
  value: unknown,
  expectedPack?: BundlePackMetadata,
): BundleManifestValidation {
  if (!isRecord(value)) return { ok: false, error: 'manifest is not an object' }
  const version = value.v
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    return { ok: false, error: `v is not a positive integer (${String(version)})` }
  }
  if (version > BUNDLE_MANIFEST_VERSION) {
    return {
      ok: false,
      error: `manifest version ${String(version)} is newer than supported ${String(BUNDLE_MANIFEST_VERSION)}`,
      unsupportedVersion: version,
    }
  }
  if (version === 2) return { ok: false, legacyVersion: 2, error: 'v2 manifest pending in-place upgrade' }
  if (version !== BUNDLE_MANIFEST_VERSION) {
    return { ok: false, error: `unsupported manifest version ${String(version)}` }
  }
  if (!isSafeBundleId(value.id)) return { ok: false, error: 'id is missing or unsafe' }
  if (typeof value.createdAt !== 'string' || value.createdAt.trim() === '') {
    return { ok: false, error: 'createdAt is missing' }
  }
  const createdAt = new Date(value.createdAt)
  if (Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== value.createdAt) {
    return { ok: false, error: 'createdAt is not an ISO round-trip timestamp' }
  }
  const pack = value.pack
  if (!isRecord(pack) || typeof pack.name !== 'string' || typeof pack.version !== 'string') {
    return { ok: false, error: 'pack.name/pack.version is missing' }
  }
  if (expectedPack !== undefined && pack.name !== expectedPack.name) {
    return {
      ok: false,
      error: `pack name mismatch (manifest ${pack.name}@${pack.version}; current ${expectedPack.name}@${expectedPack.version})`,
    }
  }
  const runBundle = value.runBundle
  if (!isRecord(runBundle) || runBundle.schema !== 1) {
    return { ok: false, error: 'runBundle.schema is missing or not 1' }
  }
  return {
    ok: true,
    manifest: {
      v: BUNDLE_MANIFEST_VERSION,
      id: value.id,
      createdAt: value.createdAt,
      pack: { name: pack.name, version: pack.version },
      runBundle: { schema: 1 },
    },
  }
}
