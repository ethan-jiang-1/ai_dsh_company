// @vitest-environment happy-dom
/** Wave W2 左侧会话行零占地悬停组织脉搏（sidebar.session.row.hover）与右键/三点菜单项单测。 */
// 负例留证 2026-12-04：SessionRowHqMenuItem 仅认 stage !== 'normal' 而漏掉 isRunning === true ⇒ CEO 运行中会话点右上打开报错但菜单漏项，BUG-445 用例红；对齐 HQ 判据后绿。BUG-445
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  SessionRowCultivateMenuItem,
  SessionRowHqMenuItem,
  SessionRowPulseHover,
} from '../../../packages/company-pack/src/client/ux/session-chrome.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const raw = dict[key]
    return params === undefined
      ? raw
      : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
  }) as unknown as CompanyT

describe('Wave W2 session row hover pulse & menu actions', () => {
  it('SessionRowPulseHover 仅对公司会话展示角色、任务进度与待双签计数', async () => {
    const useSessions = (sel: (state: unknown) => unknown) => sel({
      projectionsBySession: {
        's-company': {
          values: {
            agentPreset: 'ceo',
            agentTeam: {
              members: [],
              tasks: [
                { id: 't1', status: 'in_progress' },
                { id: 't2', status: 'completed' },
                { id: 't3', status: 'pending' },
              ],
            },
          },
        },
      },
    })
    const useAttentionItems = (sel: (items: readonly { jumpTo?: string; kind: string }[]) => unknown) =>
      sel([{ jumpTo: 's-company', kind: 'approval' }])

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-plain' as SessionId,
        useSessions,
        useAttentionItems,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.innerHTML).toBe('')

    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-company' as SessionId,
        useSessions,
        useAttentionItems,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.querySelector('[data-company-session-pulse]')).not.toBeNull()
    expect(host.querySelector('[data-wk-role="ceo"]')).not.toBeNull()
    expect(host.textContent).toContain('CEO')
    expect(host.textContent).toContain('1/3')
    expect(host.textContent).toContain('1')

    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-paused-tasks' as SessionId,
        useSessions: (sel: (state: unknown) => unknown) => sel({
          projectionsBySession: {
            's-paused-tasks': { values: { agentPreset: 'cfo', agentTeam: { tasks: [{ id: 't1', status: 'pending' }] } } },
          },
        }),
        useAttentionItems: (sel: (items: readonly unknown[]) => unknown) => sel([]),
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.textContent).toContain('0/1')

    const idleSessions = (sel: (state: unknown) => unknown) => sel({
      projectionsBySession: {
        's-idle': { values: { agentPreset: 'cfo' } },
        's-ceo-plain': { values: { agentPreset: 'ceo' } },
        's-delegated-only': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 0 } } },
        's-signoff-only': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 0, signoffCount: 1, pendingSignoffs: 1, presentedCount: 0 } } },
        's-delivered': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 1 } } },
      },
    })
    // 普通 CEO 纯对话（零任务、零待拍板、零委派）静默返回空，不再强贴「CEO · 就绪」
    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-ceo-plain' as SessionId,
        useSessions: idleSessions,
        useAttentionItems: (sel: (items: readonly unknown[]) => unknown) => sel([]),
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.innerHTML).toBe('')

    // 非 CEO 单聊保留高管身份，不贴无意义的「就绪」Tag
    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-idle' as SessionId,
        useSessions: idleSessions,
        useAttentionItems: (sel: (items: readonly unknown[]) => unknown) => sel([]),
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.querySelector('[data-wk-role="cfo"]')).not.toBeNull()
    expect(host.textContent).not.toContain('就绪')

    // 已出成品展示人话「已出成品」
    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-delivered' as SessionId,
        useSessions: idleSessions,
        useAttentionItems: (sel: (items: readonly unknown[]) => unknown) => sel([]),
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.textContent).toContain(zh['sessionStage.delivered'])

    // 推进态且 0 任务 / 0 待拍板：有委派次数展示「已协作 N 次」，无委派次数展示「推进中」
    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-delegated-only' as SessionId,
        useSessions: idleSessions,
        useAttentionItems: (sel: (items: readonly unknown[]) => unknown) => sel([]),
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.textContent).toContain(zh['sessionPulse.delegated'].replace('{count}', '2'))

    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-signoff-only' as SessionId,
        useSessions: idleSessions,
        useAttentionItems: (sel: (items: readonly unknown[]) => unknown) => sel([]),
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.textContent).toContain(zh['sessionStage.initiative'])

    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-company' as SessionId,
        useSessions: (sel: (state: unknown) => unknown) => sel({
          byId: {
            's-company': { id: 's-company' },
            's-child-1': { id: 's-child-1', parentId: 's-company' },
          },
          projectionsBySession: {
            's-company': { values: { agentPreset: 'ceo', agentTeam: { tasks: [] } } },
          },
        }),
        useAttentionItems: (sel: (items: readonly unknown[]) => unknown) => sel([
          { kind: 'approval', jumpTo: 's-child-1' },
        ]),
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.textContent).toContain('待拍板 1')

    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-company' as SessionId,
        useSessions,
        useAttentionItems,
        t: makeT(en),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)

    act(() => { root.unmount() })
    host.remove()
  })

  it('SessionRowHqMenuItem 仅对正式推进 / 已出成品 / 职能单聊显示，并经 useMenuOpenState 关闭菜单与跳转', async () => {
    const setOpen = vi.fn()
    const openHq = vi.fn()
    const openCultivation = vi.fn()
    const useSessions = (sel: (state: unknown) => unknown) => sel({
      projectionsBySession: {
        's-ceo-plain': { values: { agentPreset: 'ceo' } },
        's-cfo-plain': { values: { agentPreset: 'cfo' } },
        's-ceo': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1, presentedCount: 0 } } },
        's-delivered': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 1 } } },
      },
    })

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    // 非公司会话与普通 CEO 纯对话均保持纯净原生菜单（返回空）
    for (const sid of ['s-other', 's-ceo-plain'] as SessionId[]) {
      await act(async () => {
        root.render(createElement(SessionRowHqMenuItem, {
          sessionId: sid,
          displayTitle: 'Plain',
          useMenuOpenState: () => [true, setOpen] as const,
          useSessions,
          openHq,
          t: makeT(zh),
        } as unknown as ComponentProps<typeof SessionRowHqMenuItem>))
      })
      expect(host.innerHTML).toBe('')
    }

    await act(async () => {
      root.render(createElement(SessionRowHqMenuItem, {
        sessionId: 's-ceo' as SessionId,
        displayTitle: 'Q4 Plan',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        openHq,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowHqMenuItem>))
    })
    expect(host.textContent).toContain(zh['sessionMenu.openHq'])
    await act(async () => { (host.querySelector('[role="menuitem"]') as HTMLButtonElement).click() })
    expect(setOpen).toHaveBeenCalledWith(false)
    expect(openHq).toHaveBeenCalledWith('s-ceo')

    await act(async () => {
      root.render(createElement(SessionRowHqMenuItem, {
        sessionId: 's-delivered' as SessionId,
        displayTitle: 'Final Report',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        openHq,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowHqMenuItem>))
    })
    expect(host.textContent).toContain(zh['sessionMenu.openHqDelivered'])

    // 空闲且 normal 的非 CEO 直聊在 HQ 会被收起（BUG-445），菜单与 HQ 同口径隐藏；进入正式推进态则露出
    await act(async () => {
      root.render(createElement(SessionRowHqMenuItem, {
        sessionId: 's-cfo-plain' as SessionId,
        displayTitle: 'CFO Direct',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        openHq,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowHqMenuItem>))
    })
    expect(host.innerHTML).toBe('')

    await act(async () => {
      root.render(createElement(SessionRowCultivateMenuItem, {
        sessionId: 's-ceo' as SessionId,
        displayTitle: 'Q4 Plan',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        openCultivation,
        t: makeT(en),
      } as unknown as ComponentProps<typeof SessionRowCultivateMenuItem>))
    })
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)
    await act(async () => { (host.querySelector('[role="menuitem"]') as HTMLButtonElement).click() })
    expect(openCultivation).toHaveBeenCalledWith('s-ceo')

    // 负例留证 2026-11-28：SessionRowPulseHover / HqMenu / CultivateMenu 不过滤 archivedSessionIds ⇒ 点开已归档触发 clearArchivedCurrent 踢出
    // HQ（BUG-415）；过滤后均返回空即绿。BUG-415
    const archivedHook = <S>(sel: (s: { readonly archivedSessionIds: readonly SessionId[] }) => S): S =>
      sel({ archivedSessionIds: ['s-ceo' as SessionId] })
    for (const Node of [SessionRowHqMenuItem, SessionRowCultivateMenuItem]) {
      await act(async () => {
        root.render(createElement(Node as never, {
          sessionId: 's-ceo' as SessionId,
          displayTitle: 'Archived CEO',
          useMenuOpenState: () => [true, setOpen] as const,
          useSessions,
          useWorkspaces: archivedHook,
          openHq,
          openCultivation,
          t: makeT(zh),
        } as never))
      })
      expect(host.innerHTML).toBe('')
    }

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-445：SessionRowHqMenuItem 与总部正式事项同口——normal 且运行中 CEO 露出菜单，普通空闲 CEO 隐身', async () => {
    const setOpen = vi.fn()
    const openHq = vi.fn()
    const useSessions = (sel: (s: unknown) => unknown) => sel({
      byId: {
        's-running': { id: 's-running', running: true },
        's-idle': { id: 's-idle', running: false },
      },
      projectionsBySession: {
        's-running': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 0, presentedCount: 0 } } },
        's-idle': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 0, presentedCount: 0 } } },
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(SessionRowHqMenuItem, {
        sessionId: 's-idle' as SessionId,
        displayTitle: 'Idle Casual',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        openHq,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowHqMenuItem>))
    })
    expect(host.innerHTML).toBe('')

    await act(async () => {
      root.render(createElement(SessionRowHqMenuItem, {
        sessionId: 's-running' as SessionId,
        displayTitle: 'Active Work',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        openHq,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowHqMenuItem>))
    })
    expect(host.textContent).toContain(zh['sessionMenu.openHq'])

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-581 —— SessionRowPulseHover / SessionRowHqMenuItem / SessionRowCultivateMenuItem 仅读 projectionsBySession
  // 未回退 byId[id].projectionValues ⇒ 未打开会话的悬停脉搏与三点菜单「在总部查看」全部隐身；本用例红；合并读取后绿。
  it('BUG-581：projectionsBySession 缺席或仅含部分键时从 byId[id].projectionValues 渲染悬停脉搏与菜单项', async () => {
    const setOpen = vi.fn()
    const openHq = vi.fn()
    const openCultivation = vi.fn()
    type SessionsState = Parameters<Parameters<ComponentProps<typeof SessionRowPulseHover>['useSessions']>[0]>[0]
    const unopenedState: Partial<SessionsState> = {
      ids: [],
      phase: 'ready',
      byId: {
        's-unopened-ceo': {
          id: 's-unopened-ceo',
          running: false,
          projectionValues: {
            agentPreset: 'ceo',
            companySessionPulse: { delegationCount: 2, presentedCount: 0 },
            agentTeam: { tasks: [{ id: 't1', status: 'in_progress' }] },
          },
        },
        's-partial-cfo': {
          id: 's-partial-cfo',
          running: false,
          projectionValues: {
            agentPreset: 'cfo',
            companySessionPulse: { delegationCount: 1, presentedCount: 1 },
          },
        },
      } as SessionsState['byId'],
      projectionsBySession: {
        's-partial-cfo': { values: { agentPreset: 'cfo' } },
      } as SessionsState['projectionsBySession'],
    }
    const useUnopenedSessions: ComponentProps<typeof SessionRowPulseHover>['useSessions'] = sel =>
      sel(unopenedState as SessionsState)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-unopened-ceo' as SessionId,
        useSessions: useUnopenedSessions,
        useAttentionItems: sel => sel([]),
        t: makeT(zh),
      } as Partial<ComponentProps<typeof SessionRowPulseHover>> as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.querySelector('[data-company-session-pulse]')).not.toBeNull()
    expect(host.textContent).toContain('1/1')

    await act(async () => {
      root.render(createElement(SessionRowHqMenuItem, {
        sessionId: 's-unopened-ceo' as SessionId,
        displayTitle: 'Unopened CEO',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions: useUnopenedSessions,
        openHq,
        t: makeT(zh),
      } as Partial<ComponentProps<typeof SessionRowHqMenuItem>> as ComponentProps<typeof SessionRowHqMenuItem>))
    })
    expect(host.textContent).toContain(zh['sessionMenu.openHq'])

    await act(async () => {
      root.render(createElement(SessionRowHqMenuItem, {
        sessionId: 's-partial-cfo' as SessionId,
        displayTitle: 'Partial CFO',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions: useUnopenedSessions,
        openHq,
        t: makeT(zh),
      } as Partial<ComponentProps<typeof SessionRowHqMenuItem>> as ComponentProps<typeof SessionRowHqMenuItem>))
    })
    expect(host.textContent).toContain(zh['sessionMenu.openHqDelivered'])

    await act(async () => {
      root.render(createElement(SessionRowCultivateMenuItem, {
        sessionId: 's-unopened-ceo' as SessionId,
        displayTitle: 'Unopened CEO',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions: useUnopenedSessions,
        openCultivation,
        t: makeT(zh),
      } as Partial<ComponentProps<typeof SessionRowCultivateMenuItem>> as ComponentProps<typeof SessionRowCultivateMenuItem>))
    })
    expect(host.textContent).toContain(zh['sessionMenu.cultivateRole'])

    act(() => { root.unmount() })
    host.remove()
  })
})


// 负例留证 2026-12-21：BUG-863 —— side/fork 被并入父会话 subtree，把 fork 的待办算到父会话角标。
describe('BUG-863：悬浮角标不串计 fork', () => {
  it('BUG-863：父会话不把 side fork 的 attention 计入 family', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const useSessions = (sel: (state: unknown) => unknown) => sel({
      byId: { 's-root': {}, 's-fork': { origin: 'side', parentId: 's-root' } },
      projectionsBySession: {
        's-root': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1 } } },
      },
    })
    const useAttentionItems = (sel: (items: readonly { jumpTo?: string; kind: string }[]) => unknown) =>
      sel([{ jumpTo: 's-fork', kind: 'approval' }])
    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-root' as SessionId,
        useSessions,
        useAttentionItems,
        t: makeT(zh),
      } as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.textContent ?? '').not.toContain(makeT(zh)('sessionPulse.pending', { count: 1 }))
    act(() => { root.unmount() })
    host.remove()
  })
})

// 负例留证 2026-12-27：SessionRowPulseHover 待拍板计数含 completion → CEO 普通会话 hover card 亮着，BUG-1256 用例红；过滤后绿。BUG-1256
it('BUG-1256：1 条 completion 不计入待拍板且不让 CEO 普通会话 hover card 出现；1 条 question 才显示', async () => {
  const useSessions = (sel: (state: unknown) => unknown) => sel({
    projectionsBySession: { 's-company': { values: { agentPreset: 'ceo' } } },
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-company' as SessionId,
        useSessions,
        useAttentionItems: (sel: (items: readonly { jumpTo?: string; kind: string }[]) => unknown) =>
          sel([{ jumpTo: 's-company', kind: 'completion' }]),
        t: makeT(zh),
      } as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.querySelector('[data-company-session-pulse]')).toBeNull()
    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-company' as SessionId,
        useSessions,
        useAttentionItems: (sel: (items: readonly { jumpTo?: string; kind: string }[]) => unknown) =>
          sel([{ jumpTo: 's-company', kind: 'question' }]),
        t: makeT(zh),
      } as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.querySelector('[data-company-session-pulse]')).not.toBeNull()
  } finally {
    act(() => { root.unmount() })
    host.remove()
  }
})
