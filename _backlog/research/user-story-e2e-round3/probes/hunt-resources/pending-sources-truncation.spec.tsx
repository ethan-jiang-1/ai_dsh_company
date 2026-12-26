// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { MotionDossierTab, companyMotionAddress } from '../../../../../packages/company-pack/src/client/ux/company-resources.tsx'
import { zh, type CompanyKey, type CompanyT } from '../../../../../packages/company-pack/src/client/locales.ts'

const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const raw = dict[key]
    return params === undefined ? raw : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
  }) as unknown as CompanyT

describe('hunt: pending-sources extraction still uses 240-line preview', () => {
  it('finalFull has a pending-sources ASSIGN past line 240 but recovery card is absent', () => {
    const slug = '2026-12-27-daughter'
    const prefix = Array.from({ length: 300 }, (_, i) => `line ${i}`).join('\n')
    const assign = 'ASSIGN｜T1｜cfo｜外部数据｜deps: none｜status: pending-sources｜assumption: 暂按公开口径'
    const finalFull = `${prefix}\n${assign}`
    const snapshot = {
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId, slug, kickoff: '2026-12-27', type: 'decision', result: 'completed',
        summary: '结论', finalPath: `.dsh-company/deliverables/${slug}/final.md`,
        finalPreview: `${prefix}\n\n…`, finalFull,
        drafts: [], presented: true, ledgered: true, participants: 'CEO', wallClock: '1m',
      },
      failure: undefined,
    }
    const html = renderToStaticMarkup(createElement(MotionDossierTab, {
      sessionId: 's-1' as SessionId,
      useTabInfo: () => ({ tab: { id: 'tab', contentId: companyMotionAddress('s-1' as SessionId, slug) } }),
      useResource: () => snapshot,
      openFinal: vi.fn(), openCultivation: vi.fn(), t: makeT(zh),
    } as any))
    console.log('has recovery card:', html.includes('data-pending-sources-recovery'))
    expect(html.includes('data-pending-sources-recovery')).toBe(false)
  })
})
