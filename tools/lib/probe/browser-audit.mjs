/**
 * 纯无副作用的浏览器视觉对比度、布局溢出、绊线过滤与活实例状态解析库（tools/lib/probe/）。
 *
 * 为什么单独收进 `tools/lib/probe/`：
 * 1) 供 `probes/browser-visual/cdp-probe.mjs`（`--audit-layout`）与 `tools/drivers/explore-session.mjs`
 *    共享唯一权威实现，消灭多份手写 WCAG 公式与选择器清单漂移；
 * 2) 不依赖 Playwright 或 `node:child_process`，可被 `tests/tools/browser-audit.spec.ts` 秒级单测（`layering.spec.ts` 绿灯）。
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readHomeInstanceLedgers, windowStatePath } from '../core/dev-instance.mjs'

/** 公司插件前端可读根元素与 Markdown 预览容器选择器闭集（覆盖泛化 `.wk-*` 与专用属性）。 */
export const COMPANY_CONTRAST_ROOT_SELECTORS = [
  '[class*="wk-"]',
  '.wk-resource-preview',
  '.wk-hover-preview',
  '[data-company-turn-tail]',
  '[data-company-huddle-ribbon]',
  '[data-company-guide]',
  '[data-company-board-decision]',
  '[data-company-role-chip]',
  '[data-company-req-chip]',
  '[data-company-preset-seat]',
]

/** DSH 0.2.2 Web 运行态控制台绊线正交规则（含 Loader slot entry crashed）。 */
export const WIRE_RESYNC_TRIPWIRE_RE = /web boot:\s*warning|slot entry crashed|connection lost|gap repair|discontinuous/i

/** DSH 0.2.2 新手/登录/预览引导遮罩匹配规则。 */
export const ONBOARDING_DIALOG_RE = /Get started|开始使用|Add API Key|Sign in|Later|稍后/i

/** 已知预期无危害 HTTP 探测路径（如 headless Chrome 下 `/open-in-app/apps`）。 */
export const DEFAULT_IGNORED_HTTP_PATTERNS = [/\/open-in-app\/apps(?:\?|$)/]

/**
 * 解析 CSS 颜色字符串为 RGBA 0..255 + 0..1 通道对象；无法识别返回 null。
 * @param {string | undefined | null} raw
 * @returns {{ readonly r: number; readonly g: number; readonly b: number; readonly a: number } | null}
 */
export function parseCssColor(raw) {
  const str = String(raw ?? '').trim()
  if (str === '' || str === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  const rgb = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d+(?:\.\d+)?%?))?\s*\)$/i.exec(str)
  if (rgb) {
    const aRaw = rgb[4]
    const a = aRaw === undefined ? 1 : aRaw.endsWith('%') ? Number(aRaw.slice(0, -1)) / 100 : Number(aRaw)
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a }
  }
  const srgb = /^color\(\s*srgb\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?%?))?\s*\)$/i.exec(str)
  if (srgb) {
    const clamp255 = v => Math.max(0, Math.min(255, Number(v) * 255))
    const aRaw = srgb[4]
    const a = aRaw === undefined ? 1 : aRaw.endsWith('%') ? Number(aRaw.slice(0, -1)) / 100 : Number(aRaw)
    return { r: clamp255(srgb[1]), g: clamp255(srgb[2]), b: clamp255(srgb[3]), a }
  }
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(str)
  if (hex) {
    const digits = hex[1]
    if (digits.length === 3 || digits.length === 4) {
      const r = Number.parseInt(digits[0] + digits[0], 16)
      const g = Number.parseInt(digits[1] + digits[1], 16)
      const b = Number.parseInt(digits[2] + digits[2], 16)
      const a = digits.length === 4 ? Number.parseInt(digits[3] + digits[3], 16) / 255 : 1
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
 * @param {{ readonly r: number; readonly g: number; readonly b: number; readonly a: number }} fg
 * @param {{ readonly r: number; readonly g: number; readonly b: number; readonly a: number }} bg
 * @returns {{ readonly r: number; readonly g: number; readonly b: number; readonly a: number }}
 */
export function blendRgba(fg, bg) {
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
 * @param {{ readonly r: number; readonly g: number; readonly b: number }} color
 * @returns {number}
 */
export function relativeLuminance({ r, g, b }) {
  const linearize = (channel) => {
    const s = channel / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

/**
 * 计算两色间的 WCAG 2.1 对比度（1..21）。
 * @param {{ readonly r: number; readonly g: number; readonly b: number }} c1
 * @param {{ readonly r: number; readonly g: number; readonly b: number }} c2
 * @returns {number}
 */
export function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1)
  const l2 = relativeLuminance(c2)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

/**
 * 判断 HTTP URL 是否在已知无害忽略白名单中。
 * @param {string} url
 * @param {readonly RegExp[]} [extraPatterns]
 * @returns {boolean}
 */
export function shouldIgnoreTripwireHttpUrl(url, extraPatterns = []) {
  return DEFAULT_IGNORED_HTTP_PATTERNS.some(re => re.test(url)) || extraPatterns.some(re => re.test(url))
}

/**
 * 读取 `<DSH_HOME>/tmp/window/last.json`（若缺失则回落 `tmp/dev-instances/*.json`），返回活实例记录或 undefined。
 * @param {string} dshHome
 * @returns {{ readonly source: string; readonly home: string; readonly url: string; readonly pid?: number; readonly dshPid?: number; readonly startedAt?: string } | undefined}
 */
export function readLiveWindowState(dshHome) {
  if (typeof dshHome !== 'string' || dshHome.trim() === '') return undefined
  const absHome = resolve(dshHome)
  const lastFile = windowStatePath(absHome)
  if (existsSync(lastFile)) {
    try {
      const parsed = JSON.parse(readFileSync(lastFile, 'utf8'))
      if (parsed && typeof parsed === 'object' && typeof parsed.url === 'string' && /^https?:\/\//i.test(parsed.url)) {
        return {
          source: 'tmp/window/last.json',
          home: absHome,
          url: parsed.url,
          ...(typeof parsed.pid === 'number' ? { pid: parsed.pid } : {}),
          ...(typeof parsed.dshPid === 'number' ? { dshPid: parsed.dshPid } : {}),
          ...(typeof parsed.startedAt === 'string' ? { startedAt: parsed.startedAt } : {}),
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
        source: String(entry.source),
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
 * @param {{ readonly themeName?: 'light' | 'dark'; readonly rootSelectors?: readonly string[]; readonly minRatio?: number }} [options]
 * @returns {string}
 */
export function buildContrastAuditScript({
  themeName = 'light',
  rootSelectors = COMPANY_CONTRAST_ROOT_SELECTORS,
  minRatio = 4.5,
} = {}) {
  const isDark = themeName === 'dark'
  return `(() => {
    const parseCssColor = ${parseCssColor.toString()};
    const blendRgba = ${blendRgba.toString()};
    const relativeLuminance = ${relativeLuminance.toString()};
    const contrastRatio = ${contrastRatio.toString()};
    const rootSelectors = ${JSON.stringify(rootSelectors)};
    const minRatio = ${Number(minRatio)};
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
    const effectiveBg = (el) => {
      const chain = [];
      let cur = el;
      while (cur) {
        const bg = parseColor(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0) chain.push(bg);
        cur = cur.parentElement;
      }
      let acc = isDark ? { r: 24, g: 24, b: 27, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
      for (let i = chain.length - 1; i >= 0; i -= 1) acc = blendRgba(chain[i], acc);
      return acc;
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
      if (el.closest('svg, [aria-hidden="true"], button:disabled, [aria-disabled="true"]') !== null) return;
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
      const bg = effectiveBg(el);
      const fg = rawFg.a < 1 ? blendRgba(rawFg, bg) : rawFg;
      const c = Number(contrastRatio(fg, bg).toFixed(2));
      const upstreamEl = el.closest('[data-tone], [data-ref-chip], [data-disclosure-row]');
      if (upstreamEl !== null) {
        const tone = upstreamEl.getAttribute('data-tone')
          ?? (upstreamEl.hasAttribute('data-ref-chip') ? \`ref-chip:\${upstreamEl.getAttribute('data-ref-chip') ?? ''}\` : 'disclosure-row');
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
}

/**
 * 构造在真浏览器上下文内执行的横向溢出检查 IIFE 源码。
 * @param {{ readonly tolerancePx?: number }} [options]
 * @returns {string}
 */
export function buildOverflowAuditScript({ tolerancePx = 2 } = {}) {
  return `(() => {
    const tol = ${Number(tolerancePx)};
    const viewportWidth = window.innerWidth;
    const docScrollWidth = document.documentElement.scrollWidth;
    const docOverflowPx = Math.max(0, docScrollWidth - viewportWidth);
    const clippedElements = [];
    const selectors = '[class*="wk-"], [data-company-turn-tail], [data-company-huddle-ribbon], [data-company-guide], [data-company-board-decision], .wk-preset-header-label';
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
