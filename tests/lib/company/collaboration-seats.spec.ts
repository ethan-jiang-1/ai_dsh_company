/**
 * companySeats 路由判据（S1）：
 * 证明：协作表存在且席位 remote 时 providerFor 返回 company-node；旧单机/未列席位返回 spawn；
 *       坏配置由 parse 返回错误、不静默当作旧单机。
 * 不证明：真实 preset 挂载时 `!!js` 求值、真实 provider 调用（后续 preset 真挂载与 keyless 车道另证）。
 */
import { describe, expect, it } from 'vitest'
import {
  collaborationWithHubSeats,
  LEGACY_COLLABORATION_SEATS,
  parseCollaborationSeats,
  remoteSeatFor,
  seatProviderFor,
} from '../../../packages/company-pack/src/lib/company/collaboration-seats.ts'

describe('companySeats 路由判据', () => {
  it('Given 旧单机无协作表，When 询问任意席位，Then provider 是 spawn', () => {
    expect(seatProviderFor(LEGACY_COLLABORATION_SEATS, 'cfo')).toBe('spawn')
  })

  it('Given 协作表把 cfo 配成 remote，When 询问 cfo，Then provider 是 company-node；未列席位仍是 spawn', () => {
    const parsed = parseCollaborationSeats(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: {
        cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' },
      },
    }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(seatProviderFor(parsed.value, 'cfo')).toBe('company-node')
    expect(seatProviderFor(parsed.value, 'coo')).toBe('spawn')
  })

  it('Given Hub seats 权威快照，Then 替换本地 seats、跳过 self、保留 hub/tier1Scope', () => {
    const raw = JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: {
        cfo: { mode: 'local' },
        cmo: { mode: 'remote', node: 'cmo', url: 'http://127.0.0.1:3193' },
      },
      hub: { url: 'http://127.0.0.1:3170', companyId: 'co-test' },
      tier1Scope: 'draft',
    })
    const next = collaborationWithHubSeats(raw, [
      { seat: 'ceo', nodeId: 'ceo', endpoint: 'http://127.0.0.1:3171' },
      { seat: 'cfo', nodeId: 'cfo', endpoint: 'http://127.0.0.1:3172' },
      { seat: 'cmo', nodeId: 'cmo', endpoint: '' },
    ])
    expect(next.ok).toBe(true)
    if (!next.ok) return
    const parsed = parseCollaborationSeats(next.text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.seats).toEqual({
      cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' },
      cmo: { mode: 'remote', node: 'cmo' },
    })
    expect(parsed.value.hub).toEqual({ url: 'http://127.0.0.1:3170', companyId: 'co-test' })
    expect(parsed.value.tier1Scope).toBe('draft')
  })

  it('Given 没有 hub 或坏 JSON，When 合并 Hub seats，Then 返回错误而不写假快照', () => {
    expect(collaborationWithHubSeats('{', []).ok).toBe(false)
    expect(collaborationWithHubSeats(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: {},
    }), []).ok).toBe(false)
  })

  it('Given 协作表是坏 JSON，When 解析，Then 返回错误而不是旧单机', () => {
    const parsed = parseCollaborationSeats('{')
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.error).toMatch(/JSON|解析/)
  })

  it('Given enabled 但 self/seats 形状不对，When 解析，Then 返回错误', () => {
    for (const raw of [
      { enabled: true, seats: {} },
      { enabled: true, self: 'unknown', seats: {} },
      { enabled: true, self: 'ceo', seats: [] },
    ]) {
      expect(parseCollaborationSeats(JSON.stringify(raw)).ok, JSON.stringify(raw)).toBe(false)
    }
  })

  it('Given remote 席位缺 node/url 或 URL 非法，When 解析，Then 返回错误', () => {
    for (const seat of [
      { mode: 'remote' },
      { mode: 'remote', node: 'cfo' },
      { mode: 'remote', node: 'cfo', url: 'not-a-url' },
      { mode: 'remote', node: '', url: 'http://127.0.0.1:1' },
      { mode: 'remote', node: 'cfo', url: 'ftp://127.0.0.1:1' },
    ]) {
      const raw = JSON.stringify({ enabled: true, self: 'ceo', seats: { cfo: seat } })
      expect(parseCollaborationSeats(raw).ok, raw).toBe(false)
    }
  })

  it('Given 未知席位 key 或未知 seat 查询，When 解析/路由，Then fail-closed', () => {
    const parsed = parseCollaborationSeats(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { not_a_role: { mode: 'local' } },
    }))
    expect(parsed.ok).toBe(false)

    const config = parseCollaborationSeats(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' } },
    }))
    expect(config.ok).toBe(true)
    if (config.ok) expect(() => seatProviderFor(config.value, 'not-a-role')).toThrow(/unknown seat/)
  })

  it('Given remote 表，When 读取 remoteSeatFor，Then 只暴露 remote 端点与 self', () => {
    const parsed = parseCollaborationSeats(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: {
        cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' },
        coo: { mode: 'local' },
      },
    }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.self).toBe('ceo')
    expect(remoteSeatFor(parsed.value, 'cfo')).toEqual({ node: 'cfo', url: 'http://127.0.0.1:3172' })
    expect(remoteSeatFor(parsed.value, 'coo')).toBeUndefined()
    expect(remoteSeatFor(LEGACY_COLLABORATION_SEATS, 'cfo')).toBeUndefined()
  })

  it('Given hub url/companyId，When 解析，Then 暴露 hub；坏 hub 拒绝', () => {
    const parsed = parseCollaborationSeats(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' } },
      hub: { url: 'http://127.0.0.1:3170', companyId: 'co-test' },
    }))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.value.hub).toEqual({ url: 'http://127.0.0.1:3170', companyId: 'co-test' })
    for (const hub of [
      { url: 'not-a-url', companyId: 'co-test' },
      { url: 'http://127.0.0.1:3170' },
      { url: 'http://127.0.0.1:3170', companyId: '' },
      null,
    ]) {
      expect(parseCollaborationSeats(JSON.stringify({
        enabled: true,
        self: 'ceo',
        seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' } },
        hub,
      })).ok, JSON.stringify(hub)).toBe(false)
    }
  })

  it('Given tier1Scope draft，Then 暴露；未知值拒绝', () => {
    const base = {
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' } },
    }
    const parsed = parseCollaborationSeats(JSON.stringify({ ...base, tier1Scope: 'draft' }))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.value.tier1Scope).toBe('draft')
    expect(parseCollaborationSeats(JSON.stringify({ ...base, tier1Scope: 'read-write' })).ok).toBe(false)
  })
})


// 负例留证 2026-12-21：BUG-860 —— Hub 模式无 endpoint 的 remote 席位被当无效丢弃，provider 降级为 spawn。
describe('BUG-860：Hub 模式缺 endpoint 的席位保留为 company-node', () => {
  it('BUG-860：hub 存在时 remote 可省 url 且 seatProviderFor 仍为 company-node；无 hub 仍拒', () => {
    const withHub = parseCollaborationSeats(JSON.stringify({
      enabled: true, self: 'ceo', seats: { cfo: { mode: 'remote', node: 'cfo' } },
      hub: { url: 'http://hub.local', companyId: 'co' },
    }))
    expect(withHub.ok).toBe(true)
    if (withHub.ok) expect(seatProviderFor(withHub.value, 'cfo')).toBe('company-node')
    expect(parseCollaborationSeats(JSON.stringify({
      enabled: true, self: 'ceo', seats: { cfo: { mode: 'remote', node: 'cfo' } },
    })).ok).toBe(false)
  })
})

describe('collaboration.json 可选 schemaVersion 读宽写严（W1-S2）', () => {
  it('缺省与 schemaVersion:1 合法；高版本或非整数 schemaVersion fail-closed', () => {
    const base = { enabled: true, self: 'ceo', seats: { cfo: { mode: 'local' } } }
    expect(parseCollaborationSeats(JSON.stringify(base)).ok).toBe(true)
    const v1 = parseCollaborationSeats(JSON.stringify({ schemaVersion: 1, ...base }))
    expect(v1.ok).toBe(true)
    if (v1.ok) expect(v1.value.schemaVersion).toBe(1)
    for (const badVersion of [2, 0, -1, '1', 1.5, null]) {
      const res = parseCollaborationSeats(JSON.stringify({ schemaVersion: badVersion, ...base }))
      expect(res.ok, String(badVersion)).toBe(false)
    }
    const disabledBad = parseCollaborationSeats(JSON.stringify({ schemaVersion: 2, enabled: false, seats: {} }))
    expect(disabledBad.ok).toBe(false)
  })
})
