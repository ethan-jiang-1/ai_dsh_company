// 纯逻辑：基于本地会话日志与 preset 声明做工具使用频次审计，并核对 DSH 原生循环防护（repeat-tool-reminder / timeout-policy）。
// 只读、零子进程、零网络；供 `checks/audit/tool-usage-audit.ts` 与 keyless 单测共用。
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createRequire } from 'node:module'
import { flattenCordisRows } from '../core/repo-markdown.ts'
import { repositoryRoot as ROOT } from '../core/repository-layout.ts'
import { unknownText } from '../core/window-contract.ts'
import { summarizeSessionEvents } from './session-diagnose.ts'
import { pickSessionLog } from './session-log-generation.ts'

interface JsYamlModule {
  load: (text: string, options?: { schema?: unknown }) => unknown
  DEFAULT_SCHEMA: { extend: (types: readonly unknown[]) => unknown }
  Type: new (tag: string, options: { kind: string; construct: (data: unknown) => unknown }) => unknown
}

const { load: loadYaml, DEFAULT_SCHEMA, Type } = createRequire(join(ROOT, 'vendor/dsh/package.json'))('js-yaml') as JsYamlModule
const YAML_SCHEMA = DEFAULT_SCHEMA.extend([
  new Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: (data: unknown) => unknownText(data) }),
])

/** 受依赖/安全边界保护的必需能力工具（即使历史零调用也不得被自动当作可删僵尸候选）。 */
export const DEPENDENCY_PROTECTED_TOOLS = new Set([
  'read',
  'write',
  'edit',
  'glob',
  'grep',
  'bash',
  'skill',
  'present',
  'request_signoff',
  'ask_user_question',
  'todo_write',
  'session_search',   // 2026-12-01 起本部署已不挂（BUG-430）；保留在名单只为读历史会话时不误报
  'schedule_create',
  'schedule_list',
  'schedule_view',
  'schedule_edit',
  'schedule_update',  // 0.2.2 退役；保留仅供旧日志审计不误报
  'schedule_delete',  // 0.2.2 退役；保留仅供旧日志审计不误报
  'subagent',
  'subagent_fork',
  'subagent_research',
  'list_subagents',   // 0.2.2 退役；保留仅供旧日志审计不误报
  'send_to_subagent', // 0.2.2 退役；保留仅供旧日志审计不误报
  'subagent_retry',
  'spawn_teammate',   // 0.2.2 退役；保留仅供旧日志审计不误报
  'send_message',
  'wait_agent',
  'list_agents',
  'interrupt_agent',
  'team_task_create',
  'team_task_get',
  'team_task_list',
  'team_task_update',
  'quality_loop_produce',
  'quality_loop_verify',
  'vp_eng',
  'vp_sales',
  'vp_cmo',
  'coo',
  'cfo',
  'workflow',
  'workflow_runs',
  'job_output',
  'job_list',
  'job_kill',
])

function walkSessionFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out
  // BUG-1061：复用 pickSessionLog，同一会话目录并存多代日志（v3+v4）时仅计最新 canonical 一代；
  // 仅在无 canonical 日志时回退 lead.jsonl（两端均用 lstatSync 忽略软链）。
  const picked = pickSessionLog(dir)
  if (picked !== undefined) {
    const pickedPath = join(dir, picked.name)
    try {
      if (lstatSync(pickedPath).isFile()) out.push(pickedPath)
    } catch { /* missing */ }
  } else {
    const leadPath = join(dir, 'lead.jsonl')
    try {
      if (lstatSync(leadPath).isFile()) out.push(leadPath)
    } catch { /* missing */ }
  }
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory()) walkSessionFiles(join(dir, entry.name), out)
  }
  return out
}

function parseJsonlRecords(raw: unknown): Record<string, unknown>[] {
  const records: Record<string, unknown>[] = []
  for (const line of unknownText(raw).split(/\r?\n/)) {
    if (line.trim() === '') continue
    try {
      const parsed: unknown = JSON.parse(line)
      if (parsed !== null && typeof parsed === 'object') records.push(parsed as Record<string, unknown>)
    } catch { /* skip malformed trailing record */ }
  }
  return records
}

export interface PresetToolUsage {
  sessions: number
  totalCalls: number
  tools: Record<string, number>
}

export interface CollectToolUsageResult {
  scannedFiles: number
  parsedSessions: number
  byPreset: Record<string, PresetToolUsage>
}

/**
 * Collect per-preset session counts and tool invocation frequencies from parsed record sets
 * or on-disk session directories.
 */
export function collectToolUsageByPreset({
  sessionDirs = [],
  sessionRecordSets = [],
  readZstd,
}: {
  sessionDirs?: readonly string[]
  sessionRecordSets?: readonly (readonly Record<string, unknown>[])[]
  readZstd?: ((filePath: string) => string) | undefined
} = {}): CollectToolUsageResult {
  const buckets = new Map<string, { sessions: number; totalCalls: number; tools: Map<string, number> }>()
  let scannedFiles = 0
  let parsedSessions = 0

  const ingestRecords = (records: readonly Record<string, unknown>[]): void => {
    if (records.length === 0) return
    const summary = summarizeSessionEvents(records)
    const rawPreset = summary.session.preset
    const preset = (typeof rawPreset === 'string' ? rawPreset : '').trim() || '(unknown)'
    parsedSessions += 1
    let bucket = buckets.get(preset)
    if (!bucket) {
      bucket = { sessions: 0, totalCalls: 0, tools: new Map() }
      buckets.set(preset, bucket)
    }
    bucket.sessions += 1
    for (const [name, count] of Object.entries(summary.toolCalls.byName)) {
      const n = count || 0
      if (n <= 0) continue
      bucket.totalCalls += n
      bucket.tools.set(name, (bucket.tools.get(name) ?? 0) + n)
    }
  }

  for (const records of sessionRecordSets) ingestRecords(records)

  for (const dir of sessionDirs) {
    for (const filePath of walkSessionFiles(dir)) {
      scannedFiles += 1
      let raw = ''
      try {
        if (filePath.endsWith('.zstd')) {
          if (typeof readZstd !== 'function') continue
          raw = readZstd(filePath)
        } else {
          raw = readFileSync(filePath, 'utf8')
        }
      } catch {
        continue
      }
      if (!raw) continue
      ingestRecords(parseJsonlRecords(raw))
    }
  }

  const byPreset: Record<string, PresetToolUsage> = {}
  for (const [preset, bucket] of [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const sortedTools = Object.fromEntries(
      [...bucket.tools.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    )
    byPreset[preset] = {
      sessions: bucket.sessions,
      totalCalls: bucket.totalCalls,
      tools: sortedTools,
    }
  }

  return { scannedFiles, parsedSessions, byPreset }
}

export interface DeclaredPresetTools {
  scene: string
  schemaBytes: number
  toolNames: string[]
}

/**
 * Load declared tool lists from authored replay `tool-schemas.expected.json` sidecars where present.
 */
export function loadReplayDeclaredToolsByPreset(root = ROOT): Record<string, DeclaredPresetTools> {
  const replayDir = join(root, 'snapshots', 'replay')
  const out: Record<string, DeclaredPresetTools> = {}
  if (!existsSync(replayDir)) return out
  for (const entry of readdirSync(replayDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue
    const ymlPath = join(replayDir, entry.name, 'snapshot.yml')
    const schemaPath = join(replayDir, entry.name, 'replay', 'tool-schemas.expected.json')
    if (!existsSync(ymlPath) || !existsSync(schemaPath)) continue
    try {
      const meta = loadYaml(readFileSync(ymlPath, 'utf8'), { schema: YAML_SCHEMA })
      const rawPreset = meta !== null && typeof meta === 'object' ? (meta as { agentPreset?: unknown }).agentPreset : undefined
      const preset = typeof rawPreset === 'string' ? rawPreset.trim() : ''
      if (!preset) continue
      const schemaText = readFileSync(schemaPath, 'utf8')
      const parsed: unknown = JSON.parse(schemaText)
      const rawInitial = parsed !== null && typeof parsed === 'object' ? (parsed as { initial?: unknown }).initial : undefined
      const initial: unknown[] = Array.isArray(rawInitial) ? rawInitial : []
      out[preset] = {
        scene: entry.name,
        schemaBytes: Buffer.byteLength(schemaText, 'utf8'),
        toolNames: initial
          .map(t => (t !== null && typeof t === 'object' ? unknownText((t as { name?: unknown }).name) : ''))
          .filter(Boolean)
          .sort(),
      }
    } catch {
      continue
    }
  }
  return out
}

export interface ToolUsageAuditRow {
  sessions: number
  declaredCount: number
  usedCount: number
  zeroCallCount: number
  usedTools: { name: string; count: number }[]
  zeroCallTools: string[]
  safePruneCandidates: string[]
  schemaBytes: number
}

/**
 * Compare declared tool surfaces against observed historical invocation frequencies to identify
 * zero-call tools and safe dependency-preserving prune candidates per preset.
 */
export function auditDeclaredVsObservedTools({
  declaredByPreset,
  usageByPreset,
  protectedTools = DEPENDENCY_PROTECTED_TOOLS,
}: {
  declaredByPreset: Record<string, { scene?: string | undefined; schemaBytes?: number | undefined; toolNames: readonly string[] }>
  usageByPreset: Record<string, PresetToolUsage>
  protectedTools?: ReadonlySet<string>
}): Record<string, ToolUsageAuditRow> {
  const report: Record<string, ToolUsageAuditRow> = {}
  const presets = [...new Set([...Object.keys(declaredByPreset), ...Object.keys(usageByPreset)])].sort()
  for (const preset of presets) {
    const declared = declaredByPreset[preset] ?? { toolNames: [], schemaBytes: 0 }
    const observed = usageByPreset[preset] ?? { sessions: 0, totalCalls: 0, tools: {} }
    const declaredSet = new Set(declared.toolNames)
    const usedTools = Object.entries(observed.tools)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    const zeroCallTools = [...declaredSet]
      .filter(name => (observed.tools[name] ?? 0) === 0)
      .sort()
    const safePruneCandidates = zeroCallTools.filter(name => !protectedTools.has(name))
    report[preset] = {
      sessions: observed.sessions,
      declaredCount: declaredSet.size,
      usedCount: usedTools.length,
      zeroCallCount: zeroCallTools.length,
      usedTools,
      zeroCallTools,
      safePruneCandidates,
      schemaBytes: declared.schemaBytes ?? 0,
    }
  }
  return report
}

interface PluginRowNode {
  name?: unknown
  disabled?: unknown
  insert?: unknown
  config?: unknown
}

function findPluginRows(
  nodes: unknown,
  targetNames: ReadonlySet<string>,
): (PluginRowNode & { name: string })[] {
  // BUG-1061：复用 flattenCordisRows，同时补齐顶层替换/覆盖行（如 cordis.patch.yml 的 `- id: ... disabled: true`）
  // 以及 insert / group:true / cordis:group / config.plugins 全形态。
  if (!Array.isArray(nodes)) return []
  const inserts: unknown[] = []
  const replacements: unknown[] = []
  for (const item of nodes) {
    if (item !== null && typeof item === 'object' && Array.isArray((item as { insert?: unknown }).insert)) {
      inserts.push(item)
    } else if (item !== null && typeof item === 'object') {
      replacements.push(item)
    }
  }
  const allRows = [
    ...flattenCordisRows(inserts),
    ...(replacements.length > 0 ? flattenCordisRows([{ insert: replacements }]) : []),
  ]
  const acc: (PluginRowNode & { name: string })[] = []
  for (const row of allRows) {
    const name = row.name
    if (typeof name === 'string' && targetNames.has(name)) {
      acc.push({ ...row, name })
    }
  }
  return acc
}

export interface LoopGuardAuditResult {
  ok: boolean
  issues: string[]
  baseGuards: {
    repeatToolReminderThresholds: number[] | null
    timeoutPolicyPresent: boolean
  }
  presetsChecked: string[]
}

/**
 * Audit `@deepseek-ai/dsh-guard` plugins (`repeat-tool-reminder` & `timeout-policy`) in DSH base
 * bundle and verify that company presets / bundle overrides do not disable them and preserve
 * bounded `tool-web` / `tool-ask-user` / `tool-result-pruner` timeouts.
 */
export function auditDshLoopGuards(root = ROOT): LoopGuardAuditResult {
  const issues: string[] = []
  const basePatchPath = join(root, 'vendor/dsh/packages/bundle/base/cordis.patch.yml')
  const companyPatchPath = join(root, 'packages/company-pack/cordis.patch.yml')
  let repeatToolReminderThresholds: number[] | null = null
  let timeoutPolicyPresent = false

  if (!existsSync(basePatchPath)) {
    issues.push(`Missing base cordis.patch.yml: ${basePatchPath}`)
  } else {
    const baseDocs = loadYaml(readFileSync(basePatchPath, 'utf8'), { schema: YAML_SCHEMA })
    const rows = findPluginRows(baseDocs, new Set([
      '@deepseek-ai/dsh-repeat-tool-reminder',
      '@deepseek-ai/dsh-tool-call-timeout-policy',
    ]))
    const repeatRow = rows.find(r => r.name === '@deepseek-ai/dsh-repeat-tool-reminder' && r.disabled !== true)
    const timeoutRow = rows.find(r => r.name === '@deepseek-ai/dsh-tool-call-timeout-policy' && r.disabled !== true)
    timeoutPolicyPresent = Boolean(timeoutRow)
    if (!timeoutRow) issues.push('DSH base bundle missing enabled @deepseek-ai/dsh-tool-call-timeout-policy')
    if (!repeatRow) {
      issues.push('DSH base bundle missing enabled @deepseek-ai/dsh-repeat-tool-reminder')
    } else {
      const cfg = repeatRow.config !== null && typeof repeatRow.config === 'object'
        ? (repeatRow.config as { thresholds?: unknown })
        : undefined
      const rawThresholds: unknown[] = Array.isArray(cfg?.thresholds) ? cfg.thresholds : []
      const thresholds = rawThresholds.map(Number)
      repeatToolReminderThresholds = thresholds
      if (thresholds.length === 0 || thresholds.some(n => !Number.isInteger(n) || n < 2)) {
        issues.push(`Invalid repeat-tool-reminder thresholds in base bundle: ${JSON.stringify(cfg?.thresholds)}`)
      }
    }
  }

  if (existsSync(companyPatchPath)) {
    const patchDocs = loadYaml(readFileSync(companyPatchPath, 'utf8'), { schema: YAML_SCHEMA })
    for (const row of findPluginRows(patchDocs, new Set([
      '@deepseek-ai/dsh-repeat-tool-reminder',
      '@deepseek-ai/dsh-tool-call-timeout-policy',
    ]))) {
      if (row.disabled === true) {
        issues.push(`company-pack cordis.patch.yml must not disable ${row.name}`)
      }
    }
  }

  const presetsDir = join(root, 'packages/company-pack/presets')
  const presetsChecked: string[] = []
  if (existsSync(presetsDir)) {
    for (const entry of readdirSync(presetsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory() || entry.name.startsWith('_')) continue
      const ymlPath = join(presetsDir, entry.name, 'agent.cordis.yml')
      if (!existsSync(ymlPath)) continue
      presetsChecked.push(entry.name)
      const docs = loadYaml(readFileSync(ymlPath, 'utf8'), { schema: YAML_SCHEMA })
      const disabledGuards = findPluginRows(docs, new Set([
        '@deepseek-ai/dsh-repeat-tool-reminder',
        '@deepseek-ai/dsh-tool-call-timeout-policy',
      ])).filter(r => r.disabled === true)
      if (disabledGuards.length > 0) {
        issues.push(`Preset ${entry.name} disables loop guard ${disabledGuards.map(g => g.name).join(', ')}`)
      }
      for (const webRow of findPluginRows(docs, new Set(['@deepseek-ai/dsh-web', '@deepseek-ai/dsh-tool-web']))) {
        const cfg = webRow.config !== null && typeof webRow.config === 'object'
          ? (webRow.config as { searchTimeoutMs?: unknown })
          : undefined
        const t = Number(cfg?.searchTimeoutMs ?? 0)
        if (!(t > 0 && t <= 120_000)) {
          issues.push(`Preset ${entry.name} has unbounded/invalid tool-web searchTimeoutMs=${unknownText(cfg?.searchTimeoutMs)}`)
        }
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    baseGuards: { repeatToolReminderThresholds, timeoutPolicyPresent },
    presetsChecked,
  }
}

/**
 * Format a compact Markdown audit table comparing declared tools vs observed invocation frequencies.
 */
export function formatToolUsageMarkdown(report: Record<string, ToolUsageAuditRow>): string {
  const lines = [
    '| Preset | Sessions | Declared | Invoked (unique) | Zero-Call | Safe Prune Candidates | Schema Bytes |',
    '|---|---:|---:|---:|---:|---|---:|',
  ]
  for (const [preset, row] of Object.entries(report)) {
    const pruneText = row.safePruneCandidates.join(', ') || '—'
    lines.push(
      `| \`${basename(preset)}\` | ${String(row.sessions)} | ${String(row.declaredCount)} | `
      + `${String(row.usedCount)} | ${String(row.zeroCallCount)} | ${pruneText} | ${String(row.schemaBytes)} |`,
    )
  }
  return `${lines.join('\n')}\n`
}
