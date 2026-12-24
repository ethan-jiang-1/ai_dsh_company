// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { errorMessage } from '../../tools/lib/core/window-contract.ts'
import { validateExemptionRecord, type ExemptionGovernanceRecord } from '../lib/coverage-baseline.ts'
import { worktreeFiles, type GateContext } from './lib/worktree-files.ts'

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

// ── 3a. 资产命名契约与零新增 .mjs 闭集守卫（naming-contract，2026-11-13 立；2026-12-08 并入语言守卫）────
// 为什么：文件名是资产的**类型声明**；同时卡 1 锁定闭集 `.mjs`/`.js` 例外（checks/gates/lib/js-mjs-allowlist.json），
//   全仓禁止新增未登记 `.mjs`/`.js`（统一用 `.ts`/`.tsx`），过渡清单一经迁 `.ts` 或删除须同步移除。
// 判据（窄、机械）：
//   ① checks/lanes/ = *.{e2e,entry}.{mjs,ts}（资产）或 *-lane.{mjs,ts}（runner）；
//   ①b tests/checks/ = *.test.ts（门禁自身）；
//   ② probes/** = *-probe.{mjs,ts}；仅 probes/<域>/<fixture>/index.{mjs,ts} 允许作模块入口；
//   ③ checks/audit/ = *-(audit|check|eval|ratchet).{mjs,ts}；
//   ④ **资产面**（smoke/audit/probe/gate）的文件名 token（按 -_. 切）不得含禁用词：
//      golden/util/misc/helper/common/tmp/temp/new/old/copy/backup。
//   ⑤ **零新增 .mjs/.js 闭集守卫**：全仓工作树 `.mjs`/`.js`/`.cjs`（排除 vendor/node_modules/runtime/_dist/lib/归档）
//      必须与 js-mjs-allowlist.json（permanent ∪ transitional）双向相等：新增红，已迁/已删未清理同样红。
// 负例留证 2026-11-13 / 2026-12-24（造红→还原→绿）：
//   ① checks/lanes/foo-oracle.mjs → `FAIL naming-contract: … 期望 .e2e.{mjs,ts} / .entry.{mjs,ts} 或 -lane.{mjs,ts}`；
//   ② probes/bar-e2e.mjs → `FAIL naming-contract: … 期望 -probe.{mjs,ts}`；
//   ③ checks/lanes/golden-thing-smoke.mjs → `FAIL naming-contract: … 含禁用词 golden`；
//   ④ 2026-12-24：js-mjs-allowlist.json 条目缺 metadata 或 reviewBy/expiresAt 过期 → 红。
const BANNED = new Set(['golden', 'util', 'misc', 'helper', 'common', 'tmp', 'temp', 'new', 'old', 'copy', 'backup'])
const ALLOWLIST_REL = 'checks/gates/lib/js-mjs-allowlist.json'
const JS_EXT_RE = /\.(?:m?js|cjs)$/
const ALLOWLIST_EXCLUDED_PREFIXES = [
  'vendor/', 'node_modules/', 'runtime/', '_dist/',
  'packages/company-pack/lib/', '_backlog/_archive/', 'notes/archived/',
]
const ALLOWLIST_SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', 'runtime', '_dist'])

const isScriptFile = (name: string): boolean => /\.(?:mjs|ts)$/.test(name) && !name.endsWith('.d.ts')

function walk(dir: string, acc: string[] = []): string[] {
  if (!existsSync(dir)) return acc
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, acc)
    else if (/\.(mjs|ts|tsx|json|md)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) acc.push(path)
  }
  return acc
}

function walkJsFiles(base: string, dir = base, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (ALLOWLIST_SKIP_DIRS.has(entry.name)) continue
    const abs = join(dir, entry.name)
    const rel = relative(base, abs).replaceAll('\\', '/')
    if (ALLOWLIST_EXCLUDED_PREFIXES.some(prefix => `${rel}/`.startsWith(prefix))) continue
    if (entry.isDirectory()) walkJsFiles(base, abs, acc)
    else if (entry.isFile() && JS_EXT_RE.test(entry.name)) acc.push(rel)
  }
  return acc
}

/** 校验工作树 `.mjs/.js/.cjs` 与闭集白名单 `js-mjs-allowlist.json` 双向对齐（禁新增 + 已删/已迁须摘除 + 豁免元数据有效未过期）。 */
export function checkJsMjsAllowlist(base: string, today?: string): string[] {
  const allowlistPath = join(base, ALLOWLIST_REL)
  if (!existsSync(allowlistPath)) {
    return resolve(base) === defaultRoot
      ? [`${ALLOWLIST_REL} → 缺失闭集白名单（零新增 .mjs 守卫不能静默跳过）`]
      : []
  }
  const problems: string[] = []
  let parsed: { permanent?: unknown; transitional?: unknown; metadata?: unknown }
  try {
    parsed = JSON.parse(readFileSync(allowlistPath, 'utf8')) as {
      permanent?: unknown
      transitional?: unknown
      metadata?: unknown
    }
  } catch (error: unknown) {
    return [`${ALLOWLIST_REL} → JSON 解析失败（${errorMessage(error)}）`]
  }
  const permanent = Array.isArray(parsed.permanent) ? parsed.permanent.filter((item): item is string => typeof item === 'string') : null
  const transitional = Array.isArray(parsed.transitional)
    ? parsed.transitional.filter((item): item is string => typeof item === 'string')
    : null
  if (permanent === null || transitional === null) {
    return [`${ALLOWLIST_REL} → permanent 与 transitional 必须均为字符串数组`]
  }
  const allowed = new Set<string>()
  for (const rel of [...permanent, ...transitional]) {
    if (allowed.has(rel)) problems.push(`${ALLOWLIST_REL} → 重复登记 ${rel}`)
    allowed.add(rel)
  }
  const requireMeta = resolve(base) === defaultRoot || parsed.metadata !== undefined
  if (requireMeta) {
    const metaMap = parsed.metadata !== null && typeof parsed.metadata === 'object' && !Array.isArray(parsed.metadata)
      ? parsed.metadata as Record<string, ExemptionGovernanceRecord | undefined>
      : {}
    for (const rel of [...allowed].sort()) {
      for (const msg of validateExemptionRecord(`${ALLOWLIST_REL} ${rel}`, metaMap[rel], today)) {
        problems.push(msg)
      }
    }
    for (const rel of Object.keys(metaMap).sort()) {
      if (!allowed.has(rel)) {
        problems.push(`${ALLOWLIST_REL} → 陈旧 metadata 条目 ${rel} 不在白名单中，须移除`)
      }
    }
  }
  const discovered = (
    existsSync(join(base, '.git'))
      ? worktreeFiles(base).filter((rel) => {
        if (!JS_EXT_RE.test(rel)) return false
        if (ALLOWLIST_EXCLUDED_PREFIXES.some(prefix => rel.startsWith(prefix))) return false
        const stat = lstatSync(join(base, rel), { throwIfNoEntry: false })
        return stat?.isFile() === true
      })
      : walkJsFiles(base)
  ).sort()
  const discoveredSet = new Set(discovered)
  for (const rel of discovered) {
    if (!allowed.has(rel)) {
      problems.push(`${rel} → 禁止新增未登记 .mjs/.js（请改用 .ts/.tsx）`)
    }
  }
  for (const rel of allowed) {
    if (!discoveredSet.has(rel)) {
      problems.push(`${ALLOWLIST_REL} → 陈旧条目 ${rel} 已删除或迁 .ts，须同步从白名单移除`)
    }
  }
  return problems
}

export interface NamingContractContext extends Omit<GateContext, 'root'> {
  readonly root?: string | undefined
}

export function run({ ok, fail, root: base = defaultRoot }: NamingContractContext): void {
  const problems: string[] = []
  const failWith = (path: string, detail: string): void => { problems.push(`${relative(base, path)} → ${detail}`) }

  const laneDir = join(base, 'checks/lanes')
  for (const entry of readdirSync(laneDir, { withFileTypes: true })) {
    if (!entry.isFile() || !isScriptFile(entry.name)) continue
    if (!/\.(e2e|entry)\.(mjs|ts)$/.test(entry.name) && !/-lane\.(mjs|ts)$/.test(entry.name)) {
      failWith(join(laneDir, entry.name), '期望 .e2e.{mjs,ts} / .entry.{mjs,ts}（资产）或 -lane.{mjs,ts}（runner）')
    }
  }

  const checksDir = join(base, 'tests/checks')
  if (existsSync(checksDir)) {
    for (const entry of readdirSync(checksDir, { withFileTypes: true })) {
      if (!entry.isFile() || !/\.(?:m?js|tsx?)$/.test(entry.name)) continue
      if (!entry.name.endsWith('.test.ts')) failWith(join(checksDir, entry.name), '期望 .test.ts（门禁自身）')
    }
  }

  const auditDir = join(base, 'checks/audit')
  for (const entry of readdirSync(auditDir, { withFileTypes: true })) {
    if (!entry.isFile() || !isScriptFile(entry.name)) continue
    if (!/-(audit|check|eval|ratchet)\.(mjs|ts)$/.test(entry.name)) {
      failWith(join(auditDir, entry.name), '期望 -(audit|check|eval|ratchet).{mjs,ts}')
    }
  }

  const probesDir = join(base, 'probes')
  for (const path of walk(probesDir)) {
    if (!isScriptFile(path)) continue
    const rel = relative(probesDir, path).split('/')
    if (rel[0] === 'lib') continue // probes/lib/ = show 面的支撑实现（非入口、非探针）；规则同 checks/lib/
    if (/^index\.(?:mjs|ts)$/.test(rel[rel.length - 1] ?? '') && rel.length >= 3) continue // probes/<域>/<fixture>/index.{mjs,ts}
    if (!/-probe\.(?:mjs|ts)$/.test(path)) failWith(path, '期望 -probe.{mjs,ts}（fixture 入口只允许 <域>/<fixture>/index.{mjs,ts}）')
  }

  const assetPaths = [
    ...readdirSync(laneDir, { withFileTypes: true })
      .filter(entry => entry.isFile() && isScriptFile(entry.name))
      .map(entry => join(laneDir, entry.name)),
    ...readdirSync(auditDir, { withFileTypes: true })
      .filter(entry => entry.isFile() && isScriptFile(entry.name))
      .map(entry => join(auditDir, entry.name)),
    ...walk(probesDir).filter(path => isScriptFile(path)),
    ...walk(join(base, 'checks/gates')).filter(path => isScriptFile(path)),
  ]
  for (const path of assetPaths) {
    const baseName = path.split('/').pop() ?? ''
    const tokens = baseName.replace(/\.(?:mjs|ts)$/, '').split(/[-_.]+/).map(token => token.toLowerCase())
    const hit = tokens.find(token => BANNED.has(token))
    if (hit) failWith(path, `文件名含禁用词 ${hit}（改用准确的词，如 expected）`)
  }

  problems.push(...checkJsMjsAllowlist(base))

  if (problems.length === 0) {
    ok('naming-contract（smoke/lane、probe、audit 后缀 + 禁词表 + 零新增 .mjs 闭集守卫）')
  } else {
    const suffix = problems.length > 6 ? `；…共 ${String(problems.length)} 处` : ''
    fail('naming-contract', `资产名与类型不符（文件名 = 类型声明）：${problems.slice(0, 6).join('；')}${suffix}`)
  }
}
