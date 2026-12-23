/**
 * Keyless unit & isolation proofs for the shared client scoped-store seam (`Wave 3 Slice 3B`):
 * `createScopedStore`, `scopeKeyOf`, `createStartupStore`, and `createCompanyIdentityStore`.
 *
 * Proves zero cross-workspace / cross-session state bleed (`BUG-451`/`BUG-452`/`BUG-454`) with
 * zero `as never`, zero `as unknown as`, and zero `Record<string, unknown>`.
 */
// 负例留证 2026-12-05：若 `scoped-store.ts` 去掉按 `(workspaceRoot, sessionId)` 分桶而退回单一全局槽 ⇒ ws-alpha 写入立即泄漏到 ws-beta，本用例必红；恢复分桶后全绿。BUG-451
import { describe, expect, it, vi } from 'vitest'
import { createScopedStore, scopeKeyOf } from '../../../packages/company-pack/src/client/contract/scoped-store.ts'
import { createCompanyIdentityStore, FALLBACK_IDENTITY } from '../../../packages/company-pack/src/client/contract/company-identity.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'

describe('createScopedStore · 客户端 (workspaceRoot, sessionId) 单一作用域缝', () => {
  it('scopeKeyOf 规范化路径分隔符与尾斜杠，区分不同 workspaceRoot 与 sessionId', () => {
    expect(scopeKeyOf({ workspaceRoot: '/tmp/ws-a/', sessionId: 's1' }))
      .toBe(scopeKeyOf({ workspaceRoot: '/tmp/ws-a', sessionId: 's1' }))
    expect(scopeKeyOf({ workspaceRoot: '/tmp/ws-a', sessionId: 's1' }))
      .not.toBe(scopeKeyOf({ workspaceRoot: '/tmp/ws-b', sessionId: 's1' }))
    expect(scopeKeyOf({ workspaceRoot: '/tmp/ws-a', sessionId: 's1' }))
      .not.toBe(scopeKeyOf({ workspaceRoot: '/tmp/ws-a', sessionId: 's2' }))
    expect(scopeKeyOf(undefined)).toBe(scopeKeyOf({ workspaceRoot: '  ', sessionId: '' }))
  })

  it('切盘/切会话完全隔离：未写入的新作用域必回干净初值，reset/clear 仅清理目标并通知订阅者', () => {
    const store = createScopedStore<string>('clean-initial')
    const listener = vi.fn()
    const unsub = store.subscribe(listener)

    const scopeA = { workspaceRoot: '/ws-alpha', sessionId: 'sess-1' }
    const scopeB = { workspaceRoot: '/ws-beta', sessionId: 'sess-1' }
    const scopeA2 = { workspaceRoot: '/ws-alpha', sessionId: 'sess-2' }

    store.set('alpha-val', scopeA)
    expect(store.get(scopeA)).toBe('alpha-val')
    expect(store.get(scopeB)).toBe('clean-initial')
    expect(store.get(scopeA2)).toBe('clean-initial')
    expect(listener).toHaveBeenCalledTimes(1)

    store.set('beta-val', scopeB)
    expect(store.keys()).toHaveLength(2)
    expect(store.get(scopeA)).toBe('alpha-val')
    expect(store.get(scopeB)).toBe('beta-val')

    store.reset(scopeA)
    expect(store.get(scopeA)).toBe('clean-initial')
    expect(store.get(scopeB)).toBe('beta-val')
    expect(listener).toHaveBeenCalledTimes(3)

    // Idempotent reset on already-clean scope does not fire redundant notifications
    store.reset(scopeA)
    expect(listener).toHaveBeenCalledTimes(3)

    store.clear()
    expect(store.get(scopeB)).toBe('clean-initial')
    expect(store.keys()).toEqual([])
    expect(listener).toHaveBeenCalledTimes(4)

    unsub()
    store.set('after-unsub', scopeA)
    expect(listener).toHaveBeenCalledTimes(4)
  })

  it('StartupStore 与 CompanyIdentityStore 复用 scoped-store：多工作区切盘零串值（BUG-451）', () => {
    const startup = createStartupStore()
    const sA = asSessionId('sess-ws-a')
    const sB = asSessionId('sess-ws-b')
    startup.set({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, deliveryMode: 'project-services' },
      options: EMPTY_STARTUP_OPTIONS,
      optionsProblem: null,
    }, sA)

    expect(startup.get(sA).settings.deliveryMode).toBe('project-services')
    expect(startup.get(sB).loaded).toBe(false)
    expect(startup.get(sB).settings.deliveryMode).toBe(EMPTY_STARTUP_SETTINGS.deliveryMode)

    startup.reset?.(sA)
    expect(startup.get(sA).loaded).toBe(false)

    const identity = createCompanyIdentityStore()
    identity.applyRead({
      ok: true,
      value: { text: '---\ncompany: Alpha Corp\nproductName: Alpha Studio\n---\n', eof: true },
    }, { workspaceRoot: '/ws-alpha' })
    expect(identity.get({ workspaceRoot: '/ws-alpha' }).company).toBe('Alpha Corp')
    expect(identity.get({ workspaceRoot: '/ws-beta' })).toEqual(FALLBACK_IDENTITY)
  })
})

// 负例留证 2026-12-22：BUG-990 —— startupStore reset(scope) 泄漏 lastFace；startupFaceFrom 将 eof:false 误诊为 corrupt。
describe('BUG-990：startupStore 作用域隔离与 eof 截断诊断', () => {
  it('BUG-990：reset(scope) 后 get() 不泄漏已删作用域；eof:false 报 unreadable 而非 corrupt', async () => {
    const store = createStartupStore()
    const sA = asSessionId('sess-990-a')
    store.set({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, deliveryMode: 'project-services' }, options: EMPTY_STARTUP_OPTIONS }, sA)
    store.reset?.(sA)
    expect(store.get().loaded).toBe(false)
    store.set({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, deliveryMode: 'custom' }, options: EMPTY_STARTUP_OPTIONS }, sA)
    store.reset?.()
    expect(store.get().loaded).toBe(false)
    expect(store.get(sA).loaded).toBe(false)

    const { startupFaceFrom } = await import('../../../packages/company-pack/src/client/startup/startup-load.ts')
    const truncated: Parameters<typeof startupFaceFrom>[0] & { readonly eof: boolean } = { ok: true, text: '{"v":1', eof: false }
    const emptyOpts: Parameters<typeof startupFaceFrom>[1] & { readonly eof: boolean } = { ok: true, text: '[]', eof: true }
    const face = startupFaceFrom(truncated, emptyOpts)
    expect(face.settingsProblem).toBe('unreadable')
  })
})
