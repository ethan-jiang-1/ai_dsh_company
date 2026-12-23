/**
 * Producer-Consumer contract spec driving REAL `vendor/dsh` `SessionStore` +
 * `SessionProjectionRegistry` + `JsonlSessionPersistence` + `foldUserQuestions` directly into
 * company consumers (`companySessionPulse`, `pendingQuestions`, `session-events`), plus contract
 * proofs for `tests/support/dsh-contract-fixtures.ts` (`this`-sensitive `Session.rename`,
 * cross-session subagent `retain/openSession`, and v4 event builder parity with real upstream folds).
 *
 * Proves (keyless, <0.5s, zero `as never`, zero `as unknown as`):
 * 1. Real DSH `Session.append` + `SessionProjectionRegistry` emit real v4 envelopes where
 *    `tool/result` carries `data.message.toolCallId` (never top-level `data.callId`), consumed
 *    identically by `toolResultCallId`, `pendingQuestions`, and `companySessionPulse`.
 * 2. Real timed `ask_user_question` (`{ pending: true }`) stays pending across `tool/result`
 *    and settles ONLY on `user/message` with `source.kind === 'user-question-reply'` (`BUG-432`/`BUG-433`).
 * 3. Real `approval/asked` clears on `turn/end` (`BUG-436`).
 * 4. Real `SessionStore.fork(parent)` sets `inheritedEventCount > 0` and `companySessionPulse`
 *    skips the inherited prefix so parent pending questions / delegations never stick in the fork (`BUG-526`).
 * 5. `ThisSensitiveSessionStub` throws `TypeError` when `rename` is called unbound (`BUG-533`);
 *    `SubagentContractSessionManager` throws `sessions.retain: unknown session` on bare unloaded
 *    `childId` while accepting structured `{ parentSessionId, childSessionId, mode }` (`BUG-540`).
 */
// 负例留证 2026-12-05：若 `session-events.ts` 改读不存在的 `data.callId` 或 `company-session-pulse.ts` 去掉 `event.seq <
// state.inheritedEventCount` 守卫 ⇒ 真实 DSH SessionStore + SessionProjectionRegistry 产出的事件流使本契约集成用例立红；恢复后全绿。
// BUG-432 BUG-433 BUG-436 BUG-526 BUG-533 BUG-540
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createMessage, ToolCallId, type ToolResultMessage, type UserMessage } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import { buildForkSeed, SessionId, SessionLogOffset, SessionSeq, type Session as SessionInterface, type SessionEvent } from '@deepseek-ai/dsh-session'
import { createLiveSession } from '@deepseek-ai/dsh-agent-loop-testkit'
import SessionProjectionRegistry from '../../../vendor/dsh/packages/session/session-projection/src/index.ts'
import * as JsonlSessionPersistence from '../../../vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts'
import { WorkflowRunId } from '../../../vendor/dsh/packages/workflow/workflow/src/types.ts'
import { ApprovalRequestId } from '../../../vendor/dsh/packages/interaction/user-approval/src/types.ts'
import type {} from '../../../vendor/dsh/packages/interaction/user-questions/src/index.ts'
import { foldUserQuestions } from '../../../vendor/dsh/packages/interaction/user-questions/src/projection.ts'
import type {} from '../../../vendor/dsh/packages/session/session-stats/src/index.ts'
import { sessionStatsProjectionDefinition } from '../../../vendor/dsh/packages/session/session-stats/src/projection.ts'
import { summarizeSessionEvents } from '../../../tools/lib/session/session-diagnose.ts'
import {
  COMPANY_SESSION_PULSE_KEY,
  companySessionPulseDefinition,
  registerCompanySessionPulse,
  type CompanySessionPulseView,
} from '../../../packages/company-pack/src/host/delegation/company-session-pulse.ts'
import { workflowRunRows } from '../../../packages/company-pack/src/host/delegation/workflow-runs.ts'
import { pendingQuestions } from '../../../packages/company-pack/src/lib/presence/attention.ts'
import {
  isPendingQuestionResult,
  questionReplyCallId,
  toolResultCallId,
} from '../../../packages/company-pack/src/lib/presence/session-events.ts'
import {
  asSessionId,
  createSubagentContractSessionManager,
  createThisSensitiveSession,
  v4DeliverablesPresentedEvent,
  v4ToolCallEvent,
  v4ToolResultEvent,
  v4TurnEndEvent,
  v4UserQuestionReplyEvent,
} from '../../support/dsh-contract-fixtures.ts'

const tempDirs: string[] = []
const contexts: Context[] = []

afterEach(async () => {
  while (contexts.length > 0) {
    const ctx = contexts.pop()
    if (ctx !== undefined) await ctx.fiber.dispose()
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

async function bootRealSessionRuntime(): Promise<{
  readonly ctx: Context
  readonly dir: string
}> {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-producer-consumer-'))
  tempDirs.push(dir)
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(JsonlSessionPersistence, { root: dir })
  await ctx.plugin(SessionStore)
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  registerCompanySessionPulse(ctx)
  return { ctx, dir }
}

function pulseOf(ctx: Context, session: SessionInterface): CompanySessionPulseView | undefined {
  const values = ctx.sessionProjections.getProjections(session).values as Readonly<Record<string, unknown>>
  return values[COMPANY_SESSION_PULSE_KEY] as CompanySessionPulseView | undefined
}

describe('DSH Producer → Company Consumer real event-stream contract', () => {
  it('BUG-432 / BUG-433 / BUG-436：真实 SessionStore + SessionProjectionRegistry 产出的 v4 事件流与 pendingQuestions / companySessionPulse / session-events 三向一致', async () => {
    const { ctx, dir } = await bootRealSessionRuntime()
    const session = await createLiveSession(ctx, { id: SessionId('prod-cons-root'), meta: { cwd: dir, agentPreset: 'ceo' } })

    // Declare timed ask_user_question schema in request/header (required by upstream foldUserQuestions)
    session.append('request/header', {
      header: {
        config: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
        tools: [{
          name: 'ask_user_question',
          description: 'Ask brief questions.',
          parameters: { type: 'object', properties: { questions: { type: 'array' }, timeout: { type: 'integer' } } },
        }],
      },
      reason: 'initial',
    })

    // 1) Timed ask_user_question: tool/call → tool/result({ pending: true }) stays pending, settles ONLY on user-question-reply
    const askId = ToolCallId('call-ask-1')
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: askId,
      name: 'ask_user_question',
      arguments: JSON.stringify({ questions: [{ id: 'q1', question: 'Approve release scope?' }] }),
    })
    const timedToolMsg: ToolResultMessage = createMessage({
      role: 'tool',
      source: { kind: 'tool', callId: askId },
      toolCallId: askId,
      isError: false,
      content: [{ type: 'text', text: JSON.stringify({ pending: true, question: 'Approve release scope?' }) }],
    })
    const timedResultEvent = session.append('tool/result', {
      turn: 1,
      step: 1,
      message: timedToolMsg,
    }, { surfaceOp: 'append' })

    // Verify real upstream v4 tool/result carries data.message.toolCallId (NOT top-level data.callId)
    expect('callId' in timedResultEvent.data).toBe(false)
    expect(toolResultCallId(timedResultEvent.data)).toBe('call-ask-1')
    expect(isPendingQuestionResult(timedResultEvent.data)).toBe(true)

    const afterTimedEvents = session.snapshotEvents()
    const upstreamPending = foldUserQuestions(afterTimedEvents)
    expect(upstreamPending.active).toHaveLength(1)
    expect(upstreamPending.active[0]?.state).toBe('continued')
    expect(pendingQuestions(afterTimedEvents, String(session.id))).toHaveLength(1)
    expect(pulseOf(ctx, session)?.pendingSignoffs).toBe(1)

    // Late user-question-reply settles upstream foldUserQuestions, pendingQuestions, AND companySessionPulse identically
    const replyMsg: UserMessage = createMessage({
      role: 'user',
      source: { kind: 'user-question-reply', callId: askId, outcome: 'answered' },
      content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'q1', selected: ['Yes'] }] }) }],
    })
    const replyEvent = session.append('user/message', replyMsg, { surfaceOp: 'append' })
    expect(questionReplyCallId(replyEvent.data)).toBe('call-ask-1')
    const upstreamSettled = foldUserQuestions(session.snapshotEvents())
    expect(upstreamSettled.active).toHaveLength(0)
    expect(upstreamSettled.settled).toHaveLength(1)
    expect(pendingQuestions(session.snapshotEvents(), String(session.id))).toHaveLength(0)
    expect(pulseOf(ctx, session)?.pendingSignoffs).toBe(0)

    // 2) approval/asked settles on turn/end (BUG-436)
    session.append('approval/asked', {
      id: ApprovalRequestId('apr-1'),
      toolName: 'request_signoff',
      reason: 'Discount 8.8 requires CFO+CEO signoff',
    })
    expect(pulseOf(ctx, session)?.pendingSignoffs).toBe(1)

    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    expect(pulseOf(ctx, session)?.pendingSignoffs).toBe(0)
    expect(pulseOf(ctx, session)?.lastTurnEnd).toBe('completed')

    // 3) Real delegation tool/call + tool/result increments delegationCount cleanly
    const delId = ToolCallId('call-vp-eng-1')
    session.append('tool/call', {
      turn: 2,
      step: 1,
      callId: delId,
      name: 'vp_eng',
      arguments: JSON.stringify({ prompt: 'Draft technical feasibility' }),
    })
    expect(pulseOf(ctx, session)?.activeDelegations).toBe(1)
    const delToolMsg: ToolResultMessage = createMessage({
      role: 'tool',
      source: { kind: 'tool', callId: delId },
      toolCallId: delId,
      isError: false,
      content: [{ type: 'text', text: 'Feasibility complete' }],
    })
    session.append('tool/result', {
      turn: 2,
      step: 1,
      message: delToolMsg,
    }, { surfaceOp: 'append' })
    expect(pulseOf(ctx, session)?.activeDelegations).toBe(0)
    expect(pulseOf(ctx, session)?.delegationCount).toBe(1)
  })

  it('BUG-526：真实 SessionStore.fork() 产出的 inheritedEventCount > 0 不将父会话在途问询/委派泄漏到子会话脉冲', async () => {
    const { ctx, dir } = await bootRealSessionRuntime()
    const parent = await createLiveSession(ctx, { id: SessionId('prod-fork-parent'), meta: { cwd: dir, agentPreset: 'ceo' } })

    // Parent has an unsettled ask_user_question and an active delegation prior to fork
    parent.append('tool/call', {
      turn: 1,
      step: 1,
      callId: ToolCallId('parent-open-ask'),
      name: 'ask_user_question',
      arguments: JSON.stringify({ questions: [{ question: 'Parent question?' }] }),
    })
    parent.append('tool/call', {
      turn: 1,
      step: 2,
      callId: ToolCallId('parent-open-del'),
      name: 'vp_eng',
      arguments: JSON.stringify({ prompt: 'Parent task' }),
    })
    expect(pulseOf(ctx, parent)?.pendingSignoffs).toBe(1)
    expect(pulseOf(ctx, parent)?.activeDelegations).toBe(1)

    const parentEvents = parent.snapshotEvents()
    const parentCut = parentEvents.at(-1)?.seq
    expect(parentCut).toBeDefined()
    const forked = await createLiveSession(ctx, {
      id: SessionId('prod-fork-child'),
      seed: buildForkSeed(parentEvents, parentCut!),
      inheritedEventCount: SessionLogOffset((parentCut ?? 0) + 1),
      meta: { isSeeded: true, ...(parent.header.cwd === undefined ? {} : { cwd: parent.header.cwd }) },
    })
    expect(forked.inheritedEventCount).toBeGreaterThan(0)

    const childPulse = pulseOf(ctx, forked)
    expect(childPulse?.pendingSignoffs).toBe(0)
    expect(childPulse?.activeDelegations).toBe(0)
    expect(childPulse?.delegationCount).toBe(0)
  })

  it('BUG-533 / BUG-540：真实契约桩拒绝解构调用 session.rename 与裸 childId retain', async () => {
    // BUG-533: unbound/destructured session.rename MUST throw TypeError
    const sessionStub = createThisSensitiveSession('sess-ws-1', 'Initial')
    const detachedRename = Reflect.get(sessionStub, 'rename')
    await expect(detachedRename('Detached')).rejects.toThrow(TypeError)
    expect(sessionStub.title).toBe('Initial')

    await sessionStub.rename('Bound via method')
    expect(sessionStub.title).toBe('Bound via method')
    await detachedRename.call(sessionStub, 'Bound via call')
    expect(sessionStub.title).toBe('Bound via call')
    expect(sessionStub.renameHistory).toEqual(['Bound via method', 'Bound via call'])

    // BUG-540: bare unloaded childId MUST throw sessions.retain: unknown session
    const manager = createSubagentContractSessionManager({
      roots: ['sess-lead-1'],
      subagents: [{ id: 'sess-child-1', parentId: 'sess-lead-1', mode: 'one-shot' }],
    })
    expect(() => manager.retain('sess-child-1')).toThrow(/sessions\.retain: unknown session sess-child-1/)
    expect(() =>{  manager.openSession('sess-child-1') }).toThrow(/sessions\.retain: unknown session sess-child-1/)
    expect(() =>{  manager.openSession({
      parentSessionId: asSessionId('sess-lead-1'),
      childSessionId: asSessionId('sess-child-1'),
      mode: 'one-shot',
    }) }).not.toThrow()
    expect(manager.openedTargets).toHaveLength(1)
  })

  it('dsh-contract-fixtures 的 v4 事件构造器与真实上游 foldUserQuestions 及 companySessionPulseDefinition 完全同构', () => {
    const timedHeader: SessionEvent = {
      seq: SessionSeq(0),
      type: 'request/header',
      time: 1_000,
      data: {
        header: {
          config: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
          tools: [{
            name: 'ask_user_question',
            description: 'Ask brief questions.',
            parameters: { type: 'object', properties: { questions: { type: 'array' }, timeout: { type: 'integer' } } },
          }],
        },
        reason: 'initial',
      },
    }
    const askCall = v4ToolCallEvent({
      seq: 1,
      callId: 'fix-ask-1',
      name: 'ask_user_question',
      arguments: { questions: [{ id: 'q1', question: 'Ship v2?', header: 'Scope', options: [{ label: 'Yes', description: 'Ship now' }] }] },
    })
    const timedResult = v4ToolResultEvent({ seq: 2, toolCallId: 'fix-ask-1', pending: true })
    const userReply = v4UserQuestionReplyEvent({
      seq: 3,
      callId: 'fix-ask-1',
      text: JSON.stringify({ answers: [{ id: 'q1', selected: ['Yes'] }] }),
    })
    const presented = v4DeliverablesPresentedEvent({ seq: 4, turn: 1, callId: 'fix-pres-1', files: [{ path: 'final.md', description: 'Final' }] })
    const turnEnd = v4TurnEndEvent({ seq: 5, turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } })

    // Flat UserMessage contract: no hallucinated `data.message` wrapper
    expect('message' in userReply.data).toBe(false)
    expect(userReply.data.content[0]?.text).toContain('Yes')
    expect(presented.data.files[0]?.path).toBe('final.md')

    // Real upstream foldUserQuestions MUST recognize open -> continued -> settled on our fixture builders
    const pendingFold = foldUserQuestions([timedHeader, askCall, timedResult] as readonly SessionEvent[])
    expect(pendingFold.active).toHaveLength(1)
    expect(pendingFold.active[0]?.state).toBe('continued')
    expect(pendingQuestions([askCall, timedResult], 'sess-fix')).toHaveLength(1)

    const settledFold = foldUserQuestions([timedHeader, askCall, timedResult, userReply] as readonly SessionEvent[])
    expect(settledFold.active).toHaveLength(0)
    expect(settledFold.settled).toHaveLength(1)
    expect(pendingQuestions([askCall, timedResult, userReply], 'sess-fix')).toHaveLength(0)

    // Real companySessionPulseDefinition consumes all 5 fixture events cleanly
    let pulseState = companySessionPulseDefinition.init()
    for (const ev of [askCall, timedResult, userReply, presented, turnEnd]) {
      pulseState = companySessionPulseDefinition.apply(pulseState, ev)
    }
    expect(pulseState.pendingSignoffIds).toEqual([])
    expect(pulseState.presentedCount).toBe(1)
    expect(pulseState.lastTurnEnd).toBe('aborted')
  })

  it('summarizeSessionEvents 的 stats 折叠与上游 DSH 0.2.2 sessionStatsProjectionDefinition 逐字段一致', () => {
    const toolCallId = ToolCallId('stats-call-1')
    const assistantMsg = createMessage({
      role: 'assistant',
      content: [{ type: 'text', text: 'Calling tool' }],
      source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' },
    })
    const toolMsg = createMessage({
      role: 'tool',
      toolCallId,
      isError: false,
      content: [{ type: 'text', text: 'ok' }],
      source: { kind: 'tool', callId: toolCallId },
    })
    const events: SessionEvent[] = [
      { seq: SessionSeq(0), type: 'turn/start', time: 1_000, data: { turn: 1 } },
      { seq: SessionSeq(1), type: 'step/start', time: 1_100, data: { turn: 1, step: 1 } },
      {
        seq: SessionSeq(2),
        type: 'assistant/message',
        time: 1_650,
        data: {
          turn: 1,
          step: 1,
          message: assistantMsg,
          stream: [],
          usage: { inputTokens: 1200, outputTokens: 80, cacheReadTokens: 600, cacheWriteTokens: 0 },
        },
        surfaceOp: 'append',
      },
      {
        seq: SessionSeq(3),
        type: 'tool/call',
        time: 1_700,
        data: { turn: 1, step: 1, callId: toolCallId, name: 'read', arguments: '{}' },
      },
      {
        seq: SessionSeq(4),
        type: 'tool/result',
        time: 2_050,
        data: { turn: 1, step: 1, message: toolMsg },
        sourceEventSeqs: [SessionSeq(3)],
        surfaceOp: 'append',
      },
      { seq: SessionSeq(5), type: 'step/end', time: 2_100, data: { turn: 1, step: 1 } },
      { seq: SessionSeq(6), type: 'turn/end', time: 2_150, data: { turn: 1, reason: { kind: 'completed' } } },
    ]

    let upstreamState: Parameters<typeof sessionStatsProjectionDefinition.apply>[0] = sessionStatsProjectionDefinition.init()
    for (const ev of events) {
      upstreamState = sessionStatsProjectionDefinition.apply(upstreamState, ev)
    }
    const upstreamView = sessionStatsProjectionDefinition.wire.view(upstreamState)

    const sessionHeader = { type: 'session', time: 1_000 }
    const diagnosed = summarizeSessionEvents([sessionHeader, ...events]) as {
      readonly turns: number
      readonly stats: { readonly steps: number; readonly llmMs: number; readonly toolMs: number }
    }

    expect(diagnosed.turns).toBe(upstreamView.turns)
    expect(diagnosed.stats.steps).toBe(upstreamView.steps)
    expect(diagnosed.stats.llmMs).toBe(upstreamView.llmMs)
    expect(diagnosed.stats.toolMs).toBe(upstreamView.toolMs)

    // 多步 + 中断轮边界对拍：验证上游按 step/end 的 lastTurn 去重计 turns、累加 steps/llmMs/toolMs
    // 与本仓 summarizeSessionEvents 在多步中断场景下逐字段同源一致。
    const multiStepEvents: SessionEvent[] = [
      ...events,
      { seq: SessionSeq(7), type: 'turn/start', time: 3_000, data: { turn: 2 } },
      { seq: SessionSeq(8), type: 'step/start', time: 3_100, data: { turn: 2, step: 1 } },
      {
        seq: SessionSeq(9),
        type: 'assistant/message',
        time: 3_400,
        data: {
          turn: 2,
          step: 1,
          message: assistantMsg,
          stream: [],
          usage: { inputTokens: 800, outputTokens: 40, cacheReadTokens: 400, cacheWriteTokens: 0 },
        },
        surfaceOp: 'append',
      },
      { seq: SessionSeq(10), type: 'step/end', time: 3_450, data: { turn: 2, step: 1 } },
      { seq: SessionSeq(11), type: 'step/start', time: 3_500, data: { turn: 2, step: 2 } },
      { seq: SessionSeq(12), type: 'step/end', time: 3_600, data: { turn: 2, step: 2 } },
      { seq: SessionSeq(13), type: 'turn/end', time: 3_650, data: { turn: 2, reason: { kind: 'interrupted' } } },
    ]
    let multiUpstream: Parameters<typeof sessionStatsProjectionDefinition.apply>[0] = sessionStatsProjectionDefinition.init()
    for (const ev of multiStepEvents) {
      multiUpstream = sessionStatsProjectionDefinition.apply(multiUpstream, ev)
    }
    const multiView = sessionStatsProjectionDefinition.wire.view(multiUpstream)
    const multiDiagnosed = summarizeSessionEvents([sessionHeader, ...multiStepEvents]) as {
      readonly turns: number
      readonly stats: { readonly steps: number; readonly llmMs: number; readonly toolMs: number }
    }
    expect(multiDiagnosed.turns).toBe(multiView.turns)
    expect(multiDiagnosed.stats.steps).toBe(multiView.steps)
    expect(multiDiagnosed.stats.llmMs).toBe(multiView.llmMs)
    expect(multiDiagnosed.stats.toolMs).toBe(multiView.toolMs)
    expect(multiDiagnosed.turns).toBe(2)
    expect(multiDiagnosed.stats.steps).toBe(3)
  })

  it('并发上游 tool-workflow/run-start（无 callId）跨 turn/end 与 companySessionPulse / workflowRunRows 同源一致', async () => {
    const { ctx, dir } = await bootRealSessionRuntime()
    const session = await createLiveSession(ctx, { id: SessionId('prod-cons-wf'), meta: { cwd: dir, agentPreset: 'ceo' } })
    const wfCall1 = ToolCallId('wf-call-1')
    const wfCall2 = ToolCallId('wf-call-2')
    const bgMsg = createMessage({
      role: 'tool',
      toolCallId: wfCall2,
      isError: false,
      content: [{ type: 'text', text: 'Started in the background as job job-beta-1' }],
      source: { kind: 'tool', callId: wfCall2 },
    })

    const appendAndFold = (
      state: Parameters<typeof companySessionPulseDefinition.apply>[0],
      stepEvent: Parameters<typeof companySessionPulseDefinition.apply>[1],
    ): Parameters<typeof companySessionPulseDefinition.apply>[0] => {
      const next = companySessionPulseDefinition.apply(state, stepEvent)
      // Before run-end / matching callId, neither run may be misclassified as bgwf:*
      expect(next.activeDelegationIds.filter(id => id.startsWith('bgwf:'))).toEqual([])
      return next
    }

    const wfSteps: ReadonlyArray<Parameters<typeof companySessionPulseDefinition.apply>[1]> = [
      { seq: 0, type: 'tool/call', time: 1_100, data: { callId: wfCall1, name: 'workflow', arguments: JSON.stringify({ script: 'return 1', meta: { name: 'alpha' }, run_in_background: false }) } },
      { seq: 1, type: 'tool/call', time: 1_110, data: { callId: wfCall2, name: 'workflow', arguments: JSON.stringify({ script: 'return 2', meta: { name: 'beta' }, run_in_background: true }) } },
      { seq: 2, type: 'tool-workflow/run-start', time: 1_200, data: { runId: 'run-alpha', name: 'alpha' } },
      { seq: 3, type: 'tool-workflow/run-start', time: 1_210, data: { runId: 'run-beta', name: 'beta' } },
      { seq: 4, type: 'turn/end', time: 1_220, data: { reason: { kind: 'completed' } } },
      { seq: 5, type: 'tool/result', time: 1_250, data: { message: bgMsg } },
      { seq: 6, type: 'tool-workflow/run-end', time: 1_300, data: { runId: 'run-alpha', stopReason: 'completed' } },
      { seq: 7, type: 'tool-workflow/run-end', time: 1_350, data: { runId: 'run-beta', stopReason: 'completed' } },
    ]

    session.append('tool/call', { turn: 1, step: 1, callId: wfCall1, name: 'workflow', arguments: JSON.stringify({ script: 'return 1', meta: { name: 'alpha' }, run_in_background: false }) })
    session.append('tool/call', { turn: 1, step: 1, callId: wfCall2, name: 'workflow', arguments: JSON.stringify({ script: 'return 2', meta: { name: 'beta' }, run_in_background: true }) })
    // Exact upstream DSH shape from vendor/dsh/packages/workflow/tool-workflow/src/index.ts: { runId, name } only (NO callId)
    session.append('tool-workflow/run-start', { runId: WorkflowRunId('run-alpha'), name: 'alpha' })
    session.append('tool-workflow/run-start', { runId: WorkflowRunId('run-beta'), name: 'beta' })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    session.append('tool/result', { turn: 1, step: 1, message: bgMsg }, { surfaceOp: 'append' })
    session.append('tool-workflow/run-end', { runId: WorkflowRunId('run-alpha'), stopReason: 'completed' })
    session.append('tool-workflow/run-end', { runId: WorkflowRunId('run-beta'), stopReason: 'completed' })

    let coldState = companySessionPulseDefinition.init()
    for (const ev of wfSteps) coldState = appendAndFold(coldState, ev)

    const livePulse = pulseOf(ctx, session)
    expect(livePulse?.activeDelegations).toBe(0)
    expect(coldState.activeDelegationIds).toEqual([])

    const rows = workflowRunRows(session.ownEvents(), id => id === 'job-beta-1')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ runId: 'run-alpha', name: 'alpha', background: false, status: 'completed' })
    expect(rows[1]).toMatchObject({ runId: 'run-beta', name: 'beta', background: true, jobId: 'job-beta-1', status: 'completed' })
  })
})
