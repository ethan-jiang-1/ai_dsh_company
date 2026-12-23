// 负例留证 2026-11-24：让 listSessions 对未知 cwd 返回 ok:true 空列表 ⇒ 本用例红。BUG-366
// 负例留证 2026-11-27：去掉 openContext 文件分支的 returnToMain / mounted 等待守卫 ⇒ HQ 态点击打开背景文件直弹 sidebarRight: no session surface is
// mounted（BUG-393）；还原后绿。BUG-393
// 负例留证 2026-12-04：openOnSessionSurface 同步返回 void 且超时定时器不调 onError ⇒ BUG-461 openContext 假返回 { ok: true } 并吞掉异步错与超时；收紧后绿。BUG-461
/**
 * 培养背景接线的直测（2026-11-03 D2/D5 抽出后）：会话/成品引用 → 背景源 + 「打开原文」。
 *
 * 病类：这些分支原本住 `client/index.ts` 的 apply 闭包（branch 12%），只有 whole-client 间接覆盖；
 * 「点了没反应」的三种现场（会话已删 / 原文不在 / stat 抛错）没有 keyless 证据。
 * 证明边界：不证 slot 注册、remote 真装配与 UI 呈现（→ company-client-composition / ui-scene）。
 */
import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { RemoteError, TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { makeContextWiring } from '../../../packages/company-pack/src/client/contract/context-wiring.ts'
import { openOnSessionSurface, trackReturnToMain } from '../../../packages/company-pack/src/client/contract/sidebar-right-guard.ts'
import { sessionFileAddress } from '../../../packages/company-pack/src/lib/deliverables/deliverables-address.ts'

function makeScoped(over: Record<string, unknown> = {}) {
  const ctx = new Context()
  const stat = vi.fn(async () => ({ ok: true }))
  const remote = new TestRemote(ctx, { workspaceFiles: { stat } })
  return {
    sessions: {
      list: { getSnapshot: () => ({ byId: { 'session-1': { id: 'session-1' } } }) },
      subagentAddress: vi.fn(() => undefined),
    },
    uiWorkspace: { openSession: vi.fn() },
    sidebarRight: { openResource: vi.fn() },
    remote,
    ...over,
  }
}

const leadOf = () => 'lead-session'
const rawFollow = async function* () {}
const readCatalog = async () => null

const wiringFor = (scoped: ReturnType<typeof makeScoped>) =>
  makeContextWiring(scoped as never, leadOf as never, rawFollow as never, readCatalog as never) as unknown as {
    readonly openContext: (sessionId: string, context: unknown) => Promise<{ readonly ok: boolean; readonly problem?: string }>
    readonly contextSources: (sessionId: string) => {
      readonly listSessions: (id: string, role?: string) => { readonly ok: boolean; readonly value: readonly unknown[] }
    }
  }

const sessionContext = (over = {}) => ({ kind: 'session', ref: 'session-1', title: 't', excerpt: '', ...over })
const fileContext = (over = {}) => ({ kind: 'deliverable', ref: 'kb/x.md', title: 't', excerpt: '', ...over })

describe('makeContextWiring / openContext', () => {
  it('会话在列表里 → openSession(ref)', async () => {
    const scoped = makeScoped()
    const wiring = wiringFor(scoped)
    await expect(wiring.openContext('session-1', sessionContext())).resolves.toEqual({ ok: true })
    expect(scoped.uiWorkspace.openSession).toHaveBeenCalledWith('session-1')
  })

  it('会话不在 → 可操作 problem，不导航', async () => {
    const scoped = makeScoped()
    const wiring = wiringFor(scoped)
    const result = await wiring.openContext('session-1', sessionContext({ ref: 'gone' }))
    expect(result).toEqual({ ok: false, problem: '这个会话现在打不开了（可能已删除）。' })
    expect(scoped.uiWorkspace.openSession).not.toHaveBeenCalled()
  })

  it('subagent child：不在 byId 但 subagentAddress 认识 → parent/child/mode 导航', async () => {
    const scoped = makeScoped({
      sessions: {
        list: { getSnapshot: () => ({ byId: {} }) },
        subagentAddress: vi.fn(() => ({ parentSessionId: 'parent' })),
      },
    })
    const wiring = wiringFor(scoped)
    await expect(wiring.openContext('session-1', sessionContext({
      ref: 'child', parentSessionId: 'parent', mode: 'continuable',
    }))).resolves.toEqual({ ok: true })
    expect(scoped.uiWorkspace.openSession).toHaveBeenCalledWith({
      parentSessionId: 'parent', childSessionId: 'child', mode: 'continuable',
    })
  })

  it('subagent child 缺 mode → 导航回退 unknown', async () => {
    const scoped = makeScoped({
      sessions: {
        list: { getSnapshot: () => ({ byId: {} }) },
        subagentAddress: vi.fn(() => ({ parentSessionId: 'parent' })),
      },
    })
    const wiring = wiringFor(scoped)
    await wiring.openContext('session-1', sessionContext({ ref: 'child', parentSessionId: 'parent' }))
    expect(scoped.uiWorkspace.openSession).toHaveBeenCalledWith({
      parentSessionId: 'parent', childSessionId: 'child', mode: 'unknown',
    })
  })

  it('成品/文件 stat ok → openResource(sessionFileAddress(lead, ref))', async () => {
    const scoped = makeScoped()
    const wiring = wiringFor(scoped)
    await expect(wiring.openContext('session-1', fileContext() as never)).resolves.toEqual({ ok: true })
    expect(scoped.sidebarRight.openResource).toHaveBeenCalledWith(sessionFileAddress('lead-session', 'kb/x.md'))
  })

  it('文件 stat !ok → 原文不在 problem', async () => {
    const scoped = makeScoped({
      remote: new TestRemote(new Context(), { workspaceFiles: { stat: vi.fn(async () => ({ ok: false })) } }),
    })
    const wiring = wiringFor(scoped)
    await expect(wiring.openContext('session-1', fileContext()))
      .resolves.toEqual({ ok: false, problem: '原文不在了（文件可能已归档/移动）。' })
    expect(scoped.sidebarRight.openResource).not.toHaveBeenCalled()
  })

  it('stat 抛 RemoteError → 打不开原文，保留错误原话', async () => {
    const scoped = makeScoped({
      remote: new TestRemote(new Context(), { workspaceFiles: { stat: vi.fn(async () => { throw new RemoteError('gateway/internal', 'boom', {}) }) } }),
    })
    const wiring = wiringFor(scoped)
    await expect(wiring.openContext('session-1', fileContext()))
      .resolves.toEqual({ ok: false, problem: '打不开原文：boom' })
  })

  it('HQ 面板占位时 openContext 文件分支先切回会话并在 mounted 就绪后开右栏（BUG-393）', async () => {
    let mountedSession: string | undefined = undefined
    const listeners = new Set<() => void>()
    const openResource = vi.fn(() => {
      if (mountedSession === undefined) throw new Error('sidebarRight: no session surface is mounted')
    })
    const returnToMain = vi.fn(() => {
      mountedSession = 'session-1'
      for (const l of listeners) l()
    })
    const scoped = makeScoped({
      sidebarRight: {
        mounted: {
          getSnapshot: () => mountedSession,
          subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
        },
        openResource,
      },
    })
    const wiring = makeContextWiring(scoped as never, leadOf as never, rawFollow as never, readCatalog as never, returnToMain)
    await expect(wiring.openContext('session-1' as never, fileContext() as never)).resolves.toEqual({ ok: true })
    expect(returnToMain).toHaveBeenCalledOnce()
    expect(openResource).toHaveBeenCalledWith(sessionFileAddress('lead-session', 'kb/x.md'))
  })

  it('openResource 抛错时经 onError 转回 { ok: false, problem }（BUG-393）', async () => {
    const scoped = makeScoped({
      sidebarRight: {
        openResource: () => { throw new Error('openResource failed') },
      },
    })
    const wiring = makeContextWiring(scoped as never, leadOf as never, rawFollow as never, readCatalog as never)
    await expect(wiring.openContext('session-1' as never, fileContext() as never))
      .resolves.toEqual({ ok: false, problem: '打不开原文：openResource failed' })
  })
})

// 负例留证 2026-11-24：删掉 `makeCultivationContextSources.listSessions` 的 `projected.problem` 早退后 `vitest run
// tests/client/wiring/company-context-wiring.spec.ts` 1 failed（当前会话不在快照时返回 ok:true 而不是 fail-closed）；还原后 8/8 绿。BUG-366
describe('makeContextWiring / contextSources', () => {
  it('listSessions：当前会话不在快照里 ⇒ ok:false + 原因（fail-closed，BUG-366）', () => {
    const scoped = makeScoped({ sessions: { list: { getSnapshot: () => ({ byId: {} }) }, subagentAddress: vi.fn() } })
    const wiring = wiringFor(scoped)
    const result = wiring.contextSources('session-1').listSessions('session-1')
    expect(result.ok).toBe(false)
    expect((result as { readonly problem?: string }).problem).toBeTruthy()
  })

  // 负例留证 2026-12-23：BUG-1107 —— openContext 对 state.byId[context.ref] 未做 Object.hasOwn，constructor/toString 误判会话存在。
  it('BUG-1107：openContext 拒绝 constructor / toString 原型键而不调 openSession', async () => {
    const openSession = vi.fn()
    const scoped = makeScoped({
      sessions: { list: { getSnapshot: () => ({ byId: {} }) }, subagentAddress: vi.fn() },
      uiWorkspace: { openSession },
    })
    const wiring = wiringFor(scoped)
    const res = await wiring.openContext('session-1', { kind: 'session', ref: 'constructor' })
    expect(res.ok).toBe(false)
    const resToString = await wiring.openContext('session-1', { kind: 'session', ref: 'toString' })
    expect(resToString.ok).toBe(false)
    expect(openSession).not.toHaveBeenCalled()
  })
})

describe('sidebar-right-guard / openOnSessionSurface & trackReturnToMain', () => {
  it('覆盖 subscribe 期间仍未就绪通知、subscribe 内同步就绪与 trackReturnToMain 卸载清理', async () => {
    // 1. listener fires once while still undefined, then fires when mounted
    let mounted: string | undefined = undefined
    const listeners = new Set<() => void>()
    const action = vi.fn()
    const onSuccess = vi.fn()
    const pending = openOnSessionSurface(
      { mounted: { getSnapshot: () => mounted, subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } } } },
      () => {},
      action,
      undefined,
      onSuccess,
    )
    for (const fn of listeners) fn() // still undefined -> ignored
    expect(action).not.toHaveBeenCalled()
    mounted = 's-1'
    for (const fn of listeners) fn()
    await expect(pending).resolves.toEqual({ ok: true })
    expect(action).toHaveBeenCalledOnce()
    expect(onSuccess).toHaveBeenCalledOnce()

    // 1.5 mounted fires listener twice after unmount -> second cleanup() hits done guard safely
    let lateMounted: string | undefined = undefined
    const lateListeners = new Set<() => void>()
    const lateAction = vi.fn()
    const latePending = openOnSessionSurface(
      { mounted: { getSnapshot: () => lateMounted, subscribe: (fn) => { lateListeners.add(fn); return () => {} } } },
      () => {},
      lateAction,
    )
    lateMounted = 's-late'
    for (const fn of lateListeners) { fn(); fn() }
    await expect(latePending).resolves.toEqual({ ok: true })
    expect(lateAction).toHaveBeenCalledOnce()

    // 2. mounted flips ready synchronously during subscribe registration
    let syncMounted: string | undefined = undefined
    const syncAction = vi.fn()
    await expect(openOnSessionSurface(
      {
        mounted: {
          getSnapshot: () => syncMounted,
          subscribe: () => {
            syncMounted = 's-sync'
            return () => {}
          },
        },
      },
      () => {},
      syncAction,
    )).resolves.toEqual({ ok: true })
    expect(syncAction).toHaveBeenCalledOnce()

    // 3. trackReturnToMain wires layout.selectPanel(null) and cleans up on fiber dispose
    const ctx = new Context()
    const selectPanel = vi.fn()
    ctx.provide('layout', { selectPanel })
    let returnToMain!: () => void
    const fiber = ctx.plugin({
      name: 'test-track-return',
      apply(subCtx) {
        returnToMain = trackReturnToMain(subCtx as never)
      },
    })
    await fiber.await()
    returnToMain()
    expect(selectPanel).toHaveBeenCalledWith(null)
    await fiber.dispose()
    returnToMain()
    expect(selectPanel).toHaveBeenCalledTimes(1)
  })

  it('makeContextWiring 按 language 回调切换中英文错误文案', async () => {
    let lang: 'zh' | 'en' = 'en'
    const scoped = makeScoped()
    const wiring = makeContextWiring(
      scoped as never,
      leadOf as never,
      rawFollow as never,
      readCatalog as never,
      undefined,
      () => lang,
    )
    const enResult = await wiring.openContext('session-1' as never, sessionContext({ ref: 'gone' }) as never)
    expect(enResult.ok).toBe(false)
    if (!enResult.ok) expect(enResult.problem).not.toMatch(/[\u4e00-\u9fff]/)

    lang = 'zh'
    const zhResult = await wiring.openContext('session-1' as never, sessionContext({ ref: 'gone' }) as never)
    expect(zhResult).toEqual({ ok: false, problem: '这个会话现在打不开了（可能已删除）。' })
  })

  it('BUG-461：mounted 初始 undefined 时，后续 action 抛错或超时 1500ms 使 openContext 返回 { ok: false, problem } 而非假 ok:true', async () => {
    vi.useFakeTimers()
    try {
      // 1. mounted 随后就绪，但 openResource 抛异步错误
      let mounted: string | undefined = undefined
      const listeners = new Set<() => void>()
      const scopedThrow = makeScoped({
        sidebarRight: {
          mounted: {
            getSnapshot: () => mounted,
            subscribe: (fn: () => void) => {
              listeners.add(fn)
              return () => { listeners.delete(fn) }
            },
          },
          openResource: vi.fn(() => { throw new Error('surface open failed') }),
        },
      })
      const wiringThrow = makeContextWiring(
        scopedThrow as never,
        leadOf as never,
        rawFollow as never,
        readCatalog as never,
        vi.fn(),
        () => 'zh',
      )
      const throwPromise = wiringThrow.openContext('session-1' as never, fileContext() as never)
      await Promise.resolve()
      await Promise.resolve()
      mounted = 's-ready'
      for (const fn of listeners) fn()
      const throwResult = await throwPromise
      expect(throwResult.ok).toBe(false)
      if (!throwResult.ok) expect(throwResult.problem).toContain('surface open failed')

      // 2. mounted 超时 1500ms 仍未就绪 → onError 收到超时且 openContext 返回 { ok: false, problem }
      const timeoutListeners = new Set<() => void>()
      const scopedTimeout = makeScoped({
        sidebarRight: {
          mounted: {
            getSnapshot: () => undefined,
            subscribe: (fn: () => void) => {
              timeoutListeners.add(fn)
              return () => { timeoutListeners.delete(fn) }
            },
          },
          openResource: vi.fn(),
        },
      })
      const wiringTimeout = makeContextWiring(
        scopedTimeout as never,
        leadOf as never,
        rawFollow as never,
        readCatalog as never,
        vi.fn(),
        () => 'en',
      )
      const timeoutPromise = wiringTimeout.openContext('session-1' as never, fileContext() as never)
      await Promise.resolve()
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(1_550)
      const timeoutResult = await timeoutPromise
      expect(timeoutResult.ok).toBe(false)
      if (!timeoutResult.ok) expect(timeoutResult.problem.toLowerCase()).toContain('timeout')
    } finally {
      vi.useRealTimers()
    }
  })

  // 负例留证 2026-12-04：BUG-482 —— openContext('session') 只调 openSession 未调 returnToMain，HQ 全屏面板不收起 ⇒ 本用例红；修复后绿。BUG-482
  it('BUG-482：openContext(session) 成功打开会话后调用 returnToMain 收起 HQ', async () => {
    const returnToMain = vi.fn()
    const scoped = makeScoped({
      sessions: {
        list: { getSnapshot: () => ({ byId: { 'session-1': { id: 'session-1' } } }) },
        subagentAddress: vi.fn(),
      },
    })
    const wiring = makeContextWiring(
      scoped as never,
      leadOf as never,
      rawFollow as never,
      readCatalog as never,
      returnToMain,
      () => 'zh',
    )
    await expect(wiring.openContext('session-1' as never, sessionContext() as never)).resolves.toEqual({ ok: true })
    expect(scoped.uiWorkspace.openSession).toHaveBeenCalledWith('session-1')
    expect(returnToMain).toHaveBeenCalledTimes(1)
  })

  it('contextSources 仅映射字段完整的会话条目，openContext 捕获非 Error 抛出', async () => {
    const scoped = {
      sessions: {
        list: {
          getSnapshot: () => ({
            byId: {
              'complete-1': { id: 'complete-1', cwd: '/ws/a', displayTitle: 'Ready', running: false, blank: false, updatedAt: 42 },
              'complete-2': { id: 'complete-2', cwd: '/ws/a', displayTitle: 'Peer', running: false, blank: false, updatedAt: 41 },
              'incomplete-1': { id: 'incomplete-1', cwd: '/ws/a', displayTitle: 'Missing' },
            },
          }),
        },
        subagentAddress: vi.fn(() => undefined),
      },
      uiWorkspace: { openSession: vi.fn() },
      sidebarRight: { openResource: vi.fn() },
      remote: {
        workspaceFiles: {
          stat: vi.fn(async () => { throw 'string-boom' }),
        },
      },
    }
    const wiring = makeContextWiring(scoped, id => id, async function* () {}, async () => ({ ok: false as const, reason: 'ENOENT' }))
    const listed = wiring.contextSources('complete-1' as Parameters<typeof wiring.contextSources>[0]).listSessions('complete-1')
    expect(listed.ok).toBe(true)
    if (listed.ok) {
      expect(listed.value.map(item => item.sessionId)).toEqual(['complete-1', 'complete-2'])
    }
    const failed = await wiring.openContext(
      'complete-1' as Parameters<typeof wiring.openContext>[0],
      { kind: 'deliverable', ref: 'kb/x.md', title: 't', excerpt: '' },
    )
    expect(failed).toEqual({ ok: false, problem: '打不开原文：string-boom' })
  })
})
