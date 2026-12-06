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
  type HuddleRibbonProps,
} from '../../../packages/company-pack/src/client/ux/huddle-ribbon.tsx'
import { S1_CLIENT_SURFACE_IDS } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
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
      } as typeof draft.projectionsBySession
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
    await act(async () => { harness.setLocale('en') })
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

  it('formatElapsedTimer formats mm:ss cleanly and rejects invalid inputs', () => {
    expect(formatElapsedTimer(undefined, 10_000)).toBeNull()
    expect(formatElapsedTimer(0, 10_000)).toBeNull()
    expect(formatElapsedTimer(1_000, 1_000)).toBe('0:00')
    expect(formatElapsedTimer(1_000, 66_000)).toBe('1:05')
  })
})
