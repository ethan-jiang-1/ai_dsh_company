/**
 * Client viewerSeats store (S1):
 * 证明：默认旧单机；合法 collaboration 文本派生 multi-node/primarySeat；坏文本不覆盖旧值；
 *       curated picker 在 roster 只剩本席位时只列该席位（不新增协议/工具面）。
 */
import { describe, expect, it, vi } from 'vitest'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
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

  it('Given 已经合法，When 坏文本，Then applyText=false 且不清掉合法快照', () => {
    const store = createViewerSeatsStore()
    store.applyText(JSON.stringify({ enabled: true, self: 'cfo', seats: {} }))
    expect(store.applyText('{')).toBe(false)
    expect(store.get().self).toBe('cfo')
  })

  it('Given roster 只剩 cfo，When 精选选角，Then 只列 cfo（不是 six-role 列表）', () => {
    const { options, defaultId } = filterCuratedOptions([
      { id: 'cfo', isDefault: true, name: 'CFO' },
      { id: 'worker', name: 'Worker' },
    ], COMPANY_PRESET_PICKER_CONFIG)
    expect(options.map(option => option.id)).toEqual(['cfo'])
    expect(defaultId).toBe('cfo')
  })
})
