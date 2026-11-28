/**
 * 右栏 2 合一集成页签共享子视图状态仓（W1 收敛：作战室 + 档案室）。
 * 供 OpsHub（作战室）/ ArchiveHub（档案室）顶部分段切换与外部快捷打开定位到特定子面板。
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'

export type HubId = 'ops' | 'archive'
export type OpsSection = 'presence' | 'attention' | 'board' | 'dag'
export type ArchiveSection = 'deliverables' | 'ledger'

export interface HubSubViewState {
  readonly ops: OpsSection
  readonly archive: ArchiveSection
}

export interface HubSubViewStore {
  readonly store: SnapshotStore<HubSubViewState>
  select<K extends HubId>(hub: K, section: HubSubViewState[K]): void
}

const INITIAL_HUB_STATE: HubSubViewState = {
  ops: 'presence',
  archive: 'deliverables',
}

/** 创建二合一右栏集成页签子视图仓。 */
export function createHubSubViewStore(): HubSubViewStore {
  const store = createSnapshotStore<HubSubViewState>(INITIAL_HUB_STATE)
  return {
    store,
    select(hub, section) {
      const current = store.getSnapshot()
      if (current[hub] === section) return
      store.set({ ...current, [hub]: section })
    },
  }
}
