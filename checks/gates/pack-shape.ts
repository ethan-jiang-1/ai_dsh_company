// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, globSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expectedTag } from '../../tools/lib/core/pin.ts'
import { errorMessage, unknownText } from '../../tools/lib/core/window-contract.ts'
import { findDshPeerRangeProblems, type SemverLike } from '../lib/pack-peer-range.ts'
import {
  ALLOWED_PACK_EXPERIMENTAL_SET,
  collectVendorExperimentalPackages,
  findDisallowedExperimentalPackage,
} from './lib/experimental-packages.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 6. pack 形状：dsh.bundle.patch 指向的文件存在 + 兼容矩阵覆盖钉住的 tag ──────
// 负例留证 2026-09-27：patch 指向不存在文件 → pack-bundle 红；矩阵滤掉当前 tag → pack-compat 红。
// 负例留证 2026-11-28：把 package.json files 改回 `lib/types/**/*.d.ts` → `FAIL pack-files: files 仍整树收 lib/types/**`；还原 → 绿。
// 负例留证 2026-12-11：向 packages/company-pack/package.json peerDependencies / optionalDependencies / dsh.client.inject
//   注入未白名单实验包 `@deepseek-ai/dsh-tool-session-query` 或 `@deepseek-ai/dsh-cua` → `FAIL pack-files`；还原 → 绿。
// 负例留证 2026-12-27（审计 #2）：engines.dsh 下界仍为 >=0.3.0-rc.2 <0.4.0 时 → `FAIL pack-engines`：
//   `@deepseek-ai/dsh-api-remotes@^0.3.0-rc.4 的下界 0.3.0-rc.4 高于 engines.dsh 下界 0.3.0-rc.2`；抬到 rc.4 → 绿。
//   上界仍写 <0.4.0 时 → `FAIL pack-engines`: engines 放行了 peer 不接受的 0.4.0 prerelease；写 <0.4.0-0 → 绿。
// 负例留证 2026-12-27（审计 #3 nit）：向 dsh.client.inject 插入不在 peerDependencies / vendor 的客户端包 → `FAIL pack-files`；还原 → 绿。
const DTS_SPECIFIER_RE =
  /(?:from\s*|import\s*\(\s*|import\s+|declare\s+module\s*|\/\/\/\s*<reference\s+path\s*=\s*)["'](\.{0,2}(?:\/[^"']*)?)["']/g
// 闭包用「import/from 全说明符」匹配：上面那条只捕获相对说明符（裸包名匹配成空串），而随包 d.ts 的
// 裸包名同样必须能被消费端解析到；`declare module` 是环境声明、不是依赖，故不在此列。
const DTS_IMPORT_SPECIFIER_RE =
  /(?:from\s*|import\s*\(\s*|import\s+|\/\/\/\s*<reference\s+path\s*=\s*)["']([^"']+)["']/g
const HAS_EXTENSION_RE = /\.[^/.]+$/
const PACK_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

function collectVendorPackageNames(root: string): { ok: true; packages: ReadonlySet<string> } | { ok: false; error: string } {
  const vendorBase = existsSync(join(root, 'vendor/dsh')) ? join(root, 'vendor/dsh') : join(PACK_REPO_ROOT, 'vendor/dsh')
  const pkgRoot = join(vendorBase, 'packages')
  if (!existsSync(pkgRoot)) {
    return { ok: false, error: `vendor 包目录缺失（fail-closed）：${pkgRoot}` }
  }
  const packages = new Set<string>()
  const files = globSync('**/package.json', { cwd: pkgRoot })
    .filter(rel => !rel.includes('node_modules'))
    .sort()
  for (const rel of files) {
    const abs = join(pkgRoot, rel)
    try {
      const parsed = JSON.parse(readFileSync(abs, 'utf8')) as { readonly name?: unknown }
      if (typeof parsed.name === 'string' && parsed.name.trim() !== '') {
        packages.add(parsed.name.trim())
      }
    } catch {
      // intentional-fallback: skip unreadable fixture package.json inside vendor subtree
    }
  }
  if (packages.size === 0) {
    return { ok: false, error: `vendor 包目录为空（零语料禁假绿）：${pkgRoot}` }
  }
  return { ok: true, packages }
}

interface PackJsonShape {
  readonly dsh?: {
    readonly bundle?: { readonly patch?: unknown }
    readonly client?: { readonly inject?: unknown }
  }
  readonly engines?: { readonly node?: unknown; readonly dsh?: unknown }
  readonly license?: unknown
  readonly repository?: unknown
  readonly author?: unknown
  readonly homepage?: unknown
  readonly keywords?: unknown
  readonly publishConfig?: { readonly access?: unknown }
  readonly private?: unknown
  readonly files?: unknown
  readonly exports?: Record<string, { readonly default?: unknown; readonly types?: unknown } | undefined>
  readonly scripts?: { readonly prepublishOnly?: unknown }
  readonly bin?: unknown
  readonly dependencies?: Record<string, unknown>
  readonly optionalDependencies?: Record<string, unknown>
  readonly peerDependencies?: Record<string, unknown>
  readonly peerDependenciesMeta?: Record<string, { readonly optional?: unknown } | undefined>
}

/** 扫描已构建 `lib/types/**\/*.d.ts` 中缺扩展名的相对导入/重导出（NodeNext 消费契约，2026-12-08）。 */
export function findDtsMissingExtensionSpecifiers(
  typesDir: string,
  displayPrefix = 'packages/company-pack/lib/types',
): string[] {
  const errors: string[] = []
  const walkDts = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walkDts(full)
      else if (entry.name.endsWith('.d.ts')) {
        const rel = `${displayPrefix}/${full.slice(typesDir.length + 1)}`.replaceAll('\\', '/')
        const text = readFileSync(full, 'utf8')
        for (const match of text.matchAll(DTS_SPECIFIER_RE)) {
          const specifier = match[1] ?? ''
          if (specifier === '') continue
          const isRelative = specifier === '.' || specifier.startsWith('./') || specifier.startsWith('../')
          if (isRelative && !HAS_EXTENSION_RE.test(specifier)) {
            errors.push(`NodeNext .d.ts 相对引用缺扩展名：${rel} -> ${specifier}`)
          }
        }
      }
    }
  }
  walkDts(typesDir)
  return errors.sort()
}

/** 取 `files` 里的字面量条目（保留通配/目录项，供"用目录收包"判红）。 */
function packFiles(pack: PackJsonShape): string[] {
  return Array.isArray(pack.files) ? pack.files.filter((item): item is string => typeof item === 'string') : []
}

/**
 * 随包 d.ts 包契约（2026-12-08；`files` 不再靠手抄闭包）。
 * **两层**，因为 `fresh-clone.yml` 的 `install-verify` 在**未构建**树上也跑 `pnpm verify`：
 *   · `findPackManifestProblems`（纯 manifest，无条件调用）：`exports` 的 `types`/`default` 目标必须 ∈ `files`；
 *   · `findPackClosureProblems`（需已构建 `lib/types`）：入口 d.ts 递归闭包 ⊆ `files`、闭包内裸包名已声明
 *     `peerDependencies`、`files` 不得列入口闭包外的声明/目录。
 * 为什么不一刀切「都要求已构建」：那会让未构建树上的 exports↔files 一致性失去唯一判据（旧实现是 3 条无条件的
 * `.d.ts` 必列项）；为什么也不一刀切「都无条件」：闭包要读产物，无产物时只能显式 `skip`（登记进 EXPECTED_SKIPS）。
 * ④ 的口径必须盖住**目录与通配**：`files` 写 `lib/types/*` / `lib/types` 时 npm 会递归收整树，
 *   精确匹配的 `fileSet.has` 会照样绿——那正是 2026-11-28 反例要禁的"把 212 份不可达声明打进包"。
 * 为什么不用「外部 tsc + skipLibCheck=false」抓同类：`skipLibCheck` 会连 `.d.ts` 里的 TS2307（模块解析
 * 失败）一起压掉（2026-12-08 实测），而 `skipLibCheck=false` 会引入 cordis/undici 等第三方声明噪声——
 * 判定必须确定性，故用静态闭包解析。`declare module` 不算依赖（它是环境声明），闭包/peer 两条都不看它。
 * 负例留证 2026-12-08：删 `files` 里的 `lib/types/host/cultivation/cultivation.d.ts` →
 *   `FAIL pack-files: files 漏装 .d.ts 闭包成员：lib/types/host/cultivation/cultivation.d.ts…`；
 *   `files` 加 `lib/types/*` → `FAIL pack-files: files 列了入口闭包外的声明/目录：lib/types/*…`；还原 → 绿。
 */
export function findPackManifestProblems(pack: PackJsonShape): string[] {
  const problems: string[] = []
  const fileSet = new Set(packFiles(pack))
  for (const [key, value] of Object.entries(pack.exports ?? {})) {
    for (const field of ['types', 'default'] as const) {
      const target = value?.[field]
      if (typeof target !== 'string' || !target.startsWith('./')) continue
      const rel = target.slice(2)
      if (rel === 'package.json' || rel.includes('*')) continue
      if (!fileSet.has(rel)) problems.push(`exports["${key}"].${field} 目标 ${target} 不在 files 中（装包后解析不到）`)
    }
  }
  return problems
}

export function findPackClosureProblems(packDir: string, pack: PackJsonShape): string[] {
  const problems: string[] = []
  const files = packFiles(pack)
  const fileSet = new Set(files)
  const exportEntries = Object.entries(pack.exports ?? {})

  const seeds = [
    ...new Set(
      exportEntries
        .map(([, value]) => value?.types)
        .filter((target): target is string => typeof target === 'string' && target.startsWith('./') && !target.includes('*'))
        .map(target => target.slice(2)),
    ),
  ]
  if (seeds.length === 0) {
    problems.push('exports 未声明任何字面量 .d.ts types 入口（消费端没有类型面）')
    return problems.sort()
  }

  const declared = new Set(Object.keys(pack.peerDependencies ?? {}))
  const closure = new Set<string>()
  const seen = new Set<string>()
  const queue = [...seeds]
  for (;;) {
    const rel = queue.shift()
    if (rel === undefined) break
    if (seen.has(rel)) continue
    seen.add(rel)
    if (!existsSync(join(packDir, rel))) {
      problems.push(`随包 d.ts 不存在：${rel}（先 tsc -b packages/company-pack，且 files 必须列真实产物）`)
      continue
    }
    closure.add(rel)
    const text = readFileSync(join(packDir, rel), 'utf8')
    for (const match of text.matchAll(DTS_IMPORT_SPECIFIER_RE)) {
      const specifier = match[1] ?? ''
      if (specifier === '' || specifier === '.') continue
      if (!specifier.startsWith('.')) {
        if (specifier.startsWith('node:')) continue
        const packageName = specifier.startsWith('@')
          ? specifier.split('/').slice(0, 2).join('/')
          : (specifier.split('/')[0] ?? specifier)
        if (!declared.has(packageName)) {
          problems.push(`${rel} 引用 ${packageName} 但未声明为 peerDependencies（消费端解析不到）`)
        }
        continue
      }
      const resolved = resolveDtsSpecifier(packDir, rel, specifier)
      if (resolved === undefined) {
        problems.push(`${rel} -> ${specifier} 无法解析到随包 .d.ts（装包后类型缺失）`)
        continue
      }
      queue.push(resolved)
    }
  }

  for (const rel of closure) {
    if (!fileSet.has(rel)) {
      problems.push(`files 漏装 .d.ts 闭包成员：${rel}（被入口 d.ts 引用，装包后类型缺失）`)
    }
  }
  // ④ 用「覆盖关系」判，而不是只看前缀字符串：`lib`、`lib/*`、`lib/types*`、`*`、`./lib/types`
  // 都会让 npm 递归收整树（对 212 份不可达声明等价），但它们不以 `lib/types` 开头、也不以 `.d.ts` 结尾——
  // 只按字面判断会整批放行（2026-12-08 复审实测）。口径：任何 `files` 项（去前导 `./`）只要
  // ① 不是闭包成员本身，且 ② 是某闭包成员的目录祖先（无通配：`entry/` 前缀）或通配字面前缀，
  // 即判红；`lib/index.js`、`content/**`、`locale/*.json` 这类不覆盖闭包成员的项不受影响。
  const closureMembers = [...closure]
  for (const raw of files) {
    // BUG-1115：先用 posix.normalize 归一化并剥离尾斜杠与尾部 `/.`，防 `lib/types/` 拼成 `lib/types//` 绕过闭包检查。
    const normalized = posix.normalize(raw.replaceAll('\\', '/')).replace(/^\.\//, '').replace(/\/+$/, '')
    const entry = normalized === '.' ? '' : normalized
    if (closure.has(entry)) continue
    const wildcardAt = entry.search(/[*?]/)
    const prefix = wildcardAt === -1 ? (entry === '' ? '' : `${entry}/`) : entry.slice(0, wildcardAt)
    const coversClosure = closureMembers.some(rel => rel !== entry && rel.startsWith(prefix))
    if (!coversClosure && !entry.endsWith('.d.ts')) continue
    problems.push(`files 列了入口闭包外的声明/目录：${raw}（只许精确列出入口 d.ts 闭包成员；目录或通配会把不可达声明整树打进包）`)
  }
  return problems.sort()
}

/** 把 `.d.ts` 里的相对说明符解析成 pack 内相对路径（`.js`/`.mjs`/`.cjs`/`.ts` → `.d.ts`，无扩展名试 index）。 */
function resolveDtsSpecifier(packDir: string, fromRel: string, specifier: string): string | undefined {
  const base = join(dirname(fromRel), specifier).replaceAll('\\', '/')
  const candidates = specifier.endsWith('.d.ts') || specifier.endsWith('.d.mts') || specifier.endsWith('.d.cts')
    ? [base]
    : specifier.endsWith('.mjs')
      ? [`${base.slice(0, base.lastIndexOf('.'))}.d.mts`, `${base.slice(0, base.lastIndexOf('.'))}.d.ts`]
      : specifier.endsWith('.cjs')
        ? [`${base.slice(0, base.lastIndexOf('.'))}.d.cts`, `${base.slice(0, base.lastIndexOf('.'))}.d.ts`]
        : specifier.endsWith('.js') || specifier.endsWith('.ts')
          ? [`${base.slice(0, base.lastIndexOf('.'))}.d.ts`]
          : [`${base}.d.ts`, `${base}/index.d.ts`]
  for (const candidate of candidates) {
    if (existsSync(join(packDir, candidate))) return candidate
  }
  return undefined
}

export function run({ root, ok, fail, skip }: GateContext): void {
  let pack: PackJsonShape
  try {
    pack = JSON.parse(readFileSync(join(root, 'packages/company-pack/package.json'), 'utf8')) as PackJsonShape
  } catch (error: unknown) {
    fail('pack-files', `读不到 packages/company-pack/package.json（${errorMessage(error)}）`)
    return
  }
  // 0.1.7 起 `dsh.bundle.patch` 可以是字符串或**数组**（registry + 每预设一个 patch 文件）。
  const patchRel = pack.dsh?.bundle?.patch
  const patchRels = typeof patchRel === 'string' ? [patchRel] : Array.isArray(patchRel) ? patchRel : []
  const badPatch = patchRels.filter(rel => typeof rel !== 'string' || !existsSync(join(root, 'packages/company-pack', rel)))
  if (patchRels.length === 0 || badPatch.length > 0) {
    fail('pack-bundle', `dsh.bundle.patch 缺失、为空或未指向真实文件：${JSON.stringify(badPatch)}`)
  } else {
    ok(`pack-bundle ×${String(patchRels.length)}`)
  }

  let compat: { readonly dshReleases?: unknown } | undefined
  try {
    compat = JSON.parse(readFileSync(join(root, 'tools/lib/core/compat-tags.json'), 'utf8')) as { readonly dshReleases?: unknown }
  } catch (error: unknown) {
    fail('pack-compat', `读不到 tools/lib/core/compat-tags.json（${errorMessage(error)}）；台账缺失不能静默通过`)
  }
  const compatReleases = compat?.dshReleases
  if (compat !== undefined && (!Array.isArray(compatReleases) || !compatReleases.includes(expectedTag))) {
    fail(
      'pack-compat',
      `tools/lib/core/compat-tags.json 的 dshReleases 必须包含当前钉住的 ${expectedTag}（升 pin 走 tools/repo/sync-dsh.ts 并同步加列）`,
    )
  } else if (compat !== undefined && Array.isArray(compatReleases)) {
    ok(`pack-compat (${expectedTag} ×${String(compatReleases.length)})`)
  }

  const semver = ((): SemverLike | null => {
    for (const base of ['../../vendor/dsh/packages/boot/app-boot/package.json', '../../vendor/dsh/package.json']) {
      try {
        const require = createRequire(new URL(base, import.meta.url))
        return require('semver') as SemverLike
      } catch { /* next base */ }
    }
    return null
  })()
  const engines = pack.engines
  const nodeRange = engines?.node
  const dshRange = engines?.dsh
  const pinVersion = expectedTag.replace(/^dsh-v/, '')
  const enginesProblems: string[] = []
  if (typeof nodeRange !== 'string' || nodeRange.trim() === '') enginesProblems.push('engines.node 缺失')
  if (typeof dshRange !== 'string' || dshRange.trim() === '') enginesProblems.push('engines.dsh 缺失（DSH 只读这一行；没有它才看 peers）')
  else if (semver === null) enginesProblems.push('semver 不可解析（vendor app-boot / vendor 根都找不到）')
  else if (!semver.satisfies(pinVersion, dshRange, { includePrerelease: true })) {
    enginesProblems.push(`engines.dsh ${JSON.stringify(dshRange)} 不覆盖当前 pin ${pinVersion}`)
  }
  if (typeof dshRange === 'string' && dshRange.trim() !== '' && semver !== null) {
    enginesProblems.push(...findDshPeerRangeProblems(pack.peerDependencies, semver, dshRange))
  }
  const licenseStr = typeof pack.license === 'string' ? pack.license : ''
  if (licenseStr.trim() === '') enginesProblems.push('license 缺失')
  else if (!existsSync(join(root, 'packages/company-pack/LICENSE'))) enginesProblems.push('LICENSE 文件缺失（license 字段不足以让收件人看到条款）')
  if (pack.repository === undefined) enginesProblems.push('repository 缺失')
  const authorObj = pack.author !== null && typeof pack.author === 'object' ? (pack.author as { name?: unknown }) : undefined
  if (typeof pack.author !== 'string' && authorObj?.name === undefined) {
    enginesProblems.push('author 缺失（市场卡片没有作者）')
  }
  if (typeof pack.homepage !== 'string' || !/^https?:\/\//.test(pack.homepage)) {
    enginesProblems.push('homepage 缺失或不是绝对 http(s) URL（市场 generator 只认这个字段）')
  }
  if (!Array.isArray(pack.keywords) || pack.keywords.length === 0) enginesProblems.push('keywords 缺失或为空（Discover 检索为空）')
  if (pack.publishConfig?.access !== 'public' && pack.publishConfig?.access !== 'restricted') {
    enginesProblems.push('publishConfig.access 缺失或不是 public/restricted')
  }
  if (pack.private === true) enginesProblems.push('private 仍为 true（真实 npm publish 会被 EPRIVATE 拒；发布姿态应移除）')
  if (enginesProblems.length === 0) {
    ok(`pack-engines（node ${unknownText(nodeRange)} / dsh ${unknownText(dshRange)} / ${licenseStr} / 发布身份齐全）`)
  } else {
    fail('pack-engines', enginesProblems.join('；'))
  }

  const files = Array.isArray(pack.files) ? pack.files.filter((item): item is string => typeof item === 'string') : []
  const metaProblems: string[] = []
  if (!files.includes('locale/*.json')) metaProblems.push('files 缺 locale/*.json')
  if (!files.includes('icon.svg')) metaProblems.push('files 缺 icon.svg')
  if (pack.exports?.['./locale/*.json'] === undefined) metaProblems.push('exports 缺 ./locale/*.json')
  if (pack.exports?.['./icon'] === undefined) metaProblems.push('exports 缺 ./icon')
  if (metaProblems.length === 0) {
    ok('pack-meta（locale + icon 的 files/exports 齐全）')
  } else {
    fail('pack-meta', metaProblems.join('；'))
  }

  const fileProblems: string[] = []
  // runtime 两半与随包内容仍必须显式列出；`.d.ts` 三类改由 findPackClosureProblems 从 exports 入口派生
  // （2026-12-08：删掉手抄的 lib/types/** 三条，闭包由入口 d.ts 递归求——漏装即红，不再靠人记得补）。
  for (const required of [
    'lib/index.js',
    'lib/client.js',
    'content/**',
    'LICENSE',
  ]) {
    if (!files.includes(required)) fileProblems.push(`files 缺 ${required}`)
  }
  if (files.includes('lib/**') || files.includes('lib/*.js')) {
    fileProblems.push('files 用了宽通配 lib/** 或 lib/*.js（只许精确列出 lib/index.js 与 lib/client.js）')
  }
  if (files.some(file => file.includes('lib/types/**'))) fileProblems.push('files 仍整树收 lib/types/**（会把不可达内部 .d.ts/.js 打进源 npm pack）')
  if (typeof pack.scripts?.prepublishOnly !== 'string' || !pack.scripts.prepublishOnly.includes('prepack-check.mjs')) {
    fileProblems.push('scripts.prepublishOnly 缺失或未指向 prepack-check.mjs（裸 npm publish 必须硬拒）')
  }
  if (files.includes('workspace/**')) fileProblems.push('files 仍带 workspace/**（只读内容已迁 content/）')
  if (files.some(file => file.startsWith('bin/'))) fileProblems.push('files 仍带 bin/**（发布包不得有启动器）')
  if (pack.bin !== undefined) fileProblems.push('bin 字段仍在（启动入口是 dsh --profile company）')
  if (pack.dependencies !== undefined && Object.keys(pack.dependencies).length > 0) {
    fileProblems.push('dependencies 非空（运行时依赖应走 peerDependencies；browser 两包也不进 dependencies）')
  }
  const vendorPkgNames = collectVendorPackageNames(root)
  const clientInjectAll = pack.dsh?.client?.inject
  if (Array.isArray(clientInjectAll)) {
    const peerNames = new Set(Object.keys(pack.peerDependencies ?? {}))
    for (const item of clientInjectAll) {
      if (typeof item !== 'string' || !item.startsWith('@deepseek-ai/')) continue
      if (!peerNames.has(item)) {
        fileProblems.push(`package.json dsh.client.inject 项 ${item} 未在 peerDependencies 声明（安装端或浏览器模块图会 PENDING）`)
      }
      if (vendorPkgNames.ok && !vendorPkgNames.packages.has(item)) {
        fileProblems.push(`package.json dsh.client.inject 项 ${item} 在 vendor/dsh/packages 中不存在（检查拼写或上游是否退役）`)
      }
    }
  }
  if (!vendorPkgNames.ok) {
    fileProblems.push(vendorPkgNames.error)
  }
  const expResult = collectVendorExperimentalPackages(root)
  if (!expResult.ok) {
    fileProblems.push(expResult.error)
  } else {
    for (const [section, deps] of [
      ['dependencies', pack.dependencies],
      ['optionalDependencies', pack.optionalDependencies],
      ['peerDependencies', pack.peerDependencies],
    ] as const) {
      for (const dep of Object.keys(deps ?? {})) {
        const badExp = findDisallowedExperimentalPackage(dep, expResult.packages)
        if (badExp !== null) {
          fileProblems.push(`package.json ${section} 禁止包含未在白名单内的实验包：${dep}（白名单仅限：${[...ALLOWED_PACK_EXPERIMENTAL_SET].join(', ')}）`)
        }
      }
    }
    const clientInject = pack.dsh?.client?.inject
    if (Array.isArray(clientInject)) {
      for (const item of clientInject) {
        if (typeof item !== 'string') continue
        const badExp = findDisallowedExperimentalPackage(item, expResult.packages)
        if (badExp !== null) {
          fileProblems.push(`package.json dsh.client.inject 禁止注入未在白名单内的实验包：${item}`)
        }
      }
    }
  }
  for (const name of ['@deepseek-ai/dsh-browser-use', ...ALLOWED_PACK_EXPERIMENTAL_SET]) {
    if (pack.optionalDependencies?.[name] !== undefined) {
      fileProblems.push(`${name} 不得进 optionalDependencies，只允许作为 optional peerDependencies 声明`)
    }
    if (pack.peerDependencies?.[name] !== undefined && pack.peerDependenciesMeta?.[name]?.optional !== true) {
      fileProblems.push(`${name} 是条件能力的 peer，必须标 peerDependenciesMeta.optional`)
    }
  }
  for (const [label, rel] of [
    ['exports["."].default', pack.exports?.['.']?.default],
    ['exports["."].types', pack.exports?.['.']?.types],
    ['exports["./client"].default', pack.exports?.['./client']?.default],
    ['exports["./client"].types', pack.exports?.['./client']?.types],
  ] as const) {
    if (typeof rel !== 'string' || !rel.startsWith('./')) fileProblems.push(`${label} 缺失或不是包内相对路径`)
  }
  const typesDir = join(root, 'packages/company-pack/lib/types')
  // 纯 manifest 判据无条件跑（fresh-clone 的 install-verify 不构建也要守住 exports↔files 一致）；
  // 闭包要读产物，未构建时显式 skip（登记在 run-gates 的 EXPECTED_SKIPS），不许静默当通过。
  fileProblems.push(...findPackManifestProblems(pack))
  let closureChecked = false
  if (existsSync(typesDir)) {
    fileProblems.push(...findDtsMissingExtensionSpecifiers(typesDir))
    fileProblems.push(...findPackClosureProblems(join(root, 'packages/company-pack'), pack))
    closureChecked = true
  } else {
    skip?.('pack-closure', 'lib/types 未构建（先 tsc -b packages/company-pack）：入口 d.ts 闭包 ⊆ files 未校验')
  }
  if (fileProblems.length === 0) {
    ok(`pack-files（runtime 两半 + exports 目标 ∈ files${closureChecked ? ' + 入口 d.ts 闭包 ⊆ files' : '；闭包待构建后校验'}）`)
  } else {
    fail('pack-files', fileProblems.join('；'))
  }
}
