// 负例留证 2026-12-14：BUG-713 —— policy 示例改回中文字段名 ⇒ canonical 英文键断言红。
/**
 * 公司工作语言 policy（Phase A3）：公司 preset 才注入；文本随语言状态切换。
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  createCompanyLanguageState,
} from '../../../packages/company-pack/src/host/language/company-language.ts'
import {
  LANGUAGE_POLICY_SECTION, languagePolicyText, registerLanguagePolicy,
} from '../../../packages/company-pack/src/host/prompt/language-policy.ts'
import { Context, createRealAgentHarness, emitAgentCreated } from '../../support/cordis-agent-harness.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

async function sectionsFor(preset: string, state = createCompanyLanguageState('zh')) {
  const host = new Context()
  const agentHarness = createRealAgentHarness({ preset })
  disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
  registerLanguagePolicy(host, state)
  emitAgentCreated(host, agentHarness.agent)
  await new Promise((resolve) => { setImmediate(resolve) })
  return [...agentHarness.sections.values()]
}

describe('languagePolicyText', () => {
  it('BUG-713：zh/en 都说清「默认 + 跟随用户 + 字段名不译」且示例只用 canonical 英文键', () => {
    for (const lang of ['zh', 'en'] as const) {
      const policy = languagePolicyText(lang)
      expect(policy).toContain('productType')
      expect(policy).toContain('deliveryMode')
      expect(policy).toContain('numbering')
      // 旧文案把 meta 机器字段举例成中文，照做会让 req/delivery/present 静默跳过（BUG-713）
      expect(policy).not.toContain('产品类型')
      expect(policy).not.toContain('交付模式')
    }
    expect(languagePolicyText('zh')).toContain('简体中文')
    expect(languagePolicyText('zh')).toContain('跟随用户')
    expect(languagePolicyText('en')).toContain('English')
    expect(languagePolicyText('en')).toContain('follow the user')
  })
})

describe('registerLanguagePolicy', () => {
  it('11 个公司 preset（6 角色 + 5 support）都注入；standard 不注入', async () => {
    const presets = [
      'ceo', 'vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo',
      'worker', 'worker-researcher', 'worker-orchestrator',
      'quality-loop-producer', 'quality-loop-verifier',
    ]
    for (const preset of presets) expect(await sectionsFor(preset), preset).toHaveLength(1)
    expect(await sectionsFor('standard')).toHaveLength(0)
  })

  it('section 文本随语言状态 live 切换', async () => {
    const state = createCompanyLanguageState('zh')
    const sections = await sectionsFor('ceo', state)
    expect(sections[0]?.name).toBe(LANGUAGE_POLICY_SECTION)
    const resolveText = (t: string | (() => string) | undefined) => (typeof t === 'function' ? t() : t)
    expect(resolveText(sections[0]?.text)).toContain('简体中文')
    state.set('en')
    expect(resolveText(sections[0]?.text)).toContain('Company working language: English')
  })
})
