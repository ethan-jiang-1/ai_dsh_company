/**
 * V6.5 Slice 2：互斥 32px 会审丝带（`conversation.input.dock`）。
 *
 * 空间正交与零复读公理（Q2）：
 * - 普通轻聊、空白会话、非公司 `standard` 会话与内嵌培养工坊 100% 返回 `null`；
 * - 仅当本会话处于多高管协同推进态（或存在推进中卡点）且右栏未展开时，展示 32px 单行丝带；
 * - 一旦右栏展开，丝带立刻静音退让返回 `null`，杜绝中栏与右栏同屏复读高管名与状态。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { Button, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ISidebarRight } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole } from '../../lib/delegation/delegation-tree.ts'
import {
  deriveCompanySessionStage,
  isSubagentEntry,
  mergeSessionProjectionValues,
  parentSessionIdOf,
  readCompanyPulse,
  type CompanySessionPulseSnapshot,
  type ProjectionBag,
} from '../data/workspace-text.ts'
import type { COMPANY_NS } from '../locales.ts'
import { syncConversationPaneRole } from '../ui/styles.ts'
import { useIsEmbeddedWorkshop } from './workshop-sessions.ts'

export interface RightSidebarExpandedHandle {
  readonly observable: ObservableSnapshot<boolean>
  readonly sync: () => void
  readonly dispose: () => void
}

/**
 * 构造零轮询右栏展开态响应式数据源：
 * 以 `sidebarRight.isExpanded()` 为权威读源，在 `sidebarRight.mounted` 变化及 DOM
 * `data-sidebar-right-open` / `data-rightbar-collapsed` 属性翻转时同步通知订阅者。
 */
export function createRightSidebarExpandedObservable(
  sidebarRight: Partial<Pick<ISidebarRight, 'isExpanded' | 'mounted'>>,
  doc?: Document | null,
): RightSidebarExpandedHandle {
  const readExpanded = (): boolean => {
    if (typeof sidebarRight.isExpanded === 'function') {
      try {
        return sidebarRight.isExpanded()
      } catch {
        // intentional-fallback: 未挂载会话面时视为未展开，不阻断主对话渲染。
        return false
      }
    }
    if (typeof doc !== 'object' || doc === null) return false
    // 限定在未隐藏的当前会话右栏下查询，避免命中 RightbarRoot 保活的隐藏后台会话。
    return doc.querySelector('[data-sidebar-right-session]:not([hidden]) [data-sidebar-right-open]') !== null
      || (doc.querySelector('[data-sidebar-right-session]') === null && doc.querySelector('[data-sidebar-right-open]') !== null)
  }

  let current = readExpanded()
  const listeners = new Set<() => void>()
  const emit = (): void => {
    const next = readExpanded()
    if (next === current) return
    current = next
    for (const listener of Array.from(listeners)) listener()
  }

  let unsubMounted: (() => void) | null = null
  let observer: MutationObserver | null = null
  let active = false

  const startWatching = (): void => {
    if (active) return
    active = true
    current = readExpanded()
    if (typeof sidebarRight.mounted?.subscribe === 'function') {
      unsubMounted = sidebarRight.mounted.subscribe(() => {
        emit()
        // sidebarRight.mounted 先于 React 提交新会话 RightbarSeat：补一次微任务同步避免漏检首帧展开。
        queueMicrotask(() => { if (active) emit() })
      })
    }
    const docBody = (doc as { readonly body?: HTMLElement | null } | null | undefined)?.body
    if (docBody !== undefined && docBody !== null && typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(() => { emit() })
      observer.observe(docBody, {
        attributes: true,
        attributeFilter: ['data-sidebar-right-open', 'data-rightbar-collapsed', 'data-rightbar-fullscreen', 'hidden'],
        childList: true,
        subtree: true,
      })
    }
  }

  const stopWatching = (): void => {
    if (!active) return
    active = false
    unsubMounted?.()
    unsubMounted = null
    observer?.disconnect()
    observer = null
  }

  const observable: ObservableSnapshot<boolean> = {
    getSnapshot: () => current,
    subscribe: (listener: () => void) => {
      if (listeners.size === 0) startWatching()
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) stopWatching()
      }
    },
  }

  return {
    observable,
    sync: emit,
    dispose: () => {
      listeners.clear()
      stopWatching()
    },
  }
}

/** 格式化协同已用时长（`tabular-nums` 消费，例如 `0:42`、`3:08`）。 */
export function formatElapsedTimer(activeSince: number | undefined, nowMs: number): string | null {
  if (typeof activeSince !== 'number' || !Number.isFinite(activeSince) || activeSince <= 0) return null
  const elapsedSec = Math.max(0, Math.floor((nowMs - activeSince) / 1000))
  const mins = Math.floor(elapsedSec / 60)
  const secs = elapsedSec % 60
  return `${String(mins)}:${String(secs).padStart(2, '0')}`
}

export interface HuddleRibbonInjected {
  readonly hooks: {
    readonly rightSidebarExpanded: ObservableSnapshot<boolean>
  }
  readonly openLiveDesk: () => void
}

export type HuddleRibbonProps =
  PropsRuntime<'conversation.input.dock'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<HuddleRibbonInjected>

const useEmbeddedFlag = useIsEmbeddedWorkshop

interface ReconcileChildSummaryLike {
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

/** 输入框上方 32px 互斥会审丝带：仅多高管推进态且右栏收起时现身，右栏展开即自动隐身。 */
export function HuddleRibbon({
  sessionId,
  useSessions,
  useRightSidebarExpanded,
  openLiveDesk,
  t,
}: HuddleRibbonProps): ReactNode {
  const embedded = useEmbeddedFlag(sessionId)
  const rightExpanded = useRightSidebarExpanded(expanded => expanded)
  const liveValues = useSessions((s) => {
    const bag = s as { readonly projectionsBySession?: Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>> }
    return bag.projectionsBySession?.[sessionId]?.values
  })
  const projectionsBySession = useSessions(s => s.projectionsBySession)
  const summaryValues = useSessions((s) => {
    const bag = s as { readonly byId?: Readonly<Record<string, { readonly projectionValues?: ProjectionBag } | undefined>> }
    return bag.byId?.[sessionId]?.projectionValues
  })
  const byId = useSessions(s => s.byId)
  const isBlank = useSessions((s) => {
    const bag = s as { readonly byId?: Readonly<Record<string, { readonly blank?: boolean } | undefined>> }
    return bag.byId?.[sessionId]?.blank === true
  })
  const values = mergeSessionProjectionValues(liveValues, summaryValues)
  const presetRaw = resolveSessionDisplayRole(String(sessionId), { byId, projectionsBySession }) ?? values?.agentPreset
  const isCompany = typeof presetRaw === 'string' && isRoleId(presetRaw)
  useEffect(() => {
    syncConversationPaneRole(sessionId, isCompany ? presetRaw : null)
  }, [sessionId, isCompany, presetRaw])
  const pulse = readCompanyPulse(values)
  const stage = deriveCompanySessionStage(values)

  const { activeCount, failedCount } = reconcilePulseDelegations(pulse, byId, String(sessionId), projectionsBySession)
  const pendingCount = pulse?.pendingSignoffs ?? 0
  const activeSince = activeCount > 0 ? pulse?.activeSince : undefined

  const visible = !embedded
    && isCompany
    && !isBlank
    && !rightExpanded
    && (activeCount > 0 || (stage !== 'normal' && (pendingCount > 0 || failedCount > 0)))

  const [nowMs, setNowMs] = useState(() => Date.now())
  const prevVisibleRef = useRef(visible)
  if (visible && !prevVisibleRef.current) {
    prevVisibleRef.current = true
  } else if (!visible && prevVisibleRef.current) {
    prevVisibleRef.current = false
  }
  useEffect(() => {
    if (!visible || activeCount <= 0 || activeSince === undefined) return
    setNowMs(Date.now())
    const timer = setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => { clearInterval(timer) }
  }, [visible, activeCount, activeSince])

  if (!visible) return null

  const effectiveNowMs = Math.max(nowMs, Date.now())
  const elapsed = activeCount > 0 ? formatElapsedTimer(activeSince, effectiveNowMs) : null
  const primaryText = activeCount > 1
    ? t('huddle.running', { count: activeCount })
    : activeCount === 1
      ? t('huddle.runningOne')
      : t('huddle.blocked')

  return (
    <div className="wk-huddle-ribbon" data-company-huddle-ribbon="" role="status" aria-live="polite">
      <span className="wk-huddle-main">
        <StateDot state={activeCount > 0 ? 'ongoing' : 'warning'} />
        <span className="wk-huddle-label">{primaryText}</span>
        {elapsed !== null ? (
          <span className="wk-huddle-elapsed" data-huddle-elapsed="">{elapsed}</span>
        ) : null}
        {pendingCount > 0 ? (
          <Tag tone="warning">{t('huddle.pendingAlert', { count: pendingCount })}</Tag>
        ) : failedCount > 0 ? (
          <Tag tone="danger">{t('huddle.failedAlert', { count: failedCount })}</Tag>
        ) : null}
      </span>
      <Button size="sm" variant="ghost" data-huddle-open-desk="" onClick={openLiveDesk}>
        {t('huddle.openDesk')}
      </Button>
    </div>
  )
}
