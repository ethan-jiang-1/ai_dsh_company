/**
 * Wave W2 左侧会话行零占地组织脉搏与菜单扩展：
 * - `sidebar.session.row.hover`（order 20）：悬停公司会话时在原生悬停卡中展示角色全称、活跃任务进度与待拍板计数；
 * - `sidebar.workspaces.session.menu.item`（order 350/360）：在会话 `...` 菜单挂载「在总部查看」「培养此角色」。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ReactNode } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { MenuItemButton, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { AttentionBadgeItem } from '../wiring/attention-source.ts'
import { ROLE_COPY, type RoleId } from '../../lib/shared/role-copy.ts'
import { COMPANY_NS } from '../locales.ts'
import { roleText } from '../roles.ts'
import { ROLE_MARK } from '../ui/RoleBadge.tsx'

export const SESSION_PULSE_HOVER_ID = 'dsh-company-pack/session-pulse' as const
export const SESSION_HQ_MENU_ID = 'dsh-company-pack/session-hq' as const
export const SESSION_CULTIVATE_MENU_ID = 'dsh-company-pack/session-cultivate' as const

interface TeamProjectionLike {
  readonly tasks?: ReadonlyArray<{ readonly status?: string }> | undefined
}

function asRoleId(raw: unknown): RoleId | null {
  return typeof raw === 'string' && raw in ROLE_COPY ? (raw as RoleId) : null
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

const EMPTY_ARCHIVED_SESSIONS: readonly SessionId[] = []

function noopWorkspaces<S>(sel: (state: { readonly archivedSessionIds?: readonly SessionId[] }) => S): S {
  return sel({ archivedSessionIds: EMPTY_ARCHIVED_SESSIONS })
}

function useArchivedSessionSet(useWorkspaces: unknown): ReadonlySet<string> {
  const hook = typeof useWorkspaces === 'function'
    ? (useWorkspaces as typeof noopWorkspaces)
    : noopWorkspaces
  const archivedIds = hook(s => s.archivedSessionIds ?? EMPTY_ARCHIVED_SESSIONS)
  return new Set(archivedIds.map(String))
}

function collectSessionSubtree(
  sessionId: SessionId,
  byId: Readonly<Record<string, { readonly parentId?: SessionId } | undefined>> | undefined,
  archivedSet: ReadonlySet<string>,
): ReadonlySet<string> {
  const family = new Set<string>([String(sessionId)])
  if (byId === undefined) return family
  let changed = true
  while (changed) {
    changed = false
    for (const [id, entry] of Object.entries(byId)) {
      if (entry?.parentId !== undefined && family.has(String(entry.parentId)) && !family.has(id) && !archivedSet.has(id)) {
        family.add(id)
        changed = true
      }
    }
  }
  return family
}

/** 左侧会话悬停卡中的组织脉搏段（非公司会话与已归档会话静默返回 null）。 */
export function SessionRowPulseHover({
  sessionId,
  useSessions,
  useWorkspaces,
  useAttentionItems,
  t,
}: SessionRowPulseHoverProps): ReactNode {
  const archivedSet = useArchivedSessionSet(useWorkspaces)
  const isArchived = archivedSet.has(String(sessionId))
  const presetRaw = useSessions(s => s.projectionsBySession[sessionId]?.values.agentPreset)
  const teamRaw = useSessions(s => s.projectionsBySession[sessionId]?.values.agentTeam) as TeamProjectionLike | undefined
  const byId = useSessions(s => (s as unknown as {
    readonly byId?: Readonly<Record<string, { readonly parentId?: SessionId } | undefined>>
  }).byId)
  const familyIds = collectSessionSubtree(sessionId, byId, archivedSet)
  const pendingForSession = useAttentionItems(
    (items: readonly AttentionBadgeItem[]) =>
      items.filter(item => familyIds.has(String(item.jumpTo))).length,
  )
  const roleId = asRoleId(presetRaw)
  if (isArchived || roleId === null) return null

  const tasks = Array.isArray(teamRaw?.tasks)
    ? teamRaw.tasks.filter(task => task.status !== 'deleted')
    : []
  const activeCount = tasks.filter(task => task.status === 'in_progress').length
  const totalCount = tasks.length

  const badgeMark = ROLE_MARK[roleId]

  return (
    <div className="wk-session-pulse" data-company-session-pulse="" data-role={roleId}>
      <span className="wk-session-pulse-id">
        {badgeMark !== undefined ? (
          <span className="wk-role-badge" data-wk-role={roleId} aria-hidden="true">{badgeMark}</span>
        ) : null}
        <span className="wk-session-pulse-role">{roleText(roleId, 'label', t)}</span>
      </span>
      <span className="wk-session-pulse-tags">
        {totalCount > 0 ? (
          <Tag
            tone={activeCount > 0 ? 'info' : 'outline'}
            className={activeCount > 0 ? undefined : 'wk-session-pulse-tag-outline'}
          >
            {t('sessionPulse.tasks', { active: activeCount, total: totalCount })}
          </Tag>
        ) : null}
        {pendingForSession > 0 ? (
          <Tag tone="warning">
            {t('sessionPulse.pending', { count: pendingForSession })}
          </Tag>
        ) : null}
        {totalCount === 0 && pendingForSession === 0 ? (
          <Tag tone="outline" className="wk-session-pulse-tag-outline">{t('sessionPulse.ready')}</Tag>
        ) : null}
      </span>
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

/** 会话 `...` 菜单项（order 350）：在总部查看（仅活跃公司会话可见）。 */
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
  const presetRaw = useSessions(s => s.projectionsBySession[sessionId]?.values.agentPreset)
  if (isArchived || asRoleId(presetRaw) === null) return null
  return (
    <MenuItemButton
      separatorBefore
      onSelect={() => {
        setOpen(false)
        openHq(sessionId)
      }}
    >
      {t('sessionMenu.openHq')}
    </MenuItemButton>
  )
}

/** 会话 `...` 菜单项（order 360）：培养此角色（仅活跃公司会话可见）。 */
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
  const presetRaw = useSessions(s => s.projectionsBySession[sessionId]?.values.agentPreset)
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
  readonly openHqCultivation: (sessionId: SessionId) => void
}

/** 注册左侧会话行悬停脉搏与会话 `...` 菜单项。 */
export function registerSessionChrome(ctx: ClientContext, deps: SessionChromeDeps): void {
  ctx.inject(['slots'], (scoped) => {
    scoped.slots.inject('sidebar.session.row.hover', () =>
      scoped.slots.register({
        name: 'sidebar.session.row.hover',
        id: SESSION_PULSE_HOVER_ID,
        order: 20,
        locale: COMPANY_NS,
        inject: (): SessionPulseInjected => ({
          hooks: { attentionItems: deps.attentionObservable },
        }),
      }, SessionRowPulseHover),
    )

    scoped.slots.inject('sidebar.workspaces.session.menu.item', () => [
      scoped.slots.register({
        name: 'sidebar.workspaces.session.menu.item',
        id: SESSION_HQ_MENU_ID,
        order: 350,
        locale: COMPANY_NS,
        inject: (): SessionHqMenuInjected => ({
          openHq: deps.openHqOverview,
        }),
      }, SessionRowHqMenuItem),
      scoped.slots.register({
        name: 'sidebar.workspaces.session.menu.item',
        id: SESSION_CULTIVATE_MENU_ID,
        order: 360,
        locale: COMPANY_NS,
        inject: (): SessionCultivateMenuInjected => ({
          openCultivation: deps.openHqCultivation,
        }),
      }, SessionRowCultivateMenuItem),
    ])
  })
}
