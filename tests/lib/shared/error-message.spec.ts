import { describe, expect, it, vi } from 'vitest'
import {
  errorMessage,
  isAbortError,
  isMissingFileError,
  isStorageAccessError,
  rethrowUnlessParseError,
  rethrowUnlessSyntaxError,
  warnUnlessAbort,
  warnUnlessLockContention,
  warnUnlessMissingFile,
  warnUnlessParseOrMissingFile,
  warnUnlessParseOrStorageError,
  warnUnlessStorageBlocked,
  warnUnlessSyntaxError,
} from '../../../packages/company-pack/src/lib/shared/error-message.ts'

describe('errorMessage：统一提取 unknown 异常消息', () => {
  it('Error 实例返回 message，非 Error 值安全转字符串', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom')
    expect(errorMessage('plain text')).toBe('plain text')
    expect(errorMessage(42)).toBe('42')
    expect(errorMessage(null)).toBe('null')
    expect(errorMessage(undefined)).toBe('undefined')
  })
})

describe('isAbortError / isMissingFileError：双面纯错误谓词', () => {
  it('isAbortError 识别 AbortError 与 ABORT_ERR，放行普通错误与非对象', () => {
    expect(isAbortError(null)).toBe(false)
    expect(isAbortError('AbortError')).toBe(false)
    expect(isAbortError(new Error('boom'))).toBe(false)
    expect(isAbortError({ name: 'AbortError' })).toBe(true)
    expect(isAbortError({ code: 'ABORT_ERR' })).toBe(true)
  })

  it('isMissingFileError 识别 ENOENT 与 ENOTDIR，放行 EACCES 与非对象', () => {
    expect(isMissingFileError(null)).toBe(false)
    expect(isMissingFileError('ENOENT')).toBe(false)
    expect(isMissingFileError({ code: 'ENOENT' })).toBe(true)
    expect(isMissingFileError({ code: 'ENOTDIR' })).toBe(true)
    expect(isMissingFileError({ code: 'EACCES' })).toBe(false)
  })

  it('isStorageAccessError 识别 SecurityError 与 QuotaExceededError，放行其他异常', () => {
    expect(isStorageAccessError(null)).toBe(false)
    expect(isStorageAccessError('SecurityError')).toBe(false)
    expect(isStorageAccessError({ name: 'SecurityError' })).toBe(true)
    expect(isStorageAccessError({ name: 'QuotaExceededError' })).toBe(true)
    expect(isStorageAccessError(new Error('other'))).toBe(false)
  })
})

describe('catch-policy helpers：单源告警与重抛策略', () => {
  it('warnUnlessMissingFile / warnUnlessAbort 过滤预期错误并默认走 console.warn', () => {
    const warn = vi.fn()
    warnUnlessMissingFile('fs', { code: 'ENOENT' }, warn)
    warnUnlessMissingFile('fs', { code: 'EACCES', message: 'denied' }, warn)
    warnUnlessAbort('net', { name: 'AbortError' }, warn)
    warnUnlessAbort('net', new Error('reset'), warn)
    expect(warn.mock.calls).toEqual([
      ['[fs] [object Object]'],
      ['[net] reset'],
    ])

    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      warnUnlessMissingFile('host', new Error('io'))
      expect(spy).toHaveBeenCalledWith('[host] io')
    } finally {
      spy.mockRestore()
    }
  })

  it('warnUnlessStorageBlocked / warnUnlessParseOrStorageError / warnUnlessSyntaxError 正确过滤与告警', () => {
    const warn = vi.fn()
    warnUnlessStorageBlocked('store', { name: 'SecurityError' }, warn)
    warnUnlessStorageBlocked('store', { name: 'QuotaExceededError' }, warn)
    warnUnlessStorageBlocked('store', new Error('boom'), warn)

    warnUnlessParseOrStorageError('load', new SyntaxError('bad json'), warn)
    warnUnlessParseOrStorageError('load', { name: 'SecurityError' }, warn)
    warnUnlessParseOrStorageError('load', new Error('corrupt'), warn)

    warnUnlessSyntaxError('card', new SyntaxError('plain text'), warn)
    warnUnlessSyntaxError('card', new RangeError('overflow'), warn)

    expect(warn.mock.calls).toEqual([
      ['[store] boom'],
      ['[load] corrupt'],
      ['[card] overflow'],
    ])
  })

  it('rethrowUnlessSyntaxError / rethrowUnlessParseError 仅放行预期解析异常', () => {
    expect(() => { rethrowUnlessSyntaxError(new SyntaxError('bad')) }).not.toThrow()
    expect(() => { rethrowUnlessSyntaxError(new TypeError('bug')) }).toThrow(TypeError)

    expect(() => { rethrowUnlessParseError(new SyntaxError('bad')) }).not.toThrow()
    expect(() => { rethrowUnlessParseError(new URIError('bad %')) }).not.toThrow()
    expect(() => { rethrowUnlessParseError(new RangeError('bug')) }).toThrow(RangeError)
  })

  it('warnUnlessParseOrMissingFile / warnUnlessLockContention 过滤预期错误并告警意外错误', () => {
    const warn = vi.fn()
    warnUnlessParseOrMissingFile('exp', new SyntaxError('bad'), warn)
    warnUnlessParseOrMissingFile('exp', { code: 'ENOENT' }, warn)
    warnUnlessParseOrMissingFile('exp', new Error('eacces'), warn)

    warnUnlessLockContention('lock', { code: 'EEXIST' }, warn)
    warnUnlessLockContention('lock', { code: 'ENOENT' }, warn)
    warnUnlessLockContention('lock', { code: 'EIO' }, warn)
    warnUnlessLockContention('lock', 'plain', warn)

    expect(warn.mock.calls).toEqual([
      ['[exp] eacces'],
      ['[lock] [object Object]'],
      ['[lock] plain'],
    ])
  })
})
