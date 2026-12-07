/**
 * 右栏 2 合一清爽页签体（V6.5 Slice 2 收敛）：
 * - OpsHubTab（作战室 / 本案现场）：取消 4 格横滚 `SegmentedControl`，收敛为单一纵轴「本案现场」
 *   （顶部关键状态与卡点 + 参与高管实时席位 + 边跑边读过程草稿 + 默认折叠任务与依赖详情）；
 * - ArchiveHubTab（档案室）：成品目录 · 动议台账。
 *
 * 次要布局操作（督战分屏 / 审稿分屏 / 清净专注）迁入原生 `sidebar.right.tab.menu.item`，
 * 释放页头空间，彻底消除三层叠壳。
 */
import { useEffect, useId, useState, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit'
import { Button, MenuItemButton, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { RoleId } from '../../lib/shared/role-copy.ts'
import { COMPANY_NS, defaultCompanyT, type CompanyT } from '../locales.ts'
import type { WorkspaceTextRead } from '../cultivation/cultivation-data.ts'
import type { CompanyDataInjected } from '../data/use-company-data.ts'
import type { AttentionOpenTarget, SessionPageFace } from '../presence/attention-history.ts'
import type { FloatRectLike } from '../ui/float-geometry.ts'
import type { AttentionRegistry } from '../wiring/attention-registry.ts'
import { isFloatingPaneInfo } from './company-tabs.tsx'
import { DeliverablesTab } from './DeliverablesTab.tsx'
import type { DeliverablesFocusStore } from './deliverables-focus-store.ts'
import {
  type ArchiveSection,
  type HubId,
  type HubSubViewState,
} from './hub-subview-store.ts'
import { LedgerTab } from './LedgerTab.tsx'
import { LiveMatterDesk, type LiveDraftEntry } from './live-matter-desk.tsx'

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

const fallbackHubT = defaultCompanyT

export interface OpsHubInjected extends HubCommonInjected, CompanyDataInjected {
  readonly attention: AttentionRegistry
  readonly openSession: (target: AttentionOpenTarget) => void
  readonly openMember: (sessionId: SessionId, member: {
    readonly id: string
    readonly role: 'lead' | 'teammate'
    readonly parentId?: string | null | undefined
    readonly mode?: string | null | undefined
  }) => Promise<void>
  readonly openMemberAside?: ((sessionId: SessionId, memberId: string, target?: { readonly parentId?: string | null; readonly mode?: string | null }) => void) | undefined
  readonly relayToMain?: ((sessionId: SessionId, roleId: RoleId) => void) | undefined
  readonly prefillMainComposer?: ((sessionId: SessionId, prompt: string) => void) | undefined
  readonly listDrafts?: ((sessionId: SessionId, signal: AbortSignal) => Promise<readonly LiveDraftEntry[]>) | undefined
  readonly readDraftText?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>) | undefined
  readonly openDraft?: ((sessionId: SessionId, path: string) => void) | undefined
  readonly consumeOpsFocus?: (() => void) | undefined
  readonly pageHistory: SessionPageFace
}

export interface ArchiveHubInjected extends HubCommonInjected {
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readCatalog: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openMotion?: ((sessionId: SessionId, slug: string) => void) | undefined
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
  readonly leadOf?: ((sessionId: SessionId) => SessionId) | undefined
}

export type OpsHubTabProps = PropsRuntime<'sidebar.right.pane.tab'> & InjectFace<OpsHubInjected>
export type ArchiveHubTabProps = PropsRuntime<'sidebar.right.pane.tab'> & InjectFace<ArchiveHubInjected>

function useHubContainerMode(useTabInfo: OpsHubTabProps['useTabInfo']): { readonly fullscreen: boolean; readonly floating: boolean } {
  const info = useTabInfo() as { readonly sidebar?: { readonly fullscreen?: boolean }; readonly panel?: { readonly id?: string } } | undefined
  return {
    fullscreen: info?.sidebar?.fullscreen === true,
    floating: isFloatingPaneInfo(info),
  }
}

function HubNarrowClose({
  floating,
  fullscreen,
  openSplit,
  closeLabel,
}: {
  readonly floating: boolean
  readonly fullscreen: boolean
  readonly openSplit: ((mode: 'quiet' | 'review' | 'ops') => void) | undefined
  readonly closeLabel: string
}): ReactNode {
  if (floating || !fullscreen || openSplit === undefined) return null
  return (
    <Button size="sm" variant="outline" data-company-narrow-close="" onClick={() => { openSplit('quiet') }}>
      {closeLabel}
    </Button>
  )
}

/** 渲染与 `SegmentedControl` 配对的 ARIA `tabpanel` 容器，避免悬空 `aria-controls`。 */
export function SegmentedTabPanels<T extends string>({
  controlId,
  active,
  keepAliveVisited = false,
  panels,
}: {
  readonly controlId: string
  readonly active: T
  readonly keepAliveVisited?: boolean
  readonly panels: ReadonlyArray<{
    readonly id: T
    readonly keepMounted?: boolean
    readonly keepAliveVisited?: boolean
    readonly render: () => ReactNode
  }>
}): ReactNode {
  const [visited, setVisited] = useState<ReadonlySet<T>>(() => new Set([active]))
  useEffect(() => {
    setVisited(prev => (prev.has(active) ? prev : new Set([...prev, active])))
  }, [active])
  return panels.map((panel) => {
    const isActive = active === panel.id
    const shouldMount = isActive
      || panel.keepMounted === true
      || ((keepAliveVisited || panel.keepAliveVisited === true) && visited.has(panel.id))
    return (
      <div
        key={panel.id}
        id={`${controlId}-${panel.id}-panel`}
        role="tabpanel"
        aria-labelledby={`${controlId}-${panel.id}`}
        hidden={!isActive}
      >
        {shouldMount ? panel.render() : null}
      </div>
    )
  })
}

/** 作战室 / 本案现场：单一纵轴活态简报桌（卡点 + 参与高管席位 + 边跑边读 + 折叠任务与依赖）。 */
export function OpsHubTab(props: OpsHubTabProps): ReactNode {
  return <LiveMatterDesk {...props} t={props.t ?? fallbackHubT} />
}

/** 档案室：成品目录 · 动议台账。 */
export function ArchiveHubTab(props: ArchiveHubTabProps): ReactNode {
  const section = props.useHubState((state: HubSubViewState) => state.archive)
  const controlId = `company-archive-${useId().replace(/:/g, '')}`
  const {
    t = fallbackHubT,
    selectSection,
    openSplit,
    readLedger,
    readCatalog,
    openFinal,
    openMotion,
    deliverablesFocusStore,
    leadOf,
    ...tabRest
  } = props
  const { fullscreen, floating } = useHubContainerMode(props.useTabInfo)

  return (
    <div className="wk-hub-pane" data-company-hub="archive" data-company-tab-title={t('tabs.archive.label')}>
      <div className="wk-hub-bar">
        <div className="wk-tablist-scroll">
          <SegmentedControl<ArchiveSection>
            id={controlId}
            label={t('tabs.archive.label')}
            value={section}
            onChange={(next) => { selectSection('archive', next) }}
            options={[
              { value: 'deliverables', label: t('tabs.catalog.label') },
              { value: 'ledger', label: t('tabs.ledger.label') },
            ]}
          />
        </div>
        <HubNarrowClose
          floating={floating}
          fullscreen={fullscreen}
          openSplit={openSplit}
          closeLabel={t('layout.closeRightbar')}
        />
      </div>
      <div className="wk-hub-body">
        <SegmentedTabPanels<ArchiveSection>
          controlId={controlId}
          active={section}
          keepAliveVisited
          panels={[
            {
              id: 'deliverables',
              keepMounted: true,
              render: () => (
                <DeliverablesTab
                  {...tabRest}
                  t={t}
                  readCatalog={readCatalog}
                  openFinal={openFinal}
                  openMotion={openMotion}
                  deliverablesFocusStore={deliverablesFocusStore}
                  leadOf={leadOf}
                  compact
                />
              ),
            },
            { id: 'ledger', render: () => <LedgerTab {...tabRest} t={t} readLedger={readLedger} openMotion={openMotion} leadOf={leadOf} compact /> },
          ]}
        />
      </div>
    </div>
  )
}

interface CompanyTabMenuItemInjected {
  readonly openSplit: (preset: 'ops' | 'review' | 'quiet') => void
}

type CompanyTabMenuItemProps =
  PropsRuntime<'sidebar.right.tab.menu.item'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CompanyTabMenuItemInjected>

const COMPANY_TAB_KINDS: ReadonlySet<string> = new Set(['company-ops', 'company-archive'])

/** 右栏页签 `...` 菜单扩展：承接分屏与收起动作，释放面板内页头高度。 */
export function CompanyTabMenuItems({ tab, dismiss, openSplit, t }: CompanyTabMenuItemProps): ReactNode {
  if (!COMPANY_TAB_KINDS.has(tab.kind)) return null
  return (
    <>
      <MenuItemButton
        separatorBefore
        onSelect={() => {
          dismiss()
          openSplit(tab.kind === 'company-ops' ? 'ops' : 'review')
        }}
      >
        {tab.kind === 'company-ops' ? t('layout.splitOps') : t('layout.splitReview')}
      </MenuItemButton>
      <MenuItemButton
        onSelect={() => {
          dismiss()
          openSplit('quiet')
        }}
      >
        {t('layout.splitQuiet')}
      </MenuItemButton>
    </>
  )
}
