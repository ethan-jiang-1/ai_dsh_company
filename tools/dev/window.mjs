#!/usr/bin/env node
// 状态：常驻（repo dev-only；不进 tarball）
// 何时跑：用户说「启动一下这个插件 / 给我看看 / 把这个跑起来」时的一条命令入口；demo 开门。
// 成本：暖树 ~10s（boot ~3s + roster <1s + 真浏览器探针 ~5s）；冷树含构建打包（boot 预算 240s）。
// 用法：pnpm window [--link] [--port <n>] [--workspace <dir>] [--patch <overlay.yml>] [--no-probe] [--stop] [--restart]
//
// 契约（唯一交付物 = 最后一行 `READY <带 token 的 URL>`）：
//   1. boot 走 tools/dev/company.mjs（用户侧同形安装：构建缓存 + npm pack + `plugin add file:` → exec），
//      不跳安装步骤、不起旁路服务、不新建会话；
//   2. 在**同一个实例**上自检：roster（6 角色 + 5 support，零 broken）→ 真浏览器探针
//      （品牌/composer/右栏全部公司页签/console 零 error/error-ring）→ 扫启动输出里的停写信号；
//   3. 打印 READY 后保持常驻（后台任务里跑；`pnpm window --stop` 或结束任务 = 停窗）。
//   4. 幂等：已有一个健康的窗口时直接复用并交同一个 URL（状态 = `<DSH_HOME>/tmp/window/last.json`，
//      0600，含 token；它只住 gitignored runtime，勿提交/勿转发）。
//
// 为什么不是新起一个「自检服务」：client-load / preset 两条车道各自 boot 一个实例（合计 ~55s），
//   对「开门交付」是重复成本；这里复用同一个实例做只读断言。它们的价值（改 client/preset 面的完成
//   定义）不变，仍归各自的车道。
// 不做：不建会话、不跑 demo 场景、不写公司数据、不替你杀别人的实例（--stop 只认自己写的状态文件）。
// 预算：boot ≤ 240s、探针 ≤ 240s、roster ≤ 15s（到限即停并报证据，见 tools/lib/core/window-contract.mjs）。
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { COMPANY_ROLE_IDS, COMPANY_SUPPORT_PRESET_IDS } from '../lib/company/company-roles.mjs'
import { companyCookie, companyRpc } from '../lib/probe/probe-web.mjs'
import { WINDOW_BUDGETS, parseBanner, readyLine, rosterProblems } from '../lib/core/window-contract.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
// `--home <dir>`：并行探索要另起一个 home（同一个 home 上的第二个进程只会静默停写公司数据——
// writer lease）。显式给 home 时同步喂给子进程与探针，别让两边各用各的。
// ⚠ 必须放在 `const args` **之后**：放到前面会让整个入口 `ReferenceError: Cannot access 'args'
// before initialization`（2026-12-01 自己踩的回归——`--stop` 一起崩，且无 keyless 用例覆盖入口解析）。
const homeFlagIndex = args.indexOf('--home')
const homeFlag = homeFlagIndex === -1 ? undefined : args[homeFlagIndex + 1]
if (homeFlagIndex !== -1 && (homeFlag === undefined || homeFlag.startsWith('--'))) {
  console.error('window: --home 需要一个目录路径')
  process.exit(2)
}
const DSH_HOME = resolve(homeFlag ?? process.env.DSH_HOME ?? join(ROOT, 'runtime/harness-home'))
const STATE = join(DSH_HOME, 'tmp/window/last.json')
if (args.includes('--help') || args.includes('-h')) {
  console.log(`用法：pnpm window [--link] [--port <n>] [--workspace <dir>] [--patch <overlay.yml>] [--no-probe] [--stop] [--restart]

一条命令起观察窗并交付 URL：boot（company 同形安装）→ roster + 真浏览器自检 → 最后一行
READY <http://127.0.0.1:<port>/?token=…>。之后常驻（后台任务里跑）。
已在跑的健康窗口会被复用（同一个 URL，不重复 boot）。

--stop     = 停掉本命令上次起的窗口（只认自己的状态文件）。
--restart  = 先停再起（等价于 --stop 后重跑）。
--no-probe = 跳过浏览器探针（仅调试用；roster 仍跑）。
--link     = company 的符号链接快速通道（改 presets/** 即刻生效）。
--port     = 指定端口（缺省 0，交系统分配）。
--home     = 用哪个 DSH_HOME（并行探索各用各的；缺省 runtime/harness-home）。`)
  process.exit(0)
}
const noProbe = args.includes('--no-probe')
const stopMode = args.includes('--stop')
const restartMode = args.includes('--restart')
const companyArgs = ['--no-open', ...args.filter(arg => !['--no-probe', '--stop', '--restart'].includes(arg))]
const ALL_PRESETS = [...COMPANY_ROLE_IDS, ...COMPANY_SUPPORT_PRESET_IDS]
const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms))
const seconds = since => ((Date.now() - since) / 1000).toFixed(1)
const startedAt = Date.now()

const readState = () => {
  try { return JSON.parse(readFileSync(STATE, 'utf8')) } catch { return undefined }
}
const pidAlive = pid => {
  try { process.kill(pid, 0); return true } catch { return false }
}
const reachable = async url => {
  try {
    const response = await fetch(new URL('/', url), { redirect: 'manual', signal: AbortSignal.timeout(2_000) })
    return response.status < 500
  } catch { return false }
}
/** 停掉状态文件记录的窗口（只认自己的；投毒的状态文件不执行任意 pid）。 */
const stopExisting = async () => {
  const state = readState()
  if (state === undefined || typeof state.pid !== 'number' || !pidAlive(state.pid)) {
    rmSync(STATE, { force: true })
    return false
  }
  try { process.kill(state.pid, 'SIGTERM') } catch { /* 已退出 */ }
  for (let i = 0; i < 50 && pidAlive(state.pid); i += 1) await sleep(100)
  try { if (pidAlive(state.pid)) process.kill(state.pid, 'SIGKILL') } catch { /* 已退出 */ }
  rmSync(STATE, { force: true })
  return true
}

if (stopMode) {
  const stopped = await stopExisting()
  console.log(stopped ? 'window: 已停（状态文件已清）' : 'window: 没有本命令起的窗口在跑')
  process.exit(0)
}

// 幂等：健康窗口直接复用同一个 URL；--restart 或状态失效才重新 boot。
{
  const state = readState()
  if (!restartMode && state !== undefined && typeof state.pid === 'number' && pidAlive(state.pid) && await reachable(state.url)) {
    console.log(`window: 复用已在跑的窗口（pid ${state.pid}；--restart 可重起）`)
    console.log(readyLine(state.url))
    process.exit(0)
  }
  if (state !== undefined) await stopExisting()
}

let forwarding = true
let bootOutput = ''
const forward = chunk => {
  const text = String(chunk)
  if (forwarding) process.stdout.write(text)
  bootOutput = `${bootOutput}${text}`.slice(-16_000)
}
const child = spawn(process.execPath, [join(ROOT, 'tools/dev/company.mjs'), ...companyArgs], {
  cwd: ROOT,
  env: { ...process.env, DSH_HOME },
  stdio: ['ignore', 'pipe', 'pipe'],
})
child.stdout.on('data', forward)
child.stderr.on('data', forward)
child.on('error', error => {
  console.error(`window: company 子进程启动失败：${error.message}`)
  process.exit(1)
})

/** 停窗：信号经 company 转给 dsh（company.mjs 的 BUG-284 修法）；本进程不再自行退出。 */
const stopChild = (signal = 'SIGTERM') => {
  try { child.kill(signal) } catch { /* 已退出 */ }
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stopChild(signal))

const tail = (text, lines = 12) => String(text).trim().split('\n').slice(-lines).join('\n')

const fail = (message, detail) => {
  stopChild()
  console.error(`window: FAIL ${message}`)
  if (detail !== undefined && String(detail).trim() !== '') console.error(String(detail).trim())
  console.error('window: 窗口不交付（已停）；修因后重跑同一条命令。')
  process.exit(1)
}

// ① boot：等 company 的横幅。端口是环境状态，URL 只从横幅读。
while (Date.now() - startedAt < WINDOW_BUDGETS.bootMs) {
  if (parseBanner(bootOutput) !== undefined) break
  if (child.exitCode !== null || child.signalCode !== null) {
    fail(`company 提前退出（exit ${child.exitCode ?? child.signalCode}）`, tail(bootOutput))
  }
  await sleep(200)
}
const banner = parseBanner(bootOutput)
if (banner === undefined) fail(`boot 超时 ${WINDOW_BUDGETS.bootMs / 1000}s（未读到带 token 的启动横幅）`, tail(bootOutput))
console.log(`window: boot ${seconds(startedAt)}s（company 同形安装；日志见上方 company(dev) 行）`)

// ② roster：同一实例上问一次，零 broken 才继续（不建会话，真挂载仍归 preset 车道）。
try {
  const cookie = await companyCookie({ fetch, base: `http://127.0.0.1:${banner.port}`, token: banner.token, onEmptyCookie: 'throw' })
  const rpc = companyRpc({ fetch, base: `http://127.0.0.1:${banner.port}`, cookie, prefix: 'window-', dumpBodyOnError: true })
  const roster = await rpc('agentPresets/list', {}, { signal: AbortSignal.timeout(WINDOW_BUDGETS.rosterMs) })
  const problems = rosterProblems(roster?.presets ?? [], ALL_PRESETS)
  if (problems.length > 0) fail(`roster（${ALL_PRESETS.length} 个 preset）`, problems.join('\n'))
  console.log(`window: PASS roster ${ALL_PRESETS.length}/${ALL_PRESETS.length}（6 角色 + 5 support，零 broken）`)
} catch (error) {
  fail('roster 查询失败（token 交换/RPC）', String(error?.message ?? error))
}

// ③ 真页面：复用同一个 URL 跑 cdp-probe；失败现场（截图/body/verdict）由探针落进诊断区。
let tabsOpened = 0
let consoleProblems = 0
if (!noProbe) {
  const probeJson = join(ROOT, 'runtime/harness-home/tmp/window/probe.json')
  mkdirSync(dirname(probeJson), { recursive: true })
  const probe = spawn(process.execPath, [join(ROOT, 'probes/browser-visual/cdp-probe.mjs'), banner.url, '--json-out', probeJson], {
    cwd: ROOT,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let probeOutput = ''
  const collect = chunk => { probeOutput = `${probeOutput}${String(chunk)}`.slice(-32_000) }
  probe.stdout.on('data', collect)
  probe.stderr.on('data', collect)
  const probeCode = await new Promise(resolveCode => {
    let settled = false
    const settle = value => { if (!settled) { settled = true; clearTimeout(timer); resolveCode(value) } }
    const timer = setTimeout(() => { try { probe.kill('SIGKILL') } catch { /* 已退出 */ } settle('timeout') }, WINDOW_BUDGETS.probeMs)
    probe.on('error', error => settle(`error: ${String(error?.message ?? error)}`))
    probe.on('close', code => settle(code))
  })
  if (probeCode !== 0) {
    let evidence
    try {
      const verdict = JSON.parse(readFileSync(probeJson, 'utf8'))
      evidence = verdict?.evidenceDir
    } catch { /* 探针未写出 verdict（超时/浏览器缺失） */ }
    fail(`真页面自检（cdp-probe exit ${String(probeCode)}）`, `${tail(probeOutput, 20)}\n${evidence === undefined ? '' : `证据目录：${evidence}`}`)
  }
  const verdict = JSON.parse(readFileSync(probeJson, 'utf8'))
  tabsOpened = Array.isArray(verdict.tabsOpened) ? verdict.tabsOpened.length : 0
  consoleProblems = Array.isArray(verdict.consoleProblems) ? verdict.consoleProblems.length : 0
  console.log(`window: PASS 真页面（品牌 · composer · ${tabsOpened} 公司页签 · console ${consoleProblems} · error-ring 已装）`)
} else {
  console.log('window: SKIP 真页面自检（--no-probe；roster 已过）')
}

// ④ 停写信号：workspace 落点不安全 / 公司数据停写时，页面可能仍然渲染——这类必须停交付。
if (/落点不安全|公司数据已停写/.test(bootOutput)) {
  const writerPid = /另一个 writer 正在使用这个 home（pid (\d+)）/.exec(bootOutput)?.[1]
  fail(
    '启动输出含 workspace 停写信号（落点不安全/公司数据已停写）',
    `${writerPid === undefined ? '' : `另一个 writer pid=${writerPid} 仍占着 DSH_HOME 的 writer lease：先停掉那个窗口（结束它的后台任务，或 kill ${writerPid}），再重跑 pnpm window。\n\n`}${tail(bootOutput, 20)}`,
  )
}

// ⑤ 交付：READY 之后不再转发子进程日志，保证 grep '^READY ' 永远只命中交付行。
//    状态文件 0600：含 token，只住 gitignored runtime（复用/--stop 靠它，勿提交/勿转发）。
mkdirSync(dirname(STATE), { recursive: true })
writeFileSync(STATE, `${JSON.stringify({ pid: child.pid, port: banner.port, url: banner.url, startedAt: new Date().toISOString() }, null, 2)}\n`, { mode: 0o600 })
forwarding = false
console.log(`window: ready ${seconds(startedAt)}s（常驻中；停窗 = pnpm window --stop 或结束本后台任务）`)
console.log(readyLine(banner.url))

child.on('close', code => {
  rmSync(STATE, { force: true })
  console.log(`window: 已停（exit ${String(code ?? 0)}）`)
  process.exit(typeof code === 'number' ? code : 0)
})
