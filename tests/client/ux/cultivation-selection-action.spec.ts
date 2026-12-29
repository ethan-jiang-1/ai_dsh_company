// 负例留证 2026-12-14：BUG-693 —— 去掉选区作用域判断（用户气泡/推理块）⇒ 这两处也渲染培养按钮，本用例红。
// @vitest-environment happy-dom
/** 培养卡 2026-12-09 S3：事故现场划选入口（`uiConversation.interactions` 注册 + `conversation.chat.text-interaction` 槽）。 */
import { act, createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { createInlineCoachingStore } from '../../../packages/company-pack/src/client/ux/inline-coaching-overlay.tsx'
import {
  CULTIVATION_SELECTION_ID,
  selectionTouchesUserOrReasoning,
} from '../../../packages/company-pack/src/client/ux/cultivation-selection-action.tsx'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { registerWaveS4Ux } from '../../../packages/company-pack/src/client/ux/register-s4-ux.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

type InteractionRequest = {
  readonly trigger: 'selection' | 'contextmenu'
  readonly hasSelection: boolean
  readonly sessionId: SessionId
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

      // 交互前置判断需要真实会话角色：先落 CMO 与 standard 两条会话（含投影）
      const cmoId = await harness.sessions.add({ id: 'sess-cmo' })
      const standardId = await harness.sessions.add({ id: 'sess-standard' })
      const unknownId = await harness.sessions.add({ id: 'sess-unknown' })
      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[cmoId]
          if (cur !== undefined) draft.byId[cmoId] = { ...cur, projectionValues: { agentPreset: 'cmo' } }
          draft.projectionsBySession = {
            ...draft.projectionsBySession,
            [cmoId]: { revision: 1, values: { agentPreset: 'cmo' } },
            [standardId]: { revision: 1, values: { agentPreset: 'standard' } },
          }
        })
      })

      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS4Ux(ctx, { hubStore: createHubSubViewStore(), inlineCoachingStore: storeWithSpy })
      })

      // 1) 注册面：interaction 定义 + keyed 槽各一条
      expect(registerInteraction).toHaveBeenCalledTimes(1)
      expect(definitions[0]?.id).toBe(CULTIVATION_SELECTION_ID)
      const entry = harness.slotEntries('conversation.chat.text-interaction').find(e => (e.options as { key?: string }).key === CULTIVATION_SELECTION_ID)
      expect(entry, 'text-interaction keyed slot must be registered under CULTIVATION_SELECTION_ID').toBeDefined()

      // 2) 划选（selection）⇒ open()；非选区（contextmenu，即使带了文本）不 open（独立计数，不复用旧状态）
      let openedCount = 0
      definitions[0]!.onInteraction({
        trigger: 'selection',
        hasSelection: true,
        sessionId: cmoId,
        readText: () => '目标市场规模约 300 亿（无来源）',
        open: () => { openedCount += 1 },
      })
      expect(openedCount).toBe(1)
      definitions[0]!.onInteraction({
        trigger: 'contextmenu',
        hasSelection: false,
        sessionId: cmoId,
        readText: () => '右键也带了文本',
        open: () => { openedCount += 1 },
      })
      expect(openedCount).toBe(1) // contextmenu 未触发 open（红形态：对任意手势都 open）
      // 非公司会话 / 纯空白选区不劫持（BUG-669 次生隐患：否则会抢走 standard 的引用气泡）
      definitions[0]!.onInteraction({
        trigger: 'selection',
        hasSelection: true,
        sessionId: standardId,
        readText: () => '普通会话的选中文本',
        open: () => { openedCount += 1 },
      })
      expect(openedCount).toBe(1)
      definitions[0]!.onInteraction({
        trigger: 'selection',
        hasSelection: true,
        sessionId: cmoId,
        readText: () => '   ',
        open: () => { openedCount += 1 },
      })
      expect(openedCount).toBe(1)
      // 内嵌培养工坊会话与角色解析不出的会话也不劫持（红线：HQ 工坊/未知会话不弹外环培养气泡）
      const releaseWorkshop = registerEmbeddedWorkshopSession(cmoId)
      try {
        definitions[0]!.onInteraction({
          trigger: 'selection',
          hasSelection: true,
          sessionId: cmoId,
          readText: () => '内嵌工坊里的选中文本',
          open: () => { openedCount += 1 },
        })
      } finally {
        releaseWorkshop()
      }
      expect(openedCount).toBe(1)
      definitions[0]!.onInteraction({
        trigger: 'selection',
        hasSelection: true,
        sessionId: unknownId,
        readText: () => '没有 preset 投影的会话',
        open: () => { openedCount += 1 },
      })
      expect(openedCount).toBe(1)

      // 3) 槽组件：CMO 会话的选区 ⇒ 按钮渲染；点击 ⇒ coachingStore.open 收到 {sessionId, defaultRole:'cmo', sceneText}
      type InjectedOpen = (req: { readonly sessionId: SessionId; readonly defaultRole?: string; readonly sceneText?: string }) => void
      const injected = entry?.inject?.() as { openInlineCoaching?: InjectedOpen } | undefined
      expect(typeof injected?.openInlineCoaching).toBe('function')
      // 组件渲染判据（角色解析 + 点击递交）在 SlotTestRuntime 里走一遍：借上面那条 preset=cmo 的真实会话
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

  // 负例留证 2026-12-13：BUG-669 —— 官方 `message-quotes` 的交互派发「首个 open() 胜出」，`ChatView` 只渲染
  // 胜出者的 entryKey（`quote`）；本包原先只注册自己的 `entryKey` ⇒ 真实组合下培养按钮命中数恒为 0。
  // 现行修法 = 同 key `quote`、priority -1 赢得渲染，条目内保住「引用」再并列「培养 <角色>」。
  it('BUG-669：与官方 quote 同 key 更低 priority 共存——公司会话并列「引用文本 + 培养」，standard 会话只留引用', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const coachingStore = createInlineCoachingStore()
      const openSpy = vi.fn()
      const insertQuote = vi.fn(() => true)
      const clearSelection = vi.fn()
      const dismiss = vi.fn()
      harness.ctx.provide('uiConversation' as string, {
        events: { register: vi.fn((): (() => void) => () => {}) },
        interactions: { register: vi.fn((): (() => void) => () => {}) },
      })
      harness.provideSidebarRight({ initialMounted: undefined, onOpenResource: () => {} })
      await harness.runtime.declare({
        'conversation.chat.turnTail': { kind: 'list', scope: 'session' },
        'conversation.chat.text-interaction': { kind: 'keyed', scope: 'session' },
      })
      // 官方 `message-quotes` 的同形条目：同 key、默认 priority 0（被本包 priority -1 遮蔽）
      harness.slots.register(
        { name: 'conversation.chat.text-interaction', key: 'quote' },
        () => createElement('button', { 'data-upstream-quote': '' }, 'upstream'),
      )
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS4Ux(ctx, { hubStore: createHubSubViewStore(), inlineCoachingStore: { ...coachingStore, open: openSpy } })
      })
      const quoteEntries = harness.slotEntries('conversation.chat.text-interaction')
        .filter(e => (e.options as { key?: string }).key === 'quote')
      expect(quoteEntries, 'quote key 必须同时有官方与本包条目').toHaveLength(2)
      const priorities = quoteEntries.map(e => (e.options as { priority?: number }).priority)
      expect(priorities).toContain(-1)

      const cmoId = await harness.sessions.add({ id: 'sess-cmo-quote' })
      await act(async () => {
        harness.sessions.list.update((draft) => {
          draft.projectionsBySession = { ...draft.projectionsBySession, [cmoId]: { revision: 1, values: { agentPreset: 'cmo' } } }
        })
      })
      const cmoRef = harness.sessions.retain(cmoId, { source: 'testView' })
      const owner = {
        trigger: 'selection' as const,
        dismiss,
        readText: () => '目标市场规模约 300 亿（无来源）',
        clearSelection,
        inputActions: { insertQuote },
      }
      const cultivateView = harness.runtime.renderSlot('conversation.chat.text-interaction', owner, { entryKey: 'quote', session: cmoRef })
      expect(cultivateView.container.querySelector('[data-upstream-quote]'), '官方条目应被 priority -1 遮蔽').toBeNull()
      expect(cultivateView.container.querySelector('[data-quote-selection]')).not.toBeNull()
      const cultivateBtn = cultivateView.container.querySelector('[data-cultivate-selection]')
      expect(cultivateBtn, '公司会话的选区必须同时给出培养入口').not.toBeNull()
      expect(cultivateBtn?.textContent).toContain('CMO')

      // 引用按钮自己保住官方能力：insertQuote 收到选中文本并清选区
      await act(async () => {
        (cultivateView.container.querySelector('[data-quote-selection]') as HTMLButtonElement).click()
      })
      expect(insertQuote).toHaveBeenCalledWith('目标市场规模约 300 亿（无来源）')
      expect(clearSelection).toHaveBeenCalledTimes(1)
      expect(dismiss).toHaveBeenCalledTimes(1)

      // 培养按钮带现场打开浮层
      await act(async () => { (cultivateBtn as HTMLButtonElement).click() })
      expect(openSpy).toHaveBeenCalledTimes(1)
      expect(openSpy.mock.calls[0]?.[0]).toMatchObject({ sessionId: cmoId, defaultRole: 'cmo', sceneText: '目标市场规模约 300 亿（无来源）' })

      // 用户气泡 / 推理块里的选区：保住引用、不出现培养（BUG-693）
      document.body.insertAdjacentHTML('beforeend', '<div data-message-bubble><span id="sel-user-bubble">我的提问</span></div><div data-variant="think"><span id="sel-think">推理过程</span></div>')
      const selectRange = (id: string): void => {
        const node = document.getElementById(id)
        if (node === null) throw new Error(`missing #${id}`)
        const range = document.createRange()
        range.selectNodeContents(node)
        window.getSelection()?.removeAllRanges()
        window.getSelection()?.addRange(range)
      }
      selectRange('sel-user-bubble')
      const userView = harness.runtime.renderSlot('conversation.chat.text-interaction', owner, { entryKey: 'quote', session: cmoRef })
      expect(userView.container.querySelector('[data-quote-selection]')).not.toBeNull()
      expect(userView.container.querySelector('[data-cultivate-selection]')).toBeNull()
      selectRange('sel-think')
      const thinkView = harness.runtime.renderSlot('conversation.chat.text-interaction', owner, { entryKey: 'quote', session: cmoRef })
      expect(thinkView.container.querySelector('[data-cultivate-selection]')).toBeNull()
      window.getSelection()?.removeAllRanges()

      // standard 会话：只留引用，不出现培养（不劫持官方选区 UI）
      const stdId = await harness.sessions.add({ id: 'sess-standard-quote' })
      await act(async () => {
        harness.sessions.list.update((draft) => {
          draft.projectionsBySession = { ...draft.projectionsBySession, [stdId]: { revision: 1, values: { agentPreset: 'standard' } } }
        })
      })
      const stdRef = harness.sessions.retain(stdId, { source: 'testView' })
      const stdView = harness.runtime.renderSlot('conversation.chat.text-interaction', owner, { entryKey: 'quote', session: stdRef })
      expect(stdView.container.querySelector('[data-quote-selection]')).not.toBeNull()
      expect(stdView.container.querySelector('[data-cultivate-selection]')).toBeNull()

      cmoRef.release()
      stdRef.release()
      await handle.dispose()
    } finally {
      await harness.dispose()
    }
  })
})

// 负例留证 2026-12-14：BUG-693 —— 用户气泡与展开的推理块同样带 data-text-interaction-source；
// 不按 DOM 作用域排除时，划选人类提问也会出现「培养 <角色>」。
describe('选区作用域（BUG-693）', () => {
  it('用户气泡与推理块内的选区不算助手正文；助手正文照常', () => {
    document.body.innerHTML = [
      '<div data-message-bubble><span id="user">我的提问</span></div>',
      '<div data-variant="think"><span id="think">推理过程</span></div>',
      '<div data-message-bubble=""><div data-variant="think"><span id="nested">嵌套推理</span></div></div>',
      '<div id="assistant">助手正式回复</div>',
    ].join('')
    const select = (id: string): void => {
      const node = document.getElementById(id)
      if (node === null) throw new Error(`missing #${id}`)
      const range = document.createRange()
      range.selectNodeContents(node)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
    select('user')
    expect(selectionTouchesUserOrReasoning()).toBe(true)
    select('think')
    expect(selectionTouchesUserOrReasoning()).toBe(true)
    select('nested')
    expect(selectionTouchesUserOrReasoning()).toBe(true)
    select('assistant')
    expect(selectionTouchesUserOrReasoning()).toBe(false)

    // UI-29: selection starting in assistant reply but ending inside user bubble (focusNode) must be blocked
    const range = document.createRange()
    range.setStart(document.getElementById('assistant')!.firstChild!, 0)
    range.setEnd(document.getElementById('user')!.firstChild!, 1)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    expect(selectionTouchesUserOrReasoning()).toBe(true)
  })
})
