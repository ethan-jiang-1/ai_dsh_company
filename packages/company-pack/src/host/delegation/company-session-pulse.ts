/**
 * Host session projection: lightweight company session pulse (`companySessionPulse`).
 *
 * 将会话内高价值公司态势（待审批/问询、活跃委派、已交付 present 计数、最近回合终态、单调修订号）
 * 折成只读 wire 投影，自动通过 DSH `sessions.list` 的 `projectionValues` 推送到全部客户端视图，
 * 供待办/档案室/悬停脉搏卡/HQ 做事件驱动失效刷新，消除无差别后台盲轮询（W4）。
 *
 * 严格只消费 `vendor/dsh` `KNOWN_SESSION_EVENT_TYPES` 中的真实事件（零影子事件名）：
 * - `approval/asked` ↔ `approval/decided`（含 `request_signoff` 与其他需批工具，不与 `tool/call` 重复计数）
 * - `tool/call`(`ask_user_question`) ↔ `user/message`(`source.kind === 'user-question-reply'`) / `tool/result`
 * - `tool/call`（团队/子代理及 5 个命名高管委派工具）↔ `tool/result`
 * - `deliverables/presented` 与 `turn/end`
 *
 * 注册是可选贡献：没有 `sessionProjections` 的最小测试桩不挂，客户端按 absent 安全降级。
 */
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'

export const COMPANY_SESSION_PULSE_KEY = 'companySessionPulse'

/** 本投影监听的全部会话事件类型（唯一真源，单测与 `KNOWN_SESSION_EVENT_TYPES` 逐项对账）。 */
export const COMPANY_SESSION_PULSE_EVENTS = [
  'tool/call',
  'tool/result',
  'approval/asked',
  'approval/decided',
  'user/message',
  'deliverables/presented',
  'turn/end',
] as const

const MAX_TRACKED_IDS = 64
const ASK_USER_QUESTION_TOOL = 'ask_user_question'
const DELEGATION_SPAWN_TOOLS: ReadonlySet<string> = new Set([
  'spawn_teammate',
  'invoke_subagent',
  'Agent',
  'agent',
  'vp_eng',
  'vp_sales',
  'vp_cmo',
  'coo',
  'cfo',
])

interface PulseState {
  readonly revision: number
  readonly pendingSignoffIds: readonly string[]
  readonly activeDelegationIds: readonly string[]
  readonly delegationCount: number
  readonly presentedCount: number
  readonly lastTurnEnd?: string
}

export interface CompanySessionPulseView {
  readonly revision: number
  readonly pendingSignoffs: number
  readonly activeDelegations: number
  readonly delegationCount: number
  readonly presentedCount: number
  readonly lastTurnEnd?: string
}

interface QuestionReplySourceLike {
  readonly kind?: unknown
  readonly callId?: unknown
  readonly outcome?: unknown
}

interface PulseEventLike {
  readonly type: string
  readonly data?: {
    readonly id?: unknown
    readonly callId?: unknown
    readonly name?: unknown
    readonly toolName?: unknown
    readonly outcome?: unknown
    readonly source?: QuestionReplySourceLike
    readonly message?: {
      readonly toolCallId?: unknown
      readonly isError?: unknown
      readonly source?: QuestionReplySourceLike
    }
    readonly reason?: { readonly kind?: unknown }
  }
}

const stateSchema = z.object({
  revision: z.number().int().nonnegative(),
  pendingSignoffIds: z.array(z.string()),
  activeDelegationIds: z.array(z.string()),
  delegationCount: z.number().int().nonnegative(),
  presentedCount: z.number().int().nonnegative(),
  lastTurnEnd: z.string().optional(),
}).strict()

const viewSchema = z.object({
  revision: z.number().int().nonnegative(),
  pendingSignoffs: z.number().int().nonnegative(),
  activeDelegations: z.number().int().nonnegative(),
  delegationCount: z.number().int().nonnegative(),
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

function questionReplyCallId(data: PulseEventLike['data']): string {
  const source = data?.source ?? data?.message?.source
  if (source?.kind !== 'user-question-reply') return ''
  return typeof source.callId === 'string' ? source.callId : ''
}

export const companySessionPulseDefinition = {
  key: COMPANY_SESSION_PULSE_KEY,
  stateSchema,
  init: (): PulseState => ({
    revision: 0,
    pendingSignoffIds: [],
    activeDelegationIds: [],
    delegationCount: 0,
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
          const alreadyActive = state.activeDelegationIds.includes(callId)
          return {
            ...state,
            revision: state.revision + 1,
            activeDelegationIds: appendBounded(state.activeDelegationIds, callId),
            delegationCount: alreadyActive ? state.delegationCount : state.delegationCount + 1,
          }
        }
        return state
      }
      case 'tool/result': {
        const callId = typeof event.data?.message?.toolCallId === 'string'
          ? event.data.message.toolCallId
          : (typeof event.data?.callId === 'string' ? event.data.callId : '')
        if (callId === '') return state
        const nextSignoffs = removeId(state.pendingSignoffIds, `q:${callId}`)
        const nextDelegations = removeId(state.activeDelegationIds, callId)
        if (nextSignoffs === state.pendingSignoffIds && nextDelegations === state.activeDelegationIds) return state
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: nextSignoffs,
          activeDelegationIds: nextDelegations,
        }
      }
      case 'approval/asked': {
        const id = typeof event.data?.id === 'string' && event.data.id !== ''
          ? `apr:${event.data.id}`
          : `apr:${String(state.revision + 1)}`
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: appendBounded(state.pendingSignoffIds, id),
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
        if (replyCallId === '') return state
        const nextSignoffs = removeId(state.pendingSignoffIds, `q:${replyCallId}`)
        if (nextSignoffs === state.pendingSignoffIds) return state
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: nextSignoffs,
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
        return {
          ...state,
          revision: state.revision + 1,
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
      presentedCount: state.presentedCount,
      ...(state.lastTurnEnd === undefined ? {} : { lastTurnEnd: state.lastTurnEnd }),
    }),
  },
  stateVersion: 2,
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
