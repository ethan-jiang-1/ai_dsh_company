// @vitest-environment happy-dom
/**
 * `registerWaveS2Ux` 边界补测：
 * - identityStore 包装的 observable 真读 store、订阅/退订真实广播；
 * - guide 槽注入的 openFinal / openSplit 走真实右栏资源地址与分栏导航；
 * - 无 mounted 且无 mainView 时 guide select 返回 true（接管空态）；
 * - 内嵌培养工坊 / root 解析不到的 subagent 仍走 controlPresetOf 的分支而不泄漏角色候选。
 */
import { describe, expect, it, vi } from 'vitest'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { registerWaveS2Ux } from '../../../packages/company-pack/src/client/ux/register-s2-ux.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { createCompanyIdentityStore } from '../../../packages/company-pack/src/client/contract/company-identity.ts'
import { registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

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
