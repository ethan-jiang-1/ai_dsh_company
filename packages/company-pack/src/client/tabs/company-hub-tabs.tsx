/**
 * 右栏 2 合一清爽页签体（W1 收敛）：
 * - OpsHubTab（作战室）：在场 · 待办 · 看板 · 委派与依赖
 * - ArchiveHubTab（档案室）：成品目录 · 动议台账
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
import { COMPANY_NS, defaultCompanyT, type CompanyT } from '../locales.ts'
import type { WorkspaceTextRead } from '../cultivation/cultivation-data.ts'
import type { CompanyDataInjected } from '../data/use-company-data.ts'
import type { AttentionOpenTarget, SessionPageFace } from '../presence/attention-history.ts'
import type { FloatRectLike } from '../ui/float-geometry.ts'
import type { AttentionRegistry } from '../wiring/attention-registry.ts'
import { AttentionTab } from './AttentionTab.tsx'
import { BoardTab, DagTab, isFloatingPaneInfo, PresenceTab } from './company-tabs.tsx'
import { DeliverablesTab } from './DeliverablesTab.tsx'
import type { DeliverablesFocusStore } from './deliverables-focus-store.ts'
import {
  type ArchiveSection,
  type HubId,
  type HubSubViewState,
  type OpsSection,
} from './hub-subview-store.ts'
import { LedgerTab } from './LedgerTab.tsx'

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
  readonly openMember: (sessionId: SessionId, member: { readonly id: string; readonly role: 'lead' | 'teammate' }) => Promise<void>
  readonly openMemberAside?: ((sessionId: SessionId, memberId: string) => void) | undefined
  readonly pageHistory: SessionPageFace
}

export interface ArchiveHubInjected extends HubCommonInjected {
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readCatalog: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openMotion?: ((sessionId: SessionId, slug: string) => void) | undefined
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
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

/** 作战室：在场 · 待办 · 任务看板 · 委派与依赖。 */
export function OpsHubTab(props: OpsHubTabProps): ReactNode {
  const section = props.useHubState((state: HubSubViewState) => state.ops)
  const controlId = `company-ops-${useId().replace(/:/g, '')}`
  const { t = fallbackHubT, selectSection, openSplit, attention, openSession, openMember, openMemberAside, pageHistory, ...tabRest } = props
  const { fullscreen, floating } = useHubContainerMode(props.useTabInfo)

  return (
    <div className="wk-hub-pane" data-company-hub="ops" data-company-tab-title={t('tabs.ops.label')}>
      <div className="wk-hub-bar">
        <div className="wk-tablist-scroll">
          <SegmentedControl<OpsSection>
            id={controlId}
            label={t('tabs.ops.label')}
            value={section}
            onChange={(next) => { selectSection('ops', next) }}
            options={[
              { value: 'presence', label: t('tabs.presence.label') },
              { value: 'attention', label: t('tabs.attention.label') },
              { value: 'board', label: t('tabs.board.label') },
              { value: 'dag', label: t('tabs.dag.label') },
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
        <SegmentedTabPanels<OpsSection>
          controlId={controlId}
          active={section}
          keepAliveVisited
          panels={[
            {
              id: 'presence',
              render: () => (
                <PresenceTab
                  {...tabRest}
                  t={t}
                  openMember={openMember}
                  openMemberAside={openMemberAside}
                  compact
                />
              ),
            },
            {
              id: 'attention',
              render: () => (
                <AttentionTab
                  {...tabRest}
                  t={t}
                  getPending={() => attention.list()}
                  subscribePending={listener => attention.subscribe(listener)}
                  openSession={openSession}
                  pageHistory={pageHistory}
                  compact
                />
              ),
            },
            { id: 'board', render: () => <BoardTab {...tabRest} t={t} compact /> },
            { id: 'dag', render: () => <DagTab {...tabRest} t={t} openMemberAside={openMemberAside} compact /> },
          ]}
        />
      </div>
    </div>
  )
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
                  compact
                />
              ),
            },
            { id: 'ledger', render: () => <LedgerTab {...tabRest} t={t} readLedger={readLedger} openMotion={openMotion} compact /> },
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
