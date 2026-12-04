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
  backgroundWorkflowResult,
  COMPANY_DELEGATION_SPAWN_TOOLS,
  isBackgroundWorkflowCall,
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
  'tool-workflow/agent-start',
  'tool-workflow/agent-end',
  'tool-workflow/run-end',
  'deliverables/presented',
  'turn/end',
] as const

const MAX_TRACKED_IDS = 64
const ASK_USER_QUESTION_TOOL = 'ask_user_question'
const REQUEST_SIGNOFF_TOOL = 'request_signoff'

/** 全部真实挂载的委派派发工具（与 presets/* 及 subagent-retry 对账，零幽灵工具名）。 */
export const DELEGATION_SPAWN_TOOLS = COMPANY_DELEGATION_SPAWN_TOOLS

interface WorkflowChildEntry {
  readonly runId: string
  readonly seq?: number
  readonly childId: string
}

interface PulseState {
  readonly revision: number
  readonly inheritedEventCount: number
  readonly pendingSignoffIds: readonly string[]
  readonly activeDelegationIds: readonly string[]
  readonly delegationCount: number
  readonly signoffCount: number
  readonly presentedCount: number
  readonly lastTurnEnd?: string
  readonly bgCallIds: readonly string[]
  readonly workflowChildren: readonly WorkflowChildEntry[]
  readonly teamMemberIds: Readonly<Record<string, string>>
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
  readonly seq?: number
  readonly type: string
  readonly data?: SessionEventDataLike
}

const stateSchema = z.object({
  revision: z.number().int().nonnegative(),
  inheritedEventCount: z.number().int().nonnegative(),
  pendingSignoffIds: z.array(z.string()),
  activeDelegationIds: z.array(z.string()),
  delegationCount: z.number().int().nonnegative(),
  signoffCount: z.number().int().nonnegative(),
  presentedCount: z.number().int().nonnegative(),
  lastTurnEnd: z.string().optional(),
  bgCallIds: z.array(z.string()),
  workflowChildren: z.array(z.object({
    runId: z.string(),
    seq: z.number().int().nonnegative().optional(),
    childId: z.string(),
  }).strict()),
  teamMemberIds: z.record(z.string(), z.string()),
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
  return activeDelegationIds.some(entry => entry.startsWith('wf:') || entry.startsWith('bgwf:'))
}

function setBoundedMemberMapping(
  map: Readonly<Record<string, string>>,
  name: string,
  id: string,
): Readonly<Record<string, string>> {
  if (name === '' || id === '' || map[name] === id) return map
  const entries = Object.entries(map).filter(([key]) => key !== name)
  entries.push([name, id])
  const trimmed = entries.length > MAX_TRACKED_IDS ? entries.slice(entries.length - MAX_TRACKED_IDS) : entries
  return Object.fromEntries(trimmed)
}

function appendWorkflowChild(
  list: readonly WorkflowChildEntry[],
  entry: WorkflowChildEntry,
): readonly WorkflowChildEntry[] {
  if (list.some(item => item.childId === entry.childId && item.runId === entry.runId)) return list
  const next = [...list, entry]
  return next.length > MAX_TRACKED_IDS ? next.slice(next.length - MAX_TRACKED_IDS) : next
}

function promoteBackgroundWorkflows(
  activeDelegationIds: readonly string[],
  bgRunId: string | undefined,
): readonly string[] {
  let changed = false
  const next = activeDelegationIds.map((entry) => {
    if (!entry.startsWith('wf:')) return entry
    const runId = entry.slice('wf:'.length)
    if (bgRunId !== undefined && runId !== bgRunId) return entry
    changed = true
    return `bgwf:${runId}`
  })
  return changed ? next : activeDelegationIds
}

export const companySessionPulseDefinition = {
  key: COMPANY_SESSION_PULSE_KEY,
  stateSchema,
  init: (_header?: unknown, inheritedEventCount = 0): PulseState => ({
    revision: 0,
    inheritedEventCount: typeof inheritedEventCount === 'number' && inheritedEventCount > 0 ? inheritedEventCount : 0,
    pendingSignoffIds: [],
    activeDelegationIds: [],
    delegationCount: 0,
    signoffCount: 0,
    presentedCount: 0,
    bgCallIds: [],
    workflowChildren: [],
    teamMemberIds: {},
  }),
  apply: (state: PulseState, event: PulseEventLike): PulseState => {
    // BUG-526：fork 子会话跳过继承前缀事件，避免父会话在途问询/委派/终态永久卡死。
    if (typeof event.seq === 'number' && event.seq < state.inheritedEventCount) return state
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
          const isBgWorkflow = name === 'workflow' && isBackgroundWorkflowCall(event.data)
          return {
            ...state,
            revision: state.revision + 1,
            activeDelegationIds: appendBounded(state.activeDelegationIds, `call:${callId}`),
            bgCallIds: isBgWorkflow ? appendBounded(state.bgCallIds, callId) : state.bgCallIds,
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
        const wasBgCall = state.bgCallIds.includes(callId)
        const nextBgCalls = removeId(state.bgCallIds, callId)
        let nextDelegations = removeId(state.activeDelegationIds, callKey)
        let nextDelegationCount = state.delegationCount
        if (hadPendingDelegation && !toolResultIsError(event.data)) {
          nextDelegationCount += 1
          const childId = subagentActivationChildId(event.data)
          if (childId !== '') {
            // BUG-446：异步 subagent activation 返回后子会话仍在后台跑，转为跟踪 child:<id> 直至 subagent-settled。
            nextDelegations = appendBounded(nextDelegations, `child:${childId}`)
          }
          const rawMemberId = teammateActivationMemberId(event.data)
          if (rawMemberId !== '') {
            // BUG-524：modelMember 剥离 member.id 仅返回 member.target；优先映射 team/member 记下的真实 UUID。
            const resolvedMemberId = state.teamMemberIds[rawMemberId] ?? rawMemberId
            nextDelegations = appendBounded(nextDelegations, `member:${resolvedMemberId}`)
          }
          const bgRes = backgroundWorkflowResult(event.data)
          if (wasBgCall || bgRes !== null) {
            // BUG-525：已确认后台启动的 workflow 升级为 bgwf:<runId>，跨 turn/end 存活至 run-end。
            nextDelegations = promoteBackgroundWorkflows(nextDelegations, bgRes?.runId)
          }
        }
        if (
          nextSignoffs === state.pendingSignoffIds
          && nextDelegations === state.activeDelegationIds
          && nextDelegationCount === state.delegationCount
          && nextBgCalls === state.bgCallIds
        ) {
          return state
        }
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: nextSignoffs,
          activeDelegationIds: nextDelegations,
          delegationCount: nextDelegationCount,
          bgCallIds: nextBgCalls,
        }
      }
      case 'subagent/catalog': {
        const childId = typeof event.data?.childId === 'string' ? event.data.childId : ''
        // BUG-456 / BUG-525：workflow 内部派发的 subagent/catalog（含跨 turn/end 后台 workflow）不得重复计次或残留 child:*。
        if (
          childId === ''
          || hasPendingCall(state.activeDelegationIds)
          || hasActiveWorkflow(state.activeDelegationIds)
          || state.workflowChildren.some(entry => entry.childId === childId)
        ) {
          return state
        }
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
        const memberName = typeof event.data?.member?.name === 'string' ? event.data.member.name : ''
        const phase = event.data?.member?.phase
        if (phase === 'failed' || phase === 'idle' || phase === 'completed' || phase === 'stopped' || phase === 'removed') {
          let nextDelegations = state.activeDelegationIds
          if (memberId !== '') nextDelegations = removeId(nextDelegations, `member:${memberId}`)
          if (memberName !== '') nextDelegations = removeId(nextDelegations, `member:${memberName}`)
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
          const nextMemberIds = setBoundedMemberMapping(state.teamMemberIds, memberName, memberId)
          // BUG-524：spawn_teammate 期间的 team/member(provisioning/active) 预先登记 member:<id>，
          // 以便剥离了 id 的 tool/result 结束后活跃数不掉 0；在途 call 存在时不重复递增 delegationCount。
          const pending = hasPendingCall(state.activeDelegationIds)
          const alreadyTracked = state.activeDelegationIds.includes(memberKey)
          let nextDelegations = memberName !== ''
            ? removeId(state.activeDelegationIds, `member:${memberName}`)
            : state.activeDelegationIds
          nextDelegations = appendBounded(nextDelegations, memberKey)
          const nextDelegationCount = !pending && !alreadyTracked
            ? state.delegationCount + 1
            : state.delegationCount
          if (
            nextDelegations === state.activeDelegationIds
            && nextDelegationCount === state.delegationCount
            && nextMemberIds === state.teamMemberIds
          ) {
            return state
          }
          return {
            ...state,
            revision: state.revision + 1,
            activeDelegationIds: nextDelegations,
            delegationCount: nextDelegationCount,
            teamMemberIds: nextMemberIds,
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
        const bgWfKey = `bgwf:${runId}`
        if (state.activeDelegationIds.includes(wfKey) || state.activeDelegationIds.includes(bgWfKey)) return state
        const targetKey = state.bgCallIds.length > 0 ? bgWfKey : wfKey
        return {
          ...state,
          revision: state.revision + 1,
          activeDelegationIds: appendBounded(state.activeDelegationIds, targetKey),
          delegationCount: hasPendingCall(state.activeDelegationIds)
            ? state.delegationCount
            : state.delegationCount + 1,
        }
      }
      case 'tool-workflow/agent-start': {
        const runId = typeof event.data?.runId === 'string' ? event.data.runId : ''
        const childId = typeof event.data?.childId === 'string' ? event.data.childId : ''
        if (runId === '' || childId === '') return state
        const seq = typeof event.data?.seq === 'number' && Number.isInteger(event.data.seq) && event.data.seq >= 0
          ? event.data.seq
          : undefined
        const nextChildren = appendWorkflowChild(state.workflowChildren, {
          runId,
          childId,
          ...(seq === undefined ? {} : { seq }),
        })
        const nextDelegations = removeId(state.activeDelegationIds, `child:${childId}`)
        if (nextChildren === state.workflowChildren && nextDelegations === state.activeDelegationIds) return state
        return {
          ...state,
          revision: state.revision + 1,
          activeDelegationIds: nextDelegations,
          workflowChildren: nextChildren,
        }
      }
      case 'tool-workflow/agent-end': {
        const runId = typeof event.data?.runId === 'string' ? event.data.runId : ''
        const seq = typeof event.data?.seq === 'number' && Number.isInteger(event.data.seq) && event.data.seq >= 0
          ? event.data.seq
          : undefined
        if (runId === '' || seq === undefined) return state
        const nextChildren = state.workflowChildren.filter(entry => !(entry.runId === runId && entry.seq === seq))
        if (nextChildren.length === state.workflowChildren.length) return state
        return {
          ...state,
          revision: state.revision + 1,
          workflowChildren: nextChildren,
        }
      }
      case 'tool-workflow/run-end': {
        const runId = typeof event.data?.runId === 'string' ? event.data.runId : ''
        if (runId === '') return state
        const nextDelegations = removeId(removeId(state.activeDelegationIds, `wf:${runId}`), `bgwf:${runId}`)
        const nextChildren = state.workflowChildren.filter(entry => entry.runId !== runId)
        if (
          nextDelegations === state.activeDelegationIds
          && nextChildren.length === state.workflowChildren.length
        ) {
          return state
        }
        return {
          ...state,
          revision: state.revision + 1,
          activeDelegationIds: nextDelegations,
          workflowChildren: nextChildren.length === state.workflowChildren.length ? state.workflowChildren : nextChildren,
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
        // BUG-436/BUG-493/BUG-525：turn/end 清算当轮 apr:*、卡住的同步 call:* 及未闭合的孤儿前台 wf:*，
        // 保留可跨 turn 存活的定时 q:*、后台 child:*/member:* 与已确认后台启动的 bgwf:*。
        const nextSignoffs = state.pendingSignoffIds.filter(entry => !entry.startsWith('apr:'))
        const nextDelegations = state.activeDelegationIds.filter(entry => !entry.startsWith('call:') && !entry.startsWith('wf:'))
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: nextSignoffs.length === state.pendingSignoffIds.length ? state.pendingSignoffIds : nextSignoffs,
          activeDelegationIds: nextDelegations.length === state.activeDelegationIds.length ? state.activeDelegationIds : nextDelegations,
          bgCallIds: [],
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
  stateVersion: 4,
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
