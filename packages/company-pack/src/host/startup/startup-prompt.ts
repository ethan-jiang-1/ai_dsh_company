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
  STARTUP_SETTINGS_ORDER,
  STARTUP_SETTINGS_SECTION,
  startupSettingsText,
  wikiRule,
} from '../../lib/prompt/host-prompt-text.ts'
import { startupWorkspace, type StartupAgentLike } from '../../lib/startup/startup-settings.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { resolveStartupWorkspace } from './startup-workspace.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'
import { checkWikiPointer, hasSyncableCompanyRoot, readStartupSettingsState } from './startup-store.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'

export {
  STARTUP_SETTINGS_ORDER,
  STARTUP_SETTINGS_SECTION,
  startupSettingsText,
  wikiRule,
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
        } catch (error: unknown) {
          // intentional-fallback: 派生失败不挡注入；面板会显示「还没检查」
          console.warn(`[company-pack] startup-prompt watch sync failed: ${String(error)}`)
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
