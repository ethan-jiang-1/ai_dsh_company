#!/usr/bin/env node
// 状态：常驻
// release.ts — 发布预检 / 版本 bump / 构建导出 / 全套验收 / manifest（FAQ 24 §7 的仓库内化）。
//
// 设计边界（不替代 runbook）：
// - 不 commit、不 push、不 npm publish；只把“可交付字节”和“跑过什么”记进 `_dist/release-manifest.json`。
// - `--check` 需要 `_dist` 已存在（先 `--prepare`）；源码面版本/CHANGELOG 门禁另有 `release-ready`。
// - `--prepare`/`--verify` 会改 tracked 的 `_dist/安装手册.md`，所以默认允许工作树有发布产物改动；
//   `--bump` 要求工作树干净（避免把无关改动卷进版本提交）。
//
// 用法：
//   pnpm release --bump patch|minor|major
//   pnpm release --prepare [--allow-dirty]
//   pnpm release --verify [--allow-dirty] [--with-key]
//   pnpm release --check [--allow-dirty]
//   pnpm release --all [--allow-dirty] [--with-key]
import { spawnSync, type SpawnSyncOptionsWithStringEncoding } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { exitOnUnknownFlags } from '../drivers/cli-args.ts'
import { writeClientBuildFingerprint } from '../lib/core/client-bundle.ts'
import { releasePipelineFingerprint, sourceFingerprint } from '../lib/core/pack-source.ts'
import { expectedTag } from '../lib/core/pin.ts'
import { unknownText } from '../lib/core/window-contract.ts'
import { docsOnlyOutputProblem } from '../lib/release/docs-only.ts'
import { updateStagedMarketIndex } from '../lib/release/market-index.ts'
import {
  REQUIRED_RELEASE_CHECKS,
  REQUIRED_RELEASE_SMOKES,
  artifactAlignmentProblems,
  manualProductProblem,
  readinessProblems,
  sameTreeShas,
} from '../lib/release/readiness.ts'

interface PackPkgShape {
  version: string
  readonly dsh?: { readonly compatibility?: unknown }
  [key: string]: unknown
}

interface ReleaseManifestShape {
  schema?: number
  version?: string
  gitSha?: string
  generatedAt?: string
  dirty?: boolean
  sourceFingerprint?: string
  pipelineFingerprint?: string
  vendor?: {
    head?: string
    dirty?: boolean
    cli?: { file?: string; sha256?: string; mtime?: string }
  }
  artifact?: ArtifactMeta
  checks?: Record<string, string>
}

interface ArtifactMeta {
  readonly file: string
  readonly sha256: string
  readonly entries: number
  readonly manual: string
  readonly manualSha256: string
}

const PACK = join(ROOT, 'packages/company-pack')
const DIST = join(ROOT, '_dist')
const MANIFEST = join(DIST, 'release-manifest.json')
const VENDOR = join(ROOT, 'vendor/dsh')
const VENDOR_CLI = join(VENDOR, 'apps/cli/lib/bin.js')
const args = process.argv.slice(2)
const has = (flag: string): boolean => args.includes(flag)
const valueOf = (flag: string): string | undefined => {
  const index = args.indexOf(flag)
  return index === -1 ? undefined : args[index + 1]
}
const allowDirty = has('--allow-dirty')
const allowStaleManifest = has('--allow-stale-manifest')
const allowPrePublishIndex = has('--allow-pre-publish-index')

if (has('--help') || has('-h')) {
  console.log(`用法：
  pnpm release --bump patch|minor|major
  pnpm release --prepare [--force]
  pnpm release --verify [--with-key] [--allow-stale-manifest]
  pnpm release --check [--allow-dirty] [--allow-pre-publish-index]
  pnpm release --stamp
  pnpm release --all [--with-key]`)
  process.exit(0)
}

// BUG-1144：全脚本 flag 白名单——未知/拼错 flag 一律 exit 2（不再静默落到 check）。
exitOnUnknownFlags(args, {
  label: 'release',
  booleanFlags: [
    '--all', '--prepare', '--verify', '--stamp', '--check', '--help', '-h', '--force',
    '--allow-dirty', '--allow-stale-manifest', '--allow-pre-publish-index', '--with-key',
  ],
  valueFlags: ['--bump'],
})

/**
 * manifest 记录的 commit 与当前 HEAD 是否同树（squash / amend message 不改内容）。
 * 只改提交信息不该让已通过的 --verify 白跑。
 */
function sameTreeSince(sha: string): boolean {
  try {
    return sameTreeShas(
      capture('git', ['rev-parse', `${sha}^{tree}`]).trim(),
      capture('git', ['rev-parse', 'HEAD^{tree}']).trim(),
    )
  } catch {
    return false
  }
}

/** manifest 的 commit 与 HEAD 的差异是否可接受：同树，或 docs-only（旧的放行判据）。 */
function commitDeltaProblem(sha: string): string | undefined {
  return sameTreeSince(sha) ? undefined : docsOnlyProblemSince(sha)
}

function fail(message: string): never {
  console.error(`release: ${message}`)
  process.exit(1)
}

function capture(
  command: string,
  argv: readonly string[],
  options: Partial<SpawnSyncOptionsWithStringEncoding> = {},
): string {
  const result = spawnSync(command, argv, { cwd: ROOT, encoding: 'utf8', ...options })
  if (result.status !== 0) {
    throw new Error(`${command} ${argv.join(' ')} 失败：${result.stderr.trim() || result.stdout.trim()}`)
  }
  return result.stdout
}

function run(command: string, argv: readonly string[], options: Parameters<typeof spawnSync>[2] = {}): void {
  console.log(`$ ${command} ${argv.join(' ')}`)
  const result = spawnSync(command, argv, { cwd: ROOT, stdio: 'inherit', ...options })
  if (result.status !== 0) throw new Error(`${command} ${argv.join(' ')} 退出 ${String(result.status)}`)
}

function pack(): PackPkgShape {
  return JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8')) as PackPkgShape
}

function sha256(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

// `--check`/`--verify`/`--stamp` 的下一步提示：三个调用点都在 artifactCheck() 之后，
// 同版 tgz 必然在盘；正确动作是“提交 → bump → 填 CHANGELOG → prepare/verify”。
function repackHint(): string {
  return '提交当前改动 → `pnpm release --bump patch` → 填 CHANGELOG → `--prepare/--verify`（确要覆写同版用 `--prepare --force`）'
}

// vendor 是 release-smoke 的运行时前置，但它的构建物是 gitignored（不在 clean clone 里）。
// 只记录 pack 源指纹无法回答“这次 7 项 pass 用的是哪次 vendor build”——把 HEAD、CLI 哈希和
// mtime 写进 manifest；--check 对不上即红。mtime 不是源码指纹，但能让“重建过/没重建”可见。
function vendorInfo() {
  const head = capture('git', ['-C', VENDOR, 'rev-parse', 'HEAD']).trim()
  const dirty = capture('git', ['-C', VENDOR, 'status', '--porcelain']).trim() !== ''
  if (!existsSync(VENDOR_CLI)) {
    fail('缺 vendor CLI（vendor/dsh/apps/cli/lib/bin.js）；先跑 `pnpm run setup`，否则 release-smoke 用的是旧/无产物')
  }
  return {
    head,
    dirty,
    cli: {
      file: 'apps/cli/lib/bin.js',
      sha256: sha256(VENDOR_CLI),
      mtime: statSync(VENDOR_CLI).mtime.toISOString(),
    },
  }
}

function assertVendor(manifest: ReleaseManifestShape) {
  const current = vendorInfo()
  const recorded = manifest.vendor
  if (recorded?.head === undefined || recorded.cli?.sha256 === undefined) {
    fail('manifest 缺 vendor build 指纹（vendor.head / vendor.cli.sha256）；重跑 --prepare 再 --verify')
  }
  if (recorded.head !== current.head) {
    fail(`manifest vendor HEAD ${recorded.head} ≠ 当前 ${current.head}；vendor 变了，重跑 --prepare/--verify`)
  }
  if (recorded.dirty !== current.dirty) {
    fail(`manifest vendor dirty=${String(recorded.dirty)} ≠ 当前 dirty=${String(current.dirty)}；先还原 vendor 工作树`)
  }
  if (recorded.cli.sha256 !== current.cli.sha256) {
    fail(`manifest vendor CLI sha ${recorded.cli.sha256} ≠ 当前 ${current.cli.sha256}；重建过 vendor，重跑 --prepare/--verify`)
  }
  return current
}

// 发布物的源指纹：tarball 里的包内容（构建产物 lib/ 除外，由 --prepare 的 build 负责）。
// 实现与 dev 启动器的构建缓存共用单一 owner = tools/lib/core/pack-source.ts。

function readManifest(): ReleaseManifestShape {
  if (!existsSync(MANIFEST)) fail('缺 release-manifest.json；先 --prepare/--verify')
  return JSON.parse(readFileSync(MANIFEST, 'utf8')) as ReleaseManifestShape
}

function entryCount(filePath: string): number {
  const result = spawnSync('tar', ['-tzf', filePath], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`tar -tzf ${filePath} 失败`)
  return result.stdout.split('\n').filter(Boolean).length
}

function sourceCheck(allowDirtyTree = allowDirty): void {
  const errors: string[] = []
  const manifest = pack()
  const version = manifest.version
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    errors.push(`package.json version 非法：${JSON.stringify(version)}`)
  }
  const changelogPath = join(ROOT, 'CHANGELOG.md')
  if (!existsSync(changelogPath)) errors.push('缺 CHANGELOG.md')
  else {
    const text = readFileSync(changelogPath, 'utf8')
    const headings = [...text.matchAll(/^##\s+(\d+\.\d+\.\d+)\s+—\s+(\d{4}-\d{2}-\d{2})\s*$/gm)]
    const top = headings[0]
    if (top?.[1] !== version) errors.push(`CHANGELOG.md 顶部是 ${top?.[1] ?? '无'}，package 是 ${version}`)
    else {
      const next = headings[1]
      const body = text.slice(top.index + top[0].length, next?.index ?? text.length)
      if (!body.split('\n').some(line => /^\s*-\s+\S+/.test(line) && !/\b(TODO|TBD)\b/i.test(line))) {
        errors.push(`CHANGELOG.md 的 ${version} 条目没有实际变化（TODO/空不算）`)
      }
    }
  }
  if (manifest.dsh?.compatibility !== undefined) {
    errors.push('package.json 仍携带 dsh.compatibility（应在 tools/lib/core/compat-tags.json）')
  }
  for (const rel of ['locale/en.json', 'locale/zh.json', 'icon.svg']) {
    if (!existsSync(join(PACK, rel))) errors.push(`package 缺 ${rel}`)
  }
  const compat = JSON.parse(readFileSync(join(ROOT, 'tools/lib/core/compat-tags.json'), 'utf8')) as {
    dshReleases?: unknown
  }
  if (!Array.isArray(compat.dshReleases) || !compat.dshReleases.includes(expectedTag)) {
    errors.push(`compat-tags 缺当前 pin ${expectedTag}`)
  }
  const dirty = capture('git', ['status', '--porcelain']).trim()
  if (dirty !== '' && !allowDirtyTree) {
    errors.push(`工作树不干净（${String(dirty.split('\n').length)} 项）；先 commit，或显式 --allow-dirty`)
  }
  if (errors.length > 0) fail(errors.join('\n  '))
  console.log(`release: 源码面通过（${version}；pin ${expectedTag}；dirty=${String(dirty !== '')}）`)
}

function artifactCheck(): ArtifactMeta {
  const version = pack().version
  const tgz = join(DIST, `dsh-company-pack-${version}.tgz`)
  const sidecar = `${tgz}.sha256`
  const manual = join(DIST, '安装手册.md')
  const errors: string[] = []
  if (!existsSync(tgz)) errors.push(`缺 ${tgz}；先 --prepare`)
  if (!existsSync(sidecar)) errors.push(`缺 ${sidecar}`)
  if (!existsSync(manual)) errors.push(`缺 ${manual}`)
  if (errors.length > 0) fail(errors.join('\n  '))
  const actual = sha256(tgz)
  const expected = readFileSync(sidecar, 'utf8').trim().split(/\s+/)[0]
  if (actual !== expected) errors.push(`tgz sha256 ${actual} ≠ sidecar ${unknownText(expected)}`)
  const text = readFileSync(manual, 'utf8')
  const manualVersion = /\|\s*版本\s*\|\s*([^|]+?)\s*\|/.exec(text)?.[1]?.trim()
  if (manualVersion !== version) errors.push(`手册版本 ${String(manualVersion)} ≠ package ${version}`)
  const sidecarName = `dsh-company-pack-${version}.tgz.sha256`
  if (!text.includes(sidecarName)) errors.push(`手册缺少校验旁文件指针 ${sidecarName}`)
  // BUG-280：手册是**生成物**，必须逐字节等于当前模板用同一批字段渲染的结果（手改/旧模板都红）。
  const productProblem = manualProductProblem({ manual: text, version, expectedTag })
  if (productProblem !== undefined) errors.push(`${productProblem}——重跑 --prepare（手册不手改）`)
  if (errors.length > 0) fail(errors.join('\n  '))
  return {
    file: `dsh-company-pack-${version}.tgz`,
    sha256: actual,
    entries: entryCount(tgz),
    manual: '安装手册.md',
    manualSha256: sha256(manual),
  }
}

function bump(kind: string | undefined): void {
  if (kind === undefined || !['patch', 'minor', 'major'].includes(kind)) fail('--bump 需要 patch|minor|major')
  const dirty = capture('git', ['status', '--porcelain']).trim()
  if (dirty !== '') fail('--bump 要求工作树干净（先提交当前改动）')
  const manifest = pack()
  const [major = 0, minor = 0, patch = 0] = manifest.version.split('.').map(Number)
  const next = kind === 'major'
    ? `${String(major + 1)}.0.0`
    : kind === 'minor'
      ? `${String(major)}.${String(minor + 1)}.0`
      : `${String(major)}.${String(minor)}.${String(patch + 1)}`
  manifest.version = next
  writeFileSync(join(PACK, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  // 发布日期按部署时区（Asia/Shanghai）落，避免 UTC 跨日把 10-26 写成 10-25。
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const changelogPath = join(ROOT, 'CHANGELOG.md')
  const changelog = readFileSync(changelogPath, 'utf8')
  if (!new RegExp(`^##\\s+${next.replaceAll('.', '\\.')}\\s+—`, 'm').test(changelog)) {
    const entry = `## ${next} — ${today}\n\n### Changed\n\n- TODO: 填写本版用户可见变化（删除本行前不要 prepare）\n\n`
    const index = changelog.search(/^##\s/m)
    const nextChangelog = index === -1
      ? `${changelog.trimEnd()}\n\n${entry}`
      : `${changelog.slice(0, index)}${entry}${changelog.slice(index)}`
    writeFileSync(changelogPath, nextChangelog)
  }
  // 版本唯一家 = package.json + CHANGELOG；release.md 不再复制版本号。
  // 仓库根 market-index.json 与 staged 哨兵、package-catalog 生成物同一步联动，避免 bump 后漏更新。
  run(process.execPath, ['--import', 'tsx/esm', 'tools/release/market-index.ts', '--prepare'])
  const stagedPath = join(ROOT, 'market-index.staged.json')
  if (existsSync(stagedPath)) {
    const currentStaged: unknown = JSON.parse(readFileSync(stagedPath, 'utf8'))
    writeFileSync(stagedPath, `${JSON.stringify(updateStagedMarketIndex(currentStaged, { version: next, since: today }), null, 2)}\n`)
  }
  run(process.execPath, ['--import', 'tsx/esm', 'tools/repo/gen-catalog.ts', '--write'])
  console.log(`release: ${manifest.version} 就位；填 CHANGELOG.md 的 ${next} 条目后跑 --prepare`)
}

function build(): void {
  run(process.execPath, ['./node_modules/typescript/bin/tsc', '-b', 'packages/company-pack'])
  run(join(ROOT, 'node_modules/.bin/tsdown'), [], { cwd: PACK })
  run(process.execPath, ['--import', 'tsx/esm', 'tools/release/export-dist.ts'])
  // 与 tools/dev/build-client.ts 对齐：prepare 产出的 lib/ 同步刷新客户端指纹，避免后续 --verify 卡在 client-load-smoke。
  writeClientBuildFingerprint(ROOT)
}

/**
 * docs-only 收尾路径的判据（唯一家 = lib/release/docs-only.ts）：只改备忘/文档，不改 pack 源、管线、产物。
 * rename/copy 的两侧路径都参与判断；`_dist/安装手册.md` 是生成物，不在集合内（BUG-280/281）。
 */
function docsOnlyProblemSince(sha: string): string | undefined {
  let output: string
  try {
    output = capture('git', ['diff', '--name-status', '-z', '--find-renames', `${sha}..HEAD`])
  } catch {
    return '读不到 git diff（拒绝当 docs-only）'
  }
  return docsOnlyOutputProblem(output)
}

/** stamp/check 共用的就绪判据（BUG-282：两入口同一份结论）。 */
function sharedReadinessProblems(manifest: ReleaseManifestShape, artifact: ArtifactMeta): string[] {
  return readinessProblems({
    manifest,
    version: pack().version,
    sourceFingerprint: sourceFingerprint(PACK),
    pipelineFingerprint: releasePipelineFingerprint(ROOT),
    artifactSha256: artifact.sha256,
  })
}

function worktreeDirtyForManifest(): string {
  return capture('git', ['-c', 'core.quotePath=false', 'status', '--porcelain'])
    .trim()
    .split('\n')
    .filter(line => line !== '' && !line.endsWith(' _dist/安装手册.md'))
    .join('\n')
}

function writeManifest(checks: Record<string, string>): ReleaseManifestShape {
  const version = pack().version
  const artifact = artifactCheck()
  const manifest: ReleaseManifestShape = {
    schema: 1,
    version,
    gitSha: capture('git', ['rev-parse', 'HEAD']).trim(),
    generatedAt: new Date().toISOString(),
    dirty: worktreeDirtyForManifest() !== '',
    sourceFingerprint: sourceFingerprint(PACK),
    pipelineFingerprint: releasePipelineFingerprint(ROOT),
    vendor: vendorInfo(),
    artifact,
    checks,
  }
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`release: manifest → ${MANIFEST}`)
  return manifest
}

function prepare(): void {
  sourceCheck(true)
  const version = pack().version
  const existing = join(DIST, `dsh-company-pack-${version}.tgz`)
  if (existsSync(existing) && !has('--force')) {
    fail(`已存在 ${version} 的 tgz；发布物已落盘。改内容先 bump；确要重打加 --force`)
  }
  build()
  run(process.execPath, ['--import', 'tsx/esm', 'tools/release/market-index.ts', '--prepare'])
  artifactCheck()
  writeManifest({ verify: 'not-run', test: 'not-run' })
  console.log('release: prepare 完成；下一步 --verify')
}

function verify(): void {
  sourceCheck(true)
  const artifact = artifactCheck()
  const prepared = readManifest()
  // 第三份手写比较的退场（盲审 S1）：身份判据唯一家 = lib/release/readiness.ts。
  const alignment = artifactAlignmentProblems({
    manifest: prepared,
    version: pack().version,
    sourceFingerprint: sourceFingerprint(PACK),
    pipelineFingerprint: releasePipelineFingerprint(ROOT),
    artifactSha256: artifact.sha256,
  })
  if (alignment.length > 0) fail(`${alignment.join('\n  ')}\n  提示：${repackHint()}`)
  if (!allowStaleManifest && prepared.gitSha !== capture('git', ['rev-parse', 'HEAD']).trim()
    && !sameTreeSince(prepared.gitSha ?? '')) {
    fail('manifest 不是当前 HEAD 的 --prepare 产物；先重跑 --prepare（同树 commit / test/docs 改动可显式 --allow-stale-manifest）')
  }
  const commands: readonly [string, readonly [string, readonly string[], boolean]][] = [
    // 便宜的门先跑：READY 必须蕴含 pre-push / CI 的硬门禁（typecheck/lint/dup/test:checks 也在内），
    // 不能等 6 分钟覆盖率全量跑完才发现 lint 红。
    ['verify', ['pnpm', ['verify'], false]],
    ['typecheck', ['pnpm', ['typecheck'], false]],
    ['lint', ['pnpm', ['lint'], false]],
    ['dup', ['pnpm', ['dup'], false]],
    ['test:checks', ['pnpm', ['test:checks'], false]],
    // BUG-406：覆盖率棘轮下沉至发布前验收与每周 CI，不再塞进 pre-push 热路径；
    // coverage:ratchet 本身执行全量 vitest + 覆盖率基线比对（同 HEAD 干净树自动复用缓存）。
    ['test', ['pnpm', ['coverage:ratchet'], false]],
    ['release-smoke', [process.execPath, ['--import', 'tsx/esm', 'checks/lanes/release.entry.ts', '--tarball',
      join(DIST, artifact.file), '--expect-sha', artifact.sha256], true]],
    // preset-smoke 需要独占 dev home；company-entry/client-load 会起 Web server，释放有竞态（BUG-667），
    // 必须先把 preset 跑完（与 setup-linux 的真入口顺序一致）。
    ['preset-smoke', [process.execPath, ['--import', 'tsx/esm', 'checks/lanes/preset.entry.ts'], true]],
    ['company-entry-smoke', [process.execPath, ['--import', 'tsx/esm', 'checks/lanes/company-entry.entry.ts'], true]],
    ['client-load-smoke', [process.execPath, ['--import', 'tsx/esm', 'checks/lanes/client-load.entry.ts'], true]],
    ['replay-smoke', [process.execPath, ['--import', 'tsx/esm', 'checks/lanes/replay.e2e.ts'], true]],
    // 源码面 smoke：import src/**.ts，plain node 的 strip-only 不支持参数属性等 TS-only 语法；
    // 用仓库源码面 loader（tsx）跑，别让一条静默红冒充发布验收。
    ['present-catalog-smoke', [process.execPath, ['--import', 'tsx/esm', 'checks/lanes/present-catalog.e2e.ts'], false]],
  ]
  // 门禁清单唯一源 = REQUIRED_RELEASE_*（readiness）；命令表必须逐项覆盖，防「加了要求没加命令」的静默漂移。
  const requiredCommandNames: readonly string[] = [...REQUIRED_RELEASE_CHECKS, ...REQUIRED_RELEASE_SMOKES]
  const commandNames = new Set(commands.map(([name]) => name))
  const missingCommands = requiredCommandNames.filter(name => !commandNames.has(name))
  if (missingCommands.length > 0) {
    fail(`release --verify 命令表缺硬门禁：${missingCommands.join(', ')}（唯一清单 = REQUIRED_RELEASE_CHECKS / REQUIRED_RELEASE_SMOKES）`)
  }
  const checks: Record<string, string> = {}
  for (const [name, [command, argv, needsEnv]] of commands) {
    console.log(`\n── ${name} ──`)
    try {
      if (needsEnv) run('bash', ['-c', 'source tools/dev/env.sh && exec "$@"', '--', command, ...argv])
      else run(command, argv)
      checks[name] = 'pass'
    } catch (error: unknown) {
      checks[name] = 'fail'
      writeManifest(checks)
      fail(`${name} 失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  writeManifest(checks)
  console.log('release: verify 全绿；提交后跑 --check')
}

function stamp(): void {
  sourceCheck()
  const artifact = artifactCheck()
  const manifest = readManifest()
  assertVendor(manifest)
  const problems = sharedReadinessProblems(manifest, artifact)
  if (problems.length > 0) fail(problems.join('\n  '))
  const head = capture('git', ['rev-parse', 'HEAD']).trim()
  if (manifest.gitSha !== head) {
    const problem = commitDeltaProblem(manifest.gitSha ?? '')
    if (problem !== undefined) fail(`manifest gitSha 与当前 HEAD 之间不是同树或 docs-only（${problem}）；先 --prepare/--verify`)
  }
  manifest.gitSha = head
  // BUG-1144：stamp 写真实工作树 dirty（不再无条件 false，否则 readiness 的脏树守卫被绕过）。
  manifest.dirty = worktreeDirtyForManifest() !== ''
  manifest.generatedAt = new Date().toISOString()
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(
    `release: stamp ${unknownText(manifest.version)} @ ${manifest.gitSha.slice(0, 8)}（不改产物，只把 manifest 钉到当前 HEAD）`,
  )
}

function check(allowDirtyTree = allowDirty): void {
  sourceCheck(allowDirtyTree)
  const artifact = artifactCheck()
  const manifest = readManifest()
  assertVendor(manifest)
  const problems = sharedReadinessProblems(manifest, artifact)
  if (problems.length > 0) fail(`${problems.join('\n  ')}\n  提示：${repackHint()}`)
  const head = capture('git', ['rev-parse', 'HEAD']).trim()
  if (manifest.gitSha !== head) {
    const problem = commitDeltaProblem(manifest.gitSha ?? '')
    if (problem !== undefined) {
      fail(
        `manifest gitSha 不是当前 HEAD（${problem}；发布后被改过？`
        + '只提交 docs/receipt 或同树 commit 时用 --stamp；重建产物才用 --prepare/--verify）',
      )
    }
    console.log('release: 同树或 docs-only commit since stamp；source/pipeline/artifact 未变，允许 --check（用 --stamp 钉 HEAD）')
  }
  if (!allowPrePublishIndex
    && existsSync(join(ROOT, 'market-index.staged.json'))
    && existsSync(join(ROOT, 'market-index.json'))) {
    fail('market-index.staged.json 在场且根 index 可托管：默认拒绝 READY；发布后删 staged，或显式 --allow-pre-publish-index 确认不会托管')
  }
  console.log('release: SCOPE READY = 当前工作树（暖 lib/_dist）；干净 clone 的验收边界 = fresh-clone CI 的 install + bundle:init + verify')
  console.log(
    `release: READY ${unknownText(manifest.version)} @ ${String(manifest.gitSha).slice(0, 8)}`
    + `（tgz ${String(artifact.entries)} 条目；${String(Object.keys(manifest.checks ?? {}).length)} 项检查 pass）`,
  )
  if (existsSync(join(ROOT, 'market-index.staged.json'))) {
    console.log('release: WARN market-index.staged.json 在场：根 index 是发布前预览，不可托管；发布后删除 staged 并跑 pnpm market:hosted')
  }
}

const mode = has('--all')
  ? 'all'
  : has('--prepare')
    ? 'prepare'
    : has('--verify')
      ? 'verify'
      : has('--stamp')
        ? 'stamp'
        : has('--bump')
          ? 'bump'
          : 'check'
try {
  if (mode === 'bump') bump(valueOf('--bump'))
  else if (mode === 'prepare') prepare()
  else if (mode === 'verify') verify()
  else if (mode === 'stamp') stamp()
  else if (mode === 'all') { prepare(); verify(); console.log('release: --all 完成；commit 后跑 --check') }
  else check()
} catch (error: unknown) {
  fail(error instanceof Error ? error.message : String(error))
}
