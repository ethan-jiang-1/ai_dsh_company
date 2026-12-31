#!/usr/bin/env node
// 状态：常驻
// cdp-probe——观察窗的「呈现即验证」机器腿（borrowed from ai_dsh_loop_advisor，驱动层逐字拷贝）。
// 何时跑：①「启动给我看」类请求的自检（呈现即验证，dev-loop §2 + demo-scenes.md §前置的机器实现：
//   先对已起实例断言真实渲染，全绿才把 URL 交给人）；②插件 client 面改动后；
//   ③升 pin / 收割后 UI 回归。成本：默认档零模型（真实渲染断言面）；`--ask` 加一次真实模型调用。
// 前置：GUI URL（demo.md §前置：source tools/dev/env.sh → pnpm dsh web -- --port 0 --no-open → 横幅 URL）；
//   Chrome 二进制：DSH_PROBE_CHROME 环境变量或系统 Chrome（tools/dev/env.sh 已指 Chrome for Testing）。
// 用法：pnpm exec tsx probes/browser-visual/cdp-probe.ts '<gui-url>' [--ask '问题'] [--keep-browser] [--evidence] [--texts]
//         [--audit-layout] [--evidence-shots <dir>] [--watch-tab <页签标题> --watch-expect <文本>]
//         [--json-out <path>] [--steps <file>] [--body-out <path>] [--html-out <path>]
//       pnpm exec tsx probes/browser-visual/cdp-probe.ts --attach <devtools-port> [--attach-url <substring>] [--evidence]
//   --attach：附着到用户已开的 Chrome（需 --remote-debugging-port=9222），只做当前页只读快照
//   （不导航、不关模态、不点页签、不 --ask/--steps）；抓 composer/品牌/错误环/body/截图。
//   --body-out / --html-out：--ask/--steps 之后把完整 `document.body.innerText` / `outerHTML` 写到文件；
//     前者判“可见文本”，后者判“在但不可见”（hidden/折叠）；
//     用于「卡片/toolview 到底渲染没有」这类全文判据（OBS-5 教训：transcript 尾不是证据）。
//   --steps：受控动作 JSON（clickText / waitText / expectText / typeText），复现“点按钮/面板”症状；
//   默认断言面 = composer + 品牌 + 右栏**全部**公司页签逐个开（Start-chip 回切）+ 面板体
//   `[data-company-tab-title=…]` 可见且非空 + console/异常捕获。页签清单从注册源
//   `company-tab-registration.ts` 解析（不再手写；2026-10-20 审计：旧清单 8 个漏「成品」）。
//   --ask 会真建会话（registry default = ceo）输入问题发送并等待轮次收口——完整产品环，留测试会话。
//   --watch-tab/--watch-expect：--ask 前先开该页签取 before，收口后**不刷新页面**再取 after；
//   给了 --watch-expect 而 after 里没有该文本 ⇒ exit 1（面板不跟会话 = 红证）。用于「面板会不会自己更新」。
// 退出码：0 = 全部断言成立；1 = 有断言失败（JSON verdict 已打印，含 consoleProblems/exceptions；
//   失败时另写 runtime/harness-home/diagnosis/cdp-probe-<时间>/ 的截图/body/verdict/console）。
// 出处：驱动 = ai_dsh_loop_advisor/tools/drivers/cdp-driver.ts（2026-10-01 owner 指令内化，
//   docs/guides/cdp-probe.md 记模式与环境坑）；场景选择器与本仓坑（首启双模态、Start-chip 回切、
//   dock 前后台子树 .some() 扫描）为本仓 2026-09/10 走查实证。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { repositoryRoot } from '../../tools/lib/core/repository-layout.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import { attachCdpBrowser, launchCdpBrowser, type CdpBrowserHandle } from '../../tools/drivers/cdp-driver.ts'
import { loadChromium } from '../../tools/drivers/playwright.ts'
import { parseCompanyTabCatalog, readCompanyTabCopy } from '../../tools/lib/probe/company-tab-catalog.ts'
import {
  buildContrastAuditScript,
  ONBOARDING_DIALOG_RE,
  WIRE_RESYNC_TRIPWIRE_RE,
} from '../../tools/lib/probe/browser-audit.ts'
import { diagnosisDir } from '../../tools/lib/probe/diagnosis.ts'
import { sleep } from '../../tools/lib/probe/probe-kit.ts'
import { parseProbeSteps, type ProbeStep } from '../lib/probe-steps.ts'

interface TabBodyProbe {
  readonly present?: boolean
  readonly visible?: boolean
  readonly textLength?: number
  readonly text?: string
}

interface WatchSnapshot {
  readonly present: boolean
  readonly length: number
  readonly text: string
}

interface WatchVerdict {
  readonly tab: string
  readonly opened: string
  readonly before: WatchSnapshot
  after: (WatchSnapshot & { readonly opened: string }) | null
  updated: boolean
  readonly expect: string | null
  expectFound: boolean | null
}

interface StepVerdictRow {
  readonly index: number
  readonly action: string
  readonly ok: boolean
  readonly detail: string
}

interface CdpVerdict {
  booted: boolean
  composerReady: boolean
  modalsDismissed: string[]
  brandPresent: boolean
  guideLabels: (string | null)[]
  tabsOpened: string[]
  tabFailures: string[]
  catalog?: string[]
  hqLanding?: boolean
  error?: string
  reason?: string
  evidenceDir?: string
  getStarted?: unknown
  getStartedLate?: unknown
  askSession: string | null
  askTranscriptTail: string
  askTranscriptGrew?: boolean
  askError?: unknown
  sent?: unknown
  consoleProblems: string[]
  wireWarnings: string[]
  exceptions: string[]
  clientErrors: unknown[]
  errorRingInstalled: boolean
  attached: boolean
  pageUrl: string
  tabTexts: Record<string, string>
  hqTabTexts?: Record<string, string>
  steps: StepVerdictRow[]
  stepFailures: string[]
  bodyOut: string | null
  bodyTextLength: number
  bodyOutError?: string
  htmlOut: string | null
  htmlOutError?: string
  watch: WatchVerdict | null
  layoutAudit: {
    readonly passed: boolean
    readonly checks: unknown[]
    readonly failures: string[]
  } | null
  evidenceShots: string[]
}

interface ShellMetrics {
  readonly vw?: number
  readonly vh?: number
  readonly docOverflow?: boolean
  readonly heroClipped?: boolean
  readonly heroOptionsLeaked?: boolean
  readonly heroTitleBroken?: boolean
  readonly upstreamHeroLeaked?: boolean
  readonly pillPresent?: boolean
  readonly pillWrapped?: boolean
  readonly chatHeightRatio?: number
  readonly isHero?: boolean
  readonly phase?: string
  readonly headerTitlePresent?: boolean
  readonly headerTitleWidth?: number
  readonly headerTitleCrushed?: boolean
  readonly roleChipCount?: number
  readonly reqChipCount?: number
  readonly turnTailCount?: number
}

interface HqMetrics {
  readonly vw?: number
  readonly docOverflow?: boolean
  readonly hqPresent?: boolean
  readonly containerWidth?: number
  readonly execCount?: number
  readonly starterCount?: number
}

interface HqSegmentsMetrics {
  readonly present?: boolean
  readonly hasScrollWrap?: boolean
  readonly tabsOverflowX?: string
  readonly activeText?: string
  readonly deltaLeft?: number | null
  readonly deltaWidth?: number | null
}

interface HubBarMetrics {
  readonly present?: boolean
  readonly barHeight?: number
  readonly barFlexShrink?: string
  readonly bodyGap?: number | null
  readonly hasScrollWrap?: boolean
  readonly tabsOverflowX?: string
  readonly minTabHeight?: number
  readonly docOverflow?: boolean
}

interface NarrowCardsMetrics {
  readonly viewport?: number
  readonly triggerRight?: number
  readonly signoffRight?: number
  readonly cmdOverflow?: boolean
  readonly docOverflow?: boolean
}

interface CompanyCssMetrics {
  readonly banner?: {
    readonly contrast?: number
    readonly pointerEvents?: string
    readonly inlineStyle?: string | null
    readonly bottomGap?: number
  }
  readonly cultivation?: {
    readonly justifyContent?: string
    readonly seatMarginTop?: string
    readonly seatAtBottom?: boolean
    readonly topVisibleOnOverflow?: boolean
  }
}

interface SeatGeoMetrics {
  readonly present?: boolean
  readonly width?: number
  readonly height?: number
  readonly inViewport?: boolean
  readonly text?: string
}

interface MenuSnapshot {
  readonly count?: number
  readonly items?: readonly string[]
  readonly leaked?: readonly string[]
  readonly hasLeadGroup?: boolean
  readonly hasSpecialistGroup?: boolean
  readonly cjkLeaked?: boolean
}

interface HeroPurificationMetrics {
  readonly composerCardPresent?: boolean
  readonly buttonCount?: number
  readonly leaked?: readonly string[]
}

interface ContrastAuditMetrics {
  readonly checkedCount?: number
  readonly issues?: readonly unknown[]
  readonly upstreamTagTelemetry?: readonly unknown[]
  readonly unparsed?: readonly unknown[]
}

interface HqTabPreClick {
  readonly label?: string
  readonly hitOk?: boolean
  readonly hitTag?: string | null
  readonly hitClass?: string | null
  readonly hitText?: string
  readonly rectTop?: number
  readonly clicked?: boolean
}

interface SlashGeomMetrics {
  readonly present?: boolean
  readonly docOverflow?: boolean
  readonly overflowedCard?: boolean
  readonly hintRight?: number
  readonly cardRight?: number
}

interface BadgeSeatMetrics {
  readonly checked?: number
  readonly issues?: readonly unknown[]
}

interface TreePreFocusMetrics {
  readonly rowKeyCount?: number
  readonly treeItemCount?: number
  readonly focusedInitial?: string | null
}

interface TreeAfterArrowMetrics {
  readonly inTree?: boolean
  readonly focusedAfter?: string | null
}

interface SettingsClickedMetrics {
  readonly opened?: boolean
  readonly hitOk?: boolean
}

interface SettingsGeomMetrics {
  readonly present?: boolean
  readonly width?: number
  readonly docOverflow?: boolean
  readonly navButtons?: readonly string[]
  readonly leakedSettings?: readonly string[]
}

interface HeaderPurificationMetrics {
  readonly headerPresent?: boolean
  readonly buttonCount?: number
  readonly leaked?: readonly string[]
}

interface SessionMenuAuditMetrics {
  readonly opened?: boolean
  readonly itemCount?: number
  /**
   * 会话菜单里出现的**原生会话 id 动作**（`复制 Session ID` / `Copy Session ID`）——**遥测，不是判红项**。
   *
   * BUG-633（2026-12-08）：DSH 0.2.2 把 `session-id` 从可遮蔽的 list-slot 迁到 additive-only 的
   * `ctx.contextMenus`（`MenuRegistry.register` 无 priority/shadow，同 `target/id` 重复注册直接 throw），
   * 本包在 `surface-purification.ts` 已按 D3 决定退役该 shadow ⇒ 该项**在本包层不可抑制**（唯一手段是
   * 改 `vendor/dsh/`，P0 铁律禁止）。旧断言要求零泄漏 ⇒ 该车道从 0.2.2 起永远红（不可满足的断言）。
   * 保留遥测，等上游提供过滤钩子再接。
   */
  readonly leaked?: readonly string[]
  /** 菜单必须至少带一个原生会话动作（`Pin` / `Rename` / `Archive`）——证明菜单面是真的。 */
  readonly coreActionsMissing?: boolean
  readonly items?: readonly string[]
}

interface SlashMenuAuditMetrics {
  readonly checked?: boolean
  readonly count?: number
  readonly leaked?: readonly string[]
  readonly sample?: readonly string[]
}

interface OpsAuditMetrics {
  readonly present?: boolean
  readonly singleAxis?: boolean
  readonly subTabCount?: number
  readonly hasStatus?: boolean
  readonly hasBlockers?: boolean
  readonly hasSeats?: boolean
  readonly hasDrafts?: boolean
  readonly hasDetails?: boolean
  readonly docOverflow?: boolean
  readonly ribbonLeakedWhileExpanded?: boolean
  readonly strip?: {
    readonly present?: boolean
    readonly chipCount?: number
    readonly minChipWidth?: number
  }
}

interface SelectorHeartbeatMetrics {
  readonly ok?: boolean
  readonly stage?: string
  readonly hasAttention?: boolean
  readonly detailsExpanded?: boolean
  readonly detailsOverflow?: boolean
}

/**
 * 浏览器上下文辅助：从注入的 `<style data-plugin="dsh-company-pack">` 中解析 CSS Modules 哈希类名
 * （形如 `<hash>_wk-foo`）；查无结果时回落原类名（用于 measureNarrowCards / measureCompanyCss 合成探针 DOM）。
 */
function resolveCompanyClassExpr(): string {
  return `((local) => {
    const css = [...document.querySelectorAll('style[data-plugin="dsh-company-pack"]')].map(el => el.textContent || '').join(' ');
    let from = 0;
    const suffix = '_' + local;
    while (from < css.length) {
      const hit = css.indexOf(suffix, from);
      if (hit === -1) break;
      const after = css[hit + suffix.length] || '';
      if (!/[A-Za-z0-9_-]/.test(after)) {
        let start = hit - 1;
        while (start >= 0 && /[A-Za-z0-9_-]/.test(css[start])) start--;
        if (css[start] === '.') return css.slice(start + 1, hit + suffix.length);
      }
      from = hit + suffix.length;
    }
    return local;
  })`
}

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(
    '用法：pnpm exec tsx probes/browser-visual/cdp-probe.ts <gui-url> [--ask <prompt>] [--steps <file>] '
    + '[--audit-layout] [--evidence] [--texts] [--lang zh|en] [--json-out <path>] [--keep-browser]\n'
    + '      pnpm exec tsx probes/browser-visual/cdp-probe.ts --attach <devtools-port> [--attach-url <substring>] [--evidence]',
  )
  process.exit(0)
}
const attachIndex = args.indexOf('--attach')
const attachPort = attachIndex === -1 ? undefined : Number(args[attachIndex + 1])
const attachUrlIndex = args.indexOf('--attach-url')
const attachUrl = attachUrlIndex === -1 ? undefined : args[attachUrlIndex + 1]
// --watch-tab/--watch-expect：验证面板跟不跟「运行中的会话」（2026-11-06 用户报右侧面板不更新）。
const watchTabIndex = args.indexOf('--watch-tab')
const watchTab = watchTabIndex === -1 ? undefined : args[watchTabIndex + 1]
const watchExpectIndex = args.indexOf('--watch-expect')
const watchExpect = watchExpectIndex === -1 ? undefined : args[watchExpectIndex + 1]
const evidenceShotsIndex = args.indexOf('--evidence-shots')
const evidenceShotsDir = evidenceShotsIndex === -1 ? undefined : args[evidenceShotsIndex + 1]
if (evidenceShotsIndex !== -1 && (evidenceShotsDir === undefined || evidenceShotsDir.startsWith('--'))) {
  console.error('cdp-probe: --evidence-shots 需要一个目录路径')
  process.exit(2)
}
const positional = args.filter((a, i) => !a.startsWith('--')
  && !(attachIndex !== -1 && i === attachIndex + 1)
  && !(attachUrlIndex !== -1 && i === attachUrlIndex + 1)
  && !(watchTabIndex !== -1 && i === watchTabIndex + 1)
  && !(watchExpectIndex !== -1 && i === watchExpectIndex + 1)
  && !(evidenceShotsIndex !== -1 && i === evidenceShotsIndex + 1))
const guiUrl = positional[0]
if (attachPort !== undefined && (!Number.isSafeInteger(attachPort) || attachPort < 1 || attachPort > 65535)) {
  console.error('cdp-probe: --attach 需要一个 1..65535 的 DevTools 端口')
  process.exit(2)
}
const flag = (name: string): boolean => args.includes(name)
const askIndex = args.indexOf('--ask')
const ask = askIndex >= 0 ? (args[askIndex + 1] ?? '用一句话自报角色与职责。') : undefined
const keepBrowser = flag('--keep-browser')
const saveEvidence = flag('--evidence')   // 成功也落 verdict/截图（R3-23；默认只在失败时落）
const auditLayout = flag('--audit-layout') || evidenceShotsDir !== undefined
// --texts：逐页签捕获归一化可见文本（UI 金样用）；--json-out <path>：verdict 落指定文件（跨进程消费）。
const captureTexts = flag('--texts')
const jsonOutIndex = args.indexOf('--json-out')
const jsonOut = jsonOutIndex === -1 ? undefined : args[jsonOutIndex + 1]
const htmlOutIndex = args.indexOf('--html-out')
const htmlOut = htmlOutIndex === -1 ? undefined : args[htmlOutIndex + 1]
if (htmlOutIndex !== -1 && (htmlOut === undefined || htmlOut.startsWith('--'))) {
  console.error('cdp-probe: --html-out 需要一个文件路径')
  process.exit(2)
}
const bodyOutIndex = args.indexOf('--body-out')
const bodyOut = bodyOutIndex === -1 ? undefined : args[bodyOutIndex + 1]
if (bodyOutIndex !== -1 && (bodyOut === undefined || bodyOut.startsWith('--'))) {
  console.error('cdp-probe: --body-out 需要一个文件路径')
  process.exit(2)
}
const langIndex = args.indexOf('--lang')
const PROBE_LANG = langIndex === -1 ? 'zh' : (args[langIndex + 1] ?? 'zh')
const stepsIndex = args.indexOf('--steps')
const stepsPath = stepsIndex === -1 ? undefined : args[stepsIndex + 1]
let steps: ProbeStep[] = []
if (stepsIndex !== -1 && (stepsPath === undefined || stepsPath.startsWith('--'))) {
  console.error('cdp-probe: --steps 需要一个 JSON 文件路径')
  process.exit(2)
}
if (stepsPath !== undefined) {
  try {
    steps = parseProbeSteps(readFileSync(stepsPath, 'utf8'))
  } catch (error: unknown) {
    console.error(`cdp-probe: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
}

if (attachPort === undefined && (guiUrl === undefined || !/^https?:\/\//.test(guiUrl) || !guiUrl.includes('token='))) {
  console.error(
    "cdp-probe: PASS a booted GUI URL like 'http://127.0.0.1:<port>/?token=<t>'（demo.md §前置产出），或 --attach <devtools-port>",
  )
  process.exit(2)
}
const activeGuiUrl = guiUrl ?? ''

const verdict: CdpVerdict = {
  booted: false,
  composerReady: false,
  modalsDismissed: [],
  brandPresent: false,
  guideLabels: [],
  tabsOpened: [],
  tabFailures: [],
  askSession: null,
  askTranscriptTail: '',
  consoleProblems: [],
  wireWarnings: [],
  exceptions: [],
  clientErrors: [],
  errorRingInstalled: false,
  attached: false,
  pageUrl: '',
  tabTexts: {},
  steps: [],
  stepFailures: [],
  bodyOut: null,
  bodyTextLength: 0,
  htmlOut: null,
  watch: null,
  layoutAudit: null,
  evidenceShots: [],
}

// 页签清单 = 注册源解析（单一事实）；解析为空直接 fail-loud，不静默退化成少一个也绿。
let tabs: ReturnType<typeof parseCompanyTabCatalog> = []
try {
  const source = readFileSync(join(repositoryRoot, 'packages/company-pack/src/client/tabs/company-tab-registration.ts'), 'utf8')
  const identity = readFileSync(join(repositoryRoot, 'packages/company-pack/src/client/contract/tab-icons.tsx'), 'utf8')
  const copy = readCompanyTabCopy(repositoryRoot)
  tabs = parseCompanyTabCatalog(source, identity, copy)
} catch (error: unknown) {
  console.error(`cdp-probe: 读页签注册源失败：${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
}
if (tabs.length === 0) {
  console.error('cdp-probe: 页签注册源解析为空（格式漂移？）——拒绝以空清单通过')
  process.exit(2)
}
// en 标题同源：`parseCompanyTabCatalog` 从 readCompanyTabCopy 读到的 en 字典块派生 enTitle；缺 key 时整表为空
// 并在上面 exit 2（不静默落回中文）。此前手维护的 EN_TAB_TITLES 漏「策略」→ en 假红（2026-11-12）。
if (PROBE_LANG === 'en') tabs = tabs.map(tab => ({ ...tab, title: tab.enTitle }))
verdict.catalog = tabs.map(tab => tab.title)

// chromeBin 复用本仓 chromium 解析（loadChromium → executablePath；DSH_PROBE_CHROME 仍可覆盖——
// 驱动的候选表不动，保持「拷贝零修改」契约）。
const chromiumApi = await loadChromium(repositoryRoot).catch(() => undefined)
const chromeBin = process.env.DSH_PROBE_CHROME
  ?? (chromiumApi !== undefined ? chromiumApi.executablePath() : undefined)
let handle: CdpBrowserHandle
try {
  handle = attachPort !== undefined
    ? await attachCdpBrowser({ port: attachPort, ...(attachUrl !== undefined ? { urlIncludes: attachUrl } : {}) })
    : await launchCdpBrowser({ url: 'about:blank', ...(chromeBin !== undefined ? { chromeBin } : {}) })
} catch (error: unknown) {
  verdict.error = error instanceof Error ? error.message : String(error)
  console.log(JSON.stringify(verdict, null, 2))
  process.exit(1)
}
verdict.booted = true
verdict.attached = attachPort !== undefined
if (attachPort !== undefined) verdict.pageUrl = handle.pageUrl ?? ''
const { evaluate, consoleProblems, exceptions } = handle
const evalAs = async <T>(expr: string): Promise<T> => (await evaluate(expr)) as T
verdict.consoleProblems = consoleProblems
verdict.exceptions = exceptions

/**
 * DSH upstream Web console tripwire (`tools/lib/probe/browser-audit.ts` <- `vendor/dsh/apps/web/tests/scaffold.ts`):
 * SSE disconnect / gap-repair / discontinuity / slot-crash warnings must fail the probe,
 * never hide a broken wire behind eventual consistency.
 */
const WIRE_RESYNC_TRIPWIRE = WIRE_RESYNC_TRIPWIRE_RE
const hasFatalConsole = (): boolean =>
  consoleProblems.some(p => p.startsWith('console.error') || WIRE_RESYNC_TRIPWIRE.test(p))

/** 金样文本稳定判据：面板 async 读取未完成时不许录成期望。 */
const LOADING_MARKERS = ['读取中…', '读取团队状态…', '加载中…']
const normalizedText = (text: unknown): string => unknownText(text).replace(/\s+/g, ' ').trim()
const hasLoadingMarker = (text: unknown): boolean => LOADING_MARKERS.some(marker => normalizedText(text).includes(marker))

/** 条件轮询替代固定长 sleep（BUG-406）。 */
const waitForCondition = async (expr: string, timeoutMs: number, intervalMs = 100): Promise<boolean> => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await evaluate(expr).catch(() => false) === true) return true
    await sleep(intervalMs)
  }
  return await evaluate(expr).catch(() => false) === true
}

/** 关掉 “Get started / Add API Key / Sign in” 引导模态（隔离 home 无凭据时会弹；可能晚于首屏）。 */
const closeGetStarted = async (): Promise<unknown> => {
  const res = await evaluate(`(() => {
    const dlgRe = new RegExp(${JSON.stringify(ONBOARDING_DIALOG_RE.source)}, 'i');
    const dlg = [...document.querySelectorAll('[role="dialog"]')].find(d => dlgRe.test(d.innerText ?? ''));
    if (dlg === undefined) return 'absent';
    const buttons = [...dlg.querySelectorAll('button')];
    const close = dlg.querySelector('button[aria-label*="Close"],button[aria-label*="关闭"]')
      ?? buttons.find(b => /^(Skip|Later|稍后|跳过|Close|关闭|×)$/i.test((b.textContent ?? '').trim()))
      ?? buttons.find(b => (b.textContent ?? '').trim() === '×')
      ?? buttons.find(b => /close|关闭|later|skip/i.test(b.getAttribute('aria-label') ?? ''))
      ?? buttons.find(b => (b.textContent ?? '').trim() === '' && b.querySelector('svg') !== null);
    if (close !== undefined) { close.click(); return 'dismissed'; }
    return 'no-close';
  })()`)
  if (res === 'dismissed' || res === 'no-close') {
    await handle.pressKey('Escape').catch(() => {})
    await waitForCondition('document.querySelector(\'[role="dialog"]\') === null', 800, 40)
  }
  return res
}

/**
 * 串联清理首启引导模态（预览版说明 → Get started），并确认 `#root` 解除 `inert`。
 * 两个模态都经 `OnboardingModal` 把 `#root.inert` 置为 true；不先清理的话，
 * `Menu.tsx` 的 MutationObserver 会在点开工作区菜单的同一拍把它立刻关掉。
 */
const dismissOnboardingModals = async (): Promise<void> => {
  if (attachPort !== undefined) {
    if (verdict.getStarted === undefined || verdict.getStarted === 'absent') {
      verdict.getStarted = 'skipped-attach'
    }
    return
  }
  const noticeNames = ['Internal Testing Notice', 'Preview Notice', '内部测试说明', '预览版说明']
  const pushDismissed = (label: string): void => {
    if (!verdict.modalsDismissed.includes(label)) verdict.modalsDismissed.push(label)
  }
  for (let pass = 0; pass < 3; pass += 1) {
    let acted = false
    for (const name of noticeNames) {
      const dismissed = await evaluate(`(() => {
        const dialogs = [...document.querySelectorAll('[role="dialog"]')];
        const dlg = dialogs.find(d => (d.innerText ?? '').includes(${JSON.stringify(name)}));
        if (dlg === undefined) return 'absent';
        const btn = [...dlg.querySelectorAll('button')].find(b => {
          const text = (b.textContent ?? '').trim();
          return text.includes('Continue') || text.includes('继续');
        });
        if (btn === undefined) return 'no-continue';
        btn.click();
        return 'dismissed';
      })()`)
      if (dismissed === 'dismissed') {
        pushDismissed(name)
        acted = true
      }
    }
    const getStarted = await closeGetStarted()
    if (getStarted === 'dismissed') {
      verdict.getStarted = 'dismissed'
      pushDismissed('Get started')
      acted = true
    } else if (verdict.getStarted !== 'dismissed') {
      verdict.getStarted = getStarted
    }
    const cleared = await waitForCondition(
      'document.querySelector(\'[role="dialog"]\') === null && document.getElementById(\'root\')?.inert !== true',
      800,
      80,
    )
    if (cleared && !acted) break
    if (cleared) {
      // 刚点掉 step-1 模态后，step-2（Get started）可能紧随异步配置写入挂载；短等一拍确认。
      const stayClear = !(await waitForCondition('document.querySelector(\'[role="dialog"]\') !== null', 250, 50))
      if (stayClear) break
    }
  }
}

/** 失败现场：截图 + body 文本 + verdict + console，落到 runtime 诊断区（不再只打印 JSON）。 */
async function writeEvidence(reason: string): Promise<string> {
  const dir = diagnosisDir(repositoryRoot, 'cdp-probe')
  verdict.evidenceDir = dir
  writeFileSync(join(dir, 'verdict.json'), JSON.stringify({ reason, ...verdict }, null, 2), 'utf8')
  writeFileSync(join(dir, 'console.log'), [...consoleProblems, ...exceptions].join('\n'), 'utf8')
  writeFileSync(join(dir, 'client-errors.json'), JSON.stringify(verdict.clientErrors, null, 2), 'utf8')
  const body = await evaluate('document.body.innerText').catch(() => '')
  writeFileSync(join(dir, 'body.txt'), typeof body === 'string' ? body : JSON.stringify(body), 'utf8')
  await handle.screenshot(join(dir, 'page.png')).catch(() => {})
  console.error(`cdp-probe: 证据目录 = ${dir}`)
  return dir
}

try {
  // 主动导航（两段式——实测教训：冷 profile 直接带 token URL，303 换 cookie 链会丢状态、
  // 页面停在 "authentication required"；先到 origin 建立上下文再带 token 进，完整挂载）。
  // console 捕获从起手就位（加载期问题不漏）。
  if (attachPort === undefined) {
    const origin = new URL(activeGuiUrl).origin
    await evaluate(`location.href = ${JSON.stringify(origin)}`).catch(() => {})
    await waitForCondition(`location.origin === ${JSON.stringify(origin)} && document.readyState === 'complete'`, 2000, 120)
    await evaluate(`location.href = ${JSON.stringify(activeGuiUrl)}`).catch(() => {})
  }
  // 壳就绪：冷启动默认进梦之队总部时 composer 不在主区——HQ 或 composer 任一即可继续。
  const shellReady = await waitForCondition(
    'document.querySelector(\'[data-composer-input][contenteditable="true"]\') !== null'
    + ' || document.querySelector(\'[data-hq-container]\') !== null',
    20_000,
    200,
  )
  let composerReady = false
  if (shellReady) {
    await dismissOnboardingModals()
    const onHqOnly = await evaluate(`(() => {
      const hq = document.querySelector('[data-hq-container]') !== null;
      const composer = document.querySelector('[data-composer-input][contenteditable="true"]') !== null;
      return hq && !composer;
    })()`) === true
    if (onHqOnly) {
      await evaluate(`(() => {
        const back = document.querySelector('[data-hq-back]')
          ?? [...document.querySelectorAll('button')].find(b => /返回对话|回到：|Back to/i.test(b.textContent ?? ''));
        if (back instanceof HTMLElement) back.click();
      })()`)
    }
    composerReady = await waitForCondition(
      'document.querySelector(\'[data-composer-input][contenteditable="true"]\') !== null',
      12_000,
      200,
    )
  }
  verdict.composerReady = composerReady
  // BUG-1181：全新浏览器上下文没有已选工作区时，从 HQ「返回对话」后聊天 hero 停在「选择工作区」，
  // [data-composer-input][contenteditable="true"] 不存在 → composerReady=false（window --restart 自检
  // 与 ui-scene --isolated 偶发 FAIL）。像用户一样：先清引导模态解 inert，点工作区 chip 选盘并等
  // openWorkspace 落会话，必要时再点「新会话」。
  const pickWorkspaceWhenUnselected = async (): Promise<boolean> => {
    await dismissOnboardingModals()
    await waitForCondition('document.getElementById(\'root\')?.inert !== true', 2000, 100)
    // 聊天 hero 可能还在渲染（高负载下 12s 预算不够）——先等「选择工作区」态出现。
    await waitForCondition('/选择工作区|Choose a? ?workspace/i.test(document.body.innerText)', 5000, 100)
    const bodyText = await evaluate('document.body.innerText').catch(() => '')
    if (typeof bodyText !== 'string' || !/选择工作区|Choose a? ?workspace/i.test(bodyText)) return false
    const opened = await evaluate(`(() => {
      const chip = document.querySelector('button[aria-label="选择工作区"], button[aria-label="Choose workspace"]');
      if (chip === null) return false;
      chip.click();
      return true;
    })()`) === true
    if (!opened) return false
    await waitForCondition('document.querySelectorAll(\'[role="menuitem"]\').length > 0', 5000, 100)
    const chosen = await evaluate(`(() => {
      const items = [...document.querySelectorAll('[role="menuitem"]')].filter(e => (e.textContent ?? '').trim() !== '');
      if (items.length === 0) return false;
      const preferred = items.find(e => (e.textContent ?? '').includes('company-workspace')) ?? items[0];
      preferred.click();
      return true;
    })()`) === true
    if (!chosen) return false
    await waitForCondition('document.querySelectorAll(\'[role="menuitem"]\').length === 0', 4000, 100)
    // onPick(workspaceId) 触发异步 openWorkspace；先等它挂出 composer，避免立即点「新会话」被 beginNavigation 中止。
    if (await waitForCondition('document.querySelector(\'[data-composer-input][contenteditable="true"]\') !== null', 8000, 200)) {
      return true
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await evaluate(`(() => {
        const btn = [...document.querySelectorAll('button')].find(b => /^(新会话|New Session)/.test((b.textContent ?? '').trim()));
        if (btn !== undefined) btn.click();
      })()`)
      if (await waitForCondition('document.querySelector(\'[data-composer-input][contenteditable="true"]\') !== null', 4000, 200)) return true
    }
    return false
  }
  if (!composerReady && attachPort === undefined) {
    composerReady = await pickWorkspaceWhenUnselected()
    verdict.composerReady = composerReady
  }

  // 未登录/未配凭据的 home 会停在 onboarding（add API key / sign in）——那是**环境未就绪**，
  // 不是页面渲染坏（R3-23：盘上 2026-10-26 的现场就是 0/9 页签 + blank console）。判成 exit 2，
  // 免得 agent 把「没配 key」误诊成 client 崩了。
  if (!composerReady) {
    const bodyText = await evaluate('document.body.innerText').catch(() => '')
    const pendingOnboarding = typeof bodyText === 'string' && /Add API Key|Sign in to your DeepSeek account/i.test(bodyText)
    if (pendingOnboarding) {
      verdict.reason = 'not-onboarded'
      verdict.evidenceDir = await writeEvidence('not-onboarded')
      if (!keepBrowser) await handle.settle()
      console.log(JSON.stringify(verdict, null, 2))
      console.error('cdp-probe: 页面停在登录/凭据引导——该 home 未就绪（exit 2），不是渲染失败；先配凭据或换已 onboarding 的 home。')
      process.exit(2)
    }
  }

  // 首启引导模态复检（可能晚于壳就绪 1–2s 出现）；已在 shellReady 后清过时此处秒退。
  await dismissOnboardingModals()

  // 品牌（AppFrame 主标题，DSH_CLIENT_TITLE 构建期注入）
  verdict.brandPresent = await evaluate('/DSH (梦之队|Dream Team)/.test(document.body.innerText)') === true

  const ensureHqLanding = async (): Promise<boolean> => {
    let visible = await waitForCondition('document.querySelector(\'[data-hq-container]\') !== null', 4000, 80)
    if (!visible) {
      await evaluate(`(() => {
        const direct = document.querySelector('button[aria-label="梦之队总部"], button[aria-label="Dream Team HQ"]');
        const btn = direct ?? [...document.querySelectorAll('button')].find(b => /梦之队总部|Dream Team HQ/.test((b.textContent ?? '') + ' ' + (b.getAttribute('aria-label') ?? '')));
        if (btn !== undefined && btn !== null) btn.click();
      })()`)
      visible = await waitForCondition('document.querySelector(\'[data-hq-container]\') !== null', 5000, 80)
    }
    const hasOverview = await evaluate(
      'document.querySelector(\'[data-hq-space="briefing"]\') !== null && (document.querySelector(\'[data-hq-dispatch-bar]\') !== null || /需要你拍板|待拍板|Needs your decision|Decisions needed|waiting on you/i.test(document.body.innerText))',
    ) === true
    return visible && hasOverview
  }

  /**
   * 开一个公司页签。`direct` 先试页签条（新会话的 dock 可能还停在上一页签）；
   * 否则走 Start-chip → guide 入口（默认断言面的既有路径）。
   */
  const tabVisibleExpr = (title: string): string => `(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(`[data-company-tab-title="${title}"]`)})];
    return nodes.some(el => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  })()`
  const openCompanyTab = async (title: string, { direct = true }: { readonly direct?: boolean } = {}): Promise<'tab' | 'guide' | 'absent'> => {
    if (direct) {
      const onTabBar = await evaluate(`(() => {
        const tab = [...document.querySelectorAll('[data-dockkit-tab]')].find(t => (t.textContent ?? '').includes(${JSON.stringify(title)}));
        if (tab === undefined) return false;
        tab.click();
        return true;
      })()`) === true
      if (onTabBar) {
        // 判可见而非仅判节点存在（盲审 B5）：dock 保留后台子树，隐藏节点早已存在于 DOM 中。
        await waitForCondition(tabVisibleExpr(title), 800, 60)
        return 'tab'
      }
    }
    await evaluate(`(() => {
      const back = [...document.querySelectorAll('[data-dockkit-tab]')].find(t => /start|开始/i.test(t.textContent ?? ''));
      if (back !== undefined) { back.click(); return; }
      const add = document.querySelector('[data-dockkit-add-tab]');
      if (add !== null) add.click();
    })()`)
    await waitForCondition('document.querySelector(\'[class*="wk-guide-entry-label"]\') !== null', 800, 50)
    const clicked = await evaluate(`(() => {
      const entry = [...document.querySelectorAll('[class*="wk-guide-entry-label"]')].find(e => (e.textContent ?? '').includes(${JSON.stringify(title)}));
      if (entry === undefined) return false;
      entry.click();
      return true;
    })()`) === true
    if (clicked) {
      await waitForCondition(tabVisibleExpr(title), 1000, 60)
    }
    return clicked ? 'guide' : 'absent'
  }
  /** 读一个公司页签的面板体（title = 面板外框自己的显示名，每会话唯一）。 */
  const readCompanyTab = (title: string): Promise<TabBodyProbe | undefined> => evalAs<TabBodyProbe | undefined>(`(() => {
    const el = document.querySelector(${JSON.stringify(`[data-company-tab-title="${title}"]`)});
    if (el === null) return { present: false, visible: false, textLength: 0, text: '' };
    const rect = el.getBoundingClientRect();
    const text = (el.innerText ?? '').trim();
    return { present: true, visible: rect.width > 0 && rect.height > 0, textLength: text.length, text };
  })()`)
  if (attachPort === undefined) {
    verdict.hqLanding = await ensureHqLanding()
    if (!verdict.hqLanding) {
      verdict.tabFailures.push('hq-landing: 梦之队总部总览未就绪')
    }
    await evaluate(`(() => {
      const back = document.querySelector('[data-hq-back]')
        ?? [...document.querySelectorAll('button')].find(b => /返回对话|回到：|Back to/i.test(b.textContent ?? ''));
      if (back instanceof HTMLElement) back.click();
    })()`)
    await waitForCondition('document.querySelector(\'[data-composer-input][contenteditable="true"]\') !== null', 4000, 80)
    // 右栏全部公司页签：guide 清点 → 逐个开（Start-chip 回切——开一个页签后 guide 列表被
    // 页签条替换，必须回 Start 再开下一个；dock 为每会话保留前后台子树 ⇒ 断言用 includes 扫全文）。
    await evaluate(`(() => {
      const btn = [...document.querySelectorAll('button')].find(b => /Open right sidebar|打开右侧边栏/.test(b.getAttribute('aria-label') ?? ''));
      if (btn !== undefined) btn.click();
    })()`)
    await waitForCondition('document.querySelectorAll(\'[class*="wk-guide-entry-label"]\').length > 0', 1500, 100)
    verdict.guideLabels = (await evalAs<(string | null)[] | undefined>(
      'Array.from(document.querySelectorAll(\'[class*="wk-guide-entry-label"]\')).map(e => e.textContent)',
    )) ?? []
    const missingGuides = tabs.filter(tab => !verdict.guideLabels.some(label => (label ?? '').includes(tab.title)))
    if (missingGuides.length > 0) {
      verdict.tabFailures.push(`guide 缺失：${missingGuides.map(tab => tab.title).join('、')}`)
    }
    // ⚠ 驱动的 evaluate 不 await Promise——时序由场景侧条件轮询控制，页面动作用同步 IIFE。
    for (const tab of tabs) {
      const clicked = (await openCompanyTab(tab.title, { direct: false })) === 'guide'
      // title 是面板外框自己拿到的显示名，不受 contentId/kind 语义影响；每个 catalog 条目唯一。
      const probeBody = (): Promise<TabBodyProbe | undefined> => readCompanyTab(tab.title)
      let rendered = await probeBody()
      const bodyDeadline = Date.now() + 3000
      while (Date.now() < bodyDeadline && !(rendered?.present === true && rendered.visible === true && (rendered.textLength ?? 0) > 0)) {
        await sleep(100)
        rendered = await probeBody()
      }
      // --texts 是金样的输入：等面板文本稳定（连续两次归一化相同且不含 loading 占位）再录。
      // 只对 captureTexts 生效；默认断言面保持原先的快速档。
      let settled = true
      if (clicked && rendered?.present === true && rendered.visible === true && (rendered.textLength ?? 0) > 0 && captureTexts) {
        settled = false
        let previous = normalizedText(rendered.text)
        for (let i = 0; i < 12; i++) {
          await sleep(150)
          const next = await probeBody()
          if (next?.present === true && next.visible === true) rendered = next
          const current = normalizedText(next?.text)
          if (next?.present === true && next.visible === true && current === previous && !hasLoadingMarker(current)) {
            settled = true
            break
          }
          previous = current
        }
      }
      const ok = clicked && rendered !== undefined && rendered.present === true && rendered.visible === true
        && (rendered.textLength ?? 0) > 0 && settled
      if (ok && rendered !== undefined) {
        verdict.tabsOpened.push(tab.title)
        if (captureTexts && typeof rendered.text === 'string') verdict.tabTexts[tab.title] = rendered.text
      } else {
        const why = !clicked ? 'entry' : rendered?.present !== true ? 'body' : rendered.visible !== true ? 'hidden' : !settled ? 'not-settled' : 'empty'
        verdict.tabFailures.push(`${tab.title}(${why})`)
      }
    }
    if (verdict.tabsOpened.length !== tabs.length) {
      verdict.tabFailures.unshift(`仅 ${String(verdict.tabsOpened.length)}/${String(tabs.length)} 开`)
    }
    // 隔离 home 的 onboarding 模态可能晚于首屏 1–2s 才出现；页签扫完再关一次，别让它挡截图。
    const lateGetStarted = await closeGetStarted()
    verdict.getStartedLate = lateGetStarted
    if (lateGetStarted === 'dismissed') verdict.modalsDismissed.push('Get started (late)')
    if (lateGetStarted === 'dismissed') await sleep(500)
    // --watch-tab：先开该页签取 before（--ask 之前），收口后再取 after——全程不刷新页面。
    if (watchTab !== undefined) {
      const opened = await openCompanyTab(watchTab, { direct: false })
      const before = await readCompanyTab(watchTab)
      verdict.watch = {
        tab: watchTab,
        opened,
        before: { present: before?.present === true, length: before?.textLength ?? 0, text: (before?.text ?? '').slice(-1200) },
        after: null,
        updated: false,
        expect: watchExpect ?? null,
        expectFound: null,
      }
    }
  } else {
    const body = await evaluate('document.body.innerText').catch(() => '')
    verdict.tabTexts['(attached)'] = typeof body === 'string' ? body : JSON.stringify(body)
  }

  // --ask：真建会话（registry default = ceo）→ 输入 → 发送 → 轮次收口 → 抓 transcript 尾。
  // 收口信号 = 正文增长后连续两次采样不变（主会话无 advisor 那种 "Completed in" 标记；
  // 文本长度在 header 计时器下不可作完成信号，文本稳定化才是）。
  if (attachPort === undefined && ask !== undefined && composerReady) {
    verdict.askSession = 'new-session(default-preset)'
    const typed = await evaluate(`(() => {
      const editable = document.querySelector('[data-composer-input][contenteditable="true"]');
      if (editable === null) return 'no-editable';
      editable.focus();
      const ok = document.execCommand('insertText', false, ${JSON.stringify(ask)});
      return ok === true ? 'typed' : 'insert-failed';
    })()`)
    if (typed !== 'typed') verdict.askError = typed
    else {
      const sent = await evaluate(`(() => {
        const editable = document.querySelector('[data-composer-input][contenteditable="true"]');
        editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        return 'sent';
      })()`)
      verdict.sent = sent
      const pageText = async (): Promise<string> => {
        const raw = await evaluate('document.body.innerText')
        return typeof raw === 'string' ? raw : unknownText(raw)
      }
      let prev = await pageText()
      let stable = 0
      let grew = false
      for (let i = 0; i < 45 && stable < 3; i++) {
        await sleep(4000)
        const now = await pageText()
        if (now.length > prev.length) {
          grew = true
          stable = 0
        } else if (now.length === prev.length) stable++
        else stable = 0
        prev = now
      }
      verdict.askTranscriptGrew = grew
      verdict.askTranscriptTail = prev.slice(-450)
    }
  }
  // --watch-tab 的 after：**不刷新页面**，重新开同一页签再读——这就是「面板跟不跟会话」的判据。
  if (verdict.watch !== null) {
    const opened = await openCompanyTab(verdict.watch.tab)
    const after = await readCompanyTab(verdict.watch.tab)
    const text = after?.text ?? ''
    verdict.watch.after = { opened, present: after?.present === true, length: text.length, text: text.slice(-1200) }
    verdict.watch.updated = text !== verdict.watch.before.text
    if (watchExpect !== undefined) verdict.watch.expectFound = text.includes(watchExpect)
  }
  // --steps：受控交互（按可见文本点击 / 等文本 / 断言文本 / 向选择器输入），复现“点按钮白了”。
  for (const [index, step] of (attachPort === undefined ? steps : []).entries()) {
    const at = index + 1
    let ok = false
    let detail = ''
    const waitMs = step.timeoutMs ?? 5000
    if (step.action === 'clickText') {
      const deadline = Date.now() + waitMs
      do {
        ok = await evaluate(`(() => {
          const val = ${JSON.stringify(step.value)};
          const els = [...document.querySelectorAll('button,[role="tab"],[role="button"],[role="treeitem"],a,[data-dockkit-tab],[data-session-id],[class*="wk-guide-entry-label"]')];
          const el = els.find(e => (e.textContent ?? '').includes(val));
          if (el !== undefined) { el.click(); return true; }
          if (val === 'REQ-001') {
            const sidebarEls = [...document.querySelectorAll('aside button, nav button, aside [role="button"], [data-session-id], [role="treeitem"]')];
            const exact = sidebarEls.find(e => /REQ-001|Product Kickoff|新产品立项/.test((e.textContent ?? '').trim()));
            const seeded = exact ?? sidebarEls.find(e => {
              const text = (e.textContent ?? '').trim();
              const rect = e.getBoundingClientRect();
              return rect.left < 280 && rect.top > 240 && rect.height >= 24 && rect.height <= 48
                && (/未命名|Untitled/.test(text) || e.querySelector('[class*="wk-role-badge"]') !== null);
            });
            if (seeded !== undefined) { seeded.click(); return true; }
          }
          return false;
        })()`) === true
        if (ok) break
        await sleep(200)
      } while (Date.now() < deadline)
      detail = ok ? `clicked ${step.value}` : `no element containing ${step.value}`
      if (ok) await sleep(300)
      if (ok && step.value === 'REQ-001') {
        await waitForCondition('(document.querySelector(\'[data-conversation-region="chat"]\')?.getAttribute(\'data-content-phase\') ?? \'\') === \'active\'', 5000, 100)
      }
    } else if (step.action === 'clickSelector') {
      const deadline = Date.now() + waitMs
      do {
        ok = await evaluate(`(() => {
          const el = document.querySelector(${JSON.stringify(step.value)});
          if (el === null) return false;
          el.click();
          return true;
        })()`) === true
        if (ok) break
        await sleep(200)
      } while (Date.now() < deadline)
      detail = ok ? `clicked ${step.value}` : `no element for ${step.value}`
      if (ok) await sleep(300)
    } else if (step.action === 'pressKey') {
      const pressed = await handle.pressKey(step.value)
      await sleep(300)
      ok = pressed === 'pressed'
      detail = ok ? `pressed ${step.value}` : `pressKey unavailable/unsupported: ${step.value}`
    } else if (step.action === 'typeText') {
      const [selector, text] = step.value
      const deadline = Date.now() + waitMs
      do {
        ok = await evaluate(`(() => {
          const el = document.querySelector(${JSON.stringify(selector)});
          if (el === null) return false;
          el.focus();
          return document.execCommand('insertText', false, ${JSON.stringify(text)}) === true;
        })()`) === true
        if (ok) break
        await sleep(200)
      } while (Date.now() < deadline)
      detail = ok ? `typed into ${selector}` : `selector missing or insert failed: ${selector}`
    } else {
      const deadline = Date.now() + waitMs
      do {
        const body = await evaluate('document.body.innerText')
        ok = typeof body === 'string' && body.includes(step.value)
        if (ok || step.action === 'expectText') break
        await sleep(250)
      } while (Date.now() < deadline)
      detail = ok ? `found ${step.value}` : `missing ${step.value}${step.action === 'waitText' ? ` within ${String(waitMs)}ms` : ''}`
    }
    verdict.steps.push({ index: at, action: step.action, ok, detail })
    if (!ok) {
      verdict.stepFailures.push(`step ${String(at)} ${step.action}: ${detail}`)
      break
    }
  }
  // --html-out：完整 DOM（innerText 排除 display:none/折叠子树；排查 toolview 是否“在但不可见”）。
  if (htmlOut !== undefined) {
    const html = await evaluate('document.documentElement.outerHTML').catch(() => '')
    try {
      const target = resolve(htmlOut)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, unknownText(html), 'utf8')
      verdict.htmlOut = target
    } catch (error: unknown) {
      verdict.htmlOutError = error instanceof Error ? error.message : String(error)
    }
  }
  // --body-out：完整的可见正文（含 transcript 里被 450 字截断的 toolview/卡片标签）。
  if (bodyOut !== undefined) {
    const body = await evaluate('document.body.innerText').catch(() => '')
    const bodyStr = unknownText(body)
    try {
      const target = resolve(bodyOut)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, bodyStr, 'utf8')
      verdict.bodyOut = target
      verdict.bodyTextLength = bodyStr.length
    } catch (error: unknown) {
      verdict.bodyOutError = error instanceof Error ? error.message : String(error)
    }
  }
  // --audit-layout / --evidence-shots（W4）：多视口（1440×900 / 1280×800 / 960×720）× 双主题（light / dark）
  // 几何防线（零横向溢出 / Hero 与底栏不裁断不竖折 / 聊天流可视高度占比 >= 65% / HQ 960px 6 高管 + 3 样板动议）。
  if (attachPort === undefined && auditLayout) {
    const viewports = [
      { label: '1440x900', width: 1440, height: 900 },
      { label: '1280x800', width: 1280, height: 800 },
      { label: '960x720', width: 960, height: 720 },
    ] as const
    const themes = ['light', 'dark'] as const
    const layoutChecks: unknown[] = []
    const layoutFailures: string[] = []
    const applyTheme = async (theme: string): Promise<void> => {
      await evaluate(`(async () => {
        document.body.toggleAttribute('data-ds-dark-theme', ${JSON.stringify(theme === 'dark')});
        document.documentElement.style.colorScheme = ${JSON.stringify(theme)};
        document.documentElement.setAttribute('data-dsh-theme-source', ${JSON.stringify(theme)});
        void document.body.offsetHeight;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        try {
          for (const a of document.getAnimations()) {
            try { a.finish(); } catch {}
          }
        } catch {}
      })()`)
      await sleep(160)
    }
    const setRightSidebar = async (wantOpen: boolean): Promise<void> => {
      await evaluate(`(() => {
        const openBtn = [...document.querySelectorAll('button')].find(b => /Open right sidebar|打开右侧边栏|展开右侧边栏/.test(b.getAttribute('aria-label') ?? ''));
        const closeBtn = [...document.querySelectorAll('button')].find(b => /Close right sidebar|Collapse right sidebar|关闭右侧边栏|收起右侧边栏/.test(b.getAttribute('aria-label') ?? ''));
        if (${JSON.stringify(wantOpen)} && openBtn !== undefined) openBtn.click();
        if (${JSON.stringify(!wantOpen)} && closeBtn !== undefined) closeBtn.click();
      })()`)
      await sleep(220)
    }
    const openHq = async (): Promise<boolean> => {
      const clicked = await evaluate(`(() => {
        const direct = document.querySelector('button[aria-label="梦之队总部"], button[aria-label="Dream Team HQ"]');
        const btn = direct ?? [...document.querySelectorAll('button')].find(b => /梦之队总部|Dream Team HQ/.test((b.textContent ?? '') + ' ' + (b.getAttribute('aria-label') ?? '')));
        if (btn === undefined || btn === null) return false;
        btn.click();
        return true;
      })()`) === true
      if (clicked) await waitForCondition('document.querySelector(\'[data-hq-container]\') !== null', 2000, 80)
      return clicked
    }
    const closeHq = async (): Promise<void> => {
      await evaluate(`(() => {
        const root = document.querySelector('[data-company-hq], [class$="wk-hq"], [class*="wk-hq "]') ?? document;
        const back = root.querySelector('[data-hq-back]')
          ?? [...root.querySelectorAll('button')].find(b => /返回对话|回到：|Back to/i.test(b.textContent ?? ''));
        if (back instanceof HTMLElement) back.click();
      })()`)
      await waitForCondition('document.querySelector(\'[data-hq-container]\') === null && document.querySelector(\'[data-composer-input]\') !== null', 2000, 80)
    }
    const measureShell = (): Promise<ShellMetrics | undefined> => evalAs<ShellMetrics | undefined>(`(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
      const heroMenu = document.querySelector('[class*="wk-hero-menu"], [class*="wk-ux-hero-options"], [data-company-hero-options]');
      const heroRect = heroMenu ? heroMenu.getBoundingClientRect() : null;
      const heroParentRect = heroMenu?.parentElement ? heroMenu.parentElement.getBoundingClientRect() : null;
      const heroClipped = heroRect !== null && (
        heroRect.right > vw + 1
        || heroRect.left < -1
        || heroRect.width <= 0
        || (heroParentRect !== null && heroParentRect.width > 0 && heroRect.right > heroParentRect.right + 2)
      );
      const pill = document.querySelector('[data-company-composer-dock], [class*="wk-composer-status"]');
      const pillRect = pill ? pill.getBoundingClientRect() : null;
      const pillWrapped = pill !== null && pillRect !== null && (
        pillRect.width <= 0
        || pillRect.height > 36
        || /色：\\n|角色\\n/.test(pill.innerText ?? '')
      );
      const chatRegion = document.querySelector('[data-conversation-region="chat"]');
      const seat = document.querySelector('[data-conversation-region="composer"]');
      const phase = chatRegion?.getAttribute('data-content-phase') ?? '';
      const isHero = phase === 'hero'
        || heroMenu !== null
        || document.querySelector('[data-company-hero-brand], [class*="wk-hero-brand-mark"]') !== null;
      const heroBrandEl = document.querySelector('[data-company-hero-brand]');
      const heroTitleEl = document.querySelector('[data-company-hero-title]');
      const heroTitleRect = heroTitleEl ? heroTitleEl.getBoundingClientRect() : null;
      const heroTitleText = (heroTitleEl?.textContent ?? '').trim();
      const heroTitleBroken = phase === 'hero' && (
        heroTitleEl === null
        || heroTitleText === ''
        || heroTitleText === 'brand.name'
        || heroTitleRect === null
        || heroTitleRect.width <= 0
        || heroTitleRect.height <= 0
        || heroTitleRect.right > vw + 1
        || heroTitleRect.left < -1
      );
      const heroHitbox = heroBrandEl?.closest('[data-slot="conversation.hero.brand.mark"]')?.parentElement ?? null;
      const heroSibling = heroHitbox?.nextElementSibling ?? null;
      const heroSiblingVisible = heroSibling !== null && getComputedStyle(heroSibling).display !== 'none';
      const heroHeadlineText = heroHitbox?.parentElement?.innerText ?? '';
      const heroChatText = chatRegion?.innerText ?? '';
      const upstreamHeroLeaked = phase === 'hero' && (
        heroHitbox === null
        || heroSiblingVisible
        || /探索未至之境|Into the Unknown|预览版|\\bPreview\\b/.test(heroHeadlineText)
        || /探索未至之境|Into the Unknown/.test(heroChatText)
      );
      const chatHeight = chatRegion ? chatRegion.getBoundingClientRect().height : 0;
      const seatHeight = seat ? seat.getBoundingClientRect().height : 0;
      const visibleChatHeight = Math.max(0, chatHeight - seatHeight);
      const chatHeightRatio = vh > 0 && chatHeight > 0 ? Number((visibleChatHeight / vh).toFixed(3)) : 0;
      const headerCorner = document.querySelector('[data-conversation-header-corner]');
      const headerNav = headerCorner?.parentElement?.querySelector('nav') ?? null;
      const headerRect = headerNav ? headerNav.getBoundingClientRect() : null;
      const cornerRect = headerCorner ? headerCorner.getBoundingClientRect() : null;
      const headerTitleWidth = headerRect ? Math.round(headerRect.width) : 0;
      const headerTitleCrushed = !isHero && headerNav !== null && (
        headerTitleWidth < 48
        || (headerRect !== null && headerRect.height > 44)
        || (headerRect !== null && cornerRect !== null && cornerRect.width > 0 && headerRect.right > cornerRect.left + 4)
      );
      const roleChipCount = document.querySelectorAll('[class*="wk-role-chip-wrap"]').length;
      const reqChipCount = document.querySelectorAll('[class*="wk-req-chip-wrap"]').length;
      const turnTailCount = document.querySelectorAll('[data-company-turn-tail], [class$="wk-turn-tail"], [class*="wk-turn-tail "]').length;
      const heroOptionsLeaked = phase === 'hero' && heroMenu !== null;
      return {
        vw, vh, docOverflow, heroClipped, heroOptionsLeaked, heroTitleBroken, upstreamHeroLeaked, pillPresent: pill !== null, pillWrapped,
        chatHeightRatio, isHero, phase, headerTitlePresent: headerNav !== null, headerTitleWidth, headerTitleCrushed,
        roleChipCount, reqChipCount, turnTailCount,
      };
    })()`)
    const measureHq = (): Promise<HqMetrics | undefined> => evalAs<HqMetrics | undefined>(`(() => {
      const vw = window.innerWidth;
      const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
      const container = document.querySelector('[data-hq-container]');
      const rect = container ? container.getBoundingClientRect() : null;
      const execCount = document.querySelectorAll('[data-hq-exec-card]').length;
      const starterCount = document.querySelectorAll('[data-hq-starter-card]').length;
      const containerWidth = rect ? Math.round(rect.width) : 0;
      return { vw, docOverflow, hqPresent: container !== null, containerWidth, execCount, starterCount };
    })()`)
    const measureHqSegments = (): Promise<HqSegmentsMetrics | undefined> => evalAs<HqSegmentsMetrics | undefined>(`(() => {
      const tl = document.querySelector('[data-company-hq] [role="tablist"]');
      const wrap = document.querySelector('[data-company-hq] [class*="wk-tablist-scroll"]');
      const active = tl ? tl.querySelector('[aria-selected="true"]') : null;
      const ind = tl ? [...tl.querySelectorAll('span[aria-hidden="true"]')].find(el => getComputedStyle(el).position === 'absolute') : null;
      const a = active ? active.getBoundingClientRect() : null;
      const i = ind ? ind.getBoundingClientRect() : null;
      return {
        present: tl !== null,
        hasScrollWrap: wrap !== null,
        tabsOverflowX: tl ? getComputedStyle(tl).overflowX : '',
        activeText: active ? (active.textContent ?? '').trim() : '',
        deltaLeft: a !== null && i !== null ? Math.round(Math.abs(i.left - a.left)) : null,
        deltaWidth: a !== null && i !== null ? Math.round(Math.abs(i.width - a.width)) : null,
      };
    })()`)
    const measureHubBar = (): Promise<HubBarMetrics | undefined> => evalAs<HubBarMetrics | undefined>(`(() => {
      const pane = document.querySelector('[data-company-hub]');
      const bar = pane ? pane.querySelector('[class*="wk-hub-bar"]') : null;
      const body = pane ? pane.querySelector('[class*="wk-hub-body"]') : null;
      const tabs = pane ? pane.querySelector('[class*="wk-hub-bar"] [role="tablist"]') : null;
      const wrap = pane ? pane.querySelector('[class*="wk-hub-bar"] [class*="wk-tablist-scroll"]') : null;
      const br = bar ? bar.getBoundingClientRect() : null;
      const rr = body ? body.getBoundingClientRect() : null;
      const tabRects = pane ? [...pane.querySelectorAll('[class*="wk-hub-bar"] [role="tab"]')].map(t => t.getBoundingClientRect()) : [];
      return {
        present: bar !== null,
        barHeight: br ? Math.round(br.height) : 0,
        barFlexShrink: bar ? getComputedStyle(bar).flexShrink : '',
        bodyGap: br !== null && rr !== null ? Math.round((rr.top - br.bottom) * 100) / 100 : null,
        hasScrollWrap: wrap !== null,
        tabsOverflowX: tabs ? getComputedStyle(tabs).overflowX : '',
        minTabHeight: tabRects.length > 0 ? Math.round(Math.min(...tabRects.map(r => r.height))) : 0,
        docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    })()`)
    const measureNarrowCards = (): Promise<NarrowCardsMetrics | undefined> => evalAs<NarrowCardsMetrics | undefined>(`(() => {
      const url = 'https://example.com/very/long/unbreakable/path/to/deliverables/2026-12-05-enterprise-reconciliation-architecture-spec/final.md';
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;top:0;left:0;width:390px;padding:16px;box-sizing:border-box;z-index:9999;background:var(--dsw-alias-bg-base);';
      const cls = ${resolveCompanyClassExpr()};
      wrap.innerHTML = '<div class="' + cls('wk-delegation') + '" data-tool="team_task_create" data-state="ok"><div class="' + cls('wk-delegation-head') + '"><div class="' + cls('wk-delegation-trigger') + '" role="button" aria-expanded="true"><span class="' + cls('wk-delegation-role') + '">创建任务 · ' + url + '</span><span class="' + cls('wk-delegation-state') + '">收起</span></div></div></div>'
        + '<div class="' + cls('wk-signoff-tool') + '" data-state="error"><div class="' + cls('wk-signoff-row') + '"><span class="' + cls('wk-signoff-value') + '">' + url + '</span></div><div class="' + cls('wk-signoff-note') + '">Error: ' + url + '</div></div>'
        + '<div class="' + cls('wk-cmd-card') + '"><div class="' + cls('wk-cmd-card-summary') + '">' + url + '</div></div>';
      document.body.appendChild(wrap);
      const state = wrap.querySelector('[class*="wk-delegation-state"]').getBoundingClientRect();
      const role = wrap.querySelector('[class*="wk-delegation-role"]').getBoundingClientRect();
      const signoff = wrap.querySelector('[class*="wk-signoff-value"]').getBoundingClientRect();
      const cmd = wrap.querySelector('[class*="wk-cmd-card-summary"]');
      const out = {
        viewport: 390,
        triggerRight: Math.round(Math.max(role.right, state.right)),
        signoffRight: Math.round(signoff.right),
        cmdOverflow: cmd.scrollWidth > cmd.clientWidth,
        docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
      wrap.remove();
      return out;
    })()`)
    const measureCompanyCss = (): Promise<CompanyCssMetrics | undefined> => evalAs<CompanyCssMetrics | undefined>(`(() => {
      const parse = c => (String(c).match(/[\\d.]+/g) ?? []).map(Number).slice(0, 3);
      const lum = rgb => { const f = v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]) };
      const banner = document.createElement('div');
      banner.id = 'dsh-instance-guard-banner';
      banner.textContent = 'multi instance';
      document.body.appendChild(banner);
      const bcs = getComputedStyle(banner);
      const br = banner.getBoundingClientRect();
      const [hi, lo] = [lum(parse(bcs.color)), lum(parse(bcs.backgroundColor))].sort((a, b) => b - a);
      const bannerOut = {
        contrast: Number(((hi + 0.05) / (lo + 0.05)).toFixed(2)),
        pointerEvents: bcs.pointerEvents,
        inlineStyle: banner.getAttribute('style'),
        bottomGap: Math.round(window.innerHeight - br.bottom),
      };
      banner.remove();
      const chat = document.createElement('div');
      const cls = ${resolveCompanyClassExpr()};
      chat.className = cls('wk-hq-cultivation-chat');
      chat.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:400px;display:flex;flex-direction:column;';
      const scroll = document.createElement('div');
      scroll.setAttribute('data-conversation-scroll', '');
      scroll.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0;overflow-y:auto;';
      const seat = document.createElement('div');
      seat.setAttribute('data-conversation-region', 'composer');
      seat.style.cssText = 'height:60px;flex:none;';
      scroll.appendChild(seat);
      chat.appendChild(scroll);
      document.body.appendChild(chat);
      const cr = chat.getBoundingClientRect();
      const sr = seat.getBoundingClientRect();
      const seatAtBottom = cr.bottom - sr.bottom <= 20;
      const msg = document.createElement('div');
      msg.style.cssText = 'height:600px;flex:none;';
      scroll.insertBefore(msg, seat);
      scroll.scrollTop = 0;
      const scrollRect = scroll.getBoundingClientRect();
      const msgRect = msg.getBoundingClientRect();
      const topVisibleOnOverflow = msgRect.top >= scrollRect.top - 1;
      const cultivationOut = {
        justifyContent: getComputedStyle(scroll).justifyContent,
        seatMarginTop: getComputedStyle(seat).marginTop,
        seatAtBottom,
        topVisibleOnOverflow,
      };
      chat.remove();
      return { banner: bannerOut, cultivation: cultivationOut };
    })()`)
    const enterHeroSession = async (): Promise<boolean> => {
      const alreadyHero = await evaluate(`(() => {
        const region = document.querySelector('[data-conversation-region="chat"]');
        return (region?.getAttribute('data-content-phase') ?? '') === 'hero';
      })()`) === true
      if (alreadyHero) return true
      await evaluate(`(() => {
        const btn = [...document.querySelectorAll('button')].find(b => /^(新会话|New session|New chat)/i.test((b.textContent ?? '').trim()));
        if (btn !== undefined) btn.click();
      })()`)
      return await waitForCondition(`(() => {
        const region = document.querySelector('[data-conversation-region="chat"]');
        return (region?.getAttribute('data-content-phase') ?? '') === 'hero';
      })()`, 4000, 100)
    }
    const enterActiveSessionKeyless = async (): Promise<boolean> => {
      const alreadyActive = await evaluate(`(() => {
        const region = document.querySelector('[data-conversation-region="chat"]');
        const phase = region?.getAttribute('data-content-phase') ?? '';
        return phase === 'active' && document.querySelector('[data-company-hero-brand], [class*="wk-hero-brand-mark"]') === null;
      })()`) === true
      if (alreadyActive) return true
      // 侧边栏折叠时先展开、并把折叠的工作区分组展开（否则非空会话不可点，G0 会 checked=0）。
      await evaluate(`(() => {
        const expand = [...document.querySelectorAll('button')].find(b => /展开侧边栏|Open sidebar/i.test(b.getAttribute('aria-label') ?? ''));
        if (expand !== undefined && expand.getBoundingClientRect().width > 0) expand.click();
      })()`)
      await sleep(300)
      await evaluate(`(() => {
        for (const row of document.querySelectorAll('[data-row-key^="workspace:"]')) {
          if (row.getAttribute('aria-expanded') === 'false') row.click();
        }
      })()`)
      await sleep(400)
      // 优先点击左侧边栏中已存在的非空会话（绝不误点顶部的插件/自动化任务/梦之队总部导航项）
      const clickedSidebar = await evaluate(`(() => {
        const navBlacklist = /^(新会话|New session|New chat|插件|Plugins|自动化任务|Automations|梦之队总部|Dream Team HQ|更多|More|工作区|Workspaces|company-workspace)$/i;
        const all = [...document.querySelectorAll('aside button, nav button, aside [role="button"], [data-session-id], [role="treeitem"]')];
        const exact = all.find(el => /REQ-001|Product Kickoff|新产品立项/.test((el.textContent ?? '').trim()));
        // BUG-642：先无条件挑带角色徽标的公司会话——只有公司会话被本包净化过斜杠菜单；
        // 若落到 standard 会话，/goal 与 /compact 本来就该在（DSH 原生面），审计却会误判成泄漏。
        const badgeRow = all.find(el => {
          const rect = el.getBoundingClientRect();
          return el.querySelector('[class*="wk-role-badge"]') !== null
            && rect.left < 280 && rect.top > 240 && rect.height >= 24 && rect.height <= 48;
        });
        const byUntitled = exact ?? badgeRow ?? all.find(el => {
          const text = (el.textContent ?? '').trim();
          const rect = el.getBoundingClientRect();
          return rect.left < 280 && rect.top > 240 && rect.height >= 24 && rect.height <= 48
            && (/未命名|Untitled/.test(text) || el.querySelector('[class*="wk-role-badge"]') !== null);
        });
        const fallback = byUntitled ?? all.find(el => {
          const text = (el.textContent ?? '').trim();
          const rect = el.getBoundingClientRect();
          return rect.left < 280 && rect.top > 280 && rect.height >= 24 && rect.height <= 48
            && text !== '' && !navBlacklist.test(text);
        });
        if (fallback === undefined) return false;
        fallback.click();
        return true;
      })()`) === true
      if (!clickedSidebar) return false
      return await waitForCondition(`(() => {
        const region = document.querySelector('[data-conversation-region="chat"]');
        const phase = region?.getAttribute('data-content-phase') ?? '';
        return phase === 'active'
          && document.querySelector('[data-company-hero-brand], [class*="wk-hero-brand-mark"]') === null
          && document.querySelector('[data-company-preset-header]') !== null;
      })()`, 8000, 120)
    }

    let shotDir: string | undefined
    if (evidenceShotsDir !== undefined) {
      shotDir = resolve(evidenceShotsDir)
      mkdirSync(shotDir, { recursive: true })
    }

    const lateAuditModal = await closeGetStarted()
    if (lateAuditModal === 'dismissed' || lateAuditModal === 'no-close') {
      await waitForCondition('document.querySelector(\'[role="dialog"]\') === null', 1000, 50)
    }

    const vendorHooks = { dockkitStripTabs: false, rowKey: false, settingsModal: false }

    const measureContrast = (themeName: 'light' | 'dark'): Promise<ContrastAuditMetrics | undefined> =>
      evalAs<ContrastAuditMetrics | undefined>(buildContrastAuditScript({ themeName }))

    // 1) Hero golden shot (1440x900 light, right sidebar closed) + 8d0c5600 disabled upstream UI absence guard
    await handle.setViewport(1440, 900)
    await applyTheme('light')
    await setRightSidebar(false)
    const enteredHero = await enterHeroSession()
    if (!enteredHero) {
      layoutFailures.push('hero: failed to enter hero phase')
    }
    await sleep(200)
    const leakedDisabledUi = await evaluate(`(() => {
      const forbidden = /^(Plugins|插件|Automations|Schedules|计划任务|自动化任务|More tools|更多工具)$/i;
      return [...document.querySelectorAll('button, a, [role="menuitem"], [role="button"]')]
        .map(el => ({ text: (el.textContent ?? '').trim(), aria: (el.getAttribute('aria-label') ?? '').trim() }))
        .filter(item => forbidden.test(item.text) || forbidden.test(item.aria));
    })()`)
    layoutChecks.push({ surface: 'disabled-upstream-ui', leakedCount: Array.isArray(leakedDisabledUi) ? leakedDisabledUi.length : 0 })
    if (Array.isArray(leakedDisabledUi) && leakedDisabledUi.length > 0) {
      layoutFailures.push(`disabled-upstream-ui: leaked entries ${JSON.stringify(leakedDisabledUi)}`)
    }
    if (shotDir !== undefined) {
      const heroShot = join(shotDir, '01-hero-light-1440.png')
      if (await handle.screenshot(heroShot)) verdict.evidenceShots.push(heroShot)
    }

    // 1b) Curated role preset picker guard: Hero chip visible in viewport, opens 6 executive items
    //     with lead/specialist grouping only, zero leaked internal/built-in presets, closes cleanly.
    await waitForCondition('document.querySelector(\'[data-company-preset-seat]\') !== null', 5000, 100)
    const seatGeo = await evalAs<SeatGeoMetrics | undefined>(`(() => {
      const btn = document.querySelector('[data-company-preset-seat]');
      if (!(btn instanceof HTMLElement)) return { present: false };
      const r = btn.getBoundingClientRect();
      btn.click();
      return {
        present: true,
        width: r.width,
        height: r.height,
        inViewport: r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight,
        text: (btn.textContent ?? '').trim(),
      };
    })()`)
    let menuSnapshot: MenuSnapshot = { count: 0, items: [], leaked: [], hasLeadGroup: false, hasSpecialistGroup: false }
    if (seatGeo?.present) {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await sleep(100)
        menuSnapshot = (await evalAs<MenuSnapshot | undefined>(`(() => {
          const items = [...document.querySelectorAll('[role="menuitem"]')].map(el => (el.textContent ?? '').trim());
          const forbidden = /(?:Worker|质量环|标准模式|Standard mode|PTC|极简|Minimal mode|创造模式|Creator mode)/i;
          const leaked = items.filter(t => forbidden.test(t));
          const menuText = document.querySelector('[role="menu"]')?.textContent ?? '';
          return {
            count: items.length,
            items,
            leaked,
            hasLeadGroup: /统筹调度|Orchestration/i.test(menuText),
            hasSpecialistGroup: /专项直聊|Direct specialists/i.test(menuText),
            cjkLeaked: /[\\u4e00-\\u9fff]/.test(menuText),
          };
        })()`)) ?? { count: 0, items: [], leaked: [], hasLeadGroup: false, hasSpecialistGroup: false }
        if ((menuSnapshot.count ?? 0) > 0) break
      }
      await evaluate(`(() => {
        const btn = document.querySelector('[data-company-preset-seat]');
        if (btn instanceof HTMLElement && btn.getAttribute('aria-expanded') === 'true') {
          btn.click();
        }
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      })()`)
      await sleep(150)
    }
    const afterCloseMenuCount = await evaluate('document.querySelectorAll(\'[role="menuitem"]\').length')
    layoutChecks.push({
      surface: 'curated-preset-picker',
      seatPresent: Boolean(seatGeo?.present),
      inViewport: Boolean(seatGeo?.inViewport),
      menuCount: menuSnapshot.count ?? 0,
      leaked: menuSnapshot.leaked ?? [],
      hasLeadGroup: Boolean(menuSnapshot.hasLeadGroup),
      hasSpecialistGroup: Boolean(menuSnapshot.hasSpecialistGroup),
      afterCloseMenuCount: typeof afterCloseMenuCount === 'number' ? afterCloseMenuCount : -1,
    })
    if (!seatGeo?.present || !seatGeo.inViewport) {
      layoutFailures.push(`curated-preset-picker: seat missing or clipped (${JSON.stringify(seatGeo)})`)
    }
    if ((menuSnapshot.count ?? 0) !== 6) {
      layoutFailures.push(
        `curated-preset-picker: expected 6 executive menu items, got ${String(menuSnapshot.count ?? 0)} `
        + `(${JSON.stringify(menuSnapshot.items ?? [])})`,
      )
    }
    if (!menuSnapshot.hasLeadGroup || !menuSnapshot.hasSpecialistGroup) {
      layoutFailures.push(`curated-preset-picker: missing lead/specialist group labels (${JSON.stringify(menuSnapshot)})`)
    }
    if (Array.isArray(menuSnapshot.leaked) && menuSnapshot.leaked.length > 0) {
      layoutFailures.push(`curated-preset-picker: leaked forbidden presets ${JSON.stringify(menuSnapshot.leaked)}`)
    }
    if (PROBE_LANG === 'en' && menuSnapshot.cjkLeaked === true) {
      layoutFailures.push(`curated-preset-picker: CJK leaked in --lang en menu (${JSON.stringify(menuSnapshot.items ?? [])})`)
    }
    if (afterCloseMenuCount !== 0) {
      layoutFailures.push(`curated-preset-picker: menu did not close cleanly (remaining=${String(afterCloseMenuCount)})`)
    }

    // 1c) Layer 0 purification on Hero (fail-closed): composer card must exist with >0 buttons
    //     and zero permission preset triggers (ui-permission disabled).
    const heroPurification = await evalAs<HeroPurificationMetrics | undefined>(`(() => {
      const card = document.querySelector('[data-composer-card]');
      if (!(card instanceof HTMLElement)) return { composerCardPresent: false, buttonCount: 0, leaked: [] };
      const buttons = [...card.querySelectorAll('button')];
      const forbidden = /(完全权限|工作区内修改|仅可查看|自动审查|访问模式|Full access|Workspace write|Read Only|Auto review|Access mode)/i;
      const leaked = buttons
        .map(el => ((el.textContent ?? '') + ' ' + (el.getAttribute('aria-label') ?? '')).trim())
        .filter(text => forbidden.test(text));
      return { composerCardPresent: true, buttonCount: buttons.length, leaked };
    })()`)
    layoutChecks.push({ surface: 'layer0-hero-purification', ...(heroPurification ?? {}) })
    if (heroPurification?.composerCardPresent !== true || (heroPurification.buttonCount ?? 0) === 0) {
      layoutFailures.push(`layer0-hero-purification: fail-closed precondition failed (${JSON.stringify(heroPurification)})`)
    }
    if (Array.isArray(heroPurification?.leaked) && heroPurification.leaked.length > 0) {
      layoutFailures.push(`layer0-hero-purification: leaked permission controls ${JSON.stringify(heroPurification.leaked)}`)
    }

    // 2) Phase A: Hero & HQ multi-viewport × dual-theme geometric assertions (plus right-sidebar-open Hero check)
    await setRightSidebar(false)
    for (const vp of viewports) {
      await handle.setViewport(vp.width, vp.height)
      for (const theme of themes) {
        await applyTheme(theme)
        const shell = await measureShell()
        layoutChecks.push({ surface: 'hero', viewport: vp.label, theme, rightSidebar: false, ...shell })
        if (shell?.phase !== 'hero') layoutFailures.push(`hero ${vp.label} ${theme}: phase=${String(shell?.phase)} !== hero`)
        if (shell?.docOverflow === true) layoutFailures.push(`hero ${vp.label} ${theme}: docOverflow`)
        if (shell?.heroClipped === true) layoutFailures.push(`hero ${vp.label} ${theme}: heroClipped`)
        if (shell?.heroOptionsLeaked === true) layoutFailures.push(`hero ${vp.label} ${theme}: heroOptionsLeaked`)
        if (shell?.heroTitleBroken === true) layoutFailures.push(`hero ${vp.label} ${theme}: heroTitleBroken`)
        if (shell?.upstreamHeroLeaked === true) layoutFailures.push(`hero ${vp.label} ${theme}: upstreamHeroLeaked`)
        if (shell?.pillWrapped === true) layoutFailures.push(`hero ${vp.label} ${theme}: pillWrapped`)

        if (vp.width >= 1280 && theme === 'light') {
          await setRightSidebar(true)
          const shellWithRight = await measureShell()
          layoutChecks.push({ surface: 'hero-rightbar', viewport: vp.label, theme, rightSidebar: true, ...shellWithRight })
          if (shellWithRight?.phase !== 'hero') layoutFailures.push(`hero-rightbar ${vp.label} ${theme}: phase=${String(shellWithRight?.phase)} !== hero`)
          if (shellWithRight?.docOverflow === true) layoutFailures.push(`hero-rightbar ${vp.label} ${theme}: docOverflow`)
          if (shellWithRight?.heroClipped === true) layoutFailures.push(`hero-rightbar ${vp.label} ${theme}: heroClipped`)
          if (shellWithRight?.heroOptionsLeaked === true) layoutFailures.push(`hero-rightbar ${vp.label} ${theme}: heroOptionsLeaked`)
          if (shellWithRight?.heroTitleBroken === true) layoutFailures.push(`hero-rightbar ${vp.label} ${theme}: heroTitleBroken`)
          if (shellWithRight?.upstreamHeroLeaked === true) layoutFailures.push(`hero-rightbar ${vp.label} ${theme}: upstreamHeroLeaked`)
          if (shellWithRight?.pillWrapped === true) layoutFailures.push(`hero-rightbar ${vp.label} ${theme}: pillWrapped`)
          await setRightSidebar(false)
        }

        const openedHq = await openHq()
        await closeGetStarted()
        const hq = await measureHq()
        layoutChecks.push({ surface: 'hq', viewport: vp.label, theme, openedHq, ...hq })
        if (!openedHq || hq?.hqPresent !== true) layoutFailures.push(`hq ${vp.label} ${theme}: missing [data-hq-container]`)
        if (hq?.docOverflow === true) layoutFailures.push(`hq ${vp.label} ${theme}: docOverflow`)
        if ((hq?.containerWidth ?? 0) > 1124) layoutFailures.push(`hq ${vp.label} ${theme}: containerWidth=${String(hq?.containerWidth)} > 1124`)
        // 2026-12-09：班子卡墙归「高管班子」页（hq-tabs-promise-vs-content）——首屏（要务）不得再有班子卡。
        if (hq?.execCount !== 0) layoutFailures.push(`hq ${vp.label} ${theme}: execCount=${String(hq?.execCount)} !== 0 (bench cards must live in the cultivation tab)`)
        if (hq?.starterCount !== 3) layoutFailures.push(`hq ${vp.label} ${theme}: starterCount=${String(hq?.starterCount)} !== 3`)
        const segments = await measureHqSegments()
        layoutChecks.push({ surface: 'hq-tabs-removed', viewport: vp.label, theme, ...segments })
        if (segments?.present === true) layoutFailures.push(`hq-tabs-removed ${vp.label} ${theme}: [role="tablist"] is back`)
        if (segments?.hasScrollWrap === true) layoutFailures.push(`hq-tabs-removed ${vp.label} ${theme}: .wk-tablist-scroll is back`)

        if (vp.label === '1440x900') {
          const hqTabCount = await evaluate('document.querySelectorAll(\'[data-company-hq] [role="tab"]\').length')
          const hqTablistCount = await evaluate('document.querySelectorAll(\'[data-company-hq] [role="tablist"]\').length')
          layoutChecks.push({ surface: 'hq-tabs-removed-audit', viewport: vp.label, theme, count: hqTabCount, tablists: hqTablistCount })
          if (hqTabCount !== 0 || hqTablistCount !== 0) {
            layoutFailures.push(`hq-tabs-removed ${theme}: tab count=${String(hqTabCount)}, tablist=${String(hqTablistCount)} (expected both 0)`)
          }

          const entryDefs = PROBE_LANG === 'en'
            ? [
              { key: 'overview', label: 'Dream Team HQ' },
              { key: 'archive', label: 'Archive' },
              { key: 'roles', label: 'Company Roles' },
              { key: 'charter', label: 'Company & Redlines' },
            ]
            : [
              { key: 'overview', label: '梦之队总部' },
              { key: 'archive', label: '档案室' },
              { key: 'roles', label: '公司角色' },
              { key: 'charter', label: '公司与红线' },
            ]
          type HqEntryAudit = {
            readonly key: string
            readonly label: string
            readonly hitOk: boolean
            readonly committed: boolean
            readonly docOverflow: boolean
            readonly activeNav: string
            readonly execCount: number
            readonly starterCount: number
            readonly hasCharterCard: boolean
            readonly hasPolicyCard: boolean
            readonly hasRulesLibrary: boolean
            readonly defaultRoleButtonCount: number
            readonly defaultRoleMenuCount: number
          }
          const entryAudit: HqEntryAudit[] = []
          let cultivationComposerVisible = false
          const restoreLabel = entryDefs[0]?.label ?? ''

          for (const entry of entryDefs) {
            const pre = await evalAs<{ readonly hitOk?: boolean; readonly clicked?: boolean } | undefined>(`(() => {
              const btn = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === ${JSON.stringify(entry.label)});
              if (!(btn instanceof HTMLElement)) return { hitOk: false, clicked: false };
              const r = btn.getBoundingClientRect();
              const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
              const hitOk = r.width > 0 && r.height > 0 && hit !== null && (hit === btn || btn.contains(hit) || hit.contains(btn));
              btn.click();
              return { hitOk, clicked: true };
            })()`)
            const committed = pre?.clicked === true && await waitForCondition(`(() => {
              const root = document.querySelector('[data-company-hq]');
              return root !== null && (root.querySelector('h1')?.textContent ?? '').trim() === ${JSON.stringify(entry.label)};
            })()`, 2000, 50)
            if (!committed) {
              layoutFailures.push(`hq-entries ${theme} "${entry.label}": did not commit after click`)
              entryAudit.push({
                key: entry.key,
                label: entry.label,
                hitOk: Boolean(pre?.hitOk),
                committed: false,
                docOverflow: false,
                activeNav: '',
                execCount: -1,
                starterCount: -1,
                hasCharterCard: false,
                hasPolicyCard: false,
                hasRulesLibrary: false,
                defaultRoleButtonCount: 0,
                defaultRoleMenuCount: 0,
              })
              continue
            }
            await evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')

            if (entry.key === 'roles') {
              // Roles can retain a previously drilled role in the in-memory store: go back to the 6-card wall first.
              for (let poll = 0; poll < 20; poll += 1) {
                const state = await evaluate(`(() => {
                  if (document.querySelector('[data-hq-cultivation-detail]') !== null) {
                    const back = document.querySelector('[data-hq-cultivation-back]');
                    if (back instanceof HTMLElement) back.click();
                    return 'back';
                  }
                  return document.querySelectorAll('[data-company-hq] [data-hq-exec-card]').length === 6 ? 'wall' : 'wait';
                })()`)
                if (state === 'wall') break
                await sleep(80)
              }
              await waitForCondition('document.querySelectorAll(\'[data-company-hq] [data-hq-exec-card]\').length === 6', 2000, 50)
            }


            if (entry.key === 'archive') {
              await waitForCondition('document.querySelector(\'[data-hq-archive-filter]\') !== null', 4000, 80)
              const searchFit = await evalAs<{
                readonly inputWidth?: number
                readonly placeholderWidth?: number
                readonly placeholder?: string
                readonly docOverflow?: boolean
              } | undefined>(`(() => {
                const input = document.querySelector('[data-hq-archive-search]');
                if (!(input instanceof HTMLInputElement)) return undefined;
                const style = getComputedStyle(input);
                const canvas = document.createElement('canvas').getContext('2d');
                if (canvas === null) return undefined;
                canvas.font = \`\${style.fontWeight} \${style.fontSize} \${style.fontFamily}\`;
                return {
                  inputWidth: Math.round(input.getBoundingClientRect().width),
                  placeholderWidth: Math.round(canvas.measureText(input.placeholder).width),
                  placeholder: input.placeholder,
                  docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
                };
              })()`)
              layoutChecks.push({ surface: 'hq-archive-search-fit', viewport: vp.label, theme, ...searchFit })
              if (searchFit?.inputWidth === undefined || searchFit.placeholderWidth === undefined) {
                layoutFailures.push(`hq-archive-search-fit ${theme}: search input/placeholder missing`)
              } else if ((searchFit.placeholderWidth ?? 0) > (searchFit.inputWidth ?? 0) + 1) {
                layoutFailures.push(`hq-archive-search-fit ${theme}: placeholder=${String(searchFit.placeholderWidth)} > input=${String(searchFit.inputWidth)}`)
              }
              if (searchFit?.docOverflow === true) layoutFailures.push(`hq-archive-search-fit ${theme}: docOverflow`)
            }

            const base = await evalAs<{
              readonly docOverflow?: boolean
              readonly execCount?: number
              readonly starterCount?: number
              readonly hasCharterCard?: boolean
              readonly hasPolicyCard?: boolean
              readonly hasRulesLibrary?: boolean
              readonly defaultRoleButtonCount?: number
              readonly activeNav?: string
              readonly text?: string
            } | undefined>(`(() => {
              const root = document.querySelector('[data-company-hq]');
              return {
                docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
                execCount: document.querySelectorAll('[data-company-hq] [data-hq-exec-card]').length,
                starterCount: document.querySelectorAll('[data-company-hq] [data-hq-starter-card]').length,
                hasCharterCard: document.querySelector('[data-hq-charter-card]') !== null,
                hasPolicyCard: document.querySelector('[data-hq-policy-lines-card]') !== null,
                hasRulesLibrary: document.querySelector('[data-hq-rules-library]') !== null,
                defaultRoleButtonCount: document.querySelectorAll('[data-company-default-role-button]').length,
                activeNav: document.querySelector('button[aria-current="page"]')?.getAttribute('aria-label') ?? '',
                text: (root?.textContent ?? '').slice(0, 8000),
              };
            })()`)
            let defaultRoleMenuCount = 0
            if (entry.key === 'roles') {
              const defaultRoleButtonCount = base?.defaultRoleButtonCount ?? 0
              if (defaultRoleButtonCount === 1) {
                await evaluate('document.querySelector(\'[data-company-default-role-button]\')?.click()')
                const menuOpen = await waitForCondition('document.body.querySelectorAll(\'[role="menuitem"]\').length === 6', 2000, 50)
                defaultRoleMenuCount = Number(await evaluate('document.body.querySelectorAll(\'[role="menuitem"]\').length')) || 0
                if (!menuOpen) layoutFailures.push(`hq-entries ${theme} roles: default-role menu did not show 6 executive rows (got ${String(defaultRoleMenuCount)})`)
                await handle.pressKey('Escape')
                await waitForCondition('document.body.querySelectorAll(\'[role="menuitem"]\').length === 0', 1000, 50)
              } else {
                layoutFailures.push(`hq-entries ${theme} roles: expected 1 default-role control, got ${String(defaultRoleButtonCount)}`)
              }

              const openedRole = await evaluate(`(() => {
                const btn = document.querySelector('[data-hq-open-role="cmo"]');
                if (!(btn instanceof HTMLElement)) return false;
                btn.click();
                return true;
              })()`)
              if (openedRole !== true) {
                layoutFailures.push(`hq-entries ${theme} roles: role-name drilldown button [data-hq-open-role="cmo"] missing`)
              } else {
                const detailOpened = await waitForCondition('document.querySelector(\'[data-hq-cultivation-detail]\') !== null && document.querySelector(\'[data-hq-exec-detail]\')?.getAttribute(\'data-hq-exec-detail\') === \'true\'', 2000, 60)
                if (!detailOpened) layoutFailures.push(`hq-entries ${theme} roles: role name did not open the single-role detail`)
                const singleCard = await evaluate('document.querySelectorAll(\'[data-company-hq] [data-hq-exec-card]\').length')
                if (singleCard !== 1) layoutFailures.push(`hq-entries ${theme} roles detail: expected 1 exec card, got ${String(singleCard)}`)
                await waitForCondition('document.querySelector(\'[class*="wk-hq-cultivation-split"]\') !== null', 2500, 60)
                await evaluate(`(() => {
                  const chat = document.querySelector('[class*="wk-hq-cultivation-chat"]');
                  const target = chat ? chat.querySelector('[data-composer-input], [class*="wk-cultivation-compose"], [class*="wk-hq-cultivation-empty"]') : null;
                  if (target instanceof HTMLElement) target.scrollIntoView({ block: 'center' });
                  return true;
                })()`)
                await waitForCondition(`(() => {
                  const chat = document.querySelector('[class*="wk-hq-cultivation-chat"]');
                  if (chat === null) return false;
                  const target = chat.querySelector('[data-composer-input], [class*="wk-cultivation-compose"], [class*="wk-hq-cultivation-empty"]');
                  return target !== null && !/Creating|创建中/i.test(chat.textContent ?? '');
                })()`, 2500, 60)
                const composerVisible = await evaluate(`(() => {
                  const chat = document.querySelector('[class*="wk-hq-cultivation-chat"]');
                  const target = chat?.querySelector('[data-composer-input], [class*="wk-cultivation-compose"], [class*="wk-hq-cultivation-empty"]') ?? null;
                  const rect = target ? target.getBoundingClientRect() : null;
                  return rect !== null && rect.width > 0 && rect.top >= -2 && rect.bottom <= window.innerHeight + 2;
                })()`)
                if (composerVisible === true) cultivationComposerVisible = true
              }
            }

            entryAudit.push({
              key: entry.key,
              label: entry.label,
              hitOk: Boolean(pre.hitOk),
              committed,
              docOverflow: base?.docOverflow === true,
              activeNav: base?.activeNav ?? '',
              execCount: base?.execCount ?? -1,
              starterCount: base?.starterCount ?? -1,
              hasCharterCard: base?.hasCharterCard === true,
              hasPolicyCard: base?.hasPolicyCard === true,
              hasRulesLibrary: base?.hasRulesLibrary === true,
              defaultRoleButtonCount: base?.defaultRoleButtonCount ?? 0,
              defaultRoleMenuCount,
            })
            if (theme === 'light') {
              verdict.hqTabTexts = verdict.hqTabTexts ?? {}
              verdict.hqTabTexts[entry.label] = base?.text ?? ''
            }
          }

          // Review 02: Archive lives at bottom-left footer (`[data-hq-footer-archive]`) below the active top nav rail.
          const footerArchivePlacement = await evalAs<{ readonly present: boolean; readonly belowTopNav: boolean } | undefined>(`(() => {
            const hqBtn = document.querySelector('button[aria-label="梦之队总部"], button[aria-label="Dream Team HQ"]');
            const archiveBtn = document.querySelector('[data-hq-footer-archive]');
            if (!(hqBtn instanceof HTMLElement) || !(archiveBtn instanceof HTMLElement)) {
              return { present: archiveBtn !== null, belowTopNav: false };
            }
            return { present: true, belowTopNav: archiveBtn.getBoundingClientRect().top > hqBtn.getBoundingClientRect().bottom + 40 };
          })()`)
          if (footerArchivePlacement?.present !== true || !footerArchivePlacement.belowTopNav) {
            layoutFailures.push(`hq-entries ${theme}: footer [data-hq-footer-archive] missing or not placed at bottom-left footer`)
          }

          layoutChecks.push({ surface: 'hq-entries', viewport: vp.label, theme, entries: entryAudit, cultivationComposerVisible })
          for (const entry of entryAudit) {
            if (!entry.hitOk) layoutFailures.push(`hq-entries ${theme} "${entry.label}": elementFromPoint hit-test failed`)
            if (!entry.committed) continue
            if (entry.docOverflow) layoutFailures.push(`hq-entries ${theme} "${entry.label}": docOverflow`)
            if (entry.activeNav !== entry.label) {
              layoutFailures.push(`hq-entries ${theme} "${entry.label}": aria-current says "${entry.activeNav}"`)
            }
            if (entry.key === 'overview') {
              if (entry.execCount !== 0) layoutFailures.push(`hq-entries ${theme} overview: execCount=${String(entry.execCount)} !== 0`)
              if (entry.starterCount !== 3) layoutFailures.push(`hq-entries ${theme} overview: starterCount=${String(entry.starterCount)} !== 3`)
            } else if (entry.key === 'archive') {
              if (entry.execCount !== 0) layoutFailures.push(`hq-entries ${theme} archive: execCount=${String(entry.execCount)} !== 0`)
              if (entry.hasRulesLibrary) layoutFailures.push(`hq-entries ${theme} archive: rules library leaked back into Archive`)
            } else if (entry.key === 'charter') {
              if (!entry.hasCharterCard || !entry.hasPolicyCard) {
                layoutFailures.push(`hq-entries ${theme} charter: missing charter/policy cards (${String(entry.hasCharterCard)}/${String(entry.hasPolicyCard)})`)
              }
              if (entry.hasRulesLibrary) layoutFailures.push(`hq-entries ${theme} charter: rules library leaked back into Company & Redlines`)
            } else if (entry.key === 'roles') {
              if (entry.execCount !== 6) layoutFailures.push(`hq-entries ${theme} roles: execCount=${String(entry.execCount)} !== 6`)
              if (!entry.hasRulesLibrary) layoutFailures.push(`hq-entries ${theme} roles: rules library missing`)
              if (entry.defaultRoleButtonCount !== 1) layoutFailures.push(`hq-entries ${theme} roles: default-role control count=${String(entry.defaultRoleButtonCount)} !== 1`)
              if (entry.defaultRoleMenuCount !== 6) layoutFailures.push(`hq-entries ${theme} roles: default-role menu rows=${String(entry.defaultRoleMenuCount)} !== 6`)
            }
          }
          if (!cultivationComposerVisible) {
            layoutFailures.push(`hq-entries ${theme}: cultivation panel/composer missing or overflows viewport`)
          }

          // Restore the overview entry so the next viewport/theme iteration starts from the default main panel.
          await evaluate(`(() => {
            const btn = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === ${JSON.stringify(restoreLabel)});
            if (btn instanceof HTMLElement) btn.click();
          })()`)
          await waitForCondition(`(() => {
            const root = document.querySelector('[data-company-hq]');
            return root !== null && (root.querySelector('h1')?.textContent ?? '').trim() === ${JSON.stringify(restoreLabel)};
          })()`, 2000, 50)
          await sleep(220)
          const hqContrast = await measureContrast(theme)
          layoutChecks.push({
            surface: 'hq-wcag-contrast',
            theme,
            ...(hqContrast ?? { checkedCount: 0, issues: [], upstreamTagTelemetry: [], unparsed: [] }),
          })
          if ((hqContrast?.checkedCount ?? 0) < 6) {
            layoutFailures.push(`hq-wcag-contrast ${theme}: checkedCount=${String(hqContrast?.checkedCount ?? 0)} < 6`)
          }
          if (Array.isArray(hqContrast?.unparsed) && hqContrast.unparsed.length > 0) {
            layoutFailures.push(`hq-wcag-contrast ${theme}: unparsed computed colors ${JSON.stringify(hqContrast.unparsed)}`)
          }
          if (Array.isArray(hqContrast?.issues) && hqContrast.issues.length > 0) {
            layoutFailures.push(`hq-wcag-contrast ${theme}: below WCAG AA 4.5:1 ${JSON.stringify(hqContrast.issues)}`)
          }
        }

        if (shotDir !== undefined && vp.label === '1440x900' && theme === 'light') {
          const hqShot = join(shotDir, '03-hq-executives-1440.png')
          if (await handle.screenshot(hqShot)) verdict.evidenceShots.push(hqShot)
        }
        if (shotDir !== undefined && vp.label === '960x720' && theme === 'dark') {
          const hqDarkShot = join(shotDir, '04-hq-dark-960.png')
          if (await handle.screenshot(hqDarkShot)) verdict.evidenceShots.push(hqDarkShot)
        }

        await closeHq()
      }
    }

    // Mobile 390x844 HQ + narrow slash-hint composer geometry guard (light + dark): closes BUG-387/402/414/441 narrow overflow blindspots
    await handle.setViewport(390, 844)
    await applyTheme('light')
    const narrowSlashCheck = await evalAs<{ readonly skipped?: boolean } | undefined>(`(() => {
      const editable = document.querySelector('[data-composer-input][contenteditable="true"]');
      if (editable === null) return { skipped: true };
      editable.focus();
      document.execCommand('selectAll', false);
      document.execCommand('insertText', false, '/req');
      return { skipped: false };
    })()`)
    if (narrowSlashCheck?.skipped === false) {
      await waitForCondition('document.querySelector(\'[class*="wk-command-scope-hint"]\') !== null', 1500, 60)
      const slashGeom = await evalAs<SlashGeomMetrics | undefined>(`(() => {
        const hint = document.querySelector('[class*="wk-command-scope-hint"]');
        const card = hint?.closest('form') ?? hint?.closest('[class*="card"]') ?? document.querySelector('[data-conversation-region="composer"]');
        const hintRect = hint ? hint.getBoundingClientRect() : null;
        const cardRect = card ? card.getBoundingClientRect() : null;
        const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
        return {
          present: hint !== null,
          docOverflow,
          overflowedCard: hintRect !== null && cardRect !== null && hintRect.right > cardRect.right + 1,
          hintRight: hintRect ? Math.round(hintRect.right) : 0,
          cardRight: cardRect ? Math.round(cardRect.right) : 0,
        };
      })()`)
      layoutChecks.push({ surface: 'composer-slash-390', viewport: '390x844', theme: 'light', ...slashGeom })
      if (slashGeom?.present !== true) layoutFailures.push('composer-slash-390: .wk-command-scope-hint did not render')
      if (slashGeom?.docOverflow === true) layoutFailures.push('composer-slash-390: docOverflow')
      if (slashGeom?.overflowedCard === true) {
        layoutFailures.push(`composer-slash-390: overflowedCard (${String(slashGeom.hintRight)} > ${String(slashGeom.cardRight)})`)
      }
      await evaluate(`(() => {
        const editable = document.querySelector('[data-composer-input][contenteditable="true"]');
        if (editable !== null) {
          editable.focus();
          document.execCommand('selectAll', false);
          document.execCommand('delete', false);
        }
      })()`)
    }
    for (const theme of themes) {
      await applyTheme(theme)
      const openedMobileHq = await openHq()
      const mobileHq = await measureHq()
      layoutChecks.push({ surface: 'hq-mobile', viewport: '390x844', theme, openedHq: openedMobileHq, ...mobileHq })
      if (!openedMobileHq || mobileHq?.hqPresent !== true) layoutFailures.push(`hq-mobile 390x844 ${theme}: missing [data-hq-container]`)
      if (mobileHq?.docOverflow === true) layoutFailures.push(`hq-mobile 390x844 ${theme}: docOverflow`)
      if ((mobileHq?.containerWidth ?? 0) > 392) layoutFailures.push(`hq-mobile 390x844 ${theme}: containerWidth=${String(mobileHq?.containerWidth)} > 392`)
      const mobileSegments = await measureHqSegments()
      layoutChecks.push({ surface: 'hq-tabs-removed-mobile', viewport: '390x844', theme, ...mobileSegments })
      if (mobileSegments?.present === true) layoutFailures.push(`hq-tabs-removed-mobile 390x844 ${theme}: [role="tablist"] is back`)
      if (theme === 'light') {
        const cards = await measureNarrowCards()
        layoutChecks.push({ surface: 'chat-cards-390', viewport: '390x844', theme, ...cards })
        if ((cards?.triggerRight ?? 0) > 390) layoutFailures.push(`chat-cards-390: triggerRight=${String(cards?.triggerRight)} > 390`)
        if ((cards?.signoffRight ?? 0) > 390) layoutFailures.push(`chat-cards-390: signoffRight=${String(cards?.signoffRight)} > 390`)
        if (cards?.cmdOverflow === true) layoutFailures.push('chat-cards-390: .wk-cmd-card-summary horizontal overflow')
        const companyCss = await measureCompanyCss()
        layoutChecks.push({ surface: 'company-css', viewport: '390x844', theme, ...companyCss })
        if ((companyCss?.banner?.contrast ?? 0) < 4.5) layoutFailures.push(`company-css: banner contrast=${String(companyCss?.banner?.contrast)} < 4.5`)
        if (companyCss?.banner?.pointerEvents !== 'none') layoutFailures.push('company-css: banner blocks pointer events')
        if (companyCss?.banner?.inlineStyle !== null) layoutFailures.push('company-css: banner still uses inline styles')
        if (companyCss?.cultivation?.seatAtBottom !== true) layoutFailures.push('company-css: blank cultivation composer is not at the bottom')
        if (companyCss?.cultivation?.topVisibleOnOverflow !== true) {
          layoutFailures.push(`company-css: overflowing cultivation top clipped (justifyContent=${String(companyCss?.cultivation?.justifyContent)})`)
        }
      }
      await closeHq()
    }

    // 3) Phase B: Open a real non-blank active session (seeded v4 showcase session in isolated mode,
    //    or existing non-blank session in live dev home) and measure active chat stream height, header title,
    //    real composer dock, and right-sidebar-open state.
    await handle.setViewport(1440, 900)
    await applyTheme('light')
    await setRightSidebar(false)
    // BUG-634：Phase B 前置卫生。窄屏块（390x844）会把左栏收进抽屉、并在 composer 里留下 `/req`
    // 与斜杠弹层；`--evidence-shots` 档因为多跑了几次 `Page.captureScreenshot` 往返，回到 1440x900
    // 时左栏仍处于未展开态（实测 `[data-row-key]` = 0，而 `--audit-layout` 同刻 = 7），Phase B 的
    // `enterActiveSessionKeyless` 于是找不到可点会话，连带三条 vendor-dom-hook 断言全部落空。
    // 这里先关弹层/清草稿，再走 UI 自愈（展开侧栏）；仍无行才重载一次页面。
    await handle.pressKey('Escape')
    await handle.pressKey('Escape')
    await evaluate(`(() => {
      const editable = document.querySelector('[data-composer-input][contenteditable="true"]');
      if (editable !== null) {
        editable.focus();
        document.execCommand('selectAll', false);
        document.execCommand('delete', false);
      }
      return true;
    })()`)
    let rowsBeforePhaseB = Number(await evaluate('(() => document.querySelectorAll(\'[data-row-key]\').length)()'))
    if (!(rowsBeforePhaseB > 0)) {
      await evaluate(`(() => {
        const btn = [...document.querySelectorAll('button')].find(b => /展开侧边栏|打开侧边栏|Open sidebar|侧边栏/i.test(b.getAttribute('aria-label') ?? ''));
        if (btn instanceof HTMLElement) btn.click();
        return true;
      })()`)
      await sleep(400)
      rowsBeforePhaseB = Number(await evaluate('(() => document.querySelectorAll(\'[data-row-key]\').length)()'))
    }
    if (!(rowsBeforePhaseB > 0)) {
      await evaluate('(() => { location.reload(); return true })()')
      await waitForCondition('document.querySelectorAll(\'[data-row-key]\').length > 0', 8000, 120)
      await closeGetStarted()
      await sleep(600)
    }
    const activeEntered = await enterActiveSessionKeyless()
    if (!activeEntered) {
      layoutFailures.push('active-chat: failed to open an active non-blank conversation')
    } else {
      // Sidebar role badge 16px seat geometry guard (G0–G3; absorbs retired sidebar-role-mark-probe.mjs)
      const badgeSeat = await evalAs<BadgeSeatMetrics | undefined>(`(() => {
        const badges = [...document.querySelectorAll('[data-row-key] [class*="wk-role-badge"], [data-slot="sidebar.session.row.leading"] [class*="wk-role-badge"]')];
        let checked = 0;
        const issues = [];
        for (const b of badges) {
          const rect = b.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) continue;
          checked += 1;
          const row = b.closest('[data-row-key]');
          const rowRect = row ? row.getBoundingClientRect() : null;
          const title = row ? row.querySelector('[class*="_title"]') : null;
          const titleRect = title ? title.getBoundingClientRect() : null;
          const missingAnchor = rowRect === null || titleRect === null;
          const badWidth = rect.width > 16.05;
          const badLeft = rect.left < -0.05 || (rowRect !== null && rect.left < rowRect.left - 0.05);
          const badTitleCollision = titleRect !== null && rect.right > titleRect.left + 0.05;
          if (missingAnchor || badWidth || badLeft || badTitleCollision) {
            issues.push({
              role: b.getAttribute('data-wk-role') ?? '',
              missingAnchor,
              width: +rect.width.toFixed(2),
              left: +rect.left.toFixed(2),
              right: +rect.right.toFixed(2),
              rowLeft: rowRect ? +rowRect.left.toFixed(2) : null,
              titleLeft: titleRect ? +titleRect.left.toFixed(2) : null,
            });
          }
        }
        return { checked, issues };
      })()`)
      layoutChecks.push({ surface: 'sidebar-role-mark', ...(badgeSeat ?? { checked: 0, issues: [] }) })
      if ((badgeSeat?.checked ?? 0) === 0) {
        layoutFailures.push('sidebar-role-mark: G0 checked=0 (no visible rendered .wk-role-badge in sidebar session list)')
      }
      if (Array.isArray(badgeSeat?.issues) && badgeSeat.issues.length > 0) {
        layoutFailures.push(`sidebar-role-mark: G1-G3 seat violation ${JSON.stringify(badgeSeat.issues)}`)
      }
      // Vendor DOM hook + real keyboard ArrowDown traversal in sidebar tree
      const treePreFocus = await evalAs<TreePreFocusMetrics | undefined>(`(() => {
        const rowKeys = document.querySelectorAll('[data-row-key]');
        const treeItems = document.querySelectorAll('[role="treeitem"]');
        const firstTreeItem = treeItems[0];
        if (firstTreeItem instanceof HTMLElement) firstTreeItem.focus();
        return {
          rowKeyCount: rowKeys.length,
          treeItemCount: treeItems.length,
          focusedInitial: document.activeElement?.getAttribute('data-row-key') ?? null,
        };
      })()`)
      vendorHooks.rowKey = (treePreFocus?.rowKeyCount ?? 0) > 0
      await handle.pressKey('ArrowDown')
      const treeAfterArrow = await evalAs<TreeAfterArrowMetrics | undefined>(`(() => ({
        inTree: document.activeElement?.closest('[role="treeitem"]') !== null || document.activeElement?.getAttribute('role') === 'treeitem',
        focusedAfter: document.activeElement?.getAttribute('data-row-key') ?? document.activeElement?.tagName ?? null,
      }))()`)
      layoutChecks.push({ surface: 'sidebar-keyboard-nav', ...(treePreFocus ?? {}), ...(treeAfterArrow ?? {}) })
      if ((treePreFocus?.rowKeyCount ?? 0) === 0 || (treePreFocus?.focusedInitial ?? null) === null) {
        layoutFailures.push(
          `sidebar-keyboard-nav: missing focusable [role="treeitem"] in sidebar (rowKeyCount=${String(treePreFocus?.rowKeyCount ?? 0)})`,
        )
      } else if (treeAfterArrow?.inTree !== true) {
        layoutFailures.push(`sidebar-keyboard-nav: ArrowDown moved focus outside tree (${String(treeAfterArrow?.focusedAfter)})`)
      } else if ((treePreFocus?.treeItemCount ?? 0) >= 2 && treeAfterArrow.focusedAfter === treePreFocus?.focusedInitial) {
        layoutFailures.push(`sidebar-keyboard-nav: ArrowDown failed to advance focus from ${String(treePreFocus?.focusedInitial)}`)
      }

      // Mobile 390x844 (Light + Dark) real Active Chat + Settings modal width & Escape dismissal
      await handle.setViewport(390, 844)
      for (const theme of themes) {
        await applyTheme(theme)
        const mobileChat = await measureShell()
        layoutChecks.push({ surface: 'active-chat-390', viewport: '390x844', theme, ...mobileChat })
        if (mobileChat?.docOverflow === true) layoutFailures.push(`active-chat-390 ${theme}: docOverflow`)
      }
      await applyTheme('light')
      await closeGetStarted()
      await evaluate(`(() => {
        const expand = [...document.querySelectorAll('button')].find(b => /打开侧边栏|展开侧边栏|Open sidebar/i.test(b.getAttribute('aria-label') ?? ''));
        if (expand !== undefined && expand.getBoundingClientRect().width > 0) expand.click();
      })()`)
      await waitForCondition(`(() => {
        const btn = document.querySelector('[data-slot="sidebar.settings"] button')
          ?? [...document.querySelectorAll('button')].find(b => /^(设置|Settings)$/i.test((b.getAttribute('aria-label') ?? b.textContent ?? '').trim()));
        if (!(btn instanceof HTMLElement)) return false;
        const r = btn.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.left < 0 || r.right > 392) return false;
        const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
        return hit !== null && (hit === btn || btn.contains(hit) || hit.contains(btn));
      })()`, 2500, 60)
      const settingsClicked = await evalAs<SettingsClickedMetrics | undefined>(`(() => {
        const btn = document.querySelector('[data-slot="sidebar.settings"] button')
          ?? [...document.querySelectorAll('button')].find(b => /^(设置|Settings)$/i.test((b.getAttribute('aria-label') ?? b.textContent ?? '').trim()));
        if (!(btn instanceof HTMLElement)) return { opened: false, hitOk: false };
        const r = btn.getBoundingClientRect();
        const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
        const hitOk = r.width > 0 && r.height > 0 && hit !== null && (hit === btn || btn.contains(hit) || hit.contains(btn));
        btn.click();
        return { opened: true, hitOk };
      })()`)
      if (settingsClicked?.opened === true) {
        await waitForCondition(`(() => {
          if (document.querySelector('[data-shortcut-modal="settings"]') !== null) return true;
          return [...document.querySelectorAll('[role="menuitem"]')].some(m => /^(设置|Settings)/i.test((m.textContent ?? '').trim()));
        })()`, 1500, 50)
        await evaluate(`(() => {
          if (document.querySelector('[data-shortcut-modal="settings"]') !== null) return false;
          const item = [...document.querySelectorAll('[role="menuitem"]')].find(m => /^(设置|Settings)/i.test((m.textContent ?? '').trim()));
          if (item instanceof HTMLElement) { item.click(); return true; }
          return false;
        })()`)
        await waitForCondition('document.querySelector(\'[data-shortcut-modal="settings"]\') !== null', 2000, 60)
        const settingsGeom = await evalAs<SettingsGeomMetrics | undefined>(`(() => {
          const modal = document.querySelector('[data-shortcut-modal="settings"]');
          if (!(modal instanceof HTMLElement)) return { present: false, width: 0, docOverflow: false, navButtons: [], leakedSettings: [] };
          const r = modal.getBoundingClientRect();
          const modalText = modal.textContent ?? '';
          const navButtons = [...modal.querySelectorAll('nav button')]
            .map(el => (el.textContent ?? '').trim())
            .filter(Boolean);
          const leakedSettings = [
            ...(/(打开配置文件|Open config file|Open configuration)/i.test(modalText) ? ['open-document'] : []),
            ...(/(显示代码工作视图|Show coding view)/i.test(modalText) ? ['developer-tools'] : []),
            ...(/(上传\\s*Session\\s*Log|Upload\\s*Session\\s*Log)/i.test(modalText) ? ['session-log'] : []),
            ...(navButtons.filter(label => /^(内置插件|Built-in plugins|Plugins|插件|Shell|Agent Loop|Subagent|Web Search)$/i.test(label))),
          ];
          return {
            present: true,
            width: Math.round(r.width),
            docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            navButtons,
            leakedSettings,
          };
        })()`)
        // 2026-12-30 Review 02: Company roles left Settings entirely. The default-role control now lives in HQ.
        const settingsRoleAudit = await evalAs<{
          readonly hasRolesNav?: boolean
          readonly roleSettingRows?: number
          readonly roleSettingSection?: boolean
        } | undefined>(`(() => {
          const modal = document.querySelector('[data-shortcut-modal="settings"]');
          if (!(modal instanceof HTMLElement)) return { hasRolesNav: false, roleSettingRows: 0, roleSettingSection: false };
          const navTexts = [...modal.querySelectorAll('nav button')].map(el => (el.textContent ?? '').trim());
          return {
            hasRolesNav: navTexts.some(text => /^(公司角色|Company roles)$/i.test(text)),
            roleSettingRows: modal.querySelectorAll('[data-curated-preset-id]').length,
            roleSettingSection: modal.querySelector('[data-company-preset-settings]') !== null,
          };
        })()`)
        layoutChecks.push({ surface: 'settings-modal-390', ...settingsClicked, ...(settingsGeom ?? {}), settingsRoleAudit })
        if (settingsGeom?.present === true) vendorHooks.settingsModal = true
        if (settingsGeom?.present !== true) layoutFailures.push('settings-modal-390: [data-shortcut-modal="settings"] did not open')
        if ((settingsGeom?.width ?? 0) < 280) layoutFailures.push(`settings-modal-390: width=${String(settingsGeom?.width ?? 0)} < 280`)
        if (settingsGeom?.docOverflow === true) layoutFailures.push('settings-modal-390: docOverflow')
        if (settingsRoleAudit?.hasRolesNav === true) layoutFailures.push('settings-modal-purification: Company roles tab returned to Settings')
        if ((settingsRoleAudit?.roleSettingRows ?? 0) > 0 || settingsRoleAudit?.roleSettingSection === true) {
          layoutFailures.push(`settings-modal-purification: company-role rows leaked into Settings ${JSON.stringify(settingsRoleAudit)}`)
        }
        const navButtons: readonly string[] = Array.isArray(settingsGeom?.navButtons) ? settingsGeom.navButtons : []
        const hasGeneralTab = navButtons.some(label => /^(通用设置|常规|General)$/i.test(label))
        const hasModelsTab = navButtons.some(label => /^(模型|Models)$/i.test(label))
        const unexpectedNavTabs = navButtons.filter(label =>
          !/^(通用设置|常规|General|模型|Models|账号与余额|账号|Account|远程连接|Remote connection)$/i.test(label),
        )
        if (!hasGeneralTab || !hasModelsTab || unexpectedNavTabs.length > 0) {
          layoutFailures.push(
            'settings-modal-purification: expected consumer tabs {General, Models[, Account/Remote connection]}, '
            + `got ${JSON.stringify(navButtons)}`,
          )
        }
        if (Array.isArray(settingsGeom?.leakedSettings) && settingsGeom.leakedSettings.length > 0) {
          layoutFailures.push(`settings-modal-purification: leaked developer items ${JSON.stringify(settingsGeom.leakedSettings)}`)
        }
        await handle.pressKey('Escape')
        await waitForCondition('document.querySelector(\'[data-shortcut-modal="settings"]\') === null', 2000, 60)
      } else {
        layoutFailures.push('settings-modal-390: missing Settings trigger button')
      }
      for (const vp of viewports) {
        await handle.setViewport(vp.width, vp.height)
        for (const theme of themes) {
          await applyTheme(theme)
          const active = await measureShell()
          layoutChecks.push({ surface: 'active-chat', viewport: vp.label, theme, rightSidebar: false, ...active })
          if (active?.isHero === true) layoutFailures.push(`active-chat ${vp.label} ${theme}: still in Hero phase`)
          if (active?.docOverflow === true) layoutFailures.push(`active-chat ${vp.label} ${theme}: docOverflow`)
          if (active?.pillPresent === true) layoutFailures.push(`active-chat ${vp.label} ${theme}: retired [data-company-composer-dock] must not render`)
          if (active?.pillWrapped === true) layoutFailures.push(`active-chat ${vp.label} ${theme}: pillWrapped`)
          if (active?.headerTitleCrushed === true) {
            layoutFailures.push(`active-chat ${vp.label} ${theme}: headerTitleCrushed (width=${String(active.headerTitleWidth)})`)
          }
          if (vp.width >= 1280 && (active?.chatHeightRatio ?? 0) < 0.65) {
            layoutFailures.push(`active-chat ${vp.label} ${theme}: chatHeightRatio=${String(active?.chatHeightRatio)} < 0.65`)
          }
        }
      }

      // Layer 0 active-chat purification audits (all fail-closed):
      // 1) verify session header exists with >0 controls and does not expose open-in-app (`[data-open-target="directory"]`);
      // 2) verify sidebar session `...` menu opens with >0 items and zero "Copy Session ID" / "复制 Session ID";
      // 3) type '/' via insertText and inspect every [role="option"] token span for zero engineering commands or raw skill slugs.
      await handle.setViewport(1440, 900)
      await applyTheme('light')
      const headerPurification = await evalAs<HeaderPurificationMetrics | undefined>(`(() => {
        const header = document.querySelector('header[data-window-drag]') ?? document.querySelector('header');
        if (!(header instanceof HTMLElement)) return { headerPresent: false, buttonCount: 0, leaked: [] };
        const buttons = [...header.querySelectorAll('button')];
        const openInAppTargets = header.querySelectorAll('[data-open-target="directory"]').length;
        const forbidden = /(用\\s*.+\\s*打开|更多打开方式|在.*中打开|Open in|Open with|More open)/i;
        const leaked = [
          ...(openInAppTargets > 0 ? ['[data-open-target="directory"]'] : []),
          ...buttons
            .map(el => ((el.textContent ?? '') + ' ' + (el.getAttribute('aria-label') ?? '')).trim())
            .filter(label => forbidden.test(label)),
        ];
        return { headerPresent: true, buttonCount: buttons.length, leaked };
      })()`)
      layoutChecks.push({ surface: 'layer0-header-purification', ...(headerPurification ?? {}) })
      if (headerPurification?.headerPresent !== true || (headerPurification.buttonCount ?? 0) === 0) {
        layoutFailures.push(`layer0-header-purification: fail-closed precondition failed (${JSON.stringify(headerPurification)})`)
      }
      if (Array.isArray(headerPurification?.leaked) && headerPurification.leaked.length > 0) {
        layoutFailures.push(`layer0-header-purification: leaked open-in-app control ${JSON.stringify(headerPurification.leaked)}`)
      }

      const sessionMenuAudit = await (async (): Promise<SessionMenuAuditMetrics | undefined> => {
        const opened = await evaluate(`(() => {
          const rows = [...document.querySelectorAll('[data-row-key^="session:"]')];
          for (const row of rows) {
            const trigger = row.querySelector('button[aria-label]');
            if (trigger instanceof HTMLElement) {
              trigger.click();
              return true;
            }
          }
          return false;
        })()`)
        if (opened !== true) return { opened: false, itemCount: 0, leaked: [], items: [] }
        await waitForCondition('document.querySelectorAll(\'[role="menu"] [role="menuitem"]\').length > 0', 2500, 60)
        const res = await evalAs<SessionMenuAuditMetrics | undefined>(`(() => {
          const items = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')]
            .map(el => (el.textContent ?? '').trim())
            .filter(Boolean);
          const leaked = items.filter(label => /(复制\\s*Session\\s*ID|Copy\\s*Session\\s*ID|复制会话\\s*ID)/i.test(label));
          const coreActionsMissing = !items.some(label => /(置顶|取消置顶|Pin|Rename|重命名|归档|Archive)/i.test(label));
          return { opened: true, itemCount: items.length, leaked, coreActionsMissing, items };
        })()`)
        await handle.pressKey('Escape')
        await waitForCondition('document.querySelectorAll(\'[role="menu"] [role="menuitem"]\').length === 0', 1500, 50)
        return res
      })()
      layoutChecks.push({ surface: 'layer0-session-menu', ...(sessionMenuAudit ?? {}) })
      if (sessionMenuAudit?.opened !== true || (sessionMenuAudit.itemCount ?? 0) === 0) {
        layoutFailures.push(`layer0-session-menu: fail-closed precondition failed (${JSON.stringify(sessionMenuAudit)})`)
      }
      // BUG-633：零 `session-id` 泄漏在 0.2.2 已不可满足（additive-only `ctx.contextMenus`），改为
      // 「菜单必须仍带原生会话动作」这一可满足的正向断言；泄漏保留为遥测（见类型注释）。
      if (sessionMenuAudit !== undefined && sessionMenuAudit.coreActionsMissing !== false) {
        layoutFailures.push(`layer0-session-menu: core session actions missing (${JSON.stringify(sessionMenuAudit.items ?? [])})`)
      }

      const slashMenuAudit = await (async (): Promise<SlashMenuAuditMetrics | undefined> => {
        const typed = await evaluate(`(() => {
          const input = document.querySelector('[data-composer-input][contenteditable="true"]');
          if (!(input instanceof HTMLElement)) return false;
          input.focus();
          document.execCommand('selectAll', false);
          document.execCommand('insertText', false, '/');
          return true;
        })()`)
        if (typed !== true) return { checked: false, count: 0, leaked: [], sample: [] }
        await waitForCondition('document.querySelectorAll(\'[role="listbox"] [role="option"]\').length > 0', 4000, 80)
        const res = await evalAs<SlashMenuAuditMetrics | undefined>(`(() => {
          const options = [...document.querySelectorAll('[role="listbox"] [role="option"]')];
          // company-diagnostics 是默认注册的生产命令（README 与 host 命令表都写明），不是被净化的工程命令。
          const forbiddenToken = /^(?:permission|goal|compact|export|feedback|权限|目标|压缩|下载日志|反馈|Permission|Goal|Compact|Export|Feedback)$/i;
          const forbiddenSkill = /assembling-the-team|chairing-staff-meeting|delegation-policy/i;
          const leaked = [];
          const sample = [];
          for (const opt of options) {
            const spans = [...opt.querySelectorAll('span')].map(s => (s.textContent ?? '').trim()).filter(Boolean);
            const fullText = (opt.textContent ?? '').trim();
            if (sample.length < 15) sample.push(spans.length > 0 ? spans.slice(0, 2).join(' | ') : fullText);
            const tokenHit = spans.find(tok => forbiddenToken.test(tok));
            if (tokenHit !== undefined || forbiddenSkill.test(fullText)) {
              leaked.push(tokenHit ?? fullText);
            }
          }
          return { checked: true, count: options.length, leaked, sample };
        })()`)
        await handle.pressKey('Escape')
        await evaluate(`(() => {
          const input = document.querySelector('[data-composer-input][contenteditable="true"]');
          if (input instanceof HTMLElement) {
            input.focus();
            document.execCommand('selectAll', false);
            document.execCommand('delete', false);
          }
        })()`)
        await sleep(100)
        return res
      })()
      layoutChecks.push({ surface: 'layer0-slash-menu', ...(slashMenuAudit ?? {}) })
      if (slashMenuAudit?.checked !== true || (slashMenuAudit.count ?? 0) === 0) {
        layoutFailures.push(`layer0-slash-menu: slash popup did not open (${JSON.stringify(slashMenuAudit)})`)
      }
      if (Array.isArray(slashMenuAudit?.leaked) && slashMenuAudit.leaked.length > 0) {
        layoutFailures.push(`layer0-slash-menu: leaked engineering commands/skills ${JSON.stringify(slashMenuAudit.leaked)}`)
      }

      // Active chat + right sidebar open (Single-axis OpsHub + ArchiveHub) geometry, E2E selector heartbeat, contrast & golden shot
      await handle.setViewport(1440, 900)
      await applyTheme('light')
      await setRightSidebar(true)
      const firstTab = tabs[0]
      if (firstTab !== undefined) await openCompanyTab(firstTab.title, { direct: true })
      await sleep(250)
      const activeWithRight = await measureShell()
      layoutChecks.push({ surface: 'active-chat-rightbar', viewport: '1440x900', theme: 'light', rightSidebar: true, ...activeWithRight })
      for (const hubVp of [{ label: '1440x900', width: 1440, height: 900 }, { label: '1024x800', width: 1024, height: 800 }] as const) {
        await handle.setViewport(hubVp.width, hubVp.height)
        await sleep(150)
        const opsAudit = await evalAs<OpsAuditMetrics | undefined>(`(() => {
          const hub = document.querySelector('[data-company-hub="ops"]');
          const strip = document.querySelector('[data-dockkit-strip-tabs]');
          const chips = strip ? [...strip.querySelectorAll('[data-dockkit-tab]')].map(el => Math.round(el.getBoundingClientRect().width)).filter(w => w > 0) : [];
          return {
            present: hub !== null,
            singleAxis: hub?.getAttribute('data-ops-layout') === 'single-axis',
            subTabCount: hub ? hub.querySelectorAll('[role="tab"]').length : -1,
            hasStatus: hub?.querySelector('[data-ops-section="status"]') !== null,
            hasBlockers: hub?.querySelector('[data-ops-section="blockers"]') !== null,
            hasSeats: hub?.querySelector('[data-ops-section="seats"]') !== null,
            hasDrafts: hub?.querySelector('[data-ops-section="drafts"]') !== null,
            hasDetails: hub?.querySelector('[data-ops-details="tasks-dag"]') !== null,
            docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            ribbonLeakedWhileExpanded: document.querySelector('[data-company-huddle-ribbon]') !== null,
            strip: {
              present: strip !== null,
              chipCount: chips.length,
              minChipWidth: chips.length > 0 ? Math.min(...chips) : 0,
            },
          };
        })()`)
        if (opsAudit?.strip?.present === true) vendorHooks.dockkitStripTabs = true
        layoutChecks.push({ surface: 'ops-live-desk', viewport: hubVp.label, theme: 'light', ...(opsAudit ?? {}) })
        if (opsAudit?.present !== true || opsAudit.singleAxis !== true) {
          layoutFailures.push(`ops-live-desk ${hubVp.label}: missing single-axis [data-company-hub="ops"]`)
        }
        if (opsAudit?.subTabCount !== 0) {
          layoutFailures.push(`ops-live-desk ${hubVp.label}: expected 0 sub-tabs in single-axis OpsHub, got ${String(opsAudit?.subTabCount)}`)
        }
        if (!opsAudit?.hasStatus || !opsAudit.hasBlockers || !opsAudit.hasSeats || !opsAudit.hasDrafts || !opsAudit.hasDetails) {
          layoutFailures.push(`ops-live-desk ${hubVp.label}: missing required live desk sections (${JSON.stringify(opsAudit)})`)
        }
        if (opsAudit?.ribbonLeakedWhileExpanded === true) {
          layoutFailures.push(`ops-live-desk ${hubVp.label}: huddle ribbon remained visible while right sidebar expanded`)
        }
        if (opsAudit?.docOverflow === true) layoutFailures.push(`ops-live-desk ${hubVp.label}: docOverflow`)
        if (opsAudit?.strip?.present !== true) layoutFailures.push(`ops-live-desk ${hubVp.label}: missing vendor [data-dockkit-strip-tabs]`)
        if ((opsAudit?.strip?.chipCount ?? 0) > 0 && (opsAudit?.strip?.minChipWidth ?? 0) < 24) {
          layoutFailures.push(`ops-live-desk ${hubVp.label}: strip chip crushed minChipWidth=${String(opsAudit?.strip?.minChipWidth)} < 24`)
        }
      }
      await handle.setViewport(1440, 900)
      if (activeWithRight?.docOverflow === true) layoutFailures.push('active-chat-rightbar 1440x900 light: docOverflow')
      if (activeWithRight?.pillWrapped === true) layoutFailures.push('active-chat-rightbar 1440x900 light: pillWrapped')
      if (activeWithRight?.headerTitleCrushed === true) layoutFailures.push('active-chat-rightbar 1440x900 light: headerTitleCrushed')
      if ((activeWithRight?.chatHeightRatio ?? 0) < 0.65) {
        layoutFailures.push(`active-chat-rightbar 1440x900 light: chatHeightRatio=${String(activeWithRight?.chatHeightRatio)} < 0.65`)
      }

      // E2E selector heartbeat: single-axis OpsHub renders AttentionTab inline under [data-ops-section="blockers"]
      // + collapsible tasks/DAG <details>
      const selectorHeartbeat = await evalAs<SelectorHeartbeatMetrics | undefined>(`(() => {
        const blockers = document.querySelector('[data-company-hub="ops"] [data-ops-section="blockers"]');
        if (!blockers) return { ok: false, stage: 'missing-blockers-section' };
        const hasAttention = blockers.querySelector('[class*="wk-activity-block"], ul[aria-label*="待办"], ul[aria-label*="Waiting"], [class*="wk-empty"], [class$="wk-pane"], [class*="wk-pane "]') !== null;
        const details = document.querySelector('[data-ops-details="tasks-dag"]');
        let detailsExpanded = false;
        let detailsOverflow = false;
        if (details instanceof HTMLDetailsElement) {
          const summary = details.querySelector('summary');
          if (summary instanceof HTMLElement) summary.click();
          detailsExpanded = details.open;
          detailsOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
        }
        return { ok: hasAttention, hasAttention, detailsExpanded, detailsOverflow };
      })()`)
      layoutChecks.push({ surface: 'e2e-selector-heartbeat', ...(selectorHeartbeat ?? { ok: false }) })
      if (selectorHeartbeat?.ok !== true) {
        layoutFailures.push(`e2e-selector-heartbeat: inline AttentionTab missing in OpsHub (${JSON.stringify(selectorHeartbeat)})`)
      }
      if (selectorHeartbeat?.detailsExpanded !== true || selectorHeartbeat.detailsOverflow) {
        layoutFailures.push(`e2e-selector-heartbeat: collapsible tasks/DAG details failed (${JSON.stringify(selectorHeartbeat)})`)
      }

      // Hit-test + click traversal + hub-bar geometry audit on ArchiveHub sub-tabs
      // (verifies 15 seeded deliverables render without horizontal overflow)
      const traverseHubTabs = async (hubName: string): Promise<void> => {
        const tabCount = await evaluate('document.querySelectorAll(\'[class*="wk-hub-bar"] [role="tab"]\').length')
        const results: {
          readonly label: string
          readonly hitOk: boolean
          readonly committed: boolean
          readonly docOverflow: boolean
        }[] = []
        if (typeof tabCount !== 'number' || tabCount === 0) {
          layoutChecks.push({ surface: `hub-subtabs-${hubName}`, count: 0, results })
          layoutFailures.push(`hub-subtabs-${hubName}: found 0 tabs in .wk-hub-bar`)
          return
        }
        for (let idx = 0; idx < tabCount; idx += 1) {
          const pre = await evalAs<HqTabPreClick | undefined>(`(() => {
            const tab = document.querySelectorAll('[class*="wk-hub-bar"] [role="tab"]')[${String(idx)}];
            if (!(tab instanceof HTMLElement)) return { label: '', hitOk: false, clicked: false };
            const r = tab.getBoundingClientRect();
            const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
            const hitOk = r.width > 0 && r.height > 0 && hit !== null && (hit === tab || tab.contains(hit) || hit.contains(tab));
            tab.click();
            return { label: (tab.textContent ?? '').trim(), hitOk, clicked: true };
          })()`)
          const committed = pre?.clicked === true && await waitForCondition(`(() => {
            const tab = document.querySelectorAll('[class*="wk-hub-bar"] [role="tab"]')[${String(idx)}];
            if (tab?.getAttribute('aria-selected') !== 'true') return false;
            const controls = tab.getAttribute('aria-controls');
            const panel = controls ? document.getElementById(controls) : null;
            return panel !== null && !panel.hidden && (panel.textContent ?? '').trim().length > 0;
          })()`, 2000, 50)
          await evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
          const after = await evalAs<{ readonly docOverflow?: boolean } | undefined>(`({
            docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          })`)
          results.push({ label: pre?.label ?? '', hitOk: Boolean(pre?.hitOk), committed, docOverflow: Boolean(after?.docOverflow) })
        }
        layoutChecks.push({ surface: `hub-subtabs-${hubName}`, count: tabCount, results })
        for (const r of results) {
          if (!r.hitOk) layoutFailures.push(`hub-subtabs-${hubName} "${r.label}": elementFromPoint hit-test failed`)
          if (!r.committed) layoutFailures.push(`hub-subtabs-${hubName} "${r.label}": tabpanel did not commit after click`)
          if (r.docOverflow) layoutFailures.push(`hub-subtabs-${hubName} "${r.label}": docOverflow`)
        }
      }
      const archiveTab = tabs[1]
      const opsTab = tabs[0]
      if (archiveTab !== undefined && opsTab !== undefined) {
        await openCompanyTab(archiveTab.title, { direct: true })
        await waitForCondition('document.querySelector(\'[data-company-hub="archive"]\') !== null', 2000, 60)
        for (const hubVp of [{ label: '1440x900', width: 1440, height: 900 }, { label: '1024x800', width: 1024, height: 800 }] as const) {
          await handle.setViewport(hubVp.width, hubVp.height)
          await sleep(150)
          const hubBar = await measureHubBar()
          layoutChecks.push({ surface: 'hub-bar', viewport: hubVp.label, theme: 'light', ...hubBar })
          if (hubBar?.present !== true) layoutFailures.push(`hub-bar ${hubVp.label}: missing [data-company-hub]`)
          if ((hubBar?.barHeight ?? 0) < 40) layoutFailures.push(`hub-bar ${hubVp.label}: barHeight=${String(hubBar?.barHeight)} < 40 (collapsed)`)
          if (hubBar?.barFlexShrink !== '0') layoutFailures.push(`hub-bar ${hubVp.label}: flex-shrink=${String(hubBar?.barFlexShrink)}`)
          if ((hubBar?.bodyGap ?? 0) < 0) layoutFailures.push(`hub-bar ${hubVp.label}: body overlaps bar (gap=${String(hubBar?.bodyGap)})`)
          if (hubBar?.hasScrollWrap !== true) layoutFailures.push(`hub-bar ${hubVp.label}: missing .wk-tablist-scroll`)
          if (hubBar?.tabsOverflowX === 'auto') layoutFailures.push(`hub-bar ${hubVp.label}: tablist owns horizontal scrolling`)
          if ((hubBar?.minTabHeight ?? 0) < 24) layoutFailures.push(`hub-bar ${hubVp.label}: tab height=${String(hubBar?.minTabHeight)} < 24`)
          if (hubBar?.docOverflow === true) layoutFailures.push(`hub-bar ${hubVp.label}: docOverflow`)
        }
        await handle.setViewport(1440, 900)
        await traverseHubTabs('archive')
        await openCompanyTab(opsTab.title, { direct: true })
        await waitForCondition('document.querySelector(\'[data-company-hub="ops"]\') !== null', 2000, 60)
      }

      for (const theme of themes) {
        await applyTheme(theme)
        const contrastAudit = await measureContrast(theme)
        layoutChecks.push({ surface: 'wcag-contrast', theme, ...(contrastAudit ?? { checkedCount: 0, issues: [], unparsed: [] }) })
        if ((contrastAudit?.checkedCount ?? 0) < 8) {
          layoutFailures.push(`wcag-contrast ${theme}: checkedCount=${String(contrastAudit?.checkedCount ?? 0)} < 8 (company leaf text surfaces under-audited)`)
        }
        if (Array.isArray(contrastAudit?.unparsed) && contrastAudit.unparsed.length > 0) {
          layoutFailures.push(`wcag-contrast ${theme}: unparsed computed colors ${JSON.stringify(contrastAudit.unparsed)}`)
        }
        if (Array.isArray(contrastAudit?.issues) && contrastAudit.issues.length > 0) {
          layoutFailures.push(`wcag-contrast ${theme}: below WCAG AA 4.5:1 ${JSON.stringify(contrastAudit.issues)}`)
        }
      }
      await applyTheme('light')

      if (shotDir !== undefined) {
        const warroomShot = join(shotDir, '02-chat-warroom-1440.png')
        if (await handle.screenshot(warroomShot)) verdict.evidenceShots.push(warroomShot)
      }
      await setRightSidebar(false)
    }

    // Blank "New session" click focus return check (BUG-572) + real CDP typeText('x')
    if (await enterHeroSession()) {
      await evaluate(`(() => {
        const btn = [...document.querySelectorAll('button')].find(b => /^(新会话|New session|New chat)$/i.test((b.textContent ?? '').trim()));
        if (btn instanceof HTMLElement) { btn.focus(); btn.click(); }
      })()`)
      await waitForCondition('document.querySelector(\'[data-composer-input][contenteditable="true"]\') !== null', 2000, 50)
      await handle.typeText('x')
      const receivedX = await waitForCondition(
        '(document.querySelector(\'[data-composer-input][contenteditable="true"]\')?.textContent ?? \'\').includes(\'x\')',
        1500,
        50,
      )
      layoutChecks.push({ surface: 'new-session-focus-return', receivedX })
      if (!receivedX) layoutFailures.push('new-session-focus-return: repeated New session click lost composer focus (BUG-572)')
      await evaluate(`(() => {
        const editable = document.querySelector('[data-composer-input][contenteditable="true"]');
        if (editable instanceof HTMLElement) {
          editable.focus();
          document.execCommand('selectAll', false);
          document.execCommand('delete', false);
        }
      })()`)
    } else {
      layoutFailures.push('new-session-focus-return: failed to enter Hero blank session')
    }

    // Vendor DOM hook heartbeat assertion
    layoutChecks.push({ surface: 'vendor-dom-hooks', ...vendorHooks })
    if (!vendorHooks.dockkitStripTabs) layoutFailures.push('vendor-dom-hook: missing [data-dockkit-strip-tabs]')
    if (!vendorHooks.rowKey) layoutFailures.push('vendor-dom-hook: missing [data-row-key]')
    if (!vendorHooks.settingsModal) layoutFailures.push('vendor-dom-hook: missing [data-shortcut-modal="settings"]')

    // 2026-12-31 宽度预算：390 单角色专页的 top crumb 不得再被挤成 68px 竖列。
    await handle.setViewport(390, 844)
    await applyTheme('light')
    await setRightSidebar(false)
    // Fresh document: prior audit steps leave composer/edit crumbs that are unrelated to this geometry gate.
    await evaluate('(() => { location.reload(); return true })()')
    await waitForCondition('document.querySelector(\'[data-composer-input]\') !== null || document.querySelector(\'[data-hq-container]\') !== null', 8000, 120)
    await sleep(800)
    await openHq()
    const openedNarrowSidebar = await evaluate(`(() => {
      const labels = ['打开侧边栏', 'Open sidebar'];
      const btn = [...document.querySelectorAll('button')].find(b => labels.includes(b.getAttribute('aria-label') ?? '') && b.getBoundingClientRect().width > 0);
      if (!(btn instanceof HTMLElement)) return false;
      btn.click();
      return true;
    })()`) === true
    if (openedNarrowSidebar) await sleep(250)
    const openedNarrowRoles = await evaluate(`(() => {
      const labels = ['公司角色', 'Company Roles'];
      const btn = [...document.querySelectorAll('button')].find(b => labels.includes(b.getAttribute('aria-label') ?? '') && b.getBoundingClientRect().width > 0);
      if (!(btn instanceof HTMLElement)) return false;
      btn.click();
      return true;
    })()`) === true
    const narrowRoleList = openedNarrowRoles && await waitForCondition(
      `document.querySelector('h1')?.textContent?.trim() === ${JSON.stringify(PROBE_LANG === 'en' ? 'Company Roles' : '公司角色')}`,
      2500,
      60,
    )
    if (narrowRoleList) {
      // On 390 the nav lives in a drawer; close it so the content column gets the full viewport.
      await handle.pressKey('Escape')
      await sleep(600)
    }
    // The role section can retain a prior drill-down from the desktop loop; then the detail is already open.
    let narrowRoleDetail = narrowRoleList && await waitForCondition('document.querySelector(\'[data-hq-cultivation-detail]\') !== null', 800, 50)
    if (narrowRoleList && !narrowRoleDetail) {
      narrowRoleDetail = await evaluate(`(() => {
        const btn = document.querySelector('[data-hq-open-role="ceo"]');
        if (!(btn instanceof HTMLElement)) return false;
        btn.click();
        return true;
      })()`) === true && await waitForCondition('document.querySelector(\'[data-hq-cultivation-detail]\') !== null', 2500, 80)
    }
    if (!narrowRoleDetail) {
      layoutFailures.push('hq-role-detail-mobile 390x844: could not open CEO role detail')
    } else {
      const narrowRoleGeom = await evalAs<{
        readonly crumbWidth?: number
        readonly crumbHeight?: number
        readonly headerHeight?: number
        readonly docOverflow?: boolean
        readonly innerWidth?: number
        readonly media620?: boolean
        readonly topCrumbFlexWrap?: string
        readonly topCrumbWidth?: number
        readonly leftFlexBasis?: string
      } | undefined>(`(() => {
        const crumb = document.querySelector('[data-hq-cultivation-detail]');
        const header = document.querySelector('[data-hq-section]');
        if (!(crumb instanceof HTMLElement) || header === null) return undefined;
        const top = document.querySelector('[class*="wk-hq-top-crumb"]');
        const left = document.querySelector('[class*="wk-hq-top-crumb-left"]');
        return {
          crumbWidth: Math.round(crumb.getBoundingClientRect().width),
          crumbHeight: Math.round(crumb.getBoundingClientRect().height),
          headerHeight: Math.round(header.getBoundingClientRect().height),
          docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          innerWidth: window.innerWidth,
          media620: window.matchMedia('(max-width: 620px)').matches,
          topCrumbFlexWrap: top === null ? '' : getComputedStyle(top).flexWrap,
          topCrumbWidth: top === null ? undefined : Math.round(top.getBoundingClientRect().width),
          leftFlexBasis: left === null ? '' : getComputedStyle(left).flexBasis,
        };
      })()`)
      layoutChecks.push({ surface: 'hq-role-detail-mobile', viewport: '390x844', theme: 'light', ...narrowRoleGeom })
      if ((narrowRoleGeom?.crumbWidth ?? 0) < 280) {
        layoutFailures.push(`hq-role-detail-mobile 390x844: crumbWidth=${String(narrowRoleGeom?.crumbWidth)} < 280 (still squeezed)`)
      }
      if ((narrowRoleGeom?.crumbHeight ?? 0) > 150) {
        layoutFailures.push(`hq-role-detail-mobile 390x844: crumbHeight=${String(narrowRoleGeom?.crumbHeight)} > 150`)
      }
      if (narrowRoleGeom?.docOverflow === true) layoutFailures.push('hq-role-detail-mobile 390x844: docOverflow')
    }
    await openHq()
    await closeHq()

    await applyTheme('light')
    await handle.setViewport(1600, 1000)
    verdict.layoutAudit = {
      passed: layoutFailures.length === 0,
      checks: layoutChecks,
      failures: layoutFailures,
    }
  }
  // 浏览器侧错误环（client/error-ring.ts 安装）：页面内的 error/unhandledrejection/console.error。
  // 这是 agent 能看到的「用户当时到底撞了什么」——此前这类事实只活在用户自己的 DevTools 里。
  const ring = await evaluate(`JSON.stringify({
    installed: typeof window.__DSH_COMPANY_ERRORS__ === 'object' && window.__DSH_COMPANY_ERRORS__ !== null,
    entries: typeof window.__DSH_COMPANY_ERRORS__ === 'object' && window.__DSH_COMPANY_ERRORS__ !== null ? window.__DSH_COMPANY_ERRORS__.list() : [],
  })`).catch(() => '{"installed":false,"entries":[]}')
  try {
    const parsed = JSON.parse(typeof ring === 'string' ? ring : '{"installed":false,"entries":[]}') as {
      readonly installed?: unknown
      readonly entries?: unknown
    }
    verdict.errorRingInstalled = parsed.installed === true
    verdict.clientErrors = Array.isArray(parsed.entries) ? parsed.entries.slice(0, 20) : []
  } catch {
    verdict.errorRingInstalled = false
    verdict.clientErrors = []
  }
} finally {
  verdict.consoleProblems = consoleProblems.slice(0, 10)
  verdict.wireWarnings = consoleProblems.filter(p => WIRE_RESYNC_TRIPWIRE.test(p)).slice(0, 10)
  verdict.exceptions = exceptions.slice(0, 10)
  const bad = ! verdict.composerReady
    || (attachPort === undefined && ! verdict.brandPresent)
    || (attachPort === undefined && verdict.tabFailures.length > 0)
    || (attachPort === undefined && !verdict.hqLanding)
    || hasFatalConsole()
    || verdict.exceptions.length > 0
    || verdict.clientErrors.length > 0
    || ! verdict.errorRingInstalled
    || verdict.stepFailures.length > 0
    || (verdict.layoutAudit !== null && ! verdict.layoutAudit.passed)
    || (verdict.watch !== null && watchExpect !== undefined && verdict.watch.expectFound !== true)
    || (ask !== undefined && (verdict.askError !== undefined || verdict.askTranscriptGrew !== true))
  if (bad) await writeEvidence('assertion')
  else if (saveEvidence) { verdict.evidenceDir = await writeEvidence('pass') }
  if (!keepBrowser) await handle.settle()
}

if (jsonOut !== undefined) {
  try {
    mkdirSync(dirname(jsonOut), { recursive: true })
    writeFileSync(jsonOut, `${JSON.stringify(verdict, null, 2)}\n`, 'utf8')
  } catch (error: unknown) {
    console.error(`cdp-probe: 写 --json-out 失败（${error instanceof Error ? error.message : String(error)}）`)
  }
}
console.log(JSON.stringify(verdict, null, 2))
let exitCode = 0
if (verdict.error !== undefined) exitCode = 1
if (!verdict.composerReady || (attachPort === undefined && ! verdict.brandPresent)) exitCode = 1
if (attachPort === undefined && (verdict.tabsOpened.length !== tabs.length || verdict.tabFailures.length > 0)) exitCode = 1
if (attachPort === undefined && !verdict.hqLanding) exitCode = 1
if (hasFatalConsole() || verdict.exceptions.length > 0) exitCode = 1
if (verdict.clientErrors.length > 0) exitCode = 1
if (!verdict.errorRingInstalled) exitCode = 1
if (verdict.stepFailures.length > 0) exitCode = 1
if (verdict.layoutAudit !== null && ! verdict.layoutAudit.passed) exitCode = 1
if (verdict.watch !== null && watchExpect !== undefined && verdict.watch.expectFound !== true) exitCode = 1
if (ask !== undefined && (verdict.askError !== undefined || verdict.askTranscriptGrew !== true)) exitCode = 1
process.exit(exitCode)
