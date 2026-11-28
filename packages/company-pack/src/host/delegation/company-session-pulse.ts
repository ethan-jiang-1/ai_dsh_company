/**
 * Host session projection: lightweight company session pulse (`companySessionPulse`).
 *
 * 将会话内高价值公司态势（待双签、活跃委派、已交付 present 计数、最近回合终态、单调修订号）
 * 折成只读 wire 投影，自动通过 DSH `sessions.list` 的 `projectionValues` 推送到全部客户端视图，
 * 供待办/档案室/悬停脉搏卡做事件驱动失效刷新，消除无差别后台盲轮询（W4）。
 *
 * 注册是可选贡献：没有 `sessionProjections` 的最小测试桩不挂，客户端按 absent 安全降级。
 */
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'

export const COMPANY_SESSION_PULSE_KEY = 'companySessionPulse'

const MAX_TRACKED_IDS = 64
const DELEGATION_SPAWN_TOOLS: ReadonlySet<string> = new Set([
  'spawn_teammate',
  'invoke_subagent',
  'Agent',
  'agent',
])

interface PulseState {
  readonly revision: number
  readonly pendingSignoffIds: readonly string[]
  readonly activeDelegationIds: readonly string[]
  readonly presentedCount: number
  readonly lastTurnEnd?: string
}

export interface CompanySessionPulseView {
  readonly revision: number
  readonly pendingSignoffs: number
  readonly activeDelegations: number
  readonly presentedCount: number
  readonly lastTurnEnd?: string
}

interface PulseEventLike {
  readonly type: string
  readonly data?: {
    readonly id?: unknown
    readonly callId?: unknown
    readonly name?: unknown
    readonly toolName?: unknown
    readonly message?: { readonly toolCallId?: unknown; readonly isError?: unknown }
    readonly reason?: { readonly kind?: unknown }
  }
}

const stateSchema = z.object({
  revision: z.number().int().nonnegative(),
  pendingSignoffIds: z.array(z.string()),
  activeDelegationIds: z.array(z.string()),
  presentedCount: z.number().int().nonnegative(),
  lastTurnEnd: z.string().optional(),
}).strict()

const viewSchema = z.object({
  revision: z.number().int().nonnegative(),
  pendingSignoffs: z.number().int().nonnegative(),
  activeDelegations: z.number().int().nonnegative(),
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

export const companySessionPulseDefinition = {
  key: COMPANY_SESSION_PULSE_KEY,
  stateSchema,
  init: (): PulseState => ({
    revision: 0,
    pendingSignoffIds: [],
    activeDelegationIds: [],
    presentedCount: 0,
  }),
  apply: (state: PulseState, event: PulseEventLike): PulseState => {
    switch (event.type) {
      case 'tool/call': {
        const name = typeof event.data?.name === 'string' ? event.data.name : ''
        const callId = typeof event.data?.callId === 'string' && event.data.callId !== ''
          ? event.data.callId
          : `call-${String(state.revision + 1)}`
        if (name === 'request_signoff') {
          return {
            ...state,
            revision: state.revision + 1,
            pendingSignoffIds: appendBounded(state.pendingSignoffIds, callId),
          }
        }
        if (DELEGATION_SPAWN_TOOLS.has(name)) {
          return {
            ...state,
            revision: state.revision + 1,
            activeDelegationIds: appendBounded(state.activeDelegationIds, callId),
          }
        }
        return state
      }
      case 'tool/result': {
        const callId = typeof event.data?.message?.toolCallId === 'string'
          ? event.data.message.toolCallId
          : (typeof event.data?.callId === 'string' ? event.data.callId : '')
        if (callId === '') return state
        const nextSignoffs = removeId(state.pendingSignoffIds, callId)
        const nextDelegations = removeId(state.activeDelegationIds, callId)
        if (nextSignoffs === state.pendingSignoffIds && nextDelegations === state.activeDelegationIds) return state
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: nextSignoffs,
          activeDelegationIds: nextDelegations,
        }
      }
      case 'approval/asked':
      case 'user-questions/asked': {
        const id = typeof event.data?.id === 'string' && event.data.id !== ''
          ? `ask:${event.data.id}`
          : `ask:${String(state.revision + 1)}`
        return {
          ...state,
          revision: state.revision + 1,
          pendingSignoffIds: appendBounded(state.pendingSignoffIds, id),
        }
      }
      case 'approval/answered':
      case 'user-questions/answered': {
        const id = typeof event.data?.id === 'string' && event.data.id !== '' ? `ask:${event.data.id}` : ''
        const nextSignoffs = id === '' ? state.pendingSignoffIds : removeId(state.pendingSignoffIds, id)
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
      presentedCount: state.presentedCount,
      ...(state.lastTurnEnd === undefined ? {} : { lastTurnEnd: state.lastTurnEnd }),
    }),
  },
  stateVersion: 1,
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
