/**
 * 培养回路 host 面（2026-10-13 培养卡 C 路径）：`cultivation_propose` 工具 + `/cultivation`
 * 命令族 + 部署本地角色方法层写入。
 *
 * 权限分工（培养卡拍板③/V3/V4）：**提案对分身开放**（工具署 preset/会话），**采纳/拒绝/
 * 撤回/验证是人专用**——命令只由人在会话输入框敲（vendor `dsh-commands` 教义：命令不经模型、
 * run 记会话日志）；模型侧没有这些动作的工具。采纳的角色闸 = 命令所在会话的 preset 必须等于
 * 记录的目标角色（仅建议权：跨角色建议由目标本人采纳；单操作者可信协作口径，不宣称认证隔离）。
 *
 * 两个落点：
 * - **培养记录** = 会话 cwd 的 `cultivation/records/*.md`（公司盘共享，UI 与分身均可读，写留日志）；
 * - **方法层** = `<DSH_HOME>/company/methods/<role>/<slug>/SKILL.md`（2026-10-28 M3 起公司级；
 *   旧 `<profile>/company-cultivation/<role>/` 只读留一版，host 启动一次性迁移）——根由 bundle patch
 *   行 config.cultivationRoot 注入（!!js 锚 baseUrl = loader 树根），与各角色 preset 的第二
 *   customSkillDirs 同前缀构造对齐；在分身 workspace 沙箱之外（禁止运行时自改 skill——workspace-write
 *   下分身写不了；danger-full-access 无围栏），pack 升级不擦。生效边界：**新开的该角色会话**加载
 *   （运行中会话不吃热更新——presets.md 生效边界表）。
 *
 * 文件操作与路径安全判据住 `./cultivation-storage.ts`（2026-10-16 拆出——存储层独立成模块，
 * 本文件只留命令语义与注册面）；安全不变量与威胁模型见该模块头注。
 *
 * keyless 判据 = `tests/host/cultivation/`（command / context / maintenance / revoke-journal / sandbox：读模型 +
 * 已注册命令与临时文件行为）；真启动恢复 = `tests/host/cultivation/revoke-journal.spec.ts`（不随包分发）。
 */
import { createHash } from 'node:crypto'
import { isRelativeEscape } from '../../lib/shared/path-sanitize.ts'
import type { Context } from '@deepseek-ai/cordis'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'
import { blockedCompanyTextPair } from '../commands/blocked-text.ts'
import { CompanyWriteBlockedError, companyWriteBlockReason, companyWriteBlockReasonEn } from '../run-bundle/write-gate.ts'
import { registerLocalizedCommand } from '../commands/localized-command.ts'
import { defineTool } from '@deepseek-ai/dsh-tools'
// 纯类型导入：ctx.commands 的 Context 增强（服务本体由 base bundle 挂载，vendor patch 钉行）。
import type {} from '@deepseek-ai/dsh-commands'
import { isAbsolute, join, relative } from 'node:path'
import { lstatEntry } from '../fs/safe-file.ts'
import {
  contextSummaryPair,
  decodeContextToken,
  type CultivationContext,
} from '../../lib/cultivation/cultivation-context.ts'
import {
  CULTIVATION_ROLES,
  methodSkillProblem,
  methodSkillText,
  parseRecord,
  recordText,
  recordBody,
  recordStampOf,
  roleLabel as defaultRoleLabel,
  type CultivationRecord,
  type CultivationVerification,
  encodeVerificationHistory,
  WORK_TEXT_LIMIT,
  VERIFICATION_EVIDENCE_LIMIT,
  VERIFICATION_HISTORY_LIMIT,
} from '../../lib/cultivation/cultivation.ts'
import {
  clearPendingRevoke,
  recoverPendingRevoke,
  writePendingRevoke,
} from './revoke-journal.ts'
import { readContext } from './cultivation-context-read.ts'
import {
  ROSTER,
  SLUG_RE,
  UnsafeCultivationPathError,
  nodeCultivationStorage,
  writeRecordViaFs,
  type CultivationStorage,
  type FsWriteLike,
} from './cultivation-storage.ts'
import { canonicalPath } from '../run-bundle/paths.ts'
import { UnsafeCompanyPathError } from '../run-bundle/company-root.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { isDangerousRoot } from '../workspace/dangerous-roots.ts'
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'
import { WRITE_ERRNO_CODES, errnoCodeOf, redactHostPaths, writeFailureClause } from '../fs/write-failure.ts'
import { sanitizeToolContentFinalizer } from '../fs/tool-output-sanitizer.ts'
import { writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { createCompanySeatsService } from '../workspace/company-seats.ts'
import {
  dutyCorrectAmbiguousPair,
  dutyCorrectFailedPair,
  dutyCorrectHubMissingPair,
  dutyCorrectMissingPair,
  dutyCorrectSentPair,
  dutyCorrectUsagePair,
  remoteSeatGatePair,
  seatTableCorruptPair,
  shareCasConflictPair,
  shareNotEligiblePair,
  shareOwnerOnlyPair,
  shareUpdatedPair,
  shareUsagePair,
  suggestForwardedSuffixPair,
  suggestForwardFailedSuffixPair,
} from '../company-node/collaboration-copy.ts'
import { readCollaborationInbox, updateCollaborationInbox } from '../company-node/collaboration-inbox-store.ts'
import { postHubNoticeDurably } from '../company-node/hub-duty.ts'
import type { CompanyHubFetch } from '../company-node/provider.ts'
import {
  encodeHubNoticePayload,
  upsertDutyAnsweredEntry,
  upsertOutboundSuggestion,
} from '../../lib/company/collaboration-inbox.ts'
import { deriveRoleInterfaceCardFromRecords, renderRoleInterfaceCard } from '../../lib/company/role-interface-card.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { RUN_BUNDLE_DIR, RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { rawSessionHeaderCwd, sessionHeaderAgentPreset } from '../../lib/shared/session-header.ts'

/** bundle patch 行注入的 host config（cordis.patch.yml `company-client` 行）。 */
/** 重复文案的唯一家（R2 CJK 棘轮：同一句只留一个字面量）。 */
const CULTIVATION_LABEL_ZH = '培养'
const WORK_EMPTY_ZH = '工作事实不能为空（--work= 后面写这次什么工作）。'
const SESSION_SUBMIT_ZH = '（会话内提交）'
const VERIFY_USAGE_ZH = '用法：verify <记录id> <pass|fail> :: <后续相似工作的具体依据>。'
const RECORDS_UNREACHABLE_ZH = '记录目录不可达（.dsh-company/cultivation/records 读不到）：请检查该目录权限或是否被文件占用后重试。'

export interface CultivationHubCollaboration {
  readonly self: string
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
}

export interface CultivationHostConfig {
  /** 方法层根（绝对路径，公司级 `$DSH_HOME/company/methods/`）；缺席时 adopt/revoke 明确报错。 */
  readonly cultivationRoot?: string
  /** Optional multi-node Hub collaboration bridge for cross-seat suggest/receipt and duty-correct notices. */
  readonly hubCollaboration?: CultivationHubCollaboration
}

/** 记录目录（相对会话 cwd；公司盘共享）。 */
const RECORDS_REL = RUN_BUNDLE_PATHS.records

/** 会话角色 + cwd + 不可变初始 header.cwd 的最小读面（工具与命令共用）。 */
interface SessionFace {
  readonly role: string
  readonly cwd: string
  readonly headerCwd?: string | undefined
  readonly sessionId?: string | undefined
}

/** 命令/工具执行上下文里 Agent 的最小结构面（本地声明，不引 dsh-agent 类型图）。 */
interface AgentLike {
  readonly ctx?: Context
  readonly session?: {
    readonly id?: string
    readonly header?: { readonly id?: string; readonly cwd?: string; readonly agentPreset?: string }
  } | undefined
}

interface WorkingDirectoryLike {
  get?(session: unknown): string
  ensure?(agent: unknown, signal?: AbortSignal): Promise<string>
}

async function resolveAgentCwd(ctx: Context, agent: AgentLike | undefined, signal?: AbortSignal): Promise<string | undefined> {
  const headerCwd = rawSessionHeaderCwd(agent?.session)
  const serviceOf = (target: Context | undefined): WorkingDirectoryLike | undefined => {
    if (target === undefined) return undefined
    try {
      const get = (target as unknown as { get?: (name: string) => unknown }).get
      return typeof get === 'function' ? get.call(target, 'workingDirectory') as WorkingDirectoryLike | undefined : undefined
    } catch {
      return undefined
    }
  }
  const service = serviceOf(agent?.ctx) ?? serviceOf(ctx)
  if (service !== undefined && agent !== undefined) {
    if (typeof service.ensure === 'function') {
      try {
        const ensured = await service.ensure(agent, signal)
        if (typeof ensured === 'string' && ensured !== '') return ensured
      } catch { /* intentional-fallback: ensure 失败时回退同步 get 或 header.cwd */ }
    }
    if (typeof service.get === 'function' && agent.session !== undefined) {
      try {
        const current = service.get(agent.session)
        if (typeof current === 'string' && current !== '') return current
      } catch { /* intentional-fallback: get 失败时回退 headerCwd */ }
    }
  }
  return headerCwd
}

/** 取可选 `ctx.fs`（模型发起的写优先走它；缺席回退 node:fs）。 */
function fsOf(ctx: Context): FsWriteLike | undefined {
  try {
    const get = (ctx as unknown as { get?: (name: string) => unknown }).get
    return typeof get === 'function' ? get.call(ctx, 'fs') as FsWriteLike | undefined : undefined
  } catch {
    return undefined
  }
}

/** 取会话 sandbox policy（fs-sandbox 需要；缺席时由 backend 用部署 fallback）。 */
function sandboxPolicyOf(ctx: Context, agent: unknown): unknown {
  try {
    const get = (ctx as unknown as { get?: (name: string) => unknown }).get
    const service = typeof get === 'function'
      ? get.call(ctx, 'sandboxPolicy') as { resolve?: (request: { session?: unknown }) => unknown } | undefined
      : undefined
    if (service?.resolve === undefined) return undefined
    const session = (agent as AgentLike | undefined)?.session
    return service.resolve(session === undefined ? {} : { session })
  } catch {
    return undefined
  }
}

/** 从执行上下文取「所在会话的实时角色 + cwd」；任一缺席给 null（调用方报可操作错误，BUG-480）。 */
async function resolveSessionFace(ctx: Context, agent: AgentLike | undefined, signal?: AbortSignal): Promise<SessionFace | null> {
  const header = agent?.session?.header
  const liveRole = agent?.ctx !== undefined ? composedPresetOf(agent.ctx) : undefined
  const role = liveRole ?? sessionHeaderAgentPreset(agent?.session)
  if (typeof role !== 'string' || role === '' || !ROSTER.has(role)) return null
  const cwd = await resolveAgentCwd(ctx, agent, signal)
  if (typeof cwd !== 'string' || cwd === '') return null
  const rawHeaderCwd = rawSessionHeaderCwd(agent?.session)
  const headerCwd = rawHeaderCwd !== undefined && rawHeaderCwd !== '' ? rawHeaderCwd : undefined
  const directSessionId = typeof agent?.session?.id === 'string' && agent.session.id !== '' ? agent.session.id : undefined
  const headerSessionId = typeof header?.id === 'string' && header.id !== '' ? header.id : undefined
  const sessionId = directSessionId ?? headerSessionId
  return {
    role,
    cwd,
    ...(headerCwd === undefined ? {} : { headerCwd }),
    ...(sessionId === undefined ? {} : { sessionId }),
  }
}

function isPlainDirNoSymlink(target: string): boolean {
  const info = lstatEntry(target)
  return info !== null && !info.isSymbolicLink() && info.isDirectory()
}

function isInsideRoot(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel === '' || (!isRelativeEscape(rel) && !isAbsolute(rel))
}

function isInitializedSecondaryCompanyRootDir(cwd: string, primaryRoot: string): boolean {
  if (cwd === '' || isDangerousRoot(cwd)) return false
  // 若 cwd 在 primaryRoot 内部（子目录），禁止分叉写第二份培养账本
  if (isInsideRoot(primaryRoot, cwd)) return false
  const companyDir = join(cwd, RUN_BUNDLE_DIR)
  if (!isPlainDirNoSymlink(companyDir)) return false
  return isPlainDirNoSymlink(join(companyDir, 'kb')) || isPlainDirNoSymlink(join(companyDir, 'cultivation'))
}

function targetWriteScopeResult(targetRoot: string): { readonly root: string; readonly problem?: string; readonly problemEn?: string } {
  const targetBlock = targetWorkspaceWriteBlockReason(targetRoot)
  if (targetBlock === null) return { root: targetRoot }
  const paused = blockedCompanyTextPair(targetBlock.zh, CULTIVATION_LABEL_ZH, 'cultivating', targetBlock.en)
  return { root: targetRoot, problem: paused.zh, problemEn: paused.en }
}

function escapedCompanyRootError(fallbackRoot: string): { readonly root: string; readonly problem: string; readonly problemEn: string } {
  return {
    root: fallbackRoot,
    problem: '当前工作目录已离开公司盘根（禁止在盘外读写培养数据）；请切回公司工作区目录或用公司盘根重开会话。',
    problemEn: 'The current working directory has left the company root (cultivation data cannot stay outside the workspace); switch back inside the company workspace or reopen at the company root.',
  }
}

function uninitializedScopeError(fallbackRoot: string): { readonly root: string; readonly problem: string; readonly problemEn: string } {
  return {
    root: fallbackRoot,
    problem: '公司数据只写 bundle 的公司盘根或已初始化次工作区；请在侧栏以公司盘根开新会话，不要在子目录或盘外会话里培养。',
    problemEn: 'Company data writes are limited to the bundle company root or an initialized company workspace; open a new session at the company root in the sidebar instead of cultivating in a subdirectory or outside the root.',
  }
}

/**
 * 公司数据作用域：允许主/次公司盘根启动后经 `working_directory` 切入内部子目录（锚回所属盘根，BUG-676），
 * 兼容空白切预设后按合法 `workingDirectory` 落根（BUG-480），禁止从盘内切出外部、从子目录直接启动（BUG-481）
 * 与在 `corrupt`/`unsupported` 工作区写入（BUG-677）；提示文案不含主机绝对路径。
 */
function companyScopeOf(
  face: SessionFace,
  companyHome: string | undefined,
): { readonly root: string; readonly problem?: string; readonly problemEn?: string } {
  const liveCwd = canonicalPath(face.cwd)
  const header = face.headerCwd !== undefined ? canonicalPath(face.headerCwd) : undefined
  if (companyHome === undefined) {
    // BUG-686：无启动盘时也必须解析「可信公司盘根」并过停写闸门——此前直接信 header/liveCwd，
    // 于是空白目录、v99 子目录、危险根都能造出 `.dsh-company/cultivation/`。
    const candidate = header ?? liveCwd
    const resolution = resolveCompanySessionRoot({ cwd: candidate })
    if (resolution.root === undefined) {
      return resolution.dangerous ? escapedCompanyRootError(candidate) : uninitializedScopeError(candidate)
    }
    const root = resolution.root
    return isInsideRoot(root, liveCwd) ? targetWriteScopeResult(root) : escapedCompanyRootError(root)
  }
  const primaryRoot = canonicalPath(companyHome)
  // BUG-826：有 headerCwd 时统一收拢到 resolveCompanySessionRoot（拒绝用仅有 cultivation 子目录绕过外层 v99/损坏根，
  // 且绝不回落信任可变 liveCwd 跨越工作区边界）。
  if (header !== undefined) {
    if (header === primaryRoot) {
      return isInsideRoot(primaryRoot, liveCwd) ? targetWriteScopeResult(primaryRoot) : escapedCompanyRootError(primaryRoot)
    }
    const resolution = resolveCompanySessionRoot({ cwd: header, bootWorkspace: primaryRoot })
    if (resolution.dangerous) return escapedCompanyRootError(header)
    if (resolution.root !== undefined) {
      if (isInsideRoot(primaryRoot, resolution.root)) return uninitializedScopeError(primaryRoot)
      return isInsideRoot(resolution.root, liveCwd) ? targetWriteScopeResult(resolution.root) : escapedCompanyRootError(resolution.root)
    }
    // BUG-852：header 指向盘外未初始化目录时绝不穿透回落到可变 liveCwd === primaryRoot。
    return uninitializedScopeError(header)
  }
  if (liveCwd === primaryRoot) return targetWriteScopeResult(primaryRoot)
  const liveRes = resolveCompanySessionRoot({ cwd: liveCwd, bootWorkspace: primaryRoot })
  if (liveRes.root !== undefined && liveRes.root === liveCwd && isInitializedSecondaryCompanyRootDir(liveCwd, primaryRoot)) {
    return targetWriteScopeResult(liveCwd)
  }
  return uninitializedScopeError(primaryRoot)
}

function splitBody(raw: string): { readonly head: string; readonly body: string } {
  const at = raw.indexOf('::')
  if (at === -1) return { head: raw.trim(), body: '' }
  return { head: raw.slice(0, at).trim(), body: raw.slice(at + 2).trim() }
}

/** 一个培养子命令的共享上下文（handler 只做分派，子命令各自成函数）。 */
interface CultivationCommandContext {
  readonly face: SessionFace
  readonly root: string
  readonly recordsDir: string
  readonly config: CultivationHostConfig
  readonly storage: CultivationStorage
  readonly ctx: Context
  readonly roleLabel: (role: string) => string
  readonly resultLabel: (result: string) => string
  /** 双语选择器（回执/错误都随 `locale.preference`，BUG-316）。 */
  readonly t: CultivationText
}

type CultivationCommandResult = { readonly kind: 'error' | 'success'; readonly text: string }

/**
 * 回滚结果的**两种语言**叶子文案：分支只在这里判一次，整句不再重复三元的两种语言副本
 * （否则每加一种语言就多一份未被覆盖的分支——覆盖率棘轮会红）。
 * @param failed - 回滚失败条数。
 * @returns 中文/英文两个叶子串。
 */
function rollbackNote(failed: number): { readonly zh: string; readonly en: string } {
  return failed > 0
    ? { zh: `另有 ${String(failed)} 条回滚失败（日志保留）`, en: `${String(failed)} rollbacks failed (journal kept)` }
    : { zh: '已回滚已改记录', en: 'changed records were rolled back' }
}

/** 删除方法失败/方法已不在时的回滚叶子文案（与「取消」用词不同，别混）。 */
function rollbackNoteFailed(failed: number): { readonly zh: string; readonly en: string } {
  return failed > 0
    ? { zh: `有 ${String(failed)} 条记录回滚失败（日志保留）`, en: `${String(failed)} record rollbacks failed (journal kept)` }
    : { zh: '记录已回滚', en: 'records were rolled back' }
}

/**
 * host 侧的双语选择（与 `CompanyLanguageState.text` 同签名）。
 * 命令回执是**给人看的**，必须随 `locale.preference` 走——过去一律中文，en 面板里照原样显示（BUG-316）。
 */
type CultivationText = (zh: string, en: string) => string


interface CultivationHandlerDeps {
  readonly config: CultivationHostConfig
  readonly storage: CultivationStorage
  readonly ctx: Context
  readonly t: CultivationText
  readonly companyHome?: string | undefined
  readonly dataBlocked: boolean
  readonly blockedReason?: string | undefined
  readonly roleLabel: (role: string) => string
  readonly resultLabel: (result: string) => string
  readonly blockedReasonEn?: string | undefined
}

/** 命令行为只依赖会话输入、配置与培养存储；Cordis 注册留在外层适配器。 */
function cultivationCommandHandlerInner(deps: CultivationHandlerDeps) {
  const {
    config,
    storage,
    ctx,
    t,
    companyHome,
    dataBlocked,
    blockedReason,
    roleLabel,
    resultLabel,
    blockedReasonEn,
  } = deps
  return async ({ agent, rawInput }: { readonly agent?: AgentLike; readonly rawInput: string }): Promise<CultivationCommandResult> => {
    const face = await resolveSessionFace(ctx, agent)
    if (face === null) {
      return { kind: 'error' as const, text: t('培养命令需要公司角色会话（当前会话不是公司角色 preset，或 cwd 缺席）。', 'Cultivation commands need a company-role session (this session is not a company-role preset, or its cwd is missing).') }
    }
    const liveBlock = companyWriteBlockReason()
    if (dataBlocked || liveBlock !== null) {
      const paused = blockedCompanyTextPair(
        liveBlock ?? blockedReason,
        CULTIVATION_LABEL_ZH,
        'cultivating',
        liveBlock !== null ? (companyWriteBlockReasonEn() ?? undefined) : blockedReasonEn,
      )
      return { kind: 'error' as const, text: t(paused.zh, paused.en) }
    }
    const scope = companyScopeOf(face, companyHome)
    if (scope.problem !== undefined) return { kind: 'error' as const, text: t(scope.problem, scope.problemEn ?? scope.problem) }
    const { head, body } = splitBody(rawInput)
    const tokens = head.split(/\s+/).filter(t => t !== '')
    const sub = tokens[0] ?? ''
    const recordsDir = join(scope.root, RECORDS_REL)

    // correct [--context=<token>] <期望行为一句话> :: <做法与证据正文>
    // suggest <角色> [--context=<token>] <期望行为一句话> :: <建议与证据>
    if (sub === 'correct' || sub === 'suggest') {
      return commandCorrectOrSuggest(
        { face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t },
        sub,
        tokens,
        body,
      )
    }

    // enact <角色> [--context=<token>] [--work=<uri>] [--slug=<slug>] <期望行为一句话> [:: <做法正文>]
    if (sub === 'enact') {
      return commandEnact({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens, body)
    }

    // adopt <id> [as <slug>]
    if (sub === 'adopt') {
      return commandAdopt({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens)
    }

    // reject <id> :: <理由>
    if (sub === 'reject') {
      return commandReject({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens, body)
    }

    // verify <id> <pass|fail> :: <后续相似工作的具体依据>
    if (sub === 'verify') {
      return commandVerify({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens, body)
    }

    // archive <days>：只归档已处理记录，open 不动（人工保留策略）
    if (sub === 'archive') {
      return commandArchive({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens)
    }

    // purge <days>：只清 records-archive 里的旧记录，不动 live records
    if (sub === 'purge') {
      return commandPurge({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens)
    }

    // check：只报告孤儿（不自动删/改）
    if (sub === 'check') {
      return commandCheck({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens)
    }

    // revoke <slug>
    if (sub === 'revoke') {
      return commandRevoke({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens)
    }

    // share <id> <on|off>
    if (sub === 'share') {
      return commandShare({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens)
    }

    // duty-correct <dutySessionId> :: <correctionText>
    if (sub === 'duty-correct') {
      return commandDutyCorrect({ face, root: scope.root, recordsDir, config, storage, ctx, roleLabel, resultLabel, t }, tokens, body)
    }

    return {
      kind: 'error',
      text: t(
        '子命令只认：correct / suggest / enact / adopt / reject / verify / revoke / share / duty-correct / archive / purge / check（培养页有各命令的一句话用法）。',
        'Known subcommands: correct / suggest / enact / adopt / reject / verify / revoke / share / duty-correct / archive / purge / check (the cultivation panel shows one-line usage for each).',
      ),
    }
  }
}

/**
 * 文件系统写入失败的 errno 归一（BUG-647）。
 *
 * 为什么单独成函数：命令边界原来只接三类 typed error，`EACCES`/`ENOSPC`/`EROFS` 这类写入失败会一路抛到
 * 命令面，把 **Node 原始错误串 + 绝对路径 + 临时文件名** 直接渲染进用户回执（zh 界面里夹英文 errno）。
 * 这里只认写入语义的 errno 码，给本地化的一句话建议；**不回显路径**（临时文件名含 UUID，属内部细节）。
 * 其它未知异常仍原样抛出——那是 bug，不该被"友好文案"盖住。
 * @param error - 捕获到的异常。
 * @param t - 本地化文本构造器。
 * @returns 本地化回执；不是写入类 errno 时返回 `undefined`。
 */
/** 取 errno 码（共享实现住 `host/fs/write-failure.ts`；保留导出名以稳住既有单测）。 */
export function cultivationErrnoCodeOf(error: unknown): string | undefined {
  return errnoCodeOf(error)
}

/**
 * 失败原因的**无路径**短句（BUG-648）。
 *
 * 撤回等动作原来把 `(error as Error).message` 直接拼进回执，Node 的消息里带主机绝对路径
 * （`Permission denied: '<home>/…/methods/vp-eng/method-…'`）——产品面不该出现内部路径。
 * 这里只留 errno 码或错误类名，足够定位又不泄漏内部结构。
 * @param error - 捕获到的异常。
 * @param t - 本地化文本构造器。
 * @returns 本地化短句（不含路径/原始消息）。
 */
export function cultivationFailureReason(error: unknown, t: CultivationText): string {
  return writeFailureClause(error, t)
}

/**
 * 命令边界的 errno 兜底回执（BUG-647/649/658）。
 *
 * 这层接住的是**任意** cultivation 数据访问的 errno——写（correct/adopt/revoke）与读（check/archive/purge 的扫描）
 * 都可能落进来，而边界拿不到"这次是读还是写"。因此措辞必须对两者都成立（BUG-658：早先说成"写入"，
 * 读失败时会把用户引到"磁盘满"这种无关方向）；只留 errno 码，不回显路径。
 * @param error - 捕获到的异常。
 * @param t - 本地化文本构造器。
 * @returns 本地化回执；非写入/读取类 errno 时返回 `undefined`（保持 fail-loud）。
 */
export function cultivationIoErrnoText(error: unknown, t: CultivationText): string | undefined {
  const code = cultivationErrnoCodeOf(error)
  if (code === undefined) return undefined
  if (!WRITE_ERRNO_CODES.includes(code)) return undefined
  return t(
    `读写培养数据失败（${code}）：工作区或方法层目录不可读或不可写、磁盘已满。修好权限/空间后重试。`,
    `Reading or writing cultivation data failed (${code}): the workspace or methods directory is unreadable or not writable, or the disk is full. Fix permissions or free space and retry.`,
  )
}

/** @deprecated 用 {@link cultivationIoErrnoText}（BUG-658：这层也接住读取失败，旧名会误导）。 */
export const cultivationWriteErrnoText = cultivationIoErrnoText

function unsafeCultivationErrorText(error: unknown, t: CultivationText): string | undefined {
  if (error instanceof UnsafeCultivationPathError) {
    // BUG-663：message 里是 <home>/… 绝对路径，渲染前收敛成相对位置。
    return t(
      `培养记录目录不是安全目录（文件/symlink）：${redactHostPaths(error.message)}；请修复后重试。`,
      `The cultivation records directory is not a safe directory (file/symlink): ${redactHostPaths(error.messageEn)}; fix it and retry.`,
    )
  }
  if (error instanceof UnsafeCompanyPathError) {
    return t(
      `公司盘培养路径不安全（symlink/非目录/越界）：${redactHostPaths(error.message)}；请修复后重试。`,
      `Company cultivation path is unsafe (symlink/non-directory/out-of-bounds): ${redactHostPaths(error.messageEn)}; fix it and retry.`,
    )
  }
  return undefined
}

/**
 * 命令边界统一收口存储 typed error（BUG-127/130/141/497）：坏形状/写 gate 变可读回执，不抛到命令面。
 */
function cultivationCommandHandler(
  config: CultivationHostConfig,
  storage: CultivationStorage,
  ctx: Context,
  t: CultivationText,
  companyHome?: string,
  dataBlocked = false,
  blockedReason?: string,
  roleLabel: (role: string) => string = defaultRoleLabel,
  resultLabel: (result: string) => string = result => result,
  blockedReasonEn?: string,
) {
  const inner = cultivationCommandHandlerInner({
    config,
    storage,
    ctx,
    t,
    companyHome,
    dataBlocked,
    blockedReason,
    roleLabel,
    resultLabel,
    blockedReasonEn,
  })
  return async (input: { readonly agent?: AgentLike; readonly rawInput: string }): Promise<CultivationCommandResult> => {
    try {
      return await inner(input)
    } catch (error) {
      const unsafeText = unsafeCultivationErrorText(error, t)
      if (unsafeText !== undefined) return { kind: 'error', text: unsafeText }
      // BUG-647：写入类 errno 也走本地化回执，别把 Node 原始错误串（含绝对路径与临时文件名）抛给用户。
      const ioErrnoText = cultivationIoErrnoText(error, t)
      if (ioErrnoText !== undefined) return { kind: 'error', text: ioErrnoText }
      if (error instanceof CompanyWriteBlockedError) {
        // en 下给「停写」这句的英文（reason 原文原样附上，不伪造翻译，BUG-326）。
        return { kind: 'error', text: t(error.message, error.messageEn) }
      }
      throw error
    }
  }
}

/** `correct` / `suggest` / `enact` 共用：解析 `--context=` 与 `--work=` 可选参数并校验。 */
async function resolveOptionalContextAndWork(
  command: CultivationCommandContext,
  contextToken: string | undefined,
  workToken: string | undefined,
): Promise<
  | { readonly ok: true; readonly contexts?: readonly CultivationContext[]; readonly work?: string }
  | { readonly ok: false; readonly result: CultivationCommandResult }
> {
  const { root, ctx, t } = command
  let contexts: readonly CultivationContext[] | undefined
  if (contextToken !== undefined) {
    const lang = t('zh', 'en') === 'en' ? 'en' : 'zh'
    const decoded = decodeContextToken(contextToken, lang)
    if (!decoded.ok) return { ok: false, result: { kind: 'error', text: decoded.problem } }
    const item = decoded.command.items[0]
    if (item === undefined) return { ok: false, result: { kind: 'error', text: t('背景只能带一段（v1）。', 'Only one context block is supported (v1).') } }
    const read = await readContext(ctx, root, item, command.roleLabel, command.resultLabel, t, command.face.sessionId)
    if ('problem' in read) return { ok: false, result: { kind: 'error', text: read.problem } }
    contexts = [read.context]
  }
  let work: string | undefined
  if (workToken !== undefined) {
    if (workToken === '') return { ok: false, result: { kind: 'error', text: t(WORK_EMPTY_ZH, 'The work fact cannot be empty (write what the work was after --work=).') } }
    let decoded: string
    try {
      decoded = decodeURIComponent(workToken)
    } catch {
      return { ok: false, result: { kind: 'error', text: t('工作事实编码坏：不是合法的 URI 编码。', 'Malformed work fact: not a valid URI encoding.') } }
    }
    work = decoded.trim()
    if (work === '') return { ok: false, result: { kind: 'error', text: t(WORK_EMPTY_ZH, 'The work fact cannot be empty (write what the work was after --work=).') } }
    if (work.length > WORK_TEXT_LIMIT) {
      return { ok: false, result: { kind: 'error', text: t(`工作事实最多 ${String(WORK_TEXT_LIMIT)} 个字符，请保留最相关的一段。`, `The work fact is limited to ${String(WORK_TEXT_LIMIT)} characters; keep the most relevant part.`) } }
    }
  }
  return {
    ok: true,
    ...(contexts === undefined ? {} : { contexts }),
    ...(work === undefined ? {} : { work }),
  }
}

/** `adopt` / `enact` 共用：校验 frontmatter、写入 `SKILL.md` 并 CAS 更新记录（失败原子回滚删除方法目录）。 */
const EXPECTATION_TOO_LONG_ZH = '期望行为最多 500 个字符，请压成一句话。'
const BODY_TOO_LONG_ZH = '正文最多 16000 个字符，请保留最相关的一段。'

function deploySkillAndMarkAdopted(
  command: CultivationCommandContext,
  opts: {
    readonly id: string
    readonly targetRole: string
    readonly slug: string
    readonly expectation: string
    readonly body: string
    readonly expectedRecordText: string
  },
): { readonly result: CultivationCommandResult; readonly casConflict: boolean } | null {
  const { recordsDir, config, storage, t } = command
  const { id, targetRole, slug, expectation, body, expectedRecordText } = opts
  const cultivationRoot = config.cultivationRoot
  if (cultivationRoot === undefined) return { result: missingCultivationRootError(t), casConflict: false }
  const skillText = methodSkillText({ slug, expectation, body })
  const skillProblem = methodSkillProblem(skillText, slug, expectation)
  if (skillProblem !== null) return { result: frontmatterInconsistentError(id, skillProblem, t), casConflict: false }
  let installed: boolean
  try {
    installed = storage.installMethod(cultivationRoot, targetRole, slug, skillText)
  } catch (error) {
    if (error instanceof UnsafeCultivationPathError) return { result: { kind: 'error', text: t(error.message, error.messageEn) }, casConflict: false }
    throw error
  }
  if (!installed) {
    return {
      result: { kind: 'error', text: t(`方法 ${slug} 已存在，未覆盖任何文件或记录。`, `Method ${slug} already exists; no file or record was overwritten.`) },
      casConflict: false,
    }
  }
  try {
    if (!storage.updateRecord(recordsDir, id, { status: 'adopted', methodSlug: slug, decidedAt: new Date().toISOString() }, expectedRecordText)) {
      let rollbackOk = false
      try { rollbackOk = storage.removeMethod(cultivationRoot, targetRole, slug) !== null } catch { rollbackOk = false }
      const rollbackSuffix = rollbackOk
        ? ''
        : ` [rollback-failed: /cultivation revoke --role=${targetRole} ${slug} --orphan]`
      return {
        result: {
          kind: 'error',
          text: t(`记录 ${id} 在读取后被改过，采纳已取消并撤回方法 ${slug}；请重试。${rollbackSuffix}`, `Record ${id} changed after it was read; the adoption was cancelled and method ${slug} was rolled back. Retry.${rollbackSuffix}`),
        },
        casConflict: true,
      }
    }
  } catch (error) {
    try { storage.removeMethod(cultivationRoot, targetRole, slug) } catch { /* intentional-fallback: preserve original failure */ }
    throw error
  }
  return null
}

function invalidSlugError(slug: string, t: CultivationText): CultivationCommandResult {
  return {
    kind: 'error',
    text: t(`方法 slug 只认小写字母/数字/连字符（≤64 位）：${slug}。`, `Method slugs allow lowercase letters, digits and hyphens only (≤64): ${slug}.`),
  }
}

function missingCultivationRootError(t: CultivationText): CultivationCommandResult {
  return {
    kind: 'error',
    text: t('方法层根未配置（bundle patch 行 config.cultivationRoot 缺席）——无法部署方法。', 'The method-layer root is not configured (bundle patch line config.cultivationRoot is missing) — cannot deploy the method.'),
  }
}

function recordNotFoundError(id: string, t: CultivationText): CultivationCommandResult {
  return { kind: 'error', text: t(`记录 ${id} 不存在。`, `Record ${id} does not exist.`) }
}

function recordBrokenError(id: string, t: CultivationText): CultivationCommandResult {
  return { kind: 'error', text: t(`记录 ${id} 形状坏。`, `Record ${id} has a broken shape.`) }
}

function frontmatterInconsistentError(id: string, problem: string, t: CultivationText): CultivationCommandResult {
  return {
    kind: 'error',
    text: t(`生成的 SKILL.md frontmatter 不自洽（${problem}），已拒绝采纳 ${id}。`, `The generated SKILL.md frontmatter is not self-consistent (${problem}); adoption of ${id} was refused.`),
  }
}

function expectationEmptyError(t: CultivationText): CultivationCommandResult {
  return { kind: 'error', text: t('期望行为不能为空（:: 之前的一句话）。', 'The expected behavior cannot be empty (the one line before ::).') }
}

function resolveRecordSource(contexts: readonly CultivationContext[] | undefined, t: CultivationText): string {
  const first = contexts?.[0]
  return first === undefined
    ? t(SESSION_SUBMIT_ZH, '(submitted in-session)')
    : t(contextSummaryPair(first).zh, contextSummaryPair(first).en)
}

function unknownRoleError(role: string, t: CultivationText): CultivationCommandResult {
  return {
    kind: 'error',
    text: t(`目标角色 ${role} 不在名册（${CULTIVATION_ROLES.join('/')}）。`, `Target role ${role} is not on the roster (${CULTIVATION_ROLES.join('/')}).`),
  }
}

interface ParsedCultivationFlags {
  readonly nextIndex: number
  readonly contextToken: string | undefined
  readonly workToken: string | undefined
  readonly explicitSlug: string | undefined
}

function parseCultivationCommandFlags(
  tokens: readonly string[],
  startIndex: number,
  allowSlug: boolean,
): ParsedCultivationFlags {
  let from = startIndex
  let contextToken: string | undefined
  let workToken: string | undefined
  let explicitSlug: string | undefined
  while (from < tokens.length) {
    const flag = tokens[from]
    if (flag === undefined || flag === '') break
    if (!flag.startsWith('--')) break
    if (flag === '--') {
      from += 1
      break
    }
    if (flag.startsWith('--context=')) {
      contextToken = flag.slice('--context='.length)
      from += 1
      continue
    }
    if (flag.startsWith('--work=')) {
      workToken = flag.slice('--work='.length)
      from += 1
      continue
    }
    if (allowSlug && flag.startsWith('--slug=')) {
      explicitSlug = flag.slice('--slug='.length)
      from += 1
      continue
    }
    break
  }
  return { nextIndex: from, contextToken, workToken, explicitSlug }
}

/** `correct` / `suggest`：写一条培养记录（含可选背景与工作事实 token）。 */
async function commandCorrectOrSuggest(
  command: CultivationCommandContext,
  sub: 'correct' | 'suggest',
  tokens: readonly string[],
  body: string,
): Promise<CultivationCommandResult> {
  const { face, recordsDir, storage, t } = command
  const isSuggest = sub === 'suggest'
  const resolvedTarget = isSuggest ? tokens[1] : face.role
  if (resolvedTarget === undefined || (isSuggest && !ROSTER.has(resolvedTarget))) {
    return { kind: 'error', text: t('用法：suggest <角色> [--context=…] [--work=…] <期望行为一句话> :: <建议与证据>；角色须在名册。', 'Usage: suggest <role> [--context=…] [--work=…] <one-line expected behavior> :: <suggestion and evidence>; the role must be on the roster.') }
  }
  const { nextIndex: from, contextToken, workToken } = parseCultivationCommandFlags(tokens, isSuggest ? 2 : 1, false)
  const expectation = tokens.slice(from).join(' ').trim()
  if (expectation === '') return expectationEmptyError(t)
  // BUG-934：与 enact / propose / 客户端同口径的 500/16000 上限（correct/suggest 史上缺）。
  if (expectation.length > 500) {
    return { kind: 'error', text: t(EXPECTATION_TOO_LONG_ZH, 'Expected behavior is limited to 500 characters; keep it to one line.') }
  }
  if (body.length > 16_000) {
    return { kind: 'error', text: t(BODY_TOO_LONG_ZH, 'The body is limited to 16000 characters; keep the most relevant part.') }
  }
  if (isSuggest && resolvedTarget === face.role) {
    return { kind: 'error', text: t('给自己的角色用 correct；suggest 指向别的角色。', 'Use correct for your own role; suggest points at another role.') }
  }
  const parsedExtras = await resolveOptionalContextAndWork(command, contextToken, workToken)
  if (!parsedExtras.ok) return parsedExtras.result
  const { contexts, work } = parsedExtras
  if (body === '' && contexts === undefined && work === undefined) {
    return { kind: 'error', text: t('正文不能为空（:: 之后写做法与证据；或至少写清这次工作）。', 'The body cannot be empty (write the method and evidence after ::, or at least describe this piece of work).') }
  }
  // 落盘用的 source 是**数据**（中文可接受：它是记录内容，不是回执），回执另走 t()。
  const source = resolveRecordSource(contexts, t)
  const id = storage.writeRecord(recordsDir, {
    kind: isSuggest ? 'suggestion' : 'correction',
    targetRole: resolvedTarget,
    proposerRole: face.role,
    proposerKind: 'human',
    source,
    ...(work === undefined ? {} : { work }),
    expectation,
    body,
    ...(contexts === undefined ? {} : { contexts }),
  })
  const roleLabelText = command.roleLabel(resolvedTarget)
  const action = isSuggest
    ? t(`建议 → ${roleLabelText}，待其本人在 ${roleLabelText} 会话里处理`,
      `suggestion → ${roleLabelText}; its owner decides in the ${roleLabelText} session`)
    : t('纠正，待你采纳', 'correction, waiting for you to adopt')
  const firstContext = contexts?.[0]
  const contextNote = firstContext === undefined
    ? ''
    : t(`；背景「${firstContext.title}」，以提交时服务端读到的版本为准`,
      `; context "${firstContext.title}", per the version the server read at submission time`)
  let forwardNote = ''
  const hub = command.config.hubCollaboration
  if (isSuggest && hub !== undefined && resolvedTarget !== hub.self) {
    const chairmanPinned = hub.self === 'ceo'
    const nowIso = new Date().toISOString()
    try {
      await postHubNoticeDurably({
        workspace: command.root,
        hubUrl: hub.hubUrl,
        token: hub.hubToken,
        to: resolvedTarget,
        threadKey: `suggestion:${id}`,
        body: encodeHubNoticePayload({
          kind: 'suggestion',
          suggestionId: id,
          expectation,
          body,
          ...(work === undefined ? {} : { work }),
          chairmanPinned,
        }),
        dedupKey: `suggestion:${id}`,
        ...(hub.fetchImpl === undefined ? {} : { fetchImpl: hub.fetchImpl }),
      })
      updateCollaborationInbox(command.root, cur => upsertOutboundSuggestion(cur, {
        suggestionId: id,
        toSeat: resolvedTarget,
        localRecordId: id,
        expectation,
        chairmanPinned,
        status: 'sent',
        createdAt: nowIso,
      }))
      const suffix = suggestForwardedSuffixPair(roleLabelText, resolvedTarget)
      forwardNote = t(suffix.zh, suffix.en)
    } catch (error) {
      const suffix = suggestForwardFailedSuffixPair(error instanceof Error ? error.message : String(error))
      forwardNote = t(suffix.zh, suffix.en)
    }
  }
  const baseText = t(`已提交培养记录 ${id}（${action}${contextNote}）。培养页可查收件箱。`, `Submitted cultivation record ${id} (${action}${contextNote}). The cultivation panel shows the inbox.`)
  return { kind: 'success', text: forwardNote === '' ? baseText : `${baseText}${forwardNote}` }
}

function remoteSeatGateError(
  root: string,
  targetRole: string,
  roleLabel: (role: string) => string,
  t: CultivationText,
): CultivationCommandResult | null {
  const seats = createCompanySeatsService(root)
  try {
    seats.providerFor('ceo')
  } catch {
    const pair = seatTableCorruptPair()
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  const selfSeat = seats.self
  if (!selfSeat || targetRole === selfSeat) return null
  const pair = remoteSeatGatePair(roleLabel(targetRole), targetRole, roleLabel(selfSeat), selfSeat)
  return { kind: 'error', text: t(pair.zh, pair.en) }
}

function syncRoleInterfaceCard(
  root: string,
  recordsDir: string,
  storage: CultivationStorage,
  role: string,
): void {
  if (!isRoleId(role)) return
  try {
    const loaded = storage.loadRecords(recordsDir, true)
    if (!loaded.reachable) return
    const card = deriveRoleInterfaceCardFromRecords(role, loaded.records)
    writeCompanyAtomic(root, `${RUN_BUNDLE_PATHS.kb}/${role}/interface.md`, renderRoleInterfaceCard(card))
  } catch { /* intentional-fallback: interface card refresh must not undo an already committed method change */ }
}

/** Upgrade/migration backfill: adopted rules that predate 2B-1 get an interface.md at host boot. */
function backfillRoleInterfaceCards(
  ctx: Context,
  root: string,
  recordsDir: string,
  storage: CultivationStorage,
): void {
  try {
    const loaded = storage.loadRecords(recordsDir, true)
    if (!loaded.reachable) return
    for (const role of ROSTER) {
      if (!isRoleId(role)) continue
      const card = deriveRoleInterfaceCardFromRecords(role, loaded.records)
      if (card.adoptedRules === 0) continue
      writeCompanyAtomic(root, `${RUN_BUNDLE_PATHS.kb}/${role}/interface.md`, renderRoleInterfaceCard(card))
    }
  } catch (error) {
    logCultivation(ctx, 'warn', `company-pack: interface card backfill skipped: ${(error as Error).message}`)
  }
}

/**
 * V6.5 Slice 4 · `enact <角色> [--context=…] [--work=…] [--slug=…] <期望行为一句话> [:: <做法正文>]`：
 * 仅限人侧命令通道（模型侧零写工具，严守 `rejected/2026-09-24-runtime-self-modifying-skills`），
 * 为单人董事长直立规矩给任意 6 高管并支持 `revoke --role=<role> <slug>` 原子撤回。保留 `adopt` 原角色闸不变。
 */
async function commandEnact(
  command: CultivationCommandContext,
  tokens: readonly string[],
  body: string,
): Promise<CultivationCommandResult> {
  const { face, root, recordsDir, config, storage, t } = command
  const targetRole = tokens[1]
  if (typeof targetRole !== 'string' || !ROSTER.has(targetRole)) {
    return unknownRoleError(targetRole ?? '', t)
  }
  const seatBlock = remoteSeatGateError(root, targetRole, command.roleLabel, t)
  if (seatBlock !== null) return seatBlock
  if (config.cultivationRoot === undefined) return missingCultivationRootError(t)
  const { nextIndex: from, contextToken, workToken, explicitSlug } = parseCultivationCommandFlags(tokens, 2, true)
  if (explicitSlug !== undefined && !SLUG_RE.test(explicitSlug)) return invalidSlugError(explicitSlug, t)
  const expectation = tokens.slice(from).join(' ').trim()
  if (expectation === '') return expectationEmptyError(t)
  if (expectation.length > 500) {
    return { kind: 'error', text: t(EXPECTATION_TOO_LONG_ZH, 'Expected behavior is limited to 500 characters; keep it to one line.') }
  }
  const effectiveBody = body.trim() !== '' ? body.trim() : expectation
  if (effectiveBody.length > 16_000) {
    return { kind: 'error', text: t(BODY_TOO_LONG_ZH, 'The body is limited to 16000 characters; keep the most relevant part.') }
  }
  const parsedExtras = await resolveOptionalContextAndWork(command, contextToken, workToken)
  if (!parsedExtras.ok) return parsedExtras.result
  const { contexts, work } = parsedExtras

  const previewSlug = explicitSlug ?? 'method-preview'
  const previewProblem = methodSkillProblem(
    methodSkillText({ slug: previewSlug, expectation, body: effectiveBody }),
    previewSlug,
    expectation,
  )
  if (previewProblem !== null) return frontmatterInconsistentError(previewSlug, previewProblem, t)

  const source = resolveRecordSource(contexts, t)

  const id = storage.writeRecord(recordsDir, {
    kind: targetRole === face.role ? 'correction' : 'suggestion',
    targetRole,
    proposerRole: face.role,
    proposerKind: 'human',
    source,
    ...(work === undefined ? {} : { work }),
    expectation,
    body: effectiveBody,
    ...(contexts === undefined ? {} : { contexts }),
  })
  const cleanupNewRecord = (expectedText?: string): void => {
    try {
      // BUG-953：异常回滚亦须做 CAS 校验，防止误删并发改写后的记录。
      if (expectedText !== undefined) {
        const latest = storage.readRecord(recordsDir, id)
        if (latest !== null && latest.text !== expectedText) return
      }
      storage.removeRecord?.(recordsDir, id)
    } catch { /* intentional-fallback: preserve primary deploy error */ }
  }
  let createdText: string | undefined
  try {
    const found = storage.readRecord(recordsDir, id)
    if (found === null) {
      cleanupNewRecord()
      return recordNotFoundError(id, t)
    }
    createdText = found.text
    const slug = explicitSlug ?? `method-${id}`
    if (!SLUG_RE.test(slug)) {
      cleanupNewRecord(createdText)
      return invalidSlugError(slug, t)
    }

    const deployFailure = deploySkillAndMarkAdopted(command, {
      id,
      targetRole,
      slug,
      expectation,
      body: effectiveBody,
      expectedRecordText: found.text,
    })
    if (deployFailure !== null) {
      // CAS 冲突说明其他写入者已并发改写该记录：不可盲删，避免吞掉并发修改。
      if (!deployFailure.casConflict) cleanupNewRecord(createdText)
      return deployFailure.result
    }

    syncRoleInterfaceCard(root, recordsDir, storage, targetRole)
    const undoCmd = targetRole === face.role
      ? `/cultivation revoke ${slug}`
      : `/cultivation revoke --role=${targetRole} ${slug}`
    return {
      kind: 'success',
      text: t(
        `已为 ${command.roleLabel(targetRole)} 立下规矩 ${id}（${slug}，撤回：${undoCmd}）。`,
        `Enacted rule ${id} for ${command.roleLabel(targetRole)} (${slug}, undo: ${undoCmd}).`,
      ),
    }
  } catch (error) {
    cleanupNewRecord(createdText)
    throw error
  }
}

/**
 * 「当前仍生效的已采纳记录」：状态 adopted、目标角色匹配、且尚未被撤回。
 * 撤回与完整性核对共用同一谓词（BUG-349：撤回漏判 `revokedAt`，会把历史已撤回记录
 * 当成待撤回再写一次 `revokedAt`）。
 */
function isActiveAdoptedRecord(record: CultivationRecord, role: string): boolean {
  return record.status === 'adopted' && record.targetRole === role && record.revokedAt === undefined
}

/**
 * `revoke [--role=<角色>] <slug> [--orphan]`：先写恢复日志、再改记录、最后删方法；失败可回滚。
 */
function commandRevoke(command: CultivationCommandContext, tokens: readonly string[]): CultivationCommandResult {
  const { face, root, recordsDir, config, storage, t } = command
  const revokeUsage = (): CultivationCommandResult => ({
    kind: 'error',
    text: t('用法：revoke [--role=<角色>] <方法slug> [--orphan]。', 'Usage: revoke [--role=<role>] <method-slug> [--orphan].'),
  })
  let orphanConfirmed = false
  let explicitRole: string | undefined
  let slug: string | undefined
  for (const token of tokens.slice(1)) {
    if (token === '--orphan') {
      orphanConfirmed = true
      continue
    }
    if (token.startsWith('--role=')) {
      explicitRole = token.slice('--role='.length)
      continue
    }
    if (token.startsWith('--') || slug !== undefined) {
      return revokeUsage()
    }
    slug = token
  }
  if (slug === undefined) return revokeUsage()
  const targetRole = explicitRole ?? face.role
  if (explicitRole !== undefined && !ROSTER.has(targetRole)) return unknownRoleError(targetRole, t)
  const seatBlock = remoteSeatGateError(root, targetRole, command.roleLabel, t)
  if (seatBlock !== null) return seatBlock
  if (config.cultivationRoot === undefined) return missingCultivationRootError(t)
  if (!SLUG_RE.test(slug)) return invalidSlugError(slug, t)
  const recovered = recoverPendingRevoke(root, config.cultivationRoot, storage)
  if (recovered.status === 'conflict' || recovered.status === 'error') {
    return { kind: 'error', text: t(`有一笔未完成的 revoke 需要先处理（${recovered.problem}）；日志在 cultivation/.pending-revoke.json。`, `An unfinished revoke must be handled first (${recovered.problemEn}); the journal is at cultivation/.pending-revoke.json.`) }
  }
  let records: readonly CultivationRecord[]
  try {
    if (storage.readMethod(config.cultivationRoot, targetRole, slug) === null) {
      return { kind: 'error', text: t(`${command.roleLabel(targetRole)} 方法层里没有方法 ${slug}。`, `No method ${slug} in the ${command.roleLabel(targetRole)} method layer.`) }
    }
    const loaded = storage.loadRecords(recordsDir, true)
    // 「当前 records 不可达」不是「0 条记录」：不能据此删掉仍被其它视图引用的方法（BUG-090）。
    if (!loaded.reachable) {
      // BUG-657：不回显绝对路径。
      return {
        kind: 'error',
        text: t(
          `记录目录不可达（.dsh-company/cultivation/records 读不到）；为保护仍被记录引用的方法，拒绝撤回 ${slug}。`,
          `The records directory is unreachable (.dsh-company/cultivation/records cannot be read); refusing to revoke ${slug} while records still reference it.`,
        ),
      }
    }
    records = loaded.records
  } catch (error) {
    if (error instanceof UnsafeCultivationPathError) return { kind: 'error', text: t(error.message, error.messageEn) }
    throw error
  }
  const revokedAt = new Date().toISOString()
  const pendingRecords: { readonly id: string; readonly text: string }[] = []
  for (const record of records) {
    if (!isActiveAdoptedRecord(record, targetRole) || record.methodSlug !== slug) continue
    const current = storage.readRecord(recordsDir, record.id)
    if (current !== null) pendingRecords.push({ id: record.id, text: current.text })
  }
  if (pendingRecords.length === 0 && !orphanConfirmed) {
    const roleFlag = explicitRole !== undefined ? ` --role=${targetRole}` : ''
    return {
      kind: 'error',
      text: t(`本 workspace 的 records 里没有引用方法 ${slug} 的采纳记录；它可能被其它 workspace 采纳（方法层是 home 级、records 是 workspace 级）。`, `No adopted record in this workspace references method ${slug}; it may have been adopted in another workspace (the method layer is home-level, records are workspace-level).`)
        + t(`确认它是孤儿后再执行 /cultivation revoke${roleFlag} ${slug} --orphan。`, `Confirm it is an orphan before running /cultivation revoke${roleFlag} ${slug} --orphan.`),
    }
  }
  if (pendingRecords.length > 0) {
    try {
      writePendingRevoke(root, {
        schema: 1,
        role: targetRole,
        slug,
        revokedAt,
        createdAt: revokedAt,
        records: pendingRecords,
      })
    } catch (error) {
      return { kind: 'error', text: t(`无法写 revoke 恢复日志，撤回未开始：${(error as Error).message}`, `Cannot write the revoke recovery journal; the revoke did not start: ${(error as Error).message}`) }
    }
  }
  const updated: { readonly id: string; readonly text: string }[] = []
  const rollback = (): number => {
    let failed = 0
    for (const item of updated) {
      try { if (!storage.restoreRecord(recordsDir, item.id, item.text)) failed += 1 } catch { failed += 1 }
    }
    if (failed === 0) clearPendingRevoke(root)
    return failed
  }
  // 先写 journal、再改记录、最后删方法：直接按 journal 快照 expectedText 做 CAS，崩溃后由 recoverPendingRevoke 判定回滚/补完。
  for (const item of pendingRecords) {
    if (!storage.updateRecord(recordsDir, item.id, { revokedAt }, item.text)) {
      const failed = rollback()
      const note = rollbackNote(failed)
      return {
        kind: 'error',
        text: t(`撤回 ${slug} 已取消：记录 ${item.id} 在读取后被改过；${note.zh}，请重试。`, `Revoke of ${slug} was cancelled: record ${item.id} changed after it was read; ${note.en}. Retry.`),
      }
    }
    updated.push({ id: item.id, text: item.text })
  }
  let methodDir: string | null
  try {
    methodDir = storage.removeMethod(config.cultivationRoot, targetRole, slug)
  } catch (error) {
    const failed = rollback()
    if (error instanceof CompanyWriteBlockedError) throw error
    const note = rollbackNoteFailed(failed)
    if (error instanceof UnsafeCultivationPathError) return { kind: 'error', text: t(error.message, error.messageEn) }
    return {
      kind: 'error',
      text: t(`撤回 ${slug} 失败（${cultivationFailureReason(error, t)}）；${note.zh}。`, `Revoke of ${slug} failed (${cultivationFailureReason(error, t)}); ${note.en}.`),
    }
  }
  if (methodDir === null) {
    const failed = rollback()
    const note = rollbackNoteFailed(failed)
    return {
      kind: 'error',
      text: t(`撤回 ${slug} 时方法已不在；${note.zh}。`, `The method was already gone while revoking ${slug}; ${note.en}.`),
    }
  }
  clearPendingRevoke(root)
  syncRoleInterfaceCard(root, recordsDir, storage, targetRole)
  const orphanNote = pendingRecords.length === 0
    ? { zh: '；--orphan 显式确认：本 workspace 无采纳记录', en: '; --orphan explicitly confirmed: no adopting record in this workspace' }
    : { zh: '', en: '' }
  return {
    kind: 'success',
    // BUG-659：与 archive 的成功回执同一族——用工作区内的相对位置，不回显主机绝对路径。
    text: t(`已撤回方法 ${slug}（删除 company/methods/${targetRole}/${slug}；标记 ${String(updated.length)} 条记录${orphanNote.zh}）。新开的 ${command.roleLabel(targetRole)} 会话不再加载它。`, `Revoked method ${slug} (removed company/methods/${targetRole}/${slug}; marked ${String(updated.length)} record(s)${orphanNote.en}). New ${command.roleLabel(targetRole)} sessions will no longer load it.`),
  }
}


async function commandAdopt(command: CultivationCommandContext, tokens: readonly string[]): Promise<CultivationCommandResult> {
  const { face, root, recordsDir, config, storage, t } = command
  const id = tokens[1]
  if (id === undefined) return { kind: 'error' as const, text: t('用法：adopt <记录id> [as <方法slug>]。', 'Usage: adopt <record-id> [as <method-slug>].') }
  const found = storage.readRecord(recordsDir, id)
  if (found === null) return { kind: 'error' as const, text: t(`记录 ${id} 不存在（cultivation/records/ 里没有 ${id}.md）。`, `Record ${id} does not exist (no ${id}.md under cultivation/records/).`) }
  const { text } = found
  const record = parseRecord(id, text)
  if (record === null) return recordBrokenError(id, t)
  if (record.status !== 'open') return { kind: 'error' as const, text: t(`记录 ${id} 已是 ${record.status === 'adopted' ? '已采纳' : '已拒绝'}，不重复处理。`, `Record ${id} is already ${record.status === 'adopted' ? 'adopted' : 'rejected'}; it is not processed twice.`) }
  const seatBlock = remoteSeatGateError(root, record.targetRole, command.roleLabel, t)
  if (seatBlock !== null) return seatBlock
  if (record.targetRole !== face.role) {
    return { kind: 'error' as const, text: t(`仅建议权：${record.id} 的培养对象是 ${command.roleLabel(record.targetRole)}，请在 ${command.roleLabel(record.targetRole)} 的会话里采纳。`, `Suggestion power only: ${record.id} targets ${command.roleLabel(record.targetRole)}; adopt it in a ${command.roleLabel(record.targetRole)} session.`) }
  }
  if (config.cultivationRoot === undefined) return missingCultivationRootError(t)
  const rest = tokens.slice(2)
  let slug: string
  if (rest.length === 0) slug = `method-${id}`
  else if (rest.length === 2 && rest[0] === 'as' && (rest[1] ?? '') !== '') slug = rest[1] as string
  else return { kind: 'error' as const, text: t('用法：adopt <记录id> [as <方法slug>]（as 后必须恰好一个 slug）。', 'Usage: adopt <record-id> [as <method-slug>] (exactly one slug after as).') }
  if (!SLUG_RE.test(slug)) return invalidSlugError(slug, t)
  const proposalBody = recordBody(text)
  if (proposalBody === null) return recordBrokenError(id, t)
  const deployFailure = deploySkillAndMarkAdopted(command, {
    id,
    targetRole: record.targetRole,
    slug,
    expectation: record.expectation,
    body: proposalBody,
    expectedRecordText: text,
  })
  if (deployFailure !== null) return deployFailure.result
  syncRoleInterfaceCard(root, recordsDir, storage, record.targetRole)
  let inboxWarning = ''
  try {
    await emitSuggestionReceipt(command, id, 'adopted', { methodSlug: slug })
  } catch (error) {
    // BUG-1019：主副作用（部署技能与更新记录）已提交，收件箱回写失败须返回可读告警而非未捕获异常。
    const detail = redactHostPaths(error instanceof Error ? error.message : String(error))
    inboxWarning = ` (note: collaboration inbox update failed: ${detail})`
  }
  return {
    kind: 'success' as const,
    text: `${t(`已采纳 ${id}：方法 ${slug} 部署到 ${command.roleLabel(record.targetRole)} 方法层。新开的 ${command.roleLabel(record.targetRole)} 会话会带着它开工；已经在跑的会话也会随技能目录刷新看到它（下一步就可能用上）。见效后在培养面板点「这条有用」回填，不灵了点「撤回…」（命令行：/cultivation verify ${id} pass|fail、/cultivation revoke ${slug}）。`, `Adopted ${id}: method ${slug} deployed to the ${command.roleLabel(record.targetRole)} method layer. New ${command.roleLabel(record.targetRole)} sessions start with it; running sessions also see it on their next skill-directory refresh (so it may apply on the next step). After it works, record "This helped" in the cultivation panel; if it stops working, use "Revoke…" (command line: /cultivation verify ${id} pass|fail, /cultivation revoke ${slug}).`)}${inboxWarning}`,
  }

}

async function commandReject(
  command: CultivationCommandContext,
  tokens: readonly string[],
  body: string,
): Promise<CultivationCommandResult> {
  const { face, root, recordsDir, storage, t } = command
  const id = tokens[1]
  if (id === undefined || body === '') return { kind: 'error' as const, text: t('用法：reject <记录id> :: <一句话理由>。', 'Usage: reject <record-id> :: <one-line reason>.') }
  const found = storage.readRecord(recordsDir, id)
  if (found === null) return recordNotFoundError(id, t)
  const record = parseRecord(id, found.text)
  if (record === null) return recordBrokenError(id, t)
  if (record.status !== 'open') return { kind: 'error' as const, text: t(`记录 ${id} 已处理过（${record.status}）。`, `Record ${id} was already processed (${record.status}).`) }
  const seatBlock = remoteSeatGateError(root, record.targetRole, command.roleLabel, t)
  if (seatBlock !== null) return seatBlock
  if (record.targetRole !== face.role) {
    return { kind: 'error' as const, text: t(`${record.id} 的培养对象是 ${command.roleLabel(record.targetRole)}，请在该角色会话里处理。`, `${record.id} targets ${command.roleLabel(record.targetRole)}; handle it in that role's session.`) }
  }
  const reasonLine = (body.split(/\r?\n/)[0] ?? '').replace(/\r/g, '').trim()
  if (!storage.updateRecord(recordsDir, id, { status: 'rejected', reason: reasonLine, decidedAt: new Date().toISOString() }, found.text)) {
    return { kind: 'error' as const, text: t(`记录 ${id} 在读取后被改过，拒绝未写；请重试。`, `Record ${id} changed after it was read; the rejection was not written. Retry.`) }
  }
  let inboxWarning = ''
  try {
    await emitSuggestionReceipt(command, id, 'rejected', { reason: reasonLine })
  } catch (error) {
    const detail = redactHostPaths(error instanceof Error ? error.message : String(error))
    inboxWarning = ` (note: collaboration inbox update failed: ${detail})`
  }
  return { kind: 'success' as const, text: `${t(`已拒绝 ${id}（理由已留档，提出者可在培养页查回执）。`, `Rejected ${id} (the reason is on file; the proposer can see the receipt in the cultivation panel).`)}${inboxWarning}` }

}

function commandVerify(command: CultivationCommandContext, tokens: readonly string[], evidence: string): CultivationCommandResult {
  const { face, root, recordsDir, storage, t } = command
  let explicitRole: string | undefined
  const positional: string[] = []
  for (const token of tokens.slice(1)) {
    if (token.startsWith('--role=')) {
      explicitRole = token.slice('--role='.length)
      continue
    }
    if (token.startsWith('--')) {
      return { kind: 'error', text: t(VERIFY_USAGE_ZH, 'Usage: verify <record-id> <pass|fail> :: <concrete evidence from later similar work>.') }
    }
    positional.push(token)
  }
  if (explicitRole !== undefined && !ROSTER.has(explicitRole)) return unknownRoleError(explicitRole, t)
  const id = positional[0]
  const outcome = positional[1]
  if (positional.length !== 2 || id === undefined || (outcome !== 'pass' && outcome !== 'fail')) {
    return { kind: 'error', text: t(VERIFY_USAGE_ZH, 'Usage: verify <record-id> <pass|fail> :: <concrete evidence from later similar work>.') }
  }
  const normalizedEvidence = evidence.trim()
  if (normalizedEvidence === '') {
    return { kind: 'error', text: t('验证需要后续相似工作的具体依据；请在 :: 之后写明发生了什么。', 'Verification needs concrete evidence from later similar work; write what happened after ::.') }
  }
  if (normalizedEvidence.length > VERIFICATION_EVIDENCE_LIMIT) {
    return { kind: 'error', text: t(`验证依据最多 ${String(VERIFICATION_EVIDENCE_LIMIT)} 个字符，请保留最相关的工作事实。`, `Verification evidence is limited to ${String(VERIFICATION_EVIDENCE_LIMIT)} characters; keep the most relevant work facts.`) }
  }
  const found = storage.readRecord(recordsDir, id)
  if (found === null) return recordNotFoundError(id, t)
  const record = parseRecord(id, found.text)
  if (record === null) return recordBrokenError(id, t)
  if (record.status !== 'adopted') return { kind: 'error', text: t(`只有已采纳的方法才能回填验证（${id} 现为 ${record.status}）。`, `Only adopted methods can be verified (${id} is currently ${record.status}).`) }
  if (record.revokedAt !== undefined) {
    return { kind: 'error', text: t(`方法 ${record.methodSlug ?? id} 已撤回（${record.revokedAt}），不能再回填验证；如需保留历史观察请另开记录。`, `Method ${record.methodSlug ?? id} was revoked (${record.revokedAt}) and cannot be verified; open a new record if you want to keep the observation.`) }
  }
  // BUG-935：verificationHistory 损坏（parseRecord 折成 [] + problem）时不能在 verify 里整段覆盖。
  if (record.verificationHistoryProblem !== null && record.verificationHistoryProblem !== undefined) {
    return {
      kind: 'error',
      text: t(
        `记录 ${id} 的 verificationHistory 损坏（${record.verificationHistoryProblem}）；先修复原文再回填验证，不能静默覆盖旧历史。`,
        `Record ${id} has a corrupt verificationHistory (${record.verificationHistoryProblem}); repair the original text before recording another verification — the old history must not be silently overwritten.`,
      ),
    }
  }
  const effectiveRole = explicitRole ?? face.role
  const seatBlock = remoteSeatGateError(root, record.targetRole, command.roleLabel, t)
  if (seatBlock !== null) return seatBlock
  if (record.targetRole !== effectiveRole) {
    return { kind: 'error', text: t(`${record.id} 归 ${command.roleLabel(record.targetRole)}，请在该角色会话里回填。`, `${record.id} belongs to ${command.roleLabel(record.targetRole)}; record the verification in that role's session.`) }
  }
  const entry: CultivationVerification = { outcome, evidence: normalizedEvidence, at: new Date().toISOString() }
  const verificationHistory = [...(record.verificationHistory ?? []), entry].slice(-VERIFICATION_HISTORY_LIMIT)
  const updates = {
    verification: outcome,
    verificationHistory: encodeVerificationHistory(verificationHistory),
  }
  if (!storage.updateRecord(recordsDir, id, updates, found.text)) {
    return { kind: 'error', text: t(`记录 ${id} 在读取后被改过，验证未写；请重试。`, `Record ${id} changed after it was read; the verification was not written. Retry.`) }
  }
  return {
    kind: 'success',
    text: t(`已记录后续工作依据并回填验证：${id} → ${outcome === 'pass' ? '有用' : '没起作用'}。失败观察不会自动撤回方法。`, `Recorded the later-work evidence and verification: ${id} → ${outcome === 'pass' ? 'helped' : 'did not help'}. A failed observation never revokes the method automatically.`),
  }
}

function commandShare(command: CultivationCommandContext, tokens: readonly string[]): CultivationCommandResult {
  const { face, root, recordsDir, storage, t } = command
  const id = tokens[1]
  const mode = tokens[2]
  if (tokens.length !== 3 || !id || (mode !== 'on' && mode !== 'off')) {
    const pair = shareUsagePair()
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  const found = storage.readRecord(recordsDir, id)
  if (found === null) return recordNotFoundError(id, t)
  const record = parseRecord(id, found.text)
  if (record === null) return recordBrokenError(id, t)
  const seatBlock = remoteSeatGateError(root, record.targetRole, command.roleLabel, t)
  if (seatBlock !== null) return seatBlock
  if (record.targetRole !== face.role) {
    const pair = shareOwnerOnlyPair(command.roleLabel(record.targetRole), record.targetRole)
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  if (record.status !== 'adopted' || record.revokedAt !== undefined) {
    const pair = shareNotEligiblePair(id)
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  const publicTitle = mode === 'on'
  if (!storage.updateRecord(recordsDir, id, { publicTitle: String(publicTitle) }, found.text)) {
    const pair = shareCasConflictPair(id)
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  syncRoleInterfaceCard(root, recordsDir, storage, record.targetRole)
  const pair = shareUpdatedPair(id, publicTitle)
  return { kind: 'success', text: t(pair.zh, pair.en) }
}

async function emitSuggestionReceipt(
  command: CultivationCommandContext,
  localRecordId: string,
  outcome: 'adopted' | 'rejected',
  extra: { readonly methodSlug?: string; readonly reason?: string },
): Promise<void> {
  const inbox = readCollaborationInbox(command.root)
  const item = inbox.suggestions.find(entry => entry.localRecordId === localRecordId)
  if (item === undefined) return
  const decidedAt = new Date().toISOString()
  updateCollaborationInbox(command.root, cur => ({
    ...cur,
    suggestions: cur.suggestions.map(entry => (
      entry.localRecordId === localRecordId
        ? {
          ...entry,
          status: outcome,
          decidedAt,
          ...(extra.methodSlug !== undefined ? { methodSlug: extra.methodSlug } : {}),
          ...(extra.reason !== undefined ? { reason: extra.reason } : {}),
        }
        : entry
    )),
  }))
  const hub = command.config.hubCollaboration
  if (!hub || item.fromSeat === hub.self) return
  try {
    await postHubNoticeDurably({
      workspace: command.root,
      hubUrl: hub.hubUrl,
      token: hub.hubToken,
      to: item.fromSeat,
      threadKey: `suggestion:${item.suggestionId}`,
      body: encodeHubNoticePayload({
        kind: 'suggestion-receipt',
        suggestionId: item.suggestionId,
        localRecordId,
        outcome,
        decidedAt,
        ...(extra.methodSlug !== undefined ? { methodSlug: extra.methodSlug } : {}),
        ...(extra.reason !== undefined ? { reason: extra.reason } : {}),
      }),
      dedupKey: `suggestion-receipt:${item.suggestionId}:${outcome}`,
      ...(hub.fetchImpl === undefined ? {} : { fetchImpl: hub.fetchImpl }),
    })
  } catch (error) {
    logCultivation(command.ctx, 'warn', `company-pack: suggestion receipt notice failed: ${String(error)}`)
  }
}

async function commandDutyCorrect(
  command: CultivationCommandContext,
  tokens: readonly string[],
  body: string,
): Promise<CultivationCommandResult> {
  const { root, config, roleLabel, t } = command
  const lookup = tokens[1]
  const text = body.trim()
  if (tokens.length !== 2 || !lookup || text === '') {
    const pair = dutyCorrectUsagePair()
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  const hub = config.hubCollaboration
  if (hub === undefined) {
    const pair = dutyCorrectHubMissingPair()
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  const answered = readCollaborationInbox(root).dutyAnswered
  let entry = answered.find(item => item.consultId === lookup)
  if (entry === undefined) {
    const bySession = answered.filter(item => item.dutySessionId === lookup)
    if (bySession.length > 1) {
      const pair = dutyCorrectAmbiguousPair(lookup)
      return { kind: 'error', text: t(pair.zh, pair.en) }
    }
    entry = bySession[0]
  }
  if (entry === undefined) {
    const pair = dutyCorrectMissingPair(lookup)
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  try {
    await postHubNoticeDurably({
      workspace: command.root,
      hubUrl: hub.hubUrl,
      token: hub.hubToken,
      to: entry.fromSeat,
      threadKey: entry.threadKey,
      body: encodeHubNoticePayload({
        kind: 'duty-correction',
        consultId: entry.consultId,
        dutySessionId: entry.dutySessionId,
        text,
      }),
      parentId: entry.consultId,
      // BUG-954：使用完整纠偏文本哈希作为幂等键，避免前 64 字符相同的不同纠偏被 Hub 去重丢弃。
      dedupKey: `duty-correction:${entry.consultId}:${createHash('sha256').update(text).digest('hex').slice(0, 32)}`,
      ...(hub.fetchImpl === undefined ? {} : { fetchImpl: hub.fetchImpl }),
    })
  } catch (error) {
    const pair = dutyCorrectFailedPair(error instanceof Error ? error.message : String(error))
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  let inboxWarning = ''
  try {
    updateCollaborationInbox(root, cur => upsertDutyAnsweredEntry(cur, {
      ...entry,
      status: 'corrected',
      correctionText: text,
      updatedAt: new Date().toISOString(),
    }))
  } catch (error) {
    const detail = redactHostPaths(error instanceof Error ? error.message : String(error))
    inboxWarning = ` (note: collaboration inbox update failed: ${detail})`
  }
  const pair = dutyCorrectSentPair(entry.dutySessionId, roleLabel(entry.fromSeat), entry.fromSeat)
  return { kind: 'success', text: `${t(pair.zh, pair.en)}${inboxWarning}` }
}

function commandArchive(command: CultivationCommandContext, tokens: readonly string[]): CultivationCommandResult {
  const { root, recordsDir, storage, t } = command
  const days = Number(tokens[1])
  if (!Number.isSafeInteger(days) || days < 1 || days > 3650) {
    return { kind: 'error' as const, text: t('用法：archive <天数 1..3650>——只归档已处理（非 open）且早于该天数的记录。', 'Usage: archive <days 1..3650> — archives only processed (non-open) records older than that many days.') }
  }
  const archiveDir = join(root, RUN_BUNDLE_PATHS.cultivation, 'records-archive')
  const loaded = storage.loadRecords(recordsDir)
  // BUG-657：不回显 recordsDir 绝对路径；给工作区内的相对位置与动作建议。
  if (!loaded.reachable) {
    return {
      kind: 'error' as const,
      text: t(
        RECORDS_UNREACHABLE_ZH,
        'The records directory is unreachable (.dsh-company/cultivation/records cannot be read): check its permissions or whether a file occupies that path, then retry.',
      ),
    }
  }
  const cutoff = Date.now() - days * 86_400_000
  let archived = 0
  let failed = 0
  let keptActive = 0
  for (const record of loaded.records) {
    if (record.status === 'open') continue
    // BUG-711：仍在生效的 adopted 记录（未撤回）不归档——归档会把它移出 check/revoke/verify/面板的读模型。
    if (record.status === 'adopted' && record.revokedAt === undefined) { keptActive += 1; continue }
    const stamp = recordStampOf(record.id)
    if (stamp === null || stamp >= cutoff) continue
    try {
      if (storage.archiveRecord(recordsDir, archiveDir, record.id)) archived += 1
      else failed += 1
    } catch {
      failed += 1
    }
  }
  const untouched = failed + keptActive
  return {
    kind: 'success' as const,
    text: t(
      `已归档 ${String(archived)} 条记录到 cultivation/records-archive/${untouched > 0 ? `；${String(untouched)} 条未动（碰撞/读取失败/仍在生效的 adopted 记录保持原位）` : ''}${loaded.broken > 0 ? `；另有 ${String(loaded.broken)} 条坏记录未动` : ''}。open 记录与时间戳不识别的记录保持原样。`,
      `Archived ${String(archived)} record(s) into cultivation/records-archive/${untouched > 0 ? `; ${String(untouched)} left untouched (collision/read failure/still-active adopted records stay in place)` : ''}${loaded.broken > 0 ? `; ${String(loaded.broken)} broken record(s) left untouched` : ''}. Open records and records with unrecognized timestamps are left untouched.`,
    ),
  }

}

function commandPurge(command: CultivationCommandContext, tokens: readonly string[]): CultivationCommandResult {
  const { root, storage, t } = command
  const days = Number(tokens[1])
  if (!Number.isSafeInteger(days) || days < 1 || days > 3650) {
    return { kind: 'error' as const, text: t('用法：purge <天数 1..3650>——只删除 cultivation/records-archive/ 里早于该天数的归档记录。', 'Usage: purge <days 1..3650> — deletes only archived records older than that many days under cultivation/records-archive/.') }
  }
  const archiveDir = join(root, RUN_BUNDLE_PATHS.cultivation, 'records-archive')
  let result: { removed: number; failed: number }
  try {
    result = storage.purgeArchive(archiveDir, Date.now() - days * 86_400_000)
  } catch (error) {
    if (error instanceof UnsafeCultivationPathError) return { kind: 'error' as const, text: t(error.message, error.messageEn) }
    throw error
  }
  return {
    kind: 'success' as const,
    text: t(`已清理归档 ${String(result.removed)} 条${result.failed > 0 ? `；${String(result.failed)} 条未动（非普通文件/删除失败）` : ''}。live records 未动。`, `Purged ${String(result.removed)} archived record(s)${result.failed > 0 ? `; ${String(result.failed)} left untouched (not a regular file/delete failed)` : ''}. Live records were untouched.`),
  }

}

function commandCheck(
  command: CultivationCommandContext,
  tokens: readonly string[] = [],
): CultivationCommandResult {
  const { face, recordsDir, config, storage, t } = command
  if (config.cultivationRoot === undefined) {
    return { kind: 'error' as const, text: t('方法层根未配置（config.cultivationRoot 缺席）。', 'The method-layer root is not configured (config.cultivationRoot is missing).') }
  }
  // BUG-712：`--role=` 真核该角色；不带则按「当前角色 + 有跨角色 adopted 记录的角色」对账，
  // 不再静默只看当前角色、也不再静默吞掉不认识的参数。
  let explicitRole: string | undefined
  for (const token of tokens.slice(1)) {
    if (token.startsWith('--role=')) {
      explicitRole = token.slice('--role='.length)
      continue
    }
    return {
      kind: 'error' as const,
      text: t('用法：check [--role=<角色>]——不带 --role 时对账当前角色与全部跨角色已采纳记录。', 'Usage: check [--role=<role>] — without --role, reconciles the current role plus every cross-role adopted record.'),
    }
  }
  if (explicitRole !== undefined && !ROSTER.has(explicitRole)) {
    return { kind: 'error' as const, text: t(`未知角色 ${JSON.stringify(explicitRole)}（只认 ceo/cfo/cmo/coo/vp-eng/vp-sales）。`, `Unknown role ${JSON.stringify(explicitRole)} (expected ceo/cfo/cmo/coo/vp-eng/vp-sales).`) }
  }
  const loaded = storage.loadRecords(recordsDir, true)
  // BUG-657：不回显 recordsDir 绝对路径。
  if (!loaded.reachable) {
    return {
      kind: 'error' as const,
      text: t(
        RECORDS_UNREACHABLE_ZH,
        'The records directory is unreachable (.dsh-company/cultivation/records cannot be read): check its permissions or whether a file occupies that path, then retry.',
      ),
    }
  }
  const revoked = loaded.records.filter(record => record.revokedAt !== undefined).length
  const allAdopted = loaded.records.filter(record => record.status === 'adopted' && record.revokedAt === undefined)
  // 记录可被手工编辑；targetRole 不在名册的 adopted 记录只报「记录坏」，绝不让 check 抛错。
  const nonRoster = allAdopted.filter(record => !ROSTER.has(record.targetRole))
  const roles = explicitRole === undefined
    ? [...new Set([face.role, ...allAdopted.map(record => record.targetRole).filter(role => ROSTER.has(role))])]
    : [explicitRole]
  let adoptedCount = 0
  const missing: string[] = []
  const missingEn: string[] = []
  const invalid: string[] = []
  const invalidEn: string[] = []
  const orphans: string[] = []
  const orphansEn: string[] = []
  const asMulti = roles.length > 1
  const tagged = (role: string, bodyZh: string, bodyEn: string): { zh: string; en: string } => (asMulti
    ? { zh: `${command.roleLabel(role)}：${bodyZh}`, en: `${role}: ${bodyEn}` }
    : { zh: bodyZh, en: bodyEn })
  for (const record of nonRoster) {
    const item = tagged(record.targetRole, `${record.id}（targetRole ${record.targetRole} 不在名册）`, `${record.id} (targetRole ${record.targetRole} is not on the roster)`)
    invalid.push(item.zh); invalidEn.push(item.en)
  }
  for (const role of roles) {
    const adopted = allAdopted.filter(record => isActiveAdoptedRecord(record, role))
    adoptedCount += adopted.length
    const adoptedSlugs = new Set<string>()
    for (const record of adopted) {
      const slug = record.methodSlug
      if (slug === undefined || slug === '') {
        const item = tagged(role, `${record.id}（缺 methodSlug）`, `${record.id} (missing methodSlug)`)
        missing.push(item.zh); missingEn.push(item.en)
        continue
      }
      if (!SLUG_RE.test(slug)) {
        const item = tagged(role, `${record.id}（methodSlug ${JSON.stringify(slug)} 不合法）`, `${record.id} (invalid methodSlug ${JSON.stringify(slug)})`)
        invalid.push(item.zh); invalidEn.push(item.en)
        continue
      }
      adoptedSlugs.add(slug)
      try {
        if (storage.readMethod(config.cultivationRoot, role, slug) === null) {
          const item = tagged(role, `${record.id}（缺方法 ${slug}）`, `${record.id} (missing method ${slug})`)
          missing.push(item.zh); missingEn.push(item.en)
        }
      } catch (error) {
        if (error instanceof UnsafeCultivationPathError) return { kind: 'error' as const, text: t(error.message, error.messageEn) }
        const item = tagged(role, `${record.id}（读方法 ${slug} 失败：${cultivationFailureReason(error, t)}）`, `${record.id} (reading method ${slug} failed: ${cultivationFailureReason(error, t)})`)
        missing.push(item.zh); missingEn.push(item.en)
      }
    }
    try {
      for (const slug of storage.listMethods(config.cultivationRoot, role).filter(item => !adoptedSlugs.has(item))) {
        const item = tagged(role, `${slug}（方法无本 workspace 记录，可能属于其它 workspace）`, `${slug} (method has no record in this workspace; it may belong to another workspace)`)
        orphans.push(item.zh); orphansEn.push(item.en)
      }
    } catch (error) {
      if (error instanceof UnsafeCultivationPathError) return { kind: 'error' as const, text: t(error.message, error.messageEn) }
      throw error
    }
  }
  const brokenNoteZh = loaded.broken > 0 ? `；另有 ${String(loaded.broken)} 条坏记录未计入` : ''
  const brokenNoteEn = loaded.broken > 0 ? `; ${String(loaded.broken)} malformed record(s) are not counted` : ''
  const revokedNoteZh = revoked > 0 ? `；另有 ${String(revoked)} 条已撤回记录` : ''
  const revokedNoteEn = revoked > 0 ? `; ${String(revoked)} revoked record(s) are not counted` : ''
  const scopeZh = roles.length === 1 ? command.roleLabel(roles[0] ?? face.role) : `全公司（${roles.map(role => command.roleLabel(role)).join('、')}）`
  const scopeEn = roles.length === 1 ? (roles[0] ?? face.role) : `all roles (${roles.join(', ')})`
  if (missing.length === 0 && orphans.length === 0 && invalid.length === 0) {
    return { kind: 'success' as const, text: t(`${scopeZh} 方法层与已采纳记录一致（${String(adoptedCount)} 条）${brokenNoteZh}${revokedNoteZh}。`, `The ${scopeEn} method layer matches the adopted records (${String(adoptedCount)})${brokenNoteEn}${revokedNoteEn}.`) }
  }
  const zhDetails = `${missing.length > 0 ? `记录缺方法 ${missing.join('、')}` : '记录与方法一一对应'}${invalid.length > 0 ? `；非法记录 ${invalid.join('、')}` : ''}${orphans.length > 0 ? `；方法无本 workspace 记录 ${orphans.join('、')}（确认孤儿后再 revoke --orphan）` : ''}`
  const enDetails = `${missingEn.length > 0 ? `records missing a method: ${missingEn.join(', ')}` : 'records and methods match one to one'}${invalidEn.length > 0 ? `; invalid records: ${invalidEn.join(', ')}` : ''}${orphansEn.length > 0 ? `; methods with no record in this workspace: ${orphansEn.join(', ')} (confirm orphans before revoke --orphan)` : ''}`
  return {
    kind: 'success' as const,
    text: t(`对账结果（${scopeZh}）：${zhDetails}。只报告，不自动删改${brokenNoteZh}${revokedNoteZh}。`, `Reconciliation (${scopeEn}): ${enDetails}. Report only — nothing is deleted or edited${brokenNoteEn}${revokedNoteEn}.`),
  }
}

function logCultivation(
  ctx: { readonly logger?: { info?: (msg: string) => void; warn?: (msg: string) => void } },
  level: 'info' | 'warn',
  message: string,
): void {
  ctx.logger?.[level]?.(message)
}

/** 「/cultivation」命令族与提案工具的注册面。 */
export function registerCultivation(
  ctx: Context,
  config: CultivationHostConfig,
  companyHome?: string,
  dataBlocked = false,
  blockedReason?: string,
  roleLabel: (role: string) => string = defaultRoleLabel,
  resultLabel: (result: string) => string = result => result,
  t: CultivationText = zh => zh,
  language?: { readonly subscribe: (listener: () => void) => () => void },
  blockedReasonEn?: string,
): void {
  const storage = nodeCultivationStorage
  // BUG-919：boot 快照的 dataBlocked 之外还要看 live 写闸（运行中丢租约后重注册）。
  if (!dataBlocked && companyHome !== undefined && config.cultivationRoot !== undefined && companyWriteBlockReason() === null) {
    try {
      const recovered = recoverPendingRevoke(companyHome, config.cultivationRoot, storage)
      if (recovered.status === 'rolled-back' || recovered.status === 'completed') {
        logCultivation(ctx, 'info', `company-pack：已恢复未完成的 revoke（${recovered.status}，${String(recovered.count)} 条记录）`)
      } else if (recovered.status === 'conflict' || recovered.status === 'error') {
        logCultivation(ctx, 'warn', `company-pack：revoke 恢复未完成（${recovered.problem}）；日志保留在 cultivation/.pending-revoke.json`)
      }
    } catch (error) {
      logCultivation(ctx, 'warn', `company-pack：revoke 恢复跳过（不影响运行）：${(error as Error).message}`)
    }
    backfillRoleInterfaceCards(ctx, companyHome, join(companyHome, RUN_BUNDLE_PATHS.records), storage)
  }
  // ── 分身提案工具（V3）：只开提案，不开采纳 ──────────────────────────────────
  ctx.tools.register(defineTool({
    name: 'cultivation_propose',
    description: 'Propose a cultivation record for your own role (correction) or another role (suggestion). '
      + 'A correction targets YOUR role and describes a working practice to adopt; a suggestion goes to a DIFFERENT '
      + 'role with evidence. Proposals are recorded in the company workspace and await the target role driver\'s '
      + 'decision (/cultivation adopt or reject, human-only). You cannot adopt your own or anyone\'s proposal.',
    parameters: {
      kind: {
        type: 'string',
        required: true,
        description: '"correction" (for your own role) or "suggestion" (to another role).',
      },
      targetRole: {
        type: 'string',
        required: true,
        description: `Role id the cultivation targets: ${CULTIVATION_ROLES.join(' / ')}.`,
      },
      expectation: {
        type: 'string',
        required: true,
        description: 'One sentence of the expected behavior, e.g. "收口前逐项列出未决项".',
      },
      body: {
        type: 'string',
        required: true,
        description: 'The proposed practice and its evidence (methodology first; keep company facts cited, not embedded).',
      },
      source: {
        type: 'string',
        description: 'Optional coordinate of the original material, e.g. "deliverables/x/final.md" or a session reference.',
      },
    },
    timeoutMs: 30_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string', required: true },
          recorded: { type: 'boolean', required: true },
          note: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    finalizeContent: sanitizeToolContentFinalizer,
    async execute(args, exec) {
      const face = await resolveSessionFace(ctx, exec.agent, exec.signal)
      if (face === null) {
        return { id: '', recorded: false, note: t('提案需要公司角色会话上下文（agent preset + cwd）。', 'A proposal needs a company role session context (agent preset + cwd).') }
      }
      const liveBlock = companyWriteBlockReason()
      if (dataBlocked || liveBlock !== null) {
        const liveBlockEn = liveBlock !== null ? companyWriteBlockReasonEn() ?? undefined : undefined
        const pair = blockedCompanyTextPair(liveBlock ?? blockedReason, '记录提案', 'recording a proposal', liveBlockEn ?? blockedReasonEn)
        return { id: '', recorded: false, note: t(pair.zh, pair.en) }
      }
      const scope = companyScopeOf(face, companyHome)
      if (scope.problem !== undefined) {
        return { id: '', recorded: false, note: t(scope.problem, scope.problemEn ?? scope.problem) }
      }
      if (!ROSTER.has(args.targetRole)) {
        return { id: '', recorded: false, note: t(`目标角色 ${args.targetRole} 不在名册（${CULTIVATION_ROLES.join('/')}）。`, `Target role ${args.targetRole} is not on the roster (${CULTIVATION_ROLES.join('/')}).`) }
      }
      if (args.kind === 'correction' && args.targetRole !== face.role) {
        return { id: '', recorded: false, note: t(`纠正只指向自己的角色（当前会话 = ${face.role}）；给别的角色用 suggestion。`, `A correction targets your own role (this session = ${face.role}); use a suggestion for other roles.`) }
      }
      if (args.kind === 'suggestion' && args.targetRole === face.role) {
        return { id: '', recorded: false, note: t('给自己的角色用 correction；suggestion 指向别的角色。', 'Use correction for your own role; suggestion targets another role.') }
      }
      if (args.kind !== 'correction' && args.kind !== 'suggestion') {
        return { id: '', recorded: false, note: t('kind 只认 correction / suggestion。', 'kind accepts correction or suggestion only.') }
      }
      // 模型入口与人类入口共用同一份目标域校验：空/空白不写盘，回执说真话（BUG-092）。
      const expectation = args.expectation.trim()
      const body = args.body.trim()
      if (expectation === '') return { id: '', recorded: false, note: t('期望行为不能为空（一句话，写清想要的行为）。', 'The expected behavior cannot be empty (one sentence describing what you want).') }
      if (expectation.length > 500) return { id: '', recorded: false, note: t(EXPECTATION_TOO_LONG_ZH, 'The expected behavior is limited to 500 characters; condense it into one sentence.') }
      if (body === '') return { id: '', recorded: false, note: t('正文不能为空（写清做法与证据）。', 'The body cannot be empty (write the practice and its evidence).') }
      if (body.length > 16_000) return { id: '', recorded: false, note: t(BODY_TOO_LONG_ZH, 'The body is limited to 16000 characters; keep the most relevant practice and evidence.') }
      const source = args.source?.trim()
      const draft = {
        kind: args.kind === 'suggestion' ? 'suggestion' as const : 'correction' as const,
        targetRole: args.targetRole,
        proposerRole: face.role,
        proposerKind: 'agent' as const,
        source: source !== undefined && source !== '' ? source : SESSION_SUBMIT_ZH,
        expectation,
        body,
      }
      // 写入前做一次序列化→解析往返：目标域读不回来的形状不落盘，避免 recorded:true 的坏记录。
      if (parseRecord('proposal-preview', recordText(draft)) === null) {
        return { id: '', recorded: false, note: t('记录形状不合法（序列化后无法解析），未写盘。', 'The record shape is invalid (cannot be parsed after serialization); nothing was written.') }
      }
      const recordsDir = join(scope.root, RECORDS_REL)
      const isSignalAborted = (): boolean => (
        Reflect.get(exec, 'signal') as { readonly aborted?: unknown } | undefined
      )?.aborted === true
      if (isSignalAborted()) {
        const reason = (Reflect.get(exec, 'signal') as { readonly reason?: unknown } | undefined)?.reason
        throw (reason instanceof Error ? reason : new Error('cultivation_propose aborted'))
      }
      const fs = fsOf(ctx)
      let id: string
      try {
        id = fs === undefined
          ? storage.writeRecord(recordsDir, draft)
          : await writeRecordViaFs(fs, recordsDir, draft, exec.signal, sandboxPolicyOf(ctx, exec.agent))
      } catch (error) {
        const unsafeNote = unsafeCultivationErrorText(error, t)
        if (unsafeNote !== undefined) {
          return { id: '', recorded: false, note: unsafeNote }
        }
        if (error instanceof CompanyWriteBlockedError) return { id: '', recorded: false, note: redactHostPaths(t(error.message, error.messageEn)) }
        if (isSignalAborted()) throw error
        return { id: '', recorded: false, note: redactHostPaths(writeFailureClause(error, (zh, en) => t(zh, en))) }
      }
      return {
        id,
        recorded: true,
        note: t(
          `已记录培养提案 ${id}（${args.kind === 'correction' ? '纠正' : `建议 → ${roleLabel(args.targetRole)}`}），待目标角色本人用 /cultivation adopt 采纳或 reject 拒绝。`,
          `Recorded cultivation proposal ${id} (${args.kind === 'correction' ? 'correction' : `suggestion → ${args.targetRole}`}); the target role owner can adopt or reject it with /cultivation adopt or reject.`,
        ),
      }
    },
  }))

  // ── /cultivation 命令族（V4/V8：人专用直控面，不经模型；语言切换时重注册，BUG-405）────────
  const handler = cultivationCommandHandler(
    config, storage, ctx, t, companyHome, dataBlocked, blockedReason, roleLabel, resultLabel, blockedReasonEn,
  )
  registerLocalizedCommand(ctx, () => ({
    name: 'cultivation',
    description: t(
      '培养回路：给自己的角色提交纠正、给别的角色提建议、采纳/拒绝/验证/撤回方法（采纳仅目标角色本人）',
      'Cultivation loop: submit corrections for your own role, suggestions for other roles, and adopt/reject/verify/revoke methods (adoption is the target role owner\'s alone)',
    ),
    input: {
      hint: t(
        'enact <角色> <期望行为> [:: <做法>] | correct <期望行为> :: <做法与证据> | suggest <角色> <期望行为> :: <建议> | adopt <id> [as <slug>] | reject <id> :: <理由> | verify <id> <pass|fail> :: <后续相似工作的具体依据> | revoke [--role=<角色>] <slug>',
        'enact <role> <expected behavior> [:: <practice>] | correct <expected behavior> :: <method and evidence> | suggest <role> <expected behavior> :: <suggestion> | adopt <id> [as <slug>] | reject <id> :: <reason> | verify <id> <pass|fail> :: <evidence from later similar work> | revoke [--role=<role>] <slug>',
      ),
    },
    handler,
  }), language)
}
