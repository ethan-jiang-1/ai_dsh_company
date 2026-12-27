/**
 * Host 语言桥（Phase A3）：偏好解析、状态通知、settings 绑定。
 *
 * 证明边界：不证明真 settings 服务的网络时序（→ 真启动）；这里钉住纯判据与桥的接线。
 */
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emitTypedHostEvent, provideTypedService } from '../../support/typed-host-fixtures.ts'
import {
  bindSettings, createCompanyLanguage, createCompanyLanguageState, languageFromPreference, resultLabelFor,
} from '../../../packages/company-pack/src/host/language/company-language.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

describe('resultLabelFor', () => {
  it('成品结果 zh/en 映射；未知值原样', () => {
    expect(resultLabelFor('accepted', 'zh')).toBe('已采纳')
    expect(resultLabelFor('accepted', 'en')).toBe('Accepted')
    expect(resultLabelFor('in-progress', 'zh')).toBe('进行中')
    expect(resultLabelFor('unknown', 'zh')).toBe('unknown')
  })
})

describe('languageFromPreference', () => {
  it('把 zh/en 变体归到对应语言，外部语言回落 en，缺失回落 zh', () => {
    const cases = [
      [undefined, 'zh'],
      ['', 'zh'],
      ['zh', 'zh'],
      ['zh-CN', 'zh'],
      ['en', 'en'],
      ['en-US', 'en'],
      ['ja', 'en'],
      ['pt-BR', 'en'],
    ] as const
    for (const [value, expected] of cases) {
      expect(languageFromPreference(value), String(value)).toBe(expected)
    }
  })
})

describe('createCompanyLanguageState', () => {
  it('默认 zh；set 去重通知；text 按当前语言选句', () => {
    const state = createCompanyLanguageState()
    const listener = vi.fn()
    const off = state.subscribe(listener)
    expect(state.current()).toBe('zh')
    expect(state.text('中', 'EN')).toBe('中')
    state.set('en')
    expect(state.current()).toBe('en')
    expect(state.text('中', 'EN')).toBe('EN')
    expect(listener).toHaveBeenCalledTimes(1)
    state.set('en')
    expect(listener).toHaveBeenCalledTimes(1)
    off()
    state.set('zh')
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('bindSettings', () => {
  it('服务出现时读 preference；locale 更新即重读；相同值不通知', async () => {
    const state = createCompanyLanguageState('zh')
    let preference: unknown = 'en'
    const settings = {
      describe: () => [{ ns: 'locale', value: { preference } }],
    }
    const ctx = new Context()
    provideTypedService(ctx, 'settings', settings)
    disposers.push(() => ctx.fiber.dispose())
    const listener = vi.fn()
    state.subscribe(listener)
    bindSettings(ctx, state)
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(state.current()).toBe('en')
    expect(listener).toHaveBeenCalledTimes(1)
    emitTypedHostEvent(ctx, 'settings/document-updated', 'locale')
    expect(listener).toHaveBeenCalledTimes(1)
    preference = 'zh'
    emitTypedHostEvent(ctx, 'settings/document-updated', 'locale')
    expect(state.current()).toBe('zh')
    expect(listener).toHaveBeenCalledTimes(2)
    emitTypedHostEvent(ctx, 'settings/document-updated', 'other')
    expect(state.current()).toBe('zh')
  })

  it('没有 settings 服务或无 ctx.inject 也返回 zh 状态（不因极简组合抛错）', async () => {
    const minimalLang = Reflect.apply(createCompanyLanguage, undefined, [{}]) as ReturnType<typeof createCompanyLanguage>
    expect(minimalLang.current()).toBe('zh')
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    const state = createCompanyLanguage(ctx)
    expect(state.current()).toBe('zh')
  })

  it('settings 缺失/读取抛错或 value 非对象时保持 zh', async () => {
    const state = createCompanyLanguageState('zh')
    const badCtx = new Context()
    provideTypedService(badCtx, 'settings', { describe: () => [{ ns: 'locale', value: 'bad' }] })
    disposers.push(() => badCtx.fiber.dispose())
    bindSettings(badCtx, state)
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(state.current()).toBe('zh')

    const ctx = new Context()
    provideTypedService(ctx, 'settings', { describe: () => { throw new Error('not ready') } })
    disposers.push(() => ctx.fiber.dispose())
    bindSettings(ctx, state)
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(state.current()).toBe('zh')

    // scope.get('settings') returns undefined inside inject callback -> early return
    const undefState = createCompanyLanguageState('zh')
    const stubCtx = new Context()
    Object.assign(stubCtx, {
      inject: (_deps: readonly string[], fn: (scope: Context) => void) => { fn(stubCtx) },
    })
    vi.spyOn(stubCtx, 'get').mockReturnValue(undefined)
    bindSettings(stubCtx, undefState)
    expect(undefState.current()).toBe('zh')
  })
})
