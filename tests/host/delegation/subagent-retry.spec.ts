/**
 * `subagent_retry` host 工具的 keyless 行为：按调用者 preset 的**行级深度预算**放行（BUG-045）、
 * 有界重试分类、越界可见拒绝、start 失败不炸。
 *
 * 预算来源唯一 = `SUBAGENT_RETRY_SURFACE`（pack 运行时表；与模型 `retrySurface()` 由
 * `tests/presets/delegation-retry.spec.ts` 钉同源）。这里只证 host 真的按表执行，不重抄一份预算。
 */
// 负例留证 2026-11-09：把 `SUBAGENT_RETRY_SURFACE.presets.cmo` 从 2 改回 3 ⇒「CMO 在 depth 2 拒绝」
// 与「运行时 subagentDepth 取大」两条红（child 被起了，`expected [...] to have a length of 0 but got 1`）；
// 还原 ⇒ 22 passed。BUG-045
// 负例留证 2026-11-10：把 `abortable(activation.result, exec.signal)` 改回裸 `await activation.result`
// ⇒「abort parent signal」用例在 1s 守卫上红（hung）；还原 ⇒ 绿。BUG-053
// 负例留证 2026-11-23：把 startActivation abort catch 的 attempts 改回 0 ⇒ BUG-344 第 2 次尝试在 startActivation 被取消仍返 attempts: 0 用例红；还原 ⇒ 绿。BUG-344
import { afterEach, describe, expect, it } from 'vitest'
import { registerSubagentRetry } from '../../../packages/company-pack/src/host/delegation/subagent-retry.ts'
import { SUBAGENT_RETRY_SURFACE } from '../../../packages/company-pack/src/lib/delegation/retry-policy.ts'
import { Context, createRealAgentHarness, emitAgentCreated } from '../../support/cordis-agent-harness.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

interface FakeResult {
  output: Array<{ type: 'text'; text: string }>
  stopReason: string
}

interface Harness {
  readonly tool: { execute: (args: unknown, exec: unknown) => Promise<Record<string, unknown>> } | undefined
  readonly calls: Array<{ label: string; agentPreset: string; maxDepth: number; prompt: string }>
  readonly interrupts: Array<{ childId: string; authority: unknown }>
}

interface HarnessOptions {
  /** 调用者 preset（决定预算与是否注册）。 */
  readonly preset: string
  /** 调用者 durable header 里的 delegationDepth；缺省 = 根会话 0。 */
  readonly depth?: number
  /** 运行时 `AgentOptions.subagentDepth`（与 header 取大，模拟引擎口径）。 */
  readonly runtimeDepth?: number
  readonly results: Array<FakeResult | Error>
  /** 模拟永不 resolve 的 activation.result（取消探针）。 */
  readonly neverResolve?: boolean
  /** 指定第几次 startActivation 调用永不 resolve（模拟启动阶段取消）。 */
  readonly hangStartOnAttempt?: number
  readonly startFactory?: () => Promise<{ childId: string; result: Promise<FakeResult> }>
  /** 公司语言选择器（BUG-715：诊断随语言）。 */
  readonly language?: { readonly text: (zh: string, en: string) => string }
}

async function harness(options: HarnessOptions): Promise<Harness> {
  const calls: Harness['calls'] = []
  const interrupts: Harness['interrupts'] = []
  const host = new Context()
  const subagents = {
    startActivation: async (spec: { label: string; agentPreset: string; maxDepth: number; prompt: Array<{ text: string }> }) => {
      calls.push({
        label: spec.label,
        agentPreset: spec.agentPreset,
        maxDepth: spec.maxDepth,
        prompt: spec.prompt[0]?.text ?? '',
      })
      if (options.hangStartOnAttempt === calls.length) {
        return await new Promise<never>(() => {})
      }
      if (options.startFactory !== undefined) {
        return await options.startFactory()
      }
      if (options.neverResolve === true) {
        return { childId: `child-${String(calls.length)}`, result: new Promise<never>(() => {}) }
      }
      const next = options.results.shift()
      if (next === undefined) throw new Error('no fake result left')
      if (next instanceof Error) throw next
      return { childId: `child-${String(calls.length)}`, result: Promise.resolve(next) }
    },
    interrupt: (childId: string, authority: unknown) => { interrupts.push({ childId, authority }) },
  }
  host.provide('subagents', subagents as never)
  const agentHarness = createRealAgentHarness({
    preset: options.preset,
    delegationDepth: options.depth ?? 0,
    ...(options.runtimeDepth === undefined ? {} : { runtimeDepth: options.runtimeDepth }),
  })
  disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())

  registerSubagentRetry(host, {
    surface: SUBAGENT_RETRY_SURFACE,
    ...(options.language === undefined ? {} : { language: options.language }),
  })
  await new Promise((resolve) => { setImmediate(resolve) })
  emitAgentCreated(host, agentHarness.agent)
  await new Promise((resolve) => { setImmediate(resolve) })
  const tool = agentHarness.tools.get('subagent_retry') as Harness['tool']
  return { tool, calls, interrupts }
}

const completed = (text: string): FakeResult => ({ output: [{ type: 'text', text }], stopReason: 'completed' })
const failure = (stopReason: string): FakeResult => ({ output: [], stopReason })

const run = async (h: Harness, idempotent = true, signal = new AbortController().signal) => {
  if (h.tool === undefined) throw new Error('tool not registered')
  return h.tool.execute(
    { prompt: 'do one thing', description: 'probe', idempotent },
    { agent: {}, signal },
  )
}

describe('subagent_retry：注册面与深度预算（BUG-045）', () => {
  it('按调用者 preset 注册：有 generic subagent 行的 full role 有工具，CEO/worker 没有', async () => {
    for (const preset of ['vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo']) {
      expect((await harness({ preset, results: [completed('ok')] })).tool, `${preset} 应注册`).toBeDefined()
    }
    for (const preset of ['ceo', 'worker', 'worker-orchestrator', 'worker-researcher']) {
      expect((await harness({ preset, results: [completed('ok')] })).tool, `${preset} 不该注册`).toBeUndefined()
    }
  })

  it('CMO 在 depth 2 调用 → 预算 2，拒绝起 child（不静默绕过行级 maxDepth）', async () => {
    const h = await harness({ preset: 'cmo', depth: 2, results: [completed('should not run')] })
    const result = await run(h)
    expect(h.calls).toHaveLength(0)
    expect(result).toMatchObject({ attempts: 0, childIds: [], stopReason: 'depth-exceeded', exhausted: true })
    expect(String(result.diagnostic)).toContain('cmo')
    expect(String(result.diagnostic)).toContain('2')
  })

  it('vp-sales 在 depth 2 调用 → 同款拒绝（预算 2，child 会是 3）', async () => {
    const h = await harness({ preset: 'vp-sales', depth: 2, results: [completed('should not run')] })
    const result = await run(h)
    expect(h.calls).toHaveLength(0)
    expect(result.stopReason).toBe('depth-exceeded')
  })

  it('vp-eng 长链仍放行：depth 2 → child depth 3，maxDepth 3', async () => {
    const h = await harness({ preset: 'vp-eng', depth: 2, results: [completed('long chain ok')] })
    const result = await run(h)
    expect(result).toMatchObject({ attempts: 1, stopReason: 'completed' })
    expect(h.calls[0]).toMatchObject({ agentPreset: 'worker', maxDepth: 3 })
  })

  it('vp-eng 到 depth 3 也拒绝（child 会是 4 > 3）', async () => {
    const h = await harness({ preset: 'vp-eng', depth: 3, results: [completed('should not run')] })
    const result = await run(h)
    expect(h.calls).toHaveLength(0)
    expect(result.stopReason).toBe('depth-exceeded')
  })

  it('运行时 subagentDepth 与 header 取大（引擎口径），不放宽也不收紧', async () => {
    const h = await harness({ preset: 'cmo', depth: 0, runtimeDepth: 2, results: [completed('should not run')] })
    const result = await run(h)
    expect(h.calls).toHaveLength(0)
    expect(result.stopReason).toBe('depth-exceeded')
  })

  it('每个 preset 的 host maxDepth 与运行时表一致', async () => {
    for (const [preset, maxDepth] of Object.entries(SUBAGENT_RETRY_SURFACE.presets)) {
      const h = await harness({ preset, depth: 0, results: [completed('ok')] })
      await run(h)
      expect(h.calls[0], preset).toMatchObject({ maxDepth })
    }
  })
})

describe('subagent_retry：重试分类（既有语义不回归）', () => {
  it('completed → attempts 1', async () => {
    const h = await harness({ preset: 'vp-eng', results: [completed('ok')] })
    const result = await run(h)
    expect(result).toMatchObject({ attempts: 1, childIds: ['child-1'], stopReason: 'completed', exhausted: false, output: 'ok' })
    expect(h.calls[0]).toMatchObject({ agentPreset: 'worker', maxDepth: 3, prompt: 'do one thing' })
  })

  it('error 第一次失败 → 幂等再派一次 → completed；childIds 记录两次', async () => {
    const h = await harness({ preset: 'vp-eng', results: [failure('error'), completed('retry ok')] })
    const result = await run(h, true)
    expect(result).toMatchObject({ attempts: 2, stopReason: 'completed', exhausted: false, output: 'retry ok' })
    expect(result.childIds).toEqual(['child-1', 'child-2'])
    expect(h.calls).toHaveLength(2)
  })

  it('error 两次 → exhausted，不第三次', async () => {
    const h = await harness({ preset: 'vp-eng', results: [failure('error'), failure('error')] })
    const result = await run(h, true)
    expect(result).toMatchObject({ attempts: 2, stopReason: 'error', exhausted: true })
    expect(h.calls).toHaveLength(2)
  })

  it('refusal / aborted / max-tokens 不自动重试', async () => {
    for (const stopReason of ['refusal', 'aborted', 'max-tokens']) {
      const h = await harness({ preset: 'vp-eng', results: [failure(stopReason), completed('should not run')] })
      const result = await run(h, true)
      expect(result).toMatchObject({ attempts: 1, stopReason, exhausted: false })
      expect(h.calls).toHaveLength(1)
    }
  })

  it('非幂等不重试', async () => {
    const h = await harness({ preset: 'vp-eng', results: [failure('error'), completed('should not run')] })
    const result = await run(h, false)
    expect(result).toMatchObject({ attempts: 1, stopReason: 'error', exhausted: false })
    expect(h.calls).toHaveLength(1)
  })

  it('startActivation 抛错 → 不重试、带 diagnostic、不炸（未建 child 时 attempts = 0）', async () => {
    const h = await harness({ preset: 'vp-eng', results: [new Error('spawn unavailable')] })
    const result = await run(h, true)
    expect(result).toMatchObject({ attempts: 0, childIds: [], stopReason: 'error', exhausted: false, output: '', diagnostic: 'spawn unavailable' })
    expect(h.calls).toHaveLength(1)
  })
})

describe('subagent_retry：取消收敛（BUG-053）', () => {
  it('parent signal abort：interrupt child 并返回 aborted，不悬挂', async () => {
    const h = await harness({ preset: 'vp-eng', neverResolve: true, results: [] })
    const controller = new AbortController()
    const pending = run(h, true, controller.signal)
    for (let i = 0; i < 100 && h.calls.length === 0; i += 1) await new Promise(resolve => setTimeout(resolve, 2))
    expect(h.calls).toHaveLength(1)
    controller.abort(new Error('parent cancelled'))
    const result = await Promise.race([
      pending,
      new Promise<never>((_, reject) => setTimeout(() =>{  reject(new Error('hung')) }, 1000)),
    ])
    expect(result).toMatchObject({ attempts: 1, childIds: ['child-1'], stopReason: 'aborted', exhausted: false })
    expect(h.interrupts).toHaveLength(1)
    expect(h.interrupts[0]?.childId).toBe('child-1')
    expect(h.interrupts[0]?.authority).toMatchObject({ kind: 'ancestor' })
  })

  it('已经 abort 的 signal：不启动 child、直接返回 aborted', async () => {
    const h = await harness({ preset: 'vp-eng', results: [completed('should not run')] })
    const controller = new AbortController()
    controller.abort(new Error('already'))
    const result = await run(h, true, controller.signal)
    expect(result).toMatchObject({ attempts: 0, childIds: [], stopReason: 'aborted' })
    expect(h.calls).toHaveLength(0)
  })

  it('BUG-344：第 1 次 startActivation 被取消返 attempts: 0，第 2 次重试在 startActivation 被取消返 attempts: 1', async () => {
    const h1 = await harness({ preset: 'vp-eng', hangStartOnAttempt: 1, results: [] })
    const c1 = new AbortController()
    const p1 = run(h1, true, c1.signal)
    for (let i = 0; i < 100 && h1.calls.length === 0; i += 1) await new Promise(resolve => setTimeout(resolve, 2))
    c1.abort(new Error('cancel-1'))
    expect(await p1).toMatchObject({ attempts: 0, childIds: [], stopReason: 'aborted', exhausted: false })

    const h2 = await harness({ preset: 'vp-eng', hangStartOnAttempt: 2, results: [failure('error')] })
    const c2 = new AbortController()
    const p2 = run(h2, true, c2.signal)
    for (let i = 0; i < 100 && h2.calls.length < 2; i += 1) await new Promise(resolve => setTimeout(resolve, 2))
    expect(h2.calls).toHaveLength(2)
    c2.abort(new Error('cancel-2'))
    const r2 = await p2
    expect(r2).toMatchObject({ attempts: 1, childIds: ['child-1'], stopReason: 'aborted', exhausted: false })
  })

  it('防御分支：无 inject 上下文、缺 exec.agent、非法 depth 与 activation.result 拒绝', async () => {
    expect(() => { registerSubagentRetry({} as never, { surface: SUBAGENT_RETRY_SURFACE }) }).not.toThrow()
    const h = await harness({ preset: 'vp-eng', results: [completed('ok')] })
    const noAgentRes = await (h.tool as unknown as {
      execute(a: unknown, e: { signal: AbortSignal }): Promise<{ stopReason: string }>
    }).execute({ prompt: 'p', description: 'd', idempotent: true }, { signal: new AbortController().signal })
    expect(noAgentRes.stopReason).toBe('unavailable')

    const badDepth = await harness({ preset: 'vp-eng', depth: -1, results: [completed('ok')] })
    await expect(run(badDepth, true)).rejects.toThrow(TypeError)

    const host = new Context()
    host.provide('subagents', {
      startActivation: async () => ({
        childId: 'c-fail',
        result: Promise.reject(new Error('result crashed')),
      }),
    } as never)
    const agentHarness = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 0 })
    disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
    registerSubagentRetry(host, { surface: SUBAGENT_RETRY_SURFACE })
    await new Promise((resolve) => { setImmediate(resolve) })
    emitAgentCreated(host, agentHarness.agent)
    await new Promise((resolve) => { setImmediate(resolve) })
    const tool = agentHarness.tools.get('subagent_retry') as Harness['tool'] & {
      output?: { render?: (a: unknown, v: unknown) => unknown[] }
    }
    const crashRes = await run({ tool, calls: [], interrupts: [] }, true)
    expect(crashRes).toMatchObject({ attempts: 1, stopReason: 'error', exhausted: false, diagnostic: 'result crashed' })
    expect(tool.output?.render?.({}, crashRes)).toHaveLength(1)
  })

  // 负例留证 2026-12-04：BUG-501 —— subagent-retry 每轮未重置 last 且 startActivation 提前 attempt += 1 ⇒ 第 2 次抛错返回第 1 次 interrupted/stale
  // output 且 attempts=2 > childIds.length=1，红；清零 last + 成功后计次后绿。
  it('BUG-501：第 2 次重试抛非取消异常不泄漏第 1 次 output/stopReason，且未建 child 时不虚增 attempts', async () => {
    const h = await harness({
      preset: 'vp-eng',
      results: [
        { stopReason: 'interrupted', output: [{ type: 'text', text: 'stale attempt 1' }] },
        new Error('provider unavailable'),
      ],
    })
    const result = await run(h, true)
    expect(result).toMatchObject({
      attempts: 1,
      childIds: ['child-1'],
      stopReason: 'error',
      exhausted: false,
      output: '',
      diagnostic: 'provider unavailable',
    })
  })

  it('DSH 0.2.2-rc.3：子代理因 CONTENT_REFUSED 触发 error 终态时归类为不可重试 refusal，不白白重试', async () => {
    const host = new Context()
    let calls = 0
    const provide = Reflect.get(host, 'provide') as (k: string, v: unknown) => void
    provide.call(host, 'subagents', {
      startActivation: async () => {
        calls += 1
        return {
          childId: `child-refused-${String(calls)}`,
          result: Promise.resolve({ output: [], stopReason: 'error' }),
        }
      },
    })
    provide.call(host, 'sessionPersistence', {
      open: async () => ({
        read: async () => ({
          events: [
            { type: 'turn/end', data: { reason: { kind: 'error', error: { code: 'CONTENT_REFUSED' } } } },
          ],
        }),
        close: async () => {},
      }),
    })
    const agentHarness = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 0 })
    disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
    registerSubagentRetry(host, { surface: SUBAGENT_RETRY_SURFACE })
    await new Promise((resolve) => { setImmediate(resolve) })
    emitAgentCreated(host, agentHarness.agent)
    await new Promise((resolve) => { setImmediate(resolve) })
    const tool = agentHarness.tools.get('subagent_retry') as Harness['tool']
    const res = await run({ tool, calls: [], interrupts: [] }, true)
    expect(calls).toBe(1)
    expect(res).toMatchObject({ attempts: 1, stopReason: 'refusal', exhausted: false })
  })
})

// 负例留证 2026-12-14：BUG-715 —— 删掉 registerSubagentRetry 的 language 读取或让 diagnostic 中文字面量
// 恒返回 ⇒ en 断言红；接回绿。
describe('subagent_retry 诊断随公司语言（BUG-715）', () => {
  it('en 公司无 agent 上下文 → diagnostic 全英文；zh 公司中文', async () => {
    const en = await harness({ preset: 'vp-eng', results: [], language: { text: (_zh, e) => e } })
    if (en.tool === undefined) throw new Error('tool not registered')
    const enResult = await en.tool.execute({ prompt: 'x', description: 'd', idempotent: true }, {})
    expect(String(enResult.diagnostic)).toContain('originating agent session')
    expect(String(enResult.diagnostic)).not.toMatch(/[\u3400-\u9fff]/u)
    const zh = await harness({ preset: 'vp-eng', results: [], language: { text: zhText => zhText } })
    if (zh.tool === undefined) throw new Error('tool not registered')
    const zhResult = await zh.tool.execute({ prompt: 'x', description: 'd', idempotent: true }, {})
    expect(String(zhResult.diagnostic)).toMatch(/[\u3400-\u9fff]/u)
  })

  it('en 模式下的 depth denial / abort cancellation 全英文且 host error 经 sanitizeHostPath 收敛', async () => {
    const vpEngMaxDepth = SUBAGENT_RETRY_SURFACE.presets['vp-eng']
    if (vpEngMaxDepth === undefined) throw new Error('missing vp-eng surface depth')
    const enDepth = await harness({
      preset: 'vp-eng',
      depth: vpEngMaxDepth,
      results: [],
      language: { text: (_zh, e) => e },
    })
    const depthRes = await run(enDepth, true)
    expect(String(depthRes.diagnostic)).toContain('subagent_retry denied')
    expect(String(depthRes.diagnostic)).not.toMatch(/[\u3400-\u9fff]/u)

    const enStartAbort = await harness({
      preset: 'vp-eng',
      results: [],
      hangStartOnAttempt: 1,
      language: { text: (_zh, e) => e },
    })
    const ctrl1 = new AbortController()
    const pendingStart = run(enStartAbort, true, ctrl1.signal)
    for (let i = 0; i < 100 && enStartAbort.calls.length === 0; i += 1) await new Promise(resolve => setTimeout(resolve, 2))
    ctrl1.abort(new Error('cancel start'))
    const startAbortRes = await pendingStart
    expect(startAbortRes.stopReason).toBe('aborted')
    expect(String(startAbortRes.diagnostic)).not.toMatch(/[\u3400-\u9fff]/u)

    const enWaitAbort = await harness({
      preset: 'vp-eng',
      results: [],
      neverResolve: true,
      language: { text: (_zh, e) => e },
    })
    const ctrl2 = new AbortController()
    const pendingWait = run(enWaitAbort, true, ctrl2.signal)
    for (let i = 0; i < 100 && enWaitAbort.calls.length === 0; i += 1) await new Promise(resolve => setTimeout(resolve, 2))
    ctrl2.abort(new Error('cancel wait'))
    const waitAbortRes = await pendingWait
    expect(waitAbortRes.stopReason).toBe('aborted')
    expect(String(waitAbortRes.diagnostic)).not.toMatch(/[\u3400-\u9fff]/u)

    const secretPath = ['', 'Users', 'alice', 'workspace', 'bad.txt'].join('/')
    const enErr = await harness({
      preset: 'vp-eng',
      results: [new Error(`ENOENT: open ${secretPath}`)],
      language: { text: (_zh, e) => e },
    })
    const errRes = await run(enErr, true)
    expect(String(errRes.diagnostic)).toContain('<host-path>')
    expect(String(errRes.diagnostic)).not.toContain('alice')
  })
})

// 负例留证 2026-12-23：BUG-1020 —— startActivation 在途时 abort 未挂补偿 interrupt，晚到 resolve 泄漏孤儿 child。
describe('BUG-1020：startActivation 竞态 abort 补偿 interrupt', () => {
  it('BUG-1020：延迟 resolve 的 startActivation 在调用中 abort 后仍触发 interrupt', async () => {
    let resolveStart!: (act: { childId: string; result: Promise<FakeResult> }) => void
    const startP = new Promise<{ childId: string; result: Promise<FakeResult> }>((resolve) => { resolveStart = resolve })
    const h = await harness({ preset: 'vp-eng', results: [], startFactory: () => startP })
    const ctrl = new AbortController()
    const pending = run(h, true, ctrl.signal)
    for (let i = 0; i < 50 && h.calls.length === 0; i += 1) await new Promise(resolve => setTimeout(resolve, 2))
    ctrl.abort(new Error('cancel mid-start'))
    const res = await pending
    expect(res.stopReason).toBe('aborted')
    resolveStart({ childId: 'late-orphan-child', result: Promise.resolve(completed('late')) })
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(h.interrupts.some(item => item.childId === 'late-orphan-child')).toBe(true)
  })

  it('sessionPersistence.open 与 subagents.interrupt 抛非 abort 异常时记录告警并保留结果', async () => {
    const warnings: string[] = []
    const origWarn = console.warn
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    try {
      const host = new Context()
      const persistenceName: string = 'sessionPersistence'
      host.provide(persistenceName, {
        open: async () => { throw new Error('persistence offline') },
      })
      const subagentsName: string = 'subagents'
      host.provide(subagentsName, {
        startActivation: async () => ({
          childId: 'child-warn-1',
          result: Promise.resolve(failure('error')),
        }),
        interrupt: () => { throw new Error('interrupt offline') },
      })
      const agentHarness = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 0 })
      disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
      registerSubagentRetry(host, { surface: SUBAGENT_RETRY_SURFACE })
      await new Promise((resolve) => { setImmediate(resolve) })
      emitAgentCreated(host, agentHarness.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      const tool = agentHarness.tools.get('subagent_retry') as Harness['tool']
      const res = await tool!.execute({ prompt: 'probe', description: 'probe', idempotent: false }, { agent: {}, signal: new AbortController().signal })
      expect(res.stopReason).toBe('error')
      expect(warnings.some(msg => msg.includes('subagent_retry stopReason') && msg.includes('persistence offline'))).toBe(true)

      const abortHost = new Context()
      abortHost.provide(subagentsName, {
        startActivation: async () => ({
          childId: 'child-abort-1',
          result: new Promise<never>(() => {}),
        }),
        interrupt: () => { throw new Error('interrupt boom') },
      })
      const abortAgent = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 0 })
      disposers.push(() => abortAgent.disposeAgent(abortHost), () => abortHost.fiber.dispose())
      registerSubagentRetry(abortHost, { surface: SUBAGENT_RETRY_SURFACE })
      await new Promise((resolve) => { setImmediate(resolve) })
      emitAgentCreated(abortHost, abortAgent.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      const abortTool = abortAgent.tools.get('subagent_retry') as Harness['tool']
      const ctrl = new AbortController()
      const loggerWarnings: string[] = []
      abortHost.logger.exporter({
        levels: { default: 2 },
        export(message) {
          if (message.type === 'warn') loggerWarnings.push(message.args.map(String).join(' '))
        },
      })
      const pending = abortTool!.execute({ prompt: 'hang', description: 'hang', idempotent: true }, { agent: {}, signal: ctrl.signal })
      await new Promise((resolve) => { setTimeout(resolve, 10) })
      ctrl.abort(new Error('cancel now'))
      const abortRes = await pending
      expect(abortRes.stopReason).toBe('aborted')
      expect(loggerWarnings.some(msg => msg.includes('abort interrupt') && msg.includes('interrupt boom'))).toBe(true)

      // Also cover CONTENT_REFUSED persistence lookup returning 'refusal' + handle.close()
      const refusedHost = new Context()
      let closed = false
      refusedHost.provide(persistenceName, {
        open: async () => ({
          read: async () => ({
            events: [{ type: 'turn/end', data: { reason: { kind: 'error', error: { code: 'CONTENT_REFUSED' } } } }],
          }),
          close: async () => { closed = true },
        }),
      })
      refusedHost.provide(subagentsName, {
        startActivation: async () => ({ childId: 'child-refused-1', result: Promise.resolve(failure('error')) }),
      })
      const refusedAgent = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 0 })
      disposers.push(() => refusedAgent.disposeAgent(refusedHost), () => refusedHost.fiber.dispose())
      registerSubagentRetry(refusedHost, { surface: SUBAGENT_RETRY_SURFACE })
      await new Promise((resolve) => { setImmediate(resolve) })
      emitAgentCreated(refusedHost, refusedAgent.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      const refusedTool = refusedAgent.tools.get('subagent_retry') as Harness['tool']
      const refusedRes = await refusedTool!.execute({ prompt: 'refuse', description: 'refuse', idempotent: false }, { agent: {}, signal: new AbortController().signal })
      expect(refusedRes.stopReason).toBe('refusal')
      expect(closed).toBe(true)

      // Also cover diagnostic CONTENT_REFUSED shortcut and handle.events fallback (no read fn)
      const diagHost = new Context()
      diagHost.provide(subagentsName, {
        startActivation: async () => ({
          childId: 'child-diag-1',
          result: Promise.resolve({ output: [], stopReason: 'error', diagnostic: 'LLM CONTENT_REFUSED' }),
        }),
      })
      const diagAgent = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 0 })
      disposers.push(() => diagAgent.disposeAgent(diagHost), () => diagHost.fiber.dispose())
      registerSubagentRetry(diagHost, { surface: SUBAGENT_RETRY_SURFACE })
      await new Promise((resolve) => { setImmediate(resolve) })
      emitAgentCreated(diagHost, diagAgent.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      const diagRes = await (diagAgent.tools.get('subagent_retry') as Harness['tool'])!.execute(
        { prompt: 'diag', description: 'diag', idempotent: false },
        { agent: {}, signal: new AbortController().signal },
      )
      expect(diagRes.stopReason).toBe('refusal')

      const eventsHost = new Context()
      eventsHost.provide(persistenceName, {
        open: async () => ({
          events: [
            { type: 'turn/end', data: { reason: { kind: 'error', error: { code: 'OTHER' } } } },
            { type: 'tool/call' },
          ],
        }),
      })
      eventsHost.provide(subagentsName, {
        startActivation: async () => ({ childId: 'child-ev-1', result: Promise.resolve(failure('error')) }),
      })
      const eventsAgent = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 0 })
      disposers.push(() => eventsAgent.disposeAgent(eventsHost), () => eventsHost.fiber.dispose())
      registerSubagentRetry(eventsHost, { surface: SUBAGENT_RETRY_SURFACE })
      await new Promise((resolve) => { setImmediate(resolve) })
      emitAgentCreated(eventsHost, eventsAgent.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      const evRes = await (eventsAgent.tools.get('subagent_retry') as Harness['tool'])!.execute(
        { prompt: 'ev', description: 'ev', idempotent: false },
        { agent: {}, signal: new AbortController().signal },
      )
      expect(evRes.stopReason).toBe('error')

      // Late startActivation reject + throwing interrupt (BUG-1020)
      const lateWarnings: string[] = []
      let resolveLate!: (act: { childId: string; result: Promise<FakeResult> }) => void
      const lateStart = new Promise<{ childId: string; result: Promise<FakeResult> }>((resolve) => { resolveLate = resolve })
      const lateHost = new Context()
      lateHost.logger.exporter({
        levels: { default: 2 },
        export(message) {
          if (message.type === 'warn') lateWarnings.push(message.args.map(String).join(' '))
        },
      })
      lateHost.provide(subagentsName, {
        startActivation: () => lateStart,
        interrupt: () => { throw new Error('late interrupt boom') },
      })
      const lateAgent = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 0 })
      disposers.push(() => lateAgent.disposeAgent(lateHost), () => lateHost.fiber.dispose())
      registerSubagentRetry(lateHost, { surface: SUBAGENT_RETRY_SURFACE })
      await new Promise((resolve) => { setImmediate(resolve) })
      emitAgentCreated(lateHost, lateAgent.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      const lateCtrl = new AbortController()
      const latePending = (lateAgent.tools.get('subagent_retry') as Harness['tool'])!.execute(
        { prompt: 'late', description: 'late', idempotent: true },
        { agent: {}, signal: lateCtrl.signal },
      )
      await new Promise((resolve) => { setTimeout(resolve, 10) })
      lateCtrl.abort(new Error('cancel late'))
      const lateRes = await latePending
      expect(lateRes.stopReason).toBe('aborted')
      resolveLate({ childId: 'late-err-child', result: Promise.reject(new Error('late result boom')) })
      await new Promise((resolve) => { setTimeout(resolve, 20) })
      expect(lateWarnings.some(msg => msg.includes('late result') && msg.includes('late result boom'))).toBe(true)
      expect(lateWarnings.some(msg => msg.includes('late interrupt') && msg.includes('late interrupt boom'))).toBe(true)
    } finally {
      console.warn = origWarn
    }
  })
})
