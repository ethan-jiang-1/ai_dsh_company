// 负例留证 2026-12-19：Hub /pulse 未校验 pulseSeats 角色且非白名单席位可读全局 finalDocs（BUG-766）；严检与 403 后绿。
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { HubStore } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer, type HubServerHandle } from '../../../packages/company-pack/src/host/hub/hub-server.ts'

let store: HubStore | undefined
let server: HubServerHandle | undefined

interface PulseSeat {
  readonly seat: string
  readonly consults: number
  readonly pending: number
}

interface PulseBody {
  readonly pulse: { readonly seats: readonly PulseSeat[]; readonly finalDocs: number }
}

afterEach(async () => {
  await server?.close()
  store?.close()
  server = undefined
  store = undefined
})

function seats(): HubStore {
  store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
  store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'ceo-token', seatEpoch: 1 })
  store.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'cfo-token', seatEpoch: 1 })
  return store
}

describe('S3 公司脉搏', () => {
  it('默认关：没有 pulseSeats 时 GET /pulse 返回 404', async () => {
    const hub = seats()
    server = await startHubServer({ store: hub, adminToken: 'admin', port: 0 })
    const response = await fetch(`${server.url}/pulse`, { headers: { authorization: 'Bearer cfo-token' } })
    expect(response.status).toBe(404)
  })

  it('可选开启：只返回元数据与白名单 seat，不含正文', async () => {
    const hub = seats()
    const first = hub.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 'thread-1', prompt: 'SECRET-Q1' })
    hub.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 'thread-1', prompt: 'SECRET-Q2' })
    hub.claimMessage(first.id, 'cfo', 'worker-1')
    hub.putDoc({ seat: 'ceo', path: '.dsh-company/deliverables/x/final.md', text: 'SECRET-FINAL', ifMatch: 0 })
    server = await startHubServer({ store: hub, adminToken: 'admin', port: 0, pulseSeats: ['cfo'] })
    const response = await fetch(`${server.url}/pulse`, { headers: { authorization: 'Bearer cfo-token' } })
    expect(response.status).toBe(200)
    const body = await response.json() as PulseBody
    expect(body.pulse.seats).toEqual([{ seat: 'cfo', consults: 2, pending: 2 }])
    expect(body.pulse.finalDocs).toBe(1)
    expect(JSON.stringify(body)).not.toContain('SECRET')
  })

  it('BUG-766：启动时拒绝非法 pulseSeats 角色，且非白名单席位调用 GET /pulse 返回 403', async () => {
    const hub = seats()
    hub.putDoc({ seat: 'ceo', path: '.dsh-company/deliverables/x/final.md', text: 'SECRET-FINAL', ifMatch: 0 })
    await expect(startHubServer({ store: hub, adminToken: 'admin', port: 0, pulseSeats: ['CEO', 'ghost'] }))
      .rejects.toThrow(/unknown company role/)

    server = await startHubServer({ store: hub, adminToken: 'admin', port: 0, pulseSeats: ['cfo'] })
    const allowed = await fetch(`${server.url}/pulse`, { headers: { authorization: 'Bearer cfo-token' } })
    expect(allowed.status).toBe(200)

    const denied = await fetch(`${server.url}/pulse`, { headers: { authorization: 'Bearer ceo-token' } })
    expect(denied.status).toBe(403)
    expect(await denied.text()).not.toContain('finalDocs')
  })

  it('2B-4: POST /pulse/opt-in 自愿开关、非开启者 403、全部退出回 404 且不泄密', async () => {
    const hub = seats()
    hub.registerSeat({ seat: 'cmo', nodeId: 'cmo', token: 'cmo-token', seatEpoch: 1 })
    hub.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'SECRET-PULSE' })
    hub.putDoc({ seat: 'ceo', path: '.dsh-company/deliverables/p1/final.md', text: 'SECRET-DOC', ifMatch: 0 })
    server = await startHubServer({ store: hub, adminToken: 'admin', port: 0 })

    expect((await fetch(`${server.url}/pulse`, { headers: { authorization: 'Bearer ceo-token' } })).status).toBe(404)
    expect((await fetch(`${server.url}/pulse/opt-in`, {
      method: 'POST',
      headers: { authorization: 'Bearer ceo-token', 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    })).status).toBe(200)
    expect((await fetch(`${server.url}/pulse/opt-in`, {
      method: 'POST',
      headers: { authorization: 'Bearer cfo-token', 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    })).status).toBe(200)

    const okRes = await fetch(`${server.url}/pulse`, { headers: { authorization: 'Bearer ceo-token' } })
    expect(okRes.status).toBe(200)
    const okText = await okRes.text()
    expect(okText).not.toContain('SECRET')
    const parsed = JSON.parse(okText) as PulseBody
    expect(parsed.pulse.seats.map(item => item.seat).sort()).toEqual(['ceo', 'cfo'])
    expect(parsed.pulse.finalDocs).toBe(1)

    expect((await fetch(`${server.url}/pulse`, { headers: { authorization: 'Bearer cmo-token' } })).status).toBe(403)

    await fetch(`${server.url}/pulse/opt-in`, {
      method: 'POST',
      headers: { authorization: 'Bearer ceo-token', 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    })
    await fetch(`${server.url}/pulse/opt-in`, {
      method: 'POST',
      headers: { authorization: 'Bearer cfo-token', 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    })
    expect((await fetch(`${server.url}/pulse`, { headers: { authorization: 'Bearer ceo-token' } })).status).toBe(404)
  })

  it('2B-4 migration (P5): 旧库无 pulse_opt_in 列时幂等补列', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-pulse-migrate-'))
    const dbPath = join(dir, 'hub.sqlite')
    try {
      const legacy = new DatabaseSync(dbPath)
      legacy.exec(`
        CREATE TABLE seats (
          company_id TEXT NOT NULL,
          seat TEXT NOT NULL,
          node_id TEXT NOT NULL,
          endpoint TEXT NOT NULL DEFAULT '',
          token_hash TEXT NOT NULL,
          seat_epoch INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          last_seen INTEGER,
          PRIMARY KEY (company_id, seat)
        );
      `)
      legacy.close()
      const migrated = new HubStore({ dbPath, companyId: 'co' })
      migrated.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'ceo-tok', seatEpoch: 1 })
      migrated.setPulseOptIn('ceo', true)
      expect([...migrated.effectivePulseSeats(new Set())]).toEqual(['ceo'])
      migrated.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
