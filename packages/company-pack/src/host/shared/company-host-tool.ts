/**
 * Unified factory and single-source tier registry for company-pack global host tools (R3 Wave 0; enforced R4 Wave 0).
 *
 * Provides the shared host-tool tier registry and runtime-enforced defense wrapper so all 7 global tools stay aligned:
 * 1. `defineCompanyHostTool(ctx, meta, definition)` validates mandatory `tier` against `HOST_TOOL_TIERS`,
 *    attaches default `sanitizeToolContentFinalizer`, and — when `mutating: true` — wraps `execute()` to
 *    enforce workspace resolution (`requireWorkspace`), `sandboxPolicy: read-only`, global `dataBlocked` /
 *    `companyWriteBlockReason`, and per-target `targetWorkspaceWriteBlockReason` BEFORE the inner handler runs.
 * 2. Callers needing custom response shapes pass `onBlocked(block)` so output schemas stay lossless without casts.
 */
import type { Context } from '@deepseek-ai/cordis'
import { type ToolDefinition, type ToolExecution, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { rawSessionHeaderCwd, sessionHeaderCwd } from '../../lib/shared/session-header.ts'
import { sanitizeToolContentFinalizer } from '../fs/tool-output-sanitizer.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'
import { canonicalPath } from '../run-bundle/paths.ts'
import { companyWriteBlockReason, companyWriteBlockReasonEn } from '../run-bundle/write-gate.ts'
import { isDangerousRoot } from '../workspace/dangerous-roots.ts'
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'

export type HostToolTier =
  | 'ceo-only'
  | 'eng-and-ceo'
  | 'all-company-roles'
  | 'support-allowed'

/**
 * Single source of truth mapping every global company-pack host tool name to its visibility tier.
 * Consumed by `tool-diet.ts`, `defineCompanyHostTool`, and `host-composition.spec.ts`.
 */
export const HOST_TOOL_TIERS: Readonly<Record<string, HostToolTier>> = {
  init_motion: 'ceo-only',
  close_motion: 'ceo-only',
  validate_deliverable: 'all-company-roles',
  quality_loop_verdict_hash: 'eng-and-ceo',
  workspace_doors: 'eng-and-ceo',
  cultivation_propose: 'all-company-roles',
  request_signoff: 'all-company-roles',
}

const NON_ENG_ROLES = new Set(['cfo', 'cmo', 'coo', 'vp-sales'])

/**
 * Compute company-pack global tools denied for `preset`, derived exclusively from `HOST_TOOL_TIERS`.
 */
export function deniedCompanyToolsForPreset(preset: string | undefined): readonly string[] {
  if (preset === undefined || preset === 'ceo') return []
  const denied: string[] = []
  for (const [name, tier] of Object.entries(HOST_TOOL_TIERS)) {
    if (isSupportPreset(preset)) {
      if (tier !== 'support-allowed') denied.push(name)
    } else if (NON_ENG_ROLES.has(preset)) {
      if (tier === 'ceo-only' || tier === 'eng-and-ceo') denied.push(name)
    } else if (preset === 'vp-eng') {
      if (tier === 'ceo-only') denied.push(name)
    }
  }
  return denied
}

interface SandboxPolicyLike {
  resolve?(request: { readonly session?: unknown }): { readonly mode?: unknown } | undefined
}

interface WorkingDirectoryLike {
  get?(session: unknown): unknown
}

export interface HostToolWriteGateOptions {
  readonly dataBlocked?: boolean | undefined
  readonly blockedReason?: string | undefined
  readonly blockedReasonEn?: string | undefined
}

export interface ResolvedHostToolWorkspace {
  readonly anchorRoot: string | undefined
  readonly liveCwd: string | undefined
  readonly dangerous: boolean
}

function readServiceFrom(target: unknown, name: string): unknown {
  if (target === null || typeof target !== 'object') return undefined
  const getSvc = Reflect.get(target, 'get') as ((svc: string) => unknown) | undefined
  if (typeof getSvc !== 'function') return undefined
  return getSvc.call(target, name)
}

/**
 * Resolve session workspace using live `workingDirectory.get` + `resolveCompanySessionRoot`.
 * Set `allowUninitializedFallback: true` only for tools that may bootstrap a brand-new workspace
 * directory without `.dsh-company/` yet (still rejects dangerous roots outright).
 */
export function resolveHostToolWorkspace(
  ctx: Context,
  exec: { readonly agent?: unknown },
  configuredWorkspace?: string,
  options: { readonly allowUninitializedFallback?: boolean } = {},
): ResolvedHostToolWorkspace {
  const agent = exec.agent as {
    readonly ctx?: unknown
    readonly session?: { readonly header?: { readonly cwd?: unknown } }
  } | undefined
  const wd = (readServiceFrom(agent?.ctx, 'workingDirectory') ?? readServiceFrom(ctx, 'workingDirectory')) as
    | WorkingDirectoryLike
    | undefined
  let liveCwd: string | undefined
  if (typeof wd?.get === 'function' && agent?.session !== undefined) {
    const live = wd.get(agent.session)
    if (typeof live === 'string' && live.trim() !== '') liveCwd = live
  }
  const headerCwd = sessionHeaderCwd(agent?.session) ?? rawSessionHeaderCwd(agent?.session)
  const configured = typeof configuredWorkspace === 'string' && configuredWorkspace.trim() !== ''
    ? configuredWorkspace
    : undefined
  const resolved = resolveCompanySessionRoot({
    ...(headerCwd === undefined ? {} : { cwd: headerCwd }),
    ...(configured === undefined ? {} : { bootWorkspace: configured }),
  })
  if (resolved.dangerous) return { anchorRoot: undefined, liveCwd, dangerous: true }
  if (resolved.root !== undefined) return { anchorRoot: resolved.root, liveCwd, dangerous: false }
  if (options.allowUninitializedFallback === true) {
    const candidate = headerCwd ?? configured
    if (candidate !== undefined && !isDangerousRoot(candidate)) {
      return { anchorRoot: canonicalPath(candidate), liveCwd, dangerous: false }
    }
    if (candidate !== undefined && isDangerousRoot(candidate)) {
      return { anchorRoot: undefined, liveCwd, dangerous: true }
    }
  }
  return { anchorRoot: undefined, liveCwd, dangerous: false }
}

export interface HostToolWriteBlock {
  readonly errorCode: 'READ_ONLY_SANDBOX' | 'WRITE_PAUSED'
  readonly reason: string
}

export interface CompanyHostToolBlock {
  readonly errorCode: 'WORKSPACE_UNRESOLVED' | 'READ_ONLY_SANDBOX' | 'WRITE_PAUSED'
  readonly reason: string
}

/**
 * Check `sandboxPolicy` (read-only), global `dataBlocked` / `companyWriteBlockReason`,
 * and (when `anchorRoot` is provided) per-target `targetWorkspaceWriteBlockReason`.
 */
export function hostToolWriteBlockReason(
  ctx: Context,
  exec: { readonly agent?: unknown },
  anchorRoot?: string,
  options: HostToolWriteGateOptions = {},
): HostToolWriteBlock | null {
  const agent = exec.agent as { readonly ctx?: unknown; readonly session?: unknown } | undefined
  const policySvc = (readServiceFrom(agent?.ctx, 'sandboxPolicy') ?? readServiceFrom(ctx, 'sandboxPolicy')) as
    | SandboxPolicyLike
    | undefined
  const resolvedPolicy = typeof policySvc?.resolve === 'function'
    ? policySvc.resolve(agent?.session === undefined ? {} : { session: agent.session })
    : undefined
  if (resolvedPolicy?.mode === 'read-only') {
    return {
      errorCode: 'READ_ONLY_SANDBOX',
      reason: 'Cannot write to company workspace in read-only sandbox mode.',
    }
  }
  const liveBlocked = companyWriteBlockReason()
  if (options.dataBlocked === true || liveBlocked !== null) {
    const en = liveBlocked !== null
      ? (companyWriteBlockReasonEn() ?? liveBlocked)
      : (options.blockedReasonEn ?? options.blockedReason ?? 'workspace writes paused')
    return {
      errorCode: 'WRITE_PAUSED',
      reason: `Company data writes are paused (${en}).`,
    }
  }
  if (anchorRoot !== undefined) {
    const targetBlock = targetWorkspaceWriteBlockReason(anchorRoot)
    if (targetBlock !== null) {
      return {
        errorCode: 'WRITE_PAUSED',
        reason: `Company data writes are paused (${targetBlock.en}).`,
      }
    }
  }
  return null
}

export interface CompanyHostToolOptions {
  readonly tier: HostToolTier
  readonly mutating?: boolean | undefined
  readonly resolveWorkspace?: ((args: unknown, exec: ToolRunContext) => ResolvedHostToolWorkspace) | undefined
  readonly requireWorkspace?: boolean | undefined
  readonly writeGate?: HostToolWriteGateOptions | undefined
  readonly shouldCheckWrite?: ((args: unknown) => boolean) | undefined
  readonly onBlocked?: ((block: CompanyHostToolBlock) => unknown) | undefined
}

/**
 * Wrap a `defineTool(...)` definition with mandatory `HOST_TOOL_TIERS` registration verification,
 * default `sanitizeToolContentFinalizer`, and (for `mutating: true`) enforced `execute()` write guards.
 * Throws immediately at registration if `name` is missing from `HOST_TOOL_TIERS` or declares a mismatched `tier`.
 */
export function defineCompanyHostTool(
  ctx: Context,
  meta: CompanyHostToolOptions,
  definition: ToolDefinition,
): ToolDefinition {
  const registeredTier = HOST_TOOL_TIERS[definition.name]
  if (registeredTier === undefined) {
    throw new Error(`Company host tool "${definition.name}" must be declared in HOST_TOOL_TIERS before registration.`)
  }
  if (registeredTier !== meta.tier) {
    throw new Error(
      `Company host tool "${definition.name}" tier mismatch: spec="${meta.tier}", HOST_TOOL_TIERS="${registeredTier}".`,
    )
  }
  const base: ToolDefinition = definition.finalizeContent === undefined
    ? { ...definition, finalizeContent: sanitizeToolContentFinalizer }
    : definition
  if (meta.mutating !== true) return base

  const innerExecute = (args: unknown, exec: ToolRunContext): Promise<unknown> => base.execute(args, exec)
  const formatBlock = (block: CompanyHostToolBlock): unknown => (
    meta.onBlocked !== undefined
      ? meta.onBlocked(block)
      : { ok: false, errorCode: block.errorCode, reason: block.reason }
  )
  return {
    ...base,
    execute(args: unknown, exec: ToolRunContext): Promise<unknown> {
      if (meta.shouldCheckWrite !== undefined && !meta.shouldCheckWrite(args)) {
        return innerExecute(args, exec)
      }
      const resolved = meta.resolveWorkspace?.(args, exec)
      if (meta.requireWorkspace === true && (resolved === undefined || resolved.dangerous || resolved.anchorRoot === undefined)) {
        return Promise.resolve(formatBlock({
          errorCode: 'WORKSPACE_UNRESOLVED',
          reason: 'cannot resolve a safe company session workspace',
        }))
      }
      const writeBlock = hostToolWriteBlockReason(ctx, exec, resolved?.anchorRoot, meta.writeGate)
      if (writeBlock !== null) {
        return Promise.resolve(formatBlock(writeBlock))
      }
      return innerExecute(args, exec)
    },
  }
}

export type CompanyToolExec = ToolExecution
