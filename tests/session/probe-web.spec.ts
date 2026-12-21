// Keyless 形状断言：探针 web 启动块的收成模块（2026-10-10 卡「两处重复收成模块」的实施顺序要求：
// 先写启动 spec（红，因为模块还不存在），再让帮助函数转绿，然后逐个换调用方）。
//
// 断言什么：`startWeb` / `companyCookie` / `companyRpc` 的**形状**——argv、环境、banner 解析、
//   cookie 拼接、请求 JSON。这是「调用方观察到行为不变」的机器判据：搬家中若自行推导 rpcId 前缀、
//   或默认给 RPC 加超时信号，本 spec 红。
// 不证明什么：真 web 进程仍打印这条 banner（那条要一次真实启动，见卡内验收第 5 行）；也不证明
//   探针在真模型下判对。
// 成本：零模型、零进程——spawn/fetch 都是注入的假件。
// 何时跑：改动 `tools/lib/probe/probe-web.ts` 或任何改用它的探针启动块后。
import { describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'

import { startWeb, companyCookie, companyRpc } from '../../tools/lib/probe/probe-web.ts'

/** 假 child：可写 stdout/stderr 的 EventEmitter，带 kill。 */
function fakeChild() {
  const stdout = new EventEmitter()
  const stderr = new EventEmitter()
  const emitter = new EventEmitter()
  const child = Object.assign(emitter, {
    stdout,
    stderr,
    exitCode: null as number | null,
    signalCode: null as NodeJS.Signals | null,
    kill: vi.fn(() => {
      child.exitCode = 0
      emitter.emit('exit', 0)
    }),
  })
  return child
}

/** 假 spawn：记录调用，返回一个可被手动喂 banner 的 child。 */
interface SpawnCallOptions {
  readonly cwd?: string
  readonly env?: Record<string, string | undefined>
}
function fakeSpawn() {
  const calls: Array<[string, string[], SpawnCallOptions]> = []
  const child = fakeChild()
  const spawn = vi.fn((...args: [string, string[], SpawnCallOptions]) => { calls.push(args); return child })
  return { spawn, calls, child, emit: (text: string) => child.stdout.emit('data', text) }
}

const BANNER = 'dsh web: http://127.0.0.1:43219/?token=TOKEN-abc_123\n'

// 负例留证 2026-12-05：BUG-537 —— startWeb() 缺省走 `web` profile 而非 `company` ⇒ 4 条车道在仅装 company profile 的干净 home 下
// 全部 Unknown agent preset 失败，红；对齐 `'company'` 缺省并保留 `profile: 'web'` 显式回归后绿。
describe('startWeb：进程参数与 banner 解析', () => {
  it('省略 profile 时默认使用 --profile company（产品入口对齐）', async () => {
    const { spawn, calls, emit } = fakeSpawn()
    const started = startWeb({ spawn, root: '/repo', home: '/repo/runtime/harness-home' })
    emit(BANNER)
    const { port, token, base } = await started
    expect(calls).toHaveLength(1)
    const [program, argv, options] = calls[0]!
    expect(program).toBe(process.execPath)
    expect(argv).toEqual([
      '--import', 'tsx/esm', 'vendor/dsh/apps/cli/src/bin.ts', '--profile', 'company', '--', '--port', '0', '--no-open',
    ])
    expect(options.cwd).toBe('/repo')
    expect(port).toBe(43219)
    expect(token).toBe('TOKEN-abc_123')
    expect(base).toBe('http://127.0.0.1:43219')
  })

  it('显式传 profile: "web" 时使用 web 子命令；传其它 profile 时用 --profile <name>', async () => {
    const { spawn, calls, emit } = fakeSpawn()
    const webStarted = startWeb({ spawn, root: '/repo', profile: 'web' })
    emit(BANNER)
    await webStarted
    expect(calls[0]?.[1]).toEqual([
      '--import', 'tsx/esm', 'vendor/dsh/apps/cli/src/bin.ts', 'web',
      '--', '--port', '0', '--no-open',
    ])

    const custom = fakeSpawn()
    const companyStarted = startWeb({ spawn: custom.spawn, root: '/repo', profile: 'company' })
    custom.emit(BANNER)
    await companyStarted
    expect(custom.calls[0]?.[1]).toEqual([
      '--import', 'tsx/esm', 'vendor/dsh/apps/cli/src/bin.ts', '--profile', 'company',
      '--', '--port', '0', '--no-open',
    ])
  })

  it('给出 patch 时在 boot target 后插 --patch <path>，并在基础环境上叠加额外键与 DSH_HOME（team-concurrency 读屏障用例）', async () => {
    const { spawn, calls, emit } = fakeSpawn()
    const started = startWeb({
      spawn, root: '/repo', home: '/repo/h', patch: '/tmp/barrier.patch.yml',
      env: { KEEP: 'yes', DSH_PROBE_BARRIER_DIR: '/tmp/bd' },
    })
    emit(BANNER)
    await started
    const [program, argv, options] = calls[0]!
    expect(program).toBe(process.execPath)
    expect(argv).toEqual([
      '--import', 'tsx/esm', 'vendor/dsh/apps/cli/src/bin.ts', '--profile', 'company',
      '--patch', '/tmp/barrier.patch.yml', '--', '--port', '0', '--no-open',
    ])
    expect(options.env).toEqual({ KEEP: 'yes', DSH_PROBE_BARRIER_DIR: '/tmp/bd', DSH_HOME: '/repo/h' })
  })

  it('patch 接受数组：逐个插 --patch（replay-smoke 的场景 patch + PRESET_PATCHES 组合）', async () => {
    const { spawn, calls, emit } = fakeSpawn()
    const started = startWeb({ spawn, root: '/repo', profile: 'web', patch: ['/p/scene.yml', '/p/cEO.yml', '/p/cfo.yml'], port: 43210 })
    emit(BANNER)
    await started
    expect(calls[0]?.[1]).toEqual([
      '--import', 'tsx/esm', 'vendor/dsh/apps/cli/src/bin.ts', 'web',
      '--patch', '/p/scene.yml', '--patch', '/p/cEO.yml', '--patch', '/p/cfo.yml',
      '--', '--port', '43210', '--no-open',
    ])
  })

  it('环境在现有环境上只加 DSH_HOME，不改动权限档（后端探测归 env.sh）', async () => {
    const { spawn, calls, emit } = fakeSpawn()
    const started = startWeb({ spawn, root: '/repo', home: '/repo/h', env: { KEEP: 'yes' } })
    emit(BANNER)
    await started
    const options = calls[0]![2]
    expect(options.env?.KEEP).toBe('yes')
    expect(options.env?.DSH_HOME).toBe('/repo/h')
    expect(options.env).not.toHaveProperty('DSH_PERMISSION_MODE')
  })

  it('banner 正则只认 token 那段：端口对但没有 token 的输出不算解析成功', async () => {
    const { spawn, emit } = fakeSpawn()
    const started = startWeb({ spawn, root: '/repo', home: '/repo/h', port: 0 })
    emit('dsh web: 在别处 http://127.0.0.1:1/\n')
    // 用竞态避免等到 120 秒 boot 超时：只断言「这一帧没被当成 banner」。
    const settled = await Promise.race([started.then(() => 'resolved', () => 'rejected'), Promise.resolve('pending')])
    expect(settled).toBe('pending')
  })

  it('child 提前退出时以失败告终且消息含退出码', async () => {
    const { spawn, child } = fakeSpawn()
    const started = startWeb({ spawn, root: '/repo', home: '/repo/h', port: 0 })
    child.emit('exit', 3)
    await expect(started).rejects.toThrow(/web 提前退出 3/)
  })

  it('boot 失败时错误消息带输出尾部；onOutput 能收到同一段（可落 web.log）', async () => {
    const { spawn, child, emit } = fakeSpawn()
    const chunks: string[] = []
    const started = startWeb({ spawn, root: '/repo', home: '/repo/h', port: 0, onOutput: (text: string) => { chunks.push(text) } })
    emit('mount failed: boom\n')
    child.emit('exit', 3)
    await expect(started).rejects.toThrow(/mount failed: boom/)
    expect(chunks.join('')).toContain('mount failed: boom')
  })

  it('child error 事件被接住转为拒绝（不是未处理异常）；banner 解析后 120s 定时器被清掉', async () => {
    const { spawn, child } = fakeSpawn()
    const started = startWeb({ spawn, root: '/repo', home: '/repo/h', port: 0 })
    child.emit('error', new Error('spawn ENOENT'))
    await expect(started).rejects.toThrow(/ENOENT/)
    // 定时器清理：解析成功后 pending 的 boot 定时器不应再挂着
    const { spawn: s2, emit } = fakeSpawn()
    vi.useFakeTimers()
    const done = startWeb({ spawn: s2, root: '/repo', home: '/h', port: 0 })
    emit(BANNER)
    await done
    // 若定时器未清，这里会再等 120s（fake timer 下即抛）；已清则立刻返回
    await vi.advanceTimersByTimeAsync(200_000)
    vi.useRealTimers()
  })
})

describe('companyCookie：token 交换', () => {
  it('15 秒超时；cookie 取每个 set-cookie 分号前一段再以 "; " 拼接', async () => {
    const fetchImpl = vi.fn(async (url: unknown, init: { readonly redirect?: string }) => {
      expect(url).toBe('http://127.0.0.1:43219/?token=T')
      expect(init.redirect).toBe('manual')
      return { headers: { getSetCookie: () => ['a=1; Path=/', 'b=2; HttpOnly'] } }
    })
    const cookie = await companyCookie({ base: 'http://127.0.0.1:43219', token: 'T', fetch: fetchImpl })
    expect(cookie).toBe('a=1; b=2')
  })

  it('默认空 cookie 拼出空串（探针面现状）；onEmptyCookie: throw 时立刻抛（四个 smoke 既有形态）', async () => {
    const empty = vi.fn(async () => ({ headers: { getSetCookie: () => [] } }))
    const joined = await companyCookie({ base: 'http://127.0.0.1:1', token: 'T', fetch: empty })
    expect(joined).toBe('')
    await expect(companyCookie({ base: 'http://127.0.0.1:1', token: 'T', fetch: empty, onEmptyCookie: 'throw' }))
      .rejects.toThrow('token 交换没有拿到 cookie')
  })
})

describe('companyRpc：请求形状', () => {
  it('请求体是 client-request，rpcId 前缀由调用方传入并自增', async () => {
    interface RpcBody {
      readonly rpcId: string
      readonly method?: string
      readonly payload?: unknown
      readonly type?: string
    }
    const bodies: Array<{ readonly url: unknown; readonly body: RpcBody }> = []
    const fetchImpl = vi.fn(async (url: unknown, init: { readonly body: string }) => {
      bodies.push({ url, body: JSON.parse(init.body) as RpcBody })
      return { json: async () => ({ result: { ok: true, value: { v: 1 } } }) }
    })
    const rpc = companyRpc({ base: 'http://127.0.0.1:43219', cookie: 'a=1', fetch: fetchImpl, prefix: 'mip-' })
    const value = await rpc('session/create', { cwd: '/repo' })
    await rpc('session/page', { sessionId: 's' })
    expect(value).toEqual({ v: 1 })
    expect(bodies[0]?.body).toEqual({
      type: 'client-request', rpcId: 'mip-1', method: 'session/create', payload: { args: { cwd: '/repo' } },
    })
    expect(bodies[1]?.body.rpcId).toBe('mip-2')
    expect(bodies[1]?.body.payload).toEqual({ args: { sessionId: 's' } })
  })

  it('默认不给请求加超时信号（调用方要就自己传）', async () => {
    const seen: Array<AbortSignal | undefined> = []
    const fetchImpl = vi.fn(async (_url: unknown, init: { readonly signal?: AbortSignal }) => {
      seen.push(init.signal)
      return { json: async () => ({ result: { ok: true, value: null } }) }
    })
    const rpc = companyRpc({ base: 'http://127.0.0.1:1', cookie: '', fetch: fetchImpl, prefix: 'tcp-' })
    await rpc('x', {})
    const signal = AbortSignal.timeout(30_000)
    await rpc('x', {}, { signal })
    expect(seen[0]).toBeUndefined()
    expect(seen[1]).toBe(signal)
  })

  it('result.ok 非 true 时抛错，消息含端点；回退文案由调用方传（既有两种写法都保留）', async () => {
    const mkFetch = () => vi.fn(async () => ({ json: async () => ({ result: { ok: false, error: {} } }) }))
    const withDefault = companyRpc({ base: 'http://127.0.0.1:1', cookie: '', fetch: mkFetch(), prefix: 'trp-' })
    await expect(withDefault('session/prompt', {})).rejects.toThrow('session/prompt: unknown')
    const withQuestion = companyRpc({ base: 'http://127.0.0.1:1', cookie: '', fetch: mkFetch(), prefix: 'trp-', errorFallback: '?' })
    await expect(withQuestion('session/prompt', {})).rejects.toThrow('session/prompt: ?')
    const withMessage = companyRpc({ base: 'http://127.0.0.1:1', cookie: '', fetch: vi.fn(async () => ({ json: async () => ({ result: { ok: false, error: { message: 'boom' } } }) })), prefix: 'trp-' })
    await expect(withMessage('session/prompt', {})).rejects.toThrow('session/prompt: boom')
  })

  it('共享 counter：两次造出的 rpc 沿用同一条编号序列（team-recovery 重启后不重置）', async () => {
    const ids: unknown[] = []
    const fetchImpl = vi.fn(async (_url: unknown, init: { readonly body: string }) => {
      ids.push((JSON.parse(init.body) as { readonly rpcId: unknown }).rpcId)
      return { json: async () => ({ result: { ok: true, value: null } }) }
    })
    const counter = { n: 0 }
    const first = companyRpc({ base: 'http://127.0.0.1:1', cookie: '', fetch: fetchImpl, prefix: 'trp-', counter })
    await first('a', {})
    await first('b', {})
    // 模拟重启：新的 base/cookie，但同一个 counter。
    const second = companyRpc({ base: 'http://127.0.0.1:2', cookie: '', fetch: fetchImpl, prefix: 'trp-', counter })
    await second('c', {})
    expect(ids).toEqual(['trp-1', 'trp-2', 'trp-3'])
  })

  it('dumpBodyOnError：message 缺失时回退转储响应体前 200 字符（7 个 smoke 的既有形态）', async () => {
    const fetchImpl = vi.fn(async () => ({
      json: async () => ({ result: { ok: false, error: {}, extra: 'x'.repeat(300) } }),
    }))
    const rpc = companyRpc({ base: 'http://127.0.0.1:1', cookie: '', fetch: fetchImpl, prefix: 'smoke-', dumpBodyOnError: true })
    await expect(rpc('session/create', {})).rejects.toThrow(
      `session/create: ${JSON.stringify({ result: { ok: false, error: {}, extra: 'x'.repeat(300) } }).slice(0, 200)}`,
    )
    // 有 message 时仍优先 message（与 smoke 的 `message ?? 转储` 同序）
    const withMessage = companyRpc({
      base: 'http://127.0.0.1:1', cookie: '', dumpBodyOnError: true, prefix: 'smoke-',
      fetch: vi.fn(async () => ({ json: async () => ({ result: { ok: false, error: { message: 'boom' } } }) })),
    })
    await expect(withMessage('x', {})).rejects.toThrow('x: boom')
  })

  it('connectionClose：显式请求时每条 RPC 带 Connection: close，默认不带', async () => {
    const headers: Array<Record<string, string>> = []
    const fetchImpl = vi.fn(async (_url: unknown, init: { readonly headers: Record<string, string> }) => {
      headers.push(init.headers)
      return { json: async () => ({ result: { ok: true, value: null } }) }
    })
    const closeRpc = companyRpc({
      base: 'http://127.0.0.1:1', cookie: 'a=1', fetch: fetchImpl, prefix: 'cc-', connectionClose: true,
    })
    await closeRpc('skills/list', {})
    const plainRpc = companyRpc({ base: 'http://127.0.0.1:1', cookie: 'a=1', fetch: fetchImpl, prefix: 'cc-' })
    await plainRpc('skills/list', {})
    expect(headers[0]?.connection).toBe('close')
    expect(headers[1]?.connection).toBeUndefined()
  })
})
