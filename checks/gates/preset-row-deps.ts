// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { flattenCordisRows, loadCordisYaml } from '../../tools/lib/core/repo-markdown.ts'
import { errorMessage, unknownText } from '../../tools/lib/core/window-contract.ts'
import {
  ALLOWED_PACK_EXPERIMENTAL_SET,
  collectVendorExperimentalPackages,
  findDisallowedExperimentalPackage,
} from './lib/experimental-packages.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 7. 依赖三向镜像门禁（R5a 起：preset/patch 行 ↔ pack peers ↔ 根 devDeps；src 导入 ↔ pack peers & devDeps）──
// 负例留证 2026-09-27：行引用未声明依赖的插件 → preset-dep 红。
// 负例留证 2026-11-16：patch insert 行引用未声明依赖（@deepseek-ai/dsh-nonexistent-probe）→ patch-dep 红点名行 id；还原 → 绿。
// 负例留证 2026-11-28：从根 package.json devDependencies 删 @deepseek-ai/dsh-tool-bash →
//   `FAIL root-row-dep: … 缺 workspace 链接：@deepseek-ai/dsh-tool-bash`；还原 → 绿。
// 负例留证 2026-12-11：向 cordis.patch.yml 或 presets/ceo/agent.cordis.yml（含 group:true 嵌套）插入未在白名单内的实验包
//   `@deepseek-ai/dsh-cua`，或传入空 vendor/dsh/packages/experimental → `FAIL patch-experimental / preset-experimental`；还原 → 绿。
const pkgName = (spec: string): string => /^(@[^/]+\/[^/]+)/.exec(spec)?.[1] ?? spec

function walkSrc(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return walkSrc(full)
    return /\.(?:ts|tsx)$/.test(entry.name) ? [full] : []
  })
}

interface PackageDepsShape {
  readonly dependencies?: Record<string, unknown>
  readonly peerDependencies?: Record<string, unknown>
  readonly devDependencies?: Record<string, unknown>
}

export function run({ root, ok, fail }: GateContext): void {
  let pack: PackageDepsShape
  let rootPkg: PackageDepsShape
  try {
    pack = JSON.parse(readFileSync(join(root, 'packages/company-pack/package.json'), 'utf8')) as PackageDepsShape
    rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as PackageDepsShape
  } catch (error: unknown) {
    fail('preset-dep', `依赖清单缺失或不可解析：${errorMessage(error)}`)
    return
  }
  const packDeps = new Set([...Object.keys(pack.dependencies ?? {}), ...Object.keys(pack.peerDependencies ?? {})])
  const packDevDeps = new Set(Object.keys(pack.devDependencies ?? {}))
  const rootDevDeps = new Set(Object.keys(rootPkg.devDependencies ?? {}))

  const presetsRoot = join(root, 'packages/company-pack/presets')
  const presetNames = existsSync(presetsRoot)
    ? readdirSync(presetsRoot).filter(name => existsSync(join(presetsRoot, name, 'agent.cordis.yml'))).sort()
    : []

  const expResult = collectVendorExperimentalPackages(root)
  if (!expResult.ok) {
    fail('preset-experimental', expResult.error)
  }

  const rowPlugins = new Set<string>()
  const missingRootRows = new Set<string>()
  for (const role of presetNames) {
    const presetPath = join(presetsRoot, role, 'agent.cordis.yml')
    let presetOps: unknown = []
    try {
      presetOps = loadCordisYaml(readFileSync(presetPath, 'utf8'))
    } catch (error: unknown) {
      fail('preset-dep', `${role}/agent.cordis.yml 解析失败：${errorMessage(error)}`)
      continue
    }
    const presetRows = [
      ...(Array.isArray(presetOps)
        ? presetOps.filter((op): op is { readonly id?: unknown; readonly name?: unknown; readonly disabled?: unknown } =>
          op !== null && typeof op === 'object' && typeof (op as { readonly name?: unknown }).name === 'string')
        : []),
      ...flattenCordisRows(presetOps),
    ]
    const seenSpecs = new Set<string>()
    for (const row of presetRows) {
      if (typeof row.name !== 'string' || !row.name.startsWith('@deepseek-ai/')) continue
      const spec = row.name
      if (seenSpecs.has(spec)) continue
      seenSpecs.add(spec)
      const pkg = pkgName(spec)
      rowPlugins.add(spec)
      if (!packDeps.has(pkg)) {
        fail(
          'preset-dep',
          `${role} 的行引用 ${spec}，但 pack 依赖声明（dependencies ∪ peerDependencies）里没有 ${pkg}（安装后解析不到 → preset broken）`,
        )
      }
      if (expResult.ok) {
        const badExp = findDisallowedExperimentalPackage(spec, expResult.packages)
        if (badExp !== null) {
          fail(
            'preset-experimental',
            `${role} 的组合行引用未在白名单内的实验包 ${badExp}（白名单仅限：${[...ALLOWED_PACK_EXPERIMENTAL_SET].join(', ')}）`,
          )
        }
      }
      if (!rootDevDeps.has(pkg)) missingRootRows.add(pkg)
    }
  }

  const patchPath = join(root, 'packages/company-pack/cordis.patch.yml')
  let patchOps: unknown = []
  try {
    patchOps = loadCordisYaml(readFileSync(patchPath, 'utf8'))
  } catch (error: unknown) {
    fail('patch-dep', `cordis.patch.yml 缺失或解析失败：${errorMessage(error)}（门禁不能静默通过）`)
  }
  const patchPlugins = new Set<string>()
  for (const row of flattenCordisRows(patchOps)) {
    if (row.disabled === true) continue
    if (typeof row.name !== 'string' || !row.name.startsWith('@')) continue
    const pkg = pkgName(row.name)
    patchPlugins.add(row.name)
    if (!packDeps.has(pkg)) {
      const rowId = unknownText(row.id, '(无 id)')
      fail(
        'patch-dep',
        `cordis.patch.yml insert 行 ${rowId} 引用 ${row.name}，`
        + `但 pack 依赖声明（dependencies ∪ peerDependencies）里没有 ${pkg}（安装后 host 共享面解析不到 → broken）`,
      )
    }
    if (!rootDevDeps.has(pkg)) missingRootRows.add(pkg)
  }
  const allPatchRows = [
    ...(Array.isArray(patchOps)
      ? patchOps.filter((op): op is { readonly id?: unknown; readonly name?: unknown; readonly disabled?: unknown } =>
        op !== null && typeof op === 'object' && typeof (op as { readonly name?: unknown }).name === 'string')
      : []),
    ...flattenCordisRows(patchOps),
  ]
  for (const row of allPatchRows) {
    if (row.disabled === true) continue
    if (typeof row.name !== 'string' || !row.name.startsWith('@')) continue
    if (expResult.ok) {
      const badExp = findDisallowedExperimentalPackage(row.name, expResult.packages)
      if (badExp !== null) {
        const rowId = unknownText(row.id, '(无 id)')
        fail(
          'patch-experimental',
          `cordis.patch.yml 行 ${rowId} 引用未在白名单内的实验包 ${badExp}（开发态实验插件请走 tools/dev/overlays/*.yml，严禁进发行 bundle）`,
        )
      }
    }
  }

  if (missingRootRows.size > 0) {
    fail(
      'root-row-dep',
      `组合行插件在根 package.json devDependencies 缺 workspace 链接（源码 CLI require.resolve 会断）：${[...missingRootRows].sort().join('、')}`,
    )
  }

  const srcImports = new Set<string>()
  for (const file of walkSrc(join(root, 'packages/company-pack/src'))) {
    const text = readFileSync(file, 'utf8')
    for (const m of text.matchAll(/from\s+['"](@deepseek-ai\/[^/'"]+)/g)) srcImports.add(m[1] ?? '')
  }
  const missingSrcPeers = [...srcImports].filter(pkg => !packDeps.has(pkg)).sort()
  const missingSrcDev = [...srcImports].filter(pkg => !packDevDeps.has(pkg)).sort()
  if (missingSrcPeers.length > 0 || missingSrcDev.length > 0) {
    const detail = [
      missingSrcPeers.length > 0 ? `pack peerDependencies 缺：${missingSrcPeers.join('、')}` : '',
      missingSrcDev.length > 0 ? `pack devDependencies 缺：${missingSrcDev.join('、')}` : '',
    ].filter(Boolean).join('；')
    fail('src-dep-mirror', `packages/company-pack/src 导入未双向声明（${detail}）`)
  }

  ok(`preset-row-deps ×${String(rowPlugins.size)} + patch-insert ×${String(patchPlugins.size)} + src-imports ×${String(srcImports.size)}（三向对账一致）`)
}
