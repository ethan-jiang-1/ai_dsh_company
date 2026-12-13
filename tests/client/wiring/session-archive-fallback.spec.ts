// 负例留证 2026-12-05：把 `createArchiveFallback` 的撤销恢复分支改成 no-op（或让 `archiveFallbackTarget` 不再绕回）⇒ 本文件 BUG-573 的用例红。BUG-573
/** 归档当前会话后的落点与撤销恢复（包内降级，vendor 零改动）。 */
import { describe, expect, it } from 'vitest'
import {
  archiveFallbackTarget,
  createArchiveFallback,
  shouldRestoreSelection,
  type SessionFact,
  type WorkspaceFact,
} from '../../../packages/company-pack/src/client/wiring/session-archive-fallback.ts'

interface Row {
  readonly id: string
  readonly parentId?: string
  readonly origin?: string
  readonly retainedBy?: { readonly mainView?: number }
}

/** 一个可手动推进的假世界：sessions + workspaces 两份快照。 */
function world(initial: { sessions: Row[]; archived?: string[]; pinned?: string[]; sessionIds: string[] }) {
  let sessions = [...initial.sessions]
  let archived = [...(initial.archived ?? [])]
  let pinned = [...(initial.pinned ?? [])]
  const opened: string[] = []
  const pinnedCalls: string[] = []
  const fallback = createArchiveFallback({
    readSessions: () => sessions,
    readWorkspaces: () => ({
      items: [{ workspaceId: 'w1', sessionIds: [...initial.sessionIds] }],
      archivedSessionIds: archived,
      pinnedSessionIds: pinned,
    }),
    openSession: (id) => { opened.push(id) },
    pinSession: (id) => { pinnedCalls.push(id) },
  })
  return {
    fallback, opened, pinnedCalls,
    set: (next: { sessions?: Row[]; archived?: string[]; pinned?: string[] }): void => {
      if (next.sessions !== undefined) sessions = next.sessions
      if (next.archived !== undefined) archived = next.archived
      if (next.pinned !== undefined) pinned = next.pinned
    },
    observe: () => fallback.observe(),
  }
}

const main = (id: string): Row => ({ id, retainedBy: { mainView: 1 } })
const idle = (id: string): Row => ({ id })

describe('archiveFallbackTarget（BUG-573）', () => {
  const sessions: SessionFact[] = [
    { id: 'm', mainView: 1, subagent: false, archived: true },
    { id: 'after', mainView: 0, subagent: false, archived: false },
    { id: 'before', mainView: 0, subagent: false, archived: false },
    { id: 'child', mainView: 0, subagent: true, archived: false },
  ]
  const workspace: WorkspaceFact = { workspaceId: 'w1', sessionIds: ['before', 'm', 'child', 'after'] }

  it('取归档会话之后的第一条可选会话（跳过子代理），到尾绕回', () => {
    expect(archiveFallbackTarget(sessions, workspace, 'm')).toBe('after')
  })

  it('归档会话不在工作区槽位 / 无工作区 ⇒ 不猜', () => {
    expect(archiveFallbackTarget(sessions, undefined, 'm')).toBeUndefined()
    expect(archiveFallbackTarget(sessions, { workspaceId: 'w1', sessionIds: ['m'] }, 'm')).toBeUndefined()
  })
})

describe('shouldRestoreSelection（BUG-573）', () => {
  it('主区空着，或仍停在本兜底选中的那条 ⇒ 恢复', () => {
    expect(shouldRestoreSelection({ mainEmpty: true, mainNow: undefined, autoSelected: 'n' })).toBe(true)
    expect(shouldRestoreSelection({ mainEmpty: false, mainNow: 'n', autoSelected: 'n' })).toBe(true)
  })

  it('用户自己另选了一条 ⇒ 不抢选中', () => {
    expect(shouldRestoreSelection({ mainEmpty: false, mainNow: 'user', autoSelected: 'n' })).toBe(false)
  })
})

describe('createArchiveFallback（BUG-573）', () => {
  it('归档当前会话 ⇒ 自动选中同工作区下一条；撤销 ⇒ 重新选中并恢复置顶', () => {
    const w = world({
      sessions: [main('m'), idle('n'), idle('x')],
      pinned: ['m'],
      sessionIds: ['m', 'n', 'x'],
    })
    w.observe() // 首拍只建立基线
    expect(w.opened).toEqual([])

    // 归档 m：主区清空，m 进入归档集，pin 被 Host 摘掉。
    w.set({ sessions: [idle('m'), idle('n'), idle('x')], archived: ['m'], pinned: [] })
    w.observe()
    expect(w.opened).toEqual(['n'])

    // 撤销：m 离开归档集，主区仍停在兜底选中的 n。
    w.set({ sessions: [idle('m'), main('n'), idle('x')], archived: [], pinned: [] })
    w.observe()
    expect(w.opened).toEqual(['n', 'm'])
    expect(w.pinnedCalls).toEqual(['m'])
  })

  it('归档的不是当前会话 ⇒ 不触发落点', () => {
    const w = world({ sessions: [main('m'), idle('n')], sessionIds: ['m', 'n'] })
    w.observe()
    w.set({ sessions: [main('m'), idle('n')], archived: ['n'], pinned: [] })
    w.observe()
    expect(w.opened).toEqual([])
  })

  it('撤销前用户自己另选了会话 ⇒ 不抢选中（只恢复置顶）', () => {
    const w = world({ sessions: [main('m'), idle('n'), idle('x')], pinned: ['m'], sessionIds: ['m', 'n', 'x'] })
    w.observe()
    w.set({ sessions: [idle('m'), idle('n'), idle('x')], archived: ['m'], pinned: [] })
    w.observe()
    expect(w.opened).toEqual(['n'])
    // 用户手动打开 x，然后撤销。
    w.set({ sessions: [idle('m'), idle('n'), main('x')], archived: [], pinned: [] })
    w.observe()
    expect(w.opened).toEqual(['n'])
    expect(w.pinnedCalls).toEqual(['m'])
  })

  it('撤销窗口外的归档不恢复选中（只保留 pin 记忆以外的动作）', () => {
    let now = 0
    const fallback = createArchiveFallback({
      readSessions: () => sessionsRef.current,
      readWorkspaces: () => ({ items: [{ workspaceId: 'w1', sessionIds: ['m', 'n'] }], archivedSessionIds: archivedRef.current, pinnedSessionIds: [] }),
      openSession: (id) => { opened.push(id) },
      pinSession: () => {},
      now: () => now,
    })
    const sessionsRef = { current: [main('m'), idle('n')] as Row[] }
    const archivedRef = { current: [] as string[] }
    const opened: string[] = []
    fallback.observe()
    sessionsRef.current = [idle('m'), idle('n')]
    archivedRef.current = ['m']
    fallback.observe()
    expect(opened).toEqual(['n'])
    now = 6 * 60 * 1000
    sessionsRef.current = [main('m'), idle('n')]
    archivedRef.current = []
    fallback.observe()
    expect(opened).toEqual(['n'])
  })

  // 负例留证 2026-12-07：BUG-620 —— createArchiveFallback 与 archiveFallbackTarget 未排除 CSS 隐藏的培养工坊会话 ⇒ 归档最后一个可见会话时把 [培养工坊] 带入主视图；
  // 接入 isHiddenSession 后绿。BUG-620
  it('BUG-620：归档当前可见会话时跳过隐藏的培养工坊会话而不带入主视图', () => {
    const sessionsRef = {
      current: [
        main('m'),
        idle('ws-1'),
      ] as Row[],
    }
    const archivedRef = { current: [] as string[] }
    const opened: string[] = []
    const fallback = createArchiveFallback({
      readSessions: () => sessionsRef.current,
      readWorkspaces: () => ({
        items: [{ workspaceId: 'w1', sessionIds: ['m', 'ws-1'] }],
        archivedSessionIds: archivedRef.current,
        pinnedSessionIds: [],
      }),
      isHiddenSession: row => row.id === 'ws-1',
      openSession: (id) => { opened.push(id) },
      pinSession: () => {},
    })
    fallback.observe()
    sessionsRef.current = [idle('m'), idle('ws-1')]
    archivedRef.current = ['m']
    fallback.observe()
    expect(opened).toEqual([])
  })
})

// 负例留证 2026-12-14：BUG-690 —— 把 parentId 非空的普通分叉根会话当 subagent 排除、或撤销时间戳只覆盖
// 「当前会话归档」时，下面两条断言红；按 origin 判据 + 全部 newlyArchived 记时间戳后绿。
describe('分叉根会话与撤销窗口（BUG-690）', () => {
  it('只剩分叉根会话时可回落；非当前置顶会话撤销恢复 pin', () => {
    const fork = { id: 'fork-1', parentId: 'root-1' } as const
    const w = world({
      sessions: [main('root-1'), fork, idle('pinned-idle')],
      pinned: ['pinned-idle'],
      sessionIds: ['root-1', 'fork-1', 'pinned-idle'],
    })
    w.observe()
    // 归档当前会话：分叉根会话必须被选为回落目标（旧实现会排除它）
    w.set({ sessions: [idle('root-1'), fork, idle('pinned-idle')], archived: ['root-1'] })
    w.observe()
    expect(w.opened).toContain('fork-1')

    // 归档非当前但已置顶的会话，随后窗口内撤销 → 恢复 pin
    w.set({ archived: ['root-1', 'pinned-idle'], pinned: [] })
    w.observe()
    w.set({ archived: ['root-1'], pinned: ['pinned-idle'] })
    w.observe()
    expect(w.pinnedCalls).toContain('pinned-idle')
  })
})
