import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { HubStore } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer, type HubServerHandle } from '../../../packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge, type HubDocsBridgeHandle } from '../../../packages/company-pack/src/host/company-node/hub-docs.ts'

const roots: string[] = []
const bridges: HubDocsBridgeHandle[] = []
let store: HubStore
let server: HubServerHandle

beforeEach(async () => {
  store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
  server = await startHubServer({ store, adminToken: 'admin-secret', port: 0 })
  store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
  store.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
})

afterEach(async () => {
  for (const bridge of bridges.splice(0)) await bridge.stop()
  await server.close()
  store.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function temp(): string {
  const root = mkdtempSync(join(tmpdir(), 'hub-docs-'))
  roots.push(root)
  return root
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error('condition not met before timeout')
}

describe('S2 Hub docs bridge', () => {
  it('pulls shared Hub docs into every local projection root', async () => {
    const path = '.dsh-company/deliverables/2026-acme/drafts/cfo.md'
    store.putDoc({ seat: 'cfo', path, text: 'HUB-DRAFT', ifMatch: 0 })
    const first = temp()
    const second = temp()
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [first, second], pollMs: 20,
    }))
    await waitFor(() => existsSync(join(first, path)) && existsSync(join(second, path)))
    expect(readFileSync(join(first, path), 'utf8')).toBe('HUB-DRAFT')
    expect(readFileSync(join(second, path), 'utf8')).toBe('HUB-DRAFT')
  })

  it('pushes a locally owned shared doc to Hub with If-Match and skips non-shared paths', async () => {
    const path = '.dsh-company/deliverables/2026-acme/drafts/cfo.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'LOCAL-DRAFT')
    const privatePath = '.dsh-company/kb/cfo/journal/private.md'
    mkdirSync(dirname(join(root, privatePath)), { recursive: true })
    writeFileSync(join(root, privatePath), 'PRIVATE')
    bridges.push(startHubDocsBridge({
      seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [root], pollMs: 20,
    }))
    await waitFor(() => store.getDoc(path)?.text === 'LOCAL-DRAFT')
    expect(store.getDoc(privatePath)).toBeUndefined()
    expect(store.getDoc(path)?.ownerSeat).toBe('cfo')
  })
})
