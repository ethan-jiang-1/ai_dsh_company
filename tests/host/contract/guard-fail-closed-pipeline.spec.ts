/**
 * Real ToolRuntime evidence for Slice 1 fail-closed guards (`workspace-fence` / `prd-gate`).
 *
 * Proves through the real model tool pipeline (`mountAgentLoopTestDependencies` + `NativeToolExecutor`
 * + `executeModelToolFixture`, zero hand-rolled guard loops):
 * 1. A thrown `presetOf` inside `registerWorkspaceFence` never escapes to `pipeline.ts` `final-result`
 *    (which would bypass `tools/post-execute` and leak raw error text) — the call is blocked by the
 *    monotonic `tools.guard()` with a sanitized fail-closed denial and zero disk writes.
 * 2. A thrown `readFile` inside `registerPrdGate` blocks `present` through `tools.guard()`, returns
 *    the language-selected fail-closed denial without host paths, and still records the sanitized
 *    `plugin:company/present-gate` session trace.
 *
 * Does NOT prove: real LLM multi-turn behavior or `apply_patch` parsing (covered by their own specs).
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { pluginRecordOf } from '@deepseek-ai/dsh-session-store'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import * as ToolFs from '../../../vendor/dsh/packages/fs/tool-fs/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { registerWorkspaceFence } from '../../../packages/company-pack/src/host/fs/workspace-fence.ts'
import { registerPrdGate } from '../../../packages/company-pack/src/host/commands/prd-gate.ts'

const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

async function mountHarness(): Promise<Context> {
  const ctx = new Context()
  disposers.push(() => ctx.fiber.dispose())
  await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' }, workingDirectory: true })
  return ctx
}

function hostLeakPath(): string {
  return ['', 'Users', 'alice', 'secret.txt'].join('/')
}

describe('Slice 1 guards through the real model tool pipeline (fail-closed, sanitized)', () => {
  it('workspace-fence internal error blocks the call via tools.guard() with a sanitized fail-closed denial', async () => {
    const root = mkdtempSync(join(tmpdir(), 'guard-fc-fence-'))
    const ws = join(root, 'ws')
    const pack = join(root, 'pack')
    const content = join(pack, 'content')
    mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(content, { recursive: true })
    disposers.push(() => { rmSync(root, { recursive: true, force: true }) })
    const ctx = await mountHarness()
    await ctx.plugin(ToolFs, {})
    registerWorkspaceFence(ctx, {
      contentDir: content,
      packRoot: pack,
      workspace: ws,
      wikiRootFor: () => undefined,
      presetOf: () => { throw new Error(`preset boom ${hostLeakPath()}`) },
    })
    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('s-fence-fc'), {}, { cwd: ws })
    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId('w-fence-fc'),
      name: 'write',
      agent,
      arguments: { file_path: join(ws, 'notes.md'), content: '# notes\n' },
      signal: new AbortController().signal,
    })
    expect(res.isError).toBe(true)
    const text = JSON.stringify(res.content)
    expect(text).toContain('fail-closed')
    expect(text).not.toContain('preset boom')
    expect(text).not.toContain('secret.txt')
    expect(existsSync(join(ws, 'notes.md'))).toBe(false)
  })

  it('prd-gate internal error blocks present via tools.guard(), localized, and records a sanitized trace', async () => {
    const root = mkdtempSync(join(tmpdir(), 'guard-fc-gate-'))
    const ws = join(root, 'ws')
    mkdirSync(join(ws, '.dsh-company', 'deliverables', 'demo'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company', 'deliverables', 'demo', 'final.md'), '# final\n')
    disposers.push(() => { rmSync(root, { recursive: true, force: true }) })
    const ctx = await mountHarness()
    ctx.tools.register(defineContentToolFixture({
      name: 'present',
      description: 'present fixture',
      parameters: { files: { type: 'array', required: true, items: { type: 'json' } } },
      async execute(args) {
        return [{ type: 'text', text: JSON.stringify(args) }]
      },
    }))
    registerPrdGate(ctx, {
      readFile: () => { throw new Error(`io boom ${hostLeakPath()}`) },
      text: (_zh, en) => en,
    })
    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('s-gate-fc'), {}, { cwd: ws })
    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId('present-fc'),
      name: 'present',
      agent,
      arguments: { files: [{ path: '.dsh-company/deliverables/demo/final.md' }] },
      signal: new AbortController().signal,
    })
    expect(res.isError).toBe(true)
    const text = JSON.stringify(res.content)
    expect(text).toContain('Pre-present verification encountered an internal error')
    expect(text).not.toContain('io boom')
    expect(text).not.toContain('secret.txt')

    const records = agent.session.snapshotEvents().map(event => pluginRecordOf(event)).filter(record => record !== undefined)
    const trace = records.find(record => record.type === 'plugin:company/present-gate')
    expect(trace).toBeDefined()
    expect(JSON.stringify(trace)).not.toContain('secret.txt')
  })
})
