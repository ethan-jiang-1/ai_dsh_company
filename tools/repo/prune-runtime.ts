#!/usr/bin/env node
// 状态：常驻
// 何时跑：每 1–2 周维护、或 `du -sh runtime` 明显变大时；默认 dry-run，`--apply` 才删。
// 作用：按四档清扫 `runtime/` 生成物——短 TTL 临时/诊断（1d）、中 TTL 叶子会话/报告/日志（7d）、
//   可选工具缓存（--include-cache）与未登记顶层项审计/清理（--prune-unregistered）；
//   三条留人：① 被 tracked markdown 引用；② git tracked；③ 未到天数。
// 用法：pnpm exec tsx tools/repo/prune-runtime.ts [--days 7] [--tmp-days 1] [--include-cache] [--include-browsers]
//       [--prune-unregistered] [--reset-rehearsal] [--apply]
// 退出码：0 = 正常；2 = 参数错误或环境不满足（git 不可用）。
import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, readdirSync, readFileSync, rmSync, type Stats } from 'node:fs'
import { join } from 'node:path'
import {
  findUnregisteredRuntimeEntries,
  isProtectedUnregisteredRuntimeEntry,
  markdownReferencesPath,
  selectPrunable,
  UNREGISTERED_RUNTIME_MIN_DAYS,
  type PrunableCandidate,
} from '../lib/core/prune-runtime.ts'
import { ensureRehearsalWorkspace } from '../lib/core/rehearsal.ts'
import { RUNTIME_TOP_DIRS, repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(`用法：pnpm exec tsx tools/repo/prune-runtime.ts [选项]

默认 dry-run（只打印清理与未登记审计计划）；加 --apply 才真正删除。
  --days <N>              会话、web-logs 与 reports 保留天数（默认 7）
  --tmp-days <N>          tmp、harness-home/{tmp,logs,diagnosis,replay-*} 保留天数（默认 1）
  --include-cache         同时清 runtime/cache/* 与 harness-home/cache/*
  --include-browsers      同时清 runtime/pw-browsers/*（约 300MB，默认保留）
  --prune-unregistered    同时清 runtime/ 下未登记在 RUNTIME_TOP_DIRS 的顶层项（有最小年龄门槛；backups/deploy 等受保护）
  --unregistered-days <N> 未登记顶层项的最小年龄（默认 30）
  --reset-rehearsal       清空 runtime/rehearsal-workspace 并用 rehearsal-init 重建干净参考盘
  --apply                 执行删除/重建`)
  process.exit(0)
}

const VALUE_FLAGS = new Set(['--days', '--tmp-days', '--unregistered-days'])
const BOOL_FLAGS = new Set(['--apply', '--include-cache', '--include-browsers', '--prune-unregistered', '--reset-rehearsal'])
for (let i = 0; i < args.length; i += 1) {
  const token = args[i] ?? ''
  if (VALUE_FLAGS.has(token)) {
    const val = args[i + 1]
    if (val === undefined || val.startsWith('--')) {
      console.error(`prune-runtime: ${token} 需要数值参数`)
      process.exit(2)
    }
    i += 1
    continue
  }
  if (!BOOL_FLAGS.has(token)) {
    console.error(`prune-runtime: 未知参数 ${token}（传 --help 查看用法）`)
    process.exit(2)
  }
}

const arg = (name: string, fallback: string): string => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : (args[index + 1] ?? fallback)
}
const DAYS = Number(arg('days', '7'))
const TMP_DAYS = Number(arg('tmp-days', '1'))
const APPLY = args.includes('--apply')
const INCLUDE_CACHE = args.includes('--include-cache')
const INCLUDE_BROWSERS = args.includes('--include-browsers')
const PRUNE_UNREGISTERED = args.includes('--prune-unregistered')
const UNREGISTERED_DAYS = Number(arg('unregistered-days', String(UNREGISTERED_RUNTIME_MIN_DAYS)))
const RESET_REHEARSAL = args.includes('--reset-rehearsal')
if (!Number.isFinite(DAYS) || DAYS <= 0) { console.error('prune-runtime: --days 必须是正数'); process.exit(2) }
if (!Number.isFinite(TMP_DAYS) || TMP_DAYS < 0) { console.error('prune-runtime: --tmp-days 必须是非负数'); process.exit(2) }
if (!Number.isFinite(UNREGISTERED_DAYS) || UNREGISTERED_DAYS <= 0) { console.error('prune-runtime: --unregistered-days 必须是正数'); process.exit(2) }

const git = (...gitArgs: readonly string[]): string => {
  const res = spawnSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8' })
  if (res.status !== 0) {
    console.error(`prune-runtime: git ${gitArgs.join(' ')} 失败`)
    process.exit(2)
  }
  return res.stdout
}

const tracked = new Set(git('ls-files', 'runtime').split('\n').filter(Boolean))
const mdText = git('ls-files', '*.md')
  .split('\n')
  .filter(Boolean)
  .map((relPath) => {
    try { return readFileSync(join(ROOT, relPath), 'utf8') } catch { return '' }
  })
  .join('\n')

const makeCandidate = (relPath: string, { days, tier }: { readonly days: number; readonly tier: string }): PrunableCandidate => ({
  path: relPath,
  mtimeMs: lstatSync(join(ROOT, relPath)).mtimeMs,
  tracked: [...tracked].some(item => item === relPath || item.startsWith(`${relPath}/`)),
  referenced: markdownReferencesPath(mdText, relPath),
  days,
  tier,
})

const collectChildren = (
  rootRel: string,
  { days, tier }: { readonly days: number; readonly tier: string },
  out: PrunableCandidate[],
): void => {
  const abs = join(ROOT, rootRel)
  if (!existsSync(abs)) return
  for (const name of readdirSync(abs)) {
    out.push(makeCandidate(`${rootRel}/${name}`, { days, tier }))
  }
}

const candidates: PrunableCandidate[] = []

// ① 短 TTL（tmp / logs / diagnosis / replay-*）
const SHORT_TTL_ROOTS = [
  'runtime/tmp',
  'runtime/harness-home/tmp',
  'runtime/harness-home/logs',
  'runtime/harness-home/diagnosis',
  'runtime/harness-home/replay-runs',
  'runtime/harness-home/replay-diagnosis',
  'runtime/harness-home/probe-evidence',
]
if (existsSync(join(ROOT, 'runtime/harness-home'))) {
  for (const name of readdirSync(join(ROOT, 'runtime/harness-home'))) {
    if (/(^|-)evidence(-|$)/.test(name) && name !== 'probe-evidence') SHORT_TTL_ROOTS.push(`runtime/harness-home/${name}`)
  }
}
for (const rootRel of SHORT_TTL_ROOTS) collectChildren(rootRel, { days: TMP_DAYS, tier: 'tmp' }, candidates)

// ② 中 TTL：输出/日志
for (const rootRel of ['runtime/web-logs', 'runtime/reports/eval', 'runtime/reports/feedback-drafts', 'runtime/reports/test', 'runtime/reports/goals']) {
  collectChildren(rootRel, { days: DAYS, tier: 'output' }, candidates)
}

// ③ 中 TTL：sessions 必须按叶子 <slug>/<session-id> 判 mtime（避免单次新建会话刷新整个 bucket mtime）
const sessionsRoot = 'runtime/harness-home/sessions'
const sessionCandidates: PrunableCandidate[] = []
if (existsSync(join(ROOT, sessionsRoot))) {
  for (const bucket of readdirSync(join(ROOT, sessionsRoot))) {
    const bucketRel = `${sessionsRoot}/${bucket}`
    const bucketAbs = join(ROOT, bucketRel)
    let bucketStat: Stats
    try { bucketStat = lstatSync(bucketAbs) } catch { continue }
    if (!bucketStat.isDirectory() || bucketStat.isSymbolicLink()) {
      sessionCandidates.push(makeCandidate(bucketRel, { days: DAYS, tier: 'session' }))
      continue
    }
    const children = readdirSync(bucketAbs)
    if (children.length === 0) continue
    for (const sessionId of children) {
      sessionCandidates.push(makeCandidate(`${bucketRel}/${sessionId}`, { days: DAYS, tier: 'session' }))
    }
  }
}
candidates.push(...sessionCandidates)

// ④ 可选缓存 / 浏览器
if (INCLUDE_CACHE) {
  collectChildren('runtime/cache', { days: 0, tier: 'cache' }, candidates)
  collectChildren('runtime/harness-home/cache', { days: 0, tier: 'cache' }, candidates)
}
if (INCLUDE_BROWSERS) {
  collectChildren('runtime/pw-browsers', { days: 0, tier: 'browsers' }, candidates)
}

// ⑤ 顶层未登记审计
const topEntries = existsSync(join(ROOT, 'runtime')) ? readdirSync(join(ROOT, 'runtime')) : []
const unregistered = findUnregisteredRuntimeEntries(topEntries, RUNTIME_TOP_DIRS)
if (PRUNE_UNREGISTERED) {
  for (const name of unregistered) {
    // BUG-1143：显式保护名单永不自动删；其余未登记项也要过最小年龄门槛（不再 days:0 立即删）。
    if (isProtectedUnregisteredRuntimeEntry(name)) continue
    candidates.push(makeCandidate(`runtime/${name}`, { days: UNREGISTERED_DAYS, tier: 'unregistered' }))
  }
}

const now = Date.now()
const primaryResult = selectPrunable(candidates, { now, days: DAYS })

// ⑥ 孤儿 session_projcache（对应的会话已不在或已在本次 drop 清单中）
const droppedSessionPaths = new Set(primaryResult.drop.filter(row => row.tier === 'session').map(row => row.path))
const survivingSessionIds = new Set(
  sessionCandidates
    .filter(row => !droppedSessionPaths.has(row.path))
    .map(row => row.path.split('/').pop()),
)
const projCacheRoot = 'runtime/harness-home/storages/session_projcache/sessions'
const projCandidates: PrunableCandidate[] = []
if (existsSync(join(ROOT, projCacheRoot))) {
  for (const name of readdirSync(join(ROOT, projCacheRoot))) {
    const id = name.replace(/\.json$/, '')
    if (!survivingSessionIds.has(id)) {
      projCandidates.push(makeCandidate(`${projCacheRoot}/${name}`, { days: DAYS, tier: 'projcache' }))
    }
  }
}
const projResult = selectPrunable(projCandidates, { now, days: DAYS })

const drop = [...primaryResult.drop, ...projResult.drop]
const keep = [...primaryResult.keep, ...projResult.keep]

// 不跟符号链接（replay-runs 里的 node_modules 有断链，statSync 会 ENOENT）
const sizeOf = (relPath: string): number => {
  let stat: Stats
  try { stat = lstatSync(join(ROOT, relPath)) } catch { return 0 }
  if (stat.isSymbolicLink()) return 0
  if (!stat.isDirectory()) return stat.size
  let total = 0
  try {
    for (const entry of readdirSync(join(ROOT, relPath))) total += sizeOf(`${relPath}/${entry}`)
  } catch {
    return total
  }
  return total
}
const sizes = new Map(drop.map(row => [row.path, sizeOf(row.path)]))
const unregSizes = new Map(unregistered.map(name => [name, sizeOf(`runtime/${name}`)]))
const bytes = [...sizes.values()].reduce((sum, value) => sum + value, 0)
const mb = (value: number): string => `${(value / 1024 / 1024).toFixed(1)}M`

console.log(`prune-runtime: runtime/ 清扫扫描（sessions/outputs >${String(DAYS)}d · tmp/logs >${String(TMP_DAYS)}d · ${APPLY ? 'APPLY' : 'dry-run'}）`)
console.log(`  候选 ${String(candidates.length + projCandidates.length)} · 可删 ${String(drop.length)}（${mb(bytes)}）· 留 ${String(keep.length)}`)
for (const row of drop) console.log(`  DEL  [${row.tier ?? 'data'}] ${row.path}  ${mb(sizes.get(row.path) ?? 0)}`)
const reasons: Record<string, number> = {}
for (const row of keep) reasons[row.reason] = (reasons[row.reason] ?? 0) + 1
console.log(`  留人原因：${Object.entries(reasons).map(([reason, count]) => `${reason}×${String(count)}`).join(' · ') || '无'}`)
if (unregistered.length > 0 && !PRUNE_UNREGISTERED) {
  console.log('  ⚠ 未登记顶层项（加 --prune-unregistered 可纳入清理）：')
  for (const name of unregistered) console.log(`    UNREGISTERED  runtime/${name}  ${mb(unregSizes.get(name) ?? 0)}`)
}
if (RESET_REHEARSAL) {
  const rehearsalPath = join(ROOT, 'runtime/rehearsal-workspace')
  const extras = existsSync(rehearsalPath)
    ? readdirSync(rehearsalPath).filter(name => name !== '.dsh-company')
    : []
  console.log(`  排练盘重建：runtime/rehearsal-workspace（额外残留项：${extras.length > 0 ? extras.join(', ') : '无'}）`)
}

if (!APPLY) {
  console.log('  （dry-run：确认后加 --apply 执行）')
  process.exit(0)
}

for (const row of drop) rmSync(join(ROOT, row.path), { recursive: true, force: true })
let prunedBuckets = 0
if (existsSync(join(ROOT, sessionsRoot))) {
  for (const bucket of readdirSync(join(ROOT, sessionsRoot))) {
    const abs = join(ROOT, sessionsRoot, bucket)
    let stat: Stats
    try { stat = lstatSync(abs) } catch { continue }
    if (stat.isDirectory() && !stat.isSymbolicLink() && readdirSync(abs).length === 0) {
      rmSync(abs, { recursive: true, force: true })
      prunedBuckets += 1
    }
  }
}
if (RESET_REHEARSAL) {
  rmSync(join(ROOT, 'runtime/rehearsal-workspace'), { recursive: true, force: true })
  ensureRehearsalWorkspace(ROOT)
}
const bucketText = prunedBuckets > 0 ? ` + ${String(prunedBuckets)} 个空会话桶` : ''
console.log(`  ✓ 已删除 ${String(drop.length)} 项${bucketText}，回收 ${mb(bytes)}${RESET_REHEARSAL ? '；排练盘已重建' : ''}`)
