#!/usr/bin/env node
// 状态：常驻
// 交付物三态判据的**运行场入口**（R4「成品流程」轮）。
// 何时跑：交付物三态判据或 company-workspace/deliverables 改动后；维护者按需跑（缺 DSH_HOME 自拒），不进 verify
//
// 与 `tests/tools/deliverables.spec.ts` 的分工（guides/dev-loop §9.1 分层纪律）：
//   - 回归层（vitest）守判据本身，只读**明文**归档日志，秒级、无 key；
//   - 本脚本跑**运行场**——`company-workspace/` + `$DSH_HOME/sessions/`，那里的日志是
//     多帧 zstd，由 `tools/drivers/zstd.mjs` 的 Node 24 原生多帧解码器读取（零外部CLI依赖）。
//   判据逻辑一份，两处复用：形状与身份 = `tools/lib/company/deliverables.ts`，
//   声明对账 = `checks/lib/deliverables-audit.ts`（2026-10-16 第三轮结构收敛按域拆出）。
//
// 用法：
//   source tools/dev/env.sh && tsx checks/audit/deliverables-check.ts
//   tsx checks/audit/deliverables-check.ts --workspace snapshots/replay/r1-motion/workspace.expected \
//        --sessions snapshots/replay/r1-motion --legacy-flat      # 审已归档快照（平铺旧形状）
//   tsx checks/audit/deliverables-check.ts --workspace snapshots/replay/r4-motion/workspace.expected \
//        --sessions snapshots/replay/r4-motion --only support-sla-page   # 审快照里本轮那一件
//   tsx checks/audit/deliverables-check.ts --evidence-from 2026-10-01   # 声明「该日期前的日志不可得」
//   tsx checks/audit/deliverables-check.ts --json   # 人类报告 + 最后一行 JSON 判词（assessed/finals/presented/violations/warnings）
//        ⇒ 该期内无 present 背书的成品降为观察项 present-evidence-missing（不判红；BUG-019）
//
// ⚠ 审归档快照必须配 `--only <slug>`：快照的 `workspace.expected/` 是**整盘拷贝**，而
//   `sessions/` 只装本轮日志——不给作用域会把历史成品误报成"无 Lead 背书"（输入不成对）。
//   整盘审计请跑运行场（默认档：真日志全在 $DSH_HOME）。
//
// 退出码：0 = 零违规；1 = 有违规；2 = 无法判定（工作区缺失等，--json 时判词带 assessed:false + reason）。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { pickSessionLog } from '../../tools/lib/session/session-log-generation.ts'
import { sessionStoreKey } from '../../tools/lib/session/session-store-key.ts'
import { zstdText } from '../../tools/drivers/zstd.mjs'
import { requireDevHome } from '../../tools/lib/core/runtime-home.ts'
import {
  WARNING,
  ACTIVE_ROOT,
  ARCHIVE_ROOT,
  isPlaceholderClaim,
} from '../../tools/lib/company/deliverables.ts'
import {
  VIOLATION,
  RUN_BUNDLE_DIRNAME,
  auditDeliverables,
  metaLedgerFindings,
  normalizeOnlySlug,
  parseAuditCliArgs,
  parseSessionLog,
  partitionArchiveViolations,
  presentResultRows,
  resolveRunRoots,
  uncoveredPendingMaterial,
  type AuditedSession,
} from '../lib/deliverables-audit.ts'
import { parseAssignments } from '../../tools/lib/company/candidate-scan.ts'

interface ScheduleTaskRow {
  readonly record?: { readonly title?: unknown; readonly prompt?: unknown }
  readonly title?: unknown
  readonly prompt?: unknown
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

const CLI = parseAuditCliArgs(process.argv.slice(2), {
  valueFlags: ['--workspace', '--sessions', '--only', '--evidence-from'],
  boolFlags: ['--legacy-flat', '--json'],
})
if (CLI.help) {
  console.log(
    '用法：tsx checks/audit/deliverables-check.ts [--workspace <dir>] [--sessions <dir>] '
    + '[--only <slug|YYYY-MM-DD-slug>] [--evidence-from YYYY-MM-DD] [--legacy-flat] [--json]',
  )
  process.exit(0)
}
if (!CLI.ok) {
  console.error(`deliverables-check: 未知或缺少参数值的参数：${CLI.unknown.join(' ')}（--help 看用法）`)
  process.exit(2)
}

const LEGACY_FLAT = CLI.bools.has('--legacy-flat')
/** 只审一个交付物（支持裸 slug 或 YYYY-MM-DD-<slug> 目录名，BUG-422）。 */
const RAW_ONLY = CLI.values.get('--only')
const ONLY_SLUG = normalizeOnlySlug(RAW_ONLY)
/** 证据可得性（BUG-019）：声明「该日期之前的会话日志不可得」⇒ 该期内无 present 背书的成品降观察档。 */
const EVIDENCE_FROM = CLI.values.get('--evidence-from')
/** 机器可读摘要（成品目录生成器用）：人类报告之后追加一行 `JSON:{...}`。 */
const JSON_OUT = CLI.bools.has('--json')

const workspaceRel = CLI.values.get('--workspace') ?? 'company-workspace'
const workspace = resolve(ROOT, workspaceRel)
if (!existsSync(workspace)) {
  console.error(`deliverables-check: 工作区不存在：${workspace}`)
  // 无法判定 = exit 2，且判词里说清原因（消费者据此 fail-closed，不再嗅 stderr 词）。
  if (JSON_OUT) {
    console.log(`JSON:${JSON.stringify({ assessed: false, reason: 'workspace-missing', workspace: workspaceRel })}`)
  }
  process.exit(2)
}

// v3 布局把两个根拆开了（BUG-286）：文件根装 deliverables/，会话根仍按**外层** workspace 分组。
// 探测放在入口（唯一做 I/O 的地方），选择规则由 lib 的 resolveRunRoots 决定（纯函数、可测）。
const roots = resolveRunRoots({
  workspace,
  bundleDeliverables: [ACTIVE_ROOT, ARCHIVE_ROOT].some(dir => existsSync(join(workspace, RUN_BUNDLE_DIRNAME, dir))),
  flatDeliverables: [ACTIVE_ROOT, ARCHIVE_ROOT].some(dir => existsSync(join(workspace, dir))),
})
const { workspaceRoot, companyRoot } = roots

/** 递归列出工作区下的文件相对路径（正斜杠）。 */
function listFiles(dir: string, base = dir, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) listFiles(path, base, out)
    else out.push(path.slice(base.length + 1).replaceAll('\\', '/'))
  }
  return out
}

interface SessionSource {
  readonly dirs: readonly string[]
  readonly files: readonly string[]
  readonly sessionRoot?: string
}

/**
 * 定位会话日志来源。
 * - `--sessions <dir>`：读该目录下的明文 `.jsonl`（`sessions/` 子目录也认）；
 * - 否则按 `$DSH_HOME` + 工作区绝对路径的目录名映射（DSH 的 per-workspace 分组）。
 */
function sessionLogs(): SessionSource {
  const explicit = CLI.values.get('--sessions')
  if (explicit !== undefined) {
    const dir = resolve(ROOT, explicit)
    const found: string[] = []
    const consider = (d: string): void => {
      if (!existsSync(d)) return
      for (const name of readdirSync(d)) if (name.endsWith('.jsonl')) found.push(join(d, name))
    }
    consider(dir)
    consider(join(dir, 'sessions'))
    return { dirs: [dir], files: found }
  }

  let home: string
  try {
    home = requireDevHome('deliverables-check')
  } catch (error: unknown) {
    console.error(`${errorMessage(error)}；或用 --sessions 指定明文归档日志目录`)
    process.exit(2)
  }
  const sessionRoot = join(home, 'sessions', sessionStoreKey(workspaceRoot))
  if (!existsSync(sessionRoot)) {
    console.error(`deliverables-check: 该工作区还没有会话目录：${sessionRoot}`)
    process.exit(2)
  }
  return { dirs: [sessionRoot], files: [], sessionRoot }
}

const source = sessionLogs()

/** 解一份会话日志：明文直读；`.zstd` 走纯 Node 24 多帧解码器。 */
function readSessionText(file: string): string {
  if (!file.endsWith('.zstd')) return readFileSync(file, 'utf8')
  try {
    return zstdText(file, { maxBuffer: 256 * 1024 * 1024 })
  } catch (error: unknown) {
    console.error(`deliverables-check: 解压失败：${file}\n  ${errorMessage(error)}`)
    process.exit(2)
  }
}

const sessions: AuditedSession[] = []
if (source.files.length > 0) {
  for (const file of source.files) sessions.push(parseSessionLog(readSessionText(file)))
} else if (source.sessionRoot !== undefined) {
  // --sessions 明文目录里一个 .jsonl 都没有 = 零会话（合法态，不是错误）——空目录不落这条路径。
  for (const sessionDir of readdirSync(source.sessionRoot, { withFileTypes: true })) {
    if (!sessionDir.isDirectory()) continue
    const dir = join(source.sessionRoot, sessionDir.name)
    const log = pickSessionLog(dir)
    if (log === undefined) continue
    sessions.push(parseSessionLog(readSessionText(join(dir, log.name))))
  }
}

const workspaceFiles = listFiles(companyRoot)
// ⚠ fail-loud：工作区里一份 `deliverables/` 下的文件都找不到 ⇒ 几乎肯定是 `--workspace` 指错了
// 层级（实测（R4）：指到 `company-workspace/deliverables` 本身时，相对路径全部丢掉 `deliverables/`
// 前缀，判据会把**所有** Lead 声明报成 dangling —— 结论全假但不报错）。
if (!workspaceFiles.some(file => file.startsWith('deliverables/') || file.startsWith('deliverables-archive/'))) {
  console.error(
    `deliverables-check: ${workspaceRel} 下找不到任何 deliverables(-archive)/ 文件。\n`
    + '  --workspace 要给**含 deliverables/ 的工作区根**（如 company-workspace），不是 deliverables/ 本身。\n'
    + `  已探到的两个根：外层 workspace = ${workspaceRoot}；文件根 = ${companyRoot}`
    + '（v3 数据应在 <工作区根>/.dsh-company/deliverables 下）。',
  )
  process.exit(2)
}

const result = auditDeliverables({
  workspaceFiles,
  sessions,
  legacyFlat: LEGACY_FLAT,
  presentPrefix: roots.presentPrefix,
  ...(ONLY_SLUG === undefined ? {} : { onlySlug: ONLY_SLUG }),
  ...(EVIDENCE_FROM === undefined ? {} : { evidenceMissingBefore: EVIDENCE_FROM }),
})

// 观察项②（本脚本侧，不进纯逻辑库）：盘上每个 slug 都该在动议台账里有行。
// 为什么（2026-09-26 实测）：sea-entry-2026 与 renewal-y-2026 的产物进了真盘、也 present 过，
// 却**没有台账行**——台账是"经营历史唯一事实家"，缺行 = 历史有洞。
// 只警告不判红：动议跑完到轮末收敛之间，台账行本来就还没写（收敛时才补）。
const ledgerPath = join(companyRoot, 'kb/motion-ledger.md')
const ledgerSlugs = new Set<string>()
const ledgerDateBySlug = new Map<string, string>()
if (existsSync(ledgerPath)) {
  for (const line of readFileSync(ledgerPath, 'utf8').split('\n')) {
    const m = /^\|\s*([a-z0-9][a-z0-9-]*)\s*\|\s*(\d{4}-\d{2}-\d{2}|date-pending)/.exec(line)
    if (m?.[1] === undefined || m[2] === undefined || m[1] === 'slug') continue
    ledgerSlugs.add(m[1])
    ledgerDateBySlug.set(m[1], m[2])
  }
}
const onDiskSlugs = [...new Set([...result.finals, ...result.drafts].map(row => row.slug))].sort()
const unledgered = onDiskSlugs.filter(slug => !ledgerSlugs.has(slug))
const warnings = [...result.warnings]
if (existsSync(ledgerPath) && unledgered.length > 0) {
  warnings.push({
    code: WARNING.SLUG_UNLEDGERED,
    detail:
      `盘上有目录但 \`kb/motion-ledger.md\` 没有行的 slug：${unledgered.join(', ')}`
      + '——台账是经营历史的唯一事实家；轮末收敛时补行（跑完未收敛期间出现属正常）',
  })
}

const leadSessions = sessions.filter(s => s.delegationDepth === 0 && s.agentPreset === 'ceo').length

// 观察项③（R0-2 claim=acknowledged，2026-10-03）：开场抢注登记面——谁占了这个 slug 的哪个坑。
// 判据 = lib 的 isPlaceholderClaim（首行一字不差「claim=acknowledged, not a draft」）；只登记不判红：
// 占位稿是过程稿的合法形状，它取代的是"文件存在 ≠ 认领"下无从查起的口头抢注。
const claims: string[] = []
for (const row of result.drafts) {
  const bodyPath = join(companyRoot, row.path)
  if (!existsSync(bodyPath)) continue
  if (isPlaceholderClaim(readFileSync(bodyPath, 'utf8'))) claims.push(`${row.slug}/${row.path.split('/').pop()}`)
}
if (claims.length > 0) {
  warnings.push({
    code: WARNING.PLACEHOLDER_CLAIMS,
    detail:
      `claim=acknowledged 的抢注登记：${claims.join('；')}`
      + '——占坑 = 开场先落 `drafts/<角色>.md` 首行「claim=acknowledged, not a draft」；真正出稿时换掉占位首行',
  })
}

const violations = [...result.violations]
// ── meta.md 户口面（布局卡 B1，2026-10-03 拍板：meta 是家、台账过渡期人工 + 一致性观察）──
// 形状红：parse/validate 判据在 lib（validateMeta）；观察三项：final-without-meta（T-9）、
// 结果留空（存量回填态）、kickoff 与台账日期不一致（两笔账对不上）。
// 判据纯逻辑 = lib metaLedgerFindings（keyless spec 在 tests/tools/deliverables-audit.spec.ts）；
// 本脚本只做 IO（读 meta 正文）与分档（violation → violations / warning → warnings）。
const metaLedger = metaLedgerFindings({
  finalSlugs: [...new Set(result.finals.map(f => f.slug))],
  metas: result.metas,
  ledgerDateBySlug,
  readMeta: (relPath) => {
    const bodyPath = join(companyRoot, relPath)
    return existsSync(bodyPath) ? readFileSync(bodyPath, 'utf8') : undefined
  },
})
const metaBySlug = metaLedger.metas
for (const finding of metaLedger.results) {
  if (finding.kind === 'violation') {
    violations.push({ code: finding.code, path: finding.path ?? '', detail: finding.detail })
  } else {
    warnings.push({ code: finding.code, detail: finding.detail })
  }
}

// 反向门禁（布局卡评审修正 6，2026-10-04 补落）：present 在而结果≠终态 → 红——
// present 是收口动作，收了口状态必须落终态词（留空/进行中 = P6 病复发：结果靠自觉回写没人盯）。
// 判据纯逻辑 = lib presentResultRows（keyless spec 在 tests/tools/deliverables-audit.spec.ts）；无 meta 不在射程（T-9 观察项管）。
const metaResultBySlug = new Map([...metaBySlug].map(([slug, meta]) => [slug, meta.fields.get('result') ?? '']))
for (const row of presentResultRows(result.leadFinalSlugs, metaResultBySlug)) {
  violations.push({
    code: VIOLATION.PRESENT_RESULT_NOT_FINAL,
    path: `deliverables/${row.slug}/final.md`,
    detail:
      `Lead present 过 \`${row.slug}\` 的成品，但 meta「结果」=「${row.result === '' ? '（留空）' : row.result}」`
      + '非终态（词表 = lib META_FINAL_RESULTS）——收口动作已发生，状态必须落终态',
  })
}

console.log(
  `deliverables-check: ${workspaceRel}${LEGACY_FLAT ? '（平铺旧形状口径）' : ''}`
  + (ONLY_SLUG === undefined ? '' : `（只审 ${ONLY_SLUG}）`),
)
// 两个根不同就是 v3 布局；把它们印出来，否则「审的是哪个盘」只能靠猜（BUG-286 的误判来源之一）。
if (companyRoot !== workspaceRoot) {
  console.log(
    `  根：外层 workspace ${workspaceRoot} ／ 文件根 ${companyRoot}`
    + `（present 路径前缀 ${roots.presentPrefix || '（无）'}）`,
  )
}
console.log(`  会话日志 ${String(sessions.length)} 份（其中 Lead ${String(leadSessions)} 份）`)
console.log(`  成品 ${String(result.finals.length)} 份：${result.finals.map(f => f.path).join(' / ') || '（无）'}`)
console.log(`  过程稿 ${String(result.drafts.length)} 份`)
if (result.sources.length > 0) console.log(`  取证源 ${String(result.sources.length)} 份（drafts/sources/，HITL 落盘点）`)
const materialDirs = Object.keys(result.materials)
if (materialDirs.length > 0) {
  const materialCount = materialDirs.reduce((n, d) => n + (result.materials[d]?.length ?? 0), 0)
  const dirSummary = materialDirs.map(d => `${d}/ ×${String(result.materials[d]?.length ?? 0)}`).join('，')
  console.log(`  过程物料 ${String(materialCount)} 份（drafts/ 主题子目录：${dirSummary}）`)
}
// 事实阻塞闸门④审计（2026-10-10）：drafts 出现「pending-sources」ASSIGN 行 ⇒ schedule.json 必须有
// `pending-sources·<slug>·…` 任务为证（title/prompt 点名该 T 号，或写明"全部缺料"）——无锚 = 行动幻觉
// （口头"已立提醒"，卡兹克案实证）。锚粒度 = 判据唯一家 checks/lib/deliverables-audit.ts（BUG-028）。
{
  let scheduleTasks: ScheduleTaskRow[] = []
  try {
    const schedulePath = join(requireDevHome('deliverables-check'), 'storages', 'schedule.json')
    if (existsSync(schedulePath)) {
      const parsed: unknown = JSON.parse(readFileSync(schedulePath, 'utf8'))
      const tasksMap = asRecord(asRecord(parsed)?.tables)?.tasks
      const tasksObj = asRecord(tasksMap)
      if (tasksObj !== null) {
        scheduleTasks = Object.values(tasksObj).filter(
          (row): row is ScheduleTaskRow => row !== null && typeof row === 'object',
        )
      }
    }
  } catch { /* 无 dev home = 空库 ⇒ pending-sources 全未锚（fail-closed，与闸门④同向） */ }
  let pendingSeen = 0
  // 同一 slug 的锚只算一次：锚表述的是该 slug 的跟进面，不是某条 ASSIGN 行的专属物（BUG-028）。
  const anchorsBySlug = new Map<string, boolean>()
  for (const draft of result.drafts.filter(row => row.role === 'ceo')) {
    const body = readFileSync(join(companyRoot, draft.path), 'utf8')
    const pending = parseAssignments(body).filter(t => t.status === 'pending-sources')
    if (pending.length === 0) continue
    pendingSeen += pending.length
    const depsById = Object.fromEntries(pending.map(t => [t.id, t.deps]))
    const uncovered = uncoveredPendingMaterial(pending.map(t => t.id), scheduleTasks, draft.slug, depsById)
    if (uncovered.length === 0) continue
    if (anchorsBySlug.has(draft.slug)) continue
    anchorsBySlug.set(draft.slug, true)
    violations.push({
      code: VIOLATION.PENDING_MATERIAL_WITHOUT_SCHEDULE,
      path: draft.path,
      detail:
        `「pending-sources」任务 ${uncovered.join('、')} 无 schedule 跟进为证`
        + `（schedule.json 里没有 \`pending-sources·${draft.slug}·…\` 的锚点名它们）`
        + '——口头"已立提醒" = 行动幻觉（闸门④）；补立任务、在该 slug 的锚里点名，或改回 todo',
    })
  }
  if (pendingSeen > 0) console.log(`  pending-sources ${String(pendingSeen)} 条（↔ schedule.json 审计锚交叉核对完成）`)
}
// 归档件存量豁免（BUG-008 口径）：落在 deliverables-archive/ 的违规（含脚本自加的 meta/present-result
// 判据）一律降观察项——审计主战场是 active deliverables/，归档件历史就历史。
{
  const archived = partitionArchiveViolations(violations)
  violations.length = 0
  violations.push(...archived.violations)
  warnings.push(...archived.warnings)
}
// BUG-422：显式指定 `--only` 却 0 份成品且 0 份过程稿命中时严禁静默 ALL PASS，必须 fail-loud 判红。
if (ONLY_SLUG !== undefined && result.finals.length === 0 && result.drafts.length === 0) {
  violations.push({
    code: VIOLATION.ONLY_SLUG_NOT_FOUND,
    path: `deliverables/${String(RAW_ONLY)}`,
    detail:
      `--only ${String(RAW_ONLY)}（归一 slug=${ONLY_SLUG}）命中 0 份成品与 0 份过程稿；`
      + '拒绝 0 命中假绿，请确认动议目录名与 --workspace',
  })
}
/** 机器判词：唯一一份结构化裁决；下面的人读段落是它的 formatter（2026-10-23 判词结构化）。 */
const verdict = {
  assessed: true,
  workspace: workspaceRel,
  sessions: sessions.length,
  finals: result.finals.map(row => ({ slug: row.slug, path: row.path })),
  presented: [...result.leadFinalSlugs].sort(),
  violations: violations.map(row => ({ code: row.code, path: row.path, detail: row.detail })),
  warnings: warnings.map(row => ({ code: row.code, detail: row.detail })),
}
const emitJson = (): void => { console.log(`JSON:${JSON.stringify(verdict)}`) }

if (verdict.warnings.length > 0) {
  console.log(`  观察项 ${String(verdict.warnings.length)} 条（不判违规，但每次都提醒）：`)
  for (const w of verdict.warnings) console.log(`    ${w.code} | ${w.detail}`)
}
if (verdict.violations.length === 0) {
  console.log('  违规 0 条 —— ALL PASS')
  if (JSON_OUT) emitJson()
  process.exit(0)
}
console.log(`  违规 ${String(verdict.violations.length)} 条：`)
for (const violation of verdict.violations) {
  console.log(`    ${violation.code} | ${violation.path}\n      ${violation.detail}`)
}
if (JSON_OUT) emitJson()
process.exit(1)
