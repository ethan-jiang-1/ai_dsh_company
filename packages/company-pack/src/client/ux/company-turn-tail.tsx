/**
 * Wave S4 + W2 Turn 级 R16 里程碑收口卡：
 * 1) 经 `ctx.uiConversation.events.register` 注册 `companyTurnSummaryDefinition`（绝不占用 `'chat'` 分组 L3 禁区）；
 * 2) 仅记录有实质业务产出的工具（双签 / 委派 / 交付 / 派活 / 建改任务），忽略纯轮询工具（`wait_agent`/`list_agents`/`team_task_list`/`team_task_get`）；
 * 3) 经 `conversation.chat.turnTail` 以对齐 `ui-deliverables` / `ui-schedule` 的 R16 + 40px R10 图标瓦片美学呈现；无实质产出的回合静默返回 `null`。
 */
import type { ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {
  ConversationMatch,
  ConversationNodeDefinition,
  TurnLocation,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import { asOptional } from '../../lib/shared/guards.ts'
import { ROLE_COPY } from '../../lib/shared/role-copy.ts'
import {
  COMPANY_DELEGATION_SPAWN_TOOLS,
  toolResultCallId,
  toolResultIsError,
  type SessionEventDataLike,
} from '../../lib/presence/session-events.ts'
import { QUIET_TEAM_TOOL_KEYS, TEAM_TOOL_KEYS } from '../contract/team-tool-keys.ts'
import { COMPANY_NS } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import s from './company-turn-tail.module.css'

export const COMPANY_TURN_SUMMARY_KIND = 'company-turn-summary' as const
export const COMPANY_TURN_TAIL_ID = 'company-turn-summary' as const

export interface CompanyTurnSummaryData {
  readonly turn: number
  readonly completedTools: readonly string[]
  readonly hasSignoff: boolean
  readonly hasDelegation: boolean
  readonly hasDeliverable: boolean
}

declare module '@deepseek-ai/dsh-client-ui-conversation/client' {
  interface ConversationTurnDataMap {
    'company-turn-summary': CompanyTurnSummaryData
  }
}

interface CompanyTurnState {
  readonly turn: number
  readonly calls: ReadonlyMap<string, string>
  readonly completedCallIds: ReadonlySet<string>
  readonly completedTools: readonly string[]
  readonly hasSignoff: boolean
  readonly hasDelegation: boolean
  readonly hasDeliverable: boolean
}

const TEAM_SET = new Set<string>(TEAM_TOOL_KEYS)

/** 判别一条工具名是否属于梦之队**实质**公司协同动作（过滤纯轮询噪声，保持普通回合安静）。 */
export function isCompanyTurnTool(name: string): boolean {
  if (QUIET_TEAM_TOOL_KEYS.has(name)) return false
  if (name === 'request_signoff' || name === 'present') return true
  if (name.startsWith('company_')) return true
  return COMPANY_DELEGATION_SPAWN_TOOLS.has(name) || TEAM_SET.has(name)
}

/** 回合级累积定义：`ctx.uiConversation.events.register`（严禁二次注册 `groups` `'chat'`）。 */
export const companyTurnSummaryDefinition: ConversationNodeDefinition<CompanyTurnState> = {
  kind: COMPANY_TURN_SUMMARY_KIND,
  match: (event) => {
    if (event.type === 'turn/start') return { id: String(event.data.turn), role: 'start' }
    if (event.type === 'tool/call') {
      return isCompanyTurnTool(event.data.name)
        ? { id: String(event.data.turn), role: 'update' }
        : null
    }
    if (event.type === 'tool/result') {
      const surfaceOp = (event as { readonly surfaceOp?: unknown }).surfaceOp
      if (surfaceOp !== undefined && surfaceOp !== 'append') return null
      return { id: String(event.data.turn), role: 'update' }
    }
    return null
  },
  start: (_context, match: ConversationMatch) => {
    if (match.event.type !== 'turn/start') {
      throw new Error('company-turn-summary start requires turn/start')
    }
    return {
      turn: match.event.data.turn,
      calls: new Map<string, string>(),
      completedCallIds: new Set<string>(),
      completedTools: [],
      hasSignoff: false,
      hasDelegation: false,
      hasDeliverable: false,
    }
  },
  update: (context, match: ConversationMatch) => {
    const state = context.state
    if (match.event.type === 'tool/call') {
      if (!isCompanyTurnTool(match.event.data.name)) return state
      const calls = new Map(state.calls)
      calls.set(String(match.event.data.callId), match.event.data.name)
      return { ...state, calls }
    }
    if (match.event.type !== 'tool/result') return state
    const eventData = match.event.data as SessionEventDataLike | undefined
    if (toolResultIsError(eventData)) return state
    const callId = toolResultCallId(eventData)
    const toolName = state.calls.get(callId)
    if (toolName === undefined || state.completedCallIds.has(callId)) return state
    const completedCallIds = new Set(state.completedCallIds)
    completedCallIds.add(callId)
    const completedTools = [...state.completedTools, toolName]
    return {
      ...state,
      completedCallIds,
      completedTools,
      hasSignoff: state.hasSignoff || toolName === 'request_signoff',
      hasDelegation: state.hasDelegation || COMPANY_DELEGATION_SPAWN_TOOLS.has(toolName),
      hasDeliverable: state.hasDeliverable || toolName === 'present',
    }
  },
  buildLocationData: (context, scope, previous) => {
    if (scope !== 'turn' || context.state === undefined) return null
    if (context.state.completedTools.length === 0) return null
    const value: CompanyTurnSummaryData = {
      turn: context.state.turn,
      completedTools: context.state.completedTools,
      hasSignoff: context.state.hasSignoff,
      hasDelegation: context.state.hasDelegation,
      hasDeliverable: context.state.hasDeliverable,
    }
    if (
      previous?.kind === 'turn'
      && previous.turn === context.state.turn
      && previous.key === COMPANY_TURN_SUMMARY_KIND
      && previous.value.completedTools === context.state.completedTools
      && previous.value.hasSignoff === context.state.hasSignoff
      && previous.value.hasDelegation === context.state.hasDelegation
      && previous.value.hasDeliverable === context.state.hasDeliverable
    ) {
      return previous
    }
    return {
      kind: 'turn',
      turn: context.state.turn,
      key: COMPANY_TURN_SUMMARY_KIND,
      value,
    }
  },
}

/** 读取某个已结束回合上的公司协同摘要（非公司回合返回 `null`）。 */
export function selectCompanyTurnSummary(turn: TurnLocation): CompanyTurnSummaryData | null {
  const data = turn.data.get(COMPANY_TURN_SUMMARY_KIND)
  if (data === undefined || data.completedTools.length === 0) return null
  return data
}

export interface CompanyTurnTailInjected {
  readonly openOps: () => void
  readonly openArchive: () => void
}

export type CompanyTurnTailCardProps =
  PropsRuntime<'conversation.chat.turnTail'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CompanyTurnTailInjected>

function milestoneToneOf(summary: CompanyTurnSummaryData, hasDeliverable: boolean): 'signoff' | 'deliverable' | 'delegation' {
  if (summary.hasSignoff) return 'signoff'
  if (hasDeliverable) return 'deliverable'
  return 'delegation'
}

/** 判别 DSH 0.2.2 原生 `ui-deliverables` 在本回合是否已产出交付卡片或变更卡片（BUG-599，对齐 `turn-deliverables.ts` `ChangesTurnData`）。 */
export function hasNativeTurnDeliverables(turn: TurnLocation): boolean {
  const getData: unknown = Reflect.get(turn.data, 'get')
  if (typeof getData !== 'function') return false
  const deliverables: unknown = Reflect.apply(getData, turn.data, ['deliverables'])
  if (typeof deliverables !== 'object' || deliverables === null) return false
  const presented: unknown = Reflect.get(deliverables, 'presented')
  if (Array.isArray(presented) && presented.length > 0) return true
  const changes: unknown = Reflect.get(deliverables, 'changes')
  return typeof changes === 'object' && changes !== null && typeof Reflect.get(changes, 'seq') === 'number'
}

function noopTurnSessions<S>(sel: (state: {
  readonly projectionsBySession: Readonly<Record<string, { readonly values: Readonly<Record<string, unknown>> } | undefined>>
}) => S): S {
  return sel({ projectionsBySession: {} })
}

function presetFromTurnSessions(
  s: {
    readonly projectionsBySession?: Readonly<Record<string, { readonly values?: { readonly agentPreset?: unknown } } | undefined>>
    readonly byId?: Readonly<Record<string, { readonly projectionValues?: { readonly agentPreset?: unknown } } | undefined>>
  },
  sessionId: SessionId | undefined,
): unknown {
  if (sessionId === undefined) return undefined
  return s.projectionsBySession?.[sessionId]?.values?.agentPreset
    ?? s.byId?.[sessionId]?.projectionValues?.agentPreset
}

/** `conversation.chat.turnTail` R16 里程碑收口卡（40px R10 图标瓦片；非公司会话与零实质产出静默返回 null）。 */
export function CompanyTurnTailCard({
  sessionId,
  useSessions,
  turn,
  openOps,
  openArchive,
  t,
}: CompanyTurnTailCardProps): ReactNode {
  const scopedSessionId = asOptional(sessionId)
  const hasSessionScope = typeof useSessions === 'function' && scopedSessionId !== undefined
  const sessionHook = typeof useSessions === 'function'
    ? useSessions
    : (noopTurnSessions as unknown as NonNullable<typeof useSessions>)
  const presetRaw = sessionHook(s => presetFromTurnSessions(s, scopedSessionId))
  const summary = selectCompanyTurnSummary(turn)
  if (summary === null) return null
  if (hasSessionScope && (typeof presetRaw !== 'string' || !Object.hasOwn(ROLE_COPY, presetRaw))) {
    return null
  }
  const hasDeliverable = summary.hasDeliverable || hasNativeTurnDeliverables(turn)
  const tone = milestoneToneOf(summary, hasDeliverable)
  const summaryLabel = summary.completedTools.length === 1
    ? t('turnTail.summaryOne')
    : t('turnTail.summary', { count: summary.completedTools.length })

  // V6.5 Slice 3 + BUG-599：本回合已携带 `present` 或 DSH 0.2.2 原生 `ui-deliverables`（`presented`/`changes`）时，
  // 收敛为单行紧贴里程碑胶囊，消除两张 40px 大卡垂直打架。
  if (hasDeliverable) {
    return (
      <div
        className={cx(s['wk-turn-tail'], s['wk-turn-tail-compact'])}
        data-company-turn-tail=""
        data-turn-tail-compact="true"
        data-milestone-tone={tone}
      >
        <div className={cx(s['wk-turn-tail-compact-copy'])}>
          <span className={cx(s['wk-turn-tail-title'])}>{summaryLabel}</span>
          <div className={cx(s['wk-turn-tail-meta'])}>
            {summary.hasSignoff ? <Tag tone="warning">{t('turnTail.signoff')}</Tag> : null}
            {summary.hasDelegation ? <Tag tone="info">{t('turnTail.delegation')}</Tag> : null}
            <Tag tone="success">{t('turnTail.deliverable')}</Tag>
          </div>
        </div>
        <div className={cx(s['wk-turn-tail-actions'])}>
          <Button size="sm" variant="ghost" onClick={openOps}>
            {t('turnTail.openOps')}
          </Button>
          <Button size="sm" variant="ghost" onClick={openArchive}>
            {t('turnTail.openArchive')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className={cx(s['wk-turn-tail'])} data-company-turn-tail="" data-turn-tail-compact="false" data-milestone-tone={tone}>
      <div className={cx(s['wk-turn-tail-main'])}>
        <span className={cx(s['wk-turn-tail-tile'])} data-milestone-tone={tone} aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            {tone === 'signoff' ? (
              <path d="M12 3L4 7v6c0 4.5 3.4 7.7 8 9 4.6-1.3 8-4.5 8-9V7l-8-4Zm-1.2 11.4-2.8-2.8 1.2-1.2 1.6 1.6 3.9-3.9 1.2 1.2-5.1 5.1Z" fill="currentColor" />
            ) : (
              <path d="M12 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm-6 9a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Zm12 0a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM8.5 14l2.5-3.2M15.5 14 13 10.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            )}
          </svg>
        </span>
        <div className={cx(s['wk-turn-tail-copy'])}>
          <div className={cx(s['wk-turn-tail-title'])}>{summaryLabel}</div>
          {summary.hasSignoff || summary.hasDelegation ? (
            <div className={cx(s['wk-turn-tail-meta'])}>
              {summary.hasSignoff ? <Tag tone="warning">{t('turnTail.signoff')}</Tag> : null}
              {summary.hasDelegation ? <Tag tone="info">{t('turnTail.delegation')}</Tag> : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className={cx(s['wk-turn-tail-actions'])}>
        <Button size="sm" variant="outline" onClick={openOps}>
          {t('turnTail.openOps')}
        </Button>
        <Button size="sm" variant="ghost" onClick={openArchive}>
          {t('turnTail.openArchive')}
        </Button>
      </div>
    </div>
  )
}
