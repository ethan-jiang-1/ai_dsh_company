/**
 * 工作区读围栏的接线面（同步单调 `tools.guard()`；2026-12-01，BUG-429；2026-12-14 迁入同步 fail-closed）。
 *
 * 判据住在 `workspace-fence-rules.ts`（纯函数、keyless 直测）；本文件只做三件事：
 * ① 认出「这是不是公司会话」；② 同步读 `workingDirectory.get(session)` 与 `present` 同源解析 cwd（BUG-154）；
 * ③ 将越界判决或意外异常转为脱敏 fail-closed deny 串。
 *
 * 白名单只读根只收角色本来就该读的盘外区：**pack 只读内容与技能根**（`content/` 与 `presets/`，
 * 不含 `src/`/`lib/`/`package.json`）、`<DSH_HOME>/company/methods/`（公司级方法层）与
 * `<DSH_HOME>/attachments/`（用户亲手递给这场会话的附件；`read_image` 要读它，拦了就是把「看这张图」变成不可用）。
 * 值班（`duty-`）会话只保留 pack 公开面与锚点投影盘，不继承 owner 的 methods / attachments / wiki
 * 只读根（BUG-756；值班的本角色方法经角色 preset 的 `skill` 装载）。
 * **会话库 `sessions/` 不在白名单**——那正是跨 workspace 泄漏面。写/变目录工具（`write`/`edit`/`working_directory`/`apply_patch`）
 * 严格锁在工作区锚点内，绝不放行任何只读白名单根。
 *
 * 非公司会话、缺失 anchor 且未设 `denyWhenUnanchored`、无路径参数仍沿用规则层放行；一旦公司会话围栏自身抛错，fail-closed 阻断并记录宿主机日志。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { lstatEntry, pathExists, realpathNativeOrUndefined } from './safe-file.ts'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { errorMessage, isMissingFileError } from '../../lib/shared/error-message.ts'
import { isRecord } from '../../lib/shared/guards.ts'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { sessionHeaderCwd } from '../../lib/shared/session-header.ts'
import { companyLogger } from '../logging/host-observability.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { resolveContentDir } from '../run-bundle/bootstrap.ts'
import { checkWikiPointer, readStartupSettings, resolveWikiDir } from '../startup/startup-store.ts'
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'
import { acceptableWhitelistRoot, fenceVerdict, hasCompanySegment, isMutatingToolCall } from './workspace-fence-rules.ts'
import { isInside, pathComparisonKey } from './safe-file.ts'

/** 公司角色 preset（与 `presets/` 下的六个角色目录同名）。 */
const COMPANY_ROLE_PRESETS: readonly string[] = ['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales']

/** 同步工具调用载荷窄面（`tools.guard()` 为严格同步契约）。 */
interface GuardExecutionLike {
  readonly name?: unknown
  readonly arguments?: unknown
  readonly agent?: {
    readonly ctx?: Context
    readonly session?: {
      readonly id?: unknown
      readonly header?: { readonly cwd?: string; readonly id?: unknown }
    }
  }
}

/** workingDirectory 服务的同步读取面（缺失或抛错时回退 header.cwd）。 */
interface WorkingDirectorySyncLike {
  get?(session: unknown): string
}

interface ScheduleTargetLike {
  readonly kind?: string
  readonly sessionId?: string
}

interface ScheduleViewLike {
  readonly target?: ScheduleTargetLike
  readonly code?: string
}

interface SandboxPolicyLike {
  resolve?(request: { readonly session?: unknown }): { readonly mode?: unknown } | undefined
}

const PLAYWRIGHT_MCP_PREFIX = 'mcp__playwright-mcp__'

interface ScheduleServiceLike {
  view?(request: { readonly id: string }): Promise<ScheduleViewLike>
  all?(): Promise<readonly { readonly target?: ScheduleTargetLike }[]>
  list?(request?: { readonly limit?: number; readonly offset?: number }): Promise<{
    readonly items: readonly { readonly target?: ScheduleTargetLike }[]
    readonly total?: number
  }>
}

const SCHEDULE_TOOLS: ReadonlySet<string> = new Set([
  'schedule_create',
  'schedule_list',
  'schedule_view',
  'schedule_edit',
])

function isSameSessionTarget(
  target: ScheduleTargetLike | undefined,
  sessionId: string | undefined,
): boolean {
  return sessionId !== undefined && sessionId !== '' && target?.kind === 'session' && target.sessionId === sessionId
}

function scheduleSyncDenial(tool: string, args: unknown): string | undefined {
  if (!SCHEDULE_TOOLS.has(tool)) return undefined
  const record = isRecord(args) ? args : {}
  if (tool === 'schedule_create' && record.target !== 'this_session') {
    return 'Company sessions may only schedule tasks targeting "this_session".'
  }
  if (tool === 'schedule_edit' && record.target !== undefined && record.target !== 'this_session') {
    return 'Company sessions may not retarget scheduled tasks away from "this_session".'
  }
  return undefined
}

/** 注入面（keyless 可测）。 */
export interface WorkspaceFenceDeps {
  readonly contentDir?: string
  readonly packRoot?: string
  readonly methodsRoot?: string
  readonly attachmentsRoot?: string
  /** 宿主启动盘根：会话 cwd 在启动盘子目录时锚回它（BUG-685/689/694）。 */
  readonly workspace?: string
  /** 测试/嵌入面：覆盖 agent 的 composed preset 读取（生产不传）。 */
  readonly presetOf?: (agentCtx: Context) => string | undefined
  /** 该会话工作区声明的外置 wiki 根（只读知识区）；缺省从 `startup.json` 的 `wiki` 指针解析。 */
  readonly wikiRootFor?: (cwd: string) => string | undefined
  readonly logger?: { readonly warn?: (message: string, ...args: unknown[]) => void }
}

/** 这个 preset 是不是公司会话（角色或 support 能力档）。 */
export function isCompanyPreset(preset: string | undefined): boolean {
  if (preset === undefined) return false
  return COMPANY_ROLE_PRESETS.includes(preset) || isSupportPreset(preset)
}

/** 缺省解析 pack `content/`：打包态 `lib/index.js` 走 `../content/`，源码态 `src/host/fs/workspace-fence.ts` 回退三级到包根 `content/`。 */
function defaultContentDir(): string {
  const fromBundled = resolveContentDir(import.meta.url)
  return pathExists(fromBundled) ? fromBundled : fileURLToPath(new URL('../../../content/', import.meta.url))
}

/**
 * 注册同步单调工作区读围栏（`tools.guard()` 由 Cordis scope 管生命周期，不另外返回 disposer）。
 * @param ctx - host 上下文。
 * @param overrides - 测试注入（pack 根、方法层/附件根、wiki 解析器、logger）。
 */
export function registerWorkspaceFence(ctx: Context, overrides: Partial<WorkspaceFenceDeps> = {}): void {
  const contentDir = overrides.contentDir
    ?? (overrides.packRoot !== undefined ? join(overrides.packRoot, 'content') : defaultContentDir())
  // BUG-672：白名单精确拆为 `content/` 与 `presets/` 两根，绝不放行整棵 packRoot（否则 `src/`、`lib/`、`package.json` 全部暴露）。
  const packRoot = overrides.packRoot ?? dirname(contentDir)
  const presetsDir = join(packRoot, 'presets')
  const packReadRoots = contentDir === presetsDir ? [contentDir] : [contentDir, presetsDir]
  const methodsRoot = overrides.methodsRoot ?? join(resolveDshHome(), 'company', 'methods')
  const attachmentsRoot = overrides.attachmentsRoot ?? join(resolveDshHome(), 'attachments')
  // 产品允许**外置 wiki**（workspace 外、只读可查，startup-prompt 的三档语义）。它不是别的公司盘，
  // 拦了就把「按 wiki 指引查」变成不可用 ⇒ 按会话工作区声明的指针放行（结果按 cwd 缓存，别每个调用读盘）。
  const wikiCache = new Map<string, { readonly stamp: string; readonly root: string | undefined; readonly realRoot: string | undefined }>()
  const startupSettingsStamp = (cwd: string): string => {
    const st = lstatEntry(join(cwd, RUN_BUNDLE_PATHS.startup))
    return st === null ? 'missing' : `${String(st.mtimeMs)}:${String(st.size)}:${String(st.ino)}`
  }
  const realOfOrUndefined = realpathNativeOrUndefined
  const wikiRootFor = overrides.wikiRootFor ?? ((cwd: string): string | undefined => {
    const stamp = startupSettingsStamp(cwd)
    const cached = wikiCache.get(cwd)
    if (cached !== undefined && cached.stamp === stamp) {
      if (cached.root === undefined) return undefined
      // BUG-826：缓存命中也复核物理路径未发生软链重指。
      const liveReal = realOfOrUndefined(cached.root)
      if (
        liveReal !== undefined
        && cached.realRoot !== undefined
        && pathComparisonKey(liveReal) === pathComparisonKey(cached.realRoot)
        && pathExists(cached.root)
      ) return cached.root
    }
    let root: string | undefined
    let realRoot: string | undefined
    try {
      const value = readStartupSettings(cwd).wiki
      if (typeof value === 'string' && value.trim() !== '') {
        const resolved = resolveWikiDir(cwd, value)
        const physical = realOfOrUndefined(resolved)
        const cwdReal = realOfOrUndefined(cwd) ?? cwd
        // BUG-826：物理路径（realpath）同样必须通过多段根、非 `.dsh-company` 与非工作区祖先校验。
        const usable = physical !== undefined
          && checkWikiPointer(cwd, value).ok
          && !hasCompanySegment(resolved)
          && !hasCompanySegment(physical)
          && !isInside(resolved, cwd)
          && !isInside(physical, cwdReal)
          && acceptableWhitelistRoot(resolved) !== undefined
          && acceptableWhitelistRoot(physical) !== undefined
        if (usable) {
          root = physical
          realRoot = physical
        }
      }
    } catch (error: unknown) {
      // intentional-fallback: 读不到设置 = 没有外置 wiki，按界内处理
      if (!isMissingFileError(error)) safeWarn(`company-pack: workspace fence wiki settings read failed (${errorMessage(error)})`)
    }
    wikiCache.set(cwd, { stamp, root, realRoot })
    return root
  })
  const fenceLog = overrides.logger ?? companyLogger(ctx, 'workspace-fence')
  const lookup = (ctx as { get?: (name: string) => unknown }).get

  const resolveSyncCwd = (raw: GuardExecutionLike, headerCwd: string | undefined): string | undefined => {
    const session = raw.agent?.session
    if (session === undefined) return headerCwd
    const readFrom = (targetCtx: Context | undefined): string | undefined => {
      if (targetCtx === undefined) return undefined
      const ctxLookup = targetCtx === ctx ? lookup : (targetCtx as { get?: (name: string) => unknown }).get
      if (typeof ctxLookup !== 'function') return undefined
      try {
        const service = ctxLookup.call(targetCtx, 'workingDirectory') as WorkingDirectorySyncLike | undefined
        const live = service?.get?.(session)
        return typeof live === 'string' && live.trim() !== '' ? live : undefined
      } catch (error: unknown) {
        // intentional-fallback: workingDirectory service unavailable; fall back to header.cwd
        safeWarn(`company-pack: workspace fence workingDirectory lookup failed (${errorMessage(error)})`)
        return undefined
      }
    }
    return readFrom(raw.agent?.ctx) ?? readFrom(ctx) ?? headerCwd
  }

  const safeWarn = (message: string): void => {
    try {
      fenceLog.warn?.(message)
    } catch (logError: unknown) {
      // intentional-fallback: 日志器抛错不得绕过 fail-closed 返回
      process.stderr.write(`company-pack: workspace fence logger failed (${errorMessage(logError)})\n`)
    }
  }

  const resolveGuardedPreset = (raw: GuardExecutionLike): { readonly kind: 'skip' } | { readonly kind: 'guard'; readonly preset: string | undefined } => {
    const rawSessionId = raw.agent?.session?.id ?? raw.agent?.session?.header?.id
    const agentCtx = raw.agent?.ctx
    const preset = agentCtx === undefined
      ? undefined
      : (overrides.presetOf?.(agentCtx) ?? composedPresetOf(agentCtx))
    // BUG-1099：与 evaluateScheduleAsync 对齐，即使缺失 preset 仍对 duty-* 会话施加工作区围栏。
    if (!isCompanyPreset(preset) && !isDutySessionId(rawSessionId)) return { kind: 'skip' }
    return { kind: 'guard', preset }
  }

  const evaluateFenceGuard = (exec: unknown): string | undefined => {
    const raw = exec as GuardExecutionLike
    let preset: string | undefined
    try {
      const checked = resolveGuardedPreset(raw)
      if (checked.kind === 'skip') return undefined
      preset = checked.preset
    } catch (error) {
      safeWarn(`company-pack: workspace fence blocked on preset lookup error (${error instanceof Error ? error.message : String(error)})`)
      return 'Workspace fence encountered an internal error and blocked this tool call (fail-closed). Check host logs and retry.'
    }

    try {
      const session = raw.agent?.session
      const duty = isDutySessionId(session?.id ?? session?.header?.id)
      const headerCwd = sessionHeaderCwd(raw.agent?.session)
      // BUG-694/689/685：锚点只认「可信公司盘根」（启动盘 / bundle 盘根 / 已初始化盘），
      // 不再回退任意会话 cwd；盘外或危险根会话的带路径工具调用 fail-closed。
      const resolvedRoot = resolveCompanySessionRoot({
        ...(headerCwd === undefined ? {} : { cwd: headerCwd }),
        ...(overrides.workspace === undefined ? {} : { bootWorkspace: overrides.workspace }),
      })
      const anchorRoot = resolvedRoot.root
      const cwd = resolveSyncCwd(raw, headerCwd)
      // BUG-826：若会话缺 `header.cwd` 但 live `workingDirectory` 给了路径（如默认 process.cwd()）且无公司盘根，同样 fail-closed；
      // 仅当 headerCwd 与 cwd 同时缺失的退化载荷保持兼容放行。
      const denyWhenUnanchored = (headerCwd !== undefined || cwd !== undefined) && resolvedRoot.source === 'none'
      const toolName = typeof raw.name === 'string' ? raw.name : ''
      const schedDeny = scheduleSyncDenial(toolName, raw.arguments)
      if (schedDeny !== undefined) {
        safeWarn(`company-pack: schedule isolation denied ${toolName} (${preset ?? 'unknown'})`)
        return schedDeny
      }
      if (toolName.startsWith(PLAYWRIGHT_MCP_PREFIX) && isMutatingToolCall(toolName, raw.arguments)) {
        const hostPolicy = typeof lookup === 'function'
          ? lookup.call(ctx, 'sandboxPolicy') as SandboxPolicyLike | undefined
          : undefined
        const agentGet = (raw.agent?.ctx as { readonly get?: (name: string) => unknown } | undefined)?.get
        const agentPolicy = typeof agentGet === 'function'
          ? agentGet.call(raw.agent?.ctx, 'sandboxPolicy') as SandboxPolicyLike | undefined
          : undefined
        const policySvc = agentPolicy ?? hostPolicy
        const resolvedPolicy = typeof policySvc?.resolve === 'function'
          ? policySvc.resolve(session === undefined ? {} : { session })
          : undefined
        if (resolvedPolicy?.mode === 'read-only') {
          return 'Blocked Playwright MCP write in read-only sandbox mode.'
        }
      }

      const wikiAnchor = anchorRoot ?? cwd
      const wikiRoot = duty || wikiAnchor === undefined ? undefined : wikiRootFor(wikiAnchor)
      const verdict = fenceVerdict({
        tool: toolName,
        args: raw.arguments,
        cwd,
        anchorRoot,
        denyWhenUnanchored,
        fileOnlyRoots: wikiRoot === undefined ? [] : [wikiRoot],
        allowedRoots: duty
          ? [...packReadRoots]
          : [...packReadRoots, methodsRoot, attachmentsRoot, ...(wikiRoot === undefined ? [] : [wikiRoot])],
        isCompanySession: true,
      })
      if (verdict.kind === 'deny') {
        safeWarn(`company-pack: workspace fence denied ${String(raw.name)} (${preset ?? 'unknown'})`)
        return verdict.reason
      }
      return undefined
    } catch (error) {
      safeWarn(`company-pack: workspace fence blocked fail-closed (${error instanceof Error ? error.message : String(error)})`)
      return 'Workspace fence encountered an internal error and blocked this tool call (fail-closed). Check host logs and retry.'
    }
  }

  const evaluateScheduleAsync = async (exec: unknown): Promise<string | undefined> => {
    const raw = exec as GuardExecutionLike
    const toolName = typeof raw.name === 'string' ? raw.name : ''
    if (!SCHEDULE_TOOLS.has(toolName)) return undefined
    const rawSessionId = raw.agent?.session?.id ?? raw.agent?.session?.header?.id
    try {
      if (resolveGuardedPreset(raw).kind === 'skip') return undefined
    } catch {
      return 'Schedule isolation guard encountered an internal error and blocked this tool call (fail-closed).'
    }
    const syncDeny = scheduleSyncDenial(toolName, raw.arguments)
    if (syncDeny !== undefined) return syncDeny
    if (toolName === 'schedule_create') return undefined
    const schedule = typeof lookup === 'function' ? lookup.call(ctx, 'schedule') as ScheduleServiceLike | undefined : undefined
    if (schedule === undefined) {
      return 'Schedule service unavailable; company sessions cannot inspect or modify host-wide schedules (fail-closed).'
    }
    const currentSessionId = typeof rawSessionId === 'string' && rawSessionId.trim() !== '' ? rawSessionId : undefined
    if (toolName === 'schedule_list') {
      try {
        let items: readonly { readonly target?: ScheduleTargetLike }[]
        if (typeof schedule.all === 'function') {
          items = await schedule.all()
        } else if (typeof schedule.list === 'function') {
          const res: unknown = await schedule.list({ limit: 500 })
          if (!isRecord(res) || !Array.isArray(res.items)) {
            return 'Blocked "schedule_list": invalid schedule listing response (fail-closed).'
          }
          if (typeof res.total === 'number' && res.total > res.items.length) {
            return 'Blocked "schedule_list": schedule listing is truncated and ownership cannot be fully verified (fail-closed).'
          }
          items = res.items as readonly { readonly target?: ScheduleTargetLike }[]
        } else {
          return 'Blocked "schedule_list": schedule service cannot enumerate tasks (fail-closed).'
        }
        if (items.some(item => !isSameSessionTarget(item.target, currentSessionId))) {
          return 'Blocked "schedule_list": host contains scheduled tasks outside this session; cross-session/cross-workspace schedule access is forbidden in company sessions.'
        }
        return undefined
      } catch {
        return 'Blocked "schedule_list": could not verify task ownership (fail-closed).'
      }
    }
    const record = isRecord(raw.arguments) ? raw.arguments : {}
    const taskId = typeof record.id === 'string' ? record.id.trim() : ''
    if (taskId === '' || typeof schedule.view !== 'function') {
      return `Blocked "${toolName}": cannot verify task ownership (fail-closed).`
    }
    try {
      const task = await schedule.view({ id: taskId })
      if ('code' in task || !isSameSessionTarget(task.target, currentSessionId)) {
        return `Blocked "${toolName}": task "${taskId}" does not belong to this session.`
      }
      return undefined
    } catch {
      return `Blocked "${toolName}": failed to verify task ownership (fail-closed).`
    }
  }

  const tools = typeof lookup === 'function' ? lookup.call(ctx, 'tools') as { guard?(fn: (exec: unknown) => string | undefined): () => void } | undefined : undefined
  if (typeof (ctx as { on?: unknown }).on === 'function') {
    // BUG-798：schedule_* 归属核查需异步查询 ctx.schedule，独立挂 pre-execute（prepend）。
    ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
      const schedReason = await evaluateScheduleAsync(exec)
      if (schedReason !== undefined) return { kind: 'deny', reason: schedReason }
      if (typeof tools?.guard === 'function') return await next()
      const reason = evaluateFenceGuard(exec)
      return reason === undefined ? await next() : { kind: 'deny', reason }
    }, { prepend: true })
  }
  if (typeof tools?.guard === 'function') {
    tools.guard(evaluateFenceGuard)
  }
}
