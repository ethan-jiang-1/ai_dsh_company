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
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { registerWaveS2Ux } from '../../../packages/company-pack/src/client/ux/register-s2-ux.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/tabs/hub-subview-store.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'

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
      await harness.sessions.add({ id: 's-std' as SessionId })
      await harness.setSessionProjection('s-std' as SessionId, { agentPreset: 'standard' })
      await harness.sessions.add({ id: 's-ceo' as SessionId })
      await harness.setSessionProjection('s-ceo' as SessionId, { agentPreset: 'ceo' })
      const roleSource = [...triggerSources][0] as {
        candidates: (session: { sessionId: SessionId }, req: { query: string; position: string; drilled: boolean; signal: AbortSignal }) => Promise<readonly unknown[]>
      }
      const triggerRequest = { query: '', position: 'inline', drilled: false, signal: new AbortController().signal }
      expect(await roleSource.candidates({ sessionId: 's-std' as SessionId }, triggerRequest)).toHaveLength(0)
      expect(await roleSource.candidates({ sessionId: 's-unknown' as SessionId }, triggerRequest)).toHaveLength(0)
      expect(await roleSource.candidates({ sessionId: 's-ceo' as SessionId }, triggerRequest)).toHaveLength(6)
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

      // HMR dispose must cleanly remove trigger source, all 3 fixed shortcuts, and the input observer
      await handle.dispose()
      expect(triggerSources.size).toBe(0)
      expect(fixedShortcuts.size).toBe(0)
      expect(observers.size).toBe(0)
    } finally {
      await harness.dispose()
    }
  })
})
