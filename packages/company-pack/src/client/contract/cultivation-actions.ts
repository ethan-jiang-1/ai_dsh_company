/**
 * 培养人侧动作面（2026-10-17 培养 GUI 卡 S1）：面板按钮与创作表单**唯一**的发命令出口。
 *
 * 三件事：
 * ① 命令线构造——与人手敲逐字一致的 `/cultivation …`（采纳/拒绝/验证/撤回/纠正/建议）；
 * ② host 结果折算——host 的回执与错误**原话上行**，不吞成"点了没反应"（UX 卡第一号风险）；
 * ③ 文案表住 `client/locales.zh.ts` / `locales.en.ts` 的 `cultivationCopyZh/En`；语言 Context 与选择器见 `./cultivation-language.ts`。
 *
 * 通道 = 平台原生 `remote.commands.execute`（机制核证见推敲卡：host 一律记 `source: { kind: 'user' }`，
 * 角色闸在 host；客户端隐藏按钮只是 UX，不当授权）。命令面缺席 / 远程报错 / 抛错一律折成
 * 「改用命令行」的**明说**——不装作成功（不可达 ≠ 0 的老口径）。
 *
 * 校验分工：host 发下来的记录 id 与方法 slug 视为可信（它们经读模型解析、形状已验），
 * 只有**人写的自由文本**（期望行为 / 正文 / 拒绝理由）在这里校验——期望句不得含 `::`，
 * 因为 host 按**第一个** `::` 切期望与正文。
 *
 * keyless 判据 = `tests/client/cultivation/cultivation-actions.spec.ts`；真机制（真命令、真落盘）= browser-visual 探针。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  encodeCultivationCommand,
  isSafeCultivationToken,
  parseEnactedSlug,
  type CultivationCodecErrorCode,
} from '../../lib/commands/cultivation-command-codec.ts'
import { CULTIVATION_ROLES, WORK_TEXT_LIMIT } from '../../lib/cultivation/cultivation.ts'

export { parseEnactedSlug }
import {
  cultivationCopyFor,
  type CultivationCopyTable,
  type CultivationLanguage,
} from './cultivation-language.ts'

export {
  CultivationLanguageContext,
  cultivationClauseSeparator,
  cultivationCopyFor,
  cultivationListSeparator,
  cultivationTimeLabel,
  formatCultivationReadReason,
  useCultivationLanguage,
  type CultivationCopyTable,
  type CultivationLanguage,
} from './cultivation-language.ts'

export type DraftProblemCode =
  | 'expectationEmpty'
  | 'expectationTooLong'
  | 'expectationSeparator'
  | 'workEmpty'
  | 'workTooLong'
  | 'bodyEmpty'
  | 'bodyTooLong'
  | 'contextTokenInvalid'
  | 'roleUnknown'
  | 'roleSelf'
  | 'reason'
  | 'unsafeIdentifier'

export interface DraftProblem {
  readonly field: 'expectation' | 'body' | 'reason' | 'role'
  readonly message: string
  readonly code?: DraftProblemCode
}

const DRAFT_PROBLEM_KEYS: Readonly<Record<DraftProblemCode, keyof CultivationCopyTable>> = {
  expectationEmpty: 'problemExpectationEmpty',
  expectationTooLong: 'problemExpectationTooLong',
  expectationSeparator: 'problemExpectationSeparator',
  workEmpty: 'problemWorkEmpty',
  workTooLong: 'problemWorkTooLong',
  bodyEmpty: 'problemBodyEmpty',
  bodyTooLong: 'problemBodyTooLong',
  contextTokenInvalid: 'problemContextTokenInvalid',
  roleUnknown: 'problemRoleUnknown',
  roleSelf: 'problemRoleSelf',
  reason: 'problemReason',
  unsafeIdentifier: 'problemUnsafeIdentifier',
}

/** 渲染期按指定培养语言解析校验错误，避免热切语言后滞留旧语文案（BUG-397）。 */
export function resolveDraftProblem(problem: DraftProblem, language: CultivationLanguage = 'zh'): string {
  if (problem.code === undefined) return problem.message
  const key = DRAFT_PROBLEM_KEYS[problem.code]
  return String(cultivationCopyFor(language)[key])
}

/** 线构造结果：可发或不可发（不可发必须带一句可读的原因）。 */
export type DraftResult =
  | { readonly ok: true; readonly line: string }
  | { readonly ok: false; readonly problem: DraftProblem }

/** 命令返回面里的结果最小结构（vendor `CommandResult`）。 */
export interface CommandOutcomeLike {
  readonly kind: 'success' | 'error'
  readonly text?: string
}

/**
 * 命令远程面的最小结构（本包惯例：局部声明，不为一个字段引整包类型图）。
 * 第三参数用 `never[]`：调用方一律传空附件，同时让真实生成面可赋给它。
 */
export interface CommandsRemoteFace {
  execute(
    sessionId: SessionId,
    line: string,
    submittedAttachments: readonly never[],
    signal?: AbortSignal,
  ): Promise<
    | { readonly ok: true; readonly value: { readonly result: CommandOutcomeLike } | undefined }
    | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } }
  >
}

/**
 * 动作成功后广播的窗口事件名（常量单一事实）：同页可能同时开着**多个培养面板实例**
 * （侧栏页签 + 公司页第四子页 + 浮窗），各自 30s 轮询 ⇒ 一端改完另一端最多 30s 才同步（S13 实测）。
 * 广播让兄弟实例**秒级**重读；名字带包前缀，避免与平台事件撞。
 */
export const CULTIVATION_CHANGED_EVENT = 'dsh-company-pack/cultivation-changed'

/** 面板等命令面的上限（超过即取消并告人；断连时不设上限 = 按钮永久「处理中…」）。 */
export const DEFAULT_ACTION_TIMEOUT_MS = 20_000

/** 一次动作的结果：`ok` 只表示 host 判成功；`text` 一律给可读句子（成功回执或失败原因）。 */
export interface ActionOutcome {
  readonly ok: boolean
  readonly text: string
}

/** 面板动作面（一个会话一份）。 */
export interface CultivationActions {
  /** 发一条培养命令；永不抛——失败折成 `ok: false` + 原因。 */
  readonly run: (line: string) => Promise<ActionOutcome>
}

/** 按会话取动作面（容器渲染时以 `props.sessionId` 取；注册处给的是这个工厂）。 */
export type CultivationActionsFactory = (sessionId: SessionId) => CultivationActions

const CODEC_PROBLEM_MAP: Partial<Record<CultivationCodecErrorCode, { readonly field: DraftProblem['field']; readonly code: DraftProblemCode }>> = {
  'expectation-empty': { field: 'expectation', code: 'expectationEmpty' },
  'expectation-too-long': { field: 'expectation', code: 'expectationTooLong' },
  'expectation-separator': { field: 'expectation', code: 'expectationSeparator' },
  'work-empty': { field: 'body', code: 'workEmpty' },
  'work-too-long': { field: 'body', code: 'workTooLong' },
  'body-empty': { field: 'body', code: 'bodyEmpty' },
  'body-too-long': { field: 'body', code: 'bodyTooLong' },
  'context-invalid': { field: 'body', code: 'contextTokenInvalid' },
  'unknown-role': { field: 'role', code: 'roleUnknown' },
  'reason-empty': { field: 'reason', code: 'reason' },
  'unsafe-token': { field: 'reason', code: 'unsafeIdentifier' },
  'invalid-slug': { field: 'reason', code: 'unsafeIdentifier' },
}

function mapCodecError(code: CultivationCodecErrorCode, language: CultivationLanguage): DraftResult {
  const mapped = CODEC_PROBLEM_MAP[code] ?? { field: 'reason' as const, code: 'unsafeIdentifier' as const }
  const message = String(cultivationCopyFor(language)[DRAFT_PROBLEM_KEYS[mapped.code]])
  return { ok: false, problem: { field: mapped.field, message, code: mapped.code } }
}

const CODEC_OPTS = { roles: CULTIVATION_ROLES, workLimit: WORK_TEXT_LIMIT } as const

function encodeRoleScoped(
  role: string | undefined,
  language: CultivationLanguage,
  build: (trimmedRole: string | undefined) => Parameters<typeof encodeCultivationCommand>[0],
): DraftResult {
  const roleTrimmed = typeof role === 'string' && role.trim() !== '' ? role.trim() : undefined
  if (roleTrimmed !== undefined && !isSafeCultivationToken(roleTrimmed)) {
    return mapCodecError('unsafe-token', language)
  }
  const res = encodeCultivationCommand(build(roleTrimmed), CODEC_OPTS)
  return res.ok ? res : mapCodecError(res.code, language)
}

/** `adopt [--role=<角色>] <记录id>`：id 由读模型发下，可信；脏 id/role 返回 DraftResult 失败（BUG-1165）。 */
export function adoptLine(id: string, language: CultivationLanguage = 'zh', role?: string): DraftResult {
  return encodeRoleScoped(role, language, trimmedRole => ({
    sub: 'adopt',
    id,
    ...(trimmedRole === undefined ? {} : { role: trimmedRole }),
  }))
}

/** `reject [--role=<角色>] <记录id> :: <理由>`：理由非空且压成一行。 */
export function rejectLine(id: string, reason: string, language: CultivationLanguage = 'zh', role?: string): DraftResult {
  return encodeRoleScoped(role, language, trimmedRole => ({
    sub: 'reject',
    id,
    reason,
    ...(trimmedRole === undefined ? {} : { role: trimmedRole }),
  }))
}

/** `share [--role=<角色>] <记录id> <on|off>`：控制是否将已采纳规矩的标题公开到 `kb/<role>/interface.md`。 */
export function shareLine(id: string, publicTitle: boolean, language: CultivationLanguage = 'zh', role?: string): DraftResult {
  return encodeRoleScoped(role, language, trimmedRole => ({
    sub: 'share',
    id,
    publicTitle,
    ...(trimmedRole === undefined ? {} : { role: trimmedRole }),
  }))
}

/** `duty-correct <值班会话id> :: <更正说明>`：仅发送非唤醒更正通知。 */
export function dutyCorrectLine(dutySessionId: string, correction: string, language: CultivationLanguage = 'zh'): DraftResult {
  const res = encodeCultivationCommand({ sub: 'duty-correct', dutySessionId, correction }, CODEC_OPTS)
  return res.ok ? res : mapCodecError(res.code, language)
}

/** `verify [--role=<角色>] <记录id> pass|fail [:: <依据>]`。 */
export function verifyLine(
  id: string,
  outcome: 'pass' | 'fail',
  evidence?: string,
  role?: string,
  language: CultivationLanguage = 'zh',
): DraftResult {
  const roleTrimmed = typeof role === 'string' && role.trim() !== '' ? role.trim() : undefined
  if (roleTrimmed !== undefined && !isSafeCultivationToken(roleTrimmed)) {
    return mapCodecError('unsafe-token', language)
  }
  const res = encodeCultivationCommand({
    sub: 'verify',
    id,
    outcome,
    ...(evidence === undefined ? {} : { evidence }),
    ...(roleTrimmed === undefined ? {} : { role: roleTrimmed }),
  })
  return res.ok ? res : mapCodecError(res.code, language)
}

/** `revoke [--role=<角色>] <方法slug>`：slug 由采纳/直立回执发下，可信。 */
export function revokeLine(slug: string, role?: string, language: CultivationLanguage = 'zh'): DraftResult {
  const roleTrimmed = typeof role === 'string' && role.trim() !== '' ? role.trim() : undefined
  if (roleTrimmed !== undefined && !isSafeCultivationToken(roleTrimmed)) {
    return mapCodecError('unsafe-token', language)
  }
  const res = encodeCultivationCommand({
    sub: 'revoke',
    slug,
    ...(roleTrimmed === undefined ? {} : { role: roleTrimmed }),
  })
  return res.ok ? res : mapCodecError(res.code, language)
}

/**
 * V6.5 Slice 4 · `enact <角色> [--context=…] [--work=…] <期望行为> [:: <正文>]`：
 * 单人董事长人侧一句话直立规矩给任意 6 高管（可选正文省略时 host 以期望句作正文）。
 */
export function enactLine(
  targetRole: string,
  expectation: string,
  body = '',
  contextToken?: string,
  work?: string,
  language: CultivationLanguage = 'zh',
): DraftResult {
  const res = encodeCultivationCommand({
    sub: 'enact',
    targetRole,
    expectation,
    body,
    ...(contextToken === undefined ? {} : { contextToken }),
    ...(work === undefined ? {} : { work }),
  }, CODEC_OPTS)
  return res.ok ? res : mapCodecError(res.code, language)
}

/** `correct [--context=…] [--work=…] <期望行为> :: <正文>`（正文保真多行；期望句不得含 `::`）。 */
export function correctLine(
  expectation: string,
  body: string,
  contextToken?: string,
  work?: string,
  language: CultivationLanguage = 'zh',
): DraftResult {
  const res = encodeCultivationCommand({
    sub: 'correct',
    expectation,
    body,
    ...(contextToken === undefined ? {} : { contextToken }),
    ...(work === undefined ? {} : { work }),
  }, CODEC_OPTS)
  return res.ok ? res : mapCodecError(res.code, language)
}

/**
 * `suggest <角色> [--context=…] [--work=…] <期望行为> :: <正文>`。
 * @param targetRole - 建议指向的角色（须在名册）。
 * @param expectation - 期望行为一句话。
 * @param body - 建议与证据正文。
 * @param ownRole - 当前会话角色；给了就挡住"建议指向自己"（host 也会拒，这里先给人话）。
 */
export function suggestLine(
  targetRole: string,
  expectation: string,
  body: string,
  ownRole?: string,
  contextToken?: string,
  work?: string,
  language: CultivationLanguage = 'zh',
): DraftResult {
  const copy = cultivationCopyFor(language)
  if (!(CULTIVATION_ROLES as readonly string[]).includes(targetRole)) {
    return { ok: false, problem: { field: 'role', message: copy.problemRoleUnknown, code: 'roleUnknown' } }
  }
  if (ownRole !== undefined && ownRole === targetRole) {
    return { ok: false, problem: { field: 'role', message: copy.problemRoleSelf, code: 'roleSelf' } }
  }
  const res = encodeCultivationCommand({
    sub: 'suggest',
    targetRole,
    expectation,
    body,
    ...(contextToken === undefined ? {} : { contextToken }),
    ...(work === undefined ? {} : { work }),
  }, CODEC_OPTS)
  return res.ok ? res : mapCodecError(res.code, language)
}

/** 抛出来的东西折成一句可读原因（不信任 toString：照 vendor `renderThrown` 的手法）。 */
export function renderThrown(value: unknown, language: CultivationLanguage = 'zh'): string {
  try {
    return String(value)
  } catch (error: unknown) {
    // intentional-fallback: String(value) 抛错（Poisoned toString）时退回安全占位。
    if (!(error instanceof TypeError)) {
      console.warn('[company] cultivation renderThrown caught unexpected error')
    }
    return cultivationCopyFor(language).unreadableThrown
  }
}

/**
 * 造一个会话的动作面。
 * @param face - 命令远程面（`remote.commands`）；缺席 = 命令面不可用（面板只读降级）。
 * @param sessionId - 命令作用会话（= 面板所在会话；角色闸在 host）。
 * @returns 动作面（`run` 永不抛）。
 */
export function makeCultivationActions(
  face: CommandsRemoteFace | undefined,
  sessionId: SessionId,
  options: { readonly timeoutMs?: number; readonly language?: (() => CultivationLanguage) | undefined } = {},
): CultivationActions {
  const timeoutMs = options.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS
  const currentLang = (): CultivationLanguage => options.language?.() ?? 'zh'
  return {
    async run(line: string): Promise<ActionOutcome> {
      const copy = cultivationCopyFor(currentLang())
      if (face === undefined) return { ok: false, text: copy.unavailable }
      let result: Awaited<ReturnType<CommandsRemoteFace['execute']>>
      // 断连时命令面可能**既不 resolve 也不 reject**（实测）⇒ 超时即取消：面板永远能自己收口。
      const controller = new AbortController()
      let timer: ReturnType<typeof setTimeout> | undefined
      // ⚠ 不能只 abort 就指望对方 reject：实测**命令面可以既不 settle 也不理 signal**。
      //   所以自己抢一个 race 的拒绝边（abort 只是尽力而为的取消）。
      const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort()
          reject(new Error('command face did not answer before the panel deadline'))
        }, timeoutMs)
      })
      try {
        result = await Promise.race([face.execute(sessionId, line, [], controller.signal), deadline])
      } catch (error) {
        const lang = currentLang()
        const errCopy = cultivationCopyFor(lang)
        return {
          ok: false,
          text: controller.signal.aborted
            ? errCopy.timedOut(Math.round(timeoutMs / 1000))
            : errCopy.unreachable(renderThrown(error, lang)),
        }
      } finally {
        if (timer !== undefined) clearTimeout(timer)
      }
      const postCopy = cultivationCopyFor(currentLang())
      if (!result.ok) return { ok: false, text: postCopy.remoteFailed(result.error.code, result.error.message) }
      if (result.value === undefined) return { ok: false, text: postCopy.unmatched }
      const { kind, text } = result.value.result
      const readable = text === undefined || text === '' ? postCopy.done : text
      const outcome = { ok: kind === 'success', text: readable }
      // 成功才广播（失败没有状态变化可同步；广播本身也只在浏览器里——SSR/测试环境没有 window 就跳过）
      if (outcome.ok && typeof window !== 'undefined') {
        window.dispatchEvent(new Event(CULTIVATION_CHANGED_EVENT))
      }
      return outcome
    },
  }
}
