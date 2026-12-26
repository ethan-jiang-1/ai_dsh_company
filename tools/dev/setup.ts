#!/usr/bin/env node
// 状态：常驻
// 何时跑：fresh clone 首跑、vendor pin 变后、或 `pnpm company` 报 “vendor CLI 未构建” 时。
// 成本：全量首次分钟级（取决于机器）；`--types` 只编类型；`--step <name>` 单步排障；`--check` 秒级。
// 用法：pnpm exec tsx tools/dev/setup.ts [--check|--check-types|--types|--skip-install]
//       pnpm exec tsx tools/dev/setup.ts --step <install|types|vendor-runtime|native|web|pack>
//       （pnpm 有内置 `setup` 命令；带参数必须用 tsx 入口——pnpm 的 setup 会吞掉 --check）
//
// 这是 docs/guides/bootstrap.md 的机器入口：vendor host/client、native、web 与 pack 构建
// 一条命令补齐（vendor tsc 自动确保 >=6GB old-space 防默认 2GB 堆 OOM）。它不写 profile/patch，不改 vendor 源。
import { spawnSync, type SpawnSyncOptions } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeClientBuildFingerprint } from '../lib/core/client-bundle.ts'
import { lowerProcessPriority } from '../lib/core/cpu-budget.ts'
import { expectedSha } from '../lib/core/pin.ts'
import { findVendorArtifactIssues, formatVendorArtifactIssues } from '../lib/release/vendor-artifacts.ts'

const envSetupRoot = process.env.DSH_SETUP_ROOT
const root = envSetupRoot !== undefined && envSetupRoot !== ''
  ? resolve(envSetupRoot)
  : resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const vendor = join(root, 'vendor/dsh')
const pack = join(root, 'packages/company-pack')
const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(
    '用法：pnpm exec tsx tools/dev/setup.ts '
    + '[--check|--check-types|--types|--step <install|types|vendor-runtime|native|web|pack>] [--skip-install]',
  )
  process.exit(0)
}
// Node 版本前置（2026-12-14）：首跑在源码构建前失败，而不是在 vendor/native 构建中途。
// 版本下限唯一源 = 根 package.json engines.node；.nvmrc 只负责给 nvm/fnm 选版本。
// DSH_SETUP_ROOT 夹具（tests/checks/cli-entry-smoke）可能没有根 package.json：没有就不做版本判定。
const rootPackageJson = join(root, 'package.json')
if (existsSync(rootPackageJson)) {
  const enginesNode = (JSON.parse(readFileSync(rootPackageJson, 'utf8')) as { engines?: { node?: string } }).engines?.node
  const parseVersion = (text: string): [number, number, number] | null => {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(text)
    return match === null ? null : [Number(match[1]), Number(match[2]), Number(match[3])]
  }
  const compare = (left: readonly number[], right: readonly number[]): number =>
    (left[0] ?? 0) - (right[0] ?? 0)
    || (left[1] ?? 0) - (right[1] ?? 0)
    || (left[2] ?? 0) - (right[2] ?? 0)
  const current = parseVersion(process.versions.node)
  const alternatives = enginesNode === undefined ? null : enginesNode.split('||').map((raw) => {
    const match = /^\s*(>=|\^)?\s*(\d+\.\d+\.\d+)\s*$/.exec(raw)
    const floor = match === null ? null : parseVersion(match[2] ?? '')
    return match === null || floor === null ? null : { operator: match[1] ?? '', floor }
  })
  if (enginesNode !== undefined && (alternatives === null || alternatives.some(item => item === null) || current === null)) {
    console.error(`setup: 无法从 package.json engines.node（${enginesNode}）解析最低 Node 版本。`)
    process.exit(1)
  }
  const nodeSupported = alternatives === null || current === null
    ? true
    : alternatives.some(item => item !== null
      && compare(current, item.floor) >= 0
      && (item.operator !== '^' || current[0] === item.floor[0]))
  if (!nodeSupported) {
    console.error(`setup: Node ${process.versions.node} 不满足本仓 engines.node ${String(enginesNode)}。`)
    console.error(`       用 nvm/fnm use 读 .nvmrc（24），或安装满足 engines.node ${String(enginesNode)} 的 Node 后重试。`)
    process.exit(1)
  }
}

const checkOnly = args.includes('--check')
const checkTypesOnly = args.includes('--check-types')
const typesOnly = args.includes('--types')
const skipInstall = args.includes('--skip-install')
const stepIdx = args.indexOf('--step')
const stepOnly = stepIdx >= 0 ? args[stepIdx + 1] : undefined
const STEPS = new Set(['install', 'types', 'vendor-runtime', 'native', 'web', 'pack'])
if (stepIdx >= 0 && !STEPS.has(stepOnly ?? '')) {
  console.error(`setup: 未知 --step ${JSON.stringify(stepOnly)}；可选：${[...STEPS].join(' | ')}`)
  process.exit(2)
}

const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
const tsc = join(root, 'node_modules/typescript/bin/tsc')
const tsdown = join(root, 'node_modules/.bin/tsdown')
const vendorTsc = join(vendor, 'node_modules/typescript/bin/tsc')
const vendorTsdown = join(vendor, 'node_modules/.bin/tsdown')
const required: readonly [string, string][] = [
  ['vendor submodule', join(vendor, 'package.json')],
  ['root typeScript', tsc],
  ['root tsdown', tsdown],
  ['vendor deps', join(vendor, 'node_modules')],
  ['vendor typeScript', vendorTsc],
  ['vendor tsdown', vendorTsdown],
  ['vendor typert artifacts', join(vendor, 'packages/api/job-controller/lib/typert.remote-client.d.ts')],
  ['vendor CLI', join(vendor, 'apps/cli/lib/bin.js')],
  ['vendor market validator', join(vendor, 'packages/util/plugin-market-index/lib/index.js')],
  ['vendor web dist', join(vendor, 'apps/web/dist/index.html')],
  ['vendor client build record', join(vendor, '.dsh-build/client-build-environment.json')],
  ['pack host bundle', join(pack, 'lib/index.js')],
  ['pack client bundle', join(pack, 'lib/client.js')],
]

const typesRequired: readonly [string, string][] = [
  ['vendor submodule', join(vendor, 'package.json')],
  ['vendor deps', join(vendor, 'node_modules')],
  ['vendor typert artifacts', join(vendor, 'packages/api/job-controller/lib/typert.remote-client.d.ts')],
  ['vendor boot types', join(vendor, 'packages/boot/app-boot/lib/types/index.d.ts')],
  ['vendor cordis types', join(vendor, 'vendor/cordis/lib/types/index.d.ts')],
  ['vendor loader types', join(vendor, 'vendor/loader/lib/types/index.d.ts')],
  ['vendor ui-renderer types', join(vendor, 'packages/client/ui-renderer/lib/types/client/index.d.ts')],
  ['vendor ui-sidebar-right types', join(vendor, 'packages/client/ui-sidebar-right/lib/types/client/tab-registry.d.ts')],
  ['vendor client-runtime types', join(vendor, 'packages/test-support/client-runtime/lib/types/index.d.ts')],
]

function vendorTscEnv(): NodeJS.ProcessEnv {
  const current = process.env.NODE_OPTIONS ?? ''
  if (/--max-old-space-size=/.test(current)) return process.env
  return { ...process.env, NODE_OPTIONS: [current, '--max-old-space-size=6144'].filter(Boolean).join(' ') }
}

function run(label: string, command: string, argv: readonly string[] = [], options: SpawnSyncOptions = {}): void {
  console.log(`setup: ${label}`)
  const result = spawnSync(command, argv, { cwd: root, stdio: 'inherit', ...options })
  if (result.error !== undefined) {
    console.error(`setup: ${label} 启动失败：${result.error.message}`)
    process.exit(1)
  }
  if (result.status !== 0) {
    console.error(`setup: ${label} 退出 ${String(result.status)}；修好后重跑 pnpm exec tsx tools/dev/setup.ts`)
    process.exit(result.status ?? 1)
  }
}

function checkSentinels(entries: readonly [string, string][], okMessage: string | undefined, hint: string): void {
  const missing = entries.filter(([, filePath]) => !existsSync(filePath)).map(([label]) => label)
  if (missing.length > 0) {
    console.error(`setup: 缺 ${missing.join(' / ')}；${hint}`)
    process.exit(1)
  }
  if (okMessage !== undefined) console.log(okMessage)
}

function check(): void {
  const hint = '跑 pnpm exec tsx tools/dev/setup.ts --skip-install 补齐'
  checkSentinels(required, undefined, hint)
  const report = findVendorArtifactIssues(vendor)
  if (report.missing.length > 0) {
    const header = `setup: 缺 ${String(report.missing.length)} 项 vendor 工作区产物（已扫 ${String(report.pkgCount)} 包）；${hint}`
    console.error(`${header}\n${formatVendorArtifactIssues(report)}`)
    process.exit(1)
  }
  console.log(`setup: 产物齐全（vendor 全工作区 ${String(report.pkgCount)} 包 / ${String(report.checked)} 项产物 + CLI / web / pack）`)
}

function checkTypes(): void {
  checkSentinels(
    typesRequired,
    'setup: vendor 类型产物齐全',
    '跑 pnpm exec tsx tools/dev/setup.ts --types --skip-install 补齐',
  )
}

function install(): void {
  if (skipInstall) return
  if (!existsSync(join(root, 'node_modules/.pnpm'))) {
    run('root install', pnpm, ['install', '--frozen-lockfile'])
  }
  run('vendor install', pnpm, ['install', '--frozen-lockfile', '--ignore-scripts'], { cwd: vendor })
}

function types(): void {
  const env = vendorTscEnv()
  run('vendor types & typert', pnpm, ['run', 'typecheck'], { cwd: vendor, env })
}

function vendorClientCommitEnv(): NodeJS.ProcessEnv {
  if (process.env.DSH_CLIENT_COMMIT_HASH !== undefined && process.env.DSH_CLIENT_COMMIT_HASH.trim() !== '') {
    return {}
  }
  return existsSync(join(vendor, '.git')) ? {} : { DSH_CLIENT_COMMIT_HASH: expectedSha }
}

function vendorRuntime(): void {
  const env = { ...vendorTscEnv(), ...vendorClientCommitEnv(), DSH_CLIENT_TITLE: 'DSH 梦之队' }
  run('vendor build artifacts', pnpm, ['run', 'build:artifacts'], { cwd: vendor, env })
  if (process.platform === 'linux') {
    run('native system (linux full)', pnpm, ['exec', 'tsx', 'native/system/scripts/build.ts'], { cwd: vendor })
  }
}

function nativeSystem(): void {
  run('native system', pnpm, ['run', 'build:native-system'], { cwd: vendor })
}

function webFrontend(): void {
  run('web frontend', pnpm, ['run', 'build:web'], {
    cwd: vendor,
    env: { ...vendorTscEnv(), ...vendorClientCommitEnv(), DSH_CLIENT_TITLE: 'DSH 梦之队' },
  })
}

function packBuild(): void {
  run('pack types', process.execPath, [tsc, '-b', 'packages/company-pack'])
  run('pack runtime', tsdown, [], { cwd: pack })
  writeClientBuildFingerprint(root)
}

function build(): void {
  vendorRuntime()
  packBuild()
}

if (!checkOnly && !checkTypesOnly && !existsSync(join(vendor, 'package.json'))) {
  run('vendor submodule', 'git', ['submodule', 'update', '--init'])
}
if (checkOnly) {
  check()
} else if (checkTypesOnly) {
  checkTypes()
} else if (stepOnly !== undefined) {
  lowerProcessPriority()
  if (stepOnly === 'install') install()
  else if (stepOnly === 'types') types()
  else if (stepOnly === 'vendor-runtime') vendorRuntime()
  else if (stepOnly === 'native') nativeSystem()
  else if (stepOnly === 'web') webFrontend()
  else if (stepOnly === 'pack') packBuild()
} else {
  lowerProcessPriority()
  install()
  if (typesOnly) types()
  else build()
}
