/**
 * 团队工具卡（S2 + W1 分层降噪）：
 * - **聚焦层**（`spawn_teammate` / `send_message` / `interrupt_agent` / `team_task_create` / `team_task_update`）：
 *   渲染为聚焦业务卡，突出委派、跨高管沟通与任务编排；
 * - **静默查询层**（`list_agents` / `wait_agent` / `team_task_list` / `team_task_get`）：
 *   退回 DSH 原生 24px `DisclosureRow`（运行中自动带 `TextShimmer` 流光），消除对话流轮询噪音。
 *
 * ⚠ keyed slot 的 key 域是开放的：拼错**不报错**，卡只是永远不出现。所以
 * `tests/client/ui/team-tool-card.spec.ts` 有一条守卫把 `TEAM_TOOL_KEYS` 与 vendor 的工具注册名钉在一起。
 */
import { joinList, listSeparator } from '../ui/list-separator.ts'
import { useState, type KeyboardEvent } from 'react'
import { zh, type CompanyKey, type CompanyT } from '../locales.ts'
import { memberRoleText } from '../roles.ts'
import { Button, DisclosureRow, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import { formatCompactDuration } from './DelegationCard.tsx'
import {
  cardStateOf,
  parseArgsObject,
  resultTextOf,
  stringListOf,
  textOf,
  type CardState,
} from '../../lib/presence/tool-card.ts'

/**
 * 官方团队工具名（`vendor/dsh/packages/experimental/tool-agent-team/src/index.ts`）——
 * `tool.call.toolview` 的 keyed key，必须与 wire 工具名逐字一致。
 */
export const TEAM_TOOL_KEYS = [
  'spawn_teammate',
  'send_message',
  'list_agents',
  'wait_agent',
  'interrupt_agent',
  'team_task_create',
  'team_task_list',
  'team_task_get',
  'team_task_update',
] as const

/** 底层轮询/读取类团队工具：采用 24px 原生 DisclosureRow 轻行，不以厚卡片淹没高管决策流。 */
export const QUIET_TEAM_TOOL_KEYS: ReadonlySet<string> = new Set([
  'list_agents',
  'wait_agent',
  'team_task_list',
  'team_task_get',
])

const STATE_KEYS: Record<CardState, CompanyKey> = {
  running: 'teamCard.running',
  ok: 'teamCard.ok',
  error: 'teamCard.error',
  stopped: 'teamCard.stopped',
}

function stateDotOf(state: CardState): 'ongoing' | 'idle' | 'warning' {
  if (state === 'running') return 'ongoing'
  if (state === 'error' || state === 'stopped') return 'warning'
  return 'idle'
}

function stateTagTone(state: CardState): 'info' | 'success' | 'danger' | 'warning' {
  if (state === 'running') return 'info'
  if (state === 'ok') return 'success'
  if (state === 'error') return 'danger'
  return 'warning'
}

const defaultT = ((key: CompanyKey, params?: Record<string, string | number>) => {
  const template = zh[key]
  return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
}) as CompanyT

/** 延迟翻译令牌：`ids` 在渲染处按当前语言拼分隔符（模型是语言无关的；BUG-329/333）。 */
interface CardToken { key: CompanyKey; params?: Record<string, string>; readonly ids?: readonly string[] }

/** 一张团队工具卡的展示事实（纯函数产物，keyless 可测）。 */
export interface TeamCardModel {
  /** 公司语义抬头（如「派活 · vp-eng」「发消息 · → coo」）。 */
  readonly title: string
  readonly titleToken?: CardToken | undefined
  /** 次要细节（任务说明 / 消息正文 / 依赖列表）。 */
  readonly detail: string | null
  readonly detailToken?: CardToken | undefined
  /** 任务依赖 id（渲染处按语言拼分隔符）。 */
  readonly blockIds?: readonly string[]
  readonly state: CardState
  readonly output: string | null
}

const TASK_ACTION_KEYS: Readonly<Record<string, CompanyKey>> = {
  claim: 'teamCard.taskAction.claim',
  release: 'teamCard.taskAction.release',
  edit: 'teamCard.taskAction.edit',
  set_dependencies: 'teamCard.taskAction.setDependencies',
  complete: 'teamCard.taskAction.complete',
  reassign: 'teamCard.taskAction.reassign',
  reopen: 'teamCard.taskAction.reopen',
  delete: 'teamCard.taskAction.delete',
}

function localizedTaskAction(action: string, t: CompanyT): string {
  const key = TASK_ACTION_KEYS[action.toLowerCase()]
  return key === undefined ? action : t(key)
}

/**
 * 从 wire 事实推导一张团队工具卡的展示内容（纯函数）。
 * @param toolName - wire 工具名（`TEAM_TOOL_KEYS` 之一）。
 * @param block - 冻结的 running call 或 settled result 节点。
 * @returns 展示模型。
 */
export function teamCardModel(toolName: string, block: ToolCallViewProps['block'], t: CompanyT = defaultT): TeamCardModel {
  const settled = 'kind' in block
  const source = settled ? block.call : block
  const argsRaw = (source !== undefined && source !== null && 'argsRaw' in source ? source.argsRaw : undefined) ?? ''
  const args = parseArgsObject(argsRaw)
  const agent = textOf(args, 'agent')
  const name = textOf(args, 'name')
  const target = textOf(args, 'target')
  const subject = textOf(args, 'subject')
  const taskId = textOf(args, 'task_id')
  const action = textOf(args, 'action')
  const blockers = stringListOf(args, 'blocked_by')
  const owner = textOf(args, 'owner')

  let title = toolName
  let detail: string | null = null
  let titleToken: CardToken | undefined
  let detailToken: CardToken | undefined
  let blockIds: readonly string[] = []
  switch (toolName) {
    case 'spawn_teammate':
      titleToken = name === '' ? { key: 'teamCard.spawnNew' } : { key: 'teamCard.spawn', params: { name: memberRoleText(name, t) } }
      detail = textOf(args, 'description') || textOf(args, 'prompt') || null
      break
    case 'send_message': {
      const sendTarget = agent || target
      titleToken = sendTarget === '' ? { key: 'teamCard.sendMember' } : { key: 'teamCard.send', params: { target: memberRoleText(sendTarget, t) } }
      detail = textOf(args, 'message') || null
      break
    }
    case 'list_agents':
      titleToken = { key: 'teamCard.list' }
      break
    case 'wait_agent':
      titleToken = { key: 'teamCard.wait' }
      break
    case 'interrupt_agent': {
      const interruptTarget = agent || target || name
      titleToken = interruptTarget === ''
        ? { key: 'teamCard.interruptMember' }
        : { key: 'teamCard.interrupt', params: { name: memberRoleText(interruptTarget, t) } }
      break
    }
    case 'team_task_create':
      titleToken = subject === '' ? { key: 'teamCard.taskCreateNew' } : { key: 'teamCard.taskCreate', params: { subject } }
      if (blockers.length > 0) {
        blockIds = blockers
        detailToken = { key: 'teamCard.taskDeps', ids: blockers }
        detail = t('teamCard.taskDeps', { ids: joinList(blockers, listSeparator(t)) })
      }
      break
    case 'team_task_list':
      titleToken = { key: 'teamCard.taskList' }
      break
    case 'team_task_get':
      titleToken = taskId === '' ? { key: 'teamCard.taskGetPending' } : { key: 'teamCard.taskGet', params: { id: taskId } }
      break
    case 'team_task_update':
      titleToken = taskId === ''
        ? { key: 'teamCard.taskUpdatePending' }
        : { key: 'teamCard.taskUpdate', params: { id: taskId, action: action === '' ? '' : ` ${localizedTaskAction(action, t)}` } }
      if (owner !== '') detailToken = { key: 'teamCard.taskAssign', params: { owner: memberRoleText(owner, t) } }
      else if (action.toLowerCase() === 'edit') detail = subject || textOf(args, 'description') || null
      break
    default:
      break
  }

  if (titleToken !== undefined) title = t(titleToken.key, titleToken.params)
  if (detailToken !== undefined) detail = t(detailToken.key, { ...detailToken.params, ...(detailToken.ids === undefined ? {} : { ids: joinList(detailToken.ids, listSeparator(t)) }) })
  else if (blockers.length > 0) detail = t('teamCard.taskDeps', { ids: joinList(blockers, listSeparator(t)) })

  return { title, titleToken, detail, detailToken, blockIds, state: cardStateOf(block), output: resultTextOf(block) }
}

/**
 * 渲染团队工具：查询/等待类用原生 24px DisclosureRow 轻行，编排/委派类用聚焦业务卡。
 */
export function TeamToolCard({ toolName, block, inspect, t = defaultT }: ToolCallViewProps & { readonly t?: CompanyT }) {
  const { title, titleToken, detail, detailToken, blockIds, state, output } = teamCardModel(toolName, block, t)
  const [expanded, setExpanded] = useState(false)
  const resolvedTitle = titleToken === undefined ? title : t(titleToken.key, titleToken.params)
  const resolvedDetail = detail === null
    ? null
    : (detailToken === undefined
      ? detail
      : t(detailToken.key, {
          ...detailToken.params,
          ...(detailToken.ids === undefined
            ? { ids: joinList(blockIds ?? [], listSeparator(t)) }
            : { ids: joinList(detailToken.ids, listSeparator(t)) }),
        }))
  const isQuiet = QUIET_TEAM_TOOL_KEYS.has(toolName)
  const expandable = output !== null || (resolvedDetail !== null && resolvedDetail.length > 60) || (isQuiet && inspect !== undefined)
  const open = expanded && expandable
  const toggle = (): void => { setExpanded(value => !value) }

  if (isQuiet) {
    return (
      <div className="wk-team-quiet-row" data-tool={toolName} data-state={state} data-team-tier="quiet">
        <DisclosureRow
          icon={<StateDot state={stateDotOf(state)} />}
          title={resolvedTitle}
          open={open}
          expandable={expandable}
          onToggle={toggle}
          running={state === 'running'}
          expandOnRowClick
          previewChevron
          collapsedContent={<span className="wk-delegation-state">{t(STATE_KEYS[state])}</span>}
          keepContentWhenOpen
        >
          {output !== null ? (
            <div className="wk-mt-xs">
              <div className="wk-delegation-state">{t('teamCard.result')}</div>
              <pre className="wk-delegation-result" data-role="team-tool-result">{output}</pre>
            </div>
          ) : null}
          {inspect !== undefined ? (
            <div className="wk-delegation-actions">
              <Button size="sm" variant="outline" onClick={inspect}>{t('teamCard.inspect')}</Button>
            </div>
          ) : null}
        </DisclosureRow>
      </div>
    )
  }

  const toggleFromKeyboard = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!expandable || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    toggle()
  }

  const durationMs = 'kind' in block && 'callTime' in block && typeof block.callTime === 'number' && typeof block.time === 'number' && block.time > block.callTime
    ? block.time - block.callTime
    : undefined
  const durationLabel = formatCompactDuration(durationMs)
  const previewDetail = resolvedDetail === null
    ? null
    : (resolvedDetail.length <= 60 ? resolvedDetail : `${resolvedDetail.slice(0, 60)}…`)

  return (
    <div
      className="wk-delegation wk-delegation-capsule"
      data-tool={toolName}
      data-state={state}
      data-team-tier="focus"
      data-delegation-capsule={open ? 'expanded' : 'compact'}
    >
      <div className="wk-delegation-head">
        <div
          className="wk-delegation-trigger"
          role={expandable ? 'button' : undefined}
          tabIndex={expandable ? 0 : undefined}
          aria-expanded={expandable ? open : undefined}
          onClick={expandable ? toggle : undefined}
          onKeyDown={expandable ? toggleFromKeyboard : undefined}
        >
          <span className="wk-delegation-role">{resolvedTitle}</span>
          {!open && previewDetail !== null ? (
            <span className="wk-delegation-inline-title" title={resolvedDetail ?? undefined}>{previewDetail}</span>
          ) : null}
          <Tag tone={stateTagTone(state)}>{t(STATE_KEYS[state])}</Tag>
          {durationLabel !== null ? <span className="wk-delegation-duration">{durationLabel}</span> : null}
          <span className="wk-flex-spacer" />
          {expandable && <span className="wk-delegation-state">{open ? t('teamCard.collapse') : t('teamCard.expand')}</span>}
        </div>
        {inspect !== undefined ? (
          <Button size="sm" variant="ghost" onClick={inspect}>{t('teamCard.inspect')}</Button>
        ) : null}
      </div>
      {open ? (
        <div className="wk-delegation-body">
          {resolvedDetail !== null ? <div className="wk-delegation-title">{resolvedDetail}</div> : null}
          {output !== null ? (
            <div className="wk-mt-sm">
              <div className="wk-delegation-state">{t('teamCard.result')}</div>
              <pre className="wk-delegation-result" data-role="team-tool-result">{output}</pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
