import { describe, expect, it } from 'vitest'
import {
  mergeAsksCapped,
  reconcilePendingAttention,
} from '../../../packages/company-pack/src/client/contract/attention-reconcile.ts'
import type { AttentionItem } from '../../../packages/company-pack/src/lib/presence/attention.ts'

function item(id: string, jumpTo: string, kind: AttentionItem['kind'] = 'question'): AttentionItem {
  return {
    id,
    kind,
    who: 'ceo',
    what: id,
    jumpTo,
    time: 100,
  }
}

describe('attention-reconcile shared contract', () => {
  it('filters completions, excluded jumpTargets, and custom accept predicates', () => {
    const historyItems = [
      item('q1', 'sess-1', 'question'),
      item('c1', 'sess-2', 'completion'),
      item('q2', 'sess-3', 'question'),
      item('q3', 'sess-4', 'question'),
    ]
    const filtered = reconcilePendingAttention({
      live: [],
      historyItems,
      excludedIds: new Set(['sess-3']),
      excludeCompletions: true,
      accept: entry => entry.jumpTo !== 'sess-4',
    })
    expect(filtered.map(entry => entry.id)).toEqual(['q1'])
  })

  it('merges asks-capped counts using max to avoid double-counting lead', () => {
    expect(mergeAsksCapped(3, 1)).toBe(3)
    expect(mergeAsksCapped(1, 5)).toBe(5)
    expect(mergeAsksCapped(0, 0)).toBe(0)
  })
})
