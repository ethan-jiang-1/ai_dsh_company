import { describe, expect, it } from 'vitest'
import {
  cordisEffectFn,
  cordisGetService,
  cordisInjectFn,
  isCordisFiberInactive,
} from '../../../packages/company-pack/src/host/shared/cordis-introspect.ts'

describe('cordis-introspect：安全探测可选 Cordis 运行态能力', () => {
  it('cordisGetService：正常调用、缺失 get、抛出 Error 归 undefined，非 Error 异常原样抛出', () => {
    const okCtx = { get: (name: string) => (name === 'tools' ? { ok: true } : undefined) }
    expect(cordisGetService(okCtx, 'tools')).toEqual({ ok: true })
    expect(cordisGetService(okCtx, 'missing')).toBeUndefined()
    expect(cordisGetService({}, 'tools')).toBeUndefined()
    expect(cordisGetService(null, 'tools')).toBeUndefined()

    const throwingErrorCtx = { get: () => { throw new Error('disposed') } }
    expect(cordisGetService(throwingErrorCtx, 'tools')).toBeUndefined()

    const throwingGetterCtx = Object.defineProperty({}, 'get', {
      get() { throw new Error('getter failed') },
    })
    expect(cordisGetService(throwingGetterCtx, 'tools')).toBeUndefined()

    const throwingNonErrorCtx = { get: () => { throw 'raw-string-boom' } }
    expect(() => cordisGetService(throwingNonErrorCtx, 'tools')).toThrow('raw-string-boom')
  })

  it('cordisEffectFn / cordisInjectFn：仅在函数存在时返回并容忍非对象 ctx', () => {
    const effect = () => () => {}
    const inject = () => 'ok'
    const ctx = { effect, inject }
    expect(cordisEffectFn(ctx)).toBe(effect)
    expect(cordisInjectFn(ctx)).toBe(inject)
    expect(cordisEffectFn({})).toBeUndefined()
    expect(cordisInjectFn({})).toBeUndefined()
    expect(cordisEffectFn(null)).toBeUndefined()
    expect(cordisInjectFn(null)).toBeUndefined()
  })

  it('isCordisFiberInactive：uid=null 或 state>=3 判失活；活跃态或无 fiber 判 false', () => {
    expect(isCordisFiberInactive(null)).toBe(false)
    expect(isCordisFiberInactive({})).toBe(false)
    expect(isCordisFiberInactive({ fiber: { uid: 1, state: 2 } })).toBe(false)
    expect(isCordisFiberInactive({ fiber: { uid: null, state: 2 } })).toBe(true)
    expect(isCordisFiberInactive({ fiber: { uid: 1, state: 3 } })).toBe(true)
    expect(isCordisFiberInactive({ fiber: { uid: 1, state: 4 } })).toBe(true)
  })
})
