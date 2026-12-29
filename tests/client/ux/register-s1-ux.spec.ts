// @vitest-environment happy-dom
/**
 * `registerWaveS1Ux` 的空白会话命令回执（BUG-554）。
 *
 * 上游 `command/executed` 在空白会话里发出后，消息时间线不渲染（`DefaultConversationViews`
 * 对 blank 返回 null），本包必须用全局 Toast 明示结果，不能清空草稿后静默。
 */
// 负例留证 2026-12-05：BUG-554 —— 去掉 registerWaveS1Ux 的 command/executed 订阅 ⇒ 空白会话执行 /req 后零回执（本用例红）；订阅并按 blank + 公司预设发 Toast 后绿。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it, vi } from 'vitest'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { createComposeIntentStore } from '../../../packages/company-pack/src/client/contract/compose-intent-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { registerWaveS1Ux, S1_CLIENT_SURFACE_IDS } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { createInlineCoachingStore } from '../../../packages/company-pack/src/client/ux/inline-coaching-overlay.tsx'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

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

/**
 * registerWaveS1Ux 的剩余注入面行为补测：
 * - composer `prefillAfterReject`：空/非空草稿拼接、失焦补拍、无 binding 静默、卸载清理挂起 timer；
 * - huddle ribbon `openLiveDesk`、motion dock `focusComposer`、commandview `openDeliverables`；
 * - `command/executed` 非字符串 sessionId 忽略、undefined result 走 noOutput；
 * - assistant-actions 的 inlineCoachingStore 分支（parentId / parentSessionId / 非子代理 / role 回退）；
 * - document.actions 的 `openCultivation({})` 与 `/` filePath 的 formatContextRef 回退。
 */
describe('registerWaveS1Ux 边界补测', () => {
  it('composer prefillAfterReject：空/非空草稿、补拍焦点、无 binding no-op、dispose 清 timer', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      await harness.runtime.declare({ 'conversation.composer': { kind: 'chain', scope: 'session' } })
      harness.provideSidebarRight({ initialMounted: 's1' as SessionId })
      const sid = await harness.sessions.add({ id: 's1' })
      const ref = harness.sessions.retain(sid, { source: 'testView' })
      let draft = ''
      const focus = vi.fn()
      const setDraft = vi.fn((next: string) => { draft = next })
      const conversation = {
        input: {
          for: () => ({
            state: { getSnapshot: () => ({ draft }) },
            setDraft,
            focus,
          }),
        },
      }
      harness.ctx.provide('conversation', conversation)

      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry() })
      })
      try {
        const composerEntry = harness.slotEntries('conversation.composer')
          .find(entry => entry.options.id !== S1_CLIENT_SURFACE_IDS.boardDecision)
        const injected = composerEntry?.inject?.(sid) as {
          prefillAfterReject: (text: string) => void
          resolveReason?: (reason: unknown) => string
        }
        expect(injected.resolveReason?.({ zh: '毛利', en: 'Margin' })).toBe('毛利')

        injected.prefillAfterReject('先看风险')
        expect(setDraft).toHaveBeenLastCalledWith('先看风险')
        expect(focus).toHaveBeenCalledTimes(1)
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(focus).toHaveBeenCalledTimes(2)

        draft = '已有草稿'
        injected.prefillAfterReject('先看风险')
        expect(setDraft).toHaveBeenLastCalledWith('先看风险已有草稿')
        expect(focus).toHaveBeenCalledTimes(3)
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(focus).toHaveBeenCalledTimes(4)

        const missing = composerEntry?.inject?.('s-missing') as { prefillAfterReject: (text: string) => void }
        missing.prefillAfterReject('ignored')
        expect(setDraft).toHaveBeenCalledTimes(2)
        expect(focus).toHaveBeenCalledTimes(4)

        injected.prefillAfterReject('待清理')
        expect(focus).toHaveBeenCalledTimes(5)
        await handle.dispose()
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(focus).toHaveBeenCalledTimes(5)
      } finally {
        await handle.dispose()
      }
      ref.release()
    } finally {
      await harness.dispose()
    }
  })

  it('dock/commandview/assistant-actions 注入分支、command/executed 守卫、outcome 失配与空上下文 toast', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      await harness.runtime.declare({
        'shell.overlay': { kind: 'list', scope: 'root' },
        'conversation.composer': { kind: 'chain', scope: 'session' },
        'conversation.input.dock': { kind: 'list', scope: 'session' },
        'conversation.input.left': { kind: 'list', scope: 'session' },
        'conversation.chat.commandview': { kind: 'keyed', scope: 'session' },
        'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' },
        'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
        'sidebar.right.tab.document.actions': { kind: 'list', scope: 'session' },
      })
      const openTab = vi.fn()
      harness.provideSidebarRight({ initialMounted: 's-main' as SessionId, onOpenTab: openTab })
      harness.provideLayout(vi.fn())
      const focus = vi.fn()
      const conversation = {
        input: {
          for: () => ({
            state: { getSnapshot: () => ({ draft: '' }) },
            setDraft: vi.fn(),
            focus,
          }),
        },
      }
      harness.ctx.provide('conversation', conversation)

      const mainId = await harness.sessions.add({ id: 's-main' })
      // binding() 只借出已 retain 的会话，focusComposer 走 sessions.binding。
      harness.sessions.retain(mainId, { source: 'testView' })
      await harness.setSessionProjection('s-main', { agentPreset: 'ceo' })
      await harness.sessions.add({ id: 's-sub', summary: { origin: 'subagent', parentId: mainId } })
      await harness.setSessionProjection('s-sub', { agentPreset: 'ceo' })
      await harness.sessions.add({ id: 's-sub2', summary: { origin: 'subagent' } })
      harness.sessions.list.update((draft) => {
        const row = draft.byId['s-sub2' as SessionId]
        if (row !== undefined) {
          draft.byId['s-sub2' as SessionId] = Object.assign({}, row, { parentSessionId: 's-main' as SessionId })
        }
      })
      await harness.setSessionProjection('s-sub2', { agentPreset: 'ceo' })
      await harness.sessions.add({ id: 's-blank', summary: { blank: true } })
      await harness.setSessionProjection('s-blank', { agentPreset: 'ceo' })

      const hubStore = createHubSubViewStore()
      const composeIntentStore = createComposeIntentStore()
      const inlineCoachingStore = createInlineCoachingStore()
      const viewerSeatsStore = createViewerSeatsStore()
      const toastSource = createCompanyToastSource()
      const openHq = vi.fn()

      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          hubStore,
          composeIntentStore,
          inlineCoachingStore,
          viewerSeatsStore,
          toastSource,
          openHq,
        })
      })
      try {
        const dockInjected = harness.slotEntries('conversation.input.dock')[0]?.inject?.() as { openLiveDesk: () => void }
        dockInjected.openLiveDesk()
        expect(openTab).toHaveBeenCalledWith('company-ops')
        expect(hubStore.store.getSnapshot().ops).toBe('presence')

        const leftEntry = harness.slotEntries('conversation.input.left')
          .find(entry => entry.options.id === S1_CLIENT_SURFACE_IDS.motionDock)
        const leftInjected = leftEntry?.inject?.(mainId) as { focusComposer: () => void }
        leftInjected.focusComposer()
        expect(focus).toHaveBeenCalledTimes(1)

        const cmdEntries = harness.slotEntries('conversation.chat.commandview')
        expect(cmdEntries.length).toBeGreaterThan(0)
        for (const entry of cmdEntries) {
          (entry.inject?.() as { openDeliverables: () => void }).openDeliverables()
        }
        expect(openTab).toHaveBeenCalledWith('company-archive')

        toastSource.dismiss()
        const emit = (harness.ctx as { emit?: (...args: readonly unknown[]) => void }).emit
        expect(emit).toBeTypeOf('function')
        emit!.call(harness.ctx, 'command/executed', 123, 'req', { kind: 'error', text: 'x' })
        expect(toastSource.store.getSnapshot()).toBeNull()
        emit!.call(harness.ctx, 'command/executed', 's-blank', 'req', undefined)
        expect(toastSource.store.getSnapshot()?.text).toBe(
          zh['toast.blankCommandDone'].replace('{cmd}', '/req').replace('{text}', zh['toast.noOutput']),
        )

        const assistant = harness.slotEntries('conversation.chat.assistant-actions')[0]?.inject?.() as {
          openCultivation: (context?: Record<string, unknown>) => void
        }
        assistant.openCultivation({ sessionId: 's-sub', roleId: 'cfo', messageId: 'msg-1', filePath: '/tmp/x.md' })
        expect(inlineCoachingStore.store.getSnapshot()).toEqual({
          sessionId: 's-main', defaultRole: 'cfo', messageId: 'msg-1', filePath: '/tmp/x.md',
        })
        assistant.openCultivation({ sessionId: 's-main' })
        expect(inlineCoachingStore.store.getSnapshot()).toEqual({ sessionId: 's-main', defaultRole: 'ceo' })
        assistant.openCultivation({ sessionId: 's-sub2', roleId: 'coo' })
        expect(inlineCoachingStore.store.getSnapshot()).toEqual({ sessionId: 's-main', defaultRole: 'coo' })

        // sessionId='' 落回 openCultivation + compose intent 订阅分支
        toastSource.dismiss()
        assistant.openCultivation({ sessionId: '', messageId: 'msg-empty' })
        const intent = composeIntentStore.get()
        expect(intent?.messageId).toBe('msg-empty')
        expect(openHq).toHaveBeenCalledWith('cultivation', { cultivationRole: 'ceo' })
        composeIntentStore.reportOutcome?.({ id: 999, ok: true, messageId: 'msg-empty' })
        expect(toastSource.store.getSnapshot()).toBeNull()
        composeIntentStore.reportOutcome?.({ id: intent!.id, ok: true, messageId: 'msg-empty' })
        expect(toastSource.store.getSnapshot()?.tone).toBe('success')
        expect(toastSource.store.getSnapshot()?.text).toBe(zh['toast.cultivationDraftReady'])
        expect(toastSource.store.getSnapshot()?.text).not.toContain('msg-empty')

        const docEntry = harness.slotEntries('sidebar.right.tab.document.actions')
          .find(entry => entry.options.id === S1_CLIENT_SURFACE_IDS.docFinalActions)
        const docInjected = docEntry?.inject?.() as { openCultivation: (context?: { filePath?: string }) => void }
        docInjected.openCultivation({})
        expect(toastSource.store.getSnapshot()?.text).toBe(zh['toast.cultivationDraftReady'])
        docInjected.openCultivation({ filePath: '/' })
        expect(toastSource.store.getSnapshot()?.text).toContain('/')
      } finally {
        await handle.dispose()
      }
    } finally {
      await harness.dispose()
    }
  })

  it('UX-03：交付前复核发布 motionCheckIntentStore 并直开动议卷宗；无活跃动议时诚实回落；核对草稿携带 sessionId', async () => {
    const { createMotionCheckIntentStore } = await import('../../../packages/company-pack/src/client/contract/motion-check-intent-store.ts')
    const { companyMotionAddress } = await import('../../../packages/company-pack/src/client/contract/resource-addresses.ts')
    const harness = await createCompanySlotRuntime('zh')
    try {
      await harness.runtime.declare({
        'shell.overlay': { kind: 'list', scope: 'root' },
        'conversation.input.left': { kind: 'list', scope: 'session' },
        'sidebar.right.tab.document.actions': { kind: 'list', scope: 'session' },
      })
      const openedResources: string[] = []
      const openedTabs: string[] = []
      harness.provideSidebarRight({
        initialMounted: 's-ux03' as SessionId,
        onOpenResource: (addr: string) => { openedResources.push(addr) },
        onOpenTab: (tabId: string) => { openedTabs.push(tabId) },
      })
      const toastSource = createCompanyToastSource()
      const motionCheckIntentStore = createMotionCheckIntentStore()
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          toastSource,
          motionCheckIntentStore,
        })
      })
      try {
        await harness.sessions.add({ id: 's-ux03' })
        await harness.setSessionProjection('s-ux03', {
          agentPreset: 'ceo',
          companySessionPulse: { revision: 2, activeMotionSlug: '2026-12-30-launch' },
        })
        const dockEntry = harness.slotEntries('conversation.input.left')
          .find(entry => entry.options.id === S1_CLIENT_SURFACE_IDS.motionDock)
        const dockInjected = dockEntry?.inject?.('s-ux03') as { onRunPreDeliveryCheck: () => void }
        dockInjected.onRunPreDeliveryCheck()
        expect(motionCheckIntentStore.get()).toMatchObject({ sessionId: 's-ux03', slug: '2026-12-30-launch' })
        expect(openedResources).toContain(companyMotionAddress('s-ux03' as SessionId, '2026-12-30-launch'))

        // 文档动作「核对草稿」直接传入 sessionId 并打开对应动议卷宗
        const docEntry = harness.slotEntries('sidebar.right.tab.document.actions')
          .find(entry => entry.options.id === S1_CLIENT_SURFACE_IDS.docFinalActions)
        const docInjected = docEntry?.inject?.('s-ux03') as { openDeliverables: (p?: string) => void }
        docInjected.openDeliverables('.dsh-company/deliverables/2026-12-30-launch/drafts/mrd.md')
        expect(openedResources.at(-1)).toBe(companyMotionAddress('s-ux03' as SessionId, '2026-12-30-launch'))

        // 无活跃动议时诚实回落到 deliverables 页签并提示
        await harness.sessions.add({ id: 's-no-motion' })
        await harness.setSessionProjection('s-no-motion', { agentPreset: 'ceo' })
        const dockNoMotion = dockEntry?.inject?.('s-no-motion') as { onRunPreDeliveryCheck: () => void }
        dockNoMotion.onRunPreDeliveryCheck()
        expect(openedTabs).toContain('company-archive')
        expect(toastSource.store.getSnapshot()?.text).toBe(zh['toast.preDeliveryNoActiveMotion'])
      } finally {
        await handle.dispose()
      }
    } finally {
      await harness.dispose()
    }
  })
})
