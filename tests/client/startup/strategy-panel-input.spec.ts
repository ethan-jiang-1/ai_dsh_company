// @vitest-environment happy-dom
// 负例留证 2026-11-27：去掉 StrategyPanel 按 sessionId 重置 error 与 StrategyRow key ⇒ 切会话保留上一会话保存报错与未提交 wiki 草稿（BUG-394）；还原后绿。BUG-394
/**
 * 策略面板 wiki 输入的受控语义。
 *
 * 现场：填 `wiki` → 保存生效 → 点「恢复自动」（盘上已 null）→ 输入框仍显示 `wiki`；
 * 再点一下输入框（不改字）失焦 → 旧值被写回，重置等于被撤销。
 * 判据：输入框跟着 store 走；与 store 相同的值失焦不产生任何写入。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StrategyPanel } from '../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { createStartupStore, type StartupStore } from '../../../packages/company-pack/src/client/startup/startup-store.ts'
import { zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

const t = ((key: CompanyKey, params?: Record<string, string | number>) => {
  const template = String(zh[key])
  return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
}) as CompanyT

async function mountWith(store: StartupStore, save: (field: string, value: string | null) => Promise<{ ok: boolean }>) {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => {
    mounted?.render(createElement(StrategyPanel, {
      sessionId: 'session-1',
      store,
      load: async () => {},
      save,
      reset: async () => ({ ok: true }),
      floatTab: () => {},
      unfloatTab: () => {},
      useTabInfo: () => ({ tab: { id: 'tab1', contentId: 'dsh-company-pack/strategy' }, layout: 'dock' }),
      t,
    } as never))
  })
  return host
}

const wikiInput = (host: HTMLElement): HTMLInputElement => {
  const input = host.querySelector('.wk-strategy-input input, input.wk-strategy-input')
  if (input === null) throw new Error('wiki input not found')
  return input as HTMLInputElement
}

// 负例留证 2026-11-22：把输入换回 defaultValue（非受控）后 `vitest run tests/client/startup/strategy-panel-input.spec.ts` 1 failed（重置后仍显示旧值）；还原后 3/3 绿。BUG-301
describe('策略 wiki 输入：受控（BUG-301）', () => {
  it('store 重置为 null 后输入框清空（不是还留着旧值）', async () => {
    const store = createStartupStore({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, wiki: 'wiki' }, options: EMPTY_STARTUP_OPTIONS })
    const host = await mountWith(store, async () => ({ ok: true }))
    expect(wikiInput(host).value).toBe('wiki')
    await act(async () => { store.set({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, wiki: null }, options: EMPTY_STARTUP_OPTIONS }) })
    expect(wikiInput(host).value).toBe('')
  })

  it('与 store 相同的值失焦 ⇒ 不写回（碰一下输入框不能撤销重置）', async () => {
    const save = vi.fn(async () => ({ ok: true }))
    const store = createStartupStore({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, wiki: null }, options: EMPTY_STARTUP_OPTIONS })
    const host = await mountWith(store, save)
    const input = wikiInput(host)
    await act(async () => { input.dispatchEvent(new Event('focusout', { bubbles: true })) })
    expect(save).not.toHaveBeenCalled()
  })

  it('改了字再失焦 ⇒ 写入新值（受控不等于不可编辑）', async () => {
    const save = vi.fn(async () => ({ ok: true }))
    const store = createStartupStore({ loaded: true, settings: { ...EMPTY_STARTUP_SETTINGS, wiki: null }, options: EMPTY_STARTUP_OPTIONS })
    const host = await mountWith(store, save)
    const input = wikiInput(host)
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, 'wiki')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new Event('focusout', { bubbles: true })) })
    expect(save).toHaveBeenCalledWith('session-1', 'wiki', 'wiki')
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
      sessionId,
      store,
      load: async () => {},
      save,
      reset: async () => ({ ok: true }),
      floatTab: () => {},
      unfloatTab: () => {},
      useTabInfo: () => ({ tab: { id: 'tab1', contentId: 'dsh-company-pack/strategy' }, layout: 'dock' }),
      t,
    } as never)

    await act(async () => { mounted?.render(renderFor('sess-1')) })
    const selectTrigger = host.querySelector('[data-strategy-select="productType"]') as HTMLButtonElement
    expect(selectTrigger).not.toBeNull()
    await act(async () => { selectTrigger.click() })
    const autoItem = document.body.querySelector('[role="menuitem"]') as HTMLElement | null
    expect(autoItem).not.toBeNull()
    await act(async () => { autoItem!.click() })
    expect(host.textContent).toContain('save failed err')

    const input = wikiInput(host)
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, 'unsaved-draft-s1')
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
    let releaseSave!: (v: { ok: true }) => void
    const save = vi.fn(async (sessionId: string, field: string, value: string | null) => {
      saveCalls.push({ sessionId, field, value })
      if (value === '/block-race') {
        return new Promise<{ ok: true }>((resolve) => { releaseSave = resolve })
      }
      return { ok: true as const }
    })
    const reloadSignals: Array<{ sessionId: string; signal: AbortSignal }> = []
    const load = vi.fn(async (sessionId: string, signal: AbortSignal) => {
      reloadSignals.push({ sessionId, signal })
    })
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    const makeTrans = (dict: Record<CompanyKey, string>) => ((key: CompanyKey, params?: Record<string, string | number>) => {
      const tpl = String(dict[key])
      return params === undefined ? tpl : tpl.replace(/\{(\w+)\}/g, (_m, n: string) => String(params[n] ?? ''))
    }) as CompanyT
    const { en: enDict } = await import('../../../packages/company-pack/src/client/locales.ts')

    const renderPanel = (sessionId: string, trans: CompanyT = t) => createElement(StrategyPanel, {
      sessionId,
      store,
      load,
      save,
      reset: async () => ({ ok: true }),
      floatTab: () => {},
      unfloatTab: () => {},
      useTabInfo: () => ({ tab: { id: 'tab1', contentId: 'dsh-company-pack/strategy' }, layout: 'dock' }),
      t: trans,
    } as never)

    await act(async () => { mounted?.render(renderPanel('s-1')) })

    // 1. wiki 标签通过 label htmlFor 绑定原生 input，且状态徽标在独立 .wk-strategy-meta-row
    const input = wikiInput(host)
    expect(input.id).not.toBe('')
    const wikiLabel = host.querySelector(`label[for="${input.id}"]`)
    expect(wikiLabel?.textContent).toContain(zh['strategy.field.wiki'])
    const controlRow = host.querySelector('[data-field="wiki"] .wk-strategy-row-control')!
    expect(controlRow.querySelector('.wk-strategy-auto-tag')).toBeNull()
    expect(host.querySelector('[data-field="wiki"] .wk-strategy-meta-row')?.textContent).toContain(zh['strategy.wiki.inside'])

    // 2. IME 输入期间按 Enter 不触发保存，Escape 恢复草稿
    const blurSpy = vi.spyOn(input, 'blur')
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, '/draft-edited')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))
    })
    expect(blurSpy).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(input.value).toBe('/w')

    // 3. 改脏草稿后直接点「自动」按钮，onBlur 避让不把脏草稿抢先保存
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, '/dirty-before-clear')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const clearBtn = host.querySelector('.wk-strategy-clear') as HTMLButtonElement
    await act(async () => {
      clearBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: clearBtn }))
      clearBtn.click()
      await Promise.resolve()
    })
    expect(saveCalls).toEqual([{ sessionId: 's-1', field: 'wiki', value: null }])

    // 4. 在途锁 + 切会话中止：上一会话在途保存完成后不写回当前会话报错，也不发未追踪 reload
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, '/block-race')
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
    // 旧会话完成后不该为 s-1 追加新的未取消 reload
    expect(reloadSignals.slice(countBeforeSwitch).some(r => r.sessionId === 's-1')).toBe(false)

    // 5. 报错存状态码/原文，切换英文后实时重译（不卡死中文 prefix）
    save.mockResolvedValueOnce({ ok: false, message: 'disk busy' } as never)
    const s2Trigger = host.querySelector('[data-strategy-select="productType"]') as HTMLButtonElement
    await act(async () => { s2Trigger.click() })
    await act(async () => { (document.body.querySelector('[role="menuitem"]') as HTMLElement).click() })
    expect(host.querySelector('.wk-strategy-error')?.textContent).toContain('没保存上：disk busy')
    await act(async () => { mounted?.render(renderPanel('s-2', makeTrans(enDict))) })
    expect(host.querySelector('.wk-strategy-error')?.textContent).toContain('Not saved: disk busy')
  })
})
