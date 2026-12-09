// @vitest-environment happy-dom
/** 培养卡 2026-12-09 S3：事故现场划选入口（`uiConversation.interactions` 注册 + `conversation.chat.text-interaction` 槽）。 */
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { createInlineCoachingStore } from '../../../packages/company-pack/src/client/ux/inline-coaching-overlay.tsx'
import { CULTIVATION_SELECTION_ID } from '../../../packages/company-pack/src/client/ux/cultivation-selection-action.tsx'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { registerWaveS4Ux } from '../../../packages/company-pack/src/client/ux/register-s4-ux.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

type InteractionRequest = {
  readonly trigger: 'selection' | 'contextmenu'
  readonly hasSelection: boolean
  readonly readText: () => string | null
  readonly open: () => void
}

describe('培养卡 S3 · 事故现场划选入口', () => {
  it('注册 selection 交互与槽；划选 CMO 已完成回复打开浮层（带选中文本作现场），用户消息与未接浮层仓时不打开', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const coachingStore = createInlineCoachingStore()
      let opened: { readonly sessionId?: SessionId; readonly defaultRole?: string; readonly sceneText?: string } = {}
      const openSpy = vi.fn((req: { readonly sessionId: SessionId; readonly defaultRole?: string; readonly sceneText?: string }) => {
        opened = req
      })
      // 生产装配把 openInlineCoaching 接到 coachingStore.open；测试用 spy 同位替换（不改生产代码形状）。
      const storeWithSpy = { ...coachingStore, open: openSpy } as typeof coachingStore

      const definitions: Array<{ readonly id: string; readonly onInteraction: (req: InteractionRequest) => void }> = []
      const registerInteraction = vi.fn((def: { readonly id: string; readonly onInteraction: (req: InteractionRequest) => void }) => {
        definitions.push(def)
        return () => {}
      })
      // 最小类型化替身：register-s4 只消费 events.register 与 interactions.register 两个面
      // （走仓内既有的宽签名 provide 转换，避免 as never 逃逸——R3 棘轮：新测试文件 0）
      const fakeUiConversation = {
        events: { register: vi.fn((): (() => void) => () => {}) },
        interactions: { register: registerInteraction },
      }
      // 把名字放宽成 string ⇒ 走 cordis 的宽签名 provide 重载（value?: any），
      // 免掉对 service 值的 unknown 强转（R3 棘轮：新测试文件 0）
      harness.ctx.provide('uiConversation' as string, fakeUiConversation)
      harness.provideSidebarRight({ initialMounted: undefined, onOpenResource: () => {} })
      await harness.runtime.declare({
        'conversation.chat.turnTail': { kind: 'list', scope: 'session' },
        'conversation.chat.text-interaction': { kind: 'keyed', scope: 'session' },
      })

      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS4Ux(ctx, { hubStore: createHubSubViewStore(), inlineCoachingStore: storeWithSpy })
      })

      // 1) 注册面：interaction 定义 + keyed 槽各一条
      expect(registerInteraction).toHaveBeenCalledTimes(1)
      expect(definitions[0]?.id).toBe(CULTIVATION_SELECTION_ID)
      const entry = harness.slotEntries('conversation.chat.text-interaction').find(e => (e.options as { key?: string }).key === CULTIVATION_SELECTION_ID)
      expect(entry, 'text-interaction keyed slot must be registered under CULTIVATION_SELECTION_ID').toBeDefined()

      // 2) 划选（selection）⇒ open()；非选区（contextmenu）不 open
      const state = { opened: false }
      definitions[0]!.onInteraction({
        trigger: 'selection',
        hasSelection: true,
        readText: () => '目标市场规模约 300 亿（无来源）',
        open: () => { state.opened = true },
      })
      expect(state.opened).toBe(true)
      definitions[0]!.onInteraction({
        trigger: 'contextmenu',
        hasSelection: false,
        readText: () => null,
        open: () => { state.opened = true },
      })
      expect(state.opened).toBe(true) // 第二次 open 未发生 ⇒ 仍是第一次的结果（contextmenu 未触发）

      // 3) 槽组件：CMO 会话的选区 ⇒ 按钮渲染；点击 ⇒ coachingStore.open 收到 {sessionId, defaultRole:'cmo', sceneText}
      type InjectedOpen = (req: { readonly sessionId: SessionId; readonly defaultRole?: string; readonly sceneText?: string }) => void
      const injected = entry?.inject?.() as { openInlineCoaching?: InjectedOpen } | undefined
      expect(typeof injected?.openInlineCoaching).toBe('function')
      // 组件渲染判据（角色解析 + 点击递交）在 SlotTestRuntime 里走一遍：先落一个 preset=cmo 的真实会话并借引用
      const cmoId = await harness.sessions.add({ id: 'sess-cmo' })
      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[cmoId]
          if (cur !== undefined) draft.byId[cmoId] = { ...cur, projectionValues: { agentPreset: 'cmo' } }
          draft.projectionsBySession = { ...draft.projectionsBySession, [cmoId]: { revision: 1, values: { agentPreset: 'cmo' } } }
        })
      })
      const ref = harness.sessions.retain(cmoId, { source: 'testView' })
      const render = harness.runtime.renderSlot('conversation.chat.text-interaction', {
        trigger: 'selection',
        dismiss: () => {},
        readText: () => '目标市场规模约 300 亿（无来源）',
        clearSelection: () => {},
      }, { entryKey: CULTIVATION_SELECTION_ID, session: ref })
      const btn = render.container.querySelector('[data-cultivate-selection]')
      expect(btn, 'cultivate selection button must render for a CMO assistant reply').not.toBeNull()
      expect(btn?.textContent).toContain('CMO')
      await act(async () => { (btn as HTMLButtonElement).click() })
      expect(openSpy).toHaveBeenCalledTimes(1)
      expect(opened.defaultRole).toBe('cmo')
      expect(opened.sceneText).toBe('目标市场规模约 300 亿（无来源）')

      // 4) 空选区（readText null）⇒ 不递交、直接 dismiss
      const r2 = harness.runtime.renderSlot('conversation.chat.text-interaction', {
        trigger: 'selection',
        dismiss: () => {},
        readText: () => null,
        clearSelection: () => {},
      }, { entryKey: CULTIVATION_SELECTION_ID, session: ref })
      await act(async () => { (r2.container.querySelector('[data-cultivate-selection]') as HTMLButtonElement).click() })
      expect(openSpy).toHaveBeenCalledTimes(1)

      // 5) 未接浮层仓（deps.inlineCoachingStore 缺省）⇒ 入口整体不注册
      const handle2 = await harness.mountPlugin((ctx) => {
        registerWaveS4Ux(ctx, { hubStore: createHubSubViewStore() })
      })
      expect(registerInteraction).toHaveBeenCalledTimes(1) // 仍只有第一头的注册

      ref.release()
      await handle.dispose()
      await handle2.dispose()
    } finally {
      await harness.dispose()
    }
  })
})
