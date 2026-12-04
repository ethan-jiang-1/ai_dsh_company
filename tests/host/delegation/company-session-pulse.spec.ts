/** Host `companySessionPulse` projection: read-only session pulse aligned to real DSH SessionEventMap (W4/W5). */
import { Context } from '@deepseek-ai/cordis'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.mjs'
import {
  COMPANY_SESSION_PULSE_KEY,
  COMPANY_SESSION_PULSE_EVENTS,
  DELEGATION_SPAWN_TOOLS,
  companySessionPulseDefinition,
  registerCompanySessionPulse,
} from '../../../packages/company-pack/src/host/delegation/company-session-pulse.ts'
import { DELEGATION_TOOL_KEYS } from '../../../packages/company-pack/src/client/wiring/delegation-keys.ts'

function readVendorKnownSessionEvents(): ReadonlySet<string> {
  const source = readFileSync(
    join(ROOT, 'vendor/dsh/packages/core/session/src/known-event-types.ts'),
    'utf8',
  )
  const block = /KNOWN_SESSION_EVENT_TYPES[\s\S]*?new Set\(\[([\s\S]*?)\]\)/.exec(source)?.[1] ?? ''
  return new Set([...block.matchAll(/'([^']+)'/g)].map(m => m[1]!))
}

function readRealPresetDelegationTools(): ReadonlySet<string> {
  const found = new Set<string>(['subagent_retry', 'workflow', 'spawn_teammate'])
  const presetsDir = join(ROOT, 'packages', 'company-pack', 'presets')
  for (const entry of readdirSync(presetsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('_')) continue
    const ymlPath = join(presetsDir, entry.name, 'agent.cordis.yml')
    const raw = readFileSync(ymlPath, 'utf8')
    for (const match of raw.matchAll(/toolName:\s*([a-z0-9_]+)/gi)) {
      found.add(match[1]!)
    }
  }
  return found
}

// 负例留证 2026-12-04：
// - BUG-433：case 'tool/result' 无条件 removeId('q:' + callId) ⇒ pending:true 时 pendingSignoffs 归 0 且晚答不递增 revision；
// - BUG-434：DELEGATION_SPAWN_TOOLS 漏掉 subagent_research/subagent/subagent_fork/subagent_retry/workflow/quality_loop_* ⇒ delegationCount 恒为 0；
// - BUG-435：在 tool/call 提前递增 delegationCount 且忽略 tool/result.message.isError ⇒ 被拦截或取消的委派仍计 1；
// - BUG-436：turn/end 不清理 apr:* ⇒ 崩溃恢复后 pendingSignoffs 永久 > 0；
// - BUG-437：approval/asked 不区分 request_signoff ⇒ 普通工具审批触发 stage 误判；
// - BUG-446：tool/result({ kind: 'activation', subagentId }) 直接清空 activeDelegationIds ⇒ 异步子代理执行期间 activeDelegations 恒为 0。
//   BUG-433 BUG-434 BUG-435 BUG-436 BUG-437 BUG-446
describe('companySessionPulse projection (W4)', () => {
  it('only listens to real DSH SessionEventMap event types (zero shadow event names)', () => {
    const known = readVendorKnownSessionEvents()
    expect(known.size).toBeGreaterThan(20)
    for (const eventType of COMPANY_SESSION_PULSE_EVENTS) {
      expect(known.has(eventType), `shadow event type: ${eventType}`).toBe(true)
    }
  })

  it('folds real request_signoff approval/asked -> approval/decided without double-counting or leaking', () => {
    let state = companySessionPulseDefinition.init()
    expect(companySessionPulseDefinition.wire.view(state)).toEqual({
      revision: 0,
      pendingSignoffs: 0,
      activeDelegations: 0,
      delegationCount: 0,
      signoffCount: 0,
      presentedCount: 0,
    })

    // Unrelated events do not bump revision
    state = companySessionPulseDefinition.apply(state, { type: 'assistant/attempt' })
    expect(companySessionPulseDefinition.wire.view(state).revision).toBe(0)

    // Real DSH request_signoff lifecycle: tool/call -> approval/asked -> approval/decided -> tool/result
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'c-sign-1', name: 'request_signoff' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'approval/asked',
      data: { id: 'apr-1', toolName: 'request_signoff', callId: 'c-sign-1' },
    })
    // Must be 1 (NOT double-counted as 2!)
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).signoffCount).toBe(1)
    const revOnAsked = companySessionPulseDefinition.wire.view(state).revision

    // Real DSH decision event is 'approval/decided' (NOT 'approval/answered')
    state = companySessionPulseDefinition.apply(state, {
      type: 'approval/decided',
      data: { id: 'apr-1', outcome: 'allowed-once' },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).signoffCount).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).revision).toBeGreaterThan(revOnAsked)

    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'c-sign-1', isError: false } },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(0)
  })

  it('BUG-433：tracks real ask_user_question timed pending:true and TOOL_OUTCOME_UNKNOWN until user-question-reply', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'q-1', name: 'ask_user_question' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'q-2', name: 'ask_user_question' },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(2)

    // Timed 120s intermediate pending:true must NOT clear pendingSignoffs
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'q-1', content: [{ type: 'text', text: JSON.stringify({ pending: true, callId: 'q-1' }) }] } },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(2)
    const revBeforeReply = companySessionPulseDefinition.wire.view(state).revision

    // Settled via late user/message(user-question-reply) and bumps revision
    state = companySessionPulseDefinition.apply(state, {
      type: 'user/message',
      data: { source: { kind: 'user-question-reply', callId: 'q-1', outcome: 'answered' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).revision).toBeGreaterThan(revBeforeReply)

    // TOOL_OUTCOME_UNKNOWN keeps timed question pending until user-question-reply
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'q-2' }, error: { code: 'TOOL_OUTCOME_UNKNOWN' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)

    // Settled via immediate non-pending tool/result
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'q-2', isError: false, content: [{ type: 'text', text: '{"answers":[]}' }] } },
    })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(0)
  })

  it('BUG-434：tracks all real preset delegation tools and native events with zero ghost tool names', () => {
    const presetTools = readRealPresetDelegationTools()
    for (const toolName of presetTools) {
      expect(DELEGATION_SPAWN_TOOLS.has(toolName), `missing real delegation tool: ${toolName}`).toBe(true)
    }
    for (const ghost of ['invoke_subagent', 'Agent', 'agent']) {
      expect(DELEGATION_SPAWN_TOOLS.has(ghost), `ghost tool name still present: ${ghost}`).toBe(false)
    }

    let state = companySessionPulseDefinition.init()
    const allReal = [
      ...DELEGATION_TOOL_KEYS,
      'spawn_teammate',
      'subagent_research',
      'subagent',
      'subagent_fork',
      'subagent_retry',
      'quality_loop_produce',
      'quality_loop_verify',
      'workflow',
    ]
    for (const [idx, toolName] of allReal.entries()) {
      state = companySessionPulseDefinition.apply(state, {
        type: 'tool/call',
        data: { callId: `c-role-${String(idx)}`, name: toolName },
      })
    }
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(allReal.length)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(0)

    for (let idx = 0; idx < allReal.length; idx++) {
      state = companySessionPulseDefinition.apply(state, {
        type: 'tool/result',
        data: { message: { toolCallId: `c-role-${String(idx)}`, isError: false } },
      })
    }
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(allReal.length)

    // Standalone native dispatch events also count cleanly without tool/call
    let nativeState = companySessionPulseDefinition.init()
    nativeState = companySessionPulseDefinition.apply(nativeState, {
      type: 'subagent/catalog',
      data: { childId: 'child-native-1' },
    })
    nativeState = companySessionPulseDefinition.apply(nativeState, {
      type: 'tool-workflow/run-start',
      data: { runId: 'wf-1' },
    })
    expect(companySessionPulseDefinition.wire.view(nativeState).activeDelegations).toBe(2)
    expect(companySessionPulseDefinition.wire.view(nativeState).delegationCount).toBe(2)
    nativeState = companySessionPulseDefinition.apply(nativeState, {
      type: 'tool-workflow/run-end',
      data: { runId: 'wf-1' },
    })
    nativeState = companySessionPulseDefinition.apply(nativeState, {
      type: 'user/message',
      data: { source: { kind: 'subagent-settled', senderSessionId: 'child-native-1' } },
    })
    expect(companySessionPulseDefinition.wire.view(nativeState).activeDelegations).toBe(0)
    expect(companySessionPulseDefinition.wire.view(nativeState).delegationCount).toBe(2)

    state = companySessionPulseDefinition.apply(state, { type: 'deliverables/presented', data: {} })
    state = companySessionPulseDefinition.apply(state, { type: 'turn/end', data: { reason: { kind: 'completed' } } })

    const view = companySessionPulseDefinition.wire.view(state)
    expect(view).toEqual({
      revision: allReal.length * 2 + 2,
      pendingSignoffs: 0,
      activeDelegations: 0,
      delegationCount: allReal.length,
      signoffCount: 0,
      presentedCount: 1,
      lastTurnEnd: 'completed',
    })
    expect(companySessionPulseDefinition.stateVersion).toBe(4)
    expect(() => companySessionPulseDefinition.stateSchema.parse(state)).not.toThrow()
    expect(() => companySessionPulseDefinition.wire.viewSchema.parse(view)).not.toThrow()
  })

  it('BUG-435：blocked or aborted delegation tool/call (isError: true or TOOL_ABORTED_BEFORE_DISPATCH) does not increment delegationCount', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'd-blocked', name: 'spawn_teammate' } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool/result', data: { message: { toolCallId: 'd-blocked', isError: true } } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'd-abort', name: 'vp_cmo' } })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'd-abort' }, error: { code: 'TOOL_ABORTED_BEFORE_DISPATCH' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)
  })

  it('BUG-436 & BUG-437：turn/end clears apr:* approvals while preserving timed q:* questions, and generic approvals do not bump signoffCount', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, { type: 'approval/asked', data: { id: 'apr-bash', toolName: 'bash' } })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).signoffCount).toBe(0)

    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'q-live', name: 'ask_user_question' } })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'q-live', content: [{ type: 'text', text: JSON.stringify({ pending: true }) }] } },
    })
    state = companySessionPulseDefinition.apply(state, { type: 'turn/end', data: { reason: { kind: 'interrupted' } } })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)
  })

  it('BUG-446：tracks async subagent activation through subagent-settled rather than zeroing on tool/result', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'c-sub', name: 'vp_eng' } })
    state = companySessionPulseDefinition.apply(state, { type: 'subagent/catalog', data: { childId: 'child-eng-1' } })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-sub',
          isError: false,
          content: [{ type: 'text', text: 'started subagent child-eng-1' }],
        },
      },
    })
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)

    // Turn ends while subagent runs in background; activeDelegations must persist until subagent-settled
    state = companySessionPulseDefinition.apply(state, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)

    state = companySessionPulseDefinition.apply(state, {
      type: 'user/message',
      data: { source: { kind: 'subagent-settled', senderSessionId: 'child-eng-1' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)
  })

  it('registers through optional sessionProjections seam and safely no-ops when absent', async () => {
    const ctx = new Context()
    let registered: unknown
    ctx.provide('sessionProjections', {
      register: (definition: unknown) => {
        registered = definition
        return () => { registered = undefined }
      },
    } as never)
    registerCompanySessionPulse(ctx)
    await Promise.resolve()
    expect((registered as { key?: string }).key).toBe(COMPANY_SESSION_PULSE_KEY)
    await ctx.fiber.dispose()

    const emptyCtx = new Context()
    expect(() => { registerCompanySessionPulse(emptyCtx) }).not.toThrow()
    expect(() => { registerCompanySessionPulse({} as never) }).not.toThrow()
    await emptyCtx.fiber.dispose()
  })

  it('deduplicates repeated pending ids and in-flight delegation callIds, and ignores empty or unknown settlement events', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'q-dup', name: 'ask_user_question' } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'q-dup', name: 'ask_user_question' } })
    expect(companySessionPulseDefinition.wire.view(state).pendingSignoffs).toBe(1)

    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'd-dup', name: 'spawn_teammate' } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'd-dup', name: 'spawn_teammate' } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool/result', data: { message: { toolCallId: 'd-dup', isError: false } } })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)

    expect(companySessionPulseDefinition.apply(state, { type: 'tool/result', data: {} })).toBe(state)
    expect(companySessionPulseDefinition.apply(state, { type: 'user/message', data: { source: { kind: 'other' } } })).toBe(state)
    expect(companySessionPulseDefinition.apply(state, { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'q-missing' } } })).toBe(state)
  })

  // 负例留证 2026-12-04：若 company-session-pulse 对 subagent/catalog 只检查 hasPendingCall 而不检查 active wf:<runId> ⇒ 后台 workflow 生成子会话触发双重 delegationCount 且 child:* 永久泄漏在 activeDelegations 中，BUG-456 红；把 hasActiveWorkflow 纳入判据后绿。BUG-456
  it('BUG-456：后台 workflow 派发的 subagent/catalog 不重复计入 delegationCount 也不在 run-end 后永久泄漏 activeDelegations', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'call-wf', name: 'workflow' } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool-workflow/run-start', data: { runId: 'run-1' } })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'call-wf',
          isError: false,
          content: [{ type: 'text', text: JSON.stringify({ kind: 'background', jobId: 'job-1', runId: 'run-1' }) }],
        },
      },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)

    // workflow 在 tool/result 清除 call-wf 之后创建子代理：不应再加一次 count 或挂留 child:*
    state = companySessionPulseDefinition.apply(state, {
      type: 'subagent/catalog',
      data: { childId: 'child-wf-1' },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)

    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/run-end',
      data: { runId: 'run-1' },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)
  })

  // 负例留证 2026-12-04：BUG-493 —— turn/end 未核销孤儿 wf:* 且 team/member(active) 不入 activeDelegationIds ⇒ 孤儿锁死 subagent/catalog、teammate 活跃数归零，以下两用例红；修复后绿。
  it('BUG-493：turn/end 清算未闭合的孤儿 wf:*，解锁后续独立 subagent/catalog', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/run-start',
      data: { runId: 'orphan-run-1' },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)

    state = companySessionPulseDefinition.apply(state, {
      type: 'turn/end',
      data: { reason: { kind: 'completed' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)

    state = companySessionPulseDefinition.apply(state, {
      type: 'subagent/catalog',
      data: { childId: 'sub-after-crash' },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(2)
  })

  it('BUG-493：spawn_teammate 与 team/member 维护 member:<id> 活跃计数并在 failed 时清零', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'c-team', name: 'spawn_teammate' } })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-team',
          isError: false,
          content: [{ type: 'text', text: JSON.stringify({ member: { id: 'tm-1', status: 'running' } }) }],
        },
      },
    })
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)

    // 紧接着到达的 team/member active 事件去重，不重复计次
    state = companySessionPulseDefinition.apply(state, {
      type: 'team/member',
      data: { member: { id: 'tm-1', phase: 'active' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)

    // 成员失败退出时移出 activeDelegationIds
    state = companySessionPulseDefinition.apply(state, {
      type: 'team/member',
      data: { member: { id: 'tm-1', phase: 'failed' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)
  })

  // 负例留证 2026-12-05：BUG-524 —— teammateActivationMemberId 只读 member.id（被 modelMember 剥离）且 team/member 在 hasPendingCall 下被丢弃 ⇒ spawn_teammate 返回后 activeDelegations 立即归零，以下用例红；映射 member.target 与预登记 member:<id> 后绿。BUG-524
  it('BUG-524：spawn_teammate 真实序列（team/member + 剥离 id 的 member.target）维持 activeDelegations=1 直至 subagent-settled 归零', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, { type: 'tool/call', data: { callId: 'c1', name: 'spawn_teammate' } })
    state = companySessionPulseDefinition.apply(state, {
      type: 'team/member',
      data: { member: { id: 'tm-1', name: 'cmo', phase: 'provisioning' } },
    })
    state = companySessionPulseDefinition.apply(state, { type: 'subagent/catalog', data: { childId: 'tm-1' } })
    state = companySessionPulseDefinition.apply(state, {
      type: 'team/member',
      data: { member: { id: 'tm-1', name: 'cmo', phase: 'active' } },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c1',
          isError: false,
          content: [{ type: 'text', text: JSON.stringify({ member: { target: 'cmo', role: 'teammate', status: 'running' } }) }],
        },
      },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)

    state = companySessionPulseDefinition.apply(state, {
      type: 'user/message',
      data: { source: { kind: 'subagent-settled', senderSessionId: 'tm-1' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)
  })

  // 负例留证 2026-12-05：BUG-525 —— turn/end 清掉全部 wf:* 后后台 workflow 的 worker 触发 subagent/catalog 漏入 child:* 且永不清理 ⇒ run-end 后 activeDelegations=2、delegationCount=3，本用例红；区分 bgwf:* 并登记 workflowChildren 后绿。BUG-525
  it('BUG-525：后台 workflow 跨越 turn/end 保持 activeDelegations=1 且 worker subagent/catalog 在 run-end 后零泄漏', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'c-wf', name: 'workflow', arguments: JSON.stringify({ run_in_background: true }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/run-start',
      data: { runId: 'wf-1', name: 'audit' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-wf',
          isError: false,
          content: [{ type: 'text', text: 'workflow "audit" started in the background as job job-1.' }],
        },
      },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'turn/end',
      data: { reason: { kind: 'completed' } },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)

    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/agent-start',
      data: { runId: 'wf-1', seq: 1, childId: 'wf-c1' },
    })
    state = companySessionPulseDefinition.apply(state, { type: 'subagent/catalog', data: { childId: 'wf-c1' } })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/agent-start',
      data: { runId: 'wf-1', seq: 2, childId: 'wf-c2' },
    })
    state = companySessionPulseDefinition.apply(state, { type: 'subagent/catalog', data: { childId: 'wf-c2' } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool-workflow/agent-end', data: { runId: 'wf-1', seq: 1 } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool-workflow/agent-end', data: { runId: 'wf-1', seq: 2 } })
    state = companySessionPulseDefinition.apply(state, { type: 'tool-workflow/run-end', data: { runId: 'wf-1' } })

    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(1)
  })

  // 负例留证 2026-12-05：BUG-526 —— 未保存并跳过 inheritedEventCount 前缀时，fork 子会话继承父会话在途问询/委派/终态导致计数永久非零 ⇒ 本用例红；跳过 seq < inheritedEventCount 后绿。BUG-526
  it('BUG-526：fork 子会话跳过 seq < inheritedEventCount 的父会话继承前缀事件', () => {
    let state = companySessionPulseDefinition.init({}, 3)
    state = companySessionPulseDefinition.apply(state, { seq: 0, type: 'tool/call', data: { callId: 'q-1', name: 'ask_user_question' } })
    state = companySessionPulseDefinition.apply(state, { seq: 1, type: 'subagent/catalog', data: { childId: 'c-1' } })
    state = companySessionPulseDefinition.apply(state, { seq: 2, type: 'turn/end', data: { reason: { kind: 'completed' } } })
    expect(companySessionPulseDefinition.wire.view(state)).toEqual({
      revision: 0,
      pendingSignoffs: 0,
      activeDelegations: 0,
      delegationCount: 0,
      signoffCount: 0,
      presentedCount: 0,
    })

    // 子会话自身新增事件（seq >= inheritedEventCount）正常累计
    state = companySessionPulseDefinition.apply(state, { seq: 3, type: 'deliverables/presented', data: {} })
    expect(companySessionPulseDefinition.wire.view(state).presentedCount).toBe(1)
  })
})
