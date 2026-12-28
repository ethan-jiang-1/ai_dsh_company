import { describe, expect, it } from 'vitest'
import { boundedFromCount, emptyBounded, takeBounded } from '../../../packages/company-pack/src/lib/shared/bounded.ts'

describe('bounded helpers', () => {
  it('takeBounded slices head/tail and computes exact capped/truncated counts', () => {
    expect(takeBounded([1, 2, 3, 4], 2)).toEqual({ items: [1, 2], total: 4, capped: 2, truncated: true })
    expect(takeBounded([1, 2, 3, 4], 2, 'tail')).toEqual({ items: [3, 4], total: 4, capped: 2, truncated: true })
    expect(takeBounded([1, 2], 5)).toEqual({ items: [1, 2], total: 2, capped: 0, truncated: false })
    expect(takeBounded([1, 2], Number.NaN)).toEqual({ items: [], total: 2, capped: 2, truncated: true })
    expect(takeBounded([1, 2], Number.POSITIVE_INFINITY)).toEqual({ items: [1, 2], total: 2, capped: 0, truncated: false })
    expect(takeBounded([1, 2], -3)).toEqual({ items: [], total: 2, capped: 2, truncated: true })
  })

  it('emptyBounded and boundedFromCount handle normal and degenerate totals', () => {
    expect(emptyBounded<string>()).toEqual({ items: [], total: 0, capped: 0, truncated: false })
    expect(boundedFromCount(['a', 'b'], 5)).toEqual({ items: ['a', 'b'], total: 5, capped: 3, truncated: true })
    expect(boundedFromCount(['a', 'b'], 2)).toEqual({ items: ['a', 'b'], total: 2, capped: 0, truncated: false })
    expect(boundedFromCount(['a', 'b'], 1)).toEqual({ items: ['a', 'b'], total: 2, capped: 0, truncated: false })
    expect(boundedFromCount(['a', 'b'], Number.NaN)).toEqual({ items: ['a', 'b'], total: 2, capped: 0, truncated: false })
    expect(boundedFromCount(['a', 'b'], Number.POSITIVE_INFINITY)).toEqual({ items: ['a', 'b'], total: 2, capped: 0, truncated: false })
  })
})
