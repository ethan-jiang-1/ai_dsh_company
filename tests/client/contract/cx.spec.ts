import { describe, expect, it } from 'vitest'
import { cx } from '../../../packages/company-pack/src/client/contract/cx.ts'

describe('cx', () => {
  it('joins non-empty strings and skips false/null/undefined/empty values', () => {
    expect(cx('a', false, null, undefined, '', 'b', 'c')).toBe('a b c')
    expect(cx()).toBe('')
  })
})
