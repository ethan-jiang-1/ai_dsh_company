/**
 * Host session projection: lightweight company session pulse (`companySessionPulse`).
 *
 * 将会话内高价值公司态势（待审批/问询、活跃委派、累计委派、正式签批、已交付 present 计数、
 * 最近回合终态、单调修订号）折成只读 wire 投影，自动通过 DSH `sessions.list` 的
 * `projectionValues` 推送到全部客户端视图，供待办/档案室/悬停脉搏卡/HQ 做事件驱动失效刷新。
 *
 * 严格只消费 `vendor/dsh` `KNOWN_SESSION_EVENT_TYPES` 中的真实事件（零影子事件名）：
 * - `approval/asked` ↔ `approval/decided`（并于 `turn/end` 清算当轮未决审批）
 * - `tool/call`(`ask_user_question`) ↔ `tool/result`（排除 `pending: true` / `TOOL_OUTCOME_UNKNOWN`）/ `user/message`(`user-question-reply`)
 * - 真实委派工具 `tool/call` ↔ `tool/result`（拦截/失败不计入 `delegationCount`；异步激活追至 `subagent-settled`）
 * - 原生派发事件 `subagent/catalog`、`team/member`、`tool-workflow/run-start`/`run-end`
 * - `deliverables/presented` 与 `turn/end`
 *
 * 注册是可选贡献：没有 `sessionProjections` 的最小测试桩不挂，客户端按 absent 安全降级。
 */
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import {
  COMPANY_DELEGATION_SPAWN_TOOLS,
  isPendingQuestionResult,
  questionReplyCallId,
  subagentActivationChildId,
  subagentSettledChildId,
  teammateActivationMemberId,
  toolResultCallId,
  toolResultIsError,
  type SessionEventDataLike,
} from '../../lib/presence/session-events.ts'

export const COMPANY_SESSION_PULSE_KEY = 'companySessionPulse'

/** 本投影监听的全部会话事件类型（唯一真源，单测与 `KNOWN_SESSION_EVENT_TYPES` 逐项对账）。 */
export const COMPANY_SESSION_PULSE_EVENTS = [
  'tool/call',
  'tool/result',
  'approval/asked',
  'approval/decided',
  'user/message',
  'subagent/catalog',
  'team/member',
  'tool-workflow/run-start',
  'tool-workflow/run-end',
  'deliverables/presented',
  'turn/end',
] as const

const MAX_TRACKED_IDS = 64
const ASK_USER_QUESTION_TOOL = 'ask_user_question'
const REQUEST_SIGNOFF_TOOL = 'request_signoff'

/** 全部真实挂载的委派派发工具（与 presets/* 及 subagent-retry 对账，零幽灵工具名）。 */
export const DELEGATION_SPAWN_TOOLS = COMPANY_DELEGATION_SPAWN_TOOLS

interface PulseState {
  readonly revision: number
  readonly pendingSignoffIds: readonly string[]
  readonly activeDelegationIds: readonly string[]
  readonly delegationCount: number
  readonly signoffCount: number
  readonly presentedCount: number
  readonly lastTurnEnd?: string
}

export interface CompanySessionPulseView {
  readonly revision: number
  readonly pendingSignoffs: number
  readonly activeDelegations: number
  readonly delegationCount: number
  readonly signoffCount: number
  readonly presentedCount: number
  readonly lastTurnEnd?: string
}

interface PulseEventLike {
  readonly type: string
  readonly data?: SessionEventDataLike
}

const stateSchema = z.object({
  revision: z.number().int().nonnegative(),
  pendingSignoffIds: z.array(z.string()),
  activeDelegationIds: z.array(z.string()),
  delegationCount: z.number().int().nonnegative(),
  signoffCount: z.number().int().nonnegative(),
  presentedCount: z.number().int().nonnegative(),
  lastTurnEnd: z.string().optional(),
}).strict()

const viewSchema = z.object({
  revision: z.number().int().nonnegative(),
  pendingSignoffs: z.number().int().nonnegative(),
  activeDelegations: z.number().int().nonnegative(),
  delegationCount: z.number().int().nonnegative(),
  signoffCount: z.number().int().nonnegative(),
  presentedCount: z.number().int().nonnegative(),
  lastTurnEnd: z.string().optional(),
}).strict()

function appendBounded(list: readonly string[], id: string): readonly string[] {
  if (list.includes(id)) return list
  const next = [...list, id]
  return next.length > MAX_TRACKED_IDS ? next.slice(next.length - MAX_TRACKED_IDS) : next
}

function removeId(list: readonly string[], id: string): readonly string[] {
  if (!list.includes(id)) return list
  return list.filter(entry => entry !== id)
}

function hasPendingCall(activeDelegationIds: readonly string[]): boolean {
  return activeDelegationIds.some(entry => entry.startsWith('call:'))
}

function hasActiveWorkflow(activeDelegationIds: readonly string[]): boolean {
  return activeDelegationIds.some(entry => entry.startsWith('wf:'))
}

export const companySessionPulseDefinition = {
  key: COMPANY_SESSION_PULSE_KEY,
  stateSchema,
  init: (): PulseState => ({
    revision: 0,
    pendingSignoffIds: [],
    activeDelegationIds: [],
    delegationCount: 0,
    signoffCount: 0,
    presentedCount: 0,
  }),
  apply: (state: PulseState, event: PulseEventLike): PulseState => {
    switch (event.type) {
      case 'tool/call': {
        const name = typeof event.data?.name === 'string' ? event.data.name : ''
        const callId = typeof event.data?.callId === 'string' && event.data.callId !== ''
          ? event.data.callId
          : `call-${String(state.revision + 1)}`
        if (name === ASK_USER_QUESTION_TOOL) {
          return {
            ...state,
            revision: state.revision + 1,
            pendingSignoffIds: appendBounded(state.pendingSignoffIds, `q:${callId}`),
          }
        }
        if (DELEGATION_SPAWN_TOOLS.has(name)) {
          // BUG-435：DSH 先写 tool/call 再做 compliance-guards / pre-execute；只登记在途 call，
          // 等 tool/result(isError !== true) 或原生派发事件确认生效后再递增 delegationCount。
          return {
            ...state,
            revision: state.revision + 1,
            activeDelegationIds: appendBounded(state.activeDelegationIds, `call:${callId}`),
          }
        }
        return state
      }
      case 'tool/result': {
        const callId = toolResultCallId(event.data)
        if (callId === '') return state
        const nextSignoffs = isPendingQuestionResult(event.data)
          ? state.pendingSignoffIds
          : removeId(state.pendingSignoffIds, `q:${callId}`)
        const callKey = `call:${callId}`
        const hadPendingDelegation = state.activeDelegationIds.includes(callKey)
        let nextDelegations = removeId(state.activeDelegationIds, callKey)
        let nextDelegationCount = state.delegationCount
        if (hadPendingDelegation && !toolResultIsError(event.data)) {
          nextDelegationCount += 1
          const childId = subagentActivationChildId(event.data)
          if (childId !== '') {
            // BUG-446：异步 subagent activation 返回后子会话仍在后台跑，转为跟踪 child:<id> 直至 subagent-settled。
            nextDelegations = appendBounded(nextDelegations, `child:${childId}`)
          }
          const memberId = teammateActivationMemberId(event.data)
          if (memberId !== '') {
            // BUG-493：spawn_teammate 返回 JSON `{member:{id}}`，需记入 member:<id> 防止活跃人数归零。
            nextDelegations = appendBounded(nextDelegations, `member:${memberId}`)
          }
        }
        if (
          nextSignoffs === state.pendingSignoffIds
          && nextDelegations === state.activeDelegationIds
          && nextDelegationCount === state.delegationCount
        ) {
          return state
        }
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: nextSignoffs,
          activeDelegationIds: nextDelegations,
          delegationCount: nextDelegationCount,
        }
      }
      case 'subagent/catalog': {
        const childId = typeof event.data?.childId === 'string' ? event.data.childId : ''
        // BUG-456：后台 workflow 已跟踪在 wf:<runId> 下，内部 subagent/catalog 不得重复计 delegationCount 或残留 child:*。
        if (childId === '' || hasPendingCall(state.activeDelegationIds) || hasActiveWorkflow(state.activeDelegationIds)) return state
        const childKey = `child:${childId}`
        if (state.activeDelegationIds.includes(childKey)) return state
        return {
          ...state,
          revision: state.revision + 1,
          activeDelegationIds: appendBounded(state.activeDelegationIds, childKey),
          delegationCount: state.delegationCount + 1,
        }
      }
      case 'team/member': {
        const memberId = typeof event.data?.member?.id === 'string' ? event.data.member.id : ''
        const phase = event.data?.member?.phase
        if (phase === 'failed' || phase === 'idle' || phase === 'completed' || phase === 'stopped' || phase === 'removed') {
          if (memberId === '') return state
          const nextDelegations = removeId(state.activeDelegationIds, `member:${memberId}`)
          if (nextDelegations === state.activeDelegationIds) return state
          return {
            ...state,
            revision: state.revision + 1,
            activeDelegationIds: nextDelegations,
          }
        }
        if (phase !== 'active' && phase !== 'provisioning') return state
        if (memberId !== '') {
          const memberKey = `member:${memberId}`
          if (state.activeDelegationIds.includes(memberKey) || hasPendingCall(state.activeDelegationIds)) return state
          return {
            ...state,
            revision: state.revision + 1,
            activeDelegationIds: appendBounded(state.activeDelegationIds, memberKey),
            delegationCount: state.delegationCount + 1,
          }
        }
        if (phase !== 'active' || hasPendingCall(state.activeDelegationIds)) return state
        return {
          ...state,
          revision: state.revision + 1,
          delegationCount: state.delegationCount + 1,
        }
      }
      case 'tool-workflow/run-start': {
        const runId = typeof event.data?.runId === 'string' ? event.data.runId : ''
        if (runId === '') return state
        const wfKey = `wf:${runId}`
        const alreadyActive = state.activeDelegationIds.includes(wfKey)
        if (alreadyActive) return state
        return {
          ...state,
          revision: state.revision + 1,
          activeDelegationIds: appendBounded(state.activeDelegationIds, wfKey),
          delegationCount: hasPendingCall(state.activeDelegationIds)
            ? state.delegationCount
            : state.delegationCount + 1,
        }
      }
      case 'tool-workflow/run-end': {
        const runId = typeof event.data?.runId === 'string' ? event.data.runId : ''
        if (runId === '') return state
        const nextDelegations = removeId(state.activeDelegationIds, `wf:${runId}`)
        if (nextDelegations === state.activeDelegationIds) return state
        return {
          ...state,
          revision: state.revision + 1,
          activeDelegationIds: nextDelegations,
        }
      }
      case 'approval/asked': {
        const id = typeof event.data?.id === 'string' && event.data.id !== ''
          ? `apr:${event.data.id}`
          : `apr:${String(state.revision + 1)}`
        const isFormalSignoff = event.data?.toolName === REQUEST_SIGNOFF_TOOL
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: appendBounded(state.pendingSignoffIds, id),
          signoffCount: isFormalSignoff ? state.signoffCount + 1 : state.signoffCount,
        }
      }
      case 'approval/decided': {
        const id = typeof event.data?.id === 'string' && event.data.id !== '' ? `apr:${event.data.id}` : ''
        const nextSignoffs = id === '' ? state.pendingSignoffIds : removeId(state.pendingSignoffIds, id)
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: nextSignoffs,
        }
      }
      case 'user/message': {
        const replyCallId = questionReplyCallId(event.data)
        const settledChildId = subagentSettledChildId(event.data)
        const nextSignoffs = replyCallId === ''
          ? state.pendingSignoffIds
          : removeId(state.pendingSignoffIds, `q:${replyCallId}`)
        const nextDelegations = settledChildId === ''
          ? state.activeDelegationIds
          : removeId(removeId(state.activeDelegationIds, `child:${settledChildId}`), `member:${settledChildId}`)
        if (nextSignoffs === state.pendingSignoffIds && nextDelegations === state.activeDelegationIds) return state
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: nextSignoffs,
          activeDelegationIds: nextDelegations,
        }
      }
      case 'deliverables/presented':
        return {
          ...state,
          revision: state.revision + 1,
          presentedCount: state.presentedCount + 1,
        }
      case 'turn/end': {
        const kind = typeof event.data?.reason?.kind === 'string' ? event.data.reason.kind : undefined
        // BUG-436/BUG-493：turn/end 清算当轮 apr:*、卡住的同步 call:* 及未闭合的孤儿 wf:*（防止崩/重启锁死 subagent/catalog），保留可跨 turn 存活的定时 q:* 与后台 child:*/member:*。
        const nextSignoffs = state.pendingSignoffIds.filter(entry => !entry.startsWith('apr:'))
        const nextDelegations = state.activeDelegationIds.filter(entry => !entry.startsWith('call:') && !entry.startsWith('wf:'))
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: nextSignoffs.length === state.pendingSignoffIds.length ? state.pendingSignoffIds : nextSignoffs,
          activeDelegationIds: nextDelegations.length === state.activeDelegationIds.length ? state.activeDelegationIds : nextDelegations,
          ...(kind === undefined ? {} : { lastTurnEnd: kind }),
        }
      }
      default:
        return state
    }
  },
  wire: {
    viewSchema,
    view: (state: PulseState): CompanySessionPulseView => ({
      revision: state.revision,
      pendingSignoffs: state.pendingSignoffIds.length,
      activeDelegations: state.activeDelegationIds.length,
      delegationCount: state.delegationCount,
      signoffCount: state.signoffCount,
      presentedCount: state.presentedCount,
      ...(state.lastTurnEnd === undefined ? {} : { lastTurnEnd: state.lastTurnEnd }),
    }),
  },
  stateVersion: 3,
} as const

/**
 * Register the read-only company session pulse projection; effect-scoped and optional.
 * @param ctx - host context.
 */
export function registerCompanySessionPulse(ctx: Context): void {
  if (typeof (ctx as unknown as { inject?: unknown }).inject !== 'function') return
  ctx.inject(['sessionProjections'], (scope) => {
    const registry = (scope as unknown as {
      readonly sessionProjections?: { register(definition: unknown): () => void }
    }).sessionProjections
    if (registry === undefined) return
    registry.register(companySessionPulseDefinition)
  })
}
