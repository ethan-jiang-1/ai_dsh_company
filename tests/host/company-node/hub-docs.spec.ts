import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { HubStore } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer, type HubServerHandle } from '../../../packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge, type HubDocsBridgeHandle } from '../../../packages/company-pack/src/host/company-node/hub-docs.ts'
import type { CompanyHubFetch } from '../../../packages/company-pack/src/host/company-node/provider.ts'

// 负例留证 2026-12-20：BUG-773（删除被推回复活）、BUG-774（409 静默覆盖本地编辑）、
// BUG-789（超限文档卡死整轮同步）、BUG-796（writeTextInside 返回 false 被忽略）——
// 下列守卫逐条在真 HubStore + 真 HTTP + 真 bridge 上实跑红→绿。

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

async function sleep(ms: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, ms))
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

  it('BUG-773: Hub 文档 deleted:true 后 owner bridge 删除本地投影且不把旧内容推回复活', async () => {
    const path = '.dsh-company/deliverables/2026-acme/final.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'ORIGINAL')
    store.putDoc({ seat: 'ceo', path, text: 'ORIGINAL', ifMatch: 0 })
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20,
    }))
    await waitFor(() => existsSync(join(root, path)))
    store.putDoc({ seat: 'ceo', path, text: '', deleted: true, ifMatch: 1 })
    await waitFor(() => !existsSync(join(root, path)))
    await sleep(80)
    expect(store.getDoc(path)?.deleted).toBe(true)
    expect(store.getDoc(path)?.version).toBe(2)
    expect(existsSync(join(root, path))).toBe(false)
  })

  it('BUG-774: Push 409 时保留本地编辑并把冲突暴露给 onError，不用远端内容静默覆盖', async () => {
    const path = '.dsh-company/deliverables/2026-acme/final.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'LOCAL-EDIT')
    store.putDoc({ seat: 'ceo', path, text: 'BASE-VERSION', ifMatch: 0 })
    let raced = false
    const errors: unknown[] = []
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if (!raced && init.method === 'PUT') {
        raced = true
        store.putDoc({ seat: 'ceo', path, text: 'REMOTE-WINNER', ifMatch: 1 })
      }
      return fetch(url, init)
    }
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20,
      fetchImpl, onError: (error) => { errors.push(error) },
    }))
    await waitFor(() => raced && errors.length > 0)
    await sleep(80)
    expect(readFileSync(join(root, path), 'utf8')).toBe('LOCAL-EDIT')
    expect(store.getDoc(path)?.text).toBe('REMOTE-WINNER')
    expect(String(errors[0])).toContain('Hub docs conflict')
  })

  it('BUG-789: 一个超限共享文档只报自己失败，其它本地文档仍推送、远端文档仍拉取', async () => {
    const bigPath = '.dsh-company/deliverables/a-large/final.md'
    const smallPath = '.dsh-company/deliverables/b-small/final.md'
    const remotePath = '.dsh-company/deliverables/x/drafts/cfo.md'
    const root = temp()
    mkdirSync(dirname(join(root, bigPath)), { recursive: true })
    mkdirSync(dirname(join(root, smallPath)), { recursive: true })
    writeFileSync(join(root, bigPath), 'x'.repeat(2_100_000))
    writeFileSync(join(root, smallPath), 'SMALL-DOC')
    store.putDoc({ seat: 'cfo', path: remotePath, text: 'REMOTE-DOC', ifMatch: 0 })
    const errors: unknown[] = []
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20,
      onError: (error) => { errors.push(error) },
    }))
    await waitFor(() => store.getDoc(smallPath)?.text === 'SMALL-DOC' && existsSync(join(root, remotePath)))
    expect(readFileSync(join(root, remotePath), 'utf8')).toBe('REMOTE-DOC')
    expect(errors.some(error => String(error).includes('HTTP 413'))).toBe(true)
  })

  it('BUG-796: 本地目标不可写导致 writeTextInside=false 时报错，不静默假装拉取成功', async () => {
    const remotePath = '.dsh-company/deliverables/y/drafts/cfo.md'
    const root = temp()
    mkdirSync(join(root, remotePath), { recursive: true })
    store.putDoc({ seat: 'cfo', path: remotePath, text: 'REMOTE', ifMatch: 0 })
    const errors: unknown[] = []
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20,
      onError: (error) => { errors.push(error) },
    }))
    await waitFor(() => errors.some(error => String(error).includes('Hub docs write failed')))
    expect(statSync(join(root, remotePath)).isDirectory()).toBe(true)
  })
})
