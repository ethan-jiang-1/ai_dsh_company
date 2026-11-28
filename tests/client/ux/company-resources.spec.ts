// @vitest-environment happy-dom
/** Wave W2 自定义协议资源（company-motion:// 与 company-role://）及按需右栏页签单测。 */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  COMPANY_MOTION_PROTOCOL,
  COMPANY_ROLE_PROTOCOL,
  companyMotionAddress,
  companyRoleAddress,
  MotionDossierTab,
  parseCompanyMotionAddress,
  parseCompanyRoleAddress,
  RoleProfileTab,
} from '../../../packages/company-pack/src/client/ux/company-resources.tsx'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const raw = dict[key]
    return params === undefined
      ? raw
      : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
  }) as unknown as CompanyT

describe('Wave W2 company resource URIs & views', () => {
  it('编解码 company-motion:// 与 company-role:// 地址并拒绝畸形路径', () => {
    expect(COMPANY_MOTION_PROTOCOL).toBe('company-motion')
    expect(COMPANY_ROLE_PROTOCOL).toBe('company-role')

    const mAddr = companyMotionAddress('s-1' as SessionId, '2026-11-28-flagship')
    expect(mAddr).toBe('dsh-resource://company-motion/session/s-1/2026-11-28-flagship')
    expect(parseCompanyMotionAddress(mAddr)).toEqual({ sessionId: 's-1', slug: '2026-11-28-flagship' })
    expect(parseCompanyMotionAddress('dsh-resource://file/session/s-1/a.md')).toBeNull()
    expect(parseCompanyMotionAddress('dsh-resource://company-motion/bad')).toBeNull()

    const rAddr = companyRoleAddress('vp-eng')
    expect(rAddr).toBe('dsh-resource://company-role/vp-eng')
    expect(parseCompanyRoleAddress(rAddr)).toBe('vp-eng')
    expect(parseCompanyRoleAddress('dsh-resource://company-role/unknown-role')).toBeNull()
  })

  it('MotionDossierTab 渲染动议卷宗（Markdown 预览 / 草稿清单 / 一键打开终稿与培养）', async () => {
    const openFinal = vi.fn()
    const openCultivation = vi.fn()
    const address = companyMotionAddress('s-1' as SessionId, '2026-11-28-demo')
    const snapshot = {
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId,
        slug: '2026-11-28-demo',
        kickoff: '2026-11-28',
        type: 'production',
        result: 'completed',
        summary: '完成产品立项终稿。',
        finalPath: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/final.md`,
        finalPreview: '# 立项结论\n\n通过核心方案。',
        drafts: [
          { name: 'mrd.md', path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/drafts/mrd.md` },
        ],
        presented: true,
        ledgered: true,
        participants: 'CEO, VP-Eng',
        wallClock: '8m',
      },
      failure: undefined,
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(MotionDossierTab, {
        sessionId: 's-1' as SessionId,
        useTabInfo: () => ({ tab: { id: 'tab-m1', contentId: address } }),
        useResource: () => snapshot,
        openFinal,
        openCultivation,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof MotionDossierTab>))
    })

    expect(host.querySelector('[data-company-resource="motion"]')).not.toBeNull()
    expect(host.textContent).toContain('2026-11-28-demo')
    expect(host.textContent).toContain('立项结论')
    expect(host.textContent).toContain('mrd.md')

    const openBtn = host.querySelector('[data-motion-open-final]') as HTMLButtonElement
    await act(async () => { openBtn.click() })
    expect(openFinal).toHaveBeenCalledWith('s-1', `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/final.md`)

    const draftBtn = host.querySelector('[data-motion-draft="mrd.md"]') as HTMLButtonElement
    await act(async () => { draftBtn.click() })
    expect(openFinal).toHaveBeenCalledWith('s-1', `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/drafts/mrd.md`)

    const cultBtn = host.querySelector('[data-motion-cultivate]') as HTMLButtonElement
    await act(async () => { cultBtn.click() })
    expect(openCultivation).toHaveBeenCalledWith({ filePath: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/final.md` })

    act(() => { root.unmount() })
    host.remove()
  })

  it('RoleProfileTab 渲染高管档案并支持一键以此角色开会与进入培养（中英文干净）', async () => {
    const startRoleSession = vi.fn()
    const openCultivation = vi.fn()
    const address = companyRoleAddress('cfo')
    const snapshot = {
      status: 'live' as const,
      value: {
        roleId: 'cfo' as const,
        recentMotions: [
          { slug: 'pricing-floor', date: '2026-11-28', summary: 'Margin floor approved' },
        ],
      },
      failure: undefined,
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(RoleProfileTab, {
        sessionId: 's-1' as SessionId,
        useTabInfo: () => ({ tab: { id: 'tab-r1', contentId: address } }),
        useResource: () => snapshot,
        startRoleSession,
        openCultivation,
        openMotion: vi.fn(),
        t: makeT(en),
      } as unknown as ComponentProps<typeof RoleProfileTab>))
    })

    expect(host.querySelector('[data-company-resource="role"]')).not.toBeNull()
    expect(host.textContent).toContain('CFO')
    expect(host.textContent).toContain('pricing-floor')
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)

    const startBtn = host.querySelector('[data-role-start-session]') as HTMLButtonElement
    await act(async () => { startBtn.click() })
    expect(startRoleSession).toHaveBeenCalledWith('cfo')

    const cultBtn = host.querySelector('[data-role-cultivate]') as HTMLButtonElement
    await act(async () => { cultBtn.click() })
    expect(openCultivation).toHaveBeenCalledOnce()

    act(() => { root.unmount() })
    host.remove()
  })
})
