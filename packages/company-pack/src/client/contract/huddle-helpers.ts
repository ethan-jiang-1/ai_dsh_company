/** 会审计时格式化与 `companySessionPulse` 多子席位校准纯函数（丝带与本案现场共用）。 */
import {
  isSubagentEntry,
  mergeSessionProjectionValues,
  parentSessionIdOf,
  type CompanySessionPulseSnapshot,
  type ProjectionBag,
} from './workspace-text.ts'

/** 格式化协同已用时长（`tabular-nums` 消费，例如 `0:42`、`3:08`）。 */
export function formatElapsedTimer(activeSince: number | undefined, nowMs: number): string | null {
  if (typeof activeSince !== 'number' || !Number.isFinite(activeSince) || activeSince <= 0) return null
  const elapsedSec = Math.max(0, Math.floor((nowMs - activeSince) / 1000))
  const mins = Math.floor(elapsedSec / 60)
  const secs = elapsedSec % 60
  return `${String(mins)}:${String(secs).padStart(2, '0')}`
}

export interface ReconcileChildSummaryLike {
  readonly origin?: unknown
  readonly parentId?: unknown
  readonly parentSessionId?: unknown
  readonly running?: boolean | undefined
  readonly projectionValues?: ProjectionBag | undefined
}

const FAILURE_TURN_ENDS = new Set(['error', 'failed', 'interrupted', 'aborted', 'lost', 'max-tokens', 'refusal'])

function seatStatusFromByIdChild(
  child: ReconcileChildSummaryLike,
  liveValues?: ProjectionBag,
): 'running' | 'done' | 'failed' | 'unknown' {
  if (child.running === true) return 'running'
  const merged = mergeSessionProjectionValues(liveValues, child.projectionValues)
  const terminal = merged?.companyDelegationTerminal as { readonly lastTurnEnd?: unknown } | undefined
  const lastTurnEnd = terminal?.lastTurnEnd
  if (typeof lastTurnEnd === 'string' && lastTurnEnd !== '') {
    return FAILURE_TURN_ENDS.has(lastTurnEnd) ? 'failed' : 'done'
  }
  const timing = merged?.subagentTiming as { readonly lastTurnCompleted?: unknown } | undefined
  if (typeof timing?.lastTurnCompleted === 'boolean') {
    return !timing.lastTurnCompleted ? 'failed' : 'done'
  }
  return 'unknown'
}

/**
 * 用 `sessions.byId` 权威运行态/终态（并合并实时 `projectionsBySession`）校核可能滞后的 `companySessionPulse`（BUG-583 / BUG-598）：
 * 当子会话已 `running: false`（如 `interrupted` / `completed`）或为目录合成的无投影冷子会话时，
 * 结合终态投影与父会话终态准确归类（绝不把异常终止父会话上的无投影子席位伪造为 `done`）。
 */
export function reconcilePulseDelegations(
  pulse: CompanySessionPulseSnapshot | undefined,
  byId: Readonly<Record<string, ReconcileChildSummaryLike | undefined>> | undefined,
  sessionId: string,
  projectionsBySession?: Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>>,
): { readonly activeCount: number; readonly failedCount: number } {
  const parentSummary = byId?.[sessionId]
  const parentLastTurnEnd = pulse?.lastTurnEnd
  const parentEndedInFailure = parentSummary !== undefined
    && parentSummary.running !== true
    && typeof parentLastTurnEnd === 'string'
    && FAILURE_TURN_ENDS.has(parentLastTurnEnd)

  const pulseSeats = pulse?.seats ?? []
  if (pulseSeats.length > 0) {
    let activeCount = 0
    let failedCount = 0
    for (const seat of pulseSeats) {
      const lookupId = seat.childSessionId ?? seat.id
      const child = byId?.[lookupId]
      const childStatus = child === undefined
        ? undefined
        : seatStatusFromByIdChild(child, projectionsBySession?.[lookupId]?.values)
      let status: 'running' | 'done' | 'failed'
      if (childStatus === undefined) {
        status = seat.status === 'running' && parentEndedInFailure ? 'failed' : seat.status
      } else if (childStatus === 'unknown') {
        status = seat.status === 'failed' || (seat.status === 'running' && parentEndedInFailure) ? 'failed' : 'done'
      } else {
        status = childStatus === 'done' && seat.status === 'failed' ? 'failed' : childStatus
      }
      if (status === 'running') activeCount += 1
      else if (status === 'failed') failedCount += 1
    }
    return { activeCount, failedCount }
  }

  if (byId !== undefined) {
    const directChildren = Object.entries(byId).filter(
      (entry): entry is [string, ReconcileChildSummaryLike] => entry[1] !== undefined
        && parentSessionIdOf(entry[1]) === sessionId
        && isSubagentEntry(entry[0], entry[1], byId, projectionsBySession),
    )
    if (directChildren.length > 0) {
      let activeCount = 0
      let failedCount = 0
      for (const [childId, child] of directChildren) {
        const status = seatStatusFromByIdChild(child, projectionsBySession?.[childId]?.values)
        if (status === 'running') activeCount += 1
        else if (status === 'failed' || (status === 'unknown' && parentEndedInFailure)) failedCount += 1
      }
      return { activeCount, failedCount }
    }
  }

  const rawActive = pulse?.activeDelegations ?? 0
  if (parentEndedInFailure && rawActive > 0) {
    return { activeCount: 0, failedCount: rawActive }
  }
  return {
    activeCount: rawActive,
    failedCount: 0,
  }
}
