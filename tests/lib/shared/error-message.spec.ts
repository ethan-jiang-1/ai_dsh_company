import { describe, expect, it } from 'vitest'
import { errorMessage } from '../../../packages/company-pack/src/lib/shared/error-message.ts'

describe('errorMessage：统一提取 unknown 异常消息', () => {
  it('Error 实例返回 message，非 Error 值安全转字符串', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom')
    expect(errorMessage('plain text')).toBe('plain text')
    expect(errorMessage(42)).toBe('42')
    expect(errorMessage(null)).toBe('null')
    expect(errorMessage(undefined)).toBe('undefined')
  })
})
