// 状态：常驻
// 何时跑：改动 tools/drivers/dev-process.mjs、tools/dev/{window,company,dev-tab-diag}/ 或
//   probes/analyze/diagnose-probe.mjs --live 后（`pnpm test:checks`，pre-push 也跑）。
//
// 证明什么：
//   1. `verifyPidIsDshInstance` 在正常 `ps` 与模拟 `ps` 抛 `EPERM` 沙箱环境下均能识别真实隔离 home 的
//      DSH-like 监听进程，同时拒绝误判当前测试进程（防 PID 复用误杀）。
//   2. `findLiveHomeHolders` / `stopHomeDshHolders` 严格按隔离 temp home 识别与收掉持锁进程，且拒绝操作 `~/.dsh`。
//   3. `diagnose-probe.mjs --live --json` 在隔离 temp home 上准确报告幽灵持锁进程、`LOCK CONTENTION` 与 `dev-blackbox.jsonl`。
//   4. `@dsh-dev/tab-diag` Host 插件捕获 Cordis WARN/ERROR、注册 `/api/dev-diag/{event,snapshot}` 并脱敏轮转落盘。
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import { buildInstanceRecord, windowStatePath } from '../../tools/lib/core/dev-instance.mjs'
import { fetchLiveBlackbox, findLiveHomeHolders, stopHomeDshHolders, verifyPidIsDshInstance } from '../../tools/drivers/dev-process.mjs'
import { apply as applyTabDiag } from '../../tools/dev/dev-tab-diag/index.js'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function waitForListeningPort(child) {
  return new Promise((resolve, reject) => {
    let buf = ''
    const timer = setTimeout(() => reject(new Error(`child did not print port: ${buf}`)), 8_000)
    child.stdout.on('data', (chunk) => {
      buf += String(chunk)
      const match = /LISTENING:(\d+)/.exec(buf)
      if (match) {
        clearTimeout(timer)
        resolve(Number(match[1]))
      }
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`child exited early (${String(code)}): ${buf}`))
    })
  })
}

test('verifyPidIsDshInstance 与 EPERM 沙箱回退：识别真持锁进程、拒绝无关 process.pid、安全清理同 home 残留', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-inst-driver-'))
  const home = join(dir, 'harness-home')
  const sessDir = join(home, 'sessions', 'ws-slug', 'session-1111')
  mkdirSync(sessDir, { recursive: true })
  const lockFile = join(sessDir, 'session.lock')
  writeFileSync(lockFile, '', 'utf8')

  // 用 argv 含 `dsh web` 的子进程打开 lockFile 并监听 127.0.0.1 随机端口
  const childScript = `
    import { openSync } from 'node:fs'
    import { createServer } from 'node:http'
    const fd = openSync(${JSON.stringify(lockFile)}, 'r+')
    const server = createServer((_req, res) => { res.end('ok') })
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      console.log('LISTENING:' + addr.port)
    })
    process.on('SIGTERM', () => { server.close(); process.exit(0) })
  `
  const child = spawn(process.execPath, ['-e', childScript, '--', 'dsh', 'web'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const origPath = process.env.PATH ?? ''
  try {
    const port = await waitForListeningPort(child)
    const url = `http://127.0.0.1:${String(port)}/?token=testtok`

    // 1. 正常 ps 环境下识别真实进程、拒绝无关进程
    assert.equal(verifyPidIsDshInstance(child.pid, { home, url }), true)
    assert.equal(verifyPidIsDshInstance(process.pid, { home, url }), false)

    // 2. 模拟沙箱禁止 `/bin/ps`（PATH 前置 EPERM shim）：回退 lsof 仍识别真进程，仍拒无关进程
    const shimDir = join(dir, 'bin')
    mkdirSync(shimDir, { recursive: true })
    const psShim = join(shimDir, 'ps')
    writeFileSync(psShim, '#!/bin/sh\necho "ps: Operation not permitted" >&2\nexit 1\n', 'utf8')
    chmodSync(psShim, 0o755)
    process.env.PATH = `${shimDir}:${origPath}`

    assert.equal(verifyPidIsDshInstance(child.pid, { home, url }), true)
    assert.equal(verifyPidIsDshInstance(child.pid, { home, url: 'http://127.0.0.1:65432/?token=wrong' }), false)
    assert.equal(verifyPidIsDshInstance(process.pid, { home, url }), false)

    // 3. findLiveHomeHolders 识别持锁 session-1111
    const scan = findLiveHomeHolders(home)
    assert.equal(scan.available, true)
    const hit = scan.holders.find(h => h.pid === child.pid)
    assert.ok(hit, 'expected lsof to detect child holding session.lock')
    assert.equal(hit.isDsh, true)
    assert.deepEqual(hit.lockedSessions.map(s => s.sessionId), ['session-1111'])

    // 4. diagnose-probe.mjs --live --json 精确报告幽灵持锁进程与 LOCK CONTENTION
    mkdirSync(join(home, 'logs'), { recursive: true })
    writeFileSync(
      join(home, 'logs', 'dev-blackbox.jsonl'),
      `${JSON.stringify({ source: 'client', ts: '2026-12-05T08:00:00Z', kind: 'ui-alert', message: '当前会话已被占用?token=secret123' })}\n`,
      'utf8',
    )
    const stateFile = windowStatePath(home)
    mkdirSync(join(home, 'tmp', 'window'), { recursive: true })
    writeFileSync(stateFile, JSON.stringify(buildInstanceRecord({
      repoRoot: ROOT,
      home,
      url: 'http://127.0.0.1:59999/?token=dead',
      pid: 999_999_991,
    })), 'utf8')

    const diagRes = spawnSync(
      process.execPath,
      [join(ROOT, 'probes/analyze/diagnose-probe.mjs'), '--live', '--no-fetch', '--home', home, '--json'],
      { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
    )
    assert.equal(diagRes.status, 0, diagRes.stderr)
    const report = JSON.parse(diagRes.stdout)
    assert.equal(report.ledger.alive, false)
    assert.ok(report.orphanDshHolders.some(h => h.pid === child.pid), 'expected orphanDshHolders to include child.pid')
    assert.ok(report.lockedSessions.some(s => s.sessionId === 'session-1111' && s.contentionRisk === true))
    assert.equal(report.blackboxLogTail.length, 1)

    // 4b. 当 window/last.json 记录 dshPid === child.pid 时，应识别为 current 而非 orphan-dsh
    writeFileSync(stateFile, JSON.stringify({
      ...buildInstanceRecord({ repoRoot: ROOT, home, url, pid: 999_999_991 }),
      dshPid: child.pid,
    }), 'utf8')
    const currentRes = spawnSync(
      process.execPath,
      [join(ROOT, 'probes/analyze/diagnose-probe.mjs'), '--live', '--no-fetch', '--home', home, '--json'],
      { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
    )
    assert.equal(currentRes.status, 0, currentRes.stderr)
    const currentReport = JSON.parse(currentRes.stdout)
    assert.equal(currentReport.ledger.alive, true)
    assert.equal(currentReport.orphanDshHolders.length, 0)
    assert.ok(currentReport.liveHolders.some(h => h.pid === child.pid && h.role === 'current'))
    assert.ok(currentReport.lockedSessions.some(s => s.sessionId === 'session-1111' && s.contentionRisk === false))

    // 5. lsof 不可用（EPERM / 非空 stderr）时必须显式降级，绝不谎报「无锁冲突」
    const lsofShim = join(shimDir, 'lsof')
    writeFileSync(lsofShim, '#!/bin/sh\necho "lsof: Operation not permitted" >&2\nexit 1\n', 'utf8')
    chmodSync(lsofShim, 0o755)
    const degradedScan = findLiveHomeHolders(home)
    assert.equal(degradedScan.available, false)
    assert.match(String(degradedScan.error), /Operation not permitted/)
    const degradedStop = await stopHomeDshHolders({ home })
    assert.equal(degradedStop.available, false)
    const degradedDiag = spawnSync(
      process.execPath,
      [join(ROOT, 'probes/analyze/diagnose-probe.mjs'), '--live', '--no-fetch', '--home', home, '--json'],
      { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: `${shimDir}:${origPath}` }, timeout: 10_000 },
    )
    assert.equal(degradedDiag.status, 0, degradedDiag.stderr)
    const degradedJson = JSON.parse(degradedDiag.stdout)
    assert.equal(degradedJson.lsofAvailable, false)
    assert.match(String(degradedJson.lsofError), /Operation not permitted/)
    rmSync(lsofShim, { force: true })

    // 6. stopHomeDshHolders 收掉同 home 残留进程，且绝不触碰 ~/.dsh
    await assert.rejects(
      () => stopHomeDshHolders({ home: join(homedir(), '.dsh') }),
      /重叠|日用 home/,
    )
    const stopRes = await stopHomeDshHolders({ home })
    assert.equal(stopRes.available, true)
    assert.ok(stopRes.stoppedPids.includes(child.pid))
    await sleep(150)
    assert.equal(verifyPidIsDshInstance(child.pid, { home }), false)
  } finally {
    process.env.PATH = origPath
    try { child.kill('SIGKILL') } catch { /* already exited */ }
    rmSync(dir, { recursive: true, force: true })
  }
})

test('@dsh-dev/tab-diag 插件：捕获 WARN/ERROR 与 /api/dev-diag/{event,snapshot} 并脱敏落盘', async () => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-tab-diag-'))
  try {
    const routes = new Map()
    const exporters = []
    const disposers = []
    const ctx = {
      logger: {
        exporter(exp) {
          exporters.push(exp)
          return () => {}
        },
      },
      connection: {
        fetch: {
          register(route) {
            routes.set(route.path, route)
            return () => {}
          },
        },
      },
      effect(fn) {
        const cleanup = fn()
        if (typeof cleanup === 'function') disposers.push(cleanup)
      },
    }

    applyTabDiag(ctx, { dshHome: home, label: 'company' })
    assert.equal(exporters.length, 1)
    assert.ok(routes.has('/api/dev-diag/event'))
    assert.ok(routes.has('/api/dev-diag/snapshot'))

    // 1. Host exporter 捕获 WARN 并脱敏 token
    exporters[0].export({ type: 'warn', ts: Date.now(), name: 'session', args: ['writer-held http://127.0.0.1:3080/?token=abc999'] })
    exporters[0].export({ type: 'info', ts: Date.now(), name: 'session', args: ['ignored info'] })

    // 2. Client event endpoint 写入并脱敏 sk- 密钥
    const eventRoute = routes.get('/api/dev-diag/event')
    const postRes = await eventRoute.fetch(new Request('http://127.0.0.1/api/dev-diag/event', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: 'ui-alert',
        message: '当前会话已被占用 sk-proj-secret123456',
        sessionId: 'session-abc',
        path: '/sessions/session-abc?token=tok123',
      }),
    }))
    assert.equal(postRes.status, 200)

    const snapRoute = routes.get('/api/dev-diag/snapshot')
    const snapRes = await snapRoute.fetch(new Request('http://127.0.0.1/api/dev-diag/snapshot'))
    const snap = await snapRes.json()
    assert.equal(snap.ok, true)
    assert.equal(snap.hostLogs.length, 1)
    assert.ok(!snap.hostLogs[0].message.includes('abc999'))
    assert.equal(snap.clientEvents.length, 1)
    assert.ok(snap.clientEvents[0].message.includes('sk-<redacted>'))
    assert.ok(!snap.clientEvents[0].path.includes('tok123'))

    const logFile = join(home, 'logs', 'dev-blackbox.jsonl')
    assert.equal(existsSync(logFile), true)
    const rawLog = readFileSync(logFile, 'utf8')
    assert.ok(!rawLog.includes('abc999'))
    assert.ok(!rawLog.includes('secret123456'))

    for (const d of disposers) d()
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('@dsh-dev/tab-diag client.js：捕获 role="alert"、非 2xx fetch、标题缀加 [dev:<port>] 并干净卸载', async () => {
  const vm = await import('node:vm')
  const clientCode = readFileSync(join(ROOT, 'tools/dev/dev-tab-diag/client.js'), 'utf8')
  const listeners = new Map()
  const observers = []
  const origFetch = async () => new Response('fail', { status: 502 })
  const titleEl = { nodeType: 1 }
  const doc = {
    title: '【CEO】测试会话',
    baseURI: 'http://127.0.0.1:59251/',
    body: { nodeType: 1 },
    querySelector: sel => (sel === 'title' ? titleEl : null),
  }
  const win = {
    location: { port: '59251', pathname: '/sessions/sess-9', search: '?token=sec123' },
    fetch: origFetch,
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type) },
  }
  let loadedMod
  const sandbox = {
    globalThis: null,
    window: win,
    document: doc,
    URL,
    URLSearchParams,
    MutationObserver: class {
      constructor(cb) { this.cb = cb; this.disconnected = false; observers.push(this) }
      observe() {}
      disconnect() { this.disconnected = true }
    },
    __ModuleLoader__: { load(entry) { loadedMod = entry.factory() } },
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(clientCode, sandbox)
  assert.ok(loadedMod && typeof loadedMod.apply === 'function')

  const disposers = []
  loadedMod.apply({
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') disposers.push(cleanup)
    },
  })

  assert.equal(doc.title, '[dev:59251] 【CEO】测试会话')

  // 1. 触发非 2xx fetch（含 URL 实例与 password= 脱敏）
  await win.fetch(new URL('http://127.0.0.1:59251/api/rpc?token=tok999&password=pw123'))
  // 2. 触发 role="alert" DOM 插入
  const bodyObs = observers[0]
  bodyObs.cb([{ addedNodes: [{ nodeType: 1, getAttribute: k => (k === 'role' ? 'alert' : null), className: 'toast', textContent: '当前会话已被占用' }] }])

  const captured = sandbox.__DSH_DEV_DIAG__.events()
  assert.equal(captured.length, 2)
  assert.equal(captured[0].kind, 'http-error')
  assert.ok(!captured[0].message.includes('tok999'))
  assert.ok(!captured[0].message.includes('pw123'))
  assert.equal(captured[1].kind, 'ui-alert')
  assert.equal(captured[1].message, '当前会话已被占用')
  assert.equal(captured[1].sessionId, 'sess-9')

  for (const d of disposers) d()
  assert.equal(win.fetch, origFetch)
  assert.ok(observers.every(o => o.disconnected))
})

test('fetchLiveBlackbox 与 diagnose-probe --live（含 HTTP 快照拉取与 404 降级）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-live-http-'))
  const home = join(dir, 'harness-home')
  mkdirSync(join(home, 'tmp', 'window'), { recursive: true })

  let mountSnap = true
  let seenCookie = ''
  const server = createServer((req, res) => {
    if (req.url?.startsWith('/?token=')) {
      res.writeHead(200, { 'set-cookie': 'dsh_session=cookie_abc; Path=/; HttpOnly' })
      res.end('ok')
      return
    }
    if (req.url === '/api/dev-diag/snapshot') {
      seenCookie = String(req.headers.cookie ?? '')
      if (!mountSnap) {
        res.writeHead(404, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false }))
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        ok: true,
        pid: 12345,
        clientEvents: [{ ts: '2026-12-05T08:00:00Z', kind: 'ui-alert', sessionId: 's1', message: '当前会话已被占用' }],
        hostLogs: [{ ts: '2026-12-05T08:00:01Z', level: 'warn', name: 'session', message: 'writer-held' }],
      }))
      return
    }
    res.writeHead(404).end()
  })

  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = server.address().port
    const url = `http://127.0.0.1:${String(port)}/?token=secret_boot_tok`

    // 1. 200 分支：cookie 交换与快照返回
    const okSnap = await fetchLiveBlackbox(url)
    assert.equal(okSnap.ok, true)
    assert.equal(seenCookie, 'dsh_session=cookie_abc')
    assert.equal(okSnap.snapshot.clientEvents[0].message, '当前会话已被占用')

    // 2. 404 分支：dev-tab-diag 未挂载时清晰降级
    mountSnap = false
    const missingSnap = await fetchLiveBlackbox(url)
    assert.equal(missingSnap.ok, false)
    assert.equal(missingSnap.status, 404)
    assert.match(missingSnap.reason, /not mounted/)

    // 3. diagnose-probe.mjs --live --json 不带 --no-fetch，针对真实子进程 + 同一端口 server 拉取快照
    server.close()
    const srvScript = `
      import { openSync } from 'node:fs'
      import { createServer } from 'node:http'
      openSync(${JSON.stringify(join(home, 'company-pack.lock'))}, 'w')
      const s = createServer((req, res) => {
        if (req.url && req.url.startsWith('/?token=')) {
          res.writeHead(200, { 'set-cookie': 'dsh_s=ok_tok; Path=/' })
          res.end('ok')
          return
        }
        if (req.url === '/api/dev-diag/snapshot') {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: true, pid: process.pid, clientEvents: [{ ts: '2026-12-05T08:00:00Z', kind: 'http-error', message: 'HTTP 409' }], hostLogs: [] }))
          return
        }
        res.writeHead(404).end()
      })
      s.listen(0, '127.0.0.1', () => console.log('LISTENING:' + s.address().port))
      process.on('SIGTERM', () => { s.close(); process.exit(0) })
    `
    const liveChild = spawn(process.execPath, ['-e', srvScript, '--', 'dsh', 'web'], { stdio: ['ignore', 'pipe', 'pipe'] })
    try {
      const livePort = await waitForListeningPort(liveChild)
      const liveUrl = `http://127.0.0.1:${String(livePort)}/?token=boot_tok`
      writeFileSync(windowStatePath(home), JSON.stringify({
        ...buildInstanceRecord({ repoRoot: ROOT, home, url: liveUrl, pid: liveChild.pid }),
        dshPid: liveChild.pid,
      }), 'utf8')
      const liveDiag = spawnSync(
        process.execPath,
        [join(ROOT, 'probes/analyze/diagnose-probe.mjs'), '--live', '--home', home, '--json'],
        { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
      )
      assert.equal(liveDiag.status, 0, liveDiag.stderr)
      const report = JSON.parse(liveDiag.stdout)
      assert.equal(report.ledger.alive, true)
      assert.equal(report.liveBlackbox.ok, true)
      assert.equal(report.liveBlackbox.snapshot.clientEvents[0].kind, 'http-error')
    } finally {
      try { liveChild.kill('SIGKILL') } catch { /* exited */ }
    }
  } finally {
    try { server.close() } catch { /* closed */ }
    rmSync(dir, { recursive: true, force: true })
  }
})
