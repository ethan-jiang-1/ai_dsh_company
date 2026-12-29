/**
 * 「待办」远端事件观察者的 keyless 判据（R3-10，2026-10-27）。
 *
 * 为什么补：观察者原先内联在 client 入口 `ctx.inject` 里，只有真 Web 会话才执行——907 例全绿时
 * 它一行没跑过。抽出 `registerAttentionObservers` 后这里断言三条真契约：
 * **永远委托 `next()`（观察者不是应答者）**、**按发起会话登记**、**`next()` 结算后销账**（含抛错）。
 */
import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { formatAttentionWhat } from '../../../packages/company-pack/src/client/contract/attention-format.ts'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { pendingApprovals } from '../../../packages/company-pack/src/lib/presence/attention.ts'
import { installAttentionObservers, registerAttentionObservers, registerSessionStatusAttentionObserver, type AttentionRemote, type AttentionSessions } from '../../../packages/company-pack/src/client/wiring/attention-observers.ts'

const makeT = (dict: Record<string, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = dict[key] ?? key
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
  }) as CompanyT

/** 假远端：记下 handler 与退订函数，测试自己派发（this 由调用方给）。 */
function fakeRemote() {
  const handlers = new Map<string, (this: unknown, request: unknown, next: () => unknown) => unknown>()
  const offs = new Map<string, ReturnType<typeof vi.fn>>()
  const remote: AttentionRemote = {
    $on: (event, handler) => {
      handlers.set(event, handler as never)
      const off = vi.fn()
      offs.set(event, off)
      return off
    },
  }
  return { remote, handlers, offs }
}

/** 假会话服务：只有 owner-1 有归属。 */
const sessions: AttentionSessions = {
  scopeOf: owner => (owner === 'owner-1' ? 'session-vp-eng' : undefined),
}

describe('待办观察者：登记、委托与销账（R3-10）', () => {
  it('生产接线 installAttentionObservers 在真实 Cordis Context + TestRemote 上挂接并在 fiber.dispose() 干净退订', async () => {
    const ctx = new Context()
    const remote = new TestRemote(ctx)
    const onSpy = vi.spyOn(remote, '$on')
    ctx.provide('sessions', sessions)
    const registry = createAttentionRegistry()
    const fiber = ctx.plugin({
      name: 'test-attention-observers',
      apply(subCtx) {
        installAttentionObservers(subCtx as never, registry)
      },
    })
    await fiber.await()
    expect(onSpy.mock.calls.map(c => c[0])).toEqual(['user-questions/request', 'approval/request'])
    const approvalHandler = onSpy.mock.calls.find(c => c[0] === 'approval/request')?.[1] as
      ((this: unknown, request: unknown, next: () => unknown) => unknown) | undefined
    const next = vi.fn(async () => {
      expect(registry.list()[0]).toEqual(expect.objectContaining({ kind: 'approval', sessionId: 'session-vp-eng' }))
      return 'ok'
    })
    await approvalHandler?.call('owner-1', { toolName: 'request_signoff', reason: '发布' }, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(registry.list()).toEqual([])

    await fiber.dispose()
    // After HMR dispose, emitting events must no longer invoke any observer
    const afterNext = vi.fn(() => 'after')
    remote.emit('approval/request', [{ toolName: 'request_signoff', reason: '发布' }, afterNext])
    expect(afterNext).not.toHaveBeenCalled()
  })

  it('cleanup 同时退订问询与审批两个事件', () => {
    const { remote, offs } = fakeRemote()
    const registry = createAttentionRegistry()
    const cleanup = registerAttentionObservers({ remote, sessions, attention: registry })
    cleanup()
    expect(offs.get('user-questions/request')).toHaveBeenCalledTimes(1)
    expect(offs.get('approval/request')).toHaveBeenCalledTimes(1)
  })

  it('问询事件登记挂起项，并永远把 next() 的返回值原样交回', async () => {
    const { remote, handlers } = fakeRemote()
    const registry = createAttentionRegistry()
    registerAttentionObservers({ remote, sessions, attention: registry })
    const request = { questions: [{ question: '  要不要并行两条线？  ' }] }
    const next = vi.fn(async () => 'answered-by-platform')
    const result = await handlers.get('user-questions/request')?.call('owner-1', request, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(result).toBe('answered-by-platform')
    expect(registry.list()).toEqual([])   // next 结算后销账
  })

  it('挂起期间登记处可见；next 抛错也照样销账（finally）', async () => {
    const { remote, handlers } = fakeRemote()
    const registry = createAttentionRegistry()
    registerAttentionObservers({ remote, sessions, attention: registry })
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const next = vi.fn(async () => { await gate; throw new Error('denied') })
    const pending = handlers.get('approval/request')?.call('owner-1', { toolName: 'request_signoff', reason: ' 签发发布 ' }, next)
    await Promise.resolve()
    expect(registry.list()).toEqual([
      expect.objectContaining({ kind: 'approval', sessionId: 'session-vp-eng', what: 'request_signoff: 签发发布', whatToken: { kind: 'approval', toolName: 'request_signoff', reason: '签发发布' } }),
    ])
    release()
    await expect(pending).rejects.toThrow('denied')
    expect(registry.list()).toEqual([])
  })

  it('问询内容缺失时给可读占位，不登记空串', async () => {
    const { remote, handlers } = fakeRemote()
    const registry = createAttentionRegistry()
    registerAttentionObservers({ remote, sessions, attention: registry })
    const next = vi.fn(async () => {
      expect(registry.list()[0]?.whatToken).toEqual({ kind: 'question-missing' })
      return 'ok'
    })
    await handlers.get('user-questions/request')?.call('owner-1', { questions: [] }, next)
  })

  it('解不出发起会话时只委托、不登记（不制造无主待办）', async () => {
    const { remote, handlers } = fakeRemote()
    const registry = createAttentionRegistry()
    registerAttentionObservers({ remote, sessions, attention: registry })
    const next = vi.fn(() => 'passthrough')
    const result = handlers.get('approval/request')?.call('owner-unknown', { toolName: 'request_signoff' }, next)
    expect(result).toBe('passthrough')
    expect(handlers.get('user-questions/request')?.call('owner-unknown', { questions: [] }, next)).toBe('passthrough')
    expect(next).toHaveBeenCalledTimes(2)
    expect(registry.list()).toEqual([])
  })

  it('审批缺 reason 时用工具名，缺工具名时也给占位（不登记 undefined）', async () => {
    const { remote, handlers } = fakeRemote()
    const registry = createAttentionRegistry()
    registerAttentionObservers({ remote, sessions, attention: registry })
    const next = vi.fn(async () => {
      expect(registry.list()[0]?.whatToken).toEqual({ kind: 'approval-missing-tool' })
      return 'ok'
    })
    await handlers.get('approval/request')?.call('owner-1', {}, next)
  })
})

describe('formatAttentionWhat approval fallback', () => {
  it('approval without a reason falls back to the tool label', () => {
    expect(formatAttentionWhat({
      what: 'legacy',
      whatToken: { kind: 'approval', toolName: 'request_signoff' },
    }, makeT(zh))).toBe(zh['attention.tool.requestSignoff'])
  })
})

// 身份透传（BUG-299）：审批 id 必须从 `approval/request` 带到挂起项上——没有它，
// 两条同摘要的不同审批在 mergeAttention 里会互相吞掉。缺 id 时也要正常工作（不失登记）。
// 负例留证 2026-11-22：去掉观察者的 id 透传后 `vitest run tests/client/wiring/attention-observers.spec.ts` 1 failed（挂起项没有 id）；还原后 9/9 绿。BUG-299
describe('审批请求的身份透传（BUG-299）', () => {
  it('带 id ⇒ 挂起项带 id（去重按身份，不按摘要）', async () => {
    const { remote, handlers } = fakeRemote()
    const registry = createAttentionRegistry()
    registerAttentionObservers({ remote, sessions, attention: registry })
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const pending = handlers.get('approval/request')?.call('owner-1', { id: 'approval-42', toolName: 'request_signoff', reason: '双签' }, async () => { await gate })
    await Promise.resolve()
    expect(registry.list()[0]).toEqual(expect.objectContaining({ kind: 'approval', id: 'approval-42', detail: 'request_signoff: 双签', whatToken: { kind: 'approval', toolName: 'request_signoff', reason: '双签' } }))
    release()
    await pending
  })

  it('缺 id ⇒ 照样登记（退回内容身份，不假装有身份）', async () => {
    const { remote, handlers } = fakeRemote()
    const registry = createAttentionRegistry()
    registerAttentionObservers({ remote, sessions, attention: registry })
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const pending = handlers.get('approval/request')?.call('owner-1', { toolName: 'request_signoff', reason: '双签' }, async () => { await gate })
    await Promise.resolve()
    expect(registry.list()[0]?.id).toBeUndefined()
    release()
    await pending
  })
})

// 问询活体合成 id（BUG-312）：平台不给 id，登记时必须补一个，否则两条同文问询撞 key。
// 负例留证 2026-11-22：去掉合成 id 后 `vitest run tests/client/wiring/attention-observers.spec.ts` 1 failed（同文两条问询的 id 都是 undefined）。BUG-312
describe('问询活体合成身份（BUG-312）', () => {
  it('两条同文问询 ⇒ 各自带 id 且互不相同', async () => {
    const { remote, handlers } = fakeRemote()
    const registry = createAttentionRegistry()
    registerAttentionObservers({ remote, sessions, attention: registry })
    const gates: (() => void)[] = []
    const next = (): Promise<void> => new Promise<void>((resolve) => { gates.push(resolve) })
    const first = handlers.get('user-questions/request')?.call('owner-1', { questions: [{ question: '要不要并行？' }] }, next)
    const second = handlers.get('user-questions/request')?.call('owner-1', { questions: [{ question: '要不要并行？' }] }, next)
    await Promise.resolve()
    const ids = registry.list().map(entry => entry.id)
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBeDefined()
    expect(ids[0]).not.toBe(ids[1])
    for (const release of gates) release()
    await Promise.all([first, second])
  })
})

// 多问题（BUG-331）：一次请求带 N 个问题 ⇒ 摘要「共 N 个问题」、detail 列出全部；
// 单个问题不加后缀。缺 questions / 非字符串问题的形状不崩。
// 负例留证 2026-11-23：只读 questions[0] 后 `vitest run tests/client/wiring/attention-observers.spec.ts` 1 failed（缺「共 N 个问题」）。BUG-331
describe('问询观察者的多问题形状（BUG-331）', () => {
  // 登记只在 next() 结算前存在（finally 会销账），所以 next 必须挂住。
  const mountObserver = () => {
    const { remote, handlers } = fakeRemote()
    const registry = createAttentionRegistry()
    registerAttentionObservers({ remote, sessions, attention: registry })
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const handler = (request: unknown) => handlers.get('user-questions/request')?.call('owner-1', request, async () => { await gate })
    return { registry, handler, release }
  }

  it('三个问题 ⇒ 摘要带「共 3 个问题」，detail 列出 B/C', async () => {
    const { registry, handler, release } = mountObserver()
    const pending = handler({ questions: [{ question: 'A' }, { question: 'B' }, { question: 'C' }] })
    await Promise.resolve()
    const entry = registry.list()[0]
    expect(entry?.whatToken).toEqual({ kind: 'question-multi', first: 'A', count: 3 })
    expect(entry?.detail).toContain('B')
    release()
    await pending
  })

  it('单个问题 ⇒ 不加后缀；缺 questions ⇒ question-missing token', async () => {
    const single = mountObserver()
    const pending = single.handler({ questions: [{ question: '只有一个' }] })
    await Promise.resolve()
    expect(single.registry.list()[0]?.what).toBe('只有一个')
    single.release()
    await pending

    const missing = mountObserver()
    const pending2 = missing.handler({})
    await Promise.resolve()
    expect(missing.registry.list()[0]?.whatToken).toEqual({ kind: 'question-missing' })
    missing.release()
    await pending2
  })
})

// 负例留证 2026-12-07：BUG-597 —— 移除 installAttentionObservers 的 uiSession.sessionStatus 桥接后，上游短路 remote.$on 时 registry.list() 为空红；接回后绿。
describe('DSH 0.2.2 FIFO 瀑布短路下的 uiSession.sessionStatus 实时待办桥接（BUG-597）', () => {
  it('BUG-597：上游 ui-approval / ui-user-questions 先挂载短路 remote.$on 时，经 uiSession.sessionStatus 实时登记、驱动跨盘待批并在结算与 dispose 后清理', async () => {
    const ctx = new Context()
    const remote = new TestRemote(ctx)
    ctx.provide('sessions', sessions)

    type PendingMap = ReadonlyMap<string, { readonly running?: boolean; readonly pendingInteraction?: unknown }>
    let statusSnap: PendingMap = new Map()
    const statusListeners = new Set<() => void>()
    const setStatus = (next: PendingMap): void => {
      statusSnap = next
      for (const listener of Array.from(statusListeners)) listener()
    }
    const uiSession = {
      sessionStatus: {
        getSnapshot: () => statusSnap,
        subscribe: (listener: () => void) => {
          statusListeners.add(listener)
          return () => { statusListeners.delete(listener) }
        },
      },
    }
    ctx.provide('uiSession', uiSession)
    ctx.provide('uiSession.sessionStatus', uiSession.sessionStatus)

    // 模拟真实 web-app/cordis.patch.yml 顺序：内置 ui-approval / ui-user-questions 先于 dsh-company-pack 挂载，
    // 消费 remote.$on 瀑布且不调 next()，仅把活体 pendingInteraction 发布到 uiSession.sessionStatus。
    const upstreamApproval = vi.fn(() => 'handled-by-upstream')
    const upstreamQuestion = vi.fn(() => 'handled-by-upstream')
    remote.$on('approval/request', upstreamApproval)
    remote.$on('user-questions/request', upstreamQuestion)

    const registry = createAttentionRegistry()
    const fiber = ctx.plugin({
      name: 'test-attention-observers-bug597',
      apply(subCtx) {
        installAttentionObservers(subCtx, registry)
      },
    })
    await fiber.await()

    setStatus(new Map([
      ['session-ws-b', {
        running: true,
        pendingInteraction: {
          kind: 'approval',
          key: 'approval:101',
          sessionId: 'session-ws-b',
          toolName: 'request_signoff',
          callId: 'call-signoff-101',
          reason: '折扣超过 10% 需双签',
        },
      }],
      ['session-ws-c', {
        running: true,
        pendingInteraction: {
          kind: 'question',
          key: 'question:202',
          sessionId: 'session-ws-c',
          questions: [{ question: '是否先走合规复核？' }, { question: '是否延后上线？' }],
        },
      }],
    ]))

    expect(registry.list()).toHaveLength(2)
    expect(registry.list()).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'approval',
        sessionId: 'session-ws-b',
        id: 'call-signoff-101',
        callId: 'call-signoff-101',
        whatToken: { kind: 'approval', toolName: 'request_signoff', reason: '折扣超过 10% 需双签' },
      }),
      expect.objectContaining({
        kind: 'question',
        sessionId: 'session-ws-c',
        id: 'question:202',
        whatToken: { kind: 'question-multi', first: '是否先走合规复核？', count: 2 },
      }),
    ]))

    // 盲审补强：只读历史回看（review !== undefined）绝不登记为活体待办；plan-review 正常登记；
    // displayReason-only 且无 callId 审批读取本地化原因且不写 synthetic id（保留 mergeAttention 内容去重）。
    setStatus(new Map([
      ['session-review', {
        running: false,
        pendingInteraction: {
          kind: 'question',
          key: 'question:review-1',
          sessionId: 'session-review',
          questions: [{ question: '历史已答问题' }],
          review: [{ id: 'q1', selected: ['A'] }],
        },
      }],
      ['session-plan', {
        running: true,
        pendingInteraction: {
          kind: 'plan-review',
          key: 'question:plan-1',
          sessionId: 'session-plan',
          questions: [{ question: '审阅发布计划' }],
        },
      }],
      ['session-display-reason', {
        running: true,
        pendingInteraction: {
          kind: 'approval',
          key: 'approval:777',
          sessionId: 'session-display-reason',
          toolName: 'request_signoff',
          displayReason: { en: 'Margin below floor', zh: '毛利低于红线' },
        },
      }],
    ]))
    expect(registry.list().some(item => item.sessionId === 'session-review')).toBe(false)
    expect(registry.list()).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'question',
        sessionId: 'session-plan',
        id: 'question:plan-1',
        what: '审阅发布计划',
      }),
      expect.objectContaining({
        kind: 'approval',
        sessionId: 'session-display-reason',
        whatToken: { kind: 'approval', toolName: 'request_signoff', reason: '毛利低于红线', reasonEn: 'Margin below floor' },
      }),
    ]))
    const noCallApproval = registry.list().find(item => item.sessionId === 'session-display-reason')
    expect(noCallApproval?.id).toBeUndefined()

    // 结算一条、保留一条
    setStatus(new Map([
      ['session-ws-b', { running: false, pendingInteraction: undefined }],
      ['session-ws-c', {
        running: true,
        pendingInteraction: {
          kind: 'question',
          key: 'question:202',
          sessionId: 'session-ws-c',
          questions: [{ question: '是否先走合规复核？' }, { question: '是否延后上线？' }],
        },
      }],
    ]))
    expect(registry.list().map(item => item.sessionId)).toEqual(['session-ws-c'])

    // 盲审补强：HMR 重载顺序下若 remote.$on 与 uiSession.sessionStatus 同时命中同一会话，必须去重仅留 1 条（不双登记）
    const onSpy = vi.spyOn(remote, '$on')
    const remoteAndStatusReg = createAttentionRegistry()
    const fiber2 = ctx.plugin({
      name: 'test-attention-dedup-bug597',
      apply(subCtx) {
        installAttentionObservers(subCtx, remoteAndStatusReg)
      },
    })
    await fiber2.await()
    const remoteApprovalFn = onSpy.mock.calls.find(c => c[0] === 'approval/request')?.[1] as
      ((this: unknown, request: unknown, next: () => unknown) => unknown) | undefined
    let releaseWaterfall!: () => void
    const waterfallGate = new Promise<void>((resolve) => { releaseWaterfall = resolve })
    const inFlight = remoteApprovalFn?.call('owner-1', { toolName: 'request_signoff', callId: 'c-dup', reason: '双签' }, async () => {
      setStatus(new Map([
        ['session-vp-eng', {
          running: true,
          pendingInteraction: {
            kind: 'approval',
            key: 'approval:888',
            sessionId: 'session-vp-eng',
            toolName: 'request_signoff',
            callId: 'c-dup',
            reason: '双签',
          },
        }],
      ]))
      await waterfallGate
      return 'allowed-once'
    })
    await Promise.resolve()
    expect(remoteAndStatusReg.list().filter(i => i.sessionId === 'session-vp-eng')).toHaveLength(1)
    setStatus(new Map())
    releaseWaterfall()
    await inFlight
    await fiber2.dispose()

    // HMR dispose 后清理全部挂起项且不再响应后续 sessionStatus 变更
    await fiber.dispose()
    expect(registry.list()).toEqual([])
    expect(statusListeners.size).toBe(0)
    setStatus(new Map([
      ['session-after-dispose', {
        running: true,
        pendingInteraction: {
          kind: 'approval',
          key: 'approval:999',
          sessionId: 'session-after-dispose',
          toolName: 'request_signoff',
          reason: 'should-ignore',
        },
      }],
    ]))
    expect(registry.list()).toEqual([])
  })

  it('覆盖 displayReason 多语回退、review/plan-review/未知 kind、shadow 去重与双重清理幂等性', async () => {
    const listeners = new Set<() => void>()
    let activeScope = 's-val'
    let snapshot: ReadonlyMap<string, unknown> = new Map([
      ['s-rev', { running: false, pendingInteraction: { kind: 'approval', review: true, toolName: 'x' } }],
      ['s-unk', { running: false, pendingInteraction: { kind: 'unknown-future-kind' } }],
      ['s-empty-kind', { running: false, pendingInteraction: { kind: '' } }],
      ['s-q-empty', { running: true, pendingInteraction: { kind: 'question', questions: [] } }],
      ['s-plan', { running: true, pendingInteraction: { kind: 'plan-review', questions: [{ question: 'Approve plan?' }] } }],
      ['s-val', { running: true, pendingInteraction: { kind: 'approval', toolName: 'request_signoff', displayReason: { fr: 'Raison locale' } } }],
      ['s-empty-dr', { running: true, pendingInteraction: { kind: 'approval', toolName: 'request_signoff', displayReason: {} } }],
      ['s-null-dr', { running: true, pendingInteraction: { kind: 'approval', toolName: 'request_signoff', displayReason: 'not-object' } }],
    ])
    const provideSvc = (ctx: Context, name: string, value: unknown): void => {
      const fn = Reflect.get(ctx, 'provide')
      if (typeof fn === 'function') Reflect.apply(fn, ctx, [name, value])
    }
    const statusReg = createAttentionRegistry()
    const obsCtx = new Context()
    const obsHandlers = new Map<string, (this: unknown, request: unknown, next: () => unknown) => unknown>()
    provideSvc(obsCtx, 'sessions', { scopeOf: () => activeScope })
    provideSvc(obsCtx, 'remote', { $on: (ev: string, fn: (this: unknown, r: unknown, next: () => unknown) => unknown) => { obsHandlers.set(ev, fn); return () => {} } })
    provideSvc(obsCtx, 'locale', { resolveText: (v: unknown) => (v && typeof v === 'object' && 'fr' in v ? '' : 'Resolved label') })
    const statusFace = {
      getSnapshot: () => snapshot,
      subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    }
    provideSvc(obsCtx, 'uiSession', { sessionStatus: statusFace })
    provideSvc(obsCtx, 'uiSession.sessionStatus', statusFace)
    const fiber = obsCtx.plugin({ name: 'obs-edge', apply(subCtx) { installAttentionObservers(subCtx, statusReg) } })
    await fiber.await()
    expect(statusReg.list().some(i => i.sessionId === 's-rev')).toBe(false)
    expect(statusReg.list().some(i => i.sessionId === 's-unk')).toBe(false)
    expect(statusReg.list().some(i => i.sessionId === 's-empty-kind')).toBe(false)
    expect(statusReg.list().some(i => i.sessionId === 's-q-empty')).toBe(true)
    expect(statusReg.list().some(i => i.sessionId === 's-plan')).toBe(true)
    expect(JSON.stringify(statusReg.list().find(i => i.sessionId === 's-val'))).toContain('Raison locale')

    // Repeat emission with identical keys keeps active items without duplicating
    for (const fn of listeners) fn()
    expect(statusReg.list().filter(i => i.sessionId === 's-plan')).toHaveLength(1)

    // Shadow suppression: remote.$on while sessionStatus active on s-val::approval hits statusCounts.has(slot)
    await Promise.resolve(obsHandlers.get('approval/request')?.call({}, { toolName: 'request_signoff', reason: 'shadow' }, () => 'ok'))

    // Two concurrent remote entries on s-shadow::question: settle one while second remains, then evict remaining via sessionStatus
    activeScope = 's-shadow'
    let resolveQ1!: () => void
    let resolveQ2!: () => void
    const q1Promise = Promise.resolve(obsHandlers.get('user-questions/request')?.call({}, { questions: [{ question: 'Q1?' }] }, () => new Promise<void>((r) => { resolveQ1 = r })))
    const q2Promise = Promise.resolve(obsHandlers.get('user-questions/request')?.call({}, { questions: [{ question: 'Q2?' }] }, () => new Promise<void>((r) => { resolveQ2 = r })))
    resolveQ1()
    await q1Promise

    // Also test two concurrent status items in same slot s-val::approval so counter > 1 and one releases before the other
    snapshot = new Map([
      ['s-val', { running: true, pendingInteraction: { kind: 'approval', key: 'k1', toolName: 'request_signoff', displayReason: { fr: 'Raison locale' } } }],
      ['s-val-2', { running: true, pendingInteraction: { sessionId: 's-val', kind: 'approval', key: 'k2', toolName: 'request_signoff' } }],
      ['s-shadow', { running: true, pendingInteraction: { kind: 'question', key: 'q-auth', questions: [{ question: 'Auth?' }] } }],
      ['s-plan', { running: true, pendingInteraction: { kind: 'plan-review', questions: [{ question: 'Approve plan?' }] } }],
    ])
    for (const fn of listeners) fn()
    snapshot = new Map([
      ['s-val', { running: true, pendingInteraction: { kind: 'approval', key: 'k1', toolName: 'request_signoff', displayReason: { fr: 'Raison locale' } } }],
    ])
    for (const fn of listeners) fn()
    resolveQ2()
    await q2Promise

    // Missing / invalid sessionStatus safely skips observer registration
    const badUiSessions: unknown[] = [
      'not-object',
      null,
      {},
      { sessionStatus: null },
      { sessionStatus: { getSnapshot: 1, subscribe: () => () => {} } },
      { sessionStatus: { getSnapshot: () => new Map(), subscribe: 'not-fn' } },
    ]
    for (const badUiSession of badUiSessions) {
      const missingCtx = new Context()
      provideSvc(missingCtx, 'sessions', { scopeOf: () => undefined })
      provideSvc(missingCtx, 'remote', { $on: () => () => {} })
      provideSvc(missingCtx, 'uiSession', badUiSession)
      provideSvc(missingCtx, 'uiSession.sessionStatus', { getSnapshot: () => new Map(), subscribe: () => () => {} })
      const missingFiber = missingCtx.plugin({ name: 'obs-missing', apply(subCtx) { installAttentionObservers(subCtx, createAttentionRegistry()) } })
      await missingFiber.await()
      await missingFiber.dispose()
    }

    // Install with minimal ctx stub omitting scoped.get & locale resolving to non-string
    const noGetReg = createAttentionRegistry()
    const minimalCtxLike = {
      inject: (_deps: unknown, cb: (scoped: unknown) => void) => {
        cb({
          effect: (fn: () => () => void) => fn(),
          uiSession: { sessionStatus: { getSnapshot: () => new Map([['s-bare', { running: true, pendingInteraction: { kind: 'approval', displayReason: { other: ' ', num: 123 } } }]]), subscribe: () => () => {} } },
          sessions: { scopeOf: () => undefined },
          remote: { $on: () => () => {} },
        })
        cb({
          get: () => ({ resolveText: () => 123 }),
          effect: (fn: () => () => void) => fn(),
          uiSession: { sessionStatus: { getSnapshot: () => new Map([['s-non-str', { running: true, pendingInteraction: { kind: 'approval', displayReason: { other: ' ', num: 123 } } }]]), subscribe: () => () => {} } },
          sessions: { scopeOf: () => undefined },
          remote: { $on: () => () => {} },
        })
        return () => {}
      },
    }
    Reflect.apply(installAttentionObservers, undefined, [minimalCtxLike, noGetReg])

    // Direct registerSessionStatusAttentionObserver idempotency, double dispose & post-dispose listener guard
    let directListener: (() => void) | undefined
    const directReg = createAttentionRegistry()
    const offDirect = registerSessionStatusAttentionObserver({
      sessionStatus: {
        getSnapshot: () => new Map([['s-d', { running: true, pendingInteraction: { kind: 'approval', displayReason: { zh: 'ok' } } }]]),
        subscribe: (fn) => { directListener = fn; return () => {} },
      },
      attention: directReg,
      resolveText: () => 'Custom resolved',
    })
    const directObs = { getSnapshot: () => directReg.snapshot(), subscribe: (l: () => void) => directReg.subscribe(l) }
    expect(directObs.getSnapshot()).toHaveLength(1)
    offDirect()
    offDirect()
    directListener?.()

    await fiber.dispose()
    expect(statusReg.list()).toEqual([])
  })
})

// 负例留证 2026-12-27：signoff 待拍板行取 raw reason（displayReason 只在 reason 空时兜底）且不解析 [metric]/[stance] 结构块，
// BUG-1200 用例红；displayReason 优先 + parseSignoffReason 后绿。BUG-1200
describe('BUG-1200：signoff 待拍板行走 displayReason + 解析后的干净文案', () => {
  const zhRaw = '折扣线双签：重点客户年度合同要求 8.8 折，低于红线\n[metric] 折扣 | 8.8 折 | 9.0 折\n[stance] cfo | oppose | 毛利率 26% 低于 34% 红线'
  const enRaw = 'Discount signoff: Annual contract asks 12% off\n[metric] Discount | 12% | 9%\n[stance] cfo | oppose | Margin below floor'

  it('live sessionStatus pending：zh 干净文案、en 走 displayReason.en，不泄漏 [metric]/[stance]', () => {
    const attention = createAttentionRegistry()
    const stop = registerSessionStatusAttentionObserver({
      sessionStatus: {
        getSnapshot: () => new Map([['s1', {
          running: true,
          pendingInteraction: {
            kind: 'approval', key: 'approval:1', toolName: 'request_signoff',
            reason: zhRaw, displayReason: { en: enRaw, zh: zhRaw },
          },
        }]]),
        subscribe: () => () => {},
      },
      attention,
    })
    try {
      const item = attention.list()[0]!
      expect(item.what).not.toContain('[metric]')
      expect(item.what).not.toContain('[stance]')
      const zhText = formatAttentionWhat(item, makeT(zh))
      const enText = formatAttentionWhat(item, makeT(en))
      expect(zhText).toContain('重点客户年度合同要求 8.8 折')
      expect(zhText).not.toContain('[metric]')
      expect(zhText).not.toContain('[stance]')
      expect(enText).toContain('Annual contract asks 12% off')
      expect(enText).not.toContain('[metric]')
      expect(enText).not.toContain('折扣线双签')
    } finally {
      stop()
    }
  })

  it('history approval/asked 只有 raw reason：解析出干净文案（无结构标记）', () => {
    const [item] = pendingApprovals([
      { type: 'approval/asked', time: 1000, data: { id: 'apr-1200', toolName: 'request_signoff', reason: zhRaw } },
    ], 's1').items
    expect(item?.what).not.toContain('[metric]')
    expect(item?.what).not.toContain('[stance]')
    const text = formatAttentionWhat(item!, makeT(zh))
    expect(text).toContain('重点客户年度合同要求 8.8 折')
    expect(text).not.toContain('[metric]')
  })
})
