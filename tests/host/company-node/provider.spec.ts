/**
 * company-node provider (S1):
 * 证明：六席位行运行时调用的 provider 独立完成目标席位/自席位解析、深度检查、
 *       Bearer POST、失败诊断、120s 超时与幂等 dispose；不把 token/路径写进 diagnostic。
 * 不证明：对端值班外壳、真实双节点网络、DSH manager 发布后的取消（后续 keyless/真实场景另证）。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { ResolvedSubagentStartRequest, SubagentProvider } from '@deepseek-ai/dsh-subagent'
import {
  createCompanyNodeProvider,
  registerCompanyNodeProvider,
  type CompanyNodeFetch,
  type CompanyNodeFetchInit,
  type CompanyNodeProviderRegistrar,
  type CompanyNodeSeatDirectory,
} from '../../../packages/company-pack/src/host/company-node/provider.ts'

const REMOTE_SEATS: CompanyNodeSeatDirectory = {
  self: 'ceo',
  remoteSeat: seat => (seat === 'cfo'
    ? { node: 'cfo', url: 'http://peer.test' }
    : undefined),
}

let ctx: Context | undefined
let parentAgent: ResolvedSubagentStartRequest['parent'] | undefined
let depthOneParent: ResolvedSubagentStartRequest['parent'] | undefined

beforeAll(async () => {
  ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
  const harness = await mountAgentLoopTestHarness(ctx)
  parentAgent = await harness.create(SessionId('session-ceo'), {}, {})
  depthOneParent = await harness.create(SessionId('session-ceo-depth'), { subagentDepth: 1 }, {})
})

afterAll(async () => {
  if (ctx !== undefined) await ctx.fiber.dispose()
})

function requireParent(): ResolvedSubagentStartRequest['parent'] {
  if (parentAgent === undefined) throw new Error('parent agent fixture not ready')
  return parentAgent
}

interface RequestOptions {
  readonly parent?: ResolvedSubagentStartRequest['parent']
  readonly agentPreset?: string
  readonly maxDepth?: number
  readonly signal?: AbortSignal
  readonly prompt?: readonly ContentBlock[]
}

function makeRequest(options: RequestOptions = {}): ResolvedSubagentStartRequest {
  const prompt: ContentBlock[] = options.prompt === undefined
    ? [{ type: 'text', text: 'Evaluate the discount.' }]
    : [...options.prompt]
  return {
    cwd: '/tmp/company',
    agentPreset: options.agentPreset ?? 'cfo',
    prompt,
    parent: options.parent ?? requireParent(),
    signal: options.signal ?? new AbortController().signal,
    maxDepth: options.maxDepth ?? 1,
  }
}

function providerWithFetch(
  fetchImpl: CompanyNodeFetch,
  overrides: { readonly seats?: CompanyNodeSeatDirectory; readonly token?: () => string | undefined; readonly timeoutMs?: number } = {},
) {
  return createCompanyNodeProvider({
    seats: overrides.seats ?? REMOTE_SEATS,
    token: overrides.token ?? (() => 'shared-token'),
    fetchImpl,
    ...(overrides.timeoutMs === undefined ? {} : { timeoutMs: overrides.timeoutMs }),
  })
}

const waitingFetch: CompanyNodeFetch = (_url, init) => new Promise<Response>((_resolve, reject) => {
  init.signal.addEventListener('abort', () => { reject(new Error('aborted')) }, { once: true })
})

describe('company-node provider contract', () => {
  it('Given remote 席位, When register, Then 以 company-node 注册且能力位可挂载', () => {
    const registered: SubagentProvider[] = []
    const registrar: CompanyNodeProviderRegistrar = {
      registerProvider: (provider) => {
        registered.push(provider)
        return () => {}
      },
    }
    registerCompanyNodeProvider(registrar, {
      seats: REMOTE_SEATS,
      token: () => 'shared-token',
    })
    expect(registered).toHaveLength(1)
    expect(registered[0]!.name).toBe('company-node')
    expect(registered[0]!.capabilities).toEqual({
      agentOptions: false,
      agentPreset: true,
      outputSchema: false,
      depthLimit: true,
    })
    expect(registered[0]!.inheritsParentContext).toBe(false)
  })

  it('Given 真实 remote 席位, When start, Then Bearer POST 带 from/to/threadKey 并写非终局前缀', async () => {
    const calls: Array<{ url: string; init: CompanyNodeFetchInit }> = []
    const fetchImpl: CompanyNodeFetch = async (url, init) => {
      calls.push({ url, init })
      return new Response(JSON.stringify({ text: 'ANSWER' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    const provider = providerWithFetch(fetchImpl)

    const run = await provider.start(makeRequest())
    expect(run.id).toMatch(/^company-node-/)
    const result = await run.result
    expect(result.stopReason).toBe('completed')
    expect(result.output).toEqual([{ type: 'text', text: '[cfo 分身代答 · 非终局]\nANSWER' }])
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('http://peer.test/company-node/consult')
    expect(calls[0]!.init.method).toBe('POST')
    expect(calls[0]!.init.headers.authorization).toBe('Bearer shared-token')
    expect(calls[0]!.init.headers['content-type']).toBe('application/json')
    const body = JSON.parse(calls[0]!.init.body) as Record<string, unknown>
    expect(body).toMatchObject({
      version: 1,
      from: 'ceo',
      to: 'cfo',
      threadKey: 'session-ceo',
      prompt: 'Evaluate the discount.',
    })
    expect(typeof body.consultId).toBe('string')
    await run.dispose()
  })

  it('Given 对端离线或 403, When start, Then result 失败但 start 不 reject，诊断不带 token', async () => {
    const offline = providerWithFetch(async () => { throw new Error('ECONNREFUSED') })
    const offlineResult = await (await offline.start(makeRequest())).result
    expect(offlineResult.stopReason).toBe('error')
    expect(offlineResult.diagnostic).toMatch(/cfo/)
    expect(offlineResult.diagnostic).not.toContain('shared-token')
    expect(offlineResult.output).toEqual([])

    const forbidden = providerWithFetch(async () => new Response('no', { status: 403 }))
    const forbiddenResult = await (await forbidden.start(makeRequest())).result
    expect(forbiddenResult.stopReason).toBe('error')
    expect(forbiddenResult.diagnostic).toContain('403')
    expect(forbiddenResult.diagnostic).not.toContain('shared-token')
  })

  it('Given parent 深度 1 且 maxDepth 1, When start, Then 深度拒绝且不触网', async () => {
    if (depthOneParent === undefined) throw new Error('depth fixture not ready')
    let called = 0
    const provider = providerWithFetch(async () => {
      called += 1
      return new Response(JSON.stringify({ text: 'ANSWER' }), { status: 200 })
    })
    const result = await (await provider.start(makeRequest({ parent: depthOneParent }))).result
    expect(result.stopReason).toBe('error')
    expect(result.diagnostic).toMatch(/depth/i)
    expect(called).toBe(0)
  })

  it('Given local/legacy 席位或缺失 token, Then fail-closed 且不触网', async () => {
    let called = 0
    const fetchImpl: CompanyNodeFetch = async () => {
      called += 1
      return new Response(JSON.stringify({ text: 'ANSWER' }), { status: 200 })
    }
    const local = providerWithFetch(fetchImpl)
    const localResult = await (await local.start(makeRequest({ agentPreset: 'coo' }))).result
    expect(localResult.stopReason).toBe('error')
    expect(localResult.diagnostic).toMatch(/not configured remote/i)

    const noToken = providerWithFetch(fetchImpl, { token: () => undefined })
    const noTokenResult = await (await noToken.start(makeRequest())).result
    expect(noTokenResult.stopReason).toBe('error')
    expect(noTokenResult.diagnostic).toMatch(/token/i)
    expect(called).toBe(0)
  })

  it('Given 等待中的对端, When 超时, Then diagnostic 报告 timeout 且不 reject', async () => {
    const provider = providerWithFetch(waitingFetch, { timeoutMs: 20 })
    const run = await provider.start(makeRequest())
    const result = await run.result
    expect(result.stopReason).toBe('error')
    expect(result.diagnostic).toMatch(/timed out/i)
    await run.dispose()
  })

  it('Given 尚未完成的 consult, When dispose, Then result aborted 且 dispose 幂等', async () => {
    const provider = providerWithFetch(waitingFetch)
    const run = await provider.start(makeRequest())
    await run.dispose()
    await run.dispose()
    const result = await run.result
    expect(result.stopReason).toBe('aborted')
  })

  it('Given 对端已带前缀, When 完成, Then 不重复加前缀', async () => {
    const provider = providerWithFetch(async () => new Response(JSON.stringify({
      text: '[cfo 分身代答 · 非终局]\nANSWER',
    }), { status: 200 }))
    const result = await (await provider.start(makeRequest())).result
    expect(result.output).toEqual([{ type: 'text', text: '[cfo 分身代答 · 非终局]\nANSWER' }])
  })

  it('Given 对端值班失败 payload，Then 保留 blocked/archived 诊断且不产生输出', async () => {
    const blocked = providerWithFetch(async () => new Response(JSON.stringify({
      ok: false,
      failure: 'blocked',
      diagnostic: 'remote turn blocked',
    }), { status: 200 }))
    const blockedResult = await (await blocked.start(makeRequest())).result
    expect(blockedResult.stopReason).toBe('error')
    expect(blockedResult.diagnostic).toMatch(/blocked/)
    expect(blockedResult.output).toEqual([])

    const archived = providerWithFetch(async () => new Response(JSON.stringify({
      ok: false,
      failure: 'archived-rotated',
      generation: 2,
    }), { status: 200 }))
    const archivedResult = await (await archived.start(makeRequest())).result
    expect(archivedResult.stopReason).toBe('error')
    expect(archivedResult.diagnostic).toMatch(/archived-rotated/)
    expect(archivedResult.output).toEqual([])

    const aborted = providerWithFetch(async () => new Response(JSON.stringify({
      ok: false,
      failure: 'aborted',
    }), { status: 200 }))
    expect((await (await aborted.start(makeRequest())).result).stopReason).toBe('aborted')
  })
})
