/**
 * Shared pure reconciliation helper for live + history + stream pending attention items.
 * Consumed by both `ux/company-hq.tsx` and `tabs/AttentionTab.tsx` so deduplication,
 * exclusion filtering, and optional workspace scoping live in one contract module.
 */
import { mergeAttention, type AttentionItem, type LivePending } from '../../lib/presence/attention.ts'

export interface ReconcilePendingAttentionInput {
  readonly live: readonly LivePending[]
  readonly historyItems: readonly AttentionItem[]
  readonly excludedIds: ReadonlySet<string>
  readonly excludeCompletions?: boolean
  readonly accept?: (item: AttentionItem) => boolean
}

export function reconcilePendingAttention({
  live,
  historyItems,
  excludedIds,
  excludeCompletions = false,
  accept,
}: ReconcilePendingAttentionInput): readonly AttentionItem[] {
  return mergeAttention(live, historyItems).filter((item) => {
    if (excludeCompletions && item.kind === 'completion') return false
    if (excludedIds.has(item.jumpTo)) return false
    if (accept !== undefined && !accept(item)) return false
    return true
  })
}

export interface ReconcileSharedHistoryBoundaryInput {
  readonly ownAsksCapped: number
  readonly sharedBoundary: {
    readonly candidatesTotal: number
    readonly candidatesCapped: boolean
    readonly asksCapped: number
    readonly failed: number
    readonly window: 'none' | 'head' | 'tail'
    readonly subagentsCapped?: number | undefined
  }
}

/** Merge local `ownAsks` truncation with shared history boundary using `max` to avoid double-counting lead. */
export function mergeAsksCapped(ownAsksCapped: number, historyAsksCapped: number): number {
  return Math.max(ownAsksCapped, historyAsksCapped)
}
