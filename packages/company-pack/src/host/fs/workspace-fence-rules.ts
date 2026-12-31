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
 *   `fileOnlyRoots`（外置 wiki）只许逐文件 read，目录级 `glob`/`grep` 拒绝；
 * - **写/变目录工具**（`write`/`edit`/`working_directory`/`apply_patch`/`str_replace_editor` 非 `view`）：
 *   **严格锁在不可变 `anchor` 内**，
 *   禁止写入任何盘外只读白名单根（尤其 `methods/` 治理写面、`content/`、`presets/` 与外置只读 wiki）。
 *
 * 边界（不证明什么）：这不是安全边界——能读到的 OS 权限照旧；它拦的是**产品语义上的越界读与越权写**
 * （模型伸手去翻别的公司盘或写只读治理/内容区），失败时给可读原因而不是静默。
 */
import { isAbsolute, parse, relative, resolve } from 'node:path'
import { isRecord } from '../../lib/shared/guards.ts'
import { isRelativeEscape, canonicalizeGuardToken, hasInvisibleOrBidiChars, splitPathSegments } from '../../lib/shared/path-sanitize.ts'
import { RUN_BUNDLE_DIR, RUN_BUNDLE_DIR_RE, RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { resolvePhysicalPath } from '../run-bundle/paths.ts'
import { isInside, pathComparisonKey } from './safe-file.ts'

/** 受围栏约束的单路径/多别名工具名 → 取路径的参数键列表（收集全部非空别名，防单键短路遮蔽）。 */
const FENCED_TOOL_KEYS: Readonly<Record<string, readonly ('file_path' | 'path' | 'filePath' | 'cd')[]>> = {
  read: ['file_path', 'path', 'filePath'],
  read_image: ['file_path', 'path', 'filePath'],
  write: ['file_path', 'path', 'filePath'],
  edit: ['file_path', 'path', 'filePath'],
  str_replace_editor: ['path'],
  glob: ['path', 'file_path', 'filePath'],
  grep: ['path', 'file_path', 'filePath'],
  working_directory: ['cd', 'path'],
}

/**
 * Every other model-visible tool must be explicitly classified as having NO filesystem/shell
 * authority. Unknown names fail closed in company sessions: adding a new vendor tool must make
 * this registry change (and, for file/exec tools, enter FENCED_TOOL_KEYS or a dedicated fence).
 */
const KNOWN_NO_FILE_TOOL_NAMES: ReadonlySet<string> = new Set([
  'web_search', 'web_fetch',
  'exit_plan_mode', 'session_send_message', 'load_workspace_dependencies', 'plugin_manager',
  'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource',
  'schedule_create', 'schedule_list', 'schedule_view', 'schedule_edit',
  'ask_user_question', 'skill', 'todo_write',
  'job_output', 'job_list', 'job_kill',
  'create_goal', 'get_goal', 'update_goal', 'cordis_inspect',
  'session_search', 'session_event_read', 'session_event_search', 'session_event_trace', 'session_trace',
  'send_message', 'interrupt_agent', 'list_agents', 'wait_agent',
  'team_task_create', 'team_task_list', 'team_task_get', 'team_task_update',
  'subagent', 'subagent_fork', 'subagent_research', 'vp_eng', 'vp_sales', 'vp_cmo', 'coo', 'cfo',
  'quality_loop_produce', 'quality_loop_verify', 'subagent_retry',
  'workflow', 'workflow_runs',
  'init_motion', 'close_motion', 'validate_deliverable', 'quality_loop_verdict_hash', 'workspace_doors',
  'cultivation_propose', 'request_signoff',
])

/** 写/变目录工具集：只许落在 `anchor` 工作区内，不得写入任何盘外只读白名单根。 */
const MUTATING_TOOLS = new Set(['write', 'edit', 'working_directory', 'apply_patch'])

/** Playwright MCP 文件读写工具前缀（BUG-797）：带 filename/paths 等参数者均须过围栏，带 filename/output 者视作写工具。 */
const PLAYWRIGHT_MCP_PREFIX = 'mcp__playwright-mcp__'
const PLAYWRIGHT_MCP_WRITE_KEYS = ['filename', 'output'] as const
const PLAYWRIGHT_MCP_PATH_KEYS = ['filename', 'file_path', 'path', 'filePath', 'output'] as const
/** 省略 filename 仍向 `<cwd>/.playwright-mcp`（或 tmpdir/traces）落盘的 Playwright MCP 工具（BUG-797；与 playwright-core@1.63.0 对齐）。 */
const PLAYWRIGHT_MCP_ALWAYS_WRITING_TOOLS: ReadonlySet<string> = new Set([
  'mcp__playwright-mcp__browser_take_screenshot',
  'mcp__playwright-mcp__browser_pdf_save',
  'mcp__playwright-mcp__browser_storage_state',
  'mcp__playwright-mcp__browser_start_tracing',
  'mcp__playwright-mcp__browser_start_video',
  'mcp__playwright-mcp__browser_stop_video',
])

/** Playwright interactions that can trigger a browser download into `<cwd>/.playwright-mcp` (BUG-853). */
const PLAYWRIGHT_MCP_DOWNLOAD_CAPABLE_TOOLS: ReadonlySet<string> = new Set([
  'mcp__playwright-mcp__browser_navigate',
  'mcp__playwright-mcp__browser_click',
  'mcp__playwright-mcp__browser_press_key',
  'mcp__playwright-mcp__browser_type',
  'mcp__playwright-mcp__browser_select_option',
  'mcp__playwright-mcp__browser_drag',
])

/**
 * 提取归一化路径中每一处段对齐的 `.dsh-company/deliverables/` 之后的路径段列表（小写）。
 * 既避免 `indexOf` 被祖先目录遮蔽（BUG-997/1009），也避免 `lastIndexOf` 被末尾诱饵遮蔽（BUG-999）。
 */
export function collectDeliverableSegments(normalizedPath: string): readonly (readonly string[])[] {
  const norm = canonicalizeGuardToken(normalizedPath).replaceAll('\\', '/').replace(/\/+/g, '/').toLowerCase()
  const marker = `${RUN_BUNDLE_PATHS.deliverables.toLowerCase()}/`
  const matches: string[][] = []
  let from = 0
  while (from <= norm.length - marker.length) {
    const idx = norm.indexOf(marker, from)
    if (idx === -1) break
    if (idx === 0 || norm[idx - 1] === '/') {
      const rest = norm.slice(idx + marker.length)
      const parts = rest.split('/').filter(Boolean)
      if (parts.length > 0) matches.push(parts)
    }
    from = idx + marker.length
  }
  return matches
}

/** 共享判据：判定 `deliverables/<slug>/...` 路径段是否把 `final.md` 或 `drafts/<file>.md` 当父目录占位（BUG-802）。 */
export function isDeliverableFileSquat(parts: readonly string[]): { readonly finalAsDir: boolean; readonly draftAsDir: boolean } {
  const leaf = (parts[1] ?? '').toLowerCase()
  const finalAsDir = parts.length > 2 && leaf === 'final.md'
  const draftName = parts[2] ?? ''
  const draftAsDir = parts.length > 3 && leaf === 'drafts' && /\.md$/i.test(draftName)
  return { finalAsDir, draftAsDir }
}

/** 判断该工具调用是否会修改工作区文件或目录（含 Playwright MCP 落盘参数与默认写 outputDir 工具，BUG-797）。 */
export function isMutatingToolCall(tool: string, args: unknown): boolean {
  // DSH 官方 optional 编辑器（未随 company preset 默认挂载）不是 `write/edit` 的别名：
  // `view` 只读，其余命令都按写工具处理；缺 command 时取 fail-closed。
  if (tool === 'str_replace_editor') return !(isRecord(args) && args.command === 'view')
  if (MUTATING_TOOLS.has(tool) || PLAYWRIGHT_MCP_ALWAYS_WRITING_TOOLS.has(tool)) return true
  if (PLAYWRIGHT_MCP_DOWNLOAD_CAPABLE_TOOLS.has(tool)) return true
  if (tool === 'mcp__playwright-mcp__browser_network_request' && isRecord(args) && args.part === 'response-body') return true
  if (tool.startsWith(PLAYWRIGHT_MCP_PREFIX) && isRecord(args)) {
    return PLAYWRIGHT_MCP_WRITE_KEYS.some(key => typeof args[key] === 'string' && args[key].length > 0)
  }
  return false
}

function hasNonEmptyStringArg(args: unknown, key: string): boolean {
  return isRecord(args) && typeof args[key] === 'string' && args[key].trim() !== ''
}

/** Whether the tool's own authoritative parameters make it use `<cwd>` by default (BUG-755 / BUG-797 / BUG-835 / BUG-853). */
function usesAuthoritativeDefaultCwd(tool: string, args: unknown): boolean {
  if (tool === 'glob' || tool === 'grep') return !hasNonEmptyStringArg(args, 'path')
  if (tool === 'mcp__playwright-mcp__browser_network_request') {
    return isRecord(args) && args.part === 'response-body' && !hasNonEmptyStringArg(args, 'filename')
  }
  if (PLAYWRIGHT_MCP_ALWAYS_WRITING_TOOLS.has(tool)) {
    if (tool === 'mcp__playwright-mcp__browser_start_tracing' || tool === 'mcp__playwright-mcp__browser_stop_video') return true
    return !hasNonEmptyStringArg(args, 'filename')
  }
  return PLAYWRIGHT_MCP_DOWNLOAD_CAPABLE_TOOLS.has(tool)
}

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
 * 界内 host/人所有、模型角色不得写的文件（相对 anchor；BUG-695/696/697/698/799）。
 * 由 `RUN_BUNDLE_PATHS` 单一事实源派生权威 JSON，再补 `collaboration-notice-outbox.json` 与 `.pending-revoke.json`。
 */
const HOST_OWNED_WRITE_FILES: ReadonlySet<string> = new Set([
  RUN_BUNDLE_PATHS.manifest.toLowerCase(),
  RUN_BUNDLE_PATHS.startup.toLowerCase(),
  RUN_BUNDLE_PATHS.startupOptions.toLowerCase(),
  RUN_BUNDLE_PATHS.collaboration.toLowerCase(),
  RUN_BUNDLE_PATHS.collaborationInbox.toLowerCase(),
  RUN_BUNDLE_PATHS.collaborationPulse.toLowerCase(),
  RUN_BUNDLE_PATHS.catalog.toLowerCase(),
  RUN_BUNDLE_PATHS.presented.toLowerCase(),
  `${RUN_BUNDLE_PATHS.root}/collaboration-notice-outbox.json`.toLowerCase(),
  `${RUN_BUNDLE_PATHS.root}/collaboration-docs-sync.json`.toLowerCase(),
  `${RUN_BUNDLE_PATHS.cultivation}/.pending-revoke.json`.toLowerCase(),
])

/** 指令文件按 basename 全深度拒绝（vendor `agent-instructions` 的 local 候选也在内）。 */
const HOST_OWNED_INSTRUCTION_BASENAMES: ReadonlySet<string> = new Set([
  'agents.md',
  'claude.md',
  'agents.local.md',
  'claude.local.md',
])

/** 界内 host/人所有的目录前缀（相对 anchor；`overrides` 整树与裸目录本身均归人，BUG-802）。 */
const HOST_OWNED_WRITE_DIRS: readonly string[] = [
  RUN_BUNDLE_PATHS.overrides.toLowerCase(),
  RUN_BUNDLE_PATHS.records.toLowerCase(),
  RUN_BUNDLE_PATHS.recordsArchive.toLowerCase(),
  `${RUN_BUNDLE_PATHS.root}/signoffs`.toLowerCase(),
]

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
  /** 只允许逐文件 read 的根（外置 wiki 等用户控制根）；glob/grep 目录搜索会枚举隐藏公司盘，拒绝。 */
  readonly fileOnlyRoots?: readonly string[]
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
  const segments = splitPathSegments(resolved.slice(volumeRoot.length), process.platform)
  return segments.length < 2 ? undefined : resolved
}

/** 真实路径里有没有 `.dsh-company` 段（用来挡住「wiki 指向公司盘」）。 */
export function hasCompanySegment(physical: string): boolean {
  return splitPathSegments(physical, process.platform).some(part => part.toLowerCase() === RUN_BUNDLE_DIR)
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
  if (tool.startsWith(PLAYWRIGHT_MCP_PREFIX)) {
    const paths: string[] = []
    for (const key of PLAYWRIGHT_MCP_PATH_KEYS) {
      const value = args[key]
      if (typeof value === 'string' && value.length > 0 && !paths.includes(value)) {
        paths.push(value)
      }
    }
    const list = args.paths
    if (Array.isArray(list)) {
      for (const item of list) {
        if (typeof item === 'string' && item.length > 0 && !paths.includes(item)) {
          paths.push(item)
        }
      }
    }
    return paths
  }
  const keys = Object.hasOwn(FENCED_TOOL_KEYS, tool) ? FENCED_TOOL_KEYS[tool] : undefined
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
 * Whether a model-visible tool name has an explicit company-session access classification.
 * File tools are enumerated in FENCED_TOOL_KEYS (or the apply_patch / present / Playwright
 * special cases); every other reachable tool must be in KNOWN_NO_FILE_TOOL_NAMES.
 */
export function isFenceClassifiedTool(tool: string): boolean {
  if (tool === '') return false
  return Object.hasOwn(FENCED_TOOL_KEYS, tool)
    || tool === 'apply_patch'
    || tool === 'present'
    || tool.startsWith(PLAYWRIGHT_MCP_PREFIX)
    || KNOWN_NO_FILE_TOOL_NAMES.has(tool)
}

/**
 * 界内 host/人所有的写目标：命中时返回可读拒绝原因（不含主机绝对路径）。
 * 只回答「这个相对路径归谁」，不判 anchor 边界（调用方先判界内）。
 */
export function hostOwnedWorkspaceWrite(anchorRoot: string, target: string): string | undefined {
  // BUG-997：与 isInside 大小写策略对齐（避免 darwin/win32 大小写差异导致漏判 host 权威文件写操作）。
  const rel = relative(pathComparisonKey(anchorRoot), pathComparisonKey(target))
  if (rel === '' || isRelativeEscape(rel) || isAbsolute(rel)) return undefined
  const normalized = canonicalizeGuardToken(rel).replaceAll('\\', '/').replace(/\/+/g, '/')
  const lower = normalized.toLowerCase()
  const segments = lower.split('/').filter(Boolean)
  if (segments.some(seg => HOST_OWNED_INSTRUCTION_BASENAMES.has(seg))) {
    return `"${normalized}" is an instruction file (human-owned). Company roles must not write AGENTS.md/CLAUDE.md variants; the human operator edits them.`
  }
  for (const protectedFile of HOST_OWNED_WRITE_FILES) {
    const tail = protectedFile.slice(RUN_BUNDLE_PATHS.root.length + 1)
    if (
      lower === protectedFile
      || lower.startsWith(`${protectedFile}/`)
      || lower.includes(`/${protectedFile}/`)
      || lower.endsWith(`/${protectedFile}`)
      || new RegExp(`(?:^|/)${RUN_BUNDLE_DIR_RE}/${tail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|/)`).test(lower)
    ) {
      // host 权威文件（任意深度、大小写与目录占位 `<file>/x`，BUG-799 / BUG-802）均不得由角色写入。
      return `"${normalized}" is host-owned: the host or the human operator writes it. Company roles must not modify it from a tool call.`
    }
  }
  const ownedDir = HOST_OWNED_WRITE_DIRS.find(dir => lower === dir || lower.startsWith(`${dir}/`) || lower.includes(`/${dir}/`) || lower.endsWith(`/${dir}`))
  if (ownedDir !== undefined) {
    if (ownedDir === RUN_BUNDLE_PATHS.overrides.toLowerCase()) {
      return `"${normalized}" is human-owned (.dsh-company/overrides/ is written by the human operator). Company roles must not modify overrides.`
    }
    return `"${normalized}" is host-owned: ${ownedDir}/ is maintained by the host. Company roles must not modify it.`
  }
  // BUG-997 / BUG-999：遍历全部段对齐的 deliverables/ 出现位置，既防祖先遮蔽也防末尾诱饵遮蔽外层受保护段。
  for (const parts of collectDeliverableSegments(normalized)) {
    if ((parts[1] ?? '') === 'signoffs') {
      return `"${normalized}" is host-owned: signoff records are written only by the approval tool.`
    }
    const squat = isDeliverableFileSquat(parts)
    if (squat.finalAsDir) {
      return `"${normalized}" attempts to use deliverable file "final.md" as a directory.`
    }
    if (squat.draftAsDir) {
      return `"${normalized}" attempts to use draft file "drafts/${parts[2] ?? ''}" as a directory.`
    }
  }
  return undefined
}

/**
 * 判决一次调用。
 *
 * fail-open 的情形（都不能把正常工作卡死）：① 非公司会话；② 空 tool 名（畸形 payload，
 * 交给 ToolRuntime 报 unknown tool）；③ args 不是对象；④ 路径参数不是非空字符串。
 * 后两类是静默放行——工具自己会按缺参报错。**未登记 tool 名 fail-closed**（2026-12-31）：
 * 公司角色只能调用明确分类过的工具；任何新增 vendor 工具都必须同时更新工具分类表。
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
  if (input.tool !== '' && !isFenceClassifiedTool(input.tool)) {
    return {
      kind: 'deny',
      reason:
        `Tool "${input.tool}" is not classified by the company workspace fence. `
        + 'Add its file/exec access to FENCED_TOOL_KEYS (path or shell tools), or prove it has no filesystem authority '
        + 'and add it to KNOWN_NO_FILE_TOOL_NAMES in workspace-fence-rules.ts before retrying.',
    }
  }
  const explicitPaths = fencedPathsOf(input.tool, input.args)
  const usesDefaultCwd = usesAuthoritativeDefaultCwd(input.tool, input.args)
  if (explicitPaths.length === 0 && !usesDefaultCwd) return { kind: 'allow' }
  let paths: readonly string[] = explicitPaths
  if (usesDefaultCwd) {
    const cwd = typeof input.cwd === 'string' ? input.cwd.trim() : ''
    if (cwd === '') {
      return {
        kind: 'deny',
        reason:
          'This session has no known working directory, so default-path tools cannot be safely constrained. '
          + 'Restore a company workspace session or pass an explicit path inside the workspace.',
      }
    }
    paths = [cwd, ...explicitPaths]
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
  const fileOnlyRoots = (input.fileOnlyRoots ?? []).map(root => resolvePhysicalPath(root, anchor))
  const directorySearch = input.tool === 'glob' || input.tool === 'grep'
  const crossesFileOnlyBoundary = (candidate: string): boolean => (
    fileOnlyRoots.some(root => isInside(root, candidate) || isInside(candidate, root))
  )
  // 白名单根（尤其是按工作区配置解析出来的外置 wiki）不许落在公司盘里：物理判，不信字面。
  // 坏根**丢掉**而不是 deny——否则一个投毒的 wiki 指针会让整个会话寸步难行（宁可漏放不可误杀）。
  const usableRoots = roots.filter((root, index) => index === 0 || !hasCompanySegment(root))
  const isMutatingTool = isMutatingToolCall(input.tool, input.args)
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
    // BUG-884：executor 的 fs.resolve 先词法折叠 `..` 再把结果交内核；只按物理 `..` 解析会漏
    // `linkfile/../linkdir/x` 这类「词法目标落在软链上」的逃逸。两种解释都必须是界内。
    const lexicalTarget = resolvePhysicalPath(resolve(relBase, path), relBase)
    // BUG-527 / BUG-678：全部写与目录切换工具严格锁在不可变工作区锚点内；`present` 同样只许呈递本盘文件。
    const permitted = isMutatingTool || isStrictAnchorTool
      ? isInside(anchor, target) && isInside(anchor, lexicalTarget)
      : usableRoots.some(root => isInside(root, target)) && usableRoots.some(root => isInside(root, lexicalTarget))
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
    if (directorySearch && (crossesFileOnlyBoundary(target) || crossesFileOnlyBoundary(lexicalTarget))) {
      return {
        kind: 'deny',
        reason: `Directory search (${input.tool}) is disabled under an external read-only wiki root because it can enumerate hidden .dsh-company paths. Read a specific file instead.`,
      }
    }
    if (isMutatingTool) {
      const hostOwned = hostOwnedWorkspaceWrite(anchor, target) ?? hostOwnedWorkspaceWrite(anchor, lexicalTarget)
      if (hostOwned !== undefined) return { kind: 'deny', reason: hostOwned }
    } else if ((hasCompanySegment(target) && !isInside(anchor, target))
      || (hasCompanySegment(lexicalTarget) && !isInside(anchor, lexicalTarget))) {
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
