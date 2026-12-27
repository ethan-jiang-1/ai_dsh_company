import { describe, expect, it } from 'vitest'
import { errorMessage, isAbortError, isMissingFileError } from '../../../packages/company-pack/src/lib/shared/error-message.ts'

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
})
