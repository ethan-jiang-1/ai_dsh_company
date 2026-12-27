/**
 * `workspace_doors` 工具与门投影接线（2026-11-03 第六轮 F 批）。
 *
 * 为什么补：`src/host/workspace/workspace-doors.ts`（87 行，BUG-002 的双 CEO 检测面）此前只在
 * `host-composition.spec.ts` 里被**点名**（工具名在场），行为没有直接判据；`tests/lib/presence/doors.spec.ts`
 * 只测纯函数 `doorsFromSessions`。本 spec 把「会话事件 → 进程内事实表 → 工具按当前 cwd 过滤 → 输出
 * preset 行与 duplicateWarning」整条接线钉住。
 *
 * 证明不了：真实 DSH 会话事件（类型由 vendor 声明，这里注入最小形状）；跨进程（DSH_HOME 维度不在本层）。
 *
 * 负例留证 2026-11-03：删掉 `workspace-doors.ts` 的 `if (summary.origin === 'subagent') return`（只追根会话）
 *   → `× subagent 会话不进门投影（只追根会话）` 红（委派 child 被当成第二扇 CEO 门）；还原 → 4 passed。
 */
import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { registerWorkspaceDoors } from '../../../packages/company-pack/src/host/workspace/workspace-doors.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'

// 负例留证 2026-11-03：删掉 workspace-doors.ts 的 `if (summary.origin === 'subagent') return`（BUG-002 只追根会话）
// → 「subagent 会话不进门投影」用例红（委派 child 被当成第二扇 CEO 门）；还原 → 4 passed。
// 负例留证 2026-12-04：若 registerWorkspaceDoors 不补扫冷持久会话、不监听 agent-preset/selected、也不规范化 cwd ⇒ 重启后漏冷双门、重选 preset 不刷新、symlink 路径失配，
// BUG-462 红；全补齐后绿。BUG-462
// 负例留证 2026-12-04：BUG-475 —— 冷水合只读 record.header.agentPreset 而不查 observeSession 投影与 archivedSessionIds ⇒ 空白切预设后冷水合错判双 CEO、归档后误报重复门红；修复后绿。

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

/** 真实 Cordis Context：收集事件监听与注册的工具；工具定义原样交回给测试调用。 */
function fakeCtx() {
  const ctx = new Context()
  disposers.push(() => ctx.fiber.dispose())
  const tools: { name: string; execute: (args: unknown, exec: unknown) => Promise<unknown> }[] = []
  provideTypedService(ctx, 'tools', {
    register: (tool: { name: string; execute: (args: unknown, exec: unknown) => Promise<unknown> }) => {
      tools.push(tool)
      return () => {}
    },
  })
  const emit = (event: string, ...args: unknown[]) => {
    Reflect.apply(Reflect.get(ctx, 'emit'), ctx, [event, ...args])
  }
  return { ctx, emit, tools }
}

/** 根会话事实的最小 SessionSummary 形状（只填 workspace-doors 读的字段）。 */
const added = (sessionId: string, cwd: string, preset?: string, options: { origin?: string; running?: boolean } = {}) => ({
  sessionId,
  cwd,
  origin: options.origin ?? 'user',
  running: options.running ?? true,
  projections: { values: preset === undefined ? {} : { agentPreset: preset } },
})

/** 工具执行时的 agent 上下文（只读 session.header.cwd）。 */
const execFor = (cwd: string, signal: AbortSignal = new AbortController().signal) => ({
  agent: { session: { header: { cwd } } },
  signal,
})

describe('workspace_doors 接线（BUG-002 双 CEO 检测面）', () => {
  it('同 cwd 同 preset 两个根会话 → duplicateWarning；另一 preset 单独一行；其它 cwd 被过滤', async () => {
    const { ctx, emit, tools } = fakeCtx()
    registerWorkspaceDoors(ctx)
    emit('api-session/added', added('s1', '/ws/a', 'ceo'))
    emit('api-session/added', added('s2', '/ws/a', 'ceo'))
    emit('api-session/added', added('s3', '/ws/a', 'vp-eng'))
    emit('api-session/added', added('s4', '/ws/other', 'cfo'))

    const value = await tools[0]!.execute({}, execFor('/ws/a')) as {
      hasDuplicate: boolean
      rows: { preset: string; sessionCount: number; duplicateWarning: boolean }[]
    }
    expect(value.hasDuplicate).toBe(true)
    expect(value.rows).toEqual([
      { preset: 'ceo', sessionCount: 2, duplicateWarning: true },
      { preset: 'vp-eng', sessionCount: 1, duplicateWarning: false },
    ])
    expect(value.rows.map(row => row.preset), '其它 cwd 的 cfo 门不得混进来').not.toContain('cfo')
  })

  it('subagent 会话不进门投影（只追根会话）', async () => {
    const { ctx, emit, tools } = fakeCtx()
    registerWorkspaceDoors(ctx)
    emit('api-session/added', added('s1', '/ws/a', 'ceo'))
    emit('api-session/added', added('child-1', '/ws/a', 'ceo', { origin: 'subagent' }))
    const value = await tools[0]!.execute({}, execFor('/ws/a')) as { hasDuplicate: boolean; rows: { sessionCount: number }[] }
    expect(value.hasDuplicate, '委派 child 不计入双门').toBe(false)
    expect(value.rows[0]?.sessionCount).toBe(1)
  })

  it('sidechat 会话（origin: side）不进门投影（只追根会话）', async () => {
    const { ctx, emit, tools } = fakeCtx()
    registerWorkspaceDoors(ctx)
    emit('api-session/added', added('s1', '/ws/a', 'ceo'))
    emit('api-session/added', added('side-1', '/ws/a', 'ceo', { origin: 'side' }))
    const value = await tools[0]!.execute({}, execFor('/ws/a')) as { hasDuplicate: boolean; rows: { sessionCount: number }[] }
    expect(value.hasDuplicate, 'sidechat 不计入双门').toBe(false)
    expect(value.rows[0]?.sessionCount).toBe(1)
  })

  it('会话移除后不再计入；未选 preset 的根会话输出省略 preset 键（BUG-369）', async () => {
    const { ctx, emit, tools } = fakeCtx()
    registerWorkspaceDoors(ctx)
    emit('api-session/added', added('s1', '/ws/a', 'ceo'))
    emit('api-session/added', added('s2', '/ws/a'))
    emit('api-session/removed', 's1')
    const value = await tools[0]!.execute({}, execFor('/ws/a')) as { rows: { preset: string; sessionCount: number }[] }
    expect(value.rows).toEqual([{ sessionCount: 1, duplicateWarning: false }])
  })

  it('没有当前 agent（无 cwd 语境）→ 空投影，不猜', async () => {
    const { ctx, emit, tools } = fakeCtx()
    registerWorkspaceDoors(ctx)
    emit('api-session/added', added('s1', '/ws/a', 'ceo'))
    const value = await tools[0]!.execute({}, {}) as { hasDuplicate: boolean; rows: unknown[] }
    expect(value).toEqual({ hasDuplicate: false, rows: [] })
  })
})

// 负例留证 2026-11-24：把未设置折叠成 '(未选 preset)' 展示串 ⇒ 本用例红（中文进工具载荷/与真 preset 混同）。BUG-369
describe('workspace_doors 未设置与同名 preset 可区分（BUG-369）', () => {
  it('null 省略 preset 键；真叫展示串的 preset 原样保留', async () => {
    const { ctx, emit, tools } = fakeCtx()
    registerWorkspaceDoors(ctx)
    emit('api-session/added', added('s1', '/ws/a'))
    emit('api-session/added', added('s2', '/ws/a', '(未选 preset)'))
    const value = await tools[0]!.execute({}, execFor('/ws/a')) as { rows: { preset?: string; sessionCount: number }[] }
    expect(value.rows).toContainEqual({ sessionCount: 1, duplicateWarning: false })
    expect(value.rows).toContainEqual({ preset: '(未选 preset)', sessionCount: 1, duplicateWarning: false })
  })

  it('BUG-462：补采冷持久化根会话、响应 agent-preset/selected 重选并规范化 symlink cwd', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'doors-sym-'))
    try {
      const realWs = join(dir, 'real-ws')
      const linkWs = join(dir, 'link-ws')
      mkdirSync(realWs, { recursive: true })
      symlinkSync(realWs, linkWs)

      const { ctx, emit, tools } = fakeCtx()
      provideTypedService(ctx, 'sessionQuery', {
        listSessions: async () => [
          { header: { id: 'cold-ceo', cwd: linkWs, origin: 'human', agentPreset: 'ceo' }, live: false },
          { header: { id: 'cold-sub', cwd: realWs, origin: 'subagent', agentPreset: 'ceo' }, live: false },
        ],
      })
      registerWorkspaceDoors(ctx)

      // 活体另一扇通过 symlink cwd 启动为 vp-eng，随后在 session/event 中切选为 ceo
      emit('api-session/added', added('live-s2', realWs, 'vp-eng'))
      emit('api-session/status', 'live-s2', true)
      const before = await tools[0]!.execute({}, execFor(linkWs)) as {
        hasDuplicate: boolean
        rows: Array<{ preset?: string; sessionCount: number; duplicateWarning: boolean }>
      }
      expect(before.hasDuplicate).toBe(false)
      expect(before.rows).toContainEqual({ preset: 'ceo', sessionCount: 1, duplicateWarning: false })
      expect(before.rows).toContainEqual({ preset: 'vp-eng', sessionCount: 1, duplicateWarning: false })

      emit('session/event', { id: 'live-s2' }, { type: 'agent-preset/selected', data: { agentPreset: 'ceo' } })
      const after = await tools[0]!.execute({}, execFor(linkWs)) as {
        hasDuplicate: boolean
        rows: Array<{ preset?: string; sessionCount: number; duplicateWarning: boolean }>
      }
      expect(after.hasDuplicate).toBe(true)
      expect(after.rows).toEqual([{ preset: 'ceo', sessionCount: 2, duplicateWarning: true }])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('BUG-475：冷水合读取 observeSession 最新 agentPreset 投影并排除 workspaceRegistry.archivedSessionIds', async () => {
    const { ctx, tools } = fakeCtx()
    let disposedCount = 0
    const archived = new Set<string>(['old-ceo'])
    provideTypedService(ctx, 'workspaceRegistry', {
      get archivedSessionIds() {
        return [...archived]
      },
    })
    provideTypedService(ctx, 'sessionQuery', {
      listSessions: async () => [
        { header: { id: 'old-ceo', cwd: '/ws/b', origin: 'human', agentPreset: 'ceo' }, live: false },
        { header: { id: 'active-ceo', cwd: '/ws/b', origin: 'human', agentPreset: 'ceo' }, live: false },
        { header: { id: 'switched-eng', cwd: '/ws/b', origin: 'human', agentPreset: 'ceo' }, live: false },
      ],
      observeSession: async (id: string) => ({
        header: { id, cwd: '/ws/b', origin: 'human', agentPreset: 'ceo' },
        events: id === 'switched-eng' ? [{ type: 'agent-preset/selected', data: { agentPreset: 'vp-eng' } }] : [],
        projections: { values: { agentPreset: id === 'switched-eng' ? 'vp-eng' : 'ceo' } },
        [Symbol.dispose]: () => { disposedCount += 1 },
      }),
    })
    registerWorkspaceDoors(ctx)

    const res = await tools[0]!.execute({}, execFor('/ws/b')) as { hasDuplicate: boolean; rows: Array<{ preset?: string; sessionCount: number; duplicateWarning: boolean }> }
    expect(disposedCount).toBe(3)
    expect(res.hasDuplicate).toBe(false)
    expect(res.rows).toEqual([
      { preset: 'ceo', sessionCount: 1, duplicateWarning: false },
      { preset: 'vp-eng', sessionCount: 1, duplicateWarning: false },
    ])

    // 取消归档后即时反映，无需重启
    archived.clear()
    const unarchived = await tools[0]!.execute({}, execFor('/ws/b')) as { hasDuplicate: boolean; rows: Array<{ preset?: string; sessionCount: number; duplicateWarning: boolean }> }
    expect(unarchived.hasDuplicate).toBe(true)
    expect(unarchived.rows).toContainEqual({ preset: 'ceo', sessionCount: 2, duplicateWarning: true })
  })

  it('abortable hydrateColdSessions rejects cleanly on abort, disposes late observation, leaves coldHydrated=false, and recovers next call', async () => {
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    const registered: {
      timeoutMs?: number
      execute: (args: unknown, exec: unknown) => Promise<unknown>
    }[] = []
    const provide = Reflect.get(ctx, 'provide') as (name: string, impl: unknown) => void
    provide.call(ctx, 'tools', {
      register: (tool: { timeoutMs?: number; execute: (args: unknown, exec: unknown) => Promise<unknown> }) => {
        registered.push(tool)
        return () => {}
      },
    })
    let callCount = 0
    let disposedLate = 0
    let releaseSlow!: (obs: {
      header: { id: string; cwd: string; origin: string; agentPreset: string }
      events: unknown[]
      projections: { values: { agentPreset: string } }
      [Symbol.dispose]: () => void
    }) => void
    provide.call(ctx, 'sessionQuery', {
      listSessions: async () => [
        { header: { id: 'slow-1', cwd: '/ws/abort', origin: 'human', agentPreset: 'ceo' }, live: false },
      ],
      observeSession: (id: string) => {
        callCount += 1
        if (callCount === 1) {
          return new Promise((resolve) => { releaseSlow = resolve })
        }
        return Promise.resolve({
          header: { id, cwd: '/ws/abort', origin: 'human', agentPreset: 'ceo' },
          events: [],
          projections: { values: { agentPreset: 'ceo' } },
          [Symbol.dispose]: () => { disposedLate += 1 },
        })
      },
    })
    registerWorkspaceDoors(ctx)
    expect(registered[0]?.timeoutMs).toBe(30_000)

    const ctrl = new AbortController()
    const first = registered[0]!.execute({}, execFor('/ws/abort', ctrl.signal))
    await new Promise(resolve => setImmediate(resolve))
    ctrl.abort(new Error('caller cancelled'))
    await expect(first).rejects.toThrow(/caller cancelled|aborted/)

    // Late resolution of the cancelled observeSession call still disposes cleanly
    releaseSlow({
      header: { id: 'slow-1', cwd: '/ws/abort', origin: 'human', agentPreset: 'ceo' },
      events: [],
      projections: { values: { agentPreset: 'ceo' } },
      [Symbol.dispose]: () => { disposedLate += 1 },
    })
    await new Promise(resolve => setImmediate(resolve))
    expect(disposedLate).toBe(1)

    // coldHydrated stayed false, so the next non-aborted call hydrates normally
    const recovered = await registered[0]!.execute({}, execFor('/ws/abort')) as {
      hasDuplicate: boolean
      rows: Array<{ preset?: string; sessionCount: number; duplicateWarning: boolean }>
    }
    expect(callCount).toBe(2)
    expect(recovered.rows).toEqual([{ preset: 'ceo', sessionCount: 1, duplicateWarning: false }])
    expect(disposedLate).toBe(2)
  })

  it('concurrent Caller 1 abort does not poison concurrent Caller 2 sharing hydrateColdSessions', async () => {
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    const registered: {
      execute: (args: unknown, exec: unknown) => Promise<unknown>
    }[] = []
    const provide = Reflect.get(ctx, 'provide') as (name: string, impl: unknown) => void
    provide.call(ctx, 'tools', {
      register: (tool: { execute: (args: unknown, exec: unknown) => Promise<unknown> }) => {
        registered.push(tool)
        return () => {}
      },
    })
    let observeCalls = 0
    let disposedCount = 0
    let releaseHydration!: (obs: {
      header: { id: string; cwd: string; origin: string; agentPreset: string }
      events: unknown[]
      projections: { values: { agentPreset: string } }
      [Symbol.dispose]: () => void
    }) => void
    provide.call(ctx, 'sessionQuery', {
      listSessions: async () => [
        { header: { id: 'shared-1', cwd: '/ws/shared', origin: 'human', agentPreset: 'ceo' }, live: false },
      ],
      observeSession: () => {
        observeCalls += 1
        return new Promise((resolve) => { releaseHydration = resolve })
      },
    })
    registerWorkspaceDoors(ctx)

    const ctrl1 = new AbortController()
    const ctrl2 = new AbortController()
    const caller1 = registered[0]!.execute({}, execFor('/ws/shared', ctrl1.signal))
    const caller2 = registered[0]!.execute({}, execFor('/ws/shared', ctrl2.signal))
    await new Promise(resolve => setImmediate(resolve))

    // Caller 1 aborts while Caller 2 remains alive -> only Caller 1 rejects; batch stays alive for Caller 2
    ctrl1.abort(new Error('caller1 timeout'))
    await expect(caller1).rejects.toThrow(/caller1 timeout|aborted/)

    releaseHydration({
      header: { id: 'shared-1', cwd: '/ws/shared', origin: 'human', agentPreset: 'ceo' },
      events: [],
      projections: { values: { agentPreset: 'ceo' } },
      [Symbol.dispose]: () => { disposedCount += 1 },
    })
    const caller2Res = await caller2 as {
      hasDuplicate: boolean
      rows: Array<{ preset?: string; sessionCount: number; duplicateWarning: boolean }>
    }
    expect(observeCalls).toBe(1)
    expect(disposedCount).toBe(1)
    expect(caller2Res).toEqual({
      hasDuplicate: false,
      rows: [{ preset: 'ceo', sessionCount: 1, duplicateWarning: false }],
    })
  })

  // 负例留证 2026-12-23：BUG-1022 —— 冷水合 await observeSession 返回后未复检 removedIds/doorFacts，复活已删会话。
  it('BUG-1022：冷水合期间会话被删除或变为 running:true 时，不得被旧水合结果复活或覆写', async () => {
    let releaseHydration!: (obs: {
      header: { id: string; cwd: string; origin: string; agentPreset: string }
      events: unknown[]
      projections: { values: { agentPreset: string } }
      [Symbol.dispose]: () => void
    }) => void
    const { ctx, emit, tools } = fakeCtx()
    ctx.provide('sessionQuery', {
      listSessions: async () => [{ header: { id: 'ghost-1', cwd: '/ws/race', origin: 'human', agentPreset: 'ceo' } }],
      observeSession: async () => new Promise((resolve) => { releaseHydration = resolve }),
    })
    registerWorkspaceDoors(ctx)
    const call = tools[0]!.execute({}, execFor('/ws/race'))
    await new Promise(resolve => setImmediate(resolve))
    emit('api-session/removed', 'ghost-1')
    releaseHydration({
      header: { id: 'ghost-1', cwd: '/ws/race', origin: 'human', agentPreset: 'ceo' },
      events: [],
      projections: { values: { agentPreset: 'ceo' } },
      [Symbol.dispose]: () => {},
    })
    const res = await call as { hasDuplicate: boolean; rows: Array<{ sessionCount: number }> }
    expect(res.rows).toEqual([])
  })
})
