/** Company tab type, keyed renderer, guide entry, and native tab-menu item registrations (W1: 2 cohesive hubs). */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import type { AttentionRegistry } from '../contract/attention-registry.ts'
import type { AttentionOpenTarget, SessionPageFace } from '../contract/attention-history.ts'
import type { SharedHistorySnapshot } from '../contract/attention-source.ts'
import type { FloatRectLike } from '../contract/float-geometry.ts'
import { sessionFileAddress } from '../../lib/deliverables/deliverables-address.ts'
import { companyMotionAddress } from '../contract/resource-addresses.ts'
import { ArchiveHubTab, CompanyTabMenuItems, OpsHubTab } from './company-hub-tabs.tsx'
import type { OpsHubInjected } from './hub-types.ts'
import type { DeliverablesFocusStore } from '../contract/deliverables-focus-store.ts'
import { createHubSubViewStore, type HubId, type HubSubViewState, type HubSubViewStore } from '../contract/hub-subview-store.ts'
import { TAB_IDENTITY, type FaceKey } from '../contract/tab-icons.tsx'
import { tabCopyFor } from '../contract/tab-copy.ts'
import { type CompanyT } from '../locales.ts'
import type { TeamStreamFrame } from '../../lib/presence/presence.ts'
import { openOnSessionSurface } from '../contract/sidebar-right-guard.ts'
import {
  registerCompanySlot,
  registerCompanySlotEntry,
  type CompanySlotRegistryLike,
  type InjectWithoutStaticT,
} from '../contract/company-slot-register.ts'

type CompanyTabContext = Pick<ClientContext, 'effect' | 'sidebarRightTabs' | 'slots' | 'sidebarRight' | 'uiWorkspace'>
type Dispose = () => void

/** Inputs shared by Company tab renderers and their registration-time inject factories. */
export interface CompanyTabRegistrationData extends Pick<
  OpsHubInjected,
  'openMember' | 'openMemberAside' | 'relayToMain' | 'prefillMainComposer' | 'listDrafts' | 'readDraftText' | 'openDraft'
> {
  readonly attention: AttentionRegistry
  readonly leadOf: (sessionId: SessionId) => SessionId
  readonly follow: (sessionId: SessionId, signal: AbortSignal) => AsyncIterable<TeamStreamFrame>
  readonly floatTab: (tabId: TabId, rect?: FloatRectLike) => void
  readonly unfloatTab?: (paneId: string) => void
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readCatalog: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly t: CompanyT
  readonly pageHistory: SessionPageFace
  readonly sharedHistory?: import('@deepseek-ai/dsh-client-store').ObservableSnapshot<SharedHistorySnapshot> | undefined
  readonly hubStore?: HubSubViewStore
  readonly openSplit?: (preset: 'ops' | 'review' | 'quiet') => void
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
  readonly returnToMain?: (() => void) | undefined
}

interface TabRegistration {
  readonly id: string
  readonly kind: string
  readonly face: FaceKey
  readonly order: number
  readonly registerBody: (
    scoped: CompanyTabContext,
    id: string,
    data: CompanyTabRegistrationData,
    hubStore: HubSubViewStore,
  ) => Dispose
}

function baseHubInject(data: CompanyTabRegistrationData, hubStore: HubSubViewStore): InjectWithoutStaticT<{
  readonly hooks: { readonly hubState: HubSubViewStore['store'] }
  readonly selectSection: <K extends HubId>(hub: K, section: HubSubViewState[K]) => void
  readonly openSplit?: CompanyTabRegistrationData['openSplit']
  readonly follow: CompanyTabRegistrationData['follow']
  readonly floatTab: CompanyTabRegistrationData['floatTab']
  readonly unfloatTab: CompanyTabRegistrationData['unfloatTab']
}> {
  return {
    hooks: { hubState: hubStore.store },
    selectSection: <K extends HubId>(hub: K, section: HubSubViewState[K]) => { hubStore.select(hub, section) },
    ...(data.openSplit === undefined ? {} : { openSplit: data.openSplit }),
    follow: data.follow,
    floatTab: data.floatTab,
    unfloatTab: data.unfloatTab,
  }
}

/** 2 个聚合页签声明：保留单行 `id / kind / face` 结构供 tab-catalog 门禁解析。 */
const TAB_REGISTRATIONS = [
  {
    id: 'dsh-company-pack/ops', kind: 'company-ops', face: 'ops',
    order: 20,
    registerBody: (scoped, id, data, hubStore) => registerCompanySlotEntry(scoped.slots as CompanySlotRegistryLike, {
      name: 'sidebar.right.pane.tab', key: id,
      inject: () => ({
        ...baseHubInject(data, hubStore),
        consumeOpsFocus: () => { hubStore.consumeOpsFocus() },
        attention: data.attention,
        pageHistory: data.pageHistory,
        ...(data.sharedHistory === undefined ? {} : { sharedHistory: data.sharedHistory }),
        leadOf: data.leadOf,
        openSession: (target: AttentionOpenTarget) => {
          scoped.uiWorkspace.openSession(target)
          data.returnToMain?.()
        },
        openMember: data.openMember,
        openMemberAside: data.openMemberAside,
        ...(data.relayToMain === undefined ? {} : { relayToMain: data.relayToMain }),
        ...(data.prefillMainComposer === undefined ? {} : { prefillMainComposer: data.prefillMainComposer }),
        ...(data.listDrafts === undefined ? {} : { listDrafts: data.listDrafts }),
        ...(data.readDraftText === undefined ? {} : { readDraftText: data.readDraftText }),
        ...(data.openDraft === undefined ? {} : { openDraft: data.openDraft }),
      }),
    }, OpsHubTab),
  },
  {
    id: 'dsh-company-pack/archive', kind: 'company-archive', face: 'archive',
    order: 30,
    registerBody: (scoped, id, data, hubStore) => registerCompanySlotEntry(scoped.slots as CompanySlotRegistryLike, {
      name: 'sidebar.right.pane.tab', key: id,
      inject: () => ({
        ...baseHubInject(data, hubStore),
        leadOf: data.leadOf,
        readLedger: data.readLedger,
        readCatalog: data.readCatalog,
        openFinal: (sessionId: SessionId, path: string) => {
          void openOnSessionSurface(scoped.sidebarRight, data.returnToMain, () => {
            scoped.sidebarRight.openResource(sessionFileAddress(sessionId, path))
          })
        },
        openMotion: (sessionId: SessionId, slug: string) => {
          void openOnSessionSurface(scoped.sidebarRight, data.returnToMain, () => {
            scoped.sidebarRight.openResource(companyMotionAddress(sessionId, slug))
          })
        },
        ...(data.deliverablesFocusStore === undefined ? {} : { deliverablesFocusStore: data.deliverablesFocusStore }),
      }),
    }, ArchiveHubTab),
  },
] satisfies readonly TabRegistration[]

export { CompanyTabMenuItems }

export function registerCompanyTabs(scoped: CompanyTabContext, data: CompanyTabRegistrationData): void {
  const t = data.t
  const hubStore = data.hubStore ?? createHubSubViewStore()
  const copyOf = (face: FaceKey) => tabCopyFor(face, t)
  for (const tab of TAB_REGISTRATIONS) {
    const face = TAB_IDENTITY[tab.face]
    scoped.effect(() => scoped.sidebarRightTabs.register({
      id: tab.id,
      kind: tab.kind,
      priority: 'extension',
      title: () => copyOf(tab.face).label,
      guide: [{
        id: tab.id,
        order: tab.order,
        title: () => copyOf(tab.face).label,
        description: () => copyOf(tab.face).description,
        icon: face.Icon,
      }],
    }), `company-pack: ${tab.kind} tab type`)
  }

  scoped.slots.inject('sidebar.right.pane.tab', () =>
    TAB_REGISTRATIONS.map(tab => tab.registerBody(scoped, tab.id, data, hubStore)))

  scoped.slots.inject('sidebar.right.pane.tab.title', () =>
    TAB_REGISTRATIONS.map(tab => registerCompanySlotEntry(
      scoped.slots as CompanySlotRegistryLike,
      { name: 'sidebar.right.pane.tab.title', key: tab.id },
      TAB_IDENTITY[tab.face].Title,
    )))

  // BUG-637：指南卡片入口同样要过右栏守卫。`mounted === undefined`（HQ 占位/切换过渡）时上游会直接抛
  // `sidebarRight: no session surface is mounted`；这里与 `openFinal`/`openMotion` 同形，先 `returnToMain()`
  // 并等会话面就绪（1.5s 超时）再开页签，异常走 toast 而不是冒出成未捕获 pageerror。
  const openTab = (kind: string): void => {
    void openOnSessionSurface(scoped.sidebarRight, data.returnToMain, () => { scoped.sidebarRight.openTab(kind) })
  }
  scoped.slots.inject('sidebar.right.tab.guide.entry', () =>
    TAB_REGISTRATIONS.map(tab => registerCompanySlotEntry(
      scoped.slots as CompanySlotRegistryLike,
      { name: 'sidebar.right.tab.guide.entry', key: tab.id, inject: () => ({ openTab }) },
      TAB_IDENTITY[tab.face].Entry,
    )))

  if (data.openSplit !== undefined) {
    const openSplit = data.openSplit
    registerCompanySlot(
      scoped.slots as CompanySlotRegistryLike,
      {
        name: 'sidebar.right.tab.menu.item',
        id: 'dsh-company-pack/tab-actions',
        inject: () => ({ openSplit }),
      },
      CompanyTabMenuItems,
    )
  }
}
