// @vitest-environment happy-dom
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh, type CompanyKey } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import companyHqCss from '../../../packages/company-pack/src/client/ux/company-hq.module.css'

import { makeT, HqPageProps, hqPageProps, passthroughSessionProvider, emptyCultivationFiles, emptyContextSources } from './company-hq-harness.ts'

beforeEach(() => {
  localStorage.clear()
})

describe('Wave S3 CompanyHqPage · C（BUG-600 起：角色状态/收件箱/签字/页签）', () => {
  // 负例留证 2026-12-07：BUG-600 —— roleStatusMap 未优先解析子代理名册角色且漏按父链 cwd 隔离时，CMO/CEO/CFO 状态断言红；
  // 负例留证 2026-12-07：BUG-601 —— CompanyHqPage 传原始 archivedSet 给 HqCultivationWorkshop 时自动重连已归档父会话子会话红；改传 expandedArchivedSet 后绿。
  // 负例留证 2026-12-07：BUG-607 —— .wk-hq-header 缺失 data-window-drag 属性时本用例红；补齐 data-window-drag="" 后绿。
  it('BUG-600 & BUG-601 & BUG-607：HQ roleStatusMap 识别子代理真实角色并按工作区隔离运行态，工坊使用 expandedArchivedSet，且顶栏带 data-window-drag', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const retain = vi.fn(() => ({
      id: 'archived-child-cult' as SessionId,
      ready: Promise.resolve({}),
      release: vi.fn(),
    }))
    const sessionsState = {
      current: 'lead-ws-a' as SessionId,
      byId: {
        'lead-ws-a': {
          id: 'lead-ws-a' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws-a',
          updatedAt: 200,
          running: false,
          displayTitle: 'WS-A 动议',
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'sub-cmo-a', name: 'cmo', mode: 'continuable' }],
          },
        },
        'sub-cmo-a': {
          id: 'sub-cmo-a' as SessionId,
          origin: 'subagent',
          parentId: 'lead-ws-a',
          running: true,
          displayTitle: 'CMO 子会话',
          projectionValues: { agentPreset: 'ceo' },
        },
        'lead-ws-b': {
          id: 'lead-ws-b' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws-b',
          updatedAt: 190,
          running: false,
          displayTitle: 'WS-B 动议',
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'sub-cfo-b', name: 'cfo', mode: 'continuable' }],
          },
        },
        'sub-cfo-b': {
          id: 'sub-cfo-b' as SessionId,
          origin: 'subagent',
          parentId: 'lead-ws-b',
          running: true,
          displayTitle: 'WS-B CFO 子会话',
          projectionValues: { agentPreset: 'cfo' },
        },
        'archived-parent': {
          id: 'archived-parent' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws-a',
          updatedAt: 50,
          running: false,
          projectionValues: { agentPreset: 'ceo' },
        },
        'archived-child-cult': {
          id: 'archived-child-cult' as SessionId,
          origin: 'subagent',
          parentId: 'archived-parent',
          cwd: '/tmp/ws-a',
          updatedAt: 51,
          running: false,
          projectionValues: { agentPreset: 'cfo' },
        },
      },
      projectionsBySession: {
        'lead-ws-a': { values: { agentPreset: 'ceo', subagentCatalog: [{ id: 'sub-cmo-a', name: 'cmo', mode: 'continuable' }] } },
        'sub-cmo-a': { values: { agentPreset: 'ceo' } },
      },
    }
    const useWorkspaces = <S>(sel: (v: {
      archivedSessionIds: readonly string[]
      workspaces: readonly { id: string; path: string; title: string; sessionIds: readonly string[] }[]
    }) => S) => sel({
      archivedSessionIds: ['archived-parent'],
      workspaces: [
        { id: 'ws-a', path: '/tmp/ws-a', title: 'ws-a', sessionIds: ['lead-ws-a'] },
        { id: 'ws-b', path: '/tmp/ws-b', title: 'ws-b', sessionIds: ['lead-ws-b'] },
      ],
    })

    // 预置工坊缓存指向已归档父会话下的子会话 archived-child-cult，验证 expandedArchivedSet 阻止自动重连
    window.sessionStorage.setItem('dsh-company-hq-cultivation:lead-ws-a:ceo:cfo', 'archived-child-cult')

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderSec = async (sec: HqSection, cultRole: 'cfo' | null = null) => {
      hqStore.select(sec)
      hqStore.selectCultivationRole(cultRole)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: <S>(sel: (v: 'cfo' | null) => S) => sel(hqStore.cultivationRole.getSnapshot() as 'cfo' | null),
          useWorkspaces,
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          selectCultivationRole: (r: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(r) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain, create: vi.fn() },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
    }

    try {
      await renderSec('overview')
      // BUG-607：DSH 0.2.2 macOS Desktop 要求占领顶部标题栏的 HQ 顶栏声明 data-window-drag。
      const hqHeader = host.querySelector(`.${companyHqCss['wk-hq-header']}`)
      expect(hqHeader?.hasAttribute('data-window-drag')).toBe(true)

      // 2026-12-09：班子卡墙已搬到「高管班子」页，名册断言在该页渲染后检查（见 hq-tabs-promise-vs-content）。
      await renderSec('cultivation')
      const cmoRow = host.querySelector('[data-hq-exec-card="cmo"]')
      const ceoRow = host.querySelector('[data-hq-exec-card="ceo"]')
      const cfoRow = host.querySelector('[data-hq-exec-card="cfo"]')
      // BUG-600：sub-cmo-a 继承 ceo 预设但名册为 cmo ⇒ CMO 必须为执行中，CEO 不得误标执行中；ws-b 的 sub-cfo-b（cwd=undefined）不得串台到 ws-a 的 CFO
      expect(cmoRow?.textContent).toContain('执行中')
      expect(ceoRow?.textContent).not.toContain('执行中')
      expect(cfoRow?.textContent).not.toContain('执行中')

      // BUG-601：工坊收到 expandedArchivedSet ⇒ 不会自动 retain 已归档父会话下的子会话 archived-child-cult
      await renderSec('cultivation', 'cfo')
      expect(retain).not.toHaveBeenCalledWith('archived-child-cult', expect.anything())
    } finally {
      window.sessionStorage.removeItem('dsh-company-hq-cultivation:lead-ws-a:ceo:cfo')
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-07：BUG-619 —— HqCultivationWorkshop 在 <SessionProvider> 仍挂载期间同步 reference.release() 抛 is released、
  // 忽略 DSH 0.2.2 openState==='error' 卡死伪 ready、open() 前预写 localStorage 在途中取消后泄漏脏键与未命名会话 ⇒ 三场景红；作用域门控+延迟释放+openState自愈+成功后写缓存后绿。
  // BUG-619
  it('BUG-619：按 DSH 0.2.2 SessionReference 契约避免 release 抛错、自愈 openState=error 并防取消写脏缓存', async () => {
    localStorage.clear()
    const listeners = new Map<string, Set<() => void>>()
    const mkStrictRef = (id: SessionId, opts: {
      openState?: 'open' | 'error'
      delayReady?: boolean
      onRename?: (title: string) => void
    } = {}) => {
      let live = true
      let resolveReady!: () => void
      let rejectReady!: (err: Error) => void
      const ready = opts.delayReady === true
        ? new Promise<void>((res, rej) => { resolveReady = res; rejectReady = rej })
        : Promise.resolve()
      const subs = listeners.get(id) ?? new Set<() => void>()
      listeners.set(id, subs)
      const sessionObj = {
        getSnapshot: () => ({ openState: opts.openState ?? 'open', openError: opts.openState === 'error' ? { message: 'corrupt' } : null }),
        rename: async (title: string) => { opts.onRename?.(title) },
      }
      const refObj = {
        id,
        sessionId: id,
        ready,
        get binding() {
          if (!live) throw new Error(`Session reference "${id}" is released`)
          return ({ session: sessionObj } as object) as ReturnType<HqPageProps['sessions']['retain']>['binding']
        },
        release: () => {
          if (!live) return
          live = false
          for (const fn of Array.from(subs)) fn()
          rejectReady?.(new Error(`Session reference "${id}" is released`))
        },
        [Symbol.dispose]: () => { refObj.release() },
        resolve: () =>{  resolveReady?.() },
        isLive: () => live,
        subscribe: (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn) } },
      }
      return refObj
    }

    const strictControls = new Map<string, ReturnType<typeof mkStrictRef>>()
    const StrictSessionProvider: HqPageProps['SessionProvider'] = ({ session, children }) => {
      if (session !== undefined) {
        void session.binding // Read binding on render; throws if released while mounted!
      }
      const ctrl = session === undefined ? undefined : strictControls.get(String(session.sessionId))
      useEffect(() => ctrl?.subscribe(() => {
        if (session !== undefined) void session.binding // Read binding synchronously if notified before unmount!
      }), [ctrl, session])
      return createElement('div', { 'data-strict-session-provider': session === undefined ? '' : String(session.sessionId) }, children)
    }

    // Scenario 1 & 2: stored broken session has openState='error' -> heals to fresh session; then switching mainSessionId releases
    // cleanly without throwing
    localStorage.setItem('dsh-company-hq-cultivation:lead-a:ceo', 'broken-cult-1')
    const brokenRef = mkStrictRef('broken-cult-1' as SessionId, { openState: 'error' })
    const healedRef = mkStrictRef('healed-cult-1' as SessionId, { openState: 'open' })
    const refB = mkStrictRef('cult-b-1' as SessionId, { openState: 'open' })
    strictControls.set('broken-cult-1', brokenRef)
    strictControls.set('healed-cult-1', healedRef)
    strictControls.set('cult-b-1', refB)
    const createCalls: string[] = []
    const retain = vi.fn((id: SessionId) => {
      if (id === 'broken-cult-1') return brokenRef
      if (id === 'healed-cult-1') return healedRef
      return refB
    })
    const create = vi.fn(async () => {
      createCalls.push('healed-cult-1')
      return 'healed-cult-1' as SessionId
    })

    const sessionsState = {
      byId: {
        'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/tmp/ws-a', updatedAt: 100, retainedBy: { mainView: 1 } },
        'lead-b': { id: 'lead-b' as SessionId, origin: 'human', cwd: '/tmp/ws-b', updatedAt: 90 },
      },
      projectionsBySession: {
        'lead-a': { values: { agentPreset: 'ceo' } },
        'lead-b': { values: { agentPreset: 'ceo' } },
      },
    }
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const startupStore = createStartupStore()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderWithSessions = async () => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
          selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain, create },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: StrictSessionProvider,
          renderSlot: () => createElement('div', { 'data-workshop-rendered': '1' }),
        })))
        for (let i = 0; i < 6; i += 1) await Promise.resolve()
      })
    }

    hqStore.selectCultivationRole('ceo')
    await renderWithSessions()
    expect(createCalls).toEqual(['healed-cult-1'])
    expect(localStorage.getItem('dsh-company-hq-cultivation:lead-a:ceo')).toBe('healed-cult-1')
    expect(host.querySelector('[data-strict-session-provider="healed-cult-1"]')).not.toBeNull()

    // Switch active mainView session -> MUST NOT throw "Session reference is released" while unmounting StrictSessionProvider
    sessionsState.byId['lead-a'] = { id: 'lead-a' as SessionId, origin: 'human', cwd: '/tmp/ws-a', updatedAt: 100 } as typeof sessionsState.byId['lead-a']
    sessionsState.byId['lead-b'] = { id: 'lead-b' as SessionId, origin: 'human', cwd: '/tmp/ws-b', updatedAt: 200, retainedBy: { mainView: 1 } } as typeof sessionsState.byId['lead-b']
    await renderWithSessions()
    expect(healedRef.isLive()).toBe(false)

    // Scenario 3: cancelling while new created session's reference.ready is still pending MUST NOT leak into localStorage
    await act(async () => { root.unmount() })
    localStorage.clear()
    const renamedAbort: string[] = []
    const delayedRef = mkStrictRef('abort-cult-1' as SessionId, {
      openState: 'open',
      delayReady: true,
      onRename: (title) => { renamedAbort.push(title) },
    })
    const host3 = document.createElement('div')
    document.body.append(host3)
    const root3 = createRoot(host3)
    const abortSessionsState = {
      byId: { 'lead-c': { id: 'lead-c' as SessionId, origin: 'human', cwd: '/tmp/ws-c', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: { 'lead-c': { values: { agentPreset: 'ceo' } } },
    }
    const hqStore3 = createHqSectionStore()
    hqStore3.select('cultivation')
    await act(async () => {
      root3.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore3.store.getSnapshot()),
        useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
        selectSection: (next: HqSection) => { hqStore3.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: (sel: (v: typeof abortSessionsState) => unknown) => sel(abortSessionsState),
        sessions: {
          retain: vi.fn(() => delayedRef),
          create: vi.fn(async () => 'abort-cult-1' as SessionId),
        },
        cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
        cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
        followEvents: async function* () {},
        readLedger: async () => ({ ok: true as const, text: '' }),
        readCatalog: async () => ({ ok: true as const, text: '' }),
        contextSources: emptyContextSources,
        openContext: async () => ({ ok: true as const }),
        openFinal: vi.fn(),
        startupStore: createStartupStore(),
        loadStartup: async () => {},
        saveStartup: async () => ({ ok: true as const }),
        resetStartup: async () => ({ ok: true as const }),
        SessionProvider: StrictSessionProvider,
        renderSlot: () => createElement('div', { 'data-workshop-rendered': '1' }),
      })))
    })
    const startBtn = [...host3.querySelectorAll('button')].find(btn => btn.textContent?.includes('启动培养对话'))
    await act(async () => {
      startBtn?.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    await act(async () => { root3.unmount() })
    expect(localStorage.getItem('dsh-company-hq-cultivation:lead-c:ceo')).toBeNull()
    host.remove()
    host3.remove()
  })

  // 负例留证 2026-12-07：BUG-622 —— CompanyHqPage 仅按 origin!=='subagent' 过滤后取活跃 mainView ⇒ 主视图停在工作区 B 的 subagent 上时回落更近更新的工作区 A
  // 并加载错公司文档红；沿 parentId 归到根会话 lead-b 后绿。BUG-622
  it('BUG-622：主视图为子代理会话时 HQ 锚定其根会话所在工作区 B 而非错切较新的工作区 A', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const sessionsState = {
      byId: {
        'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/tmp/ws-a', updatedAt: 999 },
        'lead-b': { id: 'lead-b' as SessionId, origin: 'human', cwd: '/tmp/ws-b', updatedAt: 10 },
        'sub-b': { id: 'sub-b' as SessionId, origin: 'subagent', parentId: 'lead-b', updatedAt: 50, retainedBy: { mainView: 1 } },
      },
      projectionsBySession: {
        'lead-a': { values: { agentPreset: 'ceo' } },
        'lead-b': { values: { agentPreset: 'ceo' } },
        'sub-b': { values: { agentPreset: 'vp-eng' } },
      },
    }
    const readCompanyDoc = vi.fn(async (id: SessionId) => ({ ok: true as const, text: `doc:${String(id)}`, eof: true }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          readCompanyDoc,
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: passthroughSessionProvider,
          renderSlot: () => null,
        })))
        await Promise.resolve()
      })
      expect(readCompanyDoc).toHaveBeenCalledWith('lead-b', expect.any(AbortSignal))
      expect(readCompanyDoc).not.toHaveBeenCalledWith('lead-a', expect.any(AbortSignal))
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-07：BUG-628 —— CompanyHqPage 混用 policyRes.eof===false 与 parsedPolicy.truncated ⇒ 仅 26 条红线（<40 行 eof=true）
  // 却误报「前 500 行被截断」红；拆分文件行数截断与条目上限提示后绿。BUG-628
  it('BUG-628：policy-lines 超 24 条但 eof=true 时只报条目上限，绝不误报前 500 行截断', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const startupStore = createStartupStore()
    const sessionsState = {
      byId: { 'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/tmp/ws-policy', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const linesText = Array.from({ length: 26 }, (_, idx) => `- **红线 ${String(idx + 1)}**：毛利不低于 ${String(25 + (idx % 5))}%`).join('\n')
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          readCompanyDoc: async () => ({ ok: true as const, text: '# Charter\n- company: Demo', eof: true }),
          readPolicyLines: async () => ({ ok: true as const, text: linesText, eof: true }),
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: passthroughSessionProvider,
          renderSlot: () => null,
        })))
        await Promise.resolve()
        await Promise.resolve()
      })
      const policyCard = host.querySelector('[data-hq-policy-lines-card]')
      const truncatedBanner = policyCard?.querySelector('[data-hq-policy-truncated]')?.textContent ?? ''
      expect(truncatedBanner).not.toBe('')
      expect(truncatedBanner).not.toContain('500')
      expect(truncatedBanner).toContain('24')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-09：HQ 页签名不兑现页内。把班子卡墙放回 overview 面板 ⇒ 本用例第 1/2 步红（overview 出现 6 张卡、
  // cultivation 为 0）；hq.tab.overview 改回「今日早报」或 hq.outcomes.title 改回「决策与成品档案」⇒ 页签名/页内标题断言红。
  // 2026-12-09 培养卡 S2 修订：深链带受控角色 ⇒ 直落培养专页（卡墙退场、锚点滚动删除）——恢复滚动或让深链落卡墙都红。
  it('HQ 页签名实对齐：班子卡归位「高管班子」、页签名 = 页内标题、深链直落培养专页（不滚动）', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const startRoleSession = vi.fn()
    const openRoleProfile = vi.fn()
    const scrollIntoView = vi.fn()
    const sessionsState = {
      byId: {
        'lead-a': {
          id: 'lead-a' as SessionId,
          origin: 'human',
          cwd: '/ws/alpha',
          updatedAt: 400,
          title: 'Alpha Lead',
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
      },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = async (dict: Record<CompanyKey, string> = zh, role: 'cfo' | null = null) => {
      hqStore.selectCultivationRole(role)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(dict),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: (sel: (v: 'cfo' | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot() as 'cfo' | null),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession,
          openRoleProfile,
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
    }

    try {
      // 1) 总览不再承接班子卡：只剩待拍板 / 进行中 / 示例场景
      hqStore.select('overview')
      await render()
      expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(0)
      expect(host.querySelector('[data-hq-executives]')).toBeNull()

      // 2) 班子卡归「高管班子」页，且仍在培养板之前（卡墙 = 该页的名片头）
      hqStore.select('cultivation')
      await render()
      const cards = [...host.querySelectorAll('[data-hq-exec-card]')]
      expect(cards).toHaveLength(6)
      const bench = host.querySelector('[data-hq-space="bench"]')!
      expect(cards.every(card => bench.contains(card))).toBe(true)
      // 培养卡 S2（走查修正）：null 态 = 只有卡墙，工坊锚点不挂载
      expect(host.querySelector('[data-hq-cultivation-anchor]')).toBeNull()

      // 3) 卡墙动作原样可用
      act(() => { (host.querySelector('[data-hq-start-role="vp-eng"]') as HTMLButtonElement).click() })
      expect(startRoleSession).toHaveBeenCalledWith('vp-eng', undefined)
      act(() => { (host.querySelector('[data-hq-role-profile="cfo"]') as HTMLButtonElement).click() })
      expect(openRoleProfile).toHaveBeenCalledWith('cfo', 'lead-a')

      // 4) 培养卡 S2：深链（带受控角色）进本页 ⇒ 直落培养专页（卡墙退场），全程零滚动（滚动逻辑已删）。
      ;(bench as HTMLElement).scrollIntoView = scrollIntoView
      hqStore.select('cultivation')
      await render(zh, 'cfo')
      expect(host.querySelector('[data-hq-cultivation-detail]')).not.toBeNull()
      expect(host.querySelector('[data-hq-executives]')).toBeNull()
      expect(scrollIntoView).toHaveBeenCalledTimes(0)
      await render(zh, 'cfo')
      expect(scrollIntoView).toHaveBeenCalledTimes(0)
      await render(zh, null)
      expect(host.querySelector('[data-hq-executives]')).not.toBeNull()
      expect(scrollIntoView).toHaveBeenCalledTimes(0)
      hqStore.select('overview')
      await render(zh, 'cfo')
      hqStore.select('cultivation')
      await render(zh, 'cfo')
      expect(host.querySelector('[data-hq-cultivation-detail]')).not.toBeNull()
      expect(scrollIntoView).toHaveBeenCalledTimes(0)

      // 5) 页签名：zh / en 各自成对，且 en 零 CJK
      // 字面量钉住（拿词典自比等于没钉）：改名 / 回退旧文案都必须红。
      const tabTexts = () => [...host.querySelectorAll('[role="tab"]')].map(tab => (tab.textContent ?? '').trim())
      expect(tabTexts()).toEqual(['要务', '决策与成品', '底牌与规矩', '高管班子'])
      await render(en)
      expect(tabTexts()).toEqual(['Priorities', 'Decisions & Outcomes', 'Charter & Rules', 'Executive Bench'])
      expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)
      await render(zh)

      // 6) 名 = 页内标题：决策与成品页的 H2 与页签名逐字一致
      hqStore.select('ledger')
      await render()
      const ledgerHeading = host.querySelector('[data-hq-space="outcomes"] h2')
      expect(ledgerHeading?.textContent).toBe('决策与成品')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-09（培养卡 S2 修订）：从聊天点「培养」而 HQ 尚未打开时冷挂载——深链直落培养专页
  //（卡墙退场）且零滚动（锚点滚动已随专页删除；恢复滚动即红）。
  it('HQ 深链：首次冷挂载带受控角色 ⇒ 直落培养专页且零滚动', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('cfo')
    const startupStore = createStartupStore()
    const mountScroll = vi.fn()
    // happy-dom 的 Element 未实现 scrollIntoView：临时挂一个可观测实现，退出时按原状还原（不 cast 原型）。
    const hadOwnScroll = Object.prototype.hasOwnProperty.call(Element.prototype, 'scrollIntoView')
    const originalScroll: unknown = Reflect.get(Element.prototype, 'scrollIntoView')
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: mountScroll, configurable: true, writable: true })
    const sessionsState = {
      byId: {
        'lead-a': {
          id: 'lead-a' as SessionId,
          origin: 'human',
          cwd: '/ws/alpha',
          updatedAt: 400,
          title: 'Alpha Lead',
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
      },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: (sel: (v: 'cfo' | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot() as 'cfo' | null),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      expect(host.querySelector('[data-hq-cultivation-detail]')).not.toBeNull()
      expect(host.querySelector('[data-hq-executives]')).toBeNull()
      expect(mountScroll).toHaveBeenCalledTimes(0)
    } finally {
      if (hadOwnScroll) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: originalScroll, configurable: true, writable: true })
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-09：页签不像页签。换回 SegmentedControl（无 data-size、标签只能纯文本）⇒ S2 用例红；
  // 把「返回对话」放回页签行（tablist 同容器）⇒ 位置断言红；角标写死或忽略有界 ⇒ 角标断言红。接回后绿。
  it('HQ 页签用上游页面级 SegmentedTabs：独占一行、返回链接前置、要务带待拍板角标', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const sessionsState = {
      byId: {
        'lead-a': {
          id: 'lead-a' as SessionId,
          origin: 'human',
          cwd: '/ws/alpha',
          updatedAt: 400,
          title: 'Alpha Lead',
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
      },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const pendingItems = [
      { kind: 'approval' as const, sessionId: 'lead-a', what: 'request_signoff: margin', whatToken: { kind: 'approval' as const, toolName: 'request_signoff', reason: 'margin' }, since: 10 },
      { kind: 'approval' as const, sessionId: 'lead-a', what: 'request_signoff: budget', whatToken: { kind: 'approval' as const, toolName: 'request_signoff', reason: 'budget' }, since: 11 },
    ]
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = async (overrides: { readonly pageHistory?: unknown; readonly pendingItems?: readonly unknown[] } = {}) => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel(overrides.pendingItems ?? pendingItems),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
          ...overrides,
        })))
      })
    }

    try {
      await render()
      const tablist = host.querySelector('[role="tablist"]') as HTMLElement
      // 1) 上游 SegmentedTabs：页面级页签（带 data-size），不是卡片内的模式开关
      expect(tablist.getAttribute('data-size')).toBe('sm')
      expect(tablist.parentElement?.querySelector('[data-hq-back]')).toBeNull()

      // 2) 「返回对话」是头部左上返回链接，且排在标题与页签之前
      const back = host.querySelector('[data-hq-back]') as HTMLButtonElement
      expect(back.textContent?.trim()).toBe(zh['hq.returnToChat'])
      const title = host.querySelector('header h1')!
      expect(back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(title.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      // 3) 每个页签的 id / aria-controls 与既有 tabpanel 命名保持一致
      const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
      expect(tabs.map(tab => tab.id)).toEqual([
        'company-hq-segments-overview',
        'company-hq-segments-ledger',
        'company-hq-segments-strategy',
        'company-hq-segments-cultivation',
      ])
      for (const tab of tabs) {
        expect(host.querySelector(`#${tab.getAttribute('aria-controls')!}`)?.getAttribute('role')).toBe('tabpanel')
      }

      // 4) 要务角标 = 待拍板数；其它页签无角标
      const overviewTab = tabs[0]!
      const badge = overviewTab.querySelector('[data-hq-pending-badge]')
      expect(badge?.textContent).toBe('2')
      expect(badge?.parentElement?.getAttribute('title')).toBe('2 项待你拍板')
      expect(tabs.slice(1).every(tab => tab.querySelector('[data-hq-pending-badge]') === null)).toBe(true)

      // 5) 待拍板清零时角标消失
      await render({ pendingItems: [] })
      expect(host.querySelector('[data-hq-pending-badge]')).toBeNull()

      // 6) 历史窗口被截断（有界）时角标只报下限，不假装精确
      await render({ pageHistory: async () => { throw new Error('history unavailable') } })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      const boundedBadge = host.querySelector('[data-hq-pending-badge]')
      expect(boundedBadge?.textContent).toBe('2+')
      expect(boundedBadge?.parentElement?.getAttribute('title')).toBe('至少 2 项待你拍板')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('2B-1 interface.md：multi-node 席位墙显示公开计数与勾选标题，single-host 不显示', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const viewerSeatsStore = createViewerSeatsStore()
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/kb/cfo/interface.md') {
        return {
          ok: true as const,
          eof: true,
          text: '---\nrole: cfo\nadoptedRules: 2\n---\n\n# Role interface card: cfo\n\n## Public titles\n\n- Margin floor check\n',
        }
      }
      return { ok: false as const, reason: 'missing' }
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const session = { id: 's-1' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const render = async (): Promise<void> => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: { 's-1': session }, projectionsBySession: {} }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore,
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    try {
      await render()
      expect(host.querySelector('[data-hq-interface-card]')).toBeNull()
      expect(readWorkspaceFile).not.toHaveBeenCalled()

      expect(viewerSeatsStore.applyText(JSON.stringify({
        enabled: true,
        self: 'ceo',
        seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
      }))).toBe(true)
      await render()
      expect(host.querySelector('[data-hq-interface-count="cfo"]')?.textContent).toBe('已采纳 2 条规矩')
      expect(host.querySelector('[data-hq-interface-titles="cfo"]')?.textContent).toContain('Margin floor check')
      expect(host.querySelector('[data-hq-interface-card="ceo"]')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('2B-2 四桶协作收件箱：multi-node 显示四桶、桶 2 不计入角标、支持更正/采纳/拒绝与远端席位提建议', async () => {
    const hqStore = createHqSectionStore()
    const viewerSeatsStore = createViewerSeatsStore()
    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'cfo',
      seats: {
        ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' },
        cfo: { mode: 'local' },
      },
    }))).toBe(true)
    const run = vi.fn(async (line: string) => ({ ok: true as const, text: `ok: ${line}` }))
    const openSession = vi.fn()
    const openInlineCoaching = vi.fn()
    const inboxJson = JSON.stringify({
      v: 1,
      lastNoticeSeq: 7,
      dutyAnswered: [
        {
          consultId: 'c-needs',
          dutySessionId: 'duty-needs-21',
          fromSeat: 'ceo',
          threadKey: 't1',
          promptSummary: 'Need owner pricing approval',
          replySummary: 'Waiting on owner',
          status: 'needs-owner',
          updatedAt: '2026-12-19T01:00:00Z',
        },
        {
          consultId: 'c-done',
          dutySessionId: 'duty-done-1',
          fromSeat: 'ceo',
          threadKey: 't2',
          promptSummary: 'Overnight cash question',
          replySummary: 'Shared cash band',
          status: 'tier1-answered',
          updatedAt: '2026-12-19T02:00:00Z',
        },
      ],
      suggestions: [
        {
          hubMessageId: 'm-1',
          suggestionId: 's-1',
          fromSeat: 'ceo',
          expectation: 'Lead with cash impact',
          body: 'Check runway first',
          chairmanPinned: true,
          localRecordId: 'rec-s1',
          status: 'open',
          createdAt: '2026-12-19T03:00:00Z',
        },
      ],
      outboundSuggestions: [
        {
          suggestionId: 'out-1',
          toSeat: 'ceo',
          localRecordId: 'rec-out-1',
          expectation: 'Summarize trade-offs',
          chairmanPinned: false,
          status: 'adopted',
          createdAt: '2026-12-19T02:30:00Z',
        },
      ],
      signoffRequests: [],
      corrections: [],
    })
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/collaboration-inbox.json') {
        return { ok: true as const, eof: true, text: inboxJson }
      }
      return { ok: false as const, reason: 'missing' }
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const session = { id: 's-cfo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'cfo' } }
    const render = async (): Promise<void> => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession,
          openInlineCoaching,
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: { 's-cfo': session }, projectionsBySession: {} }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore,
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    try {
      await render()
      expect(host.querySelector('[data-hq-four-buckets]')).not.toBeNull()
      // Bucket 1 durable fallback (1) + Bucket 3 open suggestion (1) = 2; Bucket 2 is non-blocking.
      expect(host.querySelector('[data-hq-pending-badge]')?.textContent).toBe('2')
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')?.textContent).toContain('Need owner pricing approval')
      expect(host.querySelector('[data-hq-bucket="duty-answered"]')?.textContent).toContain('Overnight cash question')
      expect(host.querySelector('[data-hq-chairman-pinned]')).not.toBeNull()

      // Bucket 2 non-waking duty correction
      const toggleCorrect = host.querySelector('[data-hq-duty-correct-toggle="c-done"]') as HTMLButtonElement
      await act(async () => { toggleCorrect.click() })
      const correctInput = host.querySelector('[data-hq-duty-correct-input="c-done"]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(correctInput, 'Revised cash range')
        correctInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const sendCorrect = host.querySelector('[data-hq-duty-correct-send="c-done"]') as HTMLButtonElement
      await act(async () => { sendCorrect.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/cultivation duty-correct c-done :: Revised cash range')

      // Bucket 3 adopt
      const adoptBtn = host.querySelector('[data-hq-suggestion-adopt="rec-s1"]') as HTMLButtonElement
      await act(async () => { adoptBtn.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/cultivation adopt rec-s1')

      // Bucket 3 reject inline
      const rejectToggle = host.querySelector('[data-hq-suggestion-reject-toggle="rec-s1"]') as HTMLButtonElement
      await act(async () => { rejectToggle.click() })
      const rejectInput = host.querySelector('[data-hq-suggestion-reject-input="rec-s1"]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(rejectInput, 'Already covered')
        rejectInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const rejectConfirm = host.querySelector('[data-hq-suggestion-reject="rec-s1"]') as HTMLButtonElement
      await act(async () => { rejectConfirm.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/cultivation reject rec-s1 :: Already covered')

      // Seat wall remote suggestion button + outbound receipt badge
      hqStore.select('cultivation')
      await render()
      expect(host.querySelector('[data-hq-outbound-suggestion="ceo"]')?.textContent).toContain('建议已采纳')
      const suggestCeoBtn = host.querySelector('[data-hq-suggest-role="ceo"]') as HTMLButtonElement
      await act(async () => { suggestCeoBtn.click() })
      expect(openInlineCoaching).toHaveBeenCalledWith({ sessionId: 's-cfo', defaultRole: 'ceo' })
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('2B-3 & 2B-4: 桶 4 预填本人根会话、远端请求签字与公司脉搏自愿开关', async () => {
    const hqStore = createHqSectionStore()
    const viewerSeatsStore = createViewerSeatsStore()
    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: {
        ceo: { mode: 'local' },
        cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' },
      },
    }))).toBe(true)
    const run = vi.fn(async (line: string) => ({ ok: true as const, text: `ok: ${line}` }))
    const startStarterMotion = vi.fn(() => 'started' as const)
    let pulseEnabled = false
    const inboxJson = JSON.stringify({
      v: 1,
      lastNoticeSeq: 3,
      dutyAnswered: [],
      suggestions: [],
      outboundSuggestions: [],
      signoffRequests: [{
        hubMessageId: 'm-sign',
        requestId: 'req-alpha',
        fromSeat: 'cfo',
        line: 'Margin line',
        summary: 'Approve alpha discount',
        deliverableSlug: 'alpha-deal',
        status: 'open',
        createdAt: '2026-12-19T04:00:00Z',
      }],
      corrections: [],
    })
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/collaboration-inbox.json') return { ok: true as const, eof: true, text: inboxJson }
      if (path === '.dsh-company/collaboration-pulse.json') {
        return {
          ok: true as const,
          eof: true,
          text: JSON.stringify({
            v: 1,
            enabled: pulseEnabled,
            updatedAt: '2026-12-19T05:00:00Z',
            finalDocs: 3,
            seats: pulseEnabled ? [{ seat: 'ceo', consults: 2, pending: 1 }] : [],
          }),
        }
      }
      return { ok: false as const, reason: 'missing' }
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const session = { id: 's-ceo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const render = async (): Promise<void> => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startStarterMotion,
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: { 's-ceo': session }, projectionsBySession: {} }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore,
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    try {
      await render()
      // Pulse disabled by default: card hidden, toggle turns it on
      expect(host.querySelector('[data-hq-company-pulse]')).toBeNull()
      const toggleOn = host.querySelector('[data-hq-pulse-toggle]') as HTMLButtonElement
      await act(async () => { toggleOn.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/company-settings pulse on')

      // Pulse enabled: metadata counts rendered
      pulseEnabled = true
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.querySelector('[data-hq-company-pulse]')?.textContent).toContain('共享终稿 3 份')
      expect(host.querySelector('[data-hq-company-pulse]')?.textContent).toContain('咨询 2 · 待办 1')

      // Bucket 4 open signoff -> own root session prefill with [deliverable: alpha-deal]
      const signBtn = host.querySelector('[data-hq-signoff-open="req-alpha"]') as HTMLButtonElement
      await act(async () => { signBtn.click() })
      expect(startStarterMotion).toHaveBeenCalledWith(
        'ceo',
        expect.stringContaining('[deliverable: alpha-deal]'),
        undefined,
      )
      expect(startStarterMotion).toHaveBeenCalledWith(
        'ceo',
        expect.stringContaining('[signoff-request: req-alpha]'),
        undefined,
      )

      // Seat wall remote signoff request form
      hqStore.select('cultivation')
      await render()
      const openReqForm = host.querySelector('[data-hq-request-signoff="cfo"]') as HTMLButtonElement
      await act(async () => { openReqForm.click() })
      const slugInput = host.querySelector('[data-hq-request-signoff-slug="cfo"]') as HTMLInputElement
      const lineInput = host.querySelector('[data-hq-request-signoff-line="cfo"]') as HTMLInputElement
      const summaryInput = host.querySelector('[data-hq-request-signoff-summary="cfo"]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(slugInput, 'beta-deal')
        slugInput.dispatchEvent(new Event('input', { bubbles: true }))
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(lineInput, 'Margin')
        lineInput.dispatchEvent(new Event('input', { bubbles: true }))
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(summaryInput, 'Approve beta')
        summaryInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const sendReq = host.querySelector('[data-hq-request-signoff-send="cfo"]') as HTMLButtonElement
      await act(async () => { sendReq.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/deliverables request-signoff cfo Margin --slug=beta-deal :: Approve beta')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

})
