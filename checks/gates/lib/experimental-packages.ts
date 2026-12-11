// 门禁共享 helper（仅限 checks/gates/** 消费；不新增 gate 文件以守住 MAX_GATES = 72）。
//
// 唯一事实源：动态扫描 `vendor/dsh/packages/experimental/*/package.json`，不靠手工前缀猜测
// （实测 63 个实验包中有 21 个不含 `experimental` 前缀，如 `dsh-cua`、`dsh-tool-ralph`、`dsh-tool-session-query`）。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { errorMessage } from '../../../tools/lib/core/window-contract.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/**
 * 发布契约显式放行的唯一条件实验 peer（`docs/contracts/release.md` §依赖姿态）：
 * 必须同步满足 `peerDependenciesMeta[name].optional === true`，且不得进入 `dependencies` 或 `optionalDependencies`。
 */
export const ALLOWED_PACK_EXPERIMENTAL_PACKAGES: Readonly<Record<string, string>> = {
  '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp':
    'docs/contracts/release.md 签约的可选条件 browser peer（optional: true + DSH_COMPANY_BROWSER 条件探测）',
}

export const ALLOWED_PACK_EXPERIMENTAL_SET = new Set(Object.keys(ALLOWED_PACK_EXPERIMENTAL_PACKAGES))

export type ExperimentalPackagesResult =
  | { readonly ok: true; readonly packages: ReadonlySet<string>; readonly sourceRoot: string }
  | { readonly ok: false; readonly error: string }

function scanExperimentalDir(expDir: string): ExperimentalPackagesResult {
  if (!existsSync(expDir)) {
    return { ok: false, error: `实验包目录缺失（fail-closed）：${expDir}` }
  }
  const packages = new Set<string>()
  for (const entry of readdirSync(expDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const pkgPath = join(expDir, entry.name, 'package.json')
    if (!existsSync(pkgPath)) continue
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { readonly name?: unknown }
      if (typeof pkg.name === 'string' && pkg.name.trim() !== '') {
        packages.add(pkg.name.trim())
      }
    } catch (error: unknown) {
      return { ok: false, error: `解析实验包清单失败：${pkgPath}（${errorMessage(error)}）` }
    }
  }
  if (packages.size === 0) {
    return { ok: false, error: `实验包目录为空（零语料禁假绿）：${expDir}` }
  }
  return { ok: true, packages, sourceRoot: expDir }
}

/**
 * 收集全量实验包名：
 * - 当 `root/vendor/dsh` 存在时严格扫描该目录（缺失/空目录直接 fail-closed）；
 * - 若测试构造的最小临时根未复制 `vendor/dsh`，回退扫描当前仓库真实的 `vendor/dsh/packages/experimental`。
 */
export function collectVendorExperimentalPackages(root: string): ExperimentalPackagesResult {
  const localVendor = join(root, 'vendor/dsh')
  if (existsSync(localVendor)) {
    return scanExperimentalDir(join(localVendor, 'packages/experimental'))
  }
  return scanExperimentalDir(join(REPO_ROOT, 'vendor/dsh/packages/experimental'))
}

/** 从导入说明符或包名提取 npm 包名（支持 scoped `@scope/pkg/subpath` 与普通 `pkg/subpath`）。 */
export function packageNameFromSpecifier(specifier: string): string {
  const clean = specifier.split('?')[0]?.split('#')[0] ?? specifier
  if (clean.startsWith('@')) {
    const parts = clean.split('/')
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : clean
  }
  return clean.split('/')[0] ?? clean
}

/** 若 `specifier` 命中未在显式白名单内的实验包，返回该包名；否则返回 `null`。 */
export function findDisallowedExperimentalPackage(
  specifier: string,
  experimentalPackages: ReadonlySet<string>,
): string | null {
  const pkg = packageNameFromSpecifier(specifier)
  if (!experimentalPackages.has(pkg)) return null
  if (ALLOWED_PACK_EXPERIMENTAL_SET.has(pkg)) return null
  return pkg
}
