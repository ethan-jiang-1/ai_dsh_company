// 纯逻辑：基于本地会话日志与 preset 声明做工具使用频次审计，并核对 DSH 原生循环防护（repeat-tool-reminder / timeout-policy）。
// 只读、零子进程、零网络；供 `checks/audit/tool-usage-audit.mjs` 与 keyless 单测共用。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createRequire } from 'node:module'
import { repositoryRoot as ROOT } from '../core/repository-layout.mjs'
import { summarizeSessionEvents } from './session-diagnose.mjs'

const { load: loadYaml, DEFAULT_SCHEMA, Type } = createRequire(join(ROOT, 'vendor/dsh/package.json'))('js-yaml')
const YAML_SCHEMA = DEFAULT_SCHEMA.extend([
  new Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: data => String(data) }),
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

function isSessionLogFile(name) {
  return /^session\.v[34]\.jsonl(?:\.zstd)?$/.test(name) || name === 'lead.jsonl'
}

function walkSessionFiles(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) walkSessionFiles(abs, out)
    else if (entry.isFile() && isSessionLogFile(entry.name)) out.push(abs)
  }
  return out
}

function parseJsonlRecords(raw) {
  const records = []
  for (const line of String(raw ?? '').split(/\r?\n/)) {
    if (line.trim() === '') continue
    try { records.push(JSON.parse(line)) } catch { /* skip malformed trailing record */ }
  }
  return records
}

/**
 * Collect per-preset session counts and tool invocation frequencies from parsed record sets
 * or on-disk session directories.
 * @param {{
 *   sessionDirs?: readonly string[],
 *   sessionRecordSets?: ReadonlyArray<ReadonlyArray<Record<string, unknown>>>,
 *   readZstd?: (filePath: string) => string,
 * }} input - Session record sources.
 * @returns {{
 *   scannedFiles: number,
 *   parsedSessions: number,
 *   byPreset: Record<string, { sessions: number, totalCalls: number, tools: Record<string, number> }>,
 * }} Aggregated tool invocation frequencies per preset.
 */
export function collectToolUsageByPreset({ sessionDirs = [], sessionRecordSets = [], readZstd } = {}) {
  const buckets = new Map()
  let scannedFiles = 0
  let parsedSessions = 0

  const ingestRecords = (records) => {
    if (!Array.isArray(records) || records.length === 0) return
    const summary = summarizeSessionEvents(records)
    const preset = String(summary.session?.preset || '(unknown)').trim() || '(unknown)'
    parsedSessions += 1
    let bucket = buckets.get(preset)
    if (!bucket) {
      bucket = { sessions: 0, totalCalls: 0, tools: new Map() }
      buckets.set(preset, bucket)
    }
    bucket.sessions += 1
    for (const [name, count] of Object.entries(summary.toolCalls?.byName ?? {})) {
      const n = Number(count) || 0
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

  const byPreset = {}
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

/**
 * Load declared tool lists from authored replay `tool-schemas.expected.json` sidecars where present.
 * @param {string} [root] - Repository root.
 * @returns {Record<string, { scene: string, schemaBytes: number, toolNames: string[] }>} Declared tools keyed by preset id.
 */
export function loadReplayDeclaredToolsByPreset(root = ROOT) {
  const replayDir = join(root, 'snapshots', 'replay')
  const out = {}
  if (!existsSync(replayDir)) return out
  for (const entry of readdirSync(replayDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue
    const ymlPath = join(replayDir, entry.name, 'snapshot.yml')
    const schemaPath = join(replayDir, entry.name, 'replay', 'tool-schemas.expected.json')
    if (!existsSync(ymlPath) || !existsSync(schemaPath)) continue
    try {
      const meta = loadYaml(readFileSync(ymlPath, 'utf8'), { schema: YAML_SCHEMA })
      const preset = typeof meta?.agentPreset === 'string' ? meta.agentPreset.trim() : ''
      if (!preset) continue
      const schemaText = readFileSync(schemaPath, 'utf8')
      const parsed = JSON.parse(schemaText)
      const initial = Array.isArray(parsed?.initial) ? parsed.initial : []
      out[preset] = {
        scene: entry.name,
        schemaBytes: Buffer.byteLength(schemaText, 'utf8'),
        toolNames: initial.map(t => String(t?.name ?? '')).filter(Boolean).sort(),
      }
    } catch {
      continue
    }
  }
  return out
}

/**
 * Compare declared tool surfaces against observed historical invocation frequencies to identify
 * zero-call tools and safe dependency-preserving prune candidates per preset.
 * @param {{
 *   declaredByPreset: Record<string, { scene?: string, schemaBytes?: number, toolNames: readonly string[] }>,
 *   usageByPreset: Record<string, { sessions: number, totalCalls: number, tools: Record<string, number> }>,
 *   protectedTools?: ReadonlySet<string>,
 * }} input - Declared and observed tool data.
 * @returns {Record<string, {
 *   sessions: number,
 *   declaredCount: number,
 *   usedCount: number,
 *   zeroCallCount: number,
 *   usedTools: Array<{ name: string, count: number }>,
 *   zeroCallTools: string[],
 *   safePruneCandidates: string[],
 *   schemaBytes: number,
 * }>} Per-preset tool usage comparison table.
 */
export function auditDeclaredVsObservedTools({
  declaredByPreset,
  usageByPreset,
  protectedTools = DEPENDENCY_PROTECTED_TOOLS,
}) {
  const report = {}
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
      schemaBytes: Number(declared.schemaBytes ?? 0),
    }
  }
  return report
}

function findPluginRows(nodes, targetNames, acc = []) {
  if (!Array.isArray(nodes)) return acc
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue
    if (Array.isArray(node.insert)) {
      findPluginRows(node.insert, targetNames, acc)
      continue
    }
    if (targetNames.has(node.name)) acc.push(node)
    if (node.name === 'cordis:group' && Array.isArray(node.config)) findPluginRows(node.config, targetNames, acc)
    if (node.name === '@deepseek-ai/dsh-agent-preset' && Array.isArray(node.config?.plugins)) {
      findPluginRows(node.config.plugins, targetNames, acc)
    }
  }
  return acc
}

/**
 * Audit `@deepseek-ai/dsh-guard` plugins (`repeat-tool-reminder` & `timeout-policy`) in DSH base
 * bundle and verify that company presets / bundle overrides do not disable them and preserve
 * bounded `tool-web` / `tool-ask-user` / `tool-result-pruner` timeouts.
 * @param {string} [root] - Repository root path.
 * @returns {{
 *   ok: boolean,
 *   issues: string[],
 *   baseGuards: { repeatToolReminderThresholds: number[] | null, timeoutPolicyPresent: boolean },
 *   presetsChecked: string[],
 * }} Loop guard verification summary.
 */
export function auditDshLoopGuards(root = ROOT) {
  const issues = []
  const basePatchPath = join(root, 'vendor/dsh/packages/bundle/base/cordis.patch.yml')
  const companyPatchPath = join(root, 'packages/company-pack/cordis.patch.yml')
  let repeatToolReminderThresholds = null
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
      const thresholds = Array.isArray(repeatRow.config?.thresholds) ? repeatRow.config.thresholds.map(Number) : []
      repeatToolReminderThresholds = thresholds
      if (thresholds.length === 0 || thresholds.some(n => !Number.isInteger(n) || n < 2)) {
        issues.push(`Invalid repeat-tool-reminder thresholds in base bundle: ${JSON.stringify(repeatRow.config?.thresholds)}`)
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
  const presetsChecked = []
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
        const t = Number(webRow.config?.searchTimeoutMs ?? 0)
        if (!(t > 0 && t <= 120_000)) {
          issues.push(`Preset ${entry.name} has unbounded/invalid tool-web searchTimeoutMs=${String(webRow.config?.searchTimeoutMs)}`)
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
 * @param {ReturnType<typeof auditDeclaredVsObservedTools>} report - Audit comparison object.
 * @returns {string} Human-readable Markdown summary.
 */
export function formatToolUsageMarkdown(report) {
  const lines = [
    '| Preset | Sessions | Declared | Invoked (unique) | Zero-Call | Safe Prune Candidates | Schema Bytes |',
    '|---|---:|---:|---:|---:|---|---:|',
  ]
  for (const [preset, row] of Object.entries(report)) {
    lines.push(
      `| \`${basename(preset)}\` | ${String(row.sessions)} | ${String(row.declaredCount)} | ${String(row.usedCount)} | ${String(row.zeroCallCount)} | ${row.safePruneCandidates.join(', ') || '—'} | ${String(row.schemaBytes)} |`,
    )
  }
  return `${lines.join('\n')}\n`
}
