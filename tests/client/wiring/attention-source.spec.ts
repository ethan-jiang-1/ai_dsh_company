// @vitest-environment happy-dom
// 负例留证 2026-11-27：若 registerWaveS1Ux 仍只打包活体 attention.snapshot() 而不接入 createMergedAttentionObservable 跨会话历史重建 ⇒ 刷新页面且
// attentionRegistry 为空时待办角标计数=0，本 spec 红；接入后绿。BUG-404
// 负例留证 2026-12-04：createMergedAttentionObservable 不接入 workspacesList archivedSessionIds ⇒ 已归档会话的挂起审批/问询仍污染合并流，BUG-438 用例红；排除后绿。BUG-438
/** `attention-source` 单测：合并活体 + 跨会话历史重建待办源（BUG-404）。 */
import { describe, expect, it, vi } from 'vitest'
import type { SessionPage } from '@deepseek-ai/dsh-api-session-controller/types'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import {
  attentionItemCwdOf,
  createMergedAttentionObservable,
  createSwitchableAttentionObservable,
  type SessionsSnapshotLike,
  type WorkspacesListObservableLike,
} from '../../../packages/company-pack/src/client/contract/attention-source.ts'
import type { SessionPageFace } from '../../../packages/company-pack/src/client/contract/attention-history.ts'

function createStubSessionsList(initial: SessionsSnapshotLike) {
  let snapshot = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => snapshot,
    subscribe: (fn: () => void) => {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    setSnapshot(next: SessionsSnapshotLike) {
      snapshot = next
      for (const fn of Array.from(listeners)) fn()
    },
  }
}

const okPage = (records: Array<{ event: Record<string, unknown> }>): { ok: true; value: SessionPage } => ({
  ok: true,
  value: { records, hasMore: false } as unknown as SessionPage,
})

describe('createMergedAttentionObservable（BUG-404）', () => {
  it('owner 不打开值班会话也能从 duty- 会话历史看到 pending userQuestions', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        ceo: { id: 'ceo', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 } },
        duty: { id: 'duty-abc-g1', cwd: '/ws/duty', updatedAt: 30 },
      },
    })
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const sid = (req.address as { sessionId: string }).sessionId
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 5, time: 100 } }])
      if (sid === 'duty-abc-g1') {
        return okPage([
          {
            event: {
              seq: 1, type: 'tool/call', time: 100,
              data: { name: 'ask_user_question', callId: 'ask-1', arguments: JSON.stringify({ questions: [{ id: 'q', question: 'Approve?' }] }) },
            },
          },
          {
            event: {
              seq: 2, type: 'tool/result', time: 101,
              data: { message: { toolCallId: 'ask-1', content: [{ type: 'text', text: JSON.stringify({ pending: true }) }] } },
            },
          },
          { event: { seq: 3, type: 'turn/end', time: 102, data: { reason: { kind: 'completed' } } } },
        ])
      }
      return okPage([])
    })
    const handle = createMergedAttentionObservable({
      attention, sessionsList, pageHistory, refreshMs: 0,
    })
    const off = handle.observable.subscribe(() => {})
    try {
      await vi.waitFor(() => {
        expect(handle.observable.getSnapshot()).toEqual([
          expect.objectContaining({ kind: 'question', jumpTo: 'duty-abc-g1', id: 'ask-1' }),
        ])
      }, { timeout: 5000 })
    } finally {
      off()
      handle.dispose()
    }
  })

  it('合并同工作区兄弟会话的未决 approval/asked，并过滤 completion 与重复 live 项', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        ceo: { id: 'ceo', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 } },
        cfo: { id: 'cfo', cwd: '/ws/company', updatedAt: 10 },
        otherWs: { id: 'otherWs', cwd: '/ws/other', updatedAt: 30 },
      },
    })

    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const sid = (req.address as { sessionId: string }).sessionId
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) {
        return okPage([{ event: { seq: 5, time: 100 } }])
      }
      if (sid === 'cfo') {
        return okPage([
          { event: { seq: 1, type: 'approval/asked', time: 100, data: { id: 'apr-hist-1', toolName: 'request_signoff', reason: '红线测试待办' } } },
        ])
      }
      if (sid === 'ceo') {
        return okPage([
          { event: { seq: 2, type: 'tool/call', time: 90, data: { name: 'present', arguments: { label: 'done' } } } },
        ])
      }
      return okPage([])
    })

    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      pageHistory,
      refreshMs: 0,
    })

    const updates: number[] = []
    const off = handle.observable.subscribe(() => {
      updates.push(handle.observable.getSnapshot().length)
    })

    await vi.waitFor(() => { expect(handle.observable.getSnapshot()).toHaveLength(1) }, { timeout: 5000 })
    const initial = handle.observable.getSnapshot()
    expect(initial).toHaveLength(1)
    expect(initial[0]).toMatchObject({ kind: 'approval', id: 'apr-hist-1', jumpTo: 'cfo' })
    expect(handle.boundary()).toMatchObject({
      candidatesCapped: 0,
      candidatesTotal: 1,
      asksCapped: 0,
      failed: 0,
      window: 'none',
    })

    // Live item with same jumpTo+id deduplicates cleanly; second live item increments count
    const releaseDup = attention.begin({
      kind: 'approval',
      sessionId: 'cfo',
      id: 'apr-hist-1',
      what: '红线测试待办',
      since: 101,
    })
    expect(handle.observable.getSnapshot()).toHaveLength(1)

    const releaseLive = attention.begin({
      kind: 'question',
      sessionId: 'ceo',
      id: 'q-live-2',
      what: 'Confirm release?',
      since: 102,
    })
    expect(handle.observable.getSnapshot()).toHaveLength(2)

    releaseLive()
    releaseDup()
    expect(handle.observable.getSnapshot()).toHaveLength(1)

    // refresh & dispose cleanup
    handle.refresh()
    sessionsList.setSnapshot({ byId: {} })
    await vi.waitFor(() => { expect(handle.observable.getSnapshot()).toHaveLength(0) }, { timeout: 5000 })

    off()
    handle.dispose()
    handle.dispose()
    expect(updates.length).toBeGreaterThan(0)
  })

  it('pageHistory 缺席或抛错时降级保留活体快照且不抛错', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: { ceo: { id: 'ceo', cwd: '/ws/company', updatedAt: 10 } },
    })
    let pageHistoryErrorCalls = 0
    const failingPage: SessionPageFace = async () => { pageHistoryErrorCalls += 1; throw new Error('network down') }
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      pageHistory: failingPage,
      refreshMs: 0,
    })
    const off = handle.observable.subscribe(() => {})
    try {
      attention.begin({ kind: 'question', sessionId: 'ceo', id: 'q-1', what: 'hi', since: 1 })
      await vi.waitFor(() => { expect(pageHistoryErrorCalls).toBeGreaterThan(0) }, { timeout: 5000 })
      expect(handle.observable.getSnapshot()).toHaveLength(1)
    } finally {
      off()
      handle.dispose()
    }
  })

  it('兄弟会话 companySessionPulse.revision 推进时立即触发重扫，且页面隐藏时跳过后台定时轮询（W4）', async () => {
    vi.useFakeTimers()
    const origVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    let visibility: DocumentVisibilityState = 'hidden'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
    try {
      const attention = createAttentionRegistry()
      const sessionsList = createStubSessionsList({
        byId: {
          ceo: { id: 'ceo', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 } },
          cfo: {
            id: 'cfo',
            cwd: '/ws/company',
            updatedAt: 10,
            projectionValues: { companySessionPulse: { revision: 1 } },
          },
        },
      })
      const pageHistory: SessionPageFace = vi.fn(async () => okPage([]))
      const handle = createMergedAttentionObservable({
        attention,
        sessionsList,
        pageHistory,
        refreshMs: 15_000,
      })
      const off = handle.observable.subscribe(() => {})
      await vi.advanceTimersByTimeAsync(0)
      const callsAfterInit = (pageHistory as ReturnType<typeof vi.fn>).mock.calls.length
      expect(callsAfterInit).toBeGreaterThan(0)

      // Hidden tab: 30s passes with ZERO blind background scans
      await vi.advanceTimersByTimeAsync(35_000)
      expect((pageHistory as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsAfterInit)

      // Projection revision advances on sibling session → immediate reactive re-scan
      sessionsList.setSnapshot({
        byId: {
          ceo: { id: 'ceo', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 } },
          cfo: {
            id: 'cfo',
            cwd: '/ws/company',
            updatedAt: 10,
            projectionValues: { companySessionPulse: { revision: 2 } },
          },
        },
      })
      await vi.advanceTimersByTimeAsync(0)
      const callsAfterPulse = (pageHistory as ReturnType<typeof vi.fn>).mock.calls.length
      expect(callsAfterPulse).toBeGreaterThan(callsAfterInit)

      // Returning to visible triggers catch-up scan
      visibility = 'visible'
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
      expect((pageHistory as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(callsAfterPulse)

      off()
      handle.dispose()
    } finally {
      if (origVisibility !== undefined) Object.defineProperty(document, 'visibilityState', origVisibility)
      else delete (document as unknown as { visibilityState?: unknown }).visibilityState
      vi.useRealTimers()
    }
  })

  it('BUG-438：workspacesList 报告已归档会话时，从活体与跨会话历史扫描中一并排除', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        ceo: { id: 'ceo', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 } },
        cfoArch: { id: 'cfoArch', cwd: '/ws/company', updatedAt: 15 },
        stdSibling: { id: 'stdSibling', cwd: '/ws/company', updatedAt: 18, projectionValues: { agentPreset: 'standard' } },
      },
    })
    let archivedSnapshot: { readonly archivedSessionIds: readonly string[] } = { archivedSessionIds: ['cfoArch'] }
    const wsListeners = new Set<() => void>()
    const workspacesList = {
      getSnapshot: () => archivedSnapshot,
      subscribe: (fn: () => void) => {
        wsListeners.add(fn)
        return () => { wsListeners.delete(fn) }
      },
    }
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const sid = (req.address as { sessionId: string }).sessionId
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 1, time: 10 } }])
      if (sid === 'cfoArch') {
        return okPage([{ event: { seq: 1, type: 'approval/asked', time: 10, data: { id: 'apr-arch', toolName: 'request_signoff', reason: 'stale' } } }])
      }
      return okPage([])
    })
    const releaseLive = attention.begin({ kind: 'question', sessionId: 'cfoArch', id: 'q-arch', what: 'should be filtered', since: 11 })
    const releaseStdLive = attention.begin({ kind: 'approval', sessionId: 'stdSibling', id: 'apr-std', what: 'std leak', since: 12 })
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      workspacesList,
      pageHistory,
      refreshMs: 0,
    })
    const off = handle.observable.subscribe(() => {})
    await vi.waitFor(() => {
      const scannedSids = (pageHistory as ReturnType<typeof vi.fn>).mock.calls
        .map(c => (c[0] as { address: { sessionId: string } }).address.sessionId)
      expect(scannedSids).not.toContain('cfoArch')
      expect(scannedSids).not.toContain('stdSibling')
    }, { timeout: 5000 })
    await Promise.resolve()
    expect(handle.observable.getSnapshot()).toEqual([])

    archivedSnapshot = { archivedSessionIds: [] }
    for (const fn of Array.from(wsListeners)) fn()
    await vi.waitFor(() => {
      expect(handle.observable.getSnapshot().map(i => i.id)).toEqual(['q-arch', 'apr-arch'])
    }, { timeout: 5000 })

    off()
    releaseStdLive()
    releaseLive()
    handle.dispose()
  })

  // 负例留证 2026-12-05：BUG-563 —— 归档只记父会话 id 且活体待办不按工作区收口 ⇒ 已归档父会话下的子代理与异盘工作区待办泄进合并角标；本用例红；沿父链展开 archivedSet 并按 base cwd 过滤后绿。
  it('BUG-563：已归档父会话的子代理与异盘工作区实时待办不进合并角标', () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        'ceo-a': { id: 'ceo-a', cwd: '/ws-a', projectionValues: { agentPreset: 'ceo' }, retainedBy: { mainView: 1 } },
        'ceo-arch': { id: 'ceo-arch', cwd: '/ws-a', projectionValues: { agentPreset: 'ceo' } },
        'sub-arch': { id: 'sub-arch', parentId: 'ceo-arch', origin: 'subagent', projectionValues: { agentPreset: 'vp-eng' } },
        'ceo-b': { id: 'ceo-b', cwd: '/ws-b', projectionValues: { agentPreset: 'ceo' } },
      },
    })
    const workspacesList = {
      getSnapshot: () => ({ archivedSessionIds: ['ceo-arch'] }),
      subscribe: () => () => {},
    }
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      workspacesList,
      pageHistory: vi.fn(async () => okPage([])),
    })
    try {
      attention.begin({ kind: 'question', sessionId: 'sub-arch', id: 'q-arch-sub', what: 'Archived parent subagent', since: 1 })
      attention.begin({ kind: 'approval', sessionId: 'ceo-b', cwd: '/ws-b', id: 'apr-ws-b', what: 'Workspace B approval', since: 1 })
      attention.begin({ kind: 'approval', sessionId: 'ceo-a', id: 'apr-a', what: 'Same workspace', since: 1 })
      expect(handle.observable.getSnapshot().map(i => i.id)).toEqual(['apr-a'])
    } finally {
      handle.dispose()
    }
  })

  // 负例留证 2026-12-04：若 createMergedAttentionObservable 在仅含 live attention 或 ids 变空（historical 已空）
  // 且 preset 仅经 projectionsBySession 更新为 standard 时不立刻重算 ⇒ 角标保留脏条目且无订阅通知，BUG-455 红；同步重算后绿。BUG-455
  it('BUG-455：实时经 projectionsBySession 切到 standard 且无历史待办时立刻清空合并流并通知订阅者', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        s1: { id: 's1', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 } },
      },
      projectionsBySession: {
        s1: { values: { agentPreset: 'ceo' } },
      },
    })

    const pageHistory: SessionPageFace = vi.fn(async () => okPage([]))
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      pageHistory,
      refreshMs: 0,
    })

    const switchable = createSwitchableAttentionObservable({
      getSnapshot: () => [],
      subscribe: () => () => {},
    })
    const detach = switchable.attach({
      getSnapshot: () => handle.observable.getSnapshot(),
      subscribe: fn => handle.observable.subscribe(fn),
    })

    const observedLengths: number[] = []
    const off = switchable.subscribe(() => {
      observedLengths.push(switchable.getSnapshot().length)
    })

    const releaseLive = attention.begin({
      kind: 'question',
      sessionId: 's1',
      id: 'q-live-std',
      what: '等待决策',
      since: 100,
    })
    await vi.waitFor(() => {
      expect(handle.observable.getSnapshot().map(i => i.id)).toEqual(['q-live-std'])
    }, { timeout: 5000 })
    expect(switchable.getSnapshot()).toHaveLength(1)

    // 切到 standard：projectionsBySession 变更为 standard，historical 本就为 []，ids 将清空为 []
    sessionsList.setSnapshot({
      byId: {
        s1: { id: 's1', cwd: '/ws/company', updatedAt: 21, retainedBy: { mainView: 1 } },
      },
      projectionsBySession: {
        s1: { values: { agentPreset: 'standard' } },
      },
    })

    // 必须同步立刻清零，无需等下一轮轮询或 async fetch
    expect(handle.observable.getSnapshot()).toEqual([])
    expect(observedLengths[observedLengths.length - 1]).toBe(0)

    off()
    detach()
    releaseLive()
    handle.dispose()
  })

  // 负例留证 2026-12-04：若 attention-source/workspace-text 把 worker 子代理当非公司会话排除且不随 subagentCatalog 扫 subagent 地址 ⇒ 子会话未决
  // ask_user_question 在角标流里完全隐身，BUG-450 红；打通子代理扫描与白名单归属后绿。BUG-450
  it('BUG-450：worker 等公司子代理挂起 ask_user_question 进入合并流，不被当成非公司会话过滤', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        ceo: { id: 'ceo', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 } },
        'child-worker': {
          id: 'child-worker',
          cwd: '/ws/company',
          origin: 'subagent',
          parentSessionId: 'ceo',
          updatedAt: 21,
          projectionValues: { agentPreset: 'worker-researcher' },
        },
      },
      projectionsBySession: {
        ceo: {
          values: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'child-worker', createdAt: 1, mode: 'continuable', label: '调研员' }],
          },
        },
        'child-worker': { values: { agentPreset: 'worker-researcher' } },
      },
    })

    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      if (req.address.kind === 'subagent' && req.address.childSessionId === 'child-worker') {
        if (req.throughSeq === Number.MAX_SAFE_INTEGER) {
          return okPage([{ event: { seq: 2, time: 100 } }])
        }
        return okPage([
          { event: { seq: 1, type: 'tool/call', time: 100, data: { callId: 'q-sub-1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ header: 'Q', question: '子代理等你确认方向？' }] }) } } },
          { event: { seq: 2, type: 'tool/result', time: 101, data: { message: { toolCallId: 'q-sub-1', content: [{ type: 'text', text: JSON.stringify({ pending: true }) }] } } } },
        ])
      }
      return okPage([])
    })

    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      pageHistory,
      refreshMs: 0,
    })

    const off = handle.observable.subscribe(() => {})
    await vi.waitFor(() => {
      expect(handle.observable.getSnapshot()).toMatchObject([
        { kind: 'question', id: 'q-sub-1', jumpTo: 'child-worker', what: '子代理等你确认方向？' },
      ])
    }, { timeout: 5000 })
    off()
    handle.dispose()
  })

  // 负例留证 2026-12-05：BUG-535 —— pickBaseSessionId 直接将 mainView 上的 subagent（cwd=undefined）当基准会话传给 historyCandidates ⇒ 全工作区跨会话待办全灭，红；
  // 沿 parentId 归一到根会话后绿。
  it('BUG-535：主视图切入 subagent（cwd=undefined）时沿 parentId 归一，全工作区待办保留不灭', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        'lead-ceo': { id: 'lead-ceo', cwd: '/ws/company', updatedAt: 20 },
        'sub-1': { id: 'sub-1', origin: 'subagent', parentId: 'lead-ceo', updatedAt: 30, retainedBy: { mainView: 1 } },
        'lead-cfo': { id: 'lead-cfo', cwd: '/ws/company', updatedAt: 10 },
      },
    })

    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const addr = req.address as { kind: string; sessionId?: string }
      if (addr.kind === 'session' && addr.sessionId === 'sub-1') {
        return { ok: false as const, error: { message: 'subagent Sessions require their durable parent address' } }
      }
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) {
        return okPage([{ event: { seq: 5, time: 100 } }])
      }
      if (addr.kind === 'session' && addr.sessionId === 'lead-cfo') {
        return okPage([
          { event: { seq: 1, type: 'approval/asked', time: 100, data: { id: 'apr-535', toolName: 'request_signoff', reason: '兄弟会话待批' } } },
        ])
      }
      return okPage([])
    })

    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      pageHistory,
      refreshMs: 0,
    })

    const off = handle.observable.subscribe(() => {})
    await vi.waitFor(() => {
      expect(handle.observable.getSnapshot()).toMatchObject([
        { kind: 'approval', id: 'apr-535', jumpTo: 'lead-cfo' },
      ])
    }, { timeout: 5000 })
    off()
    handle.dispose()
  })

  // 负例留证 2026-12-07：BUG-621 —— expandArchivedSessionIds 与 pickBaseSessionId 仅凭 parentId 归并普通分叉 ⇒ 归档原会话连带屏蔽活跃普通分叉、
  // 或按 parentId 归到错误父会话红；仅跟随真子代理后绿。BUG-621
  it('BUG-621：普通历史分叉（origin!==subagent 且不在 catalog）不继承归档也不被归一成父会话', async () => {
    const { expandArchivedSessionIds } = await import('../../../packages/company-pack/src/client/contract/workspace-text.ts')
    const byId = {
      'arch-parent': { id: 'arch-parent', origin: 'human', cwd: '/ws/company', updatedAt: 10 },
      'active-fork': { id: 'active-fork', origin: 'human', parentId: 'arch-parent', cwd: '/ws/company', updatedAt: 50, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      'sub-child': { id: 'sub-child', origin: 'subagent', parentId: 'arch-parent', projectionValues: { agentPreset: 'ceo' } },
    }
    const expanded = expandArchivedSessionIds(new Set(['arch-parent']), byId)
    expect(expanded.has('sub-child')).toBe(true)
    expect(expanded.has('active-fork')).toBe(false)

    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({ byId })
    const workspacesList: WorkspacesListObservableLike = {
      getSnapshot: () => ({ archivedSessionIds: ['arch-parent'] }),
      subscribe: () => () => {},
    }
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const addr = req.address as { kind: string; sessionId?: string }
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 3, time: 100 } }])
      if (addr.kind === 'session' && addr.sessionId === 'active-fork') {
        return okPage([{ event: { seq: 1, type: 'approval/asked', time: 100, data: { id: 'apr-fork', toolName: 'request_signoff', reason: '分叉会话待批' } } }])
      }
      return okPage([])
    })
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      workspacesList,
      pageHistory,
      refreshMs: 0,
    })
    const off = handle.observable.subscribe(() => {})
    await vi.waitFor(() => {
      expect(handle.observable.getSnapshot()).toMatchObject([{ id: 'apr-fork', jumpTo: 'active-fork' }])
    }, { timeout: 5000 })
    off()
    handle.dispose()
  })
})

describe('createSwitchableAttentionObservable', () => {
  it('在底层 source 切换与解除绑定时同步转发订阅通知与快照', () => {
    const fallbackReg = createAttentionRegistry()
    const mergedReg = createAttentionRegistry()
    const switchable = createSwitchableAttentionObservable({
      getSnapshot: () => fallbackReg.snapshot(),
      subscribe: fn => fallbackReg.subscribe(fn),
    })

    const observed: number[] = []
    const off = switchable.subscribe(() => { observed.push(switchable.getSnapshot().length) })
    expect(switchable.getSnapshot()).toHaveLength(0)

    fallbackReg.begin({ kind: 'question', sessionId: 's1', id: 'q1', what: 'q1', since: 1 })
    expect(switchable.getSnapshot()).toHaveLength(1)

    mergedReg.begin({ kind: 'approval', sessionId: 's1', id: 'a1', what: 'a1', since: 2 })
    mergedReg.begin({ kind: 'approval', sessionId: 's1', id: 'a2', what: 'a2', since: 3 })
    const detach = switchable.attach({
      getSnapshot: () => mergedReg.snapshot(),
      subscribe: fn => mergedReg.subscribe(fn),
    })
    expect(switchable.getSnapshot()).toHaveLength(2)

    detach()
    expect(switchable.getSnapshot()).toHaveLength(1)
    off()
    expect(observed).toEqual([1, 2, 1])
  })
})

// 负例留证 2026-12-20：BUG-812 —— pickBaseSessionId 未排除 duty-*，打开值班会话时把基准工作区切到 /duty-ws（红）。
describe('BUG-812: pickBaseSessionId 排除 duty-*', () => {
  it('duty-* 处于 mainView 时仍以 owner 会话工作区为基准扫描兄弟会话', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        'owner-cfo': { id: 'owner-cfo', cwd: '/ws/company', updatedAt: 10 },
        'peer-ceo': { id: 'peer-ceo', cwd: '/ws/company', updatedAt: 15 },
        'duty-abc-g1': { id: 'duty-abc-g1', cwd: '/duty-ws', updatedAt: 20, retainedBy: { mainView: 1 } },
      },
    })
    const scanned: string[] = []
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const sid = (req.address as { sessionId: string }).sessionId
      scanned.push(sid)
      return okPage([])
    })
    const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 0 })
    const off = handle.observable.subscribe(() => {})
    try {
      await vi.waitFor(() => {
        expect(scanned).toContain('owner-cfo')
        expect(scanned).toContain('peer-ceo')
      }, { timeout: 5000 })
    } finally {
      off()
      handle.dispose()
    }
  })
})

// 负例留证 2026-12-22：BUG-938 —— base cwd 从 undefined 变已知但候选集不变时 syncFromSessions 早退，跨工作区 live attention 留在角标。
describe('BUG-938：cwd 迟到后跨工作区 live attention 被逐出', () => {
  it('BUG-938：scan key 纳入 baseCwd，cwd 变已知后立即重算过滤', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        ceo: { id: 'ceo', updatedAt: 20, retainedBy: { mainView: 1 } },
        otherWs: { id: 'otherWs', cwd: '/ws/other', updatedAt: 30 },
      },
    })
    attention.begin({ kind: 'approval', sessionId: 'otherWs', cwd: '/ws/other', id: 'apr-other', what: 'other workspace approval', since: 1 })
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      refreshMs: 0,
    })
    const off = handle.observable.subscribe(() => {})
    try {
      expect(handle.observable.getSnapshot().map(item => item.id)).toContain('apr-other')
      sessionsList.setSnapshot({
        byId: {
          ceo: { id: 'ceo', cwd: '/ws/current', updatedAt: 20, retainedBy: { mainView: 1 } },
          otherWs: { id: 'otherWs', cwd: '/ws/other', updatedAt: 30 },
        },
      })
      await vi.waitFor(() => {
        expect(handle.observable.getSnapshot().map(item => item.id)).toEqual([])
      }, { timeout: 5000 })
    } finally {
      off()
      handle.dispose()
    }
  })
})

// 负例留证 2026-12-23：BUG-1046 —— 切盘（baseCwd 从 A 切到 B 且新盘扫描失败）滞留旧盘历史；
// 或 live 条目先于他盘 cwd 到达时 plan.key 不变早退，跨工作区条目留在角标。
describe('BUG-1046：切盘与他盘 cwd 迟到即时逐出', () => {
  it('BUG-1046：live 条目所属会话的他盘 cwd 迟到时立即逐出角标', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        ceo: { id: 'ceo', cwd: '/ws/current', updatedAt: 20, retainedBy: { mainView: 1 } },
      },
    })
    attention.begin({ kind: 'approval', sessionId: 'foreign-late', id: 'apr-late', what: 'late cwd approval', since: 1 })
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      refreshMs: 0,
    })
    const off = handle.observable.subscribe(() => {})
    try {
      // BUG-1147：byId 缺席且 cwd 未知 → fail-closed 不展示（旧断言 toContain 是 fail-open）。
      expect(handle.observable.getSnapshot().map(item => item.id)).toEqual([])
      sessionsList.setSnapshot({
        byId: {
          ceo: { id: 'ceo', cwd: '/ws/current', updatedAt: 20, retainedBy: { mainView: 1 } },
          'foreign-late': { id: 'foreign-late', cwd: '/ws/other', updatedAt: 25 },
        },
      })
      await vi.waitFor(() => {
        expect(handle.observable.getSnapshot().map(item => item.id)).toEqual([])
      }, { timeout: 5000 })
    } finally {
      off()
      handle.dispose()
    }
  })

  it('BUG-1046：从 A 盘切到 B 盘且 B 盘扫描挂起未完成时立即清空 A 盘历史条目', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        'ceo-a': { id: 'ceo-a', cwd: '/ws/a', updatedAt: 20, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      },
    })
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const sid = (req.address as { sessionId: string }).sessionId
      if (sid === 'ceo-a') {
        return okPage([
          { event: { seq: 1, type: 'approval/asked', time: 1, data: { id: 'ask-a', toolName: 'bash' } } },
        ])
      }
      // 模拟 B 盘扫描一直挂起未完成：同步清空必须由 baseCwdChanged 触发而非等 runScan 返回。
      return await new Promise(() => {})
    })
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      pageHistory,
      refreshMs: 0,
    })
    const off = handle.observable.subscribe(() => {})
    try {
      await vi.waitFor(() => {
        expect(handle.observable.getSnapshot().map(item => item.id)).toContain('ask-a')
      }, { timeout: 5000 })
      sessionsList.setSnapshot({
        byId: {
          'ceo-b': { id: 'ceo-b', cwd: '/ws/b', updatedAt: 30, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
        },
      })
      // 不等 B 盘扫描返回，立即断言 A 盘历史已被同步逐出
      expect(handle.observable.getSnapshot().map(item => item.id)).toEqual([])
    } finally {
      off()
      handle.dispose()
    }
  })
})

// 负例留证 2026-12-25：HQ 合并流对 byId 缺席且 cwd 未知的活体待办 fail-open 保留 → BUG-1147 修复前红，修复后绿。
describe('R8-F9 BUG-1147 merged attention fail-closed on unknown cwd', () => {
  it('BUG-1147：base 工作区已知但 byId 无该会话、cwd 未知的活体待办不得进合并角标', () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: { 'ceo-a': { id: 'ceo-a', cwd: '/ws-a', projectionValues: { agentPreset: 'ceo' }, retainedBy: { mainView: 1 } } },
    })
    const workspacesList = { getSnapshot: () => ({ archivedSessionIds: [] as string[] }), subscribe: () => () => {} }
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      workspacesList,
      pageHistory: vi.fn(async () => okPage([])),
    })
    try {
      attention.begin({ kind: 'question', sessionId: 'ghost-other-ws', id: 'q-ghost', what: 'ghost', since: 1 })
      attention.begin({ kind: 'question', sessionId: 'ceo-a', id: 'q-local', what: 'local', since: 1 })
      expect(handle.observable.getSnapshot().map(item => item.id)).toEqual(['q-local'])
    } finally {
      handle.dispose()
    }
  })
})

describe('shared historyObservable 与扫描键归一化（seeded-rpc-budget）', () => {
  it('同工作区内切换 mainView 不因目标重排而重复扫描，且跳过 blank:true 的 baseId', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        'ceo-a': { id: 'ceo-a', cwd: '/ws/a', updatedAt: 20, retainedBy: { mainView: 1 } },
        'ceo-b': { id: 'ceo-b', cwd: '/ws/a', updatedAt: 10 },
      },
    })
    const pageHistory = vi.fn<SessionPageFace>(async () => okPage([]))
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      pageHistory,
      refreshMs: 0,
    })
    const off = handle.observable.subscribe(() => {})
    try {
      await vi.waitFor(() => { expect(pageHistory).toHaveBeenCalledTimes(2) }, { timeout: 5000 })
      // 仅切换 mainView 到同工作区另一会话：目标集合不变，scan key 排序后相等，零额外 RPC。
      sessionsList.setSnapshot({
        byId: {
          'ceo-a': { id: 'ceo-a', cwd: '/ws/a', updatedAt: 20 },
          'ceo-b': { id: 'ceo-b', cwd: '/ws/a', updatedAt: 10, retainedBy: { mainView: 1 } },
        },
      })
      await Promise.resolve()
      await Promise.resolve()
      expect(pageHistory).toHaveBeenCalledTimes(2)

      // blank:true 的 baseId 不应被自身加入扫描目标，非空白兄弟仍被扫描。
      pageHistory.mockClear()
      sessionsList.setSnapshot({
        byId: {
          'blank-root': { id: 'blank-root', cwd: '/ws/a', updatedAt: 30, blank: true, retainedBy: { mainView: 1 } },
          'ceo-a': { id: 'ceo-a', cwd: '/ws/a', updatedAt: 20 },
        },
      })
      await vi.waitFor(() => { expect(pageHistory).toHaveBeenCalledTimes(1) }, { timeout: 5000 })
      const scanned = pageHistory.mock.calls.map(call => (call[0].address as { sessionId: string }).sessionId)
      expect(scanned).toEqual(['ceo-a'])
    } finally {
      off()
      handle.dispose()
    }
  })

  it('仅订阅 historyObservable 即可启停扫描、跨 live-only 更新保持引用稳定，并在切盘时同步清空历史', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        'ceo-a': { id: 'ceo-a', cwd: '/ws/a', updatedAt: 20, retainedBy: { mainView: 1 } },
      },
    })
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const sid = (req.address as { sessionId: string }).sessionId
      if (sid === 'ceo-a') {
        if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 1, time: 1 } }])
        return okPage([
          { event: { seq: 1, type: 'approval/asked', time: 1, data: { id: 'apr-hist', toolName: 'bash', reason: 'shared' } } },
        ])
      }
      return okPage([])
    })
    const handle = createMergedAttentionObservable({
      attention,
      sessionsList,
      pageHistory,
      refreshMs: 0,
    })
    let histNotifications = 0
    const observedSwitchSnaps: Array<{ cwd: string | undefined; itemIds: Array<string | undefined> }> = []
    let recordingSwitch = false
    const offHist = handle.historyObservable.subscribe(() => {
      histNotifications += 1
      if (recordingSwitch) {
        const snap = handle.historyObservable.getSnapshot()
        observedSwitchSnaps.push({ cwd: snap.cwd, itemIds: snap.items.map(item => item.id) })
      }
    })
    try {
      await vi.waitFor(() => {
        expect(handle.historyObservable.getSnapshot().items.map(item => item.id)).toEqual(['apr-hist'])
      }, { timeout: 5000 })
      const settledSnap = handle.historyObservable.getSnapshot()
      expect(settledSnap.ready).toBe(true)
      expect(settledSnap.cwd).toBe('/ws/a')
      expect(settledSnap.boundary).toMatchObject({ candidatesCapped: 0, candidatesTotal: 0, asksCapped: 0, failed: 0, window: 'none' })

      // live-only 变动不改变 historyObservable 快照引用，也不触发额外历史监听通知。
      const notifBeforeLive = histNotifications
      const releaseLive = attention.begin({ kind: 'question', sessionId: 'ceo-a', id: 'q-live-only', what: 'live', since: 2 })
      expect(Object.is(handle.historyObservable.getSnapshot(), settledSnap)).toBe(true)
      expect(histNotifications).toBe(notifBeforeLive)
      releaseLive()

      // 切盘后原子发布新 cwd 与空历史（只通知一次，订阅回调不得见新 cwd + 旧盘条目）。
      recordingSwitch = true
      sessionsList.setSnapshot({
        byId: {
          'ceo-b': { id: 'ceo-b', cwd: '/ws/b', updatedAt: 30, retainedBy: { mainView: 1 } },
        },
      })
      recordingSwitch = false
      expect(observedSwitchSnaps).toEqual([{ cwd: '/ws/b', itemIds: [] }])
      const switchedSnap = handle.historyObservable.getSnapshot()
      expect(switchedSnap.cwd).toBe('/ws/b')
      expect(switchedSnap.items).toEqual([])
      // BUG-1213：新 cwd 的首轮扫描还没落地时 ready 必须为 false（旧语义「有 pageHistory 即 ready」会假称已覆盖）。
      expect(switchedSnap.ready).toBe(false)
      await vi.waitFor(() => {
        expect(handle.historyObservable.getSnapshot().ready).toBe(true)
      }, { timeout: 5000 })

      // 退订最后一个观察者后停止监听 sessionsList，再触发变更不再发起 RPC。
      const callsBeforeUnsub = pageHistory.mock.calls.length
      offHist()
      sessionsList.setSnapshot({
        byId: {
          'ceo-c': { id: 'ceo-c', cwd: '/ws/c', updatedAt: 40, retainedBy: { mainView: 1 } },
        },
      })
      await Promise.resolve()
      expect(pageHistory.mock.calls.length).toBe(callsBeforeUnsub)
    } finally {
      offHist()
      handle.dispose()
    }
  })
})

// 负例留证 2026-12-27：computeMerged 只用 sessionCwdOf(byId, item.jumpTo) 取 cwd，catalog-only 子会话无 byId 行 ⇒ 同工作区待办被丢，
// 角标 0 而页签 1（BUG-1196 用例红）；回退 targetSession 父会话 cwd 后绿。BUG-1196
describe('BUG-1196：catalog-only 子代理（无 byId 行）的待办进入共享角标源', () => {
  it('同快照下 shared merged observable 保留 catalog-only 子会话的待办，外盘 catalog 仍不进入', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        ceo: {
          id: 'ceo', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo', subagentCatalog: [{ id: 'child-catalog-only', createdAt: 1, mode: 'continuable', label: '调研员' }] },
        },
        other: {
          id: 'other', cwd: '/ws/other', updatedAt: 30,
          projectionValues: { agentPreset: 'ceo', subagentCatalog: [{ id: 'child-other', createdAt: 1, mode: 'continuable', label: '外盘' }] },
        },
      },
      projectionsBySession: {
        ceo: { values: { agentPreset: 'ceo', subagentCatalog: [{ id: 'child-catalog-only', createdAt: 1, mode: 'continuable', label: '调研员' }] } },
        other: { values: { agentPreset: 'ceo', subagentCatalog: [{ id: 'child-other', createdAt: 1, mode: 'continuable', label: '外盘' }] } },
      },
    })
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      if (req.address.kind === 'subagent' && req.address.childSessionId === 'child-catalog-only') {
        if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 2, time: 100 } }])
        return okPage([
          { event: { seq: 1, type: 'tool/call', time: 100, data: { callId: 'q-cat-1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ question: 'Catalog-only subagent question?' }] }) } } },
          { event: { seq: 2, type: 'tool/result', time: 101, data: { message: { toolCallId: 'q-cat-1', content: [{ type: 'text', text: JSON.stringify({ pending: true }) }] } } } },
        ])
      }
      if (req.address.kind === 'subagent' && req.address.childSessionId === 'child-other') {
        return okPage([
          { event: { seq: 1, type: 'approval/asked', time: 100, data: { id: 'q-other-1', toolName: 'bash', reason: '外盘待办' } } },
        ])
      }
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 1, time: 100 } }])
      return okPage([])
    })
    const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 0 })
    const off = handle.observable.subscribe(() => {})
    try {
      await vi.waitFor(() => {
        expect(handle.observable.getSnapshot().map(item => item.id)).toContain('q-cat-1')
      }, { timeout: 5000 })
      const ids = handle.observable.getSnapshot().map(item => item.id)
      expect(ids).not.toContain('q-other-1')
      expect(handle.historyObservable.getSnapshot().items.map(item => item.id)).toContain('q-cat-1')
    } finally {
      off()
      handle.dispose()
    }
  })
})

// 负例留证 2026-12-27：computeMerged 的 cwd 回退只走一跳父会话——嵌套 catalog-only（父 child1 也无 byId 行）仍丢，BUG-1196 盲审用例红；沿 catalog 父链解析后绿。BUG-1196
describe('BUG-1196 盲审：嵌套 catalog-only 父链', () => {
  it('grandchild 只在 catalog（中间父 child1 也无 byId 行）时，共享角标源仍含它的待办', async () => {
    const attention = createAttentionRegistry()
    const byId = {
      ceo: {
        id: 'ceo', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: 'ceo', subagentCatalog: [{ id: 'child1', createdAt: 1, mode: 'continuable', label: 'L1' }] },
      },
    }
    const projectionsBySession = {
      ceo: { values: { agentPreset: 'ceo', subagentCatalog: [{ id: 'child1', createdAt: 1, mode: 'continuable', label: 'L1' }] } },
      child1: { values: { subagentCatalog: [{ id: 'grandchild', createdAt: 1, mode: 'continuable', label: 'L2' }] } },
    }
    const sessionsList = { getSnapshot: () => ({ byId, projectionsBySession }), subscribe: () => () => {} }
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const addr = req.address as { kind: string; sessionId?: string; childSessionId?: string }
      if (addr.kind === 'subagent' && addr.childSessionId === 'grandchild') {
        if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 2, time: 100 } }])
        return okPage([
          { event: { seq: 1, type: 'approval/asked', time: 100, data: { id: 'q-grand', toolName: 'bash', reason: 'grandchild 待办' } } },
        ])
      }
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 1, time: 100 } }])
      return okPage([])
    })
    const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 0 })
    const off = handle.observable.subscribe(() => {})
    try {
      await vi.waitFor(() => {
        expect(handle.observable.getSnapshot().map(item => item.id)).toContain('q-grand')
      }, { timeout: 5000 })
      expect(handle.historyObservable.getSnapshot().items.map(item => item.id)).toContain('q-grand')
    } finally {
      off()
      handle.dispose()
    }
  })

  it('attentionItemCwdOf：父在另一盘 → 返回那一盘（会被 baseCwd 过滤）；父链断 → undefined（fail-closed）', () => {
    const snapshot = {
      byId: {
        ceo: { id: 'ceo', cwd: '/ws/company', projectionValues: { subagentCatalog: [{ id: 'child1' }] } },
        other: { id: 'other', cwd: '/ws/other', projectionValues: { subagentCatalog: [{ id: 'child-other' }] } },
      },
      projectionsBySession: {
        ceo: { values: { subagentCatalog: [{ id: 'child1' }] } },
        child1: { values: { subagentCatalog: [{ id: 'grandchild' }] } },
      },
    }
    expect(attentionItemCwdOf(snapshot, {
      jumpTo: 'grandchild',
      targetSession: { parentSessionId: 'child1', childSessionId: 'grandchild', mode: 'continuable' },
    })).toBe('/ws/company')
    expect(attentionItemCwdOf(snapshot, {
      jumpTo: 'child-other',
      targetSession: { parentSessionId: 'other', childSessionId: 'child-other' },
    })).toBe('/ws/other')
    expect(attentionItemCwdOf(snapshot, {
      jumpTo: 'missing',
      targetSession: { parentSessionId: 'nope', childSessionId: 'missing' },
    })).toBeUndefined()
  })
})

describe('C1: createMergedAttentionObservable excludes workshop sessions', () => {
  it('excludes titled and localStorage-stored workshop sessions plus their children', async () => {
    const attention = createAttentionRegistry()
    const storageKey = 'dsh-company-hq-cultivation:ceo:cfo'
    localStorage.setItem(storageKey, 'ws-stored')
    const byId = {
      ceo: { id: 'ceo', cwd: '/ws/company', updatedAt: 20, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      'ws-titled': {
        id: 'ws-titled',
        cwd: '/ws/company',
        updatedAt: 19,
        displayTitle: '[Workshop] CFO',
        projectionValues: { agentPreset: 'cfo' },
      },
      'ws-stored': { id: 'ws-stored', cwd: '/ws/company', updatedAt: 18, projectionValues: { agentPreset: 'cfo' } },
      'ws-child': { id: 'ws-child', cwd: '/ws/company', origin: 'subagent', parentId: 'ws-stored', updatedAt: 17 },
    }
    const sessionsList = { getSnapshot: () => ({ byId }), subscribe: () => () => {} }
    const scannedIds: string[] = []
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      const addr = req.address as { kind: string; sessionId?: string }
      if (addr.kind === 'session' && addr.sessionId !== undefined) scannedIds.push(addr.sessionId)
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 1, time: 100 } }])
      return okPage([])
    })
    attention.begin({ kind: 'approval', sessionId: 'ws-titled', id: 'apr-ws-titled', what: 'titled', since: 10 })
    attention.begin({ kind: 'approval', sessionId: 'ws-stored', id: 'apr-ws-stored', what: 'stored', since: 11 })
    attention.begin({ kind: 'approval', sessionId: 'ws-child', id: 'apr-ws-child', what: 'child', since: 12 })
    attention.begin({ kind: 'approval', sessionId: 'ceo', id: 'apr-ceo', what: 'keep', since: 13 })

    const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 0 })
    const off = handle.observable.subscribe(() => {})
    try {
      await vi.waitFor(() => { expect(handle.historyObservable.getSnapshot().ready).toBe(true) })
      expect(handle.observable.getSnapshot().map(item => item.id)).toEqual(['apr-ceo'])
      expect(scannedIds).toContain('ceo')
      expect(scannedIds).not.toContain('ws-titled')
      expect(scannedIds).not.toContain('ws-stored')
      expect(scannedIds).not.toContain('ws-child')
    } finally {
      off()
      handle.dispose()
      localStorage.removeItem(storageKey)
    }
  })
})

describe('attention-source edge branches', () => {
  it('skips undefined byId entries and resolves subagent-only roots, excluded parents, orphans, and cycles', async () => {
    const attention = createAttentionRegistry()
    const runWith = async (
      byId: SessionsSnapshotLike['byId'],
      projectionsBySession?: SessionsSnapshotLike['projectionsBySession'],
    ): Promise<readonly string[]> => {
      const scanned: string[] = []
      const pageHistory = vi.fn<SessionPageFace>(async (req) => {
        const addr = req.address as { kind: string; sessionId?: string }
        if (addr.kind === 'session' && addr.sessionId !== undefined) scanned.push(addr.sessionId)
        if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 1, time: 100 } }])
        return okPage([])
      })
      const sessionsList = createStubSessionsList(
        projectionsBySession === undefined ? { byId } : { byId, projectionsBySession },
      )
      const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 0 })
      const off = handle.observable.subscribe(() => {})
      try {
        await vi.waitFor(() => { expect(handle.historyObservable.getSnapshot().ready).toBe(true) })
        return scanned
      } finally {
        off()
        handle.dispose()
      }
    }

    // Lines 147-151: subagent retained in mainView whose root is a valid company session normalizes to rootId
    const subMainScanned = await runWith({
      ceo: {
        id: 'ceo',
        cwd: '/ws/a',
        updatedAt: 10,
        projectionValues: { agentPreset: 'ceo' },
      },
      'sub-of-ceo': {
        id: 'sub-of-ceo',
        origin: 'subagent',
        parentId: 'ceo',
        cwd: '/ws/a',
        updatedAt: 20,
        retainedBy: { mainView: 1 },
      },
    })
    expect(subMainScanned).toContain('ceo')

    // Lines 177-179: when only a subagent of a duty-prefixed company root survives pickBaseSessionId filter,
    // the fallback loop normalizes it to the duty root
    const dutySubScanned = await runWith({
      'duty-root-1': {
        id: 'duty-root-1',
        cwd: '/ws/duty',
        updatedAt: 10,
        projectionValues: { agentPreset: 'ceo' },
      },
      'sub-of-duty': {
        id: 'sub-of-duty',
        origin: 'subagent',
        parentId: 'duty-root-1',
        cwd: '/ws/duty',
        updatedAt: 20,
      },
    })
    expect(dutySubScanned).toContain('duty-root-1')

    // Line 421: refresh() after dispose() is a no-op
    const disposedAttention = createAttentionRegistry()
    const disposedPage = vi.fn<SessionPageFace>(async () => okPage([]))
    const disposedHandle = createMergedAttentionObservable({
      attention: disposedAttention,
      sessionsList: createStubSessionsList({ byId: { ceo: { id: 'ceo', cwd: '/ws/a', updatedAt: 1 } } }),
      pageHistory: disposedPage,
      refreshMs: 0,
    })
    disposedHandle.dispose()
    disposedHandle.refresh()
    expect(disposedPage).not.toHaveBeenCalled()

    // Line 120 (undefined entry skipped) + collectNonCompanySessionIds guards missing/excluded/orphan/cyclic subagents
    const missingParentScanned = await runWith({
      hole: undefined,
      'sub-missing-parent': {
        id: 'sub-missing-parent',
        origin: 'subagent',
        parentId: 'missing-root',
        cwd: '/ws/a',
        updatedAt: 1,
        retainedBy: { mainView: 1 },
      },
    })
    expect(missingParentScanned).toEqual([])

    // Lines 147-155 (subagent with non-company excluded parent returns undefined) + 177-179 fallback loop
    const excludedParentScanned = await runWith({
      'std-root': {
        id: 'std-root',
        cwd: '/ws/a',
        updatedAt: 1,
        projectionValues: { agentPreset: 'standard' },
      },
      'sub-of-std': {
        id: 'sub-of-std',
        origin: 'subagent',
        parentId: 'std-root',
        cwd: '/ws/a',
        updatedAt: 2,
        retainedBy: { mainView: 1 },
      },
    })
    expect(excludedParentScanned).toEqual([])

    // Line 153 (orphan subagent with no parentId) falls through to line 177-179 loop
    const orphanScanned = await runWith({
      'sub-orphan': {
        id: 'sub-orphan',
        origin: 'subagent',
        cwd: '/ws/a',
        updatedAt: 1,
        retainedBy: { mainView: 1 },
      },
      'sub-cycle-a': {
        id: 'sub-cycle-a',
        origin: 'subagent',
        parentId: 'sub-cycle-b',
        cwd: '/ws/a',
        updatedAt: 2,
      },
      'sub-cycle-b': {
        id: 'sub-cycle-b',
        origin: 'subagent',
        parentId: 'sub-cycle-a',
        cwd: '/ws/a',
        updatedAt: 3,
      },
    })
    expect(orphanScanned).toEqual([])
  })

  it('ignores stale detach after a newer source attaches to createSwitchableAttentionObservable', () => {
    const empty = { getSnapshot: () => [], subscribe: () => () => {} }
    const s1 = { getSnapshot: () => [{ kind: 'approval' as const, jumpTo: 's1' }], subscribe: () => () => {} }
    const s2 = { getSnapshot: () => [{ kind: 'question' as const, jumpTo: 's2' }], subscribe: () => () => {} }
    const sw = createSwitchableAttentionObservable(empty)
    const offA = sw.subscribe(() => {})
    const offB = sw.subscribe(() => {})
    const detach1 = sw.attach(s1)
    const detach2 = sw.attach(s2)
    detach1()
    expect(sw.getSnapshot()).toEqual([{ kind: 'question', jumpTo: 's2' }])
    offA()
    detach2()
    expect(sw.getSnapshot()).toEqual([])
    offB()
  })

  it('keeps remote observation alive while either observable or historyObservable remains subscribed', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: { ceo: { id: 'ceo', cwd: '/ws/a', updatedAt: 10, retainedBy: { mainView: 1 } } },
    })
    const pageHistory = vi.fn<SessionPageFace>(async () => okPage([]))
    const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 0 })
    const offMain = handle.observable.subscribe(() => {})
    const offHist = handle.historyObservable.subscribe(() => {})
    try {
      await vi.waitFor(() => { expect(handle.historyObservable.getSnapshot().ready).toBe(true) })
      offMain()
      offHist()
      const offHist2 = handle.historyObservable.subscribe(() => {})
      const offMain2 = handle.observable.subscribe(() => {})
      offHist2()
      offMain2()
    } finally {
      offMain()
      offHist()
      handle.dispose()
    }
  })

  it('rescans on interval tick and visibilitychange when refreshMs > 0 and page is visible', async () => {
    vi.useFakeTimers()
    const origDesc = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    let visibility: DocumentVisibilityState = 'visible'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
    const attention = createAttentionRegistry()
    const sessionsList = createStubSessionsList({
      byId: {
        ceo: { id: 'ceo', cwd: '/ws/a', updatedAt: 10, retainedBy: { mainView: 1 } },
      },
    })
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) return okPage([{ event: { seq: 1, time: 10 } }])
      return okPage([])
    })
    const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 1000 })
    const off = handle.observable.subscribe(() => {})
    try {
      await vi.advanceTimersByTimeAsync(0)
      const afterInit = pageHistory.mock.calls.length
      expect(afterInit).toBeGreaterThan(0)

      // Hidden tab skips interval rescan and visibilitychange rescan
      visibility = 'hidden'
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(1000)
      expect(pageHistory.mock.calls.length).toBe(afterInit)

      // Visible interval tick triggers rescan
      visibility = 'visible'
      await vi.advanceTimersByTimeAsync(1000)
      const afterTick = pageHistory.mock.calls.length
      expect(afterTick).toBeGreaterThan(afterInit)

      // Visible visibilitychange triggers rescan
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
      expect(pageHistory.mock.calls.length).toBeGreaterThan(afterTick)
    } finally {
      off()
      handle.dispose()
      if (origDesc === undefined) Reflect.deleteProperty(document, 'visibilityState')
      else Object.defineProperty(document, 'visibilityState', origDesc)
      vi.useRealTimers()
    }
  })
})
