/** 总部当前分区 / 培养查看角色 / 焦点意图的 stores（W5 从 company-hq.tsx 抽出）。 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { RoleId } from '../../lib/shared/role-copy.ts'

export type HqSection = 'overview' | 'ledger' | 'strategy' | 'cultivation'
export type HqFocusTarget = 'strategy-panel'

export interface HqFocusIntent {
  readonly target: HqFocusTarget
  readonly nonce: number
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    'company.hq.cultivation.conversation': { kind: 'single'; scope: 'session' }
  }
}

export interface HqSectionStore {
  readonly store: SnapshotStore<HqSection>
  readonly cultivationRole: SnapshotStore<RoleId | null>
  readonly focusTarget: SnapshotStore<HqFocusIntent | null>
  select(section: HqSection): void
  selectCultivationRole(role: RoleId | null): void
  requestFocus(target: HqFocusTarget): void
  clearFocus(): void
}

/** 创建总部当前分区仓与培养查看角色仓。 */
export function createHqSectionStore(): HqSectionStore {
  const store = createSnapshotStore<HqSection>('overview')
  const cultivationRole = createSnapshotStore<RoleId | null>(null)
  const focusTarget = createSnapshotStore<HqFocusIntent | null>(null)
  let focusNonce = 0
  return {
    store,
    cultivationRole,
    focusTarget,
    select(section) { if (store.getSnapshot() !== section) store.set(section) },
    selectCultivationRole(role) { if (cultivationRole.getSnapshot() !== role) cultivationRole.set(role) },
    requestFocus(target) { focusNonce += 1; focusTarget.set({ target, nonce: focusNonce }) },
    clearFocus() { if (focusTarget.getSnapshot() !== null) focusTarget.set(null) },
  }
}

