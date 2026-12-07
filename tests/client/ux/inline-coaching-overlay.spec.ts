// @vitest-environment happy-dom
/** V6.5 Slice 4：原位 `shell.overlay` 一句话立规矩浮层 + DSH 原生 Toast 一键撤回 + 英文零残中 + HMR 卸载。 */
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { CULTIVATION_CHANGED_EVENT } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import {
  createInlineCoachingStore,
  INLINE_COACHING_OVERLAY_ID,
} from '../../../packages/company-pack/src/client/ux/inline-coaching-overlay.tsx'
import inlineCoachingCss from '../../../packages/company-pack/src/client/ux/inline-coaching-overlay.module.css'
import { registerWaveS1Ux } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

describe('V6.5 Slice 4 · InlineCoachingOverlay (shell.overlay 一句话立规矩 + Toast 一键撤销)', () => {
  it('在真 SlotTestRuntime 挂载 shell.overlay，切角直立规矩、广播刷新、Toast 一键撤回、错误不假成功、en 零残中与 HMR 卸载', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      await rt.runtime.declare({
        'shell.overlay': { kind: 'list', scope: 'root' },
      })
      const executed: string[] = []
      let failNext = true
      const commandsRemote = {
        execute: vi.fn(async (_sid: SessionId, line: string) => {
          executed.push(line)
          if (failNext) {
            failNext = false
            return { ok: true as const, value: { result: { kind: 'error' as const, text: 'temporary busy' } } }
          }
          if (line.startsWith('/cultivation enact')) {
            return {
              ok: true as const,
              value: {
                result: {
                  kind: 'success' as const,
                  text: '已为 CFO 立下规矩 r-1（方法 method-r-1 已生效；随时可撤回：/cultivation revoke --role=cfo method-r-1）。',
                },
              },
            }
          }
          return { ok: true as const, value: { result: { kind: 'success' as const, text: '已撤回' } } }
        }),
      }
      Reflect.set(rt.remote, 'commands', commandsRemote)
      ;(rt.ctx as { provide(name: string, impl: object): void }).provide('remote.commands', commandsRemote)

      const coachingStore = createInlineCoachingStore()
      const toastSource = createCompanyToastSource()
      const openHq = vi.fn()
      const handle = await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          inlineCoachingStore: coachingStore,
          toastSource,
          openHq,
        })
      })

      expect(rt.slotEntries('shell.overlay').some(e => e.options.id === INLINE_COACHING_OVERLAY_ID)).toBe(true)

      const view = rt.runtime.renderSlot('shell.overlay', {})
      expect(view.container.querySelector('[data-company-inline-coaching]')).toBeNull()

      // Open overlay defaulting to VP-Sales with messageId provenance
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'vp-sales', messageId: 'msg-42' })
      })
      expect(document.body.querySelector('[data-coaching-role="vp-sales"]')?.getAttribute('aria-pressed')).toBe('true')
      // 负例留证 2026-12-07：BUG-615 —— Modal 未传 wk-coaching-modal 与 wk-coaching-modal-content 类 ⇒ 矮视口按钮裁出屏幕，红；传入后绿。
      expect(document.body.querySelector(`[role="dialog"].${inlineCoachingCss['wk-coaching-modal']}`)).not.toBeNull()
      expect(document.body.querySelector(`[role="dialog"].${inlineCoachingCss['wk-coaching-modal']} .${inlineCoachingCss['wk-coaching-modal-content']}`)).not.toBeNull()

      // Switch to English -> zero Chinese residue
      await rt.setLocale('en')
      assertEnglishUiClean(document.body.textContent ?? '', 'InlineCoachingOverlay en')
      await rt.setLocale('zh')

      // Switch target executive to CFO in 1 click
      const cfoPill = document.body.querySelector('[data-coaching-role="cfo"]') as HTMLButtonElement
      await act(async () => { cfoPill.click() })
      expect(cfoPill.getAttribute('aria-pressed')).toBe('true')

      // Type one-line rule (and verify data-modal-autofocus is placed on expectation input so Modal focuses it instead of Close button)
      const input = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      expect(input.hasAttribute('data-modal-autofocus')).toBe(true)
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '报价前先核对现金流')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })

      const changedEvents: number[] = []
      const onChanged = (): void => { changedEvents.push(1) }
      window.addEventListener(CULTIVATION_CHANGED_EVENT, onChanged)
      try {
        // First submit fails -> shows honest error, keeps modal open, does NOT fire Toast or changed event
        const submitBtn = document.body.querySelector('[data-coaching-submit]') as HTMLButtonElement
        await act(async () => { submitBtn.click(); await Promise.resolve(); await Promise.resolve() })
        expect(document.body.querySelector('[data-coaching-error]')?.textContent).toContain('temporary busy')
        expect(changedEvents).toHaveLength(0)

        // Second submit succeeds -> closes modal, forwards messageId into --work=, broadcasts changed event, shows Toast with Undo action
        await act(async () => { submitBtn.click(); await Promise.resolve(); await Promise.resolve() })
        expect(executed.at(-1)).toBe('/cultivation enact cfo --work=message%3Amsg-42 报价前先核对现金流')
        expect(changedEvents).toHaveLength(1)
        expect(coachingStore.store.getSnapshot()).toBeNull()

        const toast = toastSource.store.getSnapshot()
        expect(toast?.tone).toBe('success')
        expect(toast?.actions).toHaveLength(1)
        expect(toast?.actions?.[0]?.prefix).toBe(' · ')

        // Double-clicking Toast Undo action -> calls /cultivation revoke --role=cfo method-r-1 ONLY once and dismisses original toast
        const callsBeforeUndo = executed.length
        await act(async () => {
          toast!.actions![0]!.onClick()
          toast!.actions![0]!.onClick()
          await Promise.resolve()
          await Promise.resolve()
        })
        expect(executed.length).toBe(callsBeforeUndo + 1)
        expect(executed.at(-1)).toBe('/cultivation revoke --role=cfo method-r-1')
        expect(changedEvents).toHaveLength(2)
      } finally {
        window.removeEventListener(CULTIVATION_CHANGED_EVENT, onChanged)
      }

      // HMR dispose cleans up overlay slot
      await handle.dispose()
      expect(rt.slotEntries('shell.overlay').some(e => e.options.id === INLINE_COACHING_OVERLAY_ID)).toBe(false)
    } finally {
      await rt.dispose()
    }
  })

  // 负例留证 2026-12-07：BUG-628 —— CompanyToastSource.dismiss() 缺 seq 守卫 ⇒ 旧 Toast onDone/撤回晚到抹掉新 Toast 红；带 expectedSeq 守卫后绿。BUG-628
  it('BUG-628：CompanyToastSource.dismiss(seq) 不误杀后续新通知，无参 dismiss 仍清空', () => {
    const source = createCompanyToastSource()
    const seq1 = source.notify('第一条提示', { holdMs: 4000 })
    const seq2 = source.notify('第二条新提示', { tone: 'success' })
    expect(typeof seq1).toBe('number')
    expect(typeof seq2).toBe('number')
    expect(seq2).toBeGreaterThan(seq1)

    source.dismiss(seq1)
    expect(source.store.getSnapshot()?.seq).toBe(seq2)
    expect(source.store.getSnapshot()?.text).toBe('第二条新提示')

    source.dismiss(seq2)
    expect(source.store.getSnapshot()).toBeNull()

    source.notify('第三条提示')
    source.dismiss()
    expect(source.store.getSnapshot()).toBeNull()
  })
})
