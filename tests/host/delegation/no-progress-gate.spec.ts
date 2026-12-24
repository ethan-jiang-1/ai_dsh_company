/**
 * Real DSH `ToolRuntime` + `AgentLoop` scope contract proof for Wave 2 Slice 3 (`no-progress-gate`):
 * - Emits frozen `{ kind: 'company-no-progress', form: 'notice' }` contexts & `'plugin:company/no-progress'`
 *   session traces at streaks 3 and 5 for consecutive non-exempt failures (both `isError` and downstream `block`)
 *   and identical no-op mutations (canonical args + `result.content` / replaced `downstream.value`).
 * - Never terminates or enforces a fixed step limit (step 6 stays quiet).
 * - Exempts read/poll/introspection tools (`read`, `glob`, `wait_agent`, `session_*`) without falsely triggering
 *   or erasing an in-flight non-exempt failure streak.
 * - Resets streaks on `agent/pre-step` only when `source.kind === 'user'` (preserving streaks on synthetic
 *   `company-no-progress` / `runtime-context` notices) and never resets native `RepeatToolReminder`.
 * - Skips non-company presets (`standard`) and disposes both listeners cleanly on HMR fiber disposal.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { pluginRecordOf } from '@deepseek-ai/dsh-session-store'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { defineContentToolFixture, executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import * as RepeatToolReminder from '@deepseek-ai/dsh-repeat-tool-reminder'
import { ToolCallId, createUserMessage } from '@deepseek-ai/dsh-llm'
import { scopeTarget } from '@deepseek-ai/dsh-scope'
import { registerToolOutputSanitizer } from '../../../packages/company-pack/src/host/fs/tool-output-sanitizer.ts'
import { canonicalJson, isExemptReadOrPollTool, registerNoProgressGate } from '../../../packages/company-pack/src/host/delegation/no-progress-gate.ts'
import type { NoProgressTrace } from '../../../packages/company-pack/src/host/logging/host-observability.ts'

const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

function provideService(ctx: Context, name: string, value: unknown): void {
  const provide = Reflect.get(ctx, 'provide') as (serviceName: string, impl: unknown) => void
  provide.call(ctx, name, value)
}

interface GenericNoticeItem {
  readonly source?: { readonly kind?: unknown; readonly form?: unknown }
  readonly content?: readonly { readonly type?: unknown; readonly text?: unknown }[]
}

function findNoProgressNotices(result: { readonly additionalContexts?: readonly GenericNoticeItem[] }): readonly string[] {
  const contexts = result.additionalContexts ?? []
  return contexts
    .filter(ctxItem => ctxItem.source?.kind === 'company-no-progress')
    .map(ctxItem => (ctxItem.content ?? [])
      .filter(block => block.type === 'text' && typeof block.text === 'string')
      .map(block => block.text as string)
      .join('\n'))
}

function findNoProgressEntries(result: { readonly additionalContexts?: readonly GenericNoticeItem[] }): readonly GenericNoticeItem[] {
  const contexts = result.additionalContexts ?? []
  return contexts.filter(ctxItem => ctxItem.source?.kind === 'company-no-progress')
}

function hasOtherNoticeKind(result: { readonly additionalContexts?: readonly GenericNoticeItem[] }): boolean {
  const contexts = result.additionalContexts ?? []
  return contexts.some(ctxItem => ctxItem.source?.kind !== 'company-no-progress')
}

function noProgressTraces(agent: { readonly session: { snapshotEvents(): readonly unknown[] } }): readonly NoProgressTrace[] {
  const traces: NoProgressTrace[] = []
  for (const event of agent.session.snapshotEvents()) {
    const rec = pluginRecordOf(event as Parameters<typeof pluginRecordOf>[0])
    if (rec?.type === 'plugin:company/no-progress') {
      traces.push(rec.data as NoProgressTrace)
    }
  }
  return traces
}

async function dispatchPreStep(
  ctx: Context,
  agent: object,
  sourceKind: string | null,
  step = 1,
): Promise<{ readonly kind: string }> {
  const waterfall = Reflect.get(ctx, 'waterfall') as (
    thisArg: unknown,
    event: string,
    payload: Record<string, unknown>,
    next: () => Promise<{ readonly kind: string }>,
  ) => Promise<{ readonly kind: string }>
  const syntheticMessage = sourceKind === null
    ? undefined
    : sourceKind === 'user'
      ? createUserMessage({ content: [{ type: 'text', text: 'new direction from user' }], source: { kind: 'user' } })
      : { role: 'user', content: [{ type: 'text', text: 'synthetic notice' }], source: { kind: sourceKind } }
  const messages = syntheticMessage === undefined ? [] : [syntheticMessage]
  return waterfall.call(
    ctx,
    scopeTarget(agent, agent),
    'agent/pre-step',
    {
      agent,
      messages,
      turn: 1,
      step,
      signal: new AbortController().signal,
    },
    async () => ({ kind: 'enter', messages: [] }),
  )
}

async function mountNoProgressHost() {
  const ctx = new Context()
  const ws = mkdtempSync(join(tmpdir(), 'company-no-progress-'))
  disposers.push(async () => {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  })

  await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
  await ctx.plugin(RepeatToolReminder, { thresholds: [2] })
  await ctx.plugin((child) => {
    registerToolOutputSanitizer(child)
  })
  const gateFiber = await ctx.plugin((child) => {
    registerNoProgressGate(child)
  })

  const presetByCtx = new WeakMap<Context, string>()
  let creatingPreset: string | undefined
  provideService(ctx, 'agentPresets', {
    composedPreset: (targetCtx: Context) => presetByCtx.get(targetCtx) ?? creatingPreset,
  })

  const harness = await mountAgentLoopTestHarness(ctx)
  const createAgent = async (id: string, preset: string) => {
    creatingPreset = preset
    try {
      const agent = await harness.create(SessionId(id), {}, { cwd: ws })
      presetByCtx.set(agent.ctx, preset)
      return agent
    } finally {
      creatingPreset = undefined
    }
  }

  let seq = 0
  const invoke = async (agent: Awaited<ReturnType<typeof harness.create>>, name: string, args: Record<string, unknown> = {}) => {
    seq += 1
    return executeModelToolFixture(ctx, {
      callId: ToolCallId(`np-call-${String(seq)}`),
      name,
      arguments: args,
      agent,
      signal: new AbortController().signal,
    })
  }

  return { ctx, ws, gateFiber, createAgent, invoke }
}

describe('Wave 2 Slice 3: progress-based no-progress-gate', () => {
  it('detects consecutive failures at streaks 3 & 5 without stopping execution or corrupting repeat-tool-reminder', async () => {
    const host = await mountNoProgressHost()
    const ceo = await host.createAgent('np-ceo-fail', 'ceo')

    host.ctx.tools.register(defineContentToolFixture({
      name: 'bash',
      description: 'shell failure fixture',
      parameters: { cmd: { type: 'string' } },
      async execute() {
        throw new Error('command failed with exit code 1')
      },
    }))

    const r1 = await host.invoke(ceo, 'bash', { cmd: 'make test' })
    const r2 = await host.invoke(ceo, 'bash', { cmd: 'make test' })
    const r3 = await host.invoke(ceo, 'bash', { cmd: 'make test' })
    const r4 = await host.invoke(ceo, 'bash', { cmd: 'make test' })
    const r5 = await host.invoke(ceo, 'bash', { cmd: 'make test' })
    const r6 = await host.invoke(ceo, 'bash', { cmd: 'make test' })

    expect(findNoProgressNotices(r1)).toHaveLength(0)
    expect(findNoProgressNotices(r2)).toHaveLength(0)
    // Native RepeatToolReminder still emits its own reminder independently at threshold 2
    expect(hasOtherNoticeKind(r2)).toBe(true)

    const n3 = findNoProgressNotices(r3)
    expect(n3).toHaveLength(1)
    expect(n3[0]).toContain('3 consecutive failing non-read tool calls')
    expect(findNoProgressEntries(r3)[0]?.source?.form).toBe('notice')

    expect(findNoProgressNotices(r4)).toHaveLength(0)
    const n5 = findNoProgressNotices(r5)
    expect(n5).toHaveLength(1)
    expect(n5[0]).toContain('5 consecutive failing non-read tool calls')
    expect(findNoProgressNotices(r6)).toHaveLength(0)

    // Autonomous pre-step after streak 5 rejects cleanly with 'reject' and records reject-step trace
    const autoStepDecision = await dispatchPreStep(host.ctx, ceo, null, 2)
    expect(autoStepDecision.kind).toBe('reject')

    expect(noProgressTraces(ceo)).toEqual([
      { preset: 'ceo', kind: 'consecutive-failures', tool: 'bash', streak: 3, action: 'notice' },
      { preset: 'ceo', kind: 'consecutive-failures', tool: 'bash', streak: 5, action: 'notice' },
      { preset: 'ceo', kind: 'consecutive-failures', tool: 'bash', streak: 5, action: 'reject-step' },
    ])

    // Subsequent autonomous pre-step is no longer stuck once reject-step reset cleanly
    expect((await dispatchPreStep(host.ctx, ceo, null, 2)).kind).toBe('enter')
  })

  it('counts downstream block decisions as errors while preserving block feedback', async () => {
    const host = await mountNoProgressHost()
    const vp = await host.createAgent('np-vp-block', 'vp-eng')

    host.ctx.tools.register(defineContentToolFixture({
      name: 'gated_write',
      description: 'tool blocked downstream',
      parameters: {},
      async execute() {
        return [{ type: 'text', text: 'raw write' }]
      },
    }))
    host.ctx.on('tools/post-execute', async (exec, _result, next) => {
      if (exec.name === 'gated_write') {
        return { kind: 'block', feedback: [{ type: 'text', text: 'blocked by policy gate' }] }
      }
      return next()
    })

    await host.invoke(vp, 'gated_write')
    await host.invoke(vp, 'gated_write')
    const r3 = await host.invoke(vp, 'gated_write')

    expect(r3.isError).toBe(true)
    expect(findNoProgressNotices(r3)).toHaveLength(1)
    expect(noProgressTraces(vp)).toEqual([
      { preset: 'vp-eng', kind: 'consecutive-failures', tool: 'gated_write', streak: 3, action: 'notice' },
    ])
  })

  it('detects identical no-op mutations (canonical args + output or replaced downstream.value) and resets on changed action', async () => {
    const host = await mountNoProgressHost()
    const cmo = await host.createAgent('np-cmo-noop', 'cmo')

    let patchResult = '0 hunks changed'
    host.ctx.tools.register(defineContentToolFixture({
      name: 'apply_patch',
      description: 'patch mutation fixture',
      parameters: { a: { type: 'string' }, b: { type: 'string' } },
      async execute() {
        return [{ type: 'text', text: patchResult }]
      },
    }))

    let rawNonce = 0
    host.ctx.tools.register(defineTool({
      name: 'mutator_value',
      description: 'downstream value override fixture',
      parameters: { step: { type: 'string' } },
      output: {
        schema: { type: 'string' },
        render: (_args, val) => [{ type: 'text', text: val }],
      },
      async execute() {
        rawNonce += 1
        return `raw-${String(rawNonce)}`
      },
    }))
    host.ctx.on('tools/post-execute', async (exec, _result, next) => {
      if (exec.name === 'mutator_value') {
        return { kind: 'accept', value: 'normalized-no-op' }
      }
      return next()
    })

    // Key-order permutation still matches canonicalJson signature
    await host.invoke(cmo, 'apply_patch', { a: '1', b: '2' })
    await host.invoke(cmo, 'apply_patch', { b: '2', a: '1' })
    const n3 = await host.invoke(cmo, 'apply_patch', { a: '1', b: '2' })
    expect(findNoProgressNotices(n3)).toHaveLength(1)
    expect(findNoProgressNotices(n3)[0]).toContain('identical inputs and outputs 3 times')

    // Changed output breaks the no-op streak
    patchResult = '1 hunk applied'
    const changedOut = await host.invoke(cmo, 'apply_patch', { a: '1', b: '2' })
    expect(findNoProgressNotices(changedOut)).toHaveLength(0)

    // Identical replaced downstream.value counts even when raw content differed
    await host.invoke(cmo, 'mutator_value', { step: 'same' })
    await host.invoke(cmo, 'mutator_value', { step: 'same' })
    const v3 = await host.invoke(cmo, 'mutator_value', { step: 'same' })
    expect(v3.isError).toBe(false)
    expect(findNoProgressNotices(v3)).toHaveLength(1)
    expect(findNoProgressNotices(v3)[0]).toContain('identical inputs and outputs 3 times')

    expect(noProgressTraces(cmo)).toEqual([
      { preset: 'cmo', kind: 'identical-noop-mutation', tool: 'apply_patch', streak: 3, action: 'notice' },
      { preset: 'cmo', kind: 'identical-noop-mutation', tool: 'mutator_value', streak: 3, action: 'notice' },
    ])

    // Continue mutator_value to streak 5 -> fresh user prompt unblocks before autonomous reject
    await host.invoke(cmo, 'mutator_value', { step: 'same' })
    await host.invoke(cmo, 'mutator_value', { step: 'same' })
    expect((await dispatchPreStep(host.ctx, cmo, 'user')).kind).toBe('enter')
  })

  it('exempts read/poll/session tools including team/job/schedule/inspect without breaking an active failure streak', async () => {
    expect(isExemptReadOrPollTool('read')).toBe(true)
    expect(isExemptReadOrPollTool('glob')).toBe(true)
    expect(isExemptReadOrPollTool('wait_agent')).toBe(true)
    expect(isExemptReadOrPollTool('team_task_list')).toBe(true)
    expect(isExemptReadOrPollTool('job_list')).toBe(true)
    expect(isExemptReadOrPollTool('schedule_list')).toBe(true)
    expect(isExemptReadOrPollTool('cordis_inspect')).toBe(true)
    expect(isExemptReadOrPollTool('cordis_inspect_list')).toBe(false)
    expect(isExemptReadOrPollTool('session_event_read')).toBe(true)
    expect(isExemptReadOrPollTool('bash')).toBe(false)
    expect(isExemptReadOrPollTool('write')).toBe(false)

    const host = await mountNoProgressHost()
    const ceo = await host.createAgent('np-ceo-exempt', 'ceo')

    let failBash = true
    host.ctx.tools.register(defineContentToolFixture({
      name: 'read',
      description: 'read fixture',
      parameters: {},
      async execute() {
        return [{ type: 'text', text: 'same file contents' }]
      },
    }))
    host.ctx.tools.register(defineContentToolFixture({
      name: 'wait_agent',
      description: 'poll fixture',
      parameters: {},
      async execute() {
        return [{ type: 'text', text: 'still running' }]
      },
    }))
    host.ctx.tools.register(defineContentToolFixture({
      name: 'team_task_list',
      description: 'team task poll fixture',
      parameters: {},
      async execute() {
        return [{ type: 'text', text: 'tasks=[]' }]
      },
    }))
    host.ctx.tools.register(defineContentToolFixture({
      name: 'bash',
      description: 'toggleable failure fixture',
      parameters: {},
      async execute() {
        if (failBash) throw new Error('boom')
        return [{ type: 'text', text: 'ok' }]
      },
    }))

    // Repeated exempt calls never trigger notices
    for (let i = 0; i < 6; i += 1) {
      expect(findNoProgressNotices(await host.invoke(ceo, 'read'))).toHaveLength(0)
      expect(findNoProgressNotices(await host.invoke(ceo, 'wait_agent'))).toHaveLength(0)
      expect(findNoProgressNotices(await host.invoke(ceo, 'team_task_list'))).toHaveLength(0)
    }

    // Two bash failures + interleaved read/poll + third bash failure still reaches streak 3
    await host.invoke(ceo, 'bash')
    await host.invoke(ceo, 'bash')
    await host.invoke(ceo, 'read')
    await host.invoke(ceo, 'wait_agent')
    await host.invoke(ceo, 'team_task_list')
    const thirdFail = await host.invoke(ceo, 'bash')
    expect(findNoProgressNotices(thirdFail)).toHaveLength(1)

    // Succeeding bash call resets failureStreak back to 0
    failBash = false
    await host.invoke(ceo, 'bash')
    failBash = true
    expect(findNoProgressNotices(await host.invoke(ceo, 'bash'))).toHaveLength(0)
  })

  it('isolates multi-agent streaks, unblocks user-question-reply/user-approval & cross-turn wakeups, clears on turn/end, skips standard preset, and unhooks preStep on dispose', async () => {
    const host = await mountNoProgressHost()
    const ceo = await host.createAgent('np-ceo-reset', 'ceo')
    const vp = await host.createAgent('np-vp-iso', 'vp-eng')
    const standard = await host.createAgent('np-standard', 'standard')

    host.ctx.tools.register(defineContentToolFixture({
      name: 'edit',
      description: 'failing edit fixture',
      parameters: {},
      async execute() {
        throw new Error('edit conflict')
      },
    }))

    // 1. Interleaved concurrent failures between ceo and vp never leak state across agents
    await host.invoke(ceo, 'edit')
    await host.invoke(vp, 'edit')
    await host.invoke(ceo, 'edit')
    expect(findNoProgressNotices(await host.invoke(vp, 'edit'))).toHaveLength(0)
    expect(findNoProgressNotices(await host.invoke(ceo, 'edit'))).toHaveLength(1)
    expect(findNoProgressNotices(await host.invoke(vp, 'edit'))).toHaveLength(1)

    // 2. Synthetic runtime-context pre-step must NOT clear streak
    await dispatchPreStep(host.ctx, ceo, 'user', 1)
    await host.invoke(ceo, 'edit')
    await host.invoke(ceo, 'edit')
    await dispatchPreStep(host.ctx, ceo, 'runtime-context', 2)
    expect(findNoProgressNotices(await host.invoke(ceo, 'edit'))).toHaveLength(1)

    // 3. Streak 5 arms hardStopPending -> autonomous step >= 2 rejects, while user-question-reply & user-approval unblock immediately
    await host.invoke(ceo, 'edit')
    const s5 = await host.invoke(ceo, 'edit')
    expect(findNoProgressNotices(s5)).toHaveLength(1)
    expect((await dispatchPreStep(host.ctx, ceo, 'user-question-reply', 2)).kind).toBe('enter')

    for (let i = 0; i < 5; i += 1) await host.invoke(ceo, 'edit')
    expect((await dispatchPreStep(host.ctx, ceo, 'user-approval', 2)).kind).toBe('enter')

    // 4. Turn boundary (`turn/end` session/event) and external wakeups (`subagent-settled`,
    //    `agent-message`, `schedule`, `tool-jobs`) at BOTH step===1 and mid-turn step>=2
    //    must reset hardStopPending cleanly so claimed inbox deliveries are never dropped
    for (let i = 0; i < 5; i += 1) await host.invoke(ceo, 'edit')
    ceo.session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    expect((await dispatchPreStep(host.ctx, ceo, null, 2)).kind).toBe('enter')

    for (const wakeupSource of ['subagent-settled', 'agent-message', 'schedule', 'tool-jobs', 'goal'] as const) {
      for (const step of [1, 2] as const) {
        for (let i = 0; i < 5; i += 1) await host.invoke(ceo, 'edit')
        expect((await dispatchPreStep(host.ctx, ceo, wakeupSource, step)).kind).toBe('enter')
      }
    }

    // Autonomous step >= 2 carrying only synthetic non-inbox notices still rejects cleanly
    for (let i = 0; i < 5; i += 1) await host.invoke(ceo, 'edit')
    expect((await dispatchPreStep(host.ctx, ceo, 'repeat-tool-reminder', 2)).kind).toBe('reject')

    for (let i = 0; i < 5; i += 1) await host.invoke(ceo, 'edit')
    expect((await dispatchPreStep(host.ctx, ceo, 'company-no-progress', 2)).kind).toBe('reject')

    // Autonomous step >= 2 with empty inbox messages after streak 5 DOES reject
    for (let i = 0; i < 5; i += 1) await host.invoke(ceo, 'edit')
    expect((await dispatchPreStep(host.ctx, ceo, null, 2)).kind).toBe('reject')

    // 5. Non-company preset is untouched even after 5 failures
    for (let i = 0; i < 5; i += 1) {
      expect(findNoProgressNotices(await host.invoke(standard, 'edit'))).toHaveLength(0)
    }
    expect(noProgressTraces(standard)).toHaveLength(0)

    // 6. HMR disposal immediately after arming streak 5 unhooks BOTH preStep and postExec cleanly
    for (let i = 0; i < 5; i += 1) await host.invoke(ceo, 'edit')
    const priorTraceCount = noProgressTraces(ceo).length
    await host.gateFiber.dispose()
    expect((await dispatchPreStep(host.ctx, ceo, null, 2)).kind).toBe('enter')
    for (let i = 0; i < 4; i += 1) {
      expect(findNoProgressNotices(await host.invoke(ceo, 'edit'))).toHaveLength(0)
    }
    expect(noProgressTraces(ceo)).toHaveLength(priorTraceCount)
  })

  // 负例留证 2026-12-18：BUG-756 —— duty 会话注册 no-progress 闸 ⇒ 5 次 deny 后硬停断言红；duty 豁免后绿。
  it('BUG-756：duty 会话不注册 no-progress 硬停（值班外壳自带超时/限额）', async () => {
    const host = await mountNoProgressHost()
    const duty = await host.createAgent('duty-cfo-no-progress-g1', 'cfo')

    host.ctx.tools.register(defineContentToolFixture({
      name: 'edit',
      description: 'failing duty edit fixture',
      parameters: {},
      async execute() {
        throw new Error('duty tool refused')
      },
    }))

    for (let i = 0; i < 6; i += 1) {
      expect(findNoProgressNotices(await host.invoke(duty, 'edit'))).toHaveLength(0)
    }
    expect(noProgressTraces(duty)).toHaveLength(0)
    expect((await dispatchPreStep(host.ctx, duty, null, 2)).kind).toBe('enter')
  })

  // 负例留证 2026-12-23：BUG-1017 —— canonicalJson 遇 BigInt/循环引用抛 TypeError 且碰撞 Date/Error/NaN/Infinity。
  it('BUG-1017：含 BigInt、循环引用、抛错 getter 及不同 Date/Error/NaN/Infinity/Map/Set 时不抛错且签名互异', () => {
    const cyclic: { big: bigint; self?: unknown } = { big: 42n }
    cyclic.self = cyclic
    const throwingObj = Object.defineProperty({}, 'boom', {
      enumerable: true,
      get() { throw new Error('getter boom') },
    })
    const sigs = [
      canonicalJson(new Date('2026-01-01T00:00:00Z')),
      canonicalJson(new Date('2026-01-02T00:00:00Z')),
      canonicalJson(new Error('err-a')),
      canonicalJson(new Error('err-b')),
      canonicalJson(Number.NaN),
      canonicalJson(Number.POSITIVE_INFINITY),
      canonicalJson(Number.NEGATIVE_INFINITY),
      canonicalJson(new Map([['a', 1]])),
      canonicalJson(new Map([['a', 2]])),
      canonicalJson(new Set([1])),
      canonicalJson(new Set([2])),
      canonicalJson(cyclic),
      canonicalJson(throwingObj),
    ]
    expect(new Set(sigs).size).toBe(sigs.length)
    expect(canonicalJson(Object.assign(Object.create(null) as Record<string, unknown>, { b: 1, a: 2 }))).toBe('{"a":2,"b":1}')
  })
})

// 负例留证 2026-12-25：canonicalJson 递归无深度上限，深嵌套值抛 RangeError → post-execute 抛错把已提交结果判成 isError。
//   BUG-1156 修复前红，修复后绿。
describe('R8-F10 BUG-1156 canonicalJson bounded depth', () => {
  it('BUG-1156：深度 3000 的 JSON 值 canonicalJson 不抛错且给出稳定哨兵', () => {
    const deep = (n: number): unknown => {
      let value: unknown = 1
      for (let i = 0; i < n; i += 1) value = { a: value }
      return value
    }
    expect(() => canonicalJson(deep(3000))).not.toThrow()
    const first = canonicalJson(deep(3000))
    expect(first).toBe(canonicalJson(deep(3000)))
    expect(first).toContain('$depth')
    // 正常深度仍精确
    expect(canonicalJson({ b: 1, a: [1, 2] })).toBe('{"a":[1,2],"b":1}')
  })
})
