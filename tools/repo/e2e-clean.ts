#!/usr/bin/env node
// 状态：常驻
// 何时跑：E2E 测试产物需要清空时；`--legacy` 一次性清掉 dev home 里历史上落在测试 workspace 的会话。
// 作用：
//   - 默认目标 = `runtime/e2e/` 顶层测试数据（home/workspace/README 等）；`team-sim/` 是
//     dev:team 多节点运行态，默认保留（BUG-758）；
//   - `--legacy` = 只处理 runtime/harness-home 里 cwd 位于仓库 `runtime/`（除 harness-home）下旧测试
//     workspace 的会话目录与对应 session_projcache；这些是历史上车道直接写 dev home 留下的 E2E 残渣；
//   - `--all` = 两者都处理；
//   - 默认 dry-run；`--apply` 才删除。有活着的 dsh 持有目标 home 时 `--apply` fail-closed（先停实例）。
// 不做：不自动删成功场景（失败现场默认保留）；不编辑 DSH workspace.json（缺失会话由 DSH 自己过滤）；
//   不删 `company-workspace/`、`runtime/harness-home/` 本体、permanent profile/credentials。
// 用法：source tools/dev/env.sh && tsx tools/repo/e2e-clean.ts [--apply] [--legacy|--all]
import { existsSync, lstatSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { findLiveHomeHolders } from '../drivers/dev-process.ts'
import { decodeZstdFramesUtf8 } from '../lib/session/zstd-frames.ts'
import { pickSessionLog } from '../lib/session/session-log-generation.ts'
import { E2E_HOME_REL, E2E_ROOT_REL, E2E_TEAM_SIM_DIR, planE2eClean, type E2eCleanEntry } from '../lib/core/e2e-runtime.ts'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { requireDevHome } from '../lib/core/runtime-home.ts'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(`用法：pnpm e2e:clean [--apply] [--legacy|--all]

默认 dry-run（只打印将删除什么）；加 --apply 才执行。

无目标旗标     清理 runtime/e2e/ 顶层测试数据（默认保留 team-sim/）
--legacy       清 runtime/harness-home 里旧测试 workspace 的会话（dev home 不回滚其他数据）
--all          两者都处理
--apply        执行删除（有活着的 dsh 持有目标 home 时拒绝）`)
  process.exit(0)
}

const APPLY = args.includes('--apply')
const LEGACY = args.includes('--legacy')
const ALL = args.includes('--all')
const CLEAN_E2E = !LEGACY || ALL
const CLEAN_LEGACY = LEGACY || ALL
for (const arg of args) {
  if (!['--apply', '--legacy', '--all'].includes(arg)) {
    console.error(`e2e-clean: 未知参数 ${arg}（--help 查看用法）`)
    process.exit(2)
  }
}

const e2eRoot = join(ROOT, E2E_ROOT_REL)
const e2eHome = join(ROOT, E2E_HOME_REL)

function sizeOf(path: string): number {
  let stat
  try { stat = lstatSync(path) } catch { return 0 }
  if (stat.isSymbolicLink()) return 0
  if (!stat.isDirectory()) return stat.size
  let total = 0
  try {
    for (const entry of readdirSync(path)) total += sizeOf(join(path, entry))
  } catch {
    return total
  }
  return total
}

function mb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)}M`
}

function liveHoldersProblem(home: string, label: string): string | null {
  if (!existsSync(home)) return null
  const scan = findLiveHomeHolders(home)
  if (!scan.available) {
    if (APPLY) return `无法确认 ${label}（${home}）是否被 dsh 持有：${scan.error ?? 'lsof 不可用'}`
    console.log(`  ⚠ 无法确认 ${label} 是否被 dsh 持有（lsof 不可用）；apply 会拒绝执行（dry-run 继续）`)
    return null
  }
  if (scan.holders.length === 0) return null
  const summary = scan.holders
    .map(holder => `pid=${String(holder.pid)}${holder.isDsh ? ' dsh' : ''}`)
    .join(', ')
  if (APPLY) return `${label}（${home}）仍有活进程：${summary}；先停实例再清理`
  console.log(`  ⚠ ${label} 当前有活进程：${summary}（dry-run 可看计划；--apply 会拒绝）`)
  return null
}

function isLegacyTestCwd(cwd: string): boolean {
  const runtimeRoot = join(ROOT, 'runtime')
  const target = resolve(cwd)
  const rel = relative(runtimeRoot, target)
  if (rel === '' || isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) return false
  const top = rel.split(sep)[0]
  return top !== undefined && top !== 'harness-home'
}

interface SessionHeader {
  readonly type?: unknown
  readonly cwd?: unknown
}

function readSessionHeader(sessionDir: string): SessionHeader | undefined {
  const log = pickSessionLog(sessionDir)
  if (log === undefined) return undefined
  const file = join(sessionDir, log.name)
  let text: string
  try {
    if (log.zstd) {
      // header 只住第一帧：只解码首帧，避免为找 cwd 解整个大日志。
      text = decodeZstdFramesUtf8(readFileSync(file), { maxFrames: 1, maxBuffer: 16 * 1024 * 1024 })
    } else {
      text = readFileSync(file, 'utf8')
    }
  } catch {
    return undefined
  }
  const first = text.split(/\r?\n/u)[0] ?? ''
  let parsed: unknown
  try { parsed = JSON.parse(first) } catch { return undefined }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
  if ((parsed as { type?: unknown }).type !== 'session') return undefined
  return parsed
}

interface LegacyCandidate {
  readonly slug: string
  readonly sessionId: string
  readonly dir: string
  readonly cwd: string
}

function collectLegacyCandidates(devHome: string): { candidates: LegacyCandidate[]; skipped: number } {
  const sessionsRoot = join(devHome, 'sessions')
  const candidates: LegacyCandidate[] = []
  let skipped = 0
  if (!existsSync(sessionsRoot)) return { candidates, skipped }
  for (const slug of readdirSync(sessionsRoot)) {
    const slugDir = join(sessionsRoot, slug)
    let slugStat
    try { slugStat = lstatSync(slugDir) } catch { continue }
    if (!slugStat.isDirectory() || slugStat.isSymbolicLink()) continue
    for (const sessionId of readdirSync(slugDir)) {
      const dir = join(slugDir, sessionId)
      let stat
      try { stat = lstatSync(dir) } catch { continue }
      if (!stat.isDirectory() || stat.isSymbolicLink()) continue
      const header = readSessionHeader(dir)
      if (header === undefined) { skipped += 1; continue }
      if (typeof header.cwd !== 'string' || header.cwd.trim() === '') { skipped += 1; continue }
      if (!isLegacyTestCwd(header.cwd)) continue
      candidates.push({ slug, sessionId, dir, cwd: header.cwd })
    }
  }
  return { candidates, skipped }
}

function classifyCwd(cwd: string): string {
  const rel = relative(join(ROOT, 'runtime'), resolve(cwd))
  return rel.split(sep)[0] ?? 'runtime'
}

console.log(`e2e-clean: ${APPLY ? 'APPLY' : 'dry-run'}${CLEAN_E2E && CLEAN_LEGACY ? '（--all）' : ''}`)

const blockers: string[] = []

// ── 计划：先只读收集、判活；有任何 blocker 时 --apply 不删任何东西 ──
const e2eExists = CLEAN_E2E && existsSync(e2eRoot)
const e2eEntries: E2eCleanEntry[] = []
if (e2eExists) {
  for (const name of readdirSync(e2eRoot)) {
    const path = join(e2eRoot, name)
    e2eEntries.push({ name, path, bytes: sizeOf(path) })
  }
}
const e2ePlan = planE2eClean(e2eEntries)
const e2eBytes = e2ePlan.bytes
if (CLEAN_E2E) {
  if (!e2eExists) {
    console.log(`  runtime/e2e 不存在（${e2eRoot}）— 无需清理`)
  } else {
    console.log(`  E2E 运行时：${e2eRoot}（将清理 ${mb(e2eBytes)}）— home/workspace 等顶层测试数据`)
    if (e2ePlan.keptTeamSim) {
      console.log(`  保留 runtime/e2e/${E2E_TEAM_SIM_DIR}（默认保护；需清理请先停其节点）`)
    }
    const live = liveHoldersProblem(e2eHome, 'E2E home')
    if (live !== null) blockers.push(live)
  }
}

let legacy: { readonly devHome: string; readonly candidates: LegacyCandidate[] } | undefined
if (CLEAN_LEGACY) {
  let devHome: string
  try {
    devHome = requireDevHome('e2e-clean')
  } catch (error: unknown) {
    console.error(`  e2e-clean: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
  const { candidates, skipped } = collectLegacyCandidates(devHome)
  const byCwd = new Map<string, number>()
  for (const candidate of candidates) {
    const key = classifyCwd(candidate.cwd)
    byCwd.set(key, (byCwd.get(key) ?? 0) + 1)
  }
  console.log(`  dev home 旧测试 workspace 会话：${devHome} → ${String(candidates.length)} 条`)
  for (const [top, count] of [...byCwd].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${top}: ${String(count)}`)
  }
  if (skipped > 0) console.log(`    跳过不可解析/无 cwd 日志：${String(skipped)}`)
  if (candidates.length > 0) {
    const live = liveHoldersProblem(devHome, 'dev home')
    if (live !== null) blockers.push(live)
  }
  legacy = { devHome, candidates }
}

if (!APPLY) {
  if (blockers.length > 0) {
    for (const blocker of blockers) console.log(`  （dry-run 提示）${blocker}`)
  }
  console.log('（dry-run：未删除任何内容；确认后加 --apply）')
  process.exit(0)
}

if (blockers.length > 0) {
  for (const blocker of blockers) console.error(`  ✗ ${blocker}`)
  process.exit(2)
}

if (e2eExists) {
  for (const target of e2ePlan.deletePaths) rmSync(target, { recursive: true, force: true })
  if (e2ePlan.deletePaths.length > 0) {
    console.log(`  ✓ 已清理 runtime/e2e 顶层数据（回收 ${mb(e2eBytes)}）`)
  }
  if (e2ePlan.keptTeamSim) {
    console.log(`  · 保留 runtime/e2e/${E2E_TEAM_SIM_DIR}`)
  }
}

if (legacy !== undefined && legacy.candidates.length > 0) {
  let removed = 0
  const touchedBuckets = new Set<string>()
  for (const candidate of legacy.candidates) {
    rmSync(candidate.dir, { recursive: true, force: true })
    rmSync(join(legacy.devHome, 'storages/session_projcache/sessions', `${candidate.sessionId}.json`), { force: true })
    touchedBuckets.add(candidate.slug)
    removed += 1
  }
  for (const slug of touchedBuckets) {
    const bucket = join(legacy.devHome, 'sessions', slug)
    try {
      if (existsSync(bucket) && readdirSync(bucket).length === 0) rmSync(bucket, { recursive: true, force: true })
    } catch { /* 空桶清理失败不阻断 */ }
  }
  console.log(`  ✓ 已删除旧测试会话 ${String(removed)} 条（含匹配的 session_projcache）`)
} else if (CLEAN_LEGACY) {
  console.log('  无旧测试会话可清')
}
