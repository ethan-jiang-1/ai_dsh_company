// @vitest-environment happy-dom
/** Wave W2 `userText` 语义芯片（@角色 / REQ-### / MR-###）与 keyed ReferenceChip 渲染单测。 */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  COMPANY_REQ_RULE_ID,
  COMPANY_ROLE_RULE_ID,
  companyReqUserTextRule,
  companyRoleUserTextRule,
  CompanyReqReference,
  CompanyRoleReference,
} from '../../../packages/company-pack/src/client/ux/company-user-text.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const raw = dict[key]
    return params === undefined
      ? raw
      : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
  }) as unknown as CompanyT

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

    await act(async () => {
      root.render(createElement(CompanyRoleReference, {
        node: { id: COMPANY_ROLE_RULE_ID, start: 0, end: 7, data: { roleId: 'vp-eng', raw: '@vp-eng' } },
        raw: '@vp-eng',
        interactive: true,
        openRole,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof CompanyRoleReference>))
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
        node: { id: COMPANY_REQ_RULE_ID, start: 0, end: 7, data: { refId: 'REQ-001', kind: 'REQ', raw: 'REQ-001' } },
        raw: 'REQ-001',
        interactive: true,
        openReq,
        t: makeT(en),
      } as unknown as ComponentProps<typeof CompanyReqReference>))
    })
    const reqBtn = host.querySelector('[data-ref-chip="file"]') as HTMLButtonElement | null
    expect(reqBtn).not.toBeNull()
    expect(reqBtn?.textContent).toContain('REQ-001')
    await act(async () => { reqBtn!.click() })
    expect(openReq).toHaveBeenCalledWith('REQ-001')

    // Non-interactive preview renders static span without button activation
    await act(async () => {
      root.render(createElement(CompanyRoleReference, {
        node: { id: COMPANY_ROLE_RULE_ID, start: 0, end: 4, data: { roleId: 'ceo', raw: '@ceo' } },
        raw: '@ceo',
        interactive: false,
        openRole,
        t: makeT(en),
      } as unknown as ComponentProps<typeof CompanyRoleReference>))
    })
    expect(host.querySelector('button[data-ref-chip]')).toBeNull()
    expect(host.querySelector('span[data-ref-chip="session"]')?.textContent).toContain('CEO')

    act(() => { root.unmount() })
    host.remove()
  })
})
