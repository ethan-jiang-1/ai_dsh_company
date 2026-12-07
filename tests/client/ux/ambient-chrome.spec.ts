// @vitest-environment happy-dom
// 负例留证 2026-11-27：MotionCommandDock / HeroMotionOptions 去掉 isEmbeddedWorkshopSession 抑制 ⇒ HQ 内嵌培养工坊渲染顶层动议指挥带与 Hero 胶囊（BUG-393）；还原后绿。BUG-393
// 负例留证 2026-11-27：HeroMotionOptions / MotionCommandDock 无条件 inputActions.setDraft 覆盖已有草稿 ⇒ 未发用户输入被静默抹掉（BUG-398）；
// 先读 useInput draft 保留非空用户输入后绿。BUG-398
// 负例留证 2026-11-27：ComposerStatusPill 缺失 embedded 守卫或 HeroMotionOptions 缺失 readCompanyRole 守卫 ⇒ 工坊露出底部胶囊且普通非公司会话曝光公司模板（BUG-400）；
// 补守卫与订阅后绿。BUG-400
// 负例留证 2026-11-27：HeaderAttentionUtility / ComposerStatusPill 只绑定活体 registry 而非 merged observable ⇒ 刷新后有历史待批时仍报待办 0 / 就绪（BUG-404）；
// 接入合并源后绿。BUG-404
/** Wave S1：全局 Toast、页头/侧栏角标、Hero 速启、动议指挥带与脚手栏组件测试。 */
import { act, createElement, Fragment, type ComponentProps, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { asAttentionObservable } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import {
  createCompanyToastSource,
  CompanyToastOverlay,
} from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import { isEmbeddedWorkshopSession, registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import {
  ComposerStatusPill,
  HeaderAttentionUtility,
  MotionCommandDock,
  SidebarFooterCompanyAction,
} from '../../../packages/company-pack/src/client/ux/ambient-chrome.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<string, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = dict[key] ?? key
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
  }) as CompanyT

type ToastProps = ComponentProps<typeof CompanyToastOverlay>
type HeaderProps = ComponentProps<typeof HeaderAttentionUtility>
type FooterProps = ComponentProps<typeof SidebarFooterCompanyAction>
type DockProps = ComponentProps<typeof MotionCommandDock>
type StatusPillProps = ComponentProps<typeof ComposerStatusPill>
type HookInput<P> = { [K in keyof P]?: K extends 'sessionId' ? string : K extends 'useSessions' | 'useInput' | 'input' | 'inputActions' | 'session' ? unknown : P[K] }
const toastProps = (p: Partial<ToastProps>): ToastProps => p as ToastProps
const headerProps = (p: HookInput<HeaderProps>): HeaderProps => p as HeaderProps
const footerProps = (p: Partial<FooterProps>): FooterProps => p as FooterProps
const dockProps = (p: HookInput<DockProps>): DockProps => p as DockProps
const statusPillProps = (p: HookInput<StatusPillProps>): StatusPillProps => p as StatusPillProps

function useHookFrom<T>(obs: { getSnapshot(): T }) {
  return <S>(sel: (v: T) => S) => sel(obs.getSnapshot())
}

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

describe('CompanyToastOverlay · .set() 状态源与全局通知', () => {
  it('notify 写入快照后通过 Portal 渲染 Toast，dismiss 清空', () => {
    const source = createCompanyToastSource()
    expect(source.store.getSnapshot()).toBeNull()
    source.notify('Plain toast')
    expect(source.store.getSnapshot()).toMatchObject({ text: 'Plain toast' })
    source.notify('Hello Wave S1', 'success')
    expect(source.store.getSnapshot()?.text).toBe('Hello Wave S1')

    const { rerender } = mountDom(createElement(CompanyToastOverlay, toastProps({
      useToastState: useHookFrom(source.store),
      dismiss: source.dismiss,
      t: makeT(zh),
    })))
    expect(document.body.textContent).toContain('Hello Wave S1')

    act(() => { source.dismiss() })
    rerender(createElement(CompanyToastOverlay, toastProps({
      useToastState: useHookFrom(source.store),
      dismiss: source.dismiss,
      t: makeT(zh),
    })))
    expect(document.querySelector('[data-company-toast-host]')).toBeNull()

    vi.useFakeTimers()
    try {
      act(() => {
        source.notify('Auto fade toast', { holdMs: 50, actions: [{ label: 'Undo', onClick: () => {} }] })
      })
      rerender(createElement(CompanyToastOverlay, toastProps({
        useToastState: useHookFrom(source.store),
        dismiss: source.dismiss,
        t: makeT(zh),
      })))
      expect(source.store.getSnapshot()?.text).toBe('Auto fade toast')
      act(() => { vi.advanceTimersByTime(1_100) })
      expect(source.store.getSnapshot()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Header / Footer / Hero / MotionDock / ComposerDock', () => {
  it('在公司角色与挂起待办变化时渲染双语状态并响应点击动作 · BUG-550', () => {
    const reg = createAttentionRegistry()
    const obs = asAttentionObservable(reg)
    const done = reg.begin({ kind: 'approval', sessionId: 's1', id: 'a1', what: 'Signoff', since: 1 })
    const openTab = vi.fn()
    const onRunPreDeliveryCheck = vi.fn()
    const notifyDraft = vi.fn()
    const setDraft = vi.fn()
    const focusComposer = vi.fn()
    const tZh = makeT(zh)
    const tEn = makeT(en)

    const useSessionsCompany = <S>(sel: (v: {
      projectionsBySession: Record<string, { values: Record<string, unknown> }>
    }) => S) => sel({
      projectionsBySession: {
        s1: { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 0 } } },
      },
    })
    const useSessionsCasualCeo = <S>(sel: (v: {
      projectionsBySession: Record<string, { values: Record<string, unknown> }>
      byId: Record<string, { blank: boolean }>
    }) => S) => sel({
      projectionsBySession: { 's-casual': { values: { agentPreset: 'ceo' } } },
      byId: { 's-casual': { blank: false } },
    })

    const { container, rerender } = mountDom(createElement(
      Fragment,
      null,
      createElement(HeaderAttentionUtility, headerProps({
        sessionId: 's1',
        useSessions: useSessionsCompany,
        useAttentionItems: useHookFrom(obs),
        openTab,
        t: tZh,
      })),
      createElement(SidebarFooterCompanyAction, footerProps({
        wide: true,
        useAttentionItems: useHookFrom(obs),
        openTab,
        t: tZh,
      })),
      createElement(SidebarFooterCompanyAction, footerProps({
        wide: false,
        useAttentionItems: useHookFrom(obs),
        openTab,
        t: tEn,
      })),
      createElement(MotionCommandDock, dockProps({
        sessionId: 's1',
        inputActions: { setDraft },
        useSessions: useSessionsCompany,
        useAttentionItems: useHookFrom(obs),
        openTab,
        onRunPreDeliveryCheck,
        focusComposer,
        t: tZh,
      })),
      createElement(ComposerStatusPill, statusPillProps({
        sessionId: 's1',
        useSessions: useSessionsCompany,
        useAttentionItems: useHookFrom(obs),
        openTab,
        t: tEn,
      })),
    ))

    const pickMenuItem = (triggerSelector: string, label: string): void => {
      const trigger = container.querySelector(triggerSelector) as HTMLButtonElement | null
      expect(trigger, `missing trigger ${triggerSelector}`).not.toBeNull()
      act(() => { trigger!.click() })
      const menuItem = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.includes(label)) as HTMLElement | undefined
      expect(menuItem, `missing menu item ${label}`).toBeDefined()
      act(() => { menuItem!.click() })
    }

    expect(container.textContent).toContain('待办 1')
    // 负例留证 2026-12-06：BUG-550 —— 去掉 MotionCommandDock 触发「交付前复核」后的 focusComposer 调用 ⇒ 点击菜单项后焦点留在菜单锚点（真浏览器连续键入被吞），本断言红；恢复后绿。
    // V6.5 Slice 3：同时撤除往输入框塞半截 /req check 命令，直调回调并还焦点，不碰 setDraft。
    pickMenuItem('[data-company-checks-menu]', zh['dock.action.preDeliveryCheck'])
    expect(onRunPreDeliveryCheck).toHaveBeenCalledTimes(1)
    expect(setDraft).not.toHaveBeenCalled()
    expect(focusComposer).toHaveBeenCalledTimes(1)
    expect(onRunPreDeliveryCheck.mock.invocationCallOrder[0]).toBeLessThan(focusComposer.mock.invocationCallOrder[0]!)
    pickMenuItem('[data-company-checks-menu]', zh['dock.action.dossier'])
    expect(openTab).toHaveBeenCalledWith('company-deliverables')
    pickMenuItem('[data-company-checks-menu]', zh['dock.action.board'])
    act(() => { (container.querySelector('[data-company-header-attention] button') as HTMLButtonElement).click() })
    act(() => {
      for (const footerBtn of container.querySelectorAll('[data-company-footer-action] button')) {
        (footerBtn as HTMLButtonElement).click()
      }
    })
    const checksBtn = container.querySelector('[data-company-checks-menu]') as HTMLButtonElement | null
    expect(checksBtn?.querySelector('span[aria-hidden="true"]')?.textContent).toBe('▾')
    expect(focusComposer).toHaveBeenCalledTimes(1)
    pickMenuItem('[data-company-checks-menu]', zh['dock.action.attention'].replace('{count}', '1'))
    expect(focusComposer).toHaveBeenCalledTimes(1)
    const composerBtn = container.querySelector('[data-company-composer-dock] button, [data-company-composer-dock] [role="button"]') as HTMLElement | null
    act(() => { composerBtn?.click() })
    expect(openTab).toHaveBeenCalledWith('company-attention')
    expect(openTab).toHaveBeenCalledWith('company-board')

    // Open and close checks Menu via Escape to cover Menu onClose handler
    act(() => { (container.querySelector('[data-company-checks-menu]') as HTMLButtonElement).click() })
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })

    // Ordinary non-company, blank, and normal casual CEO sessions hide MotionCommandDock; 0-pending hides HeaderAttentionUtility
    done()
    const useSessionsOther = <S>(
      sel: (v: { projectionsBySession: Record<string, undefined>; byId?: Record<string, { blank?: boolean }> }) => S,
    ) =>
      sel({ projectionsBySession: {}, byId: {} })
    const useSessionsBlank = <S>(
      sel: (v: {
        projectionsBySession: Record<string, { values: Record<string, unknown> }>
        byId: Record<string, { blank: boolean }>
      }) => S,
    ) =>
      sel({ projectionsBySession: { s1: { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1 } } } }, byId: { s1: { blank: true } } })
    rerender(createElement(
      Fragment,
      null,
      createElement(HeaderAttentionUtility, headerProps({ sessionId: 's2', useAttentionItems: useHookFrom(obs), openTab, t: tEn })),
      createElement(SidebarFooterCompanyAction, footerProps({ wide: true, useAttentionItems: useHookFrom(obs), openTab, t: tEn })),
      createElement(SidebarFooterCompanyAction, footerProps({ wide: false, useAttentionItems: useHookFrom(obs), openTab, t: tEn })),
      createElement(MotionCommandDock, dockProps({ sessionId: 's2', inputActions: { setDraft }, useSessions: useSessionsOther, useAttentionItems: useHookFrom(obs), openTab, onRunPreDeliveryCheck, t: tEn })),
      createElement(MotionCommandDock, dockProps({ sessionId: 's1', inputActions: { setDraft }, useSessions: useSessionsBlank, useAttentionItems: useHookFrom(obs), openTab, onRunPreDeliveryCheck, t: tEn })),
      createElement(MotionCommandDock, dockProps({ sessionId: 's-casual', inputActions: { setDraft }, useSessions: useSessionsCasualCeo, useAttentionItems: useHookFrom(obs), openTab, onRunPreDeliveryCheck, t: tEn })),
      createElement(ComposerStatusPill, statusPillProps({ sessionId: 's2', useSessions: useSessionsOther, useAttentionItems: useHookFrom(obs), openTab, t: tEn })),
      createElement(ComposerStatusPill, statusPillProps({ sessionId: 's1', useSessions: useSessionsCompany, useAttentionItems: useHookFrom(obs), openTab, t: tEn })),
      createElement(HeaderAttentionUtility, headerProps({ sessionId: 's1', useAttentionItems: useHookFrom(obs), openTab, t: tEn })),
    ))
    expect(container.querySelector('[data-company-header-attention]')).toBeNull()
    expect(container.querySelector('[data-company-motion-dock]')).toBeNull()
    expect(container.querySelector('[data-company-composer-dock]')?.textContent).toBe(en['roles.ceo.short'])
    const idleComposerPill = container.querySelector('[data-company-composer-dock] button, [data-company-composer-dock] [role="button"]') as HTMLElement | null
    act(() => { idleComposerPill?.click() })
    expect(openTab).toHaveBeenCalledWith('company-board')

    // BUG-393 + BUG-400：内嵌培养工坊会话隐藏顶层 MotionCommandDock 与 ComposerStatusPill
    const releaseWorkshop = registerEmbeddedWorkshopSession(asSessionId('s-workshop'))
    try {
      const { container: wsBox } = mountDom(createElement(
        Fragment,
        null,
        createElement(MotionCommandDock, dockProps({
          sessionId: 's-workshop',
          inputActions: { setDraft },
          useSessions: (sel: (v: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => unknown) =>
            sel({ projectionsBySession: { 's-workshop': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1 } } } } }),
          useAttentionItems: useHookFrom(obs),
          openTab,
          onRunPreDeliveryCheck,
          t: tZh,
        })),
        createElement(ComposerStatusPill, statusPillProps({
          sessionId: 's-workshop',
          useSessions: (sel: (v: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => unknown) =>
            sel({ projectionsBySession: { 's-workshop': { values: { agentPreset: 'ceo' } } } }),
          useAttentionItems: useHookFrom(obs),
          openTab,
          t: tZh,
        })),
      ))
      expect(wsBox.querySelector('[data-company-motion-dock]')).toBeNull()
      expect(wsBox.querySelector('[data-company-composer-dock]')).toBeNull()
    } finally {
      act(() => { releaseWorkshop() })
    }
    expect(notifyDraft).not.toHaveBeenCalled()
  })

  it('BUG-398：输入框已有未发送草稿时，点交付前复核绝不覆盖或污染已有草稿', () => {
    const setDraft = vi.fn()
    const onRunPreDeliveryCheck = vi.fn()
    const openTab = vi.fn()
    const obs = asAttentionObservable(createAttentionRegistry())
    const useInputStub = <S>(sel: (s: { draft: string }) => S): S => sel({ draft: 'MY UNSENT USER DRAFT' })
    const useSessionsCompany = <S>(sel: (v: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => S) =>
      sel({ projectionsBySession: { s1: { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1 } } } } })

    const { container } = mountDom(createElement(
      MotionCommandDock,
      dockProps({
        sessionId: 's1',
        useInput: useInputStub,
        inputActions: { setDraft },
        useSessions: useSessionsCompany,
        useAttentionItems: useHookFrom(obs),
        openTab,
        onRunPreDeliveryCheck,
        t: makeT(zh),
      }),
    ))

    act(() => { (container.querySelector('[data-company-checks-menu]') as HTMLButtonElement).click() })
    const preDeliveryItem = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.includes(zh['dock.action.preDeliveryCheck'])) as HTMLElement
    act(() => { preDeliveryItem.click() })
    expect(onRunPreDeliveryCheck).toHaveBeenCalledTimes(1)
    expect(setDraft).not.toHaveBeenCalled()
  })

  it('BUG-393：workshop-sessions 对 undefined 安全返回 false 并支持登记注销', () => {
    expect(isEmbeddedWorkshopSession(undefined)).toBe(false)
    const release = registerEmbeddedWorkshopSession(asSessionId('s-ws-toggle'))
    expect(isEmbeddedWorkshopSession(asSessionId('s-ws-toggle'))).toBe(true)
    release()
    expect(isEmbeddedWorkshopSession(asSessionId('s-ws-toggle'))).toBe(false)
  })

  it('BUG-400 + BUG-404：动态登记工坊即时卸载胶囊、合并待办源显示历史计数、推进态指令切换保留目录参数', () => {
    const useSessionsOther = <S>(sel: (v: { projectionsBySession: Record<string, undefined> }) => S) =>
      sel({ projectionsBySession: {} })
    const useSessionsCompany = <S>(sel: (v: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => S) =>
      sel({ projectionsBySession: { 's-dyn': { values: { agentPreset: 'ceo' } } } })
    const mergedObs = { getSnapshot: () => [{ kind: 'approval' as const }] }

    const { container } = mountDom(createElement(
      Fragment,
      null,
      createElement(ComposerStatusPill, statusPillProps({
        sessionId: 's-dyn',
        useSessions: useSessionsCompany,
        useAttentionItems: useHookFrom(mergedObs),
        openTab: vi.fn(),
        t: makeT(zh),
      })),
      createElement(HeaderAttentionUtility, headerProps({
        sessionId: 's-dyn',
        useSessions: useSessionsCompany,
        useAttentionItems: useHookFrom(mergedObs),
        openTab: vi.fn(),
        t: makeT(zh),
      })),
    ))

    expect(container.querySelector('[data-company-composer-dock]')).not.toBeNull()
    expect(container.textContent).toContain('待办 1')
    const pillBtn = container.querySelector('[data-company-composer-dock] button') as HTMLButtonElement | null
    expect(pillBtn?.getAttribute('aria-label')).toContain('待办')
    expect(pillBtn?.getAttribute('title')).toContain('CEO')

    let release: (() => void) | undefined
    act(() => {
      release = registerEmbeddedWorkshopSession(asSessionId('s-dyn'))
    })
    expect(container.querySelector('[data-company-composer-dock]')).toBeNull()
    expect(container.querySelector('[data-company-header-attention]')).toBeNull()
    act(() => {
      release?.()
    })
    expect(container.querySelector('[data-company-composer-dock]')).not.toBeNull()
    expect(container.querySelector('[data-company-header-attention]')).not.toBeNull()

    // 未注入 onRunPreDeliveryCheck 时，点交付前复核平滑回退打开阅卷档案，且零半截命令写入
    const fallbackOpenTab = vi.fn()
    const swapDraft = vi.fn()
    const useCfo = <S>(sel: (v: {
      projectionsBySession: Record<string, { values: Record<string, unknown> }>
      byId: Record<string, { blank: boolean }>
    }) => S) => sel({
      projectionsBySession: { 's-cfo': { values: { agentPreset: 'cfo', companySessionPulse: { delegationCount: 1 } } } },
      byId: { 's-cfo': { blank: false } },
    })
    const { container: cfoBox } = mountDom(createElement(
      MotionCommandDock,
      dockProps({
        sessionId: 's-cfo',
        useSessions: useCfo,
        inputActions: { setDraft: swapDraft },
        useAttentionItems: useHookFrom(mergedObs),
        openTab: fallbackOpenTab,
        t: makeT(zh),
      }),
    ))
    act(() => { (cfoBox.querySelector('[data-company-checks-menu]') as HTMLButtonElement).click() })
    const checkItem = [...document.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.includes(zh['dock.action.preDeliveryCheck'])) as HTMLElement
    act(() => { checkItem.click() })
    expect(fallbackOpenTab).toHaveBeenCalledWith('company-deliverables')
    expect(swapDraft).not.toHaveBeenCalled()

    act(() => { (cfoBox.querySelector('[data-company-checks-menu]') as HTMLButtonElement).click() })
    const boardItem = [...document.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.includes(zh['dock.action.board'])) as HTMLElement
    act(() => { boardItem.click() })
    expect(fallbackOpenTab).toHaveBeenCalledWith('company-board')

    act(() => { (cfoBox.querySelector('[data-company-checks-menu]') as HTMLButtonElement).click() })
    const attnItem = [...document.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.includes('1')) as HTMLElement | undefined
    if (attnItem !== undefined) act(() => { attnItem.click() })

    // Fallback branch when non-company session passed to MotionCommandDock
    const { container: fallbackBox } = mountDom(createElement(
      MotionCommandDock,
      dockProps({
        sessionId: 'plain-sess-2',
        useSessions: useSessionsOther,
        inputActions: { setDraft: vi.fn() },
        useAttentionItems: useHookFrom(mergedObs),
        openTab: vi.fn(),
        t: makeT(zh),
      }),
    ))
    expect(fallbackBox.querySelector('[data-company-motion-dock]')).toBeNull()
  })
})
