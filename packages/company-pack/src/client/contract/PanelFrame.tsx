/** 页签体共用外框与浮窗窗格判断（多领域页签共享，零兄弟域耦合）。 */
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { defaultCompanyT, type CompanyT } from '../locales.ts'
import { warnUnlessStorageBlocked } from '../../lib/shared/error-message.ts'
import { clampRect, loadFloatRect, type FloatRectLike } from './float-geometry.ts'
import { cx } from './cx.ts'
import primitivesCss from './primitives.module.css'

/** 页签体共用外框需要的最小 props（`useTabInfo` + 浮出操作）。 */
export interface PanelFrameProps {
  readonly useTabInfo: PropsRuntime<'sidebar.right.pane.tab'>['useTabInfo']
  readonly floatTab?: ((tabId: TabId, rect?: FloatRectLike) => void) | undefined
  readonly unfloatTab?: ((paneId: string) => void) | undefined
  readonly t?: CompanyT
}

const defaultPanelT: CompanyT = defaultCompanyT

/** DockKit 浮出窗的 `pane.id` 统一带 `float` 前缀（上游 `minter.next('float')`），用于收敛仅限侧栏的动作。 */
export function isFloatingPaneInfo(info: { readonly panel?: { readonly id?: string } } | undefined): boolean {
  return typeof info?.panel?.id === 'string' && info.panel.id.startsWith('float')
}

/**
 * 页签体共用外框：tone 色条 + 标题 + 刷新说明 + 页签自备动作（可选） + 浮出 + 内容。
 * 浮出后的收回/拖拽/缩放全部交给 DSH 原生 DockLayout 浮窗标题栏，不伪造 `useTabInfo()` 字段。
 */
export function PanelFrame({ title, tabProps, action, children, refreshLabel, compact = false }: {
  readonly title: string
  readonly tone?: string
  readonly tabProps: PanelFrameProps
  readonly action?: ReactNode
  readonly children: ReactNode
  /** 页签头的新鲜度文案；**必须说真话**。 */
  readonly refreshLabel?: string
  /** 嵌入聚合 Hub 时折叠冗余标题行，消除三层叠壳。 */
  readonly compact?: boolean
}) {
  const t = tabProps.t ?? defaultPanelT
  const info = tabProps.useTabInfo()
  const floatTab = tabProps.floatTab
  const isFloating = isFloatingPaneInfo(info)
  const showHead = !compact || action !== undefined
  return (
    <div className={compact ? cx(primitivesCss['wk-pane'], primitivesCss['wk-pane-compact']) : cx(primitivesCss['wk-pane'])}>
      {showHead ? (
        <div className={cx(primitivesCss['wk-pane-head'])}>
          {!compact ? <strong>{title}</strong> : null}
          {!compact ? <span className={cx(primitivesCss['wk-meta'])}>{refreshLabel ?? t('panel.projected')}</span> : null}
          <span style={{ flex: 1 }} />
          {action}
          {compact || floatTab === undefined || isFloating ? null : (
            <Button
              size="sm"
              variant="ghost"
              title={t('panel.floatTitle')}
              onClick={() => {
                const tabKey = info.tab.contentId !== '' ? info.tab.contentId : info.tab.id
                let saved: ReturnType<typeof loadFloatRect> = null
                try {
                  saved = loadFloatRect(window.localStorage, tabKey)
                } catch (error: unknown) {
                  // intentional-fallback: sandboxed localStorage getter may throw SecurityError
                  warnUnlessStorageBlocked('company:panel-frame float', error)
                  saved = null
                }
                floatTab(info.tab.id, saved === null ? undefined : clampRect(saved, window.innerWidth, window.innerHeight))
              }}
            >
              {t('panel.float')}
            </Button>
          )}
        </div>
      ) : null}
      {/* data-company-tab-title = 面板标题，给真实页面探针一个「面板体在场」的稳定锚。 */}
      <div className={cx(primitivesCss['wk-pane-body'])} data-company-tab={info.tab.contentId} data-company-tab-title={title}>{children}</div>
    </div>
  )
}
