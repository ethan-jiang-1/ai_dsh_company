/** 共享历史快照（switchableHistory）的 React 订阅 hook：company-hq 与 AttentionTab 共用。 */
import { useCallback, useSyncExternalStore } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { EMPTY_SHARED_HISTORY, type SharedHistorySnapshot } from './attention-source.ts'

export function useSharedHistorySnapshot(
  sharedHistory: ObservableSnapshot<SharedHistorySnapshot> | undefined,
): SharedHistorySnapshot {
  const subscribe = useCallback(
    (listener: () => void) => (sharedHistory === undefined ? () => {} : sharedHistory.subscribe(listener)),
    [sharedHistory],
  )
  const getSnapshot = useCallback(() => sharedHistory?.getSnapshot() ?? EMPTY_SHARED_HISTORY, [sharedHistory])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
