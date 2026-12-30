// @vitest-environment happy-dom
/**
 * Day-0 onboarding UX (`onboarding-state.ts` + `onboarding-ux.tsx` + `registerWaveS2Ux` wiring).
 *
 * Proves:
 * 1. Pure graduation state machine separates user-level onboarding from workspace sample charter,
 *    handles missing/throwing storage safely, graduates on formal motion OR 3 non-blank company
 *    sessions OR explicit dismiss, and ignores archived/workshop/subagent/non-company rows.
 * 2. `CompanyInputPlaceholder` renders role-specific zh/en guidance for all 6 company roles on
 *    real `SlotTestRuntime` (`renderSlotChain`) and yields `null` on `standard` and embedded
 *    workshop sessions.
 * 3. `CompanyDay0ComposerDock` shows 3 prefill-only capsules on ungraduated blank company sessions,
 *    hides as soon as the user types, graduates, or clicks dismiss (persisting across workspaces),
 *    and disposes cleanly on HMR unload in `SlotTestRuntime`.
 *
 * Does NOT prove: live Chromium layout/contrast or real-model compliance (covered by `ui-scene` & evals).
 */
import { act, createElement, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import {
  deriveUserOnboardingGraduated,
  dismissUserOnboarding,
  isLiveDeskSeen,
  markLiveDeskSeen,
  ONBOARDING_DESK_SEEN_KEY,
  ONBOARDING_GRADUATED_KEY,
  type OnboardingStorageLike,
} from '../../../packages/company-pack/src/client/ux/onboarding-state.ts'
import {
  COMPANY_DAY0_DOCK_ID,
  COMPANY_INPUT_PLACEHOLDER_ID,
  CompanyDay0ComposerDock,
  type CompanyDay0ComposerDockProps,
} from '../../../packages/company-pack/src/client/ux/onboarding-ux.tsx'
import { registerWaveS2Ux } from '../../../packages/company-pack/src/client/ux/register-s2-ux.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import {
  asSessionId,
  makeCompanyT,
  makeSessionsMapHook,
  makeWorkspacesHook,
} from '../../support/typed-client-fixtures.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

function makeMemoryStorage(): OnboardingStorageLike & { readonly map: Map<string, string> } {
  const map = new Map<string, string>()
  return {
    map,
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value) },
  }
}

const THROWING_STORAGE: OnboardingStorageLike = {
  getItem: () => { throw new Error('storage disabled') },
  setItem: () => { throw new Error('storage disabled') },
}

describe('onboarding-state (user-level graduation & desk seen)', () => {
  it('stays ungraduated on fresh blank/standard/subagent sessions and tolerates throwing storage', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const storage = makeMemoryStorage()
      const snap = {
        byId: {
          's-blank': { id: 's-blank', blank: true, origin: 'human', projectionValues: { agentPreset: 'ceo' } },
          's-std-1': { id: 's-std-1', blank: false, origin: 'human', projectionValues: { agentPreset: 'standard', companySessionPulse: { delegationCount: 5 } } },
          's-std-2': { id: 's-std-2', blank: false, origin: 'human', projectionValues: { agentPreset: 'standard' } },
          's-std-3': { id: 's-std-3', blank: false, origin: 'human', projectionValues: { agentPreset: 'standard' } },
          's-sub-1': { id: 's-sub-1', blank: false, origin: 'subagent', projectionValues: { agentPreset: 'cfo' } },
          's-sub-2': { id: 's-sub-2', blank: false, origin: 'subagent', projectionValues: { agentPreset: 'cmo' } },
          's-sub-3': { id: 's-sub-3', blank: false, origin: 'subagent', projectionValues: { agentPreset: 'coo' } },
        },
      }
      expect(deriveUserOnboardingGraduated(snap, new Set(), storage)).toBe(false)
      expect(deriveUserOnboardingGraduated(snap, new Set(), THROWING_STORAGE)).toBe(false)
      expect(isLiveDeskSeen(THROWING_STORAGE)).toBe(false)
      expect(() => { markLiveDeskSeen(THROWING_STORAGE) }).not.toThrow()
      expect(() => { dismissUserOnboarding(THROWING_STORAGE) }).not.toThrow()
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('graduates on formal motion, on 3 non-blank company sessions, or on explicit dismiss; ignores archived & workshop rows', () => {
    const s1 = makeMemoryStorage()
    const releaseWorkshop = registerEmbeddedWorkshopSession('s-wk' as SessionId)
    try {
      expect(deriveUserOnboardingGraduated({
        byId: {
          's-arch': { id: 's-arch', blank: false, origin: 'human', projectionValues: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2 } } },
          's-wk': { id: 's-wk', blank: false, origin: 'human', projectionValues: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2 } } },
          's-1': { id: 's-1', blank: false, origin: 'human', projectionValues: { agentPreset: 'ceo' } },
          's-2': { id: 's-2', blank: false, origin: 'human', projectionValues: { agentPreset: 'cfo' } },
        },
      }, new Set(['s-arch']), s1)).toBe(false)

      expect(deriveUserOnboardingGraduated({
        byId: {
          's-1': { id: 's-1', blank: false, origin: 'human', projectionValues: { agentPreset: 'ceo' } },
          's-2': { id: 's-2', blank: false, origin: 'human', projectionValues: { agentPreset: 'cfo' } },
          's-3': { id: 's-3', blank: false, origin: 'human', projectionValues: { agentPreset: 'cmo' } },
        },
      }, new Set(), s1)).toBe(true)

      expect(deriveUserOnboardingGraduated({
        byId: {
          's-formal': { id: 's-formal', blank: false, origin: 'human', projectionValues: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1 } } },
        },
      }, new Set(), s1)).toBe(true)

      dismissUserOnboarding(s1)
      expect(s1.map.get(ONBOARDING_GRADUATED_KEY)).toBe('1')
      expect(deriveUserOnboardingGraduated({ byId: {} }, new Set(), s1)).toBe(true)

      expect(isLiveDeskSeen(s1)).toBe(false)
      markLiveDeskSeen(s1)
      expect(s1.map.get(ONBOARDING_DESK_SEEN_KEY)).toBe('1')
      expect(isLiveDeskSeen(s1)).toBe(true)
    } finally {
      releaseWorkshop()
    }
  })
})

describe('CompanyInputPlaceholder & CompanyDay0ComposerDock', () => {
  it('renders role-aware zh/en placeholders on real SlotTestRuntime, yields on standard/workshop, and disposes cleanly', async () => {
    const harness = await createCompanySlotRuntime('zh')
    const releaseWorkshop = registerEmbeddedWorkshopSession('s-wk-rt' as SessionId)
    try {
      const roles = ['ceo', 'cmo', 'vp-eng', 'vp-sales', 'coo', 'cfo'] as const
      const refs = new Map<string, ReturnType<typeof harness.runtime.sessions.retain>>()
      for (const role of roles) {
        const sid = `s-${role}` as SessionId
        await harness.sessions.add({ id: sid, summary: { blank: true } })
        await harness.setSessionProjection(sid, { agentPreset: role })
        refs.set(role, harness.runtime.sessions.retain(sid, { source: 'mainView' }))
      }
      await harness.sessions.add({ id: 's-std-rt', summary: { blank: true } })
      await harness.setSessionProjection('s-std-rt', { agentPreset: 'standard' })
      const refStd = harness.runtime.sessions.retain('s-std-rt' as SessionId, { source: 'mainView' })
      await harness.sessions.add({ id: 's-wk-rt', summary: { blank: true } })
      await harness.setSessionProjection('s-wk-rt', { agentPreset: 'ceo' })
      const refWk = harness.runtime.sessions.retain('s-wk-rt' as SessionId, { source: 'mainView' })

      let currentRef = refs.get('ceo')!
      let currentId = 's-ceo' as SessionId
      const listeners = new Set<() => void>()
      const switchTarget = async (nextRef: typeof currentRef, nextId: SessionId): Promise<void> => {
        currentRef = nextRef
        currentId = nextId
        await act(async () => {
          for (const listener of listeners) listener()
        })
      }

      const fallback = createElement('span', { 'data-fallback': '' }, 'FALLBACK')
      await harness.runtime.root.declare(
        {
          'conversation.input.placeholder': { kind: 'chain', scope: 'session', inline: true },
          'conversation.input.dock': { kind: 'list', scope: 'session' },
        },
        ({ renderSlotChain, SessionProvider }) => {
          const [, bump] = useState(0)
          useEffect(() => {
            const onUpdate = (): void => { bump(v => v + 1) }
            listeners.add(onUpdate)
            return () => { listeners.delete(onUpdate) }
          }, [])
          return createElement(SessionProvider, {
            session: currentRef,
            children: renderSlotChain('conversation.input.placeholder', { sessionId: currentId }, { fallback }),
          })
        },
      )

      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS2Ux(ctx, { hubStore: createHubSubViewStore() })
      })

      const placeholderEntry = harness.slotEntries('conversation.input.placeholder').find(e => e.options.id === COMPANY_INPUT_PLACEHOLDER_ID)
      expect(placeholderEntry).toBeDefined()
      expect(harness.slotEntries('conversation.input.dock').some(e => e.options.id === COMPANY_DAY0_DOCK_ID)).toBe(true)

      const view = harness.runtime.renderRoot()
      for (const role of roles) {
        const sid = `s-${role}` as SessionId
        await switchTarget(refs.get(role)!, sid)
        expect(placeholderEntry?.select?.({ sessionId: sid })).toBe(true)
        expect(view.container.textContent).toBe(zh[`inputPlaceholder.${role}`])

        await harness.setLocale('en')
        expect(view.container.textContent).toBe(en[`inputPlaceholder.${role}`])
        assertEnglishUiClean(view.container.textContent ?? '', `inputPlaceholder.${role}`)
        await harness.setLocale('zh')
      }

      await switchTarget(refStd, 's-std-rt' as SessionId)
      expect(placeholderEntry?.select?.({ sessionId: 's-std-rt' as SessionId })).toBeNull()
      expect(view.container.querySelector('[data-fallback]')).not.toBeNull()

      await switchTarget(refWk, 's-wk-rt' as SessionId)
      expect(placeholderEntry?.select?.({ sessionId: 's-wk-rt' as SessionId })).toBeNull()
      expect(view.container.querySelector('[data-fallback]')).not.toBeNull()

      view.unmount()
      for (const ref of refs.values()) ref.release()
      refStd.release()
      refWk.release()
      await handle.dispose()
      expect(harness.slotEntries('conversation.input.placeholder')).toHaveLength(0)
      expect(harness.slotEntries('conversation.input.dock')).toHaveLength(0)
    } finally {
      releaseWorkshop()
      await harness.dispose()
    }
  })

  it('CompanyDay0ComposerDock prefills without sending, hides on draft/en clean, and persists dismiss', async () => {
    globalThis.localStorage.clear()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const setDraft = vi.fn()
    const submit = vi.fn()
    const focusComposer = vi.fn()
    const blankSessions = makeSessionsMapHook({
      byId: { 's-ceo': { id: asSessionId('s-ceo'), blank: true } },
      projectionsBySession: { 's-ceo': { values: { agentPreset: 'ceo' } } },
    })

    const baseInputActions: CompanyDay0ComposerDockProps['inputActions'] = {
      insertQuote: () => false,
      captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
      insertText: () => false,
      setDraft,
      persistDraft: () => {},
      addAttachments: () => false,
      removeAttachment: () => {},
      pruneAttachments: () => {},
      submit,
    }
    const renderDock = async (draft: string, dict: typeof zh | typeof en = zh): Promise<void> => {
      const useInput: CompanyDay0ComposerDockProps['useInput'] = sel => sel({
        draft,
        attachmentIds: [],
        draftRev: 0,
        phase: 'plain',
        occurrences: [],
        queue: [],
      })
      const props = {
        sessionId: asSessionId('s-ceo'),
        useSessions: blankSessions,
        useWorkspaces: makeWorkspacesHook(),
        useInput,
        inputActions: baseInputActions,
        focusComposer,
        t: makeCompanyT(dict),
      } satisfies Partial<CompanyDay0ComposerDockProps>
      await act(async () => {
        root.render(createElement(CompanyDay0ComposerDock, props as CompanyDay0ComposerDockProps))
      })
    }

    try {
      await renderDock('', zh)
      expect(host.querySelectorAll('[data-day0-chip]')).toHaveLength(3)

      await act(async () => {
        (host.querySelector('[data-day0-chip="warmup"]') as HTMLButtonElement).click()
      })
      expect(setDraft).toHaveBeenCalledWith(zh['day0.chip.warmup.prompt'])
      expect(focusComposer).toHaveBeenCalledOnce()
      expect(submit).not.toHaveBeenCalled()

      await renderDock('', en)
      assertEnglishUiClean(host.textContent ?? '', 'day0-dock-en')

      await renderDock('hello', zh)
      expect(host.querySelector('[data-company-day0-dock]')).toBeNull()

      await renderDock('', zh)
      expect(host.querySelector('[data-company-day0-dock]')).not.toBeNull()
      await act(async () => {
        (host.querySelector('[data-day0-dismiss]') as HTMLButtonElement).click()
      })
      expect(host.querySelector('[data-company-day0-dock]')).toBeNull()
      expect(globalThis.localStorage.getItem(ONBOARDING_GRADUATED_KEY)).toBe('1')
    } finally {
      globalThis.localStorage.clear()
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})
