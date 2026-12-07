// 状态：常驻（门禁模块，由 run-gates.mjs 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expectedTag } from '../../tools/lib/core/pin.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

// ── 6. pack 形状：dsh.bundle.patch 指向的文件存在 + 兼容矩阵覆盖钉住的 tag ──────
// 负例留证 2026-09-27：patch 指向不存在文件 → pack-bundle 红；矩阵滤掉当前 tag → pack-compat 红。
// 负例留证 2026-11-28：把 package.json files 改回 `lib/types/**/*.d.ts` → `FAIL pack-files: files 仍整树收 lib/types/**`；还原 → 绿。
const DTS_SPECIFIER_RE = /(?:from\s*|import\s*\(\s*|import\s+|declare\s+module\s*)["'](\.{0,2}(?:\/[^"']*)?)["']/g
const HAS_EXTENSION_RE = /\.[^/.]+$/

/** 扫描已构建 `lib/types/**\/*.d.ts` 中缺扩展名的相对导入/重导出（NodeNext 消费契约，2026-12-08）。 */
export function findDtsMissingExtensionSpecifiers(typesDir, displayPrefix = 'packages/company-pack/lib/types') {
  const errors = []
  const walkDts = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walkDts(full)
      else if (entry.name.endsWith('.d.ts')) {
        const rel = `${displayPrefix}/${full.slice(typesDir.length + 1)}`.replaceAll('\\', '/')
        const text = readFileSync(full, 'utf8')
        for (const match of text.matchAll(DTS_SPECIFIER_RE)) {
          const specifier = match[1]
          if (!specifier) continue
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
export function run({ root, ok, fail }) {
let pack
try {
  pack = JSON.parse(readFileSync(join(root, 'packages/company-pack/package.json'), 'utf8'))
} catch (error) {
  fail('pack-files', `读不到 packages/company-pack/package.json（${error instanceof Error ? error.message : String(error)}）`)
  return
}
// 0.1.7 起 `dsh.bundle.patch` 可以是字符串或**数组**（registry + 每预设一个 patch 文件）。
const patchRel = pack?.dsh?.bundle?.patch
const patchRels = typeof patchRel === 'string' ? [patchRel] : Array.isArray(patchRel) ? patchRel : []
const badPatch = patchRels.filter(rel => typeof rel !== 'string' || !existsSync(join(root, 'packages/company-pack', rel)))
if (patchRels.length === 0 || badPatch.length > 0) fail('pack-bundle', `dsh.bundle.patch 缺失、为空或未指向真实文件：${JSON.stringify(badPatch)}`)
else ok(`pack-bundle ×${patchRels.length}`)
// 已认证 tag 台账（FAQ 24 §9.2：DSH 不读 `dsh.compatibility`；台账住仓库内，不随包分发）。
// 必须包含当前钉住的 vendor tag——升 pin 不加列 = 没验证过就装作验证过。升 pin 走
// tools/repo/sync-dsh.mjs（它会同步加列），这条门禁保证忘加就红。
let compat
try {
  compat = JSON.parse(readFileSync(join(root, 'tools/lib/core/compat-tags.json'), 'utf8'))
} catch (error) {
  fail('pack-compat', `读不到 tools/lib/core/compat-tags.json（${error instanceof Error ? error.message : String(error)}）；台账缺失不能静默通过`)
}
const compatReleases = compat?.dshReleases
if (compat !== undefined && (!Array.isArray(compatReleases) || !compatReleases.includes(expectedTag))) {
  fail('pack-compat', `tools/lib/core/compat-tags.json 的 dshReleases 必须包含当前钉住的 ${expectedTag}（升 pin 走 tools/repo/sync-dsh.mjs 并同步加列）`)
} else if (compat !== undefined) {
  ok(`pack-compat (${expectedTag} ×${String(compatReleases.length)})`)
}

// 分发契约（2026-10-25，RFC distribution-lifecycle）：DSH 只读 engines.dsh（存在即忽略 peers），
// 所以兼容窗口必须有这一行；license/repository/author/homepage/keywords/publishConfig 是给收件人与
// 市场卡片的身份，不是装饰。2026-11-01 生命周期卡：发布姿态从“private 内部交付”切到“可 npm 发布”——
// private 仍为 true 即红（真实 publish 会被 libnpmpublish 以 EPRIVATE 拒），LICENSE 文件必须在盘。
// 矩阵仍是“已认证 tag 台账”，engines 是“当前可安装窗口”——两者语义不同，别混。
const semver = (() => {
  for (const base of ['../../vendor/dsh/packages/boot/app-boot/package.json', '../../vendor/dsh/package.json']) {
    try {
      const require = createRequire(new URL(base, import.meta.url))
      return require('semver')
    } catch { /* next base */ }
  }
  return null
})()
const engines = pack?.engines
const nodeRange = engines?.node
const dshRange = engines?.dsh
const pinVersion = expectedTag.replace(/^dsh-v/, '')
const enginesProblems = []
if (typeof nodeRange !== 'string' || nodeRange.trim() === '') enginesProblems.push('engines.node 缺失')
if (typeof dshRange !== 'string' || dshRange.trim() === '') enginesProblems.push('engines.dsh 缺失（DSH 只读这一行；没有它才看 peers）')
else if (semver === null) enginesProblems.push('semver 不可解析（vendor app-boot / vendor 根都找不到）')
else if (!semver.satisfies(pinVersion, dshRange, { includePrerelease: true })) {
  enginesProblems.push(`engines.dsh ${JSON.stringify(dshRange)} 不覆盖当前 pin ${pinVersion}`)
}
if (typeof pack?.license !== 'string' || pack.license.trim() === '') enginesProblems.push('license 缺失')
else if (!existsSync(join(root, 'packages/company-pack/LICENSE'))) enginesProblems.push('LICENSE 文件缺失（license 字段不足以让收件人看到条款）')
if (pack?.repository === undefined) enginesProblems.push('repository 缺失')
if (typeof pack?.author !== 'string' && (typeof pack?.author !== 'object' || pack?.author?.name === undefined)) {
  enginesProblems.push('author 缺失（市场卡片没有作者）')
}
if (typeof pack?.homepage !== 'string' || !/^https?:\/\//.test(pack.homepage)) {
  enginesProblems.push('homepage 缺失或不是绝对 http(s) URL（市场 generator 只认这个字段）')
}
if (!Array.isArray(pack?.keywords) || pack.keywords.length === 0) enginesProblems.push('keywords 缺失或为空（Discover 检索为空）')
if (['public', 'restricted'].includes(pack?.publishConfig?.access) === false) {
  enginesProblems.push('publishConfig.access 缺失或不是 public/restricted')
}
if (pack?.private === true) enginesProblems.push('private 仍为 true（真实 npm publish 会被 EPRIVATE 拒；发布姿态应移除）')
enginesProblems.length === 0
  ? ok(`pack-engines（node ${nodeRange} / dsh ${dshRange} / ${pack.license} / 发布身份齐全）`)
  : fail('pack-engines', enginesProblems.join('；'))

// 本仓发布与分发硬门（不是 DSH 硬门；FAQ 24 §6 把它列为质量线）：locale/icon 既然随包发布，
// files/exports 少一项就会在安装后被静默降级，本仓选择升格为 fail。负例留证 2026-10-26：
// 从 files 删 'icon.svg' → pack-meta 红；还原 → 绿。
const metaProblems = []
if (!Array.isArray(pack.files) || !pack.files.includes('locale/*.json')) metaProblems.push('files 缺 locale/*.json')
if (!Array.isArray(pack.files) || !pack.files.includes('icon.svg')) metaProblems.push('files 缺 icon.svg')
if (pack.exports?.['./locale/*.json'] === undefined) metaProblems.push('exports 缺 ./locale/*.json')
if (pack.exports?.['./icon'] === undefined) metaProblems.push('exports 缺 ./icon')
metaProblems.length === 0
  ? ok('pack-meta（locale + icon 的 files/exports 齐全）')
  : fail('pack-meta', metaProblems.join('；'))

// 发布文件清单（2026-10-26，P1；2026-11-28 维 2 单源收窄）：源 `files` 与 `_dist` 保持同一 137 条目面，
// 只留 runtime 两半 + exports 可达的 3 份 .d.ts，禁止整树 `lib/types/**/*.d.ts` 与冗余 `lib/*.js`；
// 且源 manifest 须带 `prepublishOnly` 防裸 `npm publish`。静态检查不依赖 lib 是否已构建。
const files = Array.isArray(pack.files) ? pack.files : []
const fileProblems = []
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
if (files.includes('lib/**') || files.includes('lib/*.js')) fileProblems.push('files 用了宽通配 lib/** 或 lib/*.js（只许精确列出 lib/index.js 与 lib/client.js）')
if (files.some(file => file.includes('lib/types/**'))) fileProblems.push('files 仍整树收 lib/types/**（会把不可达内部 .d.ts/.js 打进源 npm pack）')
if (typeof pack?.scripts?.prepublishOnly !== 'string' || !pack.scripts.prepublishOnly.includes('prepack-check.mjs')) {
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
]) {
  if (typeof rel !== 'string' || !rel.startsWith('./')) fileProblems.push(`${label} 缺失或不是包内相对路径`)
}
const typesDir = join(root, 'packages/company-pack/lib/types')
if (existsSync(typesDir)) {
  fileProblems.push(...findDtsMissingExtensionSpecifiers(typesDir))
}
fileProblems.length === 0
  ? ok('pack-files（runtime 两半 + .d.ts；无 lib/** 中间产物）')
  : fail('pack-files', fileProblems.join('；'))
}
