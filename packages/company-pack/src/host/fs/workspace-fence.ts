/**
 * 工作区读围栏的接线面（`tools/pre-execute`，2026-12-01，BUG-429）。
 *
 * 判据住在 `workspace-fence-rules.ts`（纯函数、keyless 直测）；本文件只做三件事：
 * ① 认出「这是不是公司会话」；② 把 cwd 解析成和 `present` 闸门同源的那一个（`workingDirectory.ensure`，
 * 会话 `cd` 后 header.cwd 会过期——BUG-154 的教训）；③ 把越界判决翻成 `deny`。
 *
 * 白名单只读根只收角色本来就该读的盘外区：**pack 只读内容与技能根**（`content/` 与 `presets/`，
 * 不含 `src/`/`lib/`/`package.json`）、`<DSH_HOME>/company/methods/`（公司级方法层）与
 * `<DSH_HOME>/attachments/`（用户亲手递给这场会话的附件；`read_image` 要读它，拦了就是把「看这张图」变成不可用）。
 * **会话库 `sessions/` 不在白名单**——那正是跨 workspace 泄漏面。写/变目录工具（`write`/`edit`/`working_directory`/`apply_patch`）
 * 严格锁在工作区锚点内，绝不放行任何只读白名单根。
 *
 * fail-open（不能把正常工作卡死）：非公司会话、cwd 解析不到、工具没有路径参数、args 形状不对、
 * 围栏自身抛错一律放行。口径与判据面（`workspace-fence-rules.ts` 头注）同一条。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { existsSync, lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isSupportPreset } from '../../lib/delegation/delegation-surface.ts'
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

/** pre-execute 载荷里本闸门要读的窄面（缺字段一律当缺席）。 */
interface PreExecuteLike {
  readonly name?: unknown
  readonly arguments?: unknown
  readonly signal?: AbortSignal
  readonly agent?: {
    readonly ctx?: Context
    readonly session?: { readonly header?: { readonly cwd?: string } }
  }
}

/** workingDirectory 服务的最小面（缺失时回退 header.cwd）。 */
interface WorkingDirectoryLike {
  ensure?(agent: unknown, signal?: AbortSignal): Promise<string>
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

/**
 * 注册读围栏（`ctx.on` 由 Cordis scope 管生命周期，不另外返回 disposer）。
 * @param ctx - host 上下文。
 * @param overrides - 测试注入（pack 根、方法层/附件根、wiki 解析器、logger）。
 */
/** 缺省解析 pack `content/`：打包态 `lib/index.js` 走 `../content/`，源码态 `src/host/fs/workspace-fence.ts` 回退三级到包根 `content/`。 */
function defaultContentDir(): string {
  const fromBundled = resolveContentDir(import.meta.url)
  return existsSync(fromBundled) ? fromBundled : fileURLToPath(new URL('../../../content/', import.meta.url))
}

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

  ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
    // SAFETY: dsh 的 pre-execute 载荷没有导出结构化类型；收窄成窄面，读不到的字段当缺席。
    const raw = exec as unknown as PreExecuteLike
    try {
      const agentCtx = raw.agent?.ctx
      const preset = agentCtx === undefined
        ? undefined
        : (overrides.presetOf?.(agentCtx) ?? composedPresetOf(agentCtx))
      if (!isCompanyPreset(preset)) return await next()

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
      const service = typeof lookup === 'function'
        ? lookup.call(ctx, 'workingDirectory') as WorkingDirectoryLike | undefined
        : undefined
      let cwd = headerCwd
      if (service?.ensure !== undefined && raw.agent !== undefined) {
        // intentional-fallback: 服务抛错就退回 header.cwd——围栏自己不能成为调用失败的原因
        try { cwd = await service.ensure(raw.agent, raw.signal) } catch { cwd = headerCwd }
      }

      const wikiAnchor = anchorRoot ?? cwd
      const wikiRoot = wikiAnchor === undefined ? undefined : wikiRootFor(wikiAnchor)
      const verdict = fenceVerdict({
        tool: typeof raw.name === 'string' ? raw.name : '',
        args: raw.arguments,
        cwd,
        anchorRoot,
        denyWhenUnanchored,
        allowedRoots: [...packReadRoots, methodsRoot, attachmentsRoot, ...(wikiRoot === undefined ? [] : [wikiRoot])],
        isCompanySession: true,
      })
      if (verdict.kind === 'deny') {
        fenceLog.warn?.(`company-pack: workspace fence denied ${String(raw.name)} (${preset ?? 'unknown'})`)
        return { kind: 'deny', reason: verdict.reason }
      }
      return await next()
    } catch (error) {
      // fail-open：围栏自身出错不能把正常调用卡死（与 present 闸门同口径）。
      fenceLog.warn?.(`company-pack: workspace fence skipped (${error instanceof Error ? error.message : String(error)})`)
      return await next()
    }
  })
}
