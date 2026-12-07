// @vitest-environment happy-dom
/**
 * `registerWaveS1Ux` 的空白会话命令回执（BUG-554）。
 *
 * 上游 `command/executed` 在空白会话里发出后，消息时间线不渲染（`DefaultConversationViews`
 * 对 blank 返回 null），本包必须用全局 Toast 明示结果，不能清空草稿后静默。
 */
// 负例留证 2026-12-05：BUG-554 —— 去掉 registerWaveS1Ux 的 command/executed 订阅 ⇒ 空白会话执行 /req 后零回执（本用例红）；订阅并按 blank + 公司预设发 Toast 后绿。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it } from 'vitest'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { registerWaveS1Ux } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'

describe('registerWaveS1Ux 空白会话命令回执（BUG-554）', () => {
  it('空白公司会话的 command/executed 用 Toast 呈现结果；非空白或非公司会话不打扰', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      harness.provideSidebarRight({ initialMounted: 's-ready' as SessionId })
      const toastSource = createCompanyToastSource()
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry(), toastSource })
      })
      try {
        await harness.sessions.add({ id: 's-blank' })
        await harness.setSessionProjection('s-blank', { agentPreset: 'ceo' })
        harness.sessions.list.update((draft) => {
          const row = draft.byId['s-blank' as SessionId]
          if (row !== undefined) draft.byId['s-blank' as SessionId] = { ...row, blank: true }
        })
        const emit = (harness.ctx as {
          readonly emit?: (name: string, ...args: readonly unknown[]) => void
        }).emit
        expect(typeof emit).toBe('function')
        emit!.call(harness.ctx, 'command/executed', 's-blank', 'req', { kind: 'error', text: '缺需求文档' })
        expect(toastSource.store.getSnapshot()?.text).toBe(
          zh['toast.blankCommandFailed'].replace('{cmd}', '/req').replace('{text}', '缺需求文档'),
        )

        emit!.call(harness.ctx, 'command/executed', 's-blank', '', {})
        expect(toastSource.store.getSnapshot()?.text).toBe(
          zh['toast.blankCommandDone'].replace('{cmd}', '/').replace('{text}', zh['toast.noOutput']),
        )

        // 非空白会话不回执（时间线自己会渲染命令节点）。
        toastSource.dismiss()
        harness.sessions.list.update((draft) => {
          const row = draft.byId['s-blank' as SessionId]
          if (row !== undefined) draft.byId['s-blank' as SessionId] = { ...row, blank: false }
        })
        emit!.call(harness.ctx, 'command/executed', 's-blank', 'req', { kind: 'error', text: '缺需求文档' })
        expect(toastSource.store.getSnapshot()).toBeNull()

        // 明确非公司预设的空白会话不泄露公司回执。
        await harness.sessions.add({ id: 's-std' })
        await harness.setSessionProjection('s-std', { agentPreset: 'standard' })
        harness.sessions.list.update((draft) => {
          const row = draft.byId['s-std' as SessionId]
          if (row !== undefined) draft.byId['s-std' as SessionId] = { ...row, blank: true }
        })
        emit!.call(harness.ctx, 'command/executed', 's-std', 'req', { kind: 'error', text: '缺需求文档' })
        expect(toastSource.store.getSnapshot()).toBeNull()
      } finally {
        await handle.dispose()
      }
    } finally {
      await harness.dispose()
    }
  })
})
