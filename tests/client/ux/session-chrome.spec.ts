// @vitest-environment happy-dom
/** Wave W2 左侧会话行零占地悬停组织脉搏（sidebar.session.row.hover）与右键/三点菜单项单测。 */
// 负例留证 2026-12-04：SessionRowHqMenuItem 仅认 stage !== 'normal' 而漏掉 isRunning === true ⇒ CEO 运行中会话点右上打开报错但菜单漏项，BUG-445 用例红；对齐 HQ 判据后绿。BUG-445
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import {
  asSessionId,
  makeAttentionItemsHook,
  makeCompanyT,
  makeSessionsMapHook,
  makeTeamTask,
  makeWorkspacesHook,
} from '../../support/typed-client-fixtures.ts'
import {
  SessionRowCultivateMenuItem,
  SessionRowHqMenuItem,
  SessionRowPulseHover,
} from '../../../packages/company-pack/src/client/ux/session-chrome.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = makeCompanyT
const emptyWorkspaces = makeWorkspacesHook()

type PulseProps = ComponentProps<typeof SessionRowPulseHover>
type HqMenuProps = ComponentProps<typeof SessionRowHqMenuItem>
type CultivateMenuProps = ComponentProps<typeof SessionRowCultivateMenuItem>
const pulseEl = (p: Pick<PulseProps, 'sessionId' | 'useSessions' | 'useWorkspaces' | 'useAttentionItems' | 't'>) =>
  createElement(SessionRowPulseHover, p as PulseProps)
const hqMenuEl = (p: Pick<HqMenuProps, 'sessionId' | 'displayTitle' | 'useMenuOpenState' | 'useSessions' | 'useWorkspaces' | 'openHq' | 't'>) =>
  createElement(SessionRowHqMenuItem, p as HqMenuProps)
const cultivateMenuEl = (
  p: Pick<CultivateMenuProps, 'sessionId' | 'displayTitle' | 'useMenuOpenState' | 'useSessions' | 'useWorkspaces' | 'openCultivation' | 't'>,
) => createElement(SessionRowCultivateMenuItem, p as CultivateMenuProps)

describe('Wave W2 session row hover pulse & menu actions', () => {
  it('SessionRowPulseHover 仅对公司会话展示角色、任务进度与待双签计数', async () => {
    const useSessions = makeSessionsMapHook({
      projectionsBySession: {
        's-company': {
          values: {
            agentPreset: 'ceo',
            agentTeam: {
              enabled: true,
              tasks: [
                makeTeamTask('t1', 'in_progress'),
                makeTeamTask('t2', 'completed'),
                makeTeamTask('t3', 'pending'),
              ],
            },
          },
        },
      },
    })
    const useAttentionItems = makeAttentionItemsHook([{ jumpTo: asSessionId('s-company'), kind: 'approval' }])

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-plain'),
        useSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems,
        t: makeT(zh),
      }))
    })
    expect(host.innerHTML).toBe('')

    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-company'),
        useSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems,
        t: makeT(zh),
      }))
    })
    expect(host.querySelector('[data-company-session-pulse]')).not.toBeNull()
    expect(host.querySelector('[data-wk-role="ceo"]')).not.toBeNull()
    expect(host.textContent).toContain('CEO')
    expect(host.textContent).toContain('1/3')
    expect(host.textContent).toContain('1')

    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-paused-tasks'),
        useSessions: makeSessionsMapHook({
          projectionsBySession: {
            's-paused-tasks': {
              values: {
                agentPreset: 'cfo',
                agentTeam: { enabled: true, tasks: [makeTeamTask('t1', 'pending')] },
              },
            },
          },
        }),
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain('0/1')

    const idleSessions = makeSessionsMapHook({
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
      root.render(pulseEl({
        sessionId: asSessionId('s-ceo-plain'),
        useSessions: idleSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.innerHTML).toBe('')

    // 非 CEO 单聊保留高管身份，不贴无意义的「就绪」Tag
    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-idle'),
        useSessions: idleSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.querySelector('[data-wk-role="cfo"]')).not.toBeNull()
    expect(host.textContent).not.toContain('就绪')

    // 已出成品展示人话「已出成品」
    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-delivered'),
        useSessions: idleSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['sessionStage.delivered'])

    // 推进态且 0 任务 / 0 待拍板：有委派次数展示「已协作 N 次」，无委派次数展示「推进中」
    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-delegated-only'),
        useSessions: idleSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['sessionPulse.delegated'].replace('{count}', '2'))

    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-signoff-only'),
        useSessions: idleSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['sessionStage.initiative'])

    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-company'),
        useSessions: makeSessionsMapHook({
          byId: {
            's-company': { id: 's-company' },
            's-child-1': { id: 's-child-1', parentId: asSessionId('s-company') },
          },
          projectionsBySession: {
            's-company': { values: { agentPreset: 'ceo', agentTeam: { enabled: true, tasks: [] } } },
          },
        }),
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([
          { kind: 'approval', jumpTo: asSessionId('s-child-1') },
        ]),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain('待拍板 1')

    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-company'),
        useSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems,
        t: makeT(en),
      }))
    })
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)

    act(() => { root.unmount() })
    host.remove()
  })

  it('SessionRowHqMenuItem 仅对正式推进 / 已出成品 / 职能单聊显示，并经 useMenuOpenState 关闭菜单与跳转', async () => {
    const setOpen = vi.fn()
    const openHq = vi.fn()
    const openCultivation = vi.fn()
    const useSessions = makeSessionsMapHook({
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
    for (const sid of ['s-other', 's-ceo-plain']) {
      await act(async () => {
        root.render(hqMenuEl({
          sessionId: asSessionId(sid),
          displayTitle: 'Plain',
          useMenuOpenState: () => [true, setOpen] as const,
          useSessions,
          useWorkspaces: emptyWorkspaces,
          openHq,
          t: makeT(zh),
        }))
      })
      expect(host.innerHTML).toBe('')
    }

    await act(async () => {
      root.render(hqMenuEl({
        sessionId: asSessionId('s-ceo'),
        displayTitle: 'Q4 Plan',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        useWorkspaces: emptyWorkspaces,
        openHq,
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['sessionMenu.openHq'])
    expect(host.querySelector('[role="menuitem"] svg')).not.toBeNull()
    await act(async () => { (host.querySelector('[role="menuitem"]') as HTMLButtonElement).click() })
    expect(setOpen).toHaveBeenCalledWith(false)
    expect(openHq).toHaveBeenCalledWith('s-ceo')

    await act(async () => {
      root.render(hqMenuEl({
        sessionId: asSessionId('s-delivered'),
        displayTitle: 'Final Report',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        useWorkspaces: emptyWorkspaces,
        openHq,
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['sessionMenu.openHqDelivered'])

    // 空闲且 normal 的非 CEO 直聊在 HQ 会被收起（BUG-445），菜单与 HQ 同口径隐藏；进入正式推进态则露出
    await act(async () => {
      root.render(hqMenuEl({
        sessionId: asSessionId('s-cfo-plain'),
        displayTitle: 'CFO Direct',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        useWorkspaces: emptyWorkspaces,
        openHq,
        t: makeT(zh),
      }))
    })
    expect(host.innerHTML).toBe('')

    await act(async () => {
      root.render(cultivateMenuEl({
        sessionId: asSessionId('s-ceo'),
        displayTitle: 'Q4 Plan',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        useWorkspaces: emptyWorkspaces,
        openCultivation,
        t: makeT(en),
      }))
    })
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)
    await act(async () => { (host.querySelector('[role="menuitem"]') as HTMLButtonElement).click() })
    expect(openCultivation).toHaveBeenCalledWith('s-ceo')

    // 负例留证 2026-11-28：SessionRowPulseHover / HqMenu / CultivateMenu 不过滤 archivedSessionIds ⇒ 点开已归档触发 clearArchivedCurrent 踢出
    // HQ（BUG-415）；过滤后均返回空即绿。BUG-415
    const archivedHook = makeWorkspacesHook({ archivedSessionIds: [asSessionId('s-ceo')] })
    await act(async () => {
      root.render(hqMenuEl({
        sessionId: asSessionId('s-ceo'),
        displayTitle: 'Archived CEO',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        useWorkspaces: archivedHook,
        openHq,
        t: makeT(zh),
      }))
    })
    expect(host.innerHTML).toBe('')
    await act(async () => {
      root.render(cultivateMenuEl({
        sessionId: asSessionId('s-ceo'),
        displayTitle: 'Archived CEO',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        useWorkspaces: archivedHook,
        openCultivation,
        t: makeT(zh),
      }))
    })
    expect(host.innerHTML).toBe('')

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-445：SessionRowHqMenuItem 与总部正式事项同口——normal 且运行中 CEO 露出菜单，普通空闲 CEO 隐身', async () => {
    const setOpen = vi.fn()
    const openHq = vi.fn()
    const useSessions = makeSessionsMapHook({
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
      root.render(hqMenuEl({
        sessionId: asSessionId('s-idle'),
        displayTitle: 'Idle Casual',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        useWorkspaces: emptyWorkspaces,
        openHq,
        t: makeT(zh),
      }))
    })
    expect(host.innerHTML).toBe('')

    await act(async () => {
      root.render(hqMenuEl({
        sessionId: asSessionId('s-running'),
        displayTitle: 'Active Work',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        useWorkspaces: emptyWorkspaces,
        openHq,
        t: makeT(zh),
      }))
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
      root.render(pulseEl({
        sessionId: asSessionId('s-unopened-ceo'),
        useSessions: useUnopenedSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.querySelector('[data-company-session-pulse]')).not.toBeNull()
    expect(host.textContent).toContain('进行中 1 · 已完成 0/1')

    await act(async () => {
      root.render(hqMenuEl({
        sessionId: asSessionId('s-unopened-ceo'),
        displayTitle: 'Unopened CEO',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions: useUnopenedSessions,
        useWorkspaces: emptyWorkspaces,
        openHq,
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['sessionMenu.openHq'])

    await act(async () => {
      root.render(hqMenuEl({
        sessionId: asSessionId('s-partial-cfo'),
        displayTitle: 'Partial CFO',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions: useUnopenedSessions,
        useWorkspaces: emptyWorkspaces,
        openHq,
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['sessionMenu.openHqDelivered'])

    await act(async () => {
      root.render(cultivateMenuEl({
        sessionId: asSessionId('s-unopened-ceo'),
        displayTitle: 'Unopened CEO',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions: useUnopenedSessions,
        useWorkspaces: emptyWorkspaces,
        openCultivation,
        t: makeT(zh),
      }))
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
    const useSessions = makeSessionsMapHook({
      byId: { 's-root': {}, 's-fork': { origin: 'side', parentId: asSessionId('s-root') } },
      projectionsBySession: {
        's-root': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1 } } },
      },
    })
    const useAttentionItems = makeAttentionItemsHook([{ jumpTo: asSessionId('s-fork'), kind: 'approval' }])
    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-root'),
        useSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems,
        t: makeT(zh),
      }))
    })
    expect(host.textContent ?? '').not.toContain(makeT(zh)('sessionPulse.pending', { count: 1 }))
    act(() => { root.unmount() })
    host.remove()
  })
})

// 负例留证 2026-12-27：SessionRowPulseHover 待拍板计数含 completion → CEO 普通会话 hover card 亮着，BUG-1256 用例红；过滤后绿。BUG-1256
it('BUG-1256：1 条 completion 不计入待拍板且不让 CEO 普通会话 hover card 出现；1 条 question 才显示', async () => {
  const useSessions = makeSessionsMapHook({
    projectionsBySession: { 's-company': { values: { agentPreset: 'ceo' } } },
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-company'),
        useSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([{ jumpTo: asSessionId('s-company'), kind: 'completion' }]),
        t: makeT(zh),
      }))
    })
    expect(host.querySelector('[data-company-session-pulse]')).toBeNull()
    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-company'),
        useSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([{ jumpTo: asSessionId('s-company'), kind: 'question' }]),
        t: makeT(zh),
      }))
    })
    expect(host.querySelector('[data-company-session-pulse]')).not.toBeNull()

    const noByIdSessions = ((sel: (state: {
      readonly projectionsBySession: Readonly<Record<string, { readonly values: { readonly agentPreset: string } }>>
    }) => unknown) => sel({
      projectionsBySession: { 's-no-byid': { values: { agentPreset: 'cfo' } } },
    })) as ComponentProps<typeof SessionRowPulseHover>['useSessions']
    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-no-byid'),
        useSessions: noByIdSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.querySelector('[data-company-session-pulse]')).not.toBeNull()
  } finally {
    act(() => { root.unmount() })
    host.remove()
  }
})

it('UX-09：已交付且零进行中任务时隐藏冗余任务胶囊，未交付空闲态显示「已完成 X/Y」', async () => {
  type SessionsState = Parameters<Parameters<ComponentProps<typeof SessionRowPulseHover>['useSessions']>[0]>[0]
  const state: Partial<SessionsState> = {
    ids: [],
    phase: 'ready',
    byId: {
      's-delivered': {
        id: 's-delivered',
        running: false,
        projectionValues: {
          agentPreset: 'ceo',
          companySessionPulse: { delegationCount: 7, presentedCount: 1 },
          agentTeam: { tasks: Array.from({ length: 7 }, (_, i) => ({ id: `t${String(i)}`, status: 'completed' })) },
        },
      },
      's-idle-tasks': {
        id: 's-idle-tasks',
        running: false,
        projectionValues: {
          agentPreset: 'ceo',
          companySessionPulse: { delegationCount: 5, presentedCount: 0 },
          agentTeam: {
            tasks: [
              { id: 't1', status: 'completed' },
              { id: 't2', status: 'completed' },
              { id: 't3', status: 'completed' },
              { id: 't4', status: 'pending' },
              { id: 't5', status: 'pending' },
            ],
          },
        },
      },
    } as SessionsState['byId'],
    projectionsBySession: {},
  }
  const useSessions: ComponentProps<typeof SessionRowPulseHover>['useSessions'] = sel => sel(state as SessionsState)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-delivered'),
        useSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['sessionStage.delivered'])
    expect(host.querySelector('[data-session-pulse-hint="delivered"]')?.textContent).toBe(zh['sessionPulse.hintDelivered'])
    expect(host.textContent).not.toContain('0/7')
    expect(host.textContent).not.toContain('7/7')

    await act(async () => {
      root.render(pulseEl({
        sessionId: asSessionId('s-idle-tasks'),
        useSessions,
        useWorkspaces: emptyWorkspaces,
        useAttentionItems: makeAttentionItemsHook([]),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain('已完成 3/5')
    expect(host.querySelector('[data-session-pulse-hint="initiative"]')?.textContent).toBe(zh['sessionPulse.hintInitiative'])
  } finally {
    act(() => { root.unmount() })
    host.remove()
  }
})
