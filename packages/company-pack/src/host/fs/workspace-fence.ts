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
import { existsSync, lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { companyLogger } from '../logging/host-observability.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { resolveContentDir } from '../run-bundle/bootstrap.ts'
import { checkWikiPointer, readStartupSettings, resolveWikiDir } from '../startup/startup-store.ts'
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'
import { acceptableWhitelistRoot, fenceVerdict, hasCompanySegment } from './workspace-fence-rules.ts'
import { isInside } from './safe-file.ts'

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

interface GuardToolsFace {
  guard?(fn: (exec: unknown) => string | undefined): () => void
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
  return existsSync(fromBundled) ? fromBundled : fileURLToPath(new URL('../../../content/', import.meta.url))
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
  const wikiCache = new Map<string, { readonly stamp: string; readonly root: string | undefined }>()
  const startupSettingsStamp = (cwd: string): string => {
    try {
      const st = lstatSync(join(cwd, RUN_BUNDLE_PATHS.startup))
      return `${String(st.mtimeMs)}:${String(st.size)}:${String(st.ino)}`
    } catch {
      return 'missing'
    }
  }
  const wikiRootFor = overrides.wikiRootFor ?? ((cwd: string): string | undefined => {
    const stamp = startupSettingsStamp(cwd)
    const cached = wikiCache.get(cwd)
    if (cached !== undefined && cached.stamp === stamp) {
      if (cached.root === undefined) return undefined
      if (existsSync(cached.root)) return cached.root
    }
    let root: string | undefined
    try {
      const value = readStartupSettings(cwd).wiki
      if (typeof value === 'string' && value.trim() !== '') {
        // 防「把白名单放宽到整个磁盘 / 整个 home / 别的公司盘」：只认**产品自己的 wiki 判据**
        // （目录存在 + 有 index.md，见 checkWikiPointer），再加两条硬限制：
        // ① 不要根目录/单段路径（`/`、`/opt`）；② 路径里不许出现 `.dsh-company`（那是公司盘，永远不是 wiki）。
        const resolved = resolveWikiDir(cwd, value)
        // 四道门：① 产品自己的 wiki 判据（目录 + index.md）；② 字面不含 `.dsh-company`；
        // ③ 多段路径（拒绝 `/`、`/opt` 这类根级）；④ **不能是工作区的祖先**——`~`、`..`、
        //    「工作区父目录」都会被这条挡掉（一个包含公司盘的目录不可能是「工作区外的只读知识」）。
        const usable = checkWikiPointer(cwd, value).ok
          && !hasCompanySegment(resolved)
          && !isInside(resolved, cwd)
        root = usable ? acceptableWhitelistRoot(resolved) : undefined
      }
    } catch { /* intentional-fallback: 读不到设置 = 没有外置 wiki，按界内处理 */ }
    wikiCache.set(cwd, { stamp, root })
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
      } catch {
        return undefined
      }
    }
    return readFrom(raw.agent?.ctx) ?? readFrom(ctx) ?? headerCwd
  }

  const safeWarn = (message: string): void => {
    try {
      fenceLog.warn?.(message)
    } catch {
      // intentional-fallback: 日志器抛错不得绕过 fail-closed 返回
    }
  }

  const evaluateFenceGuard = (exec: unknown): string | undefined => {
    const raw = exec as GuardExecutionLike
    let preset: string | undefined
    try {
      const agentCtx = raw.agent?.ctx
      preset = agentCtx === undefined
        ? undefined
        : (overrides.presetOf?.(agentCtx) ?? composedPresetOf(agentCtx))
      if (!isCompanyPreset(preset)) return undefined
    } catch (error) {
      safeWarn(`company-pack: workspace fence blocked on preset lookup error (${error instanceof Error ? error.message : String(error)})`)
      return 'Workspace fence encountered an internal error and blocked this tool call (fail-closed). Check host logs and retry.'
    }

    try {
      const session = raw.agent?.session
      const duty = isDutySessionId(session?.id ?? session?.header?.id)
      const headerCwdRaw = raw.agent?.session?.header?.cwd
      const headerCwd = typeof headerCwdRaw === 'string' && headerCwdRaw.trim() !== '' ? headerCwdRaw : undefined
      // BUG-694/689/685：锚点只认「可信公司盘根」（启动盘 / bundle 盘根 / 已初始化盘），
      // 不再回退任意会话 cwd；盘外或危险根会话的带路径工具调用 fail-closed。
      const resolvedRoot = resolveCompanySessionRoot({
        ...(headerCwd === undefined ? {} : { cwd: headerCwd }),
        ...(overrides.workspace === undefined ? {} : { bootWorkspace: overrides.workspace }),
      })
      const anchorRoot = resolvedRoot.root
      // 只有「会话给了 cwd 但不在任何可信公司盘根」才 fail-closed；完全没有 cwd 的退化载荷保持旧放行。
      const denyWhenUnanchored = headerCwd !== undefined && resolvedRoot.source === 'none'
      const cwd = resolveSyncCwd(raw, headerCwd)

      const wikiAnchor = anchorRoot ?? cwd
      const wikiRoot = duty || wikiAnchor === undefined ? undefined : wikiRootFor(wikiAnchor)
      const verdict = fenceVerdict({
        tool: typeof raw.name === 'string' ? raw.name : '',
        args: raw.arguments,
        cwd,
        anchorRoot,
        denyWhenUnanchored,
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

  const tools = typeof lookup === 'function' ? lookup.call(ctx, 'tools') as GuardToolsFace | undefined : undefined
  if (typeof tools?.guard === 'function') {
    tools.guard(evaluateFenceGuard)
    return
  }

  if (typeof (ctx as { on?: unknown }).on === 'function') {
    ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
      const reason = evaluateFenceGuard(exec)
      return reason === undefined ? await next() : { kind: 'deny', reason }
    })
  }
}
