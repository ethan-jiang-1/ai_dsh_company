/**
 * viewerSeats 纯派生（S1）：缺失/disabled = 旧单机；enabled = 本席位/远端/本地位置；
 * 坏形状返回失败而不伪装旧单机。UI 消费与文件读取在 client spec / 真节点另证。
 */
import { describe, expect, it } from 'vitest'
import {
  companyPresetIsolationProblem,
  LEGACY_VIEWER_SEATS,
  viewerSeatsFromCollaboration,
} from '../../../packages/company-pack/src/lib/company/viewer-seats.ts'

const enabled = (self: string, seats: Record<string, unknown>): string =>
  JSON.stringify({ enabled: true, self, seats })

describe('Scenario: viewerSeats 快照', () => {
  it('Given 没有 collaboration 文件，Then 旧单机、CEO 主席位、六席均 local', () => {
    expect(viewerSeatsFromCollaboration(undefined)).toEqual({ ok: true, value: LEGACY_VIEWER_SEATS })
    expect(LEGACY_VIEWER_SEATS.mode).toBe('single-host')
    expect(LEGACY_VIEWER_SEATS.primarySeat).toBe('ceo')
    expect(LEGACY_VIEWER_SEATS.seats).toHaveLength(6)
    expect(LEGACY_VIEWER_SEATS.seats.every(seat => seat.position === 'local')).toBe(true)
  })

  it('Given self=cfo 与 CEO remote，Then 本席位/远端/缺失未在名册正确，primarySeat=self', () => {
    const read = viewerSeatsFromCollaboration(enabled('cfo', {
      ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' },
      cfo: { mode: 'local' },
      coo: { mode: 'local' },
    }))
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.value.mode).toBe('multi-node')
    expect(read.value.self).toBe('cfo')
    expect(read.value.primarySeat).toBe('cfo')
    expect(read.value.seats.find(seat => seat.role === 'cfo')?.position).toBe('self')
    expect(read.value.seats.find(seat => seat.role === 'ceo')).toEqual({
      role: 'ceo',
      position: 'remote',
      node: 'ceo',
      url: 'http://127.0.0.1:3191',
    })
    expect(read.value.seats.find(seat => seat.role === 'vp-eng')?.position).toBe('unlisted')
  })

  it('Given enabled:false，Then 仍是旧单机', () => {
    expect(viewerSeatsFromCollaboration(JSON.stringify({ enabled: false, seats: {} })))
      .toEqual({ ok: true, value: LEGACY_VIEWER_SEATS })
  })

  it('Given 坏 JSON 或未知 self，Then 返回 ok:false 不伪装旧单机', () => {
    expect(viewerSeatsFromCollaboration('{').ok).toBe(false)
    expect(viewerSeatsFromCollaboration(JSON.stringify({ enabled: true, self: 'nope', seats: {} })).ok).toBe(false)
    expect(viewerSeatsFromCollaboration(JSON.stringify({ enabled: true, self: 'cfo', seats: [] })).ok).toBe(false)
  })
})

describe('Scenario: 每节点公司 preset 隔离', () => {
  it('Given 只启用 cfo 且 default=cfo，Then 通过；多角色/缺 self/错 default 都拒', () => {
    const ok = [{ id: 'cfo' }, { id: 'worker' }, { id: 'quality-loop-verifier' }]
    expect(companyPresetIsolationProblem('cfo', ok, 'cfo')).toBeUndefined()
    expect(companyPresetIsolationProblem('cfo', [{ id: 'cfo' }, { id: 'ceo' }], 'cfo')).toMatch(/other company role/)
    expect(companyPresetIsolationProblem('cfo', [], 'cfo')).toMatch(/not enabled/)
    expect(companyPresetIsolationProblem('cfo', [{ id: 'cfo' }], 'ceo')).toMatch(/default agent preset/)
    expect(companyPresetIsolationProblem('cfo', [{ id: 'cfo', broken: 'x' }], 'cfo')).toMatch(/broken/)
  })
})

// 负例留证 2026-12-21：BUG-889 —— BUG-860 后 Hub 席位可无 url，viewerSeatsFromCollaboration 仍把无 url 的 remote 当 local。
describe('BUG-889：无 url 的 remote 席位仍为 remote', () => {
  it('BUG-889：remote 无 url 不再落到 local；有 url 的 remote 不回归', () => {
    const read = viewerSeatsFromCollaboration(JSON.stringify({
      enabled: true, self: 'ceo', seats: { 'vp-eng': { mode: 'remote', node: 'node-b' } },
      hub: { url: 'http://hub.local:3000', companyId: 'c1' },
    }))
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.value.seats.find(seat => seat.role === 'vp-eng')?.position).toBe('remote')
    const withUrl = viewerSeatsFromCollaboration(enabled('ceo', { 'vp-eng': { mode: 'remote', node: 'node-b', url: 'http://h:1' } }))
    expect(withUrl.ok).toBe(true)
    if (!withUrl.ok) return
    expect(withUrl.value.seats.find(seat => seat.role === 'vp-eng')?.position).toBe('remote')
  })
})
