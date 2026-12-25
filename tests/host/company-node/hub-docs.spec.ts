import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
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

async function waitFor(predicate: () => boolean, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error('condition not met before timeout')
}

function trackBridgeFetch(inner: CompanyHubFetch = fetch): {
  readonly fetchImpl: CompanyHubFetch
  waitCycles(count: number): Promise<void>
} {
  let listCalls = 0
  const fetchImpl: CompanyHubFetch = async (url, init) => {
    const res = await inner(url, init)
    if ((init?.method ?? 'GET') === 'GET' && url.endsWith('/docs')) listCalls += 1
    return res
  }
  return {
    fetchImpl,
    async waitCycles(count: number): Promise<void> {
      const target = listCalls + count * 2
      await waitFor(() => listCalls >= target)
    },
  }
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
    const tracker = trackBridgeFetch()
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20,
      fetchImpl: tracker.fetchImpl,
    }))
    await waitFor(() => existsSync(join(root, '.dsh-company/collaboration-docs-sync.json')))
    store.putDoc({ seat: 'ceo', path, text: '', deleted: true, ifMatch: 1 })
    await waitFor(() => !existsSync(join(root, path)))
    await tracker.waitCycles(2)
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
    const tracker = trackBridgeFetch(fetchImpl)
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20,
      fetchImpl: tracker.fetchImpl, onError: (error) => { errors.push(error) },
    }))
    await waitFor(() => raced && errors.length > 0)
    await tracker.waitCycles(2)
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

  // 负例留证 2026-12-20：BUG-818 —— `PUT /docs` 返回 `{ ok, doc }` 信封未解包导致每次真实推送报错（红）。
  it('BUG-818：真实 HubServer PUT /docs 成功推送零错误', async () => {
    const path = '.dsh-company/deliverables/env-818/final.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'V1')
    const errors: unknown[] = []
    const tracker = trackBridgeFetch()
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20,
      fetchImpl: tracker.fetchImpl, onError: (error) => { errors.push(error) },
    }))
    await waitFor(() => store.getDoc(path)?.version === 1)
    await tracker.waitCycles(2)
    expect(errors).toEqual([])
  })

  // 负例留证 2026-12-20：BUG-811 —— pull 异步窗口覆盖 owner 并发编辑，且 tombstone 同步后永久吞掉重建（红）。
  it('BUG-811：TOCTOU pull 不覆写并发编辑，且 tombstone 清理后 owner 可重建新版本', async () => {
    const path = '.dsh-company/deliverables/tomb-811/final.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'V1')
    store.putDoc({ seat: 'ceo', path, text: 'V1', ifMatch: 0 })
    const errors: unknown[] = []
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20,
      onError: (error) => { errors.push(error) },
    }))
    await waitFor(() => existsSync(join(root, '.dsh-company/collaboration-docs-sync.json')))
    store.putDoc({ seat: 'ceo', path, text: '', deleted: true, ifMatch: 1 })
    await waitFor(() => !existsSync(join(root, path)))
    // tombstone 已同步清理本地后，owner 合法重新创建同名文档应推送升版本（v3, deleted: false）
    writeFileSync(join(root, path), 'RECREATED-V3')
    await waitFor(() => store.getDoc(path)?.deleted === false && store.getDoc(path)?.version === 3)
    expect(readFileSync(join(root, path), 'utf8')).toBe('RECREATED-V3')
    expect(errors).toEqual([])
  })

  it('BUG-811：async GET 窗口内 owner 并发写入 V2 后 pull 不得覆写回 V1', async () => {
    const path = '.dsh-company/deliverables/toctou-811/final.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'V1-OLD')
    store.putDoc({ seat: 'ceo', path, text: 'V1-OLD', ifMatch: 0 })
    let listCalls = 0
    let raced = false
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if (init.method === 'GET' && url.endsWith('/docs')) {
        listCalls += 1
        // 首次 list (push 前) 匹配 V1-OLD；第二次 list (pull 前) 模拟远端先行推进到 V1-REMOTE 触发 async GET pull。
        if (listCalls === 2) store.putDoc({ seat: 'ceo', path, text: 'V1-REMOTE', ifMatch: 1 })
      }
      if (!raced && init.method === 'GET' && url.includes(encodeURIComponent(path))) {
        raced = true
        const res = await fetch(url, init)
        writeFileSync(join(root, path), 'V2-CONCURRENT')
        return res
      }
      return fetch(url, init)
    }
    const tracker = trackBridgeFetch(fetchImpl)
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20, fetchImpl: tracker.fetchImpl,
    }))
    await waitFor(() => raced)
    await tracker.waitCycles(2)
    expect(readFileSync(join(root, path), 'utf8')).toBe('V2-CONCURRENT')
  })

  it('BUG-811：双根 [ownerWs, dutyWs] 下 owner 改写 V2 后 dutyWs 正常拉取 V2 且不循环 GET', async () => {
    const path = '.dsh-company/deliverables/two-root-811/final.md'
    const ownerWs = temp()
    const dutyWs = temp()
    mkdirSync(dirname(join(ownerWs, path)), { recursive: true })
    mkdirSync(dirname(join(dutyWs, path)), { recursive: true })
    writeFileSync(join(ownerWs, path), 'V2-OWNER')
    writeFileSync(join(dutyWs, path), 'V1-DUTY')
    const older = new Date(Date.now() - 5000)
    utimesSync(join(dutyWs, path), older, older)
    store.putDoc({ seat: 'ceo', path, text: 'V1-DUTY', ifMatch: 0 })
    let docGets = 0
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if (init.method === 'GET' && url.includes(encodeURIComponent(path))) docGets += 1
      return fetch(url, init)
    }
    const tracker = trackBridgeFetch(fetchImpl)
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [ownerWs, dutyWs], pollMs: 20, fetchImpl: tracker.fetchImpl,
    }))
    await waitFor(() => readFileSync(join(dutyWs, path), 'utf8') === 'V2-OWNER')
    const getsAfterSync = docGets
    await tracker.waitCycles(2)
    expect(readFileSync(join(ownerWs, path), 'utf8')).toBe('V2-OWNER')
    expect(docGets).toBe(getsAfterSync)
  })

  it('BUG-811：双根 [ownerWs, dutyWs] TOCTOU 时，dutyWs 拉取的新 mtime 投影不得在下一轮反覆盖 ownerWs 未同步编辑', async () => {
    const path = '.dsh-company/deliverables/two-root-toctou-811/final.md'
    const ownerWs = temp()
    const dutyWs = temp()
    mkdirSync(dirname(join(ownerWs, path)), { recursive: true })
    mkdirSync(dirname(join(dutyWs, path)), { recursive: true })
    writeFileSync(join(ownerWs, path), 'V1-OLD')
    writeFileSync(join(dutyWs, path), 'V1-OLD')
    store.putDoc({ seat: 'ceo', path, text: 'V1-OLD', ifMatch: 0 })
    let listCalls = 0
    let raced = false
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if (init.method === 'GET' && url.endsWith('/docs')) {
        listCalls += 1
        if (listCalls === 2) store.putDoc({ seat: 'ceo', path, text: 'V1-REMOTE', ifMatch: 1 })
      }
      if (!raced && init.method === 'GET' && url.includes(encodeURIComponent(path))) {
        raced = true
        const res = await fetch(url, init)
        writeFileSync(join(ownerWs, path), 'V2-OWNER-EDIT')
        // 确定性制造 ownerWs mtime 早于 dutyWs 随后写入的投影，零睡眠复现 TOCTOU 窗口
        const older = new Date(Date.now() - 2000)
        utimesSync(join(ownerWs, path), older, older)
        return res
      }
      return fetch(url, init)
    }
    const tracker = trackBridgeFetch(fetchImpl)
    bridges.push(startHubDocsBridge({
      seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [ownerWs, dutyWs], pollMs: 20, fetchImpl: tracker.fetchImpl,
    }))
    await waitFor(() => raced)
    await waitFor(() => readFileSync(join(dutyWs, path), 'utf8') === 'V2-OWNER-EDIT')
    await tracker.waitCycles(2)
    expect(readFileSync(join(ownerWs, path), 'utf8')).toBe('V2-OWNER-EDIT')
    expect(readFileSync(join(dutyWs, path), 'utf8')).toBe('V2-OWNER-EDIT')
  })
})


// 负例留证 2026-12-21：BUG-840 —— host/非白名单墓碑在 ownerSeat/sharedDocOwner 守卫前被 removeProjection。
describe('BUG-840：Hub 墓碑不得删除 host 或非白名单路径', () => {
  it('BUG-840：ownerSeat=host 墓碑对普通文件不生效', async () => {
    const root = temp()
    const victim = join(root, 'important-user-file.txt')
    writeFileSync(victim, 'KEEP')
    const badDoc = { path: 'important-user-file.txt', ownerSeat: 'host', sha256: '', version: 1, updatedAt: 1, deleted: true, scope: 'company' }
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if (init.method === 'GET' && url.endsWith('/docs')) {
        return new Response(JSON.stringify({ ok: true, docs: [badDoc] }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }
    const tracker = trackBridgeFetch(fetchImpl)
    bridges.push(startHubDocsBridge({ seat: 'ceo', hubUrl: 'http://hub.invalid', token: 't', roots: [root], pollMs: 20, fetchImpl: tracker.fetchImpl }))
    await tracker.waitCycles(2)
    expect(readFileSync(victim, 'utf8')).toBe('KEEP')
  })
})

// 负例留证 2026-12-21：BUG-841 —— 二次 list 窗口覆写 V2、重启删新件、本地删除被拉取复活。
describe('BUG-841：并发窗口、持久基线与本地删除', () => {
  it('BUG-841：第二次 listHubDocs 期间写入 V2 不被 V1 覆写且随后推送 V2', async () => {
    const path = '.dsh-company/deliverables/bug841-list/final.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'V1')
    store.putDoc({ seat: 'ceo', path, text: 'V1', ifMatch: 0 })
    let listCalls = 0
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if (init.method === 'GET' && url.endsWith('/docs')) {
        listCalls += 1
        if (listCalls === 2) writeFileSync(join(root, path), 'V2-LOCAL-WINDOW')
      }
      return fetch(url, init)
    }
    bridges.push(startHubDocsBridge({ seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20, fetchImpl }))
    await waitFor(() => store.getDoc(path)?.text === 'V2-LOCAL-WINDOW')
    expect(readFileSync(join(root, path), 'utf8')).toBe('V2-LOCAL-WINDOW')
  })

  it('BUG-841：重启后 Hub 墓碑仍在时，新建本地文件不被删且推送 v3', async () => {
    const path = '.dsh-company/deliverables/bug841-restart/final.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'V1')
    const first = startHubDocsBridge({ seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20 })
    bridges.push(first)
    await waitFor(() => store.getDoc(path)?.version === 1)
    await waitFor(() => existsSync(join(root, '.dsh-company/collaboration-docs-sync.json')))
    await first.stop()
    bridges.splice(bridges.indexOf(first), 1)
    store.putDoc({ seat: 'ceo', path, text: '', deleted: true, ifMatch: 1 })
    writeFileSync(join(root, path), 'V3-RECREATED')
    bridges.push(startHubDocsBridge({ seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20 }))
    await waitFor(() => store.getDoc(path)?.version === 3 && store.getDoc(path)?.deleted === false)
    expect(readFileSync(join(root, path), 'utf8')).toBe('V3-RECREATED')
  })

  it('BUG-841：owner 本地删除已同步文件后推送墓碑且不被拉取复活', async () => {
    const path = '.dsh-company/deliverables/bug841-delete/final.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'V1')
    const tracker = trackBridgeFetch()
    bridges.push(startHubDocsBridge({ seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [root], pollMs: 20, fetchImpl: tracker.fetchImpl }))
    await waitFor(() => store.getDoc(path)?.version === 1)
    await waitFor(() => existsSync(join(root, '.dsh-company/collaboration-docs-sync.json')))
    rmSync(join(root, path))
    await waitFor(() => store.getDoc(path)?.deleted === true)
    await tracker.waitCycles(2)
    expect(existsSync(join(root, path))).toBe(false)
    expect(store.getDoc(path)?.version).toBe(2)
  })
})

// 负例留证 2026-12-21：BUG-869 —— 双根（owner+duty）下 owner 本地删除被 duty 残留挡住，tombstone 不发、被拉回复活。
// 负例留证 2026-12-21：BUG-870 —— 未改动的本地旧副本被当本地编辑，用刚 list 到的新版本 If-Match 静默覆盖 Hub 新内容。
describe('BUG-869/870：双根本地删除与落后基线', () => {
  it('BUG-869：双根下 owner 删除已同步文档 → 墓碑传播且 duty 投影一并删除', async () => {
    const path = '.dsh-company/deliverables/bug869-delete/final.md'
    const owner = temp()
    const duty = temp()
    mkdirSync(dirname(join(owner, path)), { recursive: true })
    writeFileSync(join(owner, path), 'V1')
    const tracker = trackBridgeFetch()
    bridges.push(startHubDocsBridge({ seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [owner, duty], pollMs: 20, fetchImpl: tracker.fetchImpl }))
    await waitFor(() => store.getDoc(path)?.version === 1)
    await waitFor(() => existsSync(join(duty, path)))
    rmSync(join(owner, path))
    await waitFor(() => store.getDoc(path)?.deleted === true)
    await waitFor(() => !existsSync(join(duty, path)))
    await tracker.waitCycles(2)
    expect(existsSync(join(owner, path))).toBe(false)
  })

  it('BUG-870：Hub 文档被推进到 v2 时，未改动的本地旧副本不得把它覆盖回 v1', async () => {
    const path = '.dsh-company/deliverables/bug870-stale/drafts/cfo.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'V1')
    const tracker = trackBridgeFetch()
    bridges.push(startHubDocsBridge({ seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [root], pollMs: 20, fetchImpl: tracker.fetchImpl }))
    await waitFor(() => store.getDoc(path)?.version === 1)
    await waitFor(() => existsSync(join(root, '.dsh-company/collaboration-docs-sync.json')))
    store.putDoc({ seat: 'cfo', path, text: 'V2-FROM-OTHER-NODE', ifMatch: 1 })
    await waitFor(() => readFileSync(join(root, path), 'utf8') === 'V2-FROM-OTHER-NODE')
    await tracker.waitCycles(2)
    expect(store.getDoc(path)?.text).toBe('V2-FROM-OTHER-NODE')
    expect(store.getDoc(path)?.version).toBe(2)
  })

  // 负例留证 2026-12-22：BUG-963 BUG-964 BUG-965 BUG-966 BUG-967 BUG-968
  // hub-docs 写基线吞 false、symlink 误删 Hub 文档、双根丢更新、无基线时钟偏移复活墓碑、get 丢元数据、先写 deleted:true。
  it('BUG-964：owner 本地文件替换为 symlink（unsafe）时不得向 Hub 推墓碑', async () => {
    const path = '.dsh-company/deliverables/bug964-sym/drafts/cfo.md'
    const root = temp()
    const ext = join(temp(), 'ext.md')
    writeFileSync(ext, 'V1')
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'V1')
    const tracker = trackBridgeFetch()
    bridges.push(startHubDocsBridge({ seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [root], pollMs: 20, fetchImpl: tracker.fetchImpl }))
    await waitFor(() => store.getDoc(path)?.version === 1)
    await waitFor(() => existsSync(join(root, '.dsh-company/collaboration-docs-sync.json')))
    rmSync(join(root, path))
    symlinkSync(ext, join(root, path))
    await tracker.waitCycles(2)
    expect(store.getDoc(path)?.deleted).toBe(false)
    expect(store.getDoc(path)?.text).toBe('V1')
  })

  it('BUG-965：双根并发不同未同步修改判冲突并保留两边内容', async () => {
    const path = '.dsh-company/deliverables/bug965-dual/drafts/cfo.md'
    const r0 = temp()
    const r1 = temp()
    mkdirSync(dirname(join(r0, path)), { recursive: true })
    mkdirSync(dirname(join(r1, path)), { recursive: true })
    writeFileSync(join(r0, path), 'V2-OWNER')
    writeFileSync(join(r1, path), 'V2-DUTY')
    const errors: unknown[] = []
    const tracker = trackBridgeFetch()
    bridges.push(startHubDocsBridge({
      seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [r0, r1], pollMs: 20,
      fetchImpl: tracker.fetchImpl, onError: e => errors.push(e),
    }))
    await waitFor(() => errors.length > 0)
    await tracker.waitCycles(2)
    expect(readFileSync(join(r0, path), 'utf8')).toBe('V2-OWNER')
    expect(readFileSync(join(r1, path), 'utf8')).toBe('V2-DUTY')
  })

  it('BUG-966：无基线遇 Hub 墓碑时不凭本机 mtimeMs 复活墓碑或删除本地文件', async () => {
    const path = '.dsh-company/deliverables/bug966-skew/drafts/cfo.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    store.putDoc({ seat: 'cfo', path, text: 'OLD', ifMatch: 0 })
    store.putDoc({ seat: 'cfo', path, text: '', deleted: true, ifMatch: 1 })
    writeFileSync(join(root, path), 'LOCAL-NO-BASELINE')
    const errors: unknown[] = []
    const tracker = trackBridgeFetch()
    bridges.push(startHubDocsBridge({
      seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [root], pollMs: 20,
      fetchImpl: tracker.fetchImpl, onError: e => errors.push(e),
    }))
    await waitFor(() => errors.length > 0)
    await tracker.waitCycles(2)
    expect(store.getDoc(path)?.deleted).toBe(true)
    expect(readFileSync(join(root, path), 'utf8')).toBe('LOCAL-NO-BASELINE')
  })

  it('BUG-963：基线文件不可写时上报错误并在恢复可写后重试落盘', async () => {
    const path = '.dsh-company/deliverables/bug963-persist/drafts/cfo.md'
    const root = temp()
    const syncPath = join(root, '.dsh-company/collaboration-docs-sync.json')
    mkdirSync(syncPath, { recursive: true })
    store.putDoc({ seat: 'cfo', path, text: 'V1', ifMatch: 0 })
    const errors: unknown[] = []
    bridges.push(startHubDocsBridge({
      seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [root], pollMs: 20,
      onError: (error) => { errors.push(error) },
    }))
    await waitFor(() => errors.some(e => String(e).includes('baseline persistence failed')))
    // 恢复为可写文件位置后，下一轮应自动重试并成功落盘基线
    rmSync(syncPath, { recursive: true, force: true })
    await waitFor(() => existsSync(syncPath) && statSync(syncPath).isFile())
    const state = JSON.parse(readFileSync(syncPath, 'utf8')) as {
      docs: Record<string, { version: number; sha256: string; deleted: boolean }>
    }
    expect(state.docs[path]?.version).toBe(1)
  })

  it('BUG-967：GET 返回新版本时基线写实际 version/sha256 而非旧 list 快照', async () => {
    const path = '.dsh-company/deliverables/bug967-meta/drafts/cfo.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    const errors: unknown[] = []
    let served = 0
    const v1 = store.putDoc({ seat: 'cfo', path, text: 'V1', ifMatch: 0 })
    const v2 = store.putDoc({ seat: 'cfo', path, text: 'V2', ifMatch: 1 })
    bridges.push(startHubDocsBridge({
      seat: 'cfo',
      hubUrl: server.url,
      token: 'cfo-token',
      roots: [root],
      pollMs: 20,
      onError: (error) => { errors.push(error) },
      fetchImpl: async (url, init) => {
        if ((init?.method ?? 'GET') === 'GET' && url.endsWith('/docs') && served === 0) {
          served += 1
          return new Response(JSON.stringify({ ok: true, docs: [{ ...v1, text: undefined }] }))
        }
        return fetch(url, init)
      },
    }))
    await waitFor(() => existsSync(join(root, path)) && readFileSync(join(root, path), 'utf8') === 'V2')
    await waitFor(() => existsSync(join(root, '.dsh-company/collaboration-docs-sync.json')))
    const state = JSON.parse(readFileSync(join(root, '.dsh-company/collaboration-docs-sync.json'), 'utf8')) as {
      docs: Record<string, { version: number; sha256: string; deleted: boolean }>
    }
    expect(state.docs[path]?.version).toBe(v2.version)
    expect(state.docs[path]?.sha256).toBe(v2.sha256)
    expect(errors).toEqual([])
  })

  it('BUG-968：本地删除后 duty 根 removeProjection 失败时不得将基线置为 deleted:true 且不复活墓碑', async () => {
    const path = '.dsh-company/deliverables/bug968-del/drafts/cfo.md'
    const ownerRoot = temp()
    const dutyRoot = temp()
    mkdirSync(dirname(join(ownerRoot, path)), { recursive: true })
    writeFileSync(join(ownerRoot, path), 'V1')
    const errors: unknown[] = []
    const tracker = trackBridgeFetch()
    bridges.push(startHubDocsBridge({
      seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [ownerRoot, dutyRoot], pollMs: 20,
      fetchImpl: tracker.fetchImpl, onError: (error) => { errors.push(error) },
    }))
    await waitFor(() =>
      existsSync(join(ownerRoot, '.dsh-company/collaboration-docs-sync.json'))
      && existsSync(join(dutyRoot, '.dsh-company/collaboration-docs-sync.json'))
      && existsSync(join(dutyRoot, path)),
    )
    // 将 dutyRoot 投影替换为目录，模拟 removeProjection 失败；同时删除 ownerRoot 原件触发 local-delete
    rmSync(join(dutyRoot, path))
    mkdirSync(join(dutyRoot, path), { recursive: true })
    rmSync(join(ownerRoot, path))
    await waitFor(() => errors.some(e => String(e).includes('local-delete projection remove failed')))
    await tracker.waitCycles(2)
    expect(store.getDoc(path)?.deleted).toBe(true)
    const dutyState = JSON.parse(readFileSync(join(dutyRoot, '.dsh-company/collaboration-docs-sync.json'), 'utf8')) as {
      docs: Record<string, { deleted: boolean }>
    }
    expect(dutyState.docs[path]?.deleted).toBe(false)
  })
})

// 负例留证 2026-12-23：BUG-1078 —— ownerRoot 变更置 blockedPull 后仍单独拉取到 dutyRoot 造成双盘脑裂。
// 负例留证 2026-12-23：BUG-1079 —— getHubDocWithText 丢弃 doc.deleted 并硬编码 deleted: false。
describe('BUG-1078 / BUG-1079：双盘 blockedPull 与 GET deleted 传播', () => {
  it('BUG-1078：ownerRoot 在 snapshot 后变更时，dutyRoot 不得单独拉取 Hub 内容', async () => {
    const path = '.dsh-company/deliverables/bug1078-split/drafts/cfo.md'
    const owner = temp()
    const duty = temp()
    mkdirSync(dirname(join(owner, path)), { recursive: true })
    writeFileSync(join(owner, path), 'V1')
    let armRace = false
    let raced = false
    let pulledV2 = false
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if (armRace && raced && (init?.method ?? 'GET') === 'GET' && url.includes('/docs/')) {
        const res = await fetch(url, init)
        const clone = res.clone()
        const body = await clone.json() as { doc?: { text?: string } }
        if (body.doc?.text === 'V2-HUB') pulledV2 = true
        return res
      }
      if (armRace && !raced && (init?.method ?? 'GET') === 'GET' && url.endsWith('/docs')) {
        // 在第二轮 listHubDocs（pull 循环前）修改 ownerRoot，命中 filter 内的 blockedPull.add
        const res = await fetch(url, init)
        if (raceListCount === 1) {
          raced = true
          writeFileSync(join(owner, path), 'V3-OWNER-LOCAL')
        }
        raceListCount += 1
        return res
      }
      return fetch(url, init)
    }
    let raceListCount = 0
    const tracker = trackBridgeFetch(fetchImpl)
    const bridge = startHubDocsBridge({
      seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [owner, duty], pollMs: 25, fetchImpl: tracker.fetchImpl,
    })
    bridges.push(bridge)
    await waitFor(() => existsSync(join(duty, path)) && readFileSync(join(duty, path), 'utf8') === 'V1')
    await waitFor(() => existsSync(join(owner, '.dsh-company/collaboration-docs-sync.json')))
    store.putDoc({ seat: 'cfo', path, text: 'V2-HUB', ifMatch: 1 })
    armRace = true
    await waitFor(() => raced)
    await tracker.waitCycles(2)
    expect(pulledV2).toBe(false)
    expect(readFileSync(join(owner, path), 'utf8')).toBe('V3-OWNER-LOCAL')
    expect(readFileSync(join(duty, path), 'utf8')).not.toBe('V2-HUB')
  })

  it('BUG-1079：list 返回未删但 GET /docs/:path 返回 deleted:true 时不得覆写空文件或记 deleted:false', async () => {
    const path = '.dsh-company/deliverables/bug1079-del/drafts/cfo.md'
    const root = temp()
    mkdirSync(dirname(join(root, path)), { recursive: true })
    const v1 = store.putDoc({ seat: 'cfo', path, text: 'V1', ifMatch: 0 })
    let firstList = true
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if ((init?.method ?? 'GET') === 'GET' && url.endsWith('/docs') && firstList) {
        firstList = false
        return new Response(JSON.stringify({ ok: true, docs: [{ ...v1, text: undefined }] }))
      }
      if ((init?.method ?? 'GET') === 'GET' && url.includes('/docs/')) {
        return new Response(JSON.stringify({
          ok: true,
          doc: { ...v1, version: 2, deleted: true, text: '' },
        }))
      }
      return fetch(url, init)
    }
    const bridge = startHubDocsBridge({ seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [root], pollMs: 5000, fetchImpl })
    bridges.push(bridge)
    await waitFor(() => existsSync(join(root, '.dsh-company/collaboration-docs-sync.json')))
    expect(existsSync(join(root, path))).toBe(false)
    const state = JSON.parse(readFileSync(join(root, '.dsh-company/collaboration-docs-sync.json'), 'utf8')) as {
      docs: Record<string, { version: number; deleted: boolean }>
    }
    expect(state.docs[path]?.deleted).toBe(true)
    expect(state.docs[path]?.version).toBe(2)
    const stopStart = Date.now()
    await bridge.stop()
    bridges.splice(bridges.indexOf(bridge), 1)
    expect(Date.now() - stopStart).toBeLessThan(1500)
  })
})
