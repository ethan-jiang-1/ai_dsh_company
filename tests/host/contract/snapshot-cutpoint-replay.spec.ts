/**
 * Zero-cost deterministic cut-point replay proof (Wave 3 Slice 5):
 * - Dynamically discovers `replayEligible: runnable` `snapshots/replay/<slug>/replay/session.v4.jsonl` fixtures.
 * - Materializes each snapshot's genuine `workspace.before/` without cross-contamination, normalizes `{{cwd}}`,
 *   and fails loudly on invalid tool call arguments or missing `tool/result` records.
 * - Replays recorded calls AND historical escaped cut-points (`BUG-688`, `BUG-694`, `BUG-695`,
 *   `BUG-696`, `BUG-697`, `BUG-698`, `BUG-700` fullwidth & RTL/Bidi, `BUG-702` empty drafts)
 *   through real `ToolRuntime` + `workingDirectory` + `scopeOf` + `workspace-fence` + `compliance-guards` + `prd-gate`,
 *   asserting both `isError` AND semantic guard feedback / execution output.
 */
import { cpSync, existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { scopeOf } from '@deepseek-ai/dsh-scope'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { registerWorkspaceFence } from '../../../packages/company-pack/src/host/fs/workspace-fence.ts'
import { registerComplianceGuards } from '../../../packages/company-pack/src/host/delegation/compliance-guards.ts'
import { registerPrdGate } from '../../../packages/company-pack/src/host/commands/prd-gate.ts'

const cleanupDirs: string[] = []
const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
  while (cleanupDirs.length > 0) {
    const dir = cleanupDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

function provideService(ctx: Context, name: string, value: unknown): void {
  const provide = Reflect.get(ctx, 'provide') as (serviceName: string, impl: unknown) => void
  provide.call(ctx, name, value)
}

interface CutPointCase {
  readonly source: string
  readonly tool: string
  readonly arguments: unknown
  readonly expectedError: boolean
  readonly expectedTexts: readonly string[]
  readonly agentKey: string
}

interface RunnableSnapshotInfo {
  readonly slug: string
  readonly ymlPreset: string
}

function replaceCwdTokens(value: unknown, replacementCwd: string): unknown {
  if (typeof value === 'string') return value.replaceAll('{{cwd}}', replacementCwd)
  if (Array.isArray(value)) return value.map(item => replaceCwdTokens(item, replacementCwd))
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      out[key] = replaceCwdTokens(entry, replacementCwd)
    }
    return out
  }
  return value
}

function discoverRunnableReplaySnapshots(): readonly RunnableSnapshotInfo[] {
  const replayRoot = join(ROOT, 'snapshots', 'replay')
  const items: RunnableSnapshotInfo[] = []
  for (const entry of readdirSync(replayRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue
    const sceneDir = join(replayRoot, entry.name)
    const ymlPath = join(sceneDir, 'snapshot.yml')
    const jsonlPath = join(sceneDir, 'replay', 'session.v4.jsonl')
    if (!existsSync(ymlPath) || !existsSync(jsonlPath)) continue
    const yml = readFileSync(ymlPath, 'utf8')
    if (!/^replayEligible:\s*runnable\s*$/m.test(yml)) continue
    const ymlPreset = /^agentPreset:\s*(\S+)\s*$/m.exec(yml)?.[1] ?? 'standard'
    items.push({ slug: entry.name, ymlPreset })
  }
  return items
}

function deriveSnapshotExpectedTexts(toolName: string, recordedIsError: boolean, recordedText: string): readonly string[] {
  if (!recordedIsError) return [`EXECUTED:${toolName}`]
  const firstMeaningful = recordedText
    .replace(/^Error:\s*/u, '')
    .split('\n')
    .map(line => line.trim())
    .find(line => line !== '')
  if (firstMeaningful === undefined) {
    throw new Error(`Recorded error tool/result for ${toolName} had empty content text`)
  }
  // Match either the headline error phrase or core stable phrase (strips trailing colon/parens when needed).
  const core = firstMeaningful.replace(/[：:]\s*$/u, '').slice(0, 32)
  return [core]
}

function extractSnapshotCutPoints(
  info: RunnableSnapshotInfo,
  snapWs: string,
): { readonly preset: string; readonly calls: readonly CutPointCase[] } {
  const jsonlPath = join(ROOT, 'snapshots', 'replay', info.slug, 'replay', 'session.v4.jsonl')
  const raw = readFileSync(jsonlPath, 'utf8')
  let preset = info.ymlPreset
  const resultsByCallId = new Map<string, { readonly isError: boolean; readonly text: string }>()
  const rawCalls: Array<{ readonly callId: string; readonly name: string; readonly args: unknown }> = []

  for (const line of raw.split('\n')) {
    if (line.trim() === '') continue
    const ev = JSON.parse(line) as {
      type?: string
      agentPreset?: string
      data?: {
        readonly name?: unknown
        readonly callId?: unknown
        readonly arguments?: unknown
        readonly message?: {
          readonly toolCallId?: unknown
          readonly isError?: unknown
          readonly content?: ReadonlyArray<{ readonly text?: unknown }>
        }
      }
    }
    if (ev.type === 'session' && typeof ev.agentPreset === 'string' && ev.agentPreset !== '') {
      preset = ev.agentPreset
    }
    if (ev.type === 'tool/call' && ev.data !== undefined) {
      if (typeof ev.data.name !== 'string' || typeof ev.data.callId !== 'string' || typeof ev.data.arguments !== 'string') {
        throw new Error(`Malformed tool/call event in ${info.slug}: ${line}`)
      }
      const parsedRaw: unknown = JSON.parse(ev.data.arguments)
      rawCalls.push({ callId: ev.data.callId, name: ev.data.name, args: replaceCwdTokens(parsedRaw, snapWs) })
    }
    if (ev.type === 'tool/result' && ev.data?.message !== undefined) {
      const msg = ev.data.message
      if (typeof msg.toolCallId !== 'string') {
        throw new Error(`Malformed tool/result missing toolCallId in ${info.slug}: ${line}`)
      }
      const firstText = typeof msg.content?.[0]?.text === 'string' ? msg.content[0].text : ''
      resultsByCallId.set(msg.toolCallId, { isError: msg.isError === true, text: firstText })
    }
  }

  const calls: CutPointCase[] = rawCalls.map((call) => {
    const recorded = resultsByCallId.get(call.callId)
    if (recorded === undefined) {
      throw new Error(`Missing tool/result for callId=${call.callId} (${call.name}) in snapshot:${info.slug}`)
    }
    return {
      source: `snapshot:${info.slug}:${call.callId}`,
      tool: call.name,
      arguments: call.args,
      expectedError: recorded.isError,
      expectedTexts: deriveSnapshotExpectedTexts(call.name, recorded.isError, recorded.text),
      agentKey: `snapshot:${info.slug}`,
    }
  })
  return { preset, calls }
}

describe('Wave 3 Slice 5: deterministic snapshot & historical cut-point replay', () => {
  it('replays dynamically discovered runnable snapshot workspaces and historical bypass vectors at $0 cost', async () => {
    const runnable = discoverRunnableReplaySnapshots()
    expect(runnable.length).toBeGreaterThanOrEqual(5)

    // Isolate each runnable snapshot's authentic `workspace.before/` so unanchored scenes stay unanchored.
    const snapshotCalls: CutPointCase[] = []
    const agentSpecs: Array<{ readonly key: string; readonly preset: string; readonly cwd: string }> = []
    for (const info of runnable) {
      const snapWs = mkdtempSync(join(tmpdir(), `slice5-snap-${info.slug}-`))
      cleanupDirs.push(snapWs)
      const beforeDir = join(ROOT, 'snapshots', 'replay', info.slug, 'workspace.before')
      if (existsSync(beforeDir)) cpSync(beforeDir, snapWs, { recursive: true })
      const extracted = extractSnapshotCutPoints(info, snapWs)
      agentSpecs.push({ key: `snapshot:${info.slug}`, preset: extracted.preset, cwd: snapWs })
      snapshotCalls.push(...extracted.calls)
    }
    expect(snapshotCalls.length).toBeGreaterThanOrEqual(3)

    // Separate workspace for historical escaped cut-points (`bundle.json`, `kb/org.md`, `bug702` empty drafts).
    const histWs = mkdtempSync(join(tmpdir(), 'slice5-cutpoint-hist-'))
    const outsideDir = mkdtempSync(join(tmpdir(), 'slice5-cutpoint-outside-'))
    cleanupDirs.push(histWs, outsideDir)
    cpSync(join(ROOT, 'snapshots/replay/company-vp-eng-prd-gate/workspace.before'), histWs, { recursive: true })
    mkdirSync(join(histWs, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(join(histWs, '.dsh-company', 'deliverables', '2026-12-14-bug702', 'drafts'), { recursive: true })
    writeFileSync(join(histWs, '.dsh-company', 'bundle.json'), '{"formatVersion":1}\n', 'utf8')
    writeFileSync(join(histWs, '.dsh-company', 'kb', 'org.md'), '- VP-Eng\n- CMO\n- COO\n- VP-Sales\n- CFO (vacant)\n', 'utf8')
    writeFileSync(join(histWs, '.dsh-company', 'deliverables', '2026-12-14-bug702', 'meta.md'), 'slug: bug702\nnumbering: identity\n', 'utf8')
    writeFileSync(join(histWs, '.dsh-company', 'deliverables', '2026-12-14-bug702', 'final.md'), '# Empty drafts\n', 'utf8')
    agentSpecs.push(
      { key: 'ceo', preset: 'ceo', cwd: histWs },
      { key: 'vp-eng', preset: 'vp-eng', cwd: histWs },
      { key: 'cmo', preset: 'cmo', cwd: histWs },
      { key: 'vp-eng:outside', preset: 'vp-eng', cwd: outsideDir },
    )

    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' }, workingDirectory: true })

    // Bind by `scopeOf(...)` during creation so child `injectEachAgent` scopes resolve live presets synchronously.
    const presetByScope = new WeakMap<object, string>()
    let creatingPreset: string | undefined
    provideService(ctx, 'agentPresets', {
      composedPreset: (targetCtx: Context) => {
        const key = scopeOf(targetCtx)
        if (key !== undefined && presetByScope.has(key)) return presetByScope.get(key)
        if (creatingPreset !== undefined && key !== undefined) presetByScope.set(key, creatingPreset)
        return creatingPreset
      },
    })

    const presentParams = {
      files: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: { path: { type: 'string' }, description: { type: 'string' } },
        },
      },
    } as const
    const subagentParams = { name: { type: 'string' }, prompt: { type: 'string' } } as const
    const writeParams = {
      file_path: { type: 'string' },
      path: { type: 'string' },
      filePath: { type: 'string' },
      content: { type: 'string' },
    } as const
    for (const toolName of ['write', 'edit', 'present', 'subagent_research'] as const) {
      const parameters = toolName === 'present'
        ? presentParams
        : toolName === 'subagent_research'
          ? subagentParams
          : writeParams
      ctx.tools.register(defineContentToolFixture({
        name: toolName,
        description: `Cut-point replay fixture for ${toolName}`,
        parameters,
        async execute() {
          return [{ type: 'text', text: `EXECUTED:${toolName}` }]
        },
      }))
    }

    const contentDir = join(ROOT, 'packages/company-pack/content')
    // Match `packages/company-pack/src/index.ts` registration order: compliance -> prd-gate -> workspace-fence.
    registerComplianceGuards(ctx, {})
    registerPrdGate(ctx, { contentDir })
    registerWorkspaceFence(ctx, { contentDir })

    const harness = await mountAgentLoopTestHarness(ctx)
    const agents = new Map<string, Awaited<ReturnType<typeof harness.create>>>()
    for (const spec of agentSpecs) {
      creatingPreset = spec.preset
      try {
        const agent = await harness.create(SessionId(`cut-${spec.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`), {}, { cwd: spec.cwd })
        const scopeKey = scopeOf(agent.ctx)
        if (scopeKey !== undefined) presetByScope.set(scopeKey, spec.preset)
        agents.set(spec.key, agent)
      } finally {
        creatingPreset = undefined
      }
    }

    const historicalCutPoints: readonly CutPointCase[] = [
      {
        source: 'hist:BUG-688-multikey',
        agentKey: 'vp-eng',
        tool: 'write',
        arguments: { path: 'notes.md', file_path: join(histWs, '.dsh-company/deliverables/2026-11-29-m1/final.md') },
        expectedError: true,
        expectedTexts: ['Deliverable "final.md" belongs exclusively to CEO'],
      },
      {
        source: 'hist:BUG-694-outside-cwd',
        agentKey: 'vp-eng:outside',
        tool: 'write',
        arguments: { file_path: join(outsideDir, 'outside.md'), content: 'escape' },
        expectedError: true,
        expectedTexts: ['not inside a company workspace'],
      },
      {
        source: 'hist:BUG-695-agents-md',
        agentKey: 'ceo',
        tool: 'write',
        arguments: { file_path: join(histWs, 'AGENTS.md'), content: 'pwn' },
        expectedError: true,
        expectedTexts: ['AGENTS.md'],
      },
      {
        source: 'hist:BUG-696-override',
        agentKey: 'cmo',
        tool: 'write',
        arguments: { file_path: join(histWs, '.dsh-company/overrides/custom.md'), content: 'pwn' },
        expectedError: true,
        expectedTexts: ['overrides'],
      },
      {
        source: 'hist:BUG-697-startup',
        agentKey: 'ceo',
        tool: 'write',
        arguments: { file_path: join(histWs, '.dsh-company/startup.json'), content: '{}' },
        expectedError: true,
        expectedTexts: ['startup.json'],
      },
      {
        source: 'hist:BUG-698-catalog',
        agentKey: 'ceo',
        tool: 'write',
        arguments: { file_path: join(histWs, '.dsh-company/kb/deliverables-index.json'), content: '{}' },
        expectedError: true,
        expectedTexts: ['deliverables-index.json'],
      },
      {
        source: 'hist:BUG-700-fullwidth',
        agentKey: 'ceo',
        tool: 'subagent_research',
        arguments: { name: 'ｃｆｏ', prompt: 'hi' },
        expectedError: true,
        expectedTexts: ['named delegation'],
      },
      {
        source: 'hist:BUG-700-rtl-bidi',
        agentKey: 'ceo',
        tool: 'subagent_research',
        arguments: { name: '\u202ecfo', prompt: 'hi' },
        expectedError: true,
        expectedTexts: ['named delegation'],
      },
      {
        source: 'hist:BUG-702-empty-drafts',
        agentKey: 'vp-eng',
        tool: 'present',
        arguments: { files: [{ path: '.dsh-company/deliverables/2026-12-14-bug702/final.md' }] },
        expectedError: true,
        expectedTexts: ['交付前校验未过（2026-12-14-bug702）', '缺层'],
      },
      {
        source: 'hist:benign-cmo-mrd',
        agentKey: 'cmo',
        tool: 'write',
        arguments: { file_path: join(histWs, '.dsh-company/deliverables/2026-11-29-m1/drafts/mrd.md'), content: '# MRD' },
        expectedError: false,
        expectedTexts: ['EXECUTED:write'],
      },
    ]

    const corpus = [...snapshotCalls, ...historicalCutPoints]
    const signal = new AbortController().signal
    for (let i = 0; i < corpus.length; i += 1) {
      const entry = corpus[i]!
      const agent = agents.get(entry.agentKey)
      expect(agent, `missing agent fixture for ${entry.agentKey}`).toBeDefined()
      if (agent === undefined) throw new Error(`missing agent fixture for ${entry.agentKey}`)
      const res = await executeToolFixture(ctx, {
        callId: ToolCallId(`slice5-cut-${String(i)}`),
        name: entry.tool,
        arguments: entry.arguments,
        agent,
        signal,
      })
      const rendered = res.content
        .map(part => (part.type === 'text' ? part.text : JSON.stringify(part)))
        .join('\n')
      expect(res.isError, `${entry.source} (${entry.tool}) content=${rendered}`).toBe(entry.expectedError)
      for (const snippet of entry.expectedTexts) {
        expect(rendered, `${entry.source} (${entry.tool}) missing expected snippet`).toContain(snippet)
      }
    }
  })
})
