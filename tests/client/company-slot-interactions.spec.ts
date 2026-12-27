// @vitest-environment happy-dom
/**
 * DSH-native cross-surface slot interaction, locale switching, and archived-session invariant suite.
 *
 * Sunk from Round 1–4 E2E escapes (51% of historical UI/state bugs: BUG-385, 388, 392, 397, 401,
 * 415, 416, 417, 419) onto DSH's native `createClientTest` + `RemoteMock` + real React DOM events.
 *
 * Proves (keyless, ~2s, zero browser):
 * 1. Cross-consumer archived-session invariant: an archived session is simultaneously excluded from
 *    `SessionRowPulseHover` and booted `CompanyHqPage` (never rendered, never counted as active).
 * 2. `locale.setLocale('zh' ↔ 'en')` on booted `CompanyHqPage` (`slots.entries('main')`) and
 *    `zh ↔ en` re-render on `SignoffComposerCard` with zero CJK leakage in English mode
 *    (boundary: re-renders with refreshed `locale.bind(COMPANY_NS)` rather than exercising DSH's
 *    internal `SlotRenderer` subscription to `locale/change`).
 * 3. Real DOM focus (`document.activeElement` auto-focus + outside-input focus guard), keyboard
 *    `Enter`/`Escape`, `matched.key` submitting-state isolation, and `!answerable` read-only guard
 *    in `SignoffComposerCard`.
 * 4. Real `registerAttentionObservers` waterfall contract under valid & malformed payloads
 *    (`next()` is always called, valid approvals/questions enter registry while in-flight and clear
 *    on both resolve and reject).
 * 5. Real `SlotTestRuntime.create()` production slot-renderer test (`registerSessionChrome` on
 *    `sidebar.session.row.hover`): proves DSH's real `SlotRenderer` reacts to `locale.setLocale`
 *    automatically without manual re-render AND tears down cleanly on `provider.dispose()` (HMR-safety).
 *
 * Does NOT prove: real Chromium CSS geometry, contrast, or viewport clipping (covered by `ui-scene.entry.mjs --audit-layout`).
 */
import { act, createElement, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { ok } from '@deepseek-ai/dsh-remote-mock'
import { SlotTestRuntime } from '@deepseek-ai/dsh-client-test-runtime'
import { bundleRoster, WEB_PROFILE_BUNDLES } from '@deepseek-ai/dsh-client-test-runtime/assembly/bundle-roster'
import { createClientTest } from '@deepseek-ai/dsh-client-test-runtime/assembly'
import * as companyClient from '../../packages/company-pack/src/client/index.ts'
import { COMPANY_NS, en as companyEn, zh as companyZh, type CompanyKey, type CompanyT } from '../../packages/company-pack/src/client/locales.ts'
import { registerSessionChrome, SessionRowPulseHover } from '../../packages/company-pack/src/client/ux/session-chrome.tsx'
import { COMPANY_HQ_PANEL_ID } from '../../packages/company-pack/src/client/ux/company-hq.tsx'
import { SignoffComposerCard, type SignoffPendingInteraction } from '../../packages/company-pack/src/client/ux/signoff-card.tsx'
import { createAttentionRegistry } from '../../packages/company-pack/src/client/contract/attention-registry.ts'
import { registerAttentionObservers } from '../../packages/company-pack/src/client/wiring/attention-observers.ts'
import { assertEnglishUiClean } from '../support/i18n-assertions.ts'
import { declareTestSlots } from '../support/company-slot-runtime.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const roster = bundleRoster(
  [...WEB_PROFILE_BUNDLES, 'dsh-company-pack'],
  undefined,
  { get: (name: string) => name === 'profileContext' ? { name: 'web' } : undefined },
).closure(['dsh-company-pack'])

const clientTest = createClientTest({
  roster,
  provide: { 'dsh-company-pack': companyClient },
})

interface StoredSlotEntry {
  readonly component: ComponentType<Record<string, unknown>>
  readonly options: { readonly key?: string; readonly id?: string }
  readonly inject?: ((...args: unknown[]) => Record<string, unknown>) | undefined
  readonly select?: ((...args: unknown[]) => unknown) | undefined
  readonly locale?: string | undefined
}

interface SlotsRegistry {
  entries(slot: string): ReadonlyArray<StoredSlotEntry>
}

function makeT(lang: 'zh' | 'en'): CompanyT {
  const dict = lang === 'en' ? companyEn : companyZh
  return ((key: CompanyKey, params?: Record<string, string | number>) => {
    let raw: string = dict[key] ?? key
    if (params !== undefined) {
      for (const [k, v] of Object.entries(params)) {
        raw = raw.replaceAll(`{${k}}`, String(v))
      }
    }
    return raw
  }) as CompanyT
}

const mountedRoots: Array<{ unmount: () => void; host: HTMLElement }> = []

async function mountIntoBody(node: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  mountedRoots.push({ unmount: () =>{  root.unmount() }, host })
  await act(async () => {
    root.render(node)
    await Promise.resolve()
  })
  return host
}

afterEach(() => {
  while (mountedRoots.length > 0) {
    const item = mountedRoots.pop()!
    act(() => { item.unmount() })
    item.host.remove()
  }
})

describe('DSH-native cross-surface slot interactions & invariants', () => {
  clientTest('cross-consumer archived-session invariant + live zh↔en locale switching on real booted slots', async ({ mock, start }) => {
    mock.load({
      unary: {
        'workspaceFiles/list': ok({ ok: true, value: { entries: [] } }),
        'workspaceFiles/read': ok({ ok: true, value: { text: '', eof: true } }),
        'session/page': ok({ records: [], hasMore: false }),
        'settings/mutate': ok({
          autoGenerate: false, ns: 'locale', schema: {}, value: { preference: 'en' },
          applies: 'live', secrets: [], revision: 1,
        }),
      },
    })
    const client = await start()
    const slots = client.ctx.get('slots') as SlotsRegistry
    const locale = client.ctx.get('locale') as {
      bind(ns: string): CompanyT
      setLocale(id: 'zh' | 'en'): void
    }

    const activeCeoId = 'sess-active-ceo' as SessionId
    const activeSubId = 'sess-active-vp-eng' as SessionId
    const archivedCfoId = 'sess-archived-cfo' as SessionId
    const archivedGhostTitle = 'ARCHIVED_GHOST_CFO_SESSION_999'

    const sessionsState = {
      byId: {
        [activeCeoId]: { id: activeCeoId, title: 'Active Kickoff Motion', updatedAt: Date.parse('2026-11-29T01:00:00Z'), retainedBy: { mainView: 1 } },
        [activeSubId]: { id: activeSubId, title: 'VP-Eng Child Review', parentId: activeCeoId, origin: 'subagent' as const, updatedAt: Date.parse('2026-11-29T01:05:00Z') },
        [archivedCfoId]: { id: archivedCfoId, title: archivedGhostTitle, updatedAt: Date.parse('2026-11-29T01:10:00Z') },
      },
      projectionsBySession: {
        [activeCeoId]: { values: { agentPreset: 'ceo', agentTeam: { tasks: [{ status: 'in_progress' }] } } },
        [activeSubId]: { values: { agentPreset: 'vp-eng' } },
        [archivedCfoId]: { values: { agentPreset: 'cfo' } },
      },
    }
    const workspacesState = { archivedSessionIds: [archivedCfoId] as readonly SessionId[] }
    const useSessions = <S>(sel: (state: typeof sessionsState) => S): S => sel(sessionsState)
    const useWorkspaces = <S>(sel: (state: typeof workspacesState) => S): S => sel(workspacesState)
    const useProjection = <S>(_sid: SessionId, _key: string, sel: (v: unknown) => S): S => sel(undefined)
    const attentionItems = [{ jumpTo: archivedCfoId, kind: 'approval' as const, label: 'Ghost Approval' }]
    const useAttentionItems = <S>(sel: (items: typeof attentionItems) => S): S => sel(attentionItems)

    // Consumer 1: SessionRowPulseHover MUST return null for archived session, and render for active CEO session
    const archivedHoverHost = await mountIntoBody(createElement(SessionRowPulseHover as ComponentType<Record<string, unknown>>, {
      sessionId: archivedCfoId,
      useSessions,
      useWorkspaces,
      useAttentionItems,
      t: locale.bind(COMPANY_NS),
    }))
    expect(archivedHoverHost.textContent?.trim(), 'archived session must never render SessionRowPulseHover').toBe('')

    const activeHoverHost = await mountIntoBody(createElement(SessionRowPulseHover as ComponentType<Record<string, unknown>>, {
      sessionId: activeCeoId,
      useSessions,
      useWorkspaces,
      useAttentionItems,
      t: locale.bind(COMPANY_NS),
    }))
    expect(activeHoverHost.textContent ?? '').toContain('CEO')
    expect(activeHoverHost.textContent ?? '').not.toContain(archivedGhostTitle)

    // Consumer 2: Real booted CompanyHqPanel slot MUST exclude archived CFO session AND react cleanly to live en↔zh
    const hqMainEntry = slots.entries('main').find(e => e.options.key === COMPANY_HQ_PANEL_ID)
    expect(hqMainEntry, 'CompanyHqPanel slot registered').toBeDefined()
    const hqInjected = hqMainEntry!.inject?.() ?? {}
    const hqHooks = (hqInjected as { readonly hooks?: Record<string, { getSnapshot(): unknown }> }).hooks ?? {}
    const hqHookProps = Object.fromEntries(
      Object.entries(hqHooks).map(([name, src]) => [
        `use${name.charAt(0).toUpperCase()}${name.slice(1)}`,
        (sel: (v: unknown) => unknown) => sel(src.getSnapshot()),
      ]),
    )

    const buildHqProps = (tFn: CompanyT): Record<string, unknown> => ({
      renderSlot: () => null,
      renderFactorySlot: () => null,
      SessionProvider: ({ children }: { children?: unknown }) => children,
      useSessions,
      useWorkspaces,
      useProjection,
      ...hqInjected,
      ...hqHookProps,
      t: tFn,
    })

    locale.setLocale('zh')
    const hqHost = document.createElement('div')
    document.body.append(hqHost)
    const hqRoot = createRoot(hqHost)
    mountedRoots.push({ unmount: () =>{  hqRoot.unmount() }, host: hqHost })

    await act(async () => {
      hqRoot.render(createElement(hqMainEntry!.component, buildHqProps(locale.bind(COMPANY_NS))))
      await Promise.resolve()
    })
    expect(hqHost.textContent ?? '').toContain(companyZh['hq.panel'])
    expect(hqHost.textContent ?? '', 'archived session must never leak into HQ panel').not.toContain(archivedGhostTitle)

    // Live switch to English without unmounting
    locale.setLocale('en')
    await act(async () => {
      hqRoot.render(createElement(hqMainEntry!.component, buildHqProps(locale.bind(COMPANY_NS))))
      await Promise.resolve()
    })
    expect(hqHost.textContent ?? '').toContain(companyEn['hq.panel'])
    expect(hqHost.textContent ?? '').not.toContain(archivedGhostTitle)
    assertEnglishUiClean(hqHost.textContent ?? '', 'CompanyHqPanel live en switch')

    // Switch back to Chinese
    locale.setLocale('zh')
    await act(async () => {
      hqRoot.render(createElement(hqMainEntry!.component, buildHqProps(locale.bind(COMPANY_NS))))
      await Promise.resolve()
    })
    expect(hqHost.textContent ?? '').toContain(companyZh['hq.panel'])
  })

  it('SignoffComposerCard enforces DOM focus, keyboard Enter/Escape, matched.key submitting-state isolation, zh↔en switch, and !answerable guard', async () => {
    const answersA: string[] = []
    const answersB: string[] = []
    const tZh = makeT('zh')
    const tEn = makeT('en')

    const makePending = (
      key: string,
      answers: string[],
      answerable = true,
    ): SignoffPendingInteraction => ({
      kind: 'approval',
      key,
      toolName: 'request_signoff',
      reason: `line: margin\nsummary: Approve ${key}`,
      answerable,
      answer: async (outcome) => { answers.push(outcome) },
    })

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    mountedRoots.push({ unmount: () =>{  root.unmount() }, host })

    // 1) Read-only (!answerable): zh → en re-render, and Enter/Escape MUST NOT invoke answer
    await act(async () => {
      root.render(createElement(SignoffComposerCard as ComponentType<Record<string, unknown>>, {
        matched: makePending('req-ro', answersA, false),
        t: tZh,
      }))
      await Promise.resolve()
    })
    expect(host.textContent ?? '').toContain(companyZh['signoff.rejectReadOnly'])
    await act(async () => {
      root.render(createElement(SignoffComposerCard as ComponentType<Record<string, unknown>>, {
        matched: makePending('req-ro', answersA, false),
        t: tEn,
      }))
      await Promise.resolve()
    })
    assertEnglishUiClean(host.textContent ?? '', 'SignoffComposerCard !answerable en')
    const cardRo = host.firstElementChild as HTMLElement
    expect(cardRo).not.toBeNull()
    await act(async () => {
      cardRo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      cardRo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await Promise.resolve()
    })
    expect(answersA, '!answerable card must not submit via keyboard').toEqual([])

    // 2) Answerable req-1: auto-focuses card when activeElement is body; outside input focus blocks Enter
    await act(async () => {
      root.render(createElement(SignoffComposerCard as ComponentType<Record<string, unknown>>, {
        matched: makePending('req-1', answersA, true),
        t: tEn,
      }))
      await Promise.resolve()
    })
    const card1 = host.firstElementChild as HTMLElement
    expect(document.activeElement, 'answerable SignoffComposerCard should receive initial DOM focus').toBe(card1)

    const outsideInput = document.createElement('input')
    document.body.append(outsideInput)
    outsideInput.focus()
    expect(document.activeElement).toBe(outsideInput)
    await act(async () => {
      card1.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await Promise.resolve()
    })
    expect(answersA, 'Enter must be ignored when DOM focus is outside the card').toEqual([])
    outsideInput.remove()

    card1.focus()
    expect(document.activeElement).toBe(card1)
    await act(async () => {
      card1.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await Promise.resolve()
    })
    expect(answersA).toEqual(['allowed-once'])

    // 3) Switch matched.key to req-2: Escape rejects req-2 cleanly without leaking req-1's submitting/waitingRef state
    await act(async () => {
      root.render(createElement(SignoffComposerCard as ComponentType<Record<string, unknown>>, {
        matched: makePending('req-2', answersB, true),
        t: tEn,
      }))
      await Promise.resolve()
    })
    const card2 = host.firstElementChild as HTMLElement
    await act(async () => {
      card2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await Promise.resolve()
    })
    expect(answersB).toEqual(['rejected'])
  })

  it('registerAttentionObservers tracks live pending while in-flight, clears on settle/error, and never blocks next() on malformed payloads', async () => {
    const registry = createAttentionRegistry()
    const handlers = new Map<string, (this: unknown, request: never, next: () => unknown) => unknown>()
    const dispose = registerAttentionObservers({
      remote: {
        $on: (event, handler) => {
          handlers.set(event, handler)
          return () => { handlers.delete(event) }
        },
      },
      sessions: { scopeOf: owner => (owner === 'owner-ceo' ? 'sess-ceo' : undefined) },
      attention: registry,
    })

    const onApproval = handlers.get('approval/request')!
    const onQuestion = handlers.get('user-questions/request')!
    expect(onApproval).toBeTypeOf('function')
    expect(onQuestion).toBeTypeOf('function')

    // Malformed payloads MUST delegate to next() without throwing and leave zero stuck entries
    const callApproval = (payload: unknown, next: () => Promise<string>) =>
      Reflect.apply(onApproval, 'owner-ceo', [payload, next]) as Promise<string>
    const callQuestion = (payload: unknown, next: () => Promise<string>) =>
      Reflect.apply(onQuestion, 'owner-ceo', [payload, next]) as Promise<string>
    for (const bad of [null, undefined, {}, { questions: 'not-an-array' }, { id: 123, toolName: null }]) {
      let nextCalls = 0
      const resA = await callApproval(bad, () => { nextCalls += 1; return Promise.resolve('ok-a') })
      const resQ = await callQuestion(bad, () => { nextCalls += 1; return Promise.resolve('ok-q') })
      expect(resA).toBe('ok-a')
      expect(resQ).toBe('ok-q')
      expect(nextCalls).toBe(2)
    }
    expect(registry.snapshot()).toHaveLength(0)

    // In-flight valid payloads appear in registry while pending, then clear on both resolve and reject
    let resolveApproval!: (v: string) => void
    const pendingApproval = callApproval(
      { id: 'apr-1', toolName: 'request_signoff', reason: 'Need executive signoff' },
      () => new Promise<string>((resolve) => { resolveApproval = resolve }),
    )
    let rejectQuestion!: (e: Error) => void
    const pendingQuestion = callQuestion(
      { questions: [{ id: 'q1', header: 'Scope', question: 'Ship v1?' }] },
      () => new Promise<string>((_resolve, reject) => { rejectQuestion = reject }),
    )

    const live = registry.snapshot()
    expect(live.map(i => i.kind).sort()).toEqual(['approval', 'question'])
    expect(live.every(i => i.sessionId === 'sess-ceo')).toBe(true)

    resolveApproval('allowed-once')
    expect(await pendingApproval).toBe('allowed-once')
    rejectQuestion(new Error('user dismissed'))
    await expect(pendingQuestion).rejects.toThrow('user dismissed')
    expect(registry.snapshot(), 'settled and rejected requests must both clear').toHaveLength(0)

    dispose()
    expect(handlers.size).toBe(0)
  })

  it('SlotTestRuntime drives registerSessionChrome through production SlotRenderer with live locale updates and clean HMR dispose', async () => {
    const runtime = await SlotTestRuntime.create()
    try {
      const locale = new LocaleRuntime(runtime.ctx)
      runtime.ctx.provide('locale', locale)
      runtime.slots.installLocale(locale)
      locale.register(COMPANY_NS, { zh: companyZh, en: companyEn })
      locale.setLocale('zh')

      const ceoId = await runtime.sessions.add({
        id: 'sess-slot-runtime-ceo',
      })
      act(() => {
        runtime.sessions.list.update((draft) => {
          draft.projectionsBySession = {
            ...draft.projectionsBySession,
            [ceoId]: {
              revision: 1,
              values: { agentPreset: 'ceo', agentTeam: { tasks: [{ status: 'in_progress' }] } },
            },
          }
        })
      })

      await declareTestSlots(runtime, {
        'sidebar.session.row.hover': { kind: 'list', scope: 'root' },
        'sidebar.workspaces.session.menu.item': { kind: 'list', scope: 'root' },
      })

      const attentionObs = {
        getSnapshot: () => [{ jumpTo: ceoId, kind: 'approval' as const, label: 'Signoff' }],
        subscribe: () => () => {},
      }
      const provider = await runtime.mount({
        inject: ['slots', 'locale'],
        apply: (ctx: typeof runtime.ctx) => {
          registerSessionChrome(ctx, {
            attentionObservable: attentionObs,
            openHqOverview: () => {},
            openHqCultivation: () => {},
          })
        },
      })

      const view = Reflect.apply(
        Reflect.get(runtime, 'renderSlot'),
        runtime,
        ['sidebar.session.row.hover', { sessionId: ceoId }],
      ) as ReturnType<SlotTestRuntime['renderSlot']>
      expect(view.container.textContent ?? '').toContain('CEO')
      expect(view.container.textContent ?? '').toContain(companyZh['sessionPulse.pending'].replace('{count}', '1'))

      // Real SlotRenderer reacts to locale.setLocale('en') with ZERO manual re-render!
      act(() => { locale.setLocale('en') })
      expect(view.container.textContent ?? '').toContain(companyEn['sessionPulse.pending'].replace('{count}', '1'))
      assertEnglishUiClean(view.container.textContent ?? '', 'SlotTestRuntime live locale switch')

      // HMR-safety: disposing provider fiber removes slot entry and clears rendered DOM
      await provider.dispose()
      expect(view.container.textContent?.trim()).toBe('')
    } finally {
      await runtime.dispose()
    }
  })
})
