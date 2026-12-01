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
 * - pack 自己的 `content/`（system prompt 明示的 read-only 内容区）；
 * - `<DSH_HOME>/company/methods/`（公司级方法层，由 skill 工具按需加载，模型也会直接 read）。
 *
 * 边界（不证明什么）：这不是安全边界——能读到的 OS 权限照旧；它拦的是**产品语义上的越界读**
 * （模型伸手去翻别的公司盘），失败时给可读原因而不是静默。
 */
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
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
function realOf(path: string): string {
  const absolute = resolve(path)
  let current = absolute
  const tail: string[] = []
  for (;;) {
    try {
      const real = realpathSync(current)
      return tail.length === 0 ? real : join(real, ...tail.slice().reverse())
    } catch { /* intentional-fallback: 这一层不存在 ⇒ 退到父目录继续解析 */ }
    const parent = dirname(current)
    if (parent === current) return absolute
    tail.push(basename(current))
    current = parent
  }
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
 * fail-open 的三种情形（都不能把正常工作卡死）：非公司会话、cwd 解析不到、工具不在围栏清单。
 * 越界 → deny 并把「工作区根 + 该走的路」写进 reason（模型看得到，能自我纠正）。
 */
export function fenceVerdict(input: FenceInput): FenceVerdict {
  if (!input.isCompanySession) return { kind: 'allow' }
  if (!input.cwd) return { kind: 'allow' }
  const paths = fencedPathsOf(input.tool, input.args)
  if (paths.length === 0) return { kind: 'allow' }
  const cwd = realOf(input.cwd)
  const roots = [cwd, ...input.allowedRoots.map(root => realOf(root))]
  for (const path of paths) {
    const target = realOf(isAbsolute(path) ? path : resolve(cwd, path))
    if (roots.some(root => isInside(root, target))) continue
    const shown = relative(cwd, target)
    return {
      kind: 'deny',
      reason:
        `Path is outside this session's company workspace: ${shown === '' ? target : (shown.startsWith('..') ? target : shown)}. `
        + `Company roles work inside the workspace (${cwd}); `
        + 'the company files you need live under `.dsh-company/` there. '
        + 'Do not search other workspace disks; if a fact is missing, record the gap and continue.',
    }
  }
  return { kind: 'allow' }
}
