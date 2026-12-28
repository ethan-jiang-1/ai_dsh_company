// @vitest-environment happy-dom
/**
 * Direct SlotTestRuntime + Cordis lifecycle test for `packages/company-pack/src/client/ux/register-s2-ux.ts`.
 *
 * Proves (keyless, ~20ms):
 * 1. `registerWaveS2Ux` registers the `@` company role trigger source on `inputTriggers` and the
 *    Alt+Shift+1/2/3 fixed shortcuts + input observer on `shortcuts` with `returnToMain` protection
 *    when HQ occupies the main panel.
 * 2. Full HMR `handle.dispose()` cleanly unregisters BOTH the role trigger source, all fixed
 *    shortcuts, and the input observer (zero leaked registrations or dangling listeners).
 *
 * Does NOT prove: browser keyboard dispatch across OS IME layouts (covered by `company-triggers-shortcuts.spec.ts`).
 */
import { act, createElement, useEffect, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { registerWaveS2Ux } from '../../../packages/company-pack/src/client/ux/register-s2-ux.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { createCompanyIdentityStore } from '../../../packages/company-pack/src/client/contract/company-identity.ts'
import { registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

describe('registerWaveS2Ux (SlotTestRuntime + HMR dispose)', () => {
  it('registers @ role trigger + Alt+Shift+1/2/3 shortcuts and tears all down on dispose() · BUG-549', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const openTab = vi.fn((id: string) => {
        if (sidebar.mounted.getSnapshot() === undefined) {
          throw new Error(`sidebarRight: no session surface is mounted (${id})`)
        }
      })
      const sidebar = harness.provideSidebarRight({ initialMounted: undefined, onOpenTab: openTab })
      const selectPanel = vi.fn(() => {
        sidebar.setMounted('s-main' as never)
      })
      harness.provideLayout(selectPanel)

      const triggerSources = new Set<{ readonly name?: string; readonly trigger?: string }>()
      harness.ctx.provide('inputTriggers', {
        registerSource: (src: { readonly name?: string; readonly trigger?: string }) => {
          triggerSources.add(src)
          return () => { triggerSources.delete(src) }
        },
      } as never)

      const fixedShortcuts = new Map<string, { readonly id: string }>()
      const observers = new Set<(input: unknown) => void>()
      harness.ctx.provide('shortcuts', {
        registerFixed: (def: { readonly id: string }) => {
          fixedShortcuts.set(def.id, def)
          return () => { fixedShortcuts.delete(def.id) }
        },
        observeFixedInput: (fn: (input: unknown) => void) => {
          observers.add(fn)
          return () => { observers.delete(fn) }
        },
      } as never)

      const hubStore = createHubSubViewStore()
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS2Ux(ctx, { hubStore })
      })

      expect(triggerSources.size).toBe(1)
      // 负例留证 2026-12-05：BUG-549 —— @ 角色源不校验会话预设 ⇒ standard 会话仍弹「公司角色」；本断言红；按 readPresetOf 门控后绿。
      await harness.sessions.add({ id: 's-std' })
      await harness.setSessionProjection('s-std', { agentPreset: 'standard' })
      await harness.sessions.add({ id: 's-ceo' })
      await harness.setSessionProjection('s-ceo', { agentPreset: 'ceo' })
      const releaseMainCeo = harness.runtime.sessions.retain('s-ceo' as SessionId, { source: 'mainView' })
      const roleSource = [...triggerSources][0] as {
        candidates: (
          session: { sessionId: SessionId },
          req: { query: string; position: string; drilled: boolean; signal: AbortSignal },
        ) => Promise<readonly unknown[]>
      }
      const triggerRequest = { query: '', position: 'inline', drilled: false, signal: new AbortController().signal }
      expect(await roleSource.candidates({ sessionId: 's-std' as SessionId }, triggerRequest)).toHaveLength(0)
      expect(await roleSource.candidates({ sessionId: 's-unknown' as SessionId }, triggerRequest)).toHaveLength(0)
      expect(await roleSource.candidates({ sessionId: 's-ceo' as SessionId }, triggerRequest)).toHaveLength(6)
      // BUG-863：支援 preset 子代理经根会话继承 ceo 身份，不得让 @ 提及返回空。
      await harness.sessions.add({ id: 's-sub-support', summary: { blank: false, origin: 'subagent', parentId: 's-ceo' as SessionId } })
      await harness.setSessionProjection('s-sub-support', { agentPreset: 'worker-research' })
      expect(await roleSource.candidates({ sessionId: 's-sub-support' as SessionId }, triggerRequest)).toHaveLength(6)
      expect(fixedShortcuts.size).toBe(3)
      expect(observers.size).toBe(1)

      // Dispatch Alt+Shift+1 while HQ occupies main panel -> returns to main, then opens ops tab
      const consume = vi.fn()
      for (const observer of observers) {
        observer({
          type: 'keydown',
          context: { modal: null, region: 'main' },
          gesture: { code: 'Digit1', alt: true, shift: true, control: false, meta: false, composing: false, defaultPrevented: false, repeat: false },
          consume,
        })
      }
      expect(consume).toHaveBeenCalledOnce()
      expect(selectPanel).toHaveBeenCalledWith(null)
      expect(openTab).toHaveBeenCalledWith('company-ops')
      expect(hubStore.store.getSnapshot().ops).toBe('presence')

      // 负例留证 2026-12-07：BUG-618 —— registerWaveS2Ux 未传 canOpen 门控 ⇒ mainView 为 standard 或工坊会话时 Alt+Shift+1 仍弹出作战室；补门控后绿。BUG-618
      releaseMainCeo.release()
      const releaseMainStd = harness.runtime.sessions.retain('s-std' as SessionId, { source: 'mainView' })
      sidebar.setMounted('s-std' as SessionId)
      const blockedConsume = vi.fn()
      for (const observer of observers) {
        observer({
          type: 'keydown',
          context: { modal: null, region: 'main' },
          gesture: { code: 'Digit1', alt: true, shift: true, control: false, meta: false, composing: false, defaultPrevented: false, repeat: false },
          consume: blockedConsume,
        })
      }
      expect(blockedConsume).not.toHaveBeenCalled()
      expect(openTab).toHaveBeenCalledTimes(1)
      releaseMainStd.release()

      // HMR dispose must cleanly remove trigger source, all 3 fixed shortcuts, and the input observer
      await handle.dispose()
      expect(triggerSources.size).toBe(0)
      expect(fixedShortcuts.size).toBe(0)
      expect(observers.size).toBe(0)
    } finally {
      await harness.dispose()
    }
  })

  // 负例留证 2026-12-07：BUG-593 —— sidebar.right.tab.guide chain 槽 select 恒返回 true 或返回 false（DSH chain 槽仅认 null 为放弃）
  // ⇒ 非公司 standard 会话与内嵌培养工坊被劫持，无法回落 DSH 0.2.2 原生 GuideBody；本用例红；对非公司与工坊会话返回 null 并经真 renderSlotChain 验证回落原生 fallback 后绿。
  it('BUG-593：sidebar.right.tab.guide chain 槽仅命中公司会话，standard 会话与内嵌培养工坊返回 null 让渡原生 GuideBody', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      type GuideTabInfoHook = ReturnType<NonNullable<Parameters<typeof harness.runtime.declare>[0]['sidebar.right.tab.guide']>['inject']['hooks']['tabInfo']>
      type GuideTabInfoVal = ReturnType<GuideTabInfoHook>
      const tabInfoStub: Partial<GuideTabInfoVal> = {
        tab: {
          id: 'tab-guide' as GuideTabInfoVal['tab']['id'],
          contentId: 'guide',
          actions: { openTab: vi.fn(), close: vi.fn() } as Partial<GuideTabInfoVal['tab']['actions']> as GuideTabInfoVal['tab']['actions'],
        } as Partial<GuideTabInfoVal['tab']> as GuideTabInfoVal['tab'],
        sidebar: { expanded: true, fullscreen: false } as Partial<GuideTabInfoVal['sidebar']> as GuideTabInfoVal['sidebar'],
        panel: { id: 'pane-1' as GuideTabInfoVal['panel']['id'], isFloating: false },
      }
      const useTabInfoStub: GuideTabInfoHook = () => tabInfoStub as GuideTabInfoVal

      await harness.sessions.add({ id: 's-ceo-g' })
      await harness.setSessionProjection('s-ceo-g', { agentPreset: 'ceo' })
      await harness.sessions.add({ id: 's-std-g' })
      await harness.setSessionProjection('s-std-g', { agentPreset: 'standard' })
      await harness.sessions.add({ id: 's-wk-g' })
      await harness.setSessionProjection('s-wk-g', { agentPreset: 'cfo' })

      const refCeo = harness.runtime.sessions.retain('s-ceo-g' as SessionId, { source: 'mainView' })
      const refStd = harness.runtime.sessions.retain('s-std-g' as SessionId, { source: 'mainView' })
      const refWk = harness.runtime.sessions.retain('s-wk-g' as SessionId, { source: 'mainView' })
      let currentRef = refCeo
      const listeners = new Set<() => void>()
      const switchSession = async (nextRef: typeof refCeo, nextId: SessionId): Promise<void> => {
        sidebar.setMounted(nextId)
        currentRef = nextRef
        await act(async () => {
          for (const fn of listeners) fn()
        })
      }

      const sidebar = harness.provideSidebarRight({ initialMounted: 's-ceo-g' as SessionId })
      const provideService = (name: string, impl: object): void => {
        (harness.ctx as { provide(serviceName: string, serviceImpl: object): void }).provide(name, impl)
      }
      const EMPTY_GUIDE: readonly unknown[] = []
      provideService('sidebarRightTabs', { guide: () => EMPTY_GUIDE, subscribe: () => () => {} })
      provideService('inputTriggers', { registerSource: () => () => {} })
      provideService('shortcuts', { registerFixed: () => () => {}, observeFixedInput: () => () => {} })

      const nativeFallback = createElement('div', { 'data-native-guide-fallback': 'true' }, 'Native GuideBody')
      await harness.runtime.root.declare(
        {
          'sidebar.right.tab.guide': {
            kind: 'chain',
            scope: 'session',
            inject: { hooks: { tabInfo: () => useTabInfoStub } },
          },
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
            children: renderSlotChain(
              'sidebar.right.tab.guide',
              {},
              Object.assign({ fallback: nativeFallback }, { hookContext: useTabInfoStub }),
            ),
          })
        },
      )

      const hubStore = createHubSubViewStore()
      await harness.mountPlugin((ctx) => {
        registerWaveS2Ux(ctx, { hubStore })
      })

      const view = harness.runtime.renderRoot()
      const entries = harness.ctx.slots.entriesOfSlot('sidebar.right.tab.guide')
      expect(entries).toHaveLength(1)
      const guideEntry = entries[0]
      expect(guideEntry?.select).toBeTypeOf('function')
      const invokeSelect = (): unknown => Reflect.apply(guideEntry!.select!, undefined, [{}])

      // 1) 公司会话：select 返回 true，真实 renderSlotChain 渲染 CompanyGuideHub（今日案头）
      expect(invokeSelect()).toBe(true)
      expect(view.container.querySelector('[data-company-guide]')).not.toBeNull()
      expect(view.container.querySelector('[data-native-guide-fallback]')).toBeNull()

      // 2) 非公司 standard 会话：select 返回 null（DSH chain 放弃协议），真实 renderSlotChain 回落原生 GuideBody fallback
      await switchSession(refStd, 's-std-g' as SessionId)
      expect(invokeSelect()).toBeNull()
      expect(view.container.querySelector('[data-native-guide-fallback]')).not.toBeNull()
      expect(view.container.querySelector('[data-company-guide]')).toBeNull()

      // 3) 内嵌培养工坊会话：select 返回 null，真实 renderSlotChain 回落原生 fallback
      const releaseWorkshop = registerEmbeddedWorkshopSession('s-wk-g' as SessionId)
      try {
        await switchSession(refWk, 's-wk-g' as SessionId)
        expect(invokeSelect()).toBeNull()
        expect(view.container.querySelector('[data-native-guide-fallback]')).not.toBeNull()
        expect(view.container.querySelector('[data-company-guide]')).toBeNull()

        // 负例留证 2026-12-07：BUG-618 —— sidebarRight.mounted 为 undefined 且当前 mainView 为 standard/工坊时 select 返回 true ⇒ 把 standard
        // 会话困在中性兜底页；回看 mainView 并对 standard/工坊返回 null 后绿。BUG-618
        await switchSession(refStd, 's-std-g' as SessionId)
        refCeo.release()
        refWk.release()
        sidebar.setMounted(undefined)
        expect(invokeSelect()).toBeNull()
      } finally {
        releaseWorkshop()
      }
    } finally {
      await harness.dispose()
    }
  })
})

/**
 * `registerWaveS2Ux` 边界补测：
 * - identityStore 包装的 observable 真读 store、订阅/退订真实广播；
 * - guide 槽注入的 openFinal / openSplit 走真实右栏资源地址与分栏导航；
 * - 无 mounted 且无 mainView 时 guide select 返回 true（接管空态）；
 * - 内嵌培养工坊 / root 解析不到的 subagent 仍走 controlPresetOf 的分支而不泄漏角色候选。
 */
describe('registerWaveS2Ux 边界补测', () => {
  it('identity observable、guide openFinal/openSplit、无 mainView 的 select 与工坊/无根 subagent 门控', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const openResource = vi.fn()
      const openTab = vi.fn()
      const sidebar = harness.provideSidebarRight({
        initialMounted: 's-main' as SessionId,
        onOpenResource: openResource,
        onOpenTab: openTab,
      })
      harness.provideLayout(vi.fn())

      type TriggerSource = Parameters<ClientContext['inputTriggers']['registerSource']>[0]
      const triggerSources = new Set<TriggerSource>()
      const inputTriggers: ClientContext['inputTriggers'] = {
        registerSource: (src) => {
          triggerSources.add(src)
          return () => { triggerSources.delete(src) }
        },
        sessionOf: () => { throw new Error('inputTriggers.sessionOf is not used in this spec') },
      }
      harness.ctx.provide('inputTriggers', inputTriggers)
      const shortcuts = {
        registerFixed: () => () => {},
        observeFixedInput: () => () => {},
      }
      harness.ctx.provide('shortcuts', shortcuts)
      const sidebarRightTabs = {
        guide: () => [],
        subscribe: () => () => {},
      }
      harness.ctx.provide('sidebarRightTabs', sidebarRightTabs)

      const hubStore = createHubSubViewStore()
      const identityStore = createCompanyIdentityStore()
      identityStore.set({ company: 'Acme', productName: 'Probe', productType: 'software', timeZone: 'UTC' })

      await harness.sessions.add({ id: 's-main' })
      await harness.setSessionProjection('s-main', { agentPreset: 'ceo' })
      await harness.sessions.add({ id: 's-wk' })
      await harness.setSessionProjection('s-wk', { agentPreset: 'cfo' })
      await harness.sessions.add({ id: 's-orphan-sub', summary: { origin: 'subagent' } })
      await harness.setSessionProjection('s-orphan-sub', { agentPreset: 'ceo' })

      // guide 是 chain 槽：必须声明后 slots.inject 的注册回调才会落 entry。
      type GuideTabInfoHook = ReturnType<
        NonNullable<Parameters<typeof harness.runtime.declare>[0]['sidebar.right.tab.guide']>['inject']['hooks']['tabInfo']
      >
      type GuideTabInfoValue = ReturnType<GuideTabInfoHook>
      const useTabInfoStub: GuideTabInfoHook = () => ({} as Partial<GuideTabInfoValue> as GuideTabInfoValue)
      await harness.runtime.root.declare(
        {
          'sidebar.right.tab.guide': {
            kind: 'chain',
            scope: 'session',
            inject: { hooks: { tabInfo: () => useTabInfoStub } },
          },
        },
        () => null,
      )

      const releaseWorkshop = registerEmbeddedWorkshopSession('s-wk' as SessionId)
      try {
        await harness.mountPlugin((ctx) => {
          registerWaveS2Ux(ctx, { hubStore, identityStore })
        })

        const guideEntry = harness.slotEntries('sidebar.right.tab.guide')[0]
        const injected = guideEntry?.inject?.() as {
          hooks: {
            identity: {
              getSnapshot: () => unknown
              subscribe: (listener: () => void) => () => void
            }
          }
          openSplit: (preset: string) => void
          openFinal: (sessionId: SessionId, path: string) => void
        } | undefined
        expect(injected).toBeDefined()

        expect(injected!.hooks.identity.getSnapshot()).toEqual(identityStore.get())
        let notified = 0
        const off = injected!.hooks.identity.subscribe(() => { notified += 1 })
        identityStore.set({ company: 'Acme 2', productName: '', productType: '', timeZone: 'UTC' })
        expect(notified).toBe(1)
        off()
        identityStore.set({ company: 'Acme 3', productName: '', productType: '', timeZone: 'UTC' })
        expect(notified).toBe(1)

        injected!.openFinal('s-main' as SessionId, '.dsh-company/deliverables/m1/final.md')
        expect(openResource).toHaveBeenCalledWith(expect.stringContaining('.dsh-company/deliverables/m1/final.md'))
        injected!.openSplit('ops')
        expect(openTab).toHaveBeenCalledWith('company-ops')
        expect(hubStore.store.getSnapshot().ops).toBe('presence')

        const triggerRequest = { query: '', position: 'inline' as const, drilled: false, signal: new AbortController().signal }
        const source = [...triggerSources][0]!
        // 内嵌培养工坊：controlPresetOf 直接 null，不给角色候选。
        expect(await source.candidates({ sessionId: 's-wk' as SessionId }, triggerRequest)).toHaveLength(0)
        // origin=subagent 且没有 parentId ⇒ resolveRootSessionId undefined，回退 sessionId 自身 preset=ceo。
        expect(await source.candidates({ sessionId: 's-orphan-sub' as SessionId }, triggerRequest)).toHaveLength(6)

        // 无 mounted 且没有任何 mainView 保留者 ⇒ guide select 接管空态（返回 true 而不是 null）。
        expect(harness.sessions.list.getSnapshot().byId['s-main' as SessionId]?.retainedBy?.mainView ?? 0).toBe(0)
        sidebar.setMounted(undefined)
        expect(guideEntry?.select?.({})).toBe(true)
      } finally {
        releaseWorkshop()
      }
    } finally {
      await harness.dispose()
    }
  })
})
