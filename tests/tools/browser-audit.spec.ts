/**
 * Keyless unit spec for pure browser exploration & contrast audit helpers (`tools/lib/probe/browser-audit.mjs`).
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
import { afterEach, describe, expect, it } from 'vitest'
import {
  blendRgba,
  buildContrastAuditScript,
  buildOverflowAuditScript,
  COMPANY_CONTRAST_ROOT_SELECTORS,
  contrastRatio,
  parseCssColor,
  readLiveWindowState,
  shouldIgnoreTripwireHttpUrl,
} from '../../tools/lib/probe/browser-audit.mjs'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('pure browser audit & exploration helpers (tools/lib/probe/browser-audit.mjs)', () => {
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
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).toContain('.wk-resource-preview')
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).toContain('.wk-hover-preview')
    expect(COMPANY_CONTRAST_ROOT_SELECTORS).toContain('[data-company-turn-tail]')

    const contrastSrc = buildContrastAuditScript({ themeName: 'light', minRatio: 4.5 })
    expect(() => new Function(`return (${contrastSrc})`)).not.toThrow()
    expect(contrastSrc).toContain('upstreamTagTelemetry')
    expect(contrastSrc).toContain('[data-ref-chip]')
    expect(contrastSrc).toContain('[data-disclosure-row]')
    expect(contrastSrc).toContain('button:disabled')
    expect(contrastSrc).toContain('[aria-disabled="true"]')
    expect(contrastSrc).toContain(JSON.stringify('[class*="wk-"]'))
    expect(contrastSrc).toContain(JSON.stringify('.wk-resource-preview'))

    const overflowSrc = buildOverflowAuditScript({ tolerancePx: 2 })
    expect(() => new Function(`return (${overflowSrc})`)).not.toThrow()
    expect(overflowSrc).toContain('docOverflowPx')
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
})
