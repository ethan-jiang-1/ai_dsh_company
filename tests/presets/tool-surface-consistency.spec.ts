// Bidirectional tool-surface consistency guard: mounted tools ↔ `presets/` (own + `_shared/` skills)
// + all `content/**/*.md` (including `content/AGENTS.md`).
//
// Why: Recent P1 escapes (BUG-425/427/428/430) all share one failure class — a persona, skill, or
// handbook document promises a tool channel that is not actually mounted (or is denied by tool-diet
// / seat policy / tool-fs write:false) for that role or deployment.
//
// Proves (keyless, millisecond):
// 1. Derives each preset's effective mounted tool set directly from real `cordis.patch.yml`,
//    `presets/<id>/agent.cordis.yml` (recursively flattening `cordis:group` and reading real
//    `@deepseek-ai/dsh-tool-fs` `read`/`readImage`/`write`/`edit` booleans), `TEAM_SURFACE_TOOLS`
//    from `seat.ts`, `isSupportPreset` from `delegation-surface.ts`, and `restrictedToolsForPreset()`
//    from `tool-diet.ts`.
// 2. Scans every preset's persona and own `skills/**/*.md`:
//    no backticked known tool may be promised unless actually mounted for that preset.
// 3. Local-clause prohibitive filter checks ONLY the clause window immediately left of the token
//    (or immediate predicative negation directly right of the token) on the same line.
// 4. Scans all `presets/_shared/**/*.md` and `content/**/*.md` (explicitly asserting `content/AGENTS.md`
//    + `> 40` files): no globally unmounted/removed tool may be promised.
//
// Does NOT prove: runtime LLM tool-selection behavior (covered by `behavior-eval.entry.mjs` / `--drive`).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { loadCordisYaml } from '../../tools/lib/core/repo-markdown.ts'
import { restrictedToolsForPreset } from '../../packages/company-pack/src/host/delegation/tool-diet.ts'
import { TEAM_SURFACE_TOOLS } from '../../packages/company-pack/src/host/delegation/seat.ts'
import { isFenceClassifiedTool } from '../../packages/company-pack/src/host/fs/workspace-fence-rules.ts'
import { HOST_TOOL_TIERS } from '../../packages/company-pack/src/host/shared/company-host-tool.ts'
import { isSupportPreset } from '../../packages/company-pack/src/lib/delegation/delegation-surface.ts'

const PRESETS_DIR = join(ROOT, 'packages/company-pack/presets')
const CONTENT_DIR = join(ROOT, 'packages/company-pack/content')
const PATCH_FILE = join(ROOT, 'packages/company-pack/cordis.patch.yml')
const BASE_PATCH_FILE = join(ROOT, 'vendor/dsh/packages/bundle/base/cordis.patch.yml')
const WEB_APP_PATCH_FILE = join(ROOT, 'vendor/dsh/packages/bundle/web-app/cordis.patch.yml')

/** Package → concrete tool names contributed by that package (aligned with vendor & company-pack sources). */
const PACKAGE_TOOLS: Readonly<Record<string, readonly string[]>> = {
  '@deepseek-ai/dsh-tool-fs-search': ['glob', 'grep'],
  '@deepseek-ai/dsh-tool-web': ['web_search', 'web_fetch'],
  '@deepseek-ai/dsh-tool-workflow': ['workflow', 'workflow_runs'],
  '@deepseek-ai/dsh-plan-mode': ['exit_plan_mode'],
  '@deepseek-ai/dsh-tool-session-control': ['session_send_message'],
  '@deepseek-ai/dsh-tool-workspace-dependencies': ['load_workspace_dependencies'],
  '@deepseek-ai/dsh-mcp-resources': ['list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource'],
  '@deepseek-ai/dsh-plugin-manager/tools': ['plugin_manager'],
  '@deepseek-ai/dsh-tool-bash': ['bash'],
  '@deepseek-ai/dsh-tool-session-query': [
    'session_search',
    'session_event_read',
    'session_event_search',
    'session_event_trace',
    'session_trace',
  ],
  '@deepseek-ai/dsh-tool-schedule': ['schedule_create', 'schedule_list', 'schedule_view', 'schedule_edit'],
  '@deepseek-ai/dsh-tool-present': ['present'],
  '@deepseek-ai/dsh-tool-ask-user': ['ask_user_question'],
  '@deepseek-ai/dsh-tool-skill': ['skill'],
  '@deepseek-ai/dsh-tool-todo': ['todo_write'],
  '@deepseek-ai/dsh-tool-jobs': ['job_output', 'job_list', 'job_kill'],
  '@deepseek-ai/dsh-tool-goal': ['create_goal', 'get_goal', 'update_goal'],
  '@deepseek-ai/dsh-tool-cordis': ['cordis_inspect'],
  '@deepseek-ai/dsh-tool-subagent-control': ['send_message', 'interrupt_agent', 'list_agents', 'wait_agent'],
  '@deepseek-ai/dsh-tool-agent-team': [...TEAM_SURFACE_TOOLS],
  'dsh-company-pack': ['request_signoff', 'cultivation_propose', 'workspace_doors', 'quality_loop_verdict_hash'],
}

/** Retired 0.2.1 tool names kept in `ALL_KNOWN_TOOLS` so any leftover promise in prose fails red. */
const RETIRED_DELEGATION_AND_SCHEDULE_TOOLS: readonly string[] = [
  'spawn_teammate',
  'send_to_subagent',
  'list_subagents',
  'schedule_update',
  'schedule_delete',
]

/** Known tool names across the universe (including removed/non-existent ones like `bash` / `todo_read`). */
const ALL_KNOWN_TOOLS = new Set<string>([
  ...Object.values(PACKAGE_TOOLS).flat(),
  'read',
  'write',
  'edit',
  'apply_patch',
  'read_image',
  ...RETIRED_DELEGATION_AND_SCHEDULE_TOOLS,
  'workflow',
  'workflow_runs',
  'todo_read',
  'subagent',
  'subagent_fork',
  'vp_eng',
  'vp_sales',
  'vp_cmo',
  'coo',
  'cfo',
  'subagent_research',
  'quality_loop_produce',
  'quality_loop_verify',
])

/**
 * Local-clause prohibitive matcher: applied ONLY to the clause window immediately preceding the
 * matched backticked token on the same line (never skips whole lines or subsequent lines).
 */
const LOCAL_PROHIBITIVE_RE = new RegExp(
  [
    "\\b(?:never|not|don't|do not|does not|without|avoid|no longer|forbidden|removed|disabled",
    "|instead of|rather than|cannot|can't|no)\\b",
    '|不要|禁止|不许|绝不|不再|不挂|已摘除|不可用|不是|代替|无\\s*$',
  ].join(''),
  'i',
)

/** Immediate predicative negation directly after the token (e.g. `` `bash` is **not** a channel ``). */
const RIGHT_PREDICATIVE_NEGATION_RE = new RegExp(
  [
    '^\\s*(?:is\\s+\\*{0,2}(?:not|never|disabled|removed|forbidden)\\*{0,2}',
    '|are\\s+\\*{0,2}(?:off|disabled|not|removed)\\*{0,2}|已摘除|不可用|不是|不挂)',
  ].join(''),
  'i',
)

/**
 * Explicit documented cross-role brief exceptions (only when a delegator instructs a delegate's
 * tool choice in a brief; never used for globally removed tools).
 */
const DELEGATOR_BRIEF_ALLOWLIST: Readonly<Record<string, ReadonlySet<string>>> = {
  'packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md': new Set(['subagent', 'workflow']),
}

interface CordisPluginRow {
  readonly id?: string
  readonly name?: string
  readonly disabled?: boolean
  readonly group?: boolean
  readonly config?: unknown
  readonly insert?: readonly CordisPluginRow[]
}

/** Recursively flatten plugin rows (including `insert` arrays and `cordis:group` nested config arrays). */
function flattenPluginRows(
  nodes: unknown,
  out: CordisPluginRow[] = [],
  includeDisabled = false,
): CordisPluginRow[] {
  if (!Array.isArray(nodes)) return out
  for (const item of nodes) {
    if (item === null || typeof item !== 'object') continue
    const row = item as CordisPluginRow
    if (!includeDisabled && row.disabled === true) continue
    out.push(row)
    if (Array.isArray(row.insert)) flattenPluginRows(row.insert, out, includeDisabled)
    if (row.group === true && Array.isArray(row.config)) flattenPluginRows(row.config, out, includeDisabled)
  }
  return out
}

/** Extract effective global bundle tools across `base` → `web-app` → `company-pack` patches (respecting `disabled: true`). */
function bundleMountedTools(): Set<string> {
  const byId = new Map<string, { name?: string; disabled?: boolean }>()
  const loose: string[] = []
  for (const file of [BASE_PATCH_FILE, WEB_APP_PATCH_FILE, PATCH_FILE]) {
    for (const row of flattenPluginRows(loadCordisYaml(readFileSync(file, 'utf8')), [], true)) {
      const id = typeof row.id === 'string' ? row.id : undefined
      const name = typeof row.name === 'string' ? row.name : undefined
      // 仅采样显式布尔 disabled（忽略 !!js 条件表达式；base 中带 !!js 的 PACKAGE_TOOLS 行均已在 web-app 被布尔 disabled: true 关断）。
      const disabled = typeof row.disabled === 'boolean' ? row.disabled : undefined
      if (id !== undefined) {
        const prev = byId.get(id) ?? {}
        byId.set(id, {
          ...(name !== undefined ? { name } : prev.name !== undefined ? { name: prev.name } : {}),
          ...(disabled !== undefined ? { disabled } : prev.disabled !== undefined ? { disabled: prev.disabled } : {}),
        })
      } else if (name !== undefined && disabled !== true) {
        loose.push(name)
      }
    }
  }
  const tools = new Set<string>()
  for (const entry of byId.values()) {
    if (entry.disabled === true || entry.name === undefined) continue
    for (const tool of PACKAGE_TOOLS[entry.name] ?? []) tools.add(tool)
  }
  for (const name of loose) {
    for (const tool of PACKAGE_TOOLS[name] ?? []) tools.add(tool)
  }
  return tools
}

interface PresetSurface {
  readonly id: string
  readonly dir: string
  readonly ymlPath: string
  readonly persona: string
  readonly toolFsConfig: Readonly<Record<string, unknown>> | undefined
  readonly mountedTools: ReadonlySet<string>
  readonly deniedTools: ReadonlySet<string>
}

/** Derive `@deepseek-ai/dsh-tool-fs` enabled tools from real `read`/`readImage`/`write`/`edit` booleans. */
function fsToolsFromConfig(config: unknown): readonly string[] {
  const cfg = (config ?? {}) as { read?: boolean; readImage?: boolean; write?: boolean; edit?: boolean; applyPatch?: boolean }
  const out: string[] = []
  if (cfg.read !== false) out.push('read')
  if (cfg.readImage !== false) out.push('read_image')
  if (cfg.write !== false) out.push('write')
  if (cfg.edit !== false) out.push('edit')
  // DSH 0.3.0：applyPatch 未设置时跟随 edit；未显式关闭即视为挂载。
  if (cfg.applyPatch === true || (cfg.applyPatch === undefined && cfg.edit !== false)) out.push('apply_patch')
  return out
}

/** Derive every preset's real mounted tools from `agent.cordis.yml` + bundle + `seat.ts` + `tool-diet.ts`. */
function discoverPresets(bundleTools: ReadonlySet<string>): readonly PresetSurface[] {
  const out: PresetSurface[] = []
  for (const entry of readdirSync(PRESETS_DIR, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.name.startsWith('_')) continue
    const dir = join(PRESETS_DIR, entry.name)
    const ymlPath = join(dir, 'agent.cordis.yml')
    if (!existsSync(ymlPath)) continue
    const rawYml = readFileSync(ymlPath, 'utf8')
    const doc = loadCordisYaml(rawYml)
    const topRows = flattenPluginRows(doc)
    const presetRow = topRows.find(r => r.name === '@deepseek-ai/dsh-agent-preset')
    const cfg = (presetRow?.config ?? {}) as { id?: string; plugins?: unknown }
    const id = cfg.id ?? entry.name
    const pluginRows = flattenPluginRows(cfg.plugins)
    const personaRow = pluginRows.find(r => r.name === '@deepseek-ai/dsh-persona')
    const persona = ((personaRow?.config ?? {}) as { prefix?: string }).prefix ?? ''

    const mounted = new Set<string>(bundleTools)
    let toolFsConfig: Readonly<Record<string, unknown>> | undefined
    const support = isSupportPreset(id)
    // Support presets are excluded from Agent Teams (`tool-diet.ts` denies `team_task_*`).
    if (support) {
      for (const teamTool of TEAM_SURFACE_TOOLS) mounted.delete(teamTool)
    }

    for (const row of pluginRows) {
      if (typeof row.name !== 'string') continue
      if (row.name === '@deepseek-ai/dsh-tool-subagent-control') {
        const ctrlCfg = (row.config ?? {}) as { interrupt?: boolean }
        mounted.add('send_message')
        mounted.add('list_agents')
        mounted.add('wait_agent')
        if (ctrlCfg.interrupt !== false) mounted.add('interrupt_agent')
        continue
      }
      if (row.name === '@deepseek-ai/dsh-tool-subagent') {
        const subCfg = (row.config ?? {}) as { toolName?: string }
        const toolName = typeof subCfg.toolName === 'string' && subCfg.toolName !== '' ? subCfg.toolName : 'subagent'
        mounted.add(toolName)
        ALL_KNOWN_TOOLS.add(toolName)
        continue
      }
      if (row.name === '@deepseek-ai/dsh-tool-fs') {
        toolFsConfig = (row.config ?? {}) as Readonly<Record<string, unknown>>
        for (const tool of fsToolsFromConfig(row.config)) mounted.add(tool)
        continue
      }
      if (row.name === '@deepseek-ai/dsh-tool-workflow') {
        const wfCfg = (row.config ?? {}) as { toolName?: string }
        const toolName = typeof wfCfg.toolName === 'string' && wfCfg.toolName !== '' ? wfCfg.toolName : 'workflow'
        mounted.add(toolName)
        ALL_KNOWN_TOOLS.add(toolName)
        mounted.add('workflow_runs')
        continue
      }
      for (const tool of PACKAGE_TOOLS[row.name] ?? []) mounted.add(tool)
    }
    const denied = new Set(restrictedToolsForPreset(id))
    for (const d of denied) mounted.delete(d)

    out.push({ id, dir, ymlPath, persona, toolFsConfig, mountedTools: mounted, deniedTools: denied })
  }
  return out
}

function walkMarkdown(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walkMarkdown(full, out)
    else if (entry.name.endsWith('.md')) out.push(full)
  }
  return out
}

/**
 * Extract the local clause immediately preceding `matchIndex` on `line` (after the nearest clause
 * boundary `.;；。!！?？` and capped at 60 chars).
 */
function leftClauseOf(line: string, matchIndex: number): string {
  const prefix = line.slice(0, matchIndex)
  const cut = Math.max(
    prefix.lastIndexOf('.'),
    prefix.lastIndexOf(';'),
    prefix.lastIndexOf('；'),
    prefix.lastIndexOf('。'),
    prefix.lastIndexOf('!'),
    prefix.lastIndexOf('！'),
    prefix.lastIndexOf('?'),
    prefix.lastIndexOf('？'),
  )
  const clause = cut === -1 ? prefix : prefix.slice(cut + 1)
  return clause.slice(-60)
}

/** Find backticked known-tool tokens in `text` that are NOT locally negated in their own clause. */
export function findPromisedTools(text: string): ReadonlyArray<{ readonly line: number; readonly tool: string; readonly excerpt: string }> {
  const hits: Array<{ line: number; tool: string; excerpt: string }> = []
  const lines = text.split('\n')
  let inFence = false
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!
    if (/^\s*(?:```|~~~)/.test(line)) { inFence = !inFence; continue }
    if (inFence) continue
    for (const m of line.matchAll(/`([a-z][a-z0-9_]*)`/g)) {
      const token = m[1]!
      if (!ALL_KNOWN_TOOLS.has(token)) continue
      const matchIndex = m.index ?? 0
      const left = leftClauseOf(line, matchIndex)
      const right = line.slice(matchIndex + m[0].length, matchIndex + m[0].length + 40)
      if (LOCAL_PROHIBITIVE_RE.test(left) || RIGHT_PREDICATIVE_NEGATION_RE.test(right)) continue
      hits.push({ line: i + 1, tool: token, excerpt: line.trim().slice(0, 100) })
    }
  }
  return hits
}

/**
 * Natural-language & executable-command patterns for globally removed capabilities (`BUG-496`, `BUG-520`).
 * Checked with the same local-clause prohibitive negation window so prose or shell commands that omit
 * backticked tool names (e.g. `node ... verdict-hash.mjs`, `curl ...`, `search past sessions`) cannot
 * bypass the backticked-token scanner.
 */
const REMOVED_CAPABILITY_PATTERNS: ReadonlyArray<{
  readonly capability: 'bash' | 'session_search'
  readonly label: string
  readonly pattern: RegExp
}> = [
  { capability: 'bash', label: 'node script execution', pattern: /\bnode\s+(?:-[a-z]+\s+|\S+\.(?:mjs|cjs|js))\b/gi },
  { capability: 'bash', label: 'shell subshell command', pattern: /\b(?:bash|sh)\s+-c\b/gi },
  { capability: 'bash', label: 'curl shell command', pattern: /\bcurl\s+-[a-z]/gi },
  { capability: 'session_search', label: 'search past sessions prose', pattern: /\b(?:search|query)\s+past\s+sessions\b/gi },
]

const SHELL_FENCE_LANGS = new Set(['', 'sh', 'bash', 'shell', 'zsh'])

/** Find unnegated natural-language / CLI prescriptions for capabilities absent from `mountedTools`. */
export function findRemovedCapabilityPromises(
  text: string,
  mountedTools: ReadonlySet<string>,
): ReadonlyArray<{ readonly line: number; readonly capability: string; readonly label: string; readonly excerpt: string }> {
  const hits: Array<{ line: number; capability: string; label: string; excerpt: string }> = []
  const lines = text.split('\n')
  let inFence = false
  let skipFence = false
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!
    const fenceMatch = /^\s*(?:```|~~~)\s*([a-zA-Z0-9_-]*)/.exec(line)
    if (fenceMatch !== null) {
      if (!inFence) {
        inFence = true
        const lang = (fenceMatch[1] ?? '').toLowerCase()
        skipFence = !SHELL_FENCE_LANGS.has(lang)
      } else {
        inFence = false
        skipFence = false
      }
      continue
    }
    if (inFence && skipFence) continue
    for (const rule of REMOVED_CAPABILITY_PATTERNS) {
      if (mountedTools.has(rule.capability)) continue
      for (const m of line.matchAll(rule.pattern)) {
        const matchIndex = m.index ?? 0
        const left = leftClauseOf(line, matchIndex)
        const right = line.slice(matchIndex + m[0].length, matchIndex + m[0].length + 40)
        if (LOCAL_PROHIBITIVE_RE.test(left) || RIGHT_PREDICATIVE_NEGATION_RE.test(right)) continue
        hits.push({ line: i + 1, capability: rule.capability, label: rule.label, excerpt: line.trim().slice(0, 100) })
      }
    }
  }
  return hits
}

describe('mounted tool surface ↔ presets/ + content/**/*.md consistency', () => {
  const bundleTools = bundleMountedTools()
  const presets = discoverPresets(bundleTools)

  it('每条实际可挂载的工具都在 workspace fence 的分类表中（新工具默认 fail-closed）', () => {
    const mounted = new Set<string>()
    for (const preset of presets) for (const tool of preset.mountedTools) mounted.add(tool)
    const unclassified = [...mounted].filter(tool => !isFenceClassifiedTool(tool))
    expect(unclassified).toEqual([])
    expect(Object.keys(HOST_TOOL_TIERS).filter(tool => !isFenceClassifiedTool(tool))).toEqual([])
    expect(isFenceClassifiedTool('lsp')).toBe(false)
    expect(isFenceClassifiedTool('terminal_send')).toBe(false)
  })

  it('discovers all 11 company role + support presets with real tool-fs write/edit & support team isolation', () => {
    expect(presets.length).toBeGreaterThanOrEqual(11)
    for (const preset of presets) {
      expect(preset.mountedTools.size, `${preset.id} must have mounted tools`).toBeGreaterThan(0)
    }
    // Globally removed or non-existent tools must NOT be present in any preset
    for (const removed of ['bash', 'session_search', 'session_event_read', 'session_trace', 'todo_read']) {
      for (const preset of presets) {
        expect(preset.mountedTools.has(removed), `${preset.id} must not mount unmounted/removed tool ${removed}`).toBe(false)
      }
    }
    // Role-specific mounts aligned with real vendor/dsh toolName defaults:
    // `@deepseek-ai/dsh-tool-workflow` → `workflow` (vp-eng only); `subagent_fork` (VPs/COO/CFO, not CEO/support)
    const byId = new Map(presets.map(p => [p.id, p]))
    expect(byId.get('vp-eng')?.mountedTools.has('workflow')).toBe(true)
    expect(byId.get('cfo')?.mountedTools.has('workflow')).toBe(false)
    expect(byId.get('worker')?.mountedTools.has('workflow')).toBe(false)
    expect(byId.get('cfo')?.mountedTools.has('subagent_fork')).toBe(true)
    expect(byId.get('ceo')?.mountedTools.has('subagent_fork')).toBe(false)
    expect(byId.get('worker')?.mountedTools.has('subagent_fork')).toBe(false)
    expect(
      findPromisedTools('Call `workflow`, `subagent_fork`, `todo_read`, `session_event_read`.').map(h => h.tool),
    ).toEqual(['workflow', 'subagent_fork', 'todo_read', 'session_event_read'])
    // Real tool-fs `write: false` / `edit: false` isolation on read-only presets
    for (const roId of ['worker-researcher', 'quality-loop-verifier']) {
      const ro = presets.find(p => p.id === roId)
      expect(ro, `${roId} preset must exist`).toBeDefined()
      expect(ro!.mountedTools.has('read'), `${roId} mounts read`).toBe(true)
      expect(ro!.mountedTools.has('write'), `${roId} must NOT mount write (write: false)`).toBe(false)
      expect(ro!.mountedTools.has('edit'), `${roId} must NOT mount edit (edit: false)`).toBe(false)
    }
    // Support presets must NOT inherit Agent Teams tools (`seat.ts`)
    for (const preset of presets.filter(p => isSupportPreset(p.id))) {
      expect(preset.mountedTools.has('spawn_teammate'), `${preset.id} must NOT mount spawn_teammate`).toBe(false)
    }
  })

  it('DSH 0.3.0 applyPatch 默认关闭：11 预设均不挂 apply_patch，9 个可写预设显式 applyPatch: false', () => {
    expect(presets.length).toBeGreaterThanOrEqual(11)
    for (const preset of presets) {
      expect(preset.mountedTools.has('apply_patch'), `${preset.id} must NOT mount apply_patch`).toBe(false)
    }
    const writable = ['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales', 'worker', 'worker-orchestrator', 'quality-loop-producer']
    expect(writable).toHaveLength(9)
    for (const id of writable) {
      const preset = presets.find(p => p.id === id)
      expect(preset, `${id} preset must exist`).toBeDefined()
      expect(preset!.toolFsConfig?.applyPatch, `${id} must explicitly set applyPatch: false`).toBe(false)
    }
    for (const id of ['worker-researcher', 'quality-loop-verifier']) {
      const preset = presets.find(p => p.id === id)
      expect(preset, `${id} preset must exist`).toBeDefined()
      expect(preset!.toolFsConfig?.write, `${id} stays read-only (write: false)`).toBe(false)
      expect(preset!.toolFsConfig?.edit, `${id} stays read-only (edit: false)`).toBe(false)
      expect(preset!.mountedTools.has('apply_patch'), `${id} must NOT mount apply_patch`).toBe(false)
    }
  })

  it('local-clause prohibitive filter catches promises even next to unrelated `not`/`never` lines or trailing clauses', () => {
    // Trailing negation on the same line must NOT swallow an earlier promise
    const sameLine = findPromisedTools('revise via `bash`, never wait/poll')
    expect(sameLine.map(h => h.tool)).toEqual(['bash'])
    // Negation on the previous line must NOT swallow a promise on the next line
    const nextLine = findPromisedTools('Do not guess.\nPlease call `bash` now.')
    expect(nextLine.map(h => h.tool)).toEqual(['bash'])
    // Negation immediately left of the token IS recognized as prohibitive
    const negated = findPromisedTools('revise via `send_to_subagent`, never wait/poll with `bash`')
    expect(negated.map(h => h.tool)).toEqual(['send_to_subagent'])
  })

  it('every preset persona and own skills only promise tools actually mounted for that preset', () => {
    expect(presets.length).toBeGreaterThan(0)
    let scannedDocs = 0
    const offenders: string[] = []
    for (const preset of presets) {
      if (preset.persona !== '') {
        scannedDocs += 1
        for (const hit of findPromisedTools(preset.persona)) {
          if (!preset.mountedTools.has(hit.tool)) {
            offenders.push(`${preset.id} persona:${String(hit.line)} promises unmounted \`${hit.tool}\` → ${hit.excerpt}`)
          }
        }
      }
      const skillDocs = walkMarkdown(join(preset.dir, 'skills'))
      for (const file of skillDocs) {
        scannedDocs += 1
        const relFile = relative(ROOT, file)
        const briefAllowed = DELEGATOR_BRIEF_ALLOWLIST[relFile]
        const text = readFileSync(file, 'utf8')
        for (const hit of findPromisedTools(text)) {
          if (briefAllowed?.has(hit.tool)) continue
          if (!preset.mountedTools.has(hit.tool)) {
            offenders.push(`${relFile}:${String(hit.line)} (${preset.id}) promises unmounted \`${hit.tool}\` → ${hit.excerpt}`)
          }
        }
      }
    }
    expect(scannedDocs, 'must scan persona + skill documents across presets').toBeGreaterThan(25)
    expect(offenders).toEqual([])
  })

  it('all presets/_shared/** skills and content/**/*.md (including content/AGENTS.md) never promise globally unmounted tools', () => {
    const sharedFiles = walkMarkdown(join(PRESETS_DIR, '_shared'))
    const contentFiles = walkMarkdown(CONTENT_DIR)
    const agentsMd = join(CONTENT_DIR, 'AGENTS.md')
    // fail-closed: both `_shared/` and `content/` must be non-empty + explicit AGENTS.md inclusion
    expect(sharedFiles.length, 'must scan presets/_shared/**/*.md').toBeGreaterThanOrEqual(3)
    expect(contentFiles.length, 'must scan full content/**/*.md tree').toBeGreaterThan(40)
    expect(contentFiles).toContain(agentsMd)

    const unionMounted = new Set<string>()
    for (const preset of presets) {
      for (const tool of preset.mountedTools) unionMounted.add(tool)
    }
    expect(unionMounted.size).toBeGreaterThan(15)

    const offenders: string[] = []
    for (const file of [...sharedFiles, ...contentFiles]) {
      const text = readFileSync(file, 'utf8')
      for (const hit of findPromisedTools(text)) {
        if (!unionMounted.has(hit.tool)) {
          offenders.push(`${relative(ROOT, file)}:${String(hit.line)} promises globally unmounted \`${hit.tool}\` → ${hit.excerpt}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('tool-diet denied tools are never promised to denied roles in persona or skills', () => {
    const deniedPresets = presets.filter(p => p.deniedTools.size > 0)
    expect(deniedPresets.length, 'must observe non-empty tool-diet restricted presets').toBeGreaterThanOrEqual(8)
    const offenders: string[] = []
    for (const preset of deniedPresets) {
      const sources: Array<{ label: string; text: string }> = [{ label: `${preset.id}/persona`, text: preset.persona }]
      for (const file of walkMarkdown(join(preset.dir, 'skills'))) {
        sources.push({ label: relative(ROOT, file), text: readFileSync(file, 'utf8') })
      }
      for (const src of sources) {
        for (const hit of findPromisedTools(src.text)) {
          if (preset.deniedTools.has(hit.tool)) {
            offenders.push(`${src.label}:${String(hit.line)} promises tool-diet denied \`${hit.tool}\` → ${hit.excerpt}`)
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })

  // 负例留证 2026-12-04：BUG-496 —— worker-researcher/agent.cordis.yml 仍指示 `search past sessions` 与引用 `session id`（已卸除 session_search）
  // ⇒ 本用例红；清理后绿。BUG-496
  // 负例留证 2026-12-05：向 bashless 技能写入 `node verdict-hash.mjs` 或 `curl -s` 或 `search past sessions`（无反引号工具名，复现 BUG-496/BUG-520）
  // ⇒ findRemovedCapabilityPromises 必红；加局部否定词（`never run node foo.mjs`）放行。BUG-520
  it('BUG-496 / BUG-520：自然语言与命令行守卫拦截全部 preset/shared/content 对已摘除能力的非反引号承诺', () => {
    const researcher = readFileSync(join(PRESETS_DIR, 'worker-researcher/agent.cordis.yml'), 'utf8')
    expect(researcher).not.toMatch(/search past sessions/i)
    expect(researcher).not.toMatch(/\bsession id\b/i)

    // Positive negative-control on scanner itself (proves non-backticked & fenced shell prescriptions are caught & local negation works)
    const noBash = new Set(['read', 'write'])
    expect(findRemovedCapabilityPromises('Run `node scripts/verdict-hash.mjs` to sign.', noBash).map(h => h.capability)).toEqual(['bash'])
    expect(findRemovedCapabilityPromises('```sh\nnode <company-content>/../presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs --fix\n```', noBash).map(h => h.capability)).toEqual(['bash'])
    expect(findRemovedCapabilityPromises('```json\n{"example":"node foo.mjs"}\n```', noBash)).toEqual([])
    expect(findRemovedCapabilityPromises('Use curl -sS https://example.com to inspect.', noBash).map(h => h.capability)).toEqual(['bash'])
    expect(findRemovedCapabilityPromises('You can search past sessions for prior context.', noBash).map(h => h.capability)).toEqual(['session_search'])
    expect(findRemovedCapabilityPromises('Never run node scripts/verdict-hash.mjs; use the tool instead.', noBash)).toEqual([])

    const offenders: string[] = []
    let scannedDocs = 0
    for (const preset of presets) {
      if (preset.persona !== '') {
        scannedDocs += 1
        for (const hit of findRemovedCapabilityPromises(preset.persona, preset.mountedTools)) {
          offenders.push(`${preset.id} persona:${String(hit.line)} promises removed ${hit.capability} (${hit.label}) → ${hit.excerpt}`)
        }
      }
      for (const file of walkMarkdown(join(preset.dir, 'skills'))) {
        scannedDocs += 1
        const text = readFileSync(file, 'utf8')
        for (const hit of findRemovedCapabilityPromises(text, preset.mountedTools)) {
          offenders.push(`${relative(ROOT, file)}:${String(hit.line)} (${preset.id}) promises removed ${hit.capability} (${hit.label}) → ${hit.excerpt}`)
        }
      }
    }
    const unionMounted = new Set<string>()
    for (const preset of presets) {
      for (const tool of preset.mountedTools) unionMounted.add(tool)
    }
    for (const file of [...walkMarkdown(join(PRESETS_DIR, '_shared')), ...walkMarkdown(CONTENT_DIR)]) {
      scannedDocs += 1
      const text = readFileSync(file, 'utf8')
      for (const hit of findRemovedCapabilityPromises(text, unionMounted)) {
        offenders.push(`${relative(ROOT, file)}:${String(hit.line)} promises globally removed ${hit.capability} (${hit.label}) → ${hit.excerpt}`)
      }
    }
    expect(scannedDocs, 'must scan persona + skills + _shared + content for removed capabilities').toBeGreaterThan(70)
    expect(offenders).toEqual([])
  })
})
