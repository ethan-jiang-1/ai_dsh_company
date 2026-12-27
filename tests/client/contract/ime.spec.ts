import { describe, expect, it } from 'vitest'
import { isImeComposing } from '../../../packages/company-pack/src/client/contract/ime.ts'

describe('isImeComposing', () => {
  it('detects nativeEvent.isComposing and top-level isComposing', () => {
    expect(isImeComposing({ nativeEvent: { isComposing: true } })).toBe(true)
    expect(isImeComposing({ isComposing: true })).toBe(true)
  })

  it('detects legacy keyCode 229 on event or nativeEvent', () => {
    expect(isImeComposing({ keyCode: 229 })).toBe(true)
    expect(isImeComposing({ nativeEvent: { keyCode: 229 } })).toBe(true)
  })

  it('returns false when neither composition flag nor keyCode 229 is present', () => {
    expect(isImeComposing({})).toBe(false)
    expect(isImeComposing({ isComposing: false, keyCode: 13, nativeEvent: { isComposing: false, keyCode: 13 } })).toBe(false)
  })
})
