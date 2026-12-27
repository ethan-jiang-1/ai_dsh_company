// @vitest-environment happy-dom
/** useCompanyData 订阅生命周期（2026-10-21 六维度 Phase C3 补强：此前 hook 无窄 spec，
 * 只有面板文案级断言）。判据面：stream 开关订阅、历史帧播种 + 50 条封顶 + 最新在前、
 * 卸载/换 Lead 中止旧流、流错误 fail-loud、名册迟到把动态里裸 id 换成员名。
 * 手法：happy-dom + createRoot + 可控 follow 通道（async generator 通道，push 即唤醒）；
 * useProjection / useSessions 用稳定常量函数替身（数据边界，非 mock 白名单面——真 hook 全跑）。 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import {
  useCompanyData,
  type CompanyData,
  type CompanyDataInjected,
  type SessionsStoreLike,
  type UseSessions,
} from '../../../packages/company-pack/src/client/contract/use-company-data.ts'
import type { TeamEventLike, TeamStreamFrame, TeamViewLike } from '../../../packages/company-pack/src/lib/presence/presence.ts'
import { useWorkspaceText } from '../../../packages/company-pack/src/client/contract/workspace-text.ts'
import type { UseProjection } from '@deepseek-ai/dsh-api-session-controller/client'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** 事件夹具（形状 = lib/presence 的 TeamEventLike）。 */
const memberActive = (id: string, time: number): TeamEventLike =>
  ({ type: 'team/member', time, data: { teamId: 't-1', member: { id, name: id, phase: 'active' } } })
const messageTo = (targetId: string, text: string, time: number): TeamEventLike =>
  ({
    type: 'team/message/queued', time,
    data: {
      teamId: 't-1',
      message: { id: `msg-${String(time)}`, senderId: 'lead', senderName: '', targetId, content: [{ type: 'text', text }] },
    },
  })

const teamView: TeamViewLike = {
  members: [{ id: 'm-1', name: 'vp-eng', role: 'teammate', phase: 'active' }],
  tasks: [{ id: 'T1', subject: '出评审意见', status: 'in_progress', ownerName: 'vp-eng', revision: 1, blockedBy: [], ready: true }],
}

/** 可控流通道：initial 立即可读，push() 唤醒挂起的迭代；记录 AbortSignal 供断言。 */
function channel(initial: readonly TeamStreamFrame[] = []) {
  const queue: TeamStreamFrame[] = [...initial]
  const api = {
    signal: undefined as AbortSignal | undefined,
    push(frame: TeamStreamFrame): void { queue.push(frame); wake?.() },
  }
  let wake: (() => void) | undefined
  const follow = async function* (_sessionId: SessionId, signal: AbortSignal): AsyncGenerator<TeamStreamFrame> {
    api.signal = signal
    while (!signal.aborted) {
      if (queue.length > 0) { yield queue.shift()!; continue }
      await new Promise<void>((resolve) => { wake = resolve }).then(() => { wake = undefined })
    }
  }
  return { api, follow }
}

/** 流完后抛错的 follow（错误档：fail-loud 不静默）。 */
async function* failingFollow(_sessionId: SessionId, _signal: AbortSignal): AsyncGenerator<TeamStreamFrame> {
  yield { kind: 'history', events: [memberActive('m-1', 1)] }
  throw new Error('boom')
}

const useProjection: UseProjection = (key: string) =>
  key === 'tokenUsage'
    ? { uncachedInputTokens: 1_000, outputTokens: 1_000 }
    : { turns: 3, steps: 9, llmMs: 8_000, toolMs: 2_000 }

/** 挂载柄：props 可换（sessionId / store / injected / stream），snapshots 收每次渲染的 CompanyData。 */
function mountHarness(initial: {
  sessionId: SessionId
  store: SessionsStoreLike
  injected: CompanyDataInjected
  stream: boolean
}) {
  const snapshots: CompanyData[] = []
  const state = { ...initial }
  const useSessions: UseSessions = <T>(selector: (s: SessionsStoreLike) => T) => selector(state.store)
  function Harness(): ReactElement {
    const data = useCompanyData(state.injected, state.sessionId, useProjection, useSessions, { stream: state.stream })
    snapshots.push(data)
    return createElement('div', null, (data.activity[0]?.text ?? '') + (data.streamError ?? ''))
  }
  const container = document.createElement('div')
  const root: Root = createRoot(container)
  const rerender = async (next: Partial<typeof state>) => {
    Object.assign(state, next)
    await act(async () => {
      root.render(createElement(Harness))
      // 宏任务边界：让 follow 通道的微任务链（generator 唤醒 → setState → 再挂起）在 act 内结算。
      await new Promise(resolve => setTimeout(resolve, 0))
    })
  }
  const unmount = () => { act(() => { root.unmount() }) }
  const last = (): CompanyData => snapshots[snapshots.length - 1]!
  return { snapshots, rerender, unmount, last, state }
}

const injectedOf = (follow: CompanyDataInjected['follow']): CompanyDataInjected =>
  ({ leadOf: id => id, follow })

describe('useCompanyData 订阅生命周期', () => {
  it('stream:false 不订阅事件流（follow 零调用）；team 投影照折四个读模型', async () => {
    let followCalls = 0
    const follow = async function* (): AsyncGenerator<TeamStreamFrame> { followCalls++; yield* [] }
    const store: SessionsStoreLike = { projectionsBySession: { 's-1': { values: { agentTeam: teamView } } } }
    const h = mountHarness({ sessionId: SessionId('s-1'), store, injected: injectedOf(follow as CompanyDataInjected['follow']), stream: false })
    await h.rerender({})
    expect(followCalls, '不订阅面板不得拉流').toBe(0)
    expect(h.last().streamError).toBeNull()
    expect(h.last().tasks[0]?.subject).toBe('出评审意见')
    expect(h.last().rows, 'rowsFromTeamView：成员一行、带在办任务').toEqual([
      expect.objectContaining({ id: 'm-1', displayName: 'VP-Eng', currentTasks: ['出评审意见'] }),
    ])
    expect(h.last().summary.turns).toBe(3)
    h.unmount()
  })

  it('stream:true 历史帧立即播种动态；实时帧追加且最新在前', async () => {
    const ch = channel([
      { kind: 'history', events: [memberActive('m-1', 1), messageTo('m-1', '第一稿', 2)] },
    ])
    const store: SessionsStoreLike = { projectionsBySession: {} }
    const h = mountHarness({ sessionId: SessionId('s-1'), store, injected: injectedOf(ch.follow), stream: true })
    await h.rerender({})
    expect(h.last().activity).toHaveLength(2)
    expect(h.last().activity[0]?.text, '最新在前（reverse）').toContain('第一稿')
    await act(async () => { ch.api.push({ kind: 'event', event: messageTo('m-1', '第二稿', 3) }); await new Promise(r => setTimeout(r, 0)) })
    expect(h.last().activity).toHaveLength(3)
    expect(h.last().activity[0]?.text).toContain('第二稿')
    h.unmount()
  })

  it('动态封顶 50 条（MAX_ACTIVITY），旧条目让位', async () => {
    const events = Array.from({ length: 55 }, (_, i) => memberActive(`m-${String(i)}`, i + 1))
    const ch = channel([{ kind: 'history', events }])
    const store: SessionsStoreLike = { projectionsBySession: {} }
    const h = mountHarness({ sessionId: SessionId('s-1'), store, injected: injectedOf(ch.follow), stream: true })
    await h.rerender({})
    expect(h.last().activity).toHaveLength(50)
    expect(h.last().activityCapped).toBe(5)
    expect(h.last().activity[0]?.text, '最新一条还在').toContain('m-54')
    h.unmount()
  })

  it('流错误 fail-loud 落 streamError，team 读模型不受牵连', async () => {
    const store: SessionsStoreLike = { projectionsBySession: { 's-1': { values: { agentTeam: teamView } } } }
    const h = mountHarness({ sessionId: SessionId('s-1'), store, injected: injectedOf(failingFollow as CompanyDataInjected['follow']), stream: true })
    await h.rerender({})
    expect(h.last().streamError).toBe('boom')
    expect(h.last().tasks[0]?.subject, '任务板仍由投影维持').toBe('出评审意见')
    h.unmount()
  })

  it('流抛出非 Error 字符串时同样 fail-loud 落 streamError', async () => {
    async function* throwingStringFollow(_sessionId: SessionId, _signal: AbortSignal): AsyncGenerator<TeamStreamFrame> {
      yield { kind: 'history', events: [memberActive('m-1', 1)] }
      throw 'plain-stream-error'
    }
    const store: SessionsStoreLike = { projectionsBySession: {} }
    const h = mountHarness({
      sessionId: SessionId('s-str'),
      store,
      injected: injectedOf(throwingStringFollow as CompanyDataInjected['follow']),
      stream: true,
    })
    await h.rerender({})
    expect(h.last().streamError).toBe('plain-stream-error')
    h.unmount()
  })

  it('换 Lead 会话重订旧流（旧 signal 中止、活动重置）；卸载也中止', async () => {
    const chA = channel([{ kind: 'history', events: [memberActive('m-1', 1)] }])
    const chB = channel([{ kind: 'history', events: [messageTo('m-2', '新会话历史', 2)] }])
    // 包装器必须**调用**底层 follow 返回生成器（返回函数本身会让 for-await 立刻 TypeError 被吞进 streamError）。
    const followOf = (id: SessionId, signal: AbortSignal) => (id === 's-2' ? chB.follow : chA.follow)(id, signal)
    const store: SessionsStoreLike = { projectionsBySession: {} }
    const h = mountHarness({ sessionId: SessionId('s-1'), store, injected: injectedOf(followOf as CompanyDataInjected['follow']), stream: true })
    await h.rerender({})
    expect(h.last().activity[0]?.text).toContain('上线')
    await h.rerender({ sessionId: SessionId('s-2') })
    expect(chA.api.signal?.aborted, '旧流必须被中止').toBe(true)
    expect(chB.api.signal).toBeDefined()
    expect(h.last().activity[0]?.text, '活动随新会话重置为新历史').toContain('新会话历史')
    h.unmount()
    expect(chB.api.signal?.aborted, '卸载必须中止当前流').toBe(true)
  })

  it('名册迟到：投影到达后动态里裸 id 换成成员名（不重拉流）', async () => {
    const ch = channel([{ kind: 'history', events: [messageTo('m-9', '给谁的话', 1)] }])
    let store: SessionsStoreLike = { projectionsBySession: {} }
    const h = mountHarness({ sessionId: SessionId('s-1'), store, injected: injectedOf(ch.follow), stream: true })
    await h.rerender({})
    expect(h.last().activity[0]?.text, '名册缺席时裸 id 原样').toContain('m-9')
    store = { projectionsBySession: { 's-1': { values: { agentTeam: { ...teamView, members: [...(teamView.members ?? []), { id: 'm-9', name: 'vp-sales', role: 'teammate', phase: 'active' }] } } } } }
    await h.rerender({ store })
    expect(h.last().activity[0]?.text, '名册到达后换显示名').toContain('VP-Sales')
    h.unmount()
  })

  it('卸载后流再吐帧直接退场（controller.signal.aborted 中止后续迭代）', async () => {
    let release!: () => void
    let continuedAfterAbort = false
    const gate = new Promise<void>((resolve) => { release = resolve })
    const lateFollow: CompanyDataInjected['follow'] = async function* () {
      await gate
      yield { kind: 'history', events: [memberActive('m-1', 1)] }
      continuedAfterAbort = true
      yield { kind: 'event', event: messageTo('m-1', '不应再读', 2) }
    }
    const store: SessionsStoreLike = { projectionsBySession: {} }
    const h = mountHarness({ sessionId: SessionId('s-1'), store, injected: injectedOf(lateFollow), stream: true })
    await h.rerender({})
    h.unmount()
    release()
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(continuedAfterAbort).toBe(false)
    expect(h.last().activity).toHaveLength(0)
  })

  it('DSH 0.2.2：agentTeam 无 members 时从 subagentCatalog v3 + byId 合成在场席位与任务名册（且不泄漏 agent-1）', async () => {
    const ch = channel()
    const store: SessionsStoreLike = {
      projectionsBySession: {
        'lead-022': {
          values: {
            agentTeam: {
              enabled: true,
              tasks: [
                { id: 'task-1', subject: '评估架构边界', status: 'in_progress', ownerId: 'kid-eng', ownerName: 'vp-eng-q3', revision: 1, blockedBy: [], ready: false },
                { id: 'task-2', subject: '核毛利底线', status: 'in_progress', ownerId: 'kid-cfo', ownerName: 'agent-1', revision: 1, blockedBy: [], ready: false },
              ],
            },
            subagentCatalog: [
              { id: 'kid-eng', name: 'vp-eng-q3', mode: 'continuable', label: 'VP-Eng' },
              { id: 'kid-cfo', name: 'agent-1', mode: 'continuable', label: 'CFO' },
            ],
          },
        },
      },
      byId: {
        'lead-022': { running: false, projectionValues: { agentPreset: 'ceo' } },
        'kid-eng': { running: true, projectionValues: { agentPreset: 'vp-eng' } },
        'kid-cfo': { running: false, projectionValues: { agentPreset: 'cfo' } },
      },
    }
    const h = mountHarness({ sessionId: SessionId('lead-022'), store, injected: injectedOf(ch.follow), stream: false })
    await h.rerender({})
    expect(h.last().rows).toEqual([
      expect.objectContaining({ id: 'lead-022', role: 'lead', displayName: 'CEO' }),
      expect.objectContaining({ id: 'kid-eng', role: 'teammate', name: 'vp-eng-q3', displayName: 'VP-Eng', status: 'running', currentTasks: ['评估架构边界'] }),
      expect.objectContaining({ id: 'kid-cfo', role: 'teammate', name: 'agent-1', displayName: 'CFO', status: 'idle', currentTasks: ['核毛利底线'] }),
    ])
    expect(h.last().tasks.find(t => t.id === 'task-1')?.ownerName).toBe('vp-eng-q3')
    expect(h.last().tasks.find(t => t.id === 'task-2')?.ownerName).toBe('CFO')
    h.unmount()
  })

  // 负例留证 2026-12-07：BUG-582 —— useCompanyData 仅读 projectionsBySession[lead].values.agentTeam 未回退
  // byId[lead].projectionValues.agentTeam ⇒ Lead 未打开或仅含 summary 投影时任务与成员全空；本用例红；补齐 byId 回退后绿。
  it('BUG-582：projectionsBySession 缺席时从 byId[lead].projectionValues.agentTeam 还原团队任务与成员', async () => {
    const ch = channel([])
    const store: SessionsStoreLike = {
      projectionsBySession: {},
      byId: {
        'lead-byid': {
          running: false,
          projectionValues: {
            agentPreset: 'ceo',
            agentTeam: {
              enabled: true,
              tasks: [
                { id: 't-byid', subject: '从 summary 恢复的任务', status: 'in_progress', ownerId: 'kid-1', ownerName: 'cfo', revision: 1, blockedBy: [], ready: true },
              ],
            },
            subagentCatalog: [{ id: 'kid-1', name: 'cfo', mode: 'continuable', label: 'CFO' }],
          },
        },
        'kid-1': { running: false, projectionValues: { agentPreset: 'cfo' } },
      },
    }
    const h = mountHarness({ sessionId: SessionId('lead-byid'), store, injected: injectedOf(ch.follow), stream: false })
    await h.rerender({})
    expect(h.last().tasks).toHaveLength(1)
    expect(h.last().tasks[0]?.subject).toBe('从 summary 恢复的任务')
    h.unmount()
  })

  // 负例留证 2026-12-07：BUG-624 —— useWorkspaceText 同会话并发读（慢首次读与 visibilitychange 快读）缺少 loadSeq 序号守卫 ⇒ 慢响应晚到覆写较新结果红；加 loadSeq 后绿。BUG-624
  it('BUG-624：useWorkspaceText 丢弃并发乱序先发后至的旧读盘响应', async () => {
    let resolveSlow!: (v: { ok: true; text: string; eof: true }) => void
    let resolveFast!: (v: { ok: true; text: string; eof: true }) => void
    let callCount = 0
    const load = (): Promise<{ ok: true; text: string; eof: true }> => {
      callCount += 1
      if (callCount === 1) return new Promise((r) => { resolveSlow = r })
      return new Promise((r) => { resolveFast = r })
    }
    let latestState: ReturnType<typeof useWorkspaceText>['state'] = { status: 'loading' }
    function Probe(): ReactElement | null {
      latestState = useWorkspaceText(load, 's-seq' as SessionId, { refreshMs: 60_000 }).state
      return null
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(Probe))
    })
    // Simulate visibilitychange triggering faster second read while first read is in-flight
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(callCount).toBeGreaterThanOrEqual(2)
    await act(async () => {
      resolveFast({ ok: true, text: 'FRESH_V2', eof: true })
      await Promise.resolve()
    })
    expect(latestState).toEqual({ status: 'ready', text: 'FRESH_V2', truncated: false })

    await act(async () => {
      resolveSlow({ ok: true, text: 'STALE_V1', eof: true })
      await Promise.resolve()
    })
    expect(latestState).toEqual({ status: 'ready', text: 'FRESH_V2', truncated: false })

    await act(async () => { root.unmount() })
    host.remove()
  })
})

// 负例留证 2026-12-27：useCompanyData 的 streamWindow 不带会话归属 → 切 A→B 的首帧把 A 的 OLD-TASK 并进 B tasks，BUG-1243 用例红；带 sessionId 后绿。BUG-1243
describe('B5 · useCompanyData 流窗口会话归属（BUG-1243）', () => {
  it('BUG-1243：切换会话首帧不混入旧会话的 stream 事件任务', async () => {
    const oldTaskEvent: TeamEventLike = {
      type: 'team/task', time: 1,
      data: { teamId: 's-a', task: { id: 'OLD-TASK', revision: 1, subject: 'OLD SESSION TASK', status: 'pending' } },
    }
    const chA = channel([{ kind: 'history', events: [oldTaskEvent] }])
    const chB = channel([])
    const follow = async function* (sid: SessionId, signal: AbortSignal): AsyncIterable<TeamStreamFrame> {
      if (sid === 's-a') yield* chA.follow(sid, signal)
      else yield* chB.follow(sid, signal)
    }
    const store: SessionsStoreLike = {
      projectionsBySession: {
        's-a': { values: { agentTeam: { members: [], tasks: [] } } },
        's-b': { values: { agentTeam: { members: [], tasks: [
          { id: 'NEW-TASK', subject: 'NEW SESSION TASK', status: 'pending', ownerName: 'lead', revision: 1, blockedBy: [], ready: true },
        ] } } },
      },
    }
    const h = mountHarness({
      sessionId: SessionId('s-a'), store, injected: injectedOf(follow), stream: true,
    })
    try {
      await h.rerender({})
      await h.rerender({})
      expect(h.last().tasks.some(task => task.id === 'OLD-TASK')).toBe(true)
      const before = h.snapshots.length
      await h.rerender({ sessionId: SessionId('s-b') })
      const after = h.snapshots.slice(before)
      expect(after.length).toBeGreaterThan(0)
      expect(after.every(snap => !snap.tasks.some(task => task.id === 'OLD-TASK'))).toBe(true)
      expect(h.last().tasks.map(task => task.id)).toContain('NEW-TASK')
    } finally {
      h.unmount()
    }
  })
})

// 负例留证 2026-12-27：streamError 是裸 state → 切会话首帧仍带上一会话的 boom-A，BUG-1243 盲审用例红；带 sessionId 归属后绿。BUG-1243
describe('B5 · useCompanyData streamError 会话归属（BUG-1243 盲审）', () => {
  it('BUG-1243 盲审：切会话首帧不带上一会话的 streamError', async () => {
    const chB = channel([])
    const follow = async function* (sid: SessionId, signal: AbortSignal): AsyncIterable<TeamStreamFrame> {
      if (sid === 's-err-a') {
        yield { kind: 'history', events: [] }
        throw new Error('boom-A')
      }
      yield* chB.follow(sid, signal)
    }
    const store: SessionsStoreLike = {
      projectionsBySession: {
        's-err-a': { values: { agentTeam: { members: [], tasks: [] } } },
        's-err-b': { values: { agentTeam: { members: [], tasks: [] } } },
      },
    }
    const h = mountHarness({ sessionId: SessionId('s-err-a'), store, injected: injectedOf(follow), stream: true })
    try {
      await h.rerender({})
      await h.rerender({})
      expect(h.last().streamError).toContain('boom-A')
      const before = h.snapshots.length
      await h.rerender({ sessionId: SessionId('s-err-b') })
      const after = h.snapshots.slice(before)
      expect(after.length).toBeGreaterThan(0)
      expect(after.every(snap => snap.streamError === null)).toBe(true)
    } finally {
      h.unmount()
    }
  })
})
