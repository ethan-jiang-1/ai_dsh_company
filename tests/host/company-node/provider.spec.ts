/**
 * company-node provider (S1):
 * 证明：六席位行运行时调用的 provider 独立完成目标席位/自席位解析、深度检查、
 *       Bearer POST、失败诊断、120s 超时与幂等 dispose；不把 token/路径写进 diagnostic。
 * 不证明：对端值班外壳、真实双节点网络、DSH manager 发布后的取消（后续 keyless/真实场景另证）。
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { HUB_DUTY_CONSULT_TIMEOUT_MS } from '../../../packages/company-pack/src/host/company-node/duty-host.ts'
import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { ResolvedSubagentStartRequest, SubagentProvider } from '@deepseek-ai/dsh-subagent'
import {
  COMPANY_NODE_DEFAULT_TIMEOUT_MS,
  createCompanyNodeProvider,
  registerCompanyNodeProvider,
  type CompanyNodeFetch,
  type CompanyNodeFetchInit,
  type CompanyHubFetch,
  type CompanyHubFetchInit,
  type CompanyNodeProviderRegistrar,
  type CompanyNodeSeatDirectory,
} from '../../../packages/company-pack/src/host/company-node/provider.ts'

const REMOTE_SEATS: CompanyNodeSeatDirectory = {
  self: 'ceo',
  remoteSeat: seat => (seat === 'cfo'
    ? { node: 'cfo', url: 'http://peer.test' }
    : undefined),
}

const HUB_SEATS: CompanyNodeSeatDirectory = {
  ...REMOTE_SEATS,
  hub: { url: 'http://hub.test', companyId: 'co-test' },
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
  overrides: {
    readonly seats?: CompanyNodeSeatDirectory
    readonly token?: () => string | undefined
    readonly timeoutMs?: number
    readonly hubToken?: () => string | undefined
    readonly hubFetchImpl?: CompanyHubFetch
  } = {},
) {
  return createCompanyNodeProvider({
    seats: overrides.seats ?? REMOTE_SEATS,
    token: overrides.token ?? (() => 'shared-token'),
    fetchImpl,
    ...(overrides.timeoutMs === undefined ? {} : { timeoutMs: overrides.timeoutMs }),
    ...(overrides.hubToken === undefined ? {} : { hubToken: overrides.hubToken }),
    ...(overrides.hubFetchImpl === undefined ? {} : { hubFetchImpl: overrides.hubFetchImpl }),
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

  it('Given Hub config, When start, Then claim → wait → result → ack with prefix', async () => {
    const calls: Array<{ url: string; init: CompanyHubFetchInit }> = []
    let polls = 0
    const hubFetch: CompanyHubFetch = async (url, init) => {
      calls.push({ url, init })
      if (url === 'http://hub.test/messages' && init.method === 'POST') {
        return new Response(JSON.stringify({ ok: true, message: { id: 'consult-1', state: 'pending' } }), { status: 200 })
      }
      if (url === 'http://hub.test/messages/consult-1?wait=25000' && init.method === 'GET') {
        polls += 1
        return new Response(JSON.stringify({
          ok: true,
          message: { id: 'consult-1', state: 'done', result: { id: 'result-1', ok: true, text: 'ANSWER' } },
        }), { status: 200 })
      }
      if (url === 'http://hub.test/messages/consult-1/ack' && init.method === 'POST') {
        return new Response(JSON.stringify({ ok: true, message: { id: 'consult-1', state: 'acked' } }), { status: 200 })
      }
      throw new Error(`unexpected hub fetch ${url}`)
    }
    const provider = providerWithFetch(waitingFetch, {
      seats: HUB_SEATS, hubToken: () => 'hub-token', hubFetchImpl: hubFetch,
    })
    const run = await provider.start(makeRequest())
    const result = await run.result
    expect(result.stopReason).toBe('completed')
    expect(result.output).toEqual([{ type: 'text', text: '[cfo 分身代答 · 非终局]\nANSWER' }])
    expect(polls).toBe(1)
    const posted = calls.find(call => call.url === 'http://hub.test/messages')
    expect(posted?.init.headers.authorization).toBe('Bearer hub-token')
    const body = JSON.parse(posted?.init.body ?? '{}') as Record<string, unknown>
    expect(body).toMatchObject({ to: 'cfo', threadKey: 'session-ceo', prompt: 'Evaluate the discount.' })
    expect(calls.at(-1)?.url).toBe('http://hub.test/messages/consult-1/ack')
    await run.dispose()
  })

  it('Given Hub done result, Then ack immediately without polling; failed result acked too', async () => {
    let gets = 0
    const acks: string[] = []
    const hubFetch: CompanyHubFetch = async (url, init) => {
      if (url === 'http://hub.test/messages') {
        return new Response(JSON.stringify({
          ok: true,
          message: { id: 'consult-2', state: 'failed', result: { id: 'r', ok: false, diagnostic: 'blocked by owner' } },
        }), { status: 200 })
      }
      if (url.endsWith('/ack')) { acks.push(url); return new Response('{"ok":true}', { status: 200 }) }
      if (init.method === 'GET') gets += 1
      throw new Error('unexpected hub fetch')
    }
    const provider = providerWithFetch(waitingFetch, {
      seats: HUB_SEATS, hubToken: () => 'hub-token', hubFetchImpl: hubFetch,
    })
    const result = await (await provider.start(makeRequest())).result
    expect(result.stopReason).toBe('error')
    expect(result.diagnostic).toMatch(/blocked by owner/)
    expect(gets).toBe(0)
    expect(acks).toEqual(['http://hub.test/messages/consult-2/ack'])
  })

  // 负例留证 2026-12-20：BUG-820 —— `provider.ts` Hub 模式忽略 `timeoutMs` 且取消时未调用 `/cancel`（红）。
  it('BUG-820：Hub 模式遵守 timeoutMs 并在中止后尽力调用 POST /messages/:id/cancel', async () => {
    const canceled: string[] = []
    const hubFetch: CompanyHubFetch = async (url, init) => {
      if (url === 'http://hub.test/messages' && init.method === 'POST') {
        return new Response(JSON.stringify({ ok: true, message: { id: 'consult-cancel-1', state: 'pending' } }), { status: 200 })
      }
      if (url.endsWith('/cancel') && init.method === 'POST') {
        canceled.push(url)
        return new Response('{"ok":true}', { status: 200 })
      }
      return await new Promise<Response>((_resolve, reject) => {
        init.signal.addEventListener('abort', () => { reject(new DOMException('aborted', 'AbortError')) }, { once: true })
      })
    }
    const provider = providerWithFetch(waitingFetch, {
      seats: HUB_SEATS, hubToken: () => 'hub-token', hubFetchImpl: hubFetch, timeoutMs: 30,
    })
    const result = await (await provider.start(makeRequest())).result
    expect(result.stopReason).toBe('error')
    expect(result.diagnostic).toContain('timed out')
    expect(canceled).toEqual(['http://hub.test/messages/consult-cancel-1/cancel'])
  })

  it('Given Hub token missing, Then fail-closed without touching Hub', async () => {
    let called = 0
    const hubFetch: CompanyHubFetch = async () => { called += 1; return new Response('{}', { status: 200 }) }
    const provider = providerWithFetch(waitingFetch, {
      seats: HUB_SEATS, hubToken: () => undefined, hubFetchImpl: hubFetch,
    })
    const result = await (await provider.start(makeRequest())).result
    expect(result.stopReason).toBe('error')
    expect(result.diagnostic).toMatch(/hub token/i)
    expect(called).toBe(0)
  })

  it('Given Hub pending, When dispose, Then wait aborts and result is aborted', async () => {
    const hubFetch: CompanyHubFetch = async (url, init) => {
      if (url === 'http://hub.test/messages') {
        return new Response(JSON.stringify({ ok: true, message: { id: 'consult-3', state: 'pending' } }), { status: 200 })
      }
      return await new Promise<Response>((_resolve, reject) => {
        init.signal.addEventListener('abort', () => { reject(new Error('aborted')) }, { once: true })
      })
    }
    const provider = providerWithFetch(waitingFetch, {
      seats: HUB_SEATS, hubToken: () => 'hub-token', hubFetchImpl: hubFetch,
    })
    const run = await provider.start(makeRequest())
    await run.dispose()
    const result = await run.result
    expect(result.stopReason).toBe('aborted')
  })
})


// 负例留证 2026-12-21：BUG-861 —— ackHub 503 丢弃已收到的 done 答案；长轮询 503 无瞬态重试。
describe('BUG-861：Hub 已收答案不受 ack 瞬态失败影响，GET 瞬态 5xx 有界重试', () => {
  it('BUG-861：ack 返回 503 仍完成并交付答案；GET 503 后重试成功', async () => {
    let gets = 0
    const hubFetch: CompanyHubFetch = async (url, init) => {
      if (url === 'http://hub.test/messages' && init.method === 'POST') {
        return new Response(JSON.stringify({ ok: true, message: { id: 'c861', state: 'pending' } }), { status: 200 })
      }
      if (url.includes('/messages/c861?wait=')) {
        gets += 1
        if (gets === 1) return new Response('busy', { status: 503 })
        return new Response(JSON.stringify({ ok: true, message: { id: 'c861', state: 'done', result: { ok: true, text: 'FULL-ANSWER' } } }), { status: 200 })
      }
      if (url.endsWith('/messages/c861/ack')) return new Response('busy', { status: 503 })
      return new Response('not found', { status: 404 })
    }
    const provider = providerWithFetch(waitingFetch, { seats: HUB_SEATS, hubToken: () => 'hub-token', hubFetchImpl: hubFetch })
    const result = await (await provider.start(makeRequest())).result
    expect(result.stopReason).toBe('completed')
    expect(gets).toBeGreaterThanOrEqual(2)
    expect(result.output.map(block => block.type === 'text' ? block.text : '').join('')).toContain('FULL-ANSWER')
  })
})

// 负例留证 2026-12-21：BUG-921 —— provider 默认 120s 超时 cancel 掉 30 分钟预算的值班回合。
describe('BUG-921：hub 模式 provider timeout 与 duty 预算对齐', () => {
  it('BUG-921：hub 模式 provider timeout 与 HUB_DUTY_CONSULT_TIMEOUT_MS 对齐（≥ 30min，不被默认 120s 截断）', async () => {
    expect(HUB_DUTY_CONSULT_TIMEOUT_MS).toBeGreaterThanOrEqual(30 * 60 * 1000)
    expect(COMPANY_NODE_DEFAULT_TIMEOUT_MS).toBeLessThan(HUB_DUTY_CONSULT_TIMEOUT_MS)
    vi.useFakeTimers()
    try {
      const hubFetch: CompanyHubFetch = async (url, init) => {
        if (url === 'http://hub.test/messages' && init.method === 'POST') {
          return new Response(JSON.stringify({ ok: true, message: { id: 'c921', state: 'pending' } }), { status: 200 })
        }
        if (url.startsWith('http://hub.test/messages/c921')) {
          return await new Promise<Response>((resolve) => {
            const onAbort = () => {
              resolve(new Response(JSON.stringify({ ok: true, message: { id: 'c921', state: 'pending' } }), { status: 200 }))
            }
            if (init.signal?.aborted) onAbort()
            else init.signal?.addEventListener('abort', onAbort, { once: true })
          })
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }
      const provider = providerWithFetch(waitingFetch, {
        seats: HUB_SEATS,
        hubToken: () => 'hub-token',
        hubFetchImpl: hubFetch,
        timeoutMs: HUB_DUTY_CONSULT_TIMEOUT_MS,
      })
      const active = await provider.start(makeRequest())
      let settled = false
      void active.result.then(() => { settled = true })
      await vi.advanceTimersByTimeAsync(COMPANY_NODE_DEFAULT_TIMEOUT_MS + 10_000)
      expect(settled).toBe(false)
      const disposePromise = active.dispose()
      await vi.runAllTimersAsync()
      await disposePromise
      await active.result
    } finally {
      vi.useRealTimers()
    }
  })
})

// 负例留证 2026-12-22：BUG-976 —— consultHub 在 state==='acked' 且 result.ok===false 时误判 completed。
describe('BUG-976：acked+ok:false 与直连 ok:false 返回 error', () => {
  it('BUG-976：Hub state=acked 但 result.ok=false 时返回 stopReason=error 并保留 diagnostic', async () => {
    const hubFetch: CompanyHubFetch = async (url, init) => {
      if (url === 'http://hub.test/messages' && init.method === 'POST') {
        return new Response(JSON.stringify({
          ok: true,
          message: { id: 'c976', state: 'acked', result: { ok: false, diagnostic: 'worker failed' } },
        }), { status: 200 })
      }
      if (url.endsWith('/ack')) return new Response(JSON.stringify({ ok: true }), { status: 200 })
      return new Response('not found', { status: 404 })
    }
    const provider = providerWithFetch(waitingFetch, { seats: HUB_SEATS, hubToken: () => 'hub-token', hubFetchImpl: hubFetch })
    const result = await (await provider.start(makeRequest())).result
    expect(result.stopReason).toBe('error')
    expect(result.diagnostic).toContain('worker failed')
  })

  it('startHubRun 与 startRun 的 .catch 兜底记录告警并保持 fail-closed 错误文本', async () => {
    const warnings: string[] = []
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
      warnings.push(args.map(String).join(' '))
    })
    try {
      const badHubSeats: CompanyNodeSeatDirectory = {
        self: 'ceo',
        remoteSeat: seat => REMOTE_SEATS.remoteSeat(seat),
        hub: {
          companyId: 'co-test',
          get url(): string {
            throw new Error('hub url getter boom')
          },
        },
      }
      const hubProvider = providerWithFetch(waitingFetch, { seats: badHubSeats, hubToken: () => 'hub-token' })
      const hubRes = await (await hubProvider.start(makeRequest())).result
      expect(hubRes.stopReason).toBe('error')
      expect(hubRes.diagnostic).toBe('company-node: consult to cfo failed')
      expect(warnings.some(msg => msg.includes('company-node:consultHub:cfo'))).toBe(true)

      const badResponseFetch: CompanyNodeFetch = async () => ({
        get ok(): boolean {
          throw new Error('response ok getter boom')
        },
      } as Response)
      const remoteProvider = providerWithFetch(badResponseFetch, { seats: REMOTE_SEATS, token: () => 'peer-token' })
      const remoteRes = await (await remoteProvider.start(makeRequest())).result
      expect(remoteRes.stopReason).toBe('error')
      expect(remoteRes.diagnostic).toBe('company-node: consult to cfo failed')
      expect(warnings.some(msg => msg.includes('company-node:consultRemote:cfo'))).toBe(true)

      const badDepth = await (await remoteProvider.start(makeRequest({ maxDepth: -1 }))).result
      expect(badDepth.diagnostic).toContain('maxDepth is required')
      const emptyPrompt = await (await remoteProvider.start(makeRequest({ prompt: [] }))).result
      expect(emptyPrompt.diagnostic).toContain('prompt contains no text')
    } finally {
      warnSpy.mockRestore()
    }
  })
})
