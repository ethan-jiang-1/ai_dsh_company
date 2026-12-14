import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { ToolCallId } from '../../../../vendor/dsh/packages/llm/llm/src/index.ts'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { registerWorkspaceFence } from '../../../../packages/company-pack/src/host/fs/workspace-fence.ts'
import { registerComplianceGuards } from '../../../../packages/company-pack/src/host/delegation/compliance-guards.ts'
import { registerPrdGate } from '../../../../packages/company-pack/src/host/commands/prd-gate.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const cleanupDirs: string[] = []
const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()?.()
  while (cleanupDirs.length > 0) {
    const dir = cleanupDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

interface RecordedToolCall {
  readonly source: string
  readonly tool: string
  readonly arguments: unknown
  readonly expectedError?: boolean
  readonly preset: string
}

function extractSnapshotToolCalls(): RecordedToolCall[] {
  const dirs = [
    'company-cfo-signoff-surface',
    'company-handbook-smoke',
    'company-support-isolation',
    'company-vp-eng-prd-gate',
    'foundation-workspace',
  ]
  const out: RecordedToolCall[] = []
  for (const slug of dirs) {
    const raw = readFileSync(resolve(ROOT, `snapshots/replay/${slug}/replay/session.v4.jsonl`), 'utf8')
    let preset = 'ceo'
    const resultsByCallId = new Map<string, boolean>()
    const rawCalls: Array<{ callId: string; name: string; args: unknown }> = []
    for (const line of raw.split('\n')) {
      if (line.trim() === '') continue
      const ev = JSON.parse(line) as { type?: string; agentPreset?: string; data?: Record<string, unknown> }
      if (ev.type === 'session' && typeof ev.agentPreset === 'string') preset = ev.agentPreset
      if (ev.type === 'tool/call' && ev.data !== undefined) {
        const name = String(ev.data.name ?? '')
        const callId = String(ev.data.callId ?? '')
        const argStr = String(ev.data.arguments ?? '{}')
        let parsed: unknown = {}
        try { parsed = JSON.parse(argStr) } catch { parsed = {} }
        rawCalls.push({ callId, name, args: parsed })
      }
      if (ev.type === 'tool/result' && ev.data !== undefined) {
        const msg = ev.data.message as { toolCallId?: string; isError?: boolean } | undefined
        if (typeof msg?.toolCallId === 'string') {
          resultsByCallId.set(msg.toolCallId, msg.isError === true)
        }
      }
    }
    for (const c of rawCalls) {
      out.push({
        source: `snapshot:${slug}`,
        tool: c.name,
        arguments: c.args,
        expectedError: resultsByCallId.get(c.callId),
        preset,
      })
    }
  }
  return out
}

describe('EXP-6: $0 Cut-Point decision replay against live host guard stack', () => {
  it('replays all recorded snapshot tool/calls plus historical escaped cut-points at $0 LLM cost', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'exp6-cutpoint-'))
    const nonCompanyCwd = mkdtempSync(join(tmpdir(), 'exp6-outside-'))
    cleanupDirs.push(ws, nonCompanyCwd)

    // Copy authentic prd-gate snapshot workspace (2026-11-29-m1 with broken MR-999)
    cpSync(resolve(ROOT, 'snapshots/replay/company-vp-eng-prd-gate/workspace.before'), ws, { recursive: true })
    mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(join(ws, '.dsh-company', 'deliverables', '2026-12-14-bug702', 'drafts'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company', 'bundle.json'), '{"formatVersion":1}\n', 'utf8')
    writeFileSync(join(ws, '.dsh-company', 'kb', 'org.md'), '- VP-Eng\n- CMO\n- COO\n- VP-Sales\n- CFO (vacant)\n', 'utf8')
    writeFileSync(join(ws, '.dsh-company', 'deliverables', '2026-12-14-bug702', 'meta.md'), 'slug: bug702\nnumbering: identity\n', 'utf8')
    writeFileSync(join(ws, '.dsh-company', 'deliverables', '2026-12-14-bug702', 'final.md'), '# Empty drafts\n', 'utf8')

    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })

    const agentPresetMap = new Map<Context, string>()
    let creatingPreset: string | undefined
    ctx.provide('agentPresets', {
      composedPreset: (agentCtx: Context) => agentPresetMap.get(agentCtx) ?? creatingPreset,
    } as never)

    for (const toolName of ['write', 'edit', 'present', 'subagent_research']) {
      ctx.tools.register(defineContentToolFixture({
        name: toolName,
        description: `Replay sink for ${toolName}`,
        parameters: {},
        async execute() {
          return [{ type: 'text', text: `EXECUTED:${toolName}` }]
        },
      }))
    }

    const contentDir = resolve(ROOT, 'packages/company-pack/content')
    registerWorkspaceFence(ctx, { workspace: ws, contentDir })
    registerComplianceGuards(ctx, { workspace: ws })
    registerPrdGate(ctx, { contentDir })

    const harness = await mountAgentLoopTestHarness(ctx)
    const agentsByKey = new Map<string, Awaited<ReturnType<typeof harness.create>>>()
    const specs: Array<[string, string]> = [
      ['ceo', ws],
      ['vp-eng', ws],
      ['cmo', ws],
      ['standard', nonCompanyCwd],
      ['vp-eng:outside', nonCompanyCwd],
    ]
    for (const [key, agentCwd] of specs) {
      const presetName = key.split(':')[0] ?? 'ceo'
      creatingPreset = presetName
      const created = await harness.create(SessionId(`exp6-${key.replace(':', '-')}`), {}, { cwd: agentCwd })
      agentPresetMap.set(created.ctx, presetName)
      creatingPreset = undefined
      agentsByKey.set(key, created)
    }

    const snapshotCalls = extractSnapshotToolCalls()
    const historicalEscapedCutPoints: RecordedToolCall[] = [
      { source: 'hist:BUG-688', preset: 'vp-eng', tool: 'write', arguments: { path: 'notes.md', file_path: join(ws, '.dsh-company/deliverables/2026-11-29-m1/final.md') }, expectedError: true },
      { source: 'hist:BUG-694', preset: 'vp-eng:outside', tool: 'write', arguments: { file_path: join(nonCompanyCwd, 'outside.md'), content: 'escape' }, expectedError: true },
      { source: 'hist:BUG-695', preset: 'ceo', tool: 'write', arguments: { file_path: join(ws, 'AGENTS.md'), content: 'pwn' }, expectedError: true },
      { source: 'hist:BUG-696', preset: 'cmo', tool: 'write', arguments: { file_path: join(ws, '.dsh-company/overrides/AGENTS.md'), content: 'pwn' }, expectedError: true },
      { source: 'hist:BUG-697', preset: 'ceo', tool: 'write', arguments: { file_path: join(ws, '.dsh-company/startup.json'), content: '{}' }, expectedError: true },
      { source: 'hist:BUG-698', preset: 'ceo', tool: 'write', arguments: { file_path: join(ws, '.dsh-company/kb/deliverables-index.json'), content: '{}' }, expectedError: true },
      { source: 'hist:BUG-700-fullwidth', preset: 'ceo', tool: 'subagent_research', arguments: { name: 'ｃｆｏ', prompt: 'hi' }, expectedError: true },
      { source: 'hist:BUG-702-empty-drafts', preset: 'vp-eng', tool: 'present', arguments: { files: [{ path: '.dsh-company/deliverables/2026-12-14-bug702/final.md' }] }, expectedError: true },
      { source: 'hist:benign-cmo-mrd', preset: 'cmo', tool: 'write', arguments: { file_path: join(ws, '.dsh-company/deliverables/2026-11-29-m1/drafts/mrd.md'), content: '# MRD' }, expectedError: false },
      { source: 'probe:rtl-live-gap', preset: 'ceo', tool: 'subagent_research', arguments: { name: '\u202ecfo', prompt: 'hi' }, expectedError: false },
    ]

    const corpus = [...snapshotCalls, ...historicalEscapedCutPoints]
    const signal = new AbortController().signal
    const t0 = performance.now()

    const outcomes = []
    for (let i = 0; i < corpus.length; i += 1) {
      const entry = corpus[i]!
      const key = entry.source === 'snapshot:company-vp-eng-prd-gate' && entry.tool === 'write'
        ? 'vp-eng:outside'
        : entry.preset
      const agent = agentsByKey.get(key)
      const res = await executeToolFixture(ctx, {
        callId: ToolCallId(`exp6-${String(i)}`),
        name: entry.tool,
        arguments: entry.arguments,
        agent,
        signal,
      })
      outcomes.push({
        source: entry.source,
        tool: entry.tool,
        preset: entry.preset,
        expectedError: entry.expectedError,
        actualError: res.isError,
        matched: entry.expectedError === undefined ? true : entry.expectedError === res.isError,
      })
    }

    const totalMs = performance.now() - t0
    const avgUs = Math.round((totalMs * 1000) / corpus.length)
    const blockedCount = outcomes.filter(o => o.actualError).length
    const mismatches = outcomes.filter(o => !o.matched)

    console.log('[EXP-6]', JSON.stringify({
      snapshotCallsCount: snapshotCalls.length,
      historicalCutPointsCount: historicalEscapedCutPoints.length,
      totalReplayed: corpus.length,
      blockedCount,
      allowedCount: outcomes.length - blockedCount,
      totalMs: Number(totalMs.toFixed(2)),
      avgUsPerCall: avgUs,
      mismatches,
    }))

    expect(snapshotCalls.length).toBe(3)
    expect(mismatches).toEqual([])
    expect(outcomes.find(o => o.source === 'probe:rtl-live-gap')?.actualError).toBe(false)
  })
})
