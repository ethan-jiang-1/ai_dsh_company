// 探针 web 启动块的收成模块（2026-10-10 卡「两处重复收成模块，调用方行为不变」）。
// 状态：常驻
// 何时跑：改本文件或任何改用它的探针启动块后 → `npx vitest run tests/session/probe-web.spec.ts`（keyless）；
//   本模块**不被**旧的 smoke 目录直接跑，它是被 25 个真模型探针（probes/ 下所有起 web 的文件）import 的启动面。
//
// 为什么收成模块：每个探针各抄一份「起 web → 等 banner → 取 cookie → 发 client-request」，
//   同一段启动代码在 24 个文件里漂移（改一处 banner 正则要爬 24 遍）。
//
// **为什么 spawn/fetch 一律注入、本模块零 import**：`tests/repo/structure/layering.spec.ts` 把
//   `tools/lib/` 定为 keyless 纯逻辑缝（禁 child_process/http 等 builtin、禁 spawn/fetch 调用）。
//   本模块只造参数、解析 banner、拼请求体——真进程/真网络由调用方（probes/，本来就是驱动层）注入。
//   这不是妥协：spec 因此能直接 import 本模块做形状断言（卡内验收第 3 行）。
//
// 收成的边界（卡内「已知」列的既有差异——**全部当参数留下，不收成默认值**）：
//   - `rpcId` 前缀由调用方传入：`mip-` 同时用于 member-inquiry/member-interrupt，`tcp-` 同时用于
//     time-context/team-concurrency。按文件名推导会改掉现有 id（那是在改调用方可观察的行为）。
//   - 取 cookie 的 fetch 固定 15 秒超时（现有全部探针一致）；**RPC 默认不加**超时信号——只有
//     member-stale-write 后续 RPC 另有 30 秒，那是它的调用方自己传。
//   - 成功路径的 `console.log`（如 `web up`）留在调用方，本模块不新增输出。
//   - 进程参数/banner 正则/cookie 拼接/请求体形状逐字照抄现有探针，不"顺手改进"。
//
// 分层：`startWeb` 只起进程 + 解析 banner（dag-visual 到此为止，不取 cookie）；
//   `companyCookie` 做 token 交换；`companyRpc` 发请求。要用哪层调哪层，避免让调用方多走一步。

/** banner 行里唯一要认的那段：`http://127.0.0.1:<port>/?token=<token>`。 */
const BANNER_RE = /http:\/\/127\.0\.0\.1:(\d+)\/\?token=(\S+)/
const BOOT_TIMEOUT_MS = 120_000
const COOKIE_TIMEOUT_MS = 15_000

export interface SpawnedStreamLike {
  on: (event: 'data', listener: (chunk: string | Buffer) => void) => void
}

export interface SpawnedChildLike {
  stdout: SpawnedStreamLike
  stderr: SpawnedStreamLike
  on: (event: 'exit', listener: (code: number | null) => void) => void
  once: (event: 'error', listener: (error: Error) => void) => void
  kill?: (signal?: NodeJS.Signals | number) => unknown
}

export type SpawnProcessFn = (
  command: string,
  args: string[],
  options: { cwd: string; env: Record<string, string | undefined>; stdio: ['ignore', 'pipe', 'pipe'] },
) => SpawnedChildLike

export interface StartWebOptions {
  spawn: SpawnProcessFn
  root: string
  home?: string | undefined
  env?: Record<string, string | undefined>
  patch?: string | readonly string[] | undefined
  profile?: string
  port?: number
  onOutput?: ((text: string) => void) | undefined
}

export interface StartedWebInstance {
  child: SpawnedChildLike
  port: number
  token: string
  base: string
}

/**
 * 起一个 web 实例并等它的启动 banner。（进程启动器 `spawn` 由调用方注入——见文件头。）
 */
export function startWeb({
  spawn: spawnProcess,
  root,
  home,
  env = process.env,
  patch,
  profile = 'company',
  port = 0,
  onOutput,
}: StartWebOptions): Promise<StartedWebInstance> {
  const patches: string[] = patch === undefined ? [] : (typeof patch === 'string' ? [patch] : [...patch])
  const boot = profile === 'web' ? ['web'] : ['--profile', profile]
  const child = spawnProcess(process.execPath,
    ['--import', 'tsx/esm', 'vendor/dsh/apps/cli/src/bin.ts', ...boot,
      ...patches.flatMap(entry => ['--patch', entry]),
      '--', '--port', String(port), '--no-open'],
    { cwd: root, env: home === undefined ? { ...env } : { ...env, DSH_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  return new Promise((res, rej) => {
    const settle = <T>(fn: (val: T) => void) => (value: T): void => { clearTimeout(timer); fn(value) }
    const tail = (): string => output.trim() === '' ? '' : `；输出尾部：\n${output.slice(-2000)}`
    const on = (chunk: string | Buffer): void => {
      const text = String(chunk)
      // 输出上限 16000 字符（entry-probe-smoke 既有形态）：防失败路径上无界累积，成功路径无影响。
      output = `${output}${text}`.slice(-16_000)
      onOutput?.(text)
      const match = BANNER_RE.exec(output)
      if (match !== null) {
        settle(res)({ child, port: Number(match[1]), token: String(match[2]), base: `http://127.0.0.1:${String(match[1])}` })
      }
    }
    child.stdout.on('data', on)
    child.stderr.on('data', on)
    child.on('exit', (code) => {
      settle(rej)(new Error(`web 提前退出 ${String(code)}${tail()}`))
    })
    // spawn 失败（如 ENOENT）发 error 事件；不接会变成未处理异常（entry-probe-smoke 既有防护）。
    child.once('error', (error) => {
      settle(rej)(error)
    })
    const timer = setTimeout(() => {
      settle(rej)(new Error(`boot 超时：未在输出里读到 banner${tail()}`))
    }, BOOT_TIMEOUT_MS)
  })
}

export interface CookieFetchResponse {
  headers: { getSetCookie: () => string[] }
}

export type CookieFetchLike = (
  url: string,
  init: { redirect: 'manual'; signal: AbortSignal },
) => Promise<CookieFetchResponse>

export interface RpcFetchResponse {
  json: () => Promise<unknown>
}

export type RpcFetchLike = (
  url: string,
  init: {
    method: 'POST'
    headers: { 'content-type': string; cookie: string; connection?: string }
    body: string
    signal?: AbortSignal
  },
) => Promise<RpcFetchResponse>

/**
 * token 交换：用 banner 里的 token 换一个 cookie 串。（`fetch` 由调用方注入。）
 */
export async function companyCookie({
  fetch: fetchImpl,
  base,
  token,
  onEmptyCookie = 'join',
}: {
  fetch: CookieFetchLike
  base: string
  token: string
  onEmptyCookie?: 'join' | 'throw'
}): Promise<string> {
  const auth = await fetchImpl(`${base}/?token=${token}`, { redirect: 'manual', signal: AbortSignal.timeout(COOKIE_TIMEOUT_MS) })
  const cookies = auth.headers.getSetCookie().map(value => String(value.split(';')[0]))
  if (cookies.length === 0 && onEmptyCookie === 'throw') throw new Error('token 交换没有拿到 cookie')
  return cookies.join('; ')
}

export type CompanyRpcClient = (
  endpoint: string,
  args: Record<string, unknown>,
  options?: { signal?: AbortSignal | undefined },
) => Promise<unknown>

/**
 * 造一个 RPC 发送函数。（`fetch` 由调用方注入。）
 *
 * `connectionClose`：请求带 `Connection: close`，每次新建连接。用于「同一批并发读前刚有
 * 数秒空档」的车道：Node HTTP server 的 keepAliveTimeout 默认 5s，空闲连接会在下一批
 * 并发读刚复用时被服务端关闭，客户端看到 `fetch failed；cause=read ECONNRESET`。
 * 只改传输（不重试、不弱化断言），不是测试掩盖。
 */
export function companyRpc({
  fetch: fetchImpl,
  base,
  cookie,
  prefix,
  errorFallback = 'unknown',
  dumpBodyOnError = false,
  counter = { n: 0 },
  connectionClose = false,
}: {
  fetch: RpcFetchLike
  base: string
  cookie: string
  prefix: string
  errorFallback?: string
  dumpBodyOnError?: boolean
  counter?: { n: number }
  connectionClose?: boolean
}): CompanyRpcClient {
  return async (endpoint, args, { signal } = {}) => {
    const response = await fetchImpl(`${base}/api/${endpoint}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
        ...(connectionClose ? { connection: 'close' } : {}),
      },
      body: JSON.stringify({ type: 'client-request', rpcId: `${prefix}${String(++counter.n)}`, method: endpoint, payload: { args } }),
      ...(signal === undefined ? {} : { signal }),
    })
    const body = await response.json()
    const parsed = body as { result?: { ok?: unknown; value?: unknown; error?: { message?: unknown } } } | null | undefined
    if (parsed?.result?.ok !== true) {
      const msg = typeof parsed?.result?.error?.message === 'string'
        ? parsed.result.error.message
        : (dumpBodyOnError ? JSON.stringify(body).slice(0, 200) : errorFallback)
      throw new Error(`${endpoint}: ${msg}`)
    }
    return parsed.result.value
  }
}
