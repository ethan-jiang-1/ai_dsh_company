/** 右栏 Hub 与本案现场共享类型（打破 `company-hub-tabs.tsx` ↔ `live-matter-desk.tsx` 循环依赖）。 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { RoleId } from '../../lib/shared/role-copy.ts'
import type { Bounded } from '../../lib/shared/bounded.ts'
import type { AttentionOpenTarget, SessionPageFace } from '../contract/attention-history.ts'
import type { SharedHistorySnapshot } from '../contract/attention-source.ts'
import type { AttentionRegistry } from '../contract/attention-registry.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import type { FloatRectLike } from '../contract/float-geometry.ts'
import type { DeliverablesTabInjected } from '../contract/hq-views.ts'
import type { HubId, HubSubViewState } from '../contract/hub-subview-store.ts'
import type { CompanyDataInjected } from '../contract/use-company-data.ts'
import type { CompanyT } from '../locales.ts'

export interface LiveDraftEntry {
  readonly path: string
  readonly slug: string
  readonly fileName: string
}

/** BUG-1248：过程草稿列表的边界结果（复用共享 Bounded<T>，items 封顶 8，capped/truncated 不静默）。 */
export type LiveDraftList = Bounded<LiveDraftEntry>

/** 成员点击与旁路深链的公共注入契约（OpsHub 使用）。 */
export interface PresenceMemberActionProps {
  readonly openMember: (sessionId: SessionId, member: {
    readonly id: string
    readonly role: 'lead' | 'teammate'
    readonly parentId?: string | null | undefined
    readonly mode?: string | null | undefined
  }) => Promise<void>
  readonly openMemberAside?: (
    (sessionId: SessionId, memberId: string, target?: { readonly parentId?: string | null; readonly mode?: string | null }) => void
  ) | undefined
}

export interface HubCommonInjected {
  readonly hooks: {
    readonly hubState: ObservableSnapshot<HubSubViewState>
  }
  readonly selectSection: <K extends HubId>(hub: K, section: HubSubViewState[K]) => void
  readonly openSplit?: ((preset: 'ops' | 'review' | 'quiet') => void) | undefined
  readonly floatTab: (tabId: TabId, rect?: FloatRectLike) => void
  readonly unfloatTab?: ((paneId: string) => void) | undefined
  readonly t?: CompanyT | undefined
}

export interface OpsHubInjected extends HubCommonInjected, CompanyDataInjected, PresenceMemberActionProps {
  readonly attention: AttentionRegistry
  readonly openSession: (target: AttentionOpenTarget) => void
  readonly relayToMain?: ((sessionId: SessionId, roleId: RoleId) => void) | undefined
  readonly prefillMainComposer?: ((sessionId: SessionId, prompt: string) => void) | undefined
  readonly listDrafts?: (
    (sessionId: SessionId, signal: AbortSignal, allowedSlugs?: readonly string[]) => Promise<LiveDraftList>
  ) | undefined
  readonly readDraftText?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>) | undefined
  readonly openDraft?: ((sessionId: SessionId, path: string) => void) | undefined
  readonly consumeOpsFocus?: (() => void) | undefined
  readonly pageHistory: SessionPageFace
  readonly sharedHistory?: ObservableSnapshot<SharedHistorySnapshot> | undefined
}

export interface ArchiveHubInjected extends HubCommonInjected, Pick<
  DeliverablesTabInjected,
  'readCatalog' | 'openFinal' | 'openMotion' | 'deliverablesFocusStore' | 'leadOf'
> {
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
}

export type OpsHubTabProps = PropsRuntime<'sidebar.right.pane.tab'> & InjectFace<OpsHubInjected>
export type ArchiveHubTabProps = PropsRuntime<'sidebar.right.pane.tab'> & InjectFace<ArchiveHubInjected>
