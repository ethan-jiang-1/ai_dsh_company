/**
 * Generic CDP driver: launch a throwaway headless Chrome against a URL,
 * connect over the Chrome DevTools Protocol, and expose evaluate/click plus
 * the page's own console problems and uncaught exceptions.
 *
 * This module is project-agnostic — copy it into any repo that ships a web
 * UI and write a scenario against it (see probes/browser-visual/cdp-probe.ts for the
 * loop-advisor scenario and docs/guides/cdp-probe.md for the pattern and the
 * environment gotchas this driver already handles).
 *
 * Hard-won rules encoded here (break them and the probe lies or hangs):
 * 1. `--remote-debugging-port=0` + read the real port from DevToolsActivePort
 *    in the profile dir. A fixed port collides with an orphaned previous
 *    probe's Chrome, and the probe then silently inspects that zombie's stale
 *    page instead of the fresh one it launched.
 * 2. `--no-sandbox` and the GPU/crashpad disable flags: restricted
 *    environments (CI, agent sandboxes) cannot initialize Chrome's internal
 *    sandbox, and the GPU process dies with "GPU process isn't usable".
 * 3. A desktop `--window-size`: headless defaults to 800x600, and responsive
 *    UIs present completely different layouts on narrow frames — the probe
 *    would test a product no real user sits on.
 * 4. Never use --virtual-time-budget on a page with a live websocket: page
 *    events keep resetting virtual time and the dump never happens. Use a
 *    real-time budget and poll.
 * 5. Every CDP evaluate races a timeout: a dropped socket must fail the call,
 *    not hang the probe forever.
 */
import { type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { assertAttachPort } from '../lib/probe/cdp-attach.ts'
import { unknownText } from '../lib/core/window-contract.ts'
import { signalProcessGroup, spawnDetached, terminateProcessGroup } from './process-group.ts'

export interface CdpTargetEntry {
  readonly type?: string
  readonly url?: string
  readonly webSocketDebuggerUrl?: string
}

interface CdpExceptionDetails {
  readonly text: string
  readonly exception?: { readonly description?: string }
}

interface CdpSocketMessage {
  readonly id?: number
  readonly method?: string
  readonly params?: {
    readonly type?: string
    readonly args?: readonly { readonly value?: unknown; readonly description?: string }[]
    readonly exceptionDetails?: CdpExceptionDetails
  }
  readonly result?: {
    readonly data?: unknown
    readonly exceptionDetails?: CdpExceptionDetails
    readonly result?: { readonly value?: unknown }
  }
}

export interface CdpLaunchOptions {
  readonly url: string
  readonly chromeBin?: string
  readonly windowSize?: string
  readonly bootTimeoutMs?: number
}

export interface CdpAttachOptions {
  readonly port: number
  readonly urlIncludes?: string
  readonly bootTimeoutMs?: number
}

export interface CdpBrowserHandle {
  readonly evaluate: (expression: string) => Promise<unknown>
  readonly click: (selector: string) => Promise<unknown>
  readonly pressKey: (key: string) => Promise<'pressed' | 'unsupported'>
  readonly typeText: (text: string) => Promise<'typed'>
  readonly clickAt: (x: number, y: number) => Promise<'clicked'>
  readonly screenshot: (file: string) => Promise<boolean>
  readonly setViewport: (width: number, height: number) => Promise<void>
  readonly consoleProblems: string[]
  readonly exceptions: string[]
  readonly profileDir?: string
  readonly pageUrl?: string
  readonly attached?: boolean
  readonly close: () => void
  readonly settle: () => Promise<void>
}

const CHROME_CANDIDATES = [
  process.env.DSH_PROBE_CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter((candidate): candidate is string => typeof candidate === 'string' && candidate !== '')

export function findChromeBinary(): string | undefined {
  return CHROME_CANDIDATES.find(candidate => fs.existsSync(candidate))
}

const KEY_CODES: Record<string, number> = { Enter: 13, Tab: 9, Escape: 27, ArrowUp: 38, ArrowDown: 40 }

/**
 * Open the CDP session over a resolved page target and return the probe-facing face.
 *
 * Launch and attach share this one implementation: the socket setup, console/exception
 * capture, the 20s send timeout and the Runtime/Page enable handshake must not drift
 * between them. The caller owns the browser process; `close` closes only this socket.
 */
async function connectSession(target: { readonly webSocketDebuggerUrl: string }) {
  const problems: string[] = []
  const exceptions: string[] = []
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise<void>((resolvePromise, reject) => {
    ws.onopen = () => { resolvePromise() }
    ws.onerror = () => { reject(new Error('CDP websocket failed')) }
  })

  let seq = 0
  const pending = new Map<number, (msg: CdpSocketMessage) => void>()
  ws.onmessage = (event: MessageEvent<unknown>) => {
    const rawData = typeof event.data === 'string' ? event.data : String(event.data)
    const message = JSON.parse(rawData) as CdpSocketMessage
    if (message.id !== undefined) {
      const handler = pending.get(message.id)
      if (handler !== undefined) {
        handler(message)
        pending.delete(message.id)
        return
      }
    }
    if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params?.type ?? '')) {
      const text = (message.params?.args ?? [])
        .map(arg => unknownText(arg.value, arg.description ?? ''))
        .join(' ')
      problems.push(`console.${String(message.params?.type)}: ${text.slice(0, 300)}`)
    }
    if (message.method === 'Runtime.exceptionThrown' && message.params?.exceptionDetails !== undefined) {
      const details = message.params.exceptionDetails
      exceptions.push(`exception: ${(details.exception?.description ?? details.text).slice(0, 300)}`)
    }
  }
  const send = (method: string, params: Record<string, unknown> = {}): Promise<CdpSocketMessage> =>
    new Promise((resolvePromise) => {
      const id = ++seq
      pending.set(id, resolvePromise)
      ws.send(JSON.stringify({ id, method, params }))
      // A dropped CDP socket must fail the call, not hang the probe forever.
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id)
          resolvePromise({ result: { exceptionDetails: { text: `CDP evaluate timed out: ${method}` } } })
        }
      }, 20000)
    })

  await send('Runtime.enable')
  await send('Page.enable')

  // Local extension (2026-10-20): failure evidence needs a screenshot from the same page the
  // probe inspected; a second browser would prove nothing. This does not change the driver's
  // navigation/evaluate contract.
  const screenshot = async (file: string): Promise<boolean> => {
    const reply = await send('Page.captureScreenshot', { format: 'png' })
    const data = reply.result?.data
    if (typeof data !== 'string') return false
    fs.writeFileSync(file, Buffer.from(data, 'base64'))
    return true
  }

  // Local extension (W4): multi-viewport layout & responsive geometry audit inside one session.
  const setViewport = async (width: number, height: number): Promise<void> => {
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    })
  }

  const evaluate = async (expression: string): Promise<unknown> => {
    const reply = await send('Runtime.evaluate', { expression, returnByValue: true })
    if (reply.result?.exceptionDetails !== undefined) {
      return { error: reply.result.exceptionDetails.exception?.description ?? reply.result.exceptionDetails.text }
    }
    return reply.result?.result?.value
  }
  // 真实键盘输入：Enter 是「发消息 / 跑命令」的唯一入口，合成 DOM 事件不算（React/lexical 会忽略 untrusted）。
  const pressKey = async (key: string): Promise<'pressed' | 'unsupported'> => {
    const virtualKeyCode = KEY_CODES[key]
    if (virtualKeyCode === undefined) return 'unsupported'
    await send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code: key,
      windowsVirtualKeyCode: virtualKeyCode,
      nativeVirtualKeyCode: virtualKeyCode,
    })
    await send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code: key,
      windowsVirtualKeyCode: virtualKeyCode,
      nativeVirtualKeyCode: virtualKeyCode,
    })
    return 'pressed'
  }
  const click = async (selector: string): Promise<unknown> => evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (el === null) return 'no-element';
    el.click();
    return 'clicked';
  })()`)
  const typeText = async (text: string): Promise<'typed'> => {
    await send('Input.insertText', { text })
    return 'typed'
  }
  const clickAt = async (x: number, y: number): Promise<'clicked'> => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
    return 'clicked'
  }

  return {
    ws,
    problems,
    exceptions,
    evaluate,
    click,
    pressKey,
    typeText,
    clickAt,
    screenshot,
    setViewport,
    close: () => { ws.close() },
  }
}

/** Launch a throwaway headless Chrome and attach to its page target. */
export async function launchCdpBrowser({
  url,
  chromeBin,
  windowSize = '1600,1000',
  bootTimeoutMs = 20000,
}: CdpLaunchOptions): Promise<CdpBrowserHandle> {
  const bin = chromeBin ?? findChromeBinary()
  if (bin === undefined) throw new Error('no Chrome/Edge binary found (set DSH_PROBE_CHROME)')
  const sleep = (ms: number): Promise<void> => new Promise((resolvePromise) => { setTimeout(resolvePromise, ms) })

  /**
   * 拉起一次 Chrome 并等 `DevToolsActivePort` 落盘（BUG-645）。
   * @param profileDir - 本次启动的一次性 profile。
   * @returns Chrome 子进程与 CDP 端口。
   * @throws 端口始终不出现——错误里带 Chrome 的退出码/信号，别只留一句"没出现"。
   */
  const startChrome = async (profileDir: string): Promise<{ chrome: ChildProcess; cdpPort: number }> => {
    const chrome = spawnDetached(bin, [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-software-rasterizer',
      '--disable-dev-shm-usage',
      '--disable-crash-reporter',
      `--crash-dumps-dir=${profileDir}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      // macOS 钥匙串：Chrome 默认用系统 keychain 存 "Chrome Safe Storage"。本驱动从 DSH 的
      // 沙箱化 bash 里拉起 Chrome（seatbelt 挡掉 securityd；同类证据：本 shell 里 `log show`
      // 直接报 "Cannot run while sandboxed"），Chrome 找不到可用钥匙串就弹系统框
      // 「A keychain cannot be found to store "Chrome"」并索要密码（Reset To Defaults）——
      // 2026-11-06 用户报「老是弹、修很多次没用」。这两枚开关 = Playwright 自家 launcher 的
      // 默认参数（playwright-core coreBundle 的 chromium args），让 Chrome 完全不碰 OS 钥匙串：
      // 一次性 profile 改用内置 basic store + mock keychain。
      '--password-store=basic',
      '--use-mock-keychain',
      '--remote-debugging-port=0',
      `--window-size=${windowSize}`,
      url,
    ], { stdio: 'ignore' })
    let exitInfo: { code: number | null; signal: NodeJS.Signals | null } | null = null
    chrome.once('exit', (code, signal) => { exitInfo = { code, signal } })
    // Port 0: the OS picks the debugging port and Chrome writes it here.
    let cdpPort: number | null = null
    for (let i = 0; i < 40 && cdpPort === null; i++) {
      try {
        const firstLine = fs.readFileSync(path.join(profileDir, 'DevToolsActivePort'), 'utf8').split('\n')[0] ?? ''
        cdpPort = Number(firstLine)
      } catch { /* DevToolsActivePort not yet flushed */ }
      if (cdpPort === null) await sleep(250)
    }
    if (cdpPort === null) {
      await terminateProcessGroup(chrome, { graceMs: 1_000 })
      throw new Error(`DevToolsActivePort never appeared (chrome exit=${JSON.stringify(exitInfo)})`)
    }
    return { chrome, cdpPort }
  }

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-driver-'))
  // BUG-645：Chrome 偶发启动失败（连跑多档车道时实测过 `DevToolsActivePort never appeared`）——
  // 一次性 profile 相互独立，直接换一个 profile 重试一次即可，不必让整条车道红在启动阶段。
  let started: { chrome: ChildProcess; cdpPort: number }
  try {
    started = await startChrome(profileDir)
  } catch {
    await sleep(600)
    started = await startChrome(profileDir)
  }
  const { chrome, cdpPort } = started

  let target: (CdpTargetEntry & { webSocketDebuggerUrl: string }) | undefined
  let session: Awaited<ReturnType<typeof connectSession>>
  try {
    for (let i = 0; i < 20 && target === undefined; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${String(cdpPort)}/json/list`)).json() as CdpTargetEntry[]
        const matched = list.find(entry => entry.type === 'page' && entry.webSocketDebuggerUrl !== undefined)
        if (matched !== undefined && matched.webSocketDebuggerUrl !== undefined) {
          target = { ...matched, webSocketDebuggerUrl: matched.webSocketDebuggerUrl }
        }
      } catch { /* CDP HTTP endpoint not listening yet */ }
      if (target === undefined) await sleep(500)
    }
    if (target === undefined) throw new Error('no CDP page target appeared')

    session = await connectSession(target)
  } catch (error) {
    await terminateProcessGroup(chrome, { graceMs: 800, postKillWaitMs: 500 })
    throw error
  }

  void bootTimeoutMs
  return {
    evaluate: session.evaluate,
    click: session.click,
    pressKey: session.pressKey,
    typeText: session.typeText,
    clickAt: session.clickAt,
    screenshot: session.screenshot,
    setViewport: session.setViewport,
    consoleProblems: session.problems,
    exceptions: session.exceptions,
    profileDir,
    close: () => { signalProcessGroup(chrome, 'SIGTERM') },
    settle: async () => {
      await terminateProcessGroup(chrome, { graceMs: 1_200, postKillWaitMs: 800 })
      try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }) } catch { /* ignore cleanup race */ }
    },
  }
}

/**
 * Attach to an already-running Chrome DevTools endpoint (no launch, no navigation).
 *
 * Use this when the user has a live Web GUI open and the question is "why did *that*
 * page break" — a second throwaway browser proves nothing about the tab the user saw.
 * The page target is selected by `urlIncludes` when given, else the first `page`
 * target; the returned handle's `settle` only closes the WebSocket and never kills
 * the user's browser.
 */
export async function attachCdpBrowser({
  port,
  urlIncludes,
  bootTimeoutMs = 20000,
}: CdpAttachOptions): Promise<CdpBrowserHandle> {
  assertAttachPort(port)
  const sleep = (ms: number): Promise<void> => new Promise((resolvePromise) => { setTimeout(resolvePromise, ms) })
  let target: (CdpTargetEntry & { webSocketDebuggerUrl: string }) | undefined
  const deadline = Date.now() + bootTimeoutMs
  while (target === undefined && Date.now() < deadline) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${String(port)}/json/list`)).json() as CdpTargetEntry[]
      const pages = list.filter(
        (entry): entry is CdpTargetEntry & { webSocketDebuggerUrl: string } =>
          entry.type === 'page' && entry.webSocketDebuggerUrl !== undefined,
      )
      target = urlIncludes === undefined
        ? pages[0]
        : pages.find(entry => (entry.url ?? '').includes(urlIncludes))
      if (target === undefined && urlIncludes === undefined) {
        target = pages.find(entry => /^https?:/.test(entry.url ?? ''))
      }
    } catch { /* CDP HTTP endpoint not ready yet */ }
    if (target === undefined) await sleep(250)
  }
  if (target === undefined) {
    throw new Error(`no attachable page target on port ${String(port)}${urlIncludes === undefined ? '' : ` matching ${urlIncludes}`}`)
  }

  const session = await connectSession(target)
  return {
    evaluate: session.evaluate,
    click: session.click,
    pressKey: session.pressKey,
    typeText: session.typeText,
    clickAt: session.clickAt,
    screenshot: session.screenshot,
    setViewport: session.setViewport,
    consoleProblems: session.problems,
    exceptions: session.exceptions,
    ...(target.url === undefined ? {} : { pageUrl: target.url }),
    attached: true,
    close: session.close,
    settle: (): Promise<void> => { session.close(); return Promise.resolve() },
  }
}
