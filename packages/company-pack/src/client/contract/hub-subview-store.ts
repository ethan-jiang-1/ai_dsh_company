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
  /** 每次显式请求作战室分区（含重复触发同区，如 Alt+Shift+2 / 顶栏待拍板角标）递增，供 LiveMatterDesk 重新滚向目标锚点（BUG-596）。 */
  readonly opsRequestNonce?: number
  /** 一次性滚屏意图：滚动完成后由 `consumeOpsFocus()` 消费清零，防止后续切回/重挂载时意外跳滚。 */
  readonly opsFocusPending?: boolean
}

export interface HubSubViewStore {
  readonly store: SnapshotStore<HubSubViewState>
  select<K extends HubId>(hub: K, section: HubSubViewState[K]): void
  consumeOpsFocus(): void
}

const INITIAL_HUB_STATE: HubSubViewState = {
  ops: 'presence',
  archive: 'deliverables',
  opsRequestNonce: 0,
  opsFocusPending: false,
}

/** 创建二合一右栏集成页签子视图仓。 */
export function createHubSubViewStore(): HubSubViewStore {
  const store = createSnapshotStore<HubSubViewState>(INITIAL_HUB_STATE)
  return {
    store,
    select(hub, section) {
      const current = store.getSnapshot()
      if (hub === 'ops') {
        store.set({
          ...current,
          ops: section as OpsSection,
          opsRequestNonce: (current.opsRequestNonce ?? 0) + 1,
          opsFocusPending: true,
        })
        return
      }
      if (current[hub] === section) return
      store.set({ ...current, [hub]: section })
    },
    consumeOpsFocus() {
      const current = store.getSnapshot()
      if (current.opsFocusPending !== true) return
      store.set({ ...current, opsFocusPending: false })
    },
  }
}
