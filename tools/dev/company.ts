#!/usr/bin/env node
// 状态：常驻（repo dev-only）
// 何时跑：维护者要在 dev workspace 起一个 `company` profile 看交付形态时。
// 用法：pnpm company [--link] [--install-only] [--diag] [--stop-home-holders] [--patch <overlay.yml>] [--port <n>] [--no-open]
//       [--home <DSH_HOME>] [--workspace <dir>]
// 端口缺省 = 3089（固定 origin；`DSH_WINDOW_PORT` 或 `--port` 可改），显式 --port 优先。
//
// 这**不是**启动入口，也不进 tarball：启动入口是 `dsh --profile company`。
// **默认走用户侧同形安装**：tsc + tsdown → npm pack + sanitizePackage → `dsh plugin --profile company add file:<tgz>`
// → exec dsh。`--link` = 旧的符号链接快速通道（改 presets/** 即刻生效，不验打包面）。
// 差异表与允许差异 = docs/guides/dev-product-parity.md；本文件只做：定位、pack/add、exec。
// 不建 profile 之外的写操作（缺 profile 时才用 web 模板初始化）、不写 profile patch、不问 workspace。
import { spawn, spawnSync, type SpawnSyncOptionsWithBufferEncoding } from 'node:child_process'
import { openCompanyLogStream } from '../lib/dev/company-log.ts'
import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import type { Readable } from 'node:stream'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildInstanceLaunchConfig,
  buildInstanceRecord,
  devInstanceLedgerPath,
  parseExplicitPort,
  parseFlagValue,
  resolveWorkspaceArg,
} from '../lib/core/dev-instance.ts'
import {
  devTarballName,
  ensureDefaultPort,
  migrationNotice,
  planDevStart,
  pnpmIsolationEnv,
  resolveDevMode,
  shouldReuseBuild,
  splitLauncherPatchArgs,
} from '../lib/core/dev-install.ts'
import { devBuildFingerprint, releasePipelineFingerprint } from '../lib/core/pack-source.ts'
import { writeClientBuildFingerprint } from '../lib/core/client-bundle.ts'
import { devHomeStatus } from '../lib/core/runtime-home.ts'
import { parseBanner } from '../lib/core/window-contract.ts'
import { redactTokenUrls } from '../lib/session/session-diagnose.ts'
import { isPortAvailable, stopHomeDshHolders } from '../drivers/dev-process.ts'
import { repackSanitizedTarball } from '../release/shipped-shape.ts'

interface PackManifestShape {
  readonly name: string
  readonly version: string
}

interface BuildStampShape {
  readonly tarball?: unknown
  readonly tarballSha?: unknown
}

const here = fileURLToPath(import.meta.url)
const root = resolve(dirname(here), '../..')
const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('用法：pnpm company [--link] [--install-only] [--rebuild] [--diag] [--stop-home-holders] '
    + `[--patch <overlay.yml>] [--port <n>] [--no-open] [--home <DSH_HOME>] [--workspace <dir>]

dev-only：默认 tsc + tsdown + npm pack → \`dsh plugin --profile company add file:<tgz>\` → exec dsh。
--link              = 符号链接快速通道（改 presets/** 即刻生效；不验打包面）。
--install-only      = 仅完成构建与安装到 company profile，不启动常驻 dsh 进程。
--rebuild           = 忽略构建缓存，强制重新构建打包（默认：源/vendor pin/lockfile 未变时复用上次 tarball）。
--diag              = 叠加 dev-diag.overlay.yml（dev-only 浏览器↔宿主黑匣子，不进产品包）。
--stop-home-holders = 启动前清理当前隔离 DSH_HOME 下残留的 dsh 持锁进程（绝不碰 ~/.dsh）。
--patch <overlay>   = 叠加 DSH launcher overlay（可重复，按当前目录转绝对路径后传给 dsh；如 --patch tools/dev/overlays/debug.overlay.yml）。
--port 缺省 = 3089（DSH_WINDOW_PORT 可改；0 = 交系统分配；URL 从启动横幅读），显式 --port 优先。
应用内安装/启动见 README 与 _dist 手册；本脚本不写 profile patch、不问 workspace。`)
  process.exit(0)
}
const mode = resolveDevMode(args)
const home = resolve(parseFlagValue(args, '--home') ?? process.env.DSH_HOME ?? join(root, 'runtime/harness-home'))
const homeCheck = devHomeStatus(home)
if (homeCheck.kind !== 'ok') {
  console.error(`company(dev): ${homeCheck.warning}（--home=${home}）`)
  process.exit(2)
}
const diagMode = args.includes('--diag')
const stopHoldersMode = args.includes('--stop-home-holders')
const workspace = resolveWorkspaceArg(args, join(root, 'company-workspace'), process.cwd())
if (!existsSync(workspace)) {
  console.error(`company(dev): workspace 不存在：${workspace}；先 pnpm bundle:init`)
  process.exit(2)
}
const cli = join(root, 'vendor/dsh/apps/cli/lib/bin.js')
if (!existsSync(cli)) {
  console.error('company(dev): vendor CLI 未构建；先跑 `pnpm run setup`（入口 = tools/dev/setup.ts）')
  process.exit(2)
}
const packDir = join(root, 'packages/company-pack')
const manifest = JSON.parse(readFileSync(join(packDir, 'package.json'), 'utf8')) as PackManifestShape
const profileDir = join(home, 'profiles', 'company')
const profileManifest = join(profileDir, 'package.json')
const profileExists = existsSync(profileManifest)
const currentDependency = profileExists
  ? (JSON.parse(readFileSync(profileManifest, 'utf8')) as { dependencies?: Record<string, string> }).dependencies?.[manifest.name]
  : undefined
const stateDir = join(home, 'tmp/dev-pack')
const rawPassthrough: string[] = []
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--home' || args[i] === '--workspace') { i += 1; continue }
  if (args[i]?.startsWith('--home=') || args[i]?.startsWith('--workspace=')) continue
  if (
    args[i] === '--link'
    || args[i] === '--rebuild'
    || args[i] === '--install-only'
    || args[i] === '--diag'
    || args[i] === '--stop-home-holders'
  ) {
    continue
  }
  const arg = args[i]
  if (arg !== undefined) rawPassthrough.push(arg)
}
// --patch 属于 DSH launcher 旗标，必须在 `--` 之前传入并按调用者目录解析为绝对路径（cwd 会切到 workspace）。
const { launcherArgs, passthrough } = splitLauncherPatchArgs(rawPassthrough, process.cwd())
const devDiagOverlay = join(root, 'tools/dev/overlays/dev-diag.overlay.yml')
if (diagMode && !launcherArgs.includes(devDiagOverlay)) {
  launcherArgs.push('--patch', devDiagOverlay)
}
const usesDevDiag = launcherArgs.some(arg => arg.endsWith('dev-diag.overlay.yml'))
const expectedLaunchConfig = buildInstanceLaunchConfig({
  mode,
  launcherArgs,
  workspace,
  passthroughArgs: passthrough,
  diag: diagMode,
})
const env: NodeJS.ProcessEnv = {
  ...process.env,
  ...pnpmIsolationEnv({
    storeDir: join(root, '.pnpm-store'),
    cacheDir: join(home, 'cache/pnpm'),
    npmCacheDir: join(home, 'cache/npm'),
    baseEnv: process.env,
  }),
  DSH_HOME: home,
  DSH_COMPANY_HOME: workspace,
}
const run = (argv: readonly string[], options: Partial<SpawnSyncOptionsWithBufferEncoding> = {}): void => {
  const [cmd, ...rest] = argv
  if (cmd === undefined) throw new Error('company(dev): empty command')
  const result = spawnSync(cmd, rest, { cwd: root, env, stdio: 'inherit', ...options })
  if (result.status !== 0) {
    console.error(`company(dev): 步骤失败（exit ${String(result.status)}）：${argv.join(' ')}`)
    process.exit(result.status ?? 1)
  }
}

// 缺 profile 才初始化（web 模板）；已有 profile 一律不动它的依赖/patch。
if (!profileExists) {
  console.log('company(dev): 缺 company profile；用 web 模板初始化（仅首次）')
  // 2026-11-17：此前 stdio:'ignore' 会吞掉 init 的 stderr——fresh clone 上咬过一次（exit 1 无从
  // 诊断，重试即绿、根因未复现）。改为捕获并在失败时回放：失败必须点名，成功路径依旧安静。
  // --home 指向尚未创建的目录时，子进程的 cwd 不存在 ⇒ spawn 直接失败（status null、stderr 空），
  // 表现为无从诊断的 exit null。home 是本次要建的东西，先建出来（2026-11-20 E2E 实证）。
  mkdirSync(home, { recursive: true })
  const init = spawnSync(
    process.execPath,
    [cli, '--profile', 'company', '--from-default-profile', 'web', '--dump-default-config'],
    { cwd: home, env, stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' },
  )
  if (init.status !== 0) {
    console.error(`company(dev): 步骤失败（exit ${String(init.status)}）：web 模板初始化 company profile（home = ${home}）；stderr ↓`)
    if (init.error !== undefined) console.error(`company(dev): 子进程未能启动：${init.error.message}`)
    if (init.stderr.trim() !== '') console.error(init.stderr.trim())
    process.exit(init.status ?? 1)
  }
}

const forceRebuild = args.includes('--rebuild')
const buildStampPath = join(stateDir, 'build-stamp.json')
const libIndex = join(packDir, 'lib/index.js')
const libClient = join(packDir, 'lib/client.js')
const readBuildStamp = (): BuildStampShape | undefined => {
  try {
    return JSON.parse(readFileSync(buildStampPath, 'utf8')) as BuildStampShape
  } catch {
    return undefined
  }
}
const vendorSha = (() => {
  const result = spawnSync('git', ['-C', join(root, 'vendor/dsh'), 'rev-parse', 'HEAD'], { encoding: 'utf8' })
  return result.status === 0 ? result.stdout.trim() : undefined
})()
const buildFingerprint = devBuildFingerprint(packDir, {
  vendorSha,
  lockfilePath: join(root, 'pnpm-lock.yaml'),
  pipelineFingerprint: releasePipelineFingerprint(root),
})

let tarballPath: string | undefined
if (mode === 'tarball') {
  mkdirSync(stateDir, { recursive: true })
  const stamp = readBuildStamp()
  const stampTarball = typeof stamp?.tarball === 'string' ? stamp.tarball : undefined
  const tarballPresent = stampTarball !== undefined && existsSync(stampTarball)
  let tarballShaMatches = false
  if (tarballPresent && typeof stamp?.tarballSha === 'string') {
    tarballShaMatches = createHash('sha256').update(readFileSync(stampTarball)).digest('hex') === stamp.tarballSha
  }
  const reuse = vendorSha !== undefined && shouldReuseBuild({
    stamp,
    fingerprint: buildFingerprint,
    version: manifest.version,
    tarballPresent,
    tarballShaMatches,
    libPresent: existsSync(libIndex) && existsSync(libClient),
    force: forceRebuild,
  })
  if (reuse && stampTarball !== undefined) {
    tarballPath = stampTarball
    console.log(`company(dev): 源未变，跳过构建打包（复用 ${tarballPath}）`)
  } else {
    if (forceRebuild) console.log('company(dev): --rebuild：强制重新构建打包')
    console.log('company(dev): 构建 + 打包（用户侧同形安装）')
    run([process.execPath, './node_modules/typescript/bin/tsc', '-b', 'packages/company-pack'])
    run([join(root, 'node_modules/.bin/tsdown')], { cwd: packDir })
    writeClientBuildFingerprint(root)
    const rawDir = join(stateDir, '.raw-pack')
    rmSync(rawDir, { recursive: true, force: true })
    mkdirSync(rawDir, { recursive: true })
    let sanitizedTarball: string
    try {
      const packed = spawnSync('npm', ['pack', '--pack-destination', rawDir, '--json'], {
        cwd: packDir,
        env: { ...env, npm_config_cache: join(home, 'cache/npm'), DSH_SANITIZED_PACK: '1' },
        encoding: 'utf8',
      })
      if (packed.status !== 0) {
        console.error(`company(dev): npm pack 失败：${packed.stderr.slice(-800)}`)
        process.exit(1)
      }
      const packedItems = JSON.parse(packed.stdout) as { filename: string }[]
      const packedName = packedItems[0]?.filename
      if (packedName === undefined) {
        console.error('company(dev): npm pack 未返回文件名')
        process.exit(1)
      }
      const rawPath = join(rawDir, packedName)
      const repacked = repackSanitizedTarball({
        rawTarball: rawPath,
        outDir: stateDir,
        shippedReadme: join(packDir, 'README.shipped.md'),
        npmCacheDir: join(home, 'cache/npm'),
        env,
      })
      sanitizedTarball = repacked.tarballPath
    } finally {
      rmSync(rawDir, { recursive: true, force: true })
    }
    const sha256 = createHash('sha256').update(readFileSync(sanitizedTarball)).digest('hex')
    tarballPath = join(stateDir, devTarballName({ name: manifest.name, version: manifest.version, sha256 }))
    if (sanitizedTarball !== tarballPath) renameSync(sanitizedTarball, tarballPath)
    writeFileSync(buildStampPath, `${JSON.stringify({
      schema: 1,
      version: manifest.version,
      fingerprint: buildFingerprint,
      tarball: tarballPath,
      tarballSha: sha256,
      vendorSha,
      builtAt: new Date().toISOString(),
    }, null, 2)}\n`)
  }
}

const plan = planDevStart({
  mode,
  version: manifest.version,
  profileExists: true,
  currentDependency,
  tarballPath,
  sourceDir: packDir,
})
const notice = migrationNotice({ mode, currentDependency })
if (notice !== undefined) console.log(`company(dev): ${notice}`)
const installStep = plan.steps.find(step => step.kind === 'install')
if (installStep !== undefined) {
  console.log(`company(dev): ${installStep.spec.startsWith('link:') ? 'link' : 'tarball'} 安装 → profile company`)
  run([process.execPath, cli, 'plugin', '--profile', 'company', 'add', installStep.spec])
} else {
  console.log(`company(dev): 安装副本已是最新（${plan.spec}）`)
}
// 清理必须在 add 之后：pnpm 换依赖时要读旧 tarball（profile package.json 的旧 spec），
// 先删旧文件会让 `plugin add` 以 ENOENT 失败（2026-11-02 实测：旧 abef80f4、新 5fe5f189）。
if (mode === 'tarball') {
  for (const name of readdirSync(stateDir)) {
    if (name.endsWith('.tgz') && join(stateDir, name) !== tarballPath) rmSync(join(stateDir, name), { force: true })
  }
}
if (stopHoldersMode) {
  const res = await stopHomeDshHolders({ home, excludePids: [process.pid] })
  if (!res.available) {
    console.warn(`company(dev): --stop-home-holders 降级（lsof 不可用：${res.error ?? 'unknown'}）`)
  }
}
if (usesDevDiag) {
  const diagSrc = join(root, 'tools/dev/dev-tab-diag')
  const diagTarget = join(profileDir, 'node_modules/@dsh-dev/tab-diag')
  mkdirSync(dirname(diagTarget), { recursive: true })
  let alreadyLinked = false
  try {
    alreadyLinked = lstatSync(diagTarget).isSymbolicLink() && resolve(dirname(diagTarget), readlinkSync(diagTarget)) === diagSrc
  } catch { /* missing */ }
  if (!alreadyLinked) {
    rmSync(diagTarget, { recursive: true, force: true })
    symlinkSync(diagSrc, diagTarget, 'dir')
  }
}
if (args.includes('--install-only')) {
  console.log('company(dev): --install-only 完成（company profile 已就绪）')
  process.exit(0)
}

// 缺省端口 3089（固定 origin）：显式 --port 优先，其次 DSH_WINDOW_PORT；坏值早报错。
// 放在 --install-only 退出与 --stop-home-holders 清理之后：不启动服务的路径不该被端口挡住。
let childArgs: string[]
try {
  childArgs = ensureDefaultPort(passthrough)
} catch (error) {
  console.error(`company(dev): ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
}
// 端口被占时早报错并提示换端口；--port 0 交系统分配，不做占用检查。
const requestedPort = parseExplicitPort(childArgs)
if (requestedPort !== undefined && requestedPort > 65535) {
  console.error(`company(dev): FAIL 端口 ${String(requestedPort)} 超出 1..65535`)
  process.exit(2)
}
const hostToCheck = parseFlagValue(passthrough, '--host') ?? '127.0.0.1'
let portAvailable = true
if (requestedPort !== undefined) {
  try {
    portAvailable = await isPortAvailable(requestedPort, hostToCheck)
  } catch (error) {
    console.error(`company(dev): FAIL 端口 ${String(requestedPort)} 预检失败：${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
}
if (!portAvailable) {
  console.error(
    `company(dev): FAIL 端口 ${String(requestedPort)} 已被占用——换一个：--port 0（系统分配）或 --port <n>；`
    + 'DSH_WINDOW_PORT 可改缺省端口。',
  )
  process.exit(1)
}
const launchConfig = requestedPort === undefined
  ? expectedLaunchConfig
  : { ...expectedLaunchConfig, explicitPort: requestedPort }

// 启动输出同时落盘：起窗崩溃时不再只剩终端（2026-11-03 R5-33）。
// 日志写 redact 后的文本（token URL 会被替换）；终端仍显示原文。
const logDir = join(root, 'runtime/web-logs')
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
// BUG-876：createWriteStream 异步建文件，不能立刻 chmodSync（ENOENT）——交给 mode: 0o600。
const { logPath, logStream } = openCompanyLogStream(logDir, stamp)
console.log(`company(dev): 启动日志 → ${logPath}（含运行输出，token 已脱敏；勿提交）`)
const child = spawn(process.execPath, [cli, '--profile', 'company', ...launcherArgs, '--', ...childArgs], {
  cwd: workspace,
  env,
  stdio: ['inherit', 'pipe', 'pipe'],
})
const ledgerPath = devInstanceLedgerPath(home, 'company')
let ledgerRecorded = false
let bannerBuffer = ''
const removeOwnLedger = (): void => {
  if (!ledgerRecorded || child.pid === undefined) return
  try {
    const existing = JSON.parse(readFileSync(ledgerPath, 'utf8')) as { pid?: unknown }
    if (existing.pid === child.pid) rmSync(ledgerPath, { force: true })
  } catch { /* 已清 */ }
}
// 包装进程被 SIGTERM（脚本/launcher 收摊）时把信号转给 dsh 子进程：否则子进程成孤儿，继续持
// writer lease，下一次启动只会看到「另一个 writer 正在使用这个 home」而静默停写（2026-11-20 实证）。
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => { try { child.kill(signal) } catch { /* 子进程已退出 */ } })
}
const logBuffers: { stdout: string; stderr: string } = { stdout: '', stderr: '' }
const flushLog = (stream: 'stdout' | 'stderr'): void => {
  const rest = logBuffers[stream]
  logBuffers[stream] = ''
  if (rest !== '') logStream.write(redactTokenUrls(rest))
}
const tee = (stream: Readable, target: NodeJS.WriteStream, streamName: 'stdout' | 'stderr'): void => {
  stream.on('data', (chunk: Buffer) => {
    target.write(chunk)
    const text = chunk.toString()
    // BUG-866: redact complete lines after buffering so a token URL split across chunks cannot leak.
    const combined = logBuffers[streamName] + text
    const lastNewline = combined.lastIndexOf('\n')
    if (lastNewline >= 0) {
      logStream.write(redactTokenUrls(combined.slice(0, lastNewline + 1)))
      logBuffers[streamName] = combined.slice(lastNewline + 1)
    } else {
      logBuffers[streamName] = combined
    }
    if (!ledgerRecorded && child.pid !== undefined) {
      bannerBuffer = `${bannerBuffer}${text}`.slice(-8_000)
      const banner = parseBanner(bannerBuffer)
      if (banner !== undefined) {
        ledgerRecorded = true
        mkdirSync(dirname(ledgerPath), { recursive: true })
        writeFileSync(ledgerPath, `${JSON.stringify(buildInstanceRecord({
          repoRoot: root,
          pluginName: manifest.name,
          profile: 'company',
          home,
          url: banner.url,
          pid: child.pid,
          launchConfig,
        }), null, 2)}\n`, { mode: 0o600 })
      }
    }
  })
  stream.on('end', () => { flushLog(streamName) })
}
tee(child.stdout, process.stdout, 'stdout')
tee(child.stderr, process.stderr, 'stderr')
child.on('error', (error: Error) => {
  console.error(`company(dev): 子进程启动失败：${error.message}`)
  flushLog('stdout')
  flushLog('stderr')
  removeOwnLedger()
  logStream.end()
  process.exit(1)
})
child.on('close', (code: number | null) => {
  flushLog('stdout')
  flushLog('stderr')
  removeOwnLedger()
  logStream.end()
  process.exit(code ?? 1)
})
