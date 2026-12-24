// 状态：常驻
// 何时跑：改 tools/dev/team.ts、tools/deploy/node-entry.ts、tools/dev/dev-tab-diag/client.js 或 tools/repo/converge.ts 后；`pnpm test:checks`。
// 负例留证 2026-12-23：BUG-1126 —— team.ts launcherOwnsBase 回退 lsof 前缀匹配可误杀编辑日志的无关进程。
// 负例留证 2026-12-23：BUG-1127 —— team.ts stop() 在 await hubServer.close() 后才挂 close 监听致 10s 挂起。
// 负例留证 2026-12-23：BUG-1129 —— team.ts 与 node-entry.ts 残留 export / export\t / 缩进旧 token 行。
// 负例留证 2026-12-23：BUG-1130 —— dev-tab-diag/client.js 漏脱敏 *_TOKEN=、access_token= 与 JSON hubToken 键。
// 负例留证 2026-12-23：BUG-1132 —— converge.ts rewriteRefs 非递归扫描 notes/implemented/ 漏改全部子目录 Note。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { test } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

test('BUG-1126：team.ts launcherOwnsBase 不再回退宽泛 lsof 文件前缀匹配', () => {
  const src = readFileSync(join(ROOT, 'tools/dev/team.ts'), 'utf8')
  const start = src.indexOf('function launcherOwnsBase(')
  const end = src.indexOf('\nfunction ', start + 1)
  const body = src.slice(start, end)
  assert.ok(!body.includes("spawnSync('lsof'"), 'must fail-closed instead of falling back to lsof prefix match')
})

test('BUG-1127：team.ts stop() 在 await hubServer.close() 之前注册 close 监听并跳过已退出子进程', () => {
  const src = readFileSync(join(ROOT, 'tools/dev/team.ts'), 'utf8')
  const start = src.indexOf('const stop = async (code: number)')
  const end = src.indexOf("process.on('SIGINT'", start)
  const body = src.slice(start, end)
  const closeListenPos = body.indexOf("entry.child.once('close'")
  const awaitHubPos = body.indexOf('await hubServer.close()')
  assert.ok(closeListenPos > -1 && awaitHubPos > -1 && closeListenPos < awaitHubPos, 'must register close listeners before awaiting hubServer.close()')
  assert.ok(body.includes('exitCode !== null') && body.includes('signalCode !== null'), 'must skip already-exited children')
})

test('BUG-1129：team.ts 与 node-entry.ts 均复用 rotate-seats.ts 的 parseEnvAssignmentLine 处理 export / tab / 缩进旧 token', () => {
  const teamSrc = readFileSync(join(ROOT, 'tools/dev/team.ts'), 'utf8')
  const nodeSrc = readFileSync(join(ROOT, 'tools/deploy/node-entry.ts'), 'utf8')
  assert.ok(teamSrc.includes('parseEnvAssignmentLine'), 'team.ts must reuse parseEnvAssignmentLine')
  assert.ok(nodeSrc.includes('parseEnvAssignmentLine'), 'node-entry.ts must reuse parseEnvAssignmentLine')
})

test('BUG-1130：dev-tab-diag/client.js redact() 脱敏 *_TOKEN=、access_token=、hubToken 与大写 ?TOKEN=', () => {
  const src = readFileSync(join(ROOT, 'tools/dev/dev-tab-diag/client.js'), 'utf8')
  const fnStart = src.indexOf('function redact(text)')
  const fnEnd = src.indexOf('\n\n      function currentSessionId()', fnStart)
  const fnSrc = src.slice(fnStart, fnEnd)
  const redact = vm.runInNewContext(`(${fnSrc})`) as (t: unknown) => string
  const out = redact(
    'COMPANY_HUB_TOKEN=abc123456789 {"access_token":"xyz987654","hubToken":"deadbeef12","apiKey":"a\'b"} '
    + 'password="it\'s-a-secret" password=\'say "hi" secret\' ?TOKEN=qTok99',
  )
  for (const secret of ['abc123456789', 'xyz987654', 'deadbeef12', "a'b", "it's-a-secret", 'say "hi" secret', 'qTok99']) {
    assert.ok(!out.includes(secret), `leaked ${secret} in: ${out}`)
  }
})

test('BUG-1132：converge.ts rewriteRefs 复用 agent-note-tree.ts 递归遍历 notes/implemented/<class>/', () => {
  const src = readFileSync(join(ROOT, 'tools/repo/converge.ts'), 'utf8')
  const start = src.indexOf('const rewriteRefs =')
  const end = src.indexOf('for (const r of refRewrites)', start)
  assert.ok(start > -1 && end > start, 'must locate rewriteRefs body')
  const body = src.slice(start, end)
  assert.ok(body.includes('walkAgentNoteTree'), 'rewriteRefs must call walkAgentNoteTree')
  assert.ok(!body.includes('readdirSync(implDir)'), 'rewriteRefs must not non-recursively scan implDir')
})


// 负例留证 2026-12-25：lease 合成 holder 必须活体验真（磁盘 isDsh:true 的旧值/未核值不得让 holder.isDsh 为真）；release 未知 flag 必须 exit 2。
//   BUG-1139 / BUG-1144 修复前红（1144），修复后绿。
test('BUG-1139：lease 文件 isDsh:true 但 pid 非 DSH 进程 → holder.isDsh 必须为 false（held-unverified）', async () => {
  const { findLiveHomeHolders } = await import('../../tools/drivers/dev-process.ts')
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const home = mkdtempSync(join(tmpdir(), 'r8-1139-'))
  try {
    mkdirSync(join(home, 'tmp'), { recursive: true })
    writeFileSync(join(home, 'company-pack.lock'), JSON.stringify({
      state: 'held', pid: process.pid, isDsh: true, startedAt: Date.now(),
    }))
    const scan = findLiveHomeHolders(home)
    const holder = scan.holders.find(h => h.pid === process.pid)
    assert.equal(holder?.isDsh, false)
    assert.equal(holder?.leaseState, 'held-unverified')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('BUG-1144：release 未知/拼错 flag 一律 exit 2', () => {
  const res = spawnSync(process.execPath, ['--import', 'tsx/esm', join(ROOT, 'tools/release/release.ts'), '--stemp'], {
    cwd: ROOT, encoding: 'utf8', timeout: 120_000,
  })
  assert.equal(res.status, 2, `${res.stdout}\n${res.stderr}`)
})
