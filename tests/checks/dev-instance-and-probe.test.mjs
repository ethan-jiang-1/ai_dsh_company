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
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import { buildInstanceRecord, devInstanceLedgerPath, formatLiveProbeText, windowStatePath } from '../../tools/lib/core/dev-instance.mjs'
import { COMPANY_ROLE_IDS, COMPANY_SUPPORT_PRESET_IDS } from '../../tools/lib/company/company-roles.mjs'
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

test('回归守卫：无监听端口拒绝、跨 home 隔离、无 fd company-pack.lock 识别、.1 轮转与 >2MiB 日志 tail、--live --strict 与参数防吞、孤儿 dshPid 优雅 SIGTERM、client.js 解构 fetch 与清理', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-regressions-'))
  const homeA = join(dir, 'home-a')
  const homeB = join(dir, 'home-b')
  mkdirSync(join(homeA, 'sessions', 'ws-a', 'sess-big'), { recursive: true })
  mkdirSync(join(homeA, 'logs'), { recursive: true })
  mkdirSync(join(homeA, 'tmp', 'window'), { recursive: true })
  mkdirSync(join(homeB, 'sessions', 'ws-b', 'sess-b'), { recursive: true })

  // 1. 无监听端口的 dsh 进程，传入 expected url 时必须返回 false；同时跨 homeB 进程不得冒充 homeA
  const lockB = join(homeB, 'sessions', 'ws-b', 'sess-b', 'session.lock')
  writeFileSync(lockB, '', 'utf8')
  const silentScript = `
    import { openSync } from 'node:fs'
    openSync(${JSON.stringify(lockB)}, 'r+')
    console.log('READY_SILENT')
    setInterval(() => {}, 1000)
  `
  const silentChild = spawn(process.execPath, ['-e', silentScript, '--', 'dsh', 'web', '--home', homeB], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  // 等待 silentChild 打印 READY_SILENT
  await new Promise((resolveReady, rejectReady) => {
    let out = ''
    const timer = setTimeout(() => rejectReady(new Error(`silent child timeout: ${out}`)), 8_000)
    silentChild.stdout.on('data', (c) => {
      out += String(c)
      if (out.includes('READY_SILENT')) { clearTimeout(timer); resolveReady() }
    })
  })

  try {
    assert.equal(verifyPidIsDshInstance(silentChild.pid, { home: homeB, url: 'http://127.0.0.1:59998/?token=t' }), false)
    assert.equal(verifyPidIsDshInstance(silentChild.pid, { home: homeA }), false)

    // 2. company-pack.lock 关闭 fd 后（无 session.lock），findLiveHomeHolders 仍需从 lease 识别该 DSH 持锁进程
    const leaseHolderScript = `
      import { createServer } from 'node:http'
      const s = createServer((_q, r) => r.end('ok'))
      s.listen(0, '127.0.0.1', () => console.log('LISTENING:' + s.address().port))
      process.on('SIGTERM', () => { console.log('GOT_SIGTERM'); s.close(); process.exit(0) })
    `
    const leaseChild = spawn(process.execPath, ['-e', leaseHolderScript, '--', 'dsh', 'web'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let leaseOut = ''
    leaseChild.stdout.on('data', (c) => { leaseOut += String(c) })
    try {
      const leasePort = await waitForListeningPort(leaseChild)
      writeFileSync(join(homeA, 'company-pack.lock'), JSON.stringify({
        schema: 1,
        pid: leaseChild.pid,
        token: 'tok-lease',
        startedAt: new Date().toISOString(),
      }), 'utf8')

      const leaseScan = findLiveHomeHolders(homeA)
      assert.equal(leaseScan.available, true)
      const leaseHit = leaseScan.holders.find(h => h.pid === leaseChild.pid)
      assert.ok(leaseHit, 'expected findLiveHomeHolders to detect closed-fd company-pack.lock holder')
      assert.equal(leaseHit.hasCompanyLease, true)

      // 3. .1 轮转黑匣子衔接 + >2MiB 大 session 日志尾部摘要
      writeFileSync(
        join(homeA, 'logs', 'dev-blackbox.jsonl.1'),
        [1, 2, 3].map(n => JSON.stringify({ source: 'host', ts: `2026-12-05T08:00:0${String(n)}Z`, level: 'warn', name: 'old', message: `rotated-${String(n)}` })).join('\n') + '\n',
        'utf8',
      )
      writeFileSync(
        join(homeA, 'logs', 'dev-blackbox.jsonl'),
        `${JSON.stringify({ source: 'client', ts: '2026-12-05T08:00:04Z', kind: 'ui-alert', message: 'latest-4' })}\n`,
        'utf8',
      )
      const filler = JSON.stringify({ type: 'tool/result', data: { output: 'x'.repeat(2048) } }) + '\n'
      const tailEvents = [
        JSON.stringify({ type: 'user/message', data: { message: { source: { kind: 'user' }, content: [{ type: 'text', text: '大日志最后指令 {"api_key":"secret_big"}' }] } } }),
        JSON.stringify({ type: 'turn/end', data: { reason: { kind: 'error_aborted' } } }),
      ].join('\n') + '\n'
      writeFileSync(
        join(homeA, 'sessions', 'ws-a', 'sess-big', 'session.v4.jsonl'),
        filler.repeat(1150) + tailEvents,
        'utf8',
      )

      const liveRes = spawnSync(
        process.execPath,
        [join(ROOT, 'probes/analyze/diagnose-probe.mjs'), '--live', '--no-fetch', '--home', homeA, '--limit', '5', '--json'],
        { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
      )
      assert.equal(liveRes.status, 0, liveRes.stderr)
      const liveReport = JSON.parse(liveRes.stdout)
      assert.equal(liveReport.blackboxLogTail.length, 4)
      assert.equal(liveReport.blackboxLogTail[0].message, 'rotated-1')
      const bigSess = liveReport.recentSessions.find(s => s.sessionId === 'sess-big')
      assert.ok(bigSess, 'expected sess-big in recentSessions')
      assert.ok(String(bigSess.lastHumanText).includes('大日志最后指令'))
      assert.ok(!String(bigSess.lastHumanText).includes('secret_big'))
      assert.equal(bigSess.lastErrorText, 'error_aborted')

      // 4. diagnose-probe 参数缺失/冲突 fail-loud & --live --strict 在 lsof EPERM 下退出 1
      const badFlag = spawnSync(
        process.execPath,
        [join(ROOT, 'probes/analyze/diagnose-probe.mjs'), '--limit', '--json'],
        { cwd: ROOT, encoding: 'utf8', timeout: 5_000 },
      )
      assert.equal(badFlag.status, 2)
      const conflictFlag = spawnSync(
        process.execPath,
        [join(ROOT, 'probes/analyze/diagnose-probe.mjs'), '--live', '--tree', '--home', homeA],
        { cwd: ROOT, encoding: 'utf8', timeout: 5_000 },
      )
      assert.equal(conflictFlag.status, 2)

      const shimDir = join(dir, 'lsof-shim')
      mkdirSync(shimDir, { recursive: true })
      const lsofShim = join(shimDir, 'lsof')
      writeFileSync(lsofShim, '#!/bin/sh\necho "lsof: Operation not permitted" >&2\nexit 1\n', 'utf8')
      chmodSync(lsofShim, 0o755)
      const strictEperm = spawnSync(
        process.execPath,
        [join(ROOT, 'probes/analyze/diagnose-probe.mjs'), '--live', '--no-fetch', '--strict', '--home', homeA],
        { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: `${shimDir}:${process.env.PATH ?? ''}` }, timeout: 10_000 },
      )
      assert.equal(strictEperm.status, 1)

      // 5. window --stop 在 state.pid 已死而 dshPid 存活时，应直接发 SIGTERM 优雅停止（< 2.5s），不卡 5s
      writeFileSync(windowStatePath(homeA), JSON.stringify({
        ...buildInstanceRecord({
          repoRoot: ROOT,
          home: homeA,
          url: `http://127.0.0.1:${String(leasePort)}/?token=tok-win`,
          pid: 999_999_992,
        }),
        dshPid: leaseChild.pid,
      }), 'utf8')
      const t0 = Date.now()
      const winStop = spawnSync(
        process.execPath,
        [join(ROOT, 'tools/dev/window.mjs'), '--home', homeA, '--stop'],
        { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
      )
      const elapsed = Date.now() - t0
      assert.equal(winStop.status, 0, winStop.stderr)
      assert.ok(elapsed < 3_000, `expected fast SIGTERM stop (<3s), got ${String(elapsed)}ms`)
      await sleep(100)
      assert.ok(leaseOut.includes('GOT_SIGTERM'), 'expected dshPid to receive SIGTERM instead of blind SIGKILL')
    } finally {
      try { leaseChild.kill('SIGKILL') } catch { /* exited */ }
    }

    // 6. client.js：JSON 密钥脱敏、解构 fetch 调用不要求 this === win、characterData toast 捕获、dispose 清 title 与全局
    const vm = await import('node:vm')
    const clientCode = readFileSync(join(ROOT, 'tools/dev/dev-tab-diag/client.js'), 'utf8')
    const observers = []
    const origFetch = async function (input) {
      if (this !== win) throw new TypeError('Illegal invocation')
      return new Response(String(input), { status: 500 })
    }
    const doc = {
      title: '测试页',
      baseURI: 'http://127.0.0.1:59251/',
      body: { nodeType: 1 },
      querySelector: () => ({ nodeType: 1 }),
    }
    const win = {
      location: { port: '59251', pathname: '/sessions/s-c', search: '' },
      fetch: origFetch,
      addEventListener: () => {},
      removeEventListener: () => {},
    }
    let loadedMod
    const sandbox = {
      globalThis: null,
      window: win,
      document: doc,
      URL,
      URLSearchParams,
      MutationObserver: class {
        constructor(cb) { this.cb = cb; observers.push(this) }
        observe() {}
        disconnect() {}
      },
      __ModuleLoader__: { load(entry) { loadedMod = entry.factory() } },
    }
    sandbox.globalThis = sandbox
    vm.runInNewContext(clientCode, sandbox)
    const disposers = []
    loadedMod.apply({ effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) } })

    const detachedFetch = win.fetch
    await detachedFetch('http://127.0.0.1:59251/api/rpc', { method: 'POST' })
    const textNodeParent = { nodeType: 1, getAttribute: k => (k === 'role' ? 'alert' : null), className: 'toast', textContent: '{"api_key":"client_secret_9"}' }
    observers[0].cb([{ type: 'characterData', target: { nodeType: 3, parentElement: textNodeParent }, addedNodes: [] }])

    const evs = sandbox.__DSH_DEV_DIAG__.events()
    assert.equal(evs.length, 2)
    assert.equal(evs[1].kind, 'ui-alert')
    assert.ok(!evs[1].message.includes('client_secret_9'))

    for (const d of disposers) d()
    assert.equal(doc.title, '测试页')
    assert.equal(sandbox.__DSH_DEV_DIAG__, undefined)
  } finally {
    try { silentChild.kill('SIGKILL') } catch { /* exited */ }
    rmSync(dir, { recursive: true, force: true })
  }
})

test('BUG-575：window --detach 启动后父进程退出仍独立常驻，抗 SIGPIPE/SIGTERM 并支持幂等复用与 --stop 清理', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-window-detach-'))
  const home = join(dir, 'harness-home')
  const ledgerPath = devInstanceLedgerPath(home, 'company')
  const stateFile = windowStatePath(home)
  const detachedLog = join(home, 'tmp', 'window', 'detached.log')
  const fakeCompany = join(dir, 'fake-company.mjs')
  const presetIds = [...COMPANY_ROLE_IDS, ...COMPANY_SUPPORT_PRESET_IDS]
  let capturedDshPid

  const dshServerCode = `
    import { mkdirSync, writeFileSync } from 'node:fs'
    import { createServer } from 'node:http'
    import { dirname } from 'node:path'

    const home = process.env.DSH_HOME
    const ledgerPath = process.env.FAKE_LEDGER_PATH
    const presetIds = JSON.parse(process.env.FAKE_PRESET_IDS)
    const server = createServer((req, res) => {
      if ((req.url ?? '').startsWith('/?token=')) {
        res.statusCode = 200
        res.setHeader('Set-Cookie', 'dsh_session=tok575; Path=/; HttpOnly')
        res.end('ok')
        return
      }
      if (req.url === '/api/agentPresets/list') {
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ result: { ok: true, value: { presets: presetIds.map(id => ({ id })) } } }))
        return
      }
      if (req.url === '/api/pluginInventory/list') {
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ result: { ok: true, value: { entries: [{ entryId: 'pack', moduleName: 'dsh-company-pack', enabled: true, fiberPhase: 'active' }] } } }))
        return
      }
      res.statusCode = 200
      res.end('ok')
    })
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port
      const url = 'http://127.0.0.1:' + String(port) + '/?token=tok-575'
      mkdirSync(dirname(ledgerPath), { recursive: true })
      writeFileSync(ledgerPath, JSON.stringify({
        repoRoot: process.cwd(),
        pluginName: 'dsh-company-pack',
        profile: 'company',
        home,
        url,
        pid: process.pid,
        startedAt: new Date().toISOString(),
      }, null, 2) + '\\n', { mode: 0o600 })
      console.log('dsh web: ' + url)
    })
    // 定期向 stdout 写日志，验证 --detach 父进程退出后不触发 EPIPE/SIGPIPE 崩溃
    const tick = setInterval(() => { console.log('dsh-heartbeat ' + String(Date.now())) }, 120)
    const shutdown = () => {
      clearInterval(tick)
      server.close(() => process.exit(0))
      setTimeout(() => process.exit(0), 300).unref()
    }
    process.on('SIGTERM', shutdown)
    process.on('SIGINT', shutdown)
  `

  writeFileSync(fakeCompany, `
    import { spawn } from 'node:child_process'
    const child = spawn(process.execPath, ['-e', ${JSON.stringify(dshServerCode)}, '--', 'dsh', 'web'], {
      env: process.env,
      stdio: ['ignore', 'inherit', 'inherit'],
    })
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      process.on(sig, () => { try { child.kill(sig) } catch {} })
    }
    child.on('close', code => process.exit(code ?? 0))
  `, 'utf8')

  const testEnv = {
    ...process.env,
    DSH_HOME: home,
    DSH_WINDOW_COMPANY_SCRIPT: fakeCompany,
    FAKE_LEDGER_PATH: ledgerPath,
    FAKE_PRESET_IDS: JSON.stringify(presetIds),
  }

  try {
    // 1. 首次 --detach：完成自检后输出 READY 并退出 0，服务继续常驻
    const startRes = spawnSync(
      process.execPath,
      [join(ROOT, 'tools/dev/window.mjs'), '--detach', '--no-probe', '--home', home],
      { cwd: ROOT, env: testEnv, encoding: 'utf8', timeout: 15_000 },
    )
    assert.equal(startRes.status, 0, `expected --detach exit 0:\nstdout=${startRes.stdout}\nstderr=${startRes.stderr}`)
    const readyMatch = /^READY (http:\/\/127\.0\.0\.1:\d+\/\?token=tok-575)$/m.exec(startRes.stdout)
    assert.ok(readyMatch, `missing READY line in stdout:\n${startRes.stdout}`)
    const url = readyMatch[1]

    // 日志权限 0600，state 文件含 dshPid
    assert.equal(existsSync(detachedLog), true, 'expected detached.log to exist')
    assert.equal(statSync(detachedLog).mode & 0o777, 0o600, 'detached.log must be 0600')
    const state = JSON.parse(readFileSync(stateFile, 'utf8'))
    assert.equal(typeof state.dshPid, 'number')
    capturedDshPid = state.dshPid

    // 2. 等待子进程持续写 stdout 跨过父进程退出边界后，HTTP 与 diagnose --live 仍全部健康
    await sleep(450)
    const probeResp = await fetch(new URL('/', url), { redirect: 'manual', signal: AbortSignal.timeout(2_000) })
    assert.ok(probeResp.status < 500, `expected HTTP alive after parent exit, got ${String(probeResp.status)}`)

    const diagRes = spawnSync(
      process.execPath,
      [join(ROOT, 'probes/analyze/diagnose-probe.mjs'), '--live', '--no-fetch', '--home', home, '--json'],
      { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
    )
    assert.equal(diagRes.status, 0, diagRes.stderr)
    const diag = JSON.parse(diagRes.stdout)
    assert.equal(diag.ledger.alive, true, 'detached window ledger must remain ALIVE after parent exit')
    assert.equal(diag.orphanDshHolders.length, 0)

    // 3. 再次执行 --detach 应秒级幂等复用同一个 URL
    const reuseRes = spawnSync(
      process.execPath,
      [join(ROOT, 'tools/dev/window.mjs'), '--detach', '--no-probe', '--home', home],
      { cwd: ROOT, env: testEnv, encoding: 'utf8', timeout: 10_000 },
    )
    assert.equal(reuseRes.status, 0, reuseRes.stderr)
    assert.ok(reuseRes.stdout.includes('复用已在跑的窗口'), reuseRes.stdout)
    assert.ok(reuseRes.stdout.includes(`READY ${url}`), reuseRes.stdout)

    // 4. --stop 优雅停掉独立常驻进程并清理 state + detached.log
    const stopRes = spawnSync(
      process.execPath,
      [join(ROOT, 'tools/dev/window.mjs'), '--stop', '--home', home],
      { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
    )
    assert.equal(stopRes.status, 0, stopRes.stderr)
    assert.equal(existsSync(stateFile), false, 'state file must be removed by --stop')
    assert.equal(existsSync(detachedLog), false, 'detached.log must be removed by --stop')
    await sleep(150)
    let dead = false
    try { process.kill(capturedDshPid, 0) } catch { dead = true }
    assert.equal(dead, true, 'detached dshPid must stop after --stop')
  } finally {
    if (typeof capturedDshPid === 'number') {
      try { process.kill(capturedDshPid, 'SIGKILL') } catch { /* already stopped */ }
    }
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Round 2 live 诊断增强：dev-tab-diag console/rpc-error/title-loop 熔断、loaderSummary、pluginInventory 与 window --debug', async () => {
  const vm = await import('node:vm')
  const clientCode = readFileSync(join(ROOT, 'tools/dev/dev-tab-diag/client.js'), 'utf8')
  const observers = []
  const origErr = () => {}
  const origWarn = () => {}
  const mockConsole = { error: origErr, warn: origWarn }
  const doc = {
    title: '初始页',
    baseURI: 'http://127.0.0.1:59252/',
    body: { nodeType: 1 },
    querySelector: () => ({ nodeType: 1 }),
  }
  const origFetch = async (url) => {
    if (String(url).includes('/api/rpc-soft-fail')) {
      return new Response(JSON.stringify({ result: { ok: false, error: { message: 'boom-rpc' } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response('ok', { status: 200 })
  }
  const win = {
    location: { port: '59252', pathname: '/sessions/s-r2', search: '' },
    fetch: origFetch,
    addEventListener: () => {},
    removeEventListener: () => {},
  }
  let loadedMod
  const sandbox = {
    globalThis: null,
    window: win,
    document: doc,
    console: mockConsole,
    URL,
    URLSearchParams,
    MutationObserver: class {
      constructor(cb) { this.cb = cb; observers.push(this) }
      observe() {}
      disconnect() {}
    },
    __ModuleLoader__: { load(entry) { loadedMod = entry.factory() } },
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(clientCode, sandbox)
  const disposers = []
  loadedMod.apply({ effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) } })

  mockConsole.error('boom console err')
  mockConsole.warn('noise ignored')
  mockConsole.warn('web boot: warning client delayed')
  await win.fetch('http://127.0.0.1:59252/api/rpc-soft-fail', { method: 'POST' })
  await new Promise(r => setTimeout(r, 10))

  // Trigger burst title writes (>20 within 200ms) -> loop breaker emits title-loop and pauses
  for (let i = 0; i < 25; i += 1) {
    doc.title = `external-${String(i)}`
    observers[1].cb([])
  }

  const kinds = sandbox.__DSH_DEV_DIAG__.events().map(e => e.kind)
  assert.ok(kinds.includes('console-error'))
  assert.ok(kinds.includes('console-warn'))
  assert.ok(kinds.includes('rpc-error'))
  assert.ok(kinds.includes('title-loop'))

  for (const d of disposers) d()
  assert.equal(mockConsole.error, origErr)
  assert.equal(mockConsole.warn, origWarn)

  // Host loaderSummary + formatLiveProbeText liveInventory/scopeVisibilityHints + window --help --debug
  const ctxRoutes = new Map()
  const dir = mkdtempSync(join(tmpdir(), 'dsh-diag-loader-'))
  try {
    const cleanups = []
    applyTabDiag({
      logger: { exporter: () => () => {} },
      loader: {
        entries: () => [
          { id: 'ok-row', options: { name: 'pkg-ok' }, disabled: false, fiber: { state: 2, inject: {}, ctx: { get: () => ({}) } } },
          { id: 'pend-row', options: { name: 'pkg-pend' }, disabled: false, fiber: { state: 0, inject: { remote: true }, ctx: { get: () => undefined } } },
        ],
      },
      connection: { fetch: { register(r) { ctxRoutes.set(r.path, r); return () => {} } } },
      effect(fn) { cleanups.push(fn()) },
    }, { dshHome: dir })
    const snapRes = await ctxRoutes.get('/api/dev-diag/snapshot').fetch(new Request('http://127.0.0.1/api/dev-diag/snapshot'))
    const snap = await snapRes.json()
    assert.equal(snap.loaderSummary.total, 2)
    assert.equal(snap.loaderSummary.active, 1)
    assert.equal(snap.loaderSummary.pending, 1)
    assert.deepEqual(snap.loaderSummary.issues[0].missing, ['remote'])
    for (const c of cleanups) c()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  const formatted = formatLiveProbeText({
    home: '/tmp/h',
    profile: 'company',
    liveBlackbox: {
      ok: true,
      snapshot: {
        pid: 42,
        loaderSummary: { total: 10, active: 9, pending: 1, failed: 0, issues: [{ entryId: 'e1', moduleName: 'm1', phase: 'pending', missing: ['slots'] }] },
        clientEvents: [],
        hostLogs: [],
      },
    },
    liveInventory: {
      ok: true,
      totalEntries: 10,
      activeEntries: 9,
      pendingCount: 1,
      failedCount: 0,
      presetCount: 11,
      brokenPresetCount: 0,
      issues: [],
    },
    scopeVisibilityHints: ['service X provided in other-scope'],
  })
  assert.ok(formatted.includes('loader=9/10 active'))
  assert.ok(formatted.includes('Plugin Inventory: entries=9/10 active'))
  assert.ok(formatted.includes('Service Scope Visibility Hints'))

  const helpOut = spawnSync(process.execPath, [join(ROOT, 'tools/dev/window.mjs'), '--help'], { cwd: ROOT, encoding: 'utf8' })
  assert.equal(helpOut.status, 0)
  assert.ok(helpOut.stdout.includes('--debug'))
})
