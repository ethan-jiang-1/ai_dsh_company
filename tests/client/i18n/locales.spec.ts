/**
 * company 字典的形状守卫（Phase A1）。
 *
 * 为什么：typed 注册只能保证「编译期 key 完整」；placeholder 拼错、en 里混中文、
 * 空值这类漂移仍会漏到页面。这里用 keyless 断言把两语言成对与占位符一致钉住。
 */
// 负例留证 2026-11-27：deliverables.footer 恢复裸 `**派生显示**` ⇒ BUG-391 用例红；清除后绿。BUG-391
// 负例留证 2026-12-04：locales 保留 veto / 点「开始」 / 14 个废键或复数缺失 ⇒ BUG-447 用例红；全量清理后绿。BUG-447
import { describe, expect, it } from 'vitest'
import { COMPANY_NS, defaultCompanyT, en, zh, type CompanyKey } from '../../../packages/company-pack/src/client/locales.ts'

const CJK = /[\u3400-\u9fff]/u
const PLACEHOLDER = /\{([a-zA-Z][\w]*)\}/gu

function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map(match => match[1] as string).sort()
}

describe('company locale 字典', () => {
  it('zh 是 key 源；en 的 key 集与 zh 完全一致', () => {
    const zhKeys = Object.keys(zh).sort()
    const enKeys = (Object.keys(en) as CompanyKey[]).sort()
    expect(enKeys).toEqual(zhKeys)
  })

  it('每个 key 的 zh/en 占位符同名同数', () => {
    for (const key of Object.keys(zh) as CompanyKey[]) {
      expect(placeholders(en[key]), `${key} 的 en 占位符`).toEqual(placeholders(zh[key]))
    }
  })

  it('en 不含 CJK；两语言都不为空', () => {
    for (const key of Object.keys(zh) as CompanyKey[]) {
      expect(zh[key].trim(), `${key} zh`).not.toBe('')
      expect(en[key].trim(), `${key} en`).not.toBe('')
      expect(en[key], `${key} en 混入中文`).not.toMatch(CJK)
    }
  })

  it('命名空间是稳定的 company', () => {
    expect(COMPANY_NS).toBe('company')
  })

  it('成品页脚不含裸 Markdown ** 星号（BUG-391）', () => {
    expect(zh['deliverables.footer']).not.toContain('**')
    expect(en['deliverables.footer']).not.toContain('**')
  })

  it('BUG-447：清除 14 个废键、中文 veto/旧黑话、不存在的「开始」按钮与单复数缺口，对齐检查术语', () => {
    const dict = zh as Record<string, string>
    const enDict = en as Record<string, string>
    const removedKeys = [
      'hero.quickLabel',
      'hero.templatesButton',
      'hero.template.prd',
      'hero.template.prdPrompt',
      'hero.template.roleAssess',
      'hero.template.roleAssessPrompt',
      'hero.template.review',
      'hero.template.reviewPrompt',
      'hero.template.brief',
      'hero.template.briefPrompt',
      'hero.template.roleDraft',
      'hero.template.roleDraftPrompt',
      'toast.templateApplied',
      'sessionPulse.ready',
    ]
    for (const key of removedKeys) {
      expect(key in dict, `${key} 应已从 zh 移除`).toBe(false)
      expect(key in enDict, `${key} 应已从 en 移除`).toBe(false)
    }
    expect(zh['signoff.hint']).not.toContain('veto')
    expect(zh['signoff.decision.allowed']).toBe('已同意推进')
    expect(zh['command.scopeHint.tooltip']).not.toContain('开始')
    expect(en['command.scopeHint.tooltip']).not.toMatch(/\bpress Start\b/i)
    expect(zh['hq.strategyEmpty']).toContain('项目工作区')
    expect(en['hq.sessionsHiddenCasualOne']).toBe('1 casual chat hidden')
    expect(en['deliverables.totalSuffixOne']).toBe('deliverable')
    expect(zh['resource.motion.checksHeading']).toBe(zh['dock.checksButton'])
    expect(zh['resource.motion.checkReq']).toBe(zh['dock.action.req'])
    expect(zh['resource.motion.checkDelivery']).toBe(zh['dock.action.delivery'])
  })
})

// 负例留证 2026-12-27：coaching.sceneClipped 写 {{limit}}（translate 只认单层）→ 显示字面量 {6000}，BUG-1250 用例红；改单层并加双大括号守卫后绿。BUG-1250
describe('BUG-1250：占位符不得写双大括号', () => {
  it('BUG-1250：无 {{…}} 残留；defaultCompanyT 把 limit 换成 6000', () => {
    for (const key of Object.keys(zh) as CompanyKey[]) {
      expect(zh[key], `${key} zh 双大括号`).not.toContain('{{')
      expect(en[key], `${key} en 双大括号`).not.toContain('{{')
    }
    const rendered = defaultCompanyT('coaching.sceneClipped', { limit: 6000 })
    expect(rendered).toContain('6000')
    expect(rendered).not.toContain('{6000}')
  })
})
