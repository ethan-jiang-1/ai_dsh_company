/**
 * 公司页签外框与各领域面板体（看板 / 依赖图 / 在场 / 用量 / 任务板）。
 *
 * 只有平台级 tab 才能被 `ctx.sidebarRight.float(tabId)` 拖出成浮窗或 split 并看；
 * 数据面统一走 `useCompanyData`（与全局 HQ 视图共用，零重复）。
 * 「在场」页签通过 `session/follow` 流式展示成员在线态、当前任务与实时协作动态。
 */
import type { ReactNode } from 'react'
import { useState } from 'react'
import { Button, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { PresenceRow } from '../../lib/presence/presence.ts'
import { normalizeSeatRoleId } from '../../lib/presence/session-events.ts'
import { joinList, listSeparator } from '../ui/list-separator.ts'
import { memberDot } from '../../lib/presence/presence-status.ts'
import { clampRect, loadFloatRect, type FloatRectLike } from '../ui/float-geometry.ts'
import { BoardPanel, BudgetPanel, DagPanel, StateNote, StreamErrorNotice, activityText } from './company-panels.tsx'
import { DelegationFlowPanel, inspectDelegationFlowNode } from './DelegationFlowPanel.tsx'
import { buildDelegationTree, isLeadDelegationOwner, type DelegationSessionSummaryLike } from '../../lib/delegation/delegation-tree.ts'
import { TasksTableView } from './TasksPanel.tsx'
import { MAX_ACTIVITY, useCompanyData, type CompanyDataInjected } from '../data/use-company-data.ts'
import { zh, type CompanyKey, type CompanyT } from '../locales.ts'
import { memberRoleText, presenceRoleText, roleTextForCanonical } from '../roles.ts'
import { ROLE_MARK } from '../ui/RoleBadge.tsx'

/** 页签体注入面：数据面 + 平台浮出操作。 */
export interface CompanyTabInjected extends CompanyDataInjected {
  /** `ctx.sidebarRight.float`：把本页签拽出成浮窗（rect = 记忆摆位）。 */
  readonly floatTab: (tabId: TabId, rect?: FloatRectLike) => void
  /** `ctx.sidebarRight.dock`：保留给旧调用签名兼容（浮出收回由 DSH 原生浮窗栏接管）。 */
  readonly unfloatTab?: ((paneId: string) => void) | undefined
}

/** 页签体 props：槽标准 props（含 `sessionId` / `useProjection` / `useTabInfo`）+ 注入面。 */
export type CompanyTabProps = PropsRuntime<'sidebar.right.pane.tab'> & CompanyTabInjected & {
  readonly t: CompanyT
  readonly compact?: boolean | undefined
}

/** 成员点击与旁路深链的公共注入契约（PresenceTab 与 OpsHub 共用）。 */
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

/** 在场页签额外需要成员空间入口与旁路对话深链（行可点）。 */
export type PresenceTabProps = CompanyTabProps & PresenceMemberActionProps

/**
 * 页签体共用外框需要的最小 props（`useTabInfo` + 浮出操作）——「待办」页签（AttentionTab）
 * 复用同一外框，故收窄成独立接口导出（结构上 CompanyTabProps 天然满足）。
 */
export interface PanelFrameProps {
  readonly useTabInfo: CompanyTabProps['useTabInfo']
  readonly floatTab?: ((tabId: TabId, rect?: FloatRectLike) => void) | undefined
  readonly unfloatTab?: ((paneId: string) => void) | undefined
  readonly t?: CompanyT
}

/**
 * 页签体共用外框：tone 色条 + 标题 + 刷新说明 + 页签自备动作（可选） + 浮出 + 内容。
 * 浮出后的收回/拖拽/缩放全部交给 DSH 原生 DockLayout 浮窗标题栏，不伪造 `useTabInfo()` 字段。
 */
const defaultPanelT = ((key: CompanyKey) => zh[key]) as CompanyT

/** DockKit 浮出窗的 `pane.id` 统一带 `float` 前缀（上游 `minter.next('float')`），用于收敛仅限侧栏的动作。 */
export function isFloatingPaneInfo(info: { readonly panel?: { readonly id?: string } } | undefined): boolean {
  return typeof info?.panel?.id === 'string' && info.panel.id.startsWith('float')
}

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
    <div className={compact ? 'wk-pane wk-pane-compact' : 'wk-pane'}>
      {showHead ? (
        <div className="wk-pane-head">
          {!compact ? <strong>{title}</strong> : null}
          {!compact ? <span className="wk-meta">{refreshLabel ?? t('panel.projected')}</span> : null}
          <span style={{ flex: 1 }} />
          {action}
          {compact || floatTab === undefined || isFloating ? null : (
            <Button
              size="sm"
              variant="ghost"
              title={t('panel.floatTitle')}
              onClick={() => {
                const tabKey = info.tab.contentId !== '' ? info.tab.contentId : info.tab.id
                const saved = loadFloatRect(window.localStorage, tabKey)
                floatTab(info.tab.id, saved === null ? undefined : clampRect(saved, window.innerWidth, window.innerHeight))
              }}
            >
              {t('panel.float')}
            </Button>
          )}
        </div>
      ) : null}
      {/* data-company-tab-title = 面板标题，给真实页面探针一个「面板体在场」的稳定锚。 */}
      <div className="wk-pane-body" data-company-tab={info.tab.contentId} data-company-tab-title={title}>{children}</div>
    </div>
  )
}

/** 成员状态 → Tag 色调。 */
function memberTone(status: PresenceRow['status']): 'info' | 'danger' | 'warning' | 'outline' {
  if (status === 'running') return 'info'
  if (status === 'failed') return 'danger'
  if (status === 'provisioning') return 'warning'
  return 'outline'
}

/**
 * 看板页签体。
 * @param props - 槽 props + 注入数据面。
 * @returns 看板。
 */
/** 看板 owner 名的表达层映射（BUG-358）：canonical → 当前语言；抽成具名函数便于单测覆盖。 */
export const boardRoleLabel = (t: CompanyT) => (label: string): string => roleTextForCanonical(label, t)

export function BoardTab(props: CompanyTabProps) {
  const data = useCompanyData(props, props.sessionId, props.useProjection, props.useSessions, { stream: true })
  return (
    <PanelFrame title={props.t('tabs.board.label')} tone="overview" tabProps={props} compact={props.compact === true}>
      {data.error !== null && <div className="wk-error">{data.error}</div>}
      {data.streamError === null ? null : <StreamErrorNotice message={data.streamError} t={props.t} />}
      <BoardPanel columns={data.columns} roleLabel={boardRoleLabel(props.t)} t={props.t} />
    </PanelFrame>
  )
}

/**
 * 依赖图页签体。
 */
function delegationSnapshotInput(
  byId: Readonly<Record<string, DelegationSessionSummaryLike>> | undefined,
  projectionsBySession: (CompanyTabProps['useSessions'] extends (sel: (s: infer S) => unknown) => unknown
    ? S extends { readonly projectionsBySession?: infer P } ? P : undefined
    : undefined) | undefined,
): {
  readonly byId?: Readonly<Record<string, DelegationSessionSummaryLike>>
  readonly projectionsBySession?: CompanyTabProps['useSessions'] extends (sel: (s: infer S) => unknown) => unknown
    ? S extends { readonly projectionsBySession?: infer P } ? P : undefined
    : undefined
} {
  if (byId === undefined && projectionsBySession === undefined) return {}
  return {
    ...(byId === undefined ? {} : { byId }),
    ...(projectionsBySession === undefined ? {} : { projectionsBySession }),
  }
}

export function DagTab(props: CompanyTabProps & {
  readonly openMemberAside?: (
    (sessionId: SessionId, memberId: string, target?: { readonly parentId?: string | null; readonly mode?: string | null }) => void
  ) | undefined
}) {
  const data = useCompanyData(props, props.sessionId, props.useProjection, props.useSessions, { stream: true })
  const byId = props.useSessions(state => (state as unknown as {
    readonly byId?: Readonly<Record<string, DelegationSessionSummaryLike>>
  }).byId)
  const projectionsBySession = props.useSessions(state => state.projectionsBySession)
  const leadId = props.leadOf(props.sessionId)
  const tree = buildDelegationTree(delegationSnapshotInput(byId, projectionsBySession), leadId)
  const [redrawKey, setRedrawKey] = useState(0)
  const { openMemberAside } = props
  const inspectAssignee = openMemberAside === undefined ? undefined : (ownerLabel: string): boolean => {
    const norm = ownerLabel.trim().toLowerCase().replace(/[_-]/g, '')
    const member = data.rows.find(row =>
      row.role === 'teammate'
      && (row.name.toLowerCase().replace(/[_-]/g, '') === norm || row.id === ownerLabel))
    if (member !== undefined) {
      const memberNode = tree.nodes.find(node => node.id === member.id)
      // BUG-602：external 子代理无本地 DSH 会话，不可推门。
      if (memberNode?.mode === 'external') return false
      openMemberAside(props.sessionId, member.id, {
        parentId: memberNode?.parentId ?? leadId,
        mode: memberNode?.mode ?? null,
      })
      return true
    }
    // BUG-555：Lead/CEO 归属不得回落到任意 depth>0 子节点（修复前 'ceo' 会错开 CMO 子代理）。
    if (isLeadDelegationOwner(ownerLabel, tree.root)) return false
    const childNode = tree.nodes.find(node =>
      node.depth > 0 && !node.missing && node.mode !== 'external'
      && ((node.preset ?? '').toLowerCase().replace(/[_-]/g, '') === norm || node.label.toLowerCase().replace(/[_-]/g, '') === norm))
    if (childNode !== undefined) {
      openMemberAside(props.sessionId, childNode.id, { parentId: childNode.parentId ?? leadId, mode: childNode.mode })
      return true
    }
    return false
  }
  return (
    <PanelFrame
      title={props.t('tabs.dag.label')}
      tone="structure"
      tabProps={props}
      compact={props.compact === true}
      action={(
        <Button
          size="sm"
          variant="ghost"
          title={props.t('dag.redrawTitle')}
          onClick={() => { setRedrawKey(previous => previous + 1) }}
        >
          {props.t('dag.redraw')}
        </Button>
      )}
    >
      {data.error !== null && <div className="wk-error">{data.error}</div>}
      {data.streamError === null ? null : <StreamErrorNotice message={data.streamError} t={props.t} />}
      <DelegationFlowPanel
        key={`flow:${props.sessionId}`}
        tree={tree}
        onInspectNode={inspectDelegationFlowNode(props.sessionId, openMemberAside)}
        t={props.t}
      />
      <DagPanel
        key={`${props.sessionId}:${String(redrawKey)}`}
        layout={data.dag}
        roleLabel={label => roleTextForCanonical(label, props.t)}
        onInspectAssignee={inspectAssignee}
        t={props.t}
      />
    </PanelFrame>
  )
}

/** 解析在场行对应的公司角色色标 key（兼容 `vp-eng-q3` 唯一短名与自动 `agent-1` 映射后的显示名）。 */
function presenceBadgeRole(row: PresenceRow): string | null {
  if (row.role === 'lead') return 'ceo'
  const direct = row.name.trim().toLowerCase().replace(/_/g, '-')
  if (direct in ROLE_MARK) return direct
  const fromName = normalizeSeatRoleId(row.name)
  if (fromName !== undefined && fromName in ROLE_MARK) return fromName
  const fromDisplay = normalizeSeatRoleId(row.displayName)
  return fromDisplay !== undefined && fromDisplay in ROLE_MARK ? fromDisplay : null
}

/**
 * 在场页签体：成员行（点行进成员空间 / 旁路打开子会话）+ 流式协作动态。
 */
export function PresenceTab(props: PresenceTabProps) {
  const { openMember, openMemberAside, t, compact, ...dataFace } = props
  const data = useCompanyData(dataFace, props.sessionId, props.useProjection, props.useSessions, { stream: true })
  const byId = props.useSessions(state => state.byId)
  const projectionsBySession = props.useSessions(state => state.projectionsBySession)
  const leadId = props.leadOf(props.sessionId)
  const tree = buildDelegationTree(
    delegationSnapshotInput(byId, projectionsBySession),
    leadId,
  )
  const nodeById = new Map(tree.nodes.map(node => [node.id, node]))
  const rows = data.rows.map((row) => {
    const node = nodeById.get(row.id)
    return {
      ...row,
      displayName: presenceRoleText(row, t),
      badgeRole: presenceBadgeRole(row),
      asideParentId: node?.parentId ?? leadId,
      asideMode: node?.mode ?? null,
      canOpenAside: row.role === 'teammate' && node?.mode !== 'external',
    }
  })
  const showAsideColumn = openMemberAside !== undefined && rows.some(row => row.canOpenAside)
  return (
    <PanelFrame title={t('tabs.presence.label')} tone="people" tabProps={props} compact={compact === true}>
      {data.error !== null && <div className="wk-error">{data.error}</div>}
      {data.streamError !== null && <div className="wk-error">{t('presence.streamError', { message: data.streamError })}</div>}
      {rows.length === 0
        ? <StateNote text={t('presence.empty')} />
        : (
          <>
            <div className="wk-row wk-row-head wk-presence-head" aria-hidden="true">
              <span className="wk-presence-head-cols">
                <span className="wk-row-name">{t('presence.member')}</span>
                <span className="wk-row-status" title={t('presence.statusNote')}>{t('presence.statusColumn')}</span>
              </span>
              {showAsideColumn ? <span className="wk-row-aside-cell" /> : null}
            </div>
            <div role="list" aria-label={t('presence.boardAria')} className="wk-list wk-presence-list">
              {rows.map(row => (
                <div key={row.id} role="listitem" className="wk-row-wrap">
                  <button
                    type="button"
                    className="wk-row wk-row-button wk-presence-row"
                    disabled={row.role === 'teammate' && row.asideMode === 'external'}
                    aria-label={t('presence.rowAria', { name: row.displayName, status: t(`presence.status.${row.status}`), task: row.currentTasks === null ? t('presence.noTask') : t('presence.task', { task: joinList(row.currentTasks, listSeparator(t)) }) })}
                    title={row.role === 'lead'
                      ? t('presence.openLead')
                      : row.asideMode === 'external'
                        ? t('delegation.mode.external')
                        : t('presence.openMember')}
                    onClick={() => {
                      if (row.role === 'teammate' && row.asideMode === 'external') return
                      void openMember(props.sessionId, {
                        id: row.id,
                        role: row.role,
                        parentId: row.asideParentId,
                        mode: row.asideMode,
                      })
                    }}
                  >
                    <span className="wk-row-name">
                      {row.badgeRole !== null ? (
                        <span className="wk-role-badge" data-wk-role={row.badgeRole} aria-hidden="true">{ROLE_MARK[row.badgeRole]}</span>
                      ) : null}
                      <StateDot state={memberDot(row.status)} />
                      <span className="wk-presence-name-text">{row.displayName}</span>
                      {row.role === 'lead' ? <Tag tone="neutral">{t('presence.leadTag')}</Tag> : null}
                      {row.role === 'teammate' && row.asideMode === 'external' ? <Tag tone="outline">{t('delegation.mode.external')}</Tag> : null}
                    </span>
                    <span className="wk-row-status"><Tag tone={memberTone(row.status)}>{t(`presence.status.${row.status}`)}</Tag></span>
                    <span className="wk-row-task" title={row.currentTasks === null ? '' : joinList(row.currentTasks, listSeparator(t))}>{row.currentTasks === null ? '—' : joinList(row.currentTasks, listSeparator(t))}</span>
                  </button>
                  {showAsideColumn ? (
                    <span className="wk-row-aside-cell">
                      {row.canOpenAside ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          data-presence-aside={row.id}
                          onClick={() => {
                            openMemberAside(props.sessionId, row.id, {
                              parentId: row.asideParentId,
                              mode: row.asideMode,
                            })
                          }}
                        >
                          {t('presence.openAside')}
                        </Button>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </>
        )}
      <div className="wk-activity-block">
        <strong>{t('presence.activity')}</strong>
        {data.activityCapped > 0 && (
          <div className="wk-meta">{t('presence.activityCapped', { count: data.activityCapped, limit: MAX_ACTIVITY })}</div>
        )}
        {data.activity.length === 0
          ? <StateNote text={t('presence.emptyActivity')} />
          : (
            <ul className="wk-activity">
              {data.activity.map(entry => (
                <li key={`${String(entry.time)}-${entry.kind}-${entry.text}`}>{activityText(entry, t)}</li>
              ))}
            </ul>
          )}
      </div>
    </PanelFrame>
  )
}

/**
 * 用量页签体（只做令牌不做美元）。
 * @param props - 槽 props + 注入数据面。
 * @returns 用量面板。
 */
export function BudgetTab(props: CompanyTabProps) {
  const data = useCompanyData(props, props.sessionId, props.useProjection, props.useSessions)
  return (
    <PanelFrame title={props.t('tabs.budget.label')} tone="burn" tabProps={props}>
      <BudgetPanel summary={data.summary} t={props.t} />
    </PanelFrame>
  )
}

/**
 * 任务板页签体（原头部弹窗的表格，现在也是平台页签 ⇒ 可浮出）。
 * @param props - 槽 props + 注入数据面。
 * @returns 任务板表格。
 */
export function TasksTab(props: CompanyTabProps) {
  const data = useCompanyData(props, props.sessionId, props.useProjection, props.useSessions, { stream: true })
  return (
    <PanelFrame title={props.t('tabs.tasks.label')} tone="work" tabProps={props}>
      {data.error !== null && <div className="wk-error">{data.error}</div>}
      {data.streamError === null ? null : <StreamErrorNotice message={data.streamError} t={props.t} />}
      <TasksTableView view={data.team} roleLabel={(name: string) => memberRoleText(name, props.t)} t={props.t} />
    </PanelFrame>
  )
}
