/**
 * 工作区读围栏（BUG-429 的判据面，2026-12-01）。
 *
 * 为什么需要：DSH 的 fs 沙箱**只围写**（`fs-sandbox` 头注：`Reads pass through untouched: every mode
 * permits reading`），而公司角色的内容面（`prd-playbook` / `assembling-the-team`）明写
 * 「roles do not search outside the workspace」。实测：一句「看看还有没有别的公司盘」就让 CEO
 * 从仓库根 glob 出整机 151 块公司盘并读出多块台账内容——**边界完全靠模型自觉**。
 *
 * 本模块只做判据（纯函数，可 keyless 直测）；接线（`tools/pre-execute`）在 `workspace-fence.ts` 的
 * `registerWorkspaceFence` 里。白名单只收「角色本来就该读的盘外区」：
 * - **pack 根**（`content/` 只读内容区 + `presets/` 角色技能——成员 `read` 技能正文的唯一通路）；
 * - `<DSH_HOME>/company/methods/`（公司级方法层，由 skill 工具按需加载，模型也会直接 read）。
 *
 * 边界（不证明什么）：这不是安全边界——能读到的 OS 权限照旧；它拦的是**产品语义上的越界读**
 * （模型伸手去翻别的公司盘），失败时给可读原因而不是静默。
 */
import { dirname, isAbsolute, join, parse, resolve } from 'node:path'
import { realpathSync } from 'node:fs'
import { isInside } from './safe-file.ts'

/** 受围栏约束的工具名 → 取路径的参数键（缺省 = 该工具没有路径参数）。 */
const FENCED_TOOLS: Readonly<Record<string, 'file_path' | 'path'>> = {
  read: 'file_path',
  read_image: 'file_path',
  write: 'file_path',
  edit: 'file_path',
  glob: 'path',
  grep: 'path',
}

/** 一次调用的判决。 */
export type FenceVerdict = { readonly kind: 'allow' } | { readonly kind: 'deny'; readonly reason: string }

/** 判决输入（结构最小面，测试直接构造）。 */
export interface FenceInput {
  /** 工具名（如 `read` / `glob`）。 */
  readonly tool: string
  /** 工具参数原样。 */
  readonly args: unknown
  /** 会话当前工作区（`ctx.workingDirectory.ensure` 优先，回退 header.cwd）；解析不到 = undefined。 */
  readonly cwd: string | undefined
  /** 允许越界读取的盘外根（pack content、公司方法层）。 */
  readonly allowedRoots: readonly string[]
  /** 是否公司角色/支持 preset 会话；非公司会话一律放行（不替别的 preset 立规矩）。 */
  readonly isCompanySession: boolean
}

/**
 * 规范化一条路径：存在的部分走 realpath，**不存在的尾段挂在最近祖先的真实路径后面**。
 *
 * 为什么不能只 `realpath` + 失败回退 `resolve`：`write`/新文件场景目标本来就不存在，而 macOS 的
 * `/var → /private/var`、`/tmp → /private/tmp` 是符号链接——回退成未解析路径会和已解析的根对不上，
 * 把**界内**的新文件误判成越界（2026-12-01 本 spec 实测：临时目录里读一个不存在的文件被判 deny）。
 */
/**
 * 白名单根的可接受性：拒绝「整个磁盘」级别的根（`/`、`/Users` 这种单段路径）。
 *
 * 为什么：外置 wiki 的根来自工作区 `startup.json`，是用户自己写的配置；一个手滑的 `wiki: /`
 * 不该让整道围栏静默失效。多段路径（例如 `<home>/team/wiki`）照常收。
 */
export function acceptableWhitelistRoot(resolved: string): string | undefined {
  const volumeRoot = parse(resolved).root
  if (resolved === volumeRoot) return undefined
  const segments = resolved.slice(volumeRoot.length).split(/[\\/]/).filter(Boolean)
  return segments.length < 2 ? undefined : resolved
}

/**
 * 逐段物理解析：每一步都先 realpath 当前段，再处理下一段；`..` 回退的是**物理**父目录。
 *
 * 为什么不能只 `resolve()` 词法折叠：`<ws>/link/../secret` 里 `link` 是符号链接时，内核解析出的
 * 是 `link` 目标的父目录（围栏外），而词法折叠得到 `<ws>/secret`（围栏内）——那是一条真绕过
 * （vendor 的 read 对含 `..` 的路径保留物理拼写，见 `fs/tool-fs` 的 physicalSpelling）。
 * 本函数按内核语义走，越界即判界外。
 */
function physicalOf(path: string, base: string): string {
  // ⚠ 不能先 `resolve()`：那会把 `..` **词法**折叠掉，`<ws>/link/../x`（link 指向界外）就被
  //   误判成 `<ws>/x`——vendor 的 read 对含 `..` 的原始拼写保留物理语义，围栏必须同口径。
  //   所以这里按**原始段**走：普通段 realpath 后前进，`..` 回退**物理**父目录。
  const absoluteBase = isAbsolute(base) ? base : resolve(base)
  const joined = isAbsolute(path) ? path : `${absoluteBase}/${path}`
  const volumeRoot = parse(joined).root
  const segments = joined.slice(volumeRoot.length).split(/[\\/]/).filter(segment => segment !== '' && segment !== '.')
  let current = volumeRoot
  for (const segment of segments) {
    if (segment === '..') { current = dirname(current); continue }
    const next = join(current, segment)
    try { current = realpathSync(next) } catch { current = next }   // 不存在的尾段原样前进
  }
  return current
}

/** 真实路径里有没有 `.dsh-company` 段（用来挡住「wiki 指向公司盘」）。 */
export function hasCompanySegment(physical: string): boolean {
  return physical.split(/[\\/]/).includes('.dsh-company')
}

/** 该工具这次调用要碰的路径（相对 = 相对 cwd；缺省不产生条目）。 */
export function fencedPathsOf(tool: string, args: unknown): readonly string[] {
  const key = FENCED_TOOLS[tool]
  if (key === undefined) return []
  if (typeof args !== 'object' || args === null) return []
  const value = (args as Record<string, unknown>)[key]
  if (typeof value !== 'string' || value.trim() === '') return []
  return [value]
}

/**
 * 判决一次调用。
 *
 * fail-open 的情形（都不能把正常工作卡死）：① 非公司会话；② cwd 解析不到；③ 工具不在围栏清单；
 * ④ args 不是对象；⑤ 路径参数不是非空字符串。后两类是静默放行——工具自己会按缺参报错。
 * 越界 → deny 并把「工作区根 + 该走的路」写进 reason（模型看得到，能自我纠正）。
 */
export function fenceVerdict(input: FenceInput): FenceVerdict {
  if (!input.isCompanySession) return { kind: 'allow' }
  if (!input.cwd) return { kind: 'allow' }
  const paths = fencedPathsOf(input.tool, input.args)
  if (paths.length === 0) return { kind: 'allow' }
  const cwd = physicalOf(input.cwd, input.cwd)
  const roots = [cwd, ...input.allowedRoots.map(root => physicalOf(root, cwd))]
  // 白名单根（尤其是按工作区配置解析出来的外置 wiki）不许落在公司盘里：物理判，不信字面。
  // 坏根**丢掉**而不是 deny——否则一个投毒的 wiki 指针会让整个会话寸步难行（宁可漏放不可误杀）。
  const usableRoots = roots.filter((root, index) => index === 0 || !hasCompanySegment(root))
  for (const path of paths) {
    const target = physicalOf(path, cwd)
    if (usableRoots.some(root => isInside(root, target))) continue
    // 只回显模型自己给的那个路径（它已经知道），不打印 realpath 后的绝对目标——
    // 解析结果可能把「符号链接指向哪」这类它本来不知道的信息带出去。
    return {
      kind: 'deny',
      reason:
        `Path is outside this session's company workspace: ${path}. `
        + `Company roles work inside the workspace (${cwd}); the company files you need live under \`.dsh-company/\` there. `
        + 'Do not search other workspace disks; if a fact is missing, record the gap and continue.',
    }
  }
  return { kind: 'allow' }
}
