/** 跨兄弟域 UI 视图的 Layer 0 注入契约（Layer 2 `client/index.ts` 负责注入具体组件）。 */
import type { ComponentType } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { CultivationRecord, CultivationRow, FeedbackItem } from '../../lib/cultivation/cultivation.ts'
import type { CultivationContext } from '../../lib/cultivation/cultivation-context.ts'
import type { CompanyT } from '../locales.ts'
import type { ComposeIntentStore, ComposeIntentTarget } from './compose-intent-store.ts'
import type { CultivationActions } from './cultivation-actions.ts'
import type { CultivationContextSources } from './cultivation-context-data.ts'
import type { CultivationReadProblem, WorkspaceTextRead } from './cultivation-data.ts'
import type { DeliverablesFocusStore } from './deliverables-focus-store.ts'
import type { FloatRectLike } from './float-geometry.ts'
import type { StrategyPanelProps } from './startup-types.ts'

/** 培养领域视图 props（HQ、主视图与侧栏页签共用契约）。 */
export interface CultivationBoardProps {
  readonly viewerRole: string | null
  readonly workspaceLabel?: string | null | undefined
  readonly recordsProblem?: CultivationReadProblem | null | undefined
  readonly viewerLabel: string | null
  readonly journalRows: readonly CultivationRow[] | null
  readonly records: readonly CultivationRecord[] | null
  readonly brokenRecords?: readonly string[] | undefined
  readonly unexpandedRecords?: number | undefined
  readonly feedback: readonly FeedbackItem[] | null
  readonly feedbackReachable: boolean
  readonly actions?: CultivationActions | undefined
  readonly onRefresh?: (() => void) | undefined
  readonly contextSources?: CultivationContextSources | undefined
  readonly currentSessionId?: string | undefined
  readonly teammate?: boolean | undefined
  readonly openContext?: (
    (context: CultivationContext) => Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: string }>
  ) | undefined
  readonly roleLabel?: (role: string) => string
  readonly language?: 'zh' | 'en' | undefined
  readonly intentScope?: ComposeIntentTarget | undefined
  readonly composeIntentStore?: ComposeIntentStore | undefined
  readonly defaultCollapseJournal?: boolean | undefined
  readonly readOnlyRole?: boolean | undefined
  readonly actionRole?: string | undefined
  readonly callerRole?: string | undefined
  readonly composeKey?: string | undefined
}

/** 成品目录页签注入面。 */
export interface DeliverablesTabInjected {
  readonly floatTab?: ((tabId: TabId, rect?: FloatRectLike) => void) | undefined
  readonly unfloatTab?: ((paneId: string) => void) | undefined
  readonly readCatalog: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openMotion?: ((sessionId: SessionId, slug: string) => void) | undefined
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
  readonly leadOf?: ((sessionId: SessionId) => SessionId) | undefined
}

type SidebarTabSlotProps = Pick<PropsRuntime<'sidebar.right.pane.tab'>, 'sessionId' | 'useTabInfo'>
  & Partial<Pick<PropsRuntime<'sidebar.right.pane.tab'>, 'useProjection' | 'useSessions'>>

export type DeliverablesTabProps = SidebarTabSlotProps & DeliverablesTabInjected & {
  readonly t: CompanyT
  readonly compact?: boolean | undefined
}

/** 动议台账页签注入面。 */
export interface LedgerTabInjected {
  readonly floatTab?: ((tabId: TabId, rect?: FloatRectLike) => void) | undefined
  readonly unfloatTab?: ((paneId: string) => void) | undefined
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly openMotion?: ((sessionId: SessionId, slug: string) => void) | undefined
  readonly leadOf?: ((sessionId: SessionId) => SessionId) | undefined
}

export type LedgerTabProps = SidebarTabSlotProps & LedgerTabInjected & {
  readonly t: CompanyT
  readonly compact?: boolean | undefined
}

/** 总部 HQ 从 Layer 2 注入的跨领域子视图集合。 */
export interface HqDomainViews {
  readonly CultivationBoard: ComponentType<CultivationBoardProps>
  readonly StrategyPanel: ComponentType<StrategyPanelProps>
  readonly DeliverablesTab: ComponentType<DeliverablesTabProps>
  readonly LedgerTab: ComponentType<LedgerTabProps>
}
