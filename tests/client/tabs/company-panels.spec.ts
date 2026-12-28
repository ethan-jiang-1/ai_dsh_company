// @vitest-environment happy-dom
// 负例留证 2026-10-19：守卫 BUG-027（依赖徽章只在待办卡上）。把条件改回无条件 ⇒ 对应已完成/进行中用例红；还原后绿。BUG-027
// 负例留证 2026-11-19：revisionGap 只进读模型、看板不消费（BUG-277）；未知 status 被折成待办且无标记（BUG-278）；接线后红→绿。BUG-277 BUG-278
// 负例留证 2026-11-24：ownerLabel 改回 `?? UNASSIGNED_LABEL`、或不传 roleLabel ⇒ 本组红。BUG-358
/**
 * 团队面板族（BoardPanel / DagPanel / StreamErrorNotice / activityText i18n）的 keyless 判据。
 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BoardPanel, DagPanel, StreamErrorNotice, activityText } from '../../../packages/company-pack/src/client/tabs/company-panels.tsx'
import { boardRoleLabel } from '../../../packages/company-pack/src/client/tabs/company-tabs.tsx'
import { joinList, listSeparator } from '../../../packages/company-pack/src/client/contract/list-separator.ts'
import { defaultCompanyT, en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import { roleTextForCanonical } from '../../../packages/company-pack/src/client/roles.ts'
import { boardColumns, tasksFromTeamView, type BoardColumn } from '../../../packages/company-pack/src/lib/presence/board.ts'
import { activityFromEvents, diffActivity, presenceFromEvents, type TeamEventLike, type TeamViewLike } from '../../../packages/company-pack/src/lib/presence/presence.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { readAllClientCss } from '../../support/client-css-sources.ts'
import { translateWithLocaleRuntime as translateWith } from '../../support/company-slot-runtime.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('流错误提示', () => {
  it('显示「实时流断开 / 投影快照可能过期」和具体错误', () => {
    const html = renderToStaticMarkup(createElement(StreamErrorNotice, { message: 'follow failed' }))
    expect(html).toContain('实时流断开')
    expect(html).toContain('follow failed')
  })
})

const BOARD_INCIDENT: TeamViewLike = {
  members: [
    { id: 'session-lead', name: 'lead', role: 'lead', phase: 'running' },
    { id: 'session-vp-eng', name: 'vp-eng', role: 'teammate', phase: 'running' },
  ],
  tasks: [
    { id: 'task-1', subject: 'T1 · VP-Sales：中美差异外化', status: 'in_progress', ownerName: 'vp-sales' },
    { id: 'task-2', subject: 'T2 · CFO：单位经济可判性', status: 'in_progress', ownerName: 'cfo' },
    {
      id: 'task-3',
      subject: 'T3 · VP-Eng：差异的技术解释',
      description: '依赖 T1,T2（等它们出稿后动笔，可先做不依赖它们的部分）。',
      status: 'in_progress',
      ownerName: 'vp-eng',
    },
    {
      id: 'task-4',
      subject: 'T4 · VP-Eng：技术-事实互审',
      description: '依赖 T1,T2（已落板）。',
      status: 'pending',
      ownerName: 'vp-eng',
      blockedBy: ['task-1', 'task-2'],
    },
    { id: 'task-5', subject: 'T5 · COO：交付承接核查', status: 'completed', ownerName: 'coo' },
  ],
}

describe('BoardPanel（分叉警示、BUG-027、BUG-277/278、BUG-358、视觉夹具与 en i18n）', () => {
  const tEn = translateWith(en)
  const renderBoard = (view: TeamViewLike) =>
    renderToStaticMarkup(createElement(BoardPanel, { columns: boardColumns(tasksFromTeamView(view)) }))

  it('分叉卡带警示且有且只有 task-3（假阳性守卫），并支持 roleLabel 与视觉夹具发射', () => {
    const html = renderBoard(BOARD_INCIDENT)
    expect(html).toContain('声明依赖未落板：T1、T2')
    expect(html).toContain('等 task-1、task-2')
    const cards = html.split('<article').slice(1)
    const drifted = cards.filter(card => card.includes('声明依赖未落板'))
    expect(drifted).toHaveLength(1)
    expect(drifted[0]).toContain('task-3@')

    const customHtml = renderToStaticMarkup(createElement(BoardPanel, {
      columns: boardColumns(tasksFromTeamView(BOARD_INCIDENT)),
      roleLabel: label => label === 'VP-Eng' ? 'VP-Eng · 工程副总裁' : label,
    }))
    expect(customHtml).toContain('VP-Eng · 工程副总裁')

    const emit = (process.env as Record<string, string | undefined>).BOARD_DRIFT_EMIT
    if (emit !== undefined && emit !== '') {
      const source = readAllClientCss()
      const start = source.indexOf('const CSS = `') + 'const CSS = `'.length
      const css = source.slice(start, source.indexOf('`', start))
      writeFileSync(emit, JSON.stringify({ css, html, note: '事故板面：task-3 声明依赖未落板 / task-4 健康对照' }), 'utf8')
    }
  })

  it('依赖徽章只在待办卡上（BUG-027）：已完成与进行中的卡不出现依赖徽章', () => {
    const mixed: TeamViewLike = {
      members: [{ id: 'session-lead', name: 'lead', role: 'lead', phase: 'running' }],
      tasks: [
        { id: 't1', subject: '前置', status: 'completed', ownerName: 'coo' },
        { id: 't2', subject: '做完了', status: 'completed', blockedBy: ['t1'], ready: false, ownerName: 'cfo' },
        { id: 't3', subject: '在跑', status: 'in_progress', blockedBy: ['t1'], ready: false, ownerName: 'vp-eng' },
        { id: 't4', subject: '可开工', status: 'pending', blockedBy: ['t1'], ready: true, ownerName: 'vp-sales' },
        { id: 't5', subject: '还等着', status: 'pending', blockedBy: ['t9'], ready: false, ownerName: 'coo' },
        { id: 't9', subject: '没做完的前置', status: 'in_progress', ownerName: 'coo' },
      ],
    }
    const cards = renderBoard(mixed).split('<article').slice(1)
    const done = cards.find(card => card.includes('t2@'))
    expect(done).toBeDefined()
    expect(done).not.toContain('等 t1')
    expect(done).not.toContain('依赖已就绪')
    expect(cards.find(card => card.includes('t3@'))).not.toContain('等 t1')
    expect(cards.find(card => card.includes('t4@'))).toContain('依赖已就绪')
    expect(cards.find(card => card.includes('t5@'))).toContain('等 t9')
  })

  it('降级标记到卡面（BUG-277 / BUG-278）：未知 status 与缺 revision 各出对应标签，正常卡零标签', () => {
    const degraded: TeamViewLike = {
      members: [{ id: 'session-lead', name: 'lead', role: 'lead', phase: 'running' }],
      tasks: [
        { id: 'g1', subject: '状态不明的', status: 'paused', revision: 1, ownerName: 'coo' },
        { id: 'g2', subject: '新旧不可证的', status: 'in_progress', revision: 2, ownerName: 'cfo', revisionGap: true },
        { id: 'g3', subject: '正常推进的', status: 'in_progress', revision: 3, ownerName: 'vp-eng' },
      ],
    }
    const cards = renderBoard(degraded).split('<article').slice(1)
    const byId = (id: string) => cards.find(card => card.includes(`${id}@`))
    expect(byId('g1')).toContain('未知状态')
    expect(byId('g3')).not.toContain('未知状态')
    expect(byId('g2')).toContain('修订缺失')
    expect(byId('g3')).not.toContain('修订缺失')
  })

  it('BUG-358：未分配与 boardRoleLabel 双语表达层；BoardPanel / DagPanel en 空态与填充态零中文', () => {
    const unassigned: TeamViewLike = {
      members: [{ id: 'session-lead', name: 'lead', role: 'lead', phase: 'running' }],
      tasks: [
        { id: 't1', subject: 'unassigned work', status: 'pending' },
        { id: 't2', subject: 'assigned work', status: 'pending', ownerName: 'vp-eng' },
      ],
    }
    const html = renderToStaticMarkup(createElement(BoardPanel, {
      columns: boardColumns(tasksFromTeamView(unassigned)),
      roleLabel: label => label === 'VP-Eng' ? 'VP Eng' : label,
      t: tEn,
    }))
    expect(html).toContain('Unassigned')
    expect(html).toContain('VP Eng')
    assertEnglishUiClean(html, 'BoardPanel unassigned en')
    expect(boardRoleLabel(tEn)('VP-Eng')).toBe(roleTextForCanonical('VP-Eng', tEn))
    expect(boardRoleLabel(translateWith(zh))('COO')).toBe(roleTextForCanonical('COO', translateWith(zh)))

    const emptyCols: BoardColumn[] = [
      { status: 'pending', label: '待办', cards: [] },
      { status: 'in_progress', label: '进行中', cards: [] },
      { status: 'completed', label: '完成', cards: [] },
    ]
    const emptyHtml = renderToStaticMarkup(createElement(BoardPanel, { columns: emptyCols, t: tEn }))
    expect(emptyHtml).toContain('aria-label="Task board"')
    expect(emptyHtml).toContain('This column is empty for now.')
    assertEnglishUiClean(emptyHtml, 'BoardPanel empty en')

    const populated: BoardColumn[] = [
      {
        status: 'pending',
        label: '待办',
        cards: [{
          id: 't1',
          subject: 'Ship budget analysis',
          ownerLabel: 'CFO',
          revision: 2,
          blockedBy: ['t0', 't2'],
          ready: false,
          drift: { taskId: 't1', declared: ['t9', 'ext-x'], missing: ['t9'], unmapped: ['ext-x'] },
          statusGap: true,
          revisionGap: true,
        }],
      },
      { status: 'in_progress', label: '进行中', cards: [] },
      { status: 'completed', label: '完成', cards: [] },
    ]
    const popHtml = renderToStaticMarkup(createElement(BoardPanel, { columns: populated, t: tEn }))
    expect(popHtml).toContain('Waiting on t0, t2')
    expect(popHtml).toContain('Declared dependencies missing from the board: t9; Declared dependencies cannot be checked: ext-x')
    assertEnglishUiClean(popHtml, 'BoardPanel populated en')

    const dagEmpty = renderToStaticMarkup(createElement(DagPanel, { layout: { nodes: [], edges: [], width: 0, height: 0 }, t: tEn }))
    expect(dagEmpty).toContain('This motion has no task dependency graph yet.')
    assertEnglishUiClean(dagEmpty, 'DagPanel empty en')
    const dagPop = renderToStaticMarkup(createElement(DagPanel, {
      layout: {
        width: 400, height: 160,
        nodes: [{ id: 't1', subject: 'Finalize contract', ownerLabel: 'VP Eng', status: 'pending', level: 0, order: 0, waitingOn: 1, x: 10, y: 10, width: 176, height: 54 }],
        edges: [],
      },
      t: tEn,
    }))
    expect(dagPop).toContain('Waiting on 1')
    expect(dagPop).toContain('<title>t1: Finalize contract</title>')
    assertEnglishUiClean(dagPop, 'DagPanel populated en')
  })
})

describe('activityText & StreamErrorNotice i18n（含 BUG-336 / BUG-354）', () => {
  const tEn = translateWith(en)

  it('en：activityText token + StreamErrorNotice 零中文', () => {
    expect(activityText(
      { time: 1, kind: 'task', text: 'placeholder', token: { key: 'presence.activity.taskCompleted', params: { owner: 'CEO', id: 't1' } } },
      tEn,
    )).toBe('CEO completed t1')
    assertEnglishUiClean(renderToStaticMarkup(createElement(StreamErrorNotice, { message: 'socket closed', t: tEn })), 'StreamErrorNotice en')
  })

  // 负例留证 2026-11-23：去掉消息动态的 token（只留中文 text）⇒ 本用例红（`CEO → VP-Eng：（空）` 漏进 en）。BUG-336
  it('activityText 消息动态与多任务分隔符（BUG-336）：en 零汉字/全角标点', () => {
    const nameById = new Map([['m2', 'vp-eng']])
    const events = [
      { type: 'team/message/queued', time: 1000, data: { teamId: 't1', message: { id: 'm1', senderId: 't1', senderName: 'ceo', targetId: 'm2', content: [] } } },
      { type: 'team/message/queued', time: 2000, data: { teamId: 't1', message: { id: 'm2', senderId: 't1', senderName: 'ceo', targetId: 'm2', content: [{ type: 'text', text: 'ship it' }] } } },
    ] as const
    const activity = activityFromEvents(events, nameById)
    expect(activity.map(entry => entry.token?.key)).toEqual(['presence.activity.messageEmpty', 'presence.activity.message'])
    const rendered = activity.map(entry => activityText(entry, tEn)).join('\n')
    expect(rendered).toContain('CEO → VP-Eng: (empty)')
    expect(rendered).toContain('CEO → VP-Eng: ship it')
    assertEnglishUiClean(rendered, 'activityText message activity en')

    const board = presenceFromEvents([
      { type: 'team/member', time: 1, data: { teamId: 't1', member: { id: 'm2', name: 'vp-eng', phase: 'active' } } },
      { type: 'team/task', time: 2, data: { teamId: 't1', task: { id: 'a', revision: 1, subject: 'Design API', status: 'in_progress', ownerId: 'm2' } } },
      { type: 'team/task', time: 3, data: { teamId: 't1', task: { id: 'b', revision: 1, subject: 'Ship API', status: 'in_progress', ownerId: 'm2' } } },
    ] satisfies readonly TeamEventLike[])
    const taskList = board.rows.map(row => row.currentTasks === null ? '' : joinList(row.currentTasks, listSeparator(tEn))).join('\n')
    expect(taskList).toContain('Design API, Ship API')
    assertEnglishUiClean(taskList, 'presenceFromEvents rows en')
  })

  // 负例留证 2026-11-24：把 token.params.owner 改回中文 '未分配' ⇒ 本组红（en 漏中文）。BUG-354
  it('activityText 无负责人任务迁移与 diffActivity（BUG-354）：en 输出 Unassigned，zh 保持「未分配」', () => {
    const board = presenceFromEvents([
      { type: 'team/task', time: 1, data: { teamId: 't1', task: { id: 'T1', revision: 1, subject: 'x', status: 'pending' } } },
      { type: 'team/task', time: 2, data: { teamId: 't1', task: { id: 'T1', revision: 2, subject: 'x', status: 'in_progress' } } },
      { type: 'team/task', time: 3, data: { teamId: 't1', task: { id: 'T1', revision: 3, subject: 'x', status: 'completed' } } },
    ] satisfies readonly TeamEventLike[])
    const rendered = board.activity.map(entry => activityText(entry, tEn)).join('\n')
    expect(rendered).toContain('Unassigned claimed T1')
    expect(rendered).toContain('Unassigned completed T1')
    assertEnglishUiClean(rendered, 'activityText unassigned en')

    const prov = presenceFromEvents([{ type: 'team/member', time: 1, data: { teamId: 't1', member: { id: 'm1', name: 'vp-eng', phase: 'provisioning' } } }] satisfies readonly TeamEventLike[])
    expect(prov.activity[0]?.token?.key).toBe('presence.activity.memberProvisioning')

    const owned = presenceFromEvents([
      { type: 'team/member', time: 1, data: { teamId: 't1', member: { id: 'm1', name: 'vp-eng', phase: 'active' } } },
      { type: 'team/task', time: 2, data: { teamId: 't1', task: { id: 'T3', revision: 1, subject: 'x', status: 'pending' } } },
      { type: 'team/task', time: 3, data: { teamId: 't1', task: { id: 'T3', revision: 2, subject: 'x', status: 'completed', ownerId: 'm1' } } },
    ] satisfies readonly TeamEventLike[])
    expect(owned.activity.map(entry => activityText(entry, tEn)).join('\n')).toContain('VP-Eng completed T3')

    const prev: TeamViewLike = { members: [{ id: 'm1', name: 'vp-eng', role: 'teammate', phase: 'provisioning' }], tasks: [] }
    for (const phase of ['active', 'failed', 'quantum']) {
      const next: TeamViewLike = { members: [{ id: 'm1', name: 'vp-eng', role: 'teammate', phase }], tasks: [] }
      const entries = diffActivity(prev, next, 1000)
      expect(entries.length, phase).toBeGreaterThan(0)
      expect(entries[0]?.token, phase).toBeDefined()
    }
    const diffEntries = diffActivity(
      { tasks: [{ id: 'T2', subject: 'y', status: 'pending', revision: 1 }] },
      { tasks: [{ id: 'T2', subject: 'y', status: 'completed', revision: 2 }] },
      1000,
    )
    expect(diffEntries.map(entry => activityText(entry, tEn)).join('\n')).toContain('Unassigned completed T2')
    expect(diffEntries.map(entry => activityText(entry, defaultCompanyT)).join('\n')).toContain('未分配 完成 T2')
  })

  it('DagPanel 清除选择重置高亮态', async () => {

    const { layoutDag } = await import('../../../packages/company-pack/src/lib/presence/dag.ts')
    const dagLayout = layoutDag([{ id: 't-1', subject: 'A', status: 'pending', blockedBy: [], ownerName: 'cfo', description: '', ready: true, revision: 1, revisionGap: false, statusGap: false }])
    const dagHost = document.createElement('div')
    document.body.append(dagHost)
    const dagRoot = createRoot(dagHost)
    try {
      await act(async () => { dagRoot.render(createElement(DagPanel, { layout: dagLayout })) })
      const node = dagHost.querySelector('g[data-task-id="t-1"]') as SVGGElement | null
      expect(node).not.toBeNull()
      await act(async () => { node!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
      const clearBtn = [...dagHost.querySelectorAll('button')].find(b => b.textContent === zh['dag.clearSelection'])
      expect(clearBtn).toBeDefined()
      await act(async () => { clearBtn!.click() })
      expect(dagHost.querySelector('[data-dag-detail]')).toBeNull()
    } finally {
      await act(async () => { dagRoot.unmount() })
      dagHost.remove()
    }
  })

  it('DagPanel 对含环依赖边不死循环，且无任务节点时渲染空态提示', async () => {
    const { layoutDag } = await import('../../../packages/company-pack/src/lib/presence/dag.ts')
    const cyclic = layoutDag([
      { id: 't-a', subject: 'A', status: 'pending', blockedBy: ['t-b'], ownerName: 'cfo', description: '', ready: false, revision: 1, revisionGap: false, statusGap: false },
      { id: 't-b', subject: 'B', status: 'pending', blockedBy: ['t-a'], ownerName: 'cmo', description: '', ready: false, revision: 1, revisionGap: false, statusGap: false },
    ])
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => { root.render(createElement(DagPanel, { layout: cyclic })) })
      const node = host.querySelector('g[data-task-id="t-a"]') as SVGGElement | null
      expect(node).not.toBeNull()
      await act(async () => { node!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
      expect(host.querySelector('g[data-task-id="t-b"]')).not.toBeNull()
      const emptyHtml = renderToStaticMarkup(createElement(DagPanel, { layout: layoutDag([]) }))
      expect(emptyHtml).toContain(zh['dag.empty'])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('BoardPanel falls back to raw column.label for unknown status and activityText falls back to entry.text without token', () => {
    const unknownCol: BoardColumn = { status: 'archived' as BoardColumn['status'], label: 'Custom Archive', cards: [] }
    const html = renderToStaticMarkup(createElement(BoardPanel, { columns: [unknownCol] }))
    expect(html).toContain('Custom Archive')
    expect(activityText({ time: 1, kind: 'task', text: 'legacy raw text' }, defaultCompanyT)).toBe('legacy raw text')
  })

  it('DagPanel covers ResizeObserver scaling, ownerless nodes, edge highlights, Space/Escape keys, inspect notice, and removed selection', async () => {
    const { layoutDag } = await import('../../../packages/company-pack/src/lib/presence/dag.ts')
    const fullLayout = layoutDag([
      { id: 't-1', subject: 'First', status: 'completed', blockedBy: [], ownerName: 'cfo', description: '', ready: true, revision: 1, revisionGap: false, statusGap: false },
      { id: 't-2', subject: 'Middle', status: 'pending', blockedBy: ['t-1'], ownerName: null, description: '', ready: true, revision: 1, revisionGap: false, statusGap: false },
    ])
    const reducedLayout = layoutDag([
      { id: 't-2', subject: 'Middle', status: 'pending', blockedBy: [], ownerName: null, description: '', ready: true, revision: 1, revisionGap: false, statusGap: false },
    ])
    const origResizeObserver = globalThis.ResizeObserver
    let observerCb: (() => void) | null = null
    class StubResizeObserver implements ResizeObserver {
      constructor(cb: ResizeObserverCallback) { observerCb = () => { cb([], this) } }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = StubResizeObserver
    const onInspectAssignee = (): boolean => false
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => { root.render(createElement(DagPanel, { layout: fullLayout, onInspectAssignee })) })
      const fitEl = host.querySelector('.wk-dag-fit') as HTMLDivElement | null
      expect(fitEl).not.toBeNull()
      Object.defineProperty(fitEl!, 'clientWidth', { configurable: true, value: 300 })
      // Fire ResizeObserver twice with same width to exercise both width-change and no-op branches
      await act(async () => { observerCb?.() })
      await act(async () => { observerCb?.() })
      const svg = host.querySelector('svg')
      expect(svg?.getAttribute('style')).toContain('transform: scale(')

      // Click ownerless node (t-2): highlights connecting edge and hides inspect-assignee button
      const node2 = host.querySelector('g[data-task-id="t-2"]') as SVGGElement | null
      expect(node2).not.toBeNull()
      await act(async () => { node2!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
      expect(host.querySelector('path[data-highlighted="true"]')).not.toBeNull()
      expect(host.querySelector('[data-dag-inspect-owner]')).toBeNull()

      // Press unrelated key (Escape) leaves selection intact; Space selects t-1
      const node1 = host.querySelector('g[data-task-id="t-1"]') as SVGGElement | null
      expect(node1).not.toBeNull()
      await act(async () => { node1!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(host.querySelector('[data-dag-detail]')?.textContent).toContain('Middle')
      await act(async () => { node1!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })) })
      expect(host.querySelector('[data-dag-detail]')?.textContent).toContain('First')

      // Trigger inspect-assignee returning false → renders noChildSession notice
      const inspectBtn = host.querySelector('[data-dag-inspect-owner]') as HTMLButtonElement | null
      expect(inspectBtn).not.toBeNull()
      await act(async () => { inspectBtn!.click() })
      expect(host.querySelector('[data-dag-detail] [role="status"]')?.textContent).toBe(zh['dag.noChildSession'])

      // Re-render without previously selected node t-1 → clears detail panel cleanly
      await act(async () => { root.render(createElement(DagPanel, { layout: reducedLayout, onInspectAssignee })) })
      expect(host.querySelector('[data-dag-detail]')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
      globalThis.ResizeObserver = origResizeObserver
    }
  })
})
