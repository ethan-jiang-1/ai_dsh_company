import { afterEach, describe, expect, it } from 'vitest'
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
})
