#!/usr/bin/env node
// 状态：常驻
// 何时跑：`pnpm release:shape`；`export-dist` 在替换 `_dist` 前自动跑 sanitize + check。
// shipped package 形状的解包/CLI（判据纯逻辑 = tools/lib/release/shipped-shape.ts）。
//
// 为什么：tarball 是仓库树的子集，dev 字节/元数据/文本/未声明依赖会一起漏进安装面。仓库内
// `pnpm test`/`verify` 证明不了安装形态；本脚本对 `_dist` 的 tarball 解包后用同一套判据判。
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  checkShippedPackage,
  freshnessProblem,
  sanitizePackage,
  staleFlagProblem,
  type ShippedPackageJson,
} from '../lib/release/shipped-shape.ts'
import { releasePipelineFingerprint, sourceFingerprint } from '../lib/core/pack-source.ts'
import { unknownText } from '../lib/core/window-contract.ts'

export interface TarballContents {
  readonly entries: string[]
  readonly read: (entry: string) => string
  readonly pkg: ShippedPackageJson
}

export interface RepackedTarballResult {
  readonly tarballPath: string
  readonly tarballName: string
  readonly shape: TarballContents
}

interface ManifestFreshnessShape {
  readonly gitSha?: unknown
  readonly dirty?: unknown
  readonly [key: string]: unknown
}

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const packManifest = JSON.parse(readFileSync(join(root, 'packages/company-pack/package.json'), 'utf8')) as {
  readonly version?: unknown
}
const DEFAULT_TARBALL = join(root, `_dist/dsh-company-pack-${unknownText(packManifest.version)}.tgz`)

/** tarball → { entries, read(entry), pkg }。 */
export function readTarball(tarball: string): TarballContents {
  const entries = execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' }).split('\n').filter(Boolean)
  const cache = new Map<string, string>()
  const read = (entry: string): string => {
    let cached = cache.get(entry)
    if (cached === undefined) {
      cached = execFileSync('tar', ['-xOf', tarball, entry], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
      cache.set(entry, cached)
    }
    return cached
  }
  return { entries, read, pkg: JSON.parse(read('package/package.json')) as ShippedPackageJson }
}

/** 解包 tarball 到临时目录（调用方清理）。 */
export function extractTarball(tarball: string, destination: string): string {
  mkdirSync(destination, { recursive: true })
  execFileSync('tar', ['-xzf', tarball, '-C', destination])
  return join(destination, 'package')
}

/**
 * 将源目录 `npm pack` 产出的原始 tarball 经 `sanitizePackage` 清洗后重打包并校验 shipped 形状。
 * export-dist、tools/dev/company.ts 与 release.entry 共用单一实现，消除 dev/release 双形态漂移。
 */
export function repackSanitizedTarball({
  rawTarball,
  outDir,
  shippedReadme,
  npmCacheDir,
  env = process.env,
}: {
  readonly rawTarball: string
  readonly outDir: string
  readonly shippedReadme: string
  readonly npmCacheDir?: string
  readonly env?: NodeJS.ProcessEnv
}): RepackedTarballResult {
  if (!existsSync(shippedReadme)) {
    throw new Error(`缺 ${shippedReadme}；无法生成清洗后的 shipped tarball`)
  }
  const staging = mkdtempSync(join(tmpdir(), 'dsh-sanitize-pack-'))
  try {
    const unpacked = extractTarball(rawTarball, join(staging, 'unpacked'))
    sanitizePackage({ dir: unpacked, shippedReadme })
    const packedDir = join(staging, 'packed')
    mkdirSync(packedDir, { recursive: true })
    const cacheDir = npmCacheDir ?? join(staging, 'npm-cache')
    const repacked = spawnSync(
      'npm',
      ['pack', '--pack-destination', packedDir, '--cache', cacheDir, '--ignore-scripts'],
      { cwd: unpacked, env, encoding: 'utf8' },
    )
    const tarballName = repacked.stdout.trim().split('\n').filter(Boolean).pop()
    if (repacked.status !== 0 || tarballName === undefined || tarballName === '') {
      throw new Error(`sanitized npm pack 失败（exit ${String(repacked.status)}）：${repacked.stderr.trim().slice(-400)}`)
    }
    const stagedTarball = join(packedDir, tarballName)
    const shape = readTarball(stagedTarball)
    const problems = checkShippedPackage(shape)
    if (problems.length > 0) {
      throw new Error(`shipped-shape 校验未通过（${String(problems.length)} 条）：${problems.slice(0, 3).join('；')}`)
    }
    mkdirSync(outDir, { recursive: true })
    const tarballPath = join(outDir, tarballName)
    copyFileSync(stagedTarball, tarballPath)
    return { tarballPath, tarballName, shape }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2)
  const tarballIndex = args.indexOf('--tarball')
  const tarball = tarballIndex >= 0 ? args[tarballIndex + 1] : DEFAULT_TARBALL
  if (tarball === undefined || tarball === '' || !existsSync(tarball)) {
    console.error(`shipped-shape: 找不到 tarball ${String(tarball)}——先 pnpm release --prepare`)
    process.exit(2)
  }
  let parsed: TarballContents
  try {
    parsed = readTarball(tarball)
  } catch (error: unknown) {
    console.error(`shipped-shape: 读不到 tarball：${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
  const problems = checkShippedPackage(parsed)
  const json = args.includes('--json')
  const emit = (message: string): void => { if (json) console.error(message); else console.log(message) }
  const staleArg = args.find(arg => arg === '--allow-stale' || arg.startsWith('--allow-stale='))
  const allowStale = staleArg !== undefined
  const staleReason = staleArg?.includes('=') === true ? staleArg.slice(staleArg.indexOf('=') + 1) : ''
  const customTarball = tarballIndex >= 0
  const manifestPath = join(root, '_dist/release-manifest.json')
  const manifest = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, 'utf8')) as ManifestFreshnessShape
    : undefined
  let head: string | undefined
  try { head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() } catch { head = undefined }
  const staleFlagError = staleFlagProblem({
    args,
    ci: process.env.CI !== undefined,
    head,
    manifestGitSha: typeof manifest?.gitSha === 'string' ? manifest.gitSha : undefined,
  })
  if (staleFlagError !== undefined) problems.push(staleFlagError)
  let stale: string | undefined
  if (customTarball) {
    emit('shipped-shape note: --tarball 指定自定义包，跳过 _dist manifest 新鲜度（只判形状）')
  } else {
    const currentFingerprint = sourceFingerprint(join(root, 'packages/company-pack'))
    const currentPipeline = releasePipelineFingerprint(root)
    stale = freshnessProblem({ manifest, currentFingerprint, currentPipeline })
    if (stale !== undefined) {
      if (allowStale) {
        emit(`shipped-shape WARN freshness: ${stale}${staleReason === '' ? '（--allow-stale 未给理由）' : `（理由：${staleReason}）`}`)
      } else {
        problems.push(`freshness: ${stale}`)
      }
    }
    if (manifest?.gitSha !== undefined && manifest.gitSha !== head && head !== undefined) {
      const shaShort = unknownText(manifest.gitSha).slice(0, 8)
      const dirtHint = manifest.dirty === true
        ? '构建时工作树 dirty=true，gitSha 不可比；以 sourceFingerprint 为准'
        : 'sourceFingerprint 匹配即可，docs-only 提交可接受'
      emit(`shipped-shape note: manifest gitSha ${shaShort}… ≠ HEAD ${head.slice(0, 8)}…（${dirtHint}）`)
    }
  }
  if (json) {
    process.stdout.write(`${JSON.stringify({ tarball, problems, ...(stale === undefined ? {} : { freshness: stale }) }, null, 2)}\n`)
  } else {
    for (const problem of problems) console.log(`shipped-shape FAIL ${problem}`)
    if (problems.length === 0) console.log(`shipped-shape PASS（${tarball}；${String(parsed.entries.length)} entries）`)
  }
  process.exit(problems.length === 0 ? 0 : 1)
}
