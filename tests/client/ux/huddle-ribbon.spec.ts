// @vitest-environment happy-dom
/**
 * V6.5 Slice 2：互斥 32px 会审丝带（`HuddleRibbon`）与零轮询右栏展开态观察者回归。
 *
 * 证明：
 * 1. 普通轻聊、空白会话、非公司 `standard` 会话返回 null（零噪声）；
 * 2. 多高管推进态且右栏收起时展示 32px 单行丝带（推进计数 + tabular-nums 已用时长 + 唯一预警 + 展开本案现场按钮）；
 * 3. 右栏展开后丝带立刻静音退让返回 null（空间正交与零复读公理），收起后自动重现；
 * 4. 真 DSH `SlotTestRuntime` 下支持 `zh ↔ en` 实时切换零残中，且 `dispose()` 彻底清理观察者与槽位。
 */
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { COMPANY_NS } from '../../../packages/company-pack/src/client/locales.ts'
import {
  createRightSidebarExpandedObservable,
  formatElapsedTimer,
  HuddleRibbon,
  reconcilePulseDelegations,
  touchesRightbarMutations,
  type HuddleRibbonProps,
} from '../../../packages/company-pack/src/client/ux/huddle-ribbon.tsx'
import { S1_CLIENT_SURFACE_IDS } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { clearConversationPaneRoles, syncConversationPaneRole } from '../../../packages/company-pack/src/client/contract/pane-role.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

interface MutableSnapshot<T> extends ObservableSnapshot<T> {
  set(next: T): void
}

function makeSnapshot<T>(initial: T): MutableSnapshot<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set: (next) => {
      if (Object.is(value, next)) return
      value = next
      for (const listener of Array.from(listeners)) listener()
    },
  }
}

const cleanups: Array<() => Promise<void>> = []

afterEach(async () => {
  while (cleanups.length > 0) {
    await cleanups.pop()!()
  }
})

async function createRibbonHarness(expandedStore: MutableSnapshot<boolean>, openLiveDesk: () => void) {
  const harness = await createCompanySlotRuntime('zh')
  cleanups.push(async () => { await harness.dispose() })
  await harness.runtime.declare({
    'conversation.input.dock': { kind: 'list', scope: 'session' },
  })
  const pluginHandle = await harness.mountPlugin({
    inject: ['slots'],
    apply: (ctx) => {
      ctx.slots.inject('conversation.input.dock', () =>
        ctx.slots.register({
          name: 'conversation.input.dock',
          id: S1_CLIENT_SURFACE_IDS.huddleRibbon,
          order: 15,
          locale: COMPANY_NS,
          inject: () => ({
            hooks: { rightSidebarExpanded: expandedStore },
            openLiveDesk,
          }),
        }, HuddleRibbon),
      )
    },
  })
  return { harness, pluginHandle }
}

async function seedTestSession(
  rt: Awaited<ReturnType<typeof createCompanySlotRuntime>>['runtime'],
  id: ReturnType<typeof SessionId>,
  opts: {
    readonly blank: boolean
    readonly title: string
    readonly preset: string
    readonly pulse: Record<string, unknown>
  },
) {
  await rt.sessions.add({ id, summary: { blank: opts.blank, title: opts.title } })
  await act(async () => {
    rt.sessions.list.update((draft) => {
      draft.projectionsBySession = {
        ...draft.projectionsBySession,
        [id]: {
          revision: 1,
          values: {
            agentPreset: opts.preset,
            companySessionPulse: opts.pulse,
          },
        },
      }
    })
  })
  return rt.sessions.retain(id, { source: 'mainView' })
}

function makeInputZone(
  rt: Awaited<ReturnType<typeof createCompanySlotRuntime>>['runtime'],
  id: ReturnType<typeof SessionId>,
): Pick<HuddleRibbonProps, 'session' | 'input'> {
  const binding = rt.sessions.binding(id)
  if (binding === undefined) throw new Error(`missing binding for ${String(id)}`)
  return {
    session: binding.session.getSnapshot(),
    input: {
      draft: '',
      attachmentIds: [],
      draftRev: 0,
      phase: 'plain',
      occurrences: [],
      queue: [],
    },
  }
}

describe('V6.5 Slice 2 HuddleRibbon (conversation.input.dock)', () => {
  it('stays hidden on normal chat, blank session, and non-company standard session', async () => {
    const expanded = makeSnapshot(false)
    const openLiveDesk = vi.fn()
    const { harness } = await createRibbonHarness(expanded, openLiveDesk)
    const rt = harness.runtime

    const sNormal = SessionId('s-ribbon-normal')
    const sBlank = SessionId('s-ribbon-blank')
    const sStandard = SessionId('s-ribbon-std')
    const refNormal = await seedTestSession(rt, sNormal, {
      blank: false,
      title: 'Chat',
      preset: 'ceo',
      pulse: { revision: 1, pendingSignoffs: 0, activeDelegations: 0, delegationCount: 0, signoffCount: 0, presentedCount: 0 },
    })
    const refBlank = await seedTestSession(rt, sBlank, {
      blank: true,
      title: '',
      preset: 'ceo',
      pulse: { revision: 1, activeDelegations: 2, delegationCount: 2 },
    })
    const refStd = await seedTestSession(rt, sStandard, {
      blank: false,
      title: 'Std',
      preset: 'standard',
      pulse: { revision: 1, activeDelegations: 2, delegationCount: 2 },
    })

    const vNormal = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sNormal), { session: refNormal })
    expect(vNormal.container.querySelector('[data-company-huddle-ribbon]')).toBeNull()

    const vBlank = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sBlank), { session: refBlank })
    expect(vBlank.container.querySelector('[data-company-huddle-ribbon]')).toBeNull()

    const vStd = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sStandard), { session: refStd })
    expect(vStd.container.querySelector('[data-company-huddle-ribbon]')).toBeNull()
  })

  it('shows 32px ribbon while collaborating & rightbar collapsed, immediately yields when rightbar expands, switches zh↔en live, and disposes cleanly', async () => {
    const expanded = makeSnapshot(false)
    const openLiveDesk = vi.fn()
    const { harness, pluginHandle } = await createRibbonHarness(expanded, openLiveDesk)
    const rt = harness.runtime

    const sActive = SessionId('s-ribbon-active')
    const refActive = await seedTestSession(rt, sActive, {
      blank: false,
      title: '定价策略',
      preset: 'ceo',
      pulse: {
        revision: 4,
        pendingSignoffs: 1,
        activeDelegations: 2,
        delegationCount: 2,
        signoffCount: 0,
        presentedCount: 0,
        activeSince: Date.now() - 75_000,
        seats: [
          { id: 'c-1', roleId: 'vp-eng', status: 'running', mode: 'one-shot' },
          { id: 'c-2', roleId: 'cfo', status: 'running', mode: 'continuable' },
        ],
      },
    })

    const view = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sActive), { session: refActive })
    const ribbon = view.container.querySelector('[data-company-huddle-ribbon]')
    expect(ribbon).not.toBeNull()
    expect(ribbon?.textContent).toContain('2 位高管协同推进中')
    expect(ribbon?.textContent).toContain('1 项待拍板')
    expect(view.container.querySelector('[data-huddle-elapsed]')?.textContent).toMatch(/^\d+:\d{2}$/)

    const openBtn = view.container.querySelector<HTMLButtonElement>('[data-huddle-open-desk]')
    expect(openBtn).not.toBeNull()
    await act(async () => { openBtn!.click() })
    expect(openLiveDesk).toHaveBeenCalledTimes(1)

    // Live locale switch to English
    await act(async () => { await harness.setLocale('en') })
    const enText = view.container.textContent ?? ''
    expect(enText).toContain('2 executives collaborating')
    expect(enText).toContain('Open live desk')
    assertEnglishUiClean(enText, 'HuddleRibbon en')

    // Mutual exclusion: expanding right sidebar immediately hides ribbon
    await act(async () => { expanded.set(true) })
    expect(view.container.querySelector('[data-company-huddle-ribbon]')).toBeNull()

    // Collapsing right sidebar brings ribbon back
    await act(async () => { expanded.set(false) })
    expect(view.container.querySelector('[data-company-huddle-ribbon]')).not.toBeNull()

    // HMR dispose clears the slot entry cleanly
    await act(async () => { await pluginHandle.dispose() })
    expect(view.container.querySelector('[data-company-huddle-ribbon]')).toBeNull()
  })

  it('createRightSidebarExpandedObservable reacts to mounted + DOM attribute toggles and cleans up on dispose', async () => {
    let expandedState = false
    const mounted = makeSnapshot<SessionId | undefined>(SessionId('s-1'))
    const panel = document.createElement('div')
    document.body.append(panel)

    const handle = createRightSidebarExpandedObservable(
      { isExpanded: () => expandedState, mounted },
      document,
    )
    const seen: boolean[] = []
    const unsub = handle.observable.subscribe(() => { seen.push(handle.observable.getSnapshot()) })
    expect(handle.observable.getSnapshot()).toBe(false)

    expandedState = true
    panel.setAttribute('data-sidebar-right-open', 'true')
    await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(handle.observable.getSnapshot()).toBe(true)
    expect(seen).toContain(true)

    expandedState = false
    mounted.set(SessionId('s-2'))
    expect(handle.observable.getSnapshot()).toBe(false)

    unsub()
    handle.dispose()
    expandedState = true
    mounted.set(SessionId('s-3'))
    expect(handle.observable.getSnapshot()).toBe(false)
    panel.remove()
  })

  it('observes hidden, structural add/remove, and session-target mutations inside the sidebar', async () => {
    document.body.innerHTML = ''
    const session = document.createElement('div')
    session.setAttribute('data-sidebar-right-session', 's-mutation')
    document.body.append(session)
    const handle = createRightSidebarExpandedObservable({ mounted: makeSnapshot(undefined) }, document)
    const unsubscribe = handle.observable.subscribe(() => {})
    try {
      const open = document.createElement('div')
      open.setAttribute('data-sidebar-right-open', '')
      session.append(open)
      await Promise.resolve()
      await new Promise((resolve) => { setTimeout(resolve, 0) })

      session.hidden = true
      await Promise.resolve()
      await new Promise((resolve) => { setTimeout(resolve, 0) })
      session.hidden = false

      open.remove()
      await Promise.resolve()
      await new Promise((resolve) => { setTimeout(resolve, 0) })

      const sibling = document.createElement('div')
      sibling.setAttribute('data-sidebar-right-open', '')
      document.body.append(sibling)
      await Promise.resolve()
      await new Promise((resolve) => { setTimeout(resolve, 0) })
      sibling.remove()
      await Promise.resolve()
      await new Promise((resolve) => { setTimeout(resolve, 0) })
    } finally {
      unsubscribe()
      handle.dispose()
      document.body.innerHTML = ''
    }
  })

  it('routes rightbar mutation records through the observer predicate', () => {
    document.body.innerHTML = ''
    const session = document.createElement('div')
    session.setAttribute('data-sidebar-right-session', 's-mutation-fake')
    document.body.append(session)
    const emptyNodes = document.createElement('div').childNodes
    const nodeListOf = (...nodes: Node[]): NodeList => {
      const box = document.createElement('div')
      for (const node of nodes) box.append(node)
      return box.childNodes
    }
    const record = (partial: Partial<MutationRecord>): MutationRecord => ({
      addedNodes: emptyNodes,
      removedNodes: emptyNodes,
      ...partial,
    } as MutationRecord)
    expect(touchesRightbarMutations([record({ type: 'attributes', attributeName: 'hidden', target: session })])).toBe(true)
    expect(touchesRightbarMutations([record({ type: 'attributes', attributeName: 'data-sidebar-right-open', target: session })])).toBe(true)
    expect(touchesRightbarMutations([record({ type: 'childList', target: session })])).toBe(true)
    const added = document.createElement('div')
    added.setAttribute('data-sidebar-right-open', '')
    const addedNodes = nodeListOf(added)
    expect(touchesRightbarMutations([record({ type: 'childList', target: document.body, addedNodes })])).toBe(true)
    expect(touchesRightbarMutations([record({ type: 'childList', target: document.body, removedNodes: addedNodes })])).toBe(true)
    document.body.innerHTML = ''
  })

  it('formatElapsedTimer formats mm:ss cleanly and rejects invalid inputs', () => {
    expect(formatElapsedTimer(undefined, 10_000)).toBeNull()
    expect(formatElapsedTimer(0, 10_000)).toBeNull()
    expect(formatElapsedTimer(1_000, 1_000)).toBe('0:00')
    expect(formatElapsedTimer(1_000, 66_000)).toBe('1:05')
  })

  it('W1A：reconcilePulseDelegations 回落 subagentTiming 且 createRightSidebarExpandedObservable 捕获 isExpanded 抛错', () => {
    const failed = reconcilePulseDelegations(
      { revision: 1, pendingSignoffs: 0, activeDelegations: 0, delegationCount: 1, signoffCount: 0, presentedCount: 0, seats: [] },
      {
        lead: { running: false },
        kidFail: {
          parentId: 'lead',
          origin: 'subagent',
          running: false,
          projectionValues: { subagentTiming: { lastTurnCompleted: false } },
        },
        kidOk: {
          parentId: 'lead',
          origin: 'subagent',
          running: false,
          projectionValues: { subagentTiming: { lastTurnCompleted: true } },
        },
      },
      'lead',
    )
    expect(failed).toEqual({ activeCount: 0, failedCount: 1 })

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const handle = createRightSidebarExpandedObservable(
        { isExpanded: () => { throw new Error('unmounted') } },
        document,
      )
      expect(handle.observable.getSnapshot()).toBe(false)
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('sidebarRight.isExpanded failed'))
      handle.dispose()
      const nullDocHandle = createRightSidebarExpandedObservable({}, null)
      expect(nullDocHandle.observable.getSnapshot()).toBe(false)
      const unsubA = nullDocHandle.observable.subscribe(() => {})
      const unsubB = nullDocHandle.observable.subscribe(() => {})
      unsubA()
      unsubB()
      nullDocHandle.dispose()
    } finally {
      warnSpy.mockRestore()
    }
  })

  // 负例留证 2026-12-07：BUG-583 —— HuddleRibbon 未结合 byId 子会话真实 running/terminal 校核过期 pulse.activeDelegations/activeSince ⇒
  // 历史已中断子会话仍永续显示「1 位高管推进中」与狂飙计时器；本用例红；校核 byId 后转为阻塞警示并停表（全完成则隐身）即绿。
  it('BUG-583：byId 子会话已 interrupted 或 completed 时不再信任过期 pulse.activeDelegations 与计时器', async () => {
    const expanded = makeSnapshot(false)
    const openLiveDesk = vi.fn()
    const { harness } = await createRibbonHarness(expanded, openLiveDesk)
    const rt = harness.runtime

    const sInterruptedLead = SessionId('s-ribbon-stale-interrupted')
    const cVpeng = SessionId('c-vpeng-interrupted')
    const cCmo = SessionId('c-cmo-done')
    await rt.sessions.add({ id: cVpeng, summary: { blank: false, title: 'VP-Eng', parentId: sInterruptedLead, running: false } })
    await rt.sessions.add({ id: cCmo, summary: { blank: false, title: 'CMO', parentId: sInterruptedLead, running: false } })
    const refInterrupted = await seedTestSession(rt, sInterruptedLead, {
      blank: false,
      title: '委派 CMO 起草 MRD 并评审',
      preset: 'ceo',
      pulse: {
        revision: 3,
        pendingSignoffs: 0,
        activeDelegations: 1,
        delegationCount: 2,
        signoffCount: 0,
        presentedCount: 0,
        activeSince: Date.now() - 136_000_000,
        seats: [
          { id: 'c-vpeng-interrupted', childSessionId: 'c-vpeng-interrupted', roleId: 'vp-eng', status: 'running', mode: 'continuable' },
          { id: 'c-cmo-done', childSessionId: 'c-cmo-done', roleId: 'cmo', status: 'done', mode: 'continuable' },
        ],
      },
    })
    await act(async () => {
      rt.sessions.list.update((draft) => {
        const vpengProj: Record<string, unknown> = { agentPreset: 'vp-eng', companyDelegationTerminal: { lastTurnEnd: 'interrupted' } }
        const cmoProj: Record<string, unknown> = { agentPreset: 'cmo', companyDelegationTerminal: { lastTurnEnd: 'completed' } }
        draft.byId[cVpeng] = {
          ...draft.byId[cVpeng]!,
          parentId: sInterruptedLead,
          running: false,
          projectionValues: vpengProj,
        }
        draft.byId[cCmo] = {
          ...draft.byId[cCmo]!,
          parentId: sInterruptedLead,
          running: false,
          projectionValues: cmoProj,
        }
      })
    })

    const vInterrupted = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sInterruptedLead), { session: refInterrupted })
    const ribbon = vInterrupted.container.querySelector('[data-company-huddle-ribbon]')
    expect(ribbon).not.toBeNull()
    expect(ribbon?.textContent).toContain('协同推进遇阻')
    expect(ribbon?.textContent).toContain('1 位高管遇阻')
    expect(ribbon?.textContent).not.toContain('推进中')
    expect(vInterrupted.container.querySelector('[data-huddle-elapsed]')).toBeNull()

    // 若所有子会话均已完成且无待拍板，丝带应彻底隐身
    const sAllDone = SessionId('s-ribbon-stale-done')
    const cDoneOnly = SessionId('c-done-only')
    await rt.sessions.add({ id: cDoneOnly, summary: { blank: false, title: 'CFO', parentId: sAllDone, running: false } })
    const refDone = await seedTestSession(rt, sAllDone, {
      blank: false,
      title: '已完成委派',
      preset: 'ceo',
      pulse: {
        revision: 2,
        pendingSignoffs: 0,
        activeDelegations: 1,
        delegationCount: 1,
        activeSince: Date.now() - 9_000_000,
        seats: [
          { id: 'c-done-only', childSessionId: 'c-done-only', roleId: 'cfo', status: 'running', mode: 'continuable' },
        ],
      },
    })
    await act(async () => {
      rt.sessions.list.update((draft) => {
        const cfoProj: Record<string, unknown> = { agentPreset: 'cfo', companyDelegationTerminal: { lastTurnEnd: 'completed' } }
        draft.byId[cDoneOnly] = {
          ...draft.byId[cDoneOnly]!,
          parentId: sAllDone,
          running: false,
          projectionValues: cfoProj,
        }
      })
    })
    const vDone = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sAllDone), { session: refDone })
    expect(vDone.container.querySelector('[data-company-huddle-ribbon]')).toBeNull()
  })

  // 负例留证 2026-12-07：BUG-587 —— syncConversationPaneRole 必须仅给公司会话面板打 data-company-role，同屏分屏 standard 会话不得被标记，dispose 时全量清理。
  it('BUG-587：syncConversationPaneRole 仅标记公司会话面板、不触碰分屏 standard 面板且 clearConversationPaneRoles 彻底清理', () => {
    const ceoPane = document.createElement('div')
    ceoPane.setAttribute('data-conversation-content', '')
    ceoPane.setAttribute('data-conversation-session', 's-ceo-pane')
    const stdPane = document.createElement('div')
    stdPane.setAttribute('data-conversation-content', '')
    stdPane.setAttribute('data-conversation-session', 's-std-pane')
    document.body.append(ceoPane, stdPane)
    try {
      syncConversationPaneRole('s-ceo-pane', 'ceo', document)
      syncConversationPaneRole('s-std-pane', 'standard', document)
      expect(ceoPane.getAttribute('data-company-role')).toBe('ceo')
      expect(stdPane.getAttribute('data-company-role')).toBeNull()

      clearConversationPaneRoles(document)
      expect(ceoPane.getAttribute('data-company-role')).toBeNull()
      expect(stdPane.getAttribute('data-company-role')).toBeNull()
    } finally {
      ceoPane.remove()
      stdPane.remove()
    }
  })

  // 负例留证 2026-12-07：BUG-598 —— HuddleRibbon 仅允许 stage==='initiative' 且未合并子会话实时 projectionsBySession 时，delivered+遇阻用例红；接回后绿。
  it('BUG-598：delivered 阶段后续子会话遇阻或存在待批时仍亮丝带，且优先采用实时 projectionsBySession 覆盖陈旧 byId 终态', async () => {
    const expanded = makeSnapshot(false)
    const openLiveDesk = vi.fn()
    const { harness } = await createRibbonHarness(expanded, openLiveDesk)
    const rt = harness.runtime

    const sDelivered = SessionId('s-ribbon-delivered-blocked')
    const cVpEng = SessionId('c-vpeng-live-interrupted')
    await rt.sessions.add({ id: cVpEng, summary: { blank: false, title: 'VP-Eng', parentId: sDelivered, running: false } })
    const refDelivered = await seedTestSession(rt, sDelivered, {
      blank: false,
      title: '二轮修订动议',
      preset: 'ceo',
      pulse: {
        revision: 5,
        pendingSignoffs: 0,
        activeDelegations: 0,
        delegationCount: 2,
        presentedCount: 2,
        seats: [
          { id: 'c-vpeng-live-interrupted', childSessionId: 'c-vpeng-live-interrupted', roleId: 'vp-eng', status: 'done', mode: 'continuable' },
        ],
      },
    })
    await act(async () => {
      rt.sessions.list.update((draft) => {
        // byId 里仍是上一轮的旧 completed 终态，但实时 projectionsBySession 已翻为 interrupted
        const staleByIdProj: Record<string, unknown> = { agentPreset: 'vp-eng', companyDelegationTerminal: { lastTurnEnd: 'completed' } }
        draft.byId[cVpEng] = {
          ...draft.byId[cVpEng]!,
          parentId: sDelivered,
          running: false,
          projectionValues: staleByIdProj,
        }
        const liveChildProj: Record<string, unknown> = { agentPreset: 'vp-eng', companyDelegationTerminal: { lastTurnEnd: 'interrupted' } }
        draft.projectionsBySession = {
          ...draft.projectionsBySession,
          [cVpEng]: { revision: 2, values: liveChildProj },
        }
      })
    })

    const view = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sDelivered), { session: refDelivered })
    const ribbon = view.container.querySelector('[data-company-huddle-ribbon]')
    expect(ribbon).not.toBeNull()
    expect(ribbon?.textContent).toContain('协同推进遇阻')
    expect(ribbon?.textContent).toContain('1 位高管遇阻')
  })

  it('BUG-598：目录合成的无投影冷子会话（running:false 且 projectionValues:undefined）不得把异常终止父会话上的 running 席位伪造为 done', async () => {
    const expanded = makeSnapshot(false)
    const openLiveDesk = vi.fn()
    const { harness } = await createRibbonHarness(expanded, openLiveDesk)
    const rt = harness.runtime

    const sDelivered = SessionId('s-ribbon-catalog-cold-blocked')
    const cColdChild = SessionId('c-catalog-no-proj-blocked')
    await rt.sessions.add({ id: cColdChild, summary: { blank: false, title: 'VP-Eng', parentId: sDelivered, running: false } })
    const refDelivered = await seedTestSession(rt, sDelivered, {
      blank: false,
      title: '已交付后追问遇阻',
      preset: 'ceo',
      pulse: {
        revision: 9,
        pendingSignoffs: 0,
        activeDelegations: 1,
        delegationCount: 2,
        presentedCount: 1,
        lastTurnEnd: 'interrupted',
        activeSince: Date.now() - 120_000,
        seats: [
          { id: cColdChild, childSessionId: cColdChild, roleId: 'vp-eng', status: 'running', mode: 'continuable' },
        ],
      },
    })
    await act(async () => {
      rt.sessions.list.update((draft) => {
        const next = {
          ...draft.byId[cColdChild]!,
          parentId: sDelivered,
          running: false,
        }
        Reflect.deleteProperty(next, 'projectionValues')
        draft.byId[cColdChild] = next
      })
    })

    const blockedView = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sDelivered), { session: refDelivered })
    const ribbon = blockedView.container.querySelector('[data-company-huddle-ribbon]')
    expect(ribbon).not.toBeNull()
    expect(ribbon?.textContent).toContain('协同推进遇阻')
    expect(ribbon?.textContent).toContain('1 位高管遇阻')
    expect(blockedView.container.querySelector('[data-huddle-elapsed]')).toBeNull()

    // 互补断言：同一无投影冷子会话若挂在正常 completed 父会话下，仍收敛为 done 并隐藏丝带（零幽灵计时器）
    const sCompleted = SessionId('s-ribbon-catalog-cold-done')
    const cDoneChild = SessionId('c-catalog-no-proj-done')
    await rt.sessions.add({ id: cDoneChild, summary: { blank: false, title: 'VP-Eng Done', parentId: sCompleted, running: false } })
    const refCompleted = await seedTestSession(rt, sCompleted, {
      blank: false,
      title: '已交付正常收口',
      preset: 'ceo',
      pulse: {
        revision: 4,
        pendingSignoffs: 0,
        activeDelegations: 1,
        delegationCount: 1,
        presentedCount: 1,
        lastTurnEnd: 'completed',
        activeSince: Date.now() - 120_000,
        seats: [
          { id: cDoneChild, childSessionId: cDoneChild, roleId: 'vp-eng', status: 'running', mode: 'continuable' },
        ],
      },
    })
    await act(async () => {
      rt.sessions.list.update((draft) => {
        const next = {
          ...draft.byId[cDoneChild]!,
          parentId: sCompleted,
          running: false,
        }
        Reflect.deleteProperty(next, 'projectionValues')
        draft.byId[cDoneChild] = next
      })
    })

    const doneView = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sCompleted), { session: refCompleted })
    expect(doneView.container.querySelector('[data-company-huddle-ribbon]')).toBeNull()
  })

  it('覆盖 syncConversationPaneRole / clearConversationPaneRoles 空文档/空ID/多窗格切换守卫、rightSidebarExpanded catch 回退与 MutationObserver', async () => {
    syncConversationPaneRole('', 'ceo', document)
    syncConversationPaneRole('s-undef', 'ceo', undefined)
    clearConversationPaneRoles(undefined)

    const paneA = document.createElement('div')
    paneA.setAttribute('data-conversation-content', '')
    paneA.setAttribute('data-conversation-session', 'pane-a')
    const paneB = document.createElement('div')
    paneB.setAttribute('data-conversation-content', '')
    paneB.setAttribute('data-conversation-session', 'pane-b')
    document.body.append(paneA, paneB)
    syncConversationPaneRole('pane-a', 'ceo')
    expect(paneA.dataset.companyRole).toBe('ceo')
    expect(paneB.dataset.companyRole).toBeUndefined()
    syncConversationPaneRole('pane-a', null)
    expect(paneA.dataset.companyRole).toBeUndefined()
    syncConversationPaneRole('pane-b', 'cfo')
    expect(paneB.dataset.companyRole).toBe('cfo')
    clearConversationPaneRoles()
    expect(paneB.dataset.companyRole).toBeUndefined()
    paneA.remove()
    paneB.remove()

    const mounted = makeSnapshot<SessionId | undefined>(SessionId('s-obs-1'))
    const handle = createRightSidebarExpandedObservable({
      mounted,
      isExpanded: () => { throw new Error('unmounted') },
    }, document)
    const seen: boolean[] = []
    const unsub = handle.observable.subscribe(() => { seen.push(handle.observable.getSnapshot()) })
    expect(handle.observable.getSnapshot()).toBe(false)

    // Simulate MutationObserver when mounted flips and DOM shows open rightbar
    const openEl = document.createElement('div')
    openEl.setAttribute('data-sidebar-right-open', '')
    document.body.append(openEl)
    handle.sync()
    const obsHandle = createRightSidebarExpandedObservable({ mounted }, document)
    expect(obsHandle.observable.getSnapshot()).toBe(true)
    obsHandle.dispose()
    openEl.remove()
    unsub()
    handle.dispose()

    const byId = {
      lead: { origin: 'human', running: false },
      subRun: { parentId: 'lead', origin: 'subagent', running: true },
      subFail: { parentSessionId: 'lead', origin: 'subagent', running: false, projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'error' } } },
      humanFork: { parentId: 'lead', origin: 'human', running: true },
    }
    expect(reconcilePulseDelegations({ seats: [] }, byId, 'lead')).toEqual({ activeCount: 1, failedCount: 1 })
  })

  // 负例留证 2026-12-27：role=status 包整条丝带（含每秒变的 elapsed）→ 读屏每秒播报，BUG-1254 用例红；live 区只包状态文本后绿。BUG-1254
  it('BUG-1254：aria-live 区只包状态文本，不含每秒变化的 elapsed', async () => {
    const expanded = makeSnapshot(false)
    const { harness } = await createRibbonHarness(expanded, vi.fn())
    const rt = harness.runtime
    const sActive = SessionId('s-ribbon-1254')
    const ref = await seedTestSession(rt, sActive, {
      blank: false,
      title: 'huddle 1254',
      preset: 'ceo',
      pulse: {
        revision: 1,
        activeDelegations: 1,
        delegationCount: 1,
        activeSince: Date.now() - 70_000,
        seats: [{ id: 'c-1254', roleId: 'vp-eng', status: 'running', mode: 'one-shot' }],
      },
    })
    const view = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sActive), { session: ref })
    const ribbon = view.container.querySelector('[data-company-huddle-ribbon]')
    expect(ribbon).not.toBeNull()
    const live = ribbon!.matches('[role="status"]') ? ribbon : ribbon!.querySelector('[role="status"]')
    expect(live).not.toBeNull()
    expect(live!.textContent).toContain('1 位高管推进中')
    const elapsed = ribbon!.querySelector('[data-huddle-elapsed]')
    expect(elapsed).not.toBeNull()
    expect(live!.contains(elapsed)).toBe(false)
    expect(live!.textContent).not.toMatch(/\d+:\d{2}/)
    expect(elapsed!.getAttribute('aria-hidden')).toBe('true')
  })

  it('UX-09：已交付且仅含交付前历史重试失败时 effectiveHuddleFailedCount 归零，交付后新失败与实时升级失败仍告警', async () => {
    const { effectiveHuddleFailedCount } = await import('../../../packages/company-pack/src/client/contract/huddle-helpers.ts')
    const deliveredPreRetry = {
      presentedCount: 1,
      postDeliveryFailedCount: 0,
      seats: [
        { id: 'c-old', childSessionId: 'c-old', roleId: 'cfo', status: 'failed' as const, mode: 'one-shot' as const },
        { id: 'c-ok', childSessionId: 'c-ok', roleId: 'vp-eng', status: 'done' as const, mode: 'one-shot' as const },
      ],
    }
    expect(effectiveHuddleFailedCount(deliveredPreRetry, { activeCount: 0, failedCount: 1 }, {}, 'lead-1')).toBe(0)
    // 交付后新增失败仍告警
    expect(effectiveHuddleFailedCount(
      { ...deliveredPreRetry, postDeliveryFailedCount: 2 },
      { activeCount: 0, failedCount: 1 },
      {},
      'lead-1',
    )).toBe(2)
    // 实时升级失败（BUG-598）仍告警
    const liveFailedById = {
      'c-ok': {
        origin: 'subagent',
        parentId: 'lead-1',
        running: false,
        projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'error' } },
      },
    }
    expect(effectiveHuddleFailedCount(deliveredPreRetry, { activeCount: 0, failedCount: 1 }, liveFailedById, 'lead-1')).toBe(1)
    expect(effectiveHuddleFailedCount(
      { presentedCount: 1, postDeliveryFailedCount: 3, seats: [] },
      { activeCount: 0, failedCount: 1 },
      {},
      'lead-1',
    )).toBe(3)
    expect(effectiveHuddleFailedCount(
      { presentedCount: 1, postDeliveryFailedCount: 3, seats: [], lastTurnEnd: 'error' },
      { activeCount: 0, failedCount: 2 },
      {
        'lead-1': {
          origin: 'subagent',
          running: false,
          projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'error' } },
        },
      },
      'lead-1',
    )).toBe(2)

    // 丝带在已交付 + 仅交付前重试失败下保持静音返回 null
    const expanded = makeSnapshot(false)
    const { harness } = await createRibbonHarness(expanded, vi.fn())
    const rt = harness.runtime
    const sQuiet = SessionId('s-ribbon-ux09')
    const ref = await seedTestSession(rt, sQuiet, {
      blank: false,
      title: 'delivered quiet',
      preset: 'ceo',
      pulse: {
        revision: 5,
        activeDelegations: 0,
        delegationCount: 2,
        presentedCount: 1,
        postDeliveryFailedCount: 0,
        seats: [
          { id: 'c-old', roleId: 'cfo', status: 'failed', mode: 'one-shot' },
          { id: 'c-ok', roleId: 'vp-eng', status: 'done', mode: 'one-shot' },
        ],
      },
    })
    const view = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sQuiet), { session: ref })
    expect(view.container.querySelector('[data-company-huddle-ribbon]')).toBeNull()
  })

  it('Wave 3 UI-30: unrelated chat mutations outside right sidebar do not trigger isExpanded reads', async () => {
    const isExpanded = vi.fn(() => false)
    const handle = createRightSidebarExpandedObservable({ isExpanded }, document)
    const chatNode = document.createElement('div')
    document.body.append(chatNode)
    const unsub = handle.observable.subscribe(() => {})
    try {
      isExpanded.mockClear()
      chatNode.textContent = 'streaming chat delta'
      chatNode.setAttribute('hidden', '')
      await Promise.resolve()
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(isExpanded).not.toHaveBeenCalled()
    } finally {
      unsub()
      handle.dispose()
      chatNode.remove()
    }
  })

  it('first-time Live Desk hint switches from onboarding CTA to compact CTA after click', async () => {
    globalThis.localStorage.clear()
    const expanded = makeSnapshot(false)
    const openLiveDesk = vi.fn()
    const { harness } = await createRibbonHarness(expanded, openLiveDesk)
    const rt = harness.runtime
    const sActive = SessionId('s-ribbon-first-time')
    const ref = await seedTestSession(rt, sActive, {
      blank: false,
      title: 'first motion',
      preset: 'ceo',
      pulse: { revision: 2, activeDelegations: 1, delegationCount: 1, presentedCount: 0, seats: [{ id: 'c1', roleId: 'cmo', status: 'running', mode: 'one-shot' }] },
    })
    const view = rt.renderSlot('conversation.input.dock', makeInputZone(rt, sActive), { session: ref })
    const btn = view.container.querySelector('[data-huddle-open-desk]') as HTMLButtonElement
    expect(btn.textContent).toBe('展开右侧「本案现场」看分工 →')
    await act(async () => { btn.click() })
    expect(openLiveDesk).toHaveBeenCalledOnce()
    expect(view.container.querySelector('[data-huddle-open-desk]')?.textContent).toBe('展开本案现场 →')
    globalThis.localStorage.clear()
  })
})
