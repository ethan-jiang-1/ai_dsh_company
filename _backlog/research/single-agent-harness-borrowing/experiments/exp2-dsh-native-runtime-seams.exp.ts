import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { GenerateOptions, LlmResolvedModelInfo, StreamChunk, ContextFormed } from '../../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { LlmAdapter, ToolCallId, createUserMessage } from '../../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import {
  defineContentToolFixture,
  executeModelToolFixture,
  executeToolFixture,
} from '@deepseek-ai/dsh-tool-testkit'
import * as RepeatToolReminder from '../../../../vendor/dsh/packages/guard/repeat-tool-reminder/src/index.ts'
import TokenMeter from '../../../../vendor/dsh/packages/llm/token-meter/src/index.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'exp-compaction': { kind: 'exp-compaction' } & ContextFormed
  }
}

type ScriptEntry = StreamChunk[] | ((options: GenerateOptions) => StreamChunk[])

class ScriptedLlmAdapter extends LlmAdapter {
  readonly requests: GenerateOptions[] = []
  private readonly queue: ScriptEntry[]

  constructor(script: ScriptEntry[]) {
    super()
    this.queue = [...script]
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return Promise.resolve({ provider, id: model, name: model })
  }

  async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(options)
    const entry = this.queue.shift()
    if (entry === undefined) throw new Error('ScriptedLlmAdapter: script exhausted')
    const chunks = typeof entry === 'function' ? entry(options) : entry
    for (const chunk of chunks) yield chunk
  }
}

function textChunks(text: string): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'usage', usage: { inputTokens: 120, outputTokens: text.length } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

function toolCallChunks(rawCallId: string, name: string, args: object): StreamChunk[] {
  const callId = ToolCallId(rawCallId)
  const argumentsJson = JSON.stringify(args)
  return [
    { type: 'block-start', index: 0, blockType: 'tool-call' },
    { type: 'tool-call-delta', index: 0, id: callId, name, argumentsDelta: argumentsJson },
    {
      type: 'block-end',
      index: 0,
      block: { type: 'tool-call', id: callId, name, arguments: argumentsJson },
    },
    { type: 'usage', usage: { inputTokens: 150, outputTokens: 20 } },
    { type: 'finish', reason: { kind: 'tool-calls' } },
  ]
}

const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) {
    await disposers.pop()?.()
  }
})

describe('EXP-2: DSH native runtime seams verification', () => {
  it('2a: agent/pre-step + tools/post-execute + tokenMeter stop varying-args loops where repeat-tool-reminder stays silent', async () => {
    const adapter = new ScriptedLlmAdapter([
      toolCallChunks('c1', 'mutating_probe', { page: 1 }),
      toolCallChunks('c2', 'mutating_probe', { page: 2 }),
      toolCallChunks('c3', 'mutating_probe', { page: 3 }),
      toolCallChunks('c4', 'mutating_probe', { page: 4 }),
      textChunks('should never execute'),
    ])
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
    await ctx.plugin(RepeatToolReminder)
    await ctx.plugin(TokenMeter)
    ctx.llm.registerAdapter(['mock'], adapter)

    let fakeStateHash = 'unchanged-hash'
    ctx.tools.register(defineContentToolFixture({
      name: 'mutating_probe',
      description: 'Probe whose args vary while work state hash stays unchanged',
      parameters: { page: { type: 'integer', description: 'Page cursor' } },
      async execute(args) {
        return [{ type: 'text', text: `ran page=${String(args.page)} state=${fakeStateHash}` }]
      },
    }))

    const MAX_STEPS = 4
    let repeatReminderTriggered = false
    let injectedWrapUpOnNMinus1 = false
    let blockedAtHardCap = false
    const windowHits: string[] = []
    const blockedReasons: string[] = []

    ctx.on('tools/post-execute', async (exec, result, next) => {
      const decision = await next()
      const decisionText = JSON.stringify(decision.additionalContexts ?? result.content)
      if (decisionText.includes('repeated') || decisionText.includes('identical')) {
        repeatReminderTriggered = true
      }
      if (exec.name === 'mutating_probe') {
        const key = `${exec.name}:${fakeStateHash}`
        windowHits.push(key)
        if (windowHits.length > 6) windowHits.shift()
        const count = windowHits.filter(k => k === key).length
        if (count >= 3) {
          blockedReasons.push(`no-progress:${key}:${String(count)}`)
          return {
            kind: 'block',
            feedback: [{ type: 'text', text: '[CIRCUIT-BREAKER] No state progress after 3 varying-arg retries.' }],
          }
        }
      }
      return decision
    })

    ctx.on('agent/pre-step', async (payload, next) => {
      if (payload.step >= MAX_STEPS) {
        blockedAtHardCap = true
        return { kind: 'reject' }
      }
      const decision = await next()
      if (decision.kind === 'reject') return decision
      if (payload.step === MAX_STEPS - 1) {
        injectedWrapUpOnNMinus1 = true
        const wrapUp = createUserMessage({
          content: [{ type: 'text', text: '[STEP-BUDGET N-1] Wrap up cleanly now; do not start new exploration.' }],
          source: { kind: 'user' },
        })
        return { ...decision, messages: [...decision.messages, wrapUp] }
      }
      return decision
    })

    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('exp2-loop-breaker'), { provider: 'mock', model: 'mock' })
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'start loop' }],
      source: { kind: 'user' },
    }))
    await agent.whenIdle()

    const measurement = ctx.tokenMeter.measure(agent.session)
    const events = agent.session.snapshotEvents()
    const turnEnds = events.filter(e => e.type === 'turn/end')

    console.log('[EXP-2a]', JSON.stringify({
      llmRequestsMade: adapter.requests.length,
      repeatReminderTriggered,
      injectedWrapUpOnNMinus1,
      blockedReasons,
      blockedAtHardCap,
      lastTurnEnd: turnEnds.at(-1)?.data,
      measuredTokens: measurement.totalTokens,
      surfaceTokens: measurement.surfaceTokens,
    }))

    expect(adapter.requests).toHaveLength(3)
    expect(repeatReminderTriggered).toBe(false)
    expect(injectedWrapUpOnNMinus1).toBe(true)
    expect(blockedReasons).toEqual(['no-progress:mutating_probe:unchanged-hash:3'])
    expect(blockedAtHardCap).toBe(true)
    expect(turnEnds.at(-1)?.data).toMatchObject({ reason: { kind: 'blocked' } })
    expect(measurement.totalTokens).toBeGreaterThan(0)
  })

  it('2b: ctx.systemPrompt.context({ required: true }) auto-reinfects fresh governance state after compaction shadows old snapshot', async () => {
    const adapter = new ScriptedLlmAdapter([
      textChunks('turn 1 ok'),
      textChunks('turn 2 ok'),
    ])
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    await mountAgentLoopTestDependencies(ctx, {
      tools: { mode: 'native' },
      systemPrompt: { includeRuntimeContext: false },
    })
    ctx.llm.registerAdapter(['mock'], adapter)

    let activeMotionSlug = '2026-12-14-pricing-review'
    let consumedSignoffs = 1
    ctx.systemPrompt.context({
      name: 'company-governance-state',
      order: 900,
      required: true,
      text: () => `Active Motion: ${activeMotionSlug} | Consumed Signoffs: ${String(consumedSignoffs)} | Writer Owner: ceo->final.md`,
    })

    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('exp2-compaction-reinjection'), { provider: 'mock', model: 'mock' })
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'turn 1' }], source: { kind: 'user' } }))
    await agent.whenIdle()

    const firstRuntimeEvent = agent.session.snapshotEvents().find(
      e => e.type === 'user/message' && e.data.source.kind === 'runtime-context',
    )
    expect(firstRuntimeEvent).toBeDefined()

    // Simulate compaction shadowing the previous runtime-context node + partial state advance
    consumedSignoffs = 2
    if (firstRuntimeEvent !== undefined) {
      agent.session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: 'compacted summary (dropped rules)' }],
        source: { kind: 'exp-compaction' },
      }), {
        surfaceOp: { op: 'replace', startSeq: firstRuntimeEvent.seq, endSeq: firstRuntimeEvent.seq },
        sourceEventSeqs: [firstRuntimeEvent.seq],
      })
    }

    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'turn 2 after compaction' }], source: { kind: 'user' } }))
    await agent.whenIdle()

    const req2Messages = adapter.requests[1]?.messages ?? []
    const injectedMsg = req2Messages.find(
      m => m.role === 'user' && m.source?.kind === 'runtime-context',
    )
    const injectedText = JSON.stringify(injectedMsg?.content ?? [])
    console.log('[EXP-2b]', JSON.stringify({
      requiredSurvivedDisabledRuntimeContext: firstRuntimeEvent !== undefined,
      reinjectedAfterCompaction: injectedMsg !== undefined,
      hasSupersessionNotice: injectedText.includes('including any retained in conversation summaries'),
      hasLiveConsumedSignoffs: injectedText.includes('Consumed Signoffs: 2'),
    }))

    expect(injectedMsg).toBeDefined()
    expect(injectedText).toContain('including any retained in conversation summaries')
    expect(injectedText).toContain('Consumed Signoffs: 2')
  })

  it('2c: tools/guard() + tools/post-execute attempt-vs-effect + error.message redaction caveat + finalizeContent', async () => {
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })

    const fakeSecretRoot = ['', 'Users', 'alice', 'secret-vault', 'private.md'].join('/')
    let consumed = false

    ctx.tools.register(defineContentToolFixture({
      name: 'signoff_write',
      description: 'Writes final only with fresh unconsumed signoff',
      parameters: { ok: { type: 'boolean', description: 'Simulate tool success vs throw' } },
      async execute(args) {
        if (!args.ok) throw new Error(`ENOENT: failed writing ${fakeSecretRoot}`)
        return [{ type: 'text', text: `committed via ${fakeSecretRoot}` }]
      },
    }))

    ctx.tools.register(defineTool({
      name: 'owned_redacted_tool',
      description: 'Tool owning finalizeContent last-mile redaction',
      parameters: {},
      output: {
        schema: { type: 'object', additionalProperties: false, properties: { msg: { type: 'string', required: true } } },
        render: (_args, val) => [{ type: 'text', text: (val as { msg: string }).msg }],
      },
      async execute() {
        return { msg: `path=${fakeSecretRoot}` }
      },
      finalizeContent(_exec, result) {
        const text = result.content
          .map(b => b.type === 'text' ? b.text.replaceAll(fakeSecretRoot, '[REDACTED_PATH]') : '')
          .join('')
        return [{ type: 'text', text }]
      },
    }))

    // Guard runs pre-dispatch and never consumes token on denial
    ctx.tools.guard(exec => {
      if (exec.name === 'signoff_write' && consumed) {
        return 'Signoff token already consumed for this slug.'
      }
      return undefined
    })

    // Observe settled outcome via tools/result (fires after post-execute & finalizeContent, so denied/blocked calls NEVER mutate consumed)
    ctx.on('tools/result', (exec, settled) => {
      if (exec.name === 'signoff_write' && !settled.isError) {
        consumed = true
      }
    })

    const signal = new AbortController().signal

    // 1. Failed execution must NOT consume signoff token (Attempt != Effect)
    const failedAttempt = await executeToolFixture(ctx, {
      callId: ToolCallId('exp2c-1'),
      name: 'signoff_write',
      arguments: { ok: false },
      signal,
    })
    expect(failedAttempt.isError).toBe(true)
    expect(consumed).toBe(false)

    // 2. Retry succeeds and consumes token; 3rd attempt blocked cleanly
    const succeededAttempt = await executeToolFixture(ctx, {
      callId: ToolCallId('exp2c-2'),
      name: 'signoff_write',
      arguments: { ok: true },
      signal,
    })
    expect(succeededAttempt.isError).toBe(false)
    expect(consumed).toBe(true)

    const replayDenied = await executeToolFixture(ctx, {
      callId: ToolCallId('exp2c-3'),
      name: 'signoff_write',
      arguments: { ok: true },
      signal,
    })
    expect(replayDenied.isError).toBe(true)

    // 3. Redaction caveat test: accept({ content }) on isError leaves result.error.message UNREDACTED; block() redacts both
    const ctxCaveat = new Context()
    disposers.push(() => ctxCaveat.fiber.dispose())
    await mountAgentLoopTestDependencies(ctxCaveat, { tools: { mode: 'native' } })
    let mode: 'accept-content' | 'block-feedback' = 'accept-content'
    ctxCaveat.tools.register(defineContentToolFixture({
      name: 'leaky_tool',
      description: 'Throws error with host path',
      parameters: {},
      async execute() {
        throw new Error(`EACCES: open ${fakeSecretRoot}`)
      },
    }))
    ctxCaveat.on('tools/post-execute', async (_exec, result, next) => {
      const downstream = await next()
      if (downstream.kind === 'block' || !result.isError) return downstream
      const rawText = result.content.map(b => b.type === 'text' ? b.text : '').join('')
      const clean = rawText.replaceAll(fakeSecretRoot, '[REDACTED]')
      if (mode === 'accept-content') {
        return { kind: 'accept', content: [{ type: 'text', text: clean }] }
      }
      return { kind: 'block', feedback: [{ type: 'text', text: clean }] }
    })

    const rAccept: ToolExecutionResult = await executeToolFixture(ctxCaveat, {
      callId: ToolCallId('exp2c-4'),
      name: 'leaky_tool',
      arguments: {},
      signal,
    })
    mode = 'block-feedback'
    const rBlock: ToolExecutionResult = await executeToolFixture(ctxCaveat, {
      callId: ToolCallId('exp2c-5'),
      name: 'leaky_tool',
      arguments: {},
      signal,
    })

    // 4. finalizeContent on owned tool + pre-execute error pipeline skip check
    const rOwned = await executeModelToolFixture(ctx, {
      callId: ToolCallId('exp2c-6'),
      name: 'owned_redacted_tool',
      arguments: {},
      signal,
    })

    const acceptErrorStillLeaks = rAccept.isError && rAccept.error.message.includes('alice')
    const blockErrorRedacted = rBlock.isError && !rBlock.error.message.includes('alice')
    const ownedFinalizedText = JSON.stringify(rOwned.content)

    // 2d. Public ctx.tools.definitions() introspection
    const publicNames = ctx.tools.definitions().map(d => d.name).sort()

    console.log('[EXP-2c/2d]', JSON.stringify({
      attemptVsEffectHeld: !consumed ? false : replayDenied.isError,
      acceptContentLeavesErrorMessageLeaked: acceptErrorStillLeaks,
      blockFeedbackRedactsErrorMessage: blockErrorRedacted,
      finalizeContentRedacted: !ownedFinalizedText.includes('alice'),
      publicDefinitions: publicNames,
    }))

    expect(acceptErrorStillLeaks).toBe(true)
    expect(blockErrorRedacted).toBe(true)
    expect(ownedFinalizedText).toContain('[REDACTED_PATH]')
    expect(publicNames).toContain('signoff_write')
    expect(publicNames).toContain('owned_redacted_tool')
  })
})
