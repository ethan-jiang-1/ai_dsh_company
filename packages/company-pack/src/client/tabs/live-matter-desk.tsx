/**
 * V6.5 Slice 2：单一纵轴「本案现场」右栏主视图（`OpsHubTab` 主体）。
 *
 * 取消 4 格横滚 `SegmentedControl`（在场/待办/看板/依赖），按老板 5 秒扫读心智收敛为单一纵轴：
 * 1. 顶部关键状态与已用时长（`tabular-nums`）；
 * 2. 当前卡点与待拍板（直嵌紧凑 `AttentionTab`，0 切换直达处理）；
 * 3. 参与高管实时席位（合并 `agentTeam` + `delegationTree` + `companySessionPulse` v5 `seats`，
 *    按真实 `mode` 诚实区分 `continuable`「推门直聊 ↗」与 `one-shot`「查看只读现场 ↗ + @role 转主会话」）；
 * 4. 边跑边读（展示本案已落盘的过程草稿 `deliverables/<slug>/drafts/*.md`，点击抢先预览）；
 * 5. 底部默认折叠 `<details>`「任务拆解、委派依赖与协作动态」（按需懒挂载既有 `BoardPanel`/`DagPanel`）。
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { buildDelegationTree } from '../../lib/delegation/delegation-tree.ts'
import { asOptional } from '../../lib/shared/guards.ts'
import { collectPendingSources } from '../../lib/presence/pending-sources.ts'
import type { PresenceRow } from '../../lib/presence/presence.ts'
import { isFailureTerminal } from '../../lib/presence/presence-status.ts'
import { normalizeSeatRoleId } from '../../lib/presence/session-events.ts'
import { boundedFromCount, emptyBounded } from '../../lib/shared/bounded.ts'
import { errorMessage, isAbortError, warnUnlessAbort } from '../../lib/shared/error-message.ts'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import {
  readCompanyPulse,
  readSessionProjectionValues,
  type CompanySessionPulseSeatSnapshot,
  type ProjectionBag,
  type SessionProjectionSnapshotLike,
} from '../contract/workspace-text.ts'
import { MAX_ACTIVITY, useCompanyData } from '../contract/use-company-data.ts'
import { useScopedAsyncLoad } from '../contract/use-scoped-async-load.ts'
import type { CompanyT } from '../locales.ts'
import { presenceRoleText, roleText } from '../roles.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import { effectiveHuddleFailedCount, formatElapsedTimer, reconcilePulseDelegations } from '../contract/huddle-helpers.ts'
import { motionSlugMatches } from '../contract/motion-resource-text.ts'
import { AttentionTab } from './AttentionTab.tsx'
import { BoardPanel, DagPanel, StateNote, StreamErrorNotice, activityText } from './company-panels.tsx'
import { DelegationFlowPanel, inspectDelegationFlowNode } from './DelegationFlowPanel.tsx'
import { isFloatingPaneInfo } from '../contract/PanelFrame.tsx'
import { boardRoleLabel } from './company-tabs.tsx'
import type { LiveDraftEntry, LiveDraftList, OpsHubTabProps } from './hub-types.ts'
import type { HubSubViewState } from '../contract/hub-subview-store.ts'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import primitivesCss from '../contract/primitives.module.css'
import s from './live-matter-desk.module.css'
import tabsCss from './tabs.module.css'

export type { LiveDraftEntry }

const EMPTY_LIVE_DRAFT_DATA: {
  readonly drafts: readonly LiveDraftEntry[]
  readonly capped: number
  readonly ceoDraftText: string | null
} = {
  drafts: [],
  capped: 0,
  ceoDraftText: null,
}

export interface LiveExecutiveSeat {
  readonly id: string
  readonly roleId: RoleId | null
  readonly displayName: string
  readonly status: 'running' | 'done' | 'failed' | 'unknown'
  readonly mode: 'continuable' | 'one-shot' | 'unknown'
  readonly task: string | null
  readonly childSessionId: string | null
  readonly parentId: string | null
}

/** 实时高管席位摘要（渲染行数据源）。 */

/** 对齐上游 `vendor/dsh` `WorkspaceDirectoryEntry` 真实 wire 形态（仅 `type: 'file' | 'directory' | 'other'`）。 */
export interface WorkspaceListEntryLike {
  readonly name: string
  readonly type: 'file' | 'directory' | 'other'
  readonly size?: number
}

export interface LiveDraftsWorkspaceFilesFace {
  list(sessionId: SessionId, path: string, signal: AbortSignal): Promise<
    | { readonly ok: true; readonly value: { readonly entries?: readonly WorkspaceListEntryLike[] } }
    | { readonly ok: false }
  >
}

const MAX_DRAFT_ITEMS = 8

/** 列出近期动议目录里已落盘的过程草稿（`.dsh-company/deliverables/<slug>/drafts/*.md`）。 */
export async function listRecentMotionDraftsBounded(
  workspaceFiles: LiveDraftsWorkspaceFilesFace,
  leadOf: (sessionId: SessionId) => SessionId,
  sessionId: SessionId,
  signal: AbortSignal,
  options?: { readonly allowedSlugs?: readonly string[] | undefined },
): Promise<LiveDraftList> {
  if (options?.allowedSlugs !== undefined && options.allowedSlugs.length === 0) {
    return emptyBounded<LiveDraftEntry>()
  }
  const leadId = leadOf(sessionId)
  const rootRes = await workspaceFiles.list(leadId, RUN_BUNDLE_PATHS.deliverables, signal)
  if (!rootRes.ok || signal.aborted) return emptyBounded<LiveDraftEntry>()
  const allowedSlugs = options?.allowedSlugs
  const dirNames = (rootRes.value.entries ?? [])
    .filter(entry => entry.type === 'directory')
    .map(entry => entry.name)
    .filter(name => name !== '' && !name.startsWith('.') && name !== 'archive')
    .filter(name => allowedSlugs === undefined || allowedSlugs.some(slug => motionSlugMatches(name, slug)))
    // BUG-863：日期动议优先，不再让 alpha/beta/gamma 等无日期目录的字典序把 2026-* 活跃草稿挤出前 3。
    .sort((a, b) => {
      const aDated = /^\d{4}[-_]/.test(a)
      const bDated = /^\d{4}[-_]/.test(b)
      if (aDated !== bDated) return aDated ? -1 : 1
      return b.localeCompare(a)
    })

  const isAborted = (sig: { readonly aborted: boolean }): boolean => sig.aborted
  const drafts: LiveDraftEntry[] = []
  let total = 0
  for (const slug of dirNames) {
    if (isAborted(signal)) break
    const draftsDir = `${RUN_BUNDLE_PATHS.deliverables}/${slug}/drafts`
    try {
      const listRes = await workspaceFiles.list(leadId, draftsDir, signal)
      if (!listRes.ok || isAborted(signal)) continue
      const files = (listRes.value.entries ?? [])
        .filter(entry => entry.type === 'file')
        .map(entry => entry.name)
        .filter(name => name.endsWith('.md') && !name.startsWith('.'))
        .sort((a, b) => a.localeCompare(b))
      for (const fileName of files) {
        total += 1
        // BUG-1248：展示封顶 8，但继续数 total——UI 才能说「还有 N 份」而不是静默丢。
        if (drafts.length < MAX_DRAFT_ITEMS) drafts.push({ path: `${draftsDir}/${fileName}`, slug, fileName })
      }
    } catch (error: unknown) {
      // intentional-fallback: 动议尚未建立 drafts/ 目录时跳过，不阻塞其余草稿展示。
      if (!isAbortError(error) && !errorMessage(error).includes('ENOENT')) {
        console.warn(`[company] drafts dir read failed: ${errorMessage(error)}`)
      }
    }
  }
  return boundedFromCount(drafts, total)
}

export interface MainComposerControlLike {
  readonly state: { readonly getSnapshot: () => { readonly draft: string } }
  readonly setDraft: (draft: string) => void
  readonly focus: () => void
}

function applyRelayMention(
  control: MainComposerControlLike,
  roleId: RoleId,
  deferFocus: boolean,
): void {
  const mention = `@${roleId} `
  const current = control.state.getSnapshot().draft
  if (!current.trimStart().startsWith(mention)) {
    control.setDraft(current.trim() === '' ? mention : `${mention}${current.trimStart()}`)
  }
  control.focus()
  if (deferFocus && typeof setTimeout === 'function') {
    setTimeout(() => { control.focus() }, 0)
  }
}

const LEAD_COMPOSER_RETRY_MS = 40
const LEAD_COMPOSER_MAX_RETRIES = 36

/** 按调用面令牌（显式 `cancelKey` 或函数引用）隔离挂起重试取消器（WeakMap 零强引用，HMR 卸载自动回收）。 */
const pendingLeadDeliveries = new WeakMap<object, () => void>()

/** 显式取消并清理某个作用域令牌上挂起的主会话输入框异步投递轮询（供新投递抢占与 HMR effect 卸载共用）。 */
export function cancelPendingLeadDelivery(cancelKey: object): void {
  pendingLeadDeliveries.get(cancelKey)?.()
  pendingLeadDeliveries.delete(cancelKey)
}

function deliverToLeadComposer(
  leadId: SessionId,
  composerFor: (leadId: SessionId) => MainComposerControlLike | undefined,
  apply: (control: MainComposerControlLike, deferFocus: boolean) => void,
  opts: {
    readonly deferFocusOnImmediate: boolean
    readonly allowRetry: boolean
    readonly cancelKey: object
  },
): boolean {
  // BUG-603：新交付立即取消同一调用作用域上的旧挂起轮询，防止快速连续点击导致旧草稿晚到串写。
  cancelPendingLeadDelivery(opts.cancelKey)

  const immediate = composerFor(leadId)
  if (immediate !== undefined) {
    apply(immediate, opts.deferFocusOnImmediate)
    return true
  }
  if (!opts.allowRetry || typeof setTimeout !== 'function') return false
  let remaining = LEAD_COMPOSER_MAX_RETRIES
  let cancelled = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = (): void => {
    cancelled = true
    if (timer !== undefined && typeof clearTimeout === 'function') clearTimeout(timer)
    timer = undefined
  }
  pendingLeadDeliveries.set(opts.cancelKey, cancel)
  const attempt = (): void => {
    if (cancelled) return
    timer = undefined
    const lateControl = composerFor(leadId)
    if (lateControl !== undefined) {
      if (pendingLeadDeliveries.get(opts.cancelKey) === cancel) pendingLeadDeliveries.delete(opts.cancelKey)
      apply(lateControl, false)
      return
    }
    remaining -= 1
    if (remaining > 0) {
      timer = setTimeout(attempt, LEAD_COMPOSER_RETRY_MS)
    } else if (pendingLeadDeliveries.get(opts.cancelKey) === cancel) {
      pendingLeadDeliveries.delete(opts.cancelKey)
    }
  }
  timer = setTimeout(attempt, LEAD_COMPOSER_RETRY_MS)
  return false
}

/** 从右栏一次性高管席位转回主会话输入框并预填 `@<roleId> `（含跨子会话切回主视图与前缀去重）。 */
export function relayMentionToMain(deps: {
  readonly sessionId: SessionId
  readonly roleId: RoleId
  readonly leadOf: (sessionId: SessionId) => SessionId
  readonly openLead?: ((leadId: SessionId) => void) | undefined
  readonly composerFor: (leadId: SessionId) => MainComposerControlLike | undefined
  readonly cancelKey?: object | undefined
}): boolean {
  const leadId = deps.leadOf(deps.sessionId)
  const switched = deps.sessionId !== leadId
  // 即使 sessionId === leadId，若当前处于 HQ/浮窗导致 composer 未挂载，同样需调 openLead 切回主视图。
  if (switched || deps.composerFor(leadId) === undefined) {
    deps.openLead?.(leadId)
  }
  return deliverToLeadComposer(
    leadId,
    deps.composerFor,
    (control, deferFocus) => { applyRelayMention(control, deps.roleId, deferFocus) },
    {
      deferFocusOnImmediate: switched,
      allowRetry: switched || deps.openLead !== undefined,
      cancelKey: deps.cancelKey ?? deps.openLead ?? deps.composerFor,
    },
  )
}

function applyPrefillPrompt(
  control: MainComposerControlLike,
  trimmedPrompt: string,
  deferFocus: boolean,
): void {
  const current = control.state.getSnapshot().draft.trim()
  if (current === '') {
    control.setDraft(trimmedPrompt)
  } else if (!current.includes(trimmedPrompt)) {
    control.setDraft(`${current}\n${trimmedPrompt}`)
  }
  control.focus()
  if (deferFocus && typeof setTimeout === 'function') {
    setTimeout(() => { control.focus() }, 0)
  }
}

/** 切回主会话并把一条引导/修订/重派文本预填进主输入框（若已有非空草稿则换行追加，避免静默覆盖）。 */
export function prefillPromptToMain(deps: {
  readonly sessionId: SessionId
  readonly prompt: string
  readonly leadOf: (sessionId: SessionId) => SessionId
  readonly openLead?: ((leadId: SessionId) => void) | undefined
  readonly composerFor: (leadId: SessionId) => MainComposerControlLike | undefined
  readonly cancelKey?: object | undefined
}): boolean {
  const trimmedPrompt = deps.prompt.trim()
  if (trimmedPrompt === '') return false
  const leadId = deps.leadOf(deps.sessionId)
  const switched = deps.sessionId !== leadId
  deps.openLead?.(leadId)
  return deliverToLeadComposer(
    leadId,
    deps.composerFor,
    (control, deferFocus) => { applyPrefillPrompt(control, trimmedPrompt, deferFocus) },
    {
      deferFocusOnImmediate: switched,
      allowRetry: switched || deps.openLead !== undefined,
      cancelKey: deps.cancelKey ?? deps.openLead ?? deps.composerFor,
    },
  )
}

function presenceStatusToSeat(status: PresenceRow['status']): 'running' | 'done' | 'failed' {
  if (status === 'running' || status === 'provisioning') return 'running'
  if (status === 'failed') return 'failed'
  return 'done'
}

function toRoleIdOrNull(raw: string | undefined | null): RoleId | null {
  if (typeof raw !== 'string') return null
  const normalized = normalizeSeatRoleId(raw) ?? raw.trim().toLowerCase().replace(/_/g, '-')
  return isRoleId(normalized) ? normalized : null
}

function normalizeSeatMode(mode: string | null | undefined): 'continuable' | 'one-shot' | 'unknown' {
  if (mode === 'continuable' || mode === 'one-shot') return mode
  return 'unknown'
}

function authoritativeTreeSeatStatus(
  node: { readonly status?: 'running' | 'inactive' | 'unknown'; readonly terminal?: string; readonly missing?: boolean } | undefined,
): 'running' | 'done' | 'failed' | 'unknown' | undefined {
  if (!node || node.missing || !node.status || node.status === 'unknown') return undefined
  if (node.status === 'running') return 'running'
  // BUG-1185：只有明确成功终态 completed 才算 done；terminal=unavailable（缺终态）与未知终态一律 unknown，
  // 不得把「没读到终态」当「已完成」。
  if (node.terminal === 'completed') return 'done'
  if (isFailureTerminal(node.terminal)) return 'failed'
  return 'unknown'
}

/**
 * 合并三路客观数据源（`agentTeam` 行、`delegationTree` 子会话节点、`companySessionPulse` v5 `seats`）
 * 生成去重后的高管实时席位清单，按真实 `mode` 诚实区分 `continuable` 与 `one-shot`。
 */
export function mergeExecutiveSeats(input: {
  readonly rows: readonly PresenceRow[]
  readonly treeNodes: readonly {
    readonly id: string
    readonly parentId: string | null
    readonly depth: number
    readonly preset?: string | null
    readonly label: string
    readonly mode: string | null
    readonly status?: 'running' | 'inactive' | 'unknown'
    readonly terminal?: 'completed' | 'failed' | 'interrupted' | 'aborted' | 'max-tokens' | 'refusal' | 'lost' | 'unavailable'
    readonly missing?: boolean
  }[]
  readonly pulseSeats: readonly CompanySessionPulseSeatSnapshot[]
  readonly leadSessionId: string
  readonly t: CompanyT
}): readonly LiveExecutiveSeat[] {
  const byKey = new Map<string, LiveExecutiveSeat>()
  const treeById = new Map(input.treeNodes.map(node => [node.id, node]))

  for (const row of input.rows) {
    if (row.role === 'lead') continue
    const node = treeById.get(row.id)
    const isExternal = node?.mode === 'external'
    const roleId = toRoleIdOrNull(row.name) ?? toRoleIdOrNull(node?.preset) ?? toRoleIdOrNull(row.displayName)
    const nodeMode = normalizeSeatMode(node?.mode)
    const authStatus = authoritativeTreeSeatStatus(node)
    const rowStatus = presenceStatusToSeat(row.status)
    byKey.set(row.id, {
      id: row.id,
      roleId,
      displayName: roleId !== null ? roleText(roleId, 'label', input.t) : presenceRoleText(row, input.t),
      // BUG-1245：明确失败优先于 running / done / unknown（stale running 不得盖掉已报告的 failed）。
      status: authStatus === undefined
        ? rowStatus
        : rowStatus === 'failed'
          ? 'failed'
          : authStatus,
      // BUG-1244：mode 未知就如实 unknown，不许造一个 continuable（会错显示「推门直聊」）。
      mode: isExternal ? 'unknown' : nodeMode,
      task: row.currentTasks !== null && row.currentTasks.length > 0 ? row.currentTasks[0] ?? null : null,
      childSessionId: isExternal ? null : row.id,
      parentId: node?.parentId ?? input.leadSessionId,
    })
  }

  for (const seat of input.pulseSeats) {
    const key = seat.childSessionId ?? seat.id
    const existing = byKey.get(key)
    const node = treeById.get(key)
    const isExternal = node?.mode === 'external' || seat.mode === 'external'
    const roleId = existing?.roleId ?? toRoleIdOrNull(seat.roleId) ?? toRoleIdOrNull(node?.preset) ?? toRoleIdOrNull(seat.label)
    const displayName = existing?.displayName
      ?? (roleId !== null ? roleText(roleId, 'label', input.t) : (seat.label ?? node?.label ?? seat.id))
    const nodeMode = normalizeSeatMode(node?.mode)
    const mode = isExternal
      ? 'unknown'
      : existing !== undefined && existing.mode !== 'unknown'
        ? existing.mode
        : (nodeMode !== 'unknown' ? nodeMode : normalizeSeatMode(seat.mode))
    const authStatus = authoritativeTreeSeatStatus(node)
    const mergedStatus: LiveExecutiveSeat['status'] = authStatus === undefined
      ? (existing?.status === 'running'
        ? 'running'
        : existing?.status === 'failed' && seat.status !== 'running'
          ? 'failed'
          : seat.status)
      : authStatus === 'unknown'
        // BUG-1185 盲审：unknown 不得盖掉 pulse / 已存在席位明确报告的 failed（否则重派入口消失）。
        ? (existing?.status === 'failed' || seat.status === 'failed' ? 'failed' : 'unknown')
        : ((existing?.status === 'failed' || seat.status === 'failed') ? 'failed' : authStatus)
    byKey.set(key, {
      id: key,
      roleId,
      displayName,
      status: mergedStatus,
      mode,
      task: existing?.task ?? seat.label ?? null,
      childSessionId: isExternal ? null : (seat.childSessionId ?? existing?.childSessionId ?? null),
      parentId: node?.parentId ?? existing?.parentId ?? input.leadSessionId,
    })
  }

  for (const node of input.treeNodes) {
    if (node.depth <= 0 || node.missing) continue
    if (byKey.has(node.id)) continue
    const isExternal = node.mode === 'external'
    const roleId = toRoleIdOrNull(node.preset) ?? toRoleIdOrNull(node.label)
    const fallbackStatus: LiveExecutiveSeat['status'] = authoritativeTreeSeatStatus(node) ?? 'unknown'
    byKey.set(node.id, {
      id: node.id,
      roleId,
      displayName: roleId !== null ? roleText(roleId, 'label', input.t) : node.label,
      status: fallbackStatus,
      mode: isExternal ? 'unknown' : normalizeSeatMode(node.mode),
      task: node.label !== '' && node.label !== node.id ? node.label : null,
      childSessionId: isExternal ? null : node.id,
      parentId: node.parentId ?? input.leadSessionId,
    })
  }

  return Array.from(byKey.values())
}

function seatTone(status: LiveExecutiveSeat['status']): 'info' | 'success' | 'danger' | 'neutral' {
  if (status === 'running') return 'info'
  if (status === 'failed') return 'danger'
  if (status === 'unknown') return 'neutral'
  return 'success'
}

function seatDot(status: LiveExecutiveSeat['status']): 'ongoing' | 'idle' | 'warning' {
  if (status === 'running') return 'ongoing'
  if (status === 'failed') return 'warning'
  return 'idle'
}

/** 独立 1Hz 计时叶子组件，隔离定时刷新，避免每秒重渲整张 LiveMatterDesk 与重复订阅 AttentionTab。 */
const LiveElapsedClock = memo(function LiveElapsedClock({
  activeSince,
  t,
}: {
  readonly activeSince: number | undefined
  readonly t: CompanyT
}): ReactNode {
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    if (activeSince === undefined) return
    setNowMs(Date.now())
    const timer = setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => { clearInterval(timer) }
  }, [activeSince])
  const elapsedLabel = formatElapsedTimer(activeSince, nowMs)
  if (elapsedLabel === null) return null
  return (
    <span className={cx(s['wk-ops-elapsed'])} data-ops-elapsed="">
      {t('ops.elapsed', { elapsed: elapsedLabel })}
    </span>
  )
})

/** 单一纵轴「本案现场」主面板（取代 4 格横滚子页签）。 */
export function LiveMatterDesk(props: OpsHubTabProps & { readonly t: CompanyT }): ReactNode {
  const {
    t,
    openSplit,
    attention,
    openSession,
    openMember: _openMember,
    openMemberAside,
    relayToMain,
    prefillMainComposer,
    listDrafts,
    readDraftText,
    openDraft,
    consumeOpsFocus,
    pageHistory,
    ...tabRest
  } = props

  const hubSection = props.useHubState((state: HubSubViewState) => state.ops)
  const opsRequestNonce = props.useHubState((state: HubSubViewState) => state.opsRequestNonce ?? 0)
  const opsFocusPending = props.useHubState((state: HubSubViewState) => state.opsFocusPending === true)
  const blockersSectionRef = useRef<HTMLElement | null>(null)
  const seatsSectionRef = useRef<HTMLElement | null>(null)
  const detailsSectionRef = useRef<HTMLDetailsElement | null>(null)
  const info = props.useTabInfo() as {
    readonly sidebar?: { readonly fullscreen?: boolean }
    readonly panel?: { readonly id?: string }
  } | undefined
  const fullscreen = info?.sidebar?.fullscreen === true
  const floating = isFloatingPaneInfo(info)

  const data = useCompanyData(tabRest, props.sessionId, props.useProjection, props.useSessions, { stream: true })
  const leadSessionId = props.leadOf(props.sessionId)
  const byId = asOptional(props.useSessions(state => state.byId))
  const projectionsBySession = props.useSessions(state => state.projectionsBySession) as Readonly<
    Record<string, { readonly values?: ProjectionBag } | undefined>
  > | undefined
  const values = readSessionProjectionValues({ byId, projectionsBySession } as SessionProjectionSnapshotLike, leadSessionId)
  const pulse = readCompanyPulse(values)
  const tree = useMemo(
    () => buildDelegationTree(
      byId === undefined && projectionsBySession === undefined
        ? {}
        : {
          ...(byId === undefined ? {} : { byId }),
          ...(projectionsBySession === undefined ? {} : { projectionsBySession }),
        },
      leadSessionId,
    ),
    [byId, projectionsBySession, leadSessionId],
  )

  const seats = useMemo(() => mergeExecutiveSeats({
    rows: data.rows,
    treeNodes: tree.nodes,
    pulseSeats: pulse?.seats ?? [],
    leadSessionId,
    t,
  }), [data.rows, tree.nodes, pulse?.seats, leadSessionId, t])

  const reconciled = reconcilePulseDelegations(pulse, byId, String(leadSessionId), projectionsBySession)
  const runningSeatCount = seats.filter(seat => seat.status === 'running').length
  const doneCount = seats.filter(seat => seat.status === 'done').length
  const rawFailedCount = seats.filter(seat => seat.status === 'failed').length
  const unknownCount = seats.filter(seat => seat.status === 'unknown').length
  const isDelivered = (pulse?.presentedCount ?? 0) > 0
  const effectiveFailedCount = isDelivered
    ? effectiveHuddleFailedCount(pulse, reconciled, byId, String(leadSessionId), projectionsBySession)
    : rawFailedCount
  // BUG-1242：seats 非空也不是唯一事实——activeDelegations 可能包含 wf:* / 尚无 seat 的在跑工作流。
  // BUG-583 护栏：只扣「pulse 还报 running、权威树已判 failed」的 stale 部分；真 failed seat 不抵消仍在跑的 wf。
  const treeById = new Map(tree.nodes.map(node => [node.id, node]))
  const stalePulseSeats = (pulse?.seats ?? []).filter(seat =>
    seat.status === 'running'
    && authoritativeTreeSeatStatus(treeById.get(seat.childSessionId ?? seat.id)) === 'failed',
  ).length
  const pulseActive = Math.max(0, (pulse?.activeDelegations ?? 0) - stalePulseSeats)
  const activeCount = Math.max(seats.length > 0 ? runningSeatCount : reconciled.activeCount, pulseActive)
  const activeSince = activeCount > 0 ? pulse?.activeSince : undefined

  const pulseRev = pulse?.revision ?? 0
  const pulseMotionSlugs = pulse?.motionSlugs
  const hasPulse = pulse !== undefined
  const motionSlugsKey = hasPulse ? (pulseMotionSlugs ?? []).join('\0') : '*'
  const allowedMotionSlugs = useMemo(
    () => (motionSlugsKey === '*' ? undefined : motionSlugsKey === '' ? [] : motionSlugsKey.split('\0')),
    [motionSlugsKey],
  )
  const loadDrafts = useCallback(async (signal: AbortSignal): Promise<{
    readonly drafts: readonly LiveDraftEntry[]
    readonly capped: number
    readonly ceoDraftText: string | null
  }> => {
    if (listDrafts === undefined) return EMPTY_LIVE_DRAFT_DATA
    if (allowedMotionSlugs !== undefined && allowedMotionSlugs.length === 0) {
      return EMPTY_LIVE_DRAFT_DATA
    }
    const draftList = await listDrafts(props.sessionId, signal, allowedMotionSlugs)
    const items = allowedMotionSlugs === undefined
      ? draftList.items
      : draftList.items.filter(entry => allowedMotionSlugs.some(slug => motionSlugMatches(entry.slug, slug)))
    const ceoDraft = items.find(entry => entry.fileName.toLowerCase() === 'ceo.md')
    let ceoText: string | null = null
    if (ceoDraft !== undefined && readDraftText !== undefined) {
      ceoText = await readDraftText(props.sessionId, ceoDraft.path, signal)
        .catch((error: unknown) => {
          // intentional-fallback: optional pending-sources scan
          if (!signal.aborted && !isAbortError(error)) {
            console.warn(`[company] pending-sources ceo.md read failed: ${errorMessage(error)}`)
          }
          return null
        })
    }
    return { drafts: items, capped: draftList.capped, ceoDraftText: ceoText }
  }, [listDrafts, readDraftText, props.sessionId, allowedMotionSlugs])
  const [draftRetryNonce, setDraftRetryNonce] = useState(0)
  const draftLoad = useScopedAsyncLoad({
    scopeKey: String(props.sessionId),
    enabled: listDrafts !== undefined,
    fallbackData: EMPTY_LIVE_DRAFT_DATA,
    refreshKey: `${String(pulseRev)}:${motionSlugsKey}:${String(draftRetryNonce)}`,
    keepDataOnRefresh: true,
    load: loadDrafts,
    onError: (error) => { warnUnlessAbort('company:ops draft-scan', error) },
  })
  const draftsLoading = draftLoad.status === 'loading'
  const draftsError = draftLoad.status === 'error'
  const draftData = draftLoad.status === 'ready' ? draftLoad.data : EMPTY_LIVE_DRAFT_DATA
  const drafts = draftData.drafts
  const draftsCapped = draftData.capped
  const ceoDraftText = draftData.ceoDraftText

  const getPending = useCallback(() => attention.list(), [attention])
  const subscribePending = useCallback((listener: () => void) => attention.subscribe(listener), [attention])

  const pendingSources = useMemo(() => {
    const boardTasks = data.columns.flatMap(col => col.cards.map(card => ({
      id: card.id,
      subject: card.subject,
      ...(card.ownerLabel === null ? {} : { owner: card.ownerLabel }),
      status: col.status,
    })))
    return collectPendingSources({ markdown: ceoDraftText, tasks: boardTasks })
  }, [ceoDraftText, data.columns])

  const [detailsOpen, setDetailsOpen] = useState(() => hubSection === 'board' || hubSection === 'dag')
  const scrollToRef = (el: { scrollIntoView?: (arg?: ScrollIntoViewOptions) => void } | null): void => {
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  useEffect(() => {
    if (hubSection === 'board' || hubSection === 'dag') {
      setDetailsOpen(true)
      if (opsFocusPending) {
        scrollToRef(detailsSectionRef.current)
        consumeOpsFocus?.()
      }
      return
    }
    if (!opsFocusPending) return
    if (hubSection === 'attention') {
      scrollToRef(blockersSectionRef.current)
      consumeOpsFocus?.()
    } else {
      scrollToRef(seatsSectionRef.current)
      consumeOpsFocus?.()
    }
  }, [hubSection, opsRequestNonce, opsFocusPending, consumeOpsFocus])
  const [redrawKey, setRedrawKey] = useState(0)
  const inspectDagAssignee = useCallback((ownerLabel: string): boolean => {
    if (openMemberAside === undefined) return false
    const roleId = toRoleIdOrNull(ownerLabel)
    const needle = ownerLabel.trim().toLowerCase()
    const statusRank = (status: LiveExecutiveSeat['status']): number => (
      status === 'running' ? 0 : status === 'done' ? 1 : status === 'failed' ? 2 : 3
    )
    const matchingSeats = seats
      .filter(seat => seat.childSessionId !== null && (
        (roleId !== null && seat.roleId === roleId)
        || seat.id === ownerLabel
        || seat.displayName.toLowerCase() === needle
      ))
      .sort((a, b) => statusRank(a.status) - statusRank(b.status))
    const matchedSeat = matchingSeats[0]
    if (matchedSeat !== undefined && matchedSeat.childSessionId !== null) {
      openMemberAside(props.sessionId, matchedSeat.childSessionId, {
        parentId: matchedSeat.parentId ?? leadSessionId,
        mode: matchedSeat.mode,
      })
      return true
    }
    const matchedNode = tree.nodes.find(node =>
      node.depth > 0
      && !node.missing
      && node.mode !== 'external'
      && (
        (roleId !== null && toRoleIdOrNull(node.preset) === roleId)
        || node.id === ownerLabel
        || node.label.toLowerCase() === needle
      ))
    if (matchedNode !== undefined) {
      openMemberAside(props.sessionId, matchedNode.id, {
        parentId: matchedNode.parentId ?? leadSessionId,
        mode: matchedNode.mode,
      })
      return true
    }
    return false
  }, [leadSessionId, openMemberAside, props.sessionId, seats, tree.nodes])

  const doneHeadline = doneCount === 1 ? t('ops.statusDoneOne') : t('ops.statusDone', { done: doneCount })
  const statusHeadline = activeCount > 0
    ? (effectiveFailedCount > 0 || unknownCount > 0
      ? t('ops.statusActiveIssues', { active: activeCount, done: doneCount, failed: effectiveFailedCount, unknown: unknownCount })
      : t('ops.statusActive', { active: activeCount, done: doneCount }))
    : effectiveFailedCount > 0
      ? t('ops.statusFailed', { failed: effectiveFailedCount, done: doneCount })
      : unknownCount > 0
        ? t('ops.statusUnknown', { unknown: unknownCount, done: doneCount })
        : doneCount > 0
          ? doneHeadline
          : isDelivered
            ? t('ops.statusDelivered')
            : t('ops.statusIdle')

  return (
    <div
      className={cx(tabsCss['wk-hub-pane'], 'wk-ops-desk')}
      data-company-hub="ops"
      data-ops-layout="single-axis"
      data-company-tab-title={t('tabs.ops.label')}
    >
      <div className={cx(s['wk-ops-head'])} data-ops-section="status">
        <div className={cx(s['wk-ops-head-copy'])}>
          <div className={cx(s['wk-ops-title'])}>{t('ops.liveDeskTitle')}</div>
          <div className={cx(s['wk-ops-status-line'])}>
            <StateDot state={activeCount > 0 ? 'ongoing' : (effectiveFailedCount > 0 || unknownCount > 0) ? 'warning' : 'idle'} />
            <span>{statusHeadline}</span>
            {activeCount > 0 ? <LiveElapsedClock activeSince={activeSince} t={t} /> : null}
          </div>
        </div>
        {!floating && fullscreen && openSplit !== undefined ? (
          <Button size="sm" variant="outline" data-company-narrow-close="" onClick={() => { openSplit('quiet') }}>
            {t('layout.closeRightbar')}
          </Button>
        ) : null}
      </div>

      <div className={cx(tabsCss['wk-hub-body'], s['wk-ops-body'])}>
        {data.error !== null ? <div className={cx(primitivesCss['wk-error'])}>{data.error}</div> : null}
        {data.streamError !== null ? <StreamErrorNotice message={data.streamError} t={t} /> : null}

        <section ref={blockersSectionRef} className={cx(s['wk-ops-section'])} data-ops-section="blockers">
          <h3 className={cx(s['wk-ops-section-title'])}>{t('ops.sectionBlockers')}</h3>
          {pendingSources.length > 0 ? (
            <div className={cx(primitivesCss['wk-recovery-card'])} data-pending-sources-recovery="">
              <div className={cx(primitivesCss['wk-recovery-head'])}>
                <Tag tone="warning">{t('recovery.pendingSourcesTag')}</Tag>
                <span className={cx(primitivesCss['wk-recovery-title'])}>{t('recovery.pendingSourcesTitle')}</span>
              </div>
              <p className={cx(primitivesCss['wk-recovery-desc'])}>{t('recovery.pendingSourcesDesc')}</p>
              <ul className={cx(primitivesCss['wk-recovery-list'])}>
                {pendingSources.map(item => (
                  <li key={`${item.id}:${item.title}`} className={cx(primitivesCss['wk-recovery-item'])}>
                    <span>{item.title}</span>
                    {item.assumption !== undefined ? (
                      <span className={cx(primitivesCss['wk-meta'])}>{t('recovery.pendingSourcesImpact', { impact: item.assumption })}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
              {prefillMainComposer !== undefined ? (
                <div className={cx(primitivesCss['wk-recovery-actions'])}>
                  <Button
                    size="sm"
                    variant="primary"
                    data-recovery-attach-file=""
                    onClick={() => {
                      const itemsText = pendingSources.map(i => i.title).join(' / ')
                      prefillMainComposer(props.sessionId, t('recovery.attachPrompt', { items: itemsText }))
                    }}
                  >
                    {t('recovery.attachLocalFile')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    data-recovery-provisional=""
                    onClick={() => {
                      const itemsText = pendingSources.map(i => i.title).join(' / ')
                      prefillMainComposer(props.sessionId, t('recovery.provisionalPrompt', { items: itemsText }))
                    }}
                  >
                    {t('recovery.proceedProvisional')}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
          <AttentionTab
            {...tabRest}
            t={t}
            getPending={getPending}
            subscribePending={subscribePending}
            openSession={openSession}
            pageHistory={pageHistory}
            {...(props.sharedHistory === undefined ? {} : { sharedHistory: props.sharedHistory })}
            compact
          />
        </section>

        <section ref={seatsSectionRef} className={cx(s['wk-ops-section'])} data-ops-section="seats">
          <h3 className={cx(s['wk-ops-section-title'])}>{t('ops.sectionSeats')}</h3>
          {seats.length === 0 ? (
            <StateNote text={t('ops.seatsEmpty')} />
          ) : (
            <div role="list" aria-label={t('ops.sectionSeats')} className={cx(s['wk-ops-seat-list'])}>
              {seats.map((seat) => {
                const isContinuable = seat.mode === 'continuable'
                return (
                  <div
                    key={seat.id}
                    role="listitem"
                    className={cx(s['wk-ops-seat-row'])}
                    data-ops-seat={seat.roleId ?? seat.id}
                    data-seat-mode={seat.mode}
                    data-seat-status={seat.status}
                  >
                    <div className={cx(s['wk-ops-seat-main'])}>
                      <span className={cx(s['wk-ops-seat-identity'])}>
                        {seat.roleId !== null ? (
                          <span className={cx(roleBadgeCss['wk-role-badge'], roleBadgeCss['wk-role-badge-xs'])} data-wk-role={seat.roleId} aria-hidden="true">
                            {ROLE_MARK[seat.roleId]}
                          </span>
                        ) : null}
                        <StateDot state={seatDot(seat.status)} />
                        <span className={cx(s['wk-ops-seat-name'])}>{seat.displayName}</span>
                        <Tag tone={seatTone(seat.status)}>
                          {t(`ops.seatStatus.${seat.status}`)}
                        </Tag>
                        <span className={cx(s['wk-ops-seat-mode'])}>
                          {isContinuable
                            ? t('ops.seatMode.continuable')
                            : seat.mode === 'one-shot'
                              ? t('ops.seatMode.oneShot')
                              : t('ops.seatMode.unknown')}
                        </span>
                      </span>
                      {seat.task !== null ? (
                        <div className={cx(s['wk-ops-seat-task'])} title={seat.task}>{seat.task}</div>
                      ) : null}
                    </div>
                    <div className={cx(s['wk-ops-seat-actions'])}>
                      {seat.childSessionId !== null && openMemberAside !== undefined ? (() => {
                        const childSessionId = seat.childSessionId
                        return (
                          <Button
                            size="sm"
                            variant="ghost"
                            data-ops-seat-open={childSessionId}
                            onClick={() => {
                              openMemberAside(props.sessionId, childSessionId, {
                                parentId: seat.parentId ?? leadSessionId,
                                mode: seat.mode,
                              })
                            }}
                          >
                            {isContinuable ? t('ops.seatAction.continuable') : t('ops.seatAction.oneShot')}
                          </Button>
                        )
                      })() : null}
                      {!isContinuable && seat.roleId !== null && relayToMain !== undefined ? (() => {
                        const roleId = seat.roleId
                        return (
                          <Button
                            size="sm"
                            variant="ghost"
                            title={t('ops.seatRelayTitle', { role: roleId })}
                            data-ops-seat-relay={roleId}
                            onClick={() => { relayToMain(props.sessionId, roleId) }}
                          >
                            {t('ops.seatRelay')}
                          </Button>
                        )
                      })() : null}
                      {seat.status === 'failed' && prefillMainComposer !== undefined ? (
                        <Button
                          size="sm"
                          variant="outline"
                          data-ops-redispatch-seat={seat.id}
                          onClick={() => {
                            const taskDetail = seat.task ?? seat.displayName
                            prefillMainComposer(
                              props.sessionId,
                              t('recovery.redispatchPrompt', { role: seat.displayName, task: taskDetail }),
                            )
                          }}
                        >
                          {t('recovery.redispatchAction')}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className={cx(s['wk-ops-section'])} data-ops-section="drafts">
          <div className={cx(s['wk-ops-section-head'])}>
            <h3 className={cx(s['wk-ops-section-title'])}>{t('ops.sectionDrafts')}</h3>
            {drafts.length > 0 ? (
              <span className={cx(primitivesCss['wk-meta'])}>
                {drafts.length === 1 ? t('ops.draftsCountOne') : t('ops.draftsCount', { count: drafts.length })}
              </span>
            ) : null}
            {draftsCapped > 0 ? (
              <span className={cx(primitivesCss['wk-meta'])} data-ops-drafts-capped="">
                {t('ops.draftsCapped', { count: draftsCapped })}
              </span>
            ) : null}
          </div>
          {draftsLoading ? (
            <div data-ops-drafts-loading="">
              <StateNote text={t('ops.draftsLoading')} />
            </div>
          ) : draftsError ? (
            <div className={cx(primitivesCss['wk-error'])} role="alert" data-ops-drafts-error="">
              <span>{t('ops.draftsError')}</span>
              <Button size="sm" variant="outline" data-ops-drafts-retry="" onClick={() => { setDraftRetryNonce(n => n + 1) }}>
                {t('common.retry')}
              </Button>
            </div>
          ) : drafts.length === 0 ? (
            <StateNote text={t('ops.draftsEmpty')} />
          ) : (
            <div className={cx(s['wk-ops-draft-list'])} role="list" aria-label={t('ops.sectionDrafts')}>
              {drafts.map(draft => (
                <div key={draft.path} role="listitem" className={cx(s['wk-ops-draft-item'])}>
                  <button
                    type="button"
                    className={cx(s['wk-ops-draft-row'])}
                    data-ops-draft={draft.path}
                    onClick={() => { openDraft?.(props.sessionId, draft.path) }}
                  >
                    <span className={cx(s['wk-ops-draft-name'])}>{draft.fileName}</span>
                    <span className={cx(s['wk-ops-draft-slug'])}>{draft.slug}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <details
          ref={detailsSectionRef}
          className={cx(primitivesCss['wk-ops-details'])}
          data-ops-details="tasks-dag"
          open={detailsOpen}
          onToggle={(event) => { setDetailsOpen(event.currentTarget.open) }}
        >
          <summary className={cx(primitivesCss['wk-ops-details-summary'])}>{t('ops.detailsSummary')}</summary>
          {detailsOpen ? (
            <div className={cx(s['wk-ops-details-body'])}>
              <BoardPanel columns={data.columns} roleLabel={boardRoleLabel(t)} t={t} />
              <div className={cx(s['wk-ops-dag-block'])}>
                <div className={cx(s['wk-ops-section-head'])}>
                  <span className={cx(primitivesCss['wk-meta'])}>{t('tabs.dag.label')}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    title={t('dag.redrawTitle')}
                    onClick={() => { setRedrawKey(previous => previous + 1) }}
                  >
                    {t('dag.redraw')}
                  </Button>
                </div>
                <DelegationFlowPanel
                  key={`flow:${props.sessionId}`}
                  tree={tree}
                  onInspectNode={inspectDelegationFlowNode(props.sessionId, openMemberAside)}
                  t={t}
                />
                <DagPanel
                  key={`${props.sessionId}:${String(redrawKey)}`}
                  layout={data.dag}
                  roleLabel={boardRoleLabel(t)}
                  onInspectAssignee={openMemberAside === undefined ? undefined : inspectDagAssignee}
                  t={t}
                />
              </div>
              <div className={cx(primitivesCss['wk-activity-block'])}>
                <strong>{t('presence.activity')}</strong>
                {data.activityCapped > 0 ? (
                  <div className={cx(primitivesCss['wk-meta'])}>{t('presence.activityCapped', { count: data.activityCapped, limit: MAX_ACTIVITY })}</div>
                ) : null}
                {data.historyTruncated ? (
                  <div className={cx(primitivesCss['wk-meta'])} data-presence-history-truncated="">{t('presence.historyTruncated')}</div>
                ) : null}
                {data.activity.length === 0 ? (
                  <StateNote text={t('presence.emptyActivity')} />
                ) : (
                  <ul className={cx(primitivesCss['wk-activity'])}>
                    {data.activity.map((entry, idx) => (
                      <li key={`${String(entry.time)}-${entry.kind}-${String(idx)}`}>{activityText(entry, t)}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </details>
      </div>
    </div>
  )
}
