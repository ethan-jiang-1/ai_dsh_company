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
import { Button, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ISidebarRight } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole } from '../../lib/delegation/delegation-tree.ts'
import {
  deriveCompanySessionStage,
  readCompanyPulse,
  useSessionProjectionValues,
} from '../contract/workspace-text.ts'
import type { COMPANY_NS } from '../locales.ts'
import { effectiveHuddleFailedCount, formatElapsedTimer, reconcilePulseDelegations } from '../contract/huddle-helpers.ts'
import { elementInDocument, UPSTREAM_DOM_ANCHORS } from '../contract/dom-anchors.ts'
import { syncConversationPaneRole } from '../contract/pane-role.ts'
import { useIsEmbeddedWorkshop } from '../contract/workshop-sessions.ts'
import { cx } from '../contract/cx.ts'
import { isLiveDeskSeen, markLiveDeskSeen, subscribeOnboardingState } from './onboarding-state.ts'
import s from './huddle-ribbon.module.css'

export { formatElapsedTimer, reconcilePulseDelegations }

const HUDDLE_SIDEBAR_SEL = `[${UPSTREAM_DOM_ANCHORS.sidebarRightSession}], [${UPSTREAM_DOM_ANCHORS.sidebarRightOpen}]`
const HUDDLE_STRUCTURAL_SEL = `[${UPSTREAM_DOM_ANCHORS.sidebarRightOpen}], [${UPSTREAM_DOM_ANCHORS.sidebarRightSession}], [${UPSTREAM_DOM_ANCHORS.rightbarCollapsed}], [${UPSTREAM_DOM_ANCHORS.rightbarFullscreen}]`

/** Whether a mutation batch touches the right sidebar's structural DOM. */
export function touchesRightbarMutations(records: readonly MutationRecord[]): boolean {
  for (const record of records) {
    const target = record.target
    if (record.type === 'attributes') {
      if (record.attributeName !== 'hidden') return true
      if (target instanceof Element && (target.matches(HUDDLE_SIDEBAR_SEL) || target.querySelector(HUDDLE_SIDEBAR_SEL) !== null)) {
        return true
      }
      continue
    }
    if (target instanceof Element && (target.matches(`[${UPSTREAM_DOM_ANCHORS.sidebarRightSession}]`) || target.closest(`[${UPSTREAM_DOM_ANCHORS.sidebarRightSession}]`) !== null)) {
      return true
    }
    for (const node of record.addedNodes) {
      if (node instanceof Element
        && (node.matches(HUDDLE_STRUCTURAL_SEL) || node.querySelector(HUDDLE_STRUCTURAL_SEL) !== null)) return true
    }
    for (const node of record.removedNodes) {
      if (node instanceof Element
        && (node.matches(HUDDLE_STRUCTURAL_SEL) || node.querySelector(HUDDLE_STRUCTURAL_SEL) !== null)) return true
    }
  }
  return false
}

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
      } catch (error: unknown) {
        // intentional-fallback: 未挂载会话面时视为未展开，不阻断主对话渲染。
        console.warn(`[company] huddle sidebarRight.isExpanded failed: ${String(error)}`)
        return false
      }
    }
    if (typeof doc !== 'object' || doc === null) return false
    // 限定在未隐藏的当前会话右栏下查询，避免命中 RightbarRoot 保活的隐藏后台会话。
    const session = `[${UPSTREAM_DOM_ANCHORS.sidebarRightSession}]`
    const open = `[${UPSTREAM_DOM_ANCHORS.sidebarRightOpen}]`
    return elementInDocument(doc, `${session}:not([hidden]) ${open}`) !== null
      || (elementInDocument(doc, session) === null && elementInDocument(doc, open) !== null)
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
      observer = new MutationObserver((records) => {
        if (touchesRightbarMutations(records)) emit()
      })
      observer.observe(docBody, {
        attributes: true,
        attributeFilter: [
          UPSTREAM_DOM_ANCHORS.sidebarRightOpen,
          UPSTREAM_DOM_ANCHORS.rightbarCollapsed,
          UPSTREAM_DOM_ANCHORS.rightbarFullscreen,
          'hidden',
        ],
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
  const projectionsBySession = useSessions(s => s.projectionsBySession)
  const byId = useSessions(s => s.byId)
  const isBlank = useSessions((s) => {
    const bag = s as { readonly byId?: Readonly<Record<string, { readonly blank?: boolean } | undefined>> }
    return bag.byId?.[sessionId]?.blank === true
  })
  const values = useSessionProjectionValues(useSessions, sessionId)
  const presetRaw = resolveSessionDisplayRole(String(sessionId), { byId, projectionsBySession }) ?? values?.agentPreset
  const isCompany = typeof presetRaw === 'string' && isRoleId(presetRaw)
  useEffect(() => {
    syncConversationPaneRole(sessionId, isCompany ? presetRaw : null)
  }, [sessionId, isCompany, presetRaw])
  const pulse = readCompanyPulse(values)
  const stage = deriveCompanySessionStage(values)

  const reconciled = reconcilePulseDelegations(pulse, byId, String(sessionId), projectionsBySession)
  const { activeCount } = reconciled
  const failedCount = effectiveHuddleFailedCount(pulse, reconciled, byId, String(sessionId), projectionsBySession)
  const pendingCount = pulse?.pendingSignoffs ?? 0
  const activeSince = activeCount > 0 ? pulse?.activeSince : undefined

  const visible = !embedded
    && isCompany
    && !isBlank
    && !rightExpanded
    && (activeCount > 0 || (stage !== 'normal' && (pendingCount > 0 || failedCount > 0)))

  const [nowMs, setNowMs] = useState(() => Date.now())
  const [, setDeskSeenTick] = useState(0)
  useEffect(() => subscribeOnboardingState(() => { setDeskSeenTick(v => v + 1) }), [])
  const deskSeen = isLiveDeskSeen()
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
    <div className={cx(s['wk-huddle-ribbon'])} data-company-huddle-ribbon="">
      <span className={cx(s['wk-huddle-main'])}>
        <StateDot state={activeCount > 0 ? 'ongoing' : 'warning'} />
        {/* BUG-1254：live region 只包状态文本；每秒变的 elapsed 移到区外并 aria-hidden。 */}
        <span className={cx(s['wk-huddle-status'])} role="status" aria-live="polite">
          <span className={cx(s['wk-huddle-label'])}>{primaryText}</span>
          {pendingCount > 0 ? (
            <Tag tone="warning">{t('huddle.pendingAlert', { count: pendingCount })}</Tag>
          ) : failedCount > 0 ? (
            <Tag tone="danger">{t('huddle.failedAlert', { count: failedCount })}</Tag>
          ) : null}
        </span>
        {elapsed !== null ? (
          <span className={cx(s['wk-huddle-elapsed'])} data-huddle-elapsed="" aria-hidden="true">{elapsed}</span>
        ) : null}
      </span>
      <Button
        size="sm"
        variant="ghost"
        data-huddle-open-desk=""
        onClick={() => {
          markLiveDeskSeen()
          openLiveDesk()
        }}
      >
        {activeCount > 0 && !deskSeen ? t('huddle.openDeskFirstTime') : t('huddle.openDesk')}
      </Button>
    </div>
  )
}
