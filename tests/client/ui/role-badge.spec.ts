/** 角色标记（角色身份 UX · B 段，keyless：纯读函数 + 静态渲染形状 + 座位标记形状）。 */
// 负例留证 2026-12-04：RoleBadge 在 initiative/delivered 阶段早于非 CEO 分支返回或缺少 role="img" ⇒ BUG-440 / BUG-445 用例红；合并阶段属性并全分支补齐 role="img" 后绿。
// BUG-440 / BUG-445
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ROLE_MARK, ROLE_SHORT, RoleBadge, readPresetOf, sessionTitleOf } from '../../../packages/company-pack/src/client/contract/RoleBadge.tsx'
import { deriveCompanySessionStage, readCompanyPulse } from '../../../packages/company-pack/src/client/contract/workspace-text.ts'
import { en, zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'

const ROOT = resolve('.')

const SID = 'session-1111-2222' as Parameters<typeof readPresetOf>[1]
const t = ((key: keyof typeof zh) => zh[key]) as CompanyT
const tEn = ((key: keyof typeof en) => en[key]) as CompanyT

/** 造一个最小快照源（ObservableSnapshot 形状）。 */
const sourceOf = (values: Record<string, unknown> | undefined) => ({
  getSnapshot: () => ({ projectionsBySession: { [SID]: values === undefined ? undefined : { values } } }),
  subscribe: () => () => {},
})

describe('readPresetOf（上游 agentPreset 投影的读法）', () => {
  it('字符串值 ⇒ 原样返回', () => {
    expect(readPresetOf(sourceOf({ agentPreset: 'cfo' }), SID)).toBe('cfo')
  })
  it('空串 / 缺席 / 非字符串 ⇒ null（优雅降级的判据）', () => {
    expect(readPresetOf(sourceOf({ agentPreset: '' }), SID)).toBeNull()
    expect(readPresetOf(sourceOf({}), SID)).toBeNull()
    expect(readPresetOf(sourceOf({ agentPreset: 42 }), SID)).toBeNull()
    expect(readPresetOf(sourceOf(undefined), SID)).toBeNull()
  })
})

describe('sessionTitleOf（会话行标题的防御性双读）', () => {
  it('displayTitle 优先，title 兜底，都没有 ⇒ undefined', () => {
    expect(sessionTitleOf({ displayTitle: '甲', title: '乙' })).toBe('甲')
    expect(sessionTitleOf({ title: '乙' })).toBe('乙')
    expect(sessionTitleOf({ displayTitle: '', title: '乙' })).toBe('乙')
    expect(sessionTitleOf({})).toBeUndefined()
  })
})

describe('ROLE_SHORT（角色 → 全称缩写）', () => {
  it('六角色齐全；非公司 preset 不在表内（⇒ 不渲染）', () => {
    expect(ROLE_SHORT.ceo).toBe('CEO')
    expect(ROLE_SHORT.cfo).toBe('CFO')
    expect(ROLE_SHORT.coo).toBe('COO')
    expect(ROLE_SHORT['vp-eng']).toBe('VPE')
    expect(ROLE_SHORT['vp-sales']).toBe('VPS')
    expect(ROLE_SHORT.cmo).toBe('CMO')
    expect(ROLE_SHORT.standard).toBeUndefined()
  })
})

describe('ROLE_MARK（座位标记字母；16px 格里放得下）', () => {
  it('与 ROLE_SHORT 同键（两张表不许漂）：六角色齐全、非公司 preset 不在表内', () => {
    expect(Object.keys(ROLE_MARK).sort()).toEqual(Object.keys(ROLE_SHORT).sort())
    expect(ROLE_MARK.cmo).toBe('M')
  })
  it('每个标记都是单字母且互不相同（三字缩写 32.45px 塞不进 16px 座位——见 styles.ts 注释）', () => {
    const marks = Object.values(ROLE_MARK)
    expect(marks.every(mark => mark.length === 1)).toBe(true)
    expect(new Set(marks).size).toBe(marks.length)
  })
})

describe('RoleBadge（静态渲染形状与六角色对照夹具）', () => {
  it('有角色 ⇒ 标记：data-wk-role + 座位字母 + 全称缩写 title', () => {
    const html = renderToStaticMarkup(createElement(RoleBadge, { sessionId: SID, roleSource: sourceOf({ agentPreset: 'cfo' }), t }))
    expect(html).toContain('data-wk-role="cfo"')
    expect(html).toContain('title="CFO · 首席财务官"')
    expect(html).toContain('>F</span>')
  })
  it('无值 / 未知 preset ⇒ 不渲染任何角色痕迹（优雅降级）', () => {
    expect(renderToStaticMarkup(createElement(RoleBadge, { sessionId: SID, roleSource: sourceOf({}), t }))).toBe('')
    expect(renderToStaticMarkup(createElement(RoleBadge, { sessionId: SID, roleSource: sourceOf({ agentPreset: 'standard' }), t }))).toBe('')
  })
  it('en 下同一角色用英文名（无中文）', () => {
    const html = renderToStaticMarkup(createElement(RoleBadge, { sessionId: SID, roleSource: sourceOf({ agentPreset: 'cfo' }), t: tEn }))
    expect(html).toContain('title="CFO"')
    expect(html).not.toContain('首席财务官')
  })
  it('普通 CEO 纯对话静默留白；非 CEO 职能单聊保留 12px 角色色标；正式推进与已出成品亮组织信号', () => {
    expect(renderToStaticMarkup(createElement(RoleBadge, { sessionId: SID, roleSource: sourceOf({ agentPreset: 'ceo' }), t }))).toBe('')

    const initiativeHtml = renderToStaticMarkup(createElement(RoleBadge, {
      sessionId: SID,
      roleSource: sourceOf({ agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, activeDelegations: 0, presentedCount: 0 } }),
      t,
    }))
    expect(initiativeHtml).toContain('data-company-signal="initiative"')
    expect(initiativeHtml).toContain('role="img"')
    expect(initiativeHtml).toContain(`title="${zh['sessionStage.initiative']}"`)

    const deliveredHtml = renderToStaticMarkup(createElement(RoleBadge, {
      sessionId: SID,
      roleSource: sourceOf({ agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 1 } }),
      t,
    }))
    expect(deliveredHtml).toContain('data-company-signal="delivered"')
    expect(deliveredHtml).toContain('role="img"')
    expect(deliveredHtml).toContain(`title="${zh['sessionStage.delivered']}"`)

    const roles = ['cfo', 'coo', 'vp-eng', 'vp-sales', 'cmo'] as const
    const rendered = roles.map(role =>
      renderToStaticMarkup(createElement(RoleBadge, { sessionId: SID, roleSource: sourceOf({ agentPreset: role }), t })))
    for (const [idx, role] of roles.entries()) {
      expect(rendered[idx], `${role} 的标记没渲出来`).toContain(`data-wk-role="${role}"`)
      expect(rendered[idx]).toContain(`>${ROLE_MARK[role]}</span>`)
    }
    const stylesSrc = readFileSync(join(ROOT, 'packages', 'company-pack', 'src', 'client', 'ui', 'styles.ts'), 'utf8')
    const start = stylesSrc.indexOf('const CSS = `') + 'const CSS = `'.length
    const css = stylesSrc.slice(start, stylesSrc.indexOf('`', start))
    expect(css).toContain('width: 12px')
    expect(readCompanyPulse({ delegationCount: 1 })).toEqual({ delegationCount: 1 })
    expect(readCompanyPulse({ activeDelegations: 1 })).toEqual({ activeDelegations: 1 })
    expect(readCompanyPulse({ pendingSignoffs: 1 })).toEqual({ pendingSignoffs: 1 })
    expect(readCompanyPulse({ signoffCount: 1 })).toEqual({ signoffCount: 1 })
    expect(deriveCompanySessionStage({ companySessionPulse: { delegationCount: 1 } })).toBe('initiative')
    expect(deriveCompanySessionStage({ companySessionPulse: { signoffCount: 1 } })).toBe('initiative')
    expect(deriveCompanySessionStage({ companySessionPulse: { presentedCount: 1 } })).toBe('delivered')
    expect(deriveCompanySessionStage({ agentPreset: 'ceo' })).toBe('normal')
    // 负例留证 2026-12-04：deriveCompanySessionStage 把任意 pendingSignoffs > 0 升格为 initiative ⇒ 普通轻聊问询闪烁错态；只认 signoffCount > 0 后绿。BUG-437
    expect(deriveCompanySessionStage({ companySessionPulse: { delegationCount: 0, activeDelegations: 0, pendingSignoffs: 1, presentedCount: 0 } })).toBe('normal')

    const emit = (process.env as Record<string, string | undefined>).SIDEBAR_ROLE_MARK_EMIT
    if (emit !== undefined && emit !== '') {
      writeFileSync(emit, JSON.stringify({ css, html: [...rendered, initiativeHtml, deliveredHtml].join('\n'), roles }, null, 2), 'utf8')
    }
  })

  it('BUG-445：非 CEO 职能单聊进入推进/成品阶段时仍保留角色色标与角色字母，并叠加阶段信号属性与无障碍合标', () => {
    const cfoInitiative = renderToStaticMarkup(createElement(RoleBadge, {
      sessionId: SID,
      roleSource: sourceOf({ agentPreset: 'cfo', companySessionPulse: { delegationCount: 2, presentedCount: 0 } }),
      t,
    }))
    expect(cfoInitiative).toContain('data-wk-role="cfo"')
    expect(cfoInitiative).toContain('data-company-signal="initiative"')
    expect(cfoInitiative).toContain(`>${ROLE_MARK.cfo}</span>`)
    expect(cfoInitiative).toContain(`aria-label="CFO · 首席财务官 · ${zh['sessionStage.initiative']}"`)

    const vpEngDelivered = renderToStaticMarkup(createElement(RoleBadge, {
      sessionId: SID,
      roleSource: sourceOf({ agentPreset: 'vp-eng', companySessionPulse: { delegationCount: 1, presentedCount: 1 } }),
      t: tEn,
    }))
    expect(vpEngDelivered).toContain('data-wk-role="vp-eng"')
    expect(vpEngDelivered).toContain('data-company-signal="delivered"')
    expect(vpEngDelivered).toContain(`>${ROLE_MARK['vp-eng']}</span>`)
    expect(vpEngDelivered).toContain(`aria-label="VP-Eng · ${en['sessionStage.delivered']}"`)
  })

  // 负例留证 2026-12-07：BUG-581 —— projectionsBySession 缺席或仅含部分键时 RoleBadge / readPresetOf 未回退读取 byId[id].projectionValues ⇒
  // 未打开会话侧栏角色标与组织推进微标消失；本用例红；合并读取后绿。
  it('BUG-581：projectionsBySession 缺席或仅含部分键时从 byId[id].projectionValues 还原角色标与组织信号', () => {
    const unopenedCfo = {
      getSnapshot: () => ({
        projectionsBySession: {},
        byId: { [SID]: { projectionValues: { agentPreset: 'cfo' } } },
      }),
      subscribe: () => () => {},
    }
    expect(readPresetOf(unopenedCfo, SID)).toBe('cfo')
    const cfoHtml = renderToStaticMarkup(createElement(RoleBadge, { sessionId: SID, roleSource: unopenedCfo, t }))
    expect(cfoHtml).toContain('data-wk-role="cfo"')
    expect(cfoHtml).toContain('>F</span>')

    const partialCeo = {
      getSnapshot: () => ({
        projectionsBySession: { [SID]: { values: { agentPreset: 'ceo' } } },
        byId: { [SID]: { projectionValues: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 0 } } } },
      }),
      subscribe: () => () => {},
    }
    const ceoHtml = renderToStaticMarkup(createElement(RoleBadge, { sessionId: SID, roleSource: partialCeo, t }))
    expect(ceoHtml).toContain('data-company-signal="initiative"')
  })
})
