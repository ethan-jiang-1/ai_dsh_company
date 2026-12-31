#!/usr/bin/env node
// 状态：常驻（repo dev-only；不进 tarball）
// 何时跑：用户说「启动一下这个插件 / 给我看看 / 把这个跑起来」时的一条命令入口；demo 开门。
// 成本：暖树 ~10s（boot ~3s + roster <1s + 真浏览器探针 ~5s）；冷树含构建打包（boot 预算 240s）。
// 用法：pnpm window [--detach] [--debug] [--link] [--port <n>] [--workspace <dir>] [--patch <overlay.yml>] [--no-probe]
//       [--no-diag] [--stop] [--restart] [--fresh] [--stop-home-holders]
//
// 契约（唯一交付物 = 最后一行 `READY <带 token 的 URL>`）：
//   1. boot 走 tools/dev/company.ts（用户侧同形安装：构建缓存 + npm pack + `plugin add file:` → exec），
//      默认附带 dev-only 黑匣子 `--diag`（可用 `--no-diag` 关闭），不跳安装步骤、不起旁路服务、不新建会话；
//   2. 在**同一个实例**上自检：roster（6 角色 + 5 support，零 broken）→ 真浏览器探针
//      （品牌/composer/右栏全部公司页签/console 零 error/error-ring）→ 扫启动输出里的停写信号；
//   3. `--detach` 时打印 READY 后子进程保持独立常驻，父进程 exit 0（Agent 后台/命令行首选，抗任务回收与 server 重启）；
//      不传 `--detach` 时默认前台常驻（人类终端 Ctrl-C 或 `pnpm window --stop` 停窗）。
//   4. 幂等：已有一个健康的窗口时直接复用并交同一个 URL（状态 = `<DSH_HOME>/tmp/window/last.json`，
//      0600，含 token；它只住 gitignored runtime，勿提交/勿转发）。
//   5. 交付输出：READY 前固定带一行交付提醒（WINDOW_HANDOFF_NOTICE；DSH 0.3.0 页面级来源策略
//      拒绝跨站导航），最后一行仍是 READY；`deliveryOutput` 是唯一拼装点。
//
// 为什么不是新起一个「自检服务」：client-load / preset 两条车道各自 boot 一个实例（合计 ~55s），
//   对「开门交付」是重复成本；这里复用同一个实例做只读断言。它们的价值（改 client/preset 面的完成
//   定义）不变，仍归各自的车道。
// 不做：不建会话、不跑 demo 场景、不写公司数据、不替你杀别人的实例（--stop 只认自己写的状态文件；
//   --stop-home-holders / --fresh 严格限定当前隔离 DSH_HOME）。
// 预算：boot ≤ 240s、探针 ≤ 240s、roster ≤ 15s（到限即停并报证据，见 tools/lib/core/window-contract.ts）。
import { spawn, type ChildProcess } from 'node:child_process'
import { chmodSync, closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { StringDecoder } from 'node:string_decoder'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { COMPANY_ROLE_IDS, COMPANY_SUPPORT_PRESET_IDS } from '../lib/company/company-roles.ts'
import {
  buildInstanceLaunchConfig,
  buildInstanceRecord,
  devInstanceLedgerPath,
  instanceReusable,
  parseExplicitPort,
  parseFlagValue,
  resolveWorkspaceArg,
  windowStatePath,
} from '../lib/core/dev-instance.ts'
import { devPortFromEnv, resolveDevMode, splitLauncherPatchArgs } from '../lib/core/dev-install.ts'
import { devHomeStatus } from '../lib/core/runtime-home.ts'
import { companyCookie, companyRpc } from '../lib/probe/probe-web.ts'
import { WINDOW_BUDGETS, deliveryOutput, inventoryProblems, parseBanner, rosterProblems, unknownText } from '../lib/core/window-contract.ts'
import {
  findLiveHomeHolders,
  isPidAlive,
  isPortAvailable,
  stopHomeDshHolders,
  terminatePid,
  verifyPidIsDshInstance,
} from '../drivers/dev-process.ts'

interface WindowStateShape extends Record<string, unknown> {
  readonly pid?: unknown
  readonly dshPid?: unknown
  readonly url?: unknown
  readonly startedAt?: unknown
}

interface CompanyLedgerShape {
  readonly pid?: unknown
  readonly startedAt?: unknown
}

interface PresetListRpcResult {
  readonly presets?: Record<string, unknown>[]
}

interface PluginInventoryRpcResult {
  readonly entries?: readonly { readonly fiberPhase?: unknown }[]
}

interface ProbeVerdictShape {
  readonly evidenceDir?: string
  readonly tabsOpened?: readonly unknown[]
  readonly consoleProblems?: readonly unknown[]
}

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
// `--help` 是观察面：必须先于任何环境/home 校验返回，否则未 source env 的裸 shell
// 会把「想看用法」误报成 home 重叠错误（cli-entry-smoke 的「无副作用 --help」契约）。
if (args.includes('--help') || args.includes('-h')) {
  console.log('用法：pnpm window [--detach] [--debug] [--link] [--port <n>] [--workspace <dir>] [--patch <overlay.yml>] '
    + `[--no-probe] [--no-diag] [--stop] [--restart] [--fresh] [--stop-home-holders]

一条命令起观察窗并交付 URL：boot（company 同形安装）→ roster + 真浏览器自检 → 最后一行
READY <http://127.0.0.1:<port>/?token=…>。
已在跑的健康窗口会被复用（同一个 URL，不重复 boot）。
READY 之前固定打印一行交付提醒：默认直接给可点击 Markdown 链接（127.0.0.1 主链 + 同行 localhost 备链，
禁放代码块）；仅在跨站/反代环境点击触发 DSH 0.3.0 403 forbidden 时退回复制到地址栏打开。

--detach             = 独立常驻启动：输出 READY 后父进程退出 0（Agent 推荐；不受后台任务回收影响，停窗 = --stop）。
--debug              = 叠加 tools/dev/overlays/debug.overlay.yml（开启 Trajectory + Client UI Stats + Inspector，仅调试用）。
--stop               = 停掉本命令上次起的窗口（只认自己的状态文件；可加 --stop-home-holders 清同 home 残留）。
--restart            = 先停再起（等价于 --stop 后重跑）。
--fresh              = 先清掉同 home 残留 dsh 持锁进程，再重启全新观察窗（等价 --restart --stop-home-holders）。
--stop-home-holders  = 启动前先清理当前隔离 DSH_HOME 下残留的 dsh 进程（绝不碰 ~/.dsh）。
--no-diag            = 不挂载 dev-only 黑匣子 overlay（默认开启，供 pnpm diagnose --live 回显前端弹窗/异常）。
--no-probe           = 跳过浏览器探针（仅调试用；roster 仍跑）。
--link               = company 的符号链接快速通道（改 presets/** 即刻生效）。
--port               = 指定端口（缺省 3089；DSH_WINDOW_PORT 可改；--port 0 交系统分配）。
--home               = 用哪个 DSH_HOME（并行探索各用各的；缺省 runtime/harness-home）。`)
  process.exit(0)
}
const DSH_HOME = resolve(parseFlagValue(args, '--home') ?? process.env.DSH_HOME ?? join(ROOT, 'runtime/harness-home'))
const homeCheck = devHomeStatus(DSH_HOME)
if (homeCheck.kind !== 'ok') {
  console.error(`window: ${homeCheck.warning}（--home=${DSH_HOME}）`)
  process.exit(2)
}
const STATE = windowStatePath(DSH_HOME)
const DETACH_LOG = join(dirname(STATE), 'detached.log')
const envCompanyScript = process.env.DSH_WINDOW_COMPANY_SCRIPT
const COMPANY_SCRIPT = envCompanyScript !== undefined && envCompanyScript !== ''
  ? envCompanyScript
  : join(ROOT, 'tools/dev/company.ts')
const detachMode = args.includes('--detach')
const debugMode = args.includes('--debug')
const noProbe = args.includes('--no-probe')
const noDiag = args.includes('--no-diag')
const stopMode = args.includes('--stop')
const freshMode = args.includes('--fresh')
const restartMode = args.includes('--restart') || freshMode
const stopHoldersMode = args.includes('--stop-home-holders') || freshMode
const WINDOW_ONLY_FLAGS = new Set([
  '--detach',
  '--debug',
  '--no-probe',
  '--no-diag',
  '--stop',
  '--restart',
  '--fresh',
  '--stop-home-holders',
])
const passthroughArgs = args.filter(arg => !WINDOW_ONLY_FLAGS.has(arg))
const hasPortFlag = passthroughArgs.some(arg => arg === '--port' || arg.startsWith('--port='))
// 缺省端口也进启动签名：DSH_WINDOW_PORT 变了或改跑 --port 0 要拒复，不能默默复用旧 origin。
let defaultedPort: number | undefined
let defaultedPortError: string | undefined
if (!hasPortFlag) {
  try {
    defaultedPort = devPortFromEnv(process.env)
  } catch (error) {
    defaultedPortError = error instanceof Error ? error.message : String(error)
  }
}
const hasHomeFlag = passthroughArgs.includes('--home') || passthroughArgs.some(arg => arg.startsWith('--home='))
const debugOverlayArgs = debugMode && !passthroughArgs.some(arg => arg.endsWith('debug.overlay.yml'))
  ? ['--patch', join(ROOT, 'tools/dev/overlays/debug.overlay.yml')]
  : []
const devDiagOverlay = join(ROOT, 'tools/dev/overlays/dev-diag.overlay.yml')
const { launcherArgs: expectedLauncherArgs } = splitLauncherPatchArgs([...debugOverlayArgs, ...passthroughArgs], process.cwd())
if (!noDiag && !expectedLauncherArgs.includes(devDiagOverlay)) {
  expectedLauncherArgs.push('--patch', devDiagOverlay)
}
const expectedLaunchConfig = buildInstanceLaunchConfig({
  mode: resolveDevMode(passthroughArgs),
  launcherArgs: expectedLauncherArgs,
  workspace: resolveWorkspaceArg(passthroughArgs, join(ROOT, 'company-workspace'), process.cwd()),
  passthroughArgs,
  debug: debugMode,
  diag: !noDiag,
})
const launchConfig = defaultedPort !== undefined && defaultedPort > 0
  ? { ...expectedLaunchConfig, explicitPort: defaultedPort }
  : expectedLaunchConfig
const companyArgs = [
  '--no-open',
  ...(noDiag ? [] : ['--diag']),
  ...debugOverlayArgs,
  ...(hasHomeFlag ? [] : ['--home', DSH_HOME]),
  ...passthroughArgs,
]
const ALL_PRESETS = [...COMPANY_ROLE_IDS, ...COMPANY_SUPPORT_PRESET_IDS]
const sleep = (ms: number): Promise<void> => new Promise((resolveSleep) => { setTimeout(resolveSleep, ms) })
const seconds = (since: number): string => ((Date.now() - since) / 1000).toFixed(1)
const startedAt = Date.now()

const readState = (): WindowStateShape | undefined => {
  try {
    return JSON.parse(readFileSync(STATE, 'utf8')) as WindowStateShape
  } catch {
    return undefined
  }
}
const readCompanyLedger = (): CompanyLedgerShape | undefined => {
  try {
    return JSON.parse(readFileSync(devInstanceLedgerPath(DSH_HOME, 'company'), 'utf8')) as CompanyLedgerShape
  } catch {
    return undefined
  }
}
const stateInstanceAlive = (state: WindowStateShape | undefined): boolean => {
  if (state === undefined) return false
  const targetPid = typeof state.dshPid === 'number' ? state.dshPid : state.pid
  const stateUrl = typeof state.url === 'string' ? state.url : undefined
  if (verifyPidIsDshInstance(targetPid, { home: DSH_HOME, url: stateUrl })) return true
  if (typeof state.dshPid === 'number' && typeof state.pid === 'number' && state.pid !== state.dshPid) {
    return verifyPidIsDshInstance(state.pid, { home: DSH_HOME, startedAt: state.startedAt })
  }
  return false
}
const reachable = async (url: unknown): Promise<boolean> => {
  if (typeof url !== 'string' || url === '') return false
  try {
    const response = await fetch(new URL('/', url), { redirect: 'manual', signal: AbortSignal.timeout(2_000) })
    return response.status < 500
  } catch {
    return false
  }
}

/** 停掉状态文件记录的窗口（同时对包装进程与孤儿 dshPid 发 SIGTERM，严防跳过宽限或误杀）。 */
const stopExisting = async (): Promise<boolean> => {
  const state = readState()
  if (state === undefined) {
    rmSync(STATE, { force: true })
    rmSync(DETACH_LOG, { force: true })
    return false
  }
  const hasDshPid = typeof state.dshPid === 'number'
  const stateUrl = typeof state.url === 'string' ? state.url : undefined
  // BUG-865：不得用裸 isPidAlive 短路身份核验（PID 复用会误杀无关进程）；verify 自带 ps EPERM 的 lsof 回退。
  const dshPidAlive = hasDshPid && verifyPidIsDshInstance(state.dshPid, { home: DSH_HOME, url: stateUrl })
  const wrapperAlive = typeof state.pid === 'number' && state.pid !== state.dshPid
    && verifyPidIsDshInstance(state.pid, { home: DSH_HOME, startedAt: state.startedAt })
  // 快路径：状态文件里的 pid 仍活时不再做昂贵的 ps/lsof 身份核验；只有都不可判时才回退到完整核验。
  if (!dshPidAlive && !wrapperAlive && !stateInstanceAlive(state)) {
    rmSync(STATE, { force: true })
    rmSync(DETACH_LOG, { force: true })
    return false
  }
  const dshAlive = hasDshPid
    && (dshPidAlive || verifyPidIsDshInstance(state.dshPid, { home: DSH_HOME, url: stateUrl }))
  if (wrapperAlive) terminatePid(state.pid, 'SIGTERM')
  if (dshAlive) terminatePid(state.dshPid, 'SIGTERM')
  // 先判 pid 存活，再做一次身份核验：僵尸进程对 kill(0) 仍为活，但已不是 DSH；
  // 后一步把「收到 SIGTERM 后已退出」与「仍在运行」分开，避免白等满 5s。
  const stillAlive = (): boolean => {
    if (hasDshPid && isPidAlive(state.dshPid)) return stateInstanceAlive(state)
    if (typeof state.pid === 'number' && state.pid !== state.dshPid && isPidAlive(state.pid)) {
      return verifyPidIsDshInstance(state.pid, { home: DSH_HOME, startedAt: state.startedAt })
    }
    return false
  }
  for (let i = 0; i < 50 && stillAlive(); i += 1) await sleep(100)
  if (typeof state.pid === 'number' && state.pid !== state.dshPid
    && verifyPidIsDshInstance(state.pid, { home: DSH_HOME, startedAt: state.startedAt })) {
    terminatePid(state.pid, 'SIGKILL')
  }
  if (hasDshPid && verifyPidIsDshInstance(state.dshPid, { home: DSH_HOME, url: stateUrl })) {
    terminatePid(state.dshPid, 'SIGKILL')
  }
  rmSync(STATE, { force: true })
  rmSync(DETACH_LOG, { force: true })
  return true
}

if (stopMode) {
  const stopped = await stopExisting()
  let extra = 0
  if (stopHoldersMode) {
    const res = await stopHomeDshHolders({ home: DSH_HOME, excludePids: [process.pid] })
    extra = res.stoppedPids.length
  }
  console.log(stopped || extra > 0
    ? `window: 已停（状态文件已清${extra > 0 ? `；另清理同 home 残留 ${String(extra)} 个` : ''}）`
    : 'window: 没有本命令起的窗口在跑')
  process.exit(0)
}

// 坏 DSH_WINDOW_PORT 必须在复用/停旧之前报错：不能静默复用旧窗，也不能先杀掉健康窗口再 exit 2。
if (defaultedPortError !== undefined) {
  console.error(`window: FAIL ${defaultedPortError}`)
  process.exit(2)
}

// 幂等：健康窗口且启动配置一致时直接复用同一个 URL（复用纯判据 `instanceReusable`）；--restart/--fresh 或配置/状态失效才停旧重起。
{
  const state = readState()
  const reuseCheck = state === undefined
    ? { reusable: false, reasons: [] as string[] }
    : instanceReusable({
      profile: 'company',
      home: DSH_HOME,
      entry: state,
      pidAliveFn: () => stateInstanceAlive(state),
      expectedLaunchConfig: launchConfig,
    })
  if (!restartMode && reuseCheck.reusable && state !== undefined && typeof state.url === 'string' && await reachable(state.url)) {
    console.log(`window: 复用已在跑的窗口（pid ${unknownText(state.dshPid, unknownText(state.pid))}；--restart 可重起）`)
    console.log(deliveryOutput(state.url))
    process.exit(0)
  }
  if (state !== undefined) {
    if (!restartMode && !reuseCheck.reusable && reuseCheck.reasons.length > 0) {
      console.log(`window: 不复用已有窗口（${reuseCheck.reasons.join('；')}），正在停旧重起`)
    }
    await stopExisting()
  }
}

// 启动前同 home 幽灵持锁检查：--fresh/--stop-home-holders 主动清理；否则发现持锁残留即 fail-fast 报错提示。
if (stopHoldersMode) {
  const res = await stopHomeDshHolders({ home: DSH_HOME, excludePids: [process.pid] })
  if (!res.available) {
    console.warn(`window: --stop-home-holders 降级（lsof 不可用：${res.error ?? 'unknown'}）`)
  }
} else {
  const scan = findLiveHomeHolders(DSH_HOME)
  if (scan.available) {
    const blockers = scan.holders.filter(h => h.isDsh && (h.lockedSessions.length > 0 || h.hasCompanyLease))
    if (blockers.length > 0) {
      const summary = blockers
        .map(h =>
          `pid=${String(h.pid)} ports=[${h.ports.join(',') || 'none'}]`
          + ` sessionLocks=${String(h.lockedSessions.length)}${h.hasCompanyLease ? ' lease=held' : ''}`)
        .join('; ')
      console.error(`window: FAIL 检测到同 DSH_HOME 下已有持锁的 dsh 实例（${summary}）`)
      console.error('window: 请先停掉该实例，或改跑 `pnpm window --fresh` 清理同 home 残留进程后重起（诊断：pnpm diagnose --live）。')
      process.exit(1)
    }
  }
}

// 缺省端口 3089 的冲突预检：被别的进程占时早报错并提示换端口（不静默漂移 origin）。
{
  const portToCheck = hasPortFlag ? parseExplicitPort(passthroughArgs) : defaultedPort
  if (portToCheck !== undefined && portToCheck > 65535) {
    console.error(`window: FAIL 端口 ${String(portToCheck)} 超出 1..65535`)
    process.exit(2)
  }
  const hostToCheck = parseFlagValue(passthroughArgs, '--host') ?? '127.0.0.1'
  let portAvailable = true
  if (portToCheck !== undefined && portToCheck > 0) {
    try {
      portAvailable = await isPortAvailable(portToCheck, hostToCheck)
    } catch (error) {
      console.error(`window: FAIL 端口 ${String(portToCheck)} 预检失败：${error instanceof Error ? error.message : String(error)}`)
      process.exit(2)
    }
  }
  if (!portAvailable) {
    console.error(
      `window: FAIL 端口 ${String(portToCheck)} 已被占用——换一个：--port 0（系统分配）或 --port <n>；`
      + 'DSH_WINDOW_PORT 可改缺省端口。',
    )
    process.exit(1)
  }
}

let forwarding = true
let bootOutput = ''
let detachOffset = 0
const forwardDecoder = new StringDecoder('utf8')
const detachedDecoder = new StringDecoder('utf8')
const appendBootText = (text: string): void => {
  if (text === '') return
  if (forwarding) process.stdout.write(text)
  bootOutput = `${bootOutput}${text}`.slice(-16_000)
}
const forward = (chunk: unknown): void => {
  appendBootText(Buffer.isBuffer(chunk) ? forwardDecoder.write(chunk) : unknownText(chunk))
}
function syncDetachedOutput(): void {
  if (!detachMode) return
  try {
    const buf = readFileSync(DETACH_LOG)
    if (buf.length <= detachOffset) return
    const chunk = buf.subarray(detachOffset)
    detachOffset = buf.length
    appendBootText(detachedDecoder.write(chunk))
  } catch { /* detached log 尚未刷盘 */ }
}

const companySpawnArgs = COMPANY_SCRIPT.endsWith('.ts')
  ? ['--import', 'tsx/esm', COMPANY_SCRIPT, ...companyArgs]
  : [COMPANY_SCRIPT, ...companyArgs]

let child: ChildProcess
if (detachMode) {
  mkdirSync(dirname(DETACH_LOG), { recursive: true })
  const logFd = openSync(DETACH_LOG, 'w', 0o600)
  chmodSync(DETACH_LOG, 0o600)
  try {
    child = spawn(process.execPath, companySpawnArgs, {
      cwd: ROOT,
      env: { ...process.env, DSH_HOME },
      detached: true,
      stdio: ['ignore', logFd, logFd],
    })
  } finally {
    closeSync(logFd)
  }
} else {
  const piped = spawn(process.execPath, companySpawnArgs, {
    cwd: ROOT,
    env: { ...process.env, DSH_HOME },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  piped.stdout.on('data', forward)
  piped.stderr.on('data', forward)
  child = piped
}
child.on('error', (error: Error) => {
  console.error(`window: company 子进程启动失败：${error.message}`)
  process.exit(1)
})

/** 停窗：信号经 company 转给 dsh（company.ts 的 BUG-284 修法）；detach 失败时仅清本次写入账本的 dshPid。 */
const stopChild = (signal: NodeJS.Signals = 'SIGTERM'): void => {
  try { child.kill(signal) } catch { /* 已退出 */ }
  if (detachMode) {
    const ledger = readCompanyLedger()
    const ledgerPid = ledger?.pid
    const ledgerAt = typeof ledger?.startedAt === 'string' ? Date.parse(ledger.startedAt) : Number.NaN
    const fromCurrentRun = Number.isFinite(ledgerAt) && ledgerAt >= startedAt - 2_000
    if (typeof ledgerPid === 'number' && ledgerPid !== child.pid && fromCurrentRun && isPidAlive(ledgerPid)) {
      terminatePid(ledgerPid, signal)
    }
  }
}
const SIGNAL_HANDLERS: readonly [NodeJS.Signals, () => void][] = (['SIGINT', 'SIGTERM', 'SIGHUP'] as const).map((signal) => {
  const handler = (): void => {
    stopChild(signal)
    if (detachMode) process.exit(1)
  }
  process.on(signal, handler)
  return [signal, handler]
})

const tail = (text: string, lines = 12): string => text.trim().split('\n').slice(-lines).join('\n')

function fail(message: string, detail?: string): never {
  stopChild()
  console.error(`window: FAIL ${message}`)
  if (detail !== undefined && detail.trim() !== '') console.error(detail.trim())
  console.error('window: 窗口不交付（已停）；修因后重跑同一条命令。')
  process.exit(1)
}

// ① boot：等 company 的横幅。端口是环境状态，URL 只从横幅读。
while (Date.now() - startedAt < WINDOW_BUDGETS.bootMs) {
  syncDetachedOutput()
  if (parseBanner(bootOutput) !== undefined) break
  if (child.exitCode !== null || child.signalCode !== null) {
    syncDetachedOutput()
    fail(`company 提前退出（exit ${String(child.exitCode ?? child.signalCode)}）`, tail(bootOutput))
  }
  await sleep(200)
}
syncDetachedOutput()
const banner = parseBanner(bootOutput)
if (banner === undefined) {
  fail(`boot 超时 ${String(WINDOW_BUDGETS.bootMs / 1000)}s（未读到带 token 的启动横幅）`, tail(bootOutput))
}
console.log(`window: boot ${seconds(startedAt)}s（company 同形安装；日志见上方 company(dev) 行）`)

// ② roster：同一实例上问一次，零 broken 才继续（不建会话，真挂载仍归 preset 车道）。
try {
  const cookie = await companyCookie({
    fetch,
    base: `http://127.0.0.1:${String(banner.port)}`,
    token: banner.token,
    onEmptyCookie: 'throw',
  })
  const rpc = companyRpc({
    fetch,
    base: `http://127.0.0.1:${String(banner.port)}`,
    cookie,
    prefix: 'window-',
    dumpBodyOnError: true,
  })
  const roster = await rpc('agentPresets/list', {}, { signal: AbortSignal.timeout(WINDOW_BUDGETS.rosterMs) }) as PresetListRpcResult
  const problems = rosterProblems(roster.presets ?? [], ALL_PRESETS)
  if (problems.length > 0) fail(`roster（${String(ALL_PRESETS.length)} 个 preset）`, problems.join('\n'))
  const inventory = await rpc(
    'pluginInventory/list',
    {},
    { signal: AbortSignal.timeout(WINDOW_BUDGETS.rosterMs) },
  ) as PluginInventoryRpcResult
  const invProblems = inventoryProblems(inventory, 'dsh-company-pack')
  if (invProblems.length > 0) fail('pluginInventory/list', invProblems.join('\n'))
  const entries: readonly { readonly fiberPhase?: unknown }[] = Array.isArray(inventory.entries) ? inventory.entries : []
  const activeCount = entries.filter(e => e.fiberPhase === 'active').length
  console.log(
    `window: PASS roster ${String(ALL_PRESETS.length)}/${String(ALL_PRESETS.length)}`
    + `（6 角色 + 5 support，零 broken；inventory ${String(activeCount)}/${String(entries.length)} active）`,
  )
} catch (error: unknown) {
  fail('roster 查询失败（token 交换/RPC）', error instanceof Error ? error.message : String(error))
}

// ③ 真页面：复用同一个 URL 跑 cdp-probe；失败现场（截图/body/verdict）由探针落进诊断区。
let tabsOpened = 0
let consoleProblems = 0
if (!noProbe) {
  const probeJson = join(DSH_HOME, 'tmp/window/probe.json')
  mkdirSync(dirname(probeJson), { recursive: true })
  const probe = spawn(
    process.execPath,
    ['--import', 'tsx/esm', join(ROOT, 'probes/browser-visual/cdp-probe.ts'), banner.url, '--json-out', probeJson],
    {
      cwd: ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  let probeOutput = ''
  const collect = (chunk: unknown): void => { probeOutput = `${probeOutput}${unknownText(chunk)}`.slice(-32_000) }
  probe.stdout.on('data', collect)
  probe.stderr.on('data', collect)
  const probeCode = await new Promise<number | string | null>((resolveCode) => {
    let settled = false
    const settle = (value: number | string | null): void => {
      if (!settled) { settled = true; clearTimeout(timer); resolveCode(value) }
    }
    const timer = setTimeout(() => { try { probe.kill('SIGKILL') } catch { /* 已退出 */ } settle('timeout') }, WINDOW_BUDGETS.probeMs)
    probe.on('error', (error: Error) => { settle(`error: ${error.message}`) })
    probe.on('close', (code: number | null) => { settle(code) })
  })
  if (probeCode !== 0) {
    let evidence: string | undefined
    try {
      const verdict = JSON.parse(readFileSync(probeJson, 'utf8')) as ProbeVerdictShape
      evidence = verdict.evidenceDir
    } catch { /* 探针未写出 verdict（超时/浏览器缺失） */ }
    fail(
      `真页面自检（cdp-probe exit ${String(probeCode)}）`,
      `${tail(probeOutput, 20)}\n${evidence === undefined ? '' : `证据目录：${evidence}`}`,
    )
  }
  const verdict = JSON.parse(readFileSync(probeJson, 'utf8')) as ProbeVerdictShape
  tabsOpened = Array.isArray(verdict.tabsOpened) ? verdict.tabsOpened.length : 0
  consoleProblems = Array.isArray(verdict.consoleProblems) ? verdict.consoleProblems.length : 0
  console.log(
    `window: PASS 真页面（品牌 · composer · ${String(tabsOpened)} 公司页签`
    + ` · console ${String(consoleProblems)} · error-ring 已装）`,
  )
} else {
  console.log('window: SKIP 真页面自检（--no-probe；roster 已过）')
}

// ④ 停写信号：workspace 落点不安全 / 公司数据停写时，页面可能仍然渲染——这类必须停交付。
syncDetachedOutput()
if (/落点不安全|公司数据已停写/.test(bootOutput)) {
  const writerPid = /另一个 writer 正在使用这个 home（pid (\d+)）/.exec(bootOutput)?.[1]
  const advice = writerPid === undefined
    ? ''
    : `另一个 writer pid=${writerPid} 仍占着 DSH_HOME 的 writer lease：`
      + `先停掉那个窗口（pnpm window --stop，或结束前台进程 / kill ${writerPid}），再重跑 pnpm window --detach。\n\n`
  fail('启动输出含 workspace 停写信号（落点不安全/公司数据已停写）', `${advice}${tail(bootOutput, 20)}`)
}

// ⑤ 交付：READY 之后不再转发子进程日志，保证 grep '^READY ' 永远只命中交付行。
//    状态文件 0600：含 token，只住 gitignored runtime（复用/--stop 靠它，勿提交/勿转发）。
if (child.pid === undefined) fail('company 子进程缺少 pid')
const childPid: number = child.pid
mkdirSync(dirname(STATE), { recursive: true })
const companyLedger = readCompanyLedger()
const dshPid = typeof companyLedger?.pid === 'number' ? companyLedger.pid : undefined
const windowRecord = {
  ...buildInstanceRecord({
    repoRoot: ROOT,
    pluginName: 'dsh-company-pack',
    profile: 'company',
    home: DSH_HOME,
    url: banner.url,
    pid: childPid,
    launchConfig,
  }),
  ...(dshPid === undefined ? {} : { dshPid }),
}
writeFileSync(STATE, `${JSON.stringify(windowRecord, null, 2)}\n`, { mode: 0o600 })
forwarding = false
if (detachMode) {
  for (const [signal, handler] of SIGNAL_HANDLERS) process.off(signal, handler)
  child.unref()
  console.log(
    `window: ready ${seconds(startedAt)}s（独立常驻 pid ${String(dshPid ?? childPid)}；`
    + `日志 ${DETACH_LOG}；停窗 = pnpm window --stop）`,
  )
  console.log(deliveryOutput(banner.url))
  process.exit(0)
}
console.log(`window: ready ${seconds(startedAt)}s（常驻中；停窗 = pnpm window --stop 或结束本后台任务）`)
console.log(deliveryOutput(banner.url))

child.on('close', (code: number | null) => {
  rmSync(STATE, { force: true })
  console.log(`window: 已停（exit ${String(code ?? 0)}）`)
  process.exit(typeof code === 'number' ? code : 0)
})
