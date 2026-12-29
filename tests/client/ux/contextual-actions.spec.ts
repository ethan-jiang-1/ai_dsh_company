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
import { createCompanySlotRuntime, declareTestSlots, translateWithLocaleRuntime } from '../../support/company-slot-runtime.ts'
import { asMessageId, asSessionId, makeCompanyT } from '../../support/typed-client-fixtures.ts'
import { asSessionId as asContractSessionId } from '../../support/dsh-contract-fixtures.ts'
import { makeSessionSummary, makeSessionsHook } from '../../support/dsh-client-contract-fixtures.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type CompanyTranslator = ComponentProps<typeof DeliverableFinalDocActions>['t']
const makeT = (dict: Record<string, string>): CompanyTranslator =>
  makeCompanyT(dict as Record<CompanyKey, string>)

const makeTWithParams = makeT

type DocActionsProps = ComponentProps<typeof DeliverableFinalDocActions>
const docActionsProps = (p: Pick<DocActionsProps, 'absolutePath' | 't' | 'openDeliverables' | 'openCultivation'>): DocActionsProps =>
  p as DocActionsProps
type AssistantProps = ComponentProps<typeof AssistantCultivateAction>
const renderAssistant = (props: Omit<Partial<AssistantProps>, 'sessionId' | 'useSessions'> & {
  readonly sessionId: string
  readonly useSessions?: unknown
}) => createElement(AssistantCultivateAction, props as AssistantProps)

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
    const { container, rerender } = mountDom(createElement(DeliverableFinalDocActions, docActionsProps({
      absolutePath: '/ws/README.md',
      t: makeT(zh),
      openDeliverables,
      openCultivation,
    })))
    expect(container.firstChild).toBeNull()

    rerender(createElement(DeliverableFinalDocActions, docActionsProps({
      absolutePath: '/ws/.dsh-company/deliverables/demo/final.md',
      t: makeT(en),
      openDeliverables,
      openCultivation,
    })))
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
    const { container, rerender } = mountDom(renderAssistant({
      sessionId: 's1',
      useSessions: useSessionsPlain,
      messageId: asMessageId('msg-42'),
      t: makeT(zh),
      openCultivation,
    }))
    expect(container.querySelector('button')).toBeNull()

    // V6.5 Slice 4: casual normal CEO chat MUST silence cultivate action (WeChat-light)
    rerender(renderAssistant({
      sessionId: 's1',
      useSessions: useSessionsCasualCeo,
      messageId: asMessageId('msg-42'),
      t: makeT(zh),
      openCultivation,
    }))
    expect(container.querySelector('button')).toBeNull()

    // Formal initiative stage -> renders button and passes sessionId/roleId/messageId
    rerender(renderAssistant({
      sessionId: 's1',
      useSessions: useSessionsCompany,
      messageId: asMessageId('msg-42'),
      t: makeT(zh),
      openCultivation,
    }))
    act(() => { container.querySelector('button')!.click() })
    expect(openCultivation).toHaveBeenCalledWith({ sessionId: 's1', roleId: 'ceo', messageId: 'msg-42' })

    let release!: () => void
    act(() => { release = registerEmbeddedWorkshopSession(asSessionId('s1')) })
    expect(container.querySelector('button')).toBeNull()
    act(() => { release() })
    expect(container.querySelector('button')).not.toBeNull()

    rerender(renderAssistant({
      sessionId: 's1',
      messageId: asMessageId('msg-42'),
      t: makeT(zh),
      openCultivation,
    }))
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
      messageId: asMessageId('msg-sub-1'),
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
      messageId: asMessageId('msg-cmo-1'),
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
      await declareTestSlots(harness.runtime, {
        'shell.overlay': { kind: 'list', scope: 'root' },
        'tool.call.toolview': { kind: 'keyed', scope: 'session' },
        'conversation.composer': { kind: 'chain', scope: 'session' },
        'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
        'conversation.hero.options': { kind: 'list', scope: 'session' },
        'conversation.input.left': { kind: 'list', scope: 'session' },
        'conversation.composer.dock': { kind: 'list', scope: 'session' },
        'conversation.chat.commandview': { kind: 'keyed', scope: 'session' },
        'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' },
        'sidebar.right.tab.document.actions': { kind: 'list', scope: 'root' },
      })
      harness.provideSidebarRight({ initialMounted: asSessionId('s1'), onOpenTab: openTab })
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
      await declareTestSlots(harness.runtime, {
        'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
        'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' },
      })
      harness.provideSidebarRight({
        initialMounted: asSessionId('s1'),
        onOpenTab: () => { throw 'tab open failed' },
      })
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry() })
      })
      const headerEntry = harness.slotEntries('conversation.session.header.utilities')[0]
      const openHeaderTab = (headerEntry?.inject?.(asSessionId('s1')) as { openTab?: (id: 'company-attention') => void } | undefined)?.openTab
      expect(() => openHeaderTab?.('company-attention')).not.toThrow()
      const assistEntry = harness.slotEntries('conversation.chat.assistant-actions')[0]
      const openCultivation = (assistEntry?.inject?.(asSessionId('s1')) as { openCultivation?: () => void } | undefined)?.openCultivation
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
      await declareTestSlots(harness.runtime, {
        'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
      })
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

      const headerEntry = harness.slotEntries('conversation.session.header.utilities')[0]
      const clickHeaderAttention = (headerEntry?.inject?.(asSessionId('s1')) as { openTab?: (tab: 'company-attention' | 'company-board') => void } | undefined)?.openTab
      clickHeaderAttention?.('company-attention')
      expect(selectPanel).toHaveBeenCalledWith(null)
      expect(openTab).not.toHaveBeenCalled()

      sidebar.setMounted(asSessionId('s1'))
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
      await declareTestSlots(harness.runtime, {
        'shell.overlay': { kind: 'list', scope: 'root' },
        'sidebar.right.tab.document.actions': { kind: 'list', scope: 'root' },
      })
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
    const { container } = mountDom(renderAssistant({
      sessionId: 'sub-vp',
      useSessions: useSubSessions,
      messageId: asMessageId('msg-vp-1'),
      t: makeT(zh),
      openCultivation,
    }))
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
      await declareTestSlots(harness.runtime, {
        'shell.overlay': { kind: 'list', scope: 'root' },
        'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' },
      })
      harness.provideSidebarRight({ initialMounted: undefined, onOpenTab: vi.fn() })
      const leadId = await harness.sessions.add({ id: 'lead-ceo' })
      await harness.setSessionProjection(leadId, { agentPreset: 'ceo' })
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry(), composeIntentStore, openHq: vi.fn() })
      })
      const assistEntry = harness.slotEntries('conversation.chat.assistant-actions')[0]
      const openCult = (
        assistEntry?.inject?.(leadId) as { openCultivation?: (c?: Record<string, unknown>) => void } | undefined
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
      expect(getToast()?.text).toBe(zh['toast.cultivationDraftReady'])
      expect(getToast()?.text).not.toContain('msg-vp-2')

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

/**
 * AssistantCultivateAction 的源会话元数据补测：
 * - 子代理只有 parentSessionId 时也能回退成 parentSessionId；
 * - subagentCatalog 的 mode=one-shot 与缺失 catalog 时的 'unknown' 都原样透传；
 * - 子代理无角色名册归属时静默不渲染。
 */
describe('AssistantCultivateAction 源会话元数据补测', () => {
  const t = translateWithLocaleRuntime(zh)

  function mountAssistant(
    rows: Parameters<typeof makeSessionsHook>[0],
    sessionId: string,
    messageId: string,
  ) {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const openCultivation = vi.fn()
    // 只提供组件消费的 props 子集：其余由真实 SlotRenderer 的标准 props 提供。
    const messageIdValue = messageId as NonNullable<AssistantProps['messageId']>
    const props: Partial<AssistantProps> = {
      sessionId: asContractSessionId(sessionId),
      messageId: messageIdValue,
      useSessions: makeSessionsHook(rows),
      t,
      openCultivation,
    }
    act(() => {
      root.render(createElement(AssistantCultivateAction, props as AssistantProps))
    })
    mounted.push({ root, container })
    return { container, openCultivation }
  }

  it('子代理仅带 parentSessionId 时回退为 parentSessionId，one-shot 目录模式原样透传', () => {
    const rows = [
      makeSessionSummary({
        id: 'lead-ps',
        projectionValues: {
          agentPreset: 'ceo',
          subagentCatalog: [{ id: asContractSessionId('child-ps'), createdAt: 1, mode: 'one-shot' }],
        },
      }),
      Object.assign(
        makeSessionSummary({ id: 'child-ps', origin: 'subagent', projectionValues: { agentPreset: 'vp-eng' } }),
        { parentSessionId: 'lead-ps' },
      ),
    ]
    const { container, openCultivation } = mountAssistant(rows, 'child-ps', 'msg-ps')
    const button = container.querySelector('button')
    expect(button).not.toBeNull()
    act(() => { button!.click() })
    expect(openCultivation).toHaveBeenCalledWith({
      sessionId: 'child-ps',
      roleId: 'vp-eng',
      parentSessionId: 'lead-ps',
      mode: 'one-shot',
      messageId: 'msg-ps',
    })
  })

  it('无 subagentCatalog 时 mode 为 unknown；无继承 preset 且目录名无法归一为角色时不渲染', () => {
    const noCatalog = [
      makeSessionSummary({ id: 'lead-nc', projectionValues: { agentPreset: 'ceo' } }),
      makeSessionSummary({ id: 'child-nc', origin: 'subagent', parentId: asContractSessionId('lead-nc'), projectionValues: { agentPreset: 'ceo' } }),
    ]
    const first = mountAssistant(noCatalog, 'child-nc', 'msg-nc')
    expect(first.container.querySelector('button')).not.toBeNull()
    act(() => { first.container.querySelector('button')!.click() })
    expect(first.openCultivation).toHaveBeenCalledWith({
      sessionId: 'child-nc',
      roleId: 'ceo',
      parentSessionId: 'lead-nc',
      mode: 'unknown',
      messageId: 'msg-nc',
    })

    const unknownCatalogName = [
      makeSessionSummary({
        id: 'lead-un',
        projectionValues: {
          agentPreset: 'ceo',
          subagentCatalog: [{
            id: asContractSessionId('child-un'),
            createdAt: 1,
            mode: 'continuable',
            label: 'Special Probe',
            name: 'special-probe',
          }],
        },
      }),
      makeSessionSummary({ id: 'child-un', origin: 'subagent', parentId: asContractSessionId('lead-un') }),
    ]
    const second = mountAssistant(unknownCatalogName, 'child-un', 'msg-un')
    expect(second.container.querySelector('button')).toBeNull()
    expect(second.openCultivation).not.toHaveBeenCalled()
  })
})
