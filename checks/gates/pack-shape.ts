// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { expectedTag } from '../../tools/lib/core/pin.ts'
import { errorMessage, unknownText } from '../../tools/lib/core/window-contract.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 6. pack 形状：dsh.bundle.patch 指向的文件存在 + 兼容矩阵覆盖钉住的 tag ──────
// 负例留证 2026-09-27：patch 指向不存在文件 → pack-bundle 红；矩阵滤掉当前 tag → pack-compat 红。
// 负例留证 2026-11-28：把 package.json files 改回 `lib/types/**/*.d.ts` → `FAIL pack-files: files 仍整树收 lib/types/**`；还原 → 绿。
const DTS_SPECIFIER_RE = /(?:from\s*|import\s*\(\s*|import\s+|declare\s+module\s*)["'](\.{0,2}(?:\/[^"']*)?)["']/g
const HAS_EXTENSION_RE = /\.[^/.]+$/

interface PackJsonShape {
  readonly dsh?: { readonly bundle?: { readonly patch?: unknown } }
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
  readonly peerDependencies?: Record<string, unknown>
  readonly peerDependenciesMeta?: Record<string, { readonly optional?: unknown } | undefined>
}

interface SemverLike {
  satisfies(version: string, range: string, options?: { includePrerelease?: boolean }): boolean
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

export function run({ root, ok, fail }: GateContext): void {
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
      `tools/lib/core/compat-tags.json 的 dshReleases 必须包含当前钉住的 ${expectedTag}（升 pin 走 tools/repo/sync-dsh.mjs 并同步加列）`,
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
  for (const required of [
    'lib/index.js',
    'lib/client.js',
    'lib/types/index.d.ts',
    'lib/types/client/index.d.ts',
    'lib/types/host/cultivation/cultivation.d.ts',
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
  for (const name of ['@deepseek-ai/dsh-browser-use', '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp']) {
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
  if (existsSync(typesDir)) {
    fileProblems.push(...findDtsMissingExtensionSpecifiers(typesDir))
  }
  if (fileProblems.length === 0) {
    ok('pack-files（runtime 两半 + .d.ts；无 lib/** 中间产物）')
  } else {
    fail('pack-files', fileProblems.join('；'))
  }
}
