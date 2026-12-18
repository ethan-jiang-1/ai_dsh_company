/**
 * 工作区读写围栏（BUG-429 / BUG-672 / BUG-678 的判据面，2026-12-01；2026-12-13 读写分流与 apply_patch 收口）。
 *
 * 为什么需要：DSH 的 fs 沙箱**只围写**（`fs-sandbox` 头注：`Reads pass through untouched: every mode
 * permits reading`），而公司角色的内容面（`prd-playbook` / `assembling-the-team`）明写
 * 「roles do not search outside the workspace」。实测：一句「看看还有没有别的公司盘」就让 CEO
 * 从仓库根 glob 出整机 151 块公司盘并读出多块台账内容——**边界完全靠模型自觉**。
 *
 * 2026-12-18 BUG-755：`fs-local` 会在读取前把 `~` / `~/…` 展开为真实 HOME，而围栏过去把
 * `~/…` 当工作区内相对路径；`glob` / `grep` 省略 path 时工具默认用当前工作目录，围栏却因
 * 没有显式路径直接放行。现在前导 `~` 在任何解析前拒绝，省略 path 的 glob/grep 以 cwd 为
 * 目标路径，cwd 无法确定时 fail-closed。
 *
 * 本模块只做判据（纯函数，可 keyless 直测）；接线（同步单调 `tools.guard()`）在 `workspace-fence.ts` 的
 * `registerWorkspaceFence` 里。**读写严格分流**：
 * - **只读工具**（`read`/`read_image`/`glob`/`grep`）：允许落在 `anchor` 或盘外只读白名单根——
 *   `<pack>/content/` + `<pack>/presets/`、`<DSH_HOME>/company/methods/`、`<DSH_HOME>/attachments/`、外置 wiki；
 * - **写/变目录工具**（`write`/`edit`/`working_directory`/`apply_patch`）：**严格锁在不可变 `anchor` 内**，
 *   禁止写入任何盘外只读白名单根（尤其 `methods/` 治理写面、`content/`、`presets/` 与外置只读 wiki）。
 *
 * 边界（不证明什么）：这不是安全边界——能读到的 OS 权限照旧；它拦的是**产品语义上的越界读与越权写**
 * （模型伸手去翻别的公司盘或写只读治理/内容区），失败时给可读原因而不是静默。
 */
import { isAbsolute, parse, relative } from 'node:path'
import { isRecord } from '../../lib/shared/guards.ts'
import { canonicalizeGuardToken, hasInvisibleOrBidiChars } from '../../lib/shared/path-sanitize.ts'
import { resolvePhysicalPath } from '../run-bundle/paths.ts'
import { isInside } from './safe-file.ts'

/** 受围栏约束的单路径/多别名工具名 → 取路径的参数键列表（收集全部非空别名，防单键短路遮蔽）。 */
const FENCED_TOOL_KEYS: Readonly<Record<string, readonly ('file_path' | 'path' | 'filePath' | 'cd')[]>> = {
  read: ['file_path', 'path', 'filePath'],
  read_image: ['file_path', 'path', 'filePath'],
  write: ['file_path', 'path', 'filePath'],
  edit: ['file_path', 'path', 'filePath'],
  glob: ['path', 'file_path', 'filePath'],
  grep: ['path', 'file_path', 'filePath'],
  working_directory: ['cd', 'path'],
}

/** `path` 可省略、缺省语义为当前工作目录的只读工具；围栏必须把一个明确目标交给后续判据。 */
const CWD_DEFAULT_PATH_TOOLS: ReadonlySet<string> = new Set(['glob', 'grep'])

/** 写/变目录工具集：只许落在 `anchor` 工作区内，不得写入任何盘外只读白名单根。 */
const MUTATING_TOOLS = new Set(['write', 'edit', 'working_directory', 'apply_patch'])

/**
 * 只许落在 `anchor` 内的非写工具：`present` 会把路径写进会话账本事件，越界呈递等于
 * 把盘外/跨公司盘路径带进本工作区可见面（BUG-689）。
 */
const STRICT_ANCHOR_TOOLS = new Set(['present'])

/**
 * 在 MCP 宿主进程用 Node `vm` 执行任意代码、能拿宿主 `process`/`node:fs` 绕过工作区围栏的工具（BUG-716）。
 * 公司会话一律拒绝；页面内求值走 `browser_evaluate`（运行在浏览器页内，不在宿主进程）。
 */
const BLOCKED_HOST_EXEC_TOOLS = new Set([
  'mcp__playwright-mcp__browser_run_code_unsafe',
  'mcp__playwright-mcp__browser_run_code',
])

/**
 * 界内 host/人所有、模型角色不得写的文件（相对 anchor；BUG-695/696/697/698）。
 * 这些文件会被读面当成权威：指令文件进系统提示词、overrides 跨角色注入、startup.json
 * 放宽读白名单、deliverables-index 伪造审计状态。人类编辑/`/company-settings` 是唯一写通道。
 */
const HOST_OWNED_WRITE_FILES: ReadonlySet<string> = new Set([
  '.dsh-company/bundle.json',
  '.dsh-company/startup.json',
  '.dsh-company/collaboration.json',
  '.dsh-company/kb/deliverables-index.json',
])

/** 指令文件按 basename 全深度拒绝（vendor `agent-instructions` 的 local 候选也在内）。 */
const HOST_OWNED_INSTRUCTION_BASENAMES: ReadonlySet<string> = new Set([
  'agents.md',
  'claude.md',
  'agents.local.md',
  'claude.local.md',
])

/** 界内 host/人所有的目录前缀（相对 anchor；`overrides/` 整树归人）。 */
const HOST_OWNED_WRITE_PREFIXES: readonly string[] = ['.dsh-company/overrides/']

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
  /** 会话当前相对路径基址（`ctx.workingDirectory.get` 优先，回退 header.cwd）；解析不到 = undefined。 */
  readonly cwd: string | undefined
  /** 会话不可变工作区锚点（`session.header.cwd` 或其所属公司盘根）；缺省回退 `cwd`。 */
  readonly anchorRoot?: string | undefined
  /**
   * 会话不在可信公司盘根时是否拒绝带路径的工具调用（BUG-694）。
   * 生产接线传 `true`（盘外会话 fail-closed）；纯判据单测不传 = 旧语义（回落 cwd）。
   */
  readonly denyWhenUnanchored?: boolean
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
  if (tool === 'present') {
    const files = args.files
    if (!Array.isArray(files)) return []
    const paths: string[] = []
    for (const file of files) {
      if (!isRecord(file)) continue
      const value = file.path
      if (typeof value === 'string' && value.trim() !== '') paths.push(value.trim())
    }
    return paths
  }
  const keys = FENCED_TOOL_KEYS[tool]
  if (keys === undefined) return []
  const paths: string[] = []
  for (const key of keys) {
    const value = args[key]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed !== '' && !paths.includes(trimmed)) paths.push(trimmed)
  }
  return paths
}

/**
 * 界内 host/人所有的写目标：命中时返回可读拒绝原因（不含主机绝对路径）。
 * 只回答「这个相对路径归谁」，不判 anchor 边界（调用方先判界内）。
 */
export function hostOwnedWorkspaceWrite(anchorRoot: string, target: string): string | undefined {
  const rel = relative(anchorRoot, target)
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return undefined
  const normalized = canonicalizeGuardToken(rel).replaceAll('\\', '/').replace(/\/+/g, '/')
  const lower = normalized.toLowerCase()
  const basename = lower.split('/').at(-1) ?? ''
  if (HOST_OWNED_INSTRUCTION_BASENAMES.has(basename)) {
    return `"${normalized}" is an instruction file (human-owned). Company roles must not write AGENTS.md/CLAUDE.md variants; the human operator edits them.`
  }
  if (
    HOST_OWNED_WRITE_FILES.has(lower)
    || /(?:^|\/)\.dsh-company\/(?:bundle\.json|startup\.json|collaboration\.json|kb\/deliverables-index\.json)$/.test(lower)
  ) {
    // bundle.json / startup.json / deliverables-index.json 是 host 身份与配置权威：任意深度与大小写均不得由角色写入。
    return `"${normalized}" is host-owned: the host or the human operator writes it. Company roles must not modify it from a tool call.`
  }
  if (HOST_OWNED_WRITE_PREFIXES.some(prefix => lower.startsWith(prefix) || lower.includes(`/${prefix}`))) {
    return `"${normalized}" is human-owned (.dsh-company/overrides/ is written by the human operator). Company roles must not modify overrides.`
  }
  return undefined
}

/**
 * 判决一次调用。
 *
 * fail-open 的情形（都不能把正常工作卡死）：① 非公司会话；② 工具不在围栏清单；
 * ③ args 不是对象；④ 路径参数不是非空字符串。后两类是静默放行——工具自己会按缺参报错。
 * 例外：`glob` / `grep` 的 `path` 可省略且语义为当前工作目录；缺省时按 cwd 判，缺 cwd
 * 不是 fail-open 而是拒绝（BUG-755）。
 *
 * fail-closed 的情形：公司会话 + 工具带路径 + `denyWhenUnanchored`（会话不在任何可信公司盘根，
 * 如 home/仓库根）：拒绝而不是把会话 cwd 当锚点（BUG-694）。未传该旗的判据调用保持旧语义
 * （anchor 缺省回落 cwd），供纯判据单测与历史调用兼容。
 */
export function fenceVerdict(input: FenceInput): FenceVerdict {
  if (!input.isCompanySession) return { kind: 'allow' }
  if (BLOCKED_HOST_EXEC_TOOLS.has(input.tool)) {
    return {
      kind: 'deny',
      reason:
        `Tool "${input.tool}" is blocked in company sessions because it executes arbitrary Node code in the MCP host process outside the workspace fence. `
        + 'Use standard browser tools or `mcp__playwright-mcp__browser_evaluate` (runs inside the page) instead.',
    }
  }
  const explicitPaths = fencedPathsOf(input.tool, input.args)
  const usesDefaultCwd = explicitPaths.length === 0 && CWD_DEFAULT_PATH_TOOLS.has(input.tool)
  if (explicitPaths.length === 0 && !usesDefaultCwd) return { kind: 'allow' }
  let paths: readonly string[] = explicitPaths
  if (usesDefaultCwd) {
    const cwd = typeof input.cwd === 'string' ? input.cwd.trim() : ''
    if (cwd === '') {
      return {
        kind: 'deny',
        reason:
          'This session has no known working directory, so glob/grep cannot be safely constrained. '
          + 'Restore a company workspace session or pass an explicit path inside the workspace.',
      }
    }
    paths = [cwd]
  }
  // 盘外会话（denyWhenUnanchored）不许回退 live cwd——那正是 BUG-694 的洞。
  const rawAnchor = input.denyWhenUnanchored === true ? input.anchorRoot : (input.anchorRoot ?? input.cwd)
  if (!rawAnchor) {
    return input.denyWhenUnanchored === true
      ? {
        kind: 'deny',
        reason: 'This session is not inside a company workspace. Company roles may only read or write inside the workspace `.dsh-company/`; '
          + 'open the session at the company workspace root (or an initialized company workspace) and retry.',
      }
      : { kind: 'allow' }
  }
  const anchor = resolvePhysicalPath(rawAnchor, rawAnchor)
  const relBase = input.cwd ? resolvePhysicalPath(input.cwd, input.cwd) : anchor
  const roots = [anchor, ...input.allowedRoots.map(root => resolvePhysicalPath(root, anchor))]
  // 白名单根（尤其是按工作区配置解析出来的外置 wiki）不许落在公司盘里：物理判，不信字面。
  // 坏根**丢掉**而不是 deny——否则一个投毒的 wiki 指针会让整个会话寸步难行（宁可漏放不可误杀）。
  const usableRoots = roots.filter((root, index) => index === 0 || !hasCompanySegment(root))
  const isMutatingTool = MUTATING_TOOLS.has(input.tool)
  const isStrictAnchorTool = STRICT_ANCHOR_TOOLS.has(input.tool)
  for (const path of paths) {
    if (path.trimStart().startsWith('~')) {
      return {
        kind: 'deny',
        reason:
          `Paths beginning with "~" are not allowed in company sessions: ${path}. `
          + 'Use a workspace-relative path or an absolute path inside the company workspace.',
      }
    }
    if (hasInvisibleOrBidiChars(path)) {
      return {
        kind: 'deny',
        reason: 'Path contains disallowed invisible or Unicode bidirectional control characters.',
      }
    }
    const target = resolvePhysicalPath(path, relBase)
    // BUG-527 / BUG-678：全部写与目录切换工具严格锁在不可变工作区锚点内；`present` 同样只许呈递本盘文件。
    const permitted = isMutatingTool || isStrictAnchorTool
      ? isInside(anchor, target)
      : usableRoots.some(root => isInside(root, target))
    if (!permitted) {
      // 只回显模型自己给的那个路径（它已经知道），不打印 realpath 后的绝对目标。
      return {
        kind: 'deny',
        reason:
          `Path is outside this session's company workspace: ${path}. `
          + `Company roles work inside the workspace (${anchor}); the company files you need live under \`.dsh-company/\` there. `
          + 'Do not search, write, or cd outside the workspace; if a fact is missing, record the gap and continue.',
      }
    }
    if (isMutatingTool) {
      const hostOwned = hostOwnedWorkspaceWrite(anchor, target)
      if (hostOwned !== undefined) return { kind: 'deny', reason: hostOwned }
    } else if (hasCompanySegment(target) && !isInside(anchor, target)) {
      // 只读白名单根（如外置 wiki 指向另一块公司盘）不得把手伸进别人的 `.dsh-company`（BUG-697）。
      return {
        kind: 'deny',
        reason: `Reading another company workspace's .dsh-company is outside this session's company workspace: ${path}. `
          + 'Author a separate company workspace with its own session instead.',
      }
    }
    continue
  }
  return { kind: 'allow' }
}
