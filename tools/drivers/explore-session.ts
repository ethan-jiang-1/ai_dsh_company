/**
 * 极薄可复用 Playwright 探索会话脚手架（tools/drivers/，不占 `probes/` 配额上限）。
 *
 * 为什么存在：此前每次探索写临时剧本都要重复 copy Playwright 启动、读 `<DSH_HOME>/tmp/window/last.json`
 * URL/token、关闭 0.2.2 晚弹引导遮罩、挂 `pageerror`/`console`/`HTTP>=400` 绊线以及手写 WCAG 对比度与
 * 横向溢出扫查。这里收敛成 1 个薄驱动，底层纯算法与状态解析全部复用 `tools/lib/probe/browser-audit.ts`。
 */
import { join } from 'node:path'
import process from 'node:process'
import { repositoryRoot } from '../lib/core/repository-layout.ts'
import {
  buildContainerClipAuditScript,
  buildOnboardingAutoDismissScript,
  buildContrastAuditScript,
  buildOverflowAuditScript,
  buildPinBrowserClockInitScript,
  buildVerticalScrollTrapAuditScript,
  evaluateRpcBudget,
  ONBOARDING_DIALOG_RE,
  readLiveWindowState,
  shouldIgnoreTripwireHttpUrl,
  WIRE_RESYNC_TRIPWIRE_RE,
  type RpcBudgetConfig,
  type RpcBudgetResult,
} from '../lib/probe/browser-audit.ts'
import type { PlaywrightBrowser, PlaywrightPage, PlaywrightViewportSize } from '../lib/probe/playwright-types.d.ts'
import { sleep } from '../lib/probe/probe-kit.ts'
import { launchChromium, loadChromium } from './playwright.ts'

export interface DismissOverlaysOptions {
  readonly maxRounds?: number
  readonly settleMs?: number
}

export interface PageTripwireHandle {
  readonly tripwires: string[]
  readonly allowConsoleTemporarily: (re: RegExp) => void
  readonly detach: () => void
}

export interface RpcBudgetCallRecord {
  readonly method: string
  readonly endpoint: string
  readonly url: string
}

export interface RpcBudgetTrackerHandle {
  readonly reset: () => void
  readonly snapshot: () => RpcBudgetCallRecord[]
  readonly evaluate: (budget?: RpcBudgetConfig) => RpcBudgetResult
  readonly detach: () => void
}

export interface VerticalScrollTrap {
  readonly kind: string
  readonly selector: string
  readonly className: string
  readonly overflowY?: string
  readonly scrollHeight?: number
  readonly clientHeight?: number
  readonly overflowPx?: number
  readonly topClipPx?: number
}

export interface VerticalScrollTrapAuditResult {
  readonly checkedCount: number
  readonly scrollableVerifiedCount: number
  readonly traps: readonly VerticalScrollTrap[]
}

export interface ContainerClipIssue {
  readonly reason: string
  readonly label: string
  readonly width?: number
  readonly height?: number
  readonly left?: number
  readonly right?: number
  readonly viewportWidth?: number
  readonly ancestorLeft?: number
  readonly ancestorRight?: number
  readonly hitTag?: string
  readonly hitClass?: string
}

export interface ContainerClipAuditResult {
  readonly checkedCount: number
  readonly clipped: readonly ContainerClipIssue[]
}

export interface ContrastIssue {
  readonly selector: string
  readonly className: string
  readonly theme: string
  readonly contrast: number
  readonly fg: string
  readonly bg: string
  readonly text: string
}

export interface UpstreamTagContrastIssue {
  readonly tone: string
  readonly theme: string
  readonly contrast: number
  readonly fg: string
  readonly bg: string
  readonly text: string
}

export interface UnparsedColorIssue {
  readonly selector: string
  readonly color: string
  readonly text: string
}

export interface VisibleContrastAuditResult {
  readonly checkedCount: number
  readonly issues: readonly ContrastIssue[]
  readonly upstreamTagTelemetry: readonly UpstreamTagContrastIssue[]
  readonly unparsed: readonly UnparsedColorIssue[]
}

export interface OverflowClippedElement {
  readonly className: string
  readonly left: number
  readonly right: number
  readonly viewportWidth: number
}

export interface HorizontalOverflowAuditResult {
  readonly docOverflowPx: number
  readonly viewportWidth: number
  readonly docScrollWidth: number
  readonly clippedElements: readonly OverflowClippedElement[]
}

export interface ExplorationSessionHandle {
  readonly browser: PlaywrightBrowser
  readonly page: PlaywrightPage
  readonly url: string
  readonly tripwires: string[]
  readonly dismissOverlays: () => Promise<boolean>
  readonly scanContrast: (opts?: {
    readonly themeName?: 'light' | 'dark'
    readonly minRatio?: number
    readonly rootSelectors?: readonly string[]
  }) => Promise<VisibleContrastAuditResult>
  readonly scanOverflow: (opts?: { readonly tolerancePx?: number }) => Promise<HorizontalOverflowAuditResult>
  readonly close: () => Promise<void>
}

/**
 * 关闭 DSH 0.2.2「预览版说明」与无凭据/未登录下晚弹的「开始使用 / Get started」全屏遮罩，
 * 并等 `[role="dialog"]` 彻底退场。
 */
export async function dismissOnboardingOverlays(
  page: PlaywrightPage,
  { maxRounds = 5, settleMs = 150 }: DismissOverlaysOptions = {},
): Promise<boolean> {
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
    const dismissed = await page.evaluate((dialogPatternSource: string) => {
      const dialogRe = new RegExp(dialogPatternSource, 'i')
      const dlg = [...document.querySelectorAll('[role="dialog"]')].find(d =>
        dialogRe.test(d instanceof HTMLElement ? d.innerText : d.textContent))
      if (dlg === undefined) return false
      const buttons = [...dlg.querySelectorAll('button')]
      const close = dlg.querySelector('button[aria-label*="Close"],button[aria-label*="关闭"]')
        ?? buttons.find(b => /^(Skip|Later|稍后|跳过|Close|关闭|×)$/i.test(b.textContent.trim()))
        ?? buttons.find(b => b.textContent.trim() === '' && b.querySelector('svg') !== null)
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
      const hasOnboardingDialog = await page.evaluate((dialogPatternSource: string) => {
        const dialogRe = new RegExp(dialogPatternSource, 'i')
        return [...document.querySelectorAll('[role="dialog"]')].some(d =>
          dialogRe.test(d instanceof HTMLElement ? d.innerText : d.textContent))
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
 */
export function attachPageTripwires(
  page: PlaywrightPage,
  {
    ignoreHttpPatterns = [],
    ignoreConsolePatterns = [],
  }: { readonly ignoreHttpPatterns?: readonly RegExp[]; readonly ignoreConsolePatterns?: readonly RegExp[] } = {},
): PageTripwireHandle {
  const tripwires: string[] = []
  const dynamicIgnoreConsole: RegExp[] = [...ignoreConsolePatterns]
  const onPageError = (err: Error): void => {
    tripwires.push(`pageerror: ${err.message.slice(0, 180)}`)
  }
  const onConsole = (msg: { type(): string; text(): string; location(): { readonly url: string } }): void => {
    const text = msg.text()
    const locUrl = msg.location().url
    if (locUrl && shouldIgnoreTripwireHttpUrl(locUrl, ignoreHttpPatterns)) return
    if (dynamicIgnoreConsole.some(re => re.test(text))) return
    if (msg.type() === 'error' || WIRE_RESYNC_TRIPWIRE_RE.test(text)) {
      tripwires.push(`console.${msg.type()}: ${text.slice(0, 180)}`)
    }
  }
  const onResponse = (res: { status(): number; url(): string }): void => {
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
 */
export async function pinBrowserClock(page: PlaywrightPage, epochMs: number = Date.now()): Promise<void> {
  const script = buildPinBrowserClockInitScript(epochMs)
  await page.addInitScript(script)
  await page.evaluate(script).catch(() => { /* before first document load */ })
}

/**
 * 追踪页面发出的 `/api/*` HTTP RPC 调用并支持按上限评估。
 */
export function attachRpcBudgetTracker(page: PlaywrightPage): RpcBudgetTrackerHandle {
  let calls: RpcBudgetCallRecord[] = []
  const onRequest = (req: { method(): string; url(): string }): void => {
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
    evaluate: budget => evaluateRpcBudget(calls, budget),
    detach: () => { page.off('request', onRequest) },
  }
}

/**
 * 注入临时负控样式表并在回调结束后确保清理（自证浏览器检测器真能报红）。
 */
export async function withPageStyle<T>(page: PlaywrightPage, cssText: string, fn: () => Promise<T>): Promise<T> {
  await page.evaluate((css: string) => {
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

/** 在当前浏览器页面执行纵向滚动陷阱与 `flex-end` 顶裁扫查。 */
export async function scanVerticalScrollTraps(
  page: PlaywrightPage,
  options: { readonly containerSelectors?: readonly string[]; readonly minOverflowPx?: number } = {},
): Promise<VerticalScrollTrapAuditResult> {
  return await page.evaluate<VerticalScrollTrapAuditResult>(buildVerticalScrollTrapAuditScript(options))
}

/** 在当前浏览器页面执行控件容器裁剪与压扁扫查。 */
export async function scanContainerClipping(
  page: PlaywrightPage,
  options: { readonly tolerancePx?: number; readonly checkHitTarget?: boolean } = {},
): Promise<ContainerClipAuditResult> {
  return await page.evaluate<ContainerClipAuditResult>(buildContainerClipAuditScript(options))
}

/** 在当前浏览器页面执行泛化公司文本 WCAG 对比度扫查。 */
export async function scanVisibleCompanyContrast(
  page: PlaywrightPage,
  options: { readonly themeName?: 'light' | 'dark'; readonly minRatio?: number; readonly rootSelectors?: readonly string[] } = {},
): Promise<VisibleContrastAuditResult> {
  return await page.evaluate<VisibleContrastAuditResult>(buildContrastAuditScript(options))
}

/** 在当前浏览器页面执行横向溢出与公司元素视口越界扫查。 */
export async function scanHorizontalOverflow(
  page: PlaywrightPage,
  options: { readonly tolerancePx?: number } = {},
): Promise<HorizontalOverflowAuditResult> {
  return await page.evaluate<HorizontalOverflowAuditResult>(buildOverflowAuditScript(options))
}

/**
 * 连接指定 URL 或 `<DSH_HOME>` 活观察窗，挂接绊线并关闭引导遮罩，交出即用探索句柄。
 */
export async function openExplorationSession({
  root = repositoryRoot,
  dshHome = process.env.DSH_HOME ?? join(root, 'runtime/harness-home'),
  url,
  viewport = { width: 1440, height: 900 },
  ignoreHttpPatterns = [],
}: {
  readonly root?: string
  readonly dshHome?: string
  readonly url?: string
  readonly viewport?: PlaywrightViewportSize
  readonly ignoreHttpPatterns?: readonly RegExp[]
} = {}): Promise<ExplorationSessionHandle> {
  const targetUrl = url ?? readLiveWindowState(dshHome)?.url
  if (typeof targetUrl !== 'string' || targetUrl === '') {
    throw new Error(
      `explore-session: 未找到可用实例 URL（传 url 或先运行 pnpm window --detach 写入 ${dshHome}/tmp/window/last.json）`,
    )
  }
  const chromium = await loadChromium(root)
  const browser = await launchChromium(chromium)
  const page = await browser.newPage({ viewport })
  const { tripwires, detach } = attachPageTripwires(page, { ignoreHttpPatterns })
  try {
    // BUG-638：onboarding 会在**新建会话/无凭据动作**时晚弹，一次性关闭护不住后续点击。
    // 装一个页面内常驻观察者，每次导航都生效（addInitScript），下面的显式调用只作首屏兜底。
    await page.addInitScript(buildOnboardingAutoDismissScript())
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await dismissOnboardingOverlays(page)
  } catch (error: unknown) {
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
