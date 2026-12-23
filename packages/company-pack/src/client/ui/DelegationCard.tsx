/** 委派工具卡（R3，S2 令牌化）：把 CEO 的命名委托工具渲染成"给职能的 brief 卡"——任务进、稿子出。 */
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import { delegationStateOf, parseArgsObject, resultTextOf, textOf, type CardState, type DelegationCardState } from '../../lib/presence/tool-card.ts'
import { DELEGATION_TOOL_ROLES, type RoleId } from '../../lib/shared/role-copy.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'
import { roleText } from '../roles.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import s from './delegation-cards.module.css'

/** 卡片生命周期（S2 起与团队工具卡共用同一实现，见 `lib/tool-card.ts`）。 */
export type { CardState, DelegationCardState }

const STATE_KEYS: Record<DelegationCardState, CompanyKey> = {
  running: 'delegation.running',
  dispatched: 'delegation.dispatched',
  ok: 'delegation.ok',
  error: 'delegation.error',
  stopped: 'delegation.stopped',
}

/** brief 的两段：`description` 是短标题，`prompt` 是完整任务（dsh-tool-subagent 的 schema 字段）。 */
export interface Brief {
  readonly title: string
  readonly prompt: string
}

/** 一张卡的全部展示事实——**纯函数产物**，keyless 单测直接断言它（不需要 DOM、不需要模型）。 */
export interface DelegationCardModel {
  /** canonical role id；未知工具为 null。 */
  readonly roleId: RoleId | null
  readonly state: DelegationCardState
  readonly brief: Brief
  readonly output: string | null
  readonly durationMs?: number | undefined
}

function durationMsOf(block: ToolCallViewProps['block']): number | undefined {
  if (!('kind' in block)) return undefined
  const callTime = 'callTime' in block && typeof block.callTime === 'number' ? block.callTime : undefined
  const endTime = 'time' in block && typeof block.time === 'number' ? block.time : undefined
  if (typeof callTime !== 'number' || typeof endTime !== 'number' || endTime <= callTime) return undefined
  return endTime - callTime
}

/** 紧凑耗时格式化（`tabular-nums` 消费；`<1s` 省略，`1-59s` 显示 `12s`，`>=60s` 显示 `2m14s`）。 */
export function formatCompactDuration(ms: number | undefined): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 1000) return null
  const totalSec = Math.floor(ms / 1000)
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  if (mins === 0) return `${String(secs)}s`
  return `${String(mins)}m${String(secs).padStart(2, '0')}s`
}

/** 解析 brief；流式期间 argsRaw 可能是截断的 JSON 前缀，回退成原文（别把卡片变成空）。 */
function parseBrief(argsRaw: string): Brief {
  const parsed = parseArgsObject(argsRaw)
  if (parsed !== null) {
    const title = textOf(parsed, 'description')
    const prompt = textOf(parsed, 'prompt')
    if (title !== '' || prompt !== '') return { title, prompt }
  }
  // 截断的 JSON：原文比"（空）"有用。
  return { title: '', prompt: argsRaw }
}

/**
 * 从 wire 事实推导一张卡的全部展示内容（纯函数，可回放、可单测）。
 * @param toolName - wire 工具名（`vp_eng` / `vp_sales`）。
 * @param block - 冻结的 running call 或 settled result 节点。
 * @returns 展示模型。
 */
export function delegationCardModel(toolName: string, block: ToolCallViewProps['block']): DelegationCardModel {
  const settled = 'kind' in block
  // rc.2：`PreparingToolCall`（参数还没到）没有 `argsRaw`，只有 `StartedToolCall` 有 ⇒ 收窄后再读。
  const call = settled ? block.call : block
  const argsRaw = (call !== null && 'argsRaw' in call ? call.argsRaw : undefined) ?? ''
  const durationMs = durationMsOf(block)
  return {
    roleId: (Object.hasOwn(DELEGATION_TOOL_ROLES, toolName) ? DELEGATION_TOOL_ROLES[toolName] : undefined) ?? null,
    state: delegationStateOf(block),
    brief: parseBrief(argsRaw),
    output: resultTextOf(block),
    ...(durationMs === undefined ? {} : { durationMs }),
  }
}

/**
 * 渲染一次命名委托：默认收敛为 1 行克制事件胶囊（12px 角色徽标 + 一句话任务标题 + 状态 + 耗时 + 查看轨迹），
 * 点击可展开完整 brief 与交回稿件，消除中栏重型仪表盘并与右栏复读。
 * 组件是 call/result 切片的纯函数——同一份会话日志永远渲染出同一张卡。
 *
 * S2：状态色带由 CSS（`.wk-delegation[data-state]` + `--dsw-alias-state-*` 令牌），
 * 「查看轨迹」使用官方 `Button`；**可访问名不变**（replay 金样与断言依赖它）。
 * @param props - keyed toolview 载荷（`toolName` 决定汇报对象，`block` 是 call/result 节点）。
 * @returns 委派事件胶囊卡。
 */
export function DelegationCard({ toolName, block, inspect, t }: ToolCallViewProps & { readonly t: CompanyT }) {
  const { roleId, state, brief, output, durationMs } = delegationCardModel(toolName, block)
  const role = roleId === null ? toolName : roleText(roleId, 'delegation', t)
  const [expanded, setExpanded] = useState(false)
  const expandable = state === 'dispatched' || output !== null || brief.prompt !== ''
  const open = expanded && expandable
  const toggle = (): void => { setExpanded(value => !value) }
  const toggleFromKeyboard = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!expandable || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    toggle()
  }

  const badgeMark = roleId === null ? undefined : ROLE_MARK[roleId]
  const durationLabel = formatCompactDuration(durationMs)

  const header: ReactNode = (
    <div className={cx(s['wk-delegation-head'])}>
      <div
        className={cx(s['wk-delegation-trigger'])}
        role={expandable ? 'button' : undefined}
        tabIndex={expandable ? 0 : undefined}
        aria-expanded={expandable ? open : undefined}
        onClick={expandable ? toggle : undefined}
        onKeyDown={expandable ? toggleFromKeyboard : undefined}
      >
        {badgeMark !== undefined && roleId !== null ? (
          <span className={cx(roleBadgeCss['wk-role-badge'], roleBadgeCss['wk-role-badge-xs'])} data-wk-role={roleId} aria-hidden="true">{badgeMark}</span>
        ) : null}
        <span className={cx(s['wk-delegation-role'])}>{t('delegation.assigned', { role })}</span>
        {!open && brief.title !== '' ? (
          <span className={cx(s['wk-delegation-inline-title'])} title={brief.title}>{brief.title}</span>
        ) : null}
        <span className={cx(s['wk-delegation-state'])}>{t(STATE_KEYS[state])}</span>
        {durationLabel !== null ? (
          <span className={cx(s['wk-delegation-duration'])}>{durationLabel}</span>
        ) : null}
        <span className={cx(s['wk-flex-spacer'])} />
        {expandable && <span className={cx(s['wk-delegation-state'])}>{open ? t('delegation.collapse') : t('delegation.expand')}</span>}
      </div>
      {inspect !== undefined ? (
        <Button size="sm" variant="ghost" onClick={inspect}>{t('delegation.inspect')}</Button>
      ) : null}
    </div>
  )

  return (
    <div
      className={cx(s['wk-delegation'], s['wk-delegation-capsule'])}
      data-tool={toolName}
      data-state={state}
      data-delegation-capsule={open ? 'expanded' : 'compact'}
    >
      {header}
      {open ? (
        <div className={cx(s['wk-delegation-body'])}>
          {brief.title !== '' ? <div className={cx(s['wk-delegation-title'])}>{brief.title}</div> : null}
          {brief.prompt !== '' ? <pre className={cx(s['wk-delegation-pre'])}>{brief.prompt}</pre> : null}
          {state === 'dispatched' ? (
            <div className={cx(s['wk-mt-sm'])}>
              <div className={cx(s['wk-delegation-state'])} data-role="delegation-dispatched-hint">{t('delegation.dispatchedHint')}</div>
            </div>
          ) : output !== null ? (
            <div className={cx(s['wk-mt-sm'])}>
              <div className={cx(s['wk-delegation-state'])}>{t('delegation.output')}</div>
              <pre className={cx(s['wk-delegation-result'])} data-role="delegation-result">{output}</pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
