/**
 * 极薄可复用 Playwright 探索会话脚手架（tools/drivers/，不占 `probes/` 配额上限）。
 *
 * 为什么存在：此前每次探索写临时剧本都要重复 copy Playwright 启动、读 `<DSH_HOME>/tmp/window/last.json`
 * URL/token、关闭 0.2.2 晚弹引导遮罩、挂 `pageerror`/`console`/`HTTP>=400` 绊线以及手写 WCAG 对比度与
 * 横向溢出扫查。这里收敛成 1 个薄驱动，底层纯算法与状态解析全部复用 `tools/lib/probe/browser-audit.mjs`。
 */
import { join } from 'node:path'
import process from 'node:process'
import { repositoryRoot } from '../lib/core/repository-layout.mjs'
import {
  buildContainerClipAuditScript,
  buildContrastAuditScript,
  buildOverflowAuditScript,
  buildPinBrowserClockInitScript,
  buildVerticalScrollTrapAuditScript,
  evaluateRpcBudget,
  ONBOARDING_DIALOG_RE,
  readLiveWindowState,
  shouldIgnoreTripwireHttpUrl,
  WIRE_RESYNC_TRIPWIRE_RE,
} from '../lib/probe/browser-audit.mjs'
import { sleep } from '../lib/probe/probe-kit.mjs'
import { launchChromium, loadChromium } from './playwright.mjs'

/**
 * 关闭 DSH 0.2.2「预览版说明」与无凭据/未登录下晚弹的「开始使用 / Get started」全屏遮罩，
 * 并等 `[role="dialog"]` 彻底退场。
 * @param {import('playwright').Page} page
 * @param {{ readonly maxRounds?: number; readonly settleMs?: number }} [options]
 * @returns {Promise<boolean>} 是否曾点击或关闭过遮罩。
 */
export async function dismissOnboardingOverlays(page, { maxRounds = 5, settleMs = 150 } = {}) {
  const continueBtn = page.getByRole('button', { name: /^Continue$|^继续$/ }).first()
  let touched = false
  for (let i = 0; i < maxRounds; i += 1) {
    let acted = false
    if (await continueBtn.count().catch(() => 0) > 0) {
      await continueBtn.click({ timeout: 2_000 }).catch(() => { /* dialog may close concurrently */ })
      acted = true
      touched = true
      await sleep(settleMs)
    }
    const dismissed = await page.evaluate((dialogPatternSource) => {
      const dialogRe = new RegExp(dialogPatternSource, 'i')
      const dlg = [...document.querySelectorAll('[role="dialog"]')].find(d =>
        dialogRe.test(d instanceof HTMLElement ? d.innerText : (d.textContent ?? '')))
      if (dlg === undefined) return false
      const buttons = [...dlg.querySelectorAll('button')]
      const close = dlg.querySelector('button[aria-label*="Close"],button[aria-label*="关闭"]')
        ?? buttons.find(b => /^(Skip|Later|稍后|跳过|Close|关闭|×)$/i.test((b.textContent ?? '').trim()))
        ?? buttons.find(b => (b.textContent ?? '').trim() === '' && b.querySelector('svg') !== null)
      if (close instanceof HTMLElement) {
        close.click()
        return true
      }
      return false
    }, ONBOARDING_DIALOG_RE.source).catch(() => false)
    if (dismissed) {
      acted = true
      touched = true
      await sleep(settleMs)
    } else {
      const hasOnboardingDialog = await page.evaluate((dialogPatternSource) => {
        const dialogRe = new RegExp(dialogPatternSource, 'i')
        return [...document.querySelectorAll('[role="dialog"]')].some(d =>
          dialogRe.test(d instanceof HTMLElement ? d.innerText : (d.textContent ?? '')))
      }, ONBOARDING_DIALOG_RE.source).catch(() => false)
      if (hasOnboardingDialog) {
        await page.keyboard.press('Escape').catch(() => { /* ignore if page unfocused */ })
        acted = true
        touched = true
        await sleep(settleMs)
      }
    }
    if (!acted) break
  }
  return touched
}

/**
 * 为 Playwright `page` 安装运行期绊线（`pageerror` / `console.error` / DSH wire 告警 / HTTP>=400）。
 * @param {import('playwright').Page} page
 * @param {{ readonly ignoreHttpPatterns?: readonly RegExp[] }} [options]
 * @returns {{ readonly tripwires: string[]; readonly detach: () => void }}
 */
export function attachPageTripwires(page, { ignoreHttpPatterns = [], ignoreConsolePatterns = [] } = {}) {
  /** @type {string[]} */
  const tripwires = []
  /** @type {RegExp[]} */
  const dynamicIgnoreConsole = [...ignoreConsolePatterns]
  const onPageError = (err) => {
    tripwires.push(`pageerror: ${String(err?.message ?? err).slice(0, 180)}`)
  }
  const onConsole = (msg) => {
    const text = msg.text()
    const locUrl = String(msg.location()?.url ?? '')
    if (locUrl && shouldIgnoreTripwireHttpUrl(locUrl, ignoreHttpPatterns)) return
    if (dynamicIgnoreConsole.some(re => re.test(text))) return
    if (msg.type() === 'error' || WIRE_RESYNC_TRIPWIRE_RE.test(text)) {
      tripwires.push(`console.${msg.type()}: ${text.slice(0, 180)}`)
    }
  }
  const onResponse = (res) => {
    const status = res.status()
    if (status < 400) return
    const url = res.url()
    if (shouldIgnoreTripwireHttpUrl(url, ignoreHttpPatterns)) return
    tripwires.push(`http.${String(status)}: ${url.slice(0, 160)}`)
  }
  page.on('pageerror', onPageError)
  page.on('console', onConsole)
  page.on('response', onResponse)
  return {
    tripwires,
    allowConsoleTemporarily: (re) => { dynamicIgnoreConsole.push(re) },
    detach: () => {
      page.off('pageerror', onPageError)
      page.off('console', onConsole)
      page.off('response', onResponse)
    },
  }
}

/**
 * 固定浏览器的 `Date` 时钟（单调随实时推进、零 32-bit `setTimeout` 回绕风险）。
 * @param {import('playwright').Page} page
 * @param {number} [epochMs]
 */
export async function pinBrowserClock(page, epochMs = Date.now()) {
  const script = buildPinBrowserClockInitScript(epochMs)
  await page.addInitScript(script)
  await page.evaluate(script).catch(() => { /* before first document load */ })
}

/**
 * 追踪页面发出的 `/api/*` HTTP RPC 调用并支持按上限评估。
 * @param {import('playwright').Page} page
 */
export function attachRpcBudgetTracker(page) {
  /** @type {{ method: string; endpoint: string; url: string }[]} */
  let calls = []
  const onRequest = (req) => {
    try {
      const u = new URL(req.url())
      if (!u.pathname.startsWith('/api/') || u.pathname.startsWith('/api/dev-diag/')) return
      calls.push({ method: req.method(), endpoint: u.pathname.slice('/api/'.length), url: req.url() })
    } catch { /* ignore malformed URL */ }
  }
  page.on('request', onRequest)
  return {
    reset: () => { calls = [] },
    snapshot: () => [...calls],
    evaluate: (budget) => evaluateRpcBudget(calls, budget),
    detach: () => { page.off('request', onRequest) },
  }
}

/**
 * 注入临时负控样式表并在回调结束后确保清理（自证浏览器检测器真能报红）。
 * @template T
 * @param {import('playwright').Page} page
 * @param {string} cssText
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withPageStyle(page, cssText, fn) {
  await page.evaluate((css) => {
    const el = document.createElement('style')
    el.setAttribute('data-test-negative-control', 'true')
    el.textContent = css
    document.head.appendChild(el)
    void document.body.offsetHeight
  }, cssText)
  try {
    return await fn()
  } finally {
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('style[data-test-negative-control]')) el.remove()
      void document.body.offsetHeight
    }).catch(() => { /* ignore cleanup on closed page */ })
  }
}

/**
 * 在当前浏览器页面执行纵向滚动陷阱与 `flex-end` 顶裁扫查。
 * @param {import('playwright').Page} page
 * @param {{ readonly containerSelectors?: readonly string[]; readonly minOverflowPx?: number }} [options]
 */
export async function scanVerticalScrollTraps(page, options = {}) {
  return await page.evaluate(buildVerticalScrollTrapAuditScript(options))
}

/**
 * 在当前浏览器页面执行控件容器裁剪与压扁扫查。
 * @param {import('playwright').Page} page
 * @param {{ readonly tolerancePx?: number; readonly checkHitTarget?: boolean }} [options]
 */
export async function scanContainerClipping(page, options = {}) {
  return await page.evaluate(buildContainerClipAuditScript(options))
}

/**
 * 在当前浏览器页面执行泛化公司文本 WCAG 对比度扫查。
 * @param {import('playwright').Page} page
 * @param {{ readonly themeName?: 'light' | 'dark'; readonly minRatio?: number; readonly rootSelectors?: readonly string[] }} [options]
 */
export async function scanVisibleCompanyContrast(page, options = {}) {
  return await page.evaluate(buildContrastAuditScript(options))
}

/**
 * 在当前浏览器页面执行横向溢出与公司元素视口越界扫查。
 * @param {import('playwright').Page} page
 * @param {{ readonly tolerancePx?: number }} [options]
 */
export async function scanHorizontalOverflow(page, options = {}) {
  return await page.evaluate(buildOverflowAuditScript(options))
}

/**
 * 连接指定 URL 或 `<DSH_HOME>` 活观察窗，挂接绊线并关闭引导遮罩，交出即用探索句柄。
 * @param {{
 *   readonly root?: string;
 *   readonly dshHome?: string;
 *   readonly url?: string;
 *   readonly viewport?: { readonly width: number; readonly height: number };
 *   readonly ignoreHttpPatterns?: readonly RegExp[];
 * }} [options]
 */
export async function openExplorationSession({
  root = repositoryRoot,
  dshHome = process.env.DSH_HOME ?? join(root, 'runtime/harness-home'),
  url,
  viewport = { width: 1440, height: 900 },
  ignoreHttpPatterns = [],
} = {}) {
  const targetUrl = url ?? readLiveWindowState(dshHome)?.url
  if (typeof targetUrl !== 'string' || targetUrl === '') {
    throw new Error(`explore-session: 未找到可用实例 URL（传 url 或先运行 pnpm window --detach 写入 ${dshHome}/tmp/window/last.json）`)
  }
  const chromium = await loadChromium(root)
  const browser = await launchChromium(chromium)
  const page = await browser.newPage({ viewport })
  const { tripwires, detach } = attachPageTripwires(page, { ignoreHttpPatterns })
  try {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await dismissOnboardingOverlays(page)
  } catch (error) {
    detach()
    await browser.close().catch(() => { /* close cleanup on init error */ })
    throw error
  }
  return {
    browser,
    page,
    url: targetUrl,
    tripwires,
    dismissOverlays: () => dismissOnboardingOverlays(page),
    scanContrast: opts => scanVisibleCompanyContrast(page, opts),
    scanOverflow: opts => scanHorizontalOverflow(page, opts),
    close: async () => {
      detach()
      await browser.close()
    },
  }
}
