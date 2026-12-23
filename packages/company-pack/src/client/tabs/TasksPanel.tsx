/**
 * 会话头部动作：任务板的**入口按钮**（条目 ② S3：点开 = 打开右栏平台页签，anchored 弹窗退役）
 * + 任务板表格视图（页签体共用）。
 */
import { joinList, listSeparator } from '../contract/list-separator.ts'
import { Button, IconChecklistOutlineMedium, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { safeTypedArray } from '../../lib/shared/guards.ts'
import { memberDisplayKey, presenceStatusFromPhase, type TeamViewLike } from '../../lib/presence/presence.ts'
import { tasksFromTeamView, type TaskRow } from '../../lib/presence/board.ts'
import { StateNote } from './company-panels.tsx'
import { defaultCompanyT, type CompanyKey, type CompanyT } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './TasksPanel.module.css'

const STATUS_KEYS: Record<string, CompanyKey> = {
  pending: 'tasks.status.pending',
  in_progress: 'tasks.status.in_progress',
  completed: 'tasks.status.completed',
}
const defaultT = defaultCompanyT

/**
 * 依赖 cell 的一项：**人读优先**——`owner · subject` 为主体，`task-N` 降为灰字次要。
 * 为什么不全用 id：`task-N` 是机器键，人问的是「谁在等什么」；subject 放 title 是 hover-only，
 * 触屏/键盘读不到（台账 Human Exits 已踩过这个坑）。全量 subject 留在 DOM，CSS 只做 2 行钳制；
 * 找不到的依赖显式标「未找到」，不静默丢。
 * @param props.id - 依赖任务 id。
 * @param props.byId - 本板归一化任务索引（`tasksFromTeamView` 的产物）。
 * @returns 一项依赖标签。
 */
function DependencyLabel({
  id,
  byId,
  roleLabel,
  t,
}: {
  readonly id: string
  readonly byId: ReadonlyMap<string, TaskRow>
  readonly roleLabel: (name: string) => string
  readonly t: CompanyT
}) {
  const dependency = byId.get(id)
  if (dependency === undefined) {
    return (
      <span className={cx(s['wk-dep'], s['wk-dep-missing'])} title={t('tasks.missing', { id })}>
        <span className={cx(s['wk-dep-subject'])}>{t('tasks.missing', { id })}</span>
      </span>
    )
  }
  const owner = dependency.ownerName === null ? t('tasks.unassigned') : roleLabel(dependency.ownerName)
  return (
    <span className={cx(s['wk-dep'])} title={`${owner} · ${dependency.subject} · ${id}`} data-dep-id={id}>
      <span className={cx(s['wk-dep-owner'])}>{owner}</span>
      <span className={cx(s['wk-dep-sep'])}>·</span>
      <span className={cx(s['wk-dep-subject'])}>{dependency.subject}</span>
    </span>
  )
}

/**
 * 任务板表格视图（纯展示）：成员行 + 共享任务表（owner / 依赖 / 修订号）。
 * 「任务板」平台页签体（`company-tabs.tsx` 的 `TasksTab`）用它渲染。
 *
 * 行与看板同源：走 `tasksFromTeamView`（过滤 deleted、owner 显示名、revision 归一），
 * 不再直接吃 raw `view.tasks`——否则 deleted 会进表、deleted 的映射永远不命中。
 * @param props.view - 团队视图（可空：未加载时给空态）。
 * @returns 表格。
 */
function teamViewFromSessions(
  state: {
    readonly projectionsBySession?: Readonly<Record<string, { readonly values?: { readonly agentTeam?: unknown } } | undefined>>
    readonly byId?: Readonly<Record<string, { readonly projectionValues?: { readonly agentTeam?: unknown } } | undefined>>
  },
  lead: SessionId,
): TeamViewLike | undefined {
  return (
    state.projectionsBySession?.[lead]?.values?.agentTeam
    ?? state.byId?.[lead]?.projectionValues?.agentTeam
  ) as TeamViewLike | undefined
}

export function TasksTableView({
  view,
  roleLabel = name => name,
  t = defaultT,
}: {
  readonly view: TeamViewLike | null
  readonly roleLabel?: (name: string) => string
  readonly t?: CompanyT
}) {
  if (view === null) return <StateNote kind="loading" text={t('tasks.loading')} />
  const safeMembers = safeTypedArray(view.members)
  const safeTasks = safeTypedArray(view.tasks)
  const tasks = tasksFromTeamView({ ...view, members: safeMembers, tasks: safeTasks })
  const byId = new Map(tasks.map(task => [task.id, task]))
  const memberStatuses = safeMembers.map((member) => {
    const statusKey = `presence.status.${presenceStatusFromPhase(member.phase)}` as CompanyKey
    return `${roleLabel(memberDisplayKey(member))}(${t(statusKey)})`
  })
  return (
    <>
      <div className={cx(primitivesCss['wk-meta'], s['wk-mb-xs'])}>
        {t('tasks.members', { members: joinList(memberStatuses, listSeparator(t)) || t('tasks.noMembers') })}
      </div>
      {tasks.length === 0
        ? <StateNote text={t('tasks.empty')} />
        : (
          <div className={cx(s['wk-task-list'])} role="list" aria-label={t('tasks.title')}>
            <div className={cx(s['wk-task-list-head'])} aria-hidden="true">
              <span>{t('tasks.col.task')}</span>
              <span>{t('tasks.col.dependencies')}</span>
              <span>{t('tasks.col.status')}</span>
              <span>{t('tasks.col.owner')}</span>
            </div>
            {tasks.map(task => (
              <div key={task.id} role="listitem" className={cx(s['wk-task-row'])}>
                <div className={cx(s['wk-task-cell'])} data-col="subject">
                  <span className={cx(s['wk-cell-id'])}>{task.id}@{task.revision}</span>
                  <span>{task.subject}</span>
                </div>
                <div className={cx(s['wk-task-cell'])} data-col="blocked">
                  {task.blockedBy.length === 0
                    ? '—'
                    : (
                      <span className={cx(s['wk-deps'])}>
                        {task.blockedBy.map(id => <DependencyLabel key={id} id={id} byId={byId} roleLabel={roleLabel} t={t} />)}
                      </span>
                    )}
                </div>
                <div className={cx(s['wk-task-cell'])} data-col="status">
                  <Tag tone={task.status === 'completed' ? 'success' : task.status === 'in_progress' ? 'info' : 'outline'}>
                    {Object.hasOwn(STATUS_KEYS, task.status) ? t(STATUS_KEYS[task.status] as CompanyKey) : task.status}
                  </Tag>
                  {task.status === 'pending' && !task.ready ? <span className={cx(primitivesCss['wk-meta'])}>{t('tasks.blocked')}</span> : null}
                  {task.statusGap ? <span className={cx(primitivesCss['wk-meta'])}>{` · ${t('tasks.gap.status')}`}</span> : null}
                  {task.revisionGap ? <span className={cx(primitivesCss['wk-meta'])}>{` · ${t('tasks.gap.revision')}`}</span> : null}
                </div>
                <div className={cx(s['wk-task-cell'])} data-col="owner">{task.ownerName === null ? t('tasks.unassigned') : roleLabel(task.ownerName)}</div>
              </div>
            ))}
          </div>
        )}
    </>
  )
}

/** 组件 props：槽的运行时 props + 注入面（Lead 寻址 + 打开平台页签）。 */
export type TasksActionProps =
  PropsRuntime<'conversation.session.header.actions'>
  & {
    readonly t?: CompanyT
    /** 团队态挂在 Lead 上：把任意会话归到它的 Lead（0.1.7 起纯函数，无 team RPC）。 */
    readonly leadOf: (sessionId: SessionId) => SessionId
    /** 打开右栏「任务板」平台页签（`ctx.sidebarRight.openTab('company-tasks')`）。 */
    readonly openTasks: () => void
  }

/**
 * 任务板入口按钮（条目 ② S3）：点击打开右栏平台页签——页签可被拖出成浮窗（可移动/可缩放），
 * 从根上消灭"两个 anchored 弹窗互盖、都不能移动"（原始投诉）。表格本体在「任务板」页签体里
 * （`company-tabs.tsx` 的 `TasksTab`，与本文件共用 `TasksTableView`）。
 * @param props - 槽运行时 props 与注入面。
 * @returns 头部按钮（带活动任务计数）。
 */
export function TasksAction({ sessionId, leadOf, openTasks, useSessions, t = defaultT }: TasksActionProps) {
  // 活动任务计数：直接读 Lead 的 `agentTeam` 投影（live 优先，缺席回退 `byId[lead].projectionValues`，零多余对象分配）。
  const lead = leadOf(sessionId)
  const team = useSessions(state => teamViewFromSessions(state, lead))
  const rawTasks: readonly unknown[] = safeTypedArray(team?.tasks)
  const live = rawTasks
    .filter((task) => {
      if (task === null || typeof task !== 'object' || Array.isArray(task)) return false
      const status: unknown = Reflect.get(task, 'status')
      return status !== 'completed' && status !== 'deleted'
    }).length

  return (
    <Button
      size="sm"
      variant="ghost"
      title={t('tasks.actionTitle')}
      icon={<IconChecklistOutlineMedium />}
      onClick={openTasks}
    >
      {t('tasks.action')}{live === 0 ? '' : ` (${String(live)})`}
    </Button>
  )
}
