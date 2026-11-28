// @vitest-environment happy-dom
/** Wave W2 左侧会话行零占地悬停组织脉搏（sidebar.session.row.hover）与右键/三点菜单项单测。 */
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
    expect(host.querySelector('.wk-role-badge[data-wk-role="ceo"]')).not.toBeNull()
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
    expect(host.querySelector('.wk-session-pulse-tag-outline')).not.toBeNull()

    const idleSessions = (sel: (state: unknown) => unknown) => sel({
      projectionsBySession: { 's-idle': { values: { agentPreset: 'cfo' } } },
    })
    await act(async () => {
      root.render(createElement(SessionRowPulseHover, {
        sessionId: 's-idle' as SessionId,
        useSessions: idleSessions,
        useAttentionItems: (sel: (items: readonly unknown[]) => unknown) => sel([]),
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowPulseHover>))
    })
    expect(host.querySelector('.wk-role-badge[data-wk-role="cfo"]')).not.toBeNull()
    expect(host.textContent).toContain(zh['sessionPulse.ready'])
    expect(host.querySelector('.wk-session-pulse-tag-outline')).not.toBeNull()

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

  it('SessionRowHqMenuItem 与 SessionRowCultivateMenuItem 经 useMenuOpenState 关闭菜单并触发跳转', async () => {
    const setOpen = vi.fn()
    const openHq = vi.fn()
    const openCultivation = vi.fn()
    const useSessions = (sel: (state: unknown) => unknown) => sel({
      projectionsBySession: { 's-ceo': { values: { agentPreset: 'ceo' } } },
    })

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(SessionRowHqMenuItem, {
        sessionId: 's-other' as SessionId,
        displayTitle: 'Other',
        useMenuOpenState: () => [true, setOpen] as const,
        useSessions,
        openHq,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof SessionRowHqMenuItem>))
    })
    expect(host.innerHTML).toBe('')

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
    await act(async () => { (host.querySelector('[role="menuitem"]') as HTMLButtonElement).click() })
    expect(setOpen).toHaveBeenCalledWith(false)
    expect(openHq).toHaveBeenCalledWith('s-ceo')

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

// 负例留证 2026-11-28：SessionRowPulseHover / HqMenu / CultivateMenu 不过滤 archivedSessionIds ⇒ 点开已归档触发 clearArchivedCurrent 踢出 HQ（BUG-415）；过滤后均返回空即绿。BUG-415
    const archivedHook = <S,>(sel: (s: { readonly archivedSessionIds: readonly SessionId[] }) => S): S =>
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
})
