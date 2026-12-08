#!/usr/bin/env node
// 状态：常驻
// 何时跑：preset/browser 行、安装通道、DSH 版本窗口、roster 装配改动后；发布前手动跑 --channel all
// 成本：~2-4 分钟 keyless（每个 case 一次真装 + 一次 boot + 六角色 session/create）；global 需要网络
// 前置：已导出 `_dist/dsh-company-pack-<version>.tgz`；global 通道要求 PATH 里有真实 `dsh`；
//       --with-browser 会从 npm 安装两个 browser 包（仅 global；网络）
//
// 证明形状（唯一证明边界：这是“真实启动器通道”的 roster/会话面，不是浏览器 UI 交互）：
// - vendor：vendor built CLI + DSH_COMPANY_BROWSER=on（vendor 安装侧有 browser 两包）⇒ 六角色零 broken。
// - global-off：真实全局 dsh + DSH_COMPANY_BROWSER=off + 无 browser 两包 ⇒ 六角色零 broken、六会话可建。
//   —— 这是 2026-10-26 P0 的回归线：npm 发布的 DSH meta package 不含 browser 两包，
//      旧 pack 的五个角色会全部 broken；条件禁用后应绿。
// - global-auto：全局 dsh + 不设 flag + 无 browser 包 ⇒ 自动禁用，六角色零 broken。
// - global-auto-browser（--with-browser）：把两个 browser 包装进 profile ⇒ 自动启用，六角色零 broken。
// 不证明：浏览器页签交互、真模型、Windows/容器、registry 发布。

import { spawn, spawnSync, type ChildProcess, type SpawnSyncReturns } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { companyCookie, companyRpc } from '../../tools/lib/probe/probe-web.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { pnpmIsolationEnv } from '../../tools/lib/core/dev-install.ts'
import { plainNodeEnv } from '../../tools/drivers/release-process.ts'
import { COMPANY_SUPPORT_PRESET_IDS } from '../../tools/lib/company/company-roles.ts'

interface BootInstance {
  readonly child: ChildProcess
  base: string
  token: string
  readonly output: () => string
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function argValue(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(flag)
  const val = idx >= 0 ? process.argv[idx + 1] : undefined
  return val ?? fallback
}

const KEEP = process.argv.includes('--keep')
const CHANNEL = argValue('--channel', 'vendor')
const BROWSER = argValue('--browser', 'auto')
const WITH_BROWSER = process.argv.includes('--with-browser')
const pkgVersion = (JSON.parse(readFileSync(join(ROOT, 'packages/company-pack/package.json'), 'utf8')) as { version: string }).version
const PACK = argValue('--pack', join(ROOT, '_dist', `dsh-company-pack-${pkgVersion}.tgz`))
// 必须在仓库外：repo 根 node_modules 里有 vendor 的 browser 两包，profile 落在 repo 内时
// Node 的上行解析会把它们“变出来”，全局通道的缺包 bug 就被遮住了（2026-10-26 实测）。
const BASE = mkdtempSync(join(tmpdir(), 'dsh-channel-matrix-'))
const CLI = join(ROOT, 'vendor/dsh/apps/cli/lib/bin.js')
const ROLES = ['ceo', 'vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo']
// roster-consistency 钉 ROLES = 六公司角色；support preset 另列，不混进 ROLES
// （2026-11-10：stale `_dist` 缺 quality-loop 两档，六角色全绿也看不出来）。
const SUPPORT_PRESETS = COMPANY_SUPPORT_PRESET_IDS
const ALL_PRESETS = [...ROLES, ...SUPPORT_PRESETS]
const failures: string[] = []
const active = new Set<BootInstance>()

const check = (label: string, ok: boolean, detail = ''): void => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : `（${detail}）`}`)
  if (!ok) failures.push(label)
}
const stop = (item: BootInstance): Promise<void> => new Promise((done) => {
  active.delete(item)
  if (item.child.exitCode !== null) {
    done()
    return
  }
  item.child.once('exit', () => { done() })
  item.child.kill('SIGTERM')
  setTimeout(() => { item.child.kill('SIGKILL') }, 3000)
})
const stopAll = async (): Promise<void> => { await Promise.all([...active].map(item => stop(item))) }

/** A launcher channel: the executable and the args before `plugin` / the app args. */
function channelOf(name: string): { command: string; prefix: string[] } {
  if (name === 'global') return { command: 'dsh', prefix: [] }
  if (name === 'vendor') return { command: process.execPath, prefix: [CLI] }
  throw new Error(`unknown channel ${JSON.stringify(name)}`)
}

function envFor(_name: string, base: string, browser: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...plainNodeEnv(),
    HOME: join(base, 'user'),
    DSH_HOME: join(base, 'home'),
    DSH_COMPANY_HOME: join(base, 'company'),
    DSH_COMPANY_BOOTSTRAP: 'if-missing',
    ...pnpmIsolationEnv({ storeDir: join(base, 'store'), cacheDir: join(base, 'pnpm-cache'), npmCacheDir: join(base, 'npm-cache') }),
    COREPACK_ENABLE_NETWORK: '1',
  }
  // 继承的 dev 值会污染 auto/off；只有显式 on/off 才写回。
  delete env.DSH_COMPANY_BROWSER
  if (browser === 'on' || browser === 'off') env.DSH_COMPANY_BROWSER = browser
  // global dsh 的安装锚在全局包；HOME 仍用 lab，避免读用户 ~/.dsh（DSH_HOME 已覆盖，防御性）。
  env.PATH = `${dirname(process.execPath)}:${env.PATH ?? ''}`
  return env
}

function install(name: string, base: string, browser: string): SpawnSyncReturns<string> {
  const { command, prefix } = channelOf(name)
  return spawnSync(command, [
    ...prefix, 'plugin', '--profile', 'web', 'add', `file:${PACK}`, `--store-dir=${join(base, 'store')}`,
  ], { cwd: base, env: envFor(name, base, browser), encoding: 'utf8', timeout: 300_000 })
}

function installBrowser(name: string, base: string, browser: string): { result: SpawnSyncReturns<string>; version: string } {
  const { command, prefix } = channelOf(name)
  const version = spawnSync(command, [...prefix, '--version'], { env: envFor(name, base, browser), encoding: 'utf8' }).stdout.trim()
  if (!/^\d+\.\d+\.\d+/.test(version)) throw new Error(`cannot read ${name} dsh version: ${JSON.stringify(version)}`)
  const result = spawnSync(command, [
    ...prefix, 'plugin', '--profile', 'web', 'add',
    `@deepseek-ai/dsh-browser-use@${version}`,
    `@deepseek-ai/dsh-experimental-browser-use-playwright-mcp@${version}`,
    `--store-dir=${join(base, 'store')}`,
  ], { cwd: base, env: envFor(name, base, browser), encoding: 'utf8', timeout: 300_000 })
  return { result, version }
}

function boot(name: string, base: string, browser: string): Promise<BootInstance> {
  const { command, prefix } = channelOf(name)
  const child = spawn(command, [...prefix, '--profile', 'web', '--', '--port', '0', '--no-open'], {
    cwd: base, env: envFor(name, base, browser), stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  const item: BootInstance = { child, base: '', token: '', output: () => output }
  active.add(item)
  child.stdout.on('data', (chunk: Buffer | string) => { output += String(chunk) })
  child.stderr.on('data', (chunk: Buffer | string) => { output += String(chunk) })
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      active.delete(item)
      reject(new Error(`boot timeout\n${output.slice(-3000)}`))
    }, 90_000)
    const scan = (): void => {
      const match = /http:\/\/127\.0\.0\.1:(\d+)\/\?token=(\S+)/.exec(output)
      if (match?.[1] === undefined || match[2] === undefined) return
      clearTimeout(timer)
      item.base = `http://127.0.0.1:${match[1]}`
      item.token = match[2]
      resolve(item)
    }
    child.stdout.on('data', scan)
    child.stderr.on('data', scan)
    child.once('exit', (code) => {
      clearTimeout(timer)
      active.delete(item)
      reject(new Error(`boot exited ${String(code)}\n${output.slice(-3000)}`))
    })
  })
}

async function assertRoster(name: string, instance: BootInstance, base: string): Promise<void> {
  const cookie = await companyCookie({ fetch: globalThis.fetch, base: instance.base, token: instance.token })
  const rpc = companyRpc({ fetch: globalThis.fetch, base: instance.base, cookie, prefix: 'ch-', dumpBodyOnError: true })
  const list = (await rpc('agentPresets/list', {})) as {
    readonly presets?: ReadonlyArray<{ readonly id: string; readonly broken?: string }>
  }
  for (const id of ALL_PRESETS) {
    const preset = list.presets?.find(candidate => candidate.id === id)
    check(`${name} roster ${id}`, preset !== undefined, preset === undefined ? 'missing' : '')
    if (preset === undefined) continue
    check(`${name} ${id} not broken`, preset.broken === undefined || preset.broken === '', preset.broken ?? '')
  }
  for (const id of ROLES) {
    try {
      const created = (await rpc('session/create', { request: { cwd: join(base, 'company'), agentPreset: id } })) as {
        readonly agentPreset?: string
      } | undefined
      check(`${name} session ${id}`, created?.agentPreset === id, created?.agentPreset ?? 'no agentPreset')
    } catch (error: unknown) {
      check(`${name} session ${id}`, false, errorMessage(error).replace(/\n/g, ' | ').slice(0, 240))
    }
  }
}

async function runCase(name: string, channel: string, browser: string): Promise<void> {
  const base = join(BASE, name)
  rmSync(base, { recursive: true, force: true })
  mkdirSync(join(base, 'user'), { recursive: true })
  const installResult = install(channel, base, browser)
  check(`${name} install`, installResult.status === 0, installResult.stderr.slice(-300))
  if (installResult.status !== 0) return
  if (WITH_BROWSER && channel === 'global') {
    const { result, version } = installBrowser(channel, base, browser)
    check(`${name} browser packages ${version}`, result.status === 0, result.stderr.slice(-300))
    if (result.status !== 0) return
  }
  const instance = await boot(channel, base, browser)
  try {
    await assertRoster(name, instance, base)
  } finally {
    await stop(instance)
  }
}

try {
  if (!existsSync(PACK)) throw new Error(`缺 tarball：${PACK}（先 pnpm release --prepare 或 pnpm exec tsx tools/release/export-dist.ts）`)
  console.log(
    `channel-matrix-smoke：base=${BASE} pack=${PACK.split('/').pop()} channel=${CHANNEL} `
    + `browser=${BROWSER}${WITH_BROWSER ? ' +with-browser' : ''}`,
  )
  const channels = CHANNEL === 'all' ? ['vendor', 'global'] : [CHANNEL]
  for (const channel of channels) {
    console.log(`\n== ${channel} ==`)
    if (channel === 'global') {
      const version = spawnSync('dsh', ['--version'], { encoding: 'utf8' })
      check('global dsh present', version.status === 0, version.stdout.trim())
      if (version.status !== 0) continue
      if (BROWSER === 'auto') {
        await runCase('global-auto', 'global', 'auto')
        if (WITH_BROWSER) await runCase('global-auto-browser', 'global', 'auto')
      } else {
        await runCase(`global-${BROWSER}`, 'global', BROWSER)
        if (WITH_BROWSER) await runCase(`global-${BROWSER}-browser`, 'global', BROWSER)
      }
    } else {
      // vendor 安装侧有 browser 两包；auto 时默认开，保住全员 browser 覆盖（off 仍可显式测降级）。
      const vendorBrowser = BROWSER === 'auto' ? 'on' : BROWSER
      await runCase(`vendor-${vendorBrowser}`, 'vendor', vendorBrowser)
    }
  }
} catch (error: unknown) {
  console.error(`channel-matrix-smoke: ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
  failures.push('harness')
} finally {
  await stopAll()
  if (!KEEP) rmSync(BASE, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`\nchannel-matrix-smoke: ${String(failures.length)} FAIL`)
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exitCode = 1
} else {
  console.log('\nchannel-matrix-smoke: ALL PASS')
}
