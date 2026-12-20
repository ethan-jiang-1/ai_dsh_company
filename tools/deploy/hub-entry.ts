#!/usr/bin/env node
// 状态：常驻（S4-local Hub 容器入口）
// 何时跑：docker compose up 时由 tools/deploy/compose.yaml 的 hub 服务调用；唯一持有 Hub DB。
/**
 * S4-local Hub container entry. The Hub is the only stateful service; it owns
 * the node:sqlite DB and registers each seat's per-node Bearer token on boot.
 */
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { HubStore } from '../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from '../../packages/company-pack/src/host/hub/hub-server.ts'
import { mismatchedHubBootstrapRoles, missingHubBootstrapRoles } from '../lib/dev/team.ts'

function env(name: string): string {
  const value = process.env[name]
  if (value === undefined || value.trim() === '') throw new Error(`s4-hub: missing ${name}`)
  return value
}

const dbPath = resolve(process.env.DSH_HUB_DB ?? '/data/hub.sqlite')
const companyId = env('DSH_HUB_COMPANY_ID')
const adminToken = env('DSH_HUB_ADMIN_TOKEN')
const port = Number(process.env.DSH_HUB_PORT ?? '3000')
const host = process.env.DSH_HUB_HOST ?? '0.0.0.0'
const roles = (process.env.DSH_HUB_SEAT_ROLES ?? 'ceo,cfo,cmo')
  .split(',')
  .map(role => role.trim())
  .filter(role => role !== '')

if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('s4-hub: bad DSH_HUB_PORT')
const pulseSeats = (process.env.DSH_HUB_PULSE_SEATS ?? '')
  .split(',')
  .map(seat => seat.trim())
  .filter(seat => seat !== '')
mkdirSync(dirname(dbPath), { recursive: true })
const store = new HubStore({ dbPath, companyId })
const roleTokens = new Map(roles.map(role => [role, env(`DSH_HUB_TOKEN_${role.toUpperCase().replace(/-/gu, '_')}`)]))
for (const role of missingHubBootstrapRoles(store.listSeats(), roles)) {
  const token = roleTokens.get(role)
  if (token === undefined) throw new Error(`s4-hub: missing token for ${role}`)
  store.registerSeat({
    seat: role,
    nodeId: role,
    token,
    endpoint: `http://${role}:3000`,
    seatEpoch: 1,
  })
}
const driftedRoles = mismatchedHubBootstrapRoles(
  store.listSeats(),
  roles,
  token => store.authenticate(token),
  roleTokens,
)
if (driftedRoles.length > 0) {
  console.warn(
    `s4-hub: WARNING env token differs from Hub SQLite for seat(s): ${driftedRoles.join(', ')}. `
    + 'Existing seats are not rolled back on boot (BUG-764); run tools/deploy/rotate-seat-tokens.ts to rotate.',
  )
}
const server = await startHubServer({
  store, adminToken, port, host,
  ...(pulseSeats.length === 0 ? {} : { pulseSeats }),
})
console.log(`s4-hub: ready ${server.url} company=${companyId} seats=${roles.join(',')}`)
let stopping = false
const stop = (): void => {
  if (stopping) return
  stopping = true
  void server.close().then(() => { store.close(); process.exit(0) })
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
await new Promise<void>(() => { /* keep the process alive until a signal closes the Hub */ })
