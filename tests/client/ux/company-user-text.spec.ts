// @vitest-environment happy-dom
/** Wave W2 `userText` 语义芯片（@角色 / REQ-### / MR-###）与 keyed ReferenceChip 渲染单测。 */
import { act, createElement, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import {
  asSessionId,
  makeCompanyT,
  makeSessionListState,
  makeSessionsMapHook,
  makeSessionSummary,
  makeStandardSessionSlotProps,
} from '../../support/typed-client-fixtures.ts'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import {
  COMPANY_REQ_RULE_ID,
  COMPANY_ROLE_RULE_ID,
  companyReqUserTextRule,
  companyRoleUserTextRule,
  CompanyReqReference,
  CompanyRoleReference,
} from '../../../packages/company-pack/src/client/ux/company-user-text.tsx'
import companyUserTextCss from '../../../packages/company-pack/src/client/ux/company-user-text.module.css'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = makeCompanyT

const emptyContext = { read: () => undefined }

describe('Wave W2 company userText rules', () => {
  it('companyRoleUserTextRule 识别六位公司角色且不截胡邮箱或 @file 路径', () => {
    expect(companyRoleUserTextRule.id).toBe(COMPANY_ROLE_RULE_ID)
    expect(companyRoleUserTextRule.order).toBe(20)

    const text = '请 @vp-eng 和 @cfo 联合审阅，别动 foo@ceo.com、@ceo.md 或 @docs/plan.md，再看 @COO'
    const hits: Array<{ roleId: string; raw: string; start: number; end: number }> = []
    let cursor = 0
    while (cursor < text.length) {
      const m = companyRoleUserTextRule.match(text, cursor, emptyContext)
      if (m === undefined) break
      if (m.id === COMPANY_ROLE_RULE_ID) {
        hits.push({ roleId: m.data.roleId, raw: m.data.raw, start: m.start, end: m.end })
      }
      cursor = m.end
    }
    expect(hits.map(h => [h.roleId, h.raw])).toEqual([
      ['vp-eng', '@vp-eng'],
      ['cfo', '@cfo'],
      ['coo', '@COO'],
    ])
  })

  it('companyReqUserTextRule 识别 REQ-### 与 MR-### 且不截胡 /req check 或路径段', () => {
    expect(companyReqUserTextRule.id).toBe(COMPANY_REQ_RULE_ID)
    expect(companyReqUserTextRule.order).toBe(25)

    const text = '/req check 核对 REQ-001 与 MR-42，跳过 path/REQ-999/file 和 XREQ-12'
    const hits: Array<{ refId: string; kind: string }> = []
    let cursor = 0
    while (cursor < text.length) {
      const m = companyReqUserTextRule.match(text, cursor, emptyContext)
      if (m === undefined) break
      if (m.id === COMPANY_REQ_RULE_ID) {
        hits.push({ refId: m.data.refId, kind: m.data.kind })
      }
      cursor = m.end
    }
    expect(hits).toEqual([
      { refId: 'REQ-001', kind: 'REQ' },
      { refId: 'MR-42', kind: 'MR' },
    ])
  })

  it('CompanyRoleReference 与 CompanyReqReference 渲染 ReferenceChip 并在交互态响应点击', async () => {
    const openRole = vi.fn()
    const openReq = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const companySessions = makeSessionsMapHook({
      byId: {
        's-role-1': { projectionValues: { agentPreset: 'ceo' } },
        's-req-1': { projectionValues: { agentPreset: 'ceo' } },
        's-role-2': { projectionValues: { agentPreset: 'ceo' } },
      },
    })

    await act(async () => {
      root.render(createElement(CompanyRoleReference, {
        ...makeStandardSessionSlotProps(asSessionId('s-role-1'), {
          useSessions: companySessions,
          useProjection: () => undefined,
        }),
        node: { id: COMPANY_ROLE_RULE_ID, start: 0, end: 7, data: { roleId: 'vp-eng', raw: '@vp-eng' } },
        raw: '@vp-eng',
        interactive: true,
        openRole,
        t: makeT(zh),
      }))
    })
    const roleBtn = host.querySelector('[data-ref-chip="session"]') as HTMLButtonElement | null
    expect(roleBtn).not.toBeNull()
    expect(roleBtn?.textContent).toContain('VP-Eng')
    expect(roleBtn?.textContent).not.toContain('工程副总裁')
    expect(roleBtn?.getAttribute('title')).toContain('工程副总裁')
    await act(async () => { roleBtn!.click() })
    expect(openRole).toHaveBeenCalledWith('vp-eng')

    await act(async () => {
      root.render(createElement(CompanyReqReference, {
        ...makeStandardSessionSlotProps(asSessionId('s-req-1'), {
          useSessions: companySessions,
          useProjection: () => undefined,
        }),
        node: { id: COMPANY_REQ_RULE_ID, start: 0, end: 7, data: { refId: 'REQ-001', kind: 'REQ', raw: 'REQ-001' } },
        raw: 'REQ-001',
        interactive: true,
        openReq,
        t: makeT(en),
      }))
    })
    const reqBtn = host.querySelector('[data-ref-chip="file"]') as HTMLButtonElement | null
    expect(reqBtn).not.toBeNull()
    expect(reqBtn?.textContent).toContain('REQ-001')
    await act(async () => { reqBtn!.click() })
    expect(openReq).toHaveBeenCalledWith('REQ-001')

    // Non-interactive preview renders static span without button activation
    await act(async () => {
      root.render(createElement(CompanyRoleReference, {
        ...makeStandardSessionSlotProps(asSessionId('s-role-2'), {
          useSessions: companySessions,
          useProjection: () => undefined,
        }),
        node: { id: COMPANY_ROLE_RULE_ID, start: 0, end: 4, data: { roleId: 'ceo', raw: '@ceo' } },
        raw: '@ceo',
        interactive: false,
        openRole,
        t: makeT(en),
      }))
    })
    expect(host.querySelector('button[data-ref-chip]')).toBeNull()
    expect(host.querySelector('span[data-ref-chip="session"]')?.textContent).toContain('CEO')

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-11-28：WORD_CHAR_RE 含 '.' 导致英文句末 `@ceo.` 失效被 fileReferenceRule 劫持且 URL/@file/REQ-001.md 边界不对称（BUG-417）；区句末标点与扩展名即绿。BUG-417
  it('BUG-417：英语句末 @ceo./@vp-eng. 正常命中，URL 与 .md 后缀不误截', () => {
    const collectRoles = (input: string): string[] => {
      const out: string[] = []
      let pos = 0
      while (pos < input.length) {
        const m = companyRoleUserTextRule.match(input, pos, emptyContext)
        if (m === undefined) break
        if (m.id === COMPANY_ROLE_RULE_ID) out.push(m.data.raw)
        pos = m.end
      }
      return out
    }
    expect(collectRoles('Please align with @ceo. Check @vp-eng. Thanks!')).toEqual(['@ceo', '@vp-eng'])
    expect(collectRoles('Skip https://medium.com/@ceo and org/@cfo and @ceo.md')).toEqual([])

    const collectReqs = (input: string): string[] => {
      const out: string[] = []
      let pos = 0
      while (pos < input.length) {
        const m = companyReqUserTextRule.match(input, pos, emptyContext)
        if (m === undefined) break
        if (m.id === COMPANY_REQ_RULE_ID) out.push(m.data.refId)
        pos = m.end
      }
      return out
    }
    expect(collectReqs('See REQ-001. Ignore REQ-001.md and foo.REQ-002')).toEqual(['REQ-001'])
  })

  // 负例留证 2026-12-04：若 CompanyRoleReference/CompanyReqReference 不按 session agentPreset 白名单过滤 ⇒ standard 会话下 @ceo 与 REQ-001
  // 仍渲染成公司交互芯片，BUG-448 红；退化为纯文本即绿。BUG-448
  it('BUG-448：standard 非公司会话将 @角色 与 REQ-### 退化为纯文本，实时切回 ceo 后恢复芯片', async () => {
    const makeSnapshot = (preset: string) => makeSessionListState(
      [makeSessionSummary({ id: 's1', projectionValues: { agentPreset: preset } })],
      { s1: { agentPreset: preset } },
    )
    let snapshot = makeSnapshot('standard')
    const listeners = new Set<() => void>()
    const useSessions = <S>(sel: (state: typeof snapshot) => S): S =>
      useSyncExternalStore(
        (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
        () => sel(snapshot),
      )

    const openRole = vi.fn()
    const openReq = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement('div', null,
        createElement(CompanyRoleReference, {
          ...makeStandardSessionSlotProps(asSessionId('s1'), {
            useSessions,
            useProjection: () => undefined,
          }),
          node: { id: COMPANY_ROLE_RULE_ID, start: 0, end: 4, data: { roleId: 'ceo', raw: '@ceo' } },
          raw: '@ceo',
          interactive: true,
          openRole,
          t: makeT(zh),
        }),
        createElement(CompanyReqReference, {
          ...makeStandardSessionSlotProps(asSessionId('s1'), {
            useSessions,
            useProjection: () => undefined,
          }),
          node: { id: COMPANY_REQ_RULE_ID, start: 0, end: 7, data: { refId: 'REQ-001', kind: 'REQ', raw: 'REQ-001' } },
          raw: 'REQ-001',
          interactive: true,
          openReq,
          t: makeT(zh),
        }),
      ))
    })

    expect(host.querySelector(`.${companyUserTextCss['wk-role-chip-wrap']}`)).toBeNull()
    expect(host.querySelector(`.${companyUserTextCss['wk-req-chip-wrap']}`)).toBeNull()
    expect(host.querySelector('[data-ref-chip]')).toBeNull()
    expect(host.textContent).toBe('@ceoREQ-001')

    await act(async () => {
      snapshot = makeSnapshot('ceo')
      for (const fn of Array.from(listeners)) fn()
    })

    expect(host.querySelector(`.${companyUserTextCss['wk-role-chip-wrap']}`)).not.toBeNull()
    expect(host.querySelector(`.${companyUserTextCss['wk-req-chip-wrap']}`)).not.toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  it('独立组件未注入 useSessions/useProjection 时仍保留预览渲染（noopHook 回退路径）', async () => {
    const openRole = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const props = {
      ...makeStandardSessionSlotProps(asSessionId('s-standalone')),
      node: { id: COMPANY_ROLE_RULE_ID, start: 0, end: 7, data: { roleId: 'vp-eng' as const, raw: '@vp-eng' } },
      raw: '@vp-eng',
      interactive: true,
      openRole,
      t: makeT(zh),
    }
    Reflect.deleteProperty(props, 'sessionId')
    Reflect.deleteProperty(props, 'useSessions')
    Reflect.deleteProperty(props, 'useProjection')

    await act(async () => {
      root.render(createElement(CompanyRoleReference, props))
    })
    expect(host.querySelector('[data-ref-chip="session"]')?.textContent).toContain('VP-Eng')

    act(() => { root.unmount() })
    host.remove()
  })
})
