// @vitest-environment happy-dom
// 负例留证 2026-10-19：守卫 BUG-027（依赖徽章只在待办卡上；TasksPanel「（阻塞）」只在待办行上）。把条件改回无条件 ⇒ 对应已完成/进行中用例红；还原后绿。BUG-027
// 负例留证 2026-11-19：revisionGap 只进读模型、看板/任务表不消费（BUG-277）；未知 status 被折成待办且无标记（BUG-278）；接线后红→绿。BUG-277 BUG-278
// 负例留证 2026-11-24：ownerLabel 改回 `?? UNASSIGNED_LABEL`、或不传 roleLabel ⇒ 本组红。BUG-358
// 负例留证 2026-11-27：BudgetPanel 未用 Number.isFinite 消毒 totalTokens 且 useCountUp cleanup 用终值覆写 fromRef ⇒ NaN 渲染为 'NaN tokens'
// 且连续更新插值回跳（BUG-401）；TasksTableView 未检查 Array.isArray(members/tasks) 崩盘（BUG-401）；加防线后绿。BUG-401
/**
 * 团队面板族（PresencePanel / BudgetPanel / BoardPanel / TasksTableView / DagPanel i18n）的完整 keyless 判据。
 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { BoardPanel, BudgetPanel, DagPanel, PresencePanel, StreamErrorNotice } from '../../../packages/company-pack/src/client/tabs/company-panels.tsx'
import { boardRoleLabel } from '../../../packages/company-pack/src/client/tabs/company-tabs.tsx'
import { TasksAction, TasksTableView } from '../../../packages/company-pack/src/client/tabs/TasksPanel.tsx'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { roleTextForCanonical } from '../../../packages/company-pack/src/client/roles.ts'
import type { BudgetSummary } from '../../../packages/company-pack/src/lib/accounting/budget.ts'
import { boardColumns, tasksFromTeamView, type BoardColumn } from '../../../packages/company-pack/src/lib/presence/board.ts'
import { activityFromEvents, diffActivity, presenceFromEvents, type ActivityEntry, type PresenceRow, type TeamViewLike } from '../../../packages/company-pack/src/lib/presence/presence.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { readAllClientCss } from '../../support/client-css-sources.ts'
import { translateWithLocaleRuntime as translateWith } from '../../support/company-slot-runtime.ts'
import { asSessionId, makeSessionsMapHook, makeTeamTask } from '../../support/typed-client-fixtures.ts'
import type { TeamEventLike } from '../../../packages/company-pack/src/lib/presence/presence.ts'

const ROOT = resolve('.')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('在场面板', () => {
  it('空团队给空态，不渲染一张假名单', () => {
    const html = renderToStaticMarkup(createElement(PresencePanel, { rows: [], activity: [] }))
    expect(html).toContain('当前没有团队动议')
    expect(html).toContain('暂无动态')
    expect(html).not.toContain('牵头')
  })

  it('成员行：显示名、Lead 标记、状态标签与当前任务（无任务给破折号）', () => {
    const rows: PresenceRow[] = [
      { id: 't1', name: 'lead', displayName: 'CEO', role: 'lead', status: 'running', statusLabel: '执行中', currentTasks: ['拆解动议'] },
      { id: 'm1', name: 'vp-eng', displayName: 'VP-Eng', role: 'teammate', status: 'idle', statusLabel: '待命', currentTasks: null },
    ]
    const html = renderToStaticMarkup(createElement(PresencePanel, { rows, activity: [] }))
    expect(html).toContain('CEO')
    expect(html).toContain('VP-Eng')
    expect(html).toContain('牵头')
    expect(html).toContain('执行中')
    expect(html).toContain('待命')
    expect(html).toContain('拆解动议')
    expect(html).toContain('—')          // 无任务不是空白
  })

  it('协作动态按条目渲染（内容是差分文本，不在这里编造）', () => {
    const activity: ActivityEntry[] = [
      { time: 1, kind: 'member', text: 'VP-Eng 加入团队' },
      { time: 2, kind: 'task', text: '任务「定价」改派 CFO' },
    ]
    const html = renderToStaticMarkup(createElement(PresencePanel, { rows: [], activity }))
    expect(html).toContain('VP-Eng 加入团队')
    expect(html).toContain('任务「定价」改派 CFO')
    expect(html).not.toContain('暂无动态')
  })
})

describe('用量面板', () => {
  it('总量、轮次/步数、工具占比与逐行份额都出现在可见文本里', () => {
    const summary: BudgetSummary = {
      totalTokens: 12_300,
      turns: 4,
      steps: 18,
      toolShare: 0.25,
      rows: [
        { id: 'output', label: '输出', tokens: 8_000, share: 0.65 },
        { id: 'cacheRead', label: '缓存读', tokens: 4_300, share: 0.35 },
      ],
    }
    const html = renderToStaticMarkup(createElement(BudgetPanel, { summary }))
    expect(html).toContain('12.3k')
    expect(html).toContain('轮次 4')
    expect(html).toContain('步数 18')
    expect(html).toContain('工具耗时占比 25%')
    expect(html).toContain('输出')
    expect(html).toContain('缓存读')
    expect(html).toContain('65%')
    expect(html).toContain('width:65%')
    expect(html).toContain('仅统计令牌消耗')   // 不编造金额的口径声明
  })

  it('缺轮次/步数/占比时给破折号或省略，不显示 0 冒充数据', () => {
    const summary: BudgetSummary = { totalTokens: 0, turns: null, steps: null, toolShare: null, rows: [] }
    const html = renderToStaticMarkup(createElement(BudgetPanel, { summary }))
    expect(html).toContain('轮次 —')
    expect(html).toContain('步数 —')
    expect(html).not.toContain('工具耗时占比')
    expect(html).toContain('仅统计令牌消耗')
  })
})

describe('流错误提示', () => {
  it('显示「实时流断开 / 投影快照可能过期」和具体错误', () => {
    const html = renderToStaticMarkup(createElement(StreamErrorNotice, { message: 'follow failed' }))
    expect(html).toContain('实时流断开')
    expect(html).toContain('follow failed')
  })

  it('useCountUp 支持 prefers-reduced-motion 与动态步进插值', () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const baseSummary: BudgetSummary = { totalTokens: 100, turns: 1, steps: 2, toolShare: 0.1, rows: [] }
    const origMatchMedia = window.matchMedia
    try {
      let reduced = false
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: reduced && query.includes('prefers-reduced-motion'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }))

      const rafQueue: FrameRequestCallback[] = []
      const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
        rafQueue.push(cb)
        return rafQueue.length
      })
      const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

      act(() => { root.render(createElement(BudgetPanel, { summary: baseSummary })) })
      act(() => { root.render(createElement(BudgetPanel, { summary: { ...baseSummary, totalTokens: 2000 } })) })
      expect(rafQueue.length).toBeGreaterThan(0)
      act(() => { rafQueue.shift()?.(performance.now() + 1000) })
      expect(host.textContent).toContain('2k')

      reduced = true
      act(() => { root.render(createElement(BudgetPanel, { summary: { ...baseSummary, totalTokens: 5000 } })) })
      expect(host.textContent).toContain('5k')

      // BUG-401: non-finite totalTokens/row fields render 0 instead of NaN
      const nanSummary: BudgetSummary = {
        totalTokens: Number.NaN,
        turns: 1,
        steps: 2,
        toolShare: Number.NaN,
        rows: [{ id: 'output', label: '输出', tokens: Number.NaN, share: Number.NaN }],
      }
      act(() => { root.render(createElement(BudgetPanel, { summary: nanSummary })) })
      expect(host.textContent).not.toContain('NaN')
      expect(host.textContent).toContain('0 令牌')

      rafSpy.mockRestore()
      cancelSpy.mockRestore()
    } finally {
      window.matchMedia = origMatchMedia
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-401：useCountUp 在未完成的动画中途更新 target 时从当前插值起跳而非终值回跳', () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const baseSummary: BudgetSummary = { totalTokens: 0, turns: 1, steps: 1, toolShare: null, rows: [] }
    const origMatchMedia = window.matchMedia
    let nowMs = 1000
    const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
    try {
      window.matchMedia = vi.fn().mockImplementation(() => ({
        matches: false,
        media: '',
        addEventListener: () => {},
        removeEventListener: () => {},
      }))
      const callbacks: FrameRequestCallback[] = []
      const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        callbacks.push(cb)
        return callbacks.length
      })
      const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

      act(() => { root.render(createElement(BudgetPanel, { summary: { ...baseSummary, totalTokens: 0 } })) })
      act(() => { root.render(createElement(BudgetPanel, { summary: { ...baseSummary, totalTokens: 1000 } })) })
      // Advance halfway (160ms out of COUNT_UP_MS=320ms) -> 500 tokens
      nowMs = 1160
      act(() => { callbacks.shift()?.(1160) })
      expect(host.textContent).toContain('500')

      // Re-target to 600 mid-animation -> should start from 500, NOT jump back from 1000
      act(() => { root.render(createElement(BudgetPanel, { summary: { ...baseSummary, totalTokens: 600 } })) })
      nowMs = 1320
      act(() => { callbacks.shift()?.(1320) })
      expect(host.textContent).not.toContain('900')

      rafSpy.mockRestore()
      cancelSpy.mockRestore()
    } finally {
      nowSpy.mockRestore()
      window.matchMedia = origMatchMedia
      act(() => { root.unmount() })
      host.remove()
    }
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

describe('TasksTableView & TasksAction（BUG-027 / BUG-277/278 / BUG-401 / en i18n）', () => {
  const tEn = ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = en[key]
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
  }) as CompanyT
  const VIEW: TeamViewLike = {
    members: [{ id: 'session-lead', name: 'lead', role: 'lead', phase: 'active' }],
    tasks: [
      { id: 't1', subject: '前置', status: 'completed', revision: 1, ready: false, ownerName: 'coo', blockedBy: [] },
      { id: 't2', subject: '做完了', status: 'completed', revision: 2, ready: false, ownerName: 'cfo', blockedBy: ['t1'] },
      { id: 't3', subject: '在跑', status: 'in_progress', revision: 1, ready: false, ownerName: 'vp-eng', blockedBy: ['t1'] },
      { id: 't4', subject: '真被卡', status: 'pending', revision: 1, ready: false, ownerName: 'vp-sales', blockedBy: ['t9'] },
      { id: 't5', subject: '可开工', status: 'pending', revision: 1, ready: true, ownerName: 'coo', blockedBy: ['t1'] },
      { id: 't6', subject: '悬空依赖', status: 'pending', revision: 1, ready: false, ownerName: 'cfo', blockedBy: ['ghost'] },
      { id: 't7', subject: '已删的', status: 'deleted', revision: 1, ready: false, ownerName: 'coo', blockedBy: [] },
      { id: 't9', subject: '没做完的前置', status: 'in_progress', revision: 1, ready: false, ownerName: 'coo', blockedBy: [] },
    ],
  }
  const renderTable = () => renderToStaticMarkup(createElement(TasksTableView, { view: VIEW }))
  const rowOf = (id: string): string => {
    const found = renderTable().split('role="listitem"').slice(1).find(item => item.includes(`>${id}@`))
    expect(found).toBeDefined()
    return found!
  }

  it('BUG-027：「（阻塞）」只在待办行上，依赖列人读优先且过滤 deleted 墓碑', () => {
    expect(rowOf('t2')).not.toContain('（阻塞）')
    expect(rowOf('t3')).not.toContain('（阻塞）')
    expect(rowOf('t4')).toContain('（阻塞）')
    expect(rowOf('t5')).not.toContain('（阻塞）')
    const blocked = rowOf('t4')
    expect(blocked).toContain('COO')
    expect(blocked).toContain('没做完的前置')
    expect(blocked).toContain('data-dep-id="t9"')
    expect(blocked).toContain('title="COO · 没做完的前置 · t9"')
    expect(rowOf('t6')).toContain('ghost（未找到）')
    const html = renderTable()
    expect(html).not.toContain('已删的')
    expect(html).not.toContain('已删')
    const source = readFileSync(join(ROOT, 'packages/company-pack/src/client/tabs/TasksPanel.tsx'), 'utf8')
    expect(source).not.toContain("deleted: '已删'")
  })

  it('BUG-277/278 & BUG-401：状态格降级标记、缺失 members/tasks 容错、roleLabel 与 en i18n', () => {
    const degraded: TeamViewLike = {
      members: [{ id: 'session-lead', name: 'lead', role: 'lead', phase: 'active' }],
      tasks: [
        { id: 'g1', subject: '状态不明', status: 'paused', revision: 1, ownerName: 'coo' },
        { id: 'g2', subject: '修订缺失', status: 'in_progress', revision: 2, ownerName: 'cfo', revisionGap: true },
        { id: 'g3', subject: '正常', status: 'in_progress', revision: 3, ownerName: 'vp-eng' },
      ],
    }
    const rows = renderToStaticMarkup(createElement(TasksTableView, { view: degraded })).split('role="listitem"').slice(1)
    const byId = (id: string) => rows.find(item => item.includes(`>${id}@`))
    expect(byId('g1')).toContain('未知状态')
    expect(byId('g2')).toContain('修订缺失')
    expect(byId('g3')).not.toContain('未知状态')
    expect(byId('g3')).not.toContain('修订缺失')

    const partial: TeamViewLike = { tasks: [] }
    const partialHtml = renderToStaticMarkup(createElement(TasksTableView, { view: partial }))
    expect(partialHtml).toContain('成员：（无）')
    expect(partialHtml).toContain('还没有共享任务。')
    expect(renderToStaticMarkup(createElement(TasksTableView, { view: null }))).toContain('读取团队状态')
    expect(renderToStaticMarkup(createElement(TasksTableView, {
      view: { members: [], tasks: [{ id: 't0', subject: 'Solo', status: 'pending', revision: 1 }] },
    }))).toContain('Solo')

    const roleHtml = renderToStaticMarkup(createElement(TasksTableView, {
      view: VIEW,
      roleLabel: name => name === 'lead' ? 'CEO · 首席执行官' : name,
    }))
    expect(roleHtml).toContain('CEO · 首席执行官')
    expect(roleHtml).not.toContain('成员：lead(')

    const enHtml = renderToStaticMarkup(createElement(TasksTableView, { view: VIEW, t: tEn }))
    expect(enHtml).toContain('>Task<')
    expect(enHtml).toContain('>Dependencies<')
    expect(enHtml).toContain('In progress')
    expect(enHtml).toContain('(blocked)')
    assertEnglishUiClean(renderToStaticMarkup(createElement(TasksTableView, { view: null, t: tEn })), 'TasksTableView loading en')
    assertEnglishUiClean(renderToStaticMarkup(createElement(TasksTableView, {
      t: tEn,
      view: {
        members: [{ id: 'm-ceo', name: 'ceo', role: 'lead', phase: 'running' }, { id: 'm-cfo', name: 'cfo', role: 'teammate', phase: 'idle' }],
        tasks: [{ id: 't1', subject: 'Audit model', status: 'pending', ownerName: 'cfo', blockedBy: ['missing-1'], revision: 1 }],
      },
    })), 'TasksTableView populated en')

    type TasksActionProps = Parameters<typeof TasksAction>[0]
    type TasksState = Parameters<Parameters<TasksActionProps['useSessions']>[0]>[0]
    const tasksActionProps = (useSessions: TasksActionProps['useSessions']): TasksActionProps => {
      const subset: Pick<TasksActionProps, 'sessionId' | 'leadOf' | 'openTasks' | 'useSessions' | 't'> = {
        sessionId: asSessionId('s1'),
        leadOf: id => id,
        openTasks: () => {},
        useSessions,
        t: tEn,
      }
      return subset as TasksActionProps
    }
    expect(renderToStaticMarkup(createElement(TasksAction, tasksActionProps(makeSessionsMapHook({}))))).toContain('Task')
    expect(renderToStaticMarkup(createElement(TasksAction, tasksActionProps(makeSessionsMapHook({
      projectionsBySession: {
        s1: {
          values: {
            agentTeam: {
              enabled: true,
              tasks: (VIEW.tasks ?? [])
                .filter(tk => tk.status === 'pending' || tk.status === 'in_progress' || tk.status === 'completed' || tk.status === 'deleted')
                .map(tk => makeTeamTask(tk.id, tk.status as 'pending' | 'in_progress' | 'completed' | 'deleted', tk.subject)),
            },
          },
        },
      },
    }))))).toContain('(5)')
    const nullTasksState: TasksState = {
      ids: [],
      byId: {},
      phase: 'ready',
      projectionsBySession: { s1: { revision: 1, values: { agentTeam: { tasks: null } } } } as TasksState['projectionsBySession'],
    }
    const nullHtml = renderToStaticMarkup(createElement(TasksAction, tasksActionProps(selector => selector(nullTasksState))))
    expect(nullHtml).not.toMatch(/Tasks\s*\(/)
    // 负例留证 2026-12-23：BUG-1108 —— TasksAction 遍历 team.tasks 未过滤 null/非对象条目。
    const malformedState: TasksState = {
      ids: [],
      byId: {},
      phase: 'ready',
      projectionsBySession: { s1: { values: { agentTeam: { tasks: [null, 'bad', { status: 'pending' }] } } } } as TasksState['projectionsBySession'],
    }
    const malformedProps: Pick<TasksActionProps, 'sessionId' | 'leadOf' | 'openTasks' | 'useSessions'> = {
      sessionId: 's1' as TasksActionProps['sessionId'],
      leadOf: id => id,
      openTasks: () => {},
      useSessions: selector => selector(malformedState),
    }
    expect(renderToStaticMarkup(createElement(TasksAction, malformedProps as TasksActionProps))).toContain('(1)')
    const locTable = renderToStaticMarkup(createElement(TasksTableView, {
      view: {
        members: [],
        tasks: [
          { id: 't1', subject: '上游', status: 'in_progress', revision: 1, ownerName: 'cfo' },
          { id: 't2', subject: '下游', status: 'pending', revision: 1, ownerName: 'coo', blockedBy: ['t1'] },
        ],
      },
      roleLabel: (name: string) => `ROLE:${name.toUpperCase()}`,
    }))
    expect(locTable).toContain('ROLE:CFO')
    expect(locTable).toContain('ROLE:COO')
  })
})

describe('PresencePanel & BudgetPanel i18n（含 BUG-336 / BUG-354）', () => {
  const tEn = translateWith(en)

  it('en：PresencePanel 空态/填充全状态/动态 token + BudgetPanel 全字段 + StreamErrorNotice 零中文', () => {
    const emptyHtml = renderToStaticMarkup(createElement(PresencePanel, { rows: [], activity: [], t: tEn }))
    // 负例留证 2026-12-23：BUG-1100 —— PresencePanel 必须显式渲染 historyTruncated 提示。
    expect(renderToStaticMarkup(createElement(PresencePanel, { rows: [], activity: [], historyTruncated: true, t: tEn }))).toContain('data-presence-history-truncated')
    expect(emptyHtml).toContain('No team motion right now.')
    expect(emptyHtml).toContain('Collaboration activity')
    expect(emptyHtml).toContain('No activity yet')
    assertEnglishUiClean(emptyHtml, 'PresencePanel empty en')

    const popHtml = renderToStaticMarkup(createElement(PresencePanel, {
      t: tEn,
      rows: [
        { id: '1', name: 'ceo', displayName: 'CEO', role: 'lead', status: 'running', statusLabel: 'running', currentTasks: ['Chairing motion'] },
        { id: '2', name: 'vp-eng', displayName: 'VP Eng', role: 'teammate', status: 'idle', statusLabel: 'idle', currentTasks: null },
        { id: '3', name: 'cfo', displayName: 'CFO', role: 'teammate', status: 'failed', statusLabel: 'failed', currentTasks: ['Budget review'] },
      ],
      activity: [{ time: 1, kind: 'task', text: 'placeholder', token: { key: 'presence.activity.taskCompleted', params: { owner: 'CEO', id: 't1' } } }],
      activityCapped: 4,
    }))
    expect(popHtml).toContain('CEO completed t1')
    expect(popHtml).toContain('Only the most recent 50 activity items are shown (4 older items are omitted).')
    assertEnglishUiClean(popHtml, 'PresencePanel populated en')
    assertEnglishUiClean(renderToStaticMarkup(createElement(StreamErrorNotice, { message: 'socket closed', t: tEn })), 'StreamErrorNotice en')

    const budgetHtml = renderToStaticMarkup(createElement(BudgetPanel, {
      t: tEn,
      summary: {
        totalTokens: 1234, turns: 2, steps: 5, toolShare: 0.25,
        rows: [
          { id: 'uncachedInput', label: 'uncachedInput', tokens: 100, share: 0.25 },
          { id: 'cacheRead', label: 'cacheRead', tokens: 100, share: 0.25 },
          { id: 'cacheWrite', label: 'cacheWrite', tokens: 100, share: 0.25 },
          { id: 'output', label: 'output', tokens: 100, share: 0.25 },
        ],
      },
    }))
    expect(budgetHtml).toContain('Turns 2')
    expect(budgetHtml).toContain('Tool time 25%')
    expect(budgetHtml).toContain('Tokens only')
    assertEnglishUiClean(budgetHtml, 'BudgetPanel populated en')
  })

  // 负例留证 2026-11-23：去掉消息动态的 token（只留中文 text）⇒ 本用例红（`CEO → VP-Eng：（空）` 漏进 en）。BUG-336
  it('PresencePanel 消息动态与多任务分隔符（BUG-336）：en 零汉字/全角标点', () => {
    const nameById = new Map([['m2', 'vp-eng']])
    const events = [
      { type: 'team/message/queued', time: 1000, data: { teamId: 't1', message: { id: 'm1', senderId: 't1', senderName: 'ceo', targetId: 'm2', content: [] } } },
      { type: 'team/message/queued', time: 2000, data: { teamId: 't1', message: { id: 'm2', senderId: 't1', senderName: 'ceo', targetId: 'm2', content: [{ type: 'text', text: 'ship it' }] } } },
    ] as const
    const activity = activityFromEvents(events, nameById)
    expect(activity.map(entry => entry.token?.key)).toEqual(['presence.activity.messageEmpty', 'presence.activity.message'])
    const html = renderToStaticMarkup(createElement(PresencePanel, { rows: [], activity, t: tEn }))
    expect(html).toContain('CEO → VP-Eng: (empty)')
    expect(html).toContain('CEO → VP-Eng: ship it')
    assertEnglishUiClean(html, 'PresencePanel message activity en')

    const board = presenceFromEvents([
      { type: 'team/member', time: 1, data: { teamId: 't1', member: { id: 'm2', name: 'vp-eng', phase: 'active' } } },
      { type: 'team/task', time: 2, data: { teamId: 't1', task: { id: 'a', revision: 1, subject: 'Design API', status: 'in_progress', ownerId: 'm2' } } },
      { type: 'team/task', time: 3, data: { teamId: 't1', task: { id: 'b', revision: 1, subject: 'Ship API', status: 'in_progress', ownerId: 'm2' } } },
    ] satisfies readonly TeamEventLike[])
    const rowsHtml = renderToStaticMarkup(createElement(PresencePanel, { rows: board.rows, activity: [], t: tEn }))
    expect(rowsHtml).toContain('Design API, Ship API')
    assertEnglishUiClean(rowsHtml, 'PresencePanel rows en')
  })

  // 负例留证 2026-11-24：把 token.params.owner 改回中文 '未分配' ⇒ 本组红（en 漏中文）。BUG-354
  it('PresencePanel 无负责人任务迁移与 diffActivity（BUG-354）：en 输出 Unassigned，zh 保持「未分配」', () => {
    const board = presenceFromEvents([
      { type: 'team/task', time: 1, data: { teamId: 't1', task: { id: 'T1', revision: 1, subject: 'x', status: 'pending' } } },
      { type: 'team/task', time: 2, data: { teamId: 't1', task: { id: 'T1', revision: 2, subject: 'x', status: 'in_progress' } } },
      { type: 'team/task', time: 3, data: { teamId: 't1', task: { id: 'T1', revision: 3, subject: 'x', status: 'completed' } } },
    ] satisfies readonly TeamEventLike[])
    const html = renderToStaticMarkup(createElement(PresencePanel, { rows: [], activity: board.activity, t: tEn }))
    expect(html).toContain('Unassigned claimed T1')
    expect(html).toContain('Unassigned completed T1')
    assertEnglishUiClean(html, 'PresencePanel unassigned en')

    const prov = presenceFromEvents([{ type: 'team/member', time: 1, data: { teamId: 't1', member: { id: 'm1', name: 'vp-eng', phase: 'provisioning' } } }] satisfies readonly TeamEventLike[])
    expect(prov.activity[0]?.token?.key).toBe('presence.activity.memberProvisioning')

    const owned = presenceFromEvents([
      { type: 'team/member', time: 1, data: { teamId: 't1', member: { id: 'm1', name: 'vp-eng', phase: 'active' } } },
      { type: 'team/task', time: 2, data: { teamId: 't1', task: { id: 'T3', revision: 1, subject: 'x', status: 'pending' } } },
      { type: 'team/task', time: 3, data: { teamId: 't1', task: { id: 'T3', revision: 2, subject: 'x', status: 'completed', ownerId: 'm1' } } },
    ] satisfies readonly TeamEventLike[])
    expect(renderToStaticMarkup(createElement(PresencePanel, { rows: [], activity: owned.activity, t: tEn }))).toContain('VP-Eng completed T3')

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
    expect(renderToStaticMarkup(createElement(PresencePanel, { rows: [], activity: diffEntries, t: tEn }))).toContain('Unassigned completed T2')
    expect(renderToStaticMarkup(createElement(PresencePanel, { rows: [], activity: diffEntries }))).toContain('未分配 完成 T2')
  })

  it('DSH 0.2.2：TasksTableView 正确呈现 running 态且用 preset 遮蔽自动生成的 agent-1', () => {
    const view: TeamViewLike = {
      enabled: true,
      members: [
        { id: 'lead-1', name: 'lead', role: 'lead', phase: 'active', preset: 'ceo' },
        { id: 'kid-cfo', name: 'agent-1', role: 'teammate', phase: 'running', preset: 'cfo' },
      ],
      tasks: [
        { id: 'task-1', subject: '核毛利底线', status: 'in_progress', ownerId: 'kid-cfo', ownerName: 'agent-1', revision: 1, blockedBy: [], ready: false },
      ],
    }
    const zhHtml = renderToStaticMarkup(createElement(TasksTableView, { view, roleLabel: name => name }))
    expect(zhHtml).toContain('cfo(执行中)')
    expect(zhHtml).not.toContain('agent-1')
    expect(zhHtml).not.toContain('未知')

    const enView: TeamViewLike = {
      ...view,
      tasks: [{ id: 'task-1', subject: 'Check margin floor', status: 'in_progress', ownerId: 'kid-cfo', ownerName: 'agent-1', revision: 1, blockedBy: [], ready: false }],
    }
    const enHtml = renderToStaticMarkup(createElement(TasksTableView, { view: enView, roleLabel: name => name, t: translateWith(en) }))
    expect(enHtml).toContain('cfo(Running)')
    expect(enHtml).not.toContain('agent-1')
    expect(enHtml).not.toContain('Unknown')
    assertEnglishUiClean(enHtml, 'TasksTableView 0.2.2 en')
  })

  it('BudgetPanel 在无 matchMedia 时安全直接落终值；DagPanel 清除选择重置高亮态', async () => {
    const origMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(BudgetPanel, {
          summary: {
            totalTokens: 1500,
            turns: 2,
            steps: 3,
            toolShare: null,
            rows: [{ id: 'output', label: 'output', tokens: 1500, share: 1 }],
          },
        }))
      })
      expect(host.textContent).toContain('1.5k')
    } finally {
      if (origMatchMedia !== undefined) Object.defineProperty(window, 'matchMedia', origMatchMedia)
      else Reflect.deleteProperty(window, 'matchMedia')
      await act(async () => { root.unmount() })
      host.remove()
    }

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
})
