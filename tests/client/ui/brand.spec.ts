// 负例留证 2026-11-24：让 parseCompanyIdentity 不检查 yamlScalarOrProblem ⇒ BUG-368 用例红（品牌带引号）。BUG-368
// 负例留证 2026-11-27：applyCompanyIdentityRead 在 !ok / eof=false / 解析失败时不调 resetCompanyIdentity() ⇒ BUG-394 跨工作区切换仍保留旧品牌名称；还原后绿。BUG-394
// 负例留证 2026-12-04：DreamTeamBrandName 无 className/title 且 styles.ts 无单行 ellipsis 规则 ⇒ BUG-472 长 productName 换行撑破侧栏顶栏红；加类与样式后绿。BUG-472
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
// 负例留证 2026-11-23：把 parseCompanyIdentity 的 yamlScalar 改回 (field[2] ?? '').trim() ⇒ BUG-341（出厂 productName: '' 解析成字面量 ''）红；还原 ⇒ 绿。BUG-341
import {
  createCompanyIdentityStore,
  FALLBACK_IDENTITY,
  parseCompanyIdentity,
  type CompanyIdentityStore,
} from '../../../packages/company-pack/src/client/contract/company-identity.ts'
import { readAllClientCss } from '../../support/client-css-sources.ts'
import { DreamTeamBrandName, DreamTeamHeroMark, DreamTeamSidebarMark } from '../../../packages/company-pack/src/client/ui/Brand.tsx'
import brandCss from '../../../packages/company-pack/src/client/ui/Brand.module.css'
import { en, zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { listCompanyFixtureIds, loadCompanyFixture } from '../../support/company-fixture.ts'

/**
 * 侧栏品牌名 = 部署词标（首屏第一笔）。
 *
 * 2026-11-09：品牌不再写死在组件里——从部署身份（`company.md` frontmatter）读 `productName`；
 * 读不到保持出厂词标。本 spec 用两家公司 fixture 跑同一套断言（换公司不改测试）。
 * 证明边界：只证渲染与解析，不证 slot 装配/真实读取（→ client-load-smoke）。
 */
const ids = listCompanyFixtureIds()

const t = ((key: keyof typeof zh) => zh[key]) as CompanyT
const tEn = ((key: keyof typeof en) => en[key]) as CompanyT

let identityStore: CompanyIdentityStore
beforeEach(() => { identityStore = createCompanyIdentityStore() })

describe('Brand', () => {
  it('DreamTeamHeroMark 渲染梦之队 Hero 徽标并纯用 --dsw-alias-* 令牌（W1）', () => {
    const html = renderToStaticMarkup(createElement(DreamTeamHeroMark, { size: 36, className: 'custom', t }))
    expect(html).toContain('data-company-hero-brand')
    expect(html).toContain('data-company-hero-title')
    expect(html).toMatch(/class="[^"]*\bcustom\b[^"]*"/)
    expect(html).toContain('--dsw-alias-brand-primary')
    expect(html).toContain('<svg')
    expect(html).toContain(zh['brand.name'])
    expect(html).not.toContain('探索未至之境')
    expect(html).not.toContain('预览版')
  })

  it('DreamTeamHeroMark 跟随部署身份与中英文切换，且缺省身份/缺省 t 时回退安全', () => {
    const htmlEn = renderToStaticMarkup(createElement(DreamTeamHeroMark, { t: tEn, identityStore }))
    expect(htmlEn).toContain(en['brand.name'])
    expect(htmlEn).not.toContain('Into the Unknown')
    expect(htmlEn).not.toContain('Preview')

    const htmlDefaultT = renderToStaticMarkup(createElement(DreamTeamHeroMark, { size: 34 }))
    expect(htmlDefaultT).toContain(zh['brand.name'])

    identityStore.set({ company: 'Acme Corp', productName: 'Acme Hero', productType: '', timeZone: '' })
    const htmlCustom = renderToStaticMarkup(createElement(DreamTeamHeroMark, { t, identityStore }))
    expect(htmlCustom).toContain('Acme Hero')
  })

  it('DreamTeamSidebarMark 渲染侧栏统一六边形品牌徽标且不复用 hero 探针标记（P1.1）', () => {
    const html = renderToStaticMarkup(createElement(DreamTeamSidebarMark, { size: 24, className: 'rail' }))
    expect(html).toContain('data-company-sidebar-brand')
    expect(html).not.toContain('data-company-hero-brand')
    expect(html).toMatch(/class="[^"]*\brail\b[^"]*"/)
    expect(html).toContain('--dsw-alias-brand-primary')
    expect(html).toContain('<svg')
  })

  it('无部署身份 ⇒ 出厂词标（zh/en 跟随 t）', () => {
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t }))).toContain(zh['brand.name'])
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t: tEn }))).toContain(en['brand.name'])
  })

  it('坏引号的身份文件 ⇒ 整份作废，不出带引号的品牌名（BUG-368）', () => {
    expect(parseCompanyIdentity("---\ncompany: Acme\nproductName: 'Acme AI\n---\n")).toBeNull()
    expect(parseCompanyIdentity("---\ncompany: Acme\nproductName: 'Acme AI' trailing\n---\n")).toBeNull()
  })

  it('身份解析：缺 frontmatter / 缺 company ⇒ 不覆盖出厂词标', () => {
    expect(parseCompanyIdentity(null)).toBeNull()
    expect(parseCompanyIdentity('# 无头\n')).toBeNull()
    expect(parseCompanyIdentity('---\nproductName: Acme\n---\n')).toBeNull()
  })

  // 负例留证 2026-12-23：BUG-1110 —— parseCompanyIdentity 闭合 --- 未锚定行尾，放行 ---corrupt / ----。
  it('BUG-1110：闭合围栏未独立成行（---corrupt / ----）返回 null', () => {
    expect(parseCompanyIdentity('---\ncompany: Acme\n---corrupt\n')).toBeNull()
    expect(parseCompanyIdentity('---\ncompany: Acme\n----\n')).toBeNull()
  })

  it('applyRead：失败/截断（eof=false）/坏文件回落出厂身份；完整且有效才写入（BUG-394）', () => {
    identityStore.set({ company: 'OldCorp', productName: 'NovaCorp', productType: '', timeZone: '' })
    expect(identityStore.applyRead({ ok: false })).toBe(false)
    expect(identityStore.get()).toEqual(FALLBACK_IDENTITY)

    identityStore.set({ company: 'OldCorp', productName: 'NovaCorp', productType: '', timeZone: '' })
    expect(identityStore.applyRead({ ok: true, value: { text: '---\ncompany: X\nproductName: Y\n---\n', eof: false } })).toBe(false)
    expect(identityStore.get()).toEqual(FALLBACK_IDENTITY)

    identityStore.set({ company: 'OldCorp', productName: 'NovaCorp', productType: '', timeZone: '' })
    expect(identityStore.applyRead({ ok: true, value: { text: '# no frontmatter', eof: true } })).toBe(false)
    expect(identityStore.get()).toEqual(FALLBACK_IDENTITY)

    expect(identityStore.applyRead({ ok: true, value: { text: '---\ncompany: X\nproductName: Y\n---\n', eof: true } })).toBe(true)
    expect(identityStore.get().productName).toBe('Y')
  })

  it('双独立 identityStore 实例互不串态（去模块级单例隔离）', () => {
    const storeA = createCompanyIdentityStore()
    const storeB = createCompanyIdentityStore()
    storeA.set({ company: 'Alpha', productName: 'Alpha Brand', productType: '', timeZone: '' })
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t, identityStore: storeA }))).toContain('Alpha Brand')
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t, identityStore: storeB }))).toContain(zh['brand.name'])
  })

  it('BUG-341：出厂 company.md 的 productName: "" / 引号与占位符正确解包，不渲染字面量空引号', () => {
    const factoryText = readFileSync(new URL('../../../packages/company-pack/content/state/company.md', import.meta.url), 'utf8')
    const factoryParsed = parseCompanyIdentity(factoryText)
    expect(factoryParsed?.company).toBe('Dream Team (sample)')
    expect(factoryParsed?.productName).toBe('')
    expect(factoryParsed?.sample).toBe(true)
    identityStore.set(factoryParsed!)
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t, identityStore }))).toContain(zh['brand.name'])
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t: tEn, identityStore }))).toContain(en['brand.name'])

    const quoted = parseCompanyIdentity('---\ncompany: "Acme Corp" # 注释\nproductName: "Acme Brand"\nproductType: \'<your-type>\'\nsample: false\n---\n')
    expect(quoted).toEqual({
      company: 'Acme Corp',
      productName: 'Acme Brand',
      productType: '',
      timeZone: '',
    })
    expect(quoted?.sample).toBeUndefined()
  })

  it('BUG-472：DreamTeamBrandName 带单行省略类名与完整 title，且 global.css 声明 ellipsis 约束', () => {
    const longProduct = 'Beta Super Long Enterprise Workspace Platform Name 2026'
    identityStore.set({ company: 'Beta Corp', productName: longProduct, productType: '', timeZone: '' })
    const html = renderToStaticMarkup(createElement(DreamTeamBrandName, { t, identityStore }))
    expect(brandCss['wk-sidebar-brand-name']).toBeTruthy()
    expect(html).toContain(`class="${brandCss['wk-sidebar-brand-name']}"`)
    expect(html).toContain(`title="${longProduct}"`)
    const css = readAllClientCss()
    expect(css).toContain('.wk-sidebar-brand-name')
    expect(css).toMatch(/\.wk-sidebar-brand-name\s*\{[^}]*text-overflow:\s*ellipsis/s)
    expect(css).toMatch(/\.wk-sidebar-brand-name\s*\{[^}]*white-space:\s*nowrap/s)
    expect(css).toContain("[data-slot='sidebar.brand.name']")
  })

  // 负例留证 2026-12-07：BUG-592 —— parseCompanyIdentity 仅认 YAML `---` frontmatter ⇒ 旧版中文键值对 company.md 返回 null 导致身份仓退回空身份且 Day 0
  // 软提示永远不亮；本用例红；兼容旧版中文键值对后绿。
  it('BUG-592：parseCompanyIdentity 兼容旧版中文键值对 company.md 并保留坏引号 fail-closed', () => {
    const legacy = [
      '# 公司身份（部署配置——出厂样例）',
      '',
      '公司名: 梦之队（样例）',
      '产品名: DSH 梦之队',
      '样例: true',
    ].join('\n')
    expect(parseCompanyIdentity(legacy)).toEqual({
      company: '梦之队（样例）',
      productName: 'DSH 梦之队',
      productType: '',
      timeZone: '',
      sample: true,
    })
    expect(parseCompanyIdentity('公司名: \'未闭合引号\n')).toBeNull()
  })

  // 负例留证 2026-12-07：BUG-608 —— Brand.tsx 无条件输出出厂样例中文 productName 时非中文语言泄漏「DSH 梦之队」红；识别未定制样例退回 t('brand.name') 后绿。
  it('BUG-608：出厂样例默认中文品牌（sample: true, productName: DSH 梦之队）在非中文语言下退回字典，自定义品牌或非样例原样保留', () => {
    identityStore.set({
      company: '梦之队（样例）',
      productName: 'DSH 梦之队',
      productType: 'business-software',
      timeZone: 'Asia/Shanghai',
      sample: true,
    })
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t: tEn, identityStore }))).toContain(en['brand.name'])
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t: tEn, identityStore }))).not.toContain('DSH 梦之队')
    expect(renderToStaticMarkup(createElement(DreamTeamHeroMark, { t: tEn, identityStore }))).toContain(en['brand.name'])
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t, identityStore }))).toContain(zh['brand.name'])

    // 非样例盘的中文定制名必须保留
    identityStore.set({
      company: '星辰科技',
      productName: '星辰工作台',
      productType: 'business-software',
      timeZone: 'Asia/Shanghai',
    })
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t: tEn, identityStore }))).toContain('星辰工作台')
  })
})

describe.each(ids)('品牌跟随部署身份：%s', (id) => {
  const fixture = loadCompanyFixture(id)

  it('从 identity.md 解析 productName 并渲染', () => {
    const text = readFileSync(join(fixture.dir, 'identity.md'), 'utf8')
    const parsed = parseCompanyIdentity(text)
    expect(parsed, 'fixture identity 解析失败').not.toBeNull()
    expect(parsed?.company).toBe(fixture.identity['company'])
    identityStore.set(parsed!)
    expect(renderToStaticMarkup(createElement(DreamTeamBrandName, { t, identityStore }))).toContain(fixture.identity['productName'] as string)
    const heroHtml = renderToStaticMarkup(createElement(DreamTeamHeroMark, { t, identityStore }))
    expect(heroHtml).toContain('data-company-hero-title')
    expect(heroHtml).toContain(fixture.identity['productName'] as string)
    expect(heroHtml).not.toContain('探索未至之境')
    expect(heroHtml).not.toContain('预览版')
  })
})

// 负例留证 2026-12-24：company:Acme（无空格）/缩进键返回 null；client strictScalar 与 host 宽松对坏引号结论相反 → BUG-1153 / BUG-1154 修复前红，修复后绿。
describe('BUG-1153 / BUG-1154 company identity and charter consistency', () => {
  it('BUG-1153：company:Acme 与缩进键下 client 身份与 host 品牌解析一致给出 company', async () => {
    const { parseCompanyCharter } = await import('../../../packages/company-pack/src/lib/company/charter-docs.ts')
    for (const text of [
      '---\ncompany:Acme\nproductType: business-software\n---\n',
      '---\n  company: Acme\n  productType: business-software\n---\n',
    ]) {
      const identity = parseCompanyIdentity(text)
      const charter = parseCompanyCharter(text)
      expect(identity, `client identity 不应因键空白形状丢整份身份：${JSON.stringify(text)}`).not.toBeNull()
      expect(charter).not.toBeNull()
      expect(identity!.company).toBe('Acme')
      expect(charter!.company).toBe('Acme')
      expect(identity!.productType).toBe('business-software')
      expect(charter!.productType).toBe('business-software')
    }
  })

  it('BUG-1154：company 有效但无关字段坏引号时 client 与 host 给出一致结论；company 本身坏引号两侧都不出带引号品牌', async () => {
    const { parseCompanyCharter } = await import('../../../packages/company-pack/src/lib/company/charter-docs.ts')
    for (const unrelatedBad of [
      '---\ncompany: Acme\nproductType: "unclosed\n---\n',
      '---\ncompany: Acme\nproductName: \'Acme AI\' trailing\n---\n',
    ]) {
      const ci = parseCompanyIdentity(unrelatedBad)
      const ch = parseCompanyCharter(unrelatedBad)
      expect(ci).toBeNull()
      expect(ch).toBeNull()
    }

    const companyBad = '---\ncompany: "AcmeUnclosed\nproductType: bad\n---\n'
    const ciBad = parseCompanyIdentity(companyBad)
    expect(ciBad?.company.includes('"') ?? false).toBe(false)
    const chBad = parseCompanyCharter(companyBad)
    expect(chBad?.company.includes('"') ?? false).toBe(false)
  })
})

// 负例留证 2026-12-25：loose 信封首键无空格冒号坏引号返回 present:false/invalid:true，identity 漏检 invalid 回退 legacy → F4-B1 修复前两侧分裂，修复后同判 null。
describe('F4-B1 invalid scalar consistency on loose envelope', () => {
  it('F4-B1：首键坏引号且无冒号空格时 parseCompanyIdentity 与 parseCompanyCharter 同为 null', async () => {
    const { parseCompanyCharter } = await import('../../../packages/company-pack/src/lib/company/charter-docs.ts')
    for (const text of [
      '---\nlayer:"bad\ncompany: Real\n---\n',
      '---\nfoo:"bad\ncompany: Real\n---\n',
      '---\nlayer: "bad\ncompany: Real\n---\n',
    ]) {
      expect(parseCompanyIdentity(text), text).toBeNull()
      expect(parseCompanyCharter(text), text).toBeNull()
    }
    // frontmatter 与正文不混源：两侧对同一份 frontmatter 字段结论一致
    const mixed = '---\nproductType: business-software\n---\ncompany: BodyCo\n'
    expect(parseCompanyIdentity(mixed)).toBeNull()
    expect(parseCompanyCharter(mixed)?.company).toBe('')
    expect(parseCompanyCharter(mixed)?.productType).toBe('business-software')
  })
})
