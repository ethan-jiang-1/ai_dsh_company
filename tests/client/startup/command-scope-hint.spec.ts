// @vitest-environment happy-dom
// 负例留证 2026-11-27：CommandScopeHint 去掉 isEmbeddedWorkshopSession 抑制 ⇒ HQ 内嵌培养工坊窄框下显示命令提示条（BUG-393）；还原后绿。BUG-393
/**
 * composer 提示「斜杠命令要等会话开始后才回话」的 keyless 判据（BUG-290）。
 *
 * 为什么单独立一条：这条提示的全部价值就在**触发条件**——会话还没开始时出现、已有轮次时消失。
 * 触发错了要么是噪声（每个会话都挂一句废话），要么等于没做（该出现时不在）。判据面 = 纯渲染；
 * 真页面复核 = 隔离 home 起实例看 composer 行。
 */
import { act, createElement, useSyncExternalStore } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CommandScopeHint, registerCommandScopeHint } from '../../../packages/company-pack/src/client/startup/CommandScopeHint.tsx'
import commandScopeHintCss from '../../../packages/company-pack/src/client/startup/CommandScopeHint.module.css'
import { isEmbeddedWorkshopSession, registerEmbeddedWorkshopSession, subscribeEmbeddedWorkshopSessions } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import { asSessionId, makeCompanyT } from '../../support/typed-client-fixtures.ts'
import type { ComponentProps } from 'react'

/** 假会话列表快照面：`blank` 由用例指定。 */
const listFace = (blank: boolean | undefined) => ({
  subscribe: () => () => {},
  getSnapshot: () => ({ byId: { 'session-1': blank === undefined ? undefined : { blank } } }),
})

type HintProps = ComponentProps<typeof CommandScopeHint>
type InputHook = NonNullable<HintProps['useInput']>
const t = makeCompanyT(zh)

const inputFace = (draft: string): InputHook => sel => sel({ draft } as Parameters<Parameters<InputHook>[0]>[0])

const render = (blank: boolean | undefined, draft = '/req'): string => renderToStaticMarkup(createElement(CommandScopeHint, {
  sessionId: asSessionId('session-1'),
  list: listFace(blank),
  useInput: inputFace(draft),
  t,
}))

// 负例留证 2026-11-21：撤掉 CommandScopeHint 与槽注册后 `vitest run tests/client/startup/command-scope-hint.spec.ts` 无法导入（组件不存在），真页面同期无该提示文本；
// 接回后 3/3 绿、两态复核通过。BUG-290
describe('composer 命令作用域提示（BUG-290 + 2026-12-04 仅敲 / 现身）', () => {
  it('会话还没开始（blank=true）且草稿为空或普通自然语言 ⇒ 常态静默不渲染（零黑话打扰）', () => {
    expect(render(true, '')).toBe('')
    expect(render(true, '帮我润色一句给客户的微信')).toBe('')
  })

  it('会话还没开始（blank=true）且用户键入 / 开头 ⇒ 提示出现，并说清「命令是会话级的」', () => {
    const markup = render(true, '/req check')
    expect(markup).toContain('斜杠命令要等会话开始后才回话')
    expect(markup).toContain('会话级')
  })

  it('会话已有轮次（blank=false）⇒ 不渲染（不在正常会话里挂废话）', () => {
    expect(render(false)).toBe('')
  })

  it('BUG-393：内嵌培养工坊会话（blank=true）⇒ 不渲染命令作用域提示', () => {
    const release = registerEmbeddedWorkshopSession(asSessionId('session-1'))
    try {
      expect(render(true)).toBe('')
    } finally {
      release()
    }
  })

  it('会话行还没加载（undefined）⇒ 不渲染，不猜', () => {
    expect(render(undefined)).toBe('')
  })

  it('list.subscribe 通知 blank 状态切换时触发状态同步回调', async () => {
    const { act } = await import('react')
    const { createRoot } = await import('react-dom/client')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let blank = true
    let listener: (() => void) | undefined
    const reactiveList = {
      subscribe: (fn: () => void) => { listener = fn; return () => { listener = undefined } },
      getSnapshot: () => ({ byId: { 'session-1': { blank } } }),
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CommandScopeHint, { sessionId: asSessionId('session-1'), list: reactiveList, useInput: inputFace('/prd'), t }))
      })
      expect(host.textContent).toContain('斜杠命令要等会话开始后才回话')
      blank = false
      await act(async () => { listener?.() })
      expect(host.textContent).toBe('')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-11-27：将 workshop-sessions.ts 的 notifyWorkshopListeners 改为空操作后 `vitest run
  // tests/client/startup/command-scope-hint.spec.ts` 红（BUG-400 用例期望 host.textContent 为 '' 实为提示文案）；还原后 7/7 绿。BUG-400
  it('BUG-400：内嵌工坊会话登记/重复/幂等注销与 subscribeEmbeddedWorkshopSessions 实时更新 CommandScopeHint', async () => {
    const { act } = await import('react')
    const { createRoot } = await import('react-dom/client')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    expect(isEmbeddedWorkshopSession(undefined)).toBe(false)
    let notifications = 0
    const unsub = subscribeEmbeddedWorkshopSessions(() => { notifications += 1 })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CommandScopeHint, { sessionId: asSessionId('session-1'), list: listFace(true), useInput: inputFace('/req'), t }))
      })
      expect(host.textContent).toContain('斜杠命令要等会话开始后才回话')

      let release1!: () => void
      let release2!: () => void
      await act(async () => {
        release1 = registerEmbeddedWorkshopSession(asSessionId('session-1'))
        release2 = registerEmbeddedWorkshopSession(asSessionId('session-1'))
      })
      expect(host.textContent).toBe('')
      expect(notifications).toBe(1)

      await act(async () => {
        release1()
        release2()
      })
      expect(host.textContent).toContain('斜杠命令要等会话开始后才回话')
      expect(notifications).toBe(2)
      await act(async () => { release1() })
      expect(notifications).toBe(2)
    } finally {
      unsub()
      act(() => { root.unmount() })
      host.remove()
    }
  })
})

/** 注册体：走真实 SlotTestRuntime + SlotRegistry + SlotRenderer，并证 HMR dispose 零残留。 */
describe('registerCommandScopeHint：挂到 composer 槽（SlotTestRuntime + HMR）', () => {
  // BUG-293 的教训：注册体用例此前只断言 id/order/sessionId，于是「组件本身能用」与「真实注入的面」
  // 两半各自绿、拼起来崩。判据必须**渲染 inject 的真实产物**。
  // 负例留证 2026-11-22：把 inject 恢复成 list: undefined as never 后 `vitest run tests/client/startup/command-scope-hint.spec.ts` 1 failed /
  // 3 passed；接回真实 list 后 4/4 绿。BUG-293
// 负例留证 2026-12-04：CommandScopeHint 去掉 role="status" ⇒ 空白页键入 `/` 时读屏失去状态播报，BUG-441 用例红；还原后绿。BUG-441
  it('真实 SlotTestRuntime inject 产物经 SlotRenderer 渲染（BUG-293）：blank=true 出提示，blank=false 不出，且 dispose 零残留', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const sessionId = await harness.sessions.add({ id: 'session-1' })
      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[sessionId]
          if (cur !== undefined) draft.byId[sessionId] = { ...cur, blank: true }
        })
      })
      const ref = harness.sessions.retain(sessionId, { source: 'testView' })
      await declareTestSlots(harness.runtime, { 'conversation.input.left': { kind: 'list', scope: 'session' } })

      const handle = await harness.mountPlugin((ctx) => {
        ctx.inject(['slots'], (scoped) => {
          Reflect.apply(registerCommandScopeHint, undefined, [scoped, harness.sessions.list])
        })
      })

      const entries = harness.slots.entries('conversation.input.left')
      expect(entries).toHaveLength(1)
      expect(entries[0]?.options.id).toBe('company-command-scope')
      expect(entries[0]?.options.order).toBe(11)

      let draftValue = ''
      const draftListeners = new Set<() => void>()
      const subscribeDraft = (fn: () => void) => {
        draftListeners.add(fn)
        return () => { draftListeners.delete(fn) }
      }
      const useInputReactive = <S>(sel: (s: { readonly draft: string }) => S): S => {
        const current = useSyncExternalStore(subscribeDraft, () => draftValue, () => draftValue)
        return sel({ draft: current })
      }
      const setDraftAndRerender = async (nextDraft: string) => {
        draftValue = nextDraft
        await act(async () => {
          for (const fn of draftListeners) fn()
        })
      }

      const view = harness.runtime.renderSlot('conversation.input.left', { useInput: useInputReactive }, { session: ref })
      // 空白态默认草稿为空：常态彻底隐身，不渲染任何黑话
      expect(view.container.textContent?.trim()).toBe('')

      // 用户在空白页真的键入 `/` 开头时才浮现提醒（BUG-290 + BUG-441 status role）
      await setDraftAndRerender('/req check')
      expect(view.container.textContent).toContain(zh['command.scopeHint'])
      expect(view.container.querySelector(`.${commandScopeHintCss['wk-command-scope-hint']}`)?.getAttribute('role')).toBe('status')

      // 活体切语 zh → en（locale: COMPANY_NS 响应式 t，不依赖静态 inject）
      await act(async () => { await harness.setLocale('en') })
      expect(view.container.textContent).toContain(en['command.scopeHint'])
      await act(async () => { await harness.setLocale('zh') })
      expect(view.container.textContent).toContain(zh['command.scopeHint'])

      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[sessionId]
          if (cur !== undefined) draft.byId[sessionId] = { ...cur, blank: false }
        })
      })
      expect(view.container.textContent?.trim()).toBe('')

      // HMR dispose must remove the slot registration and clear rendered DOM
      await handle.dispose()
      ref.release()
      expect(harness.slots.entries('conversation.input.left')).toHaveLength(0)
      expect(view.container.textContent?.trim()).toBe('')
    } finally {
      await harness.dispose()
    }
  })
})
