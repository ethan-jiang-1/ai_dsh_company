#!/usr/bin/env node
// 状态：常驻
// 何时跑：安装/启动/workspace 解析/公司状态布局改动后；发布前
// 成本：~1-2 分钟 keyless（临时 home + 真 tarball 安装 + 两次 boot；不调模型）
// 用法：tsx checks/lanes/company-entry.entry.ts [--keep]
//
// 证明形状（v3 起；版本随 package.json）：
// - 干净 home：CLI 建 company profile → `dsh plugin --profile company add <tarball>` → roster 含 pack；
// - 从 workspace cwd 直接 `dsh --profile company`（无 launcher/profile patch）→ banner；
// - `<workspace>/.dsh-company/bundle.json` v3；kb/ 状态在场；根目录无 AGENTS.md/templates/kb；
// - 无 `.seed-consent`；stderr 无 `did not activate`/`skipping profile bundle`；
// - 同一 home 顺序第二个 workspace 可启动（不再拒绝第二盘），各写自己的 `.dsh-company/`。
// 不证明：浏览器首屏/CEO 会话（client-load 另测）、真模型、Desktop 壳、跨 OS。

import { spawn, spawnSync, type ChildProcess, type SpawnSyncReturns } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { createLaneRecorder, sleep } from './lib/lane-harness.ts'

interface BootHandle {
  child: ChildProcess
  output: () => string
}

const KEEP = process.argv.includes('--keep')
const CLI = join(ROOT, 'vendor/dsh/apps/cli/lib/bin.js')
const PACK_PKG = JSON.parse(readFileSync(join(ROOT, 'packages/company-pack/package.json'), 'utf8')) as {
  version: string
}
const PACK_VERSION = PACK_PKG.version
const TARBALL = join(ROOT, '_dist', `dsh-company-pack-${PACK_VERSION}.tgz`)
const { failures, check } = createLaneRecorder()

if (!existsSync(CLI)) {
  console.error(`company-entry-smoke: vendor CLI 未构建：${CLI}（先按 docs/guides/bootstrap 构建）`)
  process.exit(2)
}
if (!existsSync(TARBALL)) {
  console.error(`company-entry-smoke: 缺 ${TARBALL}；先跑 pnpm exec tsx tools/release/export-dist.ts（${PACK_VERSION}）`)
  process.exit(2)
}

const root = realpathSync(mkdtempSync(join(tmpdir(), 'company-entry-smoke-')))
const home = join(root, 'home')
const workspace = join(root, 'workspace-a')
const second = join(root, 'workspace-b')
const userHome = join(root, 'user')
const baseEnv: Record<string, string | undefined> = {
  ...process.env,
  HOME: userHome,
  DSH_HOME: home,
  DSH_COMPANY_BROWSER: 'off',
  DSH_COMPANY_HOME: '',
}
let activeChild: ChildProcess | undefined

function runDsh(args: string[], cwd = ROOT): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    env: baseEnv,
    encoding: 'utf8',
    timeout: 180_000,
  })
}

async function boot(workspaceDir: string): Promise<BootHandle> {
  const processChild = spawn(process.execPath, [CLI, '--profile', 'company', '--', '--port', '0', '--no-open'], {
    cwd: workspaceDir,
    env: { ...baseEnv, DSH_COMPANY_HOME: workspaceDir },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  activeChild = processChild
  let output = ''
  processChild.stdout.on('data', (chunk: string | Buffer) => { output += String(chunk) })
  processChild.stderr.on('data', (chunk: string | Buffer) => { output += String(chunk) })
  const deadline = Date.now() + 180_000
  while (Date.now() < deadline && !/dsh web:/.test(output) && processChild.exitCode === null) {
    await sleep(200)
  }
  return { child: processChild, output: () => output }
}

async function waitForExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return true
  return await new Promise<boolean>((resolve) => {
    const done = (exited: boolean): void => {
      clearTimeout(timer)
      child.off('exit', onExit)
      resolve(exited)
    }
    const onExit = (): void => { done(true) }
    const timer = setTimeout(() => { done(false) }, timeoutMs)
    child.once('exit', onExit)
    if (child.exitCode !== null || child.signalCode !== null) done(true)
  })
}

async function stop(handle: { child: ChildProcess } | undefined): Promise<void> {
  const child = handle?.child
  if (child?.pid === undefined) return
  try { process.kill(-child.pid, 'SIGTERM') } catch { /* gone */ }
  if (await waitForExit(child, 3000)) return
  try { process.kill(-child.pid, 'SIGKILL') } catch { /* gone */ }
  await waitForExit(child, 1000)
}

try {
  mkdirSync(userHome, { recursive: true })
  mkdirSync(workspace, { recursive: true })
  mkdirSync(second, { recursive: true })

  console.log('① profile + 真 tarball 安装')
  const created = runDsh(['--profile', 'company', '--from-default-profile', 'web', '--dump-default-config'])
  check('company profile 从 web template 建立', created.status === 0, created.stderr.slice(-300))
  const added = runDsh(['plugin', '--profile', 'company', 'add', `file:${TARBALL}`])
  check('plugin add exit 0', added.status === 0, added.stderr.slice(-300))
  check('roster 含 dsh-company-pack', (() => {
    try {
      const pkg = JSON.parse(readFileSync(join(home, 'profiles/company/package.json'), 'utf8')) as {
        dsh?: { profile?: { bundles?: unknown[] } }
      }
      return (pkg.dsh?.profile?.bundles ?? []).includes('dsh-company-pack')
    } catch { return false }
  })())
  check(
    '安装副本含 content/ 无 bin/',
    existsSync(join(home, 'profiles/company/node_modules/dsh-company-pack/content/AGENTS.md'))
      && !existsSync(join(home, 'profiles/company/node_modules/dsh-company-pack/bin')),
  )
  check(
    'profile patch 不写 registrar',
    !readFileSync(join(home, 'profiles/company/cordis.patch.yml'), 'utf8').includes('company-workspace-register'),
  )

  console.log('② 第一个 workspace：直接 dsh --profile company')
  let handle = await boot(workspace)
  let output = handle.output()
  check('banner 出现', /dsh web:/.test(output), output.slice(-600))
  check(
    'stderr 无 did not activate / skipping bundle',
    !/did not activate|skipping profile bundle/.test(output),
    output.slice(-300),
  )
  check('workspace 落 v3 bundle.json', (() => {
    try {
      const manifest = JSON.parse(readFileSync(join(workspace, '.dsh-company/bundle.json'), 'utf8')) as {
        v?: unknown
        id?: unknown
        pack?: { name?: unknown }
      }
      return manifest.v === 3 && typeof manifest.id === 'string' && manifest.pack?.name === 'dsh-company-pack'
    } catch { return false }
  })())
  check(
    '.dsh-company/kb 状态在场',
    existsSync(join(workspace, '.dsh-company/kb/company.md'))
      && existsSync(join(workspace, '.dsh-company/kb/org.md'))
      && existsSync(join(workspace, '.dsh-company/kb/owners.md')),
  )
  check(
    '根目录无 AGENTS.md/templates/kb',
    !existsSync(join(workspace, 'AGENTS.md'))
      && !existsSync(join(workspace, 'COMPANY.md'))
      && !existsSync(join(workspace, 'templates'))
      && !existsSync(join(workspace, 'kb')),
  )
  check('无 seed-consent', !existsSync(join(workspace, '.dsh-company/.seed-consent')))
  check('home 根无 bundle', !existsSync(join(home, 'bundle.json')))
  check('workspace 已登记进 DSH Workspace', (() => {
    try {
      const storage = JSON.parse(readFileSync(join(home, 'storages/workspace.json'), 'utf8')) as {
        tables?: { workspaces?: Record<string, { path?: unknown }> }
      }
      return Object.values(storage.tables?.workspaces ?? {}).some(row => String(row.path) === workspace)
    } catch { return false }
  })())
  await stop(handle)
  activeChild = undefined

  console.log('③ 同一 home 顺序第二个 workspace（不拒绝第二盘）')
  handle = await boot(second)
  output = handle.output()
  check('第二个 workspace banner 出现', /dsh web:/.test(output), output.slice(-600))
  check('第二个 workspace 落自己的 v3 身份', (() => {
    try {
      const manifest = JSON.parse(readFileSync(join(second, '.dsh-company/bundle.json'), 'utf8')) as {
        v?: unknown
        id?: unknown
      }
      return manifest.v === 3 && typeof manifest.id === 'string'
    } catch { return false }
  })())
  check('第二个 workspace 无拒绝文案', !/同一 home 已绑定|换项目请用新的/.test(output), output.slice(-300))
  await stop(handle)
  activeChild = undefined
} catch (error: unknown) {
  failures.push(String(error))
  console.error(`company-entry-smoke: ${String(error)}`)
} finally {
  if (activeChild !== undefined) await stop({ child: activeChild })
  if (!KEEP) rmSync(root, { recursive: true, force: true })
  else console.log(`company-entry-smoke: --keep 保留 ${root}`)
}

const summary = failures.length === 0
  ? '\ncompany-entry-smoke: ALL PASS'
  : `\ncompany-entry-smoke: ${String(failures.length)} FAILURE(S)\n  - ${failures.join('\n  - ')}`
console.log(summary)
process.exitCode = failures.length === 0 ? 0 : 1
