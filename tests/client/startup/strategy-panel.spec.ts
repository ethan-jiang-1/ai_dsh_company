// @vitest-environment happy-dom
// 负例留证 2026-11-27：去掉 StrategyPanel 按 sessionId 重置 error 与 StrategyRow key ⇒ 切会话保留上一会话保存报错与未提交 wiki 草稿（BUG-394）；还原后绿。BUG-394
// 负例留证 2026-12-04：StrategyButton 未守卫非公司 preset（standard）⇒ 普通 standard 会话触发 load() 且显示「策略」按钮，BUG-439 用例红；加 isRoleId 守卫后绿。BUG-439
/**
 * 策略面板与策略按钮的完整 keyless 渲染/受控输入/双语判据。
 *
 * 为什么这层够用：面板对 wiki 新鲜度、受控输入、错误重译与按钮状态纯由 `store` + 字典决定；
 * 真页面腿（ui-scene-smoke / cdp-probe）覆盖挂载与删除后的重开。
 */
import { readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StrategyButton } from '../../../packages/company-pack/src/client/startup/StrategyButton.tsx'
import strategyButtonCss from '../../../packages/company-pack/src/client/startup/StrategyButton.module.css'
import { formatCheckedAt, formatStartupOptionLabel, StrategyPanel, type SaveResult } from '../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import type { SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import strategyPanelCss from '../../../packages/company-pack/src/client/startup/StrategyPanel.module.css'
import { createStartupStore, type StartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  EMPTY_STARTUP_OPTIONS,
  EMPTY_STARTUP_SETTINGS,
  type StartupOptions,
  type StartupSettings,
} from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { asSessionId, makeSessionsMapHook, makeSidebarTabInfo } from '../../support/typed-client-fixtures.ts'
import { translateWithLocaleRuntime as translator } from '../../support/company-slot-runtime.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

const AT = '2026-11-12T12:34:00.000Z'

function render(
  settings: StartupSettings,
  options: StartupOptions,
  dict: Record<CompanyKey, string> = zh,
  optionsProblem: 'unreadable' | null = null,
  settingsProblem: 'corrupt' | 'unsupported' | 'unreadable' | null = null,
  loaded = true,
): string {
  const store = createStartupStore({ loaded, settings, options, optionsProblem, settingsProblem })
  return renderToStaticMarkup(createElement(StrategyPanel, {
    sessionId: asSessionId('session-1'),
    store,
    load: async () => {},
    save: async () => ({ ok: true as const }),
    reset: async () => ({ ok: true as const }),
    floatTab: () => {},
    unfloatTab: () => {},
    useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab1' }),
    t: translator(dict),
  }))
}

const wikiSettings = { ...EMPTY_STARTUP_SETTINGS, wiki: '/w' }

describe('StrategyPanel · wiki 新鲜度', () => {
  it('有效检查：显示可写 + 上次检查时间', () => {
    const html = render(wikiSettings, {
      ...EMPTY_STARTUP_OPTIONS,
      wikiCheck: { value: '/w', ok: true, problem: null, location: 'inside', checkedAt: AT },
    })
    expect(html).toContain('在工作区内：角色可写')
    expect(html).toContain('上次检查')
  })

  it('失效检查：显示具体原因 + 上次检查时间', () => {
    const html = render(wikiSettings, {
      ...EMPTY_STARTUP_OPTIONS,
      wikiCheck: { value: '/w', ok: false, problem: 'missing', location: 'outside', checkedAt: AT },
    })
    expect(html).toContain('目录不存在')
    expect(html).toContain('上次检查')
  })

  it('旧派生文件（无 checkedAt）：不谎报可用，显示「还没检查」', () => {
    const html = render(wikiSettings, {
      ...EMPTY_STARTUP_OPTIONS,
      wikiCheck: { value: '/w', ok: true, problem: null, location: 'inside', checkedAt: null },
    })
    expect(html).not.toContain('角色可写')
    expect(html).not.toContain('角色只读')
    expect(html).toContain('还没检查')
  })

  it('检查值落后于设置：不谎报失效，按「还没检查」处理', () => {
    const html = render({ ...EMPTY_STARTUP_SETTINGS, wiki: '/new' }, {
      ...EMPTY_STARTUP_OPTIONS,
      wikiCheck: { value: '/old', ok: false, problem: 'missing', location: 'outside', checkedAt: AT },
    })
    expect(html).not.toContain('目录不存在')
    expect(html).toContain('还没检查')
  })

  it('未设 wiki：没有「还没检查」噪音；英文同款', () => {
    expect(render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS)).not.toContain('还没检查')
    const html = render(wikiSettings, {
      ...EMPTY_STARTUP_OPTIONS,
      wikiCheck: { value: '/w', ok: true, problem: null, location: 'outside', checkedAt: AT },
    }, en)
    expect(html).toContain('Outside the workspace: roles are read-only')
    expect(html).toContain('Checked:')
  })

  it('选项文件读坏：说出「读不出来」，不伪装成「内容里没有可选项」', () => {
    const html = render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS, zh, 'unreadable')
    expect(html).toContain('选项文件读不出来')
    expect(html).not.toContain('公司内容里还没有可选项')
  })

  it('缺 index.md 的提示带当前部署模板绝对路径', () => {
    const html = render(wikiSettings, {
      ...EMPTY_STARTUP_OPTIONS,
      wikiTemplate: '/profile/node_modules/dsh-company-pack/content/wiki-template',
      wikiCheck: { value: '/w', ok: false, problem: 'no-index', location: 'outside', checkedAt: AT },
    })
    expect(html).toContain('/profile/node_modules/dsh-company-pack/content/wiki-template')
  })
})


// 设置文件坏了/读不到必须说（BUG-297）：此前静默折成 auto，看起来像「你从来没设过」；
// 而文件缺失/空是**合法的 auto**，不该冒出一条错误（两种状态不许混）。
// 负例留证 2026-11-22：把 startupFaceFrom 的 settingsProblem 折掉（恒 null）
// 后 `vitest run tests/client/startup/strategy-panel.spec.ts` 3 failed；还原后 12/12 绿。BUG-297
describe('StrategyPanel · 策略文件的问题（BUG-297）', () => {
  it('corrupt ⇒ 明说损坏，不冒充「你没设过」', () => {
    const markup = render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS, zh, null, 'corrupt')
    expect(markup).toContain('策略文件损坏')
    expect(markup).toContain('自动')
  })

  it('unsupported ⇒ 说 schema 不认识', () => {
    expect(render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS, zh, null, 'unsupported')).toContain('更新版本')
  })

  it('unreadable ⇒ 说读不到，并点明「不是你沒设过」', () => {
    expect(render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS, zh, null, 'unreadable')).toContain('这不是「你没设过」')
  })

  it('无问题（文件缺失/空）⇒ 不出现任何策略文件错误行', () => {
    const markup = render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS)
    expect(markup).not.toContain('策略文件损坏')
    expect(markup).not.toContain('策略文件读不到')
  })

  it('en 面同步（三种问题各有英文原话）', () => {
    expect(render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS, en, null, 'corrupt')).toContain('strategy file is corrupt')
    expect(render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS, en, null, 'unreadable')).toContain('cannot be read')
  })
})

// 字段级诊断的文案（BUG-314）：panel 要把「哪个字段类型不对」说出来，而不是笼统「文件损坏」。
describe('StrategyPanel · 字段级诊断', () => {
  it('settingsField 给出时点名该字段', () => {
    const markup = renderToStaticMarkup(createElement(StrategyPanel, {
      sessionId: asSessionId('session-1'),
      store: createStartupStore({ loaded: true, settings: EMPTY_STARTUP_SETTINGS, options: EMPTY_STARTUP_OPTIONS, settingsProblem: 'corrupt', settingsField: 'productType' }),
      load: async () => {}, save: async () => ({ ok: true as const }), reset: async () => ({ ok: true as const }),
      floatTab: () => {}, unfloatTab: () => {},
      useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab1' }),
      t: translator(zh),
    }))
    expect(markup).toContain('productType')
  })

  it('deliveryMode / wiki 字段也分别点名', () => {
    for (const field of ['deliveryMode', 'wiki'] as const) {
      const markup = renderToStaticMarkup(createElement(StrategyPanel, {
        sessionId: asSessionId('session-1'),
        store: createStartupStore({
          loaded: true,
          settings: EMPTY_STARTUP_SETTINGS,
          options: EMPTY_STARTUP_OPTIONS,
          settingsProblem: 'corrupt',
          settingsField: field,
        }),
        load: async () => {},
        save: async () => ({ ok: true as const }),
        reset: async () => ({ ok: true as const }),
        floatTab: () => {},
        unfloatTab: () => {},
        useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab1' }),
        t: translator(zh),
      }))
      expect(markup).toContain(field === 'deliveryMode' ? zh['strategy.field.deliveryMode'] : zh['strategy.field.wiki'])
    }
  })

  it('P1.6：compact 嵌入 HQ 时去双标题与过时抽屉话术，非 compact 保留原样', () => {
    const compactMarkup = renderToStaticMarkup(createElement(StrategyPanel, {
      sessionId: asSessionId('session-1'),
      compact: true,
      store: createStartupStore({ loaded: true, settings: EMPTY_STARTUP_SETTINGS, options: EMPTY_STARTUP_OPTIONS }),
      load: async () => {}, save: async () => ({ ok: true as const }), reset: async () => ({ ok: true as const }),
      useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/hq', { tabId: 'tab1' }),
      t: translator(zh),
    }))
    expect(compactMarkup).toContain(zh['strategy.title'])
    expect(compactMarkup).not.toContain(zh['strategy.refresh'])
    expect(compactMarkup).not.toContain(zh['strategy.hint.close'])

    const standaloneMarkup = render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS)
    expect(standaloneMarkup).toContain(zh['strategy.refresh'])
    expect(standaloneMarkup).toContain(zh['strategy.hint.close'])
  })

  it('en i18n：已选值、wiki outside 检查与损坏/不可读提示不漏中文与裸 ISO 时间戳', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { v: 1, updatedAt: null, productType: 'SaaS', deliveryMode: null, wiki: '/tmp/outside-wiki' },
      optionsProblem: 'unreadable',
      settingsProblem: 'corrupt',
      settingsField: 'productType',
      options: {
        productTypes: ['SaaS'],
        deliveryModes: ['Pragmatic'],
        wikiTemplate: '/ws/content/wiki-template',
        wikiCheck: {
          ok: false,
          value: '/tmp/outside-wiki',
          problem: 'no-index',
          location: 'outside',
          checkedAt: '2026-11-23T08:15:30.000Z',
        },
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    await act(async () => {
      mounted?.render(createElement(StrategyPanel, {
        sessionId: asSessionId('s1'),
        store,
        load: async () => {},
        save: async () => ({ ok: true as const }),
        reset: async () => ({ ok: true as const }),
        useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab-s' }),
        floatTab: () => {},
        unfloatTab: () => {},
        t: translator(en),
      }))
    })
    expect(host.textContent).toContain('Project strategy')
    expect(host.textContent).toContain('The directory has no index.md')
    expect(host.textContent).toContain('The options file is unreadable')
    assertEnglishUiClean(host.textContent ?? '', 'StrategyPanel populated+error en')
  })
})

// 负例留证 2026-11-22：把输入换回 defaultValue（非受控）后 `vitest run tests/client/startup/strategy-panel.spec.ts` 1 failed（重置后仍显示旧值）；还原后全绿。BUG-301
describe('策略 wiki 输入：受控、切会话清理与并发护栏（BUG-301 / BUG-394 / BUG-419）', () => {
  const tZh = translator(zh)
  async function mountWith(
    store: StartupStore,
    save: (field: string, value: string | null) => Promise<{ ok: boolean }>,
    resetImpl: (sessionId: string) => Promise<SaveResult> = async () => ({ ok: true as const }),
  ) {
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    await act(async () => {
      mounted?.render(createElement(StrategyPanel, {
        sessionId: asSessionId('session-1'),
        store,
        load: async () => {},
        save: save as (sessionId: string, field: string, value: string | null) => Promise<SaveResult>,
        reset: resetImpl,
        floatTab: () => {},
        unfloatTab: () => {},
        useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab1' }),
        t: tZh,
      }))
    })
    return host
  }

  const wikiInput = (host: HTMLElement): HTMLInputElement => {
    const input = host.querySelector('[data-field="wiki"] input')
    if (input === null) throw new Error('wiki input not found')
    return input as HTMLInputElement
  }

  it('store 重置为 null 后输入框清空；相同值失焦不写回；改字失焦写入新值', async () => {
    const store = createStartupStore({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, wiki: 'wiki' }, options: EMPTY_STARTUP_OPTIONS })
    const save = vi.fn(async () => ({ ok: true }))
    const host = await mountWith(store, save)
    expect(wikiInput(host).value).toBe('wiki')
    await act(async () => {
      store.set({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, wiki: null }, options: EMPTY_STARTUP_OPTIONS })
    })
    expect(wikiInput(host).value).toBe('')

    const input = wikiInput(host)
    await act(async () => { input.dispatchEvent(new Event('focusout', { bubbles: true })) })
    expect(save).not.toHaveBeenCalled()

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'wiki')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new Event('focusout', { bubbles: true })) })
    expect(save).toHaveBeenCalledWith('session-1', 'wiki', 'wiki')
  })

  // 负例留证 2026-12-05：BUG-564 —— StrategyRow 只在 row.value !== synced 时对齐 draft ⇒ 原值 null 保存失败后再「恢复自动」（仍 null）输入框滞留失败草稿；本用例红；
  // resetNonce 无条件对齐后绿。
  it('BUG-564：原 wiki 为 null 且保存失败后点「恢复自动」，失败草稿立即清空', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: null },
      options: EMPTY_STARTUP_OPTIONS,
    })
    const host = await mountWith(
      store,
      async () => ({ ok: false, message: 'Write blocked' }),
      async () => {
        store.set({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS }, options: { ...EMPTY_STARTUP_OPTIONS } })
        return { ok: true }
      },
    )
    const input = wikiInput(host)
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/bad/wiki/path')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    expect(store.get().settings.wiki).toBeNull()
    await act(async () => { (host.querySelector(`.${strategyPanelCss['wk-strategy-reset']}`) as HTMLButtonElement).click() })
    await act(async () => { await Promise.resolve() })
    expect(wikiInput(host).value).toBe('')
  })

  // 负例留证 2026-12-23：BUG-1052 —— 在清除/重置按钮 onMouseDown 后拖离释放（不触发 onClick），
  // skipBlurRef 永久停 true 导致下次编辑 wiki 失焦被静默丢弃。
  it('BUG-1052：重置/清除按钮按下后拖离取消不卡死 skipBlurRef，下次编辑 wiki 失焦正常保存', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { v: 1, updatedAt: null, productType: null, deliveryMode: null, wiki: 'old-wiki' },
      options: EMPTY_STARTUP_OPTIONS,
    })
    const save = vi.fn(async () => ({ ok: true }))
    const host = await mountWith(store, save)
    const clearBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['strategy.auto'])
    const resetBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['strategy.reset'])
    const input = wikiInput(host)
    expect(clearBtn).toBeDefined()
    expect(resetBtn).toBeDefined()
    // 按下清除按钮后拖离（不触发 click）
    await act(async () => {
      clearBtn!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      clearBtn!.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }))
      clearBtn!.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    })
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'new-wiki-1')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(save).toHaveBeenNthCalledWith(1, 'session-1', 'wiki', 'new-wiki-1')

    // 按下重置按钮后拖离（不触发 click）
    await act(async () => {
      resetBtn!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      resetBtn!.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }))
      resetBtn!.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    })
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'new-wiki-2')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenNthCalledWith(2, 'session-1', 'wiki', 'new-wiki-2')
  })

  it('StrategyPanel 在保存抛错且并发点击时保护 inFlightRef 并展示错误消息', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: 'old-wiki' },
      options: { productTypes: ['b2b'], deliveryModes: ['productized'], wikiTemplate: '', wikiCheck: { ok: true, value: null, problem: null, location: null, checkedAt: null } },
      optionsProblem: null,
      settingsProblem: null,
    })
    let rejectSave: ((err: Error) => void) | undefined
    const save = vi.fn(() => new Promise<{ ok: boolean }>((_resolve, reject) => {
      rejectSave = reject
    }))
    const host = await mountWith(store, save)
    const clearBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['strategy.auto'])
    await act(async () => {
      clearBtn?.dispatchEvent(new Event('pointerup', { bubbles: true }))
      clearBtn?.dispatchEvent(new Event('pointercancel', { bubbles: true }))
    })
    const input = wikiInput(host)
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/err/wiki')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    // Concurrent click while save is in flight is ignored by inFlightRef
    await act(async () => { clearBtn?.click() })
    expect(save).toHaveBeenCalledTimes(1)
    await act(async () => { rejectSave?.(new Error('wiki save boom')) })
    expect(host.textContent).toContain('wiki save boom')
  })

  it('formatCheckedAt、wiki Escape/Enter 键盘流与 Menu 展开切换', async () => {
    expect(formatCheckedAt('not-a-date')).toBe('not-a-date')

    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: '/initial/wiki' },
      options: EMPTY_STARTUP_OPTIONS,
    })
    const save = vi.fn(async () => ({ ok: true }))
    const host = await mountWith(store, save)
    const input = wikiInput(host)
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/draft/wiki')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(input.value).toBe('/draft/wiki')

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(input.value).toBe('/initial/wiki')

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '  /updated/wiki  ')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(save).toHaveBeenCalledWith('session-1', 'wiki', '/updated/wiki')

    const selectBtn = host.querySelector<HTMLButtonElement>('[data-strategy-select="productType"]')
    expect(selectBtn).not.toBeNull()
    await act(async () => { selectBtn!.click() })
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
  })

  it('BUG-394：切换 sessionId 时清除上一会话的保存失败 error 与未提交 wiki 草稿', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: null },
      options: EMPTY_STARTUP_OPTIONS,
    })
    const save = vi.fn(async () => ({ ok: false as const, message: 'save failed err' }))
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    const renderFor = (sessionId: string) => createElement(StrategyPanel, {
      sessionId: asSessionId(sessionId),
      store,
      load: async () => {},
      save,
      reset: async () => ({ ok: true as const }),
      floatTab: () => {},
      unfloatTab: () => {},
      useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab1' }),
      t: tZh,
    })

    await act(async () => { mounted?.render(renderFor('sess-1')) })
    const selectTrigger = host.querySelector('[data-strategy-select="productType"]') as HTMLButtonElement
    await act(async () => { selectTrigger.click() })
    const autoItem = document.body.querySelector('[role="menuitem"]') as HTMLElement
    await act(async () => { autoItem.click() })
    expect(host.textContent).toContain('save failed err')

    const input = wikiInput(host)
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'unsaved-draft-s1')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(wikiInput(host).value).toBe('unsaved-draft-s1')

    await act(async () => { mounted?.render(renderFor('sess-2')) })
    expect(host.textContent).not.toContain('save failed err')
    expect(wikiInput(host).value).toBe('')
  })

  // 负例留证 2026-11-28：移除 StrategyPanel onBlur 避让清晰按钮、IME/Escape 守卫、label htmlFor、错误重译或 commit 并发/切会话中断护栏 ⇒ 本用例红；修复后绿。BUG-419
  it('BUG-419：wiki 芯片拆进 meta 行、onBlur 不吞自动按钮、IME/Esc/label 完备、切语重译报错且切会话中断遗留 reload', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: '/w' },
      options: {
        ...EMPTY_STARTUP_OPTIONS,
        wikiCheck: { value: '/w', ok: true, problem: null, location: 'inside', checkedAt: '2026-11-28T10:00:00.000Z' },
      },
    })
    const saveCalls: Array<{ sessionId: string; field: string; value: string | null }> = []
    let releaseSave!: (v: SaveResult) => void
    const save = vi.fn(async (sessionId: string, field: string, value: string | null): Promise<SaveResult> => {
      saveCalls.push({ sessionId, field, value })
      if (value === '/block-race') {
        return new Promise<SaveResult>((resolve) => { releaseSave = resolve })
      }
      return { ok: true }
    })
    const reloadSignals: Array<{ sessionId: string; signal: AbortSignal }> = []
    const load = vi.fn(async (sessionId: string, signal: AbortSignal) => {
      reloadSignals.push({ sessionId, signal })
    })
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)

    const renderPanel = (sessionId: string, trans: CompanyT = tZh) => createElement(StrategyPanel, {
      sessionId: asSessionId(sessionId),
      store,
      load,
      save,
      reset: async () => ({ ok: true as const }),
      floatTab: () => {},
      unfloatTab: () => {},
      useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab1' }),
      t: trans,
    })

    await act(async () => { mounted?.render(renderPanel('s-1')) })

    const input = wikiInput(host)
    expect(input.id).not.toBe('')
    const wikiLabel = host.querySelector(`label[for="${input.id}"]`)
    expect(wikiLabel?.textContent).toContain(zh['strategy.field.wiki'])
    const wikiField = host.querySelector('[data-field="wiki"]')!
    expect(wikiField.textContent).toContain(zh['strategy.wiki.inside'])

    const blurSpy = vi.spyOn(input, 'blur')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/draft-edited')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))
    })
    expect(blurSpy).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(input.value).toBe('/w')

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/dirty-before-clear')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const clearBtn = [...wikiField.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['strategy.auto']) as HTMLButtonElement
    expect(clearBtn).toBeDefined()
    await act(async () => {
      clearBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: clearBtn }))
      clearBtn.click()
      await Promise.resolve()
    })
    expect(saveCalls).toEqual([{ sessionId: 's-1', field: 'wiki', value: null }])

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/block-race')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(clearBtn.disabled).toBe(true)
    const countBeforeSwitch = reloadSignals.length
    await act(async () => { mounted?.render(renderPanel('s-2')) })
    await act(async () => {
      releaseSave({ ok: true })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(reloadSignals.slice(countBeforeSwitch).some(r => r.sessionId === 's-1')).toBe(false)

    save.mockResolvedValueOnce({ ok: false as const, message: 'disk busy' })
    const s2Trigger = host.querySelector('[data-strategy-select="productType"]') as HTMLButtonElement
    await act(async () => { s2Trigger.click() })
    await act(async () => { (document.body.querySelector('[role="menuitem"]') as HTMLElement).click() })
    expect(host.querySelector('[role="alert"]')?.textContent ?? host.textContent).toContain('没保存上：disk busy')
    await act(async () => { mounted?.render(renderPanel('s-2', translator(en))) })
    expect(host.querySelector('[role="alert"]')?.textContent ?? host.textContent).toContain('Not saved: disk busy')
  })
})

describe('StrategyButton', () => {
  const initiativeSessions = makeSessionsMapHook({
    projectionsBySession: {
      'session-1': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1, presentedCount: 0 } } },
      'session-dom': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1, presentedCount: 0 } } },
    },
  })

  const normalCeoSessions = makeSessionsMapHook({
    projectionsBySession: {
      'session-1': { values: { agentPreset: 'ceo' } },
    },
  })

  const renderBtn = (
    settings: StartupSettings,
    loaded: boolean,
    dict: Record<CompanyKey, string>,
    formal = false,
  ): string => {
    const store = createStartupStore({ loaded, settings, options: EMPTY_STARTUP_OPTIONS })
    return renderToStaticMarkup(createElement(StrategyButton, {
      sessionId: asSessionId('session-1'),
      store,
      load: async () => {},
      open: () => {},
      useSessions: formal ? initiativeSessions : normalCeoSessions,
      t: translator(dict),
    }))
  }

  it('未读盘/普通对话全自动静默隐身；有覆盖或正式推进态显形，含英文/tooltip 与内嵌培养工坊隐藏', () => {
    // 未读盘、普通/空白全自动态均静默隐身（零噪音）
    expect(renderBtn(EMPTY_STARTUP_SETTINGS, false, zh)).toBe('')
    expect(renderBtn(EMPTY_STARTUP_SETTINGS, true, zh, false)).toBe('')

    // 正式推进态下全自动温和显形
    expect(renderBtn(EMPTY_STARTUP_SETTINGS, true, zh, true)).toContain('data-overridden="false"')
    expect(renderBtn(EMPTY_STARTUP_SETTINGS, true, en, true)).toContain('Strategy: auto')
    expect(renderBtn(EMPTY_STARTUP_SETTINGS, true, zh, true)).toContain('现在是全自动')

    // 显式覆盖策略时无论阶段均温和显形并带人话中文/英文映射与完整字段 tooltip（V6.5 Slice 4）
    const overridden = renderBtn({ ...EMPTY_STARTUP_SETTINGS, productType: 'business-software' }, true, zh)
    expect(overridden).toContain(`策略：${zh['strategy.option.businessSoftware']}`)
    expect(overridden).toContain('data-overridden="true"')
    expect(renderBtn({ ...EMPTY_STARTUP_SETTINGS, deliveryMode: 'project-services' }, true, en)).toContain(`Strategy: ${en['strategy.option.projectServices']}`)
    const tip = renderBtn({
      ...EMPTY_STARTUP_SETTINGS,
      productType: 'business-software',
      deliveryMode: 'project-services',
      wiki: '/very/long/path/to/a/wiki/directory',
    }, true, zh)
    expect(tip).toContain(`做什么: ${zh['strategy.option.businessSoftware']}`)
    expect(tip).toContain(`怎么交付: ${zh['strategy.option.projectServices']}`)
    expect(tip).toContain(`${zh['strategy.field.wiki']}: /very/long/path/to/a/wiki/directory`)
    // 未知新增品类 id 自动原样回退，不破坏扩展性
    expect(renderBtn({ ...EMPTY_STARTUP_SETTINGS, productType: 'biotech-platform' }, true, zh)).toContain('策略：biotech-platform')

    const release = registerEmbeddedWorkshopSession(asSessionId('session-1'))
    try {
      expect(renderBtn(EMPTY_STARTUP_SETTINGS, true, zh, true)).toBe('')
    } finally {
      release()
    }
  })

  it('DOM 挂载时触发 load/store 订阅、点击回调与内嵌会话切换卸载清理', () => {
    const store = createStartupStore({ loaded: false, settings: EMPTY_STARTUP_SETTINGS, options: EMPTY_STARTUP_OPTIONS })
    const load = vi.fn(async () => {})
    const open = vi.fn()
    const host = document.createElement('div')
    document.body.appendChild(host)
    mounted = createRoot(host)
    act(() => {
      mounted?.render(createElement(StrategyButton, {
        sessionId: asSessionId('session-dom'),
        store,
        load,
        open,
        useSessions: initiativeSessions,
        t: translator(zh),
      }))
    })
    expect(load).toHaveBeenCalledOnce()
    act(() => { store.set({ loaded: true, settings: EMPTY_STARTUP_SETTINGS, options: EMPTY_STARTUP_OPTIONS }) })
    act(() => { host.querySelector('button')?.click() })
    expect(open).toHaveBeenCalledOnce()

    let release!: () => void
    act(() => { release = registerEmbeddedWorkshopSession(asSessionId('session-dom')) })
    expect(host.querySelector('button')).toBeNull()
    act(() => { release() })
    expect(host.querySelector('button')).not.toBeNull()
  })

  it('BUG-439：非公司预设（如 standard）会话在真挂载下不显示策略按钮且不触发 load() effect', () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, productType: 'business-software' },
      options: EMPTY_STARTUP_OPTIONS,
    })
    const load = vi.fn(async () => {})
    const useStandardSession = makeSessionsMapHook({
      projectionsBySession: {
        'session-std': { values: { agentPreset: 'standard', companySessionPulse: { delegationCount: 3 } } },
      },
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    mounted = createRoot(host)
    act(() => {
      mounted?.render(createElement(StrategyButton, {
        sessionId: asSessionId('session-std'),
        store,
        load,
        open: () => {},
        useSessions: useStandardSession,
        t: translator(zh),
      }))
    })
    expect(host.innerHTML).toBe('')
    expect(load).not.toHaveBeenCalled()
  })

  // 负例留证 2026-12-04：若 StrategyPanel/StrategyButton 从 StartupStore 无参读同一份状态而不按 sessionId 读取 ⇒ 从 s-A 切到未加载的 s-B 时仍闪显 s-A 策略或被 s-B 覆盖，
  // BUG-451 红；按 sessionId 隔离读取后绿。BUG-451
  it('BUG-451：StrategyPanel 与 StrategyButton 按 sessionId 订阅各自策略，切换会话立刻归零不闪旧值', () => {
    const store = createStartupStore() as StartupStore & {
      get(sessionId?: string): unknown
      set(next: unknown, sessionId?: string): void
    }
    store.set({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, productType: 'business-software' },
      options: EMPTY_STARTUP_OPTIONS,
    }, asSessionId('s-A'))

    const hostPanel = document.createElement('div')
    const hostBtn = document.createElement('div')
    document.body.append(hostPanel, hostBtn)
    const rootPanel = createRoot(hostPanel)
    mounted = rootPanel
    const rootBtn = createRoot(hostBtn)
    const neverResolveLoad = vi.fn(async () => new Promise<void>(() => {}))

    try {
      const renderPair = (sid: string) => {
        act(() => {
          rootPanel.render(createElement(StrategyPanel, {
            sessionId: asSessionId(sid),
            store,
            load: neverResolveLoad,
            save: async () => ({ ok: true as const }),
            reset: async () => ({ ok: true as const }),
            useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab-s' }),
            floatTab: () => {},
            unfloatTab: () => {},
            t: translator(zh),
          }))
          rootBtn.render(createElement(StrategyButton, {
            sessionId: asSessionId('s-A'),
            store,
            load: neverResolveLoad,
            open: () => {},
            useSessions: makeSessionsMapHook({ projectionsBySession: { 's-A': { values: { agentPreset: 'ceo' } } } }),
            t: translator(zh),
          }))
        })
      }

      renderPair('s-A')
      expect(hostPanel.textContent).toContain(zh['strategy.option.businessSoftware'])
      expect(hostBtn.textContent).toContain(zh['strategy.option.businessSoftware'])

      // 写入 s-B 为另一工作区配置，同时把 Panel 切向全新的 s-C（尚未 load 完成）
      act(() => {
        store.set({
          loaded: true,
          settings: { ...EMPTY_STARTUP_SETTINGS, deliveryMode: 'custom' },
          options: EMPTY_STARTUP_OPTIONS,
        }, asSessionId('s-B'))
      })
      // s-A 的 StrategyButton 不受 s-B 写入影响
      expect(hostBtn.textContent).toContain(zh['strategy.option.businessSoftware'])
      expect(hostBtn.textContent).not.toContain('custom')

      renderPair('s-C')
      // s-C 尚未 load 完成前绝不能继续显示 s-A 的策略文案
      expect(hostPanel.textContent).not.toContain(zh['strategy.option.businessSoftware'])
    } finally {
      act(() => { rootBtn.unmount() })
      hostBtn.remove()
      hostPanel.remove()
    }
  })

  it('formatStartupOptionLabel：防原型链键注入且覆盖全部出厂 product-types / delivery-modes 目录', () => {
    const tZh = translator(zh)
    const tEn = translator(en)
    expect(formatStartupOptionLabel('toString', tZh)).toBe('toString')
    expect(formatStartupOptionLabel('constructor', tEn)).toBe('constructor')
    const contentRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/company-pack/content')
    for (const dir of ['product-types', 'delivery-modes']) {
      const packs = readdirSync(resolve(contentRoot, dir), { withFileTypes: true })
        .filter(e => e.isDirectory() && !e.name.startsWith('.'))
        .map(e => e.name)
      expect(packs.length).toBeGreaterThan(0)
      for (const pack of packs) {
        expect(formatStartupOptionLabel(pack, tZh), `${dir}/${pack} 须有中文人话映射`).not.toBe(pack)
        expect(formatStartupOptionLabel(pack, tEn), `${dir}/${pack} 须有英文人话映射`).not.toBe(pack)
      }
    }
  })

  // 负例留证 2026-12-07：BUG-582 —— StrategyButton 仅读 projectionsBySession 未回退 byId[id].projectionValues ⇒ 首次进入或仅含部分 live 键时漏触发 load()
  // 且按钮隐身；本用例红；合并读取后绿。
  it('BUG-582：projectionsBySession 缺席或仅含部分键时 StrategyButton 从 byId[id].projectionValues 识别角色与阶段', () => {
    const store = createStartupStore({
      loaded: true,
      settings: EMPTY_STARTUP_SETTINGS,
      options: EMPTY_STARTUP_OPTIONS,
    })
    const load = vi.fn(async () => {})
    type StrategySessionsState = Parameters<Parameters<NonNullable<Parameters<typeof StrategyButton>[0]['useSessions']>>[0]>[0]
    const sid = 's-byid' as Parameters<typeof StrategyButton>[0]['sessionId']
    const byIdState: Partial<StrategySessionsState> = {
      ids: [sid],
      phase: 'ready',
      projectionsBySession: {},
      byId: Object.fromEntries([[
        sid,
        {
          id: sid,
          displayTitle: '',
          running: false,
          retainedBy: {},
          blank: false,
          updatedAt: 0,
          projectionValues: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 0 } },
        },
      ]]),
    }
    const useByIdOnly: Parameters<typeof StrategyButton>[0]['useSessions'] = sel =>
      sel(byIdState as StrategySessionsState)
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    act(() => {
      mounted?.render(createElement(StrategyButton, {
        sessionId: 's-byid' as Parameters<typeof StrategyButton>[0]['sessionId'],
        store,
        load,
        open: () => {},
        useSessions: useByIdOnly,
        t: translator(zh),
      }))
    })
    expect(load).toHaveBeenCalledOnce()
    expect(host.querySelector(`button.${strategyButtonCss['wk-strategy-button']}`)).not.toBeNull()
  })

  // 负例留证 2026-12-07：BUG-628 —— STARTUP_OPTION_LABELS 漏掉默认交付模式 productized ⇒ 策略下拉、胶囊与 Tooltip 直接裸露英文机器词红；补齐双语人话映射后绿。BUG-628
  it('BUG-628：formatStartupOptionLabel 与 StrategyButton 将默认 deliveryMode productized 本地化为人话', () => {
    const tZh = translator(zh)
    const tEn = translator(en)
    expect(formatStartupOptionLabel('productized', tZh)).not.toBe('productized')
    expect(formatStartupOptionLabel('productized', tEn)).not.toBe('productized')

    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, deliveryMode: 'productized' },
      options: {
        ...EMPTY_STARTUP_OPTIONS,
        productTypes: ['business-software'],
        deliveryModes: ['productized', 'project-services'],
      },
    })
    type StrategySessionsState = Parameters<Parameters<NonNullable<Parameters<typeof StrategyButton>[0]['useSessions']>>[0]>[0]
    const sid = 's-prod' as Parameters<typeof StrategyButton>[0]['sessionId']
    const sessState: Partial<StrategySessionsState> = {
      ids: [sid],
      phase: 'ready',
      projectionsBySession: Object.fromEntries([[
        sid,
        { state: 'ready' as const, error: null, values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1, presentedCount: 0 } } },
      ]]),
    }
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    act(() => {
      mounted?.render(createElement(StrategyButton, {
        sessionId: sid,
        store,
        load: async () => {},
        open: () => {},
        useSessions: sel => sel(sessState as StrategySessionsState),
        t: tZh,
      }))
    })
    expect(host.textContent).not.toContain('productized')
    expect(host.textContent).toContain(formatStartupOptionLabel('productized', tZh))

    act(() => {
      mounted?.render(createElement(StrategyButton, {
        sessionId: sid,
        store,
        load: async () => {},
        open: () => {},
        t: tZh,
      }))
    })
    expect(host.querySelector(`button.${strategyButtonCss['wk-strategy-button']}`)).toBeNull()

    const wikiStore = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: '/custom/wiki' },
      options: { ...EMPTY_STARTUP_OPTIONS, productTypes: ['business-software'], deliveryModes: ['productized'] },
    })
    const wikiHost = document.createElement('div')
    document.body.append(wikiHost)
    const wikiRoot = createRoot(wikiHost)
    try {
      act(() => {
        wikiRoot.render(createElement(StrategyButton, {
          sessionId: sid,
          store: wikiStore,
          load: async () => {},
          open: () => {},
          useSessions: sel => sel(sessState as StrategySessionsState),
          t: tZh,
        }))
      })
      const btn = wikiHost.querySelector('button')
      expect(btn?.textContent).toContain('/custom/wiki')
      expect(btn?.getAttribute('title')).toContain('/custom/wiki')
    } finally {
      act(() => { wikiRoot.unmount() })
      wikiHost.remove()
    }
  })

  it('BUG-628：全量 content/product-types、delivery-modes 与隐式 productized 在 zh/en 下均有非裸枚举本地化文案', () => {
    const contentDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/company-pack/content')
    const listSubdirs = (dir: string) => readdirSync(resolve(contentDir, dir), { withFileTypes: true })
      .filter(e => e.isDirectory() && !e.name.startsWith('.'))
      .map(e => e.name)
    const productTypes = listSubdirs('product-types')
    const deliveryModes = [...new Set([...listSubdirs('delivery-modes'), 'productized'])]
    expect(productTypes.length).toBeGreaterThan(0)
    expect(deliveryModes.length).toBeGreaterThan(1)
    const tZh = translator(zh)
    const tEn = translator(en)
    for (const value of [...productTypes, ...deliveryModes]) {
      const zhLabel = formatStartupOptionLabel(value, tZh)
      const enLabel = formatStartupOptionLabel(value, tEn)
      expect(zhLabel, `zh missing human label for startup option ${value}`).not.toBe(value)
      expect(enLabel, `en missing human label for startup option ${value}`).not.toBe(value)
      assertEnglishUiClean(enLabel, `startup option ${value} en`)
    }
  })

  it('StrategyButton 就地 Popover：切换产品/交付模式、恢复自动、重置、更多设置、失败告警、缺省 reset 与切会话竞态守卫', async () => {
    const tZh = translator(zh)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const sid = asSessionId('s-pop')
    const sid2 = asSessionId('s-pop-2')
    type StrategySessionsState = Parameters<Parameters<NonNullable<Parameters<typeof StrategyButton>[0]['useSessions']>>[0]>[0]
    const makeSessionsState = (activeSid: string): Partial<StrategySessionsState> => ({
      ids: [activeSid as StrategyButtonPropsSid],
      phase: 'ready',
      projectionsBySession: Object.fromEntries([[
        activeSid,
        { state: 'ready' as const, error: null, values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1, presentedCount: 0 } } },
      ]]),
    })
    type StrategyButtonPropsSid = Parameters<typeof StrategyButton>[0]['sessionId']
    const store = createStartupStore()
    const baseState = {
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, productType: 'business-software', deliveryMode: 'productized' },
      options: {
        ...EMPTY_STARTUP_OPTIONS,
        productTypes: ['business-software'],
        deliveryModes: ['productized'],
      },
    }
    store.set(baseState, sid)
    store.set(baseState, sid2)

    const load = vi.fn(async (_s: StrategyButtonPropsSid, _signal: AbortSignal) => {})
    const save = vi.fn(async (_s: StrategyButtonPropsSid, _f: 'productType' | 'deliveryMode' | 'wiki', _v: string | null): Promise<SaveResult> => ({ ok: true }))
    const reset = vi.fn(async (_s: StrategyButtonPropsSid): Promise<SaveResult> => ({ ok: true }))
    const open = vi.fn()

    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    const renderBtn = async (
      targetSid: StrategyButtonPropsSid,
      overrides: Partial<Parameters<typeof StrategyButton>[0]> = {},
    ): Promise<void> => {
      await act(async () => {
        mounted?.render(createElement(StrategyButton, {
          sessionId: targetSid,
          store,
          load,
          save,
          reset,
          open,
          useSessions: sel => sel(makeSessionsState(targetSid) as StrategySessionsState),
          t: tZh,
          ...overrides,
        }))
        await Promise.resolve()
      })
    }
    const trigger = (): HTMLButtonElement => host.querySelector('[data-strategy-button]') as HTMLButtonElement
    const findMenuItem = (text: string, index = 0): HTMLElement => {
      const matches = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .filter(el => el.textContent?.includes(text))
      const found = matches[index]
      if (found === undefined) throw new Error(`menuitem not found: ${text}[${String(index)}]`)
      return found
    }

    try {
      await renderBtn(sid)
      const loadCallsAfterMount = load.mock.calls.length
      expect(trigger().getAttribute('aria-haspopup')).toBe('menu')
      expect(trigger().getAttribute('aria-expanded')).toBe('false')

      // Expand & dismiss via Escape (exercises Menu onClose)
      await act(async () => { trigger().click() })
      expect(trigger().getAttribute('aria-expanded')).toBe('true')
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(trigger().getAttribute('aria-expanded')).toBe('false')

      // 1. productType:business-software
      await act(async () => { trigger().click() })
      await act(async () => {
        findMenuItem(formatStartupOptionLabel('business-software', tZh)).click()
        await Promise.resolve(); await Promise.resolve()
      })
      expect(save).toHaveBeenLastCalledWith(sid, 'productType', 'business-software')
      expect(load).toHaveBeenCalledTimes(loadCallsAfterMount + 1)

      // 2. productType:__auto__
      await act(async () => { trigger().click() })
      await act(async () => {
        findMenuItem(zh['strategy.auto'], 0).click()
        await Promise.resolve(); await Promise.resolve()
      })
      expect(save).toHaveBeenLastCalledWith(sid, 'productType', null)
      expect(load).toHaveBeenCalledTimes(loadCallsAfterMount + 2)

      // 3. deliveryMode:productized
      await act(async () => { trigger().click() })
      await act(async () => {
        findMenuItem(formatStartupOptionLabel('productized', tZh)).click()
        await Promise.resolve(); await Promise.resolve()
      })
      expect(save).toHaveBeenLastCalledWith(sid, 'deliveryMode', 'productized')
      expect(load).toHaveBeenCalledTimes(loadCallsAfterMount + 3)

      // 4. deliveryMode:__auto__
      await act(async () => { trigger().click() })
      await act(async () => {
        findMenuItem(zh['strategy.auto'], 1).click()
        await Promise.resolve(); await Promise.resolve()
      })
      expect(save).toHaveBeenLastCalledWith(sid, 'deliveryMode', null)
      expect(load).toHaveBeenCalledTimes(loadCallsAfterMount + 4)

      // 5. __reset__
      await act(async () => { trigger().click() })
      await act(async () => {
        findMenuItem(zh['strategy.reset']).click()
        await Promise.resolve(); await Promise.resolve()
      })
      expect(reset).toHaveBeenCalledWith(sid)
      expect(load).toHaveBeenCalledTimes(loadCallsAfterMount + 5)

      // 6. __more__
      await act(async () => { trigger().click() })
      await act(async () => { findMenuItem(zh['strategy.popover.moreSettings']).click() })
      expect(open).toHaveBeenCalledTimes(1)

      // Failure result ({ ok: false }) warns, skips load, and re-enables button
      const callsBeforeFail = load.mock.calls.length
      save.mockResolvedValueOnce({ ok: false, message: 'denied' })
      await act(async () => { trigger().click() })
      await act(async () => {
        findMenuItem(formatStartupOptionLabel('business-software', tZh)).click()
        await Promise.resolve(); await Promise.resolve()
      })
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('denied'))
      expect(load).toHaveBeenCalledTimes(callsBeforeFail)
      expect(trigger().disabled).toBe(false)

      // Save rejection is caught cleanly and re-enables button
      save.mockRejectedValueOnce(new Error('save boom'))
      await act(async () => { trigger().click() })
      await act(async () => {
        findMenuItem(formatStartupOptionLabel('business-software', tZh)).click()
        await Promise.resolve(); await Promise.resolve()
      })
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('save boom'))
      expect(trigger().disabled).toBe(false)

      // Initial load rejection on mount is caught cleanly
      const failingLoad = vi.fn(async () => { throw new Error('load boom') })
      await renderBtn(sid, { load: failingLoad, reset: undefined })
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('load boom'))

      // reset: undefined omits reset menuitem
      await act(async () => { trigger().click() })
      expect([...document.body.querySelectorAll('[role="menuitem"]')].some(el => el.textContent?.includes(zh['strategy.reset']))).toBe(false)
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })

      // Session-switch race guard: stale save resolving after switch must NOT trigger load
      let resolveStale!: (value: SaveResult) => void
      const deferredSave = vi.fn(() => new Promise<SaveResult>((resolve) => { resolveStale = resolve }))
      const raceLoad = vi.fn(async () => {})
      await renderBtn(sid, { save: deferredSave, load: raceLoad, reset })
      await act(async () => { trigger().click() })
      await act(async () => {
        findMenuItem(formatStartupOptionLabel('business-software', tZh)).click()
      })
      expect(deferredSave).toHaveBeenCalledTimes(1)
      const raceLoadBeforeSwitch = raceLoad.mock.calls.length
      await renderBtn(sid2, { save: deferredSave, load: raceLoad, reset })
      const raceLoadAfterSwitch = raceLoad.mock.calls.length
      expect(raceLoadAfterSwitch).toBeGreaterThanOrEqual(raceLoadBeforeSwitch)
      await act(async () => {
        resolveStale({ ok: true })
        await Promise.resolve(); await Promise.resolve()
      })
      expect(raceLoad).toHaveBeenCalledTimes(raceLoadAfterSwitch)
    } finally {
      warnSpy.mockRestore()
    }
  })
})

// 负例留证 2026-12-27：wiki blur autosave 同步 setBusy(true) 把同级 select disabled → 第一次点击被吞，BUG-1192 用例红；select 不再 disabled + 选中排队后绿。BUG-1192
// 负例留证 2026-12-27：save finally 只比 session-id 相等 → A→B→A 后旧 save 解掉新 save 的 busy，BUG-1211 用例红；epoch guard 后绿。BUG-1211
describe('B4 · StrategyPanel 交互状态机（BUG-1192 / BUG-1211）', () => {
  const tZh = translator(zh)
  const makeStore = () => createStartupStore({
    loaded: true,
    settings: { ...EMPTY_STARTUP_SETTINGS, wiki: 'old/wiki' },
    options: { ...EMPTY_STARTUP_OPTIONS, productTypes: ['alpha', 'beta'], deliveryModes: [] },
  })

  function makeTabInfo(contentId = 'dsh-company-pack/strategy'): SidebarRightTabInfo {
    const controller = new AbortController()
    return {
      sidebar: { expanded: true, fullscreen: false },
      panel: { id: 'pane-1' as SidebarRightTabInfo['panel']['id'], isFloating: false },
      tab: {
        id: 'tab-1' as SidebarRightTabInfo['tab']['id'],
        kind: contentId,
        title: 'Strategy',
        contentId,
        visible: true,
        navigation: { address: contentId, params: undefined, revision: 1 },
        signal: controller.signal,
        actions: { bindCommands: () => () => {}, openResource: () => {}, openTab: () => {}, close: () => {} },
      },
    }
  }

  async function mountPanel(
    store: StartupStore,
    save: (sessionId: string, field: string, value: string | null) => Promise<SaveResult>,
    sessionId = 'session-1',
  ): Promise<HTMLElement> {
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    await act(async () => {
      mounted?.render(createElement(StrategyPanel, {
        sessionId: asSessionId(sessionId),
        store,
        load: async () => {},
        save,
        reset: async () => ({ ok: true as const }),
        floatTab: () => {},
        unfloatTab: () => {},
        useTabInfo: () => makeTabInfo(),
        t: tZh,
      }))
    })
    return host
  }

  it('BUG-1192：wiki blur 保存期间同级 select 不 disabled（第一次点击即展开菜单），选中项排队执行', async () => {
    const store = makeStore()
    const resolvers: Array<(v: SaveResult) => void> = []
    const save = vi.fn(
      (_sid: string, _field: string, _value: string | null) => new Promise<SaveResult>((resolve) => { resolvers.push(resolve) }),
    )
    const host = await mountPanel(store, save)
    const input = host.querySelector('[data-field="wiki"] input') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/new/wiki')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    expect(save).toHaveBeenCalledTimes(1)

    const select = host.querySelector('[data-strategy-select="productType"]') as HTMLButtonElement
    expect(select.disabled).toBe(false)
    await act(async () => { select.click() })
    expect(select.getAttribute('aria-expanded')).toBe('true')
    const alpha = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.trim() === 'alpha') as HTMLElement | undefined
    expect(alpha).toBeDefined()
    await act(async () => { alpha?.click() })
    // 选中项排队，不与当前 save 并发
    expect(save).toHaveBeenCalledTimes(1)
    await act(async () => { resolvers[0]?.({ ok: true }); await Promise.resolve(); await Promise.resolve() })
    await act(async () => { await Promise.resolve() })
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenNthCalledWith(2, 'session-1', 'productType', 'alpha')
    await act(async () => { resolvers[1]?.({ ok: true }); await Promise.resolve() })
  })

  it('BUG-1211：A→B→A 后旧 save resolve 不得解掉新 save 的 busy', async () => {
    const store = createStartupStore()
    store.set({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, wiki: '/oldA' }, options: EMPTY_STARTUP_OPTIONS }, asSessionId('A'))
    store.set({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, wiki: '/oldB' }, options: EMPTY_STARTUP_OPTIONS }, asSessionId('B'))
    const resolvers: Array<(v: SaveResult) => void> = []
    const calls: string[] = []
    const save = (sid: string, field: string, value: string | null): Promise<SaveResult> => {
      calls.push(`${sid}:${field}:${String(value)}`)
      return new Promise<SaveResult>((resolve) => { resolvers.push(resolve) })
    }
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    const props = (sessionId: string) => ({
      sessionId: asSessionId(sessionId),
      store,
      load: async () => {},
      save,
      reset: async () => ({ ok: true as const }),
      useTabInfo: () => makeTabInfo('t'),
      t: tZh,
      compact: true,
    })
    const render = async (sessionId: string): Promise<void> => {
      await act(async () => { mounted?.render(createElement(StrategyPanel, props(sessionId))) })
    }
    await render('A')
    const input = (): HTMLInputElement => host.querySelector('[data-field="wiki"] input') as HTMLInputElement
    const editAndBlur = async (value: string): Promise<void> => {
      await act(async () => {
        const el = input()
        el.focus()
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.blur()
      })
      await act(async () => { await Promise.resolve() })
    }
    await editAndBlur('/newA1')
    expect(resolvers).toHaveLength(1)
    expect(input().disabled).toBe(true)

    await render('B')
    await render('A')
    await editAndBlur('/newA2')
    expect(calls).toEqual(['A:wiki:/newA1', 'A:wiki:/newA2'])
    expect(resolvers).toHaveLength(2)

    // 旧 save resolve：不得解掉新 save 的 busy
    await act(async () => { resolvers[0]?.({ ok: true }); await Promise.resolve(); await Promise.resolve() })
    expect(input().disabled).toBe(true)
    await act(async () => { resolvers[1]?.({ ok: true }); await Promise.resolve() })
  })

  // 盲审 blocker：保存失败时不得自动执行排队的 select 动作并清掉失败提示。
  it('BUG-1192 盲审：wiki 保存失败后排队动作不自动执行，失败提示保留', async () => {
    const store = makeStore()
    const resolvers: Array<(v: SaveResult) => void> = []
    const save = vi.fn(
      (_sid: string, _field: string, _value: string | null) =>
        new Promise<SaveResult>((resolve) => { resolvers.push(resolve) }),
    )
    const host = await mountPanel(store, save)
    const input = host.querySelector('[data-field="wiki"] input') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/new/wiki')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    const select = host.querySelector('[data-strategy-select="productType"]') as HTMLButtonElement
    await act(async () => { select.click() })
    const alpha = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.trim() === 'alpha') as HTMLElement | undefined
    await act(async () => { alpha?.click() })
    expect(save).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolvers[0]?.({ ok: false, message: 'disk busy' })
      await Promise.resolve(); await Promise.resolve()
    })
    await act(async () => { await Promise.resolve() })
    expect(save).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain('disk busy')
  })
  // 负例留证 2026-12-27：in-flight 时 pendingCommitRef 单槽覆盖 → 连选 productType/deliveryMode 前一项丢失，BUG-1234 用例红；队列逐条 drain 后绿。BUG-1234
  // 负例留证 2026-12-27：optionsUnreadable 时用 EMPTY options 判 invalid → 已存值误报「公司内容里已经没有这个值」，BUG-1235 用例红；跳过 invalid 后绿。BUG-1235
  // 负例留证 2026-12-27：StrategyPanel 不看 face.loaded → 首读前渲染「自动」假值与 noOptions，BUG-1236 用例红；loaded=false 只出加载中文案后绿。BUG-1236
  it('BUG-1234：在途保存时连选 productType 与 deliveryMode，两项按序都发出（单槽不覆盖）', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: 'old/wiki' },
      options: { ...EMPTY_STARTUP_OPTIONS, productTypes: ['alpha'], deliveryModes: ['gamma'] },
    })
    const resolvers: Array<(v: SaveResult) => void> = []
    const save = vi.fn((_sid: string, _field: string, _value: string | null) =>
      new Promise<SaveResult>((resolve) => { resolvers.push(resolve) }))
    const host = await mountPanel(store, save)
    const input = host.querySelector('[data-field="wiki"] input') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/new/wiki')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    expect(save).toHaveBeenCalledTimes(1)

    await act(async () => { (host.querySelector('[data-strategy-select="productType"]') as HTMLButtonElement).click() })
    const alpha = [...document.body.querySelectorAll('[role="menuitem"]')]
      .find(el => el.textContent?.trim() === 'alpha') as HTMLElement | undefined
    expect(alpha).toBeDefined()
    await act(async () => { alpha?.click() })
    await act(async () => { (host.querySelector('[data-strategy-select="deliveryMode"]') as HTMLButtonElement).click() })
    const gamma = [...document.body.querySelectorAll('[role="menuitem"]')]
      .find(el => el.textContent?.trim() === 'gamma') as HTMLElement | undefined
    expect(gamma).toBeDefined()
    await act(async () => { gamma?.click() })
    expect(save).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolvers[0]?.({ ok: true })
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
    })
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenNthCalledWith(2, 'session-1', 'productType', 'alpha')
    await act(async () => {
      resolvers[1]?.({ ok: true })
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
    })
    expect(save).toHaveBeenCalledTimes(3)
    expect(save).toHaveBeenNthCalledWith(3, 'session-1', 'deliveryMode', 'gamma')
    await act(async () => { resolvers[2]?.({ ok: true }); await Promise.resolve() })
  })

  it('BUG-1235：options unreadable 时已存值不再误报 invalid，只出 unreadable 横幅', () => {
    const html = render(
      { ...EMPTY_STARTUP_SETTINGS, productType: 'business-software', deliveryMode: 'standard' },
      EMPTY_STARTUP_OPTIONS,
      zh,
      'unreadable',
    )
    expect(html).toContain(zh['strategy.optionsUnreadable'])
    expect(html).not.toContain(zh['strategy.invalid'])
  })

  it('BUG-1236：loaded=false 只显示加载中，不显示「自动」值行 / noOptions', () => {
    const html = render(EMPTY_STARTUP_SETTINGS, EMPTY_STARTUP_OPTIONS, zh, null, null, false)
    expect(html).toContain(zh['strategy.loading'])
    expect(html).not.toContain(zh['strategy.noOptions'])
    expect(html).not.toContain('data-field="wiki"')
  })

  it('Wave 3 UI-27/29/31: IME Escape guard, aria-labelledby includes valueId, load failure shows retry', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: '/base/wiki', productType: 'b2b' },
      options: {
        productTypes: ['b2b'],
        deliveryModes: ['productized'],
        wikiTemplate: '',
        wikiCheck: { ok: true, value: null, problem: null, location: null, checkedAt: null },
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(StrategyPanel, {
        sessionId: asSessionId('session-1'),
        store,
        floatTab: () => {},
        unfloatTab: () => {},
        useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab1' }),
        load: async () => {},
        save: async () => ({ ok: true as const }),
        reset: async () => ({ ok: true as const }),
        t: translator(zh),
      }))
    })
    const selectBtn = host.querySelector('[data-strategy-select="productType"]') as HTMLButtonElement
    const labelledBy = (selectBtn.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
    expect(labelledBy.length).toBe(2)
    expect(document.getElementById(labelledBy[1]!)?.textContent?.trim()).toBeTruthy()

    const input = host.querySelector('input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/ime/draft')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }))
    })
    expect(input.value).toBe('/ime/draft')
    act(() => { root.unmount() })
    host.remove()

    // Load rejection surfaces error + retry button instead of infinite loading
    const unloaded = createStartupStore()
    let loadCalls = 0
    const retryHost = document.createElement('div')
    document.body.append(retryHost)
    const retryRoot = createRoot(retryHost)
    await act(async () => {
      retryRoot.render(createElement(StrategyPanel, {
        sessionId: asSessionId('s-retry'),
        store: unloaded,
        floatTab: () => {},
        unfloatTab: () => {},
        useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab-retry' }),
        load: async (sid) => {
          loadCalls += 1
          if (loadCalls === 1) throw new Error('disk timeout')
          unloaded.set({ loaded: true, settings: EMPTY_STARTUP_SETTINGS, options: EMPTY_STARTUP_OPTIONS }, sid)
        },
        save: async () => ({ ok: true as const }),
        reset: async () => ({ ok: true as const }),
        t: translator(zh),
      }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(retryHost.querySelector('[data-strategy-load-error]')?.textContent).toContain('disk timeout')
    const retryBtn = retryHost.querySelector('[data-strategy-retry]') as HTMLButtonElement
    await act(async () => { retryBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(loadCalls).toBe(2)
    expect(retryHost.querySelector('[data-strategy-load-error]')).toBeNull()
    act(() => { retryRoot.unmount() })
    retryHost.remove()
  })

  it('load rejection after unmount is ignored', async () => {
    let rejectLoad!: (error: Error) => void
    const pending = new Promise<void>((_resolve, reject) => { rejectLoad = reject })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(StrategyPanel, {
          sessionId: asSessionId('s-unmount-load'),
          store: createStartupStore(),
          floatTab: () => {},
          unfloatTab: () => {},
          useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab-unmount' }),
          load: () => pending,
          save: async () => ({ ok: true as const }),
          reset: async () => ({ ok: true as const }),
          t: translator(zh),
        }))
      })
      act(() => { root.unmount() })
      await act(async () => {
        rejectLoad(new Error('late load boom'))
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(host.textContent).toBe('')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('blurring an emptied wiki field saves null', async () => {
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: '/w' },
      options: EMPTY_STARTUP_OPTIONS,
    })
    const save = vi.fn(async () => ({ ok: true as const }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(StrategyPanel, {
          sessionId: asSessionId('s-empty-wiki'),
          store,
          load: async () => {},
          save,
          reset: async () => ({ ok: true as const }),
          floatTab: () => {},
          unfloatTab: () => {},
          useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab-empty-wiki' }),
          t: translator(zh),
        }))
      })
      const input = host.querySelector('[data-field="wiki"] input') as HTMLInputElement
      await act(async () => {
        input.focus()
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '')
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.blur()
      })
      expect(save).toHaveBeenCalledWith('s-empty-wiki', 'wiki', null)
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('save rejection after unmount is ignored', async () => {
    let rejectSave!: (error: Error) => void
    const save = vi.fn(() => new Promise<SaveResult>((_resolve, reject) => { rejectSave = reject }))
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: '/w' },
      options: EMPTY_STARTUP_OPTIONS,
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(StrategyPanel, {
          sessionId: asSessionId('s-unmount-save'),
          store,
          load: async () => {},
          save,
          reset: async () => ({ ok: true as const }),
          floatTab: () => {},
          unfloatTab: () => {},
          useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', { tabId: 'tab-unmount-save' }),
          t: translator(zh),
        }))
      })
      const input = host.querySelector('[data-field="wiki"] input') as HTMLInputElement
      await act(async () => {
        input.focus()
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/late')
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.blur()
      })
      act(() => { root.unmount() })
      await act(async () => {
        rejectSave(new Error('late save boom'))
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(host.textContent).toBe('')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

})
