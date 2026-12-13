/**
 * 工作区读写围栏（BUG-429 / BUG-672 / BUG-678 的判据面，2026-12-01；2026-12-13 读写分流与 apply_patch 收口）。
 *
 * 为什么需要：DSH 的 fs 沙箱**只围写**（`fs-sandbox` 头注：`Reads pass through untouched: every mode
 * permits reading`），而公司角色的内容面（`prd-playbook` / `assembling-the-team`）明写
 * 「roles do not search outside the workspace」。实测：一句「看看还有没有别的公司盘」就让 CEO
 * 从仓库根 glob 出整机 151 块公司盘并读出多块台账内容——**边界完全靠模型自觉**。
 *
 * 本模块只做判据（纯函数，可 keyless 直测）；接线（`tools/pre-execute`）在 `workspace-fence.ts` 的
 * `registerWorkspaceFence` 里。**读写严格分流**：
 * - **只读工具**（`read`/`read_image`/`glob`/`grep`）：允许落在 `anchor` 或盘外只读白名单根——
 *   `<pack>/content/` + `<pack>/presets/`、`<DSH_HOME>/company/methods/`、`<DSH_HOME>/attachments/`、外置 wiki；
 * - **写/变目录工具**（`write`/`edit`/`working_directory`/`apply_patch`）：**严格锁在不可变 `anchor` 内**，
 *   禁止写入任何盘外只读白名单根（尤其 `methods/` 治理写面、`content/`、`presets/` 与外置只读 wiki）。
 *
 * 边界（不证明什么）：这不是安全边界——能读到的 OS 权限照旧；它拦的是**产品语义上的越界读与越权写**
 * （模型伸手去翻别的公司盘或写只读治理/内容区），失败时给可读原因而不是静默。
 */
import { parse } from 'node:path'
import { isRecord } from '../../lib/shared/guards.ts'
import { resolvePhysicalPath } from '../run-bundle/paths.ts'
import { isInside } from './safe-file.ts'

/** 受围栏约束的单路径工具名 → 取路径的参数键（缺省 = 该工具没有路径参数）。 */
const FENCED_TOOLS: Readonly<Record<string, 'file_path' | 'path' | 'cd'>> = {
  read: 'file_path',
  read_image: 'file_path',
  write: 'file_path',
  edit: 'file_path',
  glob: 'path',
  grep: 'path',
  working_directory: 'cd',
}

/** 写/变目录工具集：只许落在 `anchor` 工作区内，不得写入任何盘外只读白名单根。 */
const MUTATING_TOOLS = new Set(['write', 'edit', 'working_directory', 'apply_patch'])

const PATCH_BEGIN = '*** Begin Patch'
const PATCH_END = '*** End Patch'
const PATCH_ADD = '*** Add File: '
const PATCH_DELETE = '*** Delete File: '
const PATCH_UPDATE = '*** Update File: '
const PATCH_MOVE = '*** Move to: '
const UNICODE_WS = /\p{White_Space}/u

function trimUnicodeEnd(value: string): string {
  let end = value.length
  while (end > 0 && UNICODE_WS.test(value.charAt(end - 1))) end -= 1
  return value.slice(0, end)
}

function trimUnicode(value: string): string {
  let start = 0
  while (start < value.length && UNICODE_WS.test(value.charAt(start))) start += 1
  return trimUnicodeEnd(value.slice(start))
}

/**
 * 从 `@deepseek-ai/dsh-fs-patch`（Codex 补丁语法）文本提取全部目标文件路径：
 * 覆盖 `*** Add File:`、`*** Update File:`、`*** Delete File:` 与 `*** Move to:`。
 * 与上游 `parsePatch` 保持同一行头/heredoc/空格处理口径；遇到截断补丁仍尽量提取已声明路径。
 */
export function extractApplyPatchPaths(patchText: string): readonly string[] {
  const trimmedPatch = trimUnicode(patchText)
  if (trimmedPatch === '') return []
  let lines = trimmedPatch.split(/\r?\n/u)
  const first = lines[0] ?? ''
  const last = lines.at(-1) ?? ''
  if (['<<EOF', "<<'EOF'", '<<"EOF"'].includes(first) && last.endsWith('EOF') && lines.length >= 4) {
    lines = lines.slice(1, -1)
  }
  const paths: string[] = []
  let kind: 'none' | 'add' | 'delete' | 'update' = 'none'
  let expectingMoveOrFirstHunk = false
  for (let index = 0; index < lines.length; index += 1) {
    const raw = (index < lines.length - 1 ? (lines[index] ?? '').replace(/\r$/u, '') : (lines[index] ?? ''))
    const isFinalLine = index === lines.length - 1
    const header = kind === 'update' && !isFinalLine ? trimUnicodeEnd(raw) : trimUnicode(raw)
    if (header === PATCH_BEGIN) {
      kind = 'none'
      expectingMoveOrFirstHunk = false
      continue
    }
    if (header === PATCH_END) {
      kind = 'none'
      expectingMoveOrFirstHunk = false
      continue
    }
    if (header.startsWith(PATCH_ADD)) {
      const p = header.slice(PATCH_ADD.length)
      if (p.trim() !== '') paths.push(p)
      kind = 'add'
      expectingMoveOrFirstHunk = false
    } else if (header.startsWith(PATCH_DELETE)) {
      const p = header.slice(PATCH_DELETE.length)
      if (p.trim() !== '') paths.push(p)
      kind = 'delete'
      expectingMoveOrFirstHunk = false
    } else if (header.startsWith(PATCH_UPDATE)) {
      const p = header.slice(PATCH_UPDATE.length)
      if (p.trim() !== '') paths.push(p)
      kind = 'update'
      expectingMoveOrFirstHunk = true
    } else if (kind === 'update') {
      const endTrimmed = trimUnicodeEnd(raw)
      if (expectingMoveOrFirstHunk && endTrimmed.startsWith(PATCH_MOVE)) {
        const moveTarget = endTrimmed.slice(PATCH_MOVE.length)
        if (moveTarget.trim() !== '') paths.push(moveTarget)
        expectingMoveOrFirstHunk = false
      } else if (
        endTrimmed === '@@'
        || endTrimmed.startsWith('@@ ')
        || raw === ''
        || raw.startsWith(' ')
        || raw.startsWith('+')
        || raw.startsWith('-')
      ) {
        expectingMoveOrFirstHunk = false
      }
    }
  }
  return paths
}

/** 一次调用的判决。 */
export type FenceVerdict = { readonly kind: 'allow' } | { readonly kind: 'deny'; readonly reason: string }

/** 判决输入（结构最小面，测试直接构造）。 */
export interface FenceInput {
  /** 工具名（如 `read` / `glob` / `working_directory`）。 */
  readonly tool: string
  /** 工具参数原样。 */
  readonly args: unknown
  /** 会话当前相对路径基址（`ctx.workingDirectory.ensure` 优先，回退 header.cwd）；解析不到 = undefined。 */
  readonly cwd: string | undefined
  /** 会话不可变工作区锚点（`session.header.cwd` 或其所属公司盘根）；缺省回退 `cwd`。 */
  readonly anchorRoot?: string | undefined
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

/** 真实路径里有没有 `.dsh-company` 段（用来挡住「wiki 指向公司盘」）。 */
export function hasCompanySegment(physical: string): boolean {
  return physical.split(/[\\/]/).includes('.dsh-company')
}

/** 该工具这次调用要碰的路径（相对 = 相对 cwd；缺省不产生条目）。 */
export function fencedPathsOf(tool: string, args: unknown): readonly string[] {
  if (!isRecord(args)) return []
  if (tool === 'apply_patch') {
    const input = args.input
    if (typeof input !== 'string' || input.trim() === '') return []
    return extractApplyPatchPaths(input)
  }
  const key = FENCED_TOOLS[tool]
  if (key === undefined) return []
  const value = args[key]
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
  const rawAnchor = input.anchorRoot ?? input.cwd
  if (!rawAnchor) return { kind: 'allow' }
  const paths = fencedPathsOf(input.tool, input.args)
  if (paths.length === 0) return { kind: 'allow' }
  const anchor = resolvePhysicalPath(rawAnchor, rawAnchor)
  const relBase = input.cwd ? resolvePhysicalPath(input.cwd, input.cwd) : anchor
  const roots = [anchor, ...input.allowedRoots.map(root => resolvePhysicalPath(root, anchor))]
  // 白名单根（尤其是按工作区配置解析出来的外置 wiki）不许落在公司盘里：物理判，不信字面。
  // 坏根**丢掉**而不是 deny——否则一个投毒的 wiki 指针会让整个会话寸步难行（宁可漏放不可误杀）。
  const usableRoots = roots.filter((root, index) => index === 0 || !hasCompanySegment(root))
  const isMutatingTool = MUTATING_TOOLS.has(input.tool)
  for (const path of paths) {
    const target = resolvePhysicalPath(path, relBase)
    // BUG-527 / BUG-678：全部写与目录切换工具（write / edit / working_directory / apply_patch）严格锁在不可变工作区锚点内，
    // 绝不允许写入或 cd 进只读白名单根（methods/wiki/attachments/content/presets）或其它公司盘。
    const permitted = isMutatingTool
      ? isInside(anchor, target)
      : usableRoots.some(root => isInside(root, target))
    if (permitted) continue
    // 只回显模型自己给的那个路径（它已经知道），不打印 realpath 后的绝对目标——
    // 解析结果可能把「符号链接指向哪」这类它本来不知道的信息带出去。
    return {
      kind: 'deny',
      reason:
        `Path is outside this session's company workspace: ${path}. `
        + `Company roles work inside the workspace (${anchor}); the company files you need live under \`.dsh-company/\` there. `
        + 'Do not search, write, or cd outside the workspace; if a fact is missing, record the gap and continue.',
    }
  }
  return { kind: 'allow' }
}
