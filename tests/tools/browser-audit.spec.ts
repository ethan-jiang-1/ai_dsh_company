/**
 * Keyless unit spec for pure browser exploration & contrast audit helpers (`tools/lib/probe/browser-audit.ts`).
 *
 * Proves:
 * 1. WCAG contrast math (`parseCssColor`, `blendRgba`, `contrastRatio`) accurately classifies passing (>= 4.5)
 *    vs failing (< 4.5, e.g. Light `--dsw-alias-label-tertiary` `#81858c` on `#ffffff` = 3.71:1) colors across
 *    rgb/rgba/color(srgb)/hex notations.
 * 2. `COMPANY_CONTRAST_ROOT_SELECTORS` covers general `.wk-*` roots plus Markdown preview & data-company widgets.
 * 3. `buildContrastAuditScript` and `buildOverflowAuditScript` produce syntactically valid self-contained IIFEs.
 * 4. `readLiveWindowState` safely reads valid `<DSH_HOME>/tmp/window/last.json`, falls back cleanly when missing
 *    or malformed, and ignores invalid non-HTTP URLs.
 *
 * Does NOT prove: live Chromium DOM layout or browser driver launch (covered by `explore-session.mjs` & `ui-scene.entry.mjs`).
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import {
  assertNoTranspilerHelpers,
  blendRgba,
  buildOnboardingAutoDismissScript,
  mergeEnViews,
  buildContainerClipAuditScript,
  buildContrastAuditScript,
  buildOverflowAuditScript,
  buildPinBrowserClockInitScript,
  buildVerticalScrollTrapAuditScript,
  COMPANY_CONTRAST_ROOT_SELECTORS,
  contrastRatio,
  evaluateRpcBudget,
  parseCssColor,
  readLiveWindowState,
  shouldIgnoreTripwireHttpUrl,
  WIRE_RESYNC_TRIPWIRE_RE,
} from '../../tools/lib/probe/browser-audit.ts'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('pure browser audit & exploration helpers (tools/lib/probe/browser-audit.ts)', () => {
  it('parses rgb/rgba/color(srgb)/hex colors and flags 3.71:1 tertiary gray on white as below WCAG AA 4.5:1', () => {
    const tertiary = parseCssColor('rgb(129, 133, 140)')
    const white = parseCssColor('#ffffff')
    expect(tertiary).toEqual({ r: 129, g: 133, b: 140, a: 1 })
    expect(white).toEqual({ r: 255, g: 255, b: 255, a: 1 })
    const tertiaryRatio = Number(contrastRatio(tertiary!, white!).toFixed(2))
    expect(tertiaryRatio).toBeCloseTo(3.71, 2)
    expect(tertiaryRatio).toBeLessThan(4.5)

    const srgbPrimary = parseCssColor('color(srgb 0.1 0.1 0.12 / 1)')
    expect(srgbPrimary).not.toBeNull()
    expect(contrastRatio(srgbPrimary!, white!)).toBeGreaterThanOrEqual(4.5)

    const semiBlack = parseCssColor('rgba(0, 0, 0, 0.65)')
    expect(semiBlack).toEqual({ r: 0, g: 0, b: 0, a: 0.65 })
    const blended = blendRgba(semiBlack!, white!)
    expect(contrastRatio(blended, white!)).toBeGreaterThanOrEqual(4.5)
    expect(parseCssColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 })
    expect(parseCssColor('#0f0')).toEqual({ r: 0, g: 255, b: 0, a: 1 })
  })

  it('covers generalized .wk-* and company widget selectors and builds valid audit scripts', () => {
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).toContain('[class*="wk-"]')
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).toContain('[class*="wk-resource-preview"]')
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).toContain('[class*="wk-hover-preview"]')
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).toContain('[data-company-turn-tail]')

    const contrastSrc = buildContrastAuditScript({ themeName: 'light', minRatio: 4.5 })
    expect(() => new vm.Script(`(${contrastSrc})`)).not.toThrow()
    expect(contrastSrc).toContain('upstreamTagTelemetry')
    expect(contrastSrc).toContain('[data-ref-chip]')
    expect(contrastSrc).toContain('[data-disclosure-row]')
    expect(contrastSrc).toContain('button:disabled')
    expect(contrastSrc).toContain('[aria-disabled="true"]')
    expect(contrastSrc).toContain(JSON.stringify('[class*="wk-"]'))
    expect(contrastSrc).toContain(JSON.stringify('[class*="wk-resource-preview"]'))

    const overflowSrc = buildOverflowAuditScript({ tolerancePx: 2 })
    expect(() => new vm.Script(`(${overflowSrc})`)).not.toThrow()
    expect(overflowSrc).toContain('docOverflowPx')
  })

  // 负例留证 2026-12-08：BUG-631。真树把 `parseCssColor` 的 `clamp255` 写回具名内层函数后，
  // tsx 转译出的 `__name(...)` 让 `buildContrastAuditScript` 在构建期直接抛（页面里则 ReferenceError，
  // 对比度 checkedCount=0）；还原成内联算式后本档复绿，车道 `--isolated --seeded` 同时回到 ALL PASS。
  // 负例留证 2026-12-08：BUG-638。去掉 `openExplorationSession` 里的 `addInitScript(buildOnboardingAutoDismissScript())`
  // 后，晚弹 onboarding（新建会话后）会一直在场：探索脚本点「高管班子 → 开始记录一项工作」无反应、hero 斜杠命令静默吞掉；
  // 装回后实例里 `window.__dshOnboardingAutoDismissed` ≥ 1 且 `[role="dialog"]` 归零。
  it('BUG-638：onboarding 自动关闭脚本装得上、躲得开 init 时序、且不含转译器 helper', () => {
    const src = buildOnboardingAutoDismissScript()
    // 判定与关闭手段都在页面里（含 DOMContentLoaded 兜底与定时补扫，覆盖晚弹）
    expect(src).toContain('DOMContentLoaded')
    expect(src).toContain('MutationObserver')
    expect(src).toContain('setInterval')
    expect(src).toContain('Escape')
    expect(src).toContain('__dshOnboardingAutoDismissed')
    // 与对比度脚本同一套 fail-loud 判据：不许带 __name 等转译器 helper
    expect(() => { assertNoTranspilerHelpers(src, 'buildOnboardingAutoDismissScript') }).not.toThrow()
  })

  it('BUG-631：序列化脚本的转译器 helper 在构建期 fail-loud（`__name` 会让对比度守卫在页面里 ReferenceError）', () => {
    // `buildContrastAuditScript` 用 `fn.toString()` 把纯函数源码嵌进页面 IIFE，而 `.toString()` 拿到的是
    // **转译后**源码：tsx/esbuild `keepNames` 会给具名内层函数包 `__name(...)`，页面没有该 helper
    // ⇒ 整段脚本 ReferenceError ⇒ `checkedCount=0`，亮/暗对比度守卫从"断言"退化成"永远无检查"。
    // 注意：**vitest 下复现不出**该 helper（vite transform 不注入），所以判据落在构建期的运行时守卫上。
    expect(() => { assertNoTranspilerHelpers('const f = __name(x => x, "x")', 'probe') }).toThrow(/__name/)
    expect(() => { assertNoTranspilerHelpers('const f = __publicField(o, "k")', 'probe') }).toThrow()
    expect(() => { assertNoTranspilerHelpers('const ok = (x) => x + 1', 'probe') }).not.toThrow()

    // 五个构建器自带守卫后仍必须产出干净脚本（构建期不抛 = 页面不需要任何转译器 helper）。
    for (const [name, src] of Object.entries({
      contrast: buildContrastAuditScript({}),
      overflow: buildOverflowAuditScript({}),
      scrollTrap: buildVerticalScrollTrapAuditScript({}),
      containerClip: buildContainerClipAuditScript({}),
      pinClock: buildPinBrowserClockInitScript(0),
    })) {
      expect(src, `${name} script leaked a transpiler helper`).not.toMatch(/\b__(?:name|publicField|pow|spreadValues|toESM|toCommonJS)\b/)
    }
  })

  it('reads live window state safely from DSH_HOME and rejects corrupt or non-HTTP records', () => {
    const home = mkdtempSync(join(tmpdir(), 'dsh-browser-audit-'))
    tempDirs.push(home)

    expect(readLiveWindowState(home)).toBeUndefined()

    const winDir = join(home, 'tmp', 'window')
    mkdirSync(winDir, { recursive: true })
    const lastJson = join(winDir, 'last.json')

    writeFileSync(lastJson, '{corrupt-json', 'utf8')
    expect(readLiveWindowState(home)).toBeUndefined()

    writeFileSync(lastJson, JSON.stringify({ url: 'file:///tmp/bad.html', pid: 123 }), 'utf8')
    expect(readLiveWindowState(home)).toBeUndefined()

    writeFileSync(lastJson, JSON.stringify({
      url: 'http://127.0.0.1:61979/?token=secret-tok',
      pid: 999,
      dshPid: 1000,
      startedAt: '2026-12-07T03:00:00Z',
    }), 'utf8')
    expect(readLiveWindowState(home)).toEqual({
      source: 'tmp/window/last.json',
      home,
      url: 'http://127.0.0.1:61979/?token=secret-tok',
      pid: 999,
      dshPid: 1000,
      startedAt: '2026-12-07T03:00:00Z',
    })
  })

  it('filters benign expected 404 probes while preserving unexpected HTTP >= 400 failures', () => {
    expect(shouldIgnoreTripwireHttpUrl('http://127.0.0.1:5000/open-in-app/apps')).toBe(true)
    expect(shouldIgnoreTripwireHttpUrl('http://127.0.0.1:5000/api/company/missing')).toBe(false)
    expect(shouldIgnoreTripwireHttpUrl('http://127.0.0.1:5000/custom/ignore', [/\/custom\/ignore/])).toBe(true)
  })

  it('builds scroll-trap / container-clip / pinned-clock scripts and enforces company-styled [data-tone] + RPC budget', () => {
    expect(WIRE_RESYNC_TRIPWIRE_RE.test('slot entry crashed during mount')).toBe(true)
    expect(WIRE_RESYNC_TRIPWIRE_RE.test('web boot: warning delayed')).toBe(true)

    const contrastSrc = buildContrastAuditScript({ themeName: 'dark', minRatio: 4.5 })
    expect(contrastSrc).toContain('companyStyled')
    expect(contrastSrc).toContain('/(?:^|[\\s_])wk-/')
    const makeEl = (cls: string, tone: string, fg: string) => ({
      className: cls,
      textContent: 'Sample Text',
      innerText: 'Sample Text',
      childNodes: [{ nodeType: 3, textContent: 'Sample Text' }],
      children: [],
      parentElement: null,
      getBoundingClientRect: () => ({ width: 80, height: 20 }),
      getAttribute: (name: string) => (name === 'data-tone' ? tone : null),
      hasAttribute: (name: string) => name === 'data-tone',
      closest: (sel: string) => (sel.includes('[data-tone]') ? makeSelf : null),
      querySelectorAll: () => [],
      _fg: fg,
    } as Record<string, unknown>)
    const companyEl = makeEl('a1b2c3_wk-session-pulse-tag-outline', 'warn', 'rgb(180, 180, 180)')
    const makeSelf = companyEl
    const upstreamEl: Record<string, unknown> = {
      className: 'dsh_tag_raw',
      textContent: 'Upstream Text',
      innerText: 'Upstream Text',
      childNodes: [{ nodeType: 3, textContent: 'Upstream Text' }],
      children: [],
      parentElement: null,
      getBoundingClientRect: () => ({ width: 80, height: 20 }),
      getAttribute: (name: string) => (name === 'data-tone' ? 'info' : null),
      hasAttribute: (name: string) => name === 'data-tone',
      querySelectorAll: () => [],
      _fg: 'rgb(180, 180, 180)',
    }
    upstreamEl.closest = (sel: string) => (sel.includes('[data-tone]') ? upstreamEl : null)
    const auditResult = vm.runInNewContext(`(${contrastSrc})`, {
      Element: Object,
      window: {},
      document: {
        body: { _bg: 'rgb(255, 255, 255)' },
        documentElement: { _bg: 'rgb(255, 255, 255)' },
        createElement: () => ({ style: {}, getContext: () => null }),
        querySelectorAll: (sel: string) => (sel === '[class*="wk-"]' ? [companyEl, upstreamEl] : []),
      },
      getComputedStyle: (el: { _fg?: string; _bg?: string }) => ({
        display: 'inline',
        visibility: 'visible',
        opacity: '1',
        fontSize: '12px',
        fontWeight: '400',
        color: el._fg ?? 'rgb(255, 255, 255)',
        backgroundColor: el._bg ?? 'rgb(255, 255, 255)',
      }),
    }) as { issues: Array<{ className: string }>; upstreamTagTelemetry: Array<{ tone: string }> }
    expect(auditResult.issues.map(i => i.className)).toEqual(['a1b2c3_wk-session-pulse-tag-outline'])
    expect(auditResult.upstreamTagTelemetry.map(i => i.tone)).toEqual(['info'])

    const scrollSrc = buildVerticalScrollTrapAuditScript()
    expect(() => new vm.Script(`(${scrollSrc})`)).not.toThrow()
    expect(scrollSrc).toContain('unscrollable-overflow')
    expect(scrollSrc).toContain('flex-end-top-clip')

    const clipSrc = buildContainerClipAuditScript({ checkHitTarget: true })
    expect(() => new vm.Script(`(${clipSrc})`)).not.toThrow()
    expect(clipSrc).toContain('crushed-width')
    expect(clipSrc).toContain('ancestor-clip')
    expect(clipSrc).toContain('hit-obscured')

    // Negative & positive control for pinBrowserClock in isolated VM Date
    const fixedEpoch = Date.parse('2026-01-15T12:00:00Z')
    expect(() => buildPinBrowserClockInitScript(Number.NaN)).toThrow(/finite epochMs/)
    const clockScript = buildPinBrowserClockInitScript(fixedEpoch)
    const sandbox: Record<string, unknown> = { Date }
    sandbox.globalThis = sandbox
    vm.runInNewContext(clockScript, sandbox)
    const PinnedDate = sandbox.Date as DateConstructor
    const d = new PinnedDate()
    expect(d instanceof Date).toBe(true)
    expect(Math.abs(PinnedDate.now() - fixedEpoch)).toBeLessThan(1000)
    expect(PinnedDate.UTC(2026, 0, 15)).toBe(Date.UTC(2026, 0, 15))
    expect(new PinnedDate('2025-05-01T00:00:00Z').toISOString()).toBe('2025-05-01T00:00:00.000Z')

    // RPC budget positive & negative control (flags total overrun and per-endpoint overrun with sequence dump)
    const okBudget = evaluateRpcBudget(
      [{ endpoint: 'session/page' }, { endpoint: 'workspaceFiles/read' }],
      { maxTotal: 5, maxPerEndpoint: { default: 2 } },
    )
    expect(okBudget.ok).toBe(true)
    expect(okBudget.total).toBe(2)

    const badBudget = evaluateRpcBudget(
      [
        { endpoint: 'session/page' },
        { endpoint: 'workspaceFiles/read' },
        { endpoint: 'workspaceFiles/read' },
        { endpoint: 'workspaceFiles/read' },
      ],
      { maxTotal: 3, maxPerEndpoint: { default: 5, 'workspaceFiles/read': 2 } },
    )
    expect(badBudget.ok).toBe(false)
    expect(badBudget.violations).toHaveLength(2)
    expect(badBudget.sequence).toEqual(['session/page', 'workspaceFiles/read', 'workspaceFiles/read', 'workspaceFiles/read'])
  })
})

// 负例留证 2026-12-09：BUG-655。三档组合档里 `hqTabTexts`（审计抓）与 `seededEnHqTexts`（种盘子检查抓）
// 含同名四空间，直接拼数组会把同一视图算两次（日志实测打印 10，唯一视图 6）；去重后计数诚实。
describe('BUG-655：EN 清洁度视图去重', () => {
  it('BUG-655：两路 HQ 文本同名时只算一次，且后到的覆盖先到的', () => {
    const merged = mergeEnViews(
      { 'War Room': 'live desk', '(attached)': 'x' },
      { Briefing: 'from audit', 'Charter & Rules': 'audit charter' },
      { Briefing: 'from seeded', 'Executive Bench': 'seeded bench' },
    )
    const titles = merged.map(([title]) => title)
    expect(titles).toEqual(['War Room', 'HQ:Briefing', 'HQ:Charter & Rules', 'HQ:Executive Bench'])
    expect(titles.filter(title => title === 'HQ:Briefing')).toHaveLength(1)
    expect(merged.find(([title]) => title === 'HQ:Briefing')?.[1]).toBe('from seeded')
    expect(titles).not.toContain('(attached)')
    // 仅审计一路时也照常工作
    expect(mergeEnViews({ 'War Room': 'x' }, { Briefing: 'only audit' }, undefined).map(([t]) => t))
      .toEqual(['War Room', 'HQ:Briefing'])
  })
})

// 负例留证 2026-12-09：BUG-666（覆盖回归）。`parseCssColor` 的 srgb/百分比 alpha/8 位 hex 分支缺用例：
// 改错解析会让对比度审计在所有现代颜色语法上静默失明。
describe('BUG-666：parseCssColor 的现代颜色语法分支', () => {
  it('BUG-666：srgb / 百分比 alpha / 8 位 hex 都能解析', () => {
    expect(parseCssColor('color(srgb 1 0 0 / 50%)')).toEqual({ r: 255, g: 0, b: 0, a: 0.5 })
    expect(parseCssColor('rgba(10, 20, 30, 25%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.25 })
    expect(parseCssColor('#ff000080')?.a).toBeCloseTo(128 / 255, 3)
    expect(parseCssColor('#0f0')?.g).toBe(255)
    expect(parseCssColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 })
    expect(parseCssColor('not-a-color')).toBeNull()
  })
})

// 负例留证 2026-12-30：Wave 4A —— 修复 browser-audit.ts 五大对比度盲区：
// ① 忽略祖先/自身 CSS opacity < 1；② 一刀切跳过所有可见 aria-hidden="true" 徽标；
// ③ 公司作用域内的 [data-tone] 标签被误判为 upstreamTagTelemetry；④ 死选择器与漏扫 HQ/Modal/Toast。
// 还原任一修复都会让对应负例从 issues 静默漏检。
describe('Wave 4A：buildContrastAuditScript 五大盲区守卫', () => {
  it('清理死选择器并覆盖 HQ / Hub / Resource / Signoff / Toast / Portal 与 wk-hq-body', () => {
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).not.toContain('[data-company-role-chip]')
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).not.toContain('[data-company-req-chip]')
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).not.toContain('[data-company-signoff]')
    for (const sel of [
      '[data-company-hq]',
      '[data-company-hub]',
      '[data-company-resource]',
      '[data-company-signoff-tool]',
      '[data-company-signoff-composer]',
      '[data-company-toast]',
      '[data-delegation-capsule]',
      '[role="dialog"][class*="wk-"]',
      '[role="menu"] [class*="wk-"]',
    ]) {
      expect(COMPANY_CONTRAST_ROOT_SELECTORS).toContain(sel)
    }
    const scrollSrc = buildVerticalScrollTrapAuditScript()
    expect(scrollSrc).toContain(JSON.stringify('[class*="wk-hq-body"]'))
    expect(scrollSrc).not.toContain('wk-view-body')
  })

  it('精确合成 CSS opacity < 1、审计可见公司 aria-hidden 徽标、并拦截公司作用域 [data-tone]', () => {
    const contrastSrc = buildContrastAuditScript({ themeName: 'light', minRatio: 4.5 })
    expect(() => new vm.Script(`(${contrastSrc})`)).not.toThrow()

    interface MockEl {
      className: string
      textContent: string
      childNodes: Array<{ nodeType: number; textContent: string }>
      children: MockEl[]
      parentElement: MockEl | null
      _fg: string
      _bg: string
      _op: string
      _attrs: Record<string, string>
      _scopeMatch?: boolean | undefined
      _inertHidden?: boolean | undefined
      getBoundingClientRect: () => { width: number; height: number }
      getAttribute: (name: string) => string | null
      hasAttribute: (name: string) => boolean
      closest: (sel: string) => MockEl | null
      querySelectorAll: () => MockEl[]
    }

    const mk = (opts: {
      className: string
      text: string
      fg?: string
      bg?: string
      op?: string
      attrs?: Record<string, string>
      parentElement?: MockEl | null
      scopeMatch?: boolean
      inertHidden?: boolean
    }): MockEl => {
      const attrs = opts.attrs ?? {}
      const el: MockEl = {
        className: opts.className,
        textContent: opts.text,
        childNodes: [{ nodeType: 3, textContent: opts.text }],
        children: [],
        parentElement: opts.parentElement ?? null,
        _fg: opts.fg ?? 'rgb(20, 20, 20)',
        _bg: opts.bg ?? 'transparent',
        _op: opts.op ?? '1',
        _attrs: attrs,
        _scopeMatch: opts.scopeMatch,
        _inertHidden: opts.inertHidden,
        getBoundingClientRect: () => ({ width: 60, height: 20 }),
        getAttribute: (name: string) => (Object.hasOwn(attrs, name) ? attrs[name] ?? null : null),
        hasAttribute: (name: string) => Object.hasOwn(attrs, name),
        closest: (sel: string): MockEl | null => {
          if (sel.includes('[inert]') && el._inertHidden) return el
          if (sel === '[aria-hidden="true"]') {
            let cur: MockEl | null = el
            while (cur) {
              if (cur._attrs['aria-hidden'] === 'true') return cur
              cur = cur.parentElement
            }
            return null
          }
          if (sel.includes('[data-tone]')) {
            let cur: MockEl | null = el
            while (cur) {
              if (Object.hasOwn(cur._attrs, 'data-tone')) return cur
              cur = cur.parentElement
            }
            return null
          }
          if (sel.includes('[data-company-hq]')) {
            let cur: MockEl | null = el
            while (cur) {
              if (cur._scopeMatch || /(?:^|[\s_])wk-/.test(cur.className)) return cur
              cur = cur.parentElement
            }
            return null
          }
          return null
        },
        querySelectorAll: () => [],
      }
      return el
    }

    // 1. opacity: 0.75 on #5c6066 over white => ~3.37:1 (< 4.5) must fail; opacity: 1 passes; ancestor opacity: 0 skips
    const fadedMeta = mk({ className: 'wk-meta', text: 'Faded', fg: 'rgb(92, 96, 102)', bg: 'rgb(255, 255, 255)', op: '0.75' })
    const solidMeta = mk({ className: 'wk-meta', text: 'Solid', fg: 'rgb(92, 96, 102)', bg: 'rgb(255, 255, 255)', op: '1' })
    const hiddenParent = mk({ className: 'wk-wrap', text: '', op: '0' })
    const underHidden = mk({ className: 'wk-meta', text: 'Hidden', fg: 'rgb(200, 200, 200)', bg: 'rgb(255, 255, 255)', parentElement: hiddenParent })

    // 2. visible aria-hidden company badge fails; generic aria-hidden or badge under aria-hidden modal parent skips
    const badBadge = mk({
      className: 'abc_wk-hq-tab-badge',
      text: '3',
      fg: 'rgb(255, 255, 255)',
      bg: 'rgb(255, 190, 90)',
      attrs: { 'aria-hidden': 'true', 'data-hq-pending-badge': '' },
    })
    const genericAriaHidden = mk({
      className: 'wk-decor',
      text: 'X',
      fg: 'rgb(220, 220, 220)',
      bg: 'rgb(255, 255, 255)',
      attrs: { 'aria-hidden': 'true' },
    })
    const modalAriaHidden = mk({ className: 'modal-bg', text: '', attrs: { 'aria-hidden': 'true' } })
    const badgeUnderInertModal = mk({
      className: 'abc_wk-hq-tab-badge',
      text: '2',
      fg: 'rgb(255, 255, 255)',
      bg: 'rgb(255, 190, 90)',
      attrs: { 'aria-hidden': 'true', 'data-hq-pending-badge': '' },
      parentElement: modalAriaHidden,
    })

    // 3. [data-tone] inside company HQ scope hits issues (not upstreamTagTelemetry); standalone upstream stays telemetry
    const hqRoot = mk({ className: 'hq-root', text: '', bg: 'rgb(255, 255, 255)', scopeMatch: true })
    const companyToneTag = mk({
      className: 'dsh_tag_raw',
      text: 'Rejected',
      fg: 'rgb(220, 120, 120)',
      bg: 'rgb(255, 255, 255)',
      attrs: { 'data-tone': 'danger' },
      parentElement: hqRoot,
    })
    const standaloneUpstreamTag = mk({
      className: 'dsh_tag_raw',
      text: 'Info',
      fg: 'rgb(180, 180, 180)',
      bg: 'rgb(255, 255, 255)',
      attrs: { 'data-tone': 'info' },
    })

    const res = vm.runInNewContext(`(${contrastSrc})`, {
      Element: Object,
      window: {},
      document: {
        body: { offsetHeight: 1 },
        documentElement: {},
        getAnimations: () => [],
        createElement: () => ({ style: {}, getContext: () => null }),
        querySelectorAll: (sel: string) => {
          if (sel === '[class*="wk-"]') return [fadedMeta, solidMeta, underHidden, badBadge, genericAriaHidden, badgeUnderInertModal]
          if (sel === '[data-company-hq]') return [companyToneTag, standaloneUpstreamTag]
          return []
        },
      },
      getComputedStyle: (el: MockEl) => ({
        display: 'inline',
        visibility: 'visible',
        opacity: el._op,
        color: el._fg,
        backgroundColor: el._bg,
      }),
    }) as {
      issues: Array<{ text: string; contrast: number }>
      upstreamTagTelemetry: Array<{ text: string; tone: string }>
    }

    expect(res.issues.map(i => i.text)).toEqual(['Faded', '3', 'Rejected'])
    const fadedIssue = res.issues.find(i => i.text === 'Faded')
    expect(fadedIssue?.contrast).toBeLessThan(4.5)
    expect(fadedIssue?.contrast).toBeGreaterThan(3.0)
    expect(res.upstreamTagTelemetry.map(t => t.text)).toEqual(['Info'])
  })
})
