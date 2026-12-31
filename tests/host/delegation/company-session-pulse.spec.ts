/** Host `companySessionPulse` projection: read-only session pulse aligned to real DSH SessionEventMap (W4/W5). */
import { Context } from '@deepseek-ai/cordis'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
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
// - BUG-434：DELEGATION_SPAWN_TOOLS 漏掉 subagent_research/subagent/subagent_fork/subagent_retry/workflow/quality_loop_* ⇒
// delegationCount 恒为 0；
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
    expect(view).toMatchObject({
      revision: allReal.length * 2 + 2,
      pendingSignoffs: 0,
      activeDelegations: 0,
      delegationCount: allReal.length,
      signoffCount: 0,
      presentedCount: 1,
      lastTurnEnd: 'completed',
    })
    expect(view.seats?.length).toBeLessThanOrEqual(12)
    expect(companySessionPulseDefinition.stateVersion).toBe(7)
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

  // 负例留证 2026-12-04：若 company-session-pulse 对 subagent/catalog 只检查 hasPendingCall 而不检查 active wf:<runId> ⇒ 后台 workflow 生成子会话触发双重
  // delegationCount 且 child:* 永久泄漏在 activeDelegations 中，BUG-456 红；把 hasActiveWorkflow 纳入判据后绿。BUG-456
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

  // 负例留证 2026-12-04：BUG-493 —— turn/end 未核销孤儿 wf:* 且 team/member(active) 不入 activeDelegationIds ⇒ 孤儿锁死 subagent/catalog、
  // teammate 活跃数归零，以下两用例红；修复后绿。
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

  // 负例留证 2026-12-05：BUG-524 —— teammateActivationMemberId 只读 member.id（被 modelMember 剥离）
  // 且 team/member 在 hasPendingCall 下被丢弃 ⇒ spawn_teammate 返回后 activeDelegations 立即归零，以下用例红；映射 member.target 与预登记 member:<id> 后绿。
  // BUG-524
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

  // 负例留证 2026-12-05：BUG-525 —— turn/end 清掉全部 wf:* 后后台 workflow 的 worker 触发 subagent/catalog 漏入 child:* 且永不清理 ⇒ run-end 后
  // activeDelegations=2、delegationCount=3，本用例红；区分 bgwf:* 并登记 workflowChildren 后绿。BUG-525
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

  // 负例留证 2026-12-05：BUG-526 —— 未保存并跳过 inheritedEventCount 前缀时，fork 子会话继承父会话在途问询/委派/终态导致计数永久非零 ⇒ 本用例红；
  // 跳过 seq < inheritedEventCount 后绿。BUG-526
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

  it('V6.5 Slice 2 (stateVersion 5)：真 DSH 顺序（tool/call → subagent/catalog → tool/result）保留权威 mode、subagent-settled 终态、activeSince 计时与 12 席位上限裁剪', () => {
    let state = companySessionPulseDefinition.init()
    const t0 = 1_765_000_000_000

    // 1) 真 DSH 事件序：tool/call(vp_eng) → subagent/catalog(continuable) → tool/result(child-eng-1)
    state = companySessionPulseDefinition.apply(state, {
      time: t0,
      type: 'tool/call',
      data: {
        callId: 'c-eng',
        name: 'vp_eng',
        arguments: JSON.stringify({ description: '技术可行性评估' }),
      },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeSince).toBe(t0)

    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 500,
      type: 'subagent/catalog',
      data: { childId: 'child-eng-1', mode: 'continuable', label: 'vp-eng' },
    })
    // pending call 在途时，subagent/catalog 不重复计次，仅暂存 catalogMeta 供 tool/result 消费
    expect(companySessionPulseDefinition.wire.view(state).delegationCount).toBe(0)
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)

    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 1_000,
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-eng',
          isError: false,
          content: [{ type: 'text', text: 'started subagent child-eng-1' }],
        },
      },
    })

    // 2) 真 DSH 顺序下一次性子代理：tool/call(subagent_research) → subagent/catalog(one-shot) → tool/result(child-res-1)
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 1_500,
      type: 'tool/call',
      data: {
        callId: 'c-res',
        name: 'subagent_research',
        arguments: JSON.stringify({ description: '竞品调研核验' }),
      },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 1_600,
      type: 'subagent/catalog',
      data: { childId: 'child-res-1', mode: 'one-shot', label: '竞品调研核验' },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 1_800,
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-res',
          isError: false,
          content: [{ type: 'text', text: 'started subagent child-res-1' }],
        },
      },
    })

    // 3) 团队成员（spawn_teammate → team/member → tool/result 带富任务描述 → 晚到 team/member 不覆盖富描述）
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 2_000,
      type: 'tool/call',
      data: {
        callId: 'c-cfo',
        name: 'spawn_teammate',
        arguments: JSON.stringify({ name: 'cfo', description: '毛利红线测算' }),
      },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 2_100,
      type: 'team/member',
      data: { member: { id: 'tm-cfo-1', name: 'cfo', phase: 'provisioning' } },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 2_200,
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-cfo',
          isError: false,
          content: [{ type: 'text', text: JSON.stringify({ member: { target: 'cfo' } }) }],
        },
      },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 2_300,
      type: 'team/member',
      data: { member: { id: 'tm-cfo-1', name: 'cfo', phase: 'active' } },
    })

    const activeView = companySessionPulseDefinition.wire.view(state)
    expect(activeView.delegationCount).toBe(3)
    expect(activeView.activeDelegations).toBe(3)
    expect(activeView.activeSince).toBe(t0)
    expect(activeView.seats).toEqual([
      {
        id: 'child-eng-1',
        childSessionId: 'child-eng-1',
        roleId: 'vp-eng',
        label: '技术可行性评估',
        status: 'running',
        mode: 'continuable',
      },
      {
        id: 'child-res-1',
        childSessionId: 'child-res-1',
        label: '竞品调研核验',
        status: 'running',
        mode: 'one-shot',
      },
      {
        id: 'tm-cfo-1',
        childSessionId: 'tm-cfo-1',
        roleId: 'cfo',
        label: '毛利红线测算',
        status: 'running',
        mode: 'continuable',
      },
    ])

    // 4) subagent/catalog 早于 tool-workflow/agent-start 到达时同样保留权威 mode
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 3_000,
      type: 'tool-workflow/run-start',
      data: { runId: 'wf-mode-1' },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 3_100,
      type: 'subagent/catalog',
      data: { childId: 'wf-child-1', mode: 'continuable', label: 'coo' },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 3_200,
      type: 'tool-workflow/agent-start',
      data: { runId: 'wf-mode-1', seq: 0, childId: 'wf-child-1', label: 'coo' },
    })
    expect(companySessionPulseDefinition.wire.view(state).seats?.find(s => s.id === 'wf-child-1')).toEqual({
      id: 'wf-child-1',
      childSessionId: 'wf-child-1',
      roleId: 'coo',
      label: 'coo',
      status: 'running',
      mode: 'continuable',
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 3_500,
      type: 'tool-workflow/run-end',
      data: { runId: 'wf-mode-1', stopReason: 'completed' },
    })

    // 5) child-eng-1 以失败终态结算，child-res-1 与 tm-cfo-1 正常完成 → 全部归零后清除 activeSince
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 10_000,
      type: 'user/message',
      data: { source: { kind: 'subagent-settled', senderSessionId: 'child-eng-1', summary: 'Subagent timed out' } },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 11_000,
      type: 'user/message',
      data: { source: { kind: 'subagent-settled', senderSessionId: 'child-res-1', summary: 'Done' } },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 15_000,
      type: 'team/member',
      data: { member: { id: 'tm-cfo-1', name: 'cfo', phase: 'completed' } },
    })
    const settledView = companySessionPulseDefinition.wire.view(state)
    expect(settledView.activeDelegations).toBe(0)
    expect(settledView.activeSince).toBeUndefined()
    expect(settledView.seats).toEqual([
      expect.objectContaining({ id: 'child-eng-1', status: 'failed', mode: 'continuable' }),
      expect.objectContaining({ id: 'child-res-1', status: 'done', mode: 'one-shot' }),
      expect.objectContaining({ id: 'tm-cfo-1', status: 'done', mode: 'continuable', label: '毛利红线测算' }),
      expect.objectContaining({ id: 'wf-child-1', status: 'done', mode: 'continuable' }),
    ])

    // 6) 超过 12 个席位自动滑动裁剪，防投影状态膨胀
    for (let i = 0; i < 16; i += 1) {
      state = companySessionPulseDefinition.apply(state, {
        type: 'team/member',
        data: { member: { id: `tm-cap-${String(i)}`, name: 'coo', phase: 'active' } },
      })
      state = companySessionPulseDefinition.apply(state, {
        type: 'team/member',
        data: { member: { id: `tm-cap-${String(i)}`, name: 'coo', phase: 'completed' } },
      })
    }
    const cappedView = companySessionPulseDefinition.wire.view(state)
    expect(cappedView.seats?.length).toBe(12)
    expect(cappedView.seats?.[0]?.id).toBe('tm-cap-4')
    expect(cappedView.seats?.[11]?.id).toBe('tm-cap-15')
    expect(() => companySessionPulseDefinition.stateSchema.parse(state)).not.toThrow()
    expect(() => companySessionPulseDefinition.wire.viewSchema.parse(cappedView)).not.toThrow()
  })

  it('DSH 0.2.2：subagent/catalog v3 name→childId 映射把 started subagent <name> 归位到 UUID，且 subagent-settled 读 stopReason 正确消账归零', () => {
    const t0 = 1_733_500_000_000
    let state = companySessionPulseDefinition.init()

    // 1) CEO 调命名 VP 工具 vp_eng({ name: 'vp-eng-q3' }) -> catalog v3 先落盘 -> tool/result 返回 started subagent vp-eng-q3
    state = companySessionPulseDefinition.apply(state, {
      time: t0,
      type: 'tool/call',
      data: {
        callId: 'c-v3-eng',
        name: 'vp_eng',
        arguments: JSON.stringify({ name: 'vp-eng-q3', description: '架构与交付评估' }),
      },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 100,
      type: 'subagent/catalog',
      data: { version: 3, childId: 'sess-uuid-eng-1', childCreatedAt: t0 + 100, name: 'vp-eng-q3', mode: 'continuable', label: '架构与交付评估' },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 200,
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-v3-eng',
          isError: false,
          content: [{ type: 'text', text: 'started subagent vp-eng-q3' }],
        },
      },
    })

    const runningView = companySessionPulseDefinition.wire.view(state)
    expect(runningView.activeDelegations).toBe(1)
    expect(runningView.seats).toEqual([
      {
        id: 'sess-uuid-eng-1',
        childSessionId: 'sess-uuid-eng-1',
        roleId: 'vp-eng',
        label: '架构与交付评估',
        status: 'running',
        mode: 'continuable',
      },
    ])

    // 2) 子代理结算事件只携带 senderSessionId (UUID) 与 0.2.2 stopReason='refusal'（无旧 outcome 字段）
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 5_000,
      type: 'user/message',
      data: {
        source: {
          kind: 'subagent-settled',
          senderSessionId: 'sess-uuid-eng-1',
          stopReason: 'refusal',
          summary: 'policy stop',
        },
      },
    })

    const settledView = companySessionPulseDefinition.wire.view(state)
    expect(settledView.activeDelegations).toBe(0)
    expect(settledView.activeSince).toBeUndefined()
    expect(settledView.seats).toEqual([
      expect.objectContaining({
        id: 'sess-uuid-eng-1',
        childSessionId: 'sess-uuid-eng-1',
        status: 'failed',
        mode: 'continuable',
      }),
    ])
    // 3) 结构化 JSON `{ kind: 'activation', name }` 与 `mode: 'external'` 同样正确归位与解析
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 6_000,
      type: 'tool/call',
      data: { callId: 'c-v3-ext', name: 'subagent', arguments: JSON.stringify({ name: 'cfo-ext', description: '外部财务复核' }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 6_100,
      type: 'subagent/catalog',
      data: { version: 3, childId: 'sess-uuid-ext-2', childCreatedAt: t0 + 6_100, name: 'cfo-ext', mode: 'external', label: '外部财务复核' },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 6_200,
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-v3-ext',
          isError: false,
          content: [{ type: 'text', text: JSON.stringify({ kind: 'activation', name: 'cfo-ext' }) }],
        },
      },
    })
    const extView = companySessionPulseDefinition.wire.view(state)
    expect(extView.activeDelegations).toBe(1)
    expect(extView.seats?.find(s => s.id === 'sess-uuid-ext-2')).toEqual({
      id: 'sess-uuid-ext-2',
      childSessionId: 'sess-uuid-ext-2',
      roleId: 'cfo',
      label: '外部财务复核',
      status: 'running',
      mode: 'external',
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 6_500,
      type: 'user/message',
      data: { source: { kind: 'subagent-settled', senderSessionId: 'sess-uuid-ext-2', stopReason: 'completed' } },
    })

    // 4) depth >= 2 斜杠路径 `started subagent vp-eng/worker-a` 命中本地叶段 `catalogNames['worker-a']` 并正确归零
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 7_000,
      type: 'tool/call',
      data: { callId: 'c-v3-nested', name: 'subagent', arguments: JSON.stringify({ name: 'worker-a', description: '子层调研' }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 7_100,
      type: 'subagent/catalog',
      data: { version: 3, childId: 'sess-uuid-nested-3', childCreatedAt: t0 + 7_100, name: 'worker-a', mode: 'continuable', label: '子层调研' },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 7_200,
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-v3-nested',
          isError: false,
          content: [{ type: 'text', text: 'started subagent vp-eng/worker-a' }],
        },
      },
    })
    expect(companySessionPulseDefinition.wire.view(state).activeDelegations).toBe(1)
    expect(companySessionPulseDefinition.wire.view(state).seats?.find(s => s.id === 'sess-uuid-nested-3')).toMatchObject({
      id: 'sess-uuid-nested-3',
      childSessionId: 'sess-uuid-nested-3',
      status: 'running',
      mode: 'continuable',
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 7_500,
      type: 'user/message',
      data: { source: { kind: 'subagent-settled', senderSessionId: 'sess-uuid-nested-3', stopReason: 'completed' } },
    })
    state = companySessionPulseDefinition.apply(state, {
      time: t0 + 7_600,
      type: 'turn/end',
      data: { reason: { kind: 'error', error: { code: 'CONTENT_REFUSED' } } },
    })
    const finalView = companySessionPulseDefinition.wire.view(state)
    expect(finalView.activeDelegations).toBe(0)
    expect(finalView.lastTurnEnd).toBe('refusal')
    expect(finalView.seats?.find(s => s.id === 'sess-uuid-nested-3')?.status).toBe('done')
    expect(() => companySessionPulseDefinition.stateSchema.parse(state)).not.toThrow()
    expect(() => companySessionPulseDefinition.wire.viewSchema.parse(finalView)).not.toThrow()
  })
})

// 负例留证 2026-12-22：BUG-936 —— subagent_retry 的 depth-exceeded（attempts:0）是正常 JSON 不是 tool error，
// 旧 pulse 仍 delegationCount+1 并造 id=callId 的 done 假席位。
describe('BUG-936：subagent_retry 零尝试不得算委派', () => {
  it('BUG-936：depth-exceeded（attempts:0）后 delegationCount 不增、无 callId 假席位', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call',
      data: { callId: 'c-retry', name: 'subagent_retry' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-retry',
          isError: false,
          content: [{ type: 'text', text: JSON.stringify({
            attempts: 0, childIds: [], stopReason: 'depth-exceeded', exhausted: true, output: '', diagnostic: 'denied',
          }) }],
        },
      },
    })
    const view = companySessionPulseDefinition.wire.view(state)
    expect(view.delegationCount).toBe(0)
    expect(view.seats ?? []).toEqual([])
    expect(view.activeDelegations).toBe(0)
  })
})

describe('companySessionPulse malformed payload edges', () => {
  it('ignores bad ids/phases, reads validate/present args, and bounds motion call tracking', () => {
    let state = companySessionPulseDefinition.init()
    const apply = (event: Parameters<typeof companySessionPulseDefinition.apply>[1]): void => {
      state = companySessionPulseDefinition.apply(state, event)
    }

    apply({ type: 'tool/call', data: { name: 'ask_user_question', arguments: '{}' } })
    apply({ type: 'subagent/catalog', data: { name: 'orphan' } })
    apply({ type: 'team/member', data: { member: { id: 'm', name: 'vp-eng', phase: 'weird' } } })
    apply({ type: 'tool-workflow/run-start', data: {} })
    apply({ type: 'tool-workflow/run-start', data: { runId: 'wf-1' } })
    apply({ type: 'tool-workflow/run-start', data: { runId: 'wf-1' } })
    apply({ type: 'tool-workflow/run-end', data: { runId: 'wf-1' } })

    apply({
      type: 'tool/call',
      data: {
        callId: 'c-val',
        name: 'validate_deliverable',
        arguments: JSON.stringify({ path: '.dsh-company/deliverables/delta/final.md' }),
      },
    })
    apply({
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-val',
          isError: false,
          content: [{
            type: 'text',
            text: JSON.stringify({
              dir: '.dsh-company/deliverables/delta',
              metaPath: '.dsh-company/deliverables/delta/meta.md',
              deliverableSlug: 'epsilon',
            }),
          }],
        },
      },
    })
    apply({
      type: 'tool/call',
      data: {
        callId: 'c-pres',
        name: 'present',
        arguments: {
          files: [null, { path: '.dsh-company/deliverables/beta/final.md' }],
          path: '.dsh-company/deliverables/gamma/final.md',
        },
      },
    })
    apply({
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-pres',
          isError: false,
          content: [{ type: 'text', text: JSON.stringify({ ok: true }) }],
        },
      },
    })
    apply({
      type: 'tool/call',
      data: {
        callId: 'c-bad',
        name: 'write',
        arguments: JSON.stringify({ path: '.dsh-company/deliverables/bad-motion/drafts/a.md' }),
      },
    })
    apply({
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-bad',
          isError: false,
          content: [{ type: 'text', text: JSON.stringify({ ok: false }) }],
        },
      },
    })
    apply({ type: 'tool/result', data: { message: { toolCallId: 'unknown-call', isError: false } } })

    for (let i = 0; i < 70; i += 1) {
      apply({
        type: 'tool/call',
        data: {
          callId: `cap-${String(i)}`,
          name: 'write',
          arguments: JSON.stringify({ path: `.dsh-company/deliverables/cap-${String(i)}/drafts/a.md` }),
        },
      })
    }

    const view = companySessionPulseDefinition.wire.view(state)
    expect(view.activeDelegations).toBe(0)
    expect(view.motionSlugs).toContain('epsilon')
    expect(view.motionSlugs).toContain('gamma')
  })
})

// 负例留证 2026-12-22：BUG-980 / BUG-981 / BUG-982 —— attempts>=1 失败 retry 记 done、并发前台 wf 误升 bgwf、approval 去重/deny 与孤儿 workflowChildren。
describe('BUG-980 & BUG-981 & BUG-982：retry 失败终态、bgwf 隔离与 signoff 去重清理', () => {
  it('BUG-980：attempts=2 且 exhausted/stopReason=error 的 subagent_retry 记为 failed 而非 done', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call', data: { callId: 'c-r2', name: 'subagent_retry' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'c-r2', isError: false,
          content: [{ type: 'text', text: JSON.stringify({ attempts: 2, childIds: ['ch1'], stopReason: 'error', exhausted: true }) }],
        },
      },
    })
    expect(companySessionPulseDefinition.wire.view(state).seats?.find(s => s.id === 'c-r2')?.status).toBe('failed')
  })

  it('BUG-981：存在并发 bgCallIds 时无匹配 callId 的前台 workflow 不被升为 bgwf:* 且 turn/end 后清理', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call', data: { callId: 'c-bg', name: 'workflow', arguments: JSON.stringify({ run_in_background: true }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/run-start', data: { runId: 'r_fg', name: 'fg' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/agent-start', data: { runId: 'r_fg', childId: 'c1', seq: 1 },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'turn/end', data: { reason: { kind: 'completed' } },
    })
    expect(state.activeDelegationIds).toEqual([])
    expect(state.workflowChildren).toEqual([])
  })

  // 负例留证 2026-12-23：BUG-1003 & BUG-1018 —— 并发后台工作流在无 callId 的 run-start 下被 turn/end 清零；
  //   bgwf 活跃时吞掉独立 subagent/catalog 且 turn/end 只查 seat.id 忽略 childSessionId。
  it('BUG-1003：1 前台 + 1 后台（无 callId 的 run-start）且已确认 bg tool/result 时，turn/end 保留未结束工作流', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call', data: { callId: 'c-fg', name: 'workflow', arguments: JSON.stringify({}) },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call', data: { callId: 'c-bg', name: 'workflow', arguments: JSON.stringify({ run_in_background: true }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/run-start', data: { runId: 'r_fg', name: 'fg' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/run-start', data: { runId: 'r_bg', name: 'bg' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/agent-start', data: { runId: 'r_bg', childId: 'child-bg', seq: 1 },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'c-bg', content: [{ type: 'text', text: 'started in the background as job job-1' }] } },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/run-end', data: { runId: 'r_fg', stopReason: 'completed' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'turn/end', data: { reason: { kind: 'completed' } },
    })
    expect(state.activeDelegationIds).toContain('bgwf:r_bg')
    expect(state.workflowChildren.some(entry => entry.childId === 'child-bg')).toBe(true)
  })

  it('BUG-1018：bgwf 活跃时独立 subagent/catalog 正常计数；turn/end 同时查 seat.childSessionId 不误结案', () => {
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call', data: { callId: 'c-bg', name: 'workflow', arguments: JSON.stringify({ run_in_background: true }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/run-start', data: { runId: 'r_bg', name: 'bg' },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool-workflow/agent-start', data: { runId: 'r_bg', childId: 'child-bg', seq: 1 },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: { message: { toolCallId: 'c-bg', content: [{ type: 'text', text: 'started in the background as job job-1' }] } },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'subagent/catalog', data: { childId: 'solo-child', name: 'cfo', mode: 'continuable' },
    })
    expect(state.activeDelegationIds).toContain('child:solo-child')
    // Simulate a seat whose logical id differs from its childSessionId
    state = {
      ...state,
      seats: [...state.seats, { id: 'call-seat', childSessionId: 'child-bg', status: 'running', mode: 'continuable' }],
    }
    state = companySessionPulseDefinition.apply(state, {
      type: 'turn/end', data: { reason: { kind: 'completed' } },
    })
    expect(state.seats.find(seat => seat.id === 'call-seat')?.status).toBe('running')
  })

  it('BUG-982：重复 approval/asked 不虚增 signoffCount，denied 回退计数，普通 bash 拒绝不误减正式签核', () => {
    let state = companySessionPulseDefinition.init()
    const asked = { type: 'approval/asked', data: { id: 'a1', toolName: 'request_signoff' } }
    state = companySessionPulseDefinition.apply(state, asked)
    state = companySessionPulseDefinition.apply(state, asked)
    expect(companySessionPulseDefinition.wire.view(state).signoffCount).toBe(1)
    // 普通审批拒绝不得影响正式签核计数
    state = companySessionPulseDefinition.apply(state, { type: 'approval/asked', data: { id: 'a-bash', toolName: 'bash' } })
    state = companySessionPulseDefinition.apply(state, { type: 'approval/decided', data: { id: 'a-bash', outcome: 'rejected' } })
    expect(companySessionPulseDefinition.wire.view(state).signoffCount).toBe(1)
    state = companySessionPulseDefinition.apply(state, { type: 'approval/decided', data: { id: 'a1', outcome: 'unavailable' } })
    expect(companySessionPulseDefinition.wire.view(state).signoffCount).toBe(0)
  })

  it('UX-14 & UX-09：绑定成功动议 slug、拒绝失败调用污染、deliverables/presented 重置并追踪交付后新增失败', async () => {
    const { parseCompanySessionPulse } = await import('../../../packages/company-pack/src/lib/company/session-pulse.ts')
    let state = companySessionPulseDefinition.init()
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call', data: { callId: 'm-init', name: 'init_motion', arguments: JSON.stringify({ slug: '2026-12-30-alpha' }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result', data: { message: { toolCallId: 'm-init', isError: false } },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call', data: { callId: 'm-bad', name: 'write', arguments: JSON.stringify({ path: '.dsh-company/deliverables/bad-motion/drafts/a.md' }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result', data: { message: { toolCallId: 'm-bad', isError: true } },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call', data: { callId: 'm-write', name: 'write', arguments: JSON.stringify({ path: '.dsh-company/deliverables/beta/drafts/mrd.md' }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result', data: { message: { toolCallId: 'm-write', isError: false } },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/call', data: { callId: 'm-sign', name: 'request_signoff', arguments: JSON.stringify({ slug: 'gamma' }) },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'm-sign',
          isError: false,
          content: [{ type: 'text', text: JSON.stringify({ ok: true, deliverableSlug: 'gamma' }) }],
        },
      },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'deliverables/presented', data: { files: [{ path: '.dsh-company/deliverables/beta/final.md' }] },
    })
    // Pre-delivery failed seat cleared on deliverables/presented; post-delivery failure increments count
    state = {
      ...state,
      seats: [
        ...state.seats,
        { id: 'pre-fail', roleId: 'cfo', status: 'failed', mode: 'one-shot' },
      ],
    }
    state = companySessionPulseDefinition.apply(state, {
      type: 'deliverables/presented', data: { files: [{ path: '.dsh-company/deliverables/beta/final.md' }] },
    })
    const afterPresent = companySessionPulseDefinition.wire.view(state)
    expect(afterPresent.motionSlugs).toEqual(expect.arrayContaining(['alpha', 'beta', 'gamma']))
    expect(afterPresent.motionSlugs).not.toContain('bad-motion')
    expect(afterPresent.activeMotionSlug).toBe('beta')
    expect(afterPresent.presentedAtRevision).toBe(afterPresent.revision)
    expect(afterPresent.postDeliveryFailedCount ?? 0).toBe(0)

    state = companySessionPulseDefinition.apply(state, {
      type: 'team/member', data: { member: { id: 'post-fail', name: 'vp-eng', phase: 'active' } },
    })
    state = companySessionPulseDefinition.apply(state, {
      type: 'team/member', data: { member: { id: 'post-fail', name: 'vp-eng', phase: 'failed' } },
    })
    const afterPostFail = companySessionPulseDefinition.wire.view(state)
    expect(afterPostFail.postDeliveryFailedCount).toBe(1)
    expect(parseCompanySessionPulse(afterPostFail)).toMatchObject({
      activeMotionSlug: 'beta',
      presentedAtRevision: afterPresent.presentedAtRevision,
      postDeliveryFailedCount: 1,
    })
    expect(parseCompanySessionPulse({ activeMotionSlug: '' })).toBeUndefined()
    expect(parseCompanySessionPulse({ motionSlugs: ['ok', ''] })).toBeUndefined()
    expect(parseCompanySessionPulse({ motionSlugs: 'not-an-array' })).toBeUndefined()
    expect(parseCompanySessionPulse({ presentedAtRevision: -1 })).toBeUndefined()
    expect(parseCompanySessionPulse({ postDeliveryFailedCount: -1 })).toBeUndefined()
  })
})

describe('parseCompanySessionPulse seat snapshot validation', () => {
  it('accepts a complete seat snapshot and rejects malformed seat fields', async () => {
    const { parseCompanySessionPulse } = await import('../../../packages/company-pack/src/lib/company/session-pulse.ts')
    const seat = { id: 'seat-1', status: 'running', mode: 'continuable', roleId: 'cfo', label: 'CFO', childSessionId: 'child-1' }
    expect(parseCompanySessionPulse({ seats: [seat] })).toEqual({ seats: [seat] })
    expect(parseCompanySessionPulse({ seats: [null] })).toBeUndefined()
    expect(parseCompanySessionPulse({ seats: [{}] })).toBeUndefined()
    expect(parseCompanySessionPulse({ seats: [{ ...seat, status: 'unknown' }] })).toBeUndefined()
    expect(parseCompanySessionPulse({ seats: [{ ...seat, mode: 'unknown-mode' }] })).toBeUndefined()
    expect(parseCompanySessionPulse({ seats: [{ ...seat, roleId: 1 }] })).toBeUndefined()
    expect(parseCompanySessionPulse({ seats: [{ ...seat, label: 1 }] })).toBeUndefined()
    expect(parseCompanySessionPulse({ seats: [{ ...seat, childSessionId: 1 }] })).toBeUndefined()
    expect(parseCompanySessionPulse({ seats: 'not-an-array' })).toBeUndefined()
  })

  it('rejects invalid pulse number and string fields', async () => {
    const { parseCompanySessionPulse } = await import('../../../packages/company-pack/src/lib/company/session-pulse.ts')
    expect(parseCompanySessionPulse({ pendingSignoffs: -1 })).toBeUndefined()
    expect(parseCompanySessionPulse({ activeDelegations: 1.5 })).toBeUndefined()
    expect(parseCompanySessionPulse({ delegationCount: -1 })).toBeUndefined()
    expect(parseCompanySessionPulse({ signoffCount: -1 })).toBeUndefined()
    expect(parseCompanySessionPulse({ presentedCount: -1 })).toBeUndefined()
    expect(parseCompanySessionPulse({ lastTurnEnd: 42 })).toBeUndefined()
    expect(parseCompanySessionPulse({ activeSince: 0 })).toBeUndefined()
  })
})
