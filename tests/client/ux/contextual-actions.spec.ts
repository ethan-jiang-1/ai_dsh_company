// @vitest-environment happy-dom
// 负例留证 2026-11-27：去掉 safeOpenTab 的 layout.selectPanel(null) + mounted 等待守卫 ⇒ HQ 态点页脚待办直接抛 sidebarRight: no session surface is
// mounted（BUG-393）；还原后绿。BUG-393
// 负例留证 2026-11-27：DeliverableFinalDocActions 核对草稿按钮未向 openDeliverables 传 filePath ⇒ 成品面板无法定位动议（BUG-398）；还原后绿。BUG-398
/** Wave S1：deliverables final.md 上下文动作与消息级纠偏按钮。 */
import { act, createElement, type ComponentProps, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en, zh, type CompanyKey } from '../../../packages/company-pack/src/client/locales.ts'
import {
  AssistantCultivateAction,
  DeliverableFinalDocActions,
  isDeliverableFinalMarkdown,
} from '../../../packages/company-pack/src/client/ux/contextual-actions.tsx'
import { registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { registerWaveS1Ux, S1_CLIENT_SURFACE_IDS, S1_TOOL_KEYS } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { createComposeIntentStore } from '../../../packages/company-pack/src/client/contract/compose-intent-store.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<string, string>) =>
  ((key: CompanyKey) => dict[key] ?? key) as unknown as ComponentProps<typeof DeliverableFinalDocActions>['t']

/** 带参数插值的 t（真实 LocaleRuntime 行为；本文件其余 makeT 不插值）。 */
type CompanyTranslator = ComponentProps<typeof DeliverableFinalDocActions>['t']
const makeTWithParams = (dict: Record<string, string>): CompanyTranslator =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = dict[key] ?? key
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, n: string) => String(params[n]))
  }) as CompanyTranslator

const mounted: Array<{ root: Root; container: HTMLDivElement }> = []

function mountDom(node: ReactNode) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => { root.render(node) })
  mounted.push({ root, container })
  return {
    container,
    rerender: (next: ReactNode) => {
      act(() => { root.render(next) })
    },
  }
}

afterEach(() => {
  while (mounted.length > 0) {
    const item = mounted.pop()!
    act(() => { item.root.unmount() })
    item.container.remove()
  }
})

describe('isDeliverableFinalMarkdown · 严禁劫持普通工作区 Markdown', () => {
  it('仅匹配 .dsh-company/deliverables/<slug>/final.md，忽略普通 .md 与 drafts', () => {
    expect(isDeliverableFinalMarkdown('/repo/ws/.dsh-company/deliverables/2026-11-26-demo/final.md')).toBe(true)
    expect(isDeliverableFinalMarkdown('C:\\repo\\ws\\.dsh-company\\deliverables\\demo\\final.md')).toBe(true)
    expect(isDeliverableFinalMarkdown('/repo/ws/README.md')).toBe(false)
    expect(isDeliverableFinalMarkdown('/repo/ws/.dsh-company/deliverables/demo/drafts/prd.md')).toBe(false)
    expect(isDeliverableFinalMarkdown('/repo/ws/docs/final.md')).toBe(false)
    expect(isDeliverableFinalMarkdown(undefined)).toBe(false)
  })
})

describe('DeliverableFinalDocActions & AssistantCultivateAction', () => {
  it('普通 README.md 返回 null，final.md 渲染对比与培养按钮并正常回调', () => {
    const openDeliverables = vi.fn()
    const openCultivation = vi.fn()
    const { container, rerender } = mountDom(createElement(DeliverableFinalDocActions, {
      absolutePath: '/ws/README.md',
      t: makeT(zh),
      openDeliverables,
      openCultivation,
    } as unknown as ComponentProps<typeof DeliverableFinalDocActions>))
    expect(container.firstChild).toBeNull()

    rerender(createElement(DeliverableFinalDocActions, {
      absolutePath: '/ws/.dsh-company/deliverables/demo/final.md',
      t: makeT(en),
      openDeliverables,
      openCultivation,
    } as unknown as ComponentProps<typeof DeliverableFinalDocActions>))
    const buttons = [...container.querySelectorAll('button')]
    act(() => { buttons.find(b => b.textContent === en['docAction.compareDrafts'])!.click() })
    expect(openDeliverables).toHaveBeenCalledOnce()
    expect(openDeliverables).toHaveBeenCalledWith('/ws/.dsh-company/deliverables/demo/final.md')
    act(() => { buttons.find(b => b.textContent === en['docAction.startCultivation'])!.click() })
    expect(openCultivation).toHaveBeenCalledWith({ filePath: '/ws/.dsh-company/deliverables/demo/final.md' })
  })

  it('AssistantCultivateAction 普通轻聊静默返回 null，仅在正式推进/成品或子代理公司会话展示并携带 messageId 触发入口', () => {
    const openCultivation = vi.fn()
    const useSessionsCasualCeo = <S>(sel: (v: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => S) =>
      sel({ projectionsBySession: { s1: { values: { agentPreset: 'ceo' } } } })
    const useSessionsCompany = <S>(sel: (v: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => S) =>
      sel({ projectionsBySession: { s1: { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1 } } } } })
    const useSessionsPlain = <S>(sel: (v: { projectionsBySession: Record<string, undefined> }) => S) =>
      sel({ projectionsBySession: {} })
    const renderAssistant = (props: Record<string, unknown>) =>
      createElement(AssistantCultivateAction, props as unknown as ComponentProps<typeof AssistantCultivateAction>)
    const { container, rerender } = mountDom(renderAssistant({
      sessionId: 's1',
      useSessions: useSessionsPlain,
      messageId: 'msg-42',
      t: makeT(zh),
      openCultivation,
    }))
    expect(container.querySelector('button')).toBeNull()

    // V6.5 Slice 4: casual normal CEO chat MUST silence cultivate action (WeChat-light)
    rerender(renderAssistant({
      sessionId: 's1',
      useSessions: useSessionsCasualCeo,
      messageId: 'msg-42',
      t: makeT(zh),
      openCultivation,
    }))
    expect(container.querySelector('button')).toBeNull()

    // Formal initiative stage -> renders button and passes sessionId/roleId/messageId
    rerender(renderAssistant({
      sessionId: 's1',
      useSessions: useSessionsCompany,
      messageId: 'msg-42',
      t: makeT(zh),
      openCultivation,
    }))
    act(() => { container.querySelector('button')!.click() })
    expect(openCultivation).toHaveBeenCalledWith({ sessionId: 's1', roleId: 'ceo', messageId: 'msg-42' })

    let release!: () => void
    act(() => { release = registerEmbeddedWorkshopSession('s1' as never) })
    expect(container.querySelector('button')).toBeNull()
    act(() => { release() })
    expect(container.querySelector('button')).not.toBeNull()

    rerender(createElement(AssistantCultivateAction, {
      sessionId: 's1',
      messageId: 'msg-42',
      t: makeT(zh),
      openCultivation,
    } as unknown as ComponentProps<typeof AssistantCultivateAction>))
    expect(container.querySelector('button')).toBeNull()

    // DSH 0.2.2: subagent without agentTeam.members resolves role via subagentCatalog v3 name (and ignores auto agent-1 when preset
    // is known)
    const openCultivationSub = vi.fn()
    const useSessionsSubagent022 = <S>(sel: (v: {
      byId: Record<string, { origin?: string; parentId?: string; projectionValues?: Record<string, unknown> }>
      projectionsBySession: Record<string, { values: Record<string, unknown> }>
    }) => S) => sel({
      byId: {
        'lead-022': {
          projectionValues: {
            agentPreset: 'ceo',
            agentTeam: { enabled: true, tasks: [] },
            subagentCatalog: [{ id: 'child-coo', name: 'coo-ops', mode: 'continuable', label: 'COO' }],
          },
        },
        'child-coo': { origin: 'subagent', parentId: 'lead-022', projectionValues: {} },
      },
      projectionsBySession: {},
    })
    rerender(renderAssistant({
      sessionId: 'child-coo',
      useSessions: useSessionsSubagent022,
      messageId: 'msg-sub-1',
      t: makeTWithParams(zh),
      openCultivation: openCultivationSub,
    }))
    // 培养卡 S3-2：按钮文案 = 「培养 <角色>」（角色短名插值），不再是旧「记成规矩」
    expect(container.querySelector('button')?.textContent).toBe('培养 COO')
    act(() => { container.querySelector('button')!.click() })
    expect(openCultivationSub).toHaveBeenCalledWith({
      sessionId: 'child-coo',
      roleId: 'coo',
      parentSessionId: 'lead-022',
      mode: 'continuable',
      messageId: 'msg-sub-1',
    })

    // BUG-600：子会话继承了父会话 agentPreset='ceo' 时，记成规矩必须仍取名册里的真实角色（cmo），不得错落到 ceo。
    const openCultivationInherited = vi.fn()
    const useSessionsInheritedCeo = <S>(sel: (v: {
      byId: Record<string, { origin?: string; parentId?: string; projectionValues?: Record<string, unknown> }>
      projectionsBySession: Record<string, { values: Record<string, unknown> }>
    }) => S) => sel({
      byId: {
        'lead-inherited': {
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'child-cmo-inherited', name: 'cmo', mode: 'continuable', label: 'CMO' }],
          },
        },
        'child-cmo-inherited': {
          origin: 'subagent',
          parentId: 'lead-inherited',
          projectionValues: { agentPreset: 'ceo' },
        },
      },
      projectionsBySession: {
        'child-cmo-inherited': { values: { agentPreset: 'ceo' } },
      },
    })
    rerender(renderAssistant({
      sessionId: 'child-cmo-inherited',
      useSessions: useSessionsInheritedCeo,
      messageId: 'msg-cmo-1',
      t: makeT(zh),
      openCultivation: openCultivationInherited,
    }))
    act(() => { container.querySelector('button')!.click() })
    expect(openCultivationInherited).toHaveBeenCalledWith({
      sessionId: 'child-cmo-inherited',
      roleId: 'cmo',
      parentSessionId: 'lead-inherited',
      mode: 'continuable',
      messageId: 'msg-cmo-1',
    })
  })

  it('registerWaveS1Ux mounts all S1 slots on real SlotTestRuntime, handles HQ/fallback/error branches, and disposes cleanly (HMR)', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const openTab = vi.fn()
      const openHq = vi.fn()
      const hubStore = createHubSubViewStore()
      await harness.runtime.declare({
        'shell.overlay': { kind: 'list', scope: 'root' },
        'tool.call.toolview': { kind: 'keyed', scope: 'session' },
        'conversation.composer': { kind: 'first-match', scope: 'session' },
        'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
        'conversation.hero.options': { kind: 'list', scope: 'session' },
        'conversation.input.left': { kind: 'list', scope: 'session' },
        'conversation.composer.dock': { kind: 'list', scope: 'session' },
        'conversation.chat.commandview': { kind: 'keyed', scope: 'session' },
        'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' },
        'sidebar.right.tab.document.actions': { kind: 'list', scope: 'root' },
      } as never)
      harness.provideSidebarRight({ initialMounted: 's1' as never, onOpenTab: openTab })
      const sid = await harness.sessions.add({ id: 's1' })
      const ref = harness.sessions.retain(sid, { source: 'testView' })

      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry(), hubStore, openHq })
      })

      const boardEntry = harness.slotEntries('conversation.composer').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.boardDecision)
      expect(boardEntry?.options.priority).toBe(-1)
      expect(boardEntry?.select?.({ pendingInteraction: { kind: 'question', key: 'q:plain', questions: [{ id: 'q1', question: 'Plain?' }], answer: vi.fn() } })).toBeNull()

      const composerEntry = harness.slotEntries('conversation.composer').find(e => e.options.id !== S1_CLIENT_SURFACE_IDS.boardDecision)
      expect(composerEntry?.select?.({ pendingInteraction: { kind: 'approval', toolName: 'request_signoff', answer: vi.fn() } })).not.toBeNull()
      expect(composerEntry?.select?.({ pendingInteraction: { kind: 'approval', toolName: 'bash', answer: vi.fn() } })).toBeNull()
      const composerInjected = composerEntry?.inject?.(sid) as { resolveReason?: (t: unknown) => string } | undefined
      expect(composerInjected?.resolveReason?.({ zh: '毛利', en: 'Margin' })).toBe('毛利')

      const assistEntry = harness.slotEntries('conversation.chat.assistant-actions').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.assistantCultivate)
      const registeredCultivate = (
        assistEntry?.inject?.(sid) as { openCultivation?: (c?: { messageId?: string; filePath?: string }) => void } | undefined
      )?.openCultivation
      registeredCultivate?.({ filePath: '/ws/.dsh-company/deliverables/m1/final.md' })
      expect(openHq).toHaveBeenCalledWith('cultivation')

      const dockEntry = harness.slotEntries('conversation.input.left').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.motionDock)
      const registeredPreDelivery = (dockEntry?.inject?.(sid) as { onRunPreDeliveryCheck?: () => void } | undefined)?.onRunPreDeliveryCheck
      registeredPreDelivery?.()

      expect(harness.slots.entries('shell.overlay').some(e => e.options.id === S1_CLIENT_SURFACE_IDS.toastOverlay)).toBe(true)
      expect(harness.slots.entries('tool.call.toolview').some(e => e.options.key === S1_TOOL_KEYS.signoff)).toBe(true)
      expect(harness.slots.entries('conversation.chat.commandview')).toHaveLength(S1_TOOL_KEYS.commands.length)
      expect(harness.slots.entries('sidebar.right.tab.document.actions').some(e => e.options.id === S1_CLIENT_SURFACE_IDS.docFinalActions)).toBe(true)

      ref.release()
      await handle.dispose()
      expect(harness.slots.entries('shell.overlay')).toHaveLength(0)
      expect(harness.slots.entries('tool.call.toolview')).toHaveLength(0)
      expect(harness.slots.entries('conversation.composer')).toHaveLength(0)
      expect(harness.slots.entries('conversation.session.header.utilities')).toHaveLength(0)
      expect(harness.slots.entries('conversation.hero.options')).toHaveLength(0)
      expect(harness.slots.entries('conversation.input.left')).toHaveLength(0)
      expect(harness.slots.entries('conversation.composer.dock')).toHaveLength(0)
      expect(harness.slots.entries('conversation.chat.commandview')).toHaveLength(0)
      expect(harness.slots.entries('conversation.chat.assistant-actions')).toHaveLength(0)
      expect(harness.slots.entries('sidebar.right.tab.document.actions')).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('registerWaveS1Ux safely handles missing openHq/hubStore and string openTab error via toast notification', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      await harness.runtime.declare({
        'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
        'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' },
      } as never)
      harness.provideSidebarRight({
        initialMounted: 's1' as never,
        onOpenTab: () => { throw 'tab open failed' },
      })
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry() })
      })
      const headerEntry = harness.slots.entries('conversation.session.header.utilities')[0]
      const openHeaderTab = (headerEntry?.inject?.('s1' as never) as { openTab?: (id: 'company-attention') => void } | undefined)?.openTab
      expect(() => openHeaderTab?.('company-attention')).not.toThrow()
      const assistEntry = harness.slots.entries('conversation.chat.assistant-actions')[0]
      const openCultivation = (assistEntry?.inject?.('s1' as never) as { openCultivation?: () => void } | undefined)?.openCultivation
      expect(() => openCultivation?.()).not.toThrow()
      await handle.dispose()
    } finally {
      await harness.dispose()
    }
  })

  it('BUG-393：HQ 占屏 sidebarRight.mounted 为 undefined 时，safeOpenTab 先 selectPanel(null) 并等 mounted 就绪后开右栏', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const hubStore = createHubSubViewStore()
      await harness.runtime.declare({
        'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
      } as never)
      const openTab = vi.fn((id: string) => {
        if (sidebar.mounted.getSnapshot() === undefined) {
          throw new Error(`sidebarRight: no session surface is mounted (${id})`)
        }
      })
      const sidebar = harness.provideSidebarRight({ initialMounted: undefined, onOpenTab: openTab })
      const selectPanel = vi.fn((panel: string | null) => {
        expect(panel).toBeNull()
      })
      harness.provideLayout(selectPanel)

      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry(), hubStore })
      })

      const headerEntry = harness.slots.entries('conversation.session.header.utilities')[0]
      const clickHeaderAttention = (headerEntry?.inject?.('s1' as never) as { openTab?: (tab: 'company-attention' | 'company-board') => void } | undefined)?.openTab
      clickHeaderAttention?.('company-attention')
      expect(selectPanel).toHaveBeenCalledWith(null)
      expect(openTab).not.toHaveBeenCalled()

      sidebar.setMounted('s1' as never)
      expect(openTab).toHaveBeenCalledWith('company-ops')
      expect(hubStore.store.getSnapshot().ops).toBe('attention')

      await handle.dispose()
      expect(harness.slots.entries('conversation.session.header.utilities')).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  // 负例留证 2026-12-04：若 openCultivation 不校验工作区是否有活跃公司会话就直接写 composeIntentStore 并弹 success toast ⇒ 误导用户且残留孤儿意图，BUG-469 红；守卫后绿。BUG-469
  it('BUG-469：工作区无活跃公司会话时 openCultivation 不写入孤儿 intent 也不弹误导性 success toast', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const composeIntentStore = createComposeIntentStore()
      const openHq = vi.fn()
      await harness.runtime.declare({
        'shell.overlay': { kind: 'list', scope: 'root' },
        'sidebar.right.tab.document.actions': { kind: 'list', scope: 'root' },
      } as never)
      harness.provideSidebarRight({ initialMounted: undefined, onOpenTab: vi.fn() })
      // 无活跃公司会话（仅空列表）
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry(), composeIntentStore, openHq })
      })

      const docEntry = harness.slots.entries('sidebar.right.tab.document.actions')[0]
      const openCult = (docEntry?.inject?.() as { openCultivation?: (c?: { filePath?: string }) => void } | undefined)?.openCultivation
      openCult?.({ filePath: '/ws/.dsh-company/deliverables/m1/final.md' })

      expect(composeIntentStore.get()).toBeNull()
      expect(openHq).toHaveBeenCalledWith('cultivation')

      const toastEntry = harness.slots.entries('shell.overlay').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.toastOverlay)
      const toastInj = toastEntry?.inject?.() as {
        hooks?: { toastState?: { getSnapshot: () => { readonly tone?: string; readonly text: string } | null } }
      } | undefined
      const currentToast = toastInj?.hooks?.toastState?.getSnapshot()
      expect(currentToast).not.toBeNull()
      expect(currentToast?.tone).not.toBe('success')
      expect(currentToast?.text).toBe(zh['toast.cultivationNeedSession'])

      await handle.dispose()
    } finally {
      await harness.dispose()
    }
  })

  // 负例留证 2026-12-05：BUG-541 —— AssistantCultivateAction 丢弃子会话 sessionId/parentSessionId/mode/roleId 且 registerWaveS1Ux 无条件先发
  // success toast ⇒ 子会话消息提取变成误导假绿且丢失上下文，红；透传完整源信息并等 outcome 再提示后绿。
  it('BUG-541：子会话 @vp-eng 消息点击提取透传 sessionId/parentSessionId/mode/roleId 且按加载结果发 Toast', async () => {
    const openCultivation = vi.fn()
    const useSubSessions = <S>(sel: (v: {
      byId: Record<string, unknown>
      projectionsBySession: Record<string, { values: Record<string, unknown> } | undefined>
    }) => S) => sel({
      byId: {
        'lead-ceo': {
          id: 'lead-ceo',
          projectionValues: {
            agentPreset: 'ceo',
            agentTeam: { members: [{ id: 'sub-vp', name: 'vp-eng' }] },
            subagentCatalog: [{ id: 'sub-vp', mode: 'continuable' }],
          },
        },
        'sub-vp': { id: 'sub-vp', origin: 'subagent', parentId: 'lead-ceo' },
      },
      projectionsBySession: {},
    })
    const { container } = mountDom(createElement(AssistantCultivateAction, {
      sessionId: 'sub-vp',
      useSessions: useSubSessions,
      messageId: 'msg-vp-1',
      t: makeT(zh),
      openCultivation,
    } as unknown as ComponentProps<typeof AssistantCultivateAction>))
    act(() => { container.querySelector('button')!.click() })
    expect(openCultivation).toHaveBeenCalledWith({
      sessionId: 'sub-vp',
      parentSessionId: 'lead-ceo',
      mode: 'continuable',
      roleId: 'vp-eng',
      messageId: 'msg-vp-1',
    })

    const harness = await createCompanySlotRuntime('zh')
    try {
      const composeIntentStore = createComposeIntentStore()
      await harness.runtime.declare({
        'shell.overlay': { kind: 'list', scope: 'root' },
        'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' },
      } as never)
      harness.provideSidebarRight({ initialMounted: undefined, onOpenTab: vi.fn() })
      const leadId = await harness.sessions.add({ id: 'lead-ceo' })
      await harness.setSessionProjection(leadId, { agentPreset: 'ceo' })
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry(), composeIntentStore, openHq: vi.fn() })
      })
      const assistEntry = harness.slots.entries('conversation.chat.assistant-actions')[0]
      const openCult = (
        assistEntry?.inject?.(leadId as never) as { openCultivation?: (c?: Record<string, unknown>) => void } | undefined
      )?.openCultivation
      const toastEntry = harness.slots.entries('shell.overlay').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.toastOverlay)
      const getToast = () => (
        toastEntry?.inject?.() as { hooks?: { toastState?: { getSnapshot: () => { text: string; tone?: string } | null } } }
      )?.hooks?.toastState?.getSnapshot() ?? null

      openCult?.({ sessionId: 'sub-vp', parentSessionId: 'lead-ceo', mode: 'continuable', roleId: 'vp-eng', messageId: 'msg-vp-1' })
      expect(getToast()).toBeNull()

      composeIntentStore.reportOutcome?.({ id: composeIntentStore.get()!.id, ok: false, messageId: 'msg-vp-1', problem: '找不到消息' })
      expect(getToast()?.text).toContain('找不到消息')
      expect(getToast()?.tone).toBeUndefined()

      openCult?.({ sessionId: 'sub-vp', parentSessionId: 'lead-ceo', mode: 'continuable', roleId: 'vp-eng', messageId: 'msg-vp-2' })
      composeIntentStore.reportOutcome?.({ id: composeIntentStore.get()!.id, ok: true, messageId: 'msg-vp-2' })
      expect(getToast()?.tone).toBe('success')
      expect(getToast()?.text).toContain('msg-vp-2')

      // 同步失败（已挂载 CultivationCompose 消费 intent 时当场 reportOutcome）同样不得丢失 Toast
      const offSync = composeIntentStore.subscribe(() => {
        const current = composeIntentStore.get()
        if (current?.messageId === 'msg-sync-fail') {
          composeIntentStore.consume(current.id)
          composeIntentStore.reportOutcome?.({ id: current.id, ok: false, messageId: 'msg-sync-fail', problem: '同步加载失败' })
        }
      })
      openCult?.({ sessionId: 'sub-vp', parentSessionId: 'lead-ceo', mode: 'continuable', roleId: 'vp-eng', messageId: 'msg-sync-fail' })
      offSync()
      expect(getToast()?.text).toContain('同步加载失败')
      expect(getToast()?.tone).toBeUndefined()
      await handle.dispose()
    } finally {
      await harness.dispose()
    }
  })
})


// 负例留证 2026-12-21：BUG-863 —— side/fork 会话的 parentId 被误当作子代理目标，内联培养投到父会话。
describe('BUG-863：side/fork 内联培养目标是自身', () => {
  it('BUG-863：origin=side 不传 parentSessionId', () => {
    const openCultivation = vi.fn()
    const useSubSessions = <S>(sel: (v: {
      byId: Record<string, unknown>
      projectionsBySession: Record<string, { values: Record<string, unknown> } | undefined>
    }) => S) => sel({
      byId: {
        'root-ceo': { id: 'root-ceo', projectionValues: { agentPreset: 'ceo' } },
        'fork-cfo': { id: 'fork-cfo', origin: 'side', parentId: 'root-ceo', projectionValues: { agentPreset: 'cfo', companySessionPulse: { delegationCount: 1 } } },
      },
      projectionsBySession: {},
    })
    const { container } = mountDom(createElement(AssistantCultivateAction, {
      sessionId: 'fork-cfo',
      useSessions: useSubSessions,
      messageId: 'msg-fork-1',
      t: makeT(zh),
      openCultivation,
    } as ComponentProps<typeof AssistantCultivateAction>))
    act(() => { container.querySelector('button')!.click() })
    expect(openCultivation).toHaveBeenCalledWith({
      sessionId: 'fork-cfo',
      roleId: 'cfo',
      messageId: 'msg-fork-1',
    })
  })

  // 负例留证 2026-12-23：BUG-1108 —— AssistantCultivateAction 对 agentTeam.members 缺 Array/isRecord 守卫，[null] 或 {} 抛 TypeError。
  it('BUG-1108：agentTeam.members 为 [null] 或 {} 时不崩溃', () => {
    for (const members of [[null, 'bad'], {}]) {
      const useMalformed = <S>(sel: (v: {
        byId: Record<string, unknown>
        projectionsBySession: Record<string, { values: Record<string, unknown> } | undefined>
      }) => S) => sel({
        byId: {
          'root-ceo': { id: 'root-ceo', projectionValues: { agentTeam: { members } } },
          'sub-1': { id: 'sub-1', origin: 'subagent', parentId: 'root-ceo', projectionValues: {} },
        },
        projectionsBySession: {},
      })
      expect(() => mountDom(createElement(AssistantCultivateAction, {
        sessionId: 'sub-1',
        useSessions: useMalformed,
        messageId: 'msg-1108',
        t: makeT(zh),
        openCultivation: vi.fn(),
      } as ComponentProps<typeof AssistantCultivateAction>))).not.toThrow()
    }
  })
})
