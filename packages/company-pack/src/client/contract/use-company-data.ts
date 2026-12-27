/**
 * 公司数据 hook（条目 ② S1a 抽取；0.1.7 升 pin 时数据源改判）：把"团队投影 + 事件流 + 用量投影 +
 * 四个读模型折算"收成**一处**，供公司视图（总览）与全部平台页签体共用——否则每个页签体会各拉一份
 * 数据、各开一条流。
 *
 * 数据面三条（**0.1.7 起 team 态不再走 RPC**）：`remote.agentTeams` 在 0.1.7 随 agent-team 的
 * `./remote` 导出一并移除，官方消费方改为**从共享 Session store 读 Lead 会话的 `agentTeam` 投影**
 * （`projectionsBySession[lead].values.agentTeam`，见 rc.2 `client-ui-agent-team` 的 TeamAction）。
 * 本 hook 沿用同一读法：`useSessions` 由槽运行时 props 提供（与 `useProjection` 同一座位）。
 * - **team 投影**：槽 props 的 `useSessions` 座位读 `agentTeam`（Host 投影帧保持最新，无需轮询）
 * - **协作动态**：`remote.session.follow` 流（快照给历史 + 实时追加）——**只有需要它的面板才订阅**
 *   （`options.stream`）：看板/依赖图/任务板不需要，省一条 WebSocket
 * - **用量**：标准 props 的 `useProjection('tokenUsage'|'sessionStats')`（客户端可见投影）
 */
import { useEffect, useMemo, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { UseProjection } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-session-stats/client'
import type {} from '@deepseek-ai/dsh-token-meter/client'
// `agentTeam` 经 module augmentation 注入 SessionProjectionMap；严格保持 import type，
// `subagentCatalog` 在 SessionsStoreLike 中以结构型只读字段声明，零 runtime value 导入以守住浏览器 tsdown 打包边界。
import type {} from '@deepseek-ai/dsh-agent-team/client'
import { takeBounded } from '../../lib/shared/bounded.ts'
import { applyStreamFrame, EMPTY_STREAM_WINDOW, type StreamWindow } from './company-stream.ts'
import { boardColumns, tasksFromTeamView, type BoardColumn, type TaskRow } from '../../lib/presence/board.ts'
import { budgetSummary, type BudgetSummary } from '../../lib/accounting/budget.ts'
import { layoutDag, type DagLayout } from '../../lib/presence/dag.ts'
import {
  activityFromEvents,
  memberNames,
  synthesizeTeamViewFromCatalog,
  teamWithEventTasks,
  rowsFromTeamView,
  type ActivityEntry,
  type CatalogChildSummaryLike,
  type PresenceRow,
  type SubagentCatalogMemberLike,
  type TeamStreamFrame,
  type TeamViewLike,
} from '../../lib/presence/presence.ts'

/**
 * 会话 store 快照里本 hook 需要的部分（结构型声明：只依赖 wire 形状，不引 vendor 内部类型）。
 * 0.2.2 起 `agentTeam` 投影仅含 `{ enabled, tasks, failure? }`，成员名册由 Lead 的 `subagentCatalog` v3
 * 与 `byId` 子会话真实 `agentPreset` / `running` 合成，并保留历史 `agentTeam.members` 降级。
 */
export interface SessionsStoreLike {
  /** Host 投影值按会话寻址（team 任务板与 subagentCatalog v3 的客户端来源）。 */
  readonly projectionsBySession: Readonly<Record<string, {
    readonly values: {
      readonly agentPreset?: string | null
      readonly agentTeam?: TeamViewLike
      readonly subagentCatalog?: readonly SubagentCatalogMemberLike[]
      readonly companyDelegationTerminal?: { readonly lastTurnEnd?: string }
    }
  } | undefined>>
  readonly byId?: Readonly<Record<string, (CatalogChildSummaryLike & {
    readonly projectionValues?: {
      readonly agentPreset?: string | null
      readonly agentTeam?: TeamViewLike
      readonly subagentCatalog?: readonly SubagentCatalogMemberLike[]
      readonly companyDelegationTerminal?: { readonly lastTurnEnd?: string }
    }
  }) | undefined>>
}

/** 槽运行时 props 的 `useSessions` 座位（选择器订阅）。 */
export type UseSessions = <T>(selector: (state: SessionsStoreLike) => T) => T

/** 注册处闭包注入的数据面（与页签体/视图共用同一形状）。 */
export interface CompanyDataInjected {
  /**
   * 团队态挂在 Lead 会话上：把任意会话归到它的 Lead。
   * 0.1.7 起这是纯函数（注册处读 `sessions.binding(...)`），**不再需要 team RPC**。
   */
  readonly leadOf: (sessionId: SessionId) => SessionId
  /** 团队事件流（`session/follow`）。 */
  readonly follow: (sessionId: SessionId, signal: AbortSignal) => AsyncIterable<TeamStreamFrame>
}

export interface CompanyDataOptions {
  /** 是否订阅团队事件流（在场面板与总览需要；看板/依赖图/任务板不需要）。 */
  readonly stream?: boolean
}

/** 四个读模型 + 原始态的合并结果。 */
export interface CompanyData {
  readonly team: TeamViewLike | null
  readonly tasks: readonly TaskRow[]
  readonly columns: readonly BoardColumn[]
  readonly dag: DagLayout
  readonly rows: readonly PresenceRow[]
  readonly activity: readonly ActivityEntry[]
  readonly activityCapped: number
  /** 上游 history 帧是否明确声明还有更早历史未下发（BUG-1100）。 */
  readonly historyTruncated: boolean
  readonly summary: BudgetSummary
  readonly error: string | null
  readonly streamError: string | null
}

/** 动态流保留条数上限。 */
export const MAX_ACTIVITY = 50

/**
 * 读 Lead 的 `agentTeam` 投影 + （可选）订阅事件流 + 折四个读模型。
 * @param injected - 数据面（`leadOf` / `follow`）。
 * @param sessionId - 当前会话（页签体由槽 props 给）。
 * @param useProjection - 槽标准 props 的投影读取钩子（`tokenUsage` / `sessionStats`）。
 * @param useSessions - 槽标准 props 的会话 store 订阅钩子（读 `agentTeam` 投影）。
 * @param options - `stream: true` 才订阅事件流。
 * @returns 合并后的公司数据。
 */
export function useCompanyData(
  injected: CompanyDataInjected,
  sessionId: SessionId,
  useProjection: UseProjection,
  useSessions: UseSessions,
  options: CompanyDataOptions = {},
): CompanyData {
  const { follow, leadOf } = injected
  const stream = options.stream === true
  // BUG-1243：streamWindow 必须带会话归属——切会话首帧不得拿旧会话事件并进新会话的 tasks/activity。
  const [streamState, setStreamState] = useState<{ readonly sessionId: SessionId; readonly window: StreamWindow }>(
    () => ({ sessionId, window: EMPTY_STREAM_WINDOW }),
  )
  const streamWindow = streamState.sessionId === sessionId ? streamState.window : EMPTY_STREAM_WINDOW
  const events = streamWindow.items
  const [streamErrorState, setStreamErrorState] = useState<{ readonly sessionId: SessionId; readonly message: string } | null>(null)
  const streamError = streamErrorState !== null && streamErrorState.sessionId === sessionId ? streamErrorState.message : null

  // team 态：Lead 会话的 Host 投影（0.2.2 任务板来自 agentTeam，名册来自 subagentCatalog v3 + byId）。
  const lead = leadOf(sessionId)
  const projection = useSessions(
    state => state.projectionsBySession[lead]?.values.agentTeam ?? state.byId?.[lead]?.projectionValues?.agentTeam,
  )
  const leadCatalog = useSessions(
    state => state.projectionsBySession[lead]?.values.subagentCatalog ?? state.byId?.[lead]?.projectionValues?.subagentCatalog,
  )
  const projectionsBySession = useSessions(state => state.projectionsBySession)
  const byId = useSessions(state => state.byId)
  // team 态唯一来源 = sessions store 的 agentTeam + subagentCatalog；不用 useProjection 兜底（BUG-140/BUG-146）。
  const team = useMemo(
    () => synthesizeTeamViewFromCatalog({ leadId: lead, team: projection ?? null, catalog: leadCatalog, byId, projectionsBySession }),
    [lead, projection, leadCatalog, byId, projectionsBySession],
  )
  const error = (projection as { readonly failure?: string } | undefined)?.failure ?? null

  // 名册来自投影：改了就把裸 id 映射刷新一遍（流里先到的裸 id 会被改名）。
  const names = useMemo(() => (team === null ? new Map<string, string>() : memberNames(team)), [team])

  // 协作动态：`session/follow` 流（快照给历史 ⇒ 打开即见全程；其后逐条实时）。
  // 流断了不致命（任务板/在场仍由投影维持），但**不静默**：错误显式落面板（fail-loud）。
  useEffect(() => {
    if (!stream) return
    const controller = new AbortController()
    setStreamState({ sessionId, window: EMPTY_STREAM_WINDOW })
    setStreamErrorState(null)
    void (async () => {
      try {
        for await (const frame of follow(sessionId, controller.signal)) {
          if (controller.signal.aborted) return
          setStreamState(prev => ({
            sessionId,
            window: applyStreamFrame(prev.sessionId === sessionId ? prev.window : EMPTY_STREAM_WINDOW, frame),
          }))
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setStreamErrorState({ sessionId, message: cause instanceof Error ? cause.message : String(cause) })
        }
      }
    })()
    return () => { controller.abort() }
  }, [follow, sessionId, stream])

  const activityBounded = useMemo(
    () => (stream ? takeBounded(activityFromEvents(events, names), MAX_ACTIVITY, 'tail') : takeBounded([], MAX_ACTIVITY, 'tail')),
    [events, names, stream],
  )
  const activity = useMemo(() => activityBounded.items.slice().reverse(), [activityBounded])
  // 窗口外还有多少条更早动态：数据窗口丢弃 + 展示窗口截断（BUG-365 的 capped 语义）。
  const eventsCapped = streamWindow.dropped

  // 任务板/看板/依赖图消费同一视图：用 follow 流里的 team/task 补齐可能过期的 agentTeam 投影。
  const effectiveTeam = useMemo(() => teamWithEventTasks(team, stream ? events : []), [team, events, stream])
  const tasks = useMemo(() => (effectiveTeam === null ? [] : tasksFromTeamView(effectiveTeam)), [effectiveTeam])
  const columns = useMemo(() => boardColumns(tasks), [tasks])
  const dag = useMemo(() => layoutDag(tasks), [tasks])
  const rows = useMemo(() => (effectiveTeam === null ? [] : rowsFromTeamView(effectiveTeam)), [effectiveTeam])
  const usage = useProjection('tokenUsage')
  const stats = useProjection('sessionStats')
  const summary = useMemo(() => budgetSummary(usage, stats), [usage, stats])

  return {
    team: effectiveTeam,
    tasks,
    columns,
    dag,
    rows,
    activity,
    activityCapped: activityBounded.capped + eventsCapped,
    historyTruncated: streamWindow.historyTruncated,
    summary,
    error,
    streamError,
  }
}
