/**
 * Dependency-preserving static tool diet per agent preset (`Eval Wave 4 Slice 4A`).
 *
 * Telemetry across 4,209 historical/replay sessions showed CFO / CMO / COO / VP-Sales
 * invoking DSH internal JSONL debugger tools (`session_event_*`, `session_trace`),
 * goal tools (`create_goal`, `get_goal`, `update_goal`), Cordis introspection (`cordis_inspect_*`),
 * and CEO duplicate-door inspection (`workspace_doors`) zero times (`0/1,106` operating-role
 * sessions), while support capability presets (`worker*`, `quality-loop-*`) inherited global
 * company-role tools (`cultivation_propose`, `request_signoff`, `present`, `workspace_doors`).
 *
 * Uses per-agent `ctx.tools.restrict({ deny })` intersected with `restrictableNames` instead
 * of semantic RAG tool pruning (`ComplexMCP` shows RAG severs implicit prerequisites), and keeps
 * `ceo` unrestricted so nested named children / team scopes are never shadowed unexpectedly.
 */
import type { Context } from '@deepseek-ai/cordis'
import { scopeOf, scopeParentOf } from '@deepseek-ai/dsh-scope'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { companyLogger, recordCompanySessionTrace } from '../logging/host-observability.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'
import { deniedCompanyToolsForPreset } from '../shared/company-host-tool.ts'

const NON_ENG_BUILTIN_DENY: readonly string[] = [
  'session_event_read',
  'session_event_search',
  'session_event_trace',
  'session_trace',
  'create_goal',
  'get_goal',
  'update_goal',
  'cordis_inspect',
]

const VP_ENG_BUILTIN_DENY: readonly string[] = [
  'create_goal',
  'get_goal',
  'update_goal',
  'cordis_inspect',
]

const SUPPORT_BUILTIN_DENY: readonly string[] = [
  'session_event_read',
  'session_event_search',
  'session_event_trace',
  'session_trace',
  'create_goal',
  'get_goal',
  'update_goal',
  'cordis_inspect',
  'present',
  'team_task_create',
  'team_task_list',
  'team_task_get',
  'team_task_update',
]

const NON_ENG_ROLES = new Set(['cfo', 'cmo', 'coo', 'vp-sales'])

interface RestrictToolsFace {
  getAll?(scope?: object): readonly { readonly name: string }[]
  restrict?(filter: { readonly allow?: readonly string[]; readonly deny?: readonly string[] }): () => void
  guard?(fn: (exec: { readonly name: string }) => string | undefined): () => void
}

interface AgentLike {
  readonly ctx: Context
  readonly session?: unknown
}

/**
 * Compute dependency-preserving global tools to deny for `preset`.
 * When `restrictableNames` is provided, only currently inherited/global names in
 * `restrictableNames` are returned so `tools.restrict()` never fails on absent globals.
 * @param preset - Composed preset id (`undefined` returns empty list).
 * @param restrictableNames - Available inherited/global tool names from public `tools.getAll(parentScope)`.
 * @returns Sorted tool names to pass to `tools.restrict({ deny })`.
 */
export function restrictedToolsForPreset(
  preset: string | undefined,
  restrictableNames?: ReadonlySet<string>,
): readonly string[] {
  if (preset === undefined || preset === 'ceo') return []
  let builtins: readonly string[]
  if (isSupportPreset(preset)) builtins = SUPPORT_BUILTIN_DENY
  else if (NON_ENG_ROLES.has(preset)) builtins = NON_ENG_BUILTIN_DENY
  else if (preset === 'vp-eng') builtins = VP_ENG_BUILTIN_DENY
  else return []

  const candidates = [...new Set([...builtins, ...deniedCompanyToolsForPreset(preset)])]
  const filtered = restrictableNames === undefined
    ? candidates
    : candidates.filter(name => restrictableNames.has(name))
  return filtered.sort()
}

/**
 * Register per-agent dependency-preserving global tool restrictions backed by Cordis `scope.effect`,
 * paired with a monotonic fail-closed `tools.guard()` fallback so runtime errors never leave forbidden tools callable.
 * Unloads cleanly on HMR / agent disposal.
 * @param ctx - Host plugin context.
 */
export function registerRoleToolDiet(ctx: Context): void {
  injectEachAgent<AgentLike>(ctx, ['tools'], (scope, agent) => {
    const preset = composedPresetOf(scope) ?? composedPresetOf(agent.ctx)
    const allCandidates = restrictedToolsForPreset(preset)
    if (allCandidates.length === 0) return

    const getTools = Reflect.get(scope, 'get') as ((name: string) => unknown) | undefined
    const tools = typeof getTools === 'function' ? getTools.call(scope, 'tools') as RestrictToolsFace | undefined : undefined
    if (tools?.restrict === undefined && tools?.guard === undefined) return

    const dietLog = companyLogger(ctx, 'tool-diet')
    let restrictableNames: ReadonlySet<string> | undefined
    let canRestrict = typeof tools.restrict === 'function'
    if (canRestrict && typeof tools.getAll === 'function' && !isSupportPreset(preset)) {
      try {
        const scopeKey = scopeOf(scope)
        const parentKey = scopeKey === undefined ? undefined : scopeParentOf(scopeKey)
        const defs = tools.getAll(parentKey)
        restrictableNames = new Set(defs.map(def => def.name))
      } catch (error) {
        canRestrict = false
        dietLog.warn(
          `company-pack: tool-diet getAll lookup skipped (${error instanceof Error ? error.message : String(error)}); falling back to fail-closed guard`,
        )
      }
    }

    // BUG-825：support preset 直接传递完整 SUPPORT_DENY（vendor tools.restrict({ deny }) 允许尚未出现在
    // preset generation scope 的 AgentToolRegistry 工具如 team_task_*，避免 getAll(generation.key) 返回空导致漏藏）。
    const deny = canRestrict
      ? (isSupportPreset(preset) ? allCandidates : restrictedToolsForPreset(preset, restrictableNames))
      : []
    const denySet = new Set(allCandidates)

    scope.effect(() => {
      let disposeRestrict: (() => void) | undefined
      let restrictedSet = new Set<string>()
      if (canRestrict && deny.length > 0 && tools.restrict !== undefined) {
        try {
          disposeRestrict = tools.restrict({ deny })
          restrictedSet = new Set(deny)
        } catch (error) {
          dietLog.warn(
            `company-pack: tool-diet restrict failed (${error instanceof Error ? error.message : String(error)}); falling back to fail-closed guard`,
          )
        }
      }
      const disposeGuard = typeof tools.guard === 'function'
        ? tools.guard((exec) => {
          // Tools already hidden by tools.restrict() are rejected by DSH resolve() as "unknown tool";
          // this monotonic guard fail-closes if restrict() failed/was unavailable or a restricted tool appears later.
          if (denySet.has(exec.name) && !restrictedSet.has(exec.name)) {
            return `Tool "${exec.name}" is restricted for preset "${preset}".`
          }
          return undefined
        })
        : undefined
      recordCompanySessionTrace(agent.session, 'plugin:company/tool-diet', {
        preset: preset ?? '',
        denied: restrictedSet.size > 0 ? deny : allCandidates,
      }, dietLog)
      return () => {
        disposeGuard?.()
        disposeRestrict?.()
      }
    })
  })
}
