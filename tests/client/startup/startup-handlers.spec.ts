// 负例留证 2026-12-27：wiki 字面 auto 与清空哨兵共用 auto → 目录 auto 存不进去，BUG-1240 用例红；引号字面量协议后绿。BUG-1240
// 负例留证 2026-11-27：去掉 loadStartup 的 signal.aborted 守卫 ⇒ 会话切换取消读取时直接覆写 startupStore 为 optionsProblem: unreadable（BUG-394）；还原后绿。BUG-394
/** 启动策略 client 读写动作闭包包 (`createStartupHandlers`) 单测。 */
import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError, TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import { startupFaceFrom, startupFaceFromReads } from '../../../packages/company-pack/src/client/startup/startup-load.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { makeWorkspaceTextReader } from '../../../packages/company-pack/src/client/contract/cultivation-data.ts'
import {
  EMPTY_STARTUP_OPTIONS,
  EMPTY_STARTUP_SETTINGS,
} from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { makeStartupRemote } from '../../support/typed-client-fixtures.ts'

describe('createStartupHandlers', () => {
  it('BUG-1240：loads startup settings & options into store and saves/resets via commands.execute（wiki 字面 auto 加引号）', async () => {
    const store = createStartupStore()
    const execute = vi.fn(async (_sid: SessionId, line: string) => (
      line.includes('reset')
        ? { ok: true as const, value: { result: { kind: 'error', text: 'forbidden' } } }
        : { ok: true as const, value: { result: { kind: 'success', text: 'ok' } } }
    ))
    const readWorkspaceText = vi.fn(() => async () => ({ ok: true as const, text: '{}', eof: true }))
    const handlers = createStartupHandlers({
      remote: makeStartupRemote({
        commands: { execute },
        workspaceFiles: { read: vi.fn(async () => ({ ok: false as const })) },
      }),
      leadOf: id => id,
      readWorkspaceText,
      startupStore: store,
    })

    await handlers.loadStartup('s-1' as SessionId, new AbortController().signal)
    expect(store.getSnapshot().loaded).toBe(true)

    await expect(handlers.saveStartup('s-1' as SessionId, 'productType', 'b2b')).resolves.toEqual({ ok: true })
    expect(execute).toHaveBeenCalledWith('s-1', '/company-settings set productType b2b', [])

    await expect(handlers.saveStartup('s-1' as SessionId, 'productType', null)).resolves.toEqual({ ok: true })
    expect(execute).toHaveBeenCalledWith('s-1', '/company-settings set productType auto', [])
    // BUG-1240：字面值 auto 要引号化，不能与清空哨兵混。
    await expect(handlers.saveStartup('s-1' as SessionId, 'wiki', 'auto')).resolves.toEqual({ ok: true })
    expect(execute).toHaveBeenCalledWith('s-1', '/company-settings set wiki "auto"', [])
    await expect(handlers.saveStartup('s-1' as SessionId, 'wiki', '"auto"')).resolves.toEqual({ ok: true })
    expect(execute).toHaveBeenCalledWith('s-1', `/company-settings set wiki ${JSON.stringify('"auto"')}`, [])

    await expect(handlers.resetStartup('s-1' as SessionId)).resolves.toEqual({ ok: false, message: 'forbidden' })
  })

  it('BUG-394：loadStartup 在读取中途被 abort 时不覆写共享 startupStore', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, productType: 'business-software' },
      options: { ...EMPTY_STARTUP_OPTIONS, productTypes: ['business-software'], deliveryModes: ['productized'] },
      optionsProblem: null,
      settingsProblem: null,
    })
    const controller = new AbortController()
    const read = vi.fn(async (_sid: SessionId, _path: string, _opts: unknown, signal: AbortSignal) => {
      await new Promise((_resolve, reject) => {
        if (signal.aborted) { reject(new DOMException('Aborted', 'AbortError')); return }
        signal.addEventListener('abort', () => { reject(new DOMException('Aborted', 'AbortError')) })
      })
      return { ok: false as const }
    })
    const readWorkspaceText = Reflect.apply(
      makeWorkspaceTextReader,
      undefined,
      [{ remote: { workspaceFiles: { read } } }, (id: SessionId) => id],
    ) as ReturnType<typeof makeWorkspaceTextReader>
    const handlers = createStartupHandlers({
      remote: makeStartupRemote({
        commands: { execute: vi.fn() },
        workspaceFiles: { list: vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError')) },
      }),
      leadOf: id => id,
      readWorkspaceText,
      startupStore: store,
    })

    const promise = handlers.loadStartup('sess-abort' as SessionId, controller.signal)
    controller.abort()
    await promise

    expect(store.getSnapshot().optionsProblem).toBeNull()
    expect(store.getSnapshot().settings.productType).toBe('business-software')
  })

  it('缺失文件时走 workspaceFiles.list 探测存在性，commands.execute 抛错时安全折为 SaveResult 失败', async () => {
    const store = createStartupStore()
    const list = vi.fn(async () => ({ ok: true as const, value: { entries: [] } }))
    const execute = vi.fn(async () => { throw new RemoteError('gateway/internal', 'ipc disconnected', {}) })
    const readWorkspaceText = vi.fn(() => async () => ({ ok: false as const, reason: 'ENOENT' }))
    const remoteCtx = new Context()
    const testRemote = new TestRemote(remoteCtx, { commands: { execute }, workspaceFiles: { list } })
    const callTestRemote = <T>(ns: string, method: string, args: readonly unknown[]): Promise<T> => {
      const svc: unknown = Reflect.get(testRemote, ns)
      const fn: unknown = typeof svc === 'object' && svc !== null ? Reflect.get(svc, method) : undefined
      if (typeof fn !== 'function') return Promise.reject(new Error(`missing TestRemote.${ns}.${method}`))
      return Reflect.apply(fn, svc, args) as Promise<T>
    }
    const handlers = createStartupHandlers({
      remote: makeStartupRemote({
        commands: {
          execute: (sid, line, attachments) => callTestRemote('commands', 'execute', [sid, line, attachments]),
        },
        workspaceFiles: {
          list: (sid, path, signal) => callTestRemote('workspaceFiles', 'list', [sid, path, signal]),
        },
      }),
      leadOf: id => id,
      readWorkspaceText,
      startupStore: store,
    })

    await handlers.loadStartup('s-missing' as SessionId, new AbortController().signal)
    expect(list).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().loaded).toBe(true)

    await expect(handlers.saveStartup('s-missing' as SessionId, 'productType', 'b2b')).resolves.toEqual({
      ok: false,
      message: 'ipc disconnected',
    })

    // 预中止 signal 与 commands.execute 多种返回形态（error / missing result / result.text 缺省）
    const aborted = new AbortController()
    aborted.abort()
    list.mockClear()
    await handlers.loadStartup('s-aborted' as SessionId, aborted.signal)
    expect(list).not.toHaveBeenCalled()

    const execVariants = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, error: { message: 'rpc err' } })
      .mockResolvedValueOnce({ ok: true as const, value: {} })
      .mockResolvedValueOnce({ ok: true as const, value: { result: { kind: 'denied' } } })
    const h2 = createStartupHandlers({
      remote: makeStartupRemote({ commands: { execute: execVariants }, workspaceFiles: { list } }),
      leadOf: id => id,
      readWorkspaceText,
      startupStore: store,
    })
    await expect(h2.saveStartup('s-1' as SessionId, 'productType', 'b2b')).resolves.toEqual({ ok: false, message: 'rpc err' })
    await expect(h2.saveStartup('s-1' as SessionId, 'productType', 'b2b')).resolves.toEqual({ ok: false, message: 'command unavailable' })
    await expect(h2.resetStartup('s-1' as SessionId)).resolves.toEqual({ ok: false, message: 'denied' })
  })
})

// 负例留证 2026-11-22：把坏 JSON 的 problem 吞成 null 后 `vitest run tests/client/startup/startup-handlers.spec.ts` 失败（corrupt/unsupported）；
// 还原后绿。BUG-297
// 负例留证 2026-11-22：去掉字段检查（只查 v）后 `vitest run tests/client/startup/startup-handlers.spec.ts` 失败（字段名丢失）。BUG-314
describe('startupFaceFrom / startupFaceFromReads（BUG-297 / BUG-314）', () => {
  const read = (text: string) => ({ ok: true as const, eof: true, text })
  const missing = () => ({ ok: false as const, reason: 'ENOENT' })

  it('BUG-297：合法/坏 JSON/未来 schema/不可读/缺失与选项不可读各自成一态', async () => {
    const okFace = startupFaceFrom(read(JSON.stringify({ v: 1, productType: 'business-software' })), read(''))
    expect(okFace.loaded).toBe(true)
    expect(okFace.settings.productType).toBe('business-software')
    expect(okFace.settingsProblem ?? null).toBeNull()

    expect(startupFaceFrom(read('{ this is not json'), read('')).settingsProblem).toBe('corrupt')
    expect(startupFaceFrom(read(JSON.stringify({ v: 2 })), read('')).settingsProblem).toBe('unsupported')
    expect(startupFaceFrom(missing(), read(''), true).settingsProblem).toBe('unreadable')
    expect(startupFaceFrom(missing(), read(''), false).settingsProblem ?? null).toBeNull()
    expect(startupFaceFrom(read(''), read('')).settingsProblem ?? null).toBeNull()
    expect(startupFaceFrom(read(''), { ok: false, reason: 'x' }).optionsProblem).toBe('unreadable')

    let probed = 0
    const noProbe = await startupFaceFromReads({ settings: read(JSON.stringify({ v: 1 })), options: read('') }, async () => { probed += 1; return false })
    expect(probed).toBe(0)
    expect(noProbe.settingsProblem ?? null).toBeNull()

    const present = await startupFaceFromReads({ settings: missing(), options: read('') }, async () => { probed += 1; return true })
    expect(probed).toBe(1)
    expect(present.settingsProblem).toBe('unreadable')
    const absent = await startupFaceFromReads({ settings: missing(), options: read('') }, async () => false)
    expect(absent.settingsProblem ?? null).toBeNull()
  })

  it('BUG-314：字段类型坏报 corrupt 并点名字段，数字标量保持合法兼容', async () => {
    const arr = await startupFaceFromReads({ settings: read(JSON.stringify({ v: 1, productType: [] })), options: read('') }, async () => false)
    expect(arr.settingsProblem).toBe('corrupt')
    expect(arr.settingsField).toBe('productType')

    const wiki = await startupFaceFromReads({ settings: read(JSON.stringify({ v: 1, wiki: {} })), options: read('') }, async () => false)
    expect(wiki.settingsField).toBe('wiki')
    const num = await startupFaceFromReads({ settings: read(JSON.stringify({ v: 1, deliveryMode: 42 })), options: read('') }, async () => false)
    expect(num.settingsProblem ?? null).toBeNull()
  })
})

// 负例留证 2026-12-04：若 StartupStore 仅存一份全局 StartupFace 而不按 sessionId 隔离 ⇒ 加载 s-A 会污染 s-B 或跨会话/工作区串值，BUG-451 红；按 sessionId 分仓后绿。BUG-451
describe('createStartupStore & createStartupHandlers 会话隔离（BUG-451）', () => {
  it('BUG-451：不同 sessionId 各自读写 StartupStore 互不串写，未加载会话保持 loaded=false', async () => {
    const store = createStartupStore()
    const readWorkspaceText = (path: string) => async (sid: SessionId) => {
      if (path.endsWith('startup.json')) {
        return sid === ('s-A' as SessionId)
          ? { ok: true as const, eof: true, text: JSON.stringify({ v: 1, productType: 'business-software' }) }
          : { ok: true as const, eof: true, text: JSON.stringify({ v: 1, deliveryMode: 'custom' }) }
      }
      return { ok: true as const, eof: true, text: '{}' }
    }
    const handlers = createStartupHandlers({
      remote: makeStartupRemote({
        commands: { execute: vi.fn() },
      }),
      leadOf: id => id,
      readWorkspaceText,
      startupStore: store,
    })

    await handlers.loadStartup('s-A' as SessionId, new AbortController().signal)
    expect(store.getSnapshot('s-A' as SessionId).loaded).toBe(true)
    expect(store.getSnapshot('s-A' as SessionId).settings.productType).toBe('business-software')
    expect(store.getSnapshot('s-B' as SessionId).loaded).toBe(false)
    expect(store.getSnapshot('s-B' as SessionId).settings.productType).toBeNull()

    await handlers.loadStartup('s-B' as SessionId, new AbortController().signal)
    expect(store.getSnapshot('s-B' as SessionId).settings.deliveryMode).toBe('custom')
    expect(store.getSnapshot('s-B' as SessionId).settings.productType).toBeNull()
    // s-A 仍保持各自工作区的设置，未被 s-B 覆盖
    expect(store.getSnapshot('s-A' as SessionId).settings.productType).toBe('business-software')
    expect(store.getSnapshot('s-A' as SessionId).settings.deliveryMode).toBeNull()
  })
})


// 负例留证 2026-12-21：BUG-864 —— commands.execute 直发子代理原 id 且永不 resolve 时面板永久 busy。
describe('BUG-864：settings 命令 leadOf + 超时', () => {
  it('BUG-864：子代理 id 归一 lead；挂起命令 20s 超时返回失败', async () => {
    vi.useFakeTimers()
    try {
      const execute = vi.fn(async (_sid: SessionId, _line: string, _attachments: readonly unknown[]) => new Promise<never>(() => {}))
      const handlers = createStartupHandlers({
        remote: {
          commands: { execute },
          workspaceFiles: {
            read: vi.fn(async () => ({ ok: false as const })),
            list: vi.fn(async () => ({ ok: false as const })),
          },
        },
        leadOf: id => `lead-${String(id)}` as SessionId,
        readWorkspaceText: vi.fn(() => async () => ({ ok: true as const, text: '{}', eof: true })),
        startupStore: createStartupStore(),
      })
      const pending = handlers.saveStartup('sub-1' as SessionId, 'productType', 'b2b')
      await vi.advanceTimersByTimeAsync(20_000)
      await expect(pending).resolves.toMatchObject({ ok: false })
      expect(execute).toHaveBeenCalledWith('lead-sub-1', expect.stringContaining('/company-settings set productType'), [])
    } finally {
      vi.useRealTimers()
    }
  })

  // 负例留证 2026-12-23：BUG-1051 —— saveStartup 未拒绝 \r/\n/\0 控制字符。
  it('BUG-1051：saveStartup 拒绝含 \\r/\\n/\\0 的值且不发命令', async () => {
    const execute = vi.fn()
    const handlers = createStartupHandlers({
      remote: {
        commands: { execute },
        workspaceFiles: {
          read: vi.fn(async () => ({ ok: false as const })),
          list: vi.fn(async () => ({ ok: false as const })),
        },
      },
      leadOf: id => `lead-${String(id)}` as SessionId,
      readWorkspaceText: vi.fn(() => async () => ({ ok: true as const, text: '{}', eof: true })),
      startupStore: createStartupStore(),
    })
    for (const bad of ['a\nb', 'a\rb', 'a\0b']) {
      await expect(handlers.saveStartup('sub-1' as SessionId, 'wiki', bad)).resolves.toMatchObject({ ok: false })
    }
    expect(execute).not.toHaveBeenCalled()
  })

  it('startupFaceFrom 将被截断的 options 文件（eof:false）标为 unreadable', () => {
    const face = startupFaceFrom(
      { ok: true, text: '{}', eof: true },
      { ok: true, text: '{"productTypes":', eof: false },
    )
    expect(face.optionsProblem).toBe('unreadable')
  })
})
