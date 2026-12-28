/**
 * `/company-settings` 人命令：读写项目启动策略（`.dsh-company/startup.json`）。
 *
 * 为什么要有命令：面板是主入口，但人和 agent 都需要一个无 UI 的出口（排障、脚本、模型自检）；
 * 它同时是 client → host 的**写通道**（浏览器面板经 `remote.commands.execute` 发它）。
 * 读不走命令：每次读都往会话里写 `command/run`，面板一打开就多一个命令条；读走 `workspaceFiles`。
 */
import type { Context } from '@deepseek-ai/cordis'
import { errorMessage } from '../../lib/shared/error-message.ts'
import { blockedCompanyTextPair } from './blocked-text.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'
import { companyWriteBlockReason, companyWriteBlockReasonEn } from '../run-bundle/write-gate.ts'
import { registerLocalizedCommand } from './localized-command.ts'
import { resolveStartupWorkspace } from '../startup/startup-workspace.ts'
import {
  clearStartupSettings,
  isStartupField,
  parseStartupSettings,
  STARTUP_FIELDS,
  type StartupAgentLike,
  type StartupField,
  type StartupSettings,
} from '../../lib/startup/startup-settings.ts'
import {
  checkWikiPointer,
  enumerateStartupOptions,
  readStartupSettingsState,
  refreshStartupOptions,
  writeStartupSettings,
} from '../startup/startup-store.ts'
import { STARTUP_COMMAND_COPY } from '../../lib/startup/startup-command-copy.ts'
import type { WikiProblem } from '../../lib/startup/startup-settings.ts'
import {
  pulseHubFailedPair,
  pulseSingleHostPair,
  pulseSyncWarnPair,
  pulseTableCorruptPair,
  pulseUpdatedPair,
  pulseUsagePair,
} from '../company-node/collaboration-copy.ts'
import { setCompanyPulseOptIn } from '../company-node/hub-pulse-sync.ts'
import type { CompanyHubFetch } from '../company-node/provider.ts'

export type ParsedSettingsCommand =
  | { readonly kind: 'show' }
  | { readonly kind: 'reset' }
  | { readonly kind: 'pulse'; readonly enabled: boolean }
  | { readonly kind: 'set'; readonly field: StartupField; readonly value: string | null }
  // 解析器只给**结构化错误码**；文案在 handler 里按当前语言取（zh/en 都可变）。
  | { readonly kind: 'error'; readonly code: 'usage' | 'unknown-field' | 'pulse-usage'; readonly field?: string }

/**
 * 解析子命令。
 * @param rawInput - 斜杠后的原始输入。
 * @returns 归一化动作；非法输入给用法错误。
 */
export function parseSettingsCommand(rawInput: string): ParsedSettingsCommand {
  const trimmed = rawInput.trim()
  if (trimmed === '') return { kind: 'show' }
  const head = trimmed.split(/\s+/, 1).join('')
  if (head === 'show') return trimmed === 'show' ? { kind: 'show' } : { kind: 'error', code: 'usage' }
  if (head === 'reset') return trimmed === 'reset' ? { kind: 'reset' } : { kind: 'error', code: 'usage' }
  if (head === 'pulse') {
    const rest = trimmed.slice(head.length).trim()
    if (rest === 'on') return { kind: 'pulse', enabled: true }
    if (rest === 'off') return { kind: 'pulse', enabled: false }
    return { kind: 'error', code: 'pulse-usage' }
  }
  if (head !== 'set') return { kind: 'error', code: 'usage' }
  // `set wiki` 的值是**原始剩余字符串**（wiki 可以带连续空格）；不要 split 后再 join 折叠（BUG-084）。
  const rest = trimmed.slice(head.length).trim()
  const matched = /^(\S+)\s+([\s\S]+)$/.exec(rest)
  if (matched === null) return { kind: 'error', code: 'usage' }
  const field = matched.slice(1, 2).join('')
  if (!isStartupField(field)) {
    return { kind: 'error', code: 'unknown-field', field }
  }
  const raw = matched.slice(2, 3).join('').trim()
  // BUG-1051：宿主侧同样拒绝 \r/\n/\0 控制字符穿透 startup.json。
  if (/[\r\n\u0000]/.test(raw)) return { kind: 'error', code: 'usage' }
  // BUG-1240：双引号包住的 auto 是字面目录名（不是清空哨兵）——client 对字面 auto 会发 \"auto\"。
  // 2026-12-28：引号值改为 JSON 字符串编码（对称往返；字面 '"auto"' 不再被剥成 'auto'）。
  let value: string | null
  if (raw === 'auto') value = null
  else if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(raw)
      value = typeof parsed === 'string' ? parsed : raw
    } catch { value = raw }
  } else value = raw
  return { kind: 'set', field, value }
}

export interface SettingsCommandOptions {
  /** host 启动时解析的 workspace（空串 = 没有；只作会话无 cwd 的回退）。 */
  readonly workspace: string
  readonly dataBlocked: boolean
  readonly blockedReason?: string
  readonly blockedReasonEn?: string
  /** pack 的 `content/`（枚举可选项用）。 */
  readonly contentDir?: string
  /** 人可见文案按当前公司语言取（zh 缺省）。 */
  readonly text: (zh: string, en: string) => string
  /**
   * 当前公司语言（可选）。description/hint 在注册时是字符串，vendor 不支持 per-locale provider；
   * 所以语言切换时用 subscribe 重注册（BUG-083）。
   */
  readonly language?: {
    current(): 'zh' | 'en'
    subscribe(listener: () => void): () => void
  }
  /**
   * 写设置后重派生选项文件；生产传 watcher（顺带按新指针布哨），缺省直接写派生文件。
   * 用回调而不是直接 import：spec 不需要真 watcher，host 又能在这里多接一步。
   */
  readonly refreshOptions?: (workspace: string) => void
  readonly hubCollaboration?: {
    readonly hubUrl: string
    readonly hubToken: string
    readonly fetchImpl?: CompanyHubFetch
  }
}

/** 一行「字段 = 值」。 */
function describe(settings: StartupSettings): string {
  return STARTUP_FIELDS
    .map(field => `${field}=${settings[field] ?? 'auto'}`)
    .join(', ')
}

/** 失效原因的人话（zh/en 各一条；A3 要求回执点名具体问题，不能只说「失效」）。 */
function wikiProblemText(problem: WikiProblem, text: (zh: string, en: string) => string): string {
  switch (problem) {
    case 'missing':
      return text('目录不存在', 'directory does not exist')
    case 'not-directory':
      return text('这个路径不是目录', 'path is not a directory')
    case 'no-index':
      return text('目录里没有 index.md', 'directory has no index.md')
  }
}

/** 底层错对象按语言取信息（优先 `messageEn`，避免英文模式漏出中文，BUG-511）。 */
function localizedErrorDetail(error: unknown, lang: 'zh' | 'en'): string {
  if (typeof error === 'object' && error !== null) {
    if (lang === 'en' && 'messageEn' in error && typeof error.messageEn === 'string' && error.messageEn.trim() !== '') {
      return error.messageEn
    }
    if ('message' in error && typeof error.message === 'string') return error.message
  }
  return String(error)
}

const SETTINGS_ACTION_ZH = '设置'

/** 注册 `/company-settings`。 */
export function registerSettingsCommand(ctx: Context, options: SettingsCommandOptions): void {
  const text = options.text
  const langOf = (): 'zh' | 'en' => options.language?.current() ?? (text('zh', 'en') === 'en' ? 'en' : 'zh')
  // 写后重派生：生产传 watcher（顺带布新鲜度哨），spec 缺省直接落派生文件。
  const refresh = options.refreshOptions
    ?? ((workspace: string): void => { refreshStartupOptions(workspace, options.contentDir) })
  const definition = () => ({
    name: 'company-settings',
    description: text(STARTUP_COMMAND_COPY.description.zh, STARTUP_COMMAND_COPY.description.en),
    input: { hint: text(STARTUP_COMMAND_COPY.hint.zh, STARTUP_COMMAND_COPY.hint.en) },
    handler: async ({ rawInput, agent }: { readonly rawInput: string; readonly agent?: StartupAgentLike }) => {
      const lang = langOf()
      // 停写回执也随语言（BUG-338/BUG-510）：结合运行期 lease 与次盘 manifest 状态实时判定（BUG-677）。
      const liveBlock = companyWriteBlockReason()
      const blocked = options.dataBlocked || liveBlock !== null
      const paused = blockedCompanyTextPair(
        liveBlock ?? options.blockedReason,
        SETTINGS_ACTION_ZH,
        'changing settings',
        liveBlock !== null ? (companyWriteBlockReasonEn() ?? undefined) : options.blockedReasonEn,
      )
      const pausedText = (): string => text(paused.zh, paused.en)
      // 会话 cwd 优先：面板按 Lead 会话读，写必须落在同一份（BUG-081）。
      const workspace = resolveStartupWorkspace(options.workspace, agent)
      if (workspace === '') {
        return {
          kind: 'error' as const,
          text: blocked
            ? pausedText()
            : text(STARTUP_COMMAND_COPY.noWorkspace.zh, STARTUP_COMMAND_COPY.noWorkspace.en),
        }
      }
      const parsed = parseSettingsCommand(rawInput)
      if (blocked && parsed.kind !== 'show') {
        return { kind: 'error' as const, text: pausedText() }
      }
      if (parsed.kind === 'error') {
        if (parsed.code === 'pulse-usage') {
          const pair = pulseUsagePair()
          return { kind: 'error' as const, text: text(pair.zh, pair.en) }
        }
        const copy = parsed.code === 'unknown-field'
          ? STARTUP_COMMAND_COPY.unknownField(parsed.field ?? '', STARTUP_FIELDS.join(' / '))
          : STARTUP_COMMAND_COPY.usage
        return { kind: 'error' as const, text: text(copy.zh, copy.en) }
      }
      if (parsed.kind !== 'show') {
        const targetBlock = targetWorkspaceWriteBlockReason(workspace)
        if (targetBlock !== null) {
          const targetPaused = blockedCompanyTextPair(targetBlock.zh, SETTINGS_ACTION_ZH, 'changing settings', targetBlock.en)
          return { kind: 'error' as const, text: text(targetPaused.zh, targetPaused.en) }
        }
      }
      if (parsed.kind === 'pulse') {
        const outcome = await setCompanyPulseOptIn({
          workspace,
          enabled: parsed.enabled,
          ...(options.hubCollaboration === undefined ? {} : {
            hubUrl: options.hubCollaboration.hubUrl,
            hubToken: options.hubCollaboration.hubToken,
            ...(options.hubCollaboration.fetchImpl === undefined ? {} : { fetchImpl: options.hubCollaboration.fetchImpl }),
          }),
        })
        if (!outcome.ok) {
          if (outcome.code === 'hub-failed') {
            const pair = pulseHubFailedPair(outcome.message ?? 'unknown')
            return { kind: 'error' as const, text: text(pair.zh, pair.en) }
          }
          const pair = outcome.code === 'corrupt' ? pulseTableCorruptPair() : pulseSingleHostPair()
          return { kind: 'error' as const, text: text(pair.zh, pair.en) }
        }
        const updated = pulseUpdatedPair(outcome.enabled)
        const warn = outcome.syncWarning !== undefined ? pulseSyncWarnPair(outcome.syncWarning) : undefined
        return {
          kind: 'success' as const,
          text: text(`${updated.zh}${warn?.zh ?? ''}`, `${updated.en}${warn?.en ?? ''}`),
        }
      }

      const currentState = readStartupSettingsState(workspace)
      const current = currentState.settings
      if (parsed.kind === 'show') {
        const available = enumerateStartupOptions(options.contentDir)
        const wikiCheck = checkWikiPointer(workspace, current.wiki)
        const problemNote = currentState.problem === null
          ? ''
          : currentState.problem === 'unsupported'
            ? text(
              '⚠ startup.json schema 高于本包支持；当前按 auto 显示，重新 set 会覆盖。\n',
              'Warning: startup.json schema is newer than this pack supports; showing auto for now, and a new set overwrites it.\n',
            )
            : currentState.problem === 'unsafe'
              ? text(
                '⚠ startup.json 路径不安全（symlink / 目录占坑 / 非普通文件）；当前按 auto 显示，拒绝信任盘上内容。\n',
                'Warning: startup.json path is unsafe (symlink / directory / non-regular file); showing auto without trusting disk contents.\n',
              )
              : text(
                '⚠ startup.json 损坏；当前按 auto 显示，重新 set 会覆盖。\n',
                'Warning: startup.json is corrupt; showing auto for now, and a new set overwrites it.\n',
              )
        const wikiLine = current.wiki === null
          ? text('wiki=auto', 'wiki=auto')
          : wikiCheck.ok
            ? text(`wiki=${current.wiki}（可用；${wikiCheck.location === 'inside' ? '可写' : '只读'}）`,
              `wiki=${current.wiki} (ok; ${wikiCheck.location === 'inside' ? 'writable' : 'read-only'})`)
            : text(`wiki=${current.wiki}（⚠ 失效：${wikiCheck.problem === null ? '未知原因' : wikiProblemText(wikiCheck.problem, text)}）`,
              `wiki=${current.wiki} (invalid: ${wikiCheck.problem === null ? 'unknown' : wikiProblemText(wikiCheck.problem, text)})`)
        return {
          kind: 'success' as const,
          text: text(
            `${problemNote}当前：${describe(current)}\n${wikiLine}\n可选 产品类型：${available.productTypes.join(' / ') || '（无）'}\n可选 交付模式：${available.deliveryModes.join(' / ') || '（无）'}`,
            `${problemNote}Current: ${describe(current)}\n${wikiLine}\nProduct types: ${available.productTypes.join(' / ') || '(none)'}\nDelivery modes: ${available.deliveryModes.join(' / ') || '(none)'}`,
          ),
        }
      }

      if (parsed.kind === 'reset') {
        const next = clearStartupSettings(new Date().toISOString())
        try {
          writeStartupSettings(workspace, next, lang)
        } catch (error) {
          const detail = localizedErrorDetail(error, lang)
          return { kind: 'error' as const, text: text(`恢复自动失败：${detail}`, `Reset to auto failed: ${detail}`) }
        }
        try {
          refresh(workspace)
        } catch (refreshError: unknown) {
          // intentional-fallback: 派生刷新失败不回滚已落盘设置
          console.warn(`[company-pack] settings reset refresh failed: ${errorMessage(refreshError)}`)
        }
        return {
          kind: 'success' as const,
          text: text('已恢复自动（三项全部不约束）；下一轮生效。', 'Reset to auto (no constraints); effective next turn.'),
        }
      }

      // set：先按内容包校验值，未知值 fail-closed 并列出可用项。
      if (parsed.value !== null) {
        const allowed = enumerateStartupOptions(options.contentDir)
        const pool = parsed.field === 'productType'
          ? allowed.productTypes
          : parsed.field === 'deliveryMode' ? allowed.deliveryModes : null
        if (pool !== null && !pool.includes(parsed.value)) {
          return {
            kind: 'error' as const,
            text: text(
              `未知值「${parsed.value}」；可用：${pool.join(' / ') || '（无）'}（用 auto 表示不约束）`,
              `Unknown value "${parsed.value}"; available: ${pool.join(' / ') || '(none)'} (use auto for no constraint)`,
            ),
          }
        }
      }
      const candidate = parseStartupSettings(JSON.stringify({
        ...current,
        [parsed.field]: parsed.value,
        v: 1 as const,
        updatedAt: new Date().toISOString(),
      }))
      if (parsed.field === 'wiki' && parsed.value !== null && candidate.wiki === null) {
        return {
          kind: 'error' as const,
          text: text(
            `无效 wiki 路径占位符「${parsed.value}」；请填真实目录路径（或用 auto 表示不约束）。`,
            `Invalid wiki path placeholder "${parsed.value}"; provide an actual directory path (or use auto).`,
          ),
        }
      }
      try {
        writeStartupSettings(workspace, candidate, lang)
      } catch (error) {
        const detail = localizedErrorDetail(error, lang)
        return { kind: 'error' as const, text: text(`写入 startup.json 失败：${detail}`, `Writing startup.json failed: ${detail}`) }
      }
      try {
        refresh(workspace)
      } catch (refreshError: unknown) {
        // intentional-fallback: 派生刷新失败不回滚已落盘设置
        console.warn(`[company-pack] settings set refresh failed: ${errorMessage(refreshError)}`)
      }
      const writtenValue = candidate[parsed.field]
      // A3：wiki 指针写进去就查一次——失效要说出来，不能等模型去 read 一个空气目录。
      const wikiWarning = parsed.field === 'wiki' && writtenValue !== null
        ? (() => {
          const check = checkWikiPointer(workspace, writtenValue)
          if (check.ok) return ''
          const why = check.problem === null ? '' : `：${wikiProblemText(check.problem, text)}`
          return text(`\n⚠ 这个 wiki 指针暂时不可用${why}；修好目录或 index.md 前，角色会被告知「指针失效」。`,
            `\nWarning: this wiki pointer is not usable${check.problem === null ? '' : `: ${wikiProblemText(check.problem, text)}`}; until the directory and index.md exist, roles are told the pointer is invalid.`)
        })()
        : ''
      return {
        kind: 'success' as const,
        text: text(
          `已设置 ${parsed.field} = ${writtenValue ?? 'auto'}；下一轮生效。${wikiWarning}`,
          `Set ${parsed.field} = ${writtenValue ?? 'auto'}; effective next turn.${wikiWarning}`,
        ),
      }
    },
  })
  registerLocalizedCommand(ctx, definition, options.language)
}
