/**
 * 项目启动策略的注入段（host）。
 *
 * 为什么是 `systemPrompt.section` 而不是 skill：策略必须**每轮可见**，不能等模型按需加载；
 * 且 section 的 `text` 是每次 assembly 求值的 provider（vendor `core/system-prompt` 约定），
 * 所以人改完 `.dsh-company/startup.json` 后，**下一轮**就生效，不必重启。
 *
 * 与手册的关系：手册 order 500 讲「没说就问一句 / 按特征猜」；本段 order 501 紧跟其后，
 * 对**已设**字段显式覆盖那句语义，未设字段保持沉默（= 自动 = 不约束）。
 * 跳过集合与手册一致（support preset 不注入）。
 *
 * wiki 段分三档（A4）：目录在 workspace 内 → 可写（带 ingest 回写纪律）；在 workspace 外 →
 * 只读（沙箱读得到、写不进）；指针失效 → 明说失效并让人先修，**不输出正常查页指引**
 * （否则模型会去 read 一个不存在的目录，再凭记忆编）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import {
  overriddenEntries,
  startupWorkspace,
  type StartupAgentLike,
  type StartupSettings,
  type WikiCheck,
} from '../../lib/startup/startup-settings.ts'
import type { CompanyLanguage, CompanyLanguageState } from '../language/company-language.ts'
import { resolveStartupWorkspace } from './startup-workspace.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'
import { checkWikiPointer, hasSyncableCompanyRoot, readStartupSettingsState } from './startup-store.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'

/** section 名（测试与诊断用）。 */
export const STARTUP_SETTINGS_SECTION = 'company:startup-settings'

/** section 顺序：紧跟手册（500）之后。 */
export const STARTUP_SETTINGS_ORDER = 501

/** 字段 → 给模型的人话标签。 */
const FIELD_LABEL = {
  productType: '产品类型',
  deliveryMode: '交付模式',
  wiki: '参考资料 wiki',
} as const

const FIELD_LABEL_EN = {
  productType: 'Product type',
  deliveryMode: 'Delivery mode',
  wiki: 'Reference wiki',
} as const

/** 字段 → 该字段被给定后要压住的「问/猜」行为（wiki 另有分档规则，见 `wikiRule`）。 */
const FIELD_RULE = {
  productType: '本次一律按这份产品类型包执行；动议 meta.md 没写就以它为准——不要再问用户，也不要按习惯猜。',
  deliveryMode: '本次一律按这个交付模式交付；不要再按 SOW/SLA/驻场特征去猜。',
} as const

const FIELD_RULE_EN = {
  productType: 'Use this product-type pack for the entire session; if meta.md omits it, treat this value as authoritative — do not ask the user again or guess from habit.',
  deliveryMode: 'Deliver under this delivery mode for the entire session; do not guess from SOW/SLA/on-site cues.',
} as const

/**
 * wiki 指针的分档规则（A4）。
 *
 * 三档为什么必须分开：同一个路径，写权限取决于它在不在 workspace 里。含糊成一句
 * 「按 wiki 指引查」会让模型在只读目录上反复尝试写入（失败且浪费轮次），或者在外置盘上
 * 以为自己在维护 wiki。
 * @param check - host 刚算出来的指针检查。
 * @param language - 当前公司工作语言（默认 zh）。
 * @returns 该档的规则句。
 */
export function wikiRule(check: WikiCheck, language: CompanyLanguage = 'zh'): string {
  if (language === 'en') {
    if (!check.ok) {
      const whyEn = check.problem === 'missing'
        ? 'directory does not exist'
        : check.problem === 'not-directory'
          ? 'path is not a directory'
          : 'directory has no index.md'
      return `Warning: this wiki pointer is broken (${whyEn}) — **do not** treat it as a knowledge source or fabricate facts from memory; tell the user the pointer is invalid and ask whether to reset it first.`
    }
    if (check.location === 'inside') {
      return 'Read its index.md before drilling into pages, and grep when unsure. Because the directory is inside the workspace, you may add or update pages under the wiki maintenance protocol (write the page first, then update index.md and log.md); never touch the raw source layer.'
    }
    return 'Read its index.md, then open the specific pages it names; do not glob/grep the external root. Because the directory is outside the workspace, it is **read-only** knowledge (readable, not writable): do not attempt writes or invent facts outside the wiki; propose page additions to the user instead of editing it yourself.'
  }
  if (!check.ok) {
    const why = check.problem === 'missing'
      ? '目录不存在'
      : check.problem === 'not-directory'
        ? '这个路径不是目录'
        : '目录里没有 index.md'
    return `⚠ 这个 wiki 指针已失效（${why}）：**不要**把它当知识来源，也不要凭记忆编；先告诉用户指针失效、问要不要重设。`
  }
  if (check.location === 'inside') {
    return '先读它下面的 index.md 再钻页，不确定就 grep。目录在 workspace 内：可以按 wiki 的维护协议新增/修改页面'
      + '（先写页，再更新 index.md 与 log.md），不要动 raw 来源层。'
  }
  return '先读它下面的 index.md，再打开它点名的具体页面；不要对此外置目录做 glob/grep。目录在 workspace 外、是**只读**知识'
    + '（读得到、写不进）：不要尝试写入，也不要凭记忆编/wiki 之外的内容；需要补页就向用户提议，不自己改。'
}

/**
 * 生成注入正文；全自动（一项未设）返回空串——不占上下文、也不给模型任何约束暗示。
 * @param settings - 当前项目策略。
 * @param wikiCheck - 当前 wiki 指针的检查结果（决定 wiki 段落在哪一档）。
 * @param language - 当前公司工作语言（默认 zh）。
 * @returns 注入文本（可能为空）。
 */
export function startupSettingsText(
  settings: StartupSettings,
  wikiCheck: WikiCheck,
  language: CompanyLanguage = 'zh',
): string {
  const entries = overriddenEntries(settings)
  if (entries.length === 0) return ''
  if (language === 'en') {
    const linesEn = [
      'Project startup settings (configured by the operator for this session; do not ask again or guess from habit):',
    ]
    for (const [field, value] of entries) {
      const ruleEn = field === 'wiki' ? wikiRule(wikiCheck, 'en') : FIELD_RULE_EN[field]
      linesEn.push(`- ${FIELD_LABEL_EN[field]}: ${value}. ${ruleEn}`)
    }
    linesEn.push('These startup bindings apply unless the user explicitly overrides them.')
    return linesEn.join('\n')
  }
  const lines = [
    '本项目的启动策略（已由人指定，整场沿用；不要重新问、不要按习惯猜）：',
  ]
  for (const [field, value] of entries) {
    const rule = field === 'wiki' ? wikiRule(wikiCheck, 'zh') : FIELD_RULE[field]
    lines.push(`- ${FIELD_LABEL[field]}：${value}。${rule}`)
  }
  lines.push('以上是启动绑定；只有用户明确改口，才按新说法。')
  return lines.join('\n')
}

interface AgentLike extends StartupAgentLike {
  readonly ctx: Context
}

/** 注册选项：派生配置 + 可选的新鲜度 watcher。 */
export interface StartupSettingsRegistration {
  /** pack 的 `content/`（首次注册时补一次派生）。 */
  readonly contentDir?: string
  /** 派生选项刷新器（`StartupOptionsWatch`；测试可省）。 */
  readonly watch?: { sync(workspace: string): unknown }
  /** 公司盘可写（lease 到手）；false 时只装只读 section，不写派生/布 watcher（BUG-119）。 */
  readonly writable?: boolean
  /** 公司语言状态（可选；传入时 en 会话输出纯英文策略提示，避免中英夹杂）。 */
  readonly language?: Pick<CompanyLanguageState, 'current'>
}

/**
 * 给公司角色的每个 agent 注册活读 section。
 *
 * 不依赖 boot 的 `hasWorkspace`：boot 没有 workspace 时，之后在会话 cwd 里设的策略也必须生效
 * （BUG-089）。workspace 在每次 assembly 时按 agent 的会话 cwd 重解析（BUG-081）：面板按 Lead
 * 会话读、命令按同一 agent 写，三处消费 `startupWorkspace` 这一个函数。
 * @param ctx - Host 上下文。
 * @param bootWorkspace - host 启动时解析的 workspace（空串 = 没有；只作无 cwd 回退）。
 * @param options - 派生配置与 watcher。
 */
export function registerStartupSettings(
  ctx: Context,
  bootWorkspace: string,
  options: StartupSettingsRegistration = {},
): void {
  injectEachAgent<AgentLike>(ctx, ['systemPrompt'], (scope, agent) => {
    const preset = composedPresetOf(scope) ?? composedPresetOf(agent.ctx)
    // BUG-470：按公司角色白名单放行（未配置 preset 服务的极简测试保留兼容）。
    if (preset !== undefined && !isRoleId(preset)) return
    const agentCwd = startupWorkspace('', agent)
    const hasAnyCwd = agentCwd !== '' || bootWorkspace !== ''
    // 完全没有会话 cwd 且没有启动盘：不装空 section（历史契约）。有 cwd 但不属于任何公司盘时
    // 仍注册 section（文本恒空），但绝不对非公司盘写派生文件（BUG-685）。
    if (!hasAnyCwd) return
    const workspace = resolveStartupWorkspace(bootWorkspace, agent)
    if (workspace !== '') {
      // 首次安装时补一次派生：仅对已有合法公司工作区根的会话目录写 startup-options.json（BUG-532）。
      if (options.writable !== false && hasSyncableCompanyRoot(workspace) && targetWorkspaceWriteBlockReason(workspace) === null) {
        try {
          options.watch?.sync(workspace)
        } catch {
          // intentional-fallback: 派生失败不挡注入；面板会显示「还没检查」
        }
      }
    }
    scope.systemPrompt.section({
      name: STARTUP_SETTINGS_SECTION,
      order: STARTUP_SETTINGS_ORDER,
      // 每次 assembly 重读盘 + 重查指针：改完下一轮生效（与 company:language 同款活读）。
      text: () => {
        const current = resolveStartupWorkspace(bootWorkspace, agent)
        if (current === '') return ''
        const lang = options.language?.current() ?? 'zh'
        const state = readStartupSettingsState(current)
        if (state.problem !== null) {
          if (lang === 'en') {
            return `Warning: startup settings file is unusable (${state.problem}) — falling back to full auto for this turn and ignoring its values; fix .dsh-company/startup.json or reconfigure to restore on the next turn.`
          }
          return `⚠ 项目启动策略文件不可用（${state.problem}）：本次按全自动处理，不采用其中的值；修好 .dsh-company/startup.json 或重新设置后下一轮恢复。`
        }
        return startupSettingsText(state.settings, checkWikiPointer(current, state.settings.wiki), lang)
      },
      interpolate: false,
    })
  })
}
