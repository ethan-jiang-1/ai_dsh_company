/**
 * 资产消费者图（census v2，2026-11-14；W4 补齐自动 lane 动态调度口径；Eval Wave 1 补齐 CLI scripts 与 docs 显式脚本路径）。
 *
 * 为什么：census 只数「登记了什么」，不回答「谁在用它」。原先只做静态文件名扫描，
 * 把由 `fast-lane` / `pre-push` / `keyless-lane` 动态读取注册表自动调度的冒烟全部漏算成「0 消费者」，
 * 造成盘子失真；同时 `package.json#scripts` 与 `docs/` 显式链接的 `.mjs/.ts` 入口也被漏算。现合并三类真实消费者：
 *   ① 自动调度消费者 = `asset.lanes.length`（参与 `fast` / `surface` / `weekly` 任一自动 lane 即有真实 runner 消费）；
 *   ② 代码/夹具引用消费者 = `tests/checks/tools/probes/run` 里引用该资产名/文件名的文件数（排除注册表、README 与生成物）；
 *   ③ CLI 与文档显式路径消费者 = `package.json#scripts` 与 `docs/`（排除 README 与生成物）里显式点名 `.mjs/.ts` 脚本的文件数。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join, relative } from 'node:path'

const ROOTS = ['tests', 'checks', 'tools', 'probes']
const EXTS = /\.(?:mjs|js|ts|tsx|md)$/
const DOC_EXTS = /\.md$/
const SKIP_DIRS = new Set(['node_modules', '.git', 'vendor', '_dist', 'runtime', 'snapshots'])
/** 支撑实现目录（非入口、非资产）：各面的 lib/ 都不参与消费者计数。 */
const isSupportDir = (rel: string): boolean => /^(?:checks|probes|tools)\/lib(?:\/|$)/.test(rel)
const SELF = new Set([
  'tools/lib/core/asset-lanes.ts',
  'tools/lib/repo/test-census.ts',
  'tools/repo/test-census.mjs',
  'tests/CENSUS.generated.md',
  'checks/lanes/probe.entry.ts',
])

/** 递归收集候选消费者文件（相对路径）。 */
function walk(root: string, dir: string, acc: string[], extRe = EXTS): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const path = join(dir, entry.name)
    const rel = relative(root, path).replaceAll('\\', '/')
    if (entry.isDirectory()) {
      if (isSupportDir(rel)) continue
      walk(root, path, acc, extRe)
      continue
    }
    if (!extRe.test(entry.name)) continue
    if (entry.name === 'README.md' || entry.name.endsWith('.generated.md')) continue
    if (SELF.has(rel)) continue
    acc.push(rel)
  }
}

function safeReadText(path: string): string {
  try { return readFileSync(path, 'utf8') } catch { return '' }
}

/** 读 package.json scripts 的命令值文本（缺失或非对象返回空串）。 */
function readPackageScriptsText(root: string): string {
  const raw = safeReadText(join(root, 'package.json'))
  if (raw === '') return ''
  try {
    const pkg: unknown = JSON.parse(raw)
    const scripts = pkg !== null && typeof pkg === 'object' && 'scripts' in pkg
      && pkg.scripts !== null && typeof pkg.scripts === 'object'
      ? (pkg.scripts as Record<string, unknown>)
      : {}
    return Object.values(scripts).filter((v): v is string => typeof v === 'string').join('\n')
  } catch {
    return ''
  }
}

/**
 * 每个资产的消费者计数（自动调度 lane 数 + 仓库显式引用文件数 + CLI/docs 显式脚本路径）。
 */
export function consumerCount(
  root: string,
  assets: readonly { name: string; lanes?: readonly string[] }[],
): Record<string, number> {
  const files: string[] = []
  for (const dir of ROOTS) {
    try { walk(root, join(root, dir), files) } catch { /* 目录不存在 = 空 */ }
  }
  const fileEntries = files.map((file) => {
    const body = safeReadText(join(root, file))
    return { file, body, lower: body.toLowerCase() }
  })

  const docFiles: string[] = []
  try { walk(root, join(root, 'docs'), docFiles, DOC_EXTS) } catch { /* 无 docs 目录 = 空 */ }
  const docTexts = docFiles.map(file => safeReadText(join(root, file)))
  const pkgScriptsText = readPackageScriptsText(root)

  const counts: Record<string, number> = {}
  const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  for (const asset of assets) {
    const name = asset.name
    const lowerName = name.toLowerCase()
    const laneConsumers = Array.isArray(asset.lanes) ? asset.lanes.length : 0
    // 精确 token：文件名/引号包围的名字；`probe.ts` 不能命中 `team-xxx-probe.ts`。
    const fileNeedles = [
      `${name}.e2e.ts`, `${name}.entry.ts`, `${name}.ts`,
      `${name}.e2e.mjs`, `${name}.entry.mjs`, `${name}.mjs`,
    ]
    const ownFiles = new Set(fileNeedles)
    const needles = [...fileNeedles, `'${name}'`, `"${name}"`, `\`${name}\``]
    const patterns = needles.map(needle => new RegExp(`(^|[^a-z0-9-])${escape(needle)}(?=$|[^a-z0-9-])`, 'i'))
    const filePatterns = fileNeedles.map(needle => new RegExp(`(^|[^a-z0-9-])${escape(needle)}(?=$|[^a-z0-9-])`, 'i'))
    const refConsumers = fileEntries.reduce((sum, entry) => {
      // 只跳过资产自己的可执行脚本（.e2e.{ts,mjs} / .entry.{ts,mjs} / .{ts,mjs}）；tests/**/<name>.spec.ts 是消费它的验证面。
      if (ownFiles.has(basename(entry.file))) return sum
      if (!entry.lower.includes(lowerName)) return sum
      return sum + (patterns.some(pattern => pattern.test(entry.body)) ? 1 : 0)
    }, 0)
    const docConsumers = docTexts.reduce((sum, text) => (
      filePatterns.some(pattern => pattern.test(text)) ? sum + 1 : sum
    ), 0)
    const pkgConsumer = pkgScriptsText !== '' && filePatterns.some(pattern => pattern.test(pkgScriptsText)) ? 1 : 0
    counts[asset.name] = laneConsumers + refConsumers + docConsumers + pkgConsumer
  }
  return counts
}
