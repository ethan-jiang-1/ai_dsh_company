/**
 * Real DSH `SystemPrompt` + `RuntimeContextProjection` contract proof for Wave 2 Slice 3:
 * - `company:handbook` stays at `section({ order: 500 })` in the cached system prompt
 * - `company:governance-invariants` registers via `systemPrompt.context({ required: true, order: 900, interpolate: false })`
 * - Survives `SystemPromptConfig.includeRuntimeContext: false` (because `required: true`)
 * - Materializes as `<system-reminder>` (`source.kind === 'runtime-context'`), deduplicates when unchanged,
 *   and re-emits with supersession intro immediately after a compaction replacement surface event
 * - Skips non-role presets (`worker-researcher`) and cleanly unloads on plugin fiber disposal (HMR safety)
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { renderContextSections } from '../../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import { RuntimeContextProjection } from '../../../vendor/dsh/packages/core/agent-loop/src/runtime-context.ts'
import { createUserMessage } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import {
  GOVERNANCE_INVARIANTS_CONTEXT,
  HANDBOOK_SECTION,
  registerHandbook,
} from '../../../packages/company-pack/src/host/prompt/handbook.ts'

const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

function provideService(ctx: Context, name: string, value: unknown): void {
  const provide = Reflect.get(ctx, 'provide') as (serviceName: string, impl: unknown) => void
  provide.call(ctx, name, value)
}

function makeTempFixtures(): { readonly contentDir: string; readonly ws: string } {
  const root = mkdtempSync(join(tmpdir(), 'company-ctx-compact-'))
  const contentDir = join(root, 'content')
  const ws = join(root, 'ws')
  mkdirSync(contentDir, { recursive: true })
  mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
  writeFileSync(join(contentDir, 'AGENTS.md'), '# Company Handbook\nRead-only company manual.\n')
  disposers.push(() => { rmSync(root, { recursive: true, force: true }) })
  return { contentDir, ws }
}

describe('Wave 2 Slice 3: compaction-durable company:governance-invariants runtime context', () => {
  it('mounts alongside company:handbook section, survives includeRuntimeContext=false, and re-emits after compaction replacement', async () => {
    const { contentDir, ws } = makeTempFixtures()
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())

    await mountAgentLoopTestDependencies(ctx, {
      tools: { mode: 'native' },
      systemPrompt: { includeRuntimeContext: false },
    })

    const presetByScope = new WeakMap<object, string>()
    provideService(ctx, 'agentPresets', {
      composedPreset: (targetCtx: Context) => presetByScope.get(targetCtx) ?? 'ceo',
    })

    const handbookFiber = await ctx.plugin((child) => {
      registerHandbook(child, contentDir, ws)
    })

    const harness = await mountAgentLoopTestHarness(ctx)
    const ceo = await harness.create(SessionId('ctx-ceo-1'), {}, { cwd: ws })
    presetByScope.set(ceo.ctx, 'ceo')

    // 1. Assemble with includeRuntimeContext=false -> section stays at 500 AND required context survives
    const assembly = await ctx.systemPrompt.assemble({ agent: ceo, scope: ceo })
    expect(assembly.sections.some(s => s.name === HANDBOOK_SECTION)).toBe(true)
    const govCtx = assembly.contexts.find(c => c.name === GOVERNANCE_INVARIANTS_CONTEXT)
    expect(govCtx).toBeDefined()
    expect(govCtx?.interpolate).toBe(false)
    expect(govCtx?.text).toContain('Company governance invariants')

    // 2. Materialize through real RuntimeContextProjection + commit to real Session
    const sections = renderContextSections(assembly)
    const projection = new RuntimeContextProjection(ceo.ctx, ceo.session)
    const initialMsg = projection.project(sections)
    expect(initialMsg).toBeDefined()
    expect(initialMsg?.source.kind).toBe('runtime-context')
    const initialText = initialMsg?.content[0]?.type === 'text' ? initialMsg.content[0].text : ''
    expect(initialText).toContain('<system-reminder>')
    expect(initialText).toContain('Company governance invariants')
    expect(initialText).not.toContain('replaces earlier versions')

    const committedInitial = ceo.session.append('user/message', initialMsg!, { surfaceOp: 'append' })

    // Unchanged on next step while retained -> deduped cleanly (returns undefined)
    expect(projection.project(sections)).toBeUndefined()

    // 3. Simulate real compaction replacing the runtime-context surface node -> projection resets and re-emits
    const compactSummary = createUserMessage({
      content: [{ type: 'text', text: '[compaction summary of earlier turns]' }],
      source: { kind: 'user' },
    })
    ceo.session.append('user/message', compactSummary, {
      surfaceOp: {
        op: 'replace',
        startSeq: committedInitial.seq,
        endSeq: committedInitial.seq,
      },
      sourceEventSeqs: [committedInitial.seq],
    })

    const reEmitted = projection.project(sections)
    expect(reEmitted).toBeDefined()
    expect(reEmitted?.source.kind).toBe('runtime-context')
    const reText = reEmitted?.content[0]?.type === 'text' ? reEmitted.content[0].text : ''
    expect(reText).toContain('<system-reminder>')
    expect(reText).toContain('replaces earlier versions of this context')
    expect(reText).toContain('Company governance invariants')

    // 4. HMR dispose removes both company:handbook and company:governance-invariants cleanly
    await handbookFiber.dispose()
    const afterDispose = await ctx.systemPrompt.assemble({ agent: ceo, scope: ceo })
    expect(afterDispose.sections.some(s => s.name === HANDBOOK_SECTION)).toBe(false)
    expect(afterDispose.contexts.some(c => c.name === GOVERNANCE_INVARIANTS_CONTEXT)).toBe(false)
  })

  it('skips non-role presets such as worker-researcher while still mounting company:governance-invariants for operating roles', async () => {
    const { contentDir, ws } = makeTempFixtures()
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())

    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
    const presetByScope = new WeakMap<object, string>()
    provideService(ctx, 'agentPresets', {
      composedPreset: (targetCtx: Context) => presetByScope.get(targetCtx),
    })

    const harness = await mountAgentLoopTestHarness(ctx)
    const worker = await harness.create(SessionId('ctx-worker-1'), {}, { cwd: ws })
    presetByScope.set(worker.ctx, 'worker-researcher')
    const cfo = await harness.create(SessionId('ctx-cfo-1'), {}, { cwd: ws })
    presetByScope.set(cfo.ctx, 'cfo')

    await ctx.plugin((child) => {
      registerHandbook(child, contentDir, ws)
    })

    const workerAssembly = await ctx.systemPrompt.assemble({ agent: worker, scope: worker })
    expect(workerAssembly.contexts.some(c => c.name === GOVERNANCE_INVARIANTS_CONTEXT)).toBe(false)

    const cfoAssembly = await ctx.systemPrompt.assemble({ agent: cfo, scope: cfo })
    expect(cfoAssembly.contexts.some(c => c.name === GOVERNANCE_INVARIANTS_CONTEXT)).toBe(true)
  })
})
