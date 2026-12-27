/**
 * 公司工作语言 policy（Phase A3）。
 *
 * 为什么不是 persona：`dsh-persona` 的 prefix 在 mount 时静态，不能 live 切；`systemPrompt.section`
 * 的 text 每次 assembly 求值，适合放“这一轮用什么语言工作”。persona 的英文版是 Phase B。
 *
 * 为什么不是 skill：policy 必须每轮可见，不能等模型按需加载；它很短，常驻成本可控。
 * 只给公司 preset（6 角色 + 5 support）注入；standard/其他组合不受影响。
 */
import type { Context } from '@deepseek-ai/cordis'
import { NON_ROLE_PRESETS } from '../../lib/delegation/delegation-surface.ts'
import { PRESET_KEYS } from '../../lib/presence/presence-status.ts'
import { LANGUAGE_POLICY_SECTION, languagePolicyText } from '../../lib/prompt/host-prompt-text.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'
import { composedPresetOf } from './handbook.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'

export { LANGUAGE_POLICY_SECTION, languagePolicyText }

/** 接受公司语言 policy 的 preset：6 角色 + 5 support（worker/quality-loop）。 */
export const COMPANY_POLICY_PRESETS: ReadonlySet<string> = new Set([...PRESET_KEYS, ...NON_ROLE_PRESETS])

interface AgentLike {
  readonly ctx: Context
}

/**
 * 给公司 preset 的每个 agent 注册动态 `company:language` section。
 * @param ctx - Host 上下文。
 * @param language - 语言状态。
 */
export function registerLanguagePolicy(ctx: Context, language: CompanyLanguageState): void {
  injectEachAgent<AgentLike>(ctx, ['systemPrompt'], (scope, agent) => {
    const preset = composedPresetOf(scope) ?? composedPresetOf(agent.ctx)
    if (preset === undefined || !COMPANY_POLICY_PRESETS.has(preset)) return
    scope.systemPrompt.section({
      name: LANGUAGE_POLICY_SECTION,
      order: 1,
      text: () => languagePolicyText(language.current()),
      interpolate: false,
    })
  })
}
