// @vitest-environment happy-dom
/**
 * composer 策略按钮的静态与 DOM 渲染判据（2026-11-12）。
 *
 * 为什么这层够用：按钮的可观察行为就是「显示当前状态」——纯由 store 快照 + 字典决定，
 * 不需要浏览器。真页面腿（`ui-scene-smoke` / 探针）覆盖挂载与交互。
 *
 * 判据：
 * ① 未读盘 = 中性文案（不冒充「自动」）；
 * ② 全自动 = 「策略：自动」；
 * ③ 有覆盖 = 列出已设值；
 * ④ zh / en 同时成立，且 `data-overridden` 反映有无覆盖。
 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { StrategyButton } from '../../../packages/company-pack/src/client/startup/StrategyButton.tsx'
import { createStartupStore } from '../../../packages/company-pack/src/client/startup/startup-store.ts'
import { registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/ux/workshop-sessions.ts'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS, type StartupSettings } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'

function translator(dict: Record<CompanyKey, string>): CompanyT {
  return ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = dict[key]
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
  }) as CompanyT
}

function render(settings: StartupSettings, loaded: boolean, dict: Record<CompanyKey, string>): string {
  const store = createStartupStore({ loaded, settings, options: EMPTY_STARTUP_OPTIONS })
  return renderToStaticMarkup(createElement(StrategyButton, {
    sessionId: 'session-1',
    store,
    load: async () => {},
    open: () => {},
    t: translator(dict),
  } as never))
}

describe('StrategyButton', () => {
  it('未读盘显示中性文案，不冒充自动', () => {
    const html = render(EMPTY_STARTUP_SETTINGS, false, zh)
    expect(html).toContain('策略')
    expect(html).not.toContain('策略：自动')
  })

  it('全自动：中文显示「策略：自动」，且无覆盖标记', () => {
    const html = render(EMPTY_STARTUP_SETTINGS, true, zh)
    expect(html).toContain('策略：自动')
    expect(html).toContain('data-overridden="false"')
  })

  it('有覆盖：列出已设值，并打上覆盖标记', () => {
    const html = render({ ...EMPTY_STARTUP_SETTINGS, productType: 'business-software' }, true, zh)
    expect(html).toContain('策略：business-software')
    expect(html).toContain('data-overridden="true"')
  })

  it('英文同款成立', () => {
    expect(render(EMPTY_STARTUP_SETTINGS, true, en)).toContain('Strategy: auto')
    expect(render({ ...EMPTY_STARTUP_SETTINGS, deliveryMode: 'project-services' }, true, en))
      .toContain('Strategy: project-services')
  })

  it('tooltip 列出生效字段与值，长 wiki 截断后可从 hover 补全', () => {
    const html = render({
      ...EMPTY_STARTUP_SETTINGS,
      productType: 'business-software',
      deliveryMode: 'project-services',
      wiki: '/very/long/path/to/a/wiki/directory',
    }, true, zh)
    expect(html).toContain('做什么: business-software')
    expect(html).toContain('怎么交付: project-services')
    expect(html).toContain('参考资料（wiki）: /very/long/path/to/a/wiki/directory')
  })

  it('全自动的 tooltip 仍是固定句，不塞空值', () => {
    const html = render(EMPTY_STARTUP_SETTINGS, true, zh)
    expect(html).toContain('现在是全自动')
    expect(html).not.toContain('做什么:')
  })

  it('内嵌培养工坊会话自动隐藏策略按钮', () => {
    const release = registerEmbeddedWorkshopSession('session-1' as never)
    try {
      expect(render(EMPTY_STARTUP_SETTINGS, true, zh)).toBe('')
    } finally {
      release()
    }
  })

  it('DOM 挂载时触发 load/store 订阅、点击回调与内嵌会话切换卸载清理', () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const store = createStartupStore({ loaded: false, settings: EMPTY_STARTUP_SETTINGS, options: EMPTY_STARTUP_OPTIONS })
    const load = vi.fn(async () => {})
    const open = vi.fn()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    try {
      act(() => {
        root.render(createElement(StrategyButton, {
          sessionId: 'session-dom',
          store,
          load,
          open,
          t: translator(zh),
        } as never))
      })
      expect(load).toHaveBeenCalledOnce()
      act(() => { store.set({ loaded: true, settings: EMPTY_STARTUP_SETTINGS, options: EMPTY_STARTUP_OPTIONS }) })
      act(() => { host.querySelector('button')?.click() })
      expect(open).toHaveBeenCalledOnce()

      let release!: () => void
      act(() => { release = registerEmbeddedWorkshopSession('session-dom' as never) })
      expect(host.querySelector('button')).toBeNull()
      act(() => { release() })
      expect(host.querySelector('button')).not.toBeNull()
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })
})
