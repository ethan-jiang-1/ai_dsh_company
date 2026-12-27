#!/usr/bin/env node
// 状态：常驻
// 何时跑：npm pack / npm publish 前自动（prepack / prepublishOnly）；也可手动 `node packages/company-pack/scripts/prepack-check.mjs`。
//
// 为什么：
// ① lib/ 是 gitignored 的构建产物；clean clone 上直接 `npm pack` 会静默跳过 files 里的入口，产出空壳；
// ② 源目录 `npm publish` 会把 dev 元数据（scripts/devDependencies/workspace:*）直接发往 registry——
//    正式发布必须对 `pnpm release --prepare` 清洗后的 `_dist/dsh-company-pack-<ver>.tgz` 执行。
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (
  (process.argv.includes('--publish') || process.env.npm_command === 'publish')
  && process.env.DSH_SANITIZED_PUBLISH !== '1'
) {
  console.error('pack: 禁止在源码包目录直接 `npm publish`（源 manifest 含 workspace:* devDependencies 与 scripts）。')
  console.error('      请先跑 `pnpm release --prepare` 生成清洗后的 `_dist/dsh-company-pack-<version>.tgz`，再对 tarball 发布（确需人工放行设 DSH_SANITIZED_PUBLISH=1）。')
  process.exit(1)
}

const packDir = dirname(dirname(fileURLToPath(import.meta.url)))
const manifestPath = join(packDir, 'package.json')
if (!existsSync(manifestPath)) {
  console.error(`pack: 缺 ${manifestPath}——无法从 package.json#files 派生必检构建产物`)
  process.exit(1)
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const files = Array.isArray(manifest.files) ? manifest.files : []
const required = [...new Set(
  files
    .filter(entry => typeof entry === 'string')
    .map(entry => entry.replace(/^\.\//, ''))
    .filter(entry => entry.startsWith('lib/') && !/[*?]/.test(entry) && !entry.endsWith('/')),
)]
if (required.length === 0) {
  console.error('pack: package.json#files 未声明任何精确 lib/ 构建产物路径（fail-closed：拒绝零检查假绿）')
  process.exit(1)
}
const missing = required.filter((rel) => !existsSync(join(packDir, rel)))

if (missing.length > 0) {
  console.error(`pack: 缺 ${missing.join(' / ')}——先跑 \`pnpm run setup\`（lib/ 是 gitignored 构建产物；没有它 npm pack 会打出不可安装的空包）`)
  process.exit(1)
}

// 源目录直接 `npm pack` 仅作原始打包（保留 scripts/devDependencies 与模板 README.shipped.md）。
// export-dist.ts / company.ts / release.entry.ts 在外层清洗链路中显式传 DSH_SANITIZED_PACK=1 保持静默；
// 人工直接在包目录跑 `npm pack` 时显式告警，防止把未清洗脏包当作交付物。
if (process.env.DSH_SANITIZED_PACK !== '1' && !process.argv.includes('--publish')) {
  console.error('pack: 注意——源码目录直接 `npm pack` 产出未清洗原始包（含 devDependencies/scripts 与模板 README.shipped.md）；正式交付请跑 `pnpm release --prepare`（或 `pnpm exec tsx tools/release/export-dist.ts`）生成清洗后的 `_dist/dsh-company-pack-<version>.tgz`。')
}
