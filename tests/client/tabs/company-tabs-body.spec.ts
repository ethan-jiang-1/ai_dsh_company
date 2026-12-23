// @vitest-environment happy-dom
/**
 * 五个公司页签体的 keyless 静态渲染判据（R5-06/D5，2026-11-03 A- 批次）。
 *
 * 为什么补：`company-tabs.tsx` 此前只测了 PanelFrame 与部分面板组件，`BoardTab`/`DagTab`/
 * `PresenceTab`/`BudgetTab`/`TasksTab` 五个页签体本身（146-281 行）未被渲染；一个整页空白/标题丢失
 * 的页签可以全绿。本档用 react-dom/server 喂空投影，断言五个页签都渲染出标题与空态。
 * **不主张**真浏览器浮窗/滚动（归 ui-scene-smoke / cdp-probe）。
 */
// 负例留证 2026-11-27：去掉 PresenceTab 表头与 Lead 行末的 .wk-row-aside-cell 占位列 ⇒ BUG-386 列对齐用例红；还原后绿。BUG-386
// 负例留证 2026-11-27：TasksTab 改回直接调 roleText(name) 不映射 'lead' ⇒ 成员列露出裸 'lead('（BUG-390）；还原后绿。BUG-390
// 负例留证 2026-11-27：zh['tasks.col.owner'] 保留小写 'owner' ⇒ 中文任务板第 4 列表头混出英文（BUG-397）；改为「负责人」后绿。BUG-397
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  BoardTab, BudgetTab, DagTab, PresenceTab, TasksTab,
} from '../../../packages/company-pack/src/client/tabs/company-tabs.tsx'
import tabsCss from '../../../packages/company-pack/src/client/tabs/tabs.module.css'
import { TasksAction } from '../../../packages/company-pack/src/client/tabs/TasksPanel.tsx'
import { TeamToolCard } from '../../../packages/company-pack/src/client/ui/TeamToolCard.tsx'
import { zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'

const t = ((key: keyof typeof zh) => zh[key]) as CompanyT

function props(over: Record<string, unknown> = {}) {
  return {
    t,
    sessionId: 'session-test',
    useTabInfo: () => ({ tab: { id: 'tab-1', contentId: 'dsh-company-pack/board' } }),
    floatTab: () => {},
    unfloatTab: () => {},
    leadOf: (id: string) => id,
    useSessions: (selector: (state: { projectionsBySession: Record<string, unknown> }) => unknown) =>
      selector({ projectionsBySession: {} }),
    useProjection: () => undefined,
    follow: async function* () { /* 空流 */ },
    openMember: async () => {},
    ...over,
  } as never
}

const render = (component: Parameters<typeof createElement>[0], over: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(component, props(over)))

describe('公司页签体静态渲染（R5-06/D5）', () => {
  it('看板 / 依赖图 / 用量 / 任务板各自渲染标题与空态', () => {
    expect(render(BoardTab as never)).toContain('看板')
    expect(render(BoardTab as never)).toContain('这一列暂时是空的')
    expect(render(DagTab as never)).toContain('依赖图')
    expect(render(DagTab as never)).toContain('这场动议还没有任务依赖图')
    expect(render(BudgetTab as never)).toContain('用量')
    expect(render(BudgetTab as never)).toContain('令牌')
    expect(render(TasksTab as never)).toContain('任务板')
    expect(render(TasksTab as never)).toContain('读取团队状态…')
  })

  it('在场页签：没有团队动议时给空态，不是空白面板；有成员时覆盖状态与点击', async () => {
    const html = render(PresenceTab as never)
    expect(html).toContain('在场')
    expect(html).toContain('当前没有团队动议')
    expect(html).toContain('协作动态')

    const { act } = await import('react')
    const { createRoot } = await import('react-dom/client')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let clickedMember: unknown = null
    let asideTarget: unknown = null
    let asideMeta: unknown = null
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      const populatedState = {
        byId: {
          'session-test': { id: 'session-test', origin: 'human', running: true },
        },
        projectionsBySession: {
          'session-test': {
            values: {
              agentTeam: {
                members: [
                  { id: 'm-lead', name: 'lead', role: 'lead', phase: 'idle' },
                  { id: 'm-eng', name: 'vp_eng', role: 'teammate', phase: 'running' },
                  { id: 'm-cfo', name: 'cfo', role: 'teammate', phase: 'failed' },
                  { id: 'm-coo', name: 'coo', role: 'teammate', phase: 'stopped' },
                  { id: 'm-cmo', name: 'cmo', role: 'teammate', phase: 'spawning' },
                ],
                tasks: [
                  { id: 't1', subject: 'Build API', status: 'in_progress', ownerId: 'm-eng', revision: 1 },
                ],
              },
            },
          },
        },
      }
      await act(async () => {
        root.render(createElement(PresenceTab as never, props({
          useSessions: (selector: (state: unknown) => unknown) => selector(populatedState),
          openMember: async (_sid: string, m: unknown) => { clickedMember = m },
          openMemberAside: (
            sid: string,
            memberId: string,
            target?: { readonly parentId?: string | null; readonly mode?: string | null },
          ) => {
            asideTarget = [sid, memberId]
            asideMeta = target
          },
          follow: async function* () {
            yield {
              event: {
                type: 'team/message/queued',
                time: 1000,
                seq: 1,
                data: { message: { senderName: 'vp_eng', content: [{ type: 'text', text: 'Shipped PR' }] } },
              },
            }
            throw new Error('follow disconnected')
          },
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
      const rowWraps = [...host.querySelectorAll('[role="listitem"]')]
      expect(rowWraps).toHaveLength(5)
      const btn = rowWraps[0]?.querySelector('button') as HTMLButtonElement | null
      await act(async () => { btn?.click() })
      expect(clickedMember).not.toBeNull()
      expect(host.querySelector('[data-presence-aside="m-lead"]')).toBeNull()
      expect(host.textContent).not.toContain('当前主会话')
      for (const role of ['ceo', 'vp-eng', 'cfo', 'coo', 'cmo']) {
        expect(host.querySelector(`[role="listitem"] [data-wk-role="${role}"]`)).not.toBeNull()
      }
      // BUG-386: header row and every member row must keep the same column count (2 children: row + aside column) when aside is active
      const presenceHeader = host.querySelector('[role="list"]')?.previousElementSibling
      expect(presenceHeader?.children).toHaveLength(2)
      for (const wrap of rowWraps) {
        expect(wrap.children).toHaveLength(2)
      }
      const asideBtn = host.querySelector('[data-presence-aside="m-eng"]') as HTMLButtonElement | null
      await act(async () => { asideBtn?.click() })
      expect(asideTarget).toEqual(['session-test', 'm-eng'])

      const leadOnlyState = {
        byId: { 'session-test': { id: 'session-test', origin: 'human', running: false } },
        projectionsBySession: {
          'session-test': {
            values: {
              agentTeam: {
                members: [{ id: 'm-lead', name: 'lead', role: 'lead', phase: 'idle' }],
                tasks: [],
              },
            },
          },
        },
      }
      const htmlLeadOnly = renderToStaticMarkup(createElement(PresenceTab as never, props({
        useSessions: (selector: (state: unknown) => unknown) => selector(leadOnlyState),
        openMember: async () => {},
        openMemberAside: () => {},
      })))
      expect(htmlLeadOnly).toContain('role="listitem"')
      expect(htmlLeadOnly).toContain('data-wk-role="ceo"')
      expect(htmlLeadOnly).not.toContain('data-presence-aside=')

      const htmlNoAside = renderToStaticMarkup(createElement(PresenceTab as never, props({
        useSessions: (selector: (state: unknown) => unknown) => selector(populatedState),
        openMember: async () => {},
      })))
      expect(htmlNoAside).not.toContain('data-presence-aside=')

      const failingFollow = (msg: string) => () => ({
        [Symbol.asyncIterator]: () => ({
          next: async () => { throw new Error(msg) },
        }),
      })
      await act(async () => {
        root.render(createElement(BoardTab as never, props({
          useSessions: (selector: (state: unknown) => unknown) => selector(populatedState),
          follow: failingFollow('board stream down'),
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
      await act(async () => {
        root.render(createElement(TasksTab as never, props({
          useSessions: (selector: (state: unknown) => unknown) => selector(populatedState),
          follow: failingFollow('tasks stream down'),
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
      await act(async () => {
        root.render(createElement(DagTab as never, props({
          useSessions: (selector: (state: unknown) => unknown) => selector({
            ...populatedState,
            byId: {
              'session-test': {
                id: 'session-test',
                origin: 'human',
                running: true,
                projectionValues: {
                  agentPreset: 'ceo',
                  subagentCatalog: [{ id: 'child-cmo', label: 'cmo', mode: 'subagent' }],
                },
              },
              'child-cmo': {
                id: 'child-cmo',
                parentId: 'session-test',
                origin: 'subagent',
                running: false,
                projectionValues: { agentPreset: 'cmo' },
              },
            },
            projectionsBySession: {
              'session-test': {
                values: {
                  agentTeam: {
                    members: populatedState.projectionsBySession['session-test'].values.agentTeam.members,
                    tasks: [
                      { id: 't1', subject: 'Build API', status: 'in_progress', ownerId: 'm-eng', revision: 1 },
                      { id: 't2', subject: 'Market Plan', status: 'pending', ownerName: 'cmo', blockedBy: ['t1'], revision: 1 },
                      { id: 't3', subject: 'Unknown Owner', status: 'pending', ownerName: 'ghost-role', blockedBy: ['t2'], revision: 1 },
                    ],
                  },
                },
              },
            },
          }),
          openMemberAside: (
            sid: string,
            memberId: string,
            target?: { readonly parentId?: string | null; readonly mode?: string | null },
          ) => {
            asideTarget = [sid, memberId]
            asideMeta = target
          },
          follow: failingFollow('dag stream down'),
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
      // Click DelegationFlowPanel child node & DagPanel task nodes (teammate, subagentCatalog child, and unknown assignee)
      const flowChild = host.querySelector('li[data-clickable="true"]') as HTMLLIElement | null
      await act(async () => { flowChild?.click() })
      expect(asideTarget).toEqual(['session-test', 'child-cmo'])
      expect(asideMeta).toEqual({ parentId: 'session-test', mode: 'subagent' })
      const dagNodes = [...host.querySelectorAll('[data-task-id]')]
      expect(dagNodes).toHaveLength(3)
      for (const dagNode of dagNodes) {
        await act(async () => { (dagNode as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
        const inspectBtn = host.querySelector('[data-dag-inspect-owner]') as HTMLButtonElement | null
        if (inspectBtn !== null) {
          await act(async () => { inspectBtn.click() })
        }
      }
      const redrawBtn = host.querySelector('button[title]') as HTMLButtonElement | null
      await act(async () => { redrawBtn?.click() })
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('TasksTab 将 lead 成员映射为本地化 CEO 角色名而不漏裸 lead（BUG-390）', () => {
    const state = {
      projectionsBySession: {
        'session-test': {
          values: {
            agentTeam: {
              members: [
                { id: 'm-lead', name: 'lead', role: 'lead', phase: 'idle' },
              ],
              tasks: [
                { id: 't-lead', subject: 'Kickoff gate', status: 'in_progress', ownerId: 'm-lead', revision: 1 },
              ],
            },
          },
        },
      },
    }
    const useSessions = (selector: (s: typeof state) => unknown) => selector(state)
    const tInterp = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
      const tpl = zh[key]
      return params === undefined ? tpl : tpl.replace(/\{(\w+)\}/g, (_m, n: string) => String(params[n] ?? ''))
    }) as CompanyT
    const html = renderToStaticMarkup(createElement(TasksTab, props({ useSessions, t: tInterp })))
    expect(html).toContain(zh['roles.ceo.label'])
    expect(html).not.toContain('lead(')
    expect(html).toContain('>负责人<')
    expect(html).not.toContain('>owner<')
  })

  it('TeamToolCard 交互：静默轻行与聚焦卡支持点击/键盘展开、inspect 与报错/中止态', async () => {
    const { act } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { vi } = await import('vitest')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const inspect = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      const errorBlock = {
        kind: 'tool-result', seq: 1, time: 0, callId: 'c1',
        call: { name: 'wait_agent', argsRaw: '{}' },
        callTime: 0, content: [{ type: 'text', text: 'timed out' }], isError: true, subCalls: [],
      }
      await act(async () => {
        root.render(createElement(TeamToolCard, { toolName: 'wait_agent', block: errorBlock, inspect } as never))
      })
      const quietToggle = host.querySelector('[role="button"], button') as HTMLElement | null
      await act(async () => { quietToggle?.click() })
      expect(host.textContent).toContain('timed out')
      const inspectQuiet = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('查看'))
      await act(async () => { inspectQuiet?.click() })
      expect(inspect).toHaveBeenCalledOnce()

      const stoppedBlock = {
        kind: 'tool-result', seq: 2, time: 0, callId: 'c2',
        call: { name: 'spawn_teammate', argsRaw: JSON.stringify({ name: 'vp-eng', description: '这是一段超过六十个字符的详细委派任务描述，确保默认处于可展开状态并验证键盘回车与空格键均可切换详情展开收起。' }) },
        callTime: 0, content: [{ type: 'text', text: 'spawned ok' }], isError: false, stopped: true, subCalls: [],
      }
      await act(async () => {
        root.render(createElement(TeamToolCard, { key: 'focus', toolName: 'spawn_teammate', block: stoppedBlock, inspect } as never))
      })
      const trigger = host.querySelector('[role="button"][aria-expanded]') as HTMLDivElement
      await act(async () => { trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      expect(host.textContent).toContain('spawned ok')
      const inspectFocus = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('查看'))
      await act(async () => { inspectFocus?.click() })
      expect(inspect).toHaveBeenCalledTimes(2)
      await act(async () => { trigger.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })) })
      expect(host.textContent).not.toContain('spawned ok')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-07：BUG-582 —— TasksAction 仅读 projectionsBySession[lead].values.agentTeam 未回退 byId[lead].projectionValues.agentTeam
  // ⇒ 头部任务按钮计数丢失；本用例红；补齐 byId 回退后绿。
  it('BUG-582：TasksAction 在 projectionsBySession 缺席时从 byId[lead].projectionValues.agentTeam 计出活动任务数', () => {
    type TasksSessionsState = Parameters<Parameters<Parameters<typeof TasksAction>[0]['useSessions']>[0]>[0]
    const leadSid = 'lead-byid' as Parameters<typeof TasksAction>[0]['sessionId']
    const byIdState: Partial<TasksSessionsState> = {
      ids: [leadSid],
      phase: 'ready',
      projectionsBySession: {},
      byId: {
        [leadSid]: {
          projectionValues: {
            agentTeam: {
              tasks: [
                { id: 't1', status: 'in_progress' },
                { id: 't2', status: 'pending' },
                { id: 't3', status: 'completed' },
              ],
            },
          },
        },
      } as TasksSessionsState['byId'],
    }
    const useSessions: Parameters<typeof TasksAction>[0]['useSessions'] = selector => selector(byIdState as TasksSessionsState)
    const html = renderToStaticMarkup(createElement(TasksAction, props({
      sessionId: 'lead-byid',
      openTasks: () => {},
      useSessions,
    })))
    expect(html).toContain('(2)')
  })

  // 负例留证 2026-12-07：BUG-602 —— DagTab.inspectAssignee 与 PresenceTab 未过滤 external 且漏传 one-shot 的 mode/parentId 时本用例红；补齐过滤与透传后绿。
  it('BUG-602：DagTab.inspectAssignee 跳过 external 子代理，且 PresenceTab 屏蔽 external 并为 one-shot 透传真实 mode/parentId', async () => {
    const { act } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { vi } = await import('vitest')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const asideCalls: Array<{
      sid: string
      memberId: string
      target?: { readonly parentId?: string | null; readonly mode?: string | null } | undefined
    }> = []
    const state = {
      byId: {
        'session-test': {
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [
              { id: 'ext-vpeng', name: 'vp-eng', mode: 'external', label: 'VP-Eng External' },
              { id: 'oneshot-cfo', name: 'cfo', mode: 'one-shot', label: 'CFO Review' },
            ],
          },
        },
        'oneshot-cfo': {
          parentId: 'session-test',
          origin: 'subagent',
          running: false,
          projectionValues: { agentPreset: 'cfo' },
        },
      },
      projectionsBySession: {
        'session-test': {
          values: {
            agentPreset: 'ceo',
            subagentCatalog: [
              { id: 'ext-vpeng', name: 'vp-eng', mode: 'external', label: 'VP-Eng External' },
              { id: 'oneshot-cfo', name: 'cfo', mode: 'one-shot', label: 'CFO Review' },
            ],
            agentTeam: {
              members: [
                { id: 'ext-vpeng', name: 'vp-eng', role: 'teammate', phase: 'idle' },
                { id: 'oneshot-cfo', name: 'cfo', role: 'teammate', phase: 'idle' },
              ],
              tasks: [
                { id: 't-ext', subject: 'External Audit', status: 'in_progress', ownerId: 'ext-vpeng', revision: 1 },
                { id: 't-one', subject: 'Budget Check', status: 'in_progress', ownerId: 'oneshot-cfo', revision: 1 },
              ],
            },
          },
        },
      },
    }
    const useSessions = (selector: (s: typeof state) => unknown) => selector(state)
    const openMemberAside = vi.fn((
      sid: string,
      memberId: string,
      target?: { readonly parentId?: string | null; readonly mode?: string | null },
    ) => {
      asideCalls.push({ sid, memberId, target })
    })
    try {
      await act(async () => {
        root.render(createElement(DagTab, props({ useSessions, openMemberAside })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
      const extTask = host.querySelector('[data-task-id="t-ext"]') as HTMLElement | null
      expect(extTask).not.toBeNull()
      await act(async () => { extTask!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
      const extInspect = host.querySelector('[data-dag-inspect-owner]') as HTMLButtonElement | null
      if (extInspect !== null) await act(async () => { extInspect.click() })
      expect(asideCalls.some(c => c.memberId === 'ext-vpeng')).toBe(false)

      const oneTask = host.querySelector('[data-task-id="t-one"]') as HTMLElement | null
      expect(oneTask).not.toBeNull()
      await act(async () => { oneTask!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
      const oneInspect = host.querySelector('[data-dag-inspect-owner]') as HTMLButtonElement | null
      expect(oneInspect).not.toBeNull()
      await act(async () => { oneInspect!.click() })
      expect(asideCalls).toContainEqual({
        sid: 'session-test',
        memberId: 'oneshot-cfo',
        target: { parentId: 'session-test', mode: 'one-shot' },
      })

      asideCalls.length = 0
      const openMemberCalls: Array<{ sid: string; member: unknown }> = []
      const openMember = vi.fn(async (sid: string, member: unknown) => { openMemberCalls.push({ sid, member }) })
      await act(async () => {
        root.render(createElement(PresenceTab, props({ useSessions, openMemberAside, openMember })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
      expect(host.querySelector('[data-presence-aside="ext-vpeng"]')).toBeNull()
      // 盲审补强：external 队友主行按钮亦必须禁用，不触发 openMember
      const rowBtns = [...host.querySelectorAll(`button.${tabsCss['wk-presence-row']}`)] as HTMLButtonElement[]
      const extRowBtn = rowBtns.find(b => (b.textContent ?? '').includes('VP-Eng'))
      expect(extRowBtn?.disabled).toBe(true)
      const oneShotRowBtn = rowBtns.find(b => (b.textContent ?? '').includes('CFO'))
      expect(oneShotRowBtn?.disabled).toBe(false)
      await act(async () => { oneShotRowBtn!.click() })
      expect(openMemberCalls).toEqual([{
        sid: 'session-test',
        member: { id: 'oneshot-cfo', role: 'teammate', parentId: 'session-test', mode: 'one-shot' },
      }])

      const oneShotBtn = host.querySelector('[data-presence-aside="oneshot-cfo"]') as HTMLButtonElement | null
      expect(oneShotBtn).not.toBeNull()
      await act(async () => { oneShotBtn!.click() })
      expect(asideCalls).toEqual([{
        sid: 'session-test',
        memberId: 'oneshot-cfo',
        target: { parentId: 'session-test', mode: 'one-shot' },
      }])
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('PresenceTab 支持 provisioning 状态，且 DagTab 在无快照/报错时不误把 CEO 解析为子代理', async () => {
    const provState = {
      byId: { 'session-test': { id: 'session-test', origin: 'human', running: true } },
      projectionsBySession: {
        'session-test': {
          values: {
            agentTeam: {
              members: [{ id: 'prov-cfo', name: 'cfo', role: 'teammate', phase: 'provisioning' }],
              tasks: [{ id: 't1', subject: 'Prep', status: 'in_progress', ownerId: 'prov-cfo', revision: 1 }],
            },
          },
        },
      },
    }
    const html = renderToStaticMarkup(createElement(PresenceTab, props({
      useSessions: (selector: (s: typeof provState) => unknown) => selector(provState),
    })))
    expect(html).toContain('CFO')

    const { act } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { vi } = await import('vitest')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const openMemberAside = vi.fn()
    try {
      const state = {
        byId: {
          'session-test': { projectionValues: { agentPreset: 'ceo', subagentCatalog: [{ id: 'child-cmo', preset: 'cmo', label: 'CMO', mode: 'subagent' }] } },
          'child-cmo': { parentId: 'session-test', origin: 'subagent', running: true, projectionValues: { agentPreset: 'cmo' } },
        },
        projectionsBySession: {
          'session-test': {
            values: {
              agentTeam: {
                members: [{ id: 'm-lead', name: 'lead', role: 'lead', phase: 'idle' }],
                tasks: [
                  { id: 't-ceo', subject: 'Lead work', status: 'pending', ownerName: 'CEO', revision: 1 },
                  { id: 't-cmo', subject: 'CMO work', status: 'pending', ownerName: 'CMO', revision: 1 },
                ],
              },
            },
          },
        },
      }
      await act(async () => {
        root.render(createElement(DagTab, props({
          useSessions: (selector: (s: typeof state) => unknown) => selector(state),
          openMemberAside,
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
      const ceoNode = host.querySelector('[data-task-id="t-ceo"]')
      expect(ceoNode).not.toBeNull()
      await act(async () => { ceoNode!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
      const ceoInspect = host.querySelector<HTMLButtonElement>('[data-dag-inspect-owner]')
      if (ceoInspect !== null) await act(async () => { ceoInspect.click() })
      expect(openMemberAside).not.toHaveBeenCalled()

      const cmoNode = host.querySelector('[data-task-id="t-cmo"]')
      expect(cmoNode).not.toBeNull()
      await act(async () => { cmoNode!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
      const cmoInspect = host.querySelector<HTMLButtonElement>('[data-dag-inspect-owner]')
      expect(cmoInspect).not.toBeNull()
      await act(async () => { cmoInspect!.click() })
      expect(openMemberAside).toHaveBeenCalledWith('session-test', 'child-cmo', { parentId: 'session-test', mode: 'subagent' })

      const emptySessionDag = renderToStaticMarkup(createElement(DagTab, props({
        useSessions: (
          selector: (s: { byId?: unknown; projectionsBySession: Record<string, unknown> }) => unknown,
        ) => selector({ projectionsBySession: {} }),
        openMemberAside: undefined,
      })))
      expect(emptySessionDag).toContain('依赖图')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('PresenceTab badgeRole 通过 displayName / normalizeSeatRoleId 回退解析，且支持未知角色不挂色标', () => {
    const state = {
      byId: { 'session-test': { id: 'session-test', origin: 'human', running: false } },
      projectionsBySession: {
        'session-test': {
          values: {
            agentTeam: {
              members: [
                { id: 'm-eng', name: 'vp-eng-q3', role: 'teammate', phase: 'idle' },
                { id: 'm-unknown', name: 'helper-99', role: 'teammate', phase: 'idle' },
              ],
              tasks: [],
            },
          },
        },
      },
    }
    const html = renderToStaticMarkup(createElement(PresenceTab, props({
      useSessions: (selector: (s: typeof state) => unknown) => selector(state),
      openMember: async () => {},
    })))
    expect(html).toContain('data-wk-role="vp-eng"')
    expect(html).toContain('helper-99')
  })
})
