// 负例留证 2026-11-13：配对改回 `.at(-1)` ⇒ 同名并发 r1 拿 c2/jobB（BUG-126）；FIFO 即绿。
/**
 * host 半 `workflow_runs` spec（BUG-044 修复的 keyless 锚点）。
 *
 * 证明什么：父会话自己的 durable `tool-workflow/*` 事件 + 工具回执能被折叠成
 *   completed/cancelled/running/lost 四态与 children；`lost` = 无 run-end 且 job 注册表不认识。
 * 不证明：真实装配里模型会不会用它（那是 C7 探针）；原 job 结果可恢复（明确不恢复）。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { createWorkflowRunsTool, registerWorkflowRuns, workflowRunRows } from '../../../packages/company-pack/src/host/delegation/workflow-runs.ts'
import { Context, createRealAgentHarness, emitAgentCreated } from '../../support/cordis-agent-harness.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'

type WorkflowEventInput = Parameters<typeof workflowRunRows>[0][number]
interface WorkflowToolExecArg {
  readonly agent?: { readonly session: { readonly id: string; readonly ownEvents: () => WorkflowEventInput[] } }
  readonly signal: AbortSignal
}
interface ToolDefinition {
  readonly name: string
  readonly description: string
  execute(args: Record<string, never>, exec: WorkflowToolExecArg): Promise<unknown>
  readonly output?: { readonly render: (args: unknown, value: unknown) => Array<{ type: string; text: string }> }
}
const emptyArgs: Record<string, never> = {}

const runStart = (seq: number, runId: string, name: string) => ({ type: 'tool-workflow/run-start', seq, data: { runId, name } })
const agentStart = (seq: number, runId: string, label: string, childId: string) => ({
  type: 'tool-workflow/agent-start', seq, data: { runId, seq: 1, label, childId },
})
const runEnd = (seq: number, runId: string, stopReason: string) => ({ type: 'tool-workflow/run-end', seq, data: { runId, stopReason } })
const call = (seq: number, callId: string, name: string, background: boolean) => ({
  type: 'tool/call',
  seq,
  data: {
    callId,
    name: 'workflow',
    arguments: JSON.stringify({
      meta: { name },
      script: 'return 1',
      ...background ? { run_in_background: true } : {},
    }),
  },
})
const result = (seq: number, callId: string, text: string) => ({
  type: 'tool/result',
  seq,
  data: { message: { toolCallId: callId, content: [{ type: 'text', text }] } },
})
const backgroundText = (name: string, jobId: string) => `workflow "${name}" started in the background as job ${jobId}. Its return value arrives with the completion notice; check on it with job_output, stop it with job_kill.`
const foregroundText = (name: string, agents: number) => `workflow "${name}" completed (${agents} agents).\nReturn value:\n{}`

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

function harness(events: WorkflowEventInput[], jobs?: object) {
  const tools = new Map<string, ToolDefinition>()
  const ctx = new Context()
  if (jobs !== undefined) provideTypedService(ctx, 'jobs', jobs)
  disposers.push(() => ctx.fiber.dispose())
  const raw = createWorkflowRunsTool(ctx) as ToolDefinition
  tools.set(raw.name, raw)
  return { tools, agent: { session: { id: 'parent', ownEvents: () => events } } }
}

/** 真 Cordis `Context` 装配形状：只有工具面里有 workflow 的 Agent 才拿到 workflow_runs。 */
async function installHarness(hasWorkflow: boolean) {
  const host = new Context()
  const agentHarness = createRealAgentHarness({
    fixedTools: hasWorkflow ? ['workflow'] : [],
  })
  disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
  registerWorkflowRuns(host)
  emitAgentCreated(host, agentHarness.agent)
  await new Promise((resolve) => { setImmediate(resolve) })
  return agentHarness.tools
}

describe('workflow run durable view', () => {
  it('marks a background run with no run-end and an unknown job as lost, with children', () => {
    const rows = workflowRunRows([
      call(0, 'c1', 'audit', true),
      runStart(1, 'r1', 'audit'),
      agentStart(2, 'r1', 'm01', 'child-1'),
      result(3, 'c1', backgroundText('audit', 'workflow-abc')),
    ])
    expect(rows).toEqual([{
      runId: 'r1',
      name: 'audit',
      background: true,
      jobId: 'workflow-abc',
      status: 'lost',
      children: [{ label: 'm01', childId: 'child-1' }],
    }])
  })

  it('reports running when the live job registry still owns the job', () => {
    const rows = workflowRunRows([
      call(0, 'c1', 'audit', true),
      runStart(1, 'r1', 'audit'),
      result(2, 'c1', backgroundText('audit', 'workflow-abc')),
    ], jobId => jobId === 'workflow-abc')
    expect(rows[0]?.status).toBe('running')
  })

  it('reports the recorded end for completed and cancelled runs (foreground or background)', () => {
    const completed = workflowRunRows([
      call(0, 'c1', 'audit', false),
      runStart(1, 'r1', 'audit'),
      runEnd(2, 'r1', 'completed'),
      result(3, 'c1', foregroundText('audit', 2)),
    ])
    expect(completed[0]).toMatchObject({ status: 'completed', background: false })
    expect(completed[0]?.jobId).toBeUndefined()

    const cancelled = workflowRunRows([
      call(0, 'c2', 'audit', true),
      runStart(1, 'r2', 'audit'),
      runEnd(2, 'r2', 'cancelled'),
      result(3, 'c2', backgroundText('audit', 'workflow-def')),
    ])
    expect(cancelled[0]).toMatchObject({ status: 'cancelled', background: true })
  })

  it('pairs repeated run names in order and never invents a run', () => {
    const rows = workflowRunRows([
      call(0, 'c1', 'audit', true),
      runStart(1, 'r1', 'audit'),
      result(2, 'c1', backgroundText('audit', 'workflow-1')),
      call(3, 'c2', 'audit', false),
      runStart(4, 'r2', 'audit'),
      runEnd(5, 'r2', 'completed'),
      result(6, 'c2', foregroundText('audit', 1)),
      runStart(7, 'r3', 'orphan'),
    ])
    expect(rows).toHaveLength(3)
    expect(rows.map(row => [row.runId, row.status])).toEqual([
      ['r1', 'lost'],
      ['r2', 'completed'],
      ['r3', 'lost'],
    ])
  })

  it('builds workflow_runs and reads the calling session own events', async () => {
    const events = [
      call(0, 'c1', 'audit', true),
      runStart(1, 'r1', 'audit'),
      result(2, 'c1', backgroundText('audit', 'workflow-abc')),
    ]
    const { tools, agent } = harness(events, { list: () => [] })
    const tool = tools.get('workflow_runs')
    expect(tool).toBeDefined()
    expect(tool?.description).toContain('lost')
    const output = await tool?.execute(emptyArgs, { agent, signal: new AbortController().signal }) as {
      runs: Array<{ runId: string; status: string }>
    }
    expect(output.runs).toEqual([expect.objectContaining({ runId: 'r1', status: 'lost' })])
  })

  it('per-agent install: only a scope with the workflow tool gets workflow_runs', async () => {
    expect((await installHarness(true)).has('workflow_runs')).toBe(true)
    expect((await installHarness(false)).has('workflow_runs')).toBe(false)
  })

  it('treats a missing job registry as unknown, not as running', () => {
    const { tools, agent } = harness([
      call(0, 'c1', 'audit', true),
      runStart(1, 'r1', 'audit'),
      result(2, 'c1', backgroundText('audit', 'workflow-abc')),
    ])
    const tool = tools.get('workflow_runs')
    return expect(tool?.execute(emptyArgs, { agent, signal: new AbortController().signal }))
      .resolves.toEqual({ runs: [expect.objectContaining({ status: 'lost' })] })
  })

  it('run-start 之前的失败调用不占用下一次 run：jobId/background/running 归真 run', () => {
    const rows = workflowRunRows([
      call(0, 'c1', 'audit', true),
      result(1, 'c1', 'Error: Workflow script failed validation'),
      call(2, 'c2', 'audit', true),
      runStart(3, 'r2', 'audit'),
      result(4, 'c2', backgroundText('audit', 'workflow-real')),
    ], jobId => jobId === 'workflow-real')
    expect(rows).toEqual([{
      runId: 'r2',
      name: 'audit',
      background: true,
      jobId: 'workflow-real',
      status: 'running',
      children: [],
    }])
  })

  it('只有失败调用、没有 run-start → 不产生 run 行', () => {
    const rows = workflowRunRows([
      call(0, 'c1', 'audit', true),
      result(1, 'c1', 'Error: Workflow script failed validation'),
      call(2, 'c2', 'audit', true),
      result(3, 'c2', 'Error: Workflow script failed validation'),
    ])
    expect(rows).toEqual([])
  })

  it('同名并发 background：按 start 顺序 FIFO 配对，不互换 jobId（BUG-126）', () => {
    const rows = workflowRunRows([
      call(1, 'c1', 'same', true),
      call(2, 'c2', 'same', true),
      runStart(3, 'r1', 'same'),
      runStart(4, 'r2', 'same'),
      result(5, 'c2', backgroundText('same', 'jobB')),
      result(6, 'c1', backgroundText('same', 'jobA')),
    ])
    expect(rows.map(row => [row.runId, row.jobId])).toEqual([['r1', 'jobA'], ['r2', 'jobB']])
  })

  it('hasWorkflowTool fallback/throw、jobs.list 异常降级与 output.render 序列化完整覆盖', async () => {
    const events = [
      call(0, 'c1', 'audit', true),
      runStart(1, 'r1', 'audit'),
      result(2, 'c1', backgroundText('audit', 'workflow-live')),
    ]
    const okHarness = harness(events, { list: () => [{ id: 'workflow-live' }] })
    const tool = okHarness.tools.get('workflow_runs')!
    const liveOut = await tool.execute(emptyArgs, { agent: okHarness.agent, signal: new AbortController().signal })
    expect(liveOut).toEqual({ runs: [expect.objectContaining({ runId: 'r1', status: 'running' })] })
    expect(tool.output?.render({}, liveOut)[0]?.text).toContain('"status": "running"')

    // jobs.list throws => degrades to lost instead of crashing
    const throwingJobs = harness(events, { list: () => { throw new Error('jobs unavailable') } })
    const degraded = await throwingJobs.tools.get('workflow_runs')?.execute(
      emptyArgs,
      { agent: throwingJobs.agent, signal: new AbortController().signal },
    )
    expect(degraded).toEqual({ runs: [expect.objectContaining({ runId: 'r1', status: 'lost' })] })
    await expect(
      throwingJobs.tools.get('workflow_runs')?.execute(emptyArgs, { signal: new AbortController().signal }),
    ).rejects.toThrow(/calling agent/)

    // hasWorkflowTool fallback when scopeOf(scope) throws on non-Cordis stub scope
    const registered: string[] = []
    const listeners = new Map<string, ((payload: unknown) => void)[]>()
    const stubHost: Parameters<typeof registerWorkflowRuns>[0] = Object.assign(new Context(), {
      get: () => undefined,
      on: (name: string, fn: (payload: unknown) => void) => {
        listeners.set(name, [...(listeners.get(name) ?? []), fn])
        return () => {}
      },
    })
    registerWorkflowRuns(stubHost)
    for (const fn of listeners.get('agent/created') ?? []) {
      fn({
        agent: {
          ctx: {
            inject: (_deps: readonly string[], cb: (s: unknown) => void) => {
              let calls = 0
              const tools = {
                get: () => {
                  calls += 1
                  if (calls === 1) throw new Error('scoped lookup unsupported')
                  return { name: 'workflow' }
                },
                register: (def: { name: string }) => { registered.push(def.name); return () => {} },
              }
              cb({ get: (n: string) => n === 'tools' ? tools : undefined, effect: (f: () => () => void) => f() })
              return { dispose: async () => {} }
            },
          },
        },
      })
      fn({
        agent: {
          ctx: {
            inject: (_deps: readonly string[], cb: (s: unknown) => void) => {
              const tools = {
                get: () => { throw new Error('both lookups fail') },
                register: (def: { name: string }) => { registered.push(def.name); return () => {} },
              }
              cb({ get: (n: string) => n === 'tools' ? tools : undefined, effect: (f: () => () => void) => f() })
              return { dispose: async () => {} }
            },
          },
        },
      })
    }
    expect(registered).toEqual(['workflow_runs'])
  })

  it('tolerates missing optional event fields, object arguments, malformed JSON, and missing toolCallId', () => {
    const rows = workflowRunRows([
      { type: 'tool/call', data: { callId: 'c-bad', arguments: '{not-json' } },
      { type: 'tool/call', data: { callId: 'c-obj', arguments: { meta: { name: 'ops' }, script: 'return 1' } } },
      { type: 'tool/result', data: { message: { content: [{ type: 'text' }] } } },
      { type: 'tool-workflow/run-start', data: { runId: 'r-opt' } },
      { type: 'tool-workflow/agent-start', data: { runId: 'r-opt', childId: 'ch-1' } },
      { type: 'tool-workflow/run-end', data: { runId: 'r-opt' } },
    ])
    expect(rows).toEqual([{
      runId: 'r-opt',
      name: '',
      background: false,
      status: 'error',
      children: [{ label: '', childId: 'ch-1' }],
    }])
  })

  it('覆盖 source.callId 配对、arguments 为 undefined、无 run-end 显式 callId 与孤立 run-start 非枚举终态', () => {
    const rows = workflowRunRows([
      { type: 'tool/call', data: { name: 'workflow', callId: 'c-src', arguments: { meta: { name: 'via-source' }, script: '1' } } },
      { type: 'tool/call', data: { name: 'workflow', callId: 'c-empty' } },
      { type: 'tool-workflow/run-start', data: { runId: 'r-src', name: 'via-source', source: { callId: 'c-src' } } },
      { type: 'tool-workflow/run-end', data: { runId: 'r-src', stopReason: 'timeout' } },
      { type: 'tool-workflow/run-start', data: { runId: 'r-orphan-lost', name: 'orphan-lost' } },
      { type: 'tool-workflow/run-start', data: { runId: 'r-orphan-done', name: 'orphan-done' } },
      { type: 'tool-workflow/run-end', data: { runId: 'r-orphan-done', stopReason: 'completed' } },
      { type: 'tool-workflow/run-start', data: { runId: 'r-orphan-timeout', name: 'orphan-timeout' } },
      { type: 'tool-workflow/run-end', data: { runId: 'r-orphan-timeout', stopReason: 'max-tokens' } },
      { type: 'tool/call', data: { name: 'workflow', callId: 'c-non-bg', arguments: JSON.stringify({ meta: { name: 'fg' }, script: '1' }) } },
      { type: 'tool-workflow/run-start', data: { runId: 'r-fg', name: 'fg', callId: 'c-non-bg' } },
      { type: 'tool/result', data: { message: { toolCallId: 'c-non-bg', content: [{ type: 'text', text: 'workflow "fg" completed' }] } } },
      { type: 'tool-workflow/run-end', data: { runId: 'r-fg', stopReason: 'completed' } },
      { type: 'tool/call', data: { name: 'workflow', callId: 'c-miss', arguments: JSON.stringify({ meta: { name: 'miss' }, script: '1' }) } },
      { type: 'tool-workflow/run-start', data: { runId: 'r-miss', name: 'miss', callId: 'c-unknown' } },
      { type: 'tool/call', data: { name: 'workflow', callId: 'c-no-res', arguments: JSON.stringify({ meta: { name: 'no-res' }, script: '1' }) } },
      { type: 'tool-workflow/run-start', data: { runId: 'r-no-res', name: 'no-res' } },
      { type: 'tool/result', data: { message: { toolCallId: 'c-no-res', content: [{ type: 'text', text: 'plain' }] } } },
      { type: 'tool/result', data: { message: { toolCallId: 'c-bad-content' } } },
    ])
    const byId = new Map(rows.map(r => [r.runId, r.status]))
    expect(byId.get('r-src')).toBe('failed')
    expect(byId.get('r-orphan-lost')).toBe('lost')
    expect(byId.get('r-orphan-done')).toBe('completed')
    expect(byId.get('r-orphan-timeout')).toBe('failed')
    expect(byId.get('r-fg')).toBe('completed')
    expect(byId.get('r-miss')).toBe('lost')
    expect(byId.get('r-no-res')).toBe('lost')
  })
})

// 负例留证 2026-12-22：BUG-983 —— workflowRunRows 未校验 name===workflow、回退失败前置调用且将 aborted 报 lost。
describe('BUG-983：workflowRunRows 工具名过滤、移除失败回退与 aborted 终态', () => {
  it('BUG-983：非 workflow 工具不被配对；aborted 正确映射终态；失败前置 call 不被抢配', () => {
    const rows = workflowRunRows([
      { type: 'tool/call', seq: 0, data: { callId: 'c-write', name: 'write', arguments: { script: 'x', meta: { name: 'wf' } } } },
      { type: 'tool/call', seq: 1, data: { callId: 'c-fail', name: 'workflow', arguments: { script: 'bad', meta: { name: 'wf' } } } },
      { type: 'tool/result', seq: 2, data: { message: { toolCallId: 'c-fail', content: [{ type: 'text', text: 'Error: syntax error' }] } } },
      { type: 'tool-workflow/run-start', seq: 3, data: { runId: 'r1', name: 'wf' } },
      { type: 'tool-workflow/run-end', seq: 4, data: { runId: 'r1', stopReason: 'aborted' } },
    ])
    expect(rows).toEqual([{
      runId: 'r1',
      name: 'wf',
      background: false,
      status: 'aborted',
      children: [],
    }])
  })
})

// 负例留证 2026-12-23：BUG-1021 —— 显式 start.callId 未命中时回退 eligible[0] 串用旧 call；run-end 为 timeout 误报 lost。
describe('BUG-1021：显式 callId 禁回退与非枚举终态不误报 lost', () => {
  it('BUG-1021：显式 callId 未命中时不盗用更早同名 call 的 background/jobId；timeout 终态不报 lost', () => {
    const rows = workflowRunRows([
      { type: 'tool/call', seq: 0, data: { callId: 'c-old', name: 'workflow', arguments: { script: 'x', meta: { name: 'wf' }, run_in_background: true } } },
      { type: 'tool/result', seq: 1, data: { message: { toolCallId: 'c-old', content: [{ type: 'text', text: 'started in the background as job job-old' }] } } },
      { type: 'tool-workflow/run-start', seq: 2, data: { runId: 'r-new', name: 'wf', callId: 'c-missing' } },
      { type: 'tool-workflow/run-end', seq: 3, data: { runId: 'r-new', stopReason: 'timeout' } },
    ])
    const row = rows.find(item => item.runId === 'r-new')
    expect(row).toBeDefined()
    expect(row?.jobId).toBeUndefined()
    expect(row?.background).toBe(false)
    expect(row?.status).not.toBe('lost')
  })
})
