import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot } from '../../tools/lib/core/repository-layout.mjs'
import { parseCompanyTabCatalog } from '../../tools/lib/probe/company-tab-catalog.mjs'

// 2026-10-20 审计：cdp-probe 的 8 个页签 vs 注册面 9 个（成品缺）；2026-11-12 加「策略」→ 10；Wave S2 收敛为 3 个；W1 进一步收敛为 2 个精炼页签（作战室/档案室）。
// 本 spec 钉注册源形状，live 面由 cdp-probe 从同一份 catalog 驱动；解析失败 = 探针不该静默通过。
describe('company-tab-catalog', () => {
  it('从真实注册源解析出 2 个集成页签（作战室/档案室）', () => {
    const source = readFileSync(join(repositoryRoot, 'packages/company-pack/src/client/tabs/company-tab-registration.ts'), 'utf8')
    const identity = readFileSync(join(repositoryRoot, 'packages/company-pack/src/client/contract/tab-icons.tsx'), 'utf8')
    const copy = readFileSync(join(repositoryRoot, 'packages/company-pack/src/client/locales.ts'), 'utf8')
    const tabs = parseCompanyTabCatalog(source, identity, copy)
    expect(tabs).toHaveLength(2)
    expect(tabs.map(tab => tab.title)).toEqual(['作战室', '档案室'])
    expect(tabs.every(tab => tab.id.startsWith('dsh-company-pack/'))).toBe(true)
  })

  it('格式漂移时返回空（探针 fail-loud，而不是少一个也绿）', () => {
    expect(parseCompanyTabCatalog('id: x, title: y', 'const FACES = {}', '')).toEqual([])
    expect(parseCompanyTabCatalog("id: 'dsh-company-pack/x', kind: 'k', face: 'missing'", 'const FACES = {}', '')).toEqual([])
  })

  it('en 标题从同一份字典派生：2/2 成对，含 War Room / Archives', () => {
    const source = readFileSync(join(repositoryRoot, 'packages/company-pack/src/client/tabs/company-tab-registration.ts'), 'utf8')
    const identity = readFileSync(join(repositoryRoot, 'packages/company-pack/src/client/contract/tab-icons.tsx'), 'utf8')
    const copy = readFileSync(join(repositoryRoot, 'packages/company-pack/src/client/locales.ts'), 'utf8')
    const tabs = parseCompanyTabCatalog(source, identity, copy)
    expect(tabs).toHaveLength(2)
    expect(tabs.map(tab => tab.enTitle)).toEqual(['War Room', 'Archives'])
    expect(tabs.every(tab => tab.enTitle.length > 0)).toBe(true)
  })

  it('缺 en label → 整体为空（探针 fail-loud，不静默落回中文）', () => {
    const source = "id: 'dsh-company-pack/x', kind: 'k', face: 'attention'"
    const identity = "const FACES = {\n  attention: { tone: 'x', glyph: X }\n}"
    const copy = "export const zh = {\n  'tabs.attention.label': '待办',\n}\nexport const en = {\n  'tabs.other.label': 'Other',\n}"
    expect(parseCompanyTabCatalog(source, identity, copy)).toEqual([])
  })
})
