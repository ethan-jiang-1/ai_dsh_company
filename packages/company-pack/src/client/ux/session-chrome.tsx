/**
 * Wave W2 + 管理者减重 · 左侧会话行零占地组织脉搏与菜单扩展：
 * - `sidebar.session.row.hover`（order 20）：普通 CEO 纯对话静默返回 null（交还 DSH 原生悬停卡），
 *   仅在正式推进 / 已出成品 / 待拍板 / 职能高管单聊时展示清晰人话进展；
 * - `sidebar.workspaces.session.menu.item`（order 350）：仅对正式推进 / 已出成品 / 职能单聊露出「在总部查看」，
 *   撤下每条会话常驻的「培养此角色」（培养入口收归总部 HQ）。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ReactNode } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { IconLayersOutlineRegular, MenuItemButton, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { AttentionBadgeItem } from '../contract/attention-source.ts'
import { pendingDecisionCount } from '../../lib/presence/attention.ts'
import { ROLE_COPY, type RoleId } from '../../lib/shared/role-copy.ts'
import {
  countLiveTeamTasks,
  deriveCompanySessionStage,
  readCompanyPulse,
  useArchivedSessionSet,
  useSessionProjectionValues,
} from '../contract/workspace-text.ts'
import { COMPANY_NS } from '../locales.ts'
import { registerCompanySlot, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import { roleText } from '../roles.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import s from './session-chrome.module.css'

export const SESSION_PULSE_HOVER_ID = 'dsh-company-pack/session-pulse' as const
export const SESSION_HQ_MENU_ID = 'dsh-company-pack/session-hq' as const
export const SESSION_CULTIVATE_MENU_ID = 'dsh-company-pack/session-cultivate' as const

function asRoleId(raw: unknown): RoleId | null {
  return typeof raw === 'string' && Object.hasOwn(ROLE_COPY, raw) ? (raw as RoleId) : null
}

export interface SessionPulseInjected {
  readonly hooks: {
    readonly attentionItems: ObservableSnapshot<readonly AttentionBadgeItem[]>
  }
}

export type SessionRowPulseHoverProps =
  PropsRuntime<'sidebar.session.row.hover'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<SessionPulseInjected>

function collectSessionSubtree(
  sessionId: SessionId,
  byId: Readonly<Record<string, { readonly parentId?: SessionId; readonly origin?: unknown } | undefined>> | undefined,
  archivedSet: ReadonlySet<string>,
): ReadonlySet<string> {
  const family = new Set<string>([String(sessionId)])
  if (byId === undefined) return family
  let changed = true
  while (changed) {
    changed = false
    for (const [id, entry] of Object.entries(byId)) {
      // BUG-863：side/fork 的 origin 为 side/rewind，不再并入父会话角标；legacy 无 origin 的测试/旧快照仍按子会话兼容。
      if (entry !== undefined && (entry.origin === 'subagent' || entry.origin === undefined) && entry.parentId !== undefined && family.has(String(entry.parentId)) && !family.has(id) && !archivedSet.has(id)) {
        family.add(id)
        changed = true
      }
    }
  }
  return family
}

/** 左侧会话悬停卡中的组织脉搏段（非公司、已归档与普通 CEO 纯对话静默返回 null，交还原生悬停卡）。 */
export function SessionRowPulseHover({
  sessionId,
  useSessions,
  useWorkspaces,
  useAttentionItems,
  t,
}: SessionRowPulseHoverProps): ReactNode {
  const archivedSet = useArchivedSessionSet(useWorkspaces)
  const isArchived = archivedSet.has(String(sessionId))
  const values = useSessionProjectionValues(useSessions, sessionId)
  const presetRaw = values?.agentPreset
  const byId = useSessions(s => (s as unknown as {
    readonly byId?: Readonly<Record<string, { readonly parentId?: SessionId } | undefined>>
  }).byId)
  const familyIds = collectSessionSubtree(sessionId, byId, archivedSet)
  const pendingForSession = useAttentionItems(
    (items: readonly AttentionBadgeItem[]) =>
      pendingDecisionCount(items.filter(item => familyIds.has(String(item.jumpTo)))),
  )
  const roleId = asRoleId(presetRaw)
  if (isArchived || roleId === null) return null

  const stage = deriveCompanySessionStage(values)
  if (roleId === 'ceo' && stage === 'normal' && pendingForSession === 0) return null

  const { active: activeCount, completed: completedCount, total: totalCount } = countLiveTeamTasks(values?.agentTeam)
  const pulse = readCompanyPulse(values)
  const delegationCount = pulse?.delegationCount ?? pulse?.activeDelegations ?? 0
  const badgeMark = ROLE_MARK[roleId]
  const showTaskCount = totalCount > 0 && !(stage === 'delivered' && activeCount === 0)

  return (
    <div className={cx(s['wk-session-pulse'])} data-company-session-pulse="" data-role={roleId} data-stage={stage}>
      <span className={cx(s['wk-session-pulse-id'])}>
        {badgeMark !== undefined ? (
          <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={roleId} aria-hidden="true">{badgeMark}</span>
        ) : null}
        <span className={cx(s['wk-session-pulse-role'])}>{roleText(roleId, 'label', t)}</span>
      </span>
      <span className={cx(s['wk-session-pulse-tags'])}>
        {stage === 'delivered' ? (
          <Tag tone="success">{t('sessionStage.delivered')}</Tag>
        ) : null}
        {stage === 'initiative' && totalCount === 0 && pendingForSession === 0 ? (
          <Tag tone="info">
            {delegationCount > 0
              ? t('sessionPulse.delegated', { count: delegationCount })
              : t('sessionStage.initiative')}
          </Tag>
        ) : null}
        {showTaskCount ? (
          <Tag
            tone={activeCount > 0 ? 'info' : 'outline'}
            className={activeCount > 0 ? undefined : cx(s['wk-session-pulse-tag-outline'])}
          >
            {activeCount > 0
              ? t('sessionPulse.tasksActive', { active: activeCount, completed: completedCount, total: totalCount })
              : t('sessionPulse.tasks', { completed: completedCount, total: totalCount })}
          </Tag>
        ) : null}
        {pendingForSession > 0 ? (
          <Tag tone="warning">
            {t('sessionPulse.pending', { count: pendingForSession })}
          </Tag>
        ) : null}
      </span>
      {stage === 'delivered' ? (
        <span className={cx(s['wk-session-pulse-hint'])} data-session-pulse-hint="delivered">
          {t('sessionPulse.hintDelivered')}
        </span>
      ) : stage === 'initiative' ? (
        <span className={cx(s['wk-session-pulse-hint'])} data-session-pulse-hint="initiative">
          {t('sessionPulse.hintInitiative')}
        </span>
      ) : null}
    </div>
  )
}

export interface SessionHqMenuInjected {
  readonly openHq: (sessionId: SessionId) => void
}

export interface SessionCultivateMenuInjected {
  readonly openCultivation: (sessionId: SessionId) => void
}

export type SessionRowHqMenuItemProps =
  PropsRuntime<'sidebar.workspaces.session.menu.item'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<SessionHqMenuInjected>

export type SessionRowCultivateMenuItemProps =
  PropsRuntime<'sidebar.workspaces.session.menu.item'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<SessionCultivateMenuInjected>

/** 会话 `...` 菜单项（order 350）：在总部查看进展 / 查看成品（与 HQ 重点列表同谓词：`stage !== 'normal' || running`，消除空闲非 CEO 空跳死胡同；BUG-445）。 */
export function SessionRowHqMenuItem({
  sessionId,
  useSessions,
  useWorkspaces,
  useMenuOpenState,
  openHq,
  t,
}: SessionRowHqMenuItemProps): ReactNode {
  const [, setOpen] = useMenuOpenState()
  const isArchived = useArchivedSessionSet(useWorkspaces).has(String(sessionId))
  const values = useSessionProjectionValues(useSessions, sessionId)
  const isRunning = useSessions(s => (s as unknown as {
    readonly byId?: Readonly<Record<string, { readonly running?: boolean } | undefined>>
  }).byId?.[sessionId]?.running === true)
  const roleId = asRoleId(values?.agentPreset)
  const stage = deriveCompanySessionStage(values)
  if (isArchived || roleId === null || (stage === 'normal' && !isRunning)) return null
  return (
    <MenuItemButton
      separatorBefore
      icon={<IconLayersOutlineRegular size={14} />}
      onSelect={() => {
        setOpen(false)
        openHq(sessionId)
      }}
    >
      {stage === 'delivered' ? t('sessionMenu.openHqDelivered') : t('sessionMenu.openHq')}
    </MenuItemButton>
  )
}

/**
 * 历史兼容导出（2026-12-04 管理者减重已停止注册到每条会话的 `...` 菜单；培养入口收归 HQ 培养工坊）。
 */
export function SessionRowCultivateMenuItem({
  sessionId,
  useSessions,
  useWorkspaces,
  useMenuOpenState,
  openCultivation,
  t,
}: SessionRowCultivateMenuItemProps): ReactNode {
  const [, setOpen] = useMenuOpenState()
  const isArchived = useArchivedSessionSet(useWorkspaces).has(String(sessionId))
  const presetRaw = useSessions((s) => {
    const bag = s as {
      readonly projectionsBySession?: Readonly<Record<string, { readonly values?: { readonly agentPreset?: unknown } } | undefined>>
      readonly byId?: Readonly<Record<string, { readonly projectionValues?: { readonly agentPreset?: unknown } } | undefined>>
    }
    return bag.projectionsBySession?.[sessionId]?.values?.agentPreset
      ?? bag.byId?.[sessionId]?.projectionValues?.agentPreset
  })
  if (isArchived || asRoleId(presetRaw) === null) return null
  return (
    <MenuItemButton
      onSelect={() => {
        setOpen(false)
        openCultivation(sessionId)
      }}
    >
      {t('sessionMenu.cultivateRole')}
    </MenuItemButton>
  )
}

export interface SessionChromeDeps {
  readonly attentionObservable: ObservableSnapshot<readonly AttentionBadgeItem[]>
  readonly openHqOverview: (sessionId: SessionId) => void
  readonly openHqCultivation?: ((sessionId: SessionId) => void) | undefined
}

/** 注册左侧会话行悬停脉搏与会话 `...` 菜单项（不常驻挂接「培养此角色」）。 */
export function registerSessionChrome(ctx: ClientContext, deps: SessionChromeDeps): void {
  ctx.inject(['slots'], (scoped) => {
    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    registerCompanySlot(
      slotRegistry,
      {
        name: 'sidebar.session.row.hover',
        id: SESSION_PULSE_HOVER_ID,
        order: 20,
        inject: (): SessionPulseInjected => ({
          hooks: { attentionItems: deps.attentionObservable },
        }),
      },
      SessionRowPulseHover,
    )

    registerCompanySlot(
      slotRegistry,
      {
        name: 'sidebar.workspaces.session.menu.item',
        id: SESSION_HQ_MENU_ID,
        order: 350,
        inject: (): SessionHqMenuInjected => ({
          openHq: deps.openHqOverview,
        }),
      },
      SessionRowHqMenuItem,
    )
  })
}
