#!/usr/bin/env node
// 状态：常驻
// 何时跑：改 preset / 组合 / handbook / workflow 合同 / skill 目录后；或跑完一轮真模型会话要出「运行时面」
//   基线时。成本：keyless（只读盘 + zstd 解压），round-8 的 47 条观察秒级；不调模型。
// 用法：source tools/dev/env.sh && tsx checks/audit/surface-matrix-audit.ts
//       [--home <DSH_HOME>] [--session <rootId>] [--since <ISO|epoch>] [--json-out <path>] [--md-out <path>]
// 判据（实现 = checks/lib/surface-matrix.ts，spec 钉同源）：
//   model/YAML 声明 → 运行时 request/header + system/message + skill-catalog：
//   - named delegates / generic subagent / fork / workflow / subagent_retry / control（仅 child）
//   - handbook 在场 ⇔ preset ∉ handbookSkipPresets()
//   - workflow 合同在场 ⇔ workflow 工具在场
//   - skill catalog ⊇ preset skills + _shared 根 + <DSH_HOME>/company/methods/<preset>
//   - root/member 的团队工具是 Lead 面，不判越权；one-shot child/分支出现团队工具才报
// 不证明：模型行为、深度预算是否拒绝、UI、生命周期；缺 session 首帧显式 unknown，不默认 worker/0。
// 注意：历史日志必须 `--since` 到当前基线之后；否则旧状态（coo/cfo 缺行、worker control）会被误报。
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { exitOnHelp, exitOnUnknownFlags } from '../../tools/drivers/cli-args.ts'
import { writeReportOutputs } from '../../tools/drivers/report-outputs.ts'
import { zstdText } from '../../tools/drivers/zstd.ts'
import {
  buildSessionEvidence,
  parseSessionRecords,
  shortSessionId,
} from '../../tools/lib/session/session-evidence.ts'
import {
  entryKind,
  matrixRows,
  observationOf,
  surfaceProblems,
  type SurfaceObservation,
} from '../lib/surface-matrix.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

type SessionEvidence = ReturnType<typeof buildSessionEvidence>
type ChildLink = SessionEvidence['children'][number]

interface SessionDirEntry {
  readonly id: string
  readonly dir: string
  readonly mtimeMs: number
}

const args = process.argv.slice(2)
exitOnHelp(args, '用法：tsx checks/audit/surface-matrix-audit.ts '
  + '[--home <DSH_HOME>] [--session <rootId>] [--since <ISO|epoch>] [--json-out <path>] [--md-out <path>]')
exitOnUnknownFlags(args, {
  label: 'surface-matrix-audit',
  valueFlags: ['--home', '--session', '--since', '--json-out', '--md-out'],
})
const valueOf = (name: string): string | undefined => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? undefined : args[index + 1]
}

const home = resolve(valueOf('home') ?? process.env.DSH_HOME ?? join(ROOT, 'runtime/harness-home'))
const sessionsRoot = join(home, 'sessions')
if (!existsSync(sessionsRoot)) {
  console.error(`surface-matrix-audit: 找不到 sessions 根：${sessionsRoot}`)
  process.exit(2)
}

/** `--since` 缺省 = 最近一次 HEAD 提交时间；拿不到就 0（全扫，但会提示）。 */
function defaultSince(): number {
  try {
    const epoch = Number(execFileSync('git', ['log', '-1', '--format=%ct'], { cwd: ROOT, encoding: 'utf8' }).trim())
    return Number.isFinite(epoch) ? epoch * 1000 : 0
  } catch {
    return 0
  }
}
const sinceRaw = valueOf('since')
const since = sinceRaw === undefined ? defaultSince() : (/^\d+$/.test(sinceRaw) ? Number(sinceRaw) * 1000 : Date.parse(sinceRaw))
if (!Number.isFinite(since)) {
  console.error('surface-matrix-audit: --since 需要 ISO 时间或 epoch 秒')
  process.exit(2)
}

/** 所有会话目录：兼容 `sessions/<slug>/<id>/` 与 `sessions/<id>/`。 */
function sessionDirs(): SessionDirEntry[] {
  const found: SessionDirEntry[] = []
  const addDir = (id: string, dir: string): void => {
    if (!readdirSync(dir).some(name => name.endsWith('.jsonl.zstd'))) return
    const stats = statSync(dir)
    if (stats.mtimeMs < since) return
    found.push({ id, dir, mtimeMs: stats.mtimeMs })
  }
  for (const entry of readdirSync(sessionsRoot)) {
    const path = join(sessionsRoot, entry)
    let stats: ReturnType<typeof statSync>
    try {
      stats = statSync(path)
    } catch {
      continue
    }
    if (!stats.isDirectory()) continue
    if (readdirSync(path).some(name => name.endsWith('.jsonl.zstd'))) {
      addDir(entry, path)
      continue
    }
    for (const id of readdirSync(path)) {
      const dir = join(path, id)
      try {
        if (!statSync(dir).isDirectory()) continue
      } catch {
        continue
      }
      addDir(id, dir)
    }
  }
  return found
}

function readRecords(dir: string): ReturnType<typeof parseSessionRecords> | undefined {
  const file = readdirSync(dir).find(name => name.endsWith('.jsonl.zstd'))
  if (file === undefined) return undefined
  return parseSessionRecords(zstdText(join(dir, file)))
}

const dirs = sessionDirs()
const evidenceById = new Map<string, SessionEvidence>()
for (const item of dirs) {
  const records = readRecords(item.dir)
  if (records === undefined) continue
  evidenceById.set(item.id, buildSessionEvidence(records, { id: item.id }))
}

/** 父链接索引：一遍扫所有 evidence 的 children，把 child→link kind 钉住；没有才推断。 */
const linkIndex = new Map<string, ChildLink>()
const linkRank: Readonly<Record<string, number>> = { named: 1, workflow: 2, member: 3 }
for (const evidence of evidenceById.values()) {
  for (const link of evidence.children) {
    const previous = linkIndex.get(link.id)
    const currWeight = linkRank[link.kind] ?? 0
    const prevWeight = previous === undefined ? -1 : (linkRank[previous.kind] ?? 0)
    if (previous === undefined || currWeight > prevWeight) linkIndex.set(link.id, link)
  }
}

function frontmatter(text: string): Record<string, string> {
  const match = /^---\n([\s\S]*?)\n---/.exec(text)
  if (match?.[1] === undefined) return {}
  const out: Record<string, string> = {}
  for (const line of match[1].split('\n')) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (kv?.[1] !== undefined && kv[2] !== undefined) out[kv[1]] = kv[2].trim()
  }
  return out
}

function skillsIn(dir: string): string[] {
  if (!existsSync(dir)) return []
  const names: string[] = []
  for (const name of readdirSync(dir)) {
    const file = join(dir, name, 'SKILL.md')
    if (!existsSync(file)) continue
    const meta = frontmatter(readFileSync(file, 'utf8'))
    if (meta['disable-model-invocation'] === 'true') continue
    names.push(meta.name ?? name)
  }
  return names.sort()
}

const expectedCache = new Map<string, string[]>()
/** preset 的声明 skill 面 = preset skills/ + YAML 引用的 _shared 根 + 公司 methods/<preset>。 */
function expectedSkills(preset: string): string[] {
  const cached = expectedCache.get(preset)
  if (cached !== undefined) return cached
  const names: string[] = []
  const yamlPath = join(ROOT, 'packages/company-pack/presets', preset, 'agent.cordis.yml')
  if (existsSync(yamlPath)) {
    const yaml = readFileSync(yamlPath, 'utf8')
    const roots = new Set(
      [...yaml.matchAll(/presets\/([^'"\s]+?)\/skills\//g)]
        .map(match => match[1])
        .filter((item): item is string => item !== undefined),
    )
    for (const root of roots) {
      const dir = root.startsWith('_shared')
        ? join(ROOT, 'packages/company-pack/presets', root, 'skills')
        : join(ROOT, 'packages/company-pack/presets', preset, 'skills')
      names.push(...skillsIn(dir))
    }
  }
  names.push(...skillsIn(join(home, 'company/methods', preset)))
  const unique = [...new Set(names)].sort()
  expectedCache.set(preset, unique)
  return unique
}

type ObservationRow = SurfaceObservation & { readonly source?: string }

const observations: ObservationRow[] = []
const skipped: string[] = []
let noModelTurn = 0
const onlySession = valueOf('session')
if (onlySession !== undefined && !evidenceById.has(onlySession)) {
  console.error(`surface-matrix-audit: --session ${onlySession} 不在 --since 窗口/本 home 里`)
  process.exit(2)
}

function addTree(id: string, depth = 0, seen = new Set<string>()): void {
  if (seen.has(id) || depth > 8) return
  seen.add(id)
  const evidence = evidenceById.get(id)
  if (evidence === undefined) {
    observations.push({
      id,
      preset: 'unavailable',
      depth: 'unavailable',
      entry: 'unknown',
      tools: [],
      markers: { handbook: false, workflowContract: false },
      catalog: [],
      expectedSkills: [],
      source: 'missing',
    })
    return
  }
  if (evidence.surface.toolCount === 0) {
    noModelTurn += 1
    return
  }
  const link = linkIndex.get(id)
  const entry = entryKind(evidence, link === undefined ? {} : { linkKind: link.kind })
  observations.push(observationOf(evidence, { entry, expectedSkills: expectedSkills(evidence.header.preset) }))
  for (const child of evidence.children) addTree(child.id, depth + 1, seen)
}

if (onlySession !== undefined) {
  addTree(onlySession)
} else {
  // 只判根/孤立的 child；child 由父树递归收，避免同一 child 判两遍。
  const roots = [...evidenceById.values()].filter(evidence => evidence.header.depth === '0')
  for (const root of roots) addTree(root.id)
  const reached = new Set(observations.map(observation => observation.id))
  for (const evidence of evidenceById.values()) {
    if (reached.has(evidence.id)) continue
    if (evidence.surface.toolCount === 0) {
      noModelTurn += 1
      continue
    }
    // 父不在窗口内的孤立 child：按工具面/链接索引推断，标 inferred。
    const linkKind = linkIndex.get(evidence.id)?.kind
    const entry = entryKind(evidence, linkKind === undefined ? {} : { linkKind })
    observations.push(observationOf(evidence, { entry, expectedSkills: expectedSkills(evidence.header.preset) }))
  }
  if (since === 0) skipped.push('--since 未指定且拿不到 HEAD 时间：本次是全扫，旧日志可能误报')
}

const noHeader = observations.filter(observation => observation.entry === 'unknown').length
const problems = surfaceProblems(observations)
const rows = matrixRows(observations)
const payload = {
  home,
  since: since === 0 ? 0 : new Date(since).toISOString(),
  generatedAt: new Date().toISOString(),
  observations,
  rows,
  problems,
  skipped,
  noModelTurn,
}

console.log(
  `surface-matrix: home=${home} since=${payload.since === 0 ? '0（全扫）' : String(payload.since)} `
  + `observations=${String(observations.length)}（unknown=${String(noHeader)}，无模型轮=${String(noModelTurn)}）`,
)
if (skipped.length > 0) for (const line of skipped) console.log(`  ⚠ ${line}`)
console.log('\n| session | preset | entry | depth | tools | team | control | handbook | wf-contract | skills |')
console.log('|---|---|---|---:|---:|---:|---:|---|---|---:|')
for (const row of rows) {
  console.log(
    `| \`${shortSessionId(row.id)}\` | ${row.preset} | ${row.entry} | ${String(row.depth)} | `
    + `${String(row.tools)} | ${String(row.team)} | ${String(row.control)} | `
    + `${row.handbook ? '有' : '无'} | ${row.workflowContract ? '有' : '无'} | ${String(row.catalog)} |`,
  )
}
if (problems.length > 0) {
  console.log(`\n问题 ${String(problems.length)}：`)
  for (const problem of problems) console.log(`- ${problem}`)
} else {
  console.log('\nsurface-matrix: 0 问题（只证声明面 ↔ 运行时面，不是行为 PASS）')
}

const jsonOut = valueOf('json-out')
const mdOut = valueOf('md-out')
writeReportOutputs({
  jsonOut,
  mdOut,
  payload,
  renderMarkdown: () => [
    `# 运行时面矩阵 · ${payload.generatedAt}`,
    '',
    `- home：\`${home}\``,
    `- since：${payload.since === 0 ? '0（全扫）' : String(payload.since)}`,
    `- 观察：${String(observations.length)}（unknown=${String(noHeader)}）；问题：${String(problems.length)}`,
    '',
    '| session | preset | entry | depth | tools | team | control | handbook | wf-contract | skills |',
    '|---|---|---|---:|---:|---:|---:|---|---|---:|',
    ...rows.map(row =>
      `| \`${shortSessionId(row.id)}\` | ${row.preset} | ${row.entry} | ${String(row.depth)} | `
      + `${String(row.tools)} | ${String(row.team)} | ${String(row.control)} | `
      + `${row.handbook ? '有' : '无'} | ${row.workflowContract ? '有' : '无'} | ${String(row.catalog)} |`,
    ),
    '',
    problems.length > 0 ? problems.map(problem => `- ${problem}`).join('\n') : '0 问题（只证声明面 ↔ 运行时面）',
  ].join('\n'),
})

if (problems.length > 0) process.exit(1)
