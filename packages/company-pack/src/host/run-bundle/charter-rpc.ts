/**
 * Host RPC & narrow CAS persistence for Company & Redlines (`/company-charter`):
 * - `read`: workspace-scoped read of `company.md` & `policy-lines.md` (eliminates zero-session lock-out);
 * - `patch-identity`: narrow top-level scalar replacement in `company.md` via `writeCompanyAtomic`;
 * - `patch-policy`: single-line verbatim CAS replacement in `policy-lines.md` via `writeCompanyAtomic`.
 *
 * Host returns typed error codes + English diagnostics; client localizes via `locales.{zh,en}.ts`.
 */
import { z } from 'zod'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { CHARTER_READ_LIMIT, POLICY_LINES_READ_LIMIT } from '../../lib/company/charter-docs.ts'
import {
  COMPANY_CHARTER_RPC_CHANNEL,
  patchCompanyIdentityScalars,
  patchPolicyLineCas,
  type CompanyIdentityPatch,
  type PolicyLineCasPatch,
} from '../../lib/company/charter-edit.ts'
import { readCompanyFile, writeCompanyAtomic } from './company-root.ts'
import { canonicalPath, hasSafeCompanyRoot } from './paths.ts'
import { targetWorkspaceWriteBlockReason } from './bundle-manifest.ts'
import { companyWriteBlockReason, companyWriteBlockReasonEn } from './write-gate.ts'
import { errorMessage } from '../../lib/shared/error-message.ts'

const readPayloadSchema = z.object({
  workspacePath: z.string().min(1),
})

const patchIdentitySchema = z.object({
  workspacePath: z.string().min(1),
  company: z.string().optional(),
  productType: z.string().optional(),
  timeZone: z.string().optional(),
  clearSample: z.boolean().optional(),
})

const patchPolicySchema = z.object({
  workspacePath: z.string().min(1),
  label: z.string().min(1),
  expectedRawLine: z.string().min(1),
  nextDetail: z.string().min(1),
})

export interface CharterBundleReadResult {
  readonly companyRawText: string | null
  readonly companyTruncated: boolean
  readonly policyRawText: string | null
  readonly policyTruncated: boolean
}

export type CharterWriteOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: string; readonly message: string }

function sliceLines(text: string, limit: number): { readonly text: string; readonly truncated: boolean } {
  const lines = text.split(/\r?\n/)
  if (lines.length <= limit) return { text, truncated: false }
  return { text: lines.slice(0, limit).join('\n'), truncated: true }
}

/** Symlink-safe bounded read of `company.md` and `policy-lines.md` for a verified company workspace. */
export function readCharterBundle(workspace: string): CharterBundleReadResult {
  const companyRead = readCompanyFile(workspace, RUN_BUNDLE_PATHS.company)
  const policyRead = readCompanyFile(workspace, RUN_BUNDLE_PATHS.policyLines)
  const companySlice = companyRead.kind === 'text' ? sliceLines(companyRead.text, CHARTER_READ_LIMIT) : null
  const policySlice = policyRead.kind === 'text' ? sliceLines(policyRead.text, POLICY_LINES_READ_LIMIT) : null
  return {
    companyRawText: companySlice?.text ?? null,
    companyTruncated: companySlice?.truncated ?? false,
    policyRawText: policySlice?.text ?? null,
    policyTruncated: policySlice?.truncated ?? false,
  }
}

/** Narrowly patch top-level scalars in `company.md` via `writeCompanyAtomic`. */
export function writeCharterIdentity(workspace: string, patch: CompanyIdentityPatch): CharterWriteOutcome {
  const current = readCompanyFile(workspace, RUN_BUNDLE_PATHS.company)
  if (current.kind !== 'text') {
    return { ok: false, code: 'unreadable', message: 'Safe company.md could not be read; write refused.' }
  }
  const patched = patchCompanyIdentityScalars(current.text, patch)
  if (!patched.ok) {
    return patched.code === 'invalid-input'
      ? { ok: false, code: patched.code, message: 'Invalid or empty field value.' }
      : { ok: false, code: patched.code, message: 'Current company.md structure cannot be anchored safely; edit the raw file instead.' }
  }
  try {
    writeCompanyAtomic(workspace, RUN_BUNDLE_PATHS.company, patched.text, { lang: 'en' })
    return { ok: true }
  } catch (error) {
    return { ok: false, code: 'write-failed', message: `Failed to write company.md: ${errorMessage(error)}` }
  }
}

/** Narrowly replace one single-line policy rule in `policy-lines.md` using verbatim CAS. */
export function writePolicyLineCas(workspace: string, input: PolicyLineCasPatch): CharterWriteOutcome {
  const current = readCompanyFile(workspace, RUN_BUNDLE_PATHS.policyLines)
  if (current.kind !== 'text') {
    return { ok: false, code: 'unreadable', message: 'Safe policy-lines.md could not be read; write refused.' }
  }
  const patched = patchPolicyLineCas(current.text, input)
  if (!patched.ok) {
    switch (patched.code) {
      case 'complex-clause':
        return { ok: false, code: patched.code, message: 'Policy line has indented sub-clauses; edit raw file or discuss with owning executive.' }
      case 'stale-cas':
        return { ok: false, code: patched.code, message: 'Policy line changed concurrently; refresh before retrying.' }
      case 'ambiguous':
        return { ok: false, code: patched.code, message: 'Duplicate raw lines prevent unique replacement; edit raw file instead.' }
      default:
        return { ok: false, code: patched.code, message: 'Invalid policy text or failed round-trip validation; write refused.' }
    }
  }
  try {
    writeCompanyAtomic(workspace, RUN_BUNDLE_PATHS.policyLines, patched.text, { lang: 'en' })
    return { ok: true }
  } catch (error) {
    return { ok: false, code: 'write-failed', message: `Failed to write policy-lines.md: ${errorMessage(error)}` }
  }
}

export interface CharterRpcOptions {
  readonly workspace: string
  readonly dataBlocked: boolean
  readonly blockedReason?: string
  readonly blockedReasonEn?: string
}

export interface CharterHostContextLike {
  readonly inject?: unknown
  readonly get?: (name: string) => unknown
}

interface WorkspaceRegistryReader {
  list(): readonly { readonly path?: unknown }[]
}

interface HostConnectionRpcRegistrar {
  readonly rpc: {
    handle(
      channel: string,
      handler: (
        endpoint: string,
        payload: unknown,
        signal: AbortSignal,
        peer: { readonly principal: { readonly kind: string } },
      ) => Promise<
        | { readonly ok: true; readonly value: unknown }
        | { readonly ok: false; readonly error: { readonly code: string; readonly message: string; readonly details: object } }
      >,
    ): () => Promise<void>
  }
}

function readContextService(target: object, key: string): object | undefined {
  const getter: unknown = Reflect.get(target, 'get')
  if (typeof getter !== 'function') return undefined
  const value: unknown = (getter as (name: string) => unknown).call(target, key)
  return typeof value === 'object' && value !== null ? value : undefined
}

function isAllowedWorkspace(ctx: CharterHostContextLike, primaryWorkspace: string, candidateRaw: string): string | null {
  const candidate = canonicalPath(candidateRaw)
  if (candidate === '') return null
  if (!hasSafeCompanyRoot(candidate, true)) return null
  const normalizedPrimary = primaryWorkspace !== '' ? canonicalPath(primaryWorkspace) : ''
  if (normalizedPrimary !== '' && candidate === normalizedPrimary) return candidate
  const registry = readContextService(ctx, 'workspaceRegistry') as WorkspaceRegistryReader | undefined
  if (registry !== undefined && typeof registry.list === 'function') {
    for (const entry of registry.list()) {
      if (typeof entry.path === 'string' && canonicalPath(entry.path) === candidate) {
        return candidate
      }
    }
  }
  return null
}

function rpcFail(code: string, message: string) {
  return Promise.resolve({ ok: false as const, error: { code, message, details: {} } })
}

/**
 * Optionally mount `/company-charter` RPC channel when Host `connection` service is present.
 * Disposes cleanly on Cordis reload via `scope.effect`.
 */
export function registerCharterRpc(ctx: CharterHostContextLike, options: CharterRpcOptions): void {
  const injectRaw: unknown = Reflect.get(ctx, 'inject')
  if (typeof injectRaw !== 'function') return
  const injectFn = injectRaw as (deps: readonly string[], callback: (scoped: object) => void) => unknown
  injectFn.call(ctx, ['connection', 'webServer'], (scoped) => {
    const connection = readContextService(scoped, 'connection') as HostConnectionRpcRegistrar | undefined
    if (connection?.rpc === undefined) return
    const dispose = connection.rpc.handle(COMPANY_CHARTER_RPC_CHANNEL, (endpoint, payload, _signal, peer) => {
      if (peer.principal.kind !== 'owner') {
        return rpcFail('company/forbidden', 'Owner permission required.')
      }
      if (endpoint === 'read') {
        const parsed = readPayloadSchema.safeParse(payload)
        if (!parsed.success) return rpcFail('company/bad-request', 'workspacePath required')
        const verified = isAllowedWorkspace(ctx, options.workspace, parsed.data.workspacePath)
        if (verified === null) return rpcFail('company/workspace-not-allowed', 'Workspace is not a registered company disk.')
        return Promise.resolve({ ok: true as const, value: readCharterBundle(verified) })
      }

      const liveBlock = companyWriteBlockReason()
      if (options.dataBlocked || liveBlock !== null) {
        const reason = (liveBlock !== null ? companyWriteBlockReasonEn() : options.blockedReasonEn)
          ?? 'Company data writes are currently paused.'
        return rpcFail('company/write-blocked', reason)
      }

      if (endpoint === 'patch-identity') {
        const parsed = patchIdentitySchema.safeParse(payload)
        if (!parsed.success) return rpcFail('company/bad-request', 'Invalid identity patch payload')
        const verified = isAllowedWorkspace(ctx, options.workspace, parsed.data.workspacePath)
        if (verified === null) return rpcFail('company/workspace-not-allowed', 'Workspace is not a registered company disk.')
        const targetBlock = targetWorkspaceWriteBlockReason(verified)
        if (targetBlock !== null) return rpcFail('company/write-blocked', targetBlock.en)
        const outcome = writeCharterIdentity(verified, parsed.data)
        if (!outcome.ok) return rpcFail(`company/${outcome.code}`, outcome.message)
        return Promise.resolve({ ok: true as const, value: readCharterBundle(verified) })
      }

      if (endpoint === 'patch-policy') {
        const parsed = patchPolicySchema.safeParse(payload)
        if (!parsed.success) return rpcFail('company/bad-request', 'Invalid policy patch payload')
        const verified = isAllowedWorkspace(ctx, options.workspace, parsed.data.workspacePath)
        if (verified === null) return rpcFail('company/workspace-not-allowed', 'Workspace is not a registered company disk.')
        const targetBlock = targetWorkspaceWriteBlockReason(verified)
        if (targetBlock !== null) return rpcFail('company/write-blocked', targetBlock.en)
        const outcome = writePolicyLineCas(verified, parsed.data)
        if (!outcome.ok) return rpcFail(`company/${outcome.code}`, outcome.message)
        return Promise.resolve({ ok: true as const, value: readCharterBundle(verified) })
      }

      return rpcFail('company/not-found', `Unknown endpoint: ${endpoint}`)
    })
    const effectRaw: unknown = Reflect.get(scoped, 'effect')
    if (typeof effectRaw === 'function') {
      Reflect.apply(effectRaw, scoped, [() => dispose, 'company-pack: /company-charter rpc'])
    }
  })
}
