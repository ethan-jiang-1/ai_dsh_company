// 负例留证 2026-12-21：既有守卫 BUG-575（对齐 guard-red-record 扫描口径补记；原测试仍覆盖其回归）
// 状态：常驻
// 何时跑：改动 tools/drivers/dev-process.ts、tools/dev/{window,company,dev-tab-diag}/ 或
//   probes/analyze/diagnose-probe.ts --live 后（`pnpm test:checks`，pre-push 也跑）。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/dev-instance-and-probe.test.ts`
//
// 证明什么：
//   1. `verifyPidIsDshInstance` 在正常 `ps` 与模拟 `ps` 抛 `EPERM` 沙箱环境下均能识别真实隔离 home 的
//      DSH-like 监听进程，同时拒绝误判当前测试进程（防 PID 复用误杀）。
//   2. `findLiveHomeHolders` / `stopHomeDshHolders` 严格按隔离 temp home 识别与收掉持锁进程，且拒绝操作 `~/.dsh`。
//   3. `diagnose-probe.ts --live --json` 在隔离 temp home 上准确报告幽灵持锁进程、`LOCK CONTENTION` 与 `dev-blackbox.jsonl`。
//   4. `@dsh-dev/tab-diag` Host 插件捕获 Cordis WARN/ERROR、注册 `/api/dev-diag/{event,snapshot}` 并脱敏轮转落盘。
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { buildInstanceRecord, devInstanceLedgerPath, formatLiveProbeText, windowStatePath } from '../../tools/lib/core/dev-instance.ts'
import { COMPANY_ROLE_IDS, COMPANY_SUPPORT_PRESET_IDS } from '../../tools/lib/company/company-roles.ts'
import { fetchLiveBlackbox, findLiveHomeHolders, isPortAvailable, stopHomeDshHolders, verifyPidIsDshInstance } from '../../tools/drivers/dev-process.ts'
import { apply as applyTabDiag } from '../../tools/dev/dev-tab-diag/index.js'

const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

async function waitForCondition(predicate: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() >= deadline) break
    await sleep(15)
  }
}

async function waitForListeningPort(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    let buf = ''
    const timer = setTimeout(() => { reject(new Error(`child did not print port: ${buf}`)) }, 8_000)
    child.stdout?.on('data', (chunk: Buffer | string) => {
      buf += String(chunk)
      const match = /LISTENING:(\d+)/.exec(buf)
      if (match !== null) {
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

interface DiagJsonReport {
  readonly ledger: { readonly alive: boolean }
  readonly orphanDshHolders: readonly { readonly pid: number }[]
  readonly liveHolders: readonly { readonly pid: number; readonly role: string }[]
  readonly lockedSessions: readonly { readonly sessionId: string; readonly contentionRisk: boolean }[]
  readonly blackboxLogTail: readonly { readonly message: string }[]
  readonly lsofAvailable?: boolean
  readonly lsofError?: string
  readonly liveBlackbox?: {
    readonly ok: boolean
    readonly snapshot: { readonly clientEvents: readonly { readonly kind: string }[] }
  }
  readonly recentSessions?: readonly {
    readonly sessionId: string
    readonly lastHumanText?: string
    readonly lastErrorText?: string
  }[]
}

interface BlackboxSnapshotJson {
  readonly ok: boolean
  readonly hostLogs: readonly { readonly message: string }[]
  readonly clientEvents: readonly { readonly message: string; readonly path: string }[]
  readonly loaderSummary?: {
    readonly total: number
    readonly active: number
    readonly pending: number
    readonly issues: readonly { readonly missing: readonly string[] }[]
  }
}

interface ObserverRecord {
  readonly cb: (records: readonly unknown[]) => void
  disconnected: boolean
}

interface DevDiagClientEvent {
  readonly kind: string
  readonly message: string
  readonly sessionId?: string
}

interface TabDiagPluginApi {
  readonly apply: (ctx: { effect: (fn: () => (() => void) | undefined) => void }) => void
}

interface TabDiagSandbox {
  globalThis: TabDiagSandbox | null
  readonly window: {
    readonly location: { readonly port: string; readonly pathname: string; readonly search: string }
    fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    readonly addEventListener: (type: string, fn: () => void) => void
    readonly removeEventListener: (type: string, fn: () => void) => void
  }
  readonly document: {
    title: string
    readonly baseURI: string
    readonly body: { readonly nodeType: number }
    readonly querySelector: (sel: string) => { readonly nodeType: number } | null
  }
  readonly console?: { error: (...args: unknown[]) => void; warn: (...args: unknown[]) => void }
  readonly URL: typeof URL
  readonly URLSearchParams: typeof URLSearchParams
  readonly MutationObserver: new (cb: (records: readonly unknown[]) => void) => {
    observe: () => void
    disconnect: () => void
  }
  readonly __ModuleLoader__: { readonly load: (entry: { readonly factory: () => TabDiagPluginApi }) => void }
  readonly __DSH_DEV_DIAG__?: { readonly events: () => DevDiagClientEvent[] }
}

async function runClientDiagHarness(opts: {
  readonly port: string
  readonly sessionId: string
  readonly search: string
  readonly initialTitle: string
  readonly fetchFn: (this: unknown, input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  readonly mockConsole?: { error: (...args: unknown[]) => void; warn: (...args: unknown[]) => void }
  readonly listeners?: Map<string, () => void>
}): Promise<{
  readonly sandbox: TabDiagSandbox
  readonly doc: TabDiagSandbox['document']
  readonly win: TabDiagSandbox['window']
  readonly observers: ObserverRecord[]
  readonly disposers: Array<() => void>
}> {
  const vm = await import('node:vm')
  const clientCode = readFileSync(join(ROOT, 'tools/dev/dev-tab-diag/client.js'), 'utf8')
  const observers: ObserverRecord[] = []
  const titleEl = { nodeType: 1 }
  const doc: TabDiagSandbox['document'] = {
    title: opts.initialTitle,
    baseURI: `http://127.0.0.1:${opts.port}/`,
    body: { nodeType: 1 },
    querySelector: (sel: string) => (sel === 'title' ? titleEl : null),
  }
  const listeners = opts.listeners ?? new Map<string, () => void>()
  const win: TabDiagSandbox['window'] = {
    location: { port: opts.port, pathname: `/sessions/${opts.sessionId}`, search: opts.search },
    fetch: opts.fetchFn,
    addEventListener: (type: string, fn: () => void) => { listeners.set(type, fn) },
    removeEventListener: (type: string, fn: () => void) => { if (listeners.get(type) === fn) listeners.delete(type) },
  }
  let loadedMod: TabDiagPluginApi | undefined
  class MockObserver {
    readonly cb: (records: readonly unknown[]) => void
    disconnected = false
    constructor(cb: (records: readonly unknown[]) => void) {
      this.cb = cb
      observers.push(this)
    }
    observe(): void {}
    disconnect(): void { this.disconnected = true }
  }
  const sandbox: TabDiagSandbox = {
    globalThis: null,
    window: win,
    document: doc,
    ...(opts.mockConsole !== undefined ? { console: opts.mockConsole } : {}),
    URL,
    URLSearchParams,
    MutationObserver: MockObserver,
    __ModuleLoader__: { load(entry) { loadedMod = entry.factory() } },
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(clientCode, sandbox)
  assert.ok(loadedMod !== undefined && typeof loadedMod.apply === 'function')
  const disposers: Array<() => void> = []
  loadedMod.apply({
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') disposers.push(cleanup)
    },
  })
  return { sandbox, doc, win, observers, disposers }
}

type LiveBlackboxResult =
  | {
    readonly ok: true
    readonly snapshot: { readonly clientEvents: readonly { readonly message?: string }[] }
  }
  | {
    readonly ok: false
    readonly status?: number
    readonly reason?: string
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

    // 4. diagnose-probe.ts --live --json 精确报告幽灵持锁进程与 LOCK CONTENTION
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
      ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/diagnose-probe.ts'), '--live', '--no-fetch', '--home', home, '--json'],
      { cwd: ROOT, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(diagRes.status, 0, diagRes.stderr)
    const report = JSON.parse(diagRes.stdout) as DiagJsonReport
    assert.equal(report.ledger.alive, false)
    assert.ok(report.orphanDshHolders.some(h => h.pid === child.pid), 'expected orphanDshHolders to include child.pid')
    assert.ok(report.lockedSessions.some(s => s.sessionId === 'session-1111' && s.contentionRisk))
    assert.equal(report.blackboxLogTail.length, 1)

    // 4b. 当 window/last.json 记录 dshPid === child.pid 时，应识别为 current 而非 orphan-dsh
    writeFileSync(stateFile, JSON.stringify({
      ...buildInstanceRecord({ repoRoot: ROOT, home, url, pid: 999_999_991 }),
      dshPid: child.pid,
    }), 'utf8')
    const currentRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/diagnose-probe.ts'), '--live', '--no-fetch', '--home', home, '--json'],
      { cwd: ROOT, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(currentRes.status, 0, currentRes.stderr)
    const currentReport = JSON.parse(currentRes.stdout) as DiagJsonReport
    assert.equal(currentReport.ledger.alive, true)
    assert.equal(currentReport.orphanDshHolders.length, 0)
    assert.ok(currentReport.liveHolders.some(h => h.pid === child.pid && h.role === 'current'))
    assert.ok(currentReport.lockedSessions.some(s => s.sessionId === 'session-1111' && !s.contentionRisk))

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
      ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/diagnose-probe.ts'), '--live', '--no-fetch', '--home', home, '--json'],
      { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: `${shimDir}:${origPath}` }, timeout: 30_000 },
    )
    assert.equal(degradedDiag.status, 0, degradedDiag.stderr)
    const degradedJson = JSON.parse(degradedDiag.stdout) as DiagJsonReport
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
    const stoppedPids: readonly number[] = stopRes.stoppedPids
    assert.ok(child.pid !== undefined && stoppedPids.includes(child.pid))
    await waitForCondition(() => !verifyPidIsDshInstance(child.pid, { home }))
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
    interface RouteEntry { readonly path: string; readonly fetch: (req: Request) => Promise<Response> }
    interface ExporterEntry { readonly export: (rec: { type: string; ts: number; name: string; args: unknown[] }) => void }
    const routes = new Map<string, RouteEntry>()
    const exporters: ExporterEntry[] = []
    const disposers: Array<() => void> = []
    const ctx = {
      logger: {
        exporter(exp: ExporterEntry) {
          exporters.push(exp)
          return () => {}
        },
      },
      connection: {
        fetch: {
          register(route: RouteEntry) {
            routes.set(route.path, route)
            return () => {}
          },
        },
      },
      effect(fn: () => (() => void) | undefined) {
        const cleanup = fn()
        if (typeof cleanup === 'function') disposers.push(cleanup)
      },
    }

    applyTabDiag(ctx, { dshHome: home, label: 'company' })
    assert.equal(exporters.length, 1)
    assert.ok(routes.has('/api/dev-diag/event'))
    assert.ok(routes.has('/api/dev-diag/snapshot'))

    // 1. Host exporter 捕获 WARN 并脱敏 token
    const exp0 = exporters[0]
    assert.ok(exp0)
    exp0.export({ type: 'warn', ts: Date.now(), name: 'session', args: ['writer-held http://127.0.0.1:3080/?token=abc999'] })
    exp0.export({ type: 'info', ts: Date.now(), name: 'session', args: ['ignored info'] })

    // 2. Client event endpoint 写入并脱敏 sk- 密钥
    const eventRoute = routes.get('/api/dev-diag/event')
    assert.ok(eventRoute)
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
    assert.ok(snapRoute)
    const snapRes = await snapRoute.fetch(new Request('http://127.0.0.1/api/dev-diag/snapshot'))
    const snap = await snapRes.json() as BlackboxSnapshotJson
    assert.equal(snap.ok, true)
    assert.equal(snap.hostLogs.length, 1)
    assert.ok(!(snap.hostLogs[0]?.message ?? '').includes('abc999'))
    assert.equal(snap.clientEvents.length, 1)
    assert.ok((snap.clientEvents[0]?.message ?? '').includes('sk-<redacted>'))
    assert.ok(!(snap.clientEvents[0]?.path ?? '').includes('tok123'))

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
  const origFetch = async (): Promise<Response> => new Response('fail', { status: 502 })
  const { sandbox, doc, win, observers, disposers } = await runClientDiagHarness({
    port: '59251',
    sessionId: 'sess-9',
    search: '?token=sec123',
    initialTitle: '【CEO】测试会话',
    fetchFn: origFetch,
  })

  assert.equal(doc.title, '[dev:59251] 【CEO】测试会话')

  // 1. 触发非 2xx fetch（含 URL 实例与 password= 脱敏）
  await win.fetch(new URL('http://127.0.0.1:59251/api/rpc?token=tok999&password=pw123'))
  // 2. 触发 role="alert" DOM 插入
  const bodyObs = observers[0]
  assert.ok(bodyObs)
  bodyObs.cb([{
    addedNodes: [{ nodeType: 1, getAttribute: (k: string) => (k === 'role' ? 'alert' : null), className: 'toast', textContent: '当前会话已被占用' }],
  }])

  const captured = sandbox.__DSH_DEV_DIAG__?.events() ?? []
  assert.equal(captured.length, 2)
  assert.equal(captured[0]?.kind, 'http-error')
  assert.ok(!(captured[0]?.message ?? '').includes('tok999'))
  assert.ok(!(captured[0]?.message ?? '').includes('pw123'))
  assert.equal(captured[1]?.kind, 'ui-alert')
  assert.equal(captured[1]?.message, '当前会话已被占用')
  assert.equal(captured[1]?.sessionId, 'sess-9')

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
      seenCookie = req.headers.cookie ?? ''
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
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
    const port = (server.address() as AddressInfo).port
    const url = `http://127.0.0.1:${String(port)}/?token=secret_boot_tok`

    // 1. 200 分支：cookie 交换与快照返回
    const okSnap = await fetchLiveBlackbox(url) as LiveBlackboxResult
    assert.equal(okSnap.ok, true)
    assert.equal(seenCookie, 'dsh_session=cookie_abc')
    assert.equal(okSnap.snapshot.clientEvents[0]?.message, '当前会话已被占用')

    // 2. 404 分支：dev-tab-diag 未挂载时清晰降级
    mountSnap = false
    const missingSnap = await fetchLiveBlackbox(url) as LiveBlackboxResult
    assert.equal(missingSnap.ok, false)
    assert.equal(missingSnap.status, 404)
    assert.match(missingSnap.reason ?? '', /not mounted/)

    // 3. diagnose-probe.ts --live --json 不带 --no-fetch，针对真实子进程 + 同一端口 server 拉取快照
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
      if (liveChild.pid === undefined) throw new Error('missing spawned child pid')
      writeFileSync(windowStatePath(home), JSON.stringify({
        ...buildInstanceRecord({ repoRoot: ROOT, home, url: liveUrl, pid: liveChild.pid }),
        dshPid: liveChild.pid,
      }), 'utf8')
      const liveDiag = spawnSync(
        process.execPath,
        ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/diagnose-probe.ts'), '--live', '--home', home, '--json'],
        { cwd: ROOT, encoding: 'utf8', timeout: 30_000 },
      )
      assert.equal(liveDiag.status, 0, liveDiag.stderr)
      const report = JSON.parse(liveDiag.stdout) as DiagJsonReport
      assert.equal(report.ledger.alive, true)
      assert.equal(report.liveBlackbox?.ok, true)
      assert.equal(report.liveBlackbox.snapshot.clientEvents[0]?.kind, 'http-error')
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
  await new Promise<void>((resolveReady, rejectReady) => {
    let out = ''
    const timer = setTimeout(() => { rejectReady(new Error(`silent child timeout: ${out}`)) }, 8_000)
    silentChild.stdout.on('data', (c: Buffer | string) => {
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
      cwd: homeA, // ps 被沙箱挡掉时走 lsof 回退：cwd 落在 home 内让 openNames 能认出它
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let leaseOut = ''
    leaseChild.stdout.on('data', (c: Buffer | string) => { leaseOut += String(c) })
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
      const rotatedLines = [1, 2, 3].map(n => JSON.stringify({
        source: 'host',
        ts: `2026-12-05T08:00:0${String(n)}Z`,
        level: 'warn',
        name: 'old',
        message: `rotated-${String(n)}`,
      })).join('\n')
      writeFileSync(join(homeA, 'logs', 'dev-blackbox.jsonl.1'), `${rotatedLines}\n`, 'utf8')
      writeFileSync(
        join(homeA, 'logs', 'dev-blackbox.jsonl'),
        `${JSON.stringify({ source: 'client', ts: '2026-12-05T08:00:04Z', kind: 'ui-alert', message: 'latest-4' })}\n`,
        'utf8',
      )
      const filler = `${JSON.stringify({ type: 'tool/result', data: { output: 'x'.repeat(2048) } })}\n`
      const tailEvents = `${[
        JSON.stringify({
          type: 'user/message',
          data: { message: { source: { kind: 'user' }, content: [{ type: 'text', text: '大日志最后指令 {"api_key":"secret_big"}' }] } },
        }),
        JSON.stringify({ type: 'turn/end', data: { reason: { kind: 'error_aborted' } } }),
      ].join('\n')}\n`
      writeFileSync(
        join(homeA, 'sessions', 'ws-a', 'sess-big', 'session.v4.jsonl'),
        filler.repeat(1150) + tailEvents,
        'utf8',
      )

      const liveRes = spawnSync(
        process.execPath,
        ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/diagnose-probe.ts'), '--live', '--no-fetch', '--home', homeA, '--limit', '5', '--json'],
        { cwd: ROOT, encoding: 'utf8', timeout: 30_000 },
      )
      assert.equal(liveRes.status, 0, liveRes.stderr)
      const liveReport = JSON.parse(liveRes.stdout) as DiagJsonReport
      assert.equal(liveReport.blackboxLogTail.length, 4)
      assert.equal(liveReport.blackboxLogTail[0]?.message, 'rotated-1')
      const bigSess = liveReport.recentSessions?.find(s => s.sessionId === 'sess-big')
      assert.ok(bigSess, 'expected sess-big in recentSessions')
      assert.ok(String(bigSess.lastHumanText).includes('大日志最后指令'))
      assert.ok(!String(bigSess.lastHumanText).includes('secret_big'))
      assert.equal(bigSess.lastErrorText, 'error_aborted')

      // 4. diagnose-probe 参数缺失/冲突 fail-loud & --live --strict 在 lsof EPERM 下退出 1
      const badFlag = spawnSync(
        process.execPath,
        ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/diagnose-probe.ts'), '--limit', '--json'],
        { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
      )
      assert.equal(badFlag.status, 2)
      const conflictFlag = spawnSync(
        process.execPath,
        ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/diagnose-probe.ts'), '--live', '--tree', '--home', homeA],
        { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
      )
      assert.equal(conflictFlag.status, 2)

      const shimDir = join(dir, 'lsof-shim')
      mkdirSync(shimDir, { recursive: true })
      const lsofShim = join(shimDir, 'lsof')
      writeFileSync(lsofShim, '#!/bin/sh\necho "lsof: Operation not permitted" >&2\nexit 1\n', 'utf8')
      chmodSync(lsofShim, 0o755)
      const strictEperm = spawnSync(
        process.execPath,
        ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/diagnose-probe.ts'), '--live', '--no-fetch', '--strict', '--home', homeA],
        { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: `${shimDir}:${process.env.PATH ?? ''}` }, timeout: 30_000 },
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
        ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--home', homeA, '--stop'],
        { cwd: ROOT, encoding: 'utf8', timeout: 30_000 },
      )
      const elapsed = Date.now() - t0
      assert.equal(winStop.status, 0, winStop.stderr)
      assert.ok(elapsed < 3_000, `expected fast SIGTERM stop (<3s), got ${String(elapsed)}ms`)
      await waitForCondition(() => leaseOut.includes('GOT_SIGTERM'))
      assert.ok(leaseOut.includes('GOT_SIGTERM'), 'expected dshPid to receive SIGTERM instead of blind SIGKILL')
    } finally {
      try { leaseChild.kill('SIGKILL') } catch { /* exited */ }
    }

    // 6. client.js：JSON 密钥脱敏、解构 fetch 调用不要求 this === win、characterData toast 捕获、dispose 清 title 与全局
    const winHolder: { current?: TabDiagSandbox['window'] } = {}
    const origFetch = async function (this: unknown, input: RequestInfo | URL): Promise<Response> {
      if (this !== winHolder.current) throw new TypeError('Illegal invocation')
      const target = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      return new Response(target, { status: 500 })
    }
    const harnessRef = await runClientDiagHarness({
      port: '59251',
      sessionId: 's-c',
      search: '',
      initialTitle: '测试页',
      fetchFn: origFetch,
    })
    winHolder.current = harnessRef.win

    const detachedFetch = harnessRef.win.fetch
    await detachedFetch('http://127.0.0.1:59251/api/rpc', { method: 'POST' })
    const textNodeParent = {
      nodeType: 1,
      getAttribute: (k: string) => (k === 'role' ? 'alert' : null),
      className: 'toast',
      textContent: '{"api_key":"client_secret_9"}',
    }
    const obs0 = harnessRef.observers[0]
    assert.ok(obs0)
    obs0.cb([{ type: 'characterData', target: { nodeType: 3, parentElement: textNodeParent }, addedNodes: [] }])

    const evs = harnessRef.sandbox.__DSH_DEV_DIAG__?.events() ?? []
    assert.equal(evs.length, 2)
    assert.equal(evs[1]?.kind, 'ui-alert')
    assert.ok(!(evs[1]?.message ?? '').includes('client_secret_9'))

    for (const d of harnessRef.disposers) d()
    assert.equal(harnessRef.doc.title, '测试页')
    assert.equal(harnessRef.sandbox.__DSH_DEV_DIAG__, undefined)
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
  let capturedDshPid: number | undefined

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
      ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--detach', '--no-probe', '--port', '0', '--home', home],
      { cwd: ROOT, env: testEnv, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(startRes.status, 0, `expected --detach exit 0:\nstdout=${startRes.stdout}\nstderr=${startRes.stderr}`)
    const readyMatch = /^READY (http:\/\/127\.0\.0\.1:\d+\/\?token=tok-575)$/m.exec(startRes.stdout)
    assert.ok(readyMatch?.[1], `missing READY line in stdout:\n${startRes.stdout}`)
    const url = readyMatch[1]

    // 日志权限 0600，state 文件含 dshPid
    assert.equal(existsSync(detachedLog), true, 'expected detached.log to exist')
    assert.equal(statSync(detachedLog).mode & 0o777, 0o600, 'detached.log must be 0600')
    const state = JSON.parse(readFileSync(stateFile, 'utf8')) as { readonly dshPid: number }
    assert.equal(typeof state.dshPid, 'number')
    capturedDshPid = state.dshPid

    // 2. 等待子进程持续写 stdout 跨过父进程退出边界后，HTTP 与 diagnose --live 仍全部健康
    await sleep(450)
    const probeResp = await fetch(new URL('/', url), { redirect: 'manual', signal: AbortSignal.timeout(2_000) })
    assert.ok(probeResp.status < 500, `expected HTTP alive after parent exit, got ${String(probeResp.status)}`)

    const diagRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/diagnose-probe.ts'), '--live', '--no-fetch', '--home', home, '--json'],
      { cwd: ROOT, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(diagRes.status, 0, diagRes.stderr)
    const diag = JSON.parse(diagRes.stdout) as DiagJsonReport
    assert.equal(diag.ledger.alive, true, 'detached window ledger must remain ALIVE after parent exit')
    assert.equal(diag.orphanDshHolders.length, 0)

    // 3. 再次执行 --detach 应秒级幂等复用同一个 URL
    const reuseRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--detach', '--no-probe', '--port', '0', '--home', home],
      { cwd: ROOT, env: testEnv, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(reuseRes.status, 0, reuseRes.stderr)
    assert.ok(reuseRes.stdout.includes('复用已在跑的窗口'), reuseRes.stdout)
    assert.ok(reuseRes.stdout.includes(`READY ${url}`), reuseRes.stdout)

    // 4. --stop 优雅停掉独立常驻进程并清理 state + detached.log
    const stopRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--stop', '--home', home],
      { cwd: ROOT, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(stopRes.status, 0, stopRes.stderr)
    assert.equal(existsSync(stateFile), false, 'state file must be removed by --stop')
    assert.equal(existsSync(detachedLog), false, 'detached.log must be removed by --stop')
    const isPidDead = (pid: number): boolean => {
      try { process.kill(pid, 0); return false } catch { return true }
    }
    await waitForCondition(() => isPidDead(capturedDshPid!))
    assert.equal(isPidDead(capturedDshPid), true, 'detached dshPid must stop after --stop')
  } finally {
    if (typeof capturedDshPid === 'number') {
      try { process.kill(capturedDshPid, 'SIGKILL') } catch { /* already stopped */ }
    }
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Round 2 live 诊断增强：dev-tab-diag console/rpc-error/title-loop 熔断、loaderSummary、pluginInventory 与 window --debug', async () => {
  const origErr = (..._args: unknown[]): void => {}
  const origWarn = (..._args: unknown[]): void => {}
  const mockConsole = { error: origErr, warn: origWarn }
  const origFetch = async (url: RequestInfo | URL): Promise<Response> => {
    const urlText = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url
    if (urlText.includes('/api/rpc-soft-fail')) {
      return new Response(JSON.stringify({ result: { ok: false, error: { message: 'boom-rpc' } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response('ok', { status: 200 })
  }
  const { sandbox, doc, win, observers, disposers } = await runClientDiagHarness({
    port: '59252',
    sessionId: 's-r2',
    search: '',
    initialTitle: '初始页',
    fetchFn: origFetch,
    mockConsole,
  })

  mockConsole.error('boom console err')
  mockConsole.warn('noise ignored')
  mockConsole.warn('web boot: warning client delayed')
  await win.fetch('http://127.0.0.1:59252/api/rpc-soft-fail', { method: 'POST' })
  await waitForCondition(() => (sandbox.__DSH_DEV_DIAG__?.events() ?? []).some(e => e.kind === 'rpc-error'))

  // Trigger burst title writes (>20 within 200ms) -> loop breaker emits title-loop and pauses
  const obs1 = observers[1]
  assert.ok(obs1)
  for (let i = 0; i < 25; i += 1) {
    doc.title = `external-${String(i)}`
    obs1.cb([])
  }

  const kinds = (sandbox.__DSH_DEV_DIAG__?.events() ?? []).map(e => e.kind)
  assert.ok(kinds.includes('console-error'))
  assert.ok(kinds.includes('console-warn'))
  assert.ok(kinds.includes('rpc-error'))
  assert.ok(kinds.includes('title-loop'))

  for (const d of disposers) d()
  assert.equal(mockConsole.error, origErr)
  assert.equal(mockConsole.warn, origWarn)

  // Host loaderSummary + formatLiveProbeText liveInventory/scopeVisibilityHints + window --help --debug
  interface RouteEntry { readonly path: string; readonly fetch: (req: Request) => Promise<Response> }
  const ctxRoutes = new Map<string, RouteEntry>()
  const dir = mkdtempSync(join(tmpdir(), 'dsh-diag-loader-'))
  try {
    const cleanups: Array<() => void> = []
    applyTabDiag({
      logger: { exporter: () => () => {} },
      loader: {
        entries: () => [
          { id: 'ok-row', options: { name: 'pkg-ok' }, disabled: false, fiber: { state: 2, inject: {}, ctx: { get: () => ({}) } } },
          {
            id: 'pend-row',
            options: { name: 'pkg-pend' },
            disabled: false,
            fiber: { state: 0, inject: { remote: true }, ctx: { get: () => undefined } },
          },
        ],
      },
      connection: { fetch: { register(r: RouteEntry) { ctxRoutes.set(r.path, r); return () => {} } } },
      effect(fn: () => (() => void) | undefined) {
        const d = fn()
        if (typeof d === 'function') cleanups.push(d)
      },
    }, { dshHome: dir })
    const snapRoute = ctxRoutes.get('/api/dev-diag/snapshot')
    assert.ok(snapRoute)
    const snapRes = await snapRoute.fetch(new Request('http://127.0.0.1/api/dev-diag/snapshot'))
    const snap = await snapRes.json() as BlackboxSnapshotJson
    assert.equal(snap.loaderSummary?.total, 2)
    assert.equal(snap.loaderSummary?.active, 1)
    assert.equal(snap.loaderSummary?.pending, 1)
    assert.deepEqual(snap.loaderSummary?.issues[0]?.missing, ['remote'])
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
        loaderSummary: {
          total: 10,
          active: 9,
          pending: 1,
          failed: 0,
          issues: [{ entryId: 'e1', moduleName: 'm1', phase: 'pending', missing: ['slots'] }],
        },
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

  const helpOut = spawnSync(process.execPath, ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--help'], { cwd: ROOT, encoding: 'utf8' })
  assert.equal(helpOut.status, 0)
  assert.ok(helpOut.stdout.includes('--debug'))
})

// 负例留证 2026-12-11：S1 互补集成守卫——若 window.ts 不传 expectedLaunchConfig，--debug 后跑普通启动会误复用调试窗导致本用例红。
test('S1 互补集成：window --detach --debug 后再普通启动必须拒复并收旧起新，二次普通启动命中热复用', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-window-s1-'))
  const home = join(dir, 'harness-home')
  const ledgerPath = devInstanceLedgerPath(home, 'company')
  const stateFile = windowStatePath(home)
  const fakeCompany = join(dir, 'fake-company.mjs')
  const presetIds = [...COMPANY_ROLE_IDS, ...COMPANY_SUPPORT_PRESET_IDS]
  const pidsToClean: number[] = []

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
        res.setHeader('Set-Cookie', 'dsh_session=toks1; Path=/; HttpOnly')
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
      const url = 'http://127.0.0.1:' + String(port) + '/?token=tok-s1-' + String(process.pid)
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
    const shutdown = () => {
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
    // 1. 起 --debug 窗口
    const debugStart = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--detach', '--debug', '--no-probe', '--port', '0', '--home', home],
      { cwd: ROOT, env: testEnv, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(debugStart.status, 0, debugStart.stderr)
    const debugState = JSON.parse(readFileSync(stateFile, 'utf8')) as {
      readonly dshPid: number
      readonly url: string
      readonly launchConfig?: { readonly debug?: boolean; readonly overlays?: readonly string[] }
    }
    pidsToClean.push(debugState.dshPid)
    assert.equal(debugState.launchConfig?.debug, true)
    assert.ok(debugState.launchConfig?.overlays?.some(p => p.endsWith('/debug.overlay.yml')))

    // 2. 切普通启动：必须拒复、收掉 debug 进程、起新进程
    const normalStart = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--detach', '--no-probe', '--port', '0', '--home', home],
      { cwd: ROOT, env: testEnv, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(normalStart.status, 0, normalStart.stderr)
    assert.ok(normalStart.stdout.includes('不复用已有窗口'), normalStart.stdout)
    const normalState = JSON.parse(readFileSync(stateFile, 'utf8')) as {
      readonly dshPid: number
      readonly url: string
      readonly launchConfig?: { readonly debug?: boolean; readonly overlays?: readonly string[] }
    }
    pidsToClean.push(normalState.dshPid)
    assert.notEqual(normalState.dshPid, debugState.dshPid)
    assert.notEqual(normalState.url, debugState.url)
    assert.equal(normalState.launchConfig?.debug, false)
    assert.equal(normalState.launchConfig?.overlays?.some(p => p.endsWith('/debug.overlay.yml')), false)

    const isOldDead = (): boolean => {
      try { process.kill(debugState.dshPid, 0); return false } catch { return true }
    }
    await waitForCondition(isOldDead)
    assert.equal(isOldDead(), true, 'old --debug dshPid must be terminated when normal window replaces it')

    // 3. 再次普通启动：秒级热复用
    const reuseRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--detach', '--no-probe', '--port', '0', '--home', home],
      { cwd: ROOT, env: testEnv, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(reuseRes.status, 0, reuseRes.stderr)
    assert.ok(reuseRes.stdout.includes('复用已在跑的窗口'), reuseRes.stdout)
    assert.ok(reuseRes.stdout.includes(`READY ${normalState.url}`), reuseRes.stdout)

    const stopRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--stop', '--home', home],
      { cwd: ROOT, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(stopRes.status, 0, stopRes.stderr)
  } finally {
    for (const pid of pidsToClean) {
      try { process.kill(pid, 'SIGKILL') } catch { /* exited */ }
    }
    rmSync(dir, { recursive: true, force: true })
  }
})

test('isPortAvailable：占用 → false，释放 → true（window 缺省端口冲突预检的判据）', async () => {
  const holder = createServer()
  await new Promise<void>((resolve) => { holder.listen(0, '127.0.0.1', () => { resolve() }) })
  const port = (holder.address() as AddressInfo).port
  try {
    assert.equal(await isPortAvailable(port), false)
  } finally {
    await new Promise<void>((resolve) => { holder.close(() => { resolve() }) })
  }
  assert.equal(await isPortAvailable(port), true)
})

test('window 端口预检：被占端口早 FAIL 并提示换端口（不静默换端口）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-window-port-busy-'))
  const home = join(dir, 'harness-home')
  const holder = createServer((_req, res) => { res.end('busy') })
  await new Promise<void>((resolve) => { holder.listen(0, '127.0.0.1', () => { resolve() }) })
  const port = (holder.address() as AddressInfo).port
  try {
    const res = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--detach', '--no-probe', '--port', String(port), '--home', home],
      { cwd: ROOT, encoding: 'utf8', timeout: 30_000 },
    )
    assert.equal(res.status, 1, res.stderr)
    assert.match(res.stderr, new RegExp(`端口 ${String(port)} 已被占用`))
    assert.match(res.stderr, /--port 0/)
  } finally {
    await new Promise<void>((resolve) => { holder.close(() => { resolve() }) })
    rmSync(dir, { recursive: true, force: true })
  }
})

test('window 端口预检：DSH_WINDOW_PORT 被占早 FAIL；显式 --port 0 优先且不预检', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-window-default-port-'))
  const home = join(dir, 'harness-home')
  const argsFile = join(dir, 'argv.json')
  const fakeCompany = join(dir, 'fake-company.mjs')
  writeFileSync(fakeCompany, [
    'import { writeFileSync } from \'node:fs\'',
    'writeFileSync(process.env.FAKE_ARGS_FILE, JSON.stringify(process.argv.slice(2)))',
    'process.exit(1)',
  ].join('\n'), 'utf8')

  const holder = createServer()
  await new Promise<void>((resolve) => { holder.listen(0, '127.0.0.1', () => { resolve() }) })
  const busyPort = (holder.address() as AddressInfo).port
  const runWindow = (extraArgs: string[]): { status: number | null; stderr: string } => {
    const res = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/dev/window.ts'), '--detach', '--no-probe', '--home', home, ...extraArgs],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          DSH_HOME: home,
          DSH_WINDOW_COMPANY_SCRIPT: fakeCompany,
          FAKE_ARGS_FILE: argsFile,
          DSH_WINDOW_PORT: String(busyPort),
        },
        encoding: 'utf8',
        timeout: 30_000,
      },
    )
    return { status: res.status, stderr: res.stderr }
  }

  try {
    const blocked = runWindow([])
    assert.equal(blocked.status, 1, blocked.stderr)
    assert.match(blocked.stderr, new RegExp(`端口 ${String(busyPort)} 已被占用`))
    assert.equal(existsSync(argsFile), false, '被占时不应 spawn company')

    const explicit = runWindow(['--port', '0'])
    assert.equal(explicit.status, 1, explicit.stderr)
    assert.doesNotMatch(explicit.stderr, /已被占用/)
    const explicitArgs = JSON.parse(readFileSync(argsFile, 'utf8')) as string[]
    assert.equal(explicitArgs[explicitArgs.indexOf('--port') + 1], '0')
  } finally {
    await new Promise<void>((resolve) => { holder.close(() => { resolve() }) })
    rmSync(dir, { recursive: true, force: true })
  }
})
