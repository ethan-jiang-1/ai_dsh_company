/**
 * dev 启动器的安装规划（纯逻辑；无进程/文件副作用）。
 *
 * 为什么单独抽：`pnpm company` 默认要走**产品同形安装**（npm pack → `dsh plugin --profile <name> add file:<tgz>`），
 * 而 link 快速通道要显式 `--link`。这条判断必须能被单测与门禁读，不能只藏在 spawn 里。
 * 合同 = [dev-product-parity](../../docs/guides/dev-product-parity.md)。
 */

import { resolve } from 'node:path'

export type DevMode = 'link' | 'tarball'

/** 安装模式：默认 tarball（产品同形）；`--link` 显式切快速通道。 */
export function resolveDevMode(argv: readonly string[] = []): DevMode {
  return argv.includes('--link') ? 'link' : 'tarball'
}

export interface PnpmIsolationEnvOptions {
  storeDir: string
  cacheDir: string
  npmCacheDir?: string
  verifyDepsBeforeRun?: boolean | string
  baseEnv?: Record<string, string | undefined>
}

export interface PnpmIsolationEnv {
  pnpm_config_store_dir: string
  pnpm_config_cache_dir: string
  npm_config_cache: string
  pnpm_config_verify_deps_before_run?: string
}

/**
 * 构造 pnpm v11 生效的 store/cache 隔离环境变量（BUG-424）：
 * pnpm v11 起忽略项目 `.npmrc` 中的 `store-dir`/`cache-dir` 及 `npm_config_store_dir` /
 * `npm_config_verify_deps_before_run`，必须显式设置 `pnpm_config_*`（并保留 `npm_config_cache` 供 `npm pack` 使用）。
 * 传入 `baseEnv` 时尊重调用方已显式设置的覆盖值。
 */
export function pnpmIsolationEnv({
  storeDir,
  cacheDir,
  npmCacheDir = cacheDir,
  verifyDepsBeforeRun,
  baseEnv,
}: PnpmIsolationEnvOptions): PnpmIsolationEnv {
  if (typeof storeDir !== 'string' || storeDir === '') throw new Error('pnpmIsolationEnv: storeDir 缺失')
  if (typeof cacheDir !== 'string' || cacheDir === '') throw new Error('pnpmIsolationEnv: cacheDir 缺失')
  const out: PnpmIsolationEnv = {
    pnpm_config_store_dir: baseEnv?.pnpm_config_store_dir || storeDir,
    pnpm_config_cache_dir: baseEnv?.pnpm_config_cache_dir || cacheDir,
    npm_config_cache: baseEnv?.npm_config_cache || npmCacheDir,
  }
  if (verifyDepsBeforeRun !== undefined) {
    out.pnpm_config_verify_deps_before_run = baseEnv?.pnpm_config_verify_deps_before_run ?? String(verifyDepsBeforeRun)
  }
  return out
}

/**
 * 拆分 `pnpm company` 透传参数中的 DSH launcher `--patch <path>` / `--patch=<path>` 选项：
 * DSH CLI 仅在 `--` 之前解析 launcher overlay（`vendor/dsh/apps/cli/src/args.ts`），
 * 且子进程 `cwd` 是 `company-workspace/` 而非调用者目录，因此必须在调用者 `cwd` 下先转绝对路径，
 * 并放到 `--` 之前；其余参数继续透传到 `--` 之后给 web-app。
 */
export function splitLauncherPatchArgs(
  argv: readonly string[] = [],
  cwd = process.cwd(),
): { launcherArgs: string[]; passthrough: string[] } {
  const launcherArgs: string[] = []
  const passthrough: string[] = []
  for (let i = 0; i < argv.length; i += 1) {
    const token = String(argv[i])
    if (token === '--patch') {
      const next = argv[i + 1]
      if (next !== undefined && next !== '') {
        launcherArgs.push('--patch', resolve(cwd, next))
        i += 1
        continue
      }
    } else if (token.startsWith('--patch=')) {
      const raw = token.slice('--patch='.length)
      if (raw !== '') {
        launcherArgs.push('--patch', resolve(cwd, raw))
        continue
      }
    }
    passthrough.push(token)
  }
  return { launcherArgs, passthrough }
}

/** 观察窗 / 开发启动器的缺省端口：固定 3089，浏览器 origin 稳定（工作区连接与布局按 origin 留在 localStorage）。 */
export const DEFAULT_DEV_PORT = 3089
/** 改缺省端口的唯一环境变量；显式 `--port` 仍优先。 */
export const DEV_PORT_ENV = 'DSH_WINDOW_PORT'

/** 解析 `DSH_WINDOW_PORT`（0..65535；未设或空串 = 3089）。坏值抛错，不静默回退。 */
export function devPortFromEnv(env: Record<string, string | undefined> = process.env): number {
  const raw = env[DEV_PORT_ENV]?.trim()
  if (raw === undefined || raw === '') return DEFAULT_DEV_PORT
  if (!/^\d+$/u.test(raw)) {
    throw new Error(`${DEV_PORT_ENV} 必须是 0..65535 的整数（当前：${JSON.stringify(raw)}）`)
  }
  const port = Number.parseInt(raw, 10)
  if (!Number.isSafeInteger(port) || port > 65535) {
    throw new Error(`${DEV_PORT_ENV} 必须是 0..65535 的整数（当前：${raw}）`)
  }
  return port
}

/**
 * 端口缺省：显式 `--port <n>` / `--port=<n>`（含 0）一律尊重；缺省走 `DSH_WINDOW_PORT`，再回退 3089。
 * 只补默认，不改调用者参数。`--port 0` = 交系统分配（脚本 / 隔离检查用）。
 */
export function ensureDefaultPort(
  argv: readonly string[] = [],
  env: Record<string, string | undefined> = process.env,
): string[] {
  const hasPort = argv.some(arg => arg === '--port' || arg.startsWith('--port='))
  return hasPort ? [...argv] : [...argv, '--port', String(devPortFromEnv(env))]
}

/** 内容寻址的 tarball 文件名：内容一变 spec 就变，pnpm 才会真的换安装副本。 */
export function devTarballName({ name, version, sha256 }: { name: string; version: string; sha256: string }): string {
  if (typeof name !== 'string' || name === '') throw new Error('devTarballName: name 缺失')
  if (typeof version !== 'string' || version === '') throw new Error('devTarballName: version 缺失')
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) throw new Error('devTarballName: sha256 必须是 64 位小写十六进制')
  return `${name}-${version}-${sha256.slice(0, 8)}.tgz`
}

/** `dsh plugin --profile <name> add` 的 spec（file: 前缀走本地 tarball；link: 走源码目录）。 */
export function devInstallSpec({
  mode,
  tarballPath,
  sourceDir,
}: {
  mode: DevMode
  tarballPath?: string | undefined
  sourceDir?: string | undefined
}): string {
  if (mode === 'link') {
    if (typeof sourceDir !== 'string' || sourceDir === '') throw new Error('devInstallSpec: link 模式需要 sourceDir')
    return `link:${sourceDir}`
  }
  if (typeof tarballPath !== 'string' || tarballPath === '') throw new Error('devInstallSpec: tarball 模式需要 tarballPath')
  return `file:${tarballPath}`
}

/** 当前依赖是否已经是目标 spec（同 spec 不重复 add，保持启动快）。 */
export function needsInstall(currentDependency: string | undefined, nextSpec: string): boolean {
  return currentDependency !== nextSpec
}

/** 从 link 迁到 tarball 时给人看的一句提示；不需要迁移时返回 undefined。 */
export function migrationNotice({
  mode,
  currentDependency,
}: {
  mode: DevMode
  currentDependency?: string | undefined
}): string | undefined {
  if (mode !== 'tarball') return undefined
  if (typeof currentDependency !== 'string' || !currentDependency.startsWith('link:')) return undefined
  return `dev profile 当前是 link: 安装（${currentDependency}）；默认已切到产品同形 tarball 安装。`
    + ' 需要保留旧的快速通道请加 --link。'
}

export type DevStartStep =
  | { kind: 'init-profile' }
  | { kind: 'build' }
  | { kind: 'pack' }
  | { kind: 'install'; spec: string }
  | { kind: 'exec' }

export interface DevStartPlan {
  mode: DevMode
  version: string
  spec: string
  steps: DevStartStep[]
}

/** 规划一次 dev 启动要跑的步骤（顺序即执行顺序；只描述，不执行）。 */
export function planDevStart({
  mode,
  version,
  profileExists,
  currentDependency,
  tarballPath,
  sourceDir,
}: {
  mode: DevMode
  version: string
  profileExists: boolean
  currentDependency?: string | undefined
  tarballPath?: string | undefined
  sourceDir?: string | undefined
}): DevStartPlan {
  const steps: DevStartStep[] = []
  if (!profileExists) steps.push({ kind: 'init-profile' })
  if (mode === 'tarball') {
    steps.push({ kind: 'build' }, { kind: 'pack' })
  }
  const spec = devInstallSpec({ mode, tarballPath, sourceDir })
  if (needsInstall(currentDependency, spec)) steps.push({ kind: 'install', spec })
  steps.push({ kind: 'exec' })
  return { mode, version, spec, steps }
}

/**
 * 构建缓存判据（纯逻辑）：戳、指纹、版本、产物与强制位全部允许时才复用。
 * 任何一项不成立都回落到真实构建，宁可多花 4s 也不拿旧产物冒充新环境。
 */
export function shouldReuseBuild({
  stamp,
  fingerprint,
  version,
  tarballPresent,
  tarballShaMatches,
  libPresent,
  force = false,
}: {
  stamp: unknown
  fingerprint: string
  version: string
  tarballPresent: boolean
  tarballShaMatches: boolean
  libPresent: boolean
  force?: boolean
}): boolean {
  if (force) return false
  if (stamp === null || typeof stamp !== 'object') return false
  const record = stamp as { schema?: unknown; version?: unknown; fingerprint?: unknown }
  if (record.schema !== 1) return false
  if (record.version !== version) return false
  if (typeof fingerprint !== 'string' || fingerprint === '' || record.fingerprint !== fingerprint) return false
  if (!tarballPresent) return false
  if (!tarballShaMatches) return false
  if (!libPresent) return false
  return true
}
