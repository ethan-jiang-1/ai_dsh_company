#!/usr/bin/env node
// 状态：常驻
// 何时跑：一场会话/动议跑完后要回答「刚才哪里不对」或做整场多角色复盘时；或用户报症状、你要先读日志再猜原因时。
// 作用：从 dev home 的会话日志里折出诊断摘要——默认单会话（非 completed 的 turn、tool/result 错误、bash 非零退出、
//   被拒/非 allow 或未 decided 的审批、待答问询、team failed、present 调用、最后 assistant 正文、中断轮归因）；
//   `--tree` 展开同 workspace bucket 下的整棵 Lead→teammate/subagent 树，输出分角色与整场 token/缓存/耗时总账、
//   原生 `command/*` 与 `plugin:company/*` 留痕、4 类已知反模式体检，以及同时间窗 `company-host.log` / `company-client-errors.log` 关联；
//   `--live` 扫描当前隔离 `DSH_HOME` 的运行态账本、活 `dsh` 进程（含幽灵进程与 `session.lock` 持锁归属）、dev 黑匣子快照与近期会话。
//   只读、无模型、无浏览器；`--strict` = 有失败或非零 bash（`--live` 下为幽灵/锁冲突）即 exit 1（默认 0）；child 目录也可 `--session`。
// 用法：source tools/dev/env.sh && pnpm exec tsx probes/analyze/diagnose-probe.ts
//         [--live [--no-fetch] [--limit <n>] [--profile <p>]] [--session <slug>[/<id前缀>]] [--tree] [--json] [--home <路径>] [--strict]
//   不给 --session = 选最近更新的会话；日志优先走 pickSessionLog（zstd 多帧用 CLI 解）。
// 前置：dev home 有 sessions/（`--live` 不要求 sessions/ 已存在）；离开 dev home 时 fail-closed（requireDevHome）。
// `--home <路径>`（2026-10-23）：显式读一个**非 dev home**（如日用 `~/.dsh`——Web GUI 会话就住那儿）的会话日志。
//   只读、不加写；默认仍拒绝，必须显式点名——双 home 纪律不变，只是给「读一眼日用 home」一条正路。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { requireDevHome } from '../../tools/lib/core/runtime-home.ts'
import { pickSessionLog } from '../../tools/lib/session/session-log-generation.ts'
import { zstdText } from '../../tools/drivers/zstd.ts'
import { formatLiveProbeText, scanLiveDevState } from '../../tools/drivers/dev-process.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import { redactTokenUrls, summarizeSessionEvents, summarizeSessionTree } from '../../tools/lib/session/session-diagnose.ts'
import { evaluateMotionTrajectory } from '../../tools/lib/session/motion-trajectory-oracle.ts'

const args = process.argv.slice(2)
const USAGE = `用法：source tools/dev/env.sh && pnpm exec tsx probes/analyze/diagnose-probe.ts [--live [--no-fetch] [--limit <n>] [--profile <p>]] [--session <slug>[/<id前缀>]] [--tree] [--json] [--home <路径>] [--strict]

  （无参数）        最近更新的会话
  --live           运行态现场全景（实例账本 vs 活 dsh 进程 / session.lock 持锁 / dev 黑匣子快照 / 近期日志）
  --no-fetch       配合 --live：跳过 HTTP 拉取 /api/dev-diag/snapshot，仅读盘上账本、锁与日志
  --limit <n>      配合 --live：近期会话与黑匣子尾行上限（默认 12）
  --profile <p>    配合 --live：优先匹配的 profile 账本（默认 company）
  --session <s>    指定会话（slug 路径；child 目录也可，无 session- 前缀）
  --tree           展开同 workspace bucket 下的整棵多角色树（成本总账 + 留痕 + 反模式 + 日志关联）
  --json           机器可读摘要
  --home <dir>     显式读另一个 home（如日用 ~/.dsh）；默认 fail-closed 只认 dev home
  --strict         有失败或非零 bash（--live 下为幽灵进程或锁冲突）即 exit 1（默认 0，只读摘要）
  --help, -h       本帮助（不读会话、不打印摘要）`
if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE)
  process.exit(0)
}
// 未知参数 fail-loud：旧行为是静默忽略（`--help` 会打印一份真实摘要并 exit 0，问用法的人拿到错误答案）。
const VALUE_FLAGS = new Set(['--session', '--home', '--limit', '--profile'])
const BOOL_FLAGS = new Set(['--json', '--strict', '--tree', '--live', '--no-fetch'])
const missingValueFlags: string[] = []
const unknownArgs: string[] = []
for (let i = 0; i < args.length; i++) {
  const token = args[i]
  if (token === undefined) continue
  if (VALUE_FLAGS.has(token)) {
    const next = args[i + 1]
    if (next === undefined || next.startsWith('-')) {
      missingValueFlags.push(token)
    } else {
      i += 1
    }
    continue
  }
  if (BOOL_FLAGS.has(token)) continue
  if (token.startsWith('-')) unknownArgs.push(token)
}
if (missingValueFlags.length > 0) {
  console.error(`diagnose: 参数缺少取值：${missingValueFlags.join(', ')}（--help 看用法）`)
  process.exit(2)
}
if (unknownArgs.length > 0) {
  console.error(`diagnose: 未知参数 ${unknownArgs.join(' ')}（--help 看用法）`)
  process.exit(2)
}
const arg = (name: string): string | undefined => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? undefined : args[index + 1]
}
const JSON_OUT = args.includes('--json')
const TREE_MODE = args.includes('--tree')
const LIVE_MODE = args.includes('--live')
const NO_FETCH = args.includes('--no-fetch')
// --strict：把「摘要里有失败」变成非零退出（默认 0 保持只读摘要的兼容语义）。
const STRICT = args.includes('--strict')

const HOME_ARG = arg('home')
let home: string
if (HOME_ARG !== undefined) {
  home = resolve(HOME_ARG)
  if (!existsSync(home)) {
    console.error(`diagnose: --home 路径不存在：${home}`)
    process.exit(2)
  }
  console.error(`⚠ diagnose: 显式读非 dev home（只读）：${home}`)
} else {
  try {
    home = requireDevHome('diagnose')
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(2)
  }
}

if (LIVE_MODE) {
  if (TREE_MODE || arg('session') !== undefined) {
    console.error('diagnose: --live 不能与 --tree 或 --session 混用（--live 扫描指定 home 运行态全景）')
    process.exit(2)
  }
  const rawLimit = arg('limit')
  if (rawLimit !== undefined && !/^\d+$/u.test(rawLimit)) {
    console.error(`diagnose: --limit 需要正整数，收到 ${rawLimit}`)
    process.exit(2)
  }
  const parsedLimit = rawLimit === undefined ? 12 : Number.parseInt(rawLimit, 10)
  if (!Number.isInteger(parsedLimit) || parsedLimit <= 0) {
    console.error(`diagnose: --limit 需要正整数，收到 ${String(rawLimit)}`)
    process.exit(2)
  }
  const report = await scanLiveDevState({
    repoRoot: ROOT,
    home,
    profile: arg('profile') ?? 'company',
    limit: parsedLimit,
    fetchLive: !NO_FETCH,
  })
  const hasLiveIssue = report.lsofAvailable === false
    || (report.orphanDshHolders?.length ?? 0) > 0
    || (report.lockedSessions?.some(session => session.contentionRisk) ?? false)
  if (JSON_OUT) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log(formatLiveProbeText(report))
  }
  process.exit(STRICT && hasLiveIssue ? 1 : 0)
}

const sessionsRoot = join(home, 'sessions')
if (!existsSync(sessionsRoot)) {
  console.error(`diagnose: sessions 根不存在：${sessionsRoot}`)
  process.exit(2)
}

/** 一个会话目录的日志 mtime（没有 canonical 日志 = 0）。 */
function sessionStamp(dir: string): number {
  const picked = pickSessionLog(dir)
  if (picked === undefined) return 0
  try { return statSync(join(dir, picked.name)).mtimeMs } catch { return 0 }
}

interface SessionDirLoaded {
  readonly logPath: string
  readonly records: Record<string, unknown>[]
  readonly badLines: number
}

/** 读取一个会话目录的完整事件列表。 */
function readSessionDir(dir: string): SessionDirLoaded | null {
  const picked = pickSessionLog(dir)
  if (picked === undefined) return null
  const logPath = join(dir, picked.name)
  const text = picked.zstd ? zstdText(logPath) : readFileSync(logPath, 'utf8')
  const records: Record<string, unknown>[] = []
  let badLines = 0
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    try { records.push(JSON.parse(line) as Record<string, unknown>) } catch { badLines++ }
  }
  return { logPath, records, badLines }
}

/** 读取旋转 JSONL 日志（含 `.1` 备份，忽略损坏行）。 */
function readJsonlLog(filePath: string): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = []
  for (const path of [`${filePath}.1`, filePath]) {
    if (!existsSync(path)) continue
    try {
      for (const line of readFileSync(path, 'utf8').split('\n')) {
        if (line.trim() === '') continue
        try { rows.push(JSON.parse(line) as Record<string, unknown>) } catch { /* skip corrupt line */ }
      }
    } catch { /* skip unreadable log */ }
  }
  return rows
}

interface SessionCandidate {
  readonly slug: string
  readonly id: string
  readonly dir: string
  readonly stamp?: number
}

/** 找最近的会话目录。 */
function newestSession(): SessionCandidate | null {
  let best: (SessionCandidate & { readonly stamp: number }) | null = null
  for (const slugEntry of readdirSync(sessionsRoot, { withFileTypes: true })) {
    if (!slugEntry.isDirectory()) continue
    const slugDir = join(sessionsRoot, slugEntry.name)
    for (const sessionEntry of readdirSync(slugDir, { withFileTypes: true })) {
      if (!sessionEntry.isDirectory()) continue
      const dir = join(slugDir, sessionEntry.name)
      const stamp = sessionStamp(dir)
      if (stamp > 0 && (best === null || stamp > best.stamp)) best = { slug: slugEntry.name, id: sessionEntry.name, dir, stamp }
    }
  }
  return best
}

/** 按 `slug[/id前缀]` 找会话目录；id 前缀两态都吃（`018689c9` 与 `session-018689c9` 同义——与 orient 口径一致）；child 目录无 `session-` 前缀也收。 */
function selectedSession(selection: string): SessionCandidate {
  const slash = selection.lastIndexOf('/')
  const slug = slash === -1 ? selection : selection.slice(0, slash)
  const rawPrefix = slash === -1 ? '' : selection.slice(slash + 1)
  const prefix = rawPrefix.replace(/^session-/, '')
  const slugDir = join(sessionsRoot, slug)
  if (!existsSync(slugDir)) throw new Error(`slug 不存在：${slug}`)
  const candidates = readdirSync(slugDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => ({ slug, id: entry.name, dir: join(slugDir, entry.name) }))
    .filter(entry => sessionStamp(entry.dir) > 0)
    .filter(entry => prefix === '' || entry.id.startsWith(`session-${prefix}`) || entry.id.replace(/^session-/, '').startsWith(prefix))
    .sort((left, right) => sessionStamp(right.dir) - sessionStamp(left.dir))
  const chosen = candidates[0]
  if (chosen === undefined) throw new Error(`slug ${slug} 下没有匹配 ${rawPrefix === '' ? '任意' : rawPrefix} 的会话`)
  return chosen
}

interface CollectedDescendant {
  readonly id: string
  readonly records: Record<string, unknown>[]
  readonly log: string
  readonly badLines: number
}

/**
 * 按 `team/member` 与 `subagent/catalog` 边递归寻址同 workspace bucket 下的后代子树（严禁扫全 `$DSH_HOME`）：
 * 仅解压已登记的后代会话目录，跳过同 bucket 内的无关历史会话。
 */
function collectBucketDescendants(slugDir: string, leadId: string, leadSummary: ReturnType<typeof summarizeSessionEvents>) {
  const dirBySessionId = new Map<string, string>()
  for (const entry of readdirSync(slugDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const raw = entry.name
    dirBySessionId.set(raw, join(slugDir, raw))
    if (raw.startsWith('session-')) dirBySessionId.set(raw.slice('session-'.length), join(slugDir, raw))
  }
  const seen = new Set([leadId])
  const queue = [...leadSummary.children.map(c => c.id).filter(Boolean)]
  const collected: CollectedDescendant[] = []
  while (queue.length > 0) {
    const childId = queue.shift()
    if (!childId || seen.has(childId)) continue
    seen.add(childId)
    const dir = dirBySessionId.get(childId)
      ?? dirBySessionId.get(`session-${childId}`)
      ?? dirBySessionId.get(childId.replace(/^session-/, ''))
    if (dir === undefined) continue
    const loaded = readSessionDir(dir)
    if (loaded === null) continue
    const childSummary = summarizeSessionEvents(loaded.records, { recent: 0, ownOnly: true })
    collected.push({ id: childSummary.session.id || childId, records: loaded.records, log: loaded.logPath, badLines: loaded.badLines })
    for (const grand of childSummary.children) {
      if (grand.id && !seen.has(grand.id)) queue.push(grand.id)
    }
  }
  return collected
}

function formatTok(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

function formatMs(ms: number): string {
  if (ms >= 60_000) return `${(ms / 60_000).toFixed(1)}m`
  if (ms >= 1_000) return `${(ms / 1_000).toFixed(1)}s`
  return `${String(ms)}ms`
}

const sessionArg = arg('session')
let target: SessionCandidate | null
try {
  target = sessionArg === undefined ? newestSession() : selectedSession(sessionArg)
} catch (error: unknown) {
  console.error(`diagnose: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
}
if (target === null) {
  console.error('diagnose: 没有可读的会话日志（先跑一场会话）')
  process.exit(2)
}

const loaded = readSessionDir(target.dir)
if (loaded === null) {
  console.error(`diagnose: 会话目录没有 canonical 日志：${target.dir}`)
  process.exit(2)
}
const { logPath, records, badLines } = loaded
const summaryBase = summarizeSessionEvents(records, { recent: 1 })
const summary = { ...summaryBase, log: logPath, badLines }

if (TREE_MODE) {
  const slugDir = join(sessionsRoot, target.slug)
  const leadId = summary.session.id || target.id
  const descendants = collectBucketDescendants(slugDir, leadId, summary)
  const hostLogs = readJsonlLog(join(home, 'logs', 'company-host.log'))
  const clientErrors = readJsonlLog(join(home, 'logs', 'company-client-errors.log'))
  const treeBase = summarizeSessionTree(records, descendants, { hostLogs, clientErrors })
  const trajectoryEval = evaluateMotionTrajectory(treeBase)
  const tree = { ...treeBase, slug: target.slug, log: logPath, trajectoryEval }

  const hasStrictFailure = badLines > 0
    || tree.trajectoryEval.minefieldHits.length > 0
    || tree.nodes.some(node =>
      node.toolErrors > 0
      || node.bashNonZero > 0
      || node.nonCompletedTurns.length > 0
      || node.teamFailures.length > 0
      || node.interruptedHints.length > 0
      || node.approvals.length > 0
      || node.pendingApprovals.length > 0
      || node.pendingQuestions.length > 0
      || node.badLines > 0,
    )

  if (JSON_OUT) {
    console.log(JSON.stringify(tree, null, 2))
    process.exit(STRICT && hasStrictFailure ? 1 : 0)
  }

  const t = tree.totals
  const fa = tree.trajectoryEval.firstAttempt
  console.log(`TREE ${target.slug}/${target.id}  ROLES=${String(t.roles)}  WALL=${formatMs(t.wallClockMs)}`)
  console.log(
    `TOTALS turns=${String(t.turns)} steps=${String(t.steps)} tools=${String(t.toolCalls)} `
    + `err=${String(t.toolErrors)} nonzero=${String(t.bashNonZero)} in=${formatTok(t.inTok)} out=${formatTok(t.outTok)} `
    + `cacheRead=${formatTok(t.cacheRead)} cacheHit=${(t.cacheHitRate * 100).toFixed(1)}% maxCtx=${formatTok(t.maxContext)}`,
  )
  const toolEntries = Object.entries(t.toolCallsByName).sort((left, right) => right[1] - left[1])
  if (toolEntries.length > 0) {
    const top = toolEntries.slice(0, 8)
    const cultivationCount = t.toolCallsByName.cultivation_propose
    if (!top.some(([name]) => name === 'cultivation_propose') && cultivationCount !== undefined && cultivationCount > 0) {
      top.push(['cultivation_propose', cultivationCount])
    }
    console.log(`TOOLS ${top.map(([name, count]) => `${name}×${String(count)}`).join(' ')}`)
  }
  console.log(
    `FIRST-ATTEMPT firstOk=${String(fa.firstAttemptSucceeded)} finalOk=${String(fa.finalSuccess)} `
    + `retryMasked=${String(fa.retryMasked)} llmAttempts=${String(fa.llmAttempts)} llmRetries=${String(fa.llmRetries)} `
    + `toolErr=${String(fa.toolErrors)}`,
  )
  if (tree.trajectoryEval.minefieldHits.length === 0) {
    console.log('MINEFIELDS none')
  } else {
    console.log(`MINEFIELDS ${String(tree.trajectoryEval.minefieldHits.length)}`)
    for (const hit of tree.trajectoryEval.minefieldHits.slice(0, 10)) {
      console.log(`  - [${hit.id}] (${hit.role}) ${hit.detail}`)
    }
  }
  console.log('ROLES')
  for (const node of tree.nodes) {
    const indent = '  '.repeat(node.depth)
    console.log(
      `  ${indent}- ${node.role} (${node.id.slice(0, 12)}) depth=${String(node.depth)} `
      + `turns=${String(node.turns)} steps=${String(node.steps)} wall=${formatMs(node.wallClockMs)} `
      + `tools=${String(node.toolCalls)} err=${String(node.toolErrors)} nz=${String(node.bashNonZero)} `
      + `in=${formatTok(node.inTok)} out=${formatTok(node.outTok)} cache=${(node.cacheHitRate * 100).toFixed(1)}%`,
    )
  }
  if (tree.commands.length > 0) {
    console.log(`COMMANDS ${String(tree.commands.length)}`)
    for (const cmd of tree.commands.slice(0, 15)) {
      console.log(
        `  - [${cmd.role}] /${cmd.name} ${cmd.args} → ${cmd.outcome}`
        + (cmd.durationMs === null ? '' : ` (${formatMs(cmd.durationMs)})`),
      )
    }
  }
  if (tree.pluginRecords.length > 0) {
    console.log(`HOST TRACES ${String(tree.pluginRecords.length)}`)
    for (const rec of tree.pluginRecords.slice(0, 15)) {
      console.log(`  - [${rec.role}] ${rec.type} ${JSON.stringify(rec.data)}`)
    }
  }
  if (tree.smells.length === 0) {
    console.log('SMELLS none')
  } else {
    console.log(`SMELLS ${String(tree.smells.length)}`)
    for (const smell of tree.smells.slice(0, 15)) {
      console.log(`  - [${smell.role}] ${smell.kind}: ${JSON.stringify(smell)}`)
    }
  }
  console.log(`CORRELATED LOGS host=${String(tree.correlatedLogs.host.length)} clientErrors=${String(tree.correlatedLogs.clientErrors.length)}`)
  for (const entry of tree.correlatedLogs.host.slice(-10)) {
    console.log(`  - [host] ${entry.ts} ${entry.level.toUpperCase()} ${entry.name}: ${entry.message}`)
  }
  for (const err of tree.correlatedLogs.clientErrors.slice(-5)) {
    console.log(`  - [client] ${err.at} ${err.kind}: ${err.message}`)
  }
  if (STRICT && hasStrictFailure) process.exitCode = 1
  process.exit(process.exitCode ?? 0)
}

const failures: string[] = []
for (const hint of summary.interruptedHints) {
  const turn = unknownText(hint.turn ?? '?')
  if (hint.kind === 'waiting-user') failures.push(`turn ${turn} 等人回答（最后工具 ask_user_question；不是进程被杀/崩溃）`)
  else if (hint.kind === 'waiting-approval') failures.push(`turn ${turn} 等审批（${hint.detail === '' ? '?' : hint.detail}；不是进程被杀/崩溃）`)
  else failures.push(`turn ${turn} interrupted（有 turn/start 无 turn/end；最后工具 ${hint.detail === '' ? '?' : hint.detail}）`)
}
for (const turn of summary.nonCompletedTurns) failures.push(`turn ${String(turn.turn)} ${turn.kind}${turn.detail === '' ? '' : `：${turn.detail}`}`)
for (const error of summary.toolErrors) failures.push(`tool error ${error.toolCallId}${error.text === '' ? '' : `：${error.text}`}`)
for (const approval of summary.approvals) failures.push(`approval ${approval.toolName === '' ? '?' : approval.toolName} → ${approval.decision}`)
for (const approval of summary.pendingApprovals) {
  failures.push(`approval pending ${approval.toolName === '' ? '?' : approval.toolName}（未 decided：${approval.reason === '' ? '无原因' : approval.reason}）`)
}
for (const question of summary.pendingQuestions) failures.push(`question（${String(question.count)} 项）：${question.first}`)
for (const team of summary.teamFailures) {
  const member = unknownText(team.member)
  failures.push(`team member ${member === '' ? '?' : member} failed${team.detail === '' ? '' : `：${team.detail}`}`)
}
if (badLines > 0) failures.push(`日志有 ${String(badLines)} 行坏 JSON（已跳过）`)

if (JSON_OUT) {
  console.log(JSON.stringify(summary, null, 2))
  process.exit(STRICT && (failures.length > 0 || summary.toolNonZeroExits.length > 0) ? 1 : 0)
}

const s = summary.session
console.log(`SESSION ${target.slug}/${target.id}`)
console.log(`PRESET ${s.preset === '' ? '?' : s.preset}  CWD ${s.cwd === '' ? '?' : s.cwd}`)
if (s.parentSession !== '' || s.delegationDepth > 0) {
  console.log(`PARENT ${s.parentSession === '' ? '?' : s.parentSession}  DEPTH ${String(s.delegationDepth)}`)
}
console.log(`LOG ${logPath}${badLines > 0 ? `（${String(badLines)} 行坏 JSON 已跳过）` : ''}`)
console.log(
  `EVENTS total=${String(summary.total)} turns=${String(summary.turns)} steps=${String(summary.stats.steps)} `
  + `interrupted=${String(summary.interruptedTurns.length)} nonCompleted=${String(summary.nonCompletedTurns.length)} `
  + `toolCalls=${String(summary.toolCalls.total)} toolErrors=${String(summary.toolErrors.length)} `
  + `nonzero=${String(summary.toolNonZeroExits.length)} approvals=${String(summary.approvals.length)} `
  + `pendingApprovals=${String(summary.pendingApprovals.length)} pendingQuestions=${String(summary.pendingQuestions.length)} `
  + `presentCalls=${String(summary.presentCalls.length)}`,
)
if (Array.isArray(summary.children) && summary.children.length > 0) {
  console.log(`CHILDREN ${String(summary.children.length)}`)
  for (const child of summary.children) {
    const who = child.name !== '' ? child.name : (child.label || child.id)
    const meta = [child.mode, child.phase].filter(Boolean).join(', ')
    const labelSuffix = child.label !== '' && child.name !== ''
      ? `：${redactTokenUrls(child.label).slice(0, 120)}`
      : ''
    console.log(`  - ${who} (${child.id})${meta ? ` [${meta}]` : ''}${labelSuffix}`)
  }
}
if (summary.toolCalls.total > 0) {
  const top = Object.entries(summary.toolCalls.byName).sort((left, right) => right[1] - left[1]).slice(0, 6)
  console.log(`TOOLS ${top.map(([name, count]) => `${name}×${String(count)}`).join(' ')}`)
}
if (summary.commands.length > 0) {
  console.log(`COMMANDS ${String(summary.commands.length)}`)
  for (const cmd of summary.commands.slice(0, 6)) {
    console.log(`  - /${cmd.name} ${cmd.args} → ${cmd.outcome}${cmd.durationMs === null ? '' : ` (${formatMs(cmd.durationMs)})`}`)
  }
}
if (summary.pluginRecords.length > 0) {
  console.log(`HOST TRACES ${String(summary.pluginRecords.length)}`)
  for (const rec of summary.pluginRecords.slice(0, 6)) {
    console.log(`  - ${rec.type} ${JSON.stringify(rec.data)}`)
  }
}
if (summary.smells.length > 0) {
  console.log(`SMELLS ${String(summary.smells.length)}`)
  for (const smell of summary.smells.slice(0, 6)) {
    console.log(`  - ${smell.kind}: ${JSON.stringify(smell)}`)
  }
}
if (summary.toolNonZeroExits.length > 0) {
  console.log(`NONZERO ${String(summary.toolNonZeroExits.length)}（bash 非零退出；不都是故障，逐条看）`)
  for (const exit of summary.toolNonZeroExits.slice(0, 8)) {
    console.log(`  - ${exit.toolCallId} exit ${String(exit.code)}${exit.text === '' ? '' : `：${redactTokenUrls(exit.text).slice(0, 200)}`}`)
  }
}
if (failures.length === 0) console.log('FAILURES none')
else {
  console.log('FAILURES')
  for (const failure of failures) console.log(`  - ${redactTokenUrls(failure)}`)
}
if (summary.presentCalls.length > 0) console.log(`PRESENT calls=${String(summary.presentCalls.length)}`)
const firstAssistant = summary.lastAssistant[0]
if (firstAssistant !== undefined) {
  console.log('LAST ASSISTANT')
  for (const line of firstAssistant.split('\n')) console.log(`  ${redactTokenUrls(line)}`)
}
if (STRICT && (failures.length > 0 || summary.toolNonZeroExits.length > 0)) process.exitCode = 1
