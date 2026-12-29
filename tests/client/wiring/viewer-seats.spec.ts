/**
 * Client viewerSeats store (S1):
 * 证明：默认旧单机；合法 collaboration 文本派生 multi-node/primarySeat；坏文本重置回单机（BUG-828）；
 *       curated picker 在 roster 只剩本席位时只列该席位（不新增协议/工具面）。
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { createViewerSeatsStore, useViewerSeats } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { filterCuratedOptions } from '../../../packages/company-pack/src/client/preset-picker/picker-store.ts'
import { COMPANY_PRESET_PICKER_CONFIG } from '../../../packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts'
import { LEGACY_VIEWER_SEATS } from '../../../packages/company-pack/src/lib/company/viewer-seats.ts'

describe('Scenario: client viewerSeats store', () => {
  it('Given 空 store，When 读，Then legacy；合法文本后 primarySeat=self 并通知订阅者', () => {
    const store = createViewerSeatsStore()
    expect(store.get()).toBe(LEGACY_VIEWER_SEATS)
    const listener = vi.fn()
    const off = store.subscribe(listener)
    expect(store.applyText(JSON.stringify({
      enabled: true,
      self: 'cfo',
      seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' } },
    }))).toBe(true)
    expect(store.get().mode).toBe('multi-node')
    expect(store.get().primarySeat).toBe('cfo')
    expect(store.get().seats.find(seat => seat.role === 'ceo')?.position).toBe('remote')
    expect(listener).toHaveBeenCalledTimes(1)
    off()
    store.reset()
    expect(store.get()).toBe(LEGACY_VIEWER_SEATS)
  })

  // 负例留证 2026-12-20：BUG-828 —— 损坏 collaboration.json 时不 reset，导致工作区 A 的多节点席位污染工作区 B（红）。
  it('Given 已经合法，When 坏文本（BUG-828），Then applyText=false 且重置回 LEGACY_VIEWER_SEATS', () => {
    const store = createViewerSeatsStore()
    store.applyText(JSON.stringify({ enabled: true, self: 'cfo', seats: {} }))
    expect(store.applyText('{')).toBe(false)
    expect(store.get()).toBe(LEGACY_VIEWER_SEATS)
    expect(store.get().mode).toBe('single-host')
  })

  it('Given roster 只剩 cfo，When 精选选角，Then 只列 cfo（不是 six-role 列表）', () => {
    const { options, defaultId } = filterCuratedOptions([
      { id: 'cfo', isDefault: true, name: 'CFO' },
      { id: 'worker', name: 'Worker' },
    ], COMPANY_PRESET_PICKER_CONFIG)
    expect(options.map(option => option.id)).toEqual(['cfo'])
    expect(defaultId).toBe('cfo')
  })

  // 负例留证 2026-12-20：BUG-828 —— attachLateWorkspacesSubscription 早退销毁防泄漏、HMR 重注入清理旧订阅与同步读 wsScoped。
  it('BUG-828：attachLateWorkspacesSubscription 支持晚注入、早退销毁防泄漏与 HMR 重注入清理', async () => {
    const {
      attachLateWorkspacesSubscription,
    } = await import('../../../packages/company-pack/src/client/contract/viewer-seats.ts')
    interface MockList {
      readonly archivedIds: readonly string[]
      subscribe(fn: () => void): () => void
    }
    const makeFixture = () => {
      const wsListeners = new Set<() => void>()
      let lateInjectCb: ((wsScoped: { get?(name: string): unknown; effect?(fn: () => () => void): unknown }) => void) | undefined
      let wsEffectDispose: (() => void) | undefined
      let activeList: MockList | undefined
      let changes = 0
      let disposed = false
      const cleanup = attachLateWorkspacesSubscription<MockList>(
        {
          inject(deps, cb) {
            if (deps.includes('workspaces')) lateInjectCb = cb
          },
        },
        scope => (scope as { get?(name: string): unknown }).get?.('workspaces') as MockList | undefined,
        (next) => { activeList = next },
        () => { changes += 1 },
        () => disposed,
      )
      const makeWsScoped = (archivedIds: readonly string[]) => {
        const list: MockList = {
          archivedIds,
          subscribe(fn) {
            wsListeners.add(fn)
            return () => { wsListeners.delete(fn) }
          },
        }
        return {
          get: (name: string) => (name === 'workspaces' ? list : undefined),
          effect: (fn: () => () => void) => { wsEffectDispose = fn() },
        }
      }
      return {
        wsListeners,
        getLateCb: () => lateInjectCb,
        getWsDispose: () => wsEffectDispose,
        getActiveList: () => activeList,
        getChanges: () => changes,
        dispose: () => { disposed = true; cleanup() },
        makeWsScoped,
      }
    }

    // 1. 晚注入触发同步，HMR 重注入清理旧监听并更新 activeList，wsScoped.effect 销毁清零监听与引用
    const m1 = makeFixture()
    m1.getLateCb()?.(m1.makeWsScoped([]))
    expect(m1.wsListeners.size).toBe(1)
    expect(m1.getActiveList()?.archivedIds).toEqual([])
    expect(m1.getChanges()).toBe(1)
    m1.getLateCb()?.(m1.makeWsScoped(['owner-cfo']))
    expect(m1.wsListeners.size).toBe(1)
    expect(m1.getActiveList()?.archivedIds).toEqual(['owner-cfo'])
    expect(m1.getChanges()).toBe(2)
    m1.getWsDispose()?.()
    expect(m1.wsListeners.size).toBe(0)
    expect(m1.getActiveList()).toBeUndefined()
    m1.dispose()

    // 2. 早退销毁后再到达晚注入回调 → 严禁挂载泄漏监听器
    const m2 = makeFixture()
    m2.dispose()
    m2.getLateCb()?.(m2.makeWsScoped([]))
    expect(m2.wsListeners.size).toBe(0)
    expect(m2.getChanges()).toBe(0)

    // 3. 缺 subscribe 的 workspaces 与缺 inject 的 scoped 均安全跳过
    let mounted = false
    const cleanNoSub = attachLateWorkspacesSubscription(
      { inject: (_deps, cb) => { cb({ get: () => ({}) }) } },
      scope => (scope as { get?(name: string): unknown }).get?.('workspaces') as MockList | undefined,
      () => { mounted = true },
      () => { mounted = true },
      () => false,
    )
    expect(mounted).toBe(false)
    cleanNoSub()
    attachLateWorkspacesSubscription({}, () => undefined, () => {}, () => {}, () => false)()

    // 4. useViewerSeats SSR snapshot with store vs undefined
    const Probe = ({ s }: { readonly s?: ReturnType<typeof createViewerSeatsStore> }) =>
      createElement('span', null, useViewerSeats(s).mode)
    const store = createViewerSeatsStore()
    store.applyText(JSON.stringify({ enabled: true, self: 'cfo', seats: {} }))
    expect(renderToStaticMarkup(createElement(Probe))).toContain('single-host')
    expect(renderToStaticMarkup(createElement(Probe, { s: store }))).toContain('single-host')
  })
})
