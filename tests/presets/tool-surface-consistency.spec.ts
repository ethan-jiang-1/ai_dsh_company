// Bidirectional tool-surface consistency guard: mounted tools ↔ `presets/` + all `content/**/*.md`
// (including `content/AGENTS.md`).
//
// Why: Recent P1 escapes (BUG-425/427/428/430) all share one failure class — a persona, skill, or
// handbook document promises a tool channel that is not actually mounted (or is denied by tool-diet)
// for that role or deployment.
//
// Proves (keyless, millisecond):
// 1. Derives each preset's effective mounted tool set directly from real `cordis.patch.yml`,
//    `presets/<id>/agent.cordis.yml` (recursively flattening `cordis:group`), and
//    `restrictedToolsForPreset()` in `tool-diet.ts` (zero shadow list).
// 2. Every role/support preset's persona and own `skills/**/*.md` never promise a known tool in
//    non-prohibitive context unless that preset actually mounts it (and is not denied by tool-diet).
// 3. Every `.md` file under `packages/company-pack/content/` (explicitly verifying `content/AGENTS.md`
//    is scanned, fail-closed `> 40` files) never promises a globally unmounted/removed tool in
//    non-prohibitive context.
//
// Does NOT prove: runtime LLM tool-selection behavior (covered by `behavior-eval.entry.mjs` / `--drive`).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import { loadCordisYaml } from '../../tools/lib/core/repo-markdown.mjs'
import { restrictedToolsForPreset } from '../../packages/company-pack/src/host/delegation/tool-diet.ts'

const PRESETS_DIR = join(ROOT, 'packages/company-pack/presets')
const CONTENT_DIR = join(ROOT, 'packages/company-pack/content')
const PATCH_FILE = join(ROOT, 'packages/company-pack/cordis.patch.yml')

/** Package → concrete tool names contributed by that package. */
const PACKAGE_TOOLS: Readonly<Record<string, readonly string[]>> = {
  '@deepseek-ai/dsh-tool-fs': ['read', 'write', 'edit', 'read_image'],
  '@deepseek-ai/dsh-tool-fs-search': ['glob', 'grep'],
  '@deepseek-ai/dsh-tool-web': ['web_search', 'web_fetch'],
  '@deepseek-ai/dsh-tool-bash': ['bash'],
  '@deepseek-ai/dsh-tool-session-query': ['session_search'],
  '@deepseek-ai/dsh-tool-schedule': ['schedule_create', 'schedule_list', 'schedule_update', 'schedule_delete'],
  '@deepseek-ai/dsh-tool-present': ['present'],
  '@deepseek-ai/dsh-tool-ask-user': ['ask_user_question'],
  '@deepseek-ai/dsh-tool-skill': ['skill'],
  '@deepseek-ai/dsh-tool-todo': ['todo_write', 'todo_read'],
  '@deepseek-ai/dsh-tool-goal': ['create_goal', 'get_goal', 'update_goal'],
  '@deepseek-ai/dsh-tool-cordis': ['cordis_inspect_list', 'cordis_inspect_query'],
  '@deepseek-ai/dsh-tool-workflow': ['run_workflow'],
  '@deepseek-ai/dsh-tool-subagent-control': ['send_to_subagent', 'wait_agent', 'close_agent'],
  '@deepseek-ai/dsh-tool-subagent-control/list-agents': ['list_agents'],
  '@deepseek-ai/dsh-experimental-tool-agent-team': ['spawn_teammate', 'send_message', 'wait_agent', 'list_agents', 'close_agent'],
  'dsh-company-pack': ['request_signoff', 'cultivation_propose', 'workspace_doors'],
}

/** Built-in session debugger tools (present globally unless denied by tool-diet). */
const GLOBAL_DEBUG_TOOLS: readonly string[] = [
  'session_event_read',
  'session_event_search',
  'session_event_trace',
  'session_trace',
]

/** All known tool names across the universe (including removed ones like `bash` / `session_search`). */
const ALL_KNOWN_TOOLS = new Set<string>([
  ...Object.values(PACKAGE_TOOLS).flat(),
  ...GLOBAL_DEBUG_TOOLS,
  'subagent',
  'vp_eng',
  'vp_sales',
  'vp_cmo',
  'coo',
  'cfo',
  'subagent_research',
  'quality_loop_produce',
  'quality_loop_verify',
])

/** Prohibitive / negation context on same or previous line (forbids treating a prohibition as a promise). */
const PROHIBITIVE_RE = /\b(?:never|not|don't|do not|does not|without|avoid|no longer|forbidden|removed|disabled|instead of|rather than|cannot|can't)\b|不要|禁止|不许|绝不|不再|不挂|已摘除|不可用|不是|代替/i

interface CordisPluginRow {
  readonly id?: string
  readonly name?: string
  readonly disabled?: boolean
  readonly group?: boolean
  readonly config?: unknown
  readonly insert?: readonly CordisPluginRow[]
}

/** Recursively flatten plugin rows (including `insert` arrays and `cordis:group` nested config arrays). */
function flattenPluginRows(nodes: unknown, out: CordisPluginRow[] = []): CordisPluginRow[] {
  if (!Array.isArray(nodes)) return out
  for (const item of nodes) {
    if (item === null || typeof item !== 'object') continue
    const row = item as CordisPluginRow
    if (row.disabled === true) continue
    out.push(row)
    if (Array.isArray(row.insert)) flattenPluginRows(row.insert, out)
    if (row.group === true && Array.isArray(row.config)) flattenPluginRows(row.config, out)
  }
  return out
}

/** Extract global bundle tools from `cordis.patch.yml`. */
function bundleMountedTools(): Set<string> {
  const doc = loadCordisYaml(readFileSync(PATCH_FILE, 'utf8'))
  const rows = flattenPluginRows(doc)
  const tools = new Set<string>(GLOBAL_DEBUG_TOOLS)
  for (const row of rows) {
    if (typeof row.name !== 'string') continue
    for (const tool of PACKAGE_TOOLS[row.name] ?? []) tools.add(tool)
  }
  return tools
}

interface PresetSurface {
  readonly id: string
  readonly dir: string
  readonly ymlPath: string
  readonly persona: string
  readonly mountedTools: ReadonlySet<string>
  readonly deniedTools: ReadonlySet<string>
}

/** Derive every preset's real mounted tools from `agent.cordis.yml` + bundle + `tool-diet.ts`. */
function discoverPresets(bundleTools: ReadonlySet<string>): readonly PresetSurface[] {
  const out: PresetSurface[] = []
  for (const entry of readdirSync(PRESETS_DIR, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.name.startsWith('_')) continue
    const dir = join(PRESETS_DIR, entry.name)
    const ymlPath = join(dir, 'agent.cordis.yml')
    if (!existsSync(ymlPath)) continue
    const doc = loadCordisYaml(readFileSync(ymlPath, 'utf8'))
    const topRows = flattenPluginRows(doc)
    const presetRow = topRows.find(r => r.name === '@deepseek-ai/dsh-agent-preset')
    const cfg = (presetRow?.config ?? {}) as { id?: string; plugins?: unknown }
    const id = cfg.id ?? entry.name
    const pluginRows = flattenPluginRows(cfg.plugins)
    const personaRow = pluginRows.find(r => r.name === '@deepseek-ai/dsh-persona')
    const persona = String(((personaRow?.config ?? {}) as { prefix?: string }).prefix ?? '')

    const mounted = new Set<string>(bundleTools)
    for (const row of pluginRows) {
      if (typeof row.name !== 'string') continue
      if (row.name === '@deepseek-ai/dsh-tool-subagent') {
        const subCfg = (row.config ?? {}) as { toolName?: string }
        mounted.add(typeof subCfg.toolName === 'string' && subCfg.toolName !== '' ? subCfg.toolName : 'subagent')
        continue
      }
      if (row.name === '@deepseek-ai/dsh-tool-fs') {
        const fsCfg = (row.config ?? {}) as { readOnly?: boolean }
        if (fsCfg.readOnly === true) {
          mounted.add('read')
          mounted.add('read_image')
        } else {
          for (const tool of PACKAGE_TOOLS[row.name] ?? []) mounted.add(tool)
        }
        continue
      }
      for (const tool of PACKAGE_TOOLS[row.name] ?? []) mounted.add(tool)
    }
    const denied = new Set(restrictedToolsForPreset(id))
    for (const d of denied) mounted.delete(d)
    // Support presets without explicit agent-team/subagent rows do not get team tools in practice,
    // while keeping bundle-wide tools that aren't denied.
    out.push({ id, dir, ymlPath, persona, mountedTools: mounted, deniedTools: denied })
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

/** Find backticked known-tool tokens in `text` that are NOT in a prohibitive context. */
function findPromisedTools(text: string): ReadonlyArray<{ readonly line: number; readonly tool: string; readonly excerpt: string }> {
  const hits: Array<{ line: number; tool: string; excerpt: string }> = []
  const lines = text.split('\n')
  let inFence = false
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!
    if (/^\s*(?:```|~~~)/.test(line)) { inFence = !inFence; continue }
    if (inFence) continue
    const prev = lines[i - 1] ?? ''
    if (PROHIBITIVE_RE.test(line) || PROHIBITIVE_RE.test(prev)) continue
    for (const m of line.matchAll(/`([a-z][a-z0-9_]*)`/g)) {
      const token = m[1]!
      if (ALL_KNOWN_TOOLS.has(token)) {
        hits.push({ line: i + 1, tool: token, excerpt: line.trim().slice(0, 100) })
      }
    }
  }
  return hits
}

describe('mounted tool surface ↔ presets/ + content/**/*.md consistency', () => {
  const bundleTools = bundleMountedTools()
  const presets = discoverPresets(bundleTools)

  it('discovers all 11 company role + support presets with non-empty mounted tools (fail-closed)', () => {
    expect(presets.length).toBeGreaterThanOrEqual(11)
    for (const preset of presets) {
      expect(preset.mountedTools.size, `${preset.id} must have mounted tools`).toBeGreaterThan(0)
    }
    // Globally removed tools must NOT be present in any preset
    for (const removed of ['bash', 'session_search']) {
      for (const preset of presets) {
        expect(preset.mountedTools.has(removed), `${preset.id} must not mount removed tool ${removed}`).toBe(false)
      }
    }
  })

  it('every preset persona and own skills only promise tools actually mounted for that preset', () => {
    expect(presets.length).toBeGreaterThan(0)
    let scannedDocs = 0
    const offenders: string[] = []
    for (const preset of presets) {
      // 1) Persona prefix in agent.cordis.yml
      if (preset.persona !== '') {
        scannedDocs += 1
        for (const hit of findPromisedTools(preset.persona)) {
          if (!preset.mountedTools.has(hit.tool)) {
            offenders.push(`${preset.id} persona:${String(hit.line)} promises unmounted \`${hit.tool}\` → ${hit.excerpt}`)
          }
        }
      }
      // 2) Role-owned skills/**/*.md
      const skillDocs = walkMarkdown(join(preset.dir, 'skills'))
      for (const file of skillDocs) {
        scannedDocs += 1
        const text = readFileSync(file, 'utf8')
        for (const hit of findPromisedTools(text)) {
          if (!preset.mountedTools.has(hit.tool)) {
            offenders.push(`${relative(ROOT, file)}:${String(hit.line)} (${preset.id}) promises unmounted \`${hit.tool}\` → ${hit.excerpt}`)
          }
        }
      }
    }
    // fail-closed: scanning 0 documents must fail
    expect(scannedDocs, 'must scan persona + skill documents across presets').toBeGreaterThan(25)
    expect(offenders).toEqual([])
  })

  it('all content/**/*.md (including content/AGENTS.md) never promise globally unmounted/removed tools', () => {
    const contentFiles = walkMarkdown(CONTENT_DIR)
    const agentsMd = join(CONTENT_DIR, 'AGENTS.md')
    // fail-closed: directory count + explicit AGENTS.md inclusion
    expect(contentFiles.length, 'must scan full content/**/*.md tree').toBeGreaterThan(40)
    expect(contentFiles).toContain(agentsMd)

    const unionMounted = new Set<string>()
    for (const preset of presets) {
      for (const tool of preset.mountedTools) unionMounted.add(tool)
    }
    expect(unionMounted.size).toBeGreaterThan(15)

    const offenders: string[] = []
    for (const file of contentFiles) {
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
})
