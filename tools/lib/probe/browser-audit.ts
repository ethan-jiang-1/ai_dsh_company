/**
 * 纯无副作用的浏览器视觉对比度、布局溢出、绊线过滤与活实例状态解析库（tools/lib/probe/）。
 *
 * 为什么单独收进 `tools/lib/probe/`：
 * 1) 供 `probes/browser-visual/cdp-probe.ts`（`--audit-layout`）与 `tools/drivers/explore-session.ts`
 *    共享唯一权威实现，消灭多份手写 WCAG 公式与选择器清单漂移；
 * 2) 不依赖 Playwright 或 `node:child_process`，可被 `tests/tools/browser-audit.spec.ts` 秒级单测（`layering.spec.ts` 绿灯）。
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readHomeInstanceLedgers, windowStatePath } from '../core/dev-instance.ts'

/** 公司插件前端可读根元素与 Markdown 预览容器选择器闭集（覆盖泛化 `.wk-*`、HQ/Hub/Resource/Portal 与专用属性）。 */
export const COMPANY_CONTRAST_ROOT_SELECTORS = [
  '[class*="wk-"]',
  '[class*="wk-resource-preview"]',
  '[class*="wk-hover-preview"]',
  '[data-company-hq]',
  '[data-company-hub]',
  '[data-company-resource]',
  '[data-company-turn-tail]',
  '[data-company-huddle-ribbon]',
  '[data-company-guide]',
  '[data-company-board-decision]',
  '[data-company-signoff-tool]',
  '[data-company-signoff-composer]',
  '[data-company-toast]',
  '[data-delegation-capsule]',
  '[data-company-preset-seat]',
  '[role="dialog"][class*="wk-"]',
  '[role="menu"] [class*="wk-"]',
]

/** DSH 0.2.2 Web 运行态控制台绊线正交规则（含 Loader slot entry crashed）。 */
export const WIRE_RESYNC_TRIPWIRE_RE = /web boot:\s*warning|slot entry crashed|connection lost|gap repair|discontinuous/i

/** DSH 0.2.2 新手/登录/预览引导遮罩匹配规则。 */
export const ONBOARDING_DIALOG_RE = /Get started|开始使用|Add API Key|Sign in|Later|稍后/i

/** 已知预期无危害 HTTP 探测路径（如 headless Chrome 下 `/open-in-app/apps`）。 */
export const DEFAULT_IGNORED_HTTP_PATTERNS = [/\/open-in-app\/apps(?:\?|$)/]

export interface RgbaColor {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
}

/** tsx/esbuild `keepNames` 等转译器可能注入的运行时 helper（页面上下文没有它们）。 */
const TRANSPILER_HELPER_RE = /\b__(?:name|publicField|pow|spreadValues|toESM|toCommonJS)\b/

/**
 * 断言"要拼进浏览器上下文的脚本源码"不含转译器 helper（BUG-631）。
 *
 * `buildContrastAuditScript` 用 `fn.toString()` 嵌入纯函数源码，而 `.toString()` 拿到的是**转译后**源码：
 * tsx（esbuild `keepNames`）会给具名内层函数包 `__name(fn, "name")`；页面里没有该 helper ⇒ 整段脚本
 * `ReferenceError` ⇒ `checkedCount=0`，亮/暗对比度守卫从"断言"退化成"永远无检查"。
 * 构建期 fail-loud 把页面里的 ReferenceError 变成调用方可见的明确错误。
 * @param source - 生成的脚本源码。
 * @param label - 报错里点名的构建器。
 */
export function assertNoTranspilerHelpers(source: string, label: string): void {
  if (!TRANSPILER_HELPER_RE.test(source)) return
  const hit = TRANSPILER_HELPER_RE.exec(source)?.[0] ?? '__name'
  throw new Error(
    `${label}: serialized script carries the transpiler helper ${hit} (esbuild keepNames); `
    + 'the page context has no such helper, so the audit would throw ReferenceError. '
    + 'Remove the named inner function from the serialized helpers (see BUG-631).',
  )
}

/**
 * 解析 CSS 颜色字符串为 RGBA 0..255 + 0..1 通道对象；无法识别返回 null。
 */
export function parseCssColor(raw: string | undefined | null): RgbaColor | null {
  const str = (raw ?? '').trim()
  if (str === '' || str === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  const rgb = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d+(?:\.\d+)?%?))?\s*\)$/i
    .exec(str)
  if (rgb) {
    const aRaw = rgb[4]
    const a = aRaw === undefined ? 1 : aRaw.endsWith('%') ? Number(aRaw.slice(0, -1)) / 100 : Number(aRaw)
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a }
  }
  const srgb = /^color\(\s*srgb\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?%?))?\s*\)$/i.exec(str)
  if (srgb) {
    // 通道归一化必须写成**匿名内联算式**：本函数会被 `.toString()` 序列化进浏览器上下文
    // （`buildContrastAuditScript`），具名内层函数会被 keepNames 包成 `__name(...)`（BUG-631）。
    const aRaw = srgb[4]
    const a = aRaw === undefined ? 1 : aRaw.endsWith('%') ? Number(aRaw.slice(0, -1)) / 100 : Number(aRaw)
    return {
      r: Math.max(0, Math.min(255, Number(srgb[1]) * 255)),
      g: Math.max(0, Math.min(255, Number(srgb[2]) * 255)),
      b: Math.max(0, Math.min(255, Number(srgb[3]) * 255)),
      a,
    }
  }
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(str)
  if (hex) {
    const digits = String(hex[1])
    if (digits.length === 3 || digits.length === 4) {
      const r = Number.parseInt(digits.charAt(0).repeat(2), 16)
      const g = Number.parseInt(digits.charAt(1).repeat(2), 16)
      const b = Number.parseInt(digits.charAt(2).repeat(2), 16)
      const a = digits.length === 4 ? Number.parseInt(digits.charAt(3).repeat(2), 16) / 255 : 1
      return { r, g, b, a }
    }
    const r = Number.parseInt(digits.slice(0, 2), 16)
    const g = Number.parseInt(digits.slice(2, 4), 16)
    const b = Number.parseInt(digits.slice(4, 6), 16)
    const a = digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1
    return { r, g, b, a }
  }
  return null
}

/**
 * Alpha 预乘合成：将前景色叠在实色背景上。
 */
export function blendRgba(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const a = fg.a
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  }
}

/**
 * 计算 WCAG 2.1 相对亮度。
 */
export function relativeLuminance({ r, g, b }: Pick<RgbaColor, 'r' | 'g' | 'b'>): number {
  // 同 `parseCssColor`：不得引入具名内层函数（序列化后会被 keepNames 包成 `__name`，BUG-631）。
  const sr = r / 255
  const sg = g / 255
  const sb = b / 255
  return 0.2126 * (sr <= 0.03928 ? sr / 12.92 : ((sr + 0.055) / 1.055) ** 2.4)
    + 0.7152 * (sg <= 0.03928 ? sg / 12.92 : ((sg + 0.055) / 1.055) ** 2.4)
    + 0.0722 * (sb <= 0.03928 ? sb / 12.92 : ((sb + 0.055) / 1.055) ** 2.4)
}

/**
 * 计算两色间的 WCAG 2.1 对比度（1..21）。
 */
export function contrastRatio(c1: Pick<RgbaColor, 'r' | 'g' | 'b'>, c2: Pick<RgbaColor, 'r' | 'g' | 'b'>): number {
  const l1 = relativeLuminance(c1)
  const l2 = relativeLuminance(c2)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

/**
 * 判断 HTTP URL 是否在已知无害忽略白名单中。
 */
export function shouldIgnoreTripwireHttpUrl(url: string, extraPatterns: readonly RegExp[] = []): boolean {
  return DEFAULT_IGNORED_HTTP_PATTERNS.some(re => re.test(url)) || extraPatterns.some(re => re.test(url))
}

export interface LiveWindowState {
  readonly source: string
  readonly home: string
  readonly url: string
  readonly pid?: number
  readonly dshPid?: number
  readonly startedAt?: string
}

/**
 * 读取 `<DSH_HOME>/tmp/window/last.json`（若缺失则回落 `tmp/dev-instances/*.json`），返回活实例记录或 undefined。
 */
export function readLiveWindowState(dshHome: string): LiveWindowState | undefined {
  if (typeof dshHome !== 'string' || dshHome.trim() === '') return undefined
  const absHome = resolve(dshHome)
  const lastFile = windowStatePath(absHome)
  if (existsSync(lastFile)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(lastFile, 'utf8'))
      if (parsed !== null && typeof parsed === 'object') {
        const rec = parsed as { url?: unknown; pid?: unknown; dshPid?: unknown; startedAt?: unknown }
        if (typeof rec.url === 'string' && /^https?:\/\//i.test(rec.url)) {
          return {
            source: 'tmp/window/last.json',
            home: absHome,
            url: rec.url,
            ...(typeof rec.pid === 'number' ? { pid: rec.pid } : {}),
            ...(typeof rec.dshPid === 'number' ? { dshPid: rec.dshPid } : {}),
            ...(typeof rec.startedAt === 'string' ? { startedAt: rec.startedAt } : {}),
          }
        }
      }
    } catch {
      /* intentional-fallback: corrupt window state JSON falls back to ledger lookup or undefined */
    }
  }
  const ledgers = readHomeInstanceLedgers(absHome)
  for (const entry of ledgers) {
    if (typeof entry.url === 'string' && /^https?:\/\//i.test(entry.url)) {
      return {
        source: entry.source,
        home: absHome,
        url: entry.url,
        ...(typeof entry.pid === 'number' ? { pid: entry.pid } : {}),
        ...(typeof entry.dshPid === 'number' ? { dshPid: entry.dshPid } : {}),
        ...(typeof entry.startedAt === 'string' ? { startedAt: entry.startedAt } : {}),
      }
    }
  }
  return undefined
}

/**
 * 构造在真浏览器上下文内执行的泛化 WCAG 对比度扫查 IIFE 源码（`cdp-probe` 与 `explore-session` 共用唯一源）。
 */
export function buildContrastAuditScript({
  themeName = 'light',
  rootSelectors = COMPANY_CONTRAST_ROOT_SELECTORS,
  minRatio = 4.5,
}: {
  readonly themeName?: 'light' | 'dark'
  readonly rootSelectors?: readonly string[]
  readonly minRatio?: number
} = {}): string {
  const isDark = themeName === 'dark'
  const script = `(() => {
    const parseCssColor = ${parseCssColor.toString()};
    const blendRgba = ${blendRgba.toString()};
    const relativeLuminance = ${relativeLuminance.toString()};
    const contrastRatio = ${contrastRatio.toString()};
    const rootSelectors = ${JSON.stringify(rootSelectors)};
    const minRatio = ${minRatio};
    const isDark = ${JSON.stringify(isDark)};
    const themeName = ${JSON.stringify(themeName)};

    const scratchCanvas = document.createElement('canvas');
    scratchCanvas.width = 1;
    scratchCanvas.height = 1;
    const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
    const parseColor = (str) => {
      const parsed = parseCssColor(str);
      if (parsed !== null) return parsed;
      if (scratchCtx) {
        scratchCtx.clearRect(0, 0, 1, 1);
        scratchCtx.fillStyle = '#010203';
        scratchCtx.fillStyle = String(str ?? '');
        scratchCtx.fillRect(0, 0, 1, 1);
        const [r, g, b, aByte] = scratchCtx.getImageData(0, 0, 1, 1).data;
        return { r, g, b, a: aByte / 255 };
      }
      return null;
    };
    const sourceOver = (top, bottom) => {
      const outA = top.a + bottom.a * (1 - top.a);
      if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
      return {
        r: (top.r * top.a + bottom.r * bottom.a * (1 - top.a)) / outA,
        g: (top.g * top.a + bottom.g * bottom.a * (1 - top.a)) / outA,
        b: (top.b * top.a + bottom.b * bottom.a * (1 - top.a)) / outA,
        a: outA,
      };
    };
    const compositeForegroundAndBackground = (el, rawFg) => {
      const layers = [];
      let cur = el;
      while (cur) {
        const curStyle = getComputedStyle(cur);
        const rawOp = curStyle.opacity === undefined || curStyle.opacity === '' ? 1 : Number(curStyle.opacity);
        const op = Number.isFinite(rawOp) ? Math.max(0, Math.min(1, rawOp)) : 1;
        if (curStyle.display === 'none' || curStyle.visibility === 'hidden' || op <= 0) return null;
        const bg = parseColor(curStyle.backgroundColor);
        layers.push({ bg, op });
        cur = cur.parentElement;
      }
      let fgAcc = rawFg;
      let bgAcc = { r: 0, g: 0, b: 0, a: 0 };
      for (let i = 0; i < layers.length; i += 1) {
        const layer = layers[i];
        if (layer.bg && layer.bg.a > 0) {
          fgAcc = sourceOver(fgAcc, layer.bg);
          bgAcc = sourceOver(bgAcc, layer.bg);
        }
        if (layer.op < 1) {
          fgAcc = { r: fgAcc.r, g: fgAcc.g, b: fgAcc.b, a: fgAcc.a * layer.op };
          bgAcc = { r: bgAcc.r, g: bgAcc.g, b: bgAcc.b, a: bgAcc.a * layer.op };
        }
      }
      const canvasBase = isDark ? { r: 24, g: 24, b: 27, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
      return {
        fg: blendRgba(fgAcc, canvasBase),
        bg: blendRgba(bgAcc, canvasBase),
      };
    };
    void document.body.offsetHeight;
    try {
      for (const a of document.getAnimations()) {
        try { a.finish(); } catch {}
      }
    } catch {}

    const hasDirectTextNode = (el) => {
      for (const node of el.childNodes) {
        if (node.nodeType === 3 && (node.textContent ?? '').trim() !== '') return true;
      }
      return false;
    };
    const hasVisibleTextChild = (el) => {
      for (const child of el.children) {
        const cr = child.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0 && (child.textContent ?? '').trim() !== '') return true;
      }
      return false;
    };

    const seen = new Set();
    const checked = [];
    const issues = [];
    const upstreamTagTelemetry = [];
    const unparsed = [];

    const inspectElement = (el, selectorLabel) => {
      if (seen.has(el)) return;
      seen.add(el);
      if (el.closest('svg, [hidden], [inert], button:disabled, [aria-disabled="true"]') !== null) return;
      const ariaHiddenHost = el.closest('[aria-hidden="true"]');
      if (ariaHiddenHost !== null) {
        const ahCls = typeof ariaHiddenHost.className === 'string' ? ariaHiddenHost.className : '';
        const isCompanyBadge = /(?:^|[\\s_])wk-(?:hq-tab-badge|role-badge|role-chip-mini|huddle-elapsed)/.test(ahCls)
          || (typeof ariaHiddenHost.hasAttribute === 'function' && (
            ariaHiddenHost.hasAttribute('data-hq-pending-badge')
            || ariaHiddenHost.hasAttribute('data-wk-role')
            || ariaHiddenHost.hasAttribute('data-huddle-elapsed')
          ));
        const ancestorAlsoAriaHidden = ariaHiddenHost.parentElement !== null
          && typeof ariaHiddenHost.parentElement.closest === 'function'
          && ariaHiddenHost.parentElement.closest('[aria-hidden="true"]') !== null;
        if (!isCompanyBadge || ancestorAlsoAriaHidden) return;
      }
      const rect = el.getBoundingClientRect();
      const text = (el.textContent ?? '').trim();
      if (rect.width <= 0 || rect.height <= 0 || text === '') return;
      if (!hasDirectTextNode(el) && hasVisibleTextChild(el)) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) return;
      const rawFg = parseColor(cs.color);
      if (!rawFg) {
        unparsed.push({ selector: selectorLabel, color: cs.color, text: text.slice(0, 32) });
        return;
      }
      if (rawFg.a === 0) return;
      const composited = compositeForegroundAndBackground(el, rawFg);
      if (composited === null) return;
      const { fg, bg } = composited;
      const c = Number(contrastRatio(fg, bg).toFixed(2));
      const upstreamEl = el.closest('[data-tone], [data-ref-chip], [data-disclosure-row]');
      if (upstreamEl !== null) {
        const tone = upstreamEl.getAttribute('data-tone')
          ?? (upstreamEl.hasAttribute('data-ref-chip') ? \`ref-chip:\${upstreamEl.getAttribute('data-ref-chip') ?? ''}\` : 'disclosure-row');
        const elCls = typeof el.className === 'string' ? el.className : '';
        const upCls = typeof upstreamEl.className === 'string' ? upstreamEl.className : '';
        const companyScopeSel = '[data-company-hq], [data-company-hub], [data-company-tab], [data-company-resource], [data-company-turn-tail], [data-company-huddle-ribbon], [data-company-guide], [data-company-header-attention], [data-company-footer-action], [data-company-commandview], [data-company-signoff-tool], [data-company-signoff-composer], [data-company-board-decision], [data-company-toast], [data-delegation-capsule], [data-team-tier="focus"], [class*="wk-"]';
        const companyAncestorTone = typeof upstreamEl.hasAttribute === 'function'
          && upstreamEl.hasAttribute('data-tone')
          && upstreamEl.parentElement !== null
          && typeof upstreamEl.parentElement.closest === 'function'
          && upstreamEl.parentElement.closest(companyScopeSel) !== null;
        const companyStyled = /(?:^|[\\s_])wk-/.test(elCls) || /(?:^|[\\s_])wk-/.test(upCls) || companyAncestorTone;
        if (!companyStyled) {
          if (c < minRatio) {
            upstreamTagTelemetry.push({
              tone,
              theme: themeName,
              contrast: c,
              fg: cs.color,
              bg: \`rgb(\${Math.round(bg.r)}, \${Math.round(bg.g)}, \${Math.round(bg.b)})\`,
              text: text.slice(0, 32),
            });
          }
          return;
        }
      }
      checked.push({ selector: selectorLabel, contrast: c, text: text.slice(0, 32) });
      if (c < minRatio) {
        issues.push({
          selector: selectorLabel,
          className: typeof el.className === 'string' ? el.className : '',
          theme: themeName,
          contrast: c,
          fg: cs.color,
          bg: \`rgb(\${Math.round(bg.r)}, \${Math.round(bg.g)}, \${Math.round(bg.b)})\`,
          text: text.slice(0, 32),
        });
      }
    };

    for (const sel of rootSelectors) {
      for (const root of document.querySelectorAll(sel)) {
        inspectElement(root, sel);
        for (const desc of root.querySelectorAll('*')) {
          inspectElement(desc, sel);
        }
      }
    }
    return { checkedCount: checked.length, issues, upstreamTagTelemetry, unparsed };
  })()`
  assertNoTranspilerHelpers(script, 'buildContrastAuditScript')
  return script
}

/**
 * 构造在页面里常驻的 onboarding 自动关闭脚本（BUG-638，配 `page.addInitScript`）。
 *
 * 为什么需要：无凭据/隔离盘实例的 onboarding 是**客户端事件触发的晚弹**（新建会话、无凭据动作），
 * `openExplorationSession` 原本只在开页时关一次，晚弹的遮罩此后会一直盖住页面——所有探索脚本的点击
 * 都落在遮罩上且**不报错**（最隐蔽的一类失焦）。本脚本装 `MutationObserver`，出现匹配
 * `ONBOARDING_DIALOG_RE` 的对话框就点关闭控件、没有关闭控件则派发 Escape，并把次数记到
 * `window.__dshOnboardingAutoDismissed` 供探针断言。
 * @returns 可在页面上下文执行的 IIFE 源码。
 */
export function buildOnboardingAutoDismissScript(): string {
  return `(() => {
    if (window.__dshOnboardingAutoDismissInstalled === true) return;
    window.__dshOnboardingAutoDismissInstalled = true;
    window.__dshOnboardingAutoDismissed = 0;
    const dialogRe = new RegExp(${JSON.stringify(ONBOARDING_DIALOG_RE.source)}, 'i');
    const dismiss = () => {
      const dialogs = [...document.querySelectorAll('[role="dialog"]')];
      for (const dlg of dialogs) {
        const text = dlg instanceof HTMLElement ? dlg.innerText : dlg.textContent || '';
        if (!dialogRe.test(text)) continue;
        const buttons = [...dlg.querySelectorAll('button')];
        const close = dlg.querySelector('button[aria-label*="Close"],button[aria-label*="关闭"]')
          ?? buttons.find(b => /^(Skip|Later|稍后|跳过|Close|关闭|×)$/i.test((b.textContent || '').trim()))
          ?? buttons.find(b => (b.textContent || '').trim() === '' && b.querySelector('svg') !== null);
        if (close instanceof HTMLElement) {
          close.click();
        } else {
          const event = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
          ;(document.activeElement instanceof HTMLElement ? document.activeElement : document.body).dispatchEvent(event);
          document.dispatchEvent(event);
        }
        window.__dshOnboardingAutoDismissed += 1;
        return true;
      }
      return false;
    };
    const attach = () => {
      if (document.documentElement === null) return false;
      const observer = new MutationObserver(() => { dismiss(); });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      return true;
    };
    dismiss();
    if (!attach()) {
      // addInitScript 在 documentElement 尚未创建时执行；等 DOM 就绪再挂观察者。
      const onReady = () => { attach(); dismiss(); };
      document.addEventListener('DOMContentLoaded', onReady, { once: true });
    }
    // 晚弹可能发生在任意交互之后（新建会话/无凭据动作）；定时补扫比长观察者更抗 portal 重挂。
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      dismiss();
      if (ticks >= 120) clearInterval(timer);
    }, 700);
    setTimeout(() => { dismiss(); }, 400);
    setTimeout(() => { dismiss(); }, 1200);
    setTimeout(() => { dismiss(); }, 2500);
  })()`
}

/**
 * 合并 EN 清洁度要检查的「视图文本」（BUG-655）。
 *
 * 为什么需要合并：`--audit-layout` 会把 HQ 四空间抓进 `verdict.hqTabTexts`，种盘子检查又会实测抓一遍
 * （`seededEnHqTexts`，BUG-641）。两份同名条目直接拼数组会把同一个视图算两次——日志里的「N 个页签/HQ 视图」
 * 因此虚高（三档组合档实测打印 10，唯一视图只有 6）。这里按 `HQ:<space>` / 页签标题去重，后到的一份覆盖前一份。
 * @param tabTexts - 页签正文（`--texts` 抓取）。
 * @param hqTabTexts - 布局审计抓的 HQ 四空间。
 * @param seededHqTexts - 种盘子检查实测抓的 HQ 四空间（可选）。
 * @returns 去重后的 `[标题, 文本]` 列表，顺序保持首次出现。
 */
export function mergeEnViews(
  tabTexts: Readonly<Record<string, unknown>> | undefined,
  hqTabTexts: Readonly<Record<string, unknown>> | undefined,
  seededHqTexts: Readonly<Record<string, unknown>> | undefined,
): Array<[string, unknown]> {
  const merged = new Map<string, unknown>()
  for (const [title, text] of Object.entries(tabTexts ?? {})) {
    if (title === '(attached)') continue
    merged.set(title, text)
  }
  for (const [title, text] of Object.entries(hqTabTexts ?? {})) merged.set(`HQ:${title}`, text)
  for (const [title, text] of Object.entries(seededHqTexts ?? {})) merged.set(`HQ:${title}`, text)
  return [...merged.entries()]
}

/**
 * 构造在真浏览器上下文内执行的横向溢出检查 IIFE 源码。
 * @param {{ readonly tolerancePx?: number }} [options]
 * @returns {string}
 */
export function buildOverflowAuditScript({ tolerancePx = 2 }: { readonly tolerancePx?: number } = {}): string {
  return `(() => {
    const tol = ${tolerancePx};
    const viewportWidth = window.innerWidth;
    const docScrollWidth = document.documentElement.scrollWidth;
    const docOverflowPx = Math.max(0, docScrollWidth - viewportWidth);
    const clippedElements = [];
    const selectors = '[class*="wk-"], [data-company-turn-tail], [data-company-huddle-ribbon], [data-company-guide], [data-company-board-decision], [class*="wk-preset-header-label"]';
    for (const el of document.querySelectorAll(selectors)) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (r.right > viewportWidth + tol || r.left < -tol) {
        clippedElements.push({
          className: typeof el.className === 'string' ? el.className : '',
          left: Math.round(r.left),
          right: Math.round(r.right),
          viewportWidth,
        });
      }
    }
    return { docOverflowPx, viewportWidth, docScrollWidth, clippedElements };
  })()`
}

/** 默认纳入纵向可滚动契约检查的公司面板选择器（防 DSH 右栏/Modal `.tabBody { overflow: hidden }` 硬裁切，`BUG-611`）。 */
export const DEFAULT_VERTICAL_SCROLL_SELECTORS = [
  '[class*="wk-resource-pane"]',
  '[class*="wk-guide-hub"]',
  '[class*="wk-hub-body"]',
  '[class*="wk-hq-body"]',
  "[role='dialog'][class*='wk-coaching-modal'] [class*='wk-coaching-modal-content']",
  '[class*="wk-signoff-body"]',
]

/**
 * 构造在真浏览器上下文内执行的纵向滚动陷阱与 `flex-end` 顶裁扫描 IIFE（`BUG-611` / `BUG-613`）。
 * 真实尝试改写 `scrollTop` 并回读验证非只读假滚，测量结束后立即恢复原 `scrollTop`。
 * @param {{ readonly containerSelectors?: readonly string[]; readonly minOverflowPx?: number }} [options]
 * @returns {string}
 */
export function buildVerticalScrollTrapAuditScript({
  containerSelectors = DEFAULT_VERTICAL_SCROLL_SELECTORS,
  minOverflowPx = 24,
}: {
  readonly containerSelectors?: readonly string[]
  readonly minOverflowPx?: number
} = {}): string {
  return `(() => {
    const containerSelectors = ${JSON.stringify(containerSelectors)};
    const minOverflowPx = ${minOverflowPx};
    const traps = [];
    const seen = new Set();
    let checkedCount = 0;
    let scrollableVerifiedCount = 0;

    const inspectPane = (el, selector) => {
      if (!(el instanceof HTMLElement) || seen.has(el)) return;
      seen.add(el);
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      checkedCount += 1;

      const overflowPx = el.scrollHeight - el.clientHeight;
      if (overflowPx > minOverflowPx) {
        const oy = cs.overflowY;
        const allowsScroll = oy === 'auto' || oy === 'scroll';
        const prevTop = el.scrollTop;
        let moved = prevTop > 0;
        if (!moved) {
          el.scrollTop = Math.min(40, overflowPx);
          moved = el.scrollTop > 0;
          el.scrollTop = prevTop;
        }
        if (!allowsScroll || !moved) {
          traps.push({
            kind: 'unscrollable-overflow',
            selector,
            className: typeof el.className === 'string' ? el.className : '',
            overflowY: oy,
            scrollHeight: Math.round(el.scrollHeight),
            clientHeight: Math.round(el.clientHeight),
            overflowPx: Math.round(overflowPx),
          });
        } else {
          scrollableVerifiedCount += 1;
        }
      }

      if (cs.display.includes('flex') && cs.flexDirection === 'column' && cs.justifyContent === 'flex-end' && overflowPx > 2 && el.scrollTop === 0) {
        const firstChild = el.firstElementChild;
        if (firstChild instanceof HTMLElement) {
          const cr = firstChild.getBoundingClientRect();
          if (cr.top < r.top - 2) {
            traps.push({
              kind: 'flex-end-top-clip',
              selector,
              className: typeof el.className === 'string' ? el.className : '',
              topClipPx: Math.round(r.top - cr.top),
            });
          }
        }
      }
    };

    for (const sel of containerSelectors) {
      for (const el of document.querySelectorAll(sel)) inspectPane(el, sel);
    }
    for (const scroller of document.querySelectorAll('[class*="wk-hq-cultivation-chat"] [data-conversation-scroll]')) {
      inspectPane(scroller, '[class*="wk-hq-cultivation-chat"] [data-conversation-scroll]');
    }
    return { checkedCount, scrollableVerifiedCount, traps };
  })()`
}

/**
 * 构造在真浏览器上下文内执行的交互控件容器裁剪与视口压扁扫查 IIFE（`BUG-589/590/591/614/615`）。
 * @param {{ readonly tolerancePx?: number; readonly checkHitTarget?: boolean }} [options]
 * @returns {string}
 */
export function buildContainerClipAuditScript({
  tolerancePx = 2,
  checkHitTarget = false,
}: {
  readonly tolerancePx?: number
  readonly checkHitTarget?: boolean
} = {}): string {
  return `(() => {
    const tol = ${tolerancePx};
    const checkHitTarget = ${JSON.stringify(checkHitTarget)};
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    try {
      for (const a of document.getAnimations()) {
        try { a.finish(); } catch {}
      }
    } catch {}
    void document.body.offsetHeight;
    const selector = '[class*="wk-"] button, [class*="wk-"] a, [class*="wk-"] input, [class*="wk-"] [role="tab"], [class*="wk-preset-header-label"], [class*="wk-signoff-actions"] button, [class*="wk-turn-tail-actions"] button';
    const clipped = [];
    let checkedCount = 0;

    const isAncestorCollapsedOrHidden = (el) => {
      if (el.closest('[hidden], [aria-hidden="true"], [inert]') !== null) return true;
      const rightSess = el.closest('[data-sidebar-right-session]');
      if (rightSess !== null && el.closest('[data-sidebar-right-open]') === null) return true;
      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const cs = getComputedStyle(cur);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return true;
        if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && cur.getBoundingClientRect().width <= 1) return true;
        cur = cur.parentElement;
      }
      return false;
    };

    const findHorizontalClipAncestor = (el) => {
      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const cs = getComputedStyle(cur);
        const ox = cs.overflowX;
        if (ox === 'hidden' || ox === 'clip') return cur;
        if (ox === 'auto' || ox === 'scroll') return null;
        cur = cur.parentElement;
      }
      return null;
    };

    for (const el of document.querySelectorAll(selector)) {
      if (!(el instanceof HTMLElement)) continue;
      if (isAncestorCollapsedOrHidden(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (r.bottom < 0 || r.top > vh) continue;
      checkedCount += 1;

      const label = (el.textContent ?? el.getAttribute('aria-label') ?? '').trim().slice(0, 40);
      if (el.tagName === 'BUTTON' && label.length >= 2 && r.width < 12) {
        clipped.push({ reason: 'crushed-width', label, width: Math.round(r.width), height: Math.round(r.height) });
        continue;
      }
      if (r.left < -tol || r.right > vw + tol) {
        clipped.push({ reason: 'viewport-clip', label, left: Math.round(r.left), right: Math.round(r.right), viewportWidth: vw });
        continue;
      }
      const clipParent = findHorizontalClipAncestor(el);
      if (clipParent !== null) {
        const pr = clipParent.getBoundingClientRect();
        if (pr.width > 0 && (r.left < pr.left - tol || r.right > pr.right + tol)) {
          clipped.push({
            reason: 'ancestor-clip',
            label,
            left: Math.round(r.left),
            right: Math.round(r.right),
            ancestorLeft: Math.round(pr.left),
            ancestorRight: Math.round(pr.right),
          });
          continue;
        }
      }
      if (checkHitTarget && r.left >= 0 && r.right <= vw && r.top >= 0 && r.bottom <= vh && el.tagName === 'BUTTON' && !el.hasAttribute('disabled')) {
        const cx = Math.round(r.left + r.width / 2);
        const cy = Math.round(r.top + r.height / 2);
        const hit = document.elementFromPoint(cx, cy);
        if (hit !== null && hit !== el && !el.contains(hit) && !hit.contains(el)) {
          clipped.push({ reason: 'hit-obscured', label, hitTag: hit.tagName, hitClass: typeof hit.className === 'string' ? hit.className.slice(0, 60) : '' });
        }
      }
    }
    return { checkedCount, clipped };
  })()`
}

/**
 * 构造无 32-bit 定时器回绕风险的浏览器单调 `Date` 时钟固定脚本（借 `vendor/dsh/apps/web/tests/support.ts` `pinBrowserClock` 模式）。
 * @param {number} epochMs
 * @returns {string}
 */
export function buildPinBrowserClockInitScript(epochMs: number): string {
  if (!Number.isFinite(epochMs)) {
    throw new Error(`pinBrowserClock: requires finite epochMs, received ${epochMs}`)
  }
  return `(() => {
    const targetMs = ${String(Math.trunc(epochMs))};
    const NativeDate = globalThis.Date;
    if (!NativeDate || NativeDate.__dshPinnedClock === true) return;
    const offset = targetMs - NativeDate.now();
    const now = () => NativeDate.now() + offset;
    const PinnedDate = new Proxy(NativeDate, {
      construct: (target, args, newTarget) => Reflect.construct(target, args.length === 0 ? [now()] : args, newTarget),
      apply: () => new NativeDate(now()).toString(),
      get: (target, property, receiver) => {
        if (property === 'now') return now;
        if (property === '__dshPinnedClock') return true;
        return Reflect.get(target, property, receiver);
      },
    });
    globalThis.Date = PinnedDate;
  })()`
}

export interface RpcBudgetCall {
  readonly method?: string
  readonly endpoint?: string
  readonly url?: string
}

export interface RpcBudgetConfig {
  readonly maxTotal?: number
  readonly maxPerEndpoint?: Readonly<Record<string, number>> & { readonly default?: number }
}

export interface RpcBudgetResult {
  readonly ok: boolean
  readonly total: number
  readonly byEndpoint: Readonly<Record<string, number>>
  readonly violations: readonly string[]
  readonly sequence: readonly string[]
}

/**
 * 纯无副作用 RPC 预算评估器（借 `vendor/dsh/apps/web/tests/startup-rpc-budget.e2e.ts` 思路）。
 */
export function evaluateRpcBudget(calls: readonly RpcBudgetCall[], budget: RpcBudgetConfig = {}): RpcBudgetResult {
  const byEndpoint: Record<string, number> = {}
  const sequence: string[] = []
  for (const call of calls) {
    const endpoint = call.endpoint ?? call.url ?? ''
    if (endpoint === '') continue
    byEndpoint[endpoint] = (byEndpoint[endpoint] ?? 0) + 1
    sequence.push(endpoint)
  }
  const total = sequence.length
  const violations: string[] = []
  if (typeof budget.maxTotal === 'number' && total > budget.maxTotal) {
    violations.push(`total RPC calls ${String(total)} > budget ${String(budget.maxTotal)}`)
  }
  const perEndpoint = budget.maxPerEndpoint ?? {}
  const defaultCap = typeof perEndpoint.default === 'number' ? perEndpoint.default : undefined
  for (const [endpoint, count] of Object.entries(byEndpoint)) {
    const cap = typeof perEndpoint[endpoint] === 'number' ? perEndpoint[endpoint] : defaultCap
    if (typeof cap === 'number' && count > cap) {
      violations.push(`${endpoint}: ${String(count)} calls > budget ${String(cap)}`)
    }
  }
  return {
    ok: violations.length === 0,
    total,
    byEndpoint: { ...byEndpoint },
    violations,
    sequence,
  }
}
