/**
 * 右栏 2 合一清爽页签体（V6.5 Slice 2 收敛）：
 * - OpsHubTab（作战室 / 本案现场）：取消 4 格横滚 `SegmentedControl`，收敛为单一纵轴「本案现场」
 *   （顶部关键状态与卡点 + 参与高管实时席位 + 边跑边读过程草稿 + 默认折叠任务与依赖详情）；
 * - ArchiveHubTab（档案室）：成品目录 · 动议台账。
 *
 * 次要布局操作（督战分屏 / 审稿分屏 / 清净专注）迁入原生 `sidebar.right.tab.menu.item`，
 * 释放页头空间，彻底消除三层叠壳。
 */
import { useId, type ReactNode } from 'react'
import { Button, MenuItemButton, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { COMPANY_NS, defaultCompanyT } from '../locales.ts'
import { isFloatingPaneInfo } from '../contract/PanelFrame.tsx'
import { SegmentedTabPanels } from '../contract/SegmentedTabPanels.tsx'
import { DeliverablesTab } from './DeliverablesTab.tsx'
import type { ArchiveSection, HubSubViewState } from '../contract/hub-subview-store.ts'
import type {
  ArchiveHubInjected,
  ArchiveHubTabProps,
  HubCommonInjected,
  OpsHubInjected,
  OpsHubTabProps,
} from './hub-types.ts'
import { LedgerTab } from './LedgerTab.tsx'
import { LiveMatterDesk } from './live-matter-desk.tsx'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './tabs.module.css'

export {
  SegmentedTabPanels,
  type ArchiveHubInjected,
  type ArchiveHubTabProps,
  type HubCommonInjected,
  type OpsHubInjected,
  type OpsHubTabProps,
}

const fallbackHubT = defaultCompanyT

function useHubContainerMode(
  useTabInfo: OpsHubTabProps['useTabInfo'],
): { readonly fullscreen: boolean; readonly floating: boolean } {
  const info = useTabInfo() as {
    readonly sidebar?: { readonly fullscreen?: boolean }
    readonly panel?: { readonly id?: string }
  } | undefined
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
    <div className={cx(s['wk-hub-pane'])} data-company-hub="archive" data-company-tab-title={t('tabs.archive.label')}>
      <div className={cx(s['wk-hub-bar'])}>
        <div className={cx(primitivesCss['wk-tablist-scroll'])}>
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
      <p className={cx(s['wk-hub-same-source'])} data-hq-archive-same-source="">{t('hq.archive.sameSource')}</p>
      <div className={cx(s['wk-hub-body'])}>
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
