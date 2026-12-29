// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HEARTBEAT_KEY, shouldWarn, startInstanceGuard } from '../../../packages/company-pack/src/client/wiring/instance-guard.ts'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import { assertEnglishUiClean, translateWith } from '../../support/i18n-assertions.ts'

// 负例留证 2026-10-10：卡② UX 依据 = 现场实测 3 个 web 实例并存 + E2 实证（多实例同文件
// ×20 = 20/20 静默互踩）——用户拍板「警告横幅」：第二实例照常启动但被明确告知。
// 负例留证 2026-11-27：startInstanceGuard 未订阅 locale/change ⇒ 实时切换语言后横幅滞留旧语直到下轮 10s 轮询（BUG-397）；接入订阅后绿。BUG-397
// 负例留证 2026-11-27：instance-guard 横幅保留 z-index:9999 ⇒ 打开上游 Modal(1000) 时横幅压在弹窗之上并拦截点击（BUG-403）；降至 900 后绿。BUG-403

const NOW = 1_000_000
const KEY = HEARTBEAT_KEY
const BANNER_ID = 'dsh-instance-guard-banner'

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
  document.getElementById(BANNER_ID)?.remove()
})

describe('多实例探活（instance-guard）', () => {
  it('无心跳/空串/坏 JSON ⇒ 不警告', () => {
    expect(shouldWarn(null, NOW, 'self')).toBeNull()
    expect(shouldWarn('', NOW, 'self')).toBeNull()
    expect(shouldWarn('not-json{{', NOW, 'self')).toBeNull()
  })

  it('别人的新鲜心跳 ⇒ 警告（横幅文案含互踩提示与实例数）', () => {
    const raw = JSON.stringify({ 'tab-a': NOW - 5_000, 'tab-b': NOW - 8_000 })
    const msg = shouldWarn(raw, NOW, 'self')
    expect(msg).toContain('2')
    expect(msg).toContain('静默互踩')
  })

  it('自己与过期心跳（>20s）不算并存 ⇒ 不警告', () => {
    const raw = JSON.stringify({ self: NOW - 1_000, 'tab-stale': NOW - 60_000 })
    expect(shouldWarn(raw, NOW, 'self')).toBeNull()
  })

  it('探活横幅随他人心跳出现，disposer 移除心跳/横幅并停表', () => {
    vi.useFakeTimers()
    const dispose = startInstanceGuard(document)

    // 启动即写自己的心跳（fresh beat timer 由此接手续命）。
    const beats = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>
    expect(Object.keys(beats)).toHaveLength(1)
    const selfId = Object.keys(beats)[0]!

    // 模拟第二实例：写入别人的新鲜心跳，等 10s 判据定时器跑一轮 → 横幅出现。
    beats['tab-other'] = Date.now()
    localStorage.setItem(KEY, JSON.stringify(beats))
    vi.advanceTimersByTime(10_000)
    expect(document.getElementById(BANNER_ID)?.textContent).toContain('1')

    // disposer（挂 fiber 的 effect 返回值）：移除自己的心跳、横幅与两枚定时器。
    dispose()
    expect(document.getElementById(BANNER_ID)).toBeNull()
    const after = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>
    expect(Object.keys(after)).toEqual(['tab-other'])

    // 定时器已停：继续走 20s 不再续写心跳、不再挂横幅。
    vi.advanceTimersByTime(20_000)
    expect(document.getElementById(BANNER_ID)).toBeNull()
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>).toEqual(after)
    expect(selfId).toMatch(/^tab-/)
  })

  it('en：多实例横幅使用传入的 translator，不残留中文', () => {
    const raw = JSON.stringify({ 'tab-a': NOW - 5_000 })
    const msg = shouldWarn(raw, NOW, 'self', translateWith(en))
    expect(msg).toContain('Detected 1 other observation window')
    assertEnglishUiClean(msg ?? '', 'instance-guard en')

    vi.useFakeTimers()
    localStorage.setItem(KEY, JSON.stringify({ 'tab-other': Date.now() }))
    const dispose = startInstanceGuard(document, translateWith(en))
    const banner = document.getElementById(BANNER_ID)?.textContent ?? ''
    expect(banner).toContain('Detected 1 other observation window')
    assertEnglishUiClean(banner, 'startInstanceGuard banner en')
    dispose()
  })
})

// 负例留证 2026-11-24：把新鲜度判据改回单边 `now - ts < STALE_MS` ⇒ 本组红（未来心跳永久告警/不被清理）。BUG-364
describe('心跳新鲜度双边窗口（BUG-364）', () => {
  it('未来时间戳的心跳不告警；真新鲜仍告警；过期不告警', () => {
    expect(shouldWarn(JSON.stringify({ other: NOW + 600_000 }), NOW, 'self')).toBeNull()
    expect(shouldWarn(JSON.stringify({ other: NOW - 19_000 }), NOW, 'self')).not.toBeNull()
    expect(shouldWarn(JSON.stringify({ other: NOW - 60_000 }), NOW, 'self')).toBeNull()
  })

  it('writeBeat 清理超前/过期邻居，保留新鲜邻居与 self', () => {
    const realNow = Date.now()
    localStorage.setItem(KEY, JSON.stringify({
      stale: realNow - 60_000,
      future: realNow + 600_000,
      fresh: realNow - 1_000,
    }))
    // startInstanceGuard 写入 self 并触发一次 check；立即停止，避免定时器泄漏。
    const stop = startInstanceGuard(document)
    const beats = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>
    stop()
    expect(beats).not.toHaveProperty('stale')
    expect(beats).not.toHaveProperty('future')
    expect(beats).toHaveProperty('fresh')
    expect(Object.keys(beats).some(key => key.startsWith('tab-'))).toBe(true)
  })

  it('BUG-397：locale/change 回调触发时多实例横幅即时重译，不滞留旧语言', () => {
    vi.useFakeTimers()
    localStorage.setItem(KEY, JSON.stringify({ 'tab-other': Date.now() }))
    let dict: typeof zh | typeof en = zh
    let onLocaleChange: (() => void) | undefined
    const offSpy = vi.fn()
    const dynamicT = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
      const tpl = dict[key]
      return params === undefined ? tpl : tpl.replace(/\{(\w+)\}/g, (_m, n: string) => String(params[n] ?? ''))
    }) as ReturnType<typeof translateWith>
    const dispose = startInstanceGuard(document, dynamicT, (cb) => {
      onLocaleChange = cb
      return offSpy
    })
    expect(document.getElementById(BANNER_ID)?.textContent).toContain('静默互踩')

    dict = en
    onLocaleChange?.()
    const enBanner = document.getElementById(BANNER_ID)?.textContent ?? ''
    expect(enBanner).toContain('Detected 1 other observation window')
    assertEnglishUiClean(enBanner, 'BUG-397 instance-guard live locale switch')

    dispose()
    expect(offSpy).toHaveBeenCalledOnce()
  })

  // 负例留证 2026-12-05：BUG-551 —— 横幅把 `position:fixed; top:0` 与低对比旧令牌写在 DOM 内联样式里 ⇒ 本用例红（内联 top 遮挡侧栏开关/品牌栏，且样式绕过 styles.ts 令牌守卫）；
  // 迁入 styles.ts 底部浮层后绿。
  it('BUG-551：多实例警告横幅不再内联遮挡顶栏，改由 global.css 底部高对比浮层承担', () => {
    vi.useFakeTimers()
    localStorage.setItem(KEY, JSON.stringify({ 'tab-other': Date.now() }))
    const dispose = startInstanceGuard(document, translateWith(zh))
    const banner = document.getElementById(BANNER_ID)
    expect(banner).not.toBeNull()
    // 内联样式清空：位置、对比、层级全部归 styles.ts 的 #dsh-instance-guard-banner 规则。
    expect(banner!.getAttribute('style')).toBeNull()
    const stylesSource = readFileSync(
      join(resolve('.'), 'packages', 'company-pack', 'src', 'client', 'ui', 'global.css'),
      'utf8',
    )
    const bannerRule = stylesSource.match(/#dsh-instance-guard-banner\s*\{[^}]*\}/)?.[0] ?? ''
    expect(bannerRule).toContain('bottom:')
    expect(bannerRule).toContain('--dsw-alias-label-primary')
    expect(bannerRule).toContain('pointer-events: none')
    dispose()
  })

  // 负例留证 2026-12-05：BUG-403 —— 横幅内联 z-index:9999 会压过上游 Modal(1000) 并拦截弹窗点击；本用例红；降为 900 且由 styles.ts 单一持有后绿。
  it('BUG-403：多实例警告横幅 z-index 低于上游 Modal(1000)', () => {
    vi.useFakeTimers()
    localStorage.setItem(KEY, JSON.stringify({ 'tab-other': Date.now() }))
    const dispose = startInstanceGuard(document, translateWith(zh))
    const stylesSource = readFileSync(
      join(resolve('.'), 'packages', 'company-pack', 'src', 'client', 'ui', 'global.css'),
      'utf8',
    )
    const bannerRule = stylesSource.match(/#dsh-instance-guard-banner\s*\{[^}]*\}/)?.[0] ?? ''
    const zIndex = Number(bannerRule.match(/z-index:\s*(\d+)/)?.[1] ?? Number.NaN)
    expect(zIndex).toBeLessThan(1000)
    dispose()
  })

  it('同源双实例共享 localStorage 互见心跳即渲染警告横幅（下沉自 multi-window-banner.entry.mjs）', () => {
    vi.useFakeTimers()
    const docA = document.implementation.createHTMLDocument('window-a')
    const docB = document.implementation.createHTMLDocument('window-b')
    Object.defineProperty(docA, 'defaultView', { value: window })
    Object.defineProperty(docB, 'defaultView', { value: window })
    const disposeA = startInstanceGuard(docA, translateWith(zh))
    const disposeB = startInstanceGuard(docB, translateWith(zh))

    // Two live instances wrote distinct tab-* heartbeats into shared localStorage.
    const beats = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>
    expect(Object.keys(beats).length).toBe(2)

    // Next check cycle on docA & docB detects the peer heartbeat and mounts the warning banner.
    vi.advanceTimersByTime(10_000)

    const BANNER_RE = /观察窗实例|多实例同写共享盘|静默互踩/
    expect(docA.getElementById(BANNER_ID)?.textContent ?? '').toMatch(BANNER_RE)
    expect(docB.getElementById(BANNER_ID)?.textContent ?? '').toMatch(BANNER_RE)

    disposeA()
    disposeB()
    expect(docA.getElementById(BANNER_ID)).toBeNull()
    expect(docB.getElementById(BANNER_ID)).toBeNull()
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}')).toEqual({})
  })
})

// 负例留证 2026-12-22：BUG-989 —— localStorage 存有合法 JSON "null" 时 Object.entries(null) 抛 TypeError。
describe('BUG-989：shouldWarn 拒绝非对象 JSON', () => {
  it('BUG-989：shouldWarn("null" / "[]" / "123") 返回 null 且不抛错', () => {
    for (const raw of ['null', '[]', '123', '"str"']) {
      expect(shouldWarn(raw, NOW, 'tab-a')).toBeNull()
    }
    expect(shouldWarn(JSON.stringify({ other: 'not-a-number', fresh: NOW - 1000 }), NOW, 'tab-a')).toContain('1')
  })

  it('startInstanceGuard 在 localStorage 存有非对象 JSON 时 writeBeat 与 onUnload 均安全重置/跳过', () => {
    localStorage.setItem(KEY, '[]')
    const dispose = startInstanceGuard(document)
    const afterStart: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    expect(typeof afterStart === 'object' && afterStart !== null && !Array.isArray(afterStart)).toBe(true)
    localStorage.setItem(KEY, 'null')
    dispose()
    expect(localStorage.getItem(KEY)).toBe('null')
  })
})

// 负例留证 2026-12-27：instance-guard check() 直接读 localStorage → SecurityError 从 startInstanceGuard 抛出，BUG-1255 用例红；try/catch 降级后绿。BUG-1255
describe('BUG-1255：localStorage 不可读时 startInstanceGuard 降级', () => {
  it('BUG-1255：localStorage getter 抛 SecurityError → startInstanceGuard 不抛、无横幅', () => {
    vi.useFakeTimers()
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')
    let dispose: (() => void) | undefined
    try {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { throw new DOMException('denied', 'SecurityError') },
      })
      expect(() => { dispose = startInstanceGuard(document) }).not.toThrow()
      expect(document.getElementById(BANNER_ID)).toBeNull()
      expect(() => { vi.advanceTimersByTime(10_000) }).not.toThrow()
      expect(document.getElementById(BANNER_ID)).toBeNull()
      expect(() => { dispose?.() }).not.toThrow()
    } finally {
      if (original !== undefined) Object.defineProperty(window, 'localStorage', original)
      else Reflect.deleteProperty(window, 'localStorage')
    }
  })
})
