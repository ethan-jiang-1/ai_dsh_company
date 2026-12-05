/**
 * Generic CDP driver: launch a throwaway headless Chrome against a URL,
 * connect over the Chrome DevTools Protocol, and expose evaluate/click plus
 * the page's own console problems and uncaught exceptions.
 *
 * This module is project-agnostic — copy it into any repo that ships a web
 * UI and write a scenario against it (see probes/browser-visual/cdp-probe.mjs for the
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
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertAttachPort } from '../lib/probe/cdp-attach.mjs';

const CHROME_CANDIDATES = [
  process.env.DSH_PROBE_CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(Boolean);

export function findChromeBinary() {
  return CHROME_CANDIDATES.find(candidate => fs.existsSync(candidate));
}

/**
 * Open the CDP session over a resolved page target and return the probe-facing face.
 *
 * Launch and attach share this one implementation: the socket setup, console/exception
 * capture, the 20s send timeout and the Runtime/Page enable handshake must not drift
 * between them. The caller owns the browser process; `close` closes only this socket.
 *
 * @param {{ webSocketDebuggerUrl: string }} target - a `/json/list` page entry.
 * @returns {Promise<object>} { ws, problems, exceptions, evaluate, click, screenshot, close }
 */
async function connectSession(target) {
  const problems = [];
  const exceptions = [];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('CDP websocket failed')) });

  let seq = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id !== undefined && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
      return;
    }
    if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
      const text = message.params.args.map(arg => arg.value ?? arg.description ?? '').join(' ');
      problems.push(`console.${message.params.type}: ${text.slice(0, 300)}`);
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails;
      exceptions.push(`exception: ${(details.exception?.description ?? details.text).slice(0, 300)}`);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
    // A dropped CDP socket must fail the call, not hang the probe forever.
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        resolve({ result: { exceptionDetails: { text: `CDP evaluate timed out: ${method}` } } });
      }
    }, 20000);
  });

  await send('Runtime.enable');
  await send('Page.enable');

  // Local extension (2026-10-20): failure evidence needs a screenshot from the same page the
  // probe inspected; a second browser would prove nothing. This does not change the driver's
  // navigation/evaluate contract.
  const screenshot = async (file) => {
    const reply = await send('Page.captureScreenshot', { format: 'png' });
    const data = reply.result?.data;
    if (typeof data !== 'string') return false;
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    return true;
  };

  // Local extension (W4): multi-viewport layout & responsive geometry audit inside one session.
  const setViewport = async (width, height) => {
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
  };

  const evaluate = async (expression) => {
    const reply = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (reply.result?.exceptionDetails !== undefined) {
      return { error: reply.result.exceptionDetails.exception?.description ?? reply.result.exceptionDetails.text };
    }
    return reply.result?.result?.value;
  };
  // 真实键盘输入：Enter 是「发消息 / 跑命令」的唯一入口，合成 DOM 事件不算（React/lexical 会忽略 untrusted）。
  const KEY_CODES = { Enter: 13, Tab: 9, Escape: 27, ArrowUp: 38, ArrowDown: 40 }
  const pressKey = async (key) => {
    const virtualKeyCode = KEY_CODES[key]
    if (virtualKeyCode === undefined) return 'unsupported'
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: virtualKeyCode, nativeVirtualKeyCode: virtualKeyCode })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: virtualKeyCode, nativeVirtualKeyCode: virtualKeyCode })
    return 'pressed'
  }
  const click = async (selector) => evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (el === null) return 'no-element';
    el.click();
    return 'clicked';
  })()`);
  const typeText = async (text) => {
    await send('Input.insertText', { text: String(text) });
    return 'typed';
  };
  const clickAt = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    return 'clicked';
  };

  return { ws, problems, exceptions, evaluate, click, pressKey, typeText, clickAt, screenshot, setViewport, close: () => ws.close() };
}

/**
 * Launch a throwaway headless Chrome and attach to its page target.
 * @param {object} options
 * @param {string} options.url - the page to load (include any auth token).
 * @param {string} [options.chromeBin] - browser binary; auto-detected when absent.
 * @param {string} [options.windowSize] - `--window-size` value; default `1600,1000`.
 * @param {number} [options.bootTimeoutMs] - how long to wait for CDP + the page.
 * @returns {Promise<object>} handle: { evaluate, click, consoleProblems, exceptions, close }.
 */
export async function launchCdpBrowser({ url, chromeBin, windowSize = '1600,1000', bootTimeoutMs = 20000 } = {}) {
  const bin = chromeBin ?? findChromeBinary();
  if (bin === undefined) throw new Error('no Chrome/Edge binary found (set DSH_PROBE_CHROME)');
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-driver-'));
  const chrome = spawn(bin, [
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
  ], { stdio: 'ignore' });

  const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) });

  // Port 0: the OS picks the debugging port and Chrome writes it here.
  let cdpPort = null;
  for (let i = 0; i < 40 && cdpPort === null; i++) {
    try {
      cdpPort = Number(fs.readFileSync(path.join(profileDir, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
    } catch {}
    if (cdpPort === null) await sleep(250);
  }
  if (cdpPort === null) throw new Error('DevToolsActivePort never appeared');

  let target = undefined;
  for (let i = 0; i < 20 && target === undefined; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      target = list.find(entry => entry.type === 'page' && entry.webSocketDebuggerUrl !== undefined);
    } catch {}
    if (target === undefined) await sleep(500);
  }
  if (target === undefined) throw new Error('no CDP page target appeared');

  const session = await connectSession(target);

  const handle = {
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
    close: () => { chrome.kill() },
  };
  handle.settle = async () => {
    chrome.kill();
    // Chrome releases the throwaway profile asynchronously; a plain settle —
    // an unref'd timer would let node drain the loop before this resolves.
    await new Promise((resolve) => { setTimeout(resolve, 1200) });
    try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }) } catch {}
  };
  void bootTimeoutMs;
  return handle;
}

/**
 * Attach to an already-running Chrome DevTools endpoint (no launch, no navigation).
 *
 * Use this when the user has a live Web GUI open and the question is "why did *that*
 * page break" — a second throwaway browser proves nothing about the tab the user saw.
 * The page target is selected by `urlIncludes` when given, else the first `page`
 * target; the returned handle's `settle` only closes the WebSocket and never kills
 * the user's browser.
 *
 * @param {object} options
 * @param {number} options.port - DevTools HTTP port, e.g. 9222.
 * @param {string} [options.urlIncludes] - pick the page whose URL contains this.
 * @param {number} [options.bootTimeoutMs] - max wait for a page target.
 * @returns {Promise<object>} same evaluate/click/screenshot/console/exceptions shape.
 */
export async function attachCdpBrowser({ port, urlIncludes, bootTimeoutMs = 20000 } = {}) {
  assertAttachPort(port);
  const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) });
  let target;
  const deadline = Date.now() + bootTimeoutMs;
  while (target === undefined && Date.now() < deadline) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const pages = list.filter(entry => entry.type === 'page' && entry.webSocketDebuggerUrl !== undefined);
      target = urlIncludes === undefined ? pages[0] : pages.find(entry => String(entry.url ?? '').includes(urlIncludes));
      if (target === undefined && urlIncludes === undefined) target = pages.find(entry => /^https?:/.test(String(entry.url ?? '')));
    } catch {}
    if (target === undefined) await sleep(250);
  }
  if (target === undefined) throw new Error(`no attachable page target on port ${port}${urlIncludes === undefined ? '' : ` matching ${urlIncludes}`}`);

  const session = await connectSession(target);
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
    pageUrl: target.url,
    attached: true,
    close: session.close,
    settle: async () => { session.close() },
  };
}
