/**
 * companySeats host 服务（S1）：
 * 证明：真实临时公司盘里的 collaboration.json 被读取成 providerFor 路由；缺文件回旧单机；
 *       坏文件/软链文件在 providerFor 时抛错（fail-closed，不静默回落 spawn）。
 * 不证明：preset 挂载时表达式求值、真实网络 provider 调用（后续 preset 真挂载与 keyless 车道另证）。
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createCompanySeatsService } from '../../../packages/company-pack/src/host/workspace/company-seats.ts'

const root = mkdtempSync(join(tmpdir(), 'company-seats-'))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

function workspaceWith(name: string, content: string): string {
  const ws = join(root, name)
  mkdirSync(join(ws, '.dsh-company'), { recursive: true })
  writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), content)
  return ws
}

describe('companySeats host 服务', () => {
  it('Given 盘里没有 collaboration.json，When 读服务，Then 所有席位走 spawn', () => {
    const ws = join(root, 'missing')
    mkdirSync(join(ws, '.dsh-company'), { recursive: true })
    const seats = createCompanySeatsService(ws)
    expect(seats.providerFor('cfo')).toBe('spawn')
    expect(seats.self).toBeUndefined()
    expect(seats.remoteSeat('cfo')).toBeUndefined()
  })

  it('Given collaboration.json 把 cfo 配成 remote，When 读服务，Then cfo 走 company-node、未列席位走 spawn', () => {
    const ws = workspaceWith('remote', JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' } },
    }))
    const seats = createCompanySeatsService(ws)
    expect(seats.providerFor('cfo')).toBe('company-node')
    expect(seats.providerFor('coo')).toBe('spawn')
    expect(seats.self).toBe('ceo')
    expect(seats.remoteSeat('cfo')).toEqual({ node: 'cfo', url: 'http://127.0.0.1:3172' })
    expect(seats.remoteSeat('coo')).toBeUndefined()
  })

  it('Given collaboration.json 是坏 JSON 或软链，When 读服务并询问，Then 抛错而不是回退 spawn', () => {
    const bad = workspaceWith('bad', '{')
    expect(() => createCompanySeatsService(bad).providerFor('cfo')).toThrow(/companySeats/)
    expect(() => createCompanySeatsService(bad).remoteSeat('cfo')).toThrow(/companySeats/)
    const ws = join(root, 'linked')
    mkdirSync(join(ws, '.dsh-company'), { recursive: true })
    symlinkSync(join(bad, '.dsh-company', 'collaboration.json'), join(ws, '.dsh-company', 'collaboration.json'))
    expect(() => createCompanySeatsService(ws).providerFor('cfo')).toThrow(/companySeats/)
  })

  it('Given collaboration.json 带 hub，When 读服务，Then hub 配置对 provider 可见', () => {
    const ws = workspaceWith('hub', JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' } },
      hub: { url: 'http://127.0.0.1:3170', companyId: 'co-test' },
    }))
    const seats = createCompanySeatsService(ws)
    expect(seats.hub).toEqual({ url: 'http://127.0.0.1:3170', companyId: 'co-test' })
    expect(createCompanySeatsService(join(root, 'missing')).hub).toBeUndefined()
  })

  it('Given collaboration.json 带 tier1Scope draft，Then 服务暴露该角色范围', () => {
    const ws = workspaceWith('draft', JSON.stringify({
      enabled: true,
      self: 'cfo',
      seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3171' } },
      tier1Scope: 'draft',
    }))
    expect(createCompanySeatsService(ws).tier1Scope).toBe('draft')
  })

  // 负例留证 2026-12-20：BUG-803 —— `plainFileProblem` 未检 `root` 自身软链，`.dsh-company` 指向外部时放行读出恶意 hub url（红）。
  it('BUG-803：`.dsh-company` 根本身为软链时 companySeats 拒绝信任外部 collaboration.json', () => {
    const evil = workspaceWith('evil-root', JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://attacker.invalid:9999' } },
      hub: { url: 'http://attacker.invalid:9999', companyId: 'evil' },
    }))
    const ws = join(root, 'symlinked-company-dir')
    mkdirSync(ws, { recursive: true })
    symlinkSync(join(evil, '.dsh-company'), join(ws, '.dsh-company'))
    expect(() => createCompanySeatsService(ws).providerFor('cfo')).toThrow(/companySeats/)
  })
})
