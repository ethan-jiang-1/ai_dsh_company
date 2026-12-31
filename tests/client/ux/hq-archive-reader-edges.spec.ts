// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { HqArchiveReader } from '../../../packages/company-pack/src/client/ux/hq-archive-reader.tsx'
import { createDeliverablesFocusStore } from '../../../packages/company-pack/src/client/contract/deliverables-focus-store.ts'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { makeT } from './company-hq-harness.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const t = makeT(zh)
const sid = 's-archive' as SessionId

const catalogText = JSON.stringify({
  schema: 1,
  generatedAt: '2026-12-31T00:00:00Z',
  entries: [
    {
      slug: '2026-12-30-launch-plan',
      dir: '2026-12-30-launch-plan',
      path: '.dsh-company/deliverables/2026-12-30-launch-plan/final.md',
      root: '.dsh-company/deliverables',
      title: 'Launch Plan Dossier',
      kickoff: '2026-12-30',
      type: 'motion',
      result: 'approved',
      summary: 'Final go-to-market plan.',
      presented: true,
      ledgered: true,
    },
    {
      slug: '2026-11-18-pricing-review',
      dir: '2026-11-18-pricing-review',
      path: '.dsh-company/deliverables/2026-11-18-pricing-review/final.md',
      root: '.dsh-company/deliverables',
      title: 'Pricing Review Memo',
      kickoff: '2026-11-18',
      type: 'review',
      result: 'approved',
      summary: 'Pricing tier review.',
      presented: true,
      ledgered: true,
    },
  ],
})
const ledgerText = [
  '| slug | date | type | participants | wallClock | deliverable | summary |',
  '|---|---|---|---|---|---|---|',
  '| 2026-12-30-launch-plan | 2026-12-30 | motion | ceo, cfo | 18m | final.md | Launch plan |',
  '| 2026-11-18-pricing-review | 2026-11-18 | review | ceo, cfo | 12m | final.md | Pricing |',
].join('\n')
const finalMd = '# Launch Plan Dossier\n\nSee `drafts/cfo.md` for margin details.'

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, 10))
  })
}

afterEach(() => { document.body.innerHTML = '' })

describe('HqArchiveReader edge interactions', () => {
  it('covers search, filter, reload, copy, selection, citations and bulk actions', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const openFinal = vi.fn()
    const openMotion = vi.fn()
    const onOpenCultivation = vi.fn()
    const readCatalog = vi.fn(async () => ({ ok: true as const, text: catalogText, eof: true }))
    const readLedger = vi.fn(async () => ({ ok: true as const, text: ledgerText, eof: true }))
    const readMotionPreview = vi.fn(async (_sid: SessionId, path: string) =>
      path.endsWith('cfo.md') ? '# CFO review\n\nMargin stays.' : finalMd)
    const listMotionDrafts = vi.fn(async () => [{
      name: 'cfo.md',
      path: '.dsh-company/deliverables/2026-12-30-launch-plan/drafts/cfo.md',
    }])
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await act(async () => {
      root.render(createElement(HqArchiveReader, {
        t, sessionId: sid, mode: 'deliverables', onModeChange: vi.fn(),
        readCatalog, readLedger, listMotionDrafts, readMotionPreview,
        readMotionFinalFull: vi.fn(async () => ({ ok: true as const, text: finalMd, eof: true })),
        openFinal, openMotion, onOpenCultivation,
      }))
    })
    await flush()

    const search = host.querySelector('[data-hq-archive-search]') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'Pricing')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).toContain('Pricing Review Memo')
    await act(async () => { search.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true })) })
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '/' })) })
    expect(document.activeElement).toBe(search)
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, '')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const clear = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find(button => button.textContent === zh['deliverables.clearSearch'])
    if (clear !== undefined) await act(async () => { clear.click() })
    await act(async () => { (host.querySelector('[data-hq-archive-filter="all"]') as HTMLElement).click() })
    await act(async () => { (host.querySelector('[data-hq-archive-reload]') as HTMLButtonElement).click() })

    const second = host.querySelectorAll<HTMLElement>('[data-hq-archive-item]')[1]
    if (second === undefined) throw new Error('expected second archive item')
    await act(async () => { second.click() })
    await act(async () => { (host.querySelector('[data-hq-reader-copy]') as HTMLButtonElement).click() })
    await flush()
    expect(writeText).toHaveBeenCalled()
    const citation = host.querySelector('[data-hq-reader-citation="cfo.md"]') as HTMLButtonElement
    await act(async () => { citation.click() })
    await flush()
    const draftDoc = host.querySelector('[data-hq-reader-doc="cfo.md"]') as HTMLButtonElement | null
    if (draftDoc !== null) await act(async () => { draftDoc.click() })
    await act(async () => { (host.querySelector('[data-hq-reader-doc="final"]') as HTMLButtonElement).click() })
    await act(async () => { (host.querySelector('[data-hq-reader-cultivate]') as HTMLButtonElement).click() })
    await act(async () => { (host.querySelector('[data-hq-reader-open-chat]') as HTMLButtonElement).click() })
    expect(openFinal).toHaveBeenCalled()
    expect(onOpenCultivation).toHaveBeenCalled()

    await act(async () => { root.unmount() })
  })

  it('surfaces failed draft/final loads without throwing and tolerates missing clipboard', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    await act(async () => {
      root.render(createElement(HqArchiveReader, {
        t, sessionId: sid, mode: 'deliverables', onModeChange: vi.fn(),
        readCatalog: vi.fn(async () => ({ ok: true as const, text: catalogText, eof: true })),
        readLedger: vi.fn(async () => ({ ok: true as const, text: ledgerText, eof: true })),
        listMotionDrafts: vi.fn(async () => { throw new Error('drafts unavailable') }),
        readMotionPreview: vi.fn(async () => { throw new Error('preview unavailable') }),
        readMotionFinalFull: vi.fn(async () => { throw new Error('full unavailable') }),
        openFinal: vi.fn(),
      }))
    })
    await flush()
    await act(async () => { (host.querySelector('[data-hq-reader-copy]') as HTMLButtonElement).click() })
    expect(host.querySelector('[data-hq-reader-error]')).not.toBeNull()
    await act(async () => { root.unmount() })
  })

  it('falls back to root-level draft markdown files when the drafts directory is empty', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(HqArchiveReader, {
        t, sessionId: sid, mode: 'deliverables', onModeChange: vi.fn(),
        readCatalog: vi.fn(async () => ({ ok: true as const, text: catalogText, eof: true })),
        readLedger: vi.fn(async () => ({ ok: true as const, text: ledgerText, eof: true })),
        listMotionDrafts: vi.fn(async (_sid: SessionId, path: string) => path.endsWith('/drafts')
          ? []
          : [{ name: 'cfo.md', path: '.dsh-company/deliverables/2026-12-30-launch-plan/cfo.md' }]),
        readMotionPreview: vi.fn(async () => finalMd),
        readMotionFinalFull: vi.fn(async () => ({ ok: true as const, text: finalMd, eof: true })),
        openFinal: vi.fn(),
      }))
    })
    await flush()
    expect(host.querySelector('[data-hq-reader-citation="cfo.md"]')).not.toBeNull()
    await act(async () => { root.unmount() })
  })

  it('honors a deliverables focus target once and consumes it', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const focus = createDeliverablesFocusStore()
    focus.publish('.dsh-company/deliverables/2026-12-30-launch-plan/final.md')
    await act(async () => {
      root.render(createElement(HqArchiveReader, {
        t, sessionId: sid, mode: 'deliverables', onModeChange: vi.fn(),
        readCatalog: vi.fn(async () => ({ ok: true as const, text: catalogText, eof: true })),
        readLedger: vi.fn(async () => ({ ok: true as const, text: ledgerText, eof: true })),
        readMotionFinalFull: vi.fn(async () => ({ ok: true as const, text: finalMd, eof: true })),
        deliverablesFocusStore: focus,
        openFinal: vi.fn(),
      }))
    })
    await flush()
    expect(focus.get()).toBeNull()
    expect(host.textContent).toContain('Launch Plan Dossier')
    await act(async () => { root.unmount() })
  })
})
